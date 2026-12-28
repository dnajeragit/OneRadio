import { state, COUNTRY_ALIASES, PAGE_SIZE, defaultRadioImage, truncateStationName } from './state.js';
import { actions } from './actions.js';

let latestSearchId = 0;

function detectUserCountry() {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  const timeZoneCountries = {
    'America/Santiago': 'Chile',
    'America/Punta_Arenas': 'Chile',
    'Pacific/Easter': 'Chile',
    'America/Argentina/Buenos_Aires': 'Argentina',
    'America/Argentina/Cordoba': 'Argentina',
    'America/Argentina/Mendoza': 'Argentina',
    'America/Montevideo': 'Uruguay',
    'America/Sao_Paulo': 'Brasil',
    'America/Fortaleza': 'Brasil',
    'America/Manaus': 'Brasil',
    'America/Recife': 'Brasil',
    'America/Rio_Branco': 'Brasil',
    'America/Lima': 'Perú',
    'America/Bogota': 'Colombia',
    'America/Guayaquil': 'Ecuador'
  };
  if (timeZoneCountries[timeZone]) return timeZoneCountries[timeZone];
  if (timeZone.startsWith('America/Argentina/')) return 'Argentina';

  const locales = [...(navigator.languages || []), navigator.language || ''];
  for (const locale of locales) {
    const region = new Intl.Locale(locale).region || locale.split('-')[1] || '';
    const country = COUNTRY_ALIASES[region.toUpperCase()];
    if (country) return country;
  }
  return null;
}

function getRankingCountryCode() {
  const timeZoneCountryCodes = {
    'America/Santiago': 'CL',
    'America/Punta_Arenas': 'CL',
    'Pacific/Easter': 'CL',
    'America/Argentina/Buenos_Aires': 'AR',
    'America/Argentina/Cordoba': 'AR',
    'America/Argentina/Mendoza': 'AR',
    'America/Montevideo': 'UY',
    'America/Sao_Paulo': 'BR',
    'America/Fortaleza': 'BR',
    'America/Manaus': 'BR',
    'America/Recife': 'BR',
    'America/Rio_Branco': 'BR',
    'America/Lima': 'PE',
    'America/Bogota': 'CO',
    'America/Guayaquil': 'EC'
  };
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  if (timeZoneCountryCodes[timeZone]) return timeZoneCountryCodes[timeZone];
  if (timeZone.startsWith('America/Argentina/')) return 'AR';

  const locales = [...(navigator.languages || []), navigator.language || ''];
  for (const locale of locales) {
    try {
      const region = new Intl.Locale(locale).region;
      if (region && /^[A-Z]{2}$/.test(region.toUpperCase())) {
        return region.toUpperCase();
      }
    } catch (error) {
      console.warn('Se ignoró una preferencia de idioma no válida al estimar el país.', error);
    }
  }
  return null;
}

function normalizeMediaUrl(value) {
  if (typeof value !== 'string') return '';
  const clean = value.trim();
  if (!clean || clean === 'null' || clean === 'undefined' || clean === 'about:blank') {
    return '';
  }
  return clean;
}

function renderStationsChunk() {
  const container = document.getElementById('results');
  const nextItems = state.allStations.slice(0, state.visibleCount);

  container.innerHTML = '';

  if (!nextItems.length) {
    container.innerHTML = '<div class="empty-state">No se encontraron radios para esta búsqueda.</div>';
    return;
  }

  nextItems.forEach(station => {
    const card = document.createElement('div');
    card.className = 'card';

    const img = document.createElement('img');
    img.src = getStationImage(station);
    img.alt = station.name || 'Radio';
    img.onerror = () => {
      img.src = defaultRadioImage;
      img.onerror = null;
    };

    const name = document.createElement('h3');
    const fullName = station.name || 'Radio sin nombre';
    name.textContent = truncateStationName(fullName);
    name.title = fullName;

    const meta = document.createElement('p');
    meta.textContent = `${station.country || 'Desconocido'} - ${station.language || 'Sin idioma'}`;

    const button = document.createElement('button');
    button.innerHTML = '<span aria-hidden="true">▶</span> Play';
    button.style.display = 'flex';
    button.style.alignItems = 'center';
    button.style.justifyContent = 'center';
    button.style.gap = '8px';
    button.addEventListener('click', () => actions.play(station.url_resolved || '', station.name || 'Radio'));

    const favoriteToggle = document.createElement('button');
    const isFavorite = state.favorites.some(item => actions.getFavoriteKey(item) === actions.getFavoriteKey(station));
    favoriteToggle.textContent = isFavorite ? '★' : '☆';
    favoriteToggle.title = isFavorite ? 'Quitar de favoritos' : 'Agregar a favoritos';
    favoriteToggle.className = 'favorite-toggle';
    favoriteToggle.type = 'button';
    favoriteToggle.setAttribute('aria-label', isFavorite ? 'Quitar de favoritos' : 'Agregar a favoritos');
    favoriteToggle.addEventListener('click', (event) => {
      event.stopPropagation();
      actions.toggleFavorite(station);
      const nextIsFavorite = state.favorites.some(item => actions.getFavoriteKey(item) === actions.getFavoriteKey(station));
      favoriteToggle.textContent = nextIsFavorite ? '★' : '☆';
      favoriteToggle.title = nextIsFavorite ? 'Quitar de favoritos' : 'Agregar a favoritos';
      favoriteToggle.setAttribute('aria-label', nextIsFavorite ? 'Quitar de favoritos' : 'Agregar a favoritos');
    });

    const scheduleButton = document.createElement('button');
    scheduleButton.className = 'schedule-station-button';
    scheduleButton.type = 'button';
    scheduleButton.textContent = 'Programar';
    scheduleButton.addEventListener('click', () => actions.openScheduleDrawer(station));

    const cardActions = document.createElement('div');
    cardActions.className = 'card-actions';
    cardActions.appendChild(favoriteToggle);
    cardActions.appendChild(scheduleButton);

    card.appendChild(img);
    card.appendChild(name);
    card.appendChild(meta);
    card.appendChild(button);
    card.appendChild(cardActions);
    container.appendChild(card);
  });

  if (state.visibleCount < state.allStations.length) {
    const more = document.createElement('button');
    more.type = 'button';
    more.className = 'load-more';
    more.textContent = 'Toca aquí para cargar más radios';
    more.addEventListener('click', loadMoreStations);
    container.appendChild(more);
  }
}

