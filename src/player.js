import { state, defaultRadioImage, truncateStationName } from './state.js';
import { actions } from './actions.js';
import { createListeningTracker } from './listening.js';
import { recordPlaybackFailure } from './rankings.js';

let nativePlaybackPlugin = null;
let miniPlaybackTitle = null;
let playbackNoticeTimer = null;
const listeningTracker = createListeningTracker();
const PLAYBACK_FAILURE_NOTICE =
  'No se pudo reproducir esta emisora. Algunas radios pueden tener problemas temporales con su señal o enlace; la emisora seguirá visible.';

function isNativeApp() {
  return window.Capacitor?.isNativePlatform?.() ?? false;
}

function updateMiniPlayer(isPlaying, title = null) {
  const playerContainer = document.querySelector('.player');
  miniPlaybackTitle = miniPlaybackTitle || document.getElementById('miniPlayerTitle');
  if (!playerContainer) return;

  const stationName = title || state.currentStation?.name || 'Radio';
  const hasStation = Boolean(state.currentStation);
  playerContainer.classList.toggle('active', hasStation);
  playerContainer.classList.toggle('native', isNativeApp());
  document.body.classList.toggle('has-mini-player', hasStation);
  if (miniPlaybackTitle) {
    miniPlaybackTitle.textContent = stationName;
  }

  const favoriteButton = document.getElementById('miniFavoriteButton');
  const scheduleButton = document.getElementById('miniScheduleButton');
  if (favoriteButton && state.currentStation) {
    const isFavorite = state.favorites.some(item =>
      actions.getFavoriteKey(item) === actions.getFavoriteKey(state.currentStation)
    );
    favoriteButton.classList.toggle('is-favorite', isFavorite);
    favoriteButton.setAttribute('aria-label', isFavorite
      ? 'Quitar radio de favoritos'
      : 'Agregar radio a favoritos');
    favoriteButton.title = isFavorite ? 'Quitar de favoritos' : 'Agregar a favoritos';
  }
  if (scheduleButton) {
    scheduleButton.disabled = !state.currentStation;
  }
}

function showPlaybackNotice(message = PLAYBACK_FAILURE_NOTICE) {
  const notice = document.getElementById('playbackNotice');
  if (!notice) {
    console.error('No se encontró el aviso de error de reproducción.');
    return;
  }

  notice.textContent = message;
  notice.hidden = false;
  window.clearTimeout(playbackNoticeTimer);
  playbackNoticeTimer = window.setTimeout(() => {
    notice.hidden = true;
  }, 8000);
}

function normalizedPlaybackUrl(url) {
  try {
    return new URL(url, window.location.href).href;
  } catch {
    return '';
  }
}

function reportPlaybackFailure(station, failureType) {
  if (navigator.onLine === false) return;

  recordPlaybackFailure(station, failureType).catch(error => {
    console.error('No se pudo registrar el fallo de reproducción.', error);
  });
}

