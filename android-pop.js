// android-pop.js — on an Android phone's browser, every visit (once per browser session), a sheet: Herae has an Android
// app, get it at /android (founder 12-10: "detect android users and popup every time they visit the site"). Never inside
// the Herae app itself, never on /android, and "Not now" only hides it for this visit. Loaded by every page.
(function () {
  if (window.__heraeAndroidPop) return; window.__heraeAndroidPop = 1;
  var ua = navigator.userAgent || '';
  if (!/Android/i.test(ua) || /HeraeAndroid\//.test(ua)) return;
  if (/^\/(android|get)(\.html)?$/.test(location.pathname) || /^\/invite(\/|\.html)/.test(location.pathname) || /^\/(pay|app-google|admin|analytics|room)\.html$/.test(location.pathname)) return;
  // accepting an invite: nothing over the form, the app is their very next page (founder 12-30: the sheet covered the sign-up)
  try { if (/^\/(signup|login|forgot)\.html$/.test(location.pathname) && localStorage.getItem('moments_pending_invite')) return; } catch (e) { /* storage blocked: as before */ }
  var KEY = 'herae_android_pop';
  // founder 12-10 ("a one-time popup isn't enough"): a slim bar at the top of every page as well, every visit. App pages
  // (app-nav.js) have their own sticky top bar for this (androidBar), so only the other pages get this one.
  function bar() {
    if (document.getElementById('pushBar') || document.querySelector('script[src*="app-nav.js"]')) return;
    var css = document.createElement('style');
    css.textContent = '.hap-bar{display:flex;align-items:center;gap:12px;padding:10px 16px;background:linear-gradient(90deg,#D61F69,#B4153A);color:#fff;font-family:"DM Sans",system-ui,sans-serif;font-size:14px;line-height:1.35}'
      + '.hap-bar svg{flex:none;width:20px;height:20px}.hap-bar span{flex:1;min-width:0}.hap-bar b{font-weight:700}'
      + '.hap-bar a{flex:none;padding:8px 16px;border-radius:999px;background:#fff;color:#B4153A;font-weight:700;text-decoration:none;white-space:nowrap}';
    document.head.appendChild(css);
    var b = document.createElement('div'); b.className = 'hap-bar'; b.id = 'pushBar'; b.setAttribute('role', 'region'); b.setAttribute('aria-label', 'Herae for Android');
    b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M11 18.5h2"/></svg>'
      + '<span><b>Herae is on Android.</b> Watch together on your phone.</span><a href="/android?utm_source=android_bar">Get the app</a>';
    document.body.prepend(b);
  }
  if (document.body) bar(); else document.addEventListener('DOMContentLoaded', bar);
  if (/^#chats\/\d/.test(location.hash) || /[?&]plan=1\b/.test(location.search)) return;   // someone is talking to them, or asked them to a night (12-27: the first tap on "I'm in" only closed this): it shows on the next page of the visit instead
  if (/save(=|%3D)1\b/.test(location.search)) { try { sessionStorage.setItem(KEY, '1'); } catch (e) { /* storage blocked */ } return; }   // saving a place in a watch party (herae.app/finale): the party's page offers the app right after
  // the cookie: herae.app and app.herae.app each have their own storage, so it came again over the sign-up form (2027-01-02)
  try { if (sessionStorage.getItem(KEY) || /(?:^|; )herae_ap=1/.test(document.cookie)) return; } catch (e) { /* storage blocked: still show */ }
  var track = function (action) {
    try { var a = JSON.parse(localStorage.getItem('moments_auth') || 'null'); if (!a || !a.token) return;   // events are per account
      fetch('/api/analytics/event', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + a.token },
        body: JSON.stringify({ name: 'connect_nudge', props: { step: 'android_pop', action: action } }) }).catch(function () {}); } catch (e) { /* fine */ }
  };
  function show() {
    if (document.querySelector('[role=dialog][aria-modal=true]')) return;   // never on top of what they just opened (12-22)
    try { sessionStorage.setItem(KEY, '1'); document.cookie = 'herae_ap=1; path=/; max-age=1800; samesite=lax' + (/(^|\.)herae\.app$/.test(location.hostname) ? '; domain=.herae.app; secure' : ''); } catch (e) { /* fine */ }
    var css = document.createElement('style');
    css.textContent = '.hap-back{position:fixed;inset:0;z-index:2147483000;background:rgba(23,19,28,.42);display:flex;align-items:flex-end;justify-content:center;animation:hapIn .2s ease}'
      + '.hap{width:100%;max-width:520px;box-sizing:border-box;background:#fff;color:#17131C;border-radius:24px 24px 0 0;padding:22px 22px calc(18px + env(safe-area-inset-bottom));font-family:"DM Sans",system-ui,sans-serif;box-shadow:0 -10px 40px rgba(23,19,28,.18)}'
      + '.hap-top{display:flex;align-items:center;gap:12px;margin-bottom:12px}.hap-top img{width:44px;height:44px;border-radius:12px}'
      + '.hap h2{margin:0;font-family:"Bricolage Grotesque","DM Sans",sans-serif;font-size:22px;line-height:1.15;font-weight:700;letter-spacing:-.01em}'
      + '.hap p{margin:0 0 10px;font-size:15.5px;line-height:1.45;color:#4A4352}.hap .hap-dev{font-size:13.5px;color:#6B6474;margin-bottom:16px}'
      + '.hap a.hap-go{display:flex;align-items:center;justify-content:center;width:100%;box-sizing:border-box;padding:14px;border-radius:999px;background:#D61F69;color:#fff;font-weight:700;font-size:16px;text-decoration:none}'
      + '.hap a.hap-app{margin-top:10px;background:#fff;color:#17131C;border:1px solid #D9D3DE}'
      + '.hap button{display:block;width:100%;margin-top:8px;padding:11px;border:0;background:none;color:#6B6474;font:inherit;font-size:15px;cursor:pointer}'
      + '@keyframes hapIn{from{opacity:0}to{opacity:1}}';
    document.head.appendChild(css);
    var back = document.createElement('div'); back.className = 'hap-back';
    back.innerHTML = '<div class="hap" role="dialog" aria-modal="true" aria-labelledby="hapT"><div class="hap-top"><img src="/icon-192.png" alt=""><h2 id="hapT">Herae is on Android</h2></div>'
      + '<p>Watch together on your phone: the film plays on both phones at the same second, with your call and chat floating over it, in Netflix, YouTube and the apps you already use.</p>'
      + '<p class="hap-dev">You or your partner can watch on an Android phone or a laptop. Herae for iPhone is coming soon.</p>'
      + '<a class="hap-go" href="/android?utm_source=android_pop">Get the Android app</a><button type="button">Not now</button></div>';
    var close = function () { back.remove(); track('hide'); };
    back.querySelector('button').onclick = close;
    back.addEventListener('click', function (e) { if (e.target === back) close(); });
    back.querySelector('.hap-go').onclick = function () { track('open'); };
    document.body.appendChild(back); track('shown');
  }
  // after the page has painted, so it never blocks or flashes over the first view
  var go = function () { setTimeout(show, 1200); };
  if (document.readyState === 'complete') go(); else window.addEventListener('load', go);
})();
