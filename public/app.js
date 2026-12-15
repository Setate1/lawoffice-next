/* In and out.
   Every page arrives with the fade in style.css. This file adds the way out:
   a link or a form gets 200ms to step the page aside before the browser
   leaves, so the next page fades in instead of replacing a frozen picture.
   Nothing here changes what a link does or where a form posts. */
(function () {
  var root = document.documentElement;
  var calm = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var OUT_MS = 200;

  function quiet() { return calm && calm.matches; }
  function leaving() { return root.classList.contains('leaving'); }
  function settle() { root.classList.remove('leaving'); }

  // Back or forward out of the cache: the page is whole again.
  window.addEventListener('pageshow', settle);

  document.addEventListener('click', function (event) {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    var link = event.target.closest ? event.target.closest('a') : null;
    if (!link) return;
    var href = link.getAttribute('href');
    if (!href || href.charAt(0) === '#') return;
    if (link.target && link.target !== '_self') return;
    if (link.hasAttribute('download')) return;
    var url;
    try { url = new URL(link.href, location.href); } catch (e) { return; }
    if (url.origin !== location.origin) return;
    if (url.pathname === location.pathname && url.search === location.search) return;
    if (quiet()) return;
    event.preventDefault();
    if (leaving()) return;
    root.classList.add('leaving');
    setTimeout(function () { location.href = url.href; }, OUT_MS);
    // A download or a slow server must never leave the page faded out.
    setTimeout(settle, 1500);
  }, true);

  document.addEventListener('submit', function (event) {
    var form = event.target;
    if (!form || !form.tagName || form.tagName !== 'FORM') return;
    if (quiet()) return;
    event.preventDefault();
    if (leaving()) return;
    root.classList.add('leaving');
    setTimeout(function () { form.submit(); }, OUT_MS);
    setTimeout(settle, 1500);
  }, true);
})();

/* Column headings, carried down to the cells.
   On a phone the stylesheet turns each table row into a card and hides the
   heading row, so every cell has to say which column it came from. This
   copies each heading onto the cells under it as data-label; the stylesheet
   prints it above the value with `content: attr(data-label)`. It also marks
   the cell that holds the record itself (a case number, a name) so the card
   opens with a title line instead of a label. Nothing here changes the data
   or the order of anything: it only adds attributes the stylesheet reads. */
(function () {
  function tidy(text) { return (text || '').replace(/\s+/g, ' ').trim(); }

  function labelTables() {
    var tables = document.querySelectorAll('table.table');
    for (var t = 0; t < tables.length; t++) {
      var table = tables[t];
      var heads = table.querySelectorAll('thead th');
      if (!heads.length) continue;
      var labels = [];
      for (var h = 0; h < heads.length; h++) labels.push(tidy(heads[h].textContent));

      var rows = table.querySelectorAll('tbody tr');
      for (var r = 0; r < rows.length; r++) {
        var cells = rows[r].children;
        for (var c = 0; c < cells.length; c++) {
          var cell = cells[c];
          if (!cell.tagName || cell.tagName !== 'TD') continue;
          if (cell.hasAttribute('colspan')) continue;
          var label = labels[c] || '';
          // "#" is the audit log's row number, not a column worth a label.
          if (label && label !== '#') cell.setAttribute('data-label', label);
          else cell.removeAttribute('data-label');
          if (label === '#') cell.classList.add('cell-num');
          if (c === 0 && (cell.querySelector('a.case-no') || cell.querySelector('b'))) {
            cell.classList.add('cell-lead');
          }
        }
      }
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', labelTables);
  } else {
    labelTables();
  }
  window.addEventListener('pageshow', labelTables);
})();

/* Installing it on the phone.
   The page carries the manifest link, the theme colour and the icon iOS uses
   from here, and registers the service worker. The worker caches the
   stylesheet, the script, the fonts and the icons only: a page in this app is
   built for whoever is signed in, so no page is ever cached. */
(function () {
  var head = document.head;
  if (!head) return;

  function add(tagName, attrs) {
    var tag = document.createElement(tagName);
    for (var name in attrs) {
      if (Object.prototype.hasOwnProperty.call(attrs, name)) tag.setAttribute(name, attrs[name]);
    }
    head.appendChild(tag);
    return tag;
  }

  if (!document.querySelector('link[rel="manifest"]')) {
    add('link', { rel: 'manifest', href: '/manifest.webmanifest' });
  }
  if (!document.querySelector('meta[name="theme-color"]')) {
    add('meta', { name: 'theme-color', content: '#0a0a0b' });
  }
  if (!document.querySelector('link[rel="apple-touch-icon"]')) {
    add('link', { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' });
  }

  var secure = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if ('serviceWorker' in navigator && secure) {
    window.addEventListener('load', function () {
      // A browser that refuses the worker still gets the whole app.
      navigator.serviceWorker.register('/sw.js').catch(function () {});
    });
  }
})();
