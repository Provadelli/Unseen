// Unseen · consulta de comércios sem site.
// Fluxo: 1) escolher o local  2) distância  3) tipos  4) cobertura  →  resultados com filtros.
import { getConfig, getPlace, getSuggestions, newSessionToken, searchBusinesses } from './api.js';
import { osmSearchWithFallback } from '../core/osm.js';
import { searchBusinessesOsm } from '../core/search.js';
import { setupCombobox } from './combobox.js';
import { $, $$, announce, h } from './dom.js';
import { STATUS, fmtDistance, plural } from './format.js';
import * as map from './map.js';
import {
  activeFilterCount, applyFilters, copyText, markSelected, readFilters,
  renderList, renderSkeleton, renderStats, renderTypeChips,
} from './results.js';

const POPULAR = ['restaurant', 'bakery', 'beauty_salon', 'barber_shop', 'car_repair', 'pet_store'];
const DEFAULT_CENTER = { lat: -23.5503, lng: -46.6339 };
const mobile = window.matchMedia('(max-width: 1023px)');

const state = {
  config: null,
  place: null, // { label, lat, lng }
  session: null,
  results: [],
  allTypes: [],
  lastQuery: null,
  selectedId: null,
  searchController: null,
};

// ---------- Abas (ARIA APG: tabs com ativação automática) ----------

const tabs = () => $$('[role="tab"]');

function selectTab(tab, { focus = false } = {}) {
  if (tab.getAttribute('aria-disabled') === 'true') return;
  for (const t of tabs()) {
    const on = t === tab;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
    $(`#${t.getAttribute('aria-controls')}`).hidden = !on;
  }
  if (focus) tab.focus();
  if (tab.id !== 'tab-resultados') setMapDisplay(false);
}

function setupTabs() {
  for (const t of tabs()) {
    t.addEventListener('click', () => selectTab(t));
    t.addEventListener('keydown', (e) => {
      const list = tabs().filter((x) => x.getAttribute('aria-disabled') !== 'true');
      const i = list.indexOf(t);
      const go = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: list.length - 1 }[e.key];
      if (go === undefined) return;
      e.preventDefault();
      selectTab(list[(go + list.length) % list.length], { focus: true });
    });
  }
}

// ---------- Etapa 1: local ----------

function setPlace(place, { fromUser = true } = {}) {
  state.place = place;
  const box = $('#place-chosen');
  box.hidden = !place;
  if (place) {
    $('#place-name').textContent = place.label;
    $('#place-coords').textContent = `${place.lat.toFixed(4)}, ${place.lng.toFixed(4)}`;
    setFieldError('');
    map.setArea({ lat: place.lat, lng: place.lng, radius: radius() });
    if (fromUser) announce(`Local escolhido: ${place.label}.`);
  }
  updateEstimate();
}

function setFieldError(msg) {
  const el = $('#place-error');
  el.textContent = msg;
  el.hidden = !msg;
  $('#place-field').classList.toggle('invalid', Boolean(msg));
  $('#place-input').setAttribute('aria-invalid', String(Boolean(msg)));
}

function setupPlace() {
  const input = $('#place-input');
  setupCombobox({
    input,
    list: $('#place-list'),
    spinner: $('#place-spinner'),
    fetchSuggestions: (q, signal) => {
      state.session ??= newSessionToken();
      return getSuggestions(q, state.session, signal);
    },
    onInput: () => {
      if (state.place && input.value !== state.place.label) setPlace(null);
    },
    onSelect: async (s) => {
      try {
        // No modo gratuito a sugestão já traz as coordenadas.
        const p = Number.isFinite(s.lat) && Number.isFinite(s.lng) ? s : await getPlace(s.id, state.session);
        const label = s.secondary ? `${s.main}, ${s.secondary}` : s.main;
        input.value = label;
        setPlace({ label, lat: p.lat, lng: p.lng });
      } catch (error) {
        setFieldError(error.message);
      } finally {
        state.session = null; // a sessão termina no Place Details
      }
    },
  });

  $('#locate-btn').addEventListener('click', () => {
    if (!navigator.geolocation) return setFieldError('Este navegador não informa a localização. Digite o local.');
    const btn = $('#locate-btn');
    btn.setAttribute('aria-busy', 'true');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        btn.removeAttribute('aria-busy');
        input.value = 'Minha localização';
        setPlace({ label: 'Minha localização', lat: pos.coords.latitude, lng: pos.coords.longitude });
      },
      () => {
        btn.removeAttribute('aria-busy');
        setFieldError('Não conseguimos sua localização. Permita o acesso no navegador ou digite o local.');
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  });
}

