// api.js — shared auth/session + fetch helpers for every page on this site.
// Logs into the SAME server (and the same account) as the Herae extension —
// there's no separate signup/auth system here at all.
'use strict';

// Inside the Herae Android app (its WebView adds HeraeAndroid/<version> to the user agent): every page can adapt —
// window.HERAE_APP in scripts, html.in-herae-app in CSS. The app runs Herae itself, so it is never "a phone that can't".
const HERAE_APP = typeof navigator !== 'undefined' && /HeraeAndroid\//.test(navigator.userAgent);
if (typeof window !== 'undefined') { window.HERAE_APP = HERAE_APP; if (HERAE_APP) document.documentElement.classList.add('in-herae-app'); }
// Installed from Google Play (the app adds HeraePlay to its user agent): nothing is sold in the app — Play's payments
// policy. The plan pages say so instead of offering a checkout; people who subscribed on the website keep their plan.
if (typeof window !== 'undefined' && /HeraePlay\b/.test(navigator.userAgent) && /\/(upgrade|pricing|pay)(\.html)?$/.test(location.pathname)) {
  document.addEventListener('DOMContentLoaded', () => { document.body.innerHTML = '<main style="max-width:520px;margin:18vh auto;padding:0 24px;text-align:center;font:16px/1.5 system-ui,sans-serif"><h1 style="font-size:24px">Herae Together isn\u2019t sold in this app.</h1><p><a href="app.html">Back to Herae</a></p></main>'; });
}

const AUTH_KEY = 'moments_auth'; // { token, username, serverUrl }
const SERVER_URL_KEY = 'moments_server_url';

// ── One canonical origin for the app ──────────────────────────────────
// CloudFront serves BOTH herae.app and app.herae.app from this same backend, so
// the apex answers /login.html and /api/* perfectly well. That sounds harmless
// and isn't: every in-app link is relative, so whoever starts on the apex stays
// there for the whole session, and localStorage — which holds the session — is
// per-origin.
//
// The concrete failure: sign in on herae.app, and the shared .herae.app
// auth-hint cookie later convinces index.html to send you to
// app.herae.app/memories.html, where there is no stored session at all. You get
// bounced to the login page while apparently already signed in.
//
// So app pages move to the app subdomain before anything reads or writes
// storage. The apex keeps the landing page and the legal pages, which don't
// load this file — except index.html, which does, and is excluded by path.
(function canonicalOrigin() {
  if (location.hostname !== 'herae.app') return;
  const p = location.pathname;
  if (p === '/' || p === '/index.html') return;   // the marketing landing lives here
  if ((p === '/find.html' || p === '/what-to-watch') && !/(?:^|; )herae_auth_hint=1/.test(document.cookie)) return;   // the film picker, for a visitor: one load, not two (12-24: 3.9 s to the first film). find.js carries their taps across
  location.replace(`https://app.herae.app${p}${location.search}${location.hash}`);
}());

function getSavedServerUrl() {
  // The site is normally served BY the API server itself now (see the
  // static mount in server/src/index.js) — in that case the server's
  // address is simply this page's own origin, no configuration needed.
  // config.js's defaultServerUrl remains as the fallback for anyone still
  // hosting the site separately (file://, a static host, etc.).
  return localStorage.getItem(SERVER_URL_KEY)
    || (location.protocol.startsWith('http') ? location.origin : '')
    || (window.MOMENTS_CONFIG && window.MOMENTS_CONFIG.defaultServerUrl)
    || '';
}

function getAuth() {
  try { return JSON.parse(localStorage.getItem(AUTH_KEY) || 'null'); } catch (e) { return null; }
}

// A cross-subdomain "someone is signed in" hint. localStorage is per-origin, so
// the apex (herae.app) can't see the auth stored on app.herae.app — but a cookie
// scoped to .herae.app is shared across both. This is NOT the auth token, just a
// flag that lets the landing page (index.html) redirect a signed-in visitor from
// herae.app to the app on app.herae.app; app.herae.app still validates the real
// JWT. Only set on herae.app hosts, so local development is unaffected.
function setAuthHintCookie(on) {
  const host = location.hostname;
  if (host !== 'herae.app' && host !== 'app.herae.app') return;
  document.cookie = on
    ? 'herae_auth_hint=1; domain=.herae.app; path=/; max-age=31536000; secure; samesite=lax'
    : 'herae_auth_hint=; domain=.herae.app; path=/; max-age=0; secure; samesite=lax';
}

function setAuth(auth) {
  localStorage.setItem(AUTH_KEY, JSON.stringify(auth));
  setTimeout(() => { try { reportFirstTouch(); } catch (e) { /* defined below */ } }, 1500);
  localStorage.setItem(SERVER_URL_KEY, auth.serverUrl);
  setAuthHintCookie(true);
  broadcastAuthChange(auth);
  // One hook for every route into a session — password login, signup, and Google
  // on either surface — so no individual auth path has to know invites exist.
  // Deliberately not awaited: connecting a pair must never delay or fail the
  // login itself, and redeemPendingInvite swallows its own errors.
  redeemPendingInvite();
}

// Signed out, or the account is gone: the next account here starts as a new one, even under the same name (founder 12-26). An expired sign-in keeps
// them: the same person comes back, and answers that never got through still go.
const PERSON_KEYS = /^herae_(home_full|with|finder|get_started_hidden|found_via|seen_play|setup_skipped|post_audience|posted_once|chat_filter|strength_hidden_until|nudge_seen|nudge_pop_at|fork|card_step)/;
function clearAuth(expired) {
  localStorage.removeItem(AUTH_KEY);
  if (!expired) try { [localStorage, sessionStorage].forEach((s) => Object.keys(s).filter((k) => PERSON_KEYS.test(k)).forEach((k) => s.removeItem(k))); } catch (e) { /* storage blocked */ }
  try { Object.keys(sessionStorage).filter((k) => k.startsWith('herae_stay_')).forEach((k) => sessionStorage.removeItem(k)); } catch (e) { /* storage blocked */ }   // the lists kept for Back are this account's
  setAuthHintCookie(false);
  broadcastAuthChange(null);
}

// Let the Herae browser extension mirror this login/logout so the extension and
// the site stay in one shared session. The extension's content script listens
// for this window message on trusted memories-site pages (see content.js); a
// plain browser with no extension simply ignores it.
function broadcastAuthChange(auth) {
  try { window.postMessage({ __heraeAuth: true, auth: auth || null }, window.location.origin); } catch (e) { /* non-browser env */ }
}

// The broadcast above only fires at the moment someone signs in or out, and the usual order on the site is the
// opposite: sign up here, THEN add Herae to Chrome. The extension arrived after the only broadcast, so it never
// learned the account, and its welcome page told someone who had just made one to "Create your free account"
// (2026-10-14: most site sign-ups never used the extension). So whenever the extension says hello signed out, hand it
// the session this page already has. Never over a different account it is already signed in to.
if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.__heraeExtension !== true || e.data.signedInAs) return;
    const auth = getAuth();
    if (auth && auth.token && auth.username) broadcastAuthChange(auth);
  });
}

// ── Subscription nav tabs + current-plan pill ────────────────────────
// Adds "Upgrade" and "Billing" links to the top nav, plus a small pill showing
// the current plan, on every page that has the nav — so plans, billing and
// status are reachable from anywhere (not only the extension popup). Idempotent
// and signed-in-only. Injected here because api.js is the one script every page
// already loads, so no per-page edits are needed.
function ensureSubStyles() {
  if (document.getElementById('herae-sub-styles')) return;
  const st = document.createElement('style');
  st.id = 'herae-sub-styles';
  st.textContent =
    '.plan-pill{display:inline-flex;align-items:center;gap:4px;font-size:12px;font-weight:700;' +
    'padding:5px 12px;border-radius:999px;text-decoration:none;white-space:nowrap;' +
    'color:var(--nav-ink-on,var(--ink));background:var(--nav-hover,transparent);border:1px solid var(--pill-line,var(--border));' +
    'transition:border-color .15s ease,color .15s ease,filter .15s ease;}' +
    '.plan-pill:hover{color:var(--ink);border-color:var(--purple);}' +
    '.plan-pill-paid{color:#fff;border:none;background:var(--brand-primary,#D61F69);' +
    'box-shadow:0 2px 10px rgba(var(--accent-rgb),.35);}' +
    '.plan-pill-paid:hover{color:#fff;filter:brightness(1.08);}';
  document.head.appendChild(st);
}

