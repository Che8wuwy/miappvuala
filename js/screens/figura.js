// Vista grande de una figura (v2.4): sus fotos van cambiando solas (como si girara),
// arriba a la derecha "Colección (año) / Figura (variante)" y el botón Editar.
// Se regresa con la flecha ← del encabezado. En pantalla completa puede girar con el celular.

import { h } from '../core/ui.js';
import { obtenerFigura, imagenesDe } from '../core/figuras.js';
import { listarColecciones } from '../core/repo.js';

export const titulo = 'Figura';

const CAMBIO_FOTO_MS = 1200; // misma velocidad que la galería

export async function render(cont, params = {}) {
  const f = await obtenerFigura(params.id);
  if (!f || f.tipo !== 'tengo') {
    cont.append(h('p', { class: 'vacio', text: 'No se encontró la figura.' }));
    return;
  }
  const col = (await listarColecciones()).find((c) => c.id === f.coleccionId);
  const imgs = await imagenesDe(f.id);
  const urls = imgs.map((i) => URL.createObjectURL(i.blob));

  const img = h('img', { class: 'vista-img', alt: f.nombre, src: urls[0] || '' });
  let timer = null;
  if (urls.length > 1) {
    let k = 0;
    timer = setInterval(() => { k = (k + 1) % urls.length; img.src = urls[k]; }, CAMBIO_FOTO_MS);
  }

  const rotulo = `${col ? `${col.nombre} (${col.anio})` : ''} / ${f.nombre}${f.esVariante ? ' (variante)' : ''}`;
  cont.append(h('div', { class: 'vista-grande' },
    h('p', { class: 'vista-rotulo', text: rotulo }),
    urls.length ? img : h('div', { class: 'vista-img sin-img', text: '🧸' }),
    h('div', { class: 'fila-botones' },
      h('button', { class: 'btn primario', text: '✏️ Editar', onclick: () => {
        // Reemplaza la vista grande en el historial: la flecha ← regresa directo a la galería
        location.replace(`#/figuras?c=${f.coleccionId}&editar=${f.id}`);
      } }))));

  // Permitir girar con el celular mientras se ve la figura (solo funciona en pantalla completa)
  try { if (document.fullscreenElement) await screen.orientation?.lock?.('any'); } catch (_) { /* no soportado */ }
  document.body.classList.add('en-vista-grande');

  return () => {
    clearInterval(timer);
    urls.forEach((u) => URL.revokeObjectURL(u));
    document.body.classList.remove('en-vista-grande');
    try { screen.orientation?.unlock?.(); } catch (_) { /* nada */ }
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  };
}
