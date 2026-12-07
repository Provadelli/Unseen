// Mapa: Google Maps (dados da Places API), Leaflet com OpenStreetMap (modo gratuito)
// ou radar abstrato no modo demonstração.
// Os termos do Google exigem que dados da Places API apareçam num mapa do Google,
// por isso o Leaflet só é usado com dados do OpenStreetMap.
import { $, h, svg } from './dom.js';
import { fmtDistance } from './format.js';

const host = () => $('#map');
const fallback = () => $('#map-fallback');

let gmap = null;
let circle = null;
const markers = new Map();
let onPick = () => {};
let radarState = null;
let lmap = null; // Leaflet
let lcircle = null;

export const hasMap = () => gmap !== null || lmap !== null;

// Leaflet 1.9.4 pelo unpkg, travado por hash (SRI): se o arquivo mudar, o navegador recusa.
const LEAFLET = {
  css: { href: 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css', integrity: 'sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=' },
  js: { src: 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js', integrity: 'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=' },
};

function loadLeaflet() {
  if (window.L) return Promise.resolve();
  const css = document.createElement('link');
  Object.assign(css, { rel: 'stylesheet', href: LEAFLET.css.href, integrity: LEAFLET.css.integrity, crossOrigin: '' });
  document.head.append(css);
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    Object.assign(s, { src: LEAFLET.js.src, integrity: LEAFLET.js.integrity, crossOrigin: '', async: true });
    s.onload = resolve;
    s.onerror = () => reject(new Error('Não foi possível carregar o mapa. A lista funciona normalmente.'));
    document.head.append(s);
  });
}

/** Mapa gratuito: Leaflet com os blocos do OpenStreetMap. */
export async function initOsmMap({ center, onMapClick, onMarkerPick }) {
  onPick = onMarkerPick;
  await loadLeaflet();
  host().hidden = false;
  fallback().hidden = true;
  lmap = L.map(host(), { zoomControl: true, attributionControl: true }).setView([center.lat, center.lng], 14);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">colaboradores do OpenStreetMap</a>',
  }).addTo(lmap);
  lcircle = L.circle([center.lat, center.lng], {
    radius: 1000, color: '#6D28D9', weight: 1.5, opacity: 0.9, fillColor: '#6D28D9', fillOpacity: 0.06, interactive: false,
  }).addTo(lmap);
  lmap.on('click', (e) => onMapClick(e.latlng.lat, e.latlng.lng));
}

