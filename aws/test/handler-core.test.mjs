import assert from 'node:assert/strict';
import test from 'node:test';
import { createHandler } from '../src/handler-core.mjs';

const validListen = {
  eventId: '4c4a26b6-6b52-4c58-b2f6-071c5bd948dd',
  stationId: '9d2bf9a0-75c4-4d3b-8b64-a2ab44e3fc52',
  stationName: 'Radio One',
  stationUrl: 'https://stream.example/radio',
  favicon: 'https://stream.example/favicon.png',
  stationCountry: 'Chile',
  country: 'CL'
};

const validPlaybackFailure = {
  eventId: '4c4a26b6-6b52-4c58-b2f6-071c5bd948dd',
  stationId: '9d2bf9a0-75c4-4d3b-8b64-a2ab44e3fc52',
  stationName: 'Radio One',
  stationUrl: 'https://stream.example/radio',
  favicon: 'https://stream.example/favicon.png',
  stationCountry: 'Chile',
  failureType: 'network'
};

function createRequestHandler(repository, now = () => new Date('2026-12-21T12:00:00Z')) {
  return createHandler({ repository, now, logger: { error() {} } });
}

test('records an anonymous listen globally and in the detected country', async () => {
  const recorded = [];
  const handler = createRequestHandler({
    async recordListen(event) {
      recorded.push(event);
    },
    async getDay() {
      return [];
    }
  });

  const response = await handler({
    httpMethod: 'POST',
    path: '/listen',
    body: JSON.stringify(validListen)
  });

  assert.equal(response.statusCode, 202);
  assert.equal(JSON.parse(response.body).recorded, true);
  assert.equal(recorded[0].country, 'CL');
  assert.equal(recorded[0].day, '2026-12-21');
  assert.ok(recorded[0].expiresAt > 0);
});

test('accepts a listen without country so it contributes only to global totals', async () => {
  let recorded;
  const handler = createRequestHandler({
    async recordListen(event) {
      recorded = event;
    },
    async getDay() {
      return [];
    }
  });

  const response = await handler({
    httpMethod: 'POST',
    path: '/listen',
    body: JSON.stringify({ ...validListen, country: null })
  });

  assert.equal(response.statusCode, 202);
  assert.equal(recorded.country, null);
});

test('rejects insecure stream URLs before writing a listen event', async () => {
  let writes = 0;
  const handler = createRequestHandler({
    async recordListen() {
      writes += 1;
    },
    async getDay() {
      return [];
    }
  });

  const response = await handler({
    httpMethod: 'POST',
    path: '/listen',
    body: JSON.stringify({ ...validListen, stationUrl: 'javascript:alert(1)' })
  });

  assert.equal(response.statusCode, 400);
  assert.equal(writes, 0);
});

test('records a playback failure with an anonymous event ID and expiration', async () => {
  let recorded;
  const handler = createRequestHandler({
    async recordPlaybackFailure(failure) {
      recorded = failure;
    },
    async getDay() {
      return [];
    }
  });

  const response = await handler({
    httpMethod: 'POST',
    path: '/failures',
    body: JSON.stringify(validPlaybackFailure)
  });

  assert.equal(response.statusCode, 202);
  assert.equal(JSON.parse(response.body).recorded, true);
  assert.equal(recorded.failureType, 'network');
  assert.equal(recorded.stationUrl, validPlaybackFailure.stationUrl);
  assert.equal(recorded.day, '2026-12-21');
  assert.ok(recorded.expiresAt > 0);
});

test('rejects playback failures with unsupported types or unsafe stream URLs', async () => {
  let writes = 0;
  const handler = createRequestHandler({
    async recordPlaybackFailure() {
      writes += 1;
    },
    async getDay() {
      return [];
    }
  });

  for (const failure of [
    { ...validPlaybackFailure, failureType: 'arbitrary' },
    { ...validPlaybackFailure, stationUrl: 'javascript:alert(1)' }
  ]) {
    const response = await handler({
      httpMethod: 'POST',
      path: '/failures',
      body: JSON.stringify(failure)
    });
    assert.equal(response.statusCode, 400);
  }

  assert.equal(writes, 0);
});

test('sums the last 30 days and returns the most played stations first', async () => {
  const requestedBuckets = [];
  const handler = createRequestHandler({
    async recordListen() {},
    async getDay(bucketKey) {
      requestedBuckets.push(bucketKey);
      if (bucketKey === 'GLOBAL#2026-12-21') {
        return [
          { stationId: 'station-a', stationName: 'Radio A', stationUrl: 'https://a.example', plays: 4 },
          { stationId: 'station-b', stationName: 'Radio B', stationUrl: 'https://b.example', plays: 7 }
        ];
      }
      if (bucketKey === 'GLOBAL#2026-12-20') {
        return [
          { stationId: 'station-a', stationName: 'Radio A', stationUrl: 'https://a.example', plays: 5 }
        ];
      }
      return [];
    }
  });

  const response = await handler({
    httpMethod: 'GET',
    path: '/rankings',
    queryStringParameters: { scope: 'global' }
  });
  const result = JSON.parse(response.body);

  assert.equal(response.statusCode, 200);
  assert.equal(requestedBuckets.length, 30);
  assert.equal(result.periodDays, 30);
  assert.equal(result.rankings[0].stationId, 'station-a');
  assert.equal(result.rankings[0].plays, 9);
  assert.equal(result.rankings[1].stationId, 'station-b');
});

test('requires a valid country for a country ranking', async () => {
  const handler = createRequestHandler({
    async recordListen() {},
    async getDay() {
      throw new Error('Must not query when country is missing.');
    }
  });

  const response = await handler({
    httpMethod: 'GET',
    path: '/rankings',
    queryStringParameters: { scope: 'country' }
  });

  assert.equal(response.statusCode, 400);
  assert.match(JSON.parse(response.body).message, /país/);
});
