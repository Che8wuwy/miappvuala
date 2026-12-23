// Catálogo de categorías (v2.4): agregar, renombrar, archivar y restaurar. Es uno para todas las colecciones.
import { h, toast, confirmar } from '../core/ui.js';
import { listarCategorias, agregarCategoria, renombrarCategoria, archivarCategoria, CATEGORIA_PREFERIDA } from '../core/catalogos.js';

export const titulo = 'Categoría';

export async function render(cont) {
  const nombre = h('input', { type: 'text', maxlength: '40', placeholder: 'Ej. Clip, Figura monocolor' });
  const lista = h('div');
  const archivadas = h('div');

  async function pintar() {
    const cats = await listarCategorias();
    const fila = (c) => {
      const editar = h('input', { type: 'text', maxlength: '40', value: c.nombre, 'aria-label': 'Nombre de la categoría' });
      return h('div', { class: 'fila-categoria' },
        c.archivada ? h('span', { class: 'cat-nombre', text: c.nombre }) : editar,
        c.archivada
          ? h('button', { class: 'btn secundario', text: '↩️ Restaurar', onclick: async () => { await archivarCategoria(c.id, false); toast('Categoría restaurada'); pintar(); } })
          : h('div', { class: 'fila-botones' },
            h('button', { class: 'btn secundario', text: '💾', 'aria-label': 'Guardar nombre', onclick: async () => {
              try { await renombrarCategoria(c.id, editar.value); toast('Nombre guardado'); pintar(); } catch (err) { toast(err.message, 3000); } } }),
            h('button', { class: 'btn secundario', text: '🗄️ Archivar', onclick: async () => {
              if (!(await confirmar('Archivar categoría', `"${c.nombre}" ya no saldrá en la lista. Las figuras que la tienen la conservan y puedes restaurarla después.`, { aceptar: 'Archivar' }))) return;
              await archivarCategoria(c.id); toast('Categoría archivada'); pintar(); } })));
    };
    const activas = cats.filter((c) => !c.archivada), arch = cats.filter((c) => c.archivada);
    lista.replaceChildren(...(activas.length ? activas.map(fila) : [h('p', { class: 'nota', text: 'No hay categorías activas.' })]));
    archivadas.replaceChildren(...(arch.length ? [h('h2', { text: 'Archivadas' }), ...arch.map(fila)] : []));
  }

  cont.append(
    h('form', { class: 'panel formulario', onsubmit: async (e) => {
      e.preventDefault();
      try { await agregarCategoria(nombre.value); nombre.value = ''; toast('Categoría agregada'); pintar(); } catch (err) { toast(err.message, 3000); }
    } },
    h('h2', { text: 'Nueva categoría' }),
    h('div', { class: 'fila-botones' }, nombre, h('button', { type: 'submit', class: 'btn primario', text: '➕ Agregar' }))),
    h('section', { class: 'panel' }, h('h2', { text: 'Categorías' }),
      h('p', { class: 'nota', text: `Son las mismas para todas las colecciones. En una figura nueva sale "${CATEGORIA_PREFERIDA}" (o la primera registrada si no existe).` }),
      lista, archivadas));
  await pintar();
}
