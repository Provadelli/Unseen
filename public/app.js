// Radar Sem Site: interface. Sem dependências; o mapa é a Maps JavaScript API.

const DEFAULT_CENTER = { lat: -23.5503, lng: -46.6339 }; // Praça da Sé, São Paulo
const POPULAR = ['restaurant', 'bakery', 'beauty_salon', 'barber_shop', 'car_repair', 'pet_store'];
const STATUS = {
  sem_site: { label: 'Sem site', color: '#E4572E' },
  presenca_fraca: { label: 'Só rede social', color: '#D98E04' },
  com_site: { label: 'Com site', color: '#8A94A6' },
};
const CONTACTED_KEY = 'radar-sem-site:contatados';

const $ = (sel) => document.querySelector(sel);
const state = {
  config: null,
  center: { ...DEFAULT_CENTER },
  results: [],
  filters: new Set(['sem_site', 'presenca_fraca']),
  hideContacted: false,
  // Guardamos só o place_id e a marcação do usuário: os termos do Google
  // permitem armazenar place IDs, não o conteúdo das fichas.
  contacted: new Set(JSON.parse(localStorage.getItem(CONTACTED_KEY) ?? '[]')),
  selectedId: null,
  map: null,
  circle: null,
  markers: new Map(),
  lastQuery: null,
};

/** Cria elementos sem innerHTML: o texto vindo da API nunca vira HTML. */
function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

