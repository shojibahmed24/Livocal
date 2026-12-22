(function () {
  'use strict';

  var rows = [];

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function render() {
    var el = document.getElementById('table');
    document.getElementById('count').textContent = rows.length + ' entries';
    if (!rows.length) {
      el.innerHTML = '<div class="empty">No signups yet.</div>';
      return;
    }
    var html =
      '<table><thead><tr><th>Contact</th><th>Language</th><th>Source</th><th>Joined</th></tr></thead><tbody>';
    rows.forEach(function (r) {
      html +=
        '<tr><td class="mono">' +
        esc(r.contact) +
        '</td><td>' +
        esc(r.locale) +
        '</td><td>' +
        esc(r.source) +
        '</td><td>' +
        esc(r.createdAt ? new Date(r.createdAt).toLocaleString() : '') +
        '</td></tr>';
    });
    el.innerHTML = html + '</tbody></table>';
  }

  function load() {
    fetch('/api/admin/waitlist', { credentials: 'same-origin' })
      .then(function (r) {
        if (!r.ok) throw new Error(r.status);
        return r.json();
      })
      .then(function (d) {
        rows = d.rows || [];
        render();
      })
      .catch(function (e) {
        document.getElementById('count').textContent = 'error ' + e.message;
      });
  }

  function csvCell(v) {
    var s = String(v == null ? '' : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }

  function csv() {
    var out =
      '\uFEFFcontact,locale,source,createdAt\n' +
      rows
        .map(function (r) {
          return [r.contact, r.locale, r.source, r.createdAt]
            .map(csvCell)
            .join(',');
        })
        .join('\n');
    var blob = new Blob([out], { type: 'text/csv' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'livocal-waitlist.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  }

  document.getElementById('reload').addEventListener('click', load);
  document.getElementById('csv').addEventListener('click', csv);
  document.getElementById('copy').addEventListener('click', function () {
    var text = rows
      .map(function (r) {
        return r.contact;
      })
      .join('\n');
    navigator.clipboard.writeText(text).then(function () {
      document.getElementById('copy').textContent = 'Copied';
      setTimeout(function () {
        document.getElementById('copy').textContent = 'Copy emails';
      }, 1500);
    });
  });

  load();
})();
