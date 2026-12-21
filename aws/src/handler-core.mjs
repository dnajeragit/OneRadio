const DAYS_IN_PERIOD = 30;
const AGGREGATE_TTL_DAYS = 35;
const MAX_RESULTS = 20;
const PLAYBACK_FAILURE_TYPES = new Set(['network', 'decode', 'unsupported', 'native', 'unknown']);

const responseHeaders = {
  'access-control-allow-headers': 'content-type',
  'access-control-allow-methods': 'GET,POST,OPTIONS',
  'access-control-allow-origin': '*',
  'content-type': 'application/json; charset=utf-8'
};

function respond(statusCode, body) {
  return {
    statusCode,
    headers: responseHeaders,
    body: JSON.stringify(body)
  };
}

function isHttpUrl(value, maxLength) {
  if (typeof value !== 'string' || value.length > maxLength) return false;

  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function parseStation(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;

  const stationId = typeof body.stationId === 'string' ? body.stationId : '';
  const stationName = typeof body.stationName === 'string'
    ? body.stationName.trim().slice(0, 120)
    : '';
  const stationUrl = typeof body.stationUrl === 'string' ? body.stationUrl.trim() : '';
  const requestedFavicon = typeof body.favicon === 'string' ? body.favicon.trim() : '';
  const favicon = isHttpUrl(requestedFavicon, 2048) ? requestedFavicon : '';
  const stationCountry = typeof body.stationCountry === 'string'
    ? body.stationCountry.trim().slice(0, 80)
    : '';

  if (!/^[\da-z._:-]{1,100}$/i.test(stationId)) return null;
  if (!stationName) return null;
  if (!isHttpUrl(stationUrl, 2048)) return null;

  return {
    stationId,
    stationName,
    stationUrl,
    favicon,
    stationCountry
  };
}

function parseListen(body) {
  const station = parseStation(body);
  if (!station) return null;

  const eventId = typeof body.eventId === 'string' ? body.eventId : '';
  const country = typeof body.country === 'string' ? body.country.toUpperCase() : '';
  if (!/^[\da-f-]{36}$/i.test(eventId)) return null;
  if (country && !/^[A-Z]{2}$/.test(country)) return null;

  return {
    eventId,
    ...station,
    country: country || null
  };
}

function parsePlaybackFailure(body) {
  const station = parseStation(body);
  if (!station) return null;

  const eventId = typeof body.eventId === 'string' ? body.eventId : '';
  const failureType = typeof body.failureType === 'string' ? body.failureType : '';
  if (!/^[\da-f-]{36}$/i.test(eventId)) return null;
  if (!PLAYBACK_FAILURE_TYPES.has(failureType)) return null;

  return { eventId, ...station, failureType };
}

function parseBody(event) {
  if (typeof event.body !== 'string') return null;
  const body = event.isBase64Encoded
    ? Buffer.from(event.body, 'base64').toString('utf8')
    : event.body;

  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}

function dayKey(date, offset) {
  const day = new Date(date);
  day.setUTCDate(day.getUTCDate() - offset);
  return day.toISOString().slice(0, 10);
}

export function createHandler({ repository, now = () => new Date(), logger = console }) {
  if (!repository) throw new TypeError('Se requiere un repositorio de rankings.');

  return async event => {
    const method = event.requestContext?.http?.method || event.httpMethod || '';
    const path = (event.rawPath || event.path || '').replace(/\/+$/, '') || '/';

    if (method === 'OPTIONS') return respond(204, {});

    if (method === 'POST' && path.endsWith('/listen')) {
      const listen = parseListen(parseBody(event));
      if (!listen) {
        return respond(400, { message: 'El evento de escucha no es válido.' });
      }

      const currentTime = now();
      const expiresAt = Math.floor(
        (currentTime.getTime() + AGGREGATE_TTL_DAYS * 24 * 60 * 60 * 1000) / 1000
      );

      try {
        await repository.recordListen({
          ...listen,
          day: currentTime.toISOString().slice(0, 10),
          expiresAt
        });
        return respond(202, { recorded: true });
      } catch (error) {
        logger.error('No se pudo guardar el evento de escucha.', error);
        return respond(500, { message: 'No se pudo guardar la escucha.' });
      }
    }

    if (method === 'POST' && path.endsWith('/failures')) {
      const failure = parsePlaybackFailure(parseBody(event));
      if (!failure) {
        return respond(400, { message: 'El reporte de reproducción no es válido.' });
      }

      const currentTime = now();
      const expiresAt = Math.floor(
        (currentTime.getTime() + AGGREGATE_TTL_DAYS * 24 * 60 * 60 * 1000) / 1000
      );

      try {
        await repository.recordPlaybackFailure({
          ...failure,
          day: currentTime.toISOString().slice(0, 10),
          expiresAt
        });
        return respond(202, { recorded: true });
      } catch (error) {
        logger.error('No se pudo guardar el reporte de error de reproducción.', error);
        return respond(500, { message: 'No se pudo guardar el reporte de reproducción.' });
      }
    }

    if (method === 'GET' && path.endsWith('/rankings')) {
      const query = event.queryStringParameters || {};
      const scope = query.scope || 'global';
      const country = typeof query.country === 'string' ? query.country.toUpperCase() : '';

      if (scope !== 'global' && scope !== 'country') {
        return respond(400, { message: 'El alcance del ranking no es válido.' });
      }
      if (scope === 'country' && !/^[A-Z]{2}$/.test(country)) {
        return respond(400, { message: 'No se pudo determinar el país para el ranking local.' });
      }

      const currentTime = now();
      const bucketPrefix = scope === 'global' ? 'GLOBAL' : `COUNTRY#${country}`;

      try {
        const dailyItems = await Promise.all(
          Array.from({ length: DAYS_IN_PERIOD }, (_, offset) =>
            repository.getDay(`${bucketPrefix}#${dayKey(currentTime, offset)}`)
          )
        );
        const totals = new Map();

        for (const item of dailyItems.flat()) {
          const previous = totals.get(item.stationId) || {
            stationId: item.stationId,
            stationName: item.stationName,
            stationUrl: item.stationUrl,
            favicon: item.favicon || '',
            stationCountry: item.stationCountry || '',
            plays: 0
          };
          previous.plays += Number(item.plays) || 0;
          totals.set(item.stationId, previous);
        }

        const rankings = [...totals.values()]
          .sort((left, right) =>
            right.plays - left.plays || left.stationName.localeCompare(right.stationName)
          )
          .slice(0, MAX_RESULTS);

        return respond(200, {
          scope,
          country: scope === 'country' ? country : null,
          periodDays: DAYS_IN_PERIOD,
          rankings
        });
      } catch (error) {
        logger.error('No se pudo consultar el ranking.', error);
        return respond(500, { message: 'No se pudo cargar el ranking.' });
      }
    }

    return respond(404, { message: 'Ruta no encontrada.' });
  };
}
