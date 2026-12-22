(function () {
  'use strict';

  document.addEventListener('click', function (event) {
    var btn = event.target.closest && event.target.closest('[data-toggle-secret]');
    if (!btn) return;
    var container = btn.closest('.secret') || document;
    var el = container.querySelector('#secretText') || document.getElementById('secretText');
    if (!el) return;
    var secret = el.getAttribute('data-secret') || '';
    if (el.dataset.shown === '1') {
      el.textContent = el.getAttribute('data-mask') || '••••••••••••••••';
      el.dataset.shown = '0';
      btn.textContent = 'Show';
    } else {
      el.textContent = secret || 'unavailable';
      el.dataset.shown = '1';
      btn.textContent = 'Hide';
    }
  });

  document.addEventListener('submit', function (event) {
    var form = event.target.closest && event.target.closest('form[data-confirm]');
    if (!form) return;
    if (!window.confirm(form.getAttribute('data-confirm') || 'Are you sure?')) {
      event.preventDefault();
    }
  });
})();
