import assert from 'node:assert/strict';
import test from 'node:test';
import { getEndpoint, getSearchEndpoints, mergeStationResults } from '../src/catalog.js';

test('text search queries station names, genres, and countries', () => {
  const endpoints = getSearchEndpoints('jazz chile');

  assert.equal(endpoints.length, 3);
  assert.deepEqual(
    endpoints.map(endpoint => new URL(endpoint).searchParams.get('name')
      ?? new URL(endpoint).searchParams.get('tag')
      ?? new URL(endpoint).searchParams.get('country')),
    ['jazz chile', 'jazz chile', 'jazz chile']
  );
  assert.ok(endpoints.every(endpoint => new URL(endpoint).searchParams.get('limit') === '100'));
});

test('empty text does not create text search endpoints', () => {
  assert.deepEqual(getSearchEndpoints('   '), []);
});

test('search results merge duplicates from multiple fields', () => {
  const stations = mergeStationResults([
    [{ stationuuid: 'one', name: 'Radio Uno' }, { name: 'Fallback', url_resolved: 'https://radio.example' }],
    [{ stationuuid: 'one', name: 'Radio Uno' }, { name: 'Fallback', url_resolved: 'https://radio.example' }]
  ]);

  assert.equal(stations.length, 2);
});

test('home and genre filters keep their direct Radio Browser endpoints', () => {
  assert.equal(
    getEndpoint({ query: '', type: 'country', value: 'Chile' }),
    'https://de1.api.radio-browser.info/json/stations/bycountry/Chile'
  );
  assert.equal(
    getEndpoint({ query: '', type: 'tag', value: 'jazz' }),
    'https://de1.api.radio-browser.info/json/stations/bytag/jazz'
  );
});
