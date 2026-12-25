// Fase 2: figuras por colección.
//  - tipo 'tengo': galería de figuras que ya tengo (nombre, descripción, variante, 1 a 5 fotos).
//  - tipo 'falta': imágenes de figuras que me faltan (1 imagen; al conseguirla se borra).
// Usa los almacenes 'figuras' e 'imagenes' que ya existían desde la versión 1 de la base de datos.

import * as db from './db.js';

export const FOTOS_MAX = 5;
const texto = (v, max) => String(v ?? '').trim().slice(0, max);
const nuevoUid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

/** Figuras de una colección (sin imágenes), ordenadas de la más nueva a la más vieja. */
export async function listarFiguras(coleccionId, tipo) {
  const lista = await db.porIndice('figuras', 'coleccionId', Number(coleccionId));
  return lista.filter((f) => f.tipo === tipo).sort((a, b) => b.fechaCreacion.localeCompare(a.fechaCreacion));
}

export async function contarFiguras(coleccionId) {
  const lista = await db.porIndice('figuras', 'coleccionId', Number(coleccionId));
  return { tengo: lista.filter((f) => f.tipo === 'tengo').length, falta: lista.filter((f) => f.tipo === 'falta').length };
}

export const obtenerFigura = (id) => db.obtener('figuras', Number(id));

export async function imagenesDe(figuraId) {
  const lista = await db.porIndice('imagenes', 'figuraId', Number(figuraId));
  return lista.sort((a, b) => a.orden - b.orden);
}

/**
 * Guarda una figura de la galería con sus fotos.
 * fotos: lista ordenada; cada una es { id } (foto ya guardada) o { blob, ancho, alto, sola?, fondo? } (nueva).
 * sola = figura recortada con fondo transparente; fondo = clave del color (v2.4).
 */
export async function guardarFigura(datos, fotos) {
  const nombre = texto(datos.nombre, 80);
  if (!nombre) throw new Error('El nombre es obligatorio.');
  if (!fotos.length) throw new Error('Agrega al menos una foto.');
  if (fotos.length > FOTOS_MAX) throw new Error(`Máximo ${FOTOS_MAX} fotos por figura.`);
  const cid = Number(datos.coleccionId);
  const esVariante = datos.esVariante === true;

  return db.tx(['figuras', 'imagenes'], 'readwrite', async (t) => {
    const fs = t.objectStore('figuras');
    const is = t.objectStore('imagenes');
    const previa = datos.id ? await db.prom(fs.get(Number(datos.id))) : null;
    const ahora = new Date().toISOString();
    let varianteDe = null;
    if (esVariante && datos.varianteDe) {
      const base = await db.prom(fs.get(Number(datos.varianteDe)));
      if (base && base.coleccionId === cid && base.tipo === 'tengo' && base.id !== previa?.id) varianteDe = base.id;
    }
    const registro = {
      ...(previa || {}),
      uid: previa?.uid || nuevoUid(),
      coleccionId: cid,
      tipo: 'tengo',
      nombre,
      descripcion: texto(datos.descripcion, 500),
      esVariante,
      varianteDe,
      cambio: esVariante ? texto(datos.cambio, 200) : '',
      categoriaId: typeof datos.categoriaId === 'string' && datos.categoriaId ? datos.categoriaId.slice(0, 80) : null,
      fechaCreacion: previa?.fechaCreacion || ahora,
      fechaModificacion: ahora,
    };
    registro.id = await db.prom(fs.put(registro));

    // Fotos: borra las que se quitaron, agrega las nuevas y respeta el orden
    const actuales = await db.prom(is.index('figuraId').getAll(registro.id));
    const conservar = new Set(fotos.filter((f) => f.id).map((f) => f.id));
    for (const im of actuales) if (!conservar.has(im.id)) is.delete(im.id);
    fotos.forEach((f, orden) => {
      if (f.id) {
        const im = actuales.find((x) => x.id === f.id);
        if (im) is.put({ ...im, orden });
      } else {
        const nueva = { figuraId: registro.id, orden, blob: f.blob, tipo: f.blob.type, ancho: f.ancho, alto: f.alto };
        if (f.sola) { nueva.sola = f.sola; nueva.fondo = f.fondo || 'blanco'; }
        is.add(nueva);
      }
    });
    return registro.id;
  });
}

/** Borra la figura, sus fotos y las referencias de variantes que apunten a ella. */
export async function eliminarFigura(id) {
  const fid = Number(id);
  await db.tx(['figuras', 'imagenes'], 'readwrite', async (t) => {
    const fs = t.objectStore('figuras');
    const is = t.objectStore('imagenes');
    const fig = await db.prom(fs.get(fid));
    if (!fig) return;
    const imgs = await db.prom(is.index('figuraId').getAllKeys(fid));
    for (const k of imgs) is.delete(k);
    const hermanas = await db.prom(fs.index('coleccionId').getAll(fig.coleccionId));
    for (const h of hermanas) if (h.varianteDe === fid) fs.put({ ...h, varianteDe: null });
    fs.delete(fid);
  });
}

/** Agrega una figura faltante por cada imagen. */
export async function agregarFaltantes(coleccionId, imagenes) {
  const cid = Number(coleccionId);
  await db.tx(['figuras', 'imagenes'], 'readwrite', async (t) => {
    const fs = t.objectStore('figuras');
    const is = t.objectStore('imagenes');
    for (const im of imagenes) {
      const fecha = new Date().toISOString();
      const id = await db.prom(fs.add({ uid: nuevoUid(), coleccionId: cid, tipo: 'falta', nombre: '', descripcion: '',
        esVariante: false, varianteDe: null, cambio: '', fechaCreacion: fecha, fechaModificacion: fecha }));
      is.add({ figuraId: id, orden: 0, blob: im.blob, tipo: im.blob.type, ancho: im.ancho, alto: im.alto });
    }
  });
}

/** "Ya la conseguí": la faltante se borra junto con su imagen. */
export const marcarConseguida = eliminarFigura;

/**
 * Mover una figura de la galería a otra colección (v2.6). Conserva fotos, categoría y descripción.
 * Las variantes solo apuntan dentro de la misma colección: si la figura era variante de otra, pierde
 * ese dato (sigue marcada como variante), y las que eran variantes de ella pierden la referencia.
 */
export async function moverFigura(id, destinoId) {
  const fid = Number(id), destino = Number(destinoId);
  await db.tx(['figuras', 'colecciones'], 'readwrite', async (t) => {
    const fs = t.objectStore('figuras');
    const fig = await db.prom(fs.get(fid));
    const col = await db.prom(t.objectStore('colecciones').get(destino));
    if (!fig || fig.tipo !== 'tengo') throw new Error('No se encontró la figura.');
    if (!col || col.archivada) throw new Error('La colección destino no existe o está archivada.');
    if (fig.coleccionId === destino) return;
    const hermanas = await db.prom(fs.index('coleccionId').getAll(fig.coleccionId));
    for (const h of hermanas) if (h.varianteDe === fid) fs.put({ ...h, varianteDe: null });
    fs.put({ ...fig, coleccionId: destino, varianteDe: null, fechaModificacion: new Date().toISOString() });
  });
}

/** Cuántas referencias de variante se pierden al mover (para avisar antes). */
export async function referenciasVariante(id) {
  const fig = await obtenerFigura(id);
  if (!fig) return { esVarianteDe: false, variantesDeElla: 0 };
  const hermanas = await db.porIndice('figuras', 'coleccionId', fig.coleccionId);
  return { esVarianteDe: !!fig.varianteDe, variantesDeElla: hermanas.filter((x) => x.varianteDe === fig.id).length };
}
