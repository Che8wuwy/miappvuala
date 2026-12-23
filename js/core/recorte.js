// Quitar el fondo de una foto con el modelo U²-Net (u2netp), 100% en el celular.
// Flujo: recorte del recuadro -> modelo (320x320) -> limpieza de la máscara -> figura sobre fondo blanco.

import { RECORTE } from '../config.js';
import { componer, guardarTransparente, FONDO_DEFAULT } from './fondos.js';

let sesionPromesa = null;

function cargarScript(src) {
  return new Promise((resolve, reject) => {
    if (window.ort) return resolve();
    const s = document.createElement('script');
    s.src = src; s.onload = resolve; s.onerror = () => reject(new Error('No se pudo cargar el recortador.'));
    document.head.append(s);
  });
}

/** Carga el motor ONNX Runtime una sola vez (lo comparten el recorte y el reconocimiento). */
export async function cargarOrt() {
  await cargarScript(RECORTE.script);
  const ort = window.ort;
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;
  ort.env.wasm.simd = true;
  ort.env.wasm.wasmPaths = new URL(RECORTE.carpeta, location.href).href;
  return ort;
}

/** Crea una sesión para un modelo .onnx guardado en la app. */
export async function crearSesion(ruta, nombre) {
  const ort = await cargarOrt();
  const r = await fetch(ruta);
  if (!r.ok) throw new Error(`No se encontró el modelo de ${nombre}.`);
  return ort.InferenceSession.create(await r.arrayBuffer(), { executionProviders: ['wasm'] });
}

/** Carga el modelo una sola vez (queda guardado para usarse sin internet). */
export function prepararRecorte() {
  if (sesionPromesa) return sesionPromesa;
  sesionPromesa = crearSesion(RECORTE.modelo, 'recorte');
  sesionPromesa.catch(() => { sesionPromesa = null; });
  return sesionPromesa;
}

const N = 320; // tamaño de entrada del modelo

/**
 * img: HTMLImageElement ya cargada (o un canvas). rect: { x, y, w, h } en píxeles de la imagen.
 * Devuelve { blob, sola, fondo, ancho, alto }: la figura sobre el color de fondo (blob, JPEG) y la
 * figura sola con fondo transparente (sola), ajustadas a su contorno.
 */
export async function quitarFondo(img, rect, fondo = FONDO_DEFAULT) {
  const sesion = await prepararRecorte();
  const ort = window.ort;

  // 1) Recorte del recuadro
  const cw = Math.max(1, Math.round(rect.w)), ch = Math.max(1, Math.round(rect.h));
  const rec = document.createElement('canvas'); rec.width = cw; rec.height = ch;
  rec.getContext('2d').drawImage(img, rect.x, rect.y, rect.w, rect.h, 0, 0, cw, ch);

  // 2) Entrada del modelo: 320x320, escala al máximo y normalización ImageNet
  const pe = document.createElement('canvas'); pe.width = N; pe.height = N;
  const pctx = pe.getContext('2d', { willReadFrequently: true });
  pctx.drawImage(rec, 0, 0, N, N);
  const px = pctx.getImageData(0, 0, N, N).data;
  let max = 1;
  for (let i = 0; i < px.length; i += 4) max = Math.max(max, px[i], px[i + 1], px[i + 2]);
  const media = [0.485, 0.456, 0.406], desv = [0.229, 0.224, 0.225];
  const entrada = new Float32Array(3 * N * N);
  for (let i = 0, j = 0; i < px.length; i += 4, j++) {
    for (let c = 0; c < 3; c++) entrada[c * N * N + j] = (px[i + c] / max - media[c]) / desv[c];
  }
  const salida = await sesion.run({ [sesion.inputNames[0]]: new ort.Tensor('float32', entrada, [1, 3, N, N]) });
  const m = salida[sesion.outputNames[0]].data;

  // 3) Limpieza de la máscara: contraste, quitar manchas sueltas
  let lo = Infinity, hi = -Infinity;
  for (const v of m) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const a = new Float32Array(N * N);
  for (let i = 0; i < a.length; i++) a[i] = Math.min(1, Math.max(0, ((m[i] - lo) / (hi - lo || 1) - 0.35) / 0.4));
  const etiqueta = new Int32Array(N * N), tam = [0];
  for (let i = 0; i < a.length; i++) {
    if (a[i] <= 0.5 || etiqueta[i]) continue;
    const id = tam.length; let n = 0; const pila = [i]; etiqueta[i] = id;
    while (pila.length) {
      const p = pila.pop(); n++;
      const x = p % N, y = (p / N) | 0;
      for (const q of [x > 0 ? p - 1 : -1, x < N - 1 ? p + 1 : -1, y > 0 ? p - N : -1, y < N - 1 ? p + N : -1]) {
        if (q >= 0 && !etiqueta[q] && a[q] > 0.5) { etiqueta[q] = id; pila.push(q); }
      }
    }
    tam.push(n);
  }
  const mayor = Math.max(0, ...tam);
  if (mayor < N * N * 0.005) throw new Error('No se detectó la figura. Ajusta el recuadro o usa la foto original.');
  const sirve = tam.map((n) => n >= mayor * 0.02);
  const conservar = new Uint8Array(N * N);
  for (let i = 0; i < a.length; i++) {
    if (!sirve[etiqueta[i]] || !etiqueta[i]) continue;
    const x = i % N, y = (i / N) | 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx >= 0 && yy >= 0 && xx < N && yy < N) conservar[yy * N + xx] = 1;
    }
  }
  let x0 = N, y0 = N, x1 = -1, y1 = -1;
  const mk = document.createElement('canvas'); mk.width = N; mk.height = N;
  const mctx = mk.getContext('2d');
  const md = mctx.createImageData(N, N);
  for (let i = 0; i < a.length; i++) {
    const v = conservar[i] ? a[i] : 0;
    md.data[i * 4 + 3] = Math.round(v * 255);
    if (v > 0.5) { const x = i % N, y = (i / N) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  mctx.putImageData(md, 0, 0);

  // 4) Aplicar la máscara a tamaño real; la figura queda sola (transparente) y luego se pega sobre el color
  const fig = document.createElement('canvas'); fig.width = cw; fig.height = ch;
  const fctx = fig.getContext('2d');
  fctx.drawImage(rec, 0, 0);
  fctx.globalCompositeOperation = 'destination-in';
  fctx.imageSmoothingQuality = 'high';
  fctx.drawImage(mk, 0, 0, cw, ch);

  const sx = cw / N, sy = ch / N;
  const bx = x0 * sx, by = y0 * sy, bw = (x1 - x0 + 1) * sx, bh = (y1 - y0 + 1) * sy;
  const margen = Math.round(Math.max(bw, bh) * 0.06);
  const ancho = Math.round(bw) + 2 * margen, alto = Math.round(bh) + 2 * margen;
  const out = document.createElement('canvas'); out.width = ancho; out.height = alto;
  out.getContext('2d').drawImage(fig, bx, by, bw, bh, margen, margen, Math.round(bw), Math.round(bh));
  const sola = await guardarTransparente(out);
  const { blob } = await componer(out, fondo);
  return { blob, sola, fondo, ancho, alto };
}