// The person's own time zone, so emails and alerts show THEIR local time (server/src/auth.js POST /api/me/tz).
// Once a day per browser, or as soon as it changes (travel).
function reportTimeZone() {
  let tz = '';
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { return; }
  const key = 'herae_tz_sent', mark = `${tz}|${new Date().toDateString()}`;
  try { if (!tz || localStorage.getItem(key) === mark) return; } catch (e) { /* no storage: send anyway */ }
  apiRequest('/api/me/tz', { method: 'POST', body: JSON.stringify({ tz }) })
    .then(() => { try { localStorage.setItem(key, mark); } catch (e) { /* fine */ } })
    .catch(() => { /* next page load tries again */ });
}

async function injectSubscriptionNav() {
  if (typeof getAuth === 'function' && !getAuth()) return; // signed-in only
  ensureSubStyles();
  const page = location.pathname.replace(/^.*\//, '');
  reportTimeZone();
  let s = null;
  try { s = await apiRequest('/api/subscription/status'); } catch (e) { /* leave null */ }

  const nav = document.querySelector('.nav-links');
  if (nav && !nav.querySelector('[data-herae-sub-nav]')) {
    const link = (href, label) => {
      const a = document.createElement('a');
      a.href = href; a.textContent = label;
      a.className = 'nav-link' + (page === href ? ' nav-link-active' : '');
      a.setAttribute('data-herae-sub-nav', '1');
      return a;
    };
    // "Upgrade" only when there IS something to upgrade to: free users, or an
    // OWN Plus plan (→ Together). Hidden for Together owners, and for anyone
    // already covered by someone else's Together.
    const canUpgrade = !s || !s.unlimited || s.source === 'comp' || (s.plan === 'plus' && s.source === 'own');
    if (canUpgrade) nav.appendChild(link('upgrade.html', 'Upgrade'));
    nav.appendChild(link('billing.html', 'Billing'));
  }

  // Current-plan pill, top-right of the nav, linking to billing.
  const right = document.querySelector('.topbar-right');
  if (s && right && !right.querySelector('[data-herae-plan]')) {
    const a = document.createElement('a');
    a.href = 'billing.html';
    a.setAttribute('data-herae-plan', '1');
    a.className = 'plan-pill' + (s.unlimited ? ' plan-pill-paid' : '');
    a.title = 'Your Herae plan';
    a.textContent = s.unlimited ? (s.plan === 'together' ? 'Together' : 'Plus') : 'Free plan';
    right.insertBefore(a, right.firstChild);
  }
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', injectSubscriptionNav);
else injectSubscriptionNav();

// Every page except index.html (landing) and login.html needs this —
// redirects to the login form if there's no stored session, and hands back
// the auth object otherwise so the caller doesn't have to call getAuth()
// separately. Stashes the current URL (path+query) first — review.html
// arrives with a ?session= the extension needs to land back on after
// login, not just dumped at the generic feed; see login.js's
// redirect-back handling.
// ── The extension signs you in AFTER this page has decided you are out ──
// The extension writes `moments_auth` into this origin's localStorage from its
// content script, and Chrome runs content scripts at document_idle — which is
// after this file has been evaluated and after requireAuth() has run. So a
// person who was signed into the extension, opening the site cold, was
// redirected to the login page a fraction of a second before the credentials
// they already had arrived. Reported as "the extension login doesn't log the
// website in", and it is a race the page usually wins.
//
// Fixed here rather than in the extension because the extension is already
// submitted for review, and because this is the side that is wrong: nothing
// obliges a page to conclude "logged out" in its first millisecond.
//
// Cost when no extension is installed: one ping and a short wait for a reply
// that never comes. It is not a fixed delay on every logged-out visit — the
// extension announces itself, and silence is answered quickly.
// 350 ms was "long enough for a content script that IS there" on an idle
// machine. At the end of a film it is not: the extension opens the review page
// while it is still wrapping up the night, the content script lands late, and
// the page concluded "logged out" first — measured 2026-10-02, the review
// bounced through login to the FEED on one side or the other in most test
// nights (docs/autonomous-ops/MOMENTS_FUN.md). That is every new couple's
// first review. A logged-out visitor now waits 1.5 s for the login page; a
// couple gets their night.
const EXT_PROBE_MS = 1500;   // for the extension's content script to answer
const EXT_AUTH_WAIT_MS = 5000; // …and then for it to finish writing the token

function whenExtensionMaybeSignsIn(onAuth, onGiveUp, { probeMs = EXT_PROBE_MS, waitMs = EXT_AUTH_WAIT_MS } = {}) {
  let settled = false;
  let sawExtension = false;
  const finish = (fn) => { if (settled) return; settled = true; window.removeEventListener('message', onMsg); fn(); };

  const onMsg = (e) => {
    if (e.source !== window || !e.data) return;
    // Either the extension answering our ping, or its unsolicited hello.
    if (e.data.__heraeExtension === true) sawExtension = true;
  };
  window.addEventListener('message', onMsg);
  // The content script answers this if it is listening; if the page got here
  // first, its own announcement arrives shortly and sets the same flag.
  try { window.postMessage({ __heraePing: true }, location.origin); } catch (e) { /* origin oddity */ }

  const started = Date.now();
  const tick = () => {
    if (settled) return;
    if (getAuth()) return finish(onAuth);
    const waited = Date.now() - started;
    // No sign of an extension by the probe deadline: this is an ordinary
    // logged-out visitor and must not be made to wait for one.
    if (!sawExtension && waited >= probeMs) return finish(onGiveUp);
    if (waited >= waitMs) return finish(onGiveUp);
    setTimeout(tick, 50);
  };
  tick();
}

function requireAuth() {
  const auth = getAuth();
  if (auth) return auth;
  // A review page with ?session= was opened BY the extension, at the busiest
  // moment it has (wrapping up a night, putting clips together). It is there;
  // it is just slow. Give it real time before calling this person logged out.
  const openedByExtension = /\/review(\.html)?$/.test(location.pathname) && /[?&]session=/.test(location.search);
  whenExtensionMaybeSignsIn(
    // It arrived. Reload rather than continue: every page reads auth once, at
    // the top, and half of them have already given up by now.
    () => window.location.reload(),
    () => {
      sessionStorage.setItem('moments_return_to', location.pathname + location.search + location.hash);
      window.location.href = /\/movie(\.html)?\?.*\bdo=|\/meet(\.html)?\b/.test(location.pathname + location.search) ? '/signup.html' : '/login.html';   // a public page's button (film page): they're new here, not "Welcome back"
    },
    openedByExtension ? { probeMs: 8000, waitMs: 12000 } : undefined,
  );
  return null;
}

function logout() {
  clearAuth();
  window.location.href = '/index.html';
}

// ── In-tab navigation breadcrumb ─────────────────────────────────────
// A Back button needs to know "did I arrive here from another page of this
// site, or was I opened cold?" — document.referrer is the obvious answer
// and is useless here: the server sends `Referrer-Policy: no-referrer`
// (helmet's default, see server/src/index.js), so it is ALWAYS empty on
// every page of this site. Rather than weaken that header, each page
// records the page being left, per-tab, and the next one reads it.
//
// Lives in api.js because it's the one script every page loads (as a plain
// classic script, before anything else), so the breadcrumb is dropped no
// matter which page you're leaving. Read via cameFromThisSite() below —
// see src/lib/util.js's initBackLinks.
const NAV_PREV_KEY = 'herae_prev_page';
let navCameFrom = null;
try {
  const prev = sessionStorage.getItem(NAV_PREV_KEY);
  // Same URL means a reload, not an arrival from somewhere else.
  navCameFrom = prev && prev !== location.href ? prev : null;
} catch (e) { /* sessionStorage unavailable — Back just uses its href */ }
window.addEventListener('pagehide', () => {
  try { sessionStorage.setItem(NAV_PREV_KEY, location.href); } catch (e) {}
});

// True when this tab has a page of this site behind it to go back to.
function cameFromThisSite() {
  return !!navCameFrom && history.length > 1;
}

// Long enough that a slow connection still loads a night's memories, short
// enough that nobody sits in front of a spinner wondering.
const REQUEST_TIMEOUT_MS = 20_000;

// ── A shaky line (founder 12-25: "everything works on shitty connections, changing connections, connection drops") ──
/** Resolves when the browser says it is back online, or after `most` ms. */
function lineBack(most) {
  if (navigator.onLine !== false) return Promise.resolve();
  lineBack.note();   // something is waiting for it: say so, even where the browser sent no event
  return new Promise((r) => { const end = () => { removeEventListener('online', end); clearTimeout(t); r(); }, t = setTimeout(end, most); addEventListener('online', end); });
}
// One quiet line while offline, never on a night's page; the pictures that didn't come load again once it's back.
(function offlineNote() {
  let bar = null, t = 0; const gone = () => { clearTimeout(t); if (bar) bar.remove(); bar = null; };
  const soon = lineBack.note = () => { clearTimeout(t); t = setTimeout(show, 1500); };   // a blip between wifi and mobile says nothing
  const show = () => { if (bar || navigator.onLine !== false || !document.body || /\/room/.test(location.pathname)) return;
    bar = document.createElement('div'); bar.id = 'heraeOffline'; bar.setAttribute('role', 'status'); bar.textContent = 'You’re offline. This carries on when you’re back.';
    bar.style.cssText = 'position:fixed;z-index:9999;left:50%;top:calc(10px + env(safe-area-inset-top));transform:translateX(-50%);max-width:calc(100vw - 32px);box-sizing:border-box;padding:10px 18px;border-radius:999px;background:#1a1020;color:#fff;font:600 14px/1.35 Inter,system-ui,sans-serif;text-align:center;box-shadow:0 8px 28px rgba(20,10,30,.28);pointer-events:none';
    document.body.append(bar); };
  addEventListener('offline', soon);
  addEventListener('online', () => { gone(); for (const i of document.images) if (i.complete && !i.naturalWidth && /^(https?:|\/)/.test(i.getAttribute('src') || '')) i.src = i.src; });
  if (navigator.onLine === false) soon();
})();

// A private image (e.g. a buddy photo) needs the sign-in header, which an <img src> can't send: fetch it and hand back
// an in-memory URL. Resolves null when the viewer isn't allowed (404) or anything fails.
async function apiImage(path) {
  const auth = getAuth(); if (!auth?.token) return null;
  const base = (auth.serverUrl || getSavedServerUrl()).replace(/\/+$/, '');
  try { const r = await fetch(`${base}${path}`, { headers: { Authorization: `Bearer ${auth.token}` } }); return r.ok ? URL.createObjectURL(await r.blob()) : null; }
  catch (e) { return null; }
}

// At the free limit a start can't go anywhere, so they go to the plans (upgrade.html sends Russia on to the ruble page).
async function sendBlockedToPlans() {
  const s = await apiRequest('/api/subscription/status').catch(() => null);
  if (!s || s.canStartSession !== false || s.inNight) return false;
  location.href = '/upgrade.html';
  return true;
}

// ── This browser's id (the duplicate-account rule, server/src/devices.js) ──
// Random and first-party: a .herae.app cookie (so herae.app and app.herae.app share it, and it outlives cleared site
// storage) plus localStorage. Sent with sign-ups, sign-ins and signed-in calls; used only to stop free-plan resets.
let deviceIdCache = '';
function deviceId() {
  if (deviceIdCache) return deviceIdCache;
  const ok = (v) => /^[A-Za-z0-9_-]{8,64}$/.test(v || '');
  let id = (document.cookie.match(/(?:^|; )herae_dv=([^;]+)/) || [])[1] || '';
  if (!ok(id)) { try { id = localStorage.getItem('herae_device') || ''; } catch (e) { id = ''; } }
  if (!ok(id)) { const a = new Uint8Array(12); crypto.getRandomValues(a); id = 'd' + Array.from(a, (b) => b.toString(16).padStart(2, '0')).join(''); }
  try { localStorage.setItem('herae_device', id); } catch (e) { /* storage blocked: the cookie alone */ }
  const site = /(^|\.)herae\.app$/.test(location.hostname) ? '; domain=.herae.app; secure' : '';
  document.cookie = `herae_dv=${id}; path=/; max-age=${400 * 86400}; samesite=lax${site}`;
  return (deviceIdCache = 'w:' + id);
}

// The computer, not the browser (server devices.js 'h:'): the same in every Chrome profile, incognito window and Chromium
// browser on one machine. Hardware traits only. Kept identical in offscreen.js and moments-site/api.js.
async function hardwareId() {
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    const dbg = gl && gl.getExtension('WEBGL_debug_renderer_info');
    const parts = [dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : '', `${screen.width}x${screen.height}x${window.devicePixelRatio}`,
      navigator.hardwareConcurrency, navigator.deviceMemory, navigator.platform, Intl.DateTimeFormat().resolvedOptions().timeZone];
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(parts.join('|')));
    return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
  } catch (e) { return ''; }
}
let hwHash = '';
// Never from a phone (12-22): two people with the same model share it, and a new couple would inherit strangers' used-up hours.
hardwareId().then((h) => { if (!/Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)) hwHash = h; });
const deviceIds = () => [deviceId(), hwHash && 'h:' + hwHash].filter(Boolean);

