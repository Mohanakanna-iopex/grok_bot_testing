/* global document, localStorage */
/* Blocking head script. Sets data-theme before first paint. Not inline, so
   script-src 'self' allows it. Keep the key and values in sync with lib/theme.ts. */
(function () {
  var preference = 'system';
  try {
    var stored = localStorage.getItem('iopexTaskTracker.theme');
    if (stored === 'light' || stored === 'dark' || stored === 'system') {
      preference = stored;
    }
  } catch (error) {
    preference = 'system';
  }
  document.documentElement.setAttribute('data-theme', preference);
})();