// ---------- Etapas 2 a 4 ----------

const radius = () => Number($('input[name="radius"]:checked').value);
const density = () => Number($('input[name="density"]:checked').value);
const selectedTypes = () => $$('input[name="type"]:checked').map((i) => i.value);

function renderTypeGroups(categories, groups, checked) {
  $('#type-groups').replaceChildren(
    ...groups.map((g) => {
      const items = categories.filter((c) => c.group === g.id);
      const legendId = `g-${g.id}`;
      const toggle = h('button', { type: 'button', class: 'btn-link', 'aria-describedby': legendId }, 'Todos');
      const fs = h(
        'fieldset',
        { class: 'group' },
        h('legend', { id: legendId }, g.label),
        h('div', { class: 'group-toggle' }, toggle),
        h(
          'div',
          { class: 'chips' },
          items.map((c) =>
            h('label', { class: 'chip' }, h('input', { type: 'checkbox', name: 'type', value: c.type, checked: checked.includes(c.type) }), h('span', {}, c.label)),
          ),
        ),
      );
      toggle.addEventListener('click', () => {
        const boxes = $$('input[name="type"]', fs);
        const all = boxes.every((b) => b.checked);
        boxes.forEach((b) => { b.checked = !all; });
        updateEstimate();
      });
      return fs;
    }),
  );
}

function updateTypeToggles() {
  for (const fs of $$('#type-groups .group')) {
    const boxes = $$('input[name="type"]', fs);
    $('.btn-link', fs).textContent = boxes.every((b) => b.checked) ? 'Nenhum' : 'Todos';
  }
}

function updateEstimate() {
  updateTypeToggles();
  const types = selectedTypes();
  const requests = types.length * density() ** 2;
  const max = state.config?.limits.maxRequests ?? 30;
  const maxTypes = state.config?.limits.maxTypes ?? 10;
  $('#types-status').textContent = types.length ? `${plural(types.length, 'tipo selecionado', 'tipos selecionados')}.` : 'Nenhum selecionado.';

  let msg;
  let ok = true;
  if (!state.place) { msg = 'Escolha um local para consultar.'; ok = false; }
  else if (!types.length) { msg = 'Escolha ao menos um tipo de comércio.'; ok = false; }
  else if (types.length > maxTypes) { msg = `Escolha no máximo ${maxTypes} tipos por consulta.`; ok = false; }
  else if (isGeoapify()) msg = 'Consulta gratuita · Geoapify, dados do OpenStreetMap';
  else if (isOsm()) msg = 'Consulta gratuita · dados abertos do OpenStreetMap';
  else if (requests > max) { msg = `${requests} consultas: acima do limite de ${max}. Reduza os tipos ou a cobertura.`; ok = false; }
  else if (state.config?.mock) msg = `${plural(requests, 'consulta', 'consultas')} · modo demonstração, sem custo`;
  else msg = `${plural(requests, 'consulta paga', 'consultas pagas')} à Places API · até ${requests * 20} comércios`;
  $('#estimate').textContent = msg;
  $('#search-btn').setAttribute('aria-disabled', String(!ok));
  return ok;
}

// ---------- Consulta ----------

function writeUrl(q) {
  const p = new URLSearchParams({ local: state.place.label, lat: q.lat, lng: q.lng, raio: q.radius, cat: q.types.join(','), cob: q.density });
  history.replaceState(null, '', `?${p}`);
}