function initializeNativePlayback() {
  const playerContainer = document.querySelector('.player');
  miniPlaybackTitle = document.getElementById('miniPlayerTitle');
  const favoriteButton = document.getElementById('miniFavoriteButton');
  const scheduleButton = document.getElementById('miniScheduleButton');
  favoriteButton?.addEventListener('click', () => {
    if (!state.currentStation) return;
    actions.toggleFavorite(state.currentStation);
    renderSelectedStationCard();
  });
  scheduleButton?.addEventListener('click', () => {
    if (!state.currentStation) return;
    actions.openScheduleDrawer(state.currentStation);
  });
  updateMiniPlayer(false);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && state.isPlaying) {
      listeningTracker.check();
    }
  });

  if (!isNativeApp()) {
    const player = document.getElementById('player');
    const updateWebPlayback = isPlaying => {
      state.isPlaying = isPlaying;
      updateMiniPlayer(isPlaying);
      if (isPlaying) {
        listeningTracker.start(state.currentStation);
      } else {
        listeningTracker.pause();
      }
    };
    player.addEventListener('playing', () => updateWebPlayback(true));
    player.addEventListener('pause', () => updateWebPlayback(false));
    player.addEventListener('error', () => {
      const mediaError = player.error;
      if (!mediaError || mediaError.code === 1) return;

      const station = state.currentStation;
      const failedUrl = player.currentSrc || player.src;
      if (
        !station ||
        normalizedPlaybackUrl(failedUrl) !== normalizedPlaybackUrl(station.url_resolved)
      ) {
        return;
      }

      if (navigator.onLine === false) {
        showPlaybackNotice('No hay conexión a Internet. Comprueba la conexión e inténtalo otra vez.');
        return;
      }

      const failureType = {
        2: 'network',
        3: 'decode',
        4: 'unsupported'
      }[mediaError.code] || 'unknown';
      reportPlaybackFailure(station, failureType);
      showPlaybackNotice();
    });
    player.addEventListener('ended', () => {
      updateWebPlayback(false);
      listeningTracker.reset();
      playerContainer.classList.remove('active');
    });
    return;
  }

  nativePlaybackPlugin = window.Capacitor?.Plugins?.RadioPlayback
    ?? window.Capacitor?.registerPlugin?.('RadioPlayback');
  const toggleButton = document.getElementById('nativePlaybackToggle');
  if (!nativePlaybackPlugin) {
    console.error('El reproductor nativo de OneRadio no está disponible.');
    actions.showScheduleStatus('No se pudo iniciar el reproductor nativo de OneRadio.');
    return;
  }

  playerContainer.classList.add('native');
  toggleButton.hidden = false;
  toggleButton.addEventListener('click', async () => {
    try {
      if (state.isPlaying) {
        await nativePlaybackPlugin.pause();
      } else {
        await nativePlaybackPlugin.resume();
      }
    } catch (error) {
      console.error('No se pudo cambiar el estado de reproducción.', error);
      actions.showScheduleStatus('No se pudo controlar la reproducción.');
    }
  });

  const updatePlaybackToggle = isPlaying => {
    toggleButton.classList.toggle('is-playing', isPlaying);
    toggleButton.setAttribute('aria-label', isPlaying ? 'Pausar emisora' : 'Reproducir emisora');
    toggleButton.title = isPlaying ? 'Pausar emisora' : 'Reproducir emisora';
  };

  const updatePlaybackUi = isPlaying => {
    state.isPlaying = isPlaying;
    updatePlaybackToggle(isPlaying);
    updateMiniPlayer(isPlaying, state.currentStation?.name);
    if (isPlaying) {
      listeningTracker.start(state.currentStation);
    } else {
      listeningTracker.pause();
    }
  };

  nativePlaybackPlugin.addListener('playbackStateChanged', ({ isPlaying }) => {
    updatePlaybackUi(isPlaying);

    if (isPlaying) {
      const rightRail = document.querySelector('.right-rail');
      rightRail.classList.add('has-played');
      rightRail.setAttribute('aria-hidden', 'false');
    }
  });

  nativePlaybackPlugin.getPlaybackState().then(({ isPlaying, title }) => {
    if (!state.currentStation && title) {
      state.currentStation = { name: title, url_resolved: '', country: '', language: '' };
      renderSelectedStationCard();
    }
    updatePlaybackUi(isPlaying);
  }).catch(error => {
    console.error('No se pudo consultar el estado de reproducción.', error);
  });

  nativePlaybackPlugin.addListener('playbackError', ({ message, stationUrl }) => {
    console.error('Error de reproducción nativa:', message);
    const station = state.currentStation;
    if (
      station &&
      stationUrl &&
      normalizedPlaybackUrl(stationUrl) === normalizedPlaybackUrl(station.url_resolved)
    ) {
      reportPlaybackFailure(station, 'native');
      showPlaybackNotice();
      return;
    }

    showPlaybackNotice('No se pudo conectar con el reproductor. Inténtalo nuevamente.');
  });

  nativePlaybackPlugin.addListener('scheduledStationRequested', station => {
    if (station?.url_resolved) {
      play(station.url_resolved, station.name || 'Radio', station);
    }
  });
}