// ── Back means back to the same post, at the same height (founder 12-25: "going back means going back to that exact point or post or reel, everywhere") ──
// Browsers keep a left page whole when they can; when they can't (low memory, the app, an open connection) it loads again: a feed in a new order, from the top.
// So every page writes down, as it is left, the lists it was showing and what stood where; coming Back to it replays those lists and puts that spot back on screen.
const heraeStay = (() => {
  const LIST = /^\/api\/(?!me\b|notif|chat|conversations|subscription|sessions|presence|analytics|admin|contacts|finder\/tonight|profile\/watch\/connect-state)/, MAX = 1.8e6;
  const NAME = ['data-post-id', 'data-moment-id', 'data-session-id', 'data-slug', 'data-id'], CARD = NAME.map((n) => `[${n}]`).join();
  const key = () => 'herae_stay_' + ((window.navigation && navigation.currentEntry && navigation.currentEntry.key) || location.pathname + location.search);
  const seen = []; let size = 0, replay = null, done = false;
  const note = (path, data) => { if (!LIST.test(path)) return; const s = JSON.stringify(data); if (size + s.length > MAX) return; size += s.length; seen.push([path, s]); };
  try {
    const nav = performance.getEntriesByType('navigation')[0];
    if (nav && nav.type === 'back_forward') { const was = JSON.parse(sessionStorage.getItem(key()) || 'null'); if (was && Date.now() - was.at < 30 * 60e3) replay = was; }
  } catch (e) { /* storage blocked: a plain load */ }
  addEventListener('pagehide', () => {
    try {
      let at = null; for (const e of document.querySelectorAll(CARD)) { const r = e.getBoundingClientRect(); if (r.height > 60 && r.bottom > 90 && r.top < innerHeight) { const n = NAME.find((x) => e.hasAttribute(x)); at = { q: `[${n}="${CSS.escape(e.getAttribute(n))}"]`, top: Math.round(r.top) }; break; } }
      const put = () => sessionStorage.setItem(key(), JSON.stringify({ at: Date.now(), y: Math.round(scrollY), spot: at, res: seen }));
      try { put(); } catch (e) { Object.keys(sessionStorage).filter((k) => k.startsWith('herae_stay_')).forEach((k) => sessionStorage.removeItem(k)); put(); }   // full: only this page's place
    } catch (e) { /* no place kept: Back starts at the top, as before */ }
  });
  if (replay && replay.y > 40) {
    try { history.scrollRestoration = 'manual'; } catch (e) { /* old browser */ }
    const stop = () => { done = true; }; ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach((t) => addEventListener(t, stop, { once: true, passive: true }));
    const t0 = Date.now(); let still = 0;
    const tick = () => {
      if (done || Date.now() - t0 > 9000 || still > 12) return;
      const e = replay.spot && document.querySelector(replay.spot.q), end = document.documentElement.scrollHeight - innerHeight;
      if (e && e.getBoundingClientRect().height > 60) { const off = Math.round(e.getBoundingClientRect().top - replay.spot.top); if (Math.abs(off) > 3) { scrollBy({ top: off, behavior: 'instant' }); still = 0; } else still += 1; }
      else if (end > 0) { scrollTo({ top: Math.min(end, replay.y), behavior: 'instant' }); if (!replay.spot && end >= replay.y) still += 1; }   // the list isn't that long yet: its end brings the next page
      setTimeout(tick, 90);
    };
    addEventListener('DOMContentLoaded', tick); if (document.readyState !== 'loading') tick();
  }
  // the feed was tuned: Back must not bring the old one
  window.heraeForget = (re) => { for (let i = seen.length - 1; i >= 0; i--) if (re.test(seen[i][0])) size -= seen.splice(i, 1)[0][1].length; if (replay) replay.res = replay.res.filter((r) => !re.test(r[0])); };
  return { note, take(path) { if (!replay) return null; const i = replay.res.findIndex((r) => r[0] === path); return i < 0 ? null : JSON.parse(replay.res.splice(i, 1)[0][1]); } };
})();