function loadMoreStations() {
  if (state.loadingMore || state.visibleCount >= state.allStations.length) return;

  state.loadingMore = true;
  state.visibleCount += PAGE_SIZE;
  renderStationsChunk();
  state.loadingMore = false;
}

function getStationImage(station) {
  const safeFavicon = normalizeMediaUrl(station && station.favicon);
  return safeFavicon || defaultRadioImage;
}

function getEndpoint({ query, type, value }) {
  const q = (query || '').trim();
  const filterType = type || 'search';
  const filterValue = (value || '').trim();

  if (filterType === 'country' && filterValue) {
    if (!q || q.toLocaleLowerCase() === filterValue.toLocaleLowerCase()) {
      return `https://de1.api.radio-browser.info/json/stations/bycountry/${encodeURIComponent(filterValue)}`;
    }

    return `https://de1.api.radio-browser.info/json/stations/search?country=${encodeURIComponent(filterValue)}&name=${encodeURIComponent(q)}`;
  }

  if (filterType === 'tag' && filterValue) {
    return `https://de1.api.radio-browser.info/json/stations/bytag/${encodeURIComponent(filterValue)}`;
  }

  if (q) {
    return `https://de1.api.radio-browser.info/json/stations/search?name=${encodeURIComponent(q)}`;
  }

  return 'https://de1.api.radio-browser.info/json/stations/search?name=radio';
}

function getSearchEndpoints(query) {
  const value = query.trim();
  if (!value) return [];

  const baseUrl = 'https://de1.api.radio-browser.info/json/stations/search';
  return ['name', 'tag', 'country'].map(field =>
    `${baseUrl}?${field}=${encodeURIComponent(value)}&limit=100`
  );
}

function mergeStationResults(results) {
  const uniqueStations = new Map();
  results.flat().forEach(station => {
    if (!station || typeof station !== 'object') return;
    const key = station.stationuuid || `${station.name || ''}-${station.url_resolved || ''}`;
    uniqueStations.set(key, station);
  });
  return [...uniqueStations.values()];
}

async function buscar() {
  const searchId = ++latestSearchId;
  const q = (document.getElementById('query').value || '').trim();
  const container = document.getElementById('results');
  container.innerHTML = '<div class="empty-state">Buscando radios...</div>';

  try {
    let stations;
    if (state.activeFilter.type === 'search' && q) {
      const responses = await Promise.all(
        getSearchEndpoints(q).map(async url => {
          const response = await fetch(url);
          if (!response.ok) throw new Error(`Radio Browser respondió ${response.status}.`);
          return response.json();
        })
      );
      stations = mergeStationResults(responses.filter(Array.isArray));
    } else {
      const response = await fetch(getEndpoint({
        query: q,
        type: state.activeFilter.type,
        value: state.activeFilter.value
      }));
      if (!response.ok) throw new Error(`Radio Browser respondió ${response.status}.`);
      const data = await response.json();
      stations = Array.isArray(data) ? data : [];
    }

    if (searchId !== latestSearchId) return;
    state.allStations = stations;
    state.visibleCount = Math.min(PAGE_SIZE, state.allStations.length);
    renderStationsChunk();
  } catch (error) {
    if (searchId !== latestSearchId) return;
    state.allStations = [];
    state.visibleCount = 0;
    container.innerHTML = '<div class="empty-state">No se pudo cargar la búsqueda. Revisa la conexión o el término.</div>';
  }
}

export { detectUserCountry, getRankingCountryCode, normalizeMediaUrl, renderStationsChunk, loadMoreStations, getStationImage, getEndpoint, getSearchEndpoints, mergeStationResults, buscar };
