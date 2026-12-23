// Ventana para encuadrar la figura con el dedo, quitar el fondo y revisar el resultado.
// recortarFoto(foto) -> foto recortada, la original (si se elige) o null (si se cancela).
// cambiarFondoFoto(foto) -> la misma figura sobre otro color de fondo, o null (v2.4).

import { h, confirmar } from './ui.js';
import { quitarFondo, prepararRecorte } from './recorte.js';
import { FONDOS, fondoDe, fondoSeleccionado, componer, contornoSeParece } from './fondos.js';

/** Si el contorno se confunde con el fondo, avisa (no lo impide). true = seguir. */
async function confirmarContraste(sola, clave) {
  let parecido = false;
  try { parecido = await contornoSeParece(sola, clave); } catch (_) { /* si no se puede revisar, no se avisa */ }
  if (!parecido) return true;
  return confirmar('Fondo parecido a la figura',
    `El fondo ${fondoDe(clave).nombre} se parece al color del contorno de la figura y puede hacer que no se vea bien. No se recomienda, pero puedes usarlo.`,
    { aceptar: 'Confirmar', cancelar: 'Cancelar' });
}

function cargarImg(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('No se pudo leer la imagen.')); };
    img.src = url;
  });
}

const esperarPintado = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 30)));

export async function recortarFoto(foto, { fondo: colorFondo = fondoSeleccionado() } = {}) {
  prepararRecorte().catch(() => {}); // empieza a cargar el modelo mientras se encuadra
  const { img, url } = await cargarImg(foto.blob);
  const W = img.naturalWidth, H = img.naturalHeight;
  // Recuadro en proporciones (0 a 1) de la imagen
  const r = { x: 0.06, y: 0.06, w: 0.88, h: 0.88 };

  return new Promise((resolve) => {
    const urls = [url];
    const terminar = (v) => { fondo.remove(); urls.forEach((u) => URL.revokeObjectURL(u)); resolve(v); };

    const vista = h('img', { class: 'encuadre-img', src: url, alt: 'Foto a recortar', draggable: false });
    const caja = h('div', { class: 'encuadre-caja' },
      ['nw', 'ne', 'sw', 'se'].map((p) => h('span', { class: 'asa asa-' + p, 'data-asa': p })));
    const lienzo = h('div', { class: 'encuadre-lienzo' }, vista, caja);
    const ayuda = h('p', { class: 'encuadre-ayuda', text: 'Ajusta el recuadro alrededor de la figura (arrastra las esquinas o el centro).' });
    const botones = h('div', { class: 'fila-botones' });
    const fondo = h('div', { class: 'encuadre' }, h('div', { class: 'encuadre-panel' }, ayuda, lienzo, botones));
    document.body.append(fondo);

    const pintarCaja = () => {
      caja.style.left = r.x * 100 + '%'; caja.style.top = r.y * 100 + '%';
      caja.style.width = r.w * 100 + '%'; caja.style.height = r.h * 100 + '%';
    };
    pintarCaja();

    // Arrastre con el dedo (o mouse)
    let arrastre = null;
    const MIN = 0.08;
    lienzo.addEventListener('pointerdown', (e) => {
      if (caja.hidden) return;
      const b = lienzo.getBoundingClientRect();
      const px = (e.clientX - b.left) / b.width, py = (e.clientY - b.top) / b.height;
      let modo = e.target.dataset.asa;
      if (!modo) {
        const dentro = px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
        if (!dentro) return;
        modo = 'mover';
      }
      arrastre = { modo, px, py, r0: { ...r }, b };
      lienzo.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    lienzo.addEventListener('pointermove', (e) => {
      if (!arrastre) return;
      const { modo, r0, b } = arrastre;
      const dx = (e.clientX - b.left) / b.width - arrastre.px, dy = (e.clientY - b.top) / b.height - arrastre.py;
      const lim = (v, a, z) => Math.min(z, Math.max(a, v));
      if (modo === 'mover') {
        r.x = lim(r0.x + dx, 0, 1 - r0.w); r.y = lim(r0.y + dy, 0, 1 - r0.h);
      } else {
        let x0 = r0.x, y0 = r0.y, x1 = r0.x + r0.w, y1 = r0.y + r0.h;
        if (modo.includes('w')) x0 = lim(x0 + dx, 0, x1 - MIN);
        if (modo.includes('e')) x1 = lim(x1 + dx, x0 + MIN, 1);
        if (modo.includes('n')) y0 = lim(y0 + dy, 0, y1 - MIN);
        if (modo.includes('s')) y1 = lim(y1 + dy, y0 + MIN, 1);
        Object.assign(r, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
      }
      pintarCaja();
    });
    const soltar = () => { arrastre = null; };
    lienzo.addEventListener('pointerup', soltar);
    lienzo.addEventListener('pointercancel', soltar);

    const boton = (texto, clase, fn) => h('button', { type: 'button', class: 'btn ' + clase, text: texto, onclick: fn });

    function paso1() {
      ayuda.textContent = 'Ajusta el recuadro alrededor de la figura (arrastra las esquinas o el centro).';
      vista.src = url; caja.hidden = false;
      botones.replaceChildren(
        boton('Descartar', 'secundario', () => terminar(null)),
        boton('Usar original', 'secundario', () => terminar(foto)),
        boton('✂️ Quitar fondo', 'primario', recortar));
    }

    async function recortar() {
      ayuda.textContent = 'Quitando el fondo… (la primera vez tarda un poco más)';
      botones.querySelectorAll('button').forEach((b) => { b.disabled = true; });
      await esperarPintado();
      try {
        const res = await quitarFondo(img, { x: r.x * W, y: r.y * H, w: r.w * W, h: r.h * H }, colorFondo);
        const u = URL.createObjectURL(res.blob); urls.push(u);
        vista.src = u; caja.hidden = true;
        ayuda.textContent = '¿Cómo quedó? Puedes usar el recorte, repetirlo con otro recuadro o quedarte con la original.';
        botones.replaceChildren(
          boton('Repetir', 'secundario', paso1),
          boton('Usar original', 'secundario', () => terminar(foto)),
          boton('✔ Usar recorte', 'primario', async () => { if (await confirmarContraste(res.sola, colorFondo)) terminar(res); }));
      } catch (err) {
        ayuda.textContent = '⚠️ ' + err.message;
        botones.replaceChildren(
          boton('Repetir', 'secundario', paso1),
          boton('Usar original', 'primario', () => terminar(foto)));
      }
    }
    paso1();
  });
}

/**
 * Cambiar el fondo de una foto ya tomada, una por una. Si la foto no tiene guardada la figura sola
 * (fotos de antes de la v2.4 o "Usar original"), primero se vuelve a detectar la figura.
 * foto: { blob, sola? , fondo? }. Devuelve { blob, sola, fondo, ancho, alto } o null.
 */
export async function cambiarFondoFoto(foto) {
  prepararRecorte().catch(() => {});
  return new Promise((resolve) => {
    const urls = [];
    const url = (b) => { const u = URL.createObjectURL(b); urls.push(u); return u; };
    const terminar = (v) => { fondo.remove(); urls.forEach((u) => URL.revokeObjectURL(u)); resolve(v); };
    const vista = h('img', { class: 'encuadre-img', alt: 'Vista previa', src: url(foto.blob) });
    const ayuda = h('p', { class: 'encuadre-ayuda', text: foto.sola ? 'Elige el color de fondo.' : 'Detectando la figura…' });
    const chips = h('div', { class: 'chips-fondo' });
    const btnAplicar = h('button', { type: 'button', class: 'btn primario', text: '✔ Aplicar', disabled: true });
    const fondo = h('div', { class: 'encuadre' }, h('div', { class: 'encuadre-panel' }, ayuda,
      h('div', { class: 'encuadre-lienzo' }, vista), chips,
      h('div', { class: 'fila-botones' }, h('button', { type: 'button', class: 'btn secundario', text: 'Cancelar', onclick: () => terminar(null) }), btnAplicar)));
    document.body.append(fondo);

    let sola = foto.sola || null;
    let elegido = foto.fondo || null;
    let resultado = null;

    async function probar(clave) {
      elegido = clave;
      chips.querySelectorAll('button').forEach((b) => b.classList.toggle('activo', b.dataset.clave === clave));
      const r = await componer(sola, clave);
      resultado = { blob: r.blob, sola, fondo: clave, ancho: r.ancho, alto: r.alto };
      vista.src = url(r.blob);
      btnAplicar.disabled = false;
    }
    function pintarChips() {
      chips.replaceChildren(...FONDOS.map((f) => h('button', { type: 'button', class: 'chip-fondo', 'data-clave': f.clave, title: f.nombre, onclick: () => probar(f.clave) },
        h('span', { class: 'muestra-color' }), h('span', { text: f.nombre }))));
      chips.querySelectorAll('.muestra-color').forEach((m, i) => { m.style.background = FONDOS[i].color; });
    }
    btnAplicar.onclick = async () => { if (resultado && await confirmarContraste(sola, elegido)) terminar(resultado); };

    (async () => {
      try {
        if (!sola) {
          await new Promise((r) => setTimeout(r, 30));
          const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('No se pudo leer la imagen.')); i.src = vista.src; });
          const r = await quitarFondo(img, { x: 0, y: 0, w: img.naturalWidth, h: img.naturalHeight });
          sola = r.sola;
          ayuda.textContent = 'Figura detectada. Elige el color de fondo y revisa que la figura esté completa.';
        }
        pintarChips();
        if (elegido) chips.querySelector(`[data-clave="${elegido}"]`)?.classList.add('activo');
      } catch (err) {
        ayuda.textContent = '⚠️ ' + err.message + ' Prueba con el botón ✂️ para recortarla de nuevo.';
      }
    })();
  });
}
