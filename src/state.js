export const defaultRadioImage = new URL('../icons/oneradio-placeholder.svg', import.meta.url).href;

export const COUNTRY_ALIASES = {
      'CL': 'Chile', 'AR': 'Argentina', 'BR': 'Brasil', 'PE': 'Perú', 'CO': 'Colombia',
      'UY': 'Uruguay', 'EC': 'Ecuador', 'US': 'United States', 'CA': 'Canada', 'MX': 'Mexico',
      'ES': 'Spain', 'DE': 'Germany', 'FR': 'France', 'IT': 'Italy', 'PT': 'Portugal', 'GB': 'United Kingdom',
      'JP': 'Japan', 'IN': 'India', 'KR': 'South Korea', 'CN': 'China', 'ID': 'Indonesia',
      'ZA': 'South Africa', 'NG': 'Nigeria', 'MA': 'Morocco', 'KE': 'Kenya'
    };

export const PAGE_SIZE = 18;
export const FAVORITES_STORAGE_KEY = 'oneradio-favorites';
export const LEGACY_FAVORITES_STORAGE_KEY = 'radiofy-favorites';
export const SCHEDULE_STORAGE_KEY = 'oneradio-schedules';
export const LEGACY_SCHEDULE_STORAGE_KEY = 'radiofy-schedules';
export const WEEKDAY_NAMES = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
export const WEEKDAY_NAMES_CAPITALIZED = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
export const POPULAR_GENRES = ['Rock', 'Jazz', 'Pop', 'Electrónica', 'Classic Rock', 'Metal', 'Hip-Hop', 'Latin', 'Salsa', 'Cumbia', 'Reggae', 'Funk', 'Soul', 'Blues'];

export function truncateStationName(name) {
  const characters = Array.from(name);
  return characters.length > 45 ? `${characters.slice(0, 42).join('')}...` : name;
}

export const state = {
  activeFilter: { type: 'search', value: '' },
  allStations: [],
  visibleCount: 0,
  loadingMore: false,
  currentStation: null,
  isPlaying: false,
  radioHistory: [],
  favorites: [],
  radioSchedules: [],
  scheduleStation: null,
  selectedScheduleDay: new Date().getDay()
};