function showError(message, retry) {
  $('#error').hidden = !message;
  $('#error-text').textContent = message ?? '';
  const btn = $('#error-retry');
  btn.hidden = !retry;
  btn.onclick = retry ?? null;
}

async function runSearch(e) {
  e?.preventDefault();
  showError(null);
  if (!updateEstimate()) {
    if (!state.place) {
      setFieldError('Escolha um local na lista de sugestões ou use sua localização.');
      $('#place-input').focus();
    } else {
      announce($('#estimate').textContent);
    }
    return;
  }

  const query = { lat: state.place.lat, lng: state.place.lng, radius: radius(), types: selectedTypes(), density: density() };
  state.searchController?.abort();
  state.searchController = new AbortController();

  const btn = $('#search-btn');
  btn.setAttribute('aria-busy', 'true');
  btn.textContent = 'Consultando…';
  const resultsTab = $('#tab-resultados');
  resultsTab.setAttribute('aria-disabled', 'false');
  $('#results-title').textContent = `${state.place.label} · ${fmtDistance(query.radius)}`;
  renderSkeleton();
  if (isOsm() && !isGeoapify()) $('#result-count').textContent = 'Consultando o OpenStreetMap: pode levar até 1 minuto…';
  selectTab(resultsTab);

  try {
    const { signal } = state.searchController;
    const data = isGeoapify() ? await searchGeoapify(query, signal)
      : isOsm() ? await searchOsmInBrowser(query, signal)
      : await searchBusinesses(query, signal);
    state.lastQuery = query;
    state.results = data.results.map((r) => ({ ...r, statusLabel: STATUS[r.status].label }));
    state.selectedId = null;
    writeUrl(query);
    renderStats(data.stats.counts);
    state.allTypes = renderTypeChips(state.results, refresh);
    renderNotice(data);
    renderAttribution(data);
    const tabCount = $('#tab-count');
    tabCount.textContent = data.stats.total;
    tabCount.hidden = false;

    $('#legend').hidden = false;
    if (map.hasMap()) map.setArea(query, { fit: true });
    else if (data.mock) map.setupRadar(query, pick);
    refresh();
    $('#results-title').focus();
    const c = data.stats.counts;
    announce(`${plural(data.stats.total, 'comércio encontrado', 'comércios encontrados')}: ${c.sem_site} sem site, ${c.presenca_fraca} só com rede social.`);
  } catch (error) {
    if (error.name === 'AbortError') return;
    $('#list').replaceChildren();
    $('#result-count').textContent = '';
    showError(error.message, runSearch);
  } finally {
    btn.removeAttribute('aria-busy');
    btn.textContent = 'Consultar';
  }
}

/**
 * Modo gratuito: o navegador consulta o Overpass direto. Assim cada visitante usa a cota
 * do próprio IP, em vez de todos dividirem os IPs compartilhados do servidor.
 */
async function searchOsmInBrowser(query, signal) {
  const result = await searchBusinessesOsm(query, (q) => osmSearchWithFallback(q, { signal }));
  return { mock: false, provider: 'osm', query, ...result };
}

/**
 * Geoapify pelo servidor (chave secreta). Se a cota grátis do dia acabar ou o serviço falhar,
 * a mesma busca vai para os servidores públicos do OpenStreetMap, sem custo.
 */
async function searchGeoapify(query, signal) {
  try {
    return await searchBusinesses(query, signal);
  } catch (error) {
    if (error.name === 'AbortError' || error.status === 400) throw error;
    $('#result-count').textContent = 'Geoapify indisponível. Consultando o OpenStreetMap: pode levar até 1 minuto…';
    const data = await searchOsmInBrowser(query, signal);
    const why = { quota: 'Os créditos grátis de hoje da Geoapify acabaram', key: 'A chave da Geoapify foi recusada' }[error.code] ?? 'A Geoapify não respondeu';
    data.warnings = [`${why}: a busca usou os servidores públicos do OpenStreetMap.`, ...data.warnings];
    return data;
  }
}

