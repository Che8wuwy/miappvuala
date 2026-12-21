// Fase 2: galería de figuras (las que tengo) y faltantes, por colección.

import { h, toast, confirmar, cargando, selectorColeccion } from '../core/ui.js';
import { listarColecciones, aniosDisponibles } from '../core/repo.js';
import { listarFiguras, contarFiguras, imagenesDe, guardarFigura, eliminarFigura, agregarFaltantes, marcarConseguida, FOTOS_MAX } from '../core/figuras.js';
import { prepararImagen } from '../core/imagen.js';
import { recortarFoto } from '../core/encuadre.js';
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
  let coleccionId = masReciente.id;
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

  function cambiar(p) { pestana = p; zonaForm.replaceChildren(); pintar(); }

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

  async function pintarTengo() {
    acciones.replaceChildren(h('button', { class: 'btn primario grande', text: '➕ Agregar figura', onclick: () => formulario() }));
    const figs = await listarFiguras(coleccionId, 'tengo');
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

  async function formulario(id) {
    const figs = await listarFiguras(coleccionId, 'tengo');
    const f = id ? figs.find((x) => x.id === id) : null;
    // fotos: { id } existentes o { blob, ancho, alto } nuevas; cada una con su url de vista previa
    const fotos = f ? (await imagenesDe(f.id)).map((i) => ({ id: i.id, url: urlDe(i.blob) })) : [];

    const campo = (etq, input) => h('label', { class: 'campo' }, h('span', { text: etq }), input);
    const nombre = h('input', { type: 'text', maxlength: '80', value: f?.nombre || '' });
    const descripcion = h('textarea', { maxlength: '500', rows: 3 }); descripcion.value = f?.descripcion || '';
    const chkVariante = h('input', { type: 'checkbox', checked: !!f?.esVariante });
    const selBase = h('select', {}, h('option', { value: '', text: '— Sin indicar —' }),
      figs.filter((x) => x.id !== f?.id).map((x) => h('option', { value: String(x.id), text: x.nombre })));
    selBase.value = f?.varianteDe ? String(f.varianteDe) : '';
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

    const cerrar = () => zonaForm.replaceChildren();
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
    zonaForm.scrollIntoView({ behavior: 'smooth' });
  }

  async function borrar(f) {
    if (!(await confirmar('Eliminar figura', `¿Eliminar "${f.nombre}" y sus fotos? Esta acción no se puede deshacer.`,
      { aceptar: 'Eliminar', peligro: true }))) return;
    await eliminarFigura(f.id);
    toast('Figura eliminada');
    zonaForm.replaceChildren(); pintar();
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

  cont.append(
    selectorColeccion({ colecciones, anios: await aniosDisponibles(), seleccionId: coleccionId,
      onCambio: (id) => { coleccionId = id; zonaForm.replaceChildren(); pintar(); } }),
    h('div', { class: 'pestanas' }, btnTengo, btnFalta),
    acciones, zonaForm, lista);

  return limpiarVista;
}
