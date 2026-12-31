// src-tag.js — which channel a visitor came from, carried all the way to the Chrome Web Store (2026-10-05).
//
// Founder: "automatically learn which strategy works best". Most people install from the store and sign up inside
// the extension, where the site can't see them — so the store link itself has to say where they came from. On the
// first visit we remember the first utm_source(+campaign), in-app browser or referrer (same key api.js uses), and
// every "Add to Chrome" link gets utm_source=<that channel> and utm_campaign=<the page's own label>. The store's
// analytics then splits page views and installs by channel. Nothing identifying: a label and a hostname.
(function () {
  var KEY = 'herae_first_touch';
  var clean = function (s) { return String(s || '').toLowerCase().replace(/[^a-z0-9_.:-]/g, '').slice(0, 60); };
  try {
    if (!localStorage.getItem(KEY)) {
      var q = new URLSearchParams(location.search), tag = '';
      if (q.get('utm_source')) tag = 'utm:' + q.get('utm_source') + (q.get('utm_campaign') ? '.' + q.get('utm_campaign') : '');
      if (!tag) { var ua = navigator.userAgent; if (/Instagram/i.test(ua)) tag = 'app:instagram'; else if (/BytedanceWebview|musical_ly|TikTok/i.test(ua)) tag = 'app:tiktok'; else if (/FBAN|FBAV/i.test(ua)) tag = 'app:facebook'; }
      if (!tag && document.referrer) {
        var host = new URL(document.referrer).hostname.replace(/^www\./, '');
        if (host && !/(^|\.)herae\.app$/.test(host) && host !== location.hostname) tag = 'ref:' + host;
      }
      if (tag) {
        localStorage.setItem(KEY, clean(tag));
        if (/(^|\.)herae\.app$/.test(location.hostname)) document.cookie = 'herae_ft=' + encodeURIComponent(clean(tag)) + '; domain=.herae.app; path=/; max-age=' + (90 * 86400) + '; secure; samesite=lax';
      }
    }
  } catch (e) { /* storage blocked, or an odd referrer */ }
  var label = '';
  try { label = (localStorage.getItem(KEY) || decodeURIComponent((document.cookie.match(/(?:^|; )herae_ft=([^;]+)/) || [])[1] || '')).replace(/^utm:/, '').replace(':', '-'); } catch (e) { /* none */ }
  if (!label) return;
  function tagLink(a) {
    try {
      var u = new URL(a.href);
      if (u.hostname !== 'chromewebstore.google.com' || u.searchParams.get('utm_campaign')) return;
      u.searchParams.set('utm_campaign', u.searchParams.get('utm_source') || 'site');
      u.searchParams.set('utm_source', label);
      a.href = u.toString();
    } catch (e) { /* leave the link as it is */ }
  }
  var all = function () { document.querySelectorAll('a[href*="chromewebstore.google.com/detail/"]').forEach(tagLink); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', all); else all();
  // Links some pages render later (invite page, share sheet): tag them as they're clicked.
  document.addEventListener('click', function (ev) { var a = ev.target.closest && ev.target.closest('a[href*="chromewebstore.google.com/detail/"]'); if (a) tagLink(a); }, true);
})();

// ── How many people open a public page, and how many press a button on it (12-31) ──
// We could see Google's clicks and our sign-ups, and nothing between. One count when a page has been looked at for two seconds, one for the button pressed: the page, the kind of place
// they came from, the kind of device. The id is made up for this one opening and kept nowhere. Not for members, not for test browsers.
(function () {
  try { if (navigator.webdriver || localStorage.getItem('moments_auth') || !/(^|\.)herae\.app$|^127\.0\.0\.1$|^localhost$/.test(location.hostname)) return; } catch (e) { return; }
  var ua = navigator.userAgent, iid = Array.from(crypto.getRandomValues(new Uint8Array(8)), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  var page = /^\/(film|p|g|vote|best|clips|u|invite|r)\//.test(location.pathname) ? location.pathname.split('/')[1] : (location.pathname.split('/').pop() || 'home').replace(/\.html$/, '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 44) || 'home';
  var where = (new URLSearchParams(location.search).get('utm_source') || '') + ' ' + (document.referrer && !/^https?:\/\/([^/]*\.)?herae\.app/.test(document.referrer) ? document.referrer.split('/')[2] : '') + (/Instagram/i.test(ua) ? ' instagram' : /TikTok|musical_ly|Bytedance/i.test(ua) ? ' tiktok' : '');
  var from = /chatgpt|openai|perplexity|claude|gemini|copilot/i.test(where) ? 'ai' : /chromewebstore/i.test(where) ? 'store' : /google|bing|yahoo|duckduck|ecosia|brave|yandex/i.test(where) ? 'search' : /instagram|tiktok|youtu|facebook|threads|bsky|t\.co|twitter|reddit|discord/i.test(where) ? 'social' : where.trim() ? 'link' : /^https?:/.test(document.referrer) ? 'inside' : 'direct';
  var dev = /Android/i.test(ua) ? 'android' : /iPhone|iPad|iPod/i.test(ua) ? 'iphone' : 'laptop';
  var send = function (step, to) { try { navigator.sendBeacon('/api/visit', new Blob([JSON.stringify({ step: step, iid: iid, page: page, from: from, dev: dev, to: to })], { type: 'application/json' })); } catch (e) { /* only a count */ } };
  setTimeout(function () { if (document.visibilityState === 'visible') send('open'); }, 2000);
  var done = {};
  document.addEventListener('click', function (ev) {
    var a = ev.target.closest && ev.target.closest('a[href]'); if (!a) return;
    var h = a.getAttribute('href') || '', to = a.dataset.handoff || /chromewebstore/.test(h) ? (/\/android/.test(h) ? 'app' : 'store') : /\/android|play\.google/.test(h) ? 'app' : /signup/.test(h) ? 'signup' : /login/.test(h) ? 'login' : /room/.test(h) ? 'room' : /what-to-watch|find\.html|\/pick/.test(h) ? 'picker' : /pricing|upgrade/.test(h) ? 'pricing' : '';
    if (to && !done[to]) { done[to] = 1; send('tap', to); }
  }, true);
})();

// ── On a phone, "Add to Chrome" is a dead end: send it to the laptop instead (2026-10-11) ──
// Search and ChatGPT traffic lands on the guides and signs up on the site — 8 of 10 site sign-ups since 09-20 never
// used the extension, and the phone path explains it: the Chrome Web Store can't install anything on a phone, and
// every page here only offered "Add to Chrome". The home page already had a handoff box (index.js); this gives every
// store link on every page the same thing: one email with the link, or the share sheet to yourself. Same endpoint
// (server/src/handoff.js — the address is used once and never stored).
(function () {
  var phone = /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (window.matchMedia && matchMedia('(pointer: coarse)').matches && window.innerWidth < 900);
  if (!phone || /HeraeAndroid\//.test(navigator.userAgent)) return;   // the Herae Android app runs the extension itself
  var SEL = 'a[href*="chromewebstore.google.com/detail/"]';
  var page = (location.pathname.split('/').pop() || 'home').replace(/\.html$/, '').replace(/[^a-z0-9_-]/gi, '').slice(0, 30) || 'home';
  var src = 'phone-' + page;
  // On a partner's invite (/invite/<CODE>) the email must carry THAT invite: a bare install link lost it across the
  // phone→laptop hop and the partner installed connected to nobody (2026-10-11). The server sends /invite/<CODE>.
  var inviteMatch = location.pathname.match(/^\/invite\/([0-9A-F]{7})\/?$/i);
  var invite = inviteMatch ? inviteMatch[1].toUpperCase() : null;
  if (invite) src = 'phone-invite';
  // Same for a couple's referral page (/r/<CODE>): the email carries that page, so the referral survives the hop.
  var refMatch = location.pathname.match(/^\/r\/([0-9A-F]{7})\/?$/i);
  var ref = refMatch ? refMatch[1].toUpperCase() : null;
  function relabel() {
    document.querySelectorAll(SEL).forEach(function (a) {
      if (a.dataset.handoff) return;
      a.dataset.handoff = '1';
      if (/Android/i.test(navigator.userAgent) && !invite && !ref) {   // founder 12-22/23: Android always gets the app
        a.href = '/android?utm_source=' + src; a.removeAttribute('target');
        if (/add to chrome|get herae|install|try herae/i.test(a.textContent)) a.textContent = 'Get the Android app';
        return;
      }
      if (/add to chrome|get herae|install|try herae/i.test(a.textContent)) a.textContent = 'Send it to my laptop';
    });
  }
  var sheet = null, path = null;
  // known: their own address (signed in), sent at once when `now`, so the way forward from a phone is one tap.
  // where: a page on this site to open on the computer (what they were doing: a night, a party, a gift).
  function open(known, where, now) {
    path = where || null;
    if (sheet) { sheet.style.display = 'flex'; var f = sheet.querySelector('form'); if (f && known) { f.querySelector('input').value = known; if (now) f.requestSubmit(); } return; }
    sheet = document.createElement('div');
    sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'true'); sheet.setAttribute('aria-label', 'Send Herae to your laptop');
    sheet.style.cssText = 'position:fixed;inset:0;z-index:99999;display:flex;align-items:flex-end;justify-content:center;background:rgba(0,0,0,.55);font-family:inherit';
    sheet.innerHTML =
      '<div style="width:100%;max-width:480px;background:#17171d;color:#f5f5f7;border-radius:20px 20px 0 0;padding:22px 18px 26px;box-shadow:0 -12px 40px rgba(0,0,0,.5)">' +
      // 12-22: 9 people's last act in three weeks was asking for this email; on the phone in their hand they can watch now
      // founder 12-22: Android phones get the app, always; an iPhone the laptop first and the web room only as the last line
      (/Android/i.test(navigator.userAgent) ? '<p style="font-weight:700;font-size:18px;margin:0 0 6px">Watch together on this phone</p>' +
      '<p style="font-size:15px;color:#a8a8b3;margin:0 0 12px;line-height:1.5">The Herae app plays Netflix, YouTube and more on both phones at the same second, with your call on top. Free.</p>' +
      '<a href="/android?utm_source=phone_sheet" style="display:block;text-align:center;font-weight:700;font-size:16px;padding:13px;border-radius:12px;margin:0 0 20px;background:linear-gradient(135deg,#B8185A,#D61F69 55%,#DB2777);color:#fff;text-decoration:none">Get the Android app</a>' : '') +
      '<p style="font-weight:700;font-size:16px;margin:0 0 6px">Netflix and other sites need a computer</p>' +
      '<p style="font-size:15px;color:#a8a8b3;margin:0 0 16px;line-height:1.5">' + (invite
        ? 'Send yourself this invite and open it on your laptop. It adds Herae and connects the two of you.'
        : 'Send yourself the link and add it on your laptop tonight. It takes a minute.') + '</p>' +
      '<form novalidate style="display:flex;flex-direction:column;gap:10px">' +
      '<input type="email" placeholder="your email" autocomplete="email" inputmode="email" aria-label="Your email" required style="font:inherit;font-size:16px;padding:13px 14px;border-radius:12px;border:1px solid rgba(255,255,255,.2);background:rgba(0,0,0,.3);color:inherit">' +
      '<button type="submit" style="font:inherit;font-weight:700;font-size:16px;padding:13px;border-radius:12px;border:1px solid rgba(255,255,255,.25);background:transparent;color:inherit">Email me the link</button></form>' +
      (navigator.share ? '<button type="button" data-share style="margin-top:10px;width:100%;font:inherit;font-size:15px;padding:12px;border-radius:12px;border:1px solid rgba(255,255,255,.18);background:transparent;color:inherit">Or share it to yourself</button>' : '') +
      '<p role="status" data-note style="font-size:13px;color:#8a8a96;margin:12px 0 0;min-height:1em">One email with the link. Nothing else.</p>' +
      (/Android/i.test(navigator.userAgent) ? '' : '<a href="' + (invite ? '/invite/' + encodeURIComponent(invite) + '?room=1' : '/room.html?go=1') + '" rel="nofollow" style="display:block;text-align:center;font-size:14px;margin:14px 0 0;color:#a8a8b3">Only have this phone? Watch YouTube here</a>') +
      '<button type="button" data-close style="margin-top:6px;width:100%;font:inherit;font-size:14px;padding:10px;border:0;background:transparent;color:#8a8a96">Not now</button></div>';
    document.body.appendChild(sheet);
    var note = sheet.querySelector('[data-note]'), form = sheet.querySelector('form'), input = sheet.querySelector('input');
    sheet.addEventListener('click', function (e) { if (e.target === sheet || e.target.hasAttribute('data-close')) sheet.style.display = 'none'; });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var v = input.value.trim(), btn = form.querySelector('button');
      if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(v)) { note.textContent = 'That email doesn’t look right.'; input.focus(); return; }
      btn.disabled = true; btn.textContent = 'Sending…';
      fetch('/api/handoff', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: v, src: src, invite: invite, ref: ref, path: path }) })
        .then(function (r) { if (!r.ok) return r.json().catch(function () { return {}; }).then(function (j) { throw new Error(j.error || 'Something went wrong'); }); })
        .then(function () { form.outerHTML = '<p style="font-weight:700;font-size:16px;margin:4px 0">Sent ✓ Check your inbox on your laptop.</p>'; note.textContent = 'If it’s not there in a minute, look in Promotions or spam.'; })
        .catch(function (err) { btn.disabled = false; btn.textContent = 'Email me the link'; note.textContent = err.message; });
    });
    var sb = sheet.querySelector('[data-share]');
    if (sb) sb.addEventListener('click', function () {
      navigator.share({ title: 'Herae', text: 'Herae: watch films together in sync, with the call beside it. Set up on my laptop:', url: invite ? location.origin + '/invite/' + invite : path ? location.origin + path : ref ? location.origin + '/r/' + ref : 'https://herae.app/?utm_source=handoff_share&utm_campaign=' + encodeURIComponent(src) })
        .then(function () { fetch('/api/handoff/shared', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ src: src }) }).catch(function () {}); })
        .catch(function () { /* the share sheet was closed */ });
    });
    // Signed in (the memories page's first step passes it): their own address, so the one way forward from a phone
    // is a single tap instead of typing an email Herae already has.
    if (known) input.value = known;
    if (known && now) form.requestSubmit();
  }
  // For any page whose next step needs a computer (start a night, a party's watch, a gift…): "send me the link for my
  // computer". Signed in, it uses their own address and sends at once; `path` is the page to land on there.
  // Only defined on a phone, so `window.heraeSendToLaptop` doubles as the "can't run Herae here" test.
  window.heraeSendToLaptop = function (opts) {
    opts = opts || {};
    var go = function (addr) { open(addr || '', opts.path, true); };
    if (opts.email) return go(opts.email);
    if (typeof getAuth === 'function' && getAuth() && typeof getMyInvite === 'function') return getMyInvite().then(function (r) { go(r && r.email); }, function () { go(''); });
    go('');
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', relabel); else relabel();
  setTimeout(relabel, 1500); setTimeout(relabel, 4000);   // links some pages render later (the memories page's steps)
  // A guide on a phone opened with nothing but "Log in" in reach (12-23, our most seen guide): one line that stays, until closed
  function bar() {
    if (invite || ref || !document.querySelector('.guide') || /^\/film\//.test(location.pathname) || document.querySelector('[data-waybar]')) return;
    try { if (localStorage.getItem('moments_auth') || sessionStorage.getItem('herae_waybar') === '0') return; } catch (e) { /* storage blocked */ }
    var droid = /Android/i.test(navigator.userAgent), d = document.createElement('div'); d.setAttribute('data-waybar', '');
    d.style.cssText = 'position:fixed;left:10px;right:10px;bottom:calc(10px + env(safe-area-inset-bottom));z-index:900;display:flex;align-items:center;gap:10px;padding:10px 8px 10px 16px;border-radius:16px;background:#17171d;color:#fff;box-shadow:0 10px 30px rgba(0,0,0,.35);font-size:15px;line-height:1.3';
    d.innerHTML = '<span style="flex:1">Watch one together, from two places</span><a href="' + (droid ? '/android?utm_source=' + src : '/room.html?go=1') + '" style="flex:none;padding:12px 16px;border-radius:12px;background:#D61F69;color:#fff;font-weight:700;text-decoration:none">' + (droid ? 'Get the app' : 'Watch now') + '</a><button type="button" aria-label="Close" style="flex:none;width:40px;height:40px;border:0;background:transparent;color:#c9c9d2;font-size:20px;cursor:pointer">×</button>';
    d.querySelector('button').addEventListener('click', function () { d.remove(); try { sessionStorage.setItem('herae_waybar', '0'); } catch (e) { /* fine */ } });
    document.body.appendChild(d); document.body.style.paddingBottom = '90px';
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bar); else bar();
  document.addEventListener('click', function (ev) {
    var a = ev.target.closest && ev.target.closest(SEL);
    if (!a) return;
    ev.preventDefault(); ev.stopPropagation(); relabel(); open(a.dataset.handoffEmail || '', a.dataset.handoffPath);
  }, true);
})();