const fmtDistance = (m) => (m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`);

function showError(message) {
  const el = $('#error');
  el.textContent = message;
  el.hidden = !message;
}

// ---------- Formulário ----------

function selectedTypes() {
  return [...document.querySelectorAll('#categories input:checked')].map((i) => i.value);
}

function updateEstimate() {
  const types = selectedTypes().length;
  const density = Number($('#density').value);
  const requests = types * density * density;
  const max = state.config?.limits.maxRequests ?? 30;
  const el = $('#estimate');
  if (types === 0) {
    el.textContent = 'Escolha ao menos uma categoria.';
  } else if (state.config?.mock) {
    el.textContent = `Esta busca faria ${requests} consulta(s). No modo demonstração, nada é cobrado.`;
  } else {
    el.textContent = `Esta busca fará ${requests} consulta(s) pagas à Places API.${requests > max ? ` Acima do limite de ${max}.` : ''}`;
  }
  $('#search-btn').disabled = types === 0 || requests > max;
}

function updateRadiusLabel() {
  $('#radius-out').textContent = fmtDistance(Number($('#radius').value));
}

function setCenter(lat, lng, { pan = false } = {}) {
  state.center = { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
  $('#lat').value = state.center.lat;
  $('#lng').value = state.center.lng;
  if (state.circle) state.circle.setCenter(state.center);
  if (pan && state.map) state.map.panTo(state.center);
}

function renderCategories(categories, checked) {
  const box = $('#categories');
  box.replaceChildren(
    ...categories.map((c) =>
      h('label', {}, h('input', { type: 'checkbox', value: c.type, checked: checked.includes(c.type), onchange: updateEstimate }), c.label),
    ),
  );
}

function readUrlParams() {
  const p = new URLSearchParams(location.search);
  const lat = Number(p.get('lat'));
  const lng = Number(p.get('lng'));
  return {
    center: p.has('lat') && p.has('lng') && Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null,
    radius: Number(p.get('raio')) || null,
    types: p.get('cat')?.split(',').filter(Boolean) ?? null,
    density: Number(p.get('cob')) || null,
    auto: p.get('auto') === '1',
  };
}

function writeUrlParams(query) {
  const p = new URLSearchParams({
    lat: query.lat,
    lng: query.lng,
    raio: query.radius,
    cat: query.types.join(','),
    cob: query.density,
  });
  history.replaceState(null, '', `?${p}`);
}

// ---------- Busca ----------

async function runSearch(event) {
  event?.preventDefault();
  showError('');
  const query = {
    lat: Number($('#lat').value),
    lng: Number($('#lng').value),
    radius: Number($('#radius').value),
    types: selectedTypes(),
    density: Number($('#density').value),
  };
  const btn = $('#search-btn');
  btn.disabled = true;
  btn.textContent = 'Buscando…';
  try {
    const res = await fetch('/api/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(query),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? `Erro ${res.status}`);
    state.results = data.results;
    state.lastQuery = query;
    state.selectedId = null;
    writeUrlParams(query);
    renderSummary(data);
    renderResults();
    fitToSearch();
  } catch (error) {
    showError(error.message === 'Failed to fetch' ? 'Não foi possível falar com o servidor.' : error.message);
  } finally {
    btn.textContent = 'Buscar comércios';
    updateEstimate();
  }
}

function renderSummary(data) {
  $('#results').hidden = false;
  for (const [status, n] of Object.entries(data.stats.counts)) {
    document.querySelector(`[data-count="${status}"]`).textContent = n;
  }
  const notes = [];
  if (data.stats.saturatedRequests > 0) {
    notes.push(`${data.stats.saturatedRequests} consulta(s) atingiram o limite de 20 resultados: deve haver mais comércios. Aumente a cobertura ou reduza o raio.`);
  }
  if (data.stats.failedRequests > 0) {
    notes.push(`${data.stats.failedRequests} consulta(s) falharam: ${data.warnings[0] ?? ''}`);
  }
  const notice = $('#notice');
  notice.textContent = notes.join(' ');
  notice.hidden = notes.length === 0;
  $('#attribution').textContent = data.mock
    ? 'Modo demonstração: todos os comércios, endereços e telefones são fictícios.'
    : 'Dados de empresas: Google Maps.';
}

function visibleResults() {
  return state.results.filter(
    (r) => state.filters.has(r.status) && !(state.hideContacted && state.contacted.has(r.id)),
  );
}

function toggleContacted(id) {
  if (state.contacted.has(id)) state.contacted.delete(id);
  else state.contacted.add(id);
  localStorage.setItem(CONTACTED_KEY, JSON.stringify([...state.contacted]));
  renderResults();
}

function card(r) {
  const contacted = state.contacted.has(r.id);
  const tagText = r.status === 'presenca_fraca' && r.websiteHost ? `${STATUS[r.status].label}: ${r.websiteHost}` : STATUS[r.status].label;
  const rating = r.rating ? ` · ★ ${String(r.rating).replace('.', ',')} (${r.ratingCount})` : '';
  return h(
    'li',
    {
      class: `card s-${r.status}${contacted ? ' contacted' : ''}${state.selectedId === r.id ? ' selected' : ''}`,
      'data-id': r.id,
      tabindex: '0',
      onclick: () => select(r.id, { fromList: true }),
      onkeydown: (e) => { if (e.key === 'Enter' && e.target === e.currentTarget) select(r.id, { fromList: true }); },
    },
    h('h3', {}, r.name),
    h('p', { class: 'meta' }, `${r.typeLabel} · ${fmtDistance(r.distance)}${rating}`),
    h('p', { class: 'address' }, r.address),
    h('span', { class: `tag s-${r.status}` }, tagText),
    h(
      'div',
      { class: 'actions', onclick: (e) => e.stopPropagation() },
      r.phone && h('a', { href: `tel:${r.phone.replace(/[^\d+]/g, '')}` }, `Ligar ${r.phone}`),
      r.whatsapp && h('a', { href: r.whatsapp, target: '_blank', rel: 'noopener noreferrer' }, 'WhatsApp'),
      r.website && r.status !== 'sem_site' && h('a', { href: r.website, target: '_blank', rel: 'noopener noreferrer' }, 'Abrir link'),
      r.mapsUrl && h('a', { href: r.mapsUrl, target: '_blank', rel: 'noopener noreferrer' }, 'Ver no Google Maps'),
      h('button', { type: 'button', 'aria-pressed': String(contacted), onclick: () => toggleContacted(r.id) }, contacted ? 'Contatado ✓' : 'Marcar como contatado'),
    ),
  );
}

function renderResults() {
  const items = visibleResults();
  const list = $('#list');
  list.replaceChildren(
    ...(items.length ? items.map(card) : [h('li', { class: 'hint' }, 'Nenhum comércio com os filtros atuais.')]),
  );
  renderMarkers(items);
}

function select(id, { fromList = false } = {}) {
  state.selectedId = id;
  document.querySelectorAll('.card.selected').forEach((c) => c.classList.remove('selected'));
  const el = document.querySelector(`.card[data-id="${CSS.escape(id)}"]`);
  el?.classList.add('selected');
  if (!fromList) el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  const r = state.results.find((x) => x.id === id);
  if (fromList && r && state.map) state.map.panTo({ lat: r.lat, lng: r.lng });
  if (!state.map) renderMarkers(visibleResults());
}

// ---------- Mapa (Google) ou radar (demonstração) ----------

function loadGoogleMaps(key) {
  return new Promise((resolve, reject) => {
    window.__radarMapsReady = resolve;
    window.gm_authFailure = () => showMapMessage('A chave do mapa foi recusada pelo Google. Confira a GOOGLE_MAPS_BROWSER_KEY e as restrições de site dela.');
    const s = document.createElement('script');
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly&loading=async&language=pt-BR&region=BR&callback=__radarMapsReady`;
    s.async = true;
    s.onerror = () => reject(new Error('Não foi possível carregar o Google Maps.'));
    document.head.append(s);
  });
}