async function syncNativeSchedules({ requestPermissions = false, showResult = false } = {}) {
  if (!isNativeApp()) return true;
  if (!nativePlaybackPlugin) {
    console.error('El reproductor nativo de OneRadio no está disponible para sincronizar horarios.');
    actions.showScheduleStatus('No se pudieron activar los recordatorios en Android.');
    return false;
  }

  try {
    const result = await nativePlaybackPlugin.syncScheduledRadios({
      schedules: JSON.stringify(state.radioSchedules),
      requestNotificationPermission: requestPermissions
    });

    if (result.notificationPermissionRequired) {
      if (showResult || requestPermissions) {
        actions.showScheduleStatus('Permite las notificaciones de OneRadio para recibir los recordatorios.');
      }
      return false;
    }

    if (result.exactAlarmPermissionRequired) {
      if (showResult || requestPermissions) {
        actions.showScheduleStatus('Android necesita permiso de «Alarmas y recordatorios» para avisar a la hora exacta.');
      }
      if (requestPermissions) {
        await nativePlaybackPlugin.requestExactAlarmPermission();
        actions.showScheduleStatus('Activa «Alarmas y recordatorios» para OneRadio y vuelve a la app.');
      }
      return false;
    }

    if (showResult && result.synced) {
      actions.showScheduleStatus('Recordatorios exactos activados en Android.');
    }
    return Boolean(result.synced);
  } catch (error) {
    console.error('No se pudieron sincronizar los recordatorios de OneRadio.', error);
    actions.showScheduleStatus('No se pudieron activar los recordatorios de OneRadio.');
    return false;
  }
}

function renderSelectedStationCard() {
  const container = document.getElementById('selectedStationCard');
  const panel = document.getElementById('selectedStationPanel');
  if (!container || !panel) return;
  updateMiniPlayer(state.isPlaying);

  if (!state.currentStation) {
    panel.style.display = 'none';
    container.innerHTML = '';
    return;
  }

  panel.style.display = 'block';

  const img = document.createElement('img');
  img.src = actions.getStationImage(state.currentStation);
  img.alt = state.currentStation.name || 'Radio';
  img.onerror = () => {
    img.src = defaultRadioImage;
    img.onerror = null;
  };

  const title = document.createElement('h3');
  const fullName = state.currentStation.name || 'Radio sin nombre';
  title.textContent = truncateStationName(fullName);
  title.title = fullName;

  const meta = document.createElement('p');
  meta.textContent = `${state.currentStation.country || 'Desconocido'} • ${state.currentStation.language || 'Sin idioma'}`;

  const actionButtons = document.createElement('div');
  actionButtons.className = 'now-playing-actions';

  const favoriteButton = document.createElement('button');
  const isFavorite = state.favorites.some(item => actions.getFavoriteKey(item) === actions.getFavoriteKey(state.currentStation));
  favoriteButton.type = 'button';
  favoriteButton.textContent = isFavorite ? '★ Favorito' : '☆ Favorito';
  favoriteButton.setAttribute('aria-label', isFavorite ? 'Quitar radio de favoritos' : 'Agregar radio a favoritos');
  favoriteButton.addEventListener('click', () => {
    actions.toggleFavorite(state.currentStation);
    renderSelectedStationCard();
  });

  const scheduleButton = document.createElement('button');
  scheduleButton.className = 'now-playing-schedule';
  scheduleButton.type = 'button';
  scheduleButton.textContent = 'Programar';
  scheduleButton.addEventListener('click', () => actions.openScheduleDrawer(state.currentStation));

  actionButtons.appendChild(favoriteButton);
  actionButtons.appendChild(scheduleButton);

  container.innerHTML = '';
  container.appendChild(img);
  container.appendChild(title);
  container.appendChild(meta);
  container.appendChild(actionButtons);
}

