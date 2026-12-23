// Catálogos (v2.4): por ahora solo "Categoría".
import { h } from '../core/ui.js';
import { ir } from '../app.js';

export const titulo = 'Catálogos';

export function render(cont) {
  cont.append(h('div', { class: 'menu' },
    h('button', { class: 'btn-menu', onclick: () => ir('categorias') }, h('span', { class: 'icono', text: '🏷️' }), h('span', { text: 'Categoría' }))));
}