async function apiRequest(path, options = {}) {
  const reading = !options.method || options.method === 'GET', kept = reading && heraeStay.take(path); if (kept) { heraeStay.note(path, kept); return kept; }   // Back to this page: the same lists
  const auth = getAuth();
  // signed out (a public page): a post's comments are read from the public, read-only list (founder 12-17)
  if (!auth?.token && (!options.method || options.method === 'GET') && /^\/api\/posts\/\d+\/comments(\/\d+\/replies)?(\?|$)/.test(path)) path = path.replace('/api/posts/', '/api/public/posts/');
  const base = (auth?.serverUrl || getSavedServerUrl()).replace(/\/+$/, '');
  const headers = { 'Content-Type': 'application/json', 'X-Herae-Device': deviceIds().join(','), ...(options.headers || {}) };
  if (auth?.token) headers.Authorization = `Bearer ${auth.token}`;
  let resp;
  // ── A request that never answers is not an error anybody sees ─────
  // fetch() rejects when a connection FAILS. It waits indefinitely when one
  // is accepted and then goes quiet — a server mid-restart, a tunnel that
  // dropped, a laptop that slept — and every page here awaits it before
  // rendering anything. The symptom is a spinner that never stops, with no
  // error, no retry and nothing in the console.
  //
  // A deadline turns that into the failure the code already handles. Generous
  // on purpose: this is a stall guard, not a performance budget, and a slow
  // connection must still be able to load a night's memories.
  // Reading is asked again by itself, up to three times, and waits for the line when there is none. A change waits for
  // the line BEFORE it goes, and is never sent twice: nobody can tell a lost answer from a lost request.
  const { __retried, ...init } = options; // __retried is ours (see the 401 branch), not a fetch option
  for (let go = 0; ; go++) {
    await lineBack(reading ? 60_000 : 20_000);
    const timer = new AbortController(), deadline = setTimeout(() => timer.abort(), REQUEST_TIMEOUT_MS); let slow = false; resp = null;
    try { resp = await fetch(`${base}${path}`, { ...init, headers, signal: timer.signal }); } catch (e) { slow = !!e && e.name === 'AbortError'; } finally { clearTimeout(deadline); }
    if (resp && !(reading && [502, 503, 504].includes(resp.status))) break;
    if (reading && go < (slow ? 1 : 3)) { await new Promise((r) => setTimeout(r, [400, 1500, 4000][go])); continue; }
    if (resp) break;
    throw new Error(navigator.onLine === false ? 'You’re offline. Try again when you’re back.' : slow ? 'That’s taking too long. Try again in a moment.' : 'That didn’t go through. Check your connection and try again.');
  }
  const data = await resp.json().catch(() => ({}));
  if (resp.status === 401) {
    // ── Only a REJECTED session ends the session (2026-10-01) ─────────
    // Right after signing up in the extension, the new account lands here and
    // this page's first requests can leave before content.js has handed over
    // the session — so they carry no token and come back 401. Treating that as
    // "logged out" called clearAuth(), whose broadcast signs the EXTENSION out
    // too: a brand-new account was logged out of everything two seconds after
    // creating it, in 3 of 4 local runs. Now:
    //   - no token on the request, or the token was replaced since: wait
    //     briefly for the session to arrive and retry once with it;
    //   - still nothing: go to the landing page WITHOUT broadcasting a logout
    //     (there was no session here to end);
    //   - the current token itself was rejected: that is a real expiry.
    const sent = auth?.token || null;
    if (!options.__retried) {
      for (let i = 0; i < 10 && (!getAuth()?.token || getAuth()?.token === sent) && !sent; i++) await new Promise((r) => setTimeout(r, 200));
      const now = getAuth()?.token || null;
      if (now && now !== sent) return apiRequest(path, { ...options, __retried: true });
    }
    if (sent && getAuth()?.token === sent) clearAuth(true);
    // a public page someone is reading signed out (the film page, 12-17): nothing to expire, they stay where they are
    if (!sent && window.heraePublic) throw new Error('Sign in to do that.');
    window.location.href = '/index.html';
    throw new Error('Session expired — please log in again.');
  }
  if (!resp.ok) throw Object.assign(new Error(data.error || 'Something went wrong.'), { status: resp.status, code: data.code });
  if (reading) heraeStay.note(path, data);
  return data;
}

