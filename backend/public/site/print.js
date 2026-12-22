(function () {
  'use strict';
  document.addEventListener('click', function (event) {
    var btn = event.target.closest && event.target.closest('[data-print]');
    if (!btn) return;
    window.print();
  });
})();
