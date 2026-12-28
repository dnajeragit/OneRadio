import { state, FAVORITES_STORAGE_KEY, LEGACY_FAVORITES_STORAGE_KEY, POPULAR_GENRES } from './state.js';
import { actions } from './actions.js';
import * as catalog from './catalog.js';
import * as player from './player.js';
import * as schedules from './schedules.js';
import * as favorites from './favorites.js';
import * as rankings from './rankings.js';
import { handleBackNavigation } from './back-navigation.js';

Object.assign(actions, catalog, player, schedules, favorites, rankings);

let selectedGenre = '';

function resetGenreFilter() {
  selectedGenre = '';
  const dropdown = document.getElementById('genreDropdown');
  if (!dropdown) return;

  dropdown.open = false;
  const toggle = document.getElementById('genreDropdownToggle');
  toggle.setAttribute('aria-label', 'Filtrar emisoras por género');
  document.getElementById('genreDropdownLabel').textContent = 'Géneros';
  document.querySelectorAll('#genreOptions .genre-option').forEach(option => {
    option.setAttribute('aria-pressed', String(option.dataset.genre === ''));
  });
}

function applyHomeCountry() {
  const queryInput = document.getElementById('query');
  const homeButton = document.querySelector('[data-action="show-home"]');
  document.querySelectorAll('button.nav-btn').forEach(button => button.classList.remove('active'));
  homeButton.classList.add('active');
  resetGenreFilter();
  queryInput.value = '';
  document.querySelector('.search-controls').hidden = false;
  document.getElementById('results').hidden = false;
  document.getElementById('favoritesView').hidden = true;
  document.getElementById('rankingsView').hidden = true;

  const detectedCountry = actions.detectUserCountry();
  if (detectedCountry) {
    state.activeFilter = { type: 'country', value: detectedCountry };
    actions.buscar();
    return;
  }

  state.activeFilter = { type: 'search', value: '' };
  document.getElementById('results').innerHTML = '<div class="empty-state">No se pudo detectar tu país desde el navegador.</div>';
}