async function login(serverUrl, username, password) {
  const base = serverUrl.replace(/\/+$/, '');
  let resp;
  try {
    resp = await fetch(`${base}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password, devices: deviceIds() }),
    });
  } catch (e) {
    throw new Error('That didn’t go through. Check your connection and try again.');
  }
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(data.error || 'Login failed.');
  setAuth({ token: data.token, username: data.username, serverUrl: base });
  return data;
}

// ── Where a visitor came from ─────────────────────────────────────────
// The first utm_source, or failing that the first outside site that sent
// someone here, remembered until they sign up so the account can say which
// channel produced it. Nothing identifying: a label and a hostname.
const FIRST_TOUCH_KEY = 'herae_first_touch';
(function noteFirstTouch() {
  try {
    if (localStorage.getItem(FIRST_TOUCH_KEY)) return;
    const utm = new URLSearchParams(location.search).get('utm_source');
    const camp = new URLSearchParams(location.search).get('utm_campaign');
    const refParam = new URLSearchParams(location.search).get('ref'); // ?ref=producthunt and other launch sites' links
    let tag = utm ? 'utm:' + utm + (camp ? '.' + camp : '') : refParam ? 'ref:' + refParam : '';
    // Instagram's and TikTok's in-app browsers usually send no referrer, so name the app from its user agent.
    if (!tag) { const ua = navigator.userAgent; if (/Instagram/i.test(ua)) tag = 'app:instagram'; else if (/BytedanceWebview|musical_ly|TikTok/i.test(ua)) tag = 'app:tiktok'; else if (/FBAN|FBAV/i.test(ua)) tag = 'app:facebook'; }
    if (!tag && document.referrer) {
      const host = new URL(document.referrer).hostname.replace(/^www\./, '');
      if (host && !/(^|\.)herae\.app$/.test(host) && host !== location.hostname) tag = 'ref:' + host;
    }
    if (tag) { tag = tag.toLowerCase().replace(/[^a-z0-9_.:-]/g, '').slice(0, 60); localStorage.setItem(FIRST_TOUCH_KEY, tag); setFirstTouchCookie(tag); }
  } catch (e) { /* storage blocked, or an odd referrer */ }
})();
// The landing page lives on herae.app and the app on app.herae.app: localStorage doesn't cross, so the first touch is
// mirrored into a .herae.app cookie (a label, nothing identifying) — the ad test (2026-10-06) needs ad vs organic to
// survive "tap the ad on the phone → install on the laptop → sign up inside the extension → land on the app".
function setFirstTouchCookie(tag) {
  if (!/(^|\.)herae\.app$/.test(location.hostname)) return;
  document.cookie = `herae_ft=${encodeURIComponent(tag)}; domain=.herae.app; path=/; max-age=${90 * 86400}; secure; samesite=lax`;
}
function firstTouchTag() {
  try { const l = localStorage.getItem(FIRST_TOUCH_KEY); if (l) return l; } catch (e) { /* blocked */ }
  const m = document.cookie.match(/(?:^|; )herae_ft=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : '';
}
function signupSourceTag() {
  return firstTouchTag() || 'site';
}
// Once per browser after sign-in: tell the server which channel first brought this person (event first_touch).
function reportFirstTouch() {
  try {
    if (!(getAuth() || {}).token || localStorage.getItem('herae_ft_reported')) return;
    localStorage.setItem('herae_ft_reported', '1');
    // device: was this person on a phone (where Herae can't be installed) or a computer? Site sign-ups that never reach
    // the extension are the funnel's biggest leak, and this is what tells "on a phone" from "didn't install" (10-17).
    trackEvent('first_touch', { tag: (firstTouchTag() || 'none').slice(0, 40), device: /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) ? 'phone' : 'computer', os: /Android/i.test(navigator.userAgent) ? 'android' : /iPhone|iPad|iPod/i.test(navigator.userAgent) ? 'ios' : 'other' });
  } catch (e) { /* best-effort */ }
}
setTimeout(reportFirstTouch, 1500);

// ── Invite links ──────────────────────────────────────────────────────
// A code parked by invite.html, redeemed the moment an account exists. Stored in
// localStorage rather than sessionStorage on purpose: signing up with Google
// bounces through accounts.google.com and back, and sessionStorage does not
// reliably survive that round trip — the invite would be silently lost exactly
// on the path most new users take.
//
// setAuth() calls redeemPendingInvite(), so EVERY way of arriving at a session —
// password login, signup, Google on either surface — connects the pair without
// each of those paths knowing invites exist.
const PENDING_INVITE_KEY = 'moments_pending_invite';

function savePendingInvite(code) {
  try { localStorage.setItem(PENDING_INVITE_KEY, String(code || '').toUpperCase()); } catch (e) { /* private mode */ }
}
function getPendingInvite() {
  try { return localStorage.getItem(PENDING_INVITE_KEY) || ''; } catch (e) { return ''; }
}
function clearPendingInvite() {
  try { localStorage.removeItem(PENDING_INVITE_KEY); } catch (e) { /* ignore */ }
}

// The in-flight redemption, so setAuth() can start it and the auth page can
// await that same request before it navigates. Without this the login pages
// would redirect out from under a fire-and-forget fetch and cancel it — the
// invite would appear to work and silently connect nobody.
let redeemInFlight = null;

// Cleared whatever the outcome: a code that's invalid, already used, or a
// self-invite must not be retried on every page load forever.
function redeemPendingInvite() {
  if (redeemInFlight) return redeemInFlight;
  const code = getPendingInvite();
  if (!code || !getAuth()) return Promise.resolve(null);
  clearPendingInvite();
  redeemInFlight = apiRequest('/api/invite/redeem', { method: 'POST', body: JSON.stringify({ code }) })
    // Never block someone from using the app over a bad invite.
    .catch(() => null)
    .finally(() => { redeemInFlight = null; });
  return redeemInFlight;
}

function getMyInvite() {
  return apiRequest('/api/me/invite');
}

// Trades a Google access token for a Herae session. Lands in exactly the same
// place as login() — same setAuth, so the same extension bridge fires and the
// rest of the site can't tell which way someone signed in.
//
// The server derives the email from Google directly and never trusts anything
// this function sends beyond the token itself, so there is no account identity
// to pass here.
// `username` is supplied only on the second call of a first-time signup: the
// server refuses to invent one, so a brand-new Google account comes back as
// { needsUsername: true } and the caller asks before calling again with the same
// token. Returns that response untouched rather than throwing, since needing a
// username is a step in the flow, not a failure.
// idToken: true when the token is the Android app's (its own Google sheet hands back an ID token, not an access token).
async function loginWithGoogle(accessToken, serverUrl, username, idToken) {
  const base = (serverUrl || getSavedServerUrl()).replace(/\/+$/, '');
  const body = { [idToken ? 'id_token' : 'access_token']: accessToken, source: signupSourceTag(), devices: deviceIds() };
  // The sign-up page's "who do you want to watch with?" answer — only recorded if this creates the account.
  try { const m = sessionStorage.getItem('herae_signup_mode'); if (m) body.mode = m; } catch (e) { /* storage blocked */ }
  if (username) body.username = username;
  let resp;
  try {
    resp = await fetch(`${base}/api/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch (e) {
    throw new Error('That didn’t go through. Check your connection and try again.');
  }
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    // A rejected username is recoverable — hand it back so the caller can show
    // the message against the field instead of blowing the whole flow away.
    if (data.needsUsername) return data;
    throw new Error(data.error || 'Google sign-in failed.');
  }
  if (data.needsUsername) return data;
  setAuth({ token: data.token, username: data.username, serverUrl: base });
  return data;
}

// The main feed — yours, contacts' 'contacts'-privacy posts, and anyone's
// 'public' posts. See moments.js's isMomentVisible for the exact rule.
// cursor is the nextCursor from a previous page (see moments.js's
// cursor-pagination) — omit for the first page.
function getFeed(cursor) {
  const qs = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
  return apiRequest(`/api/moments/feed${qs}`);
}

// "Only theirs" — every post you actually participated in, any privacy.
function getMine(cursor) {
  const qs = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
  return apiRequest(`/api/moments/mine${qs}`);
}

// Single-post detail view — for post.html.
function getMomentById(id) {
  return apiRequest(`/api/moments/${id}`);
}
function getReviewById(id) {
  return apiRequest(`/api/reviews/${id}`);
}

// One contact's posts — only the ones visible to you (moments.js enforces
// this server-side too; a non-contact gets a 403 here). Cursor-paginated the
// same way as the main feed (see /by/:username's paginateVisible); omit
// cursor for the first page.
function getPostsByUser(username, cursor, filter = '') {   // filter: a profile's query (media, with, from, to)
  const qs = [cursor ? `cursor=${encodeURIComponent(cursor)}` : '', filter].filter(Boolean).join('&').replace(/^/, '?').replace(/^\?$/, '');
  return apiRequest(`/api/moments/by/${encodeURIComponent(username)}${qs}`);
}

// `via` is only for analytics ('share' when the share sheet asked for it).
function setMomentPrivacy(momentId, privacy, via) {
  return apiRequest(`/api/moments/${momentId}/privacy`, {
    method: 'PATCH',
    body: JSON.stringify(via ? { privacy, via } : { privacy }),
  });
}

// "Send to my phone" (server/src/phone-share.js): a 24-hour link to a page
// that hands this moment to the phone's own share sheet (Instagram, TikTok…).
function phoneShareLink(momentId) {
  return apiRequest('/api/phone-share', { method: 'POST', body: JSON.stringify({ momentId }) });
}
function phoneShareEmail(momentId) {
  return apiRequest('/api/phone-share/email', { method: 'POST', body: JSON.stringify({ momentId }) });
}

// This account's referral code, fetched once per page. Shared moment links
// carry it (?r=CODE) so a couple who finds Herae through a shared moment is
// credited to the people who shared it (server/src/referral.js).
let referralCodePromise = null;
function myReferralCode() {
  if (!getAuth()) return Promise.resolve(null);
  if (!referralCodePromise) {
    referralCodePromise = apiRequest('/api/referral/me')
      .then((r) => (r && /^[0-9A-F]{7}$/.test(r.code) ? r.code : null))
      .catch(() => null);
  }
  return referralCodePromise;
}

// ── Editing & deletion ───────────────────────────────────────────────
// Each of these mirrors one server route (see server/src/moments.js); the
// server re-checks permission on every one of them, so a UI that only shows
// these controls where `canEdit` is true is a convenience, not the gate.
function updateMoment(momentId, description) {
  return apiRequest(`/api/moments/${momentId}`, { method: 'PATCH', body: JSON.stringify({ description }) });
}
function deleteMoment(momentId) {
  return apiRequest(`/api/moments/${momentId}`, { method: 'DELETE' });
}
function updateReview(reviewId, text, rating) {
  return apiRequest(`/api/reviews/${reviewId}`, { method: 'PATCH', body: JSON.stringify({ text, rating }) });
}
function deleteReview(reviewId) {
  return apiRequest(`/api/reviews/${reviewId}`, { method: 'DELETE' });
}
// One pair of routes for comments on moments AND reviews — post_comments is
// polymorphic, so a comment id alone is enough (see the commentsRouter).
function updateComment(commentId, text) {
  return apiRequest(`/api/comments/${commentId}`, { method: 'PATCH', body: JSON.stringify({ text }) });
}
function deleteComment(commentId) {
  return apiRequest(`/api/comments/${commentId}`, { method: 'DELETE' });
}

// ── Profiles & profile pictures ──────────────────────────────────────
// Any logged-in account can read any profile — that's what makes every
// username on the site clickable. What's actually IN it is still
// visibility-filtered server-side (see server/src/profiles.js).
function getUserProfile(username) {
  return apiRequest(`/api/users/${encodeURIComponent(username)}`);
}
// Username search for the search-results page — username + picture only,
// cursor-paged (see server/src/profiles.js).
function searchUsers(q, cursor) {
  const p = new URLSearchParams({ q });
  if (cursor) p.set('cursor', cursor);
  return apiRequest(`/api/users?${p}`);
}
// `imageDataUrl` is a base64 data URL — see src/lib/imageResize.js, which
// downscales the picked file in the browser first so what crosses the wire
// is tens of KB rather than a multi-megabyte phone photo.
function uploadAvatar(imageDataUrl) {
  return apiRequest('/api/me/avatar', { method: 'PUT', body: JSON.stringify({ image: imageDataUrl }) });
}
function cardPhotoAsAvatar() { return apiRequest('/api/photos/mine/face', { method: 'POST' }); }
function removeAvatar() {
  return apiRequest('/api/me/avatar', { method: 'DELETE' });
}

// Permanently deletes the logged-in account (see server/src/account.js's
// DELETE /api/me and the Account Deletion Policy). `payload` re-authenticates:
// { password } for a local account, or { confirmUsername } for a Google
// account. On success the caller clears auth and redirects.
function deleteAccount(payload) {
  return apiRequest('/api/me', { method: 'DELETE', body: JSON.stringify(payload || {}) });
}


// Ends every session on every device, this one included. Caller clears auth and redirects.
// Founder 11-02: "Message" on a friend (Friends page, their Herae page) opens the chat with them. The server opens one only
// for friends or matches, never across a block (server/src/chats.js).
async function openChatWith(username) {
  const c = await apiRequest(`/api/chats/with/${encodeURIComponent(username)}`, { method: 'POST' });
  window.location.href = `social.html#chats/${c.id}`;
}
function signOutEverywhere() {
  return apiRequest('/api/logout-everywhere', { method: 'POST', body: '{}' });
}

// ── Contact management ───────────────────────────────────────────────
// The same three endpoints the extension popup has always used — the site
// now just drives them too, so there's one contacts system, not two.
function requestContact(username) {
  return apiRequest('/api/contacts/requests', { method: 'POST', body: JSON.stringify({ username }) });
}
function acceptContactRequest(id) {
  return apiRequest(`/api/contacts/${id}/accept`, { method: 'POST' });
}
// Declines an incoming request, cancels an outgoing one, or removes an
// accepted contact — all one "delete the relationship row" server-side.
function removeContact(id) {
  return apiRequest(`/api/contacts/${id}`, { method: 'DELETE' });
}

// What the two of you made together, counted but not yet touched. Asked
// BEFORE the contact row is deleted, because the relationship is what the
// server uses to work out whose history this is.
function getSharedHistory(id) {
  return apiRequest(`/api/contacts/${id}/shared`);
}

// The irreversible half, and deliberately a separate call from removing the
// contact: "delete our history but stay in touch" is a real thing to want,
// and a failure here must leave the contact list untouched.
//
// Nothing involving a third person is ever deleted — the server enforces
// that, not the caller. See contacts.js's protectedSessionIds.
function deleteSharedHistory(id) {
  return apiRequest(`/api/contacts/${id}/shared`, { method: 'DELETE' });
}

// `extra` may include { rating: 1-5, content: {title,url,thumbnailUrl},
// sessionTitle } — all optional, matching /api/moments/session/:id/review's
// body shape. sessionTitle names the SESSION (not the review) and is shared
// by everyone in it; '' clears it, omitting it leaves it untouched.
function postReview(clientSessionId, text, extra = {}) {
  return apiRequest(`/api/moments/session/${encodeURIComponent(clientSessionId)}/review`, {
    method: 'POST',
    body: JSON.stringify({ text, ...extra }),
  });
}

// Names a session without touching (or requiring) a review — see the PATCH
// route's comment. '' clears the title.
function setSessionTitle(clientSessionId, sessionTitle) {
  return apiRequest(`/api/moments/session/${encodeURIComponent(clientSessionId)}/title`, {
    method: 'PATCH',
    body: JSON.stringify({ sessionTitle }),
  });
}

// Everything about one session: participants, its moments (possibly none),
// and all reviews — the review page runs entirely off this.
// also: the same night's earlier session ids (review.html?also=), whose moments the review shows first.
function getSessionDetail(clientSessionId, also = '') {
  return apiRequest(`/api/moments/session/${encodeURIComponent(clientSessionId)}${also ? `?also=${encodeURIComponent(also)}` : ''}`);
}

// Sessions as first-class feed objects — see moments.js's
// GET /sessions/mine. Used by the redesigned feed to render one card per
// whole watch-session (participants, content, its moments as a carousel,
// its reviews/average rating) instead of one card per photo.
function getSessionsMine(cursor) {
  const qs = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
  return apiRequest(`/api/moments/sessions/mine${qs}`);
}

function toggleMomentLike(momentId) {
  return apiRequest(`/api/moments/${momentId}/like`, { method: 'POST' });
}
function commentOnMoment(momentId, text) {
  return apiRequest(`/api/moments/${momentId}/comments`, { method: 'POST', body: JSON.stringify({ text }) });
}
function toggleReviewLike(reviewId) {
  return apiRequest(`/api/reviews/${reviewId}/like`, { method: 'POST' });
}
function commentOnReview(reviewId, text) {
  return apiRequest(`/api/reviews/${reviewId}/comments`, { method: 'POST', body: JSON.stringify({ text }) });
}

// Reuses the extension's own contacts endpoint — same account, same
// contact list, nothing new to build server-side for this. `q` is an
// optional substring filter (used by the site's search box).
function getContacts(q) {
  const qs = q ? `?q=${encodeURIComponent(q)}` : '';
  return apiRequest(`/api/contacts${qs}`);
}

// Absolute media URL — the API returns a server-relative path (e.g.
// /media/moments/xyz.jpg or /media/avatars/abc.jpg); every consumer needs it
// joined with whichever server this browser is actually logged into.
function mediaUrl(relativeUrl) {
  if (!relativeUrl) return '';
  // Idempotent: an already-absolute URL is returned untouched. Callers pass
  // whichever they happen to hold — a raw API path, or a URL some earlier
  // render already joined (e.g. the media viewer re-reads a tile's src) —
  // and blindly concatenating produced "http://host<space>http://host/…",
  // which silently 404s and shows a broken image.
  if (/^(https?:|data:|blob:)/i.test(relativeUrl)) return relativeUrl;
  const auth = getAuth();
  const base = (auth?.serverUrl || getSavedServerUrl()).replace(/\/+$/, '');
  return `${base}${relativeUrl}`;
}

// momentImageUrl is what every existing caller (media tiles, carousels, the
// movie page) already imports — kept as the same name delegating to
// mediaUrl above rather than renamed, since a moment image and an avatar
// need the identical join and there's no reason for two copies of it.
function momentImageUrl(relativeUrl) {
  return mediaUrl(relativeUrl);
}

// The shareable Herae URL for a single post — post.html opens any moment by
// id. Absolute (origin-based) so it survives being pasted into WhatsApp,
// Telegram, a Facebook share, etc. A moment set to 'public' is viewable by
// anyone with the link; a private/contacts one still opens here but the
// server enforces who may actually see it (used by the Share flow).
function momentPublicUrl(id, ref) {
  const origin = location.protocol.startsWith('http')
    ? location.origin
    : ((getAuth()?.serverUrl || getSavedServerUrl()).replace(/\/+$/, ''));
  // /post/<id>, not /post.html?id=<id>: the server route at that path injects
  // this moment's real Open Graph tags before the HTML is sent, so a link
  // pasted into WhatsApp or Discord previews as the memory itself rather than
  // as a generic Herae card. The old query-string form still works and is
  // still given real tags — every link already shared stays valid.
  return `${origin}/post/${encodeURIComponent(id)}${ref ? `?r=${ref}` : ''}`;
}

// ── Relationship Memory Engine ───────────────────────────────────────
// Everything the Memories section on a contact profile renders — stats,
// milestones, the month/year matrix, available story types, Important Dates —
// aggregated server-side for the (me, :username) pair. See
// server/src/relationships.js. All of these require an accepted contact
// (the server 403s otherwise); the site only calls them on such profiles.
function getRelationshipSummary(username) {
  return apiRequest(`/api/relationships/${encodeURIComponent(username)}/summary`);
}

// Important Dates — the shared relationship calendar. `payload` is
// { title, emoji, date: 'YYYY-MM-DD', description?, cover? } where cover is an
// optional base64 image data URL (downscaled client-side first, like avatars).
function listImportantDates(username) {
  return apiRequest(`/api/relationships/${encodeURIComponent(username)}/dates`);
}
function createImportantDate(username, payload) {
  return apiRequest(`/api/relationships/${encodeURIComponent(username)}/dates`, { method: 'POST', body: JSON.stringify(payload) });
}
function updateImportantDate(username, id, payload) {
  return apiRequest(`/api/relationships/${encodeURIComponent(username)}/dates/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
}
function deleteImportantDate(username, id) {
  return apiRequest(`/api/relationships/${encodeURIComponent(username)}/dates/${id}`, { method: 'DELETE' });
}

// A Memory Story's cached manifest. getStory returns { story: null } when one
// hasn't been generated yet (or is stale — the caller compares contentVersion).
// saveStory upserts the manifest the client just built; uploadStoryVideo is the
// optional rendered .mp4, sent only when a story is shared/downloaded.
function getStory(username, type, key) {
  return apiRequest(`/api/relationships/${encodeURIComponent(username)}/stories/${encodeURIComponent(type)}/${encodeURIComponent(key)}`);
}
function saveStory(username, type, key, payload) {
  return apiRequest(`/api/relationships/${encodeURIComponent(username)}/stories/${encodeURIComponent(type)}/${encodeURIComponent(key)}`, { method: 'PUT', body: JSON.stringify(payload) });
}
function uploadStoryVideo(username, type, key, videoDataUrl) {
  return apiRequest(`/api/relationships/${encodeURIComponent(username)}/stories/${encodeURIComponent(type)}/${encodeURIComponent(key)}/video`, { method: 'POST', body: JSON.stringify({ video: videoDataUrl }) });
}

// ── Shared Watchlist ─────────────────────────────────────────────────
// The relationship's shared "what should we watch next" list. Each entry points
// at a `recommendations` title, so the movie data is the same one the
// recommendations surfaces use. Every mutation returns the FULL updated list,
// so the caller re-renders from one authoritative response instead of patching
// local state and hoping it matches the server.
function getWatchlist(username) {
  return apiRequest(`/api/relationships/${encodeURIComponent(username)}/watchlist`);
}
function addToWatchlist(username, recommendationId) {
  return apiRequest(`/api/relationships/${encodeURIComponent(username)}/watchlist`, {
    method: 'POST', body: JSON.stringify({ recommendationId }),
  });
}
// `patch` is any subset of { watched, rating (1-5 or null), comment }.
function updateWatchlistItem(username, itemId, patch) {
  return apiRequest(`/api/relationships/${encodeURIComponent(username)}/watchlist/${itemId}`, {
    method: 'PATCH', body: JSON.stringify(patch),
  });
}
function removeFromWatchlist(username, itemId) {
  return apiRequest(`/api/relationships/${encodeURIComponent(username)}/watchlist/${itemId}`, { method: 'DELETE' });
}
// Files a watch night under a watchlist entry (and marks it watched), so the
// entry can show the rating everyone actually gave it that night.
function attachSessionToWatchlistItem(username, itemId, clientSessionId) {
  return apiRequest(`/api/relationships/${encodeURIComponent(username)}/watchlist/${itemId}/session`, {
    method: 'POST', body: JSON.stringify({ clientSessionId }),
  });
}
function detachSessionFromWatchlist(username, clientSessionId) {
  return apiRequest(`/api/relationships/${encodeURIComponent(username)}/watchlist/session/${encodeURIComponent(clientSessionId)}`, { method: 'DELETE' });
}

// `ids` is the full list in its new order — see the reorder route's comment.
function reorderWatchlist(username, ids) {
  return apiRequest(`/api/relationships/${encodeURIComponent(username)}/watchlist/reorder`, {
    method: 'POST', body: JSON.stringify({ ids }),
  });
}

// ── Recommendations (admin.html + any future public "recommended" surface) ─
// Read routes work for any logged-in account; the /admin/ ones 403 for a
// non-admin JWT (see server/src/recommendations.js) — admin.js is the only
// caller of those today.
// `q` is an optional title search — the SAME movie database and paging, used by
// the watchlist's "add a movie" overlay so there's one movie index, not two.
// Ordered by what the viewer actually likes unless `q` is set, in which case it's
// a plain title search. `withUser` blends that contact's taste in too — used when
// picking for a shared watchlist, which is a decision about the pair.
// `filters` is the object components/movieFilters.js produces — any of
// { providers, genres, yearMin, yearMax, ratingMin }. They narrow both the
// taste-ranked list and a title search, so the same call covers either.
function getRecommendations(cursor, q, withUser, filters) {
  const p = new URLSearchParams();
  if (cursor) p.set('cursor', cursor);
  if (q) p.set('q', q);
  if (withUser) p.set('with', withUser);
  for (const [k, v] of Object.entries(filters || {})) if (v) p.set(k, v);
  const qs = p.toString();
  return apiRequest(`/api/recommendations${qs ? `?${qs}` : ''}`);
}
function getFeaturedRecommendation() {
  return apiRequest('/api/recommendations/featured');
}
function getRecommendationById(id) {
  return apiRequest(`/api/recommendations/${id}`);
}

// The full analytics rollup for the admin dashboard (analytics.html). 403s for
// a non-admin token (server/src/account.js gates it on is_admin).
function getAnalyticsLive() {
  return apiRequest('/api/admin/analytics/live');
}

function getAnalytics() {
  return apiRequest('/api/admin/analytics');
}

// One page of the admin people table. Paged rather than "everyone": production
// is past 7,600 accounts, so the dashboard asks for 50 and appends as the
// admin scrolls. `q` matches username or email server-side.
function getAnalyticsUsers({ limit = 50, offset = 0, q = '' } = {}) {
  const qs = new URLSearchParams({ limit: String(limit), offset: String(offset) });
  if (q) qs.set('q', q);
  return apiRequest(`/api/admin/analytics/users?${qs}`);
}

// Reports a client-only event (a share hand-off, a recap render) to the
// first-party analytics log. Fire-and-forget: analytics must never affect the
// action it measures, so this swallows every error and returns nothing.
// `keepalive` lets an event sent as the page goes away (pagehide) still arrive.
function trackEvent(name, props = {}, { keepalive = false } = {}) {
  // signed out: the server answers 401 and apiRequest's expiry path then sent the visitor to the home page mid-task
  // (12-13: /android steps bounced people to index.html); events need an account anyway
  if (!getAuth()?.token) return;
  try {
    apiRequest('/api/analytics/event', {
      method: 'POST',
      body: JSON.stringify({ name, props }),
      ...(keepalive ? { keepalive: true } : {}),
    }).catch(() => {});
  } catch (e) { /* never throws into the caller */ }
}

// ── Web push (server/src/web-push.js, sw.js) ────────────────────────────
// For people who use Herae on the website with no extension (founder 10-27): likes, matches and new people reach this
// device without depending on email. webPushState() → 'on' | 'off' (possible, not on) | 'blocked' (they said no in the
// browser) | 'unsupported' (no push here, e.g. iPhone Safari outside a home-screen app, or push not configured).
async function webPushState() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported';
  let key = null; try { key = sessionStorage.getItem('herae_push_key'); } catch (e) { /* storage blocked */ }
  // The key never changes within a visit: fetched once, so the bars don't wait on the network on every page (11-02).
  if (key === null) {
    try { key = (await apiRequest('/api/push/key')).key || ''; } catch (e) { return 'unsupported'; }
    try { sessionStorage.setItem('herae_push_key', key); } catch (e) { /* storage blocked */ }
  }
  if (!key) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  const reg = await navigator.serviceWorker.getRegistration('/');
  const sub = reg && await reg.pushManager.getSubscription();
  return sub && Notification.permission === 'granted' ? 'on' : 'off';
}
// Asks the browser (it shows its own prompt), subscribes, and tells the server. true when on.
async function enableWebPush() {
  try {
    const { key } = await apiRequest('/api/push/key');
    if (!key) return false;
    const answer = await Notification.requestPermission();
    // 'default' = closed the box, or Chrome showed only its quiet bell: the box can still come back, unlike 'denied'.
    if (answer !== 'granted') { trackEvent('web_push', { action: answer === 'denied' ? 'declined' : 'dismissed' }); return false; }
    const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    await navigator.serviceWorker.ready;
    const raw = atob(key.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (key.length % 4)) % 4));
    const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(raw, (c) => c.charCodeAt(0)) });
    await apiRequest('/api/push/subscribe', { method: 'POST', body: JSON.stringify(sub.toJSON()) });
    trackEvent('web_push', { action: 'on' });
    return true;
  } catch (e) { trackEvent('web_push', { action: 'error' }); return false; }
}

// { q, sort, cursor, limit } — all optional. `cursor` is a row offset; the
// response carries { recommendations, total, offset, pageSize, sort, nextCursor }.
function getAdminRecommendations({ q = '', sort = '', cursor = 0, limit = 0 } = {}) {
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (sort) params.set('sort', sort);
  if (cursor) params.set('cursor', String(cursor));
  if (limit) params.set('limit', String(limit));
  const qs = params.toString();
  return apiRequest('/api/admin/recommendations' + (qs ? `?${qs}` : ''));
}
function createRecommendation(payload) {
  return apiRequest('/api/admin/recommendations', { method: 'POST', body: JSON.stringify(payload) });
}
function updateRecommendation(id, payload) {
  return apiRequest(`/api/admin/recommendations/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
}
function deleteRecommendation(id) {
  return apiRequest(`/api/admin/recommendations/${id}`, { method: 'DELETE' });
}
// `startIndex` is the offset of the page being reordered, so dragging on page 5
// doesn't renumber its rows over the top of page 1's.
function reorderRecommendations(ids, startIndex = 0) {
  return apiRequest('/api/admin/recommendations/reorder', { method: 'POST', body: JSON.stringify({ ids, startIndex }) });
}
// artwork: any subset of { poster, backdrop, gallery: [...] }, each a
// base64 data URL — see admin.js's resizeImageFile for how a <input
// type=file> pick becomes one of these before it gets here.
function uploadRecommendationArtwork(id, artwork) {
  return apiRequest(`/api/admin/recommendations/${id}/artwork`, { method: 'POST', body: JSON.stringify(artwork) });
}

// ── A referral waiting to be claimed ─────────────────────────────────
// ref.html (/r/<code>) remembers the code; most people then install the
// extension and create their account THERE, so the claim happens on whichever
// site page first sees them signed in. Cleared once the server has answered
// for good (claimed, or refused for a reason that won't change).
const REFERRAL_KEY = 'herae_ref';
function pendingReferral() {
  try {
    const v = JSON.parse(localStorage.getItem(REFERRAL_KEY) || 'null');
    return v && /^[0-9A-F]{7}$/.test(v.code) && Date.now() - v.at < 30 * 864e5 ? v : null;
  } catch (e) { return null; }
}
async function claimPendingReferral() {
  const ref = pendingReferral();
  const auth = getAuth();
  if (!ref || !auth || !auth.token) return null;
  const base = (auth.serverUrl || getSavedServerUrl()).replace(/\/+$/, '');
  try {
    const r = await fetch(`${base}/api/referral/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth.token}` },
      body: JSON.stringify({ code: ref.code }),
    });
    const data = await r.json().catch(() => ({}));
    if (r.ok || (r.status >= 400 && r.status < 500 && r.status !== 401 && r.status !== 429)) {
      try { localStorage.removeItem(REFERRAL_KEY); } catch (e) { /* storage blocked */ }
    }
    return { status: r.status, ...data };
  } catch (e) { return null; }
}
if (pendingReferral() && getAuth()) claimPendingReferral();

