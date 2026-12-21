import { getRankingCountryCode } from './catalog.js';
import { recordListeningPlay } from './rankings.js';

const QUALIFYING_LISTEN_MS = 30_000;

function getStationKey(station) {
  return station?.stationuuid || station?.url_resolved || '';
}

export function createListeningTracker({
  now = () => performance.now(),
  recordPlay = recordListeningPlay,
  getCountryCode = getRankingCountryCode,
  setIntervalFn = (callback, interval) => window.setInterval(callback, interval),
  clearIntervalFn = intervalId => window.clearInterval(intervalId)
} = {}) {
  let station = null;
  let stationKey = '';
  let activeSince = null;
  let activeMilliseconds = 0;
  let timer = null;
  let recorded = false;

  const elapsedMilliseconds = () =>
    activeMilliseconds + (activeSince === null ? 0 : now() - activeSince);

  const clearTimer = () => {
    if (timer !== null) {
      clearIntervalFn(timer);
      timer = null;
    }
  };

  const reset = () => {
    clearTimer();
    station = null;
    stationKey = '';
    activeSince = null;
    activeMilliseconds = 0;
    recorded = false;
  };

  const recordIfQualified = () => {
    if (
      recorded ||
      !station ||
      elapsedMilliseconds() < QUALIFYING_LISTEN_MS
    ) {
      return;
    }

    recorded = true;
    Promise.resolve(recordPlay(station, getCountryCode())).catch(error => {
      console.error('No se pudo enviar la escucha al ranking de OneRadio.', error);
    });
  };

  const finish = () => {
    if (activeSince !== null) {
      activeMilliseconds += now() - activeSince;
      activeSince = null;
    }
    clearTimer();
    recordIfQualified();
  };

  return {
    start(nextStation) {
      const nextStationKey = getStationKey(nextStation);
      if (!nextStationKey) return;

      if (stationKey && stationKey !== nextStationKey) {
        finish();
        reset();
      }

      station = nextStation;
      stationKey = nextStationKey;
      if (activeSince === null) {
        activeSince = now();
        timer = setIntervalFn(recordIfQualified, 1000);
      }
    },
    pause: finish,
    check: recordIfQualified,
    stop() {
      finish();
      reset();
    },
    reset
  };
}
