// Resultados: filtros de múltipla escolha, ordenação e cartões.
import { $, $$, announce, h, icon } from './dom.js';
import { STATUS, fmtDistance, fmtInt, fmtRating, plural } from './format.js';

const DEFAULT_STATUS = ['sem_site', 'presenca_fraca'];

/** Lê os filtros marcados na tela. */
export function readFilters() {
  const checked = (name) => $$(`input[name="${name}"]:checked`).map((i) => i.value);
  return {
    status: new Set(checked('f-status')),
    extras: new Set(checked('f-extra')),
    types: new Set(checked('f-type')),
    sort: $('#sort').value,
  };
}

const EXTRA_TEST = {
  phone: (r) => Boolean(r.phone),
  whatsapp: (r) => Boolean(r.whatsapp),
  rating4: (r) => (r.rating ?? 0) >= 4,
  popular: (r) => r.ratingCount >= 50,
};

const SORTERS = {
  priority: (a, b) => STATUS[a.status].order - STATUS[b.status].order || a.distance - b.distance,
  distance: (a, b) => a.distance - b.distance,
  reviews: (a, b) => b.ratingCount - a.ratingCount || a.distance - b.distance,
};

export function applyFilters(results, f) {
  return results
    .filter((r) => f.status.has(r.status))
    .filter((r) => [...f.extras].every((x) => EXTRA_TEST[x](r)))
    .filter((r) => f.types.size === 0 || f.types.has(r.type))
    .sort(SORTERS[f.sort] ?? SORTERS.priority);
}

/** Quantos filtros fogem do padrão: mostrado no botão "Filtros". */
export function activeFilterCount(f, allTypes) {
  const statusChanged = f.status.size !== DEFAULT_STATUS.length || DEFAULT_STATUS.some((s) => !f.status.has(s)) ? 1 : 0;
  const typesOff = allTypes.length - f.types.size;
  return statusChanged + f.extras.size + (typesOff > 0 ? 1 : 0);
}

/** Chips de tipo, montados a partir do que a busca encontrou. */
export function renderTypeChips(results, onChange) {
  const counts = new Map();
  for (const r of results) {
    const cur = counts.get(r.type) ?? { label: r.typeLabel, n: 0 };
    cur.n++;
    counts.set(r.type, cur);
  }
  const group = $('#f-types-group');
  group.hidden = counts.size < 2;
  $('#f-types').replaceChildren(
    ...[...counts.entries()]
      .sort((a, b) => b[1].n - a[1].n)
      .map(([type, { label, n }]) =>
        h(
          'label',
          { class: 'chip' },
          h('input', { type: 'checkbox', name: 'f-type', value: type, checked: true, onchange: onChange }),
          h('span', {}, label, ' ', h('span', { class: 'n', 'aria-hidden': 'true' }, fmtInt(n)), h('span', { class: 'sr-only' }, `, ${n}`)),
        ),
      ),
  );
  return [...counts.keys()];
}

export function renderStats(counts) {
  for (const [status, n] of Object.entries(counts)) $(`[data-stat="${status}"]`).textContent = fmtInt(n);
}

function card(r, { selectedId, onSelect, onCopy }) {
  const titleId = `t-${r.id}`;
  const rating = r.rating
    ? [' · ', h('span', { 'aria-hidden': 'true' }, '★ '), h('span', { class: 'sr-only' }, 'nota '), fmtRating(r.rating), ` (${plural(r.ratingCount, 'avaliação', 'avaliações')})`]
    : [];
  const ctx = r.name;
  return h(
    'li',
    { class: `card${r.id === selectedId ? ' selected' : ''}`, 'data-id': r.id, 'aria-labelledby': titleId },
    h(
      'div',
      { class: 'card-top' },
      h(
        'h3',
        { id: titleId },
        h('button', { type: 'button', 'aria-describedby': 'hint-show-map', onclick: () => onSelect(r.id) }, r.name),
      ),
      h('span', { class: `badge badge-${r.status}` }, STATUS[r.status].label),
    ),
    h('p', { class: 'meta' }, r.typeLabel, ' · ', fmtDistance(r.distance), ...rating),
    r.status === 'presenca_fraca' && r.websiteHost && h('p', { class: 'weak-host' }, `Link na ficha: ${r.websiteHost}`),
    r.address && h('p', { class: 'address' }, r.address),
    h(
      'div',
      { class: 'actions' },
      r.phone && h('a', { class: 'action action-primary', href: `tel:${r.phone.replace(/[^\d+]/g, '')}`, 'aria-label': `Ligar para ${ctx}, ${r.phone}` }, icon('phone'), 'Ligar'),
      r.whatsapp && h('a', { class: 'action', href: r.whatsapp, target: '_blank', rel: 'noopener noreferrer', 'aria-label': `WhatsApp de ${ctx} (abre em nova aba)` }, icon('chat'), 'WhatsApp'),
      r.website && r.status === 'presenca_fraca' && h('a', { class: 'action', href: r.website, target: '_blank', rel: 'noopener noreferrer', 'aria-label': `Abrir link de ${ctx} (nova aba)` }, icon('link'), 'Abrir link'),
      r.mapsUrl && h('a', { class: 'action', href: r.mapsUrl, target: '_blank', rel: 'noopener noreferrer', 'aria-label': `${r.osmUrl ? 'Procurar' : 'Ficha de'} ${ctx} no Google Maps (nova aba)` }, icon('map'), 'Google Maps'),
      h('button', { type: 'button', class: 'action', 'aria-label': `Copiar dados de ${ctx}`, onclick: () => onCopy(r) }, icon('copy'), 'Copiar'),
    ),
  );
}

export function renderList(items, handlers) {
  const list = $('#list');
  if (!items.length) {
    list.replaceChildren(
      h('li', { class: 'empty-state' }, h('strong', {}, 'Nenhum comércio com esses filtros'), 'Desmarque algum filtro para ver mais resultados.'),
    );
  } else {
    const frag = document.createDocumentFragment();
    for (const r of items) frag.append(card(r, handlers));
    list.replaceChildren(frag);
  }
  $('#result-count').textContent = plural(items.length, 'comércio', 'comércios');
}

export function renderSkeleton() {
  $('#list').replaceChildren(h('li', { class: 'skeleton', 'aria-hidden': 'true' }, h('div'), h('div'), h('div')));
  $('#result-count').textContent = 'Consultando…';
}

export function markSelected(id, { scroll }) {
  $$('#list .card.selected').forEach((c) => c.classList.remove('selected'));
  const el = $(`#list .card[data-id="${CSS.escape(id)}"]`);
  if (!el) return;
  el.classList.add('selected');
  if (scroll) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

export function copyText(r) {
  const lines = [r.name, r.typeLabel, r.address, r.phone, r.website, r.mapsUrl].filter(Boolean);
  return navigator.clipboard.writeText(lines.join('\n')).then(
    () => announce(`Dados de ${r.name} copiados.`),
    () => announce('Não foi possível copiar.'),
  );
}
