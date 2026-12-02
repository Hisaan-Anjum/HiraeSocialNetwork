// theme-boot.js — Light / Dark / Auto (localStorage 'herae_theme', as app-nav.js applies it) for the pages without the app's
// navigation: Help opens from inside the app and stayed white in dark mode (founder 12-02). Loaded in <head>, before paint.
(function () {
  var pref = 'light';
  try { pref = localStorage.getItem('herae_theme') || 'light'; } catch (e) { /* storage blocked: Light */ }
  var apply = function () {
    var light = pref === 'light' || (pref !== 'dark' && window.matchMedia && matchMedia('(prefers-color-scheme: light)').matches);
    document.documentElement.dataset.theme = light ? 'light' : 'dark';
  };
  apply();
  try { matchMedia('(prefers-color-scheme: light)').addEventListener('change', apply); } catch (e) { /* fixed until reload */ }
})();
