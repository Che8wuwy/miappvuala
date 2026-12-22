// Preparación de fotos: corrige la orientación, reduce el tamaño y guarda como JPEG.
// Todo ocurre en el celular; nada se envía a internet.

export const IMAGEN_LADO_MAX = 1280;  // px del lado más largo
export const IMAGEN_CALIDAD = 0.85;
const ARCHIVO_MAX = 40 * 1024 * 1024; // 40 MB por archivo de entrada

function cargarImg(archivo) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(archivo);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('No se pudo leer la imagen.')); };
    img.src = url; // <img> respeta la orientación de la foto (EXIF)
  });
}

/** Devuelve { blob, ancho, alto } listo para guardar. */
export async function prepararImagen(archivo) {
  if (!archivo || !/^image\//.test(archivo.type || '')) throw new Error('El archivo no es una imagen.');
  if (archivo.size > ARCHIVO_MAX) throw new Error('La imagen es demasiado grande.');
  const img = await cargarImg(archivo);
  const f = Math.min(1, IMAGEN_LADO_MAX / Math.max(img.naturalWidth, img.naturalHeight));
  const ancho = Math.max(1, Math.round(img.naturalWidth * f));
  const alto = Math.max(1, Math.round(img.naturalHeight * f));
  const c = document.createElement('canvas');
  c.width = ancho; c.height = alto;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, ancho, alto); // PNG transparente -> fondo blanco
  ctx.drawImage(img, 0, 0, ancho, alto);
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', IMAGEN_CALIDAD));
  if (!blob) throw new Error('No se pudo procesar la imagen.');
  return { blob, ancho, alto };
}

export function blobADataURL(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/** Convierte "data:image/...;base64,..." a Blob sin usar la red. Devuelve null si no es válido. */
export function dataURLABlob(texto, maxBytes) {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(typeof texto === 'string' ? texto : '');
  if (!m || m[2].length * 0.75 > maxBytes) return null;
  try {
    const bin = atob(m[2]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: m[1] });
  } catch { return null; }
}

export function tamanoLegible(bytes) {
  if (!bytes) return '0 KB';
  if (bytes < 1024 * 1024) return Math.max(1, Math.round(bytes / 1024)) + ' KB';
  if (bytes < 1024 ** 3) return (bytes / 1048576).toFixed(1) + ' MB';
  return (bytes / 1024 ** 3).toFixed(1) + ' GB';
}
