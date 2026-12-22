(function () {
  'use strict';

  document.addEventListener('change', function (event) {
    var select = event.target.closest && event.target.closest('[data-lang-select]');
    if (select && select.value) {
      window.location.href = select.value;
    }
  });

  var tz = document.getElementById('buyerTimezone');
  if (tz && !tz.value) {
    try {
      tz.value = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch (e) {}
  }
})();
