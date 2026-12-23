// Catálogos (v2.4): por ahora solo "Categoría". Es uno para todas las colecciones.
// Se guarda en el almacén 'ajustes' (clave 'catalogo_categorias'), sin cambiar la base de datos.
// Cada categoría: { id (texto único), nombre, archivada, fechaCreacion }.
// Las figuras guardan categoriaId (ese texto), así el respaldo no se confunde al importar.

import * as db from './db.js';

const CLAVE = 'catalogo_categorias';
const INICIALES = ['Figura a color'];
export const CATEGORIA_PREFERIDA = 'Figura a color';

const nuevoId = () => 'cat-' + (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const limpiar = (v) => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, 40);

async function guardarLista(lista) { await db.guardar('ajustes', { clave: CLAVE, valor: lista }); return lista; }

/** Todas las categorías (activas y archivadas), en el orden en que se registraron. */
export async function listarCategorias() {
  const fila = await db.obtener('ajustes', CLAVE);
  if (Array.isArray(fila?.valor)) return fila.valor;
  // Primera vez: catálogo inicial
  const base = Date.now();
  return guardarLista(INICIALES.map((nombre, i) => ({ id: nuevoId(), nombre, archivada: false, fechaCreacion: new Date(base + i).toISOString() })));
}

/** Categoría que sale preseleccionada en una figura nueva. */
export async function categoriaPorDefecto() {
  const activas = (await listarCategorias()).filter((c) => !c.archivada);
  const pref = activas.find((c) => c.nombre.toLowerCase() === CATEGORIA_PREFERIDA.toLowerCase());
  return (pref || [...activas].sort((a, b) => a.fechaCreacion.localeCompare(b.fechaCreacion))[0])?.id ?? null;
}

function validarNombre(lista, nombre, idActual) {
  const n = limpiar(nombre);
  if (!n) throw new Error('Escribe el nombre de la categoría.');
  if (lista.some((c) => c.id !== idActual && c.nombre.toLowerCase() === n.toLowerCase())) throw new Error('Ya existe una categoría con ese nombre.');
  return n;
}

export async function agregarCategoria(nombre) {
  const lista = await listarCategorias();
  const n = validarNombre(lista, nombre);
  lista.push({ id: nuevoId(), nombre: n, archivada: false, fechaCreacion: new Date().toISOString() });
  return guardarLista(lista);
}

export async function renombrarCategoria(id, nombre) {
  const lista = await listarCategorias();
  const c = lista.find((x) => x.id === id);
  if (!c) throw new Error('No se encontró la categoría.');
  c.nombre = validarNombre(lista, nombre, id);
  return guardarLista(lista);
}

/** Archivar no borra: las figuras que la tienen la conservan; solo deja de salir en la lista. */
export async function archivarCategoria(id, archivada = true) {
  const lista = await listarCategorias();
  const c = lista.find((x) => x.id === id);
  if (!c) throw new Error('No se encontró la categoría.');
  c.archivada = archivada;
  return guardarLista(lista);
}

/** Para el respaldo: suma categorías nuevas (por id) sin tocar las existentes. */
export async function importarCategorias(entrada) {
  if (!Array.isArray(entrada)) return 0;
  const lista = await listarCategorias();
  const ids = new Set(lista.map((c) => c.id));
  let nuevas = 0;
  for (const c of entrada) {
    if (!c || typeof c.id !== 'string' || !/^[\w-]{4,80}$/.test(c.id) || ids.has(c.id)) continue;
    let nombre = limpiar(c.nombre);
    if (!nombre) continue;
    if (lista.some((x) => x.nombre.toLowerCase() === nombre.toLowerCase())) nombre = (nombre + ' (importada)').slice(0, 40);
    lista.push({ id: c.id, nombre, archivada: c.archivada === true,
      fechaCreacion: typeof c.fechaCreacion === 'string' && !isNaN(Date.parse(c.fechaCreacion)) ? new Date(c.fechaCreacion).toISOString() : new Date().toISOString() });
    ids.add(c.id); nuevas++;
  }
  if (nuevas) await guardarLista(lista);
  return nuevas;
}