document.addEventListener('DOMContentLoaded', () => {
  const isNativeApp = window.Capacitor?.isNativePlatform?.() ?? false;
  document.body.classList.toggle('native-app', isNativeApp);

  const sidebar = document.querySelector('.sidebar');
  const main = document.querySelector('.main');
  const searchControls = document.querySelector('.search-controls');
  const updateSearchControlsOffset = () => {
    if (window.matchMedia('(max-width: 980px)').matches) {
      main.style.setProperty('--mobile-sidebar-height', `${sidebar.offsetHeight}px`);
    } else {
      main.style.removeProperty('--mobile-sidebar-height');
    }
  };
  updateSearchControlsOffset();
  window.addEventListener('resize', updateSearchControlsOffset);
  if ('ResizeObserver' in window) {
    const layoutObserver = new ResizeObserver(updateSearchControlsOffset);
    layoutObserver.observe(sidebar);
  }

  player.initializeNativePlayback();
  rankings.initializeRankings();
  if ('serviceWorker' in navigator && !isNativeApp) {
    navigator.serviceWorker.register('./service-worker.js').catch(error => {
      console.error('No se pudo registrar el service worker de OneRadio.', error);
    });
  }

  const queryInput = document.getElementById('query');
  const searchBtn = document.getElementById('searchBtn');
  const genreDropdown = document.getElementById('genreDropdown');
  const genreDropdownToggle = document.getElementById('genreDropdownToggle');
  const genreDropdownLabel = document.getElementById('genreDropdownLabel');
  const genreOptions = document.getElementById('genreOptions');
  const addGenreOption = (label, value) => {
    const option = document.createElement('button');
    option.type = 'button';
    option.className = 'genre-option';
    option.dataset.genre = value;
    option.textContent = label;
    option.setAttribute('aria-pressed', 'false');
    genreOptions.appendChild(option);
  };
  addGenreOption('Todos los géneros', '');
  POPULAR_GENRES.forEach(genre => {
    addGenreOption(genre, genre.toLowerCase());
  });
  const rightRail = document.querySelector('.right-rail');
  const results = document.getElementById('results');
  const recentPanel = document.getElementById('historyPanel');
  const privacyOverlay = document.getElementById('privacyOverlay');
  const openPrivacyButton = document.querySelector('[data-action="open-privacy"]');
  const closePrivacyButton = document.getElementById('closePrivacyOverlay');
  const scheduleDrawer = document.getElementById('scheduleDrawer');
  const openPrivacyPolicy = () => {
    privacyOverlay.hidden = false;
    closePrivacyButton.focus();
  };
  const closePrivacyPolicy = () => {
    privacyOverlay.hidden = true;
    openPrivacyButton.focus();
  };
  if (isNativeApp) {
    const appPlugin = window.Capacitor?.Plugins?.App
      ?? window.Capacitor?.registerPlugin?.('App');
    if (!appPlugin?.addListener || !appPlugin?.exitApp) {
      console.error('El manejo del botón Atrás de OneRadio no está disponible.');
    } else {
      const reportListenerError = error => {
        console.error('No se pudo configurar el botón Atrás de OneRadio.', error);
      };
      try {
        Promise.resolve(appPlugin.addListener('backButton', ({ canGoBack }) => {
          handleBackNavigation({
            privacyOpen: !privacyOverlay.hidden,
            scheduleOpen: scheduleDrawer.classList.contains('open'),
            canGoBack,
            closePrivacy: closePrivacyPolicy,
            closeSchedule: actions.closeScheduleDrawer,
            goBack: () => window.history.back(),
            exitApp: () => {
              appPlugin.exitApp().catch(error => {
                console.error('No se pudo cerrar OneRadio.', error);
              });
            }
          });
        })).catch(reportListenerError);
      } catch (error) {
        reportListenerError(error);
      }
    }
  }
  const isMobileViewport = () => window.matchMedia('(max-width: 980px)').matches;
  const getScrollPosition = () => isMobileViewport() ? window.scrollY : results.scrollTop;
  let lastScrollPosition = getScrollPosition();
  let scrollIntent = 0;
  let ignoreScrollUntil = 0;
  let scrollStabilizationTimer = 0;
  const setScrollVisibility = hidden => {
    const isHidden = searchControls.classList.contains('scroll-hidden');
    const isRecentHidden = recentPanel.classList.contains('scroll-hidden');
    if (isHidden === hidden && isRecentHidden === hidden) return;

    searchControls.classList.toggle('scroll-hidden', hidden);
    recentPanel.classList.toggle('scroll-hidden', hidden);
    ignoreScrollUntil = performance.now() + 280;
    window.clearTimeout(scrollStabilizationTimer);
    scrollStabilizationTimer = window.setTimeout(() => {
      lastScrollPosition = getScrollPosition();
      scrollIntent = 0;
      ignoreScrollUntil = 0;
    }, 280);
  };
  const updateScrollVisibility = () => {
    const currentScrollPosition = getScrollPosition();
    const scrollDelta = currentScrollPosition - lastScrollPosition;
    if (performance.now() < ignoreScrollUntil) {
      lastScrollPosition = currentScrollPosition;
      scrollIntent = 0;
      return;
    }

    if (currentScrollPosition < 40) {
      scrollIntent = 0;
      setScrollVisibility(false);
    } else if (scrollDelta !== 0) {
      scrollIntent = Math.sign(scrollIntent) === Math.sign(scrollDelta)
        ? scrollIntent + scrollDelta
        : scrollDelta;

      if (scrollIntent > 18) {
        setScrollVisibility(true);
        scrollIntent = 0;
      } else if (scrollIntent < -12) {
        setScrollVisibility(false);
        scrollIntent = 0;
      }
    }
    lastScrollPosition = currentScrollPosition;
  };
  window.addEventListener('scroll', updateScrollVisibility, { passive: true });
  results.addEventListener('scroll', updateScrollVisibility, { passive: true });
  window.addEventListener('resize', () => {
    lastScrollPosition = getScrollPosition();
    scrollIntent = 0;
    updateScrollVisibility();
  });

  document.getElementById('player').addEventListener('playing', () => {
    rightRail.classList.add('has-played');
    rightRail.setAttribute('aria-hidden', 'false');
  });
  actions.loadSchedules();
  actions.syncNativeSchedules({
    requestPermissions: state.radioSchedules.length > 0,
    showResult: state.radioSchedules.length > 0
  });
  const currentFavorites = localStorage.getItem(FAVORITES_STORAGE_KEY);
  const storedFavorites = currentFavorites ?? localStorage.getItem(LEGACY_FAVORITES_STORAGE_KEY);
  if (storedFavorites) {
    try {
      const parsedFavorites = JSON.parse(storedFavorites);
      if (!Array.isArray(parsedFavorites)) throw new Error('El formato de favoritos no es válido.');
      state.favorites = parsedFavorites;
      if (currentFavorites === null) {
        try {
          localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(state.favorites));
          localStorage.removeItem(LEGACY_FAVORITES_STORAGE_KEY);
        } catch (error) {
          console.error('No se pudieron migrar los favoritos guardados a OneRadio.', error);
        }
      }
    } catch (error) {
      state.favorites = [];
    }
  }
  actions.renderSelectedStationCard();
  actions.renderHistoryList();
  actions.renderFavoritesList();
  actions.renderScheduleList();
  applyHomeCountry();
  window.setInterval(actions.checkRadioSchedules, 15000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      actions.checkRadioSchedules();
      actions.syncNativeSchedules({ showResult: true });
    }
  });

  document.getElementById('scheduleForm').addEventListener('submit', actions.createSchedule);
  document.getElementById('closeScheduleDrawer').addEventListener('click', actions.closeScheduleDrawer);
  document.getElementById('scheduleBackdrop').addEventListener('click', actions.closeScheduleDrawer);
  closePrivacyButton.addEventListener('click', closePrivacyPolicy);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      if (!privacyOverlay.hidden) {
        closePrivacyPolicy();
      } else if (genreDropdown.open) {
        genreDropdown.open = false;
        genreDropdownToggle.focus();
      } else {
        actions.closeScheduleDrawer();
      }
    }
  });

  const showSearchResults = () => {
    searchControls.hidden = false;
    results.hidden = false;
    document.getElementById('favoritesView').hidden = true;
    document.getElementById('rankingsView').hidden = true;
  };
  const runTextSearch = () => {
    document.querySelectorAll('button.nav-btn').forEach(button => button.classList.remove('active'));
    resetGenreFilter();
    state.activeFilter = { type: 'search', value: '' };
    showSearchResults();
    actions.buscar();
  };

  searchBtn.addEventListener('click', runTextSearch);
  queryInput.addEventListener('keydown', event => {
    if (event.key === 'Enter') runTextSearch();
  });
  genreOptions.addEventListener('click', event => {
    const option = event.target instanceof Element ? event.target.closest('.genre-option') : null;
    if (!option) return;

    selectedGenre = option.dataset.genre || '';
    genreDropdownLabel.textContent = selectedGenre ? option.textContent : 'Géneros';
    genreDropdownToggle.setAttribute(
      'aria-label',
      selectedGenre ? `Género seleccionado: ${option.textContent}. Cambiar género` : 'Filtrar emisoras por género'
    );
    genreOptions.querySelectorAll('.genre-option').forEach(genreOption => {
      genreOption.setAttribute('aria-pressed', String(genreOption === option));
    });
    genreDropdown.open = false;
    genreDropdownToggle.focus();
    document.querySelectorAll('button.nav-btn').forEach(button => button.classList.remove('active'));
    queryInput.value = '';
    showSearchResults();
    state.activeFilter = selectedGenre
      ? { type: 'tag', value: selectedGenre }
      : { type: 'search', value: '' };
    actions.buscar();
  });
  document.addEventListener('click', event => {
    if (!genreDropdown.contains(event.target)) genreDropdown.open = false;
  });

  document.querySelectorAll('button.nav-btn').forEach(button => {
    button.addEventListener('click', () => {
      if (button.dataset.action === 'open-privacy') {
        openPrivacyPolicy();
        return;
      }

      if (button.dataset.action === 'open-schedules') {
        actions.openScheduleDrawer();
        return;
      }

      if (button.dataset.action === 'show-home') {
        applyHomeCountry();
        return;
      }

      document.querySelectorAll('button.nav-btn').forEach(navButton => navButton.classList.remove('active'));
      button.classList.add('active');

      const favoritesView = document.getElementById('favoritesView');
      const rankingsView = document.getElementById('rankingsView');
      if (button.dataset.action === 'show-rankings') {
        searchControls.hidden = true;
        results.hidden = true;
        favoritesView.hidden = true;
        rankingsView.hidden = false;
        actions.openRankings();
        return;
      }

      if (button.dataset.action === 'show-favorites') {
        searchControls.hidden = true;
        results.hidden = true;
        favoritesView.hidden = false;
        rankingsView.hidden = true;
        actions.renderFavoritesList();
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
    });
  });

});
