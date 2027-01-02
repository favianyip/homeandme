/* Home & Me: just after an update a browser can hold some old files beside new ones, and then the page does not start.
 * All of its files are then fetched anew and the page is loaded again, once. If that did not help, the customer is told. */
(function () {
  'use strict';
  var KEY = 'hnm_fresh', busy = false;
  function tried() { try { return sessionStorage.getItem(KEY) === '1'; } catch (e) { return true; } }
  function mark(on) { try { if (on) sessionStorage.setItem(KEY, '1'); else sessionStorage.removeItem(KEY); } catch (e) { /* private mode */ } }
  /** This file and every file it imports, past the browser's cache. */
  function renew(url, seen) {
    if (seen[url]) return Promise.resolve(); seen[url] = true;
    return fetch(url, { cache: 'reload' }).then(function (r) { return r.ok ? r.text() : ''; }).then(function (text) {
      var found = [], m, next = /(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]+\.js)['"]/g; while ((m = next.exec(text))) found.push(new URL(m[1], url).href);
      return Promise.all(found.map(function (u) { return renew(u, seen); }));
    });
  }
  function tell() { var box = document.getElementById('startErr'); if (box) { box.textContent = 'We have just updated our website and this page did not start well. Please close it, and open it again in ten minutes.'; box.hidden = false; } }
  window.HNM_FRESH = {
    started: function () { window.HNM_FRESH.ok = true; },
    works: function () { mark(false); },
    again: function () {
      if (busy) return true; if (tried()) return false; busy = true; mark(true); var base = new URL('instant/', location.href).href, seen = {};
      Promise.all(['app.js', 'reader.js'].map(function (f) { return renew(base + f, seen); })).then(function () { location.reload(); }, tell); return true;
    },
  };
  window.addEventListener('error', function (e) { if (!window.HNM_FRESH.ok && (!e.target || e.target === window || e.target.tagName === 'SCRIPT') && !window.HNM_FRESH.again()) tell(); }, true);
})();
