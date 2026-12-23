import { h, toast, confirmar, cargando, elegir } from '../core/ui.js';
import { ajustes, cambiarAjuste } from '../core/tema.js';
import { exportarRespaldo, importarRespaldo, estimarRespaldo } from '../core/datos.js';
import { tamanoLegible } from '../core/imagen.js';
import * as db from '../core/db.js';
import { APP_NOMBRE, APP_VERSION, COLORES, CODIGO_MIN, CODIGO_MAX } from '../config.js';
import { normalizarFormato, describirFormato, ejemploFormato } from '../core/formato.js';

export const titulo = 'Configuración';

export async function render(cont) {
  const interruptor = (texto, clave, ayuda) => h('label', { class: 'check' },
    h('input', { type: 'checkbox', checked: !!ajustes[clave], onchange: (e) => cambiarAjuste(clave, e.target.checked) }),
    h('span', {}, texto, ayuda ? h('small', { class: 'nota bloque', text: ayuda }) : null));

  const colores = h('div', { class: 'colores' }, COLORES.map((c) => {
    const b = h('button', { class: 'color' + (ajustes.colorPrincipal === c ? ' activo' : ''), 'aria-label': 'Color ' + c,
      onclick: () => { cambiarAjuste('colorPrincipal', c); colores.querySelectorAll('.color').forEach((x) => x.classList.toggle('activo', x === b)); } });
    b.style.background = c;
    return b;
  }));

  const valorLetra = h('span', { text: ajustes.tamanoLetra + '%' });
  const letra = h('input', { type: 'range', min: '85', max: '140', step: '5', value: String(ajustes.tamanoLetra),
    oninput: (e) => { valorLetra.textContent = e.target.value + '%'; cambiarAjuste('tamanoLetra', Number(e.target.value)); } });

  const archivo = h('input', { type: 'file', accept: 'application/json,.json', class: 'oculto',
    onchange: async (e) => {
      const f = e.target.files[0]; e.target.value = '';
      if (!f) return;
      if (!(await confirmar('Importar respaldo', 'Se SUMARÁN las colecciones, códigos y figuras del archivo a lo que ya tienes. No se borra nada.', { aceptar: 'Importar' }))) return;
      const c = cargando('Importando…');
      try {
        const r = await importarRespaldo(f);
        toast(`Importado: ${r.nuevasCol} colección(es), ${r.nuevosCod} código(s), ${r.nuevasFig} figura(s) con ${r.nuevasImg} imagen(es), ${r.nuevasCat} categoría(s). Códigos repetidos omitidos: ${r.repetidos}.`, 5000);
      } catch (err) { toast(err.message, 4000); } finally { c.cerrar(); }
    } });

  const espacio = h('div', { class: 'espacio' }, h('p', { class: 'nota', text: 'Calculando espacio…' }));
  const offline = h('p', { class: 'nota', text: 'Revisando modo sin internet…' });
  (async () => {
    try {
      const r = await caches.match('./__estado-offline.json');
      if (!r) { offline.textContent = '⚠️ Modo sin internet: aún no está listo. Abre la app con internet, espera unos segundos y vuelve a revisar.'; return; }
      const e = await r.json();
      offline.textContent = e.faltan.length
        ? `⚠️ Modo sin internet incompleto: faltan ${e.faltan.length} de ${e.total} archivos (${e.faltan.join(', ')}). Revisa que estén subidos a GitHub.`
        : `✅ Modo sin internet listo (${e.guardados} archivos guardados).`;
    } catch { offline.textContent = '⚠️ No se pudo revisar el modo sin internet.'; }
  })();
  calcularEspacio(espacio);

  cont.append(
    h('section', { class: 'panel' }, h('h2', { text: 'Apariencia' }),
      interruptor('Modo oscuro', 'modoOscuro'),
      h('p', { text: 'Color principal' }), colores,
      h('label', { class: 'campo' }, h('span', {}, 'Tamaño de letra: ', valorLetra), letra)),
    h('section', { class: 'panel' }, h('h2', { text: 'Opciones' }),
      interruptor('Permitir archivar colecciones', 'permitirArchivar', 'Deshabilitado por seguridad. Archivar oculta la colección pero no borra sus códigos.'),
      interruptor('Vibrar al verificar un código', 'vibrar')),
    seccionFormato(),
    h('section', { class: 'panel' }, h('h2', { text: 'Respaldo de datos' }),
      h('p', { class: 'nota', text: 'Tus datos viven solo en este celular. Si borras los datos de Chrome o cambias de teléfono, se pierden. Haz un respaldo de vez en cuando y guárdalo en Drive o en tu PC.' }),
      h('div', { class: 'fila-botones' },
        h('button', { class: 'btn primario', text: '⬇️ Exportar respaldo', onclick: respaldar }),
        h('button', { class: 'btn secundario', text: '⬆️ Importar respaldo', onclick: () => archivo.click() })),
      archivo, offline),
    h('section', { class: 'panel' }, h('h2', { text: 'Espacio usado' }), espacio),
    h('section', { class: 'panel' }, h('h2', { text: 'Acerca de' }),
      h('p', {}, h('strong', { text: APP_NOMBRE }), ` · versión ${APP_VERSION}`),
      h('p', { class: 'nota', text: 'Registra los códigos de lote de las bolsas Vuala por colección y avisa si un código ya se registró. Lleva la galería de tus figuras y las que te faltan.' }),
      h('p', { class: 'nota', text: `Códigos aceptados: de ${CODIGO_MIN} a ${CODIGO_MAX} letras y números.` }),
      h('p', { class: 'nota', text: 'Funciona sin internet. No envía datos a ningún servidor. Lector de texto: Tesseract.js (licencia Apache 2.0). Recorte de fondo: ONNX Runtime (MIT) y modelo U²-Net (Apache 2.0). Reconocimiento: MobileNetV2 (Apache 2.0).' })),
  );
}

