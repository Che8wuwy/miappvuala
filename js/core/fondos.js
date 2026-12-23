// Fondos de color para las fotos recortadas (v2.4).
// La figura recortada se guarda sola, con fondo transparente (campo "sola" de la imagen),
// y la foto que se ve (campo "blob") es esa figura pegada sobre el color elegido.

export const FONDOS = [ // en orden alfabético; Blanco es el de siempre
  { clave: 'azul-marino', nombre: 'Azul marino', color: '#1f2a5a' },
  { clave: 'blanco', nombre: 'Blanco', color: '#ffffff' },
  { clave: 'cafe', nombre: 'Café', color: '#6b4423' },
  { clave: 'gris', nombre: 'Gris', color: '#9e9e9e' },
  { clave: 'morado', nombre: 'Morado', color: '#7b3fa0' },
  { clave: 'naranja', nombre: 'Naranja', color: '#f57c00' },
  { clave: 'negro', nombre: 'Negro', color: '#111111' },
  { clave: 'rosa', nombre: 'Rosa', color: '#f48fb1' },
  { clave: 'verde', nombre: 'Verde', color: '#2e9e4f' },
];
export const FONDO_DEFAULT = 'blanco';
export const fondoDe = (clave) => FONDOS.find((f) => f.clave === clave) || FONDOS.find((f) => f.clave === FONDO_DEFAULT);

// Color elegido antes de tomar la foto: se recuerda mientras la app esté abierta (no se guarda)
let fondoActual = FONDO_DEFAULT;
export const fondoSeleccionado = () => fondoActual;
export const elegirFondo = (clave) => { fondoActual = fondoDe(clave).clave; };

function cargarImg(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('No se pudo leer la imagen.')); };
    img.src = url;
  });
}
const fuenteDe = async (x) => (x instanceof Blob ? cargarImg(x) : x);

/** Figura transparente (Blob o canvas) sobre el color elegido -> { blob JPEG, ancho, alto }. */
export async function componer(sola, clave) {
  const img = await fuenteDe(sola);
  const ancho = img.naturalWidth || img.width, alto = img.naturalHeight || img.height;
  const c = document.createElement('canvas'); c.width = ancho; c.height = alto;
  const ctx = c.getContext('2d');
  ctx.fillStyle = fondoDe(clave).color; ctx.fillRect(0, 0, ancho, alto);
  ctx.drawImage(img, 0, 0);
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9));
  if (!blob) throw new Error('No se pudo generar la imagen.');
  return { blob, ancho, alto };
}

/** Canvas transparente -> Blob (WebP con transparencia; PNG si el navegador no la soporta). */
export async function guardarTransparente(canvas) {
  let b = await new Promise((r) => canvas.toBlob(r, 'image/webp', 0.9));
  if (!b || b.type !== 'image/webp') b = await new Promise((r) => canvas.toBlob(r, 'image/png'));
  if (!b) throw new Error('No se pudo guardar la figura recortada.');
  return b;
}

function aLab(r, g, b) {
  const f = (v) => { v /= 255; return v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92; };
  const R = f(r), G = f(g), B = f(b);
  const x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047, y = R * 0.2126 + G * 0.7152 + B * 0.0722, z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  const k = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * k(y) - 16, 500 * (k(x) - k(y)), 200 * (k(y) - k(z))];
}

/**
 * ¿El color del fondo se parece al contorno de la figura? Revisa una franja delgada del borde
 * de la figura y devuelve true si una buena parte del contorno se confundiría con el fondo.
 */
export async function contornoSeParece(sola, clave) {
  const img = await fuenteDe(sola);
  const w0 = img.naturalWidth || img.width, h0 = img.naturalHeight || img.height;
  const f = Math.min(1, 220 / Math.max(w0, h0));
  const w = Math.max(1, Math.round(w0 * f)), hh = Math.max(1, Math.round(h0 * f));
  const c = document.createElement('canvas'); c.width = w; c.height = hh;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, hh);
  const d = ctx.getImageData(0, 0, w, hh).data;
  const solido = (x, y) => x >= 0 && y >= 0 && x < w && y < hh && d[(y * w + x) * 4 + 3] > 200;
  const hex = fondoDe(clave).color;
  const fondoLab = aLab(parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16));
  let total = 0, parecidos = 0;
  const R = 3; // ancho de la franja del contorno, en píxeles
  for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
    if (!solido(x, y)) continue;
    let borde = false;
    for (let dy = -R; dy <= R && !borde; dy++) for (let dx = -R; dx <= R; dx++) if (!solido(x + dx, y + dy)) { borde = true; break; }
    if (!borde) continue;
    const i = (y * w + x) * 4;
    const [L, A, B] = aLab(d[i], d[i + 1], d[i + 2]);
    total++;
    if (Math.hypot(L - fondoLab[0], A - fondoLab[1], B - fondoLab[2]) < 22) parecidos++;
  }
  return total > 0 && parecidos / total > 0.3;
}