async function initGoogleMap(key) {
  await loadGoogleMaps(key);
  const { Map, Circle } = await google.maps.importLibrary('maps');
  await google.maps.importLibrary('marker');
  state.map = new Map($('#map'), {
    center: state.center,
    zoom: 15,
    mapId: 'DEMO_MAP_ID',
    clickableIcons: false,
    streetViewControl: false,
    mapTypeControl: false,
  });
  state.circle = new Circle({
    map: state.map,
    center: state.center,
    radius: Number($('#radius').value),
    strokeColor: '#14213D',
    strokeWeight: 1.5,
    fillColor: '#E4572E',
    fillOpacity: 0.05,
    clickable: false,
  });
  state.map.addListener('click', (e) => setCenter(e.latLng.lat(), e.latLng.lng()));
}

function showMapMessage(text) {
  $('#map').hidden = true;
  const box = $('#map-fallback');
  box.hidden = false;
  box.replaceChildren(h('p', { class: 'msg' }, text));
}

function fitToSearch() {
  if (state.map && state.circle) {
    state.circle.setCenter({ lat: state.lastQuery.lat, lng: state.lastQuery.lng });
    state.circle.setRadius(state.lastQuery.radius);
    state.map.fitBounds(state.circle.getBounds());
  }
}

function renderMarkers(items) {
  if (state.map) return renderGoogleMarkers(items);
  if (state.config?.mock && state.lastQuery) return renderRadar(items);
}

function renderGoogleMarkers(items) {
  const { AdvancedMarkerElement, PinElement } = google.maps.marker;
  for (const marker of state.markers.values()) marker.map = null;
  state.markers.clear();
  for (const r of items) {
    const color = STATUS[r.status].color;
    const pin = new PinElement({ background: color, borderColor: '#14213D', glyphColor: '#ffffff', scale: r.status === 'sem_site' ? 1.1 : 0.85 });
    const marker = new AdvancedMarkerElement({ map: state.map, position: { lat: r.lat, lng: r.lng }, title: r.name, content: pin.element });
    marker.addListener('click', () => select(r.id));
    state.markers.set(r.id, marker);
  }
}

