// Exportar CSV, respaldo e importación de respaldo.

import * as db from './db.js';
import { normalizarCodigo, codigoValido } from './repo.js';
import { APP_NOMBRE, APP_VERSION, DB_VERSION } from '../config.js';
import { fechaHora } from './ui.js';
import { blobADataURL, dataURLABlob } from './imagen.js';
import { FOTOS_MAX } from './figuras.js';
import { listarCategorias, importarCategorias } from './catalogos.js';
import { FONDOS } from './fondos.js';

function descargar(nombreArchivo, contenido, tipo) {
  const blob = new Blob(Array.isArray(contenido) ? contenido : [contenido], { type: tipo });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nombreArchivo;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

const hoy = () => new Date().toISOString().slice(0, 10);
const nombreSeguro = (s) => String(s).replace(/[^\w\-]+/g, '_').slice(0, 40);

// Evita "inyección de fórmulas" al abrir el CSV en Excel
function celdaCSV(v) {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}

/** CSV con separador ";" (Excel en español) y BOM para acentos. */
export function exportarCSV(coleccion, codigos) {
  const filas = [['Colección', 'Año', 'Código', 'Fecha de registro', 'Método']];
  for (const c of codigos) filas.push([coleccion.nombre, coleccion.anio, c.codigo, fechaHora(c.fecha), c.metodo]);
  const csv = '﻿' + filas.map((f) => f.map(celdaCSV).join(';')).join('\r\n');
  descargar(`${APP_NOMBRE}_${nombreSeguro(coleccion.nombre)}_${coleccion.anio}_${hoy()}.csv`, csv, 'text/csv;charset=utf-8');
}

/** Calcula el tamaño aproximado del respaldo con y sin imágenes (en bytes). */
export async function estimarRespaldo() {
  const imgs = await db.todos('imagenes');
  const figuras = await db.todos('figuras');
  const base = JSON.stringify({ c: await db.todos('colecciones'), k: await db.todos('codigos'), f: figuras }).length + 500;
  const faltan = new Set(figuras.filter((f) => f.tipo === 'falta').map((f) => f.id));
  const bytesImg = imgs.reduce((s, i) => s + (i.blob?.size || 0) + (i.sola?.size || 0), 0);
  return {
    conImagenes: base + Math.ceil(bytesImg * 4 / 3) + imgs.length * 80,
    sinImagenes: base,
    imagenes: imgs.length,
    figuras: figuras.length - faltan.size,
    faltantes: faltan.size,
  };
}

/**
 * Respaldo JSON. Con imágenes incluye galería y faltantes; sin imágenes incluye los datos de la
 * galería (nombre, descripción, variante) pero no las faltantes, que son solo imágenes.
 * Se arma por partes para no crear un texto gigante en memoria.
 */
export async function exportarRespaldo({ conImagenes = true } = {}) {
  let figuras = await db.todos('figuras');
  if (!conImagenes) figuras = figuras.filter((f) => f.tipo === 'tengo');
  const cabecera = {
    app: APP_NOMBRE, version: APP_VERSION, esquema: DB_VERSION, exportado: new Date().toISOString(), conImagenes,
    colecciones: await db.todos('colecciones'),
    codigos: await db.todos('codigos'),
    figuras,
    categorias: await listarCategorias(),
  };
  const partes = [JSON.stringify(cabecera).slice(0, -1), ',"imagenes":['];
  if (conImagenes) {
    const imgs = await db.todos('imagenes');
    let primera = true;
    for (const im of imgs) {
      if (!im.blob) continue;
      const data = await blobADataURL(im.blob);
      const extra = im.sola ? { sola: await blobADataURL(im.sola), fondo: im.fondo } : {};
      partes.push((primera ? '' : ',') + JSON.stringify({ figuraId: im.figuraId, orden: im.orden, ancho: im.ancho, alto: im.alto, data, ...extra }));
      primera = false;
    }
  }
  partes.push(']}');
  descargar(`${APP_NOMBRE}_respaldo_${conImagenes ? 'con_imagenes' : 'sin_imagenes'}_${hoy()}.json`, partes, 'application/json');
}

/**
 * Importa un respaldo SUMANDO a lo existente (no borra nada).
 * Valida todo el contenido: un archivo alterado no puede meter datos raros.
 */
export async function importarRespaldo(archivo) {
  if (archivo.size > 400 * 1024 * 1024) throw new Error('El archivo es demasiado grande.');
  let datos;
  try { datos = JSON.parse(await archivo.text()); } catch { throw new Error('El archivo no es un respaldo válido.'); }
  if (!datos || datos.app !== APP_NOMBRE || !Array.isArray(datos.colecciones) || !Array.isArray(datos.codigos)) {
    throw new Error('El archivo no es un respaldo de ' + APP_NOMBRE + '.');
  }
  const texto = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
  const fechaOk = (v) => (typeof v === 'string' && !isNaN(Date.parse(v)) ? v : new Date().toISOString());

  // Imágenes: se validan y convierten ANTES de abrir la transacción
  const figurasRes = Array.isArray(datos.figuras) ? datos.figuras : [];
  const imgsPorFigura = new Map();
  for (const im of Array.isArray(datos.imagenes) ? datos.imagenes : []) {
    if (!im || typeof im !== 'object') continue;
    const blob = dataURLABlob(im.data, 8 * 1024 * 1024);
    if (!blob) continue;
    const lista = imgsPorFigura.get(im.figuraId) || [];
    if (lista.length >= FOTOS_MAX) continue;
    const num = (v) => (Number.isInteger(v) && v > 0 && v < 20000 ? v : 0);
    const sola = im.sola ? dataURLABlob(im.sola, 8 * 1024 * 1024) : null;
    const fondo = FONDOS.some((x) => x.clave === im.fondo) ? im.fondo : 'blanco';
    lista.push({ orden: Number.isInteger(im.orden) ? im.orden : 99, blob, tipo: blob.type, ancho: num(im.ancho), alto: num(im.alto), ...(sola ? { sola, fondo } : {}) });
    imgsPorFigura.set(im.figuraId, lista);
  }

  // Categorías primero (no van en la transacción de abajo)
  const nuevasCat = await importarCategorias(datos.categorias);

  let nuevasCol = 0, nuevosCod = 0, repetidos = 0, nuevasFig = 0, nuevasImg = 0;
  await db.tx(['colecciones', 'codigos', 'figuras', 'imagenes'], 'readwrite', async (t) => {
    const cs = t.objectStore('colecciones');
    const ks = t.objectStore('codigos');
    const fs = t.objectStore('figuras');
    const is = t.objectStore('imagenes');
    const actuales = await db.prom(cs.getAll());
    const mapa = new Map(); // id del respaldo -> id local

    for (const c of datos.colecciones) {
      const nombre = texto(c.nombre, 80).trim();
      const anio = Number(c.anio);
      if (!nombre || !Number.isInteger(anio)) continue;
      let local = actuales.find((x) => x.anio === anio && x.nombre.toLowerCase() === nombre.toLowerCase());
      if (!local) {
        local = {
          nombre, anio, promocion: texto(c.promocion, 300), vigenciaInicio: texto(c.vigenciaInicio, 10),
          vigenciaFin: texto(c.vigenciaFin, 10), notas: texto(c.notas, 500),
          fechaCreacion: fechaOk(c.fechaCreacion), archivada: c.archivada === true,
        };
        local.id = await db.prom(cs.add(local));
        actuales.push(local); nuevasCol++;
      }
      mapa.set(c.id, local.id);
    }
    for (const k of datos.codigos) {
      const cid = mapa.get(k.coleccionId);
      const codigo = normalizarCodigo(k.codigo);
      if (!cid || !codigoValido(codigo)) continue;
      const existe = await db.prom(ks.index('coleccion_codigo').get([cid, codigo]));
      if (existe) { repetidos++; continue; }
      await db.prom(ks.add({ coleccionId: cid, codigo, fecha: fechaOk(k.fecha), metodo: k.metodo === 'camara' ? 'camara' : 'manual' }));
      nuevosCod++;
    }

    // Figuras: se omiten las que ya existen (mismo identificador interno)
    const uidsLocales = new Set((await db.prom(fs.getAll())).map((f) => f.uid));
    const mapaFig = new Map(); // id del respaldo -> id local (solo las nuevas)
    const pendientesVariante = [];
    for (const f of figurasRes) {
      if (!f || typeof f !== 'object') continue;
      const cid = mapa.get(f.coleccionId);
      const tipo = f.tipo === 'falta' ? 'falta' : f.tipo === 'tengo' ? 'tengo' : null;
      const uid = typeof f.uid === 'string' && /^[\w-]{8,64}$/.test(f.uid) ? f.uid : null;
      if (!cid || !tipo || !uid || uidsLocales.has(uid)) continue;
      const imgs = (imgsPorFigura.get(f.id) || []).sort((a, b) => a.orden - b.orden);
      const nombre = texto(f.nombre, 80).trim();
      if (tipo === 'falta' && !imgs.length) continue;      // una faltante sin imagen no sirve
      if (tipo === 'tengo' && !nombre) continue;
      const nueva = {
        uid, coleccionId: cid, tipo, nombre: tipo === 'tengo' ? nombre : '', descripcion: texto(f.descripcion, 500),
        esVariante: tipo === 'tengo' && f.esVariante === true, varianteDe: null,
        cambio: tipo === 'tengo' && f.esVariante === true ? texto(f.cambio, 200) : '',
        categoriaId: tipo === 'tengo' && typeof f.categoriaId === 'string' && /^[\w-]{4,80}$/.test(f.categoriaId) ? f.categoriaId : null,
        fechaCreacion: fechaOk(f.fechaCreacion), fechaModificacion: fechaOk(f.fechaModificacion),
      };
      nueva.id = await db.prom(fs.add(nueva));
      uidsLocales.add(uid); mapaFig.set(f.id, nueva.id); nuevasFig++;
      if (nueva.esVariante && f.varianteDe != null) pendientesVariante.push([nueva, f.varianteDe]);
      for (const [orden, im] of imgs.slice(0, tipo === 'falta' ? 1 : FOTOS_MAX).entries()) {
        is.add({ figuraId: nueva.id, orden, blob: im.blob, tipo: im.tipo, ancho: im.ancho, alto: im.alto, ...(im.sola ? { sola: im.sola, fondo: im.fondo } : {}) });
        nuevasImg++;
      }
    }
    for (const [nueva, viejoBase] of pendientesVariante) {
      const base = mapaFig.get(viejoBase);
      if (base && base !== nueva.id) { nueva.varianteDe = base; fs.put(nueva); }
    }
  });
  return { nuevasCol, nuevosCod, repetidos, nuevasFig, nuevasImg, nuevasCat };
}