function renderAttribution(data) {
  const el = $('#attribution');
  if (data.mock) return el.replaceChildren('Modo demonstração: comércios, endereços e telefones fictícios.');
  if (data.provider === 'google') return el.replaceChildren('Dados de empresas: Google Maps.');
  el.replaceChildren(
    ...(data.provider === 'geoapify' ? [
      h('a', { href: 'https://www.geoapify.com/', target: '_blank', rel: 'noopener noreferrer' }, 'Powered by Geoapify'),
      ' · ',
    ] : []),
    'Dados © ',
    h('a', { href: 'https://www.openstreetmap.org/copyright', target: '_blank', rel: 'noopener noreferrer' }, 'colaboradores do OpenStreetMap'),
    ' (ODbL). Um comércio pode ter site que ninguém cadastrou no mapa: confira no Google Maps antes de entrar em contato.',
  );
}

function renderNotice(data) {
  const notes = [];
  if (data.provider === 'osm' || data.provider === 'geoapify') {
    notes.push(...data.warnings);
    if (data.stats.saturatedRequests > 0) notes.push('A área tem muitos comércios e nem todos vieram. Diminua a distância ou os tipos.');
  } else if (data.stats.saturatedRequests > 0) {
    notes.push(`${plural(data.stats.saturatedRequests, 'consulta chegou', 'consultas chegaram')} ao teto de 20 resultados: deve haver mais comércios. Use uma cobertura maior ou uma distância menor.`);
  }
  if (data.stats.failedRequests > 0) notes.push(`${plural(data.stats.failedRequests, 'consulta falhou', 'consultas falharam')}: ${data.warnings[0] ?? ''}`);
  const el = $('#notice');
  el.textContent = notes.join(' ');
  el.hidden = !notes.length;
}

// ---------- Resultados ----------

function refresh() {
  const f = readFilters();
  const items = applyFilters(state.results, f);
  renderList(items, { selectedId: state.selectedId, onSelect: (id) => pick(id, { fromList: true }), onCopy: copyText });
  map.renderMarkers(items, state.selectedId);
  const n = activeFilterCount(f, state.allTypes);
  const pill = $('#filters-count');
  pill.textContent = n ? `${n} ativo${n > 1 ? 's' : ''}` : '';
  pill.hidden = !n;
}

function pick(id, { fromList = false } = {}) {
  state.selectedId = id;
  markSelected(id, { scroll: !fromList });
  const items = applyFilters(state.results, readFilters());
  map.renderMarkers(items, id);
  const r = state.results.find((x) => x.id === id);
  if (fromList) {
    map.focusMarker(r);
    if (mobile.matches) setMapDisplay(true);
  } else if (r) {
    setMapDisplay(false);
    announce(`${r.name}, ${r.statusLabel}, a ${fmtDistance(r.distance)}.`);
  }
}

function setMapDisplay(on) {
  document.body.classList.toggle('show-map', on && mobile.matches);
  const radio = $(`input[name="display"][value="${on ? 'map' : 'list'}"]`);
  if (radio) radio.checked = true;
}

// ---------- Estado inicial pela URL (links compartilháveis) ----------

function readUrl() {
  const p = new URLSearchParams(location.search);
  const lat = Number(p.get('lat'));
  const lng = Number(p.get('lng'));
  return {
    place: p.has('lat') && p.has('lng') && Number.isFinite(lat) && Number.isFinite(lng) ? { label: p.get('local') || 'Ponto escolhido', lat, lng } : null,
    radius: p.get('raio'),
    types: p.get('cat')?.split(',').filter(Boolean) ?? null,
    density: p.get('cob'),
    auto: p.get('auto') === '1',
  };
}

// ---------- Início ----------

const isGeoapify = () => state.config?.provider === 'geoapify';
/** OSM e Geoapify: dados abertos do OpenStreetMap, mapa Leaflet, sem avaliações. */
const isOsm = () => state.config?.provider === 'osm' || isGeoapify();