function loadScript(key) {
  return new Promise((resolve, reject) => {
    window.__unseenMapsReady = resolve;
    window.gm_authFailure = () =>
      showMessage('Mapa indisponível', 'O Google recusou a chave do mapa. Confira a GOOGLE_MAPS_BROWSER_KEY e as restrições de site dela.');
    const s = document.createElement('script');
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly&loading=async&language=pt-BR&region=BR&callback=__unseenMapsReady`;
    s.async = true;
    s.onerror = () => reject(new Error('Não foi possível carregar o Google Maps.'));
    document.head.append(s);
  });
}

/** Carrega o Google Maps. `onMapClick(lat, lng)` define o centro ao clicar. */
export async function initGoogleMap(key, { center, onMapClick, onMarkerPick }) {
  onPick = onMarkerPick;
  await loadScript(key);
  const { Map, Circle } = await google.maps.importLibrary('maps');
  await google.maps.importLibrary('marker');
  gmap = new Map(host(), {
    center,
    zoom: 14,
    mapId: 'DEMO_MAP_ID',
    colorScheme: google.maps.ColorScheme?.FOLLOW_SYSTEM,
    clickableIcons: false,
    streetViewControl: false,
    mapTypeControl: false,
    fullscreenControl: false,
  });
  circle = new Circle({
    map: gmap,
    center,
    radius: 1000,
    strokeColor: '#6D28D9',
    strokeOpacity: 0.9,
    strokeWeight: 1.5,
    fillColor: '#6D28D9',
    fillOpacity: 0.06,
    clickable: false,
  });
  gmap.addListener('click', (e) => onMapClick(e.latLng.lat(), e.latLng.lng()));
  host().hidden = false;
  fallback().hidden = true;
}

export function showMessage(title, text) {
  host().hidden = true;
  const box = fallback();
  box.hidden = false;
  box.replaceChildren(
    h('div', { class: 'map-msg' }, h('img', { src: '/logo.svg', alt: '', width: 56, height: 56 }), h('strong', {}, title), h('p', {}, text)),
  );
}

export function setArea({ lat, lng, radius }, { fit = false } = {}) {
  if (lmap) {
    lcircle.setLatLng([lat, lng]);
    lcircle.setRadius(radius);
    if (fit) lmap.fitBounds(lcircle.getBounds(), { padding: [24, 24] });
    else lmap.panTo([lat, lng]);
    return;
  }
  if (!gmap) return;
  circle.setCenter({ lat, lng });
  circle.setRadius(radius);
  if (fit) gmap.fitBounds(circle.getBounds(), 24);
  else gmap.panTo({ lat, lng });
}

export function renderMarkers(items, selectedId) {
  if (gmap) return renderGoogle(items, selectedId);
  if (lmap) return renderLeaflet(items, selectedId);
  if (radarState) return renderRadar(items, selectedId);
}

function renderGoogle(items, selectedId) {
  const { AdvancedMarkerElement } = google.maps.marker;
  const keep = new Set(items.map((r) => r.id));
  for (const [id, m] of markers) {
    if (!keep.has(id)) {
      m.map = null;
      markers.delete(id);
    }
  }
  for (const r of items) {
    let m = markers.get(r.id);
    if (!m) {
      m = new AdvancedMarkerElement({
        map: gmap,
        position: { lat: r.lat, lng: r.lng },
        title: `${r.name}: ${r.statusLabel}`,
        content: h('div', { class: `pin pin-${r.status}` }),
        gmpClickable: true,
      });
      m.addListener('click', () => onPick(r.id));
      markers.set(r.id, m);
    }
    m.content.classList.toggle('selected', r.id === selectedId);
    m.zIndex = r.id === selectedId ? 1000 : r.status === 'sem_site' ? 2 : 1;
  }
}

function renderLeaflet(items, selectedId) {
  const keep = new Set(items.map((r) => r.id));
  for (const [id, m] of markers) {
    if (!keep.has(id)) {
      m.remove();
      markers.delete(id);
    }
  }
  for (const r of items) {
    const cls = `pin pin-${r.status}${r.id === selectedId ? ' selected' : ''}`;
    let m = markers.get(r.id);
    if (!m) {
      m = L.marker([r.lat, r.lng], {
        icon: L.divIcon({ className: 'pin-wrap', html: `<div class="${cls}"></div>`, iconSize: [18, 18], iconAnchor: [9, 9] }),
        title: `${r.name}: ${r.statusLabel}`,
        alt: `${r.name}: ${r.statusLabel}`,
        keyboard: true,
      }).addTo(lmap);
      m.on('click', () => onPick(r.id));
      markers.set(r.id, m);
    } else {
      m.getElement()?.firstElementChild?.setAttribute('class', cls);
    }
    m.setZIndexOffset(r.id === selectedId ? 1000 : r.status === 'sem_site' ? 2 : 1);
  }
}

export function focusMarker(r) {
  if (!r) return;
  if (gmap) gmap.panTo({ lat: r.lat, lng: r.lng });
  if (lmap) lmap.panTo([r.lat, r.lng]);
}

// ---------- Radar do modo demonstração ----------

export function setupRadar(query, onRadarPick) {
  radarState = { ...query };
  onPick = onRadarPick;
}

function renderRadar(items, selectedId) {
  const { lat, lng, radius } = radarState;
  const mLat = 111320;
  const mLng = 111320 * Math.cos((lat * Math.PI) / 180);
  const R = 92;
  const sweep = svg('path', { class: 'sweep', d: `M0 0 L0 -${R} A${R} ${R} 0 0 1 ${(R * Math.sin(Math.PI / 4)).toFixed(2)} ${(-R * Math.cos(Math.PI / 4)).toFixed(2)} Z` });
  const defs = svg(
    'defs',
    {},
    svg(
      'linearGradient',
      { id: 'sweep', x1: '0', y1: '0', x2: '1', y2: '0' },
      svg('stop', { offset: '0', 'stop-color': '#8b5cf6', 'stop-opacity': '0' }),
      svg('stop', { offset: '1', 'stop-color': '#8b5cf6', 'stop-opacity': '0.22' }),
    ),
  );
  const pts = items.map((r) => {
    const x = (((r.lng - lng) * mLng) / radius) * R;
    const y = (-((r.lat - lat) * mLat) / radius) * R;
    const size = r.status === 'sem_site' ? 3.8 : r.status === 'presenca_fraca' ? 3.2 : 2.4;
    const node = svg('circle', {
      cx: x.toFixed(2),
      cy: y.toFixed(2),
      r: r.id === selectedId ? size + 1.6 : size,
      class: `pt pt-${r.status}${r.id === selectedId ? ' selected' : ''}`,
      onclick: () => onPick(r.id),
    });
    node.append(svg('title', {}, document.createTextNode(`${r.name}: ${r.statusLabel}`)));
    return node;
  });
  const sem = items.filter((r) => r.status === 'sem_site').length;
  const chart = svg(
    'svg',
    { class: 'radar', viewBox: '-100 -100 200 200', role: 'img', 'aria-label': `Radar com ${items.length} comércios, ${sem} sem site, num raio de ${fmtDistance(radius)}. A lista ao lado tem os mesmos dados.` },
    defs,
    sweep,
    svg('line', { class: 'axis', x1: -R, y1: 0, x2: R, y2: 0 }),
    svg('line', { class: 'axis', x1: 0, y1: -R, x2: 0, y2: R }),
    svg('circle', { class: 'ring', r: R / 3 }),
    svg('circle', { class: 'ring', r: (2 * R) / 3 }),
    svg('circle', { class: 'ring ring-out', r: R }),
    ...pts,
    svg('circle', { class: 'center', r: 2.4 }),
  );
  host().hidden = true;
  const box = fallback();
  box.hidden = false;
  box.replaceChildren(h('figure', { class: 'radar-fig' }, chart, h('figcaption', { class: 'radar-caption' }, `Modo demonstração · raio de ${fmtDistance(radius)} · posições fictícias, sem mapa de fundo`)));
}
