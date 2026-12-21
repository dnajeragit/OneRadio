import assert from 'node:assert/strict';
import test from 'node:test';
import { createListeningTracker } from '../src/listening.js';

const station = {
  stationuuid: '9d2bf9a0-75c4-4d3b-8b64-a2ab44e3fc52',
  name: 'Radio One',
  url_resolved: 'https://stream.example/radio'
};

test('records one listen after 30 seconds of active playback, including pauses', () => {
  let time = 0;
  const recorded = [];
  const tracker = createListeningTracker({
    now: () => time,
    getCountryCode: () => 'CL',
    recordPlay: async (...args) => recorded.push(args),
    setIntervalFn: () => 1,
    clearIntervalFn() {}
  });

  tracker.start(station);
  time = 20_000;
  tracker.pause();
  assert.equal(recorded.length, 0);

  tracker.start(station);
  time = 30_000;
  tracker.pause();
  assert.equal(recorded.length, 1);
  assert.deepEqual(recorded[0], [station, 'CL']);

  tracker.stop();
  tracker.start(station);
  time = 60_000;
  tracker.pause();
  assert.equal(recorded.length, 2);
});

test('records qualified listens automatically without an opt-in prompt', () => {
  let time = 0;
  let records = 0;
  const tracker = createListeningTracker({
    now: () => time,
    recordPlay: async () => {
      records += 1;
    },
    setIntervalFn: () => 1,
    clearIntervalFn() {}
  });

  tracker.start(station);
  time = 60_000;
  tracker.pause();
  assert.equal(records, 1);
});

test('records a qualified listen when playback resumes after background timer throttling', () => {
  let time = 0;
  let records = 0;
  const tracker = createListeningTracker({
    now: () => time,
    recordPlay: async () => {
      records += 1;
    },
    setIntervalFn: () => 1,
    clearIntervalFn() {}
  });

  tracker.start(station);
  time = 30_000;
  tracker.check();
  assert.equal(records, 1);

  tracker.pause();
  assert.equal(records, 1);
});
