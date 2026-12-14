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