// ── Posts (COMMUNITY-PLAN): text, photos or a short video, maybe about a film; public / friends / only me ──
function uploadPostMedia(media) {
  return apiRequest('/api/posts/media', { method: 'POST', body: JSON.stringify(media) });
}
function dropPostMedia(id) {
  return apiRequest(`/api/posts/media/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
function createPost(post) {
  return apiRequest('/api/posts', { method: 'POST', body: JSON.stringify(post) });
}
function getPostFeed(cursor) {
  return apiRequest(`/api/posts/feed${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`);
}
function getUserPosts(username, cursor, filter = '') {
  const qs = [cursor ? `cursor=${encodeURIComponent(cursor)}` : '', filter].filter(Boolean).join('&');
  return apiRequest(`/api/posts/by/${encodeURIComponent(username)}${qs ? `?${qs}` : ''}`);
}
function getPost(id) {
  return apiRequest(`/api/posts/${encodeURIComponent(id)}`);
}
function updatePost(id, changes) {
  return apiRequest(`/api/posts/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(changes) });
}
// A film's reviews and posts: catalogue films by id, any other film by its title. First page carries { summary }.
function getFilmPosts(film, cursor, limit, kind) {
  const c = [cursor != null ? `cursor=${encodeURIComponent(cursor)}` : '', limit ? `limit=${Number(limit)}` : '', kind === 'reviews' || kind === 'posts' ? `kind=${kind}` : ''].filter(Boolean).join('&');
  return film && film.id ? apiRequest(`/api/posts/film/${encodeURIComponent(film.id)}${c ? `?${c}` : ''}`)
    : apiRequest(`/api/posts/film?title=${encodeURIComponent((film && film.title) || '')}${c ? `&${c}` : ''}`);
}
function getTopCreators() {
  return apiRequest('/api/posts/top-creators');
}
// A session review's own privacy: 'private' (just the people who were there), 'friends', 'public'.
function setReviewVisibility(reviewId, visibility, film) {
  return apiRequest(`/api/reviews/${encodeURIComponent(reviewId)}/visibility`, { method: 'PATCH', body: JSON.stringify({ visibility, film }) });
}
function deletePost(id) {
  return apiRequest(`/api/posts/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
function togglePostLike(id) {
  return apiRequest(`/api/posts/${encodeURIComponent(id)}/like`, { method: 'POST' });
}
function commentOnPost(id, text, parentId) {   // parentId: a reply to that comment
  return apiRequest(`/api/posts/${encodeURIComponent(id)}/comments`, { method: 'POST', body: JSON.stringify({ text, ...(parentId ? { parentId } : {}) }) });
}
function reportContent(report) {
  return apiRequest('/api/safety/reports', { method: 'POST', body: JSON.stringify(report) });
}
function saveWatchProfile(changes) {
  return apiRequest('/api/profile/watch', { method: 'PUT', body: JSON.stringify(changes) });
}

// founder 12-17: "only one video will ever play at a time", everywhere on the site. Whichever starts last plays; every other video stops,
// and one still on its way to start is told not to (a clip warming up silently ahead — loading its first frame, then waiting — doesn't count)
document.addEventListener('playing', function (e) {
  var v = e.target, warming = function (x) { return x._warm && !x._warmDone; };
  if (!v || (v.tagName !== 'VIDEO' && v.tagName !== 'HERAE-EMBED') || warming(v)) return;
  // a late "playing" from a video Herae just stopped is not a start (12-17: it paused the reel or slide actually on screen)
  if (v.tagName === 'HERAE-EMBED' && v._want !== 'play') return;
  // one starting where it can't be watched — mostly off screen, or under Reels — is the one that stops (12-17: a post below started and
  // stopped the one being watched)
  var r = v.getBoundingClientRect(), seen = Math.min(r.bottom, innerHeight) - Math.max(r.top, 0);
  if ((document.querySelector('.rl') && !v.closest('.rl')) || (r.height > 0 && seen < r.height * 0.5)) { v.pause(); return; }
  document.querySelectorAll('video, herae-embed').forEach(function (o) {
    if (o !== v && !warming(o) && (o.tagName === 'HERAE-EMBED' ? o._want === 'play' || !o.paused : !o.paused)) o.pause();
  });
}, true);

// founder 12-17: "no clip should have YouTube's grey thumbnail". A Short's tall picture (oardefault) doesn't exist for every video, and
// YouTube answers with its small grey placeholder (120 wide): the standard picture then, and if even that's missing the picture goes
// (the card's own background shows, never grey)
(function () {
  var next = { oardefault: 'hqdefault', maxresdefault: 'hqdefault', hqdefault: 'mqdefault' };
  var fix = function (e) {
    var i = e.target; if (!i || i.tagName !== 'IMG') return;
    if (!/^https:\/\/i\.ytimg\.com\/vi\//.test(i.currentSrc || i.src)) {   // any other picture that won't load: the card's own colour, never the browser's torn corner (founder 12-25)
      if (e.type === 'error') { i.style.visibility = 'hidden'; i.dataset.gone = 1; } else if (i.dataset.gone) { i.style.visibility = ''; delete i.dataset.gone; }
      return;
    }
    if (e.type === 'load' && i.naturalWidth > 120) return;
    var m = (i.currentSrc || i.src).match(/\/(oardefault|maxresdefault|hqdefault|mqdefault)\.jpg/);
    if (m && next[m[1]]) i.src = i.src.replace(m[1] + '.jpg', next[m[1]] + '.jpg'); else i.style.visibility = 'hidden';
  };
  document.addEventListener('load', fix, true); document.addEventListener('error', fix, true);
})();

// /signup.html?next=… and /login.html?next=… (links from public pages: a film page's "Meet people who love it", a post's "Like"): after
// signing up or in, back to that page — only a page of this site, never another address (founder 12-17: "the funnel should be perfect")
(function () {
  if (!/\/(signup|login)(\.html)?$/.test(location.pathname)) return;
  var n = new URLSearchParams(location.search).get('next'); if (!n) return;
  n = n.replace(/^\/+/, '');
  if (/^[a-z0-9-]+\.html(?:[?#][^\s<>"]*)?$/i.test(n)) { try { sessionStorage.setItem('moments_return_to', '/' + n); } catch (e) { /* private mode */ } }
})();

// Just signed up from a film, a post or a reel: their profile starts with it (signup.html left the note). Once, on the first signed-in page.
(function () {
  try { var n = localStorage.getItem('herae_seed'); if (!n || !getAuth() || /\/(signup|login)(\.html)?$/.test(location.pathname)) return; localStorage.removeItem('herae_seed');
    window.heraeSeeded = apiRequest('/api/profile/watch/seed', { method: 'POST', body: n }).catch(function () { /* the profile stays empty, as before */ }); } catch (e) { /* storage blocked */ }
})();
