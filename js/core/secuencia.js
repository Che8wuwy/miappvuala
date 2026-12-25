// Orden de figuras para recorrer con el dedo en la vista grande (v2.5).
// La galería guarda aquí la lista de ids en el orden que se está viendo; vive solo en memoria.
let actual = { tipo: null, coleccionId: null, ids: [] };
export const guardarSecuencia = (tipo, coleccionId, ids) => { actual = { tipo, coleccionId, ids: [...ids] }; };
export const leerSecuencia = () => actual;

/** Orden por categoría: por nombre de categoría y, dentro de cada una, por nombre de figura (A-Z).
 * invertido = categorías de la Z a la A. Las figuras sin categoría siempre al final. */
export function ordenarPorCategoria(figs, nombresCat, invertido = false) {
  const col = (a, b) => a.localeCompare(b, 'es', { sensitivity: 'base', numeric: true });
  return [...figs].sort((a, b) => {
    const ca = nombresCat.get(a.categoriaId), cb = nombresCat.get(b.categoriaId);
    if (!ca !== !cb) return ca ? -1 : 1; // sin categoría al final
    if (ca && cb && ca !== cb) return invertido ? col(cb, ca) : col(ca, cb);
    return col(a.nombre, b.nombre);
  });
}