function renderHistoryList() {
  const historyList = document.getElementById('historyList');
  const panel = document.getElementById('historyPanel');
  if (!historyList || !panel) return;

  historyList.innerHTML = '';

  if (!state.radioHistory.length) {
    panel.style.display = 'none';
    return;
  }

  panel.style.display = 'block';

  state.radioHistory.forEach((station, index) => {
    const item = document.createElement('div');
    item.className = 'history-item';
    item.addEventListener('click', () => {
      if (station.url_resolved) {
        play(station.url_resolved, station.name || 'Radio');
      }
    });

    const img = document.createElement('img');
    img.src = actions.getStationImage(station);
    img.alt = station.name || 'Radio';
    img.onerror = () => {
      img.src = defaultRadioImage;
      img.onerror = null;
    };

    const copy = document.createElement('div');
    copy.className = 'history-copy';
    const name = document.createElement('strong');
    const fullName = station.name || 'Radio sin nombre';
    name.textContent = truncateStationName(fullName);
    name.title = fullName;
    const meta = document.createElement('span');
    meta.textContent = station.country || 'Desconocido';
    copy.appendChild(name);
    copy.appendChild(meta);

    const removeBtn = document.createElement('button');
    removeBtn.className = 'remove-history';
    removeBtn.textContent = '×';
    removeBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      state.radioHistory.splice(index, 1);
      renderHistoryList();
    });

    item.appendChild(img);
    item.appendChild(copy);
    item.appendChild(removeBtn);
    historyList.appendChild(item);
  });
}

function addToHistory(station) {
  if (!station || !station.name) return;
  const key = `${station.name}-${station.url_resolved || ''}`;
  const exists = state.radioHistory.some(item => `${item.name}-${item.url_resolved || ''}` === key);
  if (exists) return;

  state.radioHistory.unshift(station);
  state.radioHistory = state.radioHistory.slice(0, 10);
  renderHistoryList();
}

function play(url, name, scheduledStation = null) {
  const safeUrl = actions.normalizeMediaUrl(url);
  if (!safeUrl) {
    alert('Esta radio no tiene URL disponible.');
    return;
  }

  const station = scheduledStation || state.allStations.find(item => (item.url_resolved || '').trim() === safeUrl) || {
    name,
    url_resolved: safeUrl,
    country: 'Desconocido',
    language: 'Sin idioma',
    favicon: ''
  };

  listeningTracker.stop();
  state.currentStation = station;
  addToHistory(station);
  renderSelectedStationCard();
  updateMiniPlayer(false, station.name || name);

  if (isNativeApp()) {
    if (!nativePlaybackPlugin) {
      alert('El reproductor nativo de OneRadio no está disponible. Cierra y vuelve a abrir la app.');
      return;
    }

    nativePlaybackPlugin.play({
      url: safeUrl,
      title: station.name || name || 'Radio',
      country: station.country || '',
      language: station.language || ''
    }).catch(error => {
      console.error('No se pudo iniciar la reproducción en segundo plano.', error);
      showPlaybackNotice('No se pudo iniciar el reproductor. Inténtalo nuevamente.');
    });
    return;
  }

  const player = document.getElementById('player');
  player.src = safeUrl;
  player.play().catch(error => {
    console.error('No se pudo iniciar la reproducción de la radio.', error);
    if (error?.name === 'NotAllowedError') {
      showPlaybackNotice('El navegador bloqueó la reproducción automática. Pulsa Play para intentarlo otra vez.');
      return;
    }
    showPlaybackNotice();
  });
}

export {
  renderSelectedStationCard,
  renderHistoryList,
  addToHistory,
  initializeNativePlayback,
  syncNativeSchedules,
  play
};
