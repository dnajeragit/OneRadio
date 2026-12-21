export function handleBackNavigation({
  privacyOpen,
  scheduleOpen,
  canGoBack,
  closePrivacy,
  closeSchedule,
  goBack,
  exitApp
}) {
  if (privacyOpen) {
    closePrivacy();
    return;
  }

  if (scheduleOpen) {
    closeSchedule();
    return;
  }

  if (canGoBack) {
    goBack();
    return;
  }

  exitApp();
}
