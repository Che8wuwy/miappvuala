// Fase 2: galería de figuras (las que tengo) y faltantes, por colección.

import { h, toast, confirmar, cargando, selectorColeccion } from '../core/ui.js';
import { listarColecciones, aniosDisponibles } from '../core/repo.js';
import { listarFiguras, contarFiguras, imagenesDe, guardarFigura, eliminarFigura, agregarFaltantes, marcarConseguida, FOTOS_MAX } from '../core/figuras.js';
import { prepararImagen } from '../core/imagen.js';
import { recortarFoto } from '../core/encuadre.js';
import { quitarFondo } from '../core/recorte.js';
import { calcularHuella, buscarParecidas } from '../core/huella.js';
import { abrirCamara, cerrarCamara, recortarGuia, enfocarEn, capacidades, ponerLinterna } from '../ocr/escaner.js';
import { RECONOCIMIENTO } from '../config.js';
import { ir } from '../app.js';

export const titulo = 'Figuras';

const CAMBIO_FOTO_MS = 1200; // velocidad de la animación cuando hay varias fotos



export async function render(cont, params = {}) {
  const colecciones = await listarColecciones();
  if (!colecciones.length) {
    cont.append(h('div', { class: 'vacio' }, h('p', { text: 'Primero crea una colección para agregar figuras.' }),
      h('button', { class: 'btn primario', text: 'Crear colección', onclick: () => ir('colecciones', { nueva: 1 }) })));
    return;
  }
  const masReciente = [...colecciones].sort((a, b) => b.fechaCreacion.localeCompare(a.fechaCreacion))[0];
  const pedida = colecciones.find((c) => c.id === Number(params.c));
  let coleccionId = (pedida || masReciente).id;
  // Orden de la galería: al entrar siempre es Nombre A-Z (no se recuerda)
  let orden = 'nombre';
  let invertido = false;
  let pestana = params.p === 'falta' ? 'falta' : 'tengo';

  // Limpieza: URLs de imágenes y animaciones activas
  let urls = [];
  let timers = [];
  const urlDe = (blob) => { const u = URL.createObjectURL(blob); urls.push(u); return u; };
  const limpiarVista = () => { timers.forEach(clearInterval); urls.forEach((u) => URL.revokeObjectURL(u)); timers = []; urls = []; };

  const btnTengo = h('button', { class: 'pestana', onclick: () => cambiar('tengo') });
  const btnFalta = h('button', { class: 'pestana', onclick: () => cambiar('falta') });
  const zonaForm = h('div');
  const acciones = h('div');
  const lista = h('div', { class: 'galeria' });

  // Mientras se agrega o edita una figura no se muestra la galería
  function verGaleria(si) { lista.classList.toggle('oculto', !si); acciones.querySelector('.ordenar')?.classList.toggle('oculto', !si); }
  function cambiar(p) { pestana = p; zonaForm.replaceChildren(); verGaleria(true); pintar(); }

  async function pintar() {
    limpiarVista();
    btnTengo.classList.toggle('activa', pestana === 'tengo');
    btnFalta.classList.toggle('activa', pestana === 'falta');
    if (!coleccionId) { lista.replaceChildren(); acciones.replaceChildren(); return; }
    const n = await contarFiguras(coleccionId);
    btnTengo.textContent = `🧸 Las tengo (${n.tengo})`;
    btnFalta.textContent = `📋 Me faltan (${n.falta})`;
    if (pestana === 'tengo') await pintarTengo(); else await pintarFalta();
  }

  // ---------- Las tengo (galería) ----------

  function textoOrden() {
    return orden === 'nombre' ? (invertido ? '⬆️ Z-A' : '⬇️ A-Z') : (invertido ? '⬆️ Más viejas' : '⬇️ Más nuevas');
  }

  async function pintarTengo() {
    const selOrden = h('select', { 'aria-label': 'Ordenar por', onchange: (e) => { orden = e.target.value; invertido = false; pintar(); } },
      h('option', { value: 'nombre', text: 'Nombre' }), h('option', { value: 'fecha', text: 'Fecha' }));
    selOrden.value = orden;
    acciones.replaceChildren(
      h('div', { class: 'fila-botones' },
        h('button', { class: 'btn primario grande', text: '➕ Agregar figura', onclick: () => formulario() }),
        h('button', { class: 'btn secundario grande', text: '🔍 Buscar figura', onclick: buscador })),
      h('div', { class: 'ordenar' },
        h('label', {}, h('span', { text: 'Ordenar por' }), selOrden),
        h('button', { type: 'button', class: 'btn secundario', text: textoOrden(), 'aria-label': 'Invertir orden',
          onclick: () => { invertido = !invertido; pintar(); } })));
    const figs = await listarFiguras(coleccionId, 'tengo'); // vienen de la más nueva a la más vieja
    if (orden === 'nombre') figs.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base', numeric: true }));
    if (invertido) figs.reverse();
    const nombres = new Map(figs.map((f) => [f.id, f.nombre]));
    const tarjetas = [];
    for (const f of figs) {
      const imgs = await imagenesDe(f.id);
      tarjetas.push(h('button', { class: 'figura', onclick: () => formulario(f.id), 'aria-label': 'Editar ' + f.nombre },
        cuadroAnimado(imgs),
        h('span', { class: 'figura-nombre', text: f.nombre }),
        f.esVariante ? h('span', { class: 'figura-variante', text: '🔀 Variante' + (nombres.get(f.varianteDe) ? ' de ' + nombres.get(f.varianteDe) : '') }) : null,
        imgs.length > 1 ? h('span', { class: 'figura-fotos', text: `📷 ${imgs.length}` }) : null));
    }
    lista.replaceChildren(...(tarjetas.length ? tarjetas : [h('p', { class: 'vacio', text: 'Aún no hay figuras en esta colección.' })]));
  }

  function cuadroAnimado(imgs) {
    if (!imgs.length) return h('div', { class: 'figura-img sin-img', text: '🧸' });
    const fuentes = imgs.map((i) => urlDe(i.blob));
    const img = h('img', { class: 'figura-img', alt: '', src: fuentes[0], loading: 'lazy' });
    if (fuentes.length > 1) {
      let k = 0;
      timers.push(setInterval(() => { k = (k + 1) % fuentes.length; img.src = fuentes[k]; }, CAMBIO_FOTO_MS));
    }
    return img;
  }

  async function formulario(id, opciones = {}) {
    const figs = await listarFiguras(coleccionId, 'tengo');
    const f = id ? figs.find((x) => x.id === id) : null;
    // fotos: { id } existentes o { blob, ancho, alto } nuevas; cada una con su url de vista previa
    const fotos = f ? (await imagenesDe(f.id)).map((i) => ({ id: i.id, url: urlDe(i.blob) })) : [];

    const campo = (etq, input) => h('label', { class: 'campo' }, h('span', { text: etq }), input);
    const nombre = h('input', { type: 'text', maxlength: '80', value: f?.nombre || '' });
    const descripcion = h('textarea', { maxlength: '500', rows: 3 }); descripcion.value = f?.descripcion || '';
    const chkVariante = h('input', { type: 'checkbox', checked: !!(f?.esVariante || opciones.varianteDe) });
    const selBase = h('select', {}, h('option', { value: '', text: '— Sin indicar —' }),
      figs.filter((x) => x.id !== f?.id).map((x) => h('option', { value: String(x.id), text: x.nombre })));
    selBase.value = f?.varianteDe ? String(f.varianteDe) : opciones.varianteDe ? String(opciones.varianteDe) : '';
    const cambio = h('input', { type: 'text', maxlength: '200', placeholder: 'Ej. otra mano, accesorio o color', value: f?.cambio || '' });
    const zonaVariante = h('div', { class: 'subpanel' }, campo('Variante de (opcional)', selBase), campo('¿Qué cambia? (opcional)', cambio));
    const verVariante = () => zonaVariante.classList.toggle('oculto', !chkVariante.checked);
    chkVariante.addEventListener('change', verVariante); verVariante();

    const tira = h('div', { class: 'tira-fotos' });
    const contador = h('p', { class: 'nota' });
    const entradaCamara = h('input', { type: 'file', accept: 'image/*', capture: 'environment', class: 'oculto', onchange: (e) => agregar(e.target) });
    const entradaGaleria = h('input', { type: 'file', accept: 'image/*', multiple: true, class: 'oculto', onchange: (e) => agregar(e.target) });
    const btnCamara = h('button', { type: 'button', class: 'btn secundario', text: '📷 Tomar foto', onclick: () => entradaCamara.click() });
    const btnGaleria = h('button', { type: 'button', class: 'btn secundario', text: '🖼️ Elegir imagen', onclick: () => entradaGaleria.click() });

    function pintarFotos() {
      tira.replaceChildren(...fotos.map((ft, i) => h('div', { class: 'miniatura' },
        h('img', { src: ft.url, alt: `Foto ${i + 1}` }),
        i === 0 ? h('span', { class: 'portada', text: 'Principal' }) : null,
        h('button', { type: 'button', class: 'quitar', 'aria-label': `Quitar foto ${i + 1}`, text: '✕', onclick: () => { fotos.splice(i, 1); pintarFotos(); } }),
        i > 0 ? h('button', { type: 'button', class: 'mover', 'aria-label': `Mover foto ${i + 1} a la izquierda`, text: '◀',
          onclick: () => { [fotos[i - 1], fotos[i]] = [fotos[i], fotos[i - 1]]; pintarFotos(); } }) : null,
        h('button', { type: 'button', class: 'tijera', 'aria-label': `Quitar fondo a la foto ${i + 1}`, text: '✂️', onclick: () => recortarExistente(i) }))));
      if (!fotos.length) tira.append(h('p', { class: 'nota', text: 'Sin fotos todavía.' }));
      const lleno = fotos.length >= FOTOS_MAX;
      btnCamara.disabled = lleno; btnGaleria.disabled = lleno;
      contador.textContent = `${fotos.length} de ${FOTOS_MAX} fotos` + (fotos.length > 1 ? ' · en la galería se irán alternando' : '');
    }

    async function agregar(input) {
      const archivos = [...input.files]; input.value = '';
      const espacio = FOTOS_MAX - fotos.length;
      if (archivos.length > espacio) toast(`Solo caben ${espacio} foto(s) más; se tomaron las primeras.`, 3500);
      // Cada foto nueva pasa por el encuadre y el recorte del fondo
      for (const a of archivos.slice(0, espacio)) {
        const c = cargando('Preparando foto…');
        let p;
        try { p = await prepararImagen(a); } catch (err) { toast(err.message, 3500); continue; } finally { c.cerrar(); }
        const r = await recortarFoto(p);
        if (r) { fotos.push({ blob: r.blob, ancho: r.ancho, alto: r.alto, url: urlDe(r.blob) }); pintarFotos(); }
      }
      pintarFotos();
    }

    // Quitar el fondo a una foto ya agregada (también a las que ya estaban guardadas)
    async function recortarExistente(i) {
      const ft = fotos[i];
      const blob = ft.blob || (await imagenesDe(f.id)).find((x) => x.id === ft.id)?.blob;
      if (!blob) return;
      const r = await recortarFoto({ blob, ancho: ft.ancho, alto: ft.alto });
      if (!r || r.blob === blob) return;
      fotos[i] = { blob: r.blob, ancho: r.ancho, alto: r.alto, url: urlDe(r.blob) };
      pintarFotos();
      toast('Recorte listo; toca Guardar para conservarlo');
    }

    const cerrar = () => { zonaForm.replaceChildren(); verGaleria(true); };
    zonaForm.replaceChildren(h('form', {
      class: 'panel formulario',
      onsubmit: async (e) => {
        e.preventDefault();
        try {
          await guardarFigura({ id: f?.id, coleccionId, nombre: nombre.value, descripcion: descripcion.value,
            esVariante: chkVariante.checked, varianteDe: selBase.value, cambio: cambio.value },
          fotos.map((ft) => (ft.id ? { id: ft.id } : { blob: ft.blob, ancho: ft.ancho, alto: ft.alto })));
          toast(f ? 'Figura actualizada' : 'Figura guardada');
          cerrar(); pintar();
        } catch (err) { toast(err.message, 3500); }
      },
    },
    h('h2', { text: f ? 'Editar figura' : 'Nueva figura' }),
    tira, contador,
    h('div', { class: 'fila-botones' }, btnCamara, btnGaleria), entradaCamara, entradaGaleria,
    campo('Nombre *', nombre),
    campo('Descripción', descripcion),
    h('label', { class: 'check' }, chkVariante, h('span', { text: 'Es variante (misma figura con una parte o color diferente)' })),
    zonaVariante,
    h('div', { class: 'fila-botones' },
      h('button', { type: 'button', class: 'btn secundario', text: 'Cancelar', onclick: cerrar }),
      f ? h('button', { type: 'button', class: 'btn peligro', text: '🗑️ Eliminar', onclick: () => borrar(f) }) : null,
      h('button', { type: 'submit', class: 'btn primario', text: 'Guardar' }))));
    pintarFotos();
    verGaleria(false);
    zonaForm.scrollIntoView({ behavior: 'smooth' });
    // Foto que viene de la búsqueda: pasa por la revisión normal del recorte
    if (opciones.foto) {
      const r = await recortarFoto(opciones.foto);
      if (r) { fotos.push({ blob: r.blob, ancho: r.ancho, alto: r.alto, url: urlDe(r.blob) }); pintarFotos(); }
    }
  }

  async function borrar(f) {
    if (!(await confirmar('Eliminar figura', `¿Eliminar "${f.nombre}" y sus fotos? Esta acción no se puede deshacer.`,
      { aceptar: 'Eliminar', peligro: true }))) return;
    await eliminarFigura(f.id);
    toast('Figura eliminada');
    zonaForm.replaceChildren(); verGaleria(true); pintar();
  }

  // ---------- Me faltan ----------

  async function pintarFalta() {
    const entrada = h('input', { type: 'file', accept: 'image/*', multiple: true, class: 'oculto',
      onchange: async (e) => {
        const archivos = [...e.target.files]; e.target.value = '';
        if (!archivos.length) return;
        const c = cargando('Guardando imágenes…');
        try {
          const listas = [];
          for (const a of archivos) listas.push(await prepararImagen(a));
          await agregarFaltantes(coleccionId, listas);
          toast(`${listas.length} faltante(s) agregada(s)`);
        } catch (err) { toast(err.message, 3500); } finally { c.cerrar(); }
        pintar();
      } });
    acciones.replaceChildren(
      h('button', { class: 'btn primario grande', text: '⬆️ Subir imágenes de faltantes', onclick: () => entrada.click() }), entrada,
      h('p', { class: 'nota', text: 'Puedes elegir varias imágenes a la vez; cada una cuenta como una figura faltante.' }));
    const figs = await listarFiguras(coleccionId, 'falta');
    const tarjetas = [];
    for (const f of figs) {
      const imgs = await imagenesDe(f.id);
      tarjetas.push(h('div', { class: 'figura' },
        imgs[0] ? h('img', { class: 'figura-img', alt: 'Figura faltante', src: urlDe(imgs[0].blob), loading: 'lazy' }) : h('div', { class: 'figura-img sin-img', text: '🧸' }),
        h('button', { class: 'btn primario conseguida', text: '✅ Ya la conseguí', onclick: () => conseguida(f) })));
    }
    lista.replaceChildren(...(tarjetas.length ? tarjetas : [h('p', { class: 'vacio', text: 'No hay faltantes en esta colección.' })]));
  }

  async function conseguida(f) {
    if (!(await confirmar('¿Ya la conseguiste?', 'La imagen se quitará de la lista de faltantes. Esta acción no se puede deshacer.',
      { aceptar: 'Sí, ya la tengo' }))) return;
    await marcarConseguida(f.id);
    toast('Quitada de faltantes');
    pintar();
  }

  // ---------- Buscar figura (reconocimiento, v2.2) ----------

  function buscador() {
    let stream = null;
    const video = h('video', { playsinline: true, muted: true, autoplay: true });
    const guia = h('div', { class: 'guia guia-figura' });
    const camara = h('div', { class: 'camara' }, video, guia,
      h('p', { class: 'camara-ayuda arriba', text: 'Pon la figura dentro del recuadro' }));
    const estado = h('p', { class: 'nota', text: 'Abriendo cámara…' });
    const btnLinterna = h('button', { type: 'button', class: 'btn secundario oculto', text: '🔦' });
    const btnBuscar = h('button', { type: 'button', class: 'btn primario', text: '🔍 Buscar', disabled: true });
    const zona = h('div', {}, camara, estado,
      h('div', { class: 'fila-botones' }, h('button', { type: 'button', class: 'btn secundario', text: 'Cerrar', onclick: () => cerrar() }), btnLinterna, btnBuscar));
    const fondo = h('div', { class: 'encuadre' }, h('div', { class: 'encuadre-panel buscador' }, zona));
    document.body.append(fondo);

    const apagar = () => { cerrarCamara(stream); stream = null; };
    const cerrar = (despues) => { apagar(); fondo.remove(); despues?.(); };
    let linterna = false;
    btnLinterna.onclick = async () => { linterna = !linterna; if (!(await ponerLinterna(stream, linterna))) linterna = false; btnLinterna.classList.toggle('activo', linterna); };
    camara.addEventListener('click', (e) => {
      const b = camara.getBoundingClientRect();
      enfocarEn(stream, (e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height);
    });

    async function encender() {
      zona.replaceChildren(camara, estado, botones);
      try {
        stream = await abrirCamara(video);
        btnLinterna.classList.toggle('oculto', !capacidades(stream).linterna);
        if (linterna) await ponerLinterna(stream, true);
        estado.textContent = 'Enfoca la figura (toca la imagen para enfocar) y toca Buscar.';
        btnBuscar.disabled = false;
      } catch (err) { estado.textContent = '⚠️ ' + (err.message || 'No se pudo abrir la cámara.'); }
    }
    const botones = zona.lastChild;

    btnBuscar.onclick = async () => {
      btnBuscar.disabled = true;
      const captura = recortarGuia(video, guia);
      video.pause(); apagar(); // la cámara se apaga mientras se busca: no calienta el celular
      try {
        estado.textContent = 'Quitando el fondo…';
        await new Promise((r) => setTimeout(r, 30));
        const recorte = await quitarFondo(captura, { x: 0, y: 0, w: captura.width, h: captura.height });
        estado.textContent = 'Comparando con tu galería…';
        const huella = await calcularHuella(recorte.blob);
        const lista = await buscarParecidas(huella, {
          onProgreso: (k, n) => { estado.textContent = `Preparando tu galería para buscar (solo la primera vez): ${k} de ${n}…`; },
        });
        resultados(recorte, lista);
      } catch (err) {
        estado.textContent = '⚠️ ' + err.message;
        btnBuscar.textContent = '🔍 Intentar de nuevo';
        btnBuscar.disabled = false;
        btnBuscar.onclick = () => { btnBuscar.textContent = '🔍 Buscar'; btnBuscar.onclick = buscarOriginal; encender(); };
      }
    };
    const buscarOriginal = btnBuscar.onclick;

    function resultados(recorte, lista) {
      const urlsLocal = [];
      const u = (b) => { const x = URL.createObjectURL(b); urlsLocal.push(x); return x; };
      const salir = (despues) => { urlsLocal.forEach((x) => URL.revokeObjectURL(x)); cerrar(despues); };
      const top = lista[0]?.similitud ?? 0;
      const parecidas = lista.length > 1 && lista[1].similitud >= RECONOCIMIENTO.parecida && top - lista[1].similitud < 0.03;
      const veredicto = !lista.length ? 'Tu galería está vacía: esta figura es nueva.'
        : top >= RECONOCIMIENTO.muyProbable ? '✅ Muy probablemente ya la tienes.'
          : top >= RECONOCIMIENTO.parecida ? '🤔 Se parece a una de tus figuras; revisa bien.'
            : '🆕 No se parece a ninguna de tus figuras: probablemente es nueva.';

      zona.replaceChildren(
        h('h2', { text: 'Resultado' }),
        h('div', { class: 'resultado-busqueda' },
          h('img', { class: 'figura-img consulta', src: u(recorte.blob), alt: 'Tu foto' }),
          h('p', { class: 'veredicto', text: veredicto })),
        parecidas ? h('p', { class: 'nota', text: 'Hay figuras casi iguales (pueden ser variantes); compáralas con cuidado.' }) : '',
        h('div', { class: 'parecidas' }, lista.map((r) => h('div', { class: 'parecida' },
          h('img', { class: 'figura-img', src: u(r.imagen.blob), alt: r.figura.nombre }),
          h('div', { class: 'parecida-datos' },
            h('strong', { text: r.figura.nombre }),
            h('span', { class: 'nota', text: `${r.coleccion?.nombre ?? ''} (${r.coleccion?.anio ?? ''})` }),
            h('span', { class: 'porcentaje', text: `Parecido: ${Math.max(0, Math.round(r.similitud * 100))}%` }))))),
        h('div', { class: 'fila-botones' },
          h('button', { type: 'button', class: 'btn secundario', text: 'Cerrar', onclick: () => salir() }),
          h('button', { type: 'button', class: 'btn secundario', text: '🔍 Buscar otra', onclick: () => { urlsLocal.forEach((x) => URL.revokeObjectURL(x)); btnBuscar.textContent = '🔍 Buscar'; encender(); } }),
          h('button', { type: 'button', class: 'btn primario', text: '✅ La tengo', onclick: () => salir() })));
    }

    // Cerrar la cámara si se sale de la pantalla
    cerrarBuscador = () => { if (fondo.isConnected) cerrar(); };
    encender();
  }
  let cerrarBuscador = null;

  cont.append(
    selectorColeccion({ colecciones, anios: await aniosDisponibles(), seleccionId: coleccionId,
      onCambio: async (id) => {
        coleccionId = id; zonaForm.replaceChildren(); verGaleria(true); await pintar();
      } }),
    h('div', { class: 'pestanas' }, btnTengo, btnFalta),
    acciones, zonaForm, lista);

  return () => { limpiarVista(); cerrarBuscador?.(); };
}