/** Cuánto ocupa la app en el celular: fotos, datos y la copia para usar sin internet. */
async function calcularEspacio(cont) {
  try {
    const [imgs, figs, cols, cods] = await Promise.all(['imagenes', 'figuras', 'colecciones', 'codigos'].map((s) => db.todos(s)));
    const tipo = new Map(figs.map((f) => [f.id, f.tipo]));
    let galeria = 0, nGal = 0, faltan = 0, nFal = 0;
    for (const im of imgs) {
      const b = (im.blob?.size || 0) + (im.sola?.size || 0);
      if (tipo.get(im.figuraId) === 'falta') { faltan += b; nFal++; } else { galeria += b; nGal++; }
    }
    const nFig = figs.filter((f) => f.tipo === 'tengo').length;
    const datos = JSON.stringify([cols, cods, figs]).length + nGal * 5200 + nFal * 5200; // huellas incluidas aprox.
    const est = await navigator.storage?.estimate?.().catch(() => null);
    const persistente = await navigator.storage?.persisted?.().catch(() => false);
    const usado = est?.usage || 0;
    const appSinInternet = est?.usageDetails?.caches ?? Math.max(0, usado - galeria - faltan - datos);
    const libre = est?.quota ? Math.max(0, est.quota - usado) : null;

    const fila = (etq, valor, detalle) => h('div', { class: 'espacio-fila' },
      h('span', {}, etq, detalle ? h('small', { class: 'nota', text: ' ' + detalle }) : null), h('strong', { text: valor }));
    const barra = (p) => { const r = h('div'); r.style.width = Math.max(1, p) + '%'; return h('div', { class: 'barra-espacio', title: `${p.toFixed(1)}% usado` }, r); };
    const pct = est?.quota ? Math.min(100, (usado / est.quota) * 100) : 0;
    cont.replaceChildren(
      fila('🧸 Fotos de la galería', tamanoLegible(galeria), `(${nGal} foto(s) de ${nFig} figura(s))`),
      fila('📋 Imágenes de faltantes', tamanoLegible(faltan), `(${nFal})`),
      fila('🗂️ Colecciones, códigos y datos de figuras', tamanoLegible(datos), `(${cods.length} código(s))`),
      fila('📦 App guardada para usar sin internet', tamanoLegible(appSinInternet)),
      h('hr'),
      fila('Total usado por la app', usado ? tamanoLegible(usado) : 'No disponible'),
      libre != null ? fila('Disponible para la app', tamanoLegible(libre)) : '',
      est?.quota ? barra(pct) : '',
      h('p', { class: 'nota', text: `Protección contra borrado automático: ${persistente ? 'activa ✅' : 'no concedida ⚠️ (Android podría borrar los datos si se llena el celular; haz respaldos)'}` }),
      h('p', { class: 'nota', text: 'Los tamaños son aproximados. "Disponible" es lo que Chrome le permite usar a la app, no el espacio libre total del celular.' }));
  } catch {
    cont.replaceChildren(h('p', { class: 'nota', text: '⚠️ No se pudo calcular el espacio usado.' }));
  }
}

async function respaldar() {
  const e = await estimarRespaldo();
  const opcion = await elegir('Exportar respaldo',
    `Tienes ${e.figuras} figura(s) en galería y ${e.faltantes} faltante(s), con ${e.imagenes} imagen(es). Los tamaños son aproximados.`,
    [
      { valor: 'con', clase: 'primario', texto: `Con imágenes (~${tamanoLegible(e.conImagenes)})`, detalle: 'Todo: colecciones, códigos, galería con fotos y faltantes.' },
      { valor: 'sin', texto: `Sin imágenes (~${tamanoLegible(e.sinImagenes)})`, detalle: 'Colecciones, códigos y datos de la galería (nombre, descripción, variante). No incluye fotos ni faltantes.' },
    ]);
  if (!opcion) return;
  const c = cargando('Generando respaldo…');
  try { await exportarRespaldo({ conImagenes: opcion === 'con' }); toast('Respaldo generado'); }
  catch (err) { toast('No se pudo generar: ' + err.message, 4000); }
  finally { c.cerrar(); }
}

/** Formato del código: L = letra, N = número, ? = cualquiera. Vacío = sin formato. */
function seccionFormato() {
  const entrada = h('input', { type: 'text', class: 'codigo-input formato-input', maxlength: '12', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', value: ajustes.formatoCodigo || '', 'aria-label': 'Formato del código' });
  const desc = h('p', { class: 'nota' });
  const pintar = () => { const f = normalizarFormato(entrada.value); desc.textContent = f ? `Ejemplo: ${ejemploFormato(f)} · ${describirFormato(f)}` : describirFormato(''); };
  entrada.addEventListener('input', () => { entrada.value = normalizarFormato(entrada.value); pintar(); });
  entrada.addEventListener('change', () => { cambiarAjuste('formatoCodigo', normalizarFormato(entrada.value)); toast('Formato guardado'); });
  pintar();
  return h('section', { class: 'panel' }, h('h2', { text: 'Formato del código' }),
    h('p', { class: 'nota', text: 'Usa L = letra, N = número, ? = letra o número. Con formato, la app corrige sola confusiones como 0/O, 5/S, 8/B y avisa si un código no coincide. Déjalo vacío para no usar formato.' }),
    entrada, desc,
    h('div', { class: 'fila-botones' },
      h('button', { class: 'btn secundario', text: 'Restablecer LLLLNNLLL', onclick: () => { entrada.value = 'LLLLNNLLL'; pintar(); cambiarAjuste('formatoCodigo', 'LLLLNNLLL'); toast('Formato guardado'); } })));
}