/** Ajusta a interface ao provedor: o OpenStreetMap não tem avaliações nem precisa de cobertura. */
function applyProvider() {
  const { mock, features = {} } = state.config;
  const badge = $('#mode-badge');
  if (mock) badge.hidden = false;
  else if (isOsm()) {
    badge.textContent = isGeoapify() ? 'Gratuito · Geoapify' : 'Gratuito · OpenStreetMap';
    badge.hidden = false;
  }
  if (features.density === false) $('#step-cob').closest('.step').hidden = true;
  if (features.ratings === false) {
    for (const input of $$('input[name="f-extra"][value="rating4"], input[name="f-extra"][value="popular"]')) {
      input.closest('label').hidden = true;
      input.checked = false;
    }
    const reviews = $('#sort option[value="reviews"]');
    if (reviews) reviews.hidden = reviews.disabled = true;
  }
}

async function init() {
  state.config = await getConfig();
  const url = readUrl();
  applyProvider();

  renderTypeGroups(state.config.categories, state.config.groups, url.types ?? POPULAR);
  if (url.radius) $(`input[name="radius"][value="${CSS.escape(url.radius)}"]`)?.click();
  if (url.density) $(`input[name="density"][value="${CSS.escape(url.density)}"]`)?.click();

  setupTabs();
  setupPlace();

  const center = url.place ?? DEFAULT_CENTER;
  if (isOsm()) {
    map.initOsmMap({
      center,
      onMapClick: (lat, lng) => {
        $('#place-input').value = 'Ponto no mapa';
        setPlace({ label: 'Ponto no mapa', lat, lng });
      },
      onMarkerPick: pick,
    }).then(() => state.place && map.setArea({ ...state.place, radius: radius() }))
      .catch((err) => map.showMessage('Mapa indisponível', err.message));
  } else if (state.config.mapsKey) {
    map.initGoogleMap(state.config.mapsKey, {
      center,
      onMapClick: (lat, lng) => {
        $('#place-input').value = 'Ponto no mapa';
        setPlace({ label: 'Ponto no mapa', lat, lng });
      },
      onMarkerPick: pick,
    }).then(() => state.place && map.setArea({ ...state.place, radius: radius() }))
      .catch((err) => map.showMessage('Mapa indisponível', err.message));
  } else if (state.config.mock) {
    map.showMessage('Escolha um local e consulte', 'No modo demonstração, os comércios fictícios aparecem num radar ao redor do ponto escolhido.');
  } else {
    map.showMessage('Mapa desativado', 'Defina GOOGLE_MAPS_BROWSER_KEY no .env para ver os comércios no Google Maps. A lista funciona normalmente.');
  }

  if (url.place) {
    $('#place-input').value = url.place.label;
    setPlace(url.place, { fromUser: false });
  }

  $('#search-form').addEventListener('submit', runSearch);
  $('#search-form').addEventListener('change', (e) => {
    if (e.target.name === 'radius' && state.place) map.setArea({ ...state.place, radius: radius() });
    if (['type', 'radius', 'density'].includes(e.target.name)) updateEstimate();
  });
  $('#clear-types').addEventListener('click', () => {
    $$('input[name="type"]').forEach((b) => { b.checked = false; });
    updateEstimate();
    announce('Tipos limpos.');
  });
  $('#edit-search').addEventListener('click', () => selectTab($('#tab-consulta'), { focus: true }));
  $('#filters-toggle').addEventListener('click', (e) => {
    const btn = e.currentTarget;
    const open = btn.getAttribute('aria-expanded') !== 'true';
    btn.setAttribute('aria-expanded', String(open));
    $('#filters-body').hidden = !open;
  });
  $('#filters-body').addEventListener('change', refresh);
  $('#sort').addEventListener('change', refresh);
  $$('input[name="display"]').forEach((r) => r.addEventListener('change', () => setMapDisplay(r.value === 'map' && r.checked)));
  mobile.addEventListener('change', () => setMapDisplay(false));

  // Em telas pequenas os filtros começam recolhidos.
  if (mobile.matches) $('#filters-toggle').click();

  updateEstimate();
  if (url.auto && url.place) runSearch();
}

init().catch((e) => showError(`Não foi possível iniciar: ${e.message}`));