/** Visual de radar para o modo demonstração: posições relativas ao centro, sem mapa de fundo. */
function renderRadar(items) {
  const { lat, lng, radius } = state.lastQuery;
  const mPerDegLat = 111320;
  const mPerDegLng = 111320 * Math.cos((lat * Math.PI) / 180);
  const svgNs = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNs, 'svg');
  svg.setAttribute('viewBox', '-100 -100 200 200');
  svg.setAttribute('class', 'radar');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `Radar com ${items.length} comércios ao redor do centro da busca`);
  for (const r of [30, 60, 90]) {
    const ring = document.createElementNS(svgNs, 'circle');
    ring.setAttribute('r', r);
    ring.setAttribute('class', 'ring');
    svg.append(ring);
  }
  for (const r of items) {
    const x = (((r.lng - lng) * mPerDegLng) / radius) * 90;
    const y = (-((r.lat - lat) * mPerDegLat) / radius) * 90;
    const dot = document.createElementNS(svgNs, 'circle');
    dot.setAttribute('cx', x.toFixed(2));
    dot.setAttribute('cy', y.toFixed(2));
    dot.setAttribute('r', r.status === 'sem_site' ? 3.4 : 2.6);
    dot.setAttribute('fill', STATUS[r.status].color);
    dot.setAttribute('class', `dot${state.selectedId === r.id ? ' selected' : ''}`);
    const title = document.createElementNS(svgNs, 'title');
    title.textContent = r.name;
    dot.append(title);
    dot.addEventListener('click', () => select(r.id));
    svg.append(dot);
  }
  const center = document.createElementNS(svgNs, 'circle');
  center.setAttribute('r', 2.2);
  center.setAttribute('fill', '#14213D');
  svg.append(center);
  $('#map-fallback').replaceChildren(
    h('div', {}, svg, h('p', { class: 'radar-caption' }, `Modo demonstração · raio de ${fmtDistance(radius)} · dados fictícios, sem mapa de fundo`)),
  );
}

// ---------- Início ----------

async function init() {
  const res = await fetch('/api/config');
  state.config = await res.json();
  const params = readUrlParams();

  if (state.config.mock) {
    const badge = $('#mode-badge');
    badge.textContent = 'Modo demonstração: dados fictícios';
    badge.hidden = false;
  }

  if (params.center) state.center = params.center;
  setCenter(state.center.lat, state.center.lng);
  if (params.radius) $('#radius').value = params.radius;
  if (params.density) $('#density').value = String(params.density);
  renderCategories(state.config.categories, params.types ?? POPULAR);
  updateRadiusLabel();
  updateEstimate();

  if (state.config.mapsKey) {
    initGoogleMap(state.config.mapsKey).catch((e) => showMapMessage(e.message));
  } else if (state.config.mock) {
    showMapMessage('Faça uma busca para ver os comércios fictícios no radar.');
  } else {
    showMapMessage('Mapa desativado: defina GOOGLE_MAPS_BROWSER_KEY no .env para ver os comércios no Google Maps. A lista ao lado funciona normalmente.');
  }

  $('#search-form').addEventListener('submit', runSearch);
  $('#density').addEventListener('change', updateEstimate);
  $('#radius').addEventListener('input', () => {
    updateRadiusLabel();
    state.circle?.setRadius(Number($('#radius').value));
  });
  for (const id of ['#lat', '#lng']) {
    $(id).addEventListener('change', () => {
      const lat = Number($('#lat').value);
      const lng = Number($('#lng').value);
      if (Number.isFinite(lat) && Number.isFinite(lng)) setCenter(lat, lng, { pan: true });
    });
  }
  $('#locate-btn').addEventListener('click', () => {
    if (!navigator.geolocation) return showError('Este navegador não informa a localização.');
    navigator.geolocation.getCurrentPosition(
      (pos) => setCenter(pos.coords.latitude, pos.coords.longitude, { pan: true }),
      () => showError('Não foi possível obter sua localização. Clique no mapa ou digite as coordenadas.'),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  });
  document.querySelectorAll('[data-cats]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const pick = btn.dataset.cats === 'popular' ? POPULAR : [];
      document.querySelectorAll('#categories input').forEach((i) => { i.checked = pick.includes(i.value); });
      updateEstimate();
    }),
  );
  document.querySelectorAll('.counter').forEach((btn) =>
    btn.addEventListener('click', () => {
      const s = btn.dataset.status;
      if (state.filters.has(s)) state.filters.delete(s);
      else state.filters.add(s);
      btn.setAttribute('aria-pressed', String(state.filters.has(s)));
      renderResults();
    }),
  );
  $('#hide-contacted').addEventListener('change', (e) => {
    state.hideContacted = e.target.checked;
    renderResults();
  });

  if (params.auto) runSearch();
}

init().catch((e) => showError(`Falha ao iniciar: ${e.message}`));
