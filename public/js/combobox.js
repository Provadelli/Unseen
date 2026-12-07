// Combobox de locais no padrão ARIA APG "combobox com lista e autocomplete".
// Teclado: ↓/↑ navegam, Enter escolhe, Esc fecha (ou limpa), Tab sai.
import { announce, debounce, h } from './dom.js';

/**
 * @param {{
 *   input: HTMLInputElement, list: HTMLUListElement, spinner: HTMLElement,
 *   fetchSuggestions: (q: string, signal: AbortSignal) => Promise<{id: string, main: string, secondary: string}[]>,
 *   onSelect: (suggestion: object) => void, onInput?: () => void,
 * }} opts
 */
export function setupCombobox({ input, list, spinner, fetchSuggestions, onSelect, onInput }) {
  let options = [];
  let active = -1;
  let controller = null;

  const isOpen = () => !list.hidden;

  function open() {
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
  }

  function close() {
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    active = -1;
  }

  function setActive(index) {
    const items = [...list.querySelectorAll('[role="option"]:not([aria-disabled="true"])')];
    if (!items.length) return;
    active = (index + items.length) % items.length;
    items.forEach((el, i) => el.setAttribute('aria-selected', String(i === active)));
    const el = items[active];
    input.setAttribute('aria-activedescendant', el.id);
    el.scrollIntoView({ block: 'nearest' });
  }

  function choose(index) {
    const s = options[index];
    if (!s) return;
    input.value = s.secondary ? `${s.main}, ${s.secondary}` : s.main;
    close();
    onSelect(s);
  }

  function render(q) {
    if (!options.length) {
      list.replaceChildren(h('li', { role: 'option', id: 'place-opt-empty', 'aria-disabled': 'true', 'aria-selected': 'false', class: 'empty' }, `Nenhum local encontrado para “${q}”.`));
      open();
      announce('Nenhum local encontrado.');
      return;
    }
    list.replaceChildren(
      ...options.map((s, i) =>
        h(
          'li',
          {
            role: 'option',
            id: `place-opt-${i}`,
            'aria-selected': 'false',
            // mousedown evita que o input perca o foco antes do clique
            onmousedown: (e) => e.preventDefault(),
            onclick: () => choose(i),
          },
          h('span', { class: 'main' }, s.main),
          s.secondary && h('span', { class: 'sec' }, s.secondary),
        ),
      ),
    );
    active = -1;
    open();
    announce(`${options.length} ${options.length === 1 ? 'sugestão' : 'sugestões'}. Use as setas para escolher.`);
  }

  const load = debounce(async (q) => {
    controller?.abort();
    controller = new AbortController();
    spinner.hidden = false;
    try {
      options = await fetchSuggestions(q, controller.signal);
      if (input.value.trim() === q) render(q);
    } catch (error) {
      if (error.name !== 'AbortError') {
        options = [];
        list.replaceChildren(h('li', { role: 'option', id: 'place-opt-error', 'aria-disabled': 'true', 'aria-selected': 'false', class: 'empty' }, error.message));
        open();
      }
    } finally {
      spinner.hidden = true;
    }
  }, 220);

  input.addEventListener('input', () => {
    onInput?.();
    const q = input.value.trim();
    if (q.length < 2) {
      controller?.abort();
      options = [];
      close();
      return;
    }
    load(q);
  });

  input.addEventListener('keydown', (e) => {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        if (!isOpen() && options.length) open();
        setActive(active + 1);
        break;
      case 'ArrowUp':
        e.preventDefault();
        if (!isOpen() && options.length) open();
        setActive(active - 1);
        break;
      case 'Enter':
        if (isOpen()) {
          e.preventDefault();
          choose(active >= 0 ? active : 0);
        }
        break;
      case 'Escape':
        if (isOpen()) {
          e.preventDefault();
          close();
        } else if (input.value) {
          e.preventDefault();
          input.value = '';
          onInput?.();
        }
        break;
      case 'Tab':
        close();
        break;
      default:
    }
  });

  input.addEventListener('blur', () => setTimeout(close, 120));
  input.addEventListener('focus', () => {
    if (options.length && input.value.trim().length >= 2 && input.getAttribute('data-chosen') !== 'true') open();
  });

  return { close };
}
