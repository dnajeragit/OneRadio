import { actions } from './actions.js';
import { getRankingCountryCode } from './catalog.js';
import { RANKINGS_API_BASE_URL } from './config.js';
import { defaultRadioImage, truncateStationName } from './state.js';

let activeScope = 'global';
let latestRequest = 0;
let initialized = false;

function apiUrl(path) {
  const baseUrl = RANKINGS_API_BASE_URL.trim().replace(/\/+$/, '');
  return baseUrl ? `${baseUrl}${path}` : '';
}

async function fetchApi(path, options = {}) {
  const url = apiUrl(path);
  if (!url) throw new Error('El servicio de rankings todavía no está configurado.');

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal
    });
    if (!response.ok) {
      throw new Error(`El servicio de rankings respondió ${response.status}.`);
    }
    return response.json();
  } finally {
    window.clearTimeout(timeout);
  }
}

async function stationIdFor(station) {
  const radioBrowserId = station?.stationuuid;
  if (typeof radioBrowserId === 'string' && radioBrowserId) return radioBrowserId;

  const stationUrl = typeof station?.url_resolved === 'string' ? station.url_resolved.trim() : '';
  if (!stationUrl || !globalThis.crypto?.subtle) return '';

  const digest = await globalThis.crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(stationUrl)
  );
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

function createEventId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  if (!globalThis.crypto?.getRandomValues) {
    throw new Error('Este dispositivo no permite crear un identificador seguro para la escucha.');
  }

  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export async function recordListeningPlay(station, country) {
  if (!apiUrl('/listen')) return;

  const stationId = await stationIdFor(station);
  if (!stationId) {
    throw new Error('La emisora no tiene un identificador que permita incluirla en el ranking.');
  }

  await fetchApi('/listen', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      eventId: createEventId(),
      stationId,
      stationName: station.name || 'Radio sin nombre',
      stationUrl: station.url_resolved || '',
      favicon: station.favicon || '',
      stationCountry: station.country || '',
      country: country || null
    })
  });
}

export async function recordPlaybackFailure(station, failureType) {
  if (!apiUrl('/failures')) return;

  const stationId = await stationIdFor(station);
  if (!stationId) {
    throw new Error('La emisora no tiene un identificador para registrar el fallo.');
  }

  await fetchApi('/failures', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      eventId: createEventId(),
      stationId,
      stationName: station.name || 'Radio sin nombre',
      stationUrl: station.url_resolved || '',
      favicon: station.favicon || '',
      stationCountry: station.country || '',
      failureType
    })
  });
}

function setRankingStatus(message) {
  const status = document.getElementById('rankingsStatus');
  if (status) status.textContent = message;
}

function renderRankingItems(items) {
  const container = document.getElementById('rankingsList');
  container.replaceChildren();

  if (!items.length) {
    setRankingStatus('Todavía no hay escuchas suficientes para mostrar este ranking.');
    return;
  }

  setRankingStatus('Emisoras con más sesiones de al menos 30 segundos en los últimos 30 días.');
  items.forEach((item, index) => {
    const card = document.createElement('article');
    card.className = 'card ranking-card';

    const rank = document.createElement('span');
    rank.className = 'ranking-position';
    rank.textContent = `#${index + 1}`;

    const image = document.createElement('img');
    image.src = item.favicon || defaultRadioImage;
    image.alt = '';
    image.onerror = () => {
      image.src = defaultRadioImage;
      image.onerror = null;
    };

    const title = document.createElement('h3');
    title.textContent = truncateStationName(item.stationName || 'Radio sin nombre');
    title.title = item.stationName || 'Radio sin nombre';

    const country = document.createElement('p');
    country.className = 'ranking-country';
    country.textContent = item.stationCountry || 'País de la emisora desconocido';

    const plays = document.createElement('p');
    plays.className = 'ranking-plays';
    plays.textContent = `${item.plays} ${item.plays === 1 ? 'escucha válida' : 'escuchas válidas'}`;

    const playButton = document.createElement('button');
    playButton.type = 'button';
    playButton.textContent = '▶ Escuchar';
    playButton.addEventListener('click', () => {
      actions.play(item.stationUrl, item.stationName, {
        stationuuid: item.stationId,
        name: item.stationName,
        url_resolved: item.stationUrl,
        favicon: item.favicon,
        country: item.stationCountry
      });
    });

    card.append(rank, image, title, country, plays, playButton);
    container.appendChild(card);
  });
}

export async function renderRankings(scope = activeScope) {
  activeScope = scope;
  const requestId = ++latestRequest;
  const countryCode = scope === 'country' ? getRankingCountryCode() : '';
  const list = document.getElementById('rankingsList');
  list.replaceChildren();

  document.querySelectorAll('[data-ranking-scope]').forEach(button => {
    const isActive = button.dataset.rankingScope === scope;
    button.classList.toggle('active', isActive);
    button.setAttribute('aria-pressed', String(isActive));
  });

  if (scope === 'country' && !countryCode) {
    setRankingStatus('No pudimos identificar tu país con el idioma o la zona horaria del dispositivo. Puedes consultar el ranking global.');
    return;
  }

  if (!apiUrl('/rankings')) {
    setRankingStatus('El ranking necesita la API de AWS. Sigue los pasos de aws/README.md para configurarla.');
    return;
  }

  setRankingStatus('Cargando emisoras más escuchadas...');
  try {
    const query = new URLSearchParams({ scope });
    if (scope === 'country') query.set('country', countryCode);
    const result = await fetchApi(`/rankings?${query}`);
    if (requestId !== latestRequest) return;
    renderRankingItems(result.rankings || []);
  } catch (error) {
    if (requestId !== latestRequest) return;
    console.error('No se pudo cargar el ranking de OneRadio.', error);
    setRankingStatus('No se pudo cargar el ranking. Comprueba tu conexión e inténtalo nuevamente.');
  }
}

export function openRankings() {
  renderRankings('global');
}

export function initializeRankings() {
  if (initialized) return;
  initialized = true;

  document.querySelectorAll('[data-ranking-scope]').forEach(button => {
    button.addEventListener('click', () => renderRankings(button.dataset.rankingScope));
  });
}
