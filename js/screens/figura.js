// Vista grande de una figura (v2.4/v2.5).
//  - Las tengo: sus fotos van cambiando solas (como si girara); botón Editar.
//  - Me faltan: su imagen; botón "Ya la conseguí" (la borra por completo y pasa a la siguiente).
// Arriba a la derecha: "Colección (año) / Figura (variante)" o "Colección (año) / Me falta".
// Con el dedo: hacia la izquierda la siguiente, hacia la derecha la anterior (se detiene en los extremos),
// en el mismo orden que la galería. La flecha ← del encabezado regresa a la lista.
// En pantalla completa puede girar con el celular.

import { h, toast, confirmar } from '../core/ui.js';
import { obtenerFigura, imagenesDe, listarFiguras, marcarConseguida } from '../core/figuras.js';
import { listarColecciones } from '../core/repo.js';
import { leerSecuencia } from '../core/secuencia.js';

export const titulo = 'Figura';

const CAMBIO_FOTO_MS = 1200; // misma velocidad que la galería
const DISTANCIA_MIN = 60;    // px que hay que arrastrar para cambiar de figura

export async function render(cont, params = {}) {
  const primera = await obtenerFigura(params.id);
  if (!primera) { cont.append(h('p', { class: 'vacio', text: 'No se encontró la figura.' })); return; }
  const tipo = primera.tipo;
  const col = (await listarColecciones()).find((c) => c.id === primera.coleccionId);
  const nombreCol = col ? `${col.nombre} (${col.anio})` : '';

  // Orden para recorrer: el que tenía la galería; si no hay (se abrió directo), uno por defecto
  const s = leerSecuencia();
  let ids = s.tipo === tipo && s.coleccionId === primera.coleccionId && s.ids.includes(primera.id) ? [...s.ids] : null;
  if (!ids) {
    const figs = await listarFiguras(primera.coleccionId, tipo);
    if (tipo === 'tengo') figs.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base', numeric: true }));
    ids = figs.map((f) => f.id);
  }
  let pos = Math.max(0, ids.indexOf(primera.id));

  const zona = h('div', { class: 'vista-grande' });
  cont.append(zona);
  let timer = null, urls = [];
  const limpiarFotos = () => { clearInterval(timer); timer = null; urls.forEach((u) => URL.revokeObjectURL(u)); urls = []; };

  async function mostrar(direccion = 0) {
    const f = await obtenerFigura(ids[pos]);
    if (!f) return;
    limpiarFotos();
    const imgs = await imagenesDe(f.id);
    urls = imgs.map((i) => URL.createObjectURL(i.blob));
    const img = h('img', { class: 'vista-img', alt: f.nombre || 'Figura faltante', src: urls[0] || '', draggable: false });
    if (urls.length > 1) {
      let k = 0;
      timer = setInterval(() => { k = (k + 1) % urls.length; img.src = urls[k]; }, CAMBIO_FOTO_MS);
    }
    const rotulo = tipo === 'tengo' ? `${nombreCol} / ${f.nombre}${f.esVariante ? ' (variante)' : ''}` : `${nombreCol} / Me falta`;
    const boton = tipo === 'tengo'
      ? h('button', { class: 'btn primario', text: '✏️ Editar', onclick: () => {
        // Reemplaza la vista grande en el historial: la flecha ← regresa directo a la galería
        location.replace(`#/figuras?c=${f.coleccionId}&editar=${f.id}`);
      } })
      : h('button', { class: 'btn primario', text: '✅ Ya la conseguí', onclick: () => conseguida(f) });
    zona.replaceChildren(
      h('p', { class: 'vista-rotulo', text: rotulo }),
      urls.length ? img : h('div', { class: 'vista-img sin-img', text: '🧸' }),
      h('div', { class: 'fila-botones' }, boton));
    if (direccion) { zona.classList.remove('entra-izq', 'entra-der'); void zona.offsetWidth; zona.classList.add(direccion > 0 ? 'entra-der' : 'entra-izq'); }
    // La dirección apunta a la figura que se ve, sin agregar pasos al historial
    history.replaceState(null, '', `#/figura?id=${f.id}`);
  }

  async function conseguida(f) {
    if (!(await confirmar('¿Ya la conseguiste?', 'La imagen se quitará de la lista de faltantes. Esta acción no se puede deshacer.',
      { aceptar: 'Sí, ya la tengo' }))) return;
    await marcarConseguida(f.id);
    toast('Quitada de faltantes');
    ids.splice(pos, 1);
    if (!ids.length) { history.back(); return; }   // ya no quedan: regresa a la lista
    if (pos >= ids.length) pos = ids.length - 1;   // era la última: muestra la anterior
    mostrar(1);
  }

  // Arrastrar con el dedo (sin que la imagen se "agarre" para soltarla en otro lado)
  zona.addEventListener('dragstart', (e) => e.preventDefault());
  let inicio = null;
  zona.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; inicio = { x: e.clientX, y: e.clientY }; });
  zona.addEventListener('pointercancel', () => { inicio = null; });
  zona.addEventListener('pointerup', (e) => {
    if (!inicio) return;
    const dx = e.clientX - inicio.x, dy = e.clientY - inicio.y;
    inicio = null;
    if (Math.abs(dx) < DISTANCIA_MIN || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    if (dx < 0 && pos < ids.length - 1) { pos++; mostrar(1); }   // hacia la izquierda: siguiente
    else if (dx > 0 && pos > 0) { pos--; mostrar(-1); }          // hacia la derecha: anterior
  });

  await mostrar();

  // Permitir girar con el celular mientras se ve la figura (solo funciona en pantalla completa)
  try { if (document.fullscreenElement) await screen.orientation?.lock?.('any'); } catch (_) { /* no soportado */ }
  document.body.classList.add('en-vista-grande');

  return () => {
    limpiarFotos();
    document.body.classList.remove('en-vista-grande');
    try { screen.orientation?.unlock?.(); } catch (_) { /* nada */ }
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  };
}
