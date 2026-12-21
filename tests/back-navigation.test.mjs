import assert from 'node:assert/strict';
import test from 'node:test';
import { handleBackNavigation } from '../src/back-navigation.js';

function createActions() {
  const calls = [];
  return {
    calls,
    closePrivacy: () => calls.push('close-privacy'),
    closeSchedule: () => calls.push('close-schedule'),
    goBack: () => calls.push('go-back'),
    exitApp: () => calls.push('exit-app')
  };
}

test('closes the privacy policy before other back navigation', () => {
  const actions = createActions();

  handleBackNavigation({
    privacyOpen: true,
    scheduleOpen: true,
    canGoBack: true,
    ...actions
  });

  assert.deepEqual(actions.calls, ['close-privacy']);
});

test('closes the schedule drawer when it is the active overlay', () => {
  const actions = createActions();

  handleBackNavigation({
    privacyOpen: false,
    scheduleOpen: true,
    canGoBack: false,
    ...actions
  });

  assert.deepEqual(actions.calls, ['close-schedule']);
});

test('uses web history before exiting when no overlay is open', () => {
  const actions = createActions();

  handleBackNavigation({
    privacyOpen: false,
    scheduleOpen: false,
    canGoBack: true,
    ...actions
  });

  assert.deepEqual(actions.calls, ['go-back']);
});

test('exits the app when no overlay or in-app history remains', () => {
  const actions = createActions();

  handleBackNavigation({
    privacyOpen: false,
    scheduleOpen: false,
    canGoBack: false,
    ...actions
  });

  assert.deepEqual(actions.calls, ['exit-app']);
});
