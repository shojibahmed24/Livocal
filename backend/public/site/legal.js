(function () {
  'use strict';

  function setLang(lang) {
    var en = document.getElementById('content-en');
    var bn = document.getElementById('content-bn');
    var btnEn = document.getElementById('btn-en');
    var btnBn = document.getElementById('btn-bn');
    if (en) en.style.display = lang === 'en' ? 'block' : 'none';
    if (bn) bn.style.display = lang === 'bn' ? 'block' : 'none';
    if (btnEn) {
      btnEn.className = 'lang-btn ' + (lang === 'en' ? 'active' : '');
      btnEn.setAttribute('aria-pressed', lang === 'en' ? 'true' : 'false');
    }
    if (btnBn) {
      btnBn.className = 'lang-btn ' + (lang === 'bn' ? 'active' : '');
      btnBn.setAttribute('aria-pressed', lang === 'bn' ? 'true' : 'false');
    }
  }

  document.addEventListener('click', function (event) {
    var btn = event.target.closest && event.target.closest('[data-set-lang]');
    if (btn) setLang(btn.getAttribute('data-set-lang') || 'en');
  });
})();
