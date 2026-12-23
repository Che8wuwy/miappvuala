// Reconocimiento de figuras (v2.2): cada foto tiene una "huella" (1280 números) calculada con
// MobileNetV2. Para buscar, se compara la huella de la foto nueva contra todas las de la galería.
// La huella se guarda en el registro de la imagen (campo extra, sin cambiar la base de datos)
// y no va en el respaldo: se vuelve a calcular cuando hace falta.

import * as db from './db.js';
import { RECONOCIMIENTO } from '../config.js';
import { crearSesion } from './recorte.js';

let sesionPromesa = null;
function sesion() {
  if (!sesionPromesa) {
    sesionPromesa = crearSesion(RECONOCIMIENTO.modelo, 'reconocimiento');
    sesionPromesa.catch(() => { sesionPromesa = null; });
  }
  return sesionPromesa;
}

const N = 224;

function cargarImg(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('No se pudo leer la imagen.')); };
    img.src = url;
  });
}

/** Huella de una imagen (Blob, canvas o imagen). Devuelve Float32Array normalizado. */
export async function calcularHuella(fuente) {
  const s = await sesion();
  const img = fuente instanceof Blob ? await cargarImg(fuente) : fuente;
  const w = img.naturalWidth || img.width, hgt = img.naturalHeight || img.height;
  // Centrada en un cuadro blanco, igual que las fotos recortadas de la galería
  const c = document.createElement('canvas'); c.width = N; c.height = N;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, N, N);
  const f = N / Math.max(w, hgt);
  const dw = Math.max(1, Math.round(w * f)), dh = Math.max(1, Math.round(hgt * f));
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, Math.floor((N - dw) / 2), Math.floor((N - dh) / 2), dw, dh);
  const px = ctx.getImageData(0, 0, N, N).data;
  const media = [0.485, 0.456, 0.406], desv = [0.229, 0.224, 0.225];
  const entrada = new Float32Array(3 * N * N);
  for (let i = 0, j = 0; i < px.length; i += 4, j++) {
    for (let k = 0; k < 3; k++) entrada[k * N * N + j] = (px[i + k] / 255 - media[k]) / desv[k];
  }
  const out = await s.run({ [s.inputNames[0]]: new window.ort.Tensor('float32', entrada, [1, 3, N, N]) });
  const v = Float32Array.from(out[s.outputNames[0]].data);
  let n = 0; for (const x of v) n += x * x;
  n = Math.sqrt(n) || 1;
  for (let i = 0; i < v.length; i++) v[i] /= n;
  return v;
}

function similitud(a, b) {
  let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

/**
 * Busca en TODAS las colecciones (menos las archivadas). Calcula primero las huellas que falten (la primera vez tarda más).
 * Devuelve las figuras más parecidas: [{ figura, imagen, coleccion, similitud }].
 */
export async function buscarParecidas(huella, { max = 3, onProgreso } = {}) {
  const colecciones = new Map((await db.todos('colecciones')).filter((c) => !c.archivada).map((c) => [c.id, c]));
  const figuras = (await db.todos('figuras')).filter((f) => f.tipo === 'tengo' && colecciones.has(f.coleccionId));
  const porId = new Map(figuras.map((f) => [f.id, f]));
  const imagenes = (await db.todos('imagenes')).filter((i) => porId.has(i.figuraId) && i.blob);

  const faltan = imagenes.filter((i) => !(i.huella instanceof Float32Array) || i.huella.length !== huella.length);
  for (const [k, im] of faltan.entries()) {
    onProgreso?.(k + 1, faltan.length);
    try {
      im.huella = await calcularHuella(im.sola || im.blob); // la figura sola se compara sobre blanco, sin importar el fondo elegido
      await db.guardar('imagenes', im);
    } catch (_) { im.huella = null; }
  }

  const mejor = new Map(); // figuraId -> { similitud, imagen }
  for (const im of imagenes) {
    if (!im.huella) continue;
    const s = similitud(huella, im.huella);
    const previo = mejor.get(im.figuraId);
    if (!previo || s > previo.similitud) mejor.set(im.figuraId, { similitud: s, imagen: im });
  }
  return [...mejor.entries()]
    .map(([id, m]) => ({ figura: porId.get(id), imagen: m.imagen, coleccion: colecciones.get(porId.get(id).coleccionId), similitud: m.similitud }))
    .sort((a, b) => b.similitud - a.similitud)
    .slice(0, max);
}
