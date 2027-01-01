// app-nav.js — the ONE navigation for every signed-in page (founder 2026-10-22: "make sure the navbar is perfect
// throughout the app and consistent"). Desktop: brand · Home · Watch buddies · Friends · Parties · search · account menu.
// Phones: a slim top bar + a bottom tab bar (Home · Discover · Chats · Friends · Me) with unread badges.
// Pages keep their old header in the DOM (their scripts still bind to its buttons) but it is hidden.
// Classic global script, loaded after api.js; does nothing for signed-out visitors.
(function () {
  // 11-12: pages open like app screens. Chrome prefetches a same-site page the moment a finger/mouse goes down on its link
  // (speculation rules, "moderate" = on pointerdown/hover), so the tap lands on a page that's already loaded. Same-origin
  // .html pages only; never sign-out, API or external links.
  try {
    if (HTMLScriptElement.supports && HTMLScriptElement.supports('speculationrules') && !document.querySelector('script[type=speculationrules]')) {
      const sr = document.createElement('script'); sr.type = 'speculationrules';
      sr.textContent = JSON.stringify({ prefetch: [{ where: { and: [{ href_matches: '/*.html*' }, { not: { href_matches: '/*logout*' } }, { not: { selector_matches: '[target=_blank], [download]' } }] }, eagerness: 'moderate' }] });
      document.head.append(sr);
    }
  } catch (e) { /* older browsers: plain navigation */ }
  // 11-12 (founder: "make sure the back buttons on android work like an app"): Back closes the top sheet/menu/dialog
  // instead of leaving the page. heraeBackClose(close) registers an overlay's close and returns done(), which the overlay
  // calls however it closes; lockScroll() in src/lib/scrollLock.js does both for every scroll-locking overlay.
  // Each open overlay owns one history entry; a close by any other means pops it, so history stays clean.
  // Defined before the sign-in check: shared post pages have overlays too.
  if (!window.heraeBackClose) {
    // Every entry is pushed as the overlay opens (inside the tap, so Chrome never marks it skippable) and none from popstate.
    const open = []; let entries = history.state && history.state.heraeOverlay && /^#reel-\d/.test(location.hash) ? 1 : 0, skip = 0;   // loaded again on a reel's own entry (Back from its film): the reel that opens takes that entry
    const reconcile = () => { const extra = entries - open.length; if (extra > 0) { entries -= extra; skip += 1; history.go(-extra); } };
    addEventListener('popstate', () => {
      if (skip) { skip -= 1; return; }   // our own go() from a close by other means
      if (!entries) return;              // not ours (e.g. social.html's #hash routes)
      entries -= 1;
      const close = open.pop(); if (close) close();
    });
    window.heraeBackClose = (close) => {
      open.push(close);
      if (entries < open.length) { history.pushState({ heraeOverlay: 1 }, ''); entries += 1; }   // else reuse the entry of a sheet that closed this same tick
      return function done() {
        const i = open.indexOf(close); if (i < 0) return;   // Back closed it already, or a double close
        open.splice(i, 1);
        queueMicrotask(reconcile);   // after this tick, so "close this, open that" hands the entry over
      };
    };
    // A navigation while one of our entries is current (a link out of an open sheet, or a page change right after a close)
    // REPLACES that entry instead of stacking after it: Back from the next page lands here, never on a dead entry.
    try {
      navigation.addEventListener('navigate', (e) => {
        if (!entries || e.navigationType !== 'push' || !e.cancelable || e.formData || e.downloadRequest) return;
        if (!e.destination.sameDocument && /^#reel-\d/.test(location.hash)) return;   // from a reel to its film: Back is that same reel (founder 12-25)
        if (e.destination.sameDocument && entries <= open.length) return;   // a #hash change inside an open sheet
        e.preventDefault(); entries -= 1;
        const left = open.splice(entries);   // sheets left open lose their entry; close them once we're gone (bfcache)
        if (left.length) addEventListener('pagehide', () => left.reverse().forEach((c) => c()), { once: true });
        location.replace(e.destination.url);
      });
    } catch (e) { /* no Navigation API: a link out of an open sheet leaves one extra Back step */ }
  }
  // Theme (founder 11-02): Light / Dark / Auto from Account settings (localStorage 'herae_theme', default Light since the 11-11 warm redesign; Auto follows the
  // device). Runs first, before the auth check, so the page paints in the right theme; theme.css reads data-theme.
  const applyTheme = () => {
    let pref = 'light';
    try { pref = localStorage.getItem('herae_theme') || 'light'; } catch (e) { /* storage blocked: Light */ }
    const light = pref === 'light' || (pref !== 'dark' && window.matchMedia && matchMedia('(prefers-color-scheme: light)').matches);
    document.documentElement.dataset.theme = light ? 'light' : 'dark';
  };
  applyTheme();
  window.heraeApplyTheme = applyTheme;
  try { matchMedia('(prefers-color-scheme: light)').addEventListener('change', applyTheme); } catch (e) { /* old browser: fixed until reload */ }
  if (typeof getAuth !== 'function' || !getAuth()) return;
  // Just signed up from a page, meeting people (founder 12-17: action first): once what they tapped is done and in view, a small card asks
  // for the profile and brings them back here after. Once; ✕ ends it.
  try { if (sessionStorage.getItem('herae_profile_after') && !/watch-profile\.html$/.test(location.pathname)) {
    sessionStorage.removeItem('herae_profile_after');
    setTimeout(() => {
      const q = new URLSearchParams(location.search); ['do', 'r', 'in', 'joined', 'party'].forEach((k) => q.delete(k));   // the action is done; g= is the group's page
      const here = (location.pathname.replace(/^\//, '') || 'memories.html') + (q.toString() ? `?${q}` : '');
      const el = document.createElement('div'); el.className = 'nudge-pop is-profile'; el.setAttribute('role', 'status');
      el.innerHTML = '<span class="nudge-pop-text"><b>You’re in.</b> Finish your profile so people who love the same films can find you.</span>'
        + '<a class="btn btn-primary nudge-pop-go" href="social.html#discover">See who</a>'
        + '<button type="button" class="nudge-pop-x" aria-label="Not now">✕</button>';
      el.querySelector('.nudge-pop-x').onclick = () => { el.classList.remove('is-in'); setTimeout(() => el.remove(), 250); };
      document.body.appendChild(el); requestAnimationFrame(() => el.classList.add('is-in'));
    }, 3500);
  } } catch (e) { /* storage blocked */ }
  const me = getAuth().username;
  try {
    const page = location.pathname.replace(/^\/|\.html$/g, '') || 'index';
    const key = `herae_visit_${page}`; const day = new Date().toISOString().slice(0, 10);
    if (localStorage.getItem(key) !== day && typeof trackEvent === 'function') {
      localStorage.setItem(key, day);
      const q = new URLSearchParams(location.search); // emails tag links with utm_ (11-09: 72 sends read as 0 clicks)
      trackEvent('site_visit', { page, from: q.get('from') || q.get('utm_source') || '', mail: q.get('utm_medium') || '' });
    }
  } catch (e) { /* storage blocked: unmeasured, never broken */ }
  const I = {   // 24×24 stroke icons
    home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    newpeople: '<circle cx="10" cy="8" r="3.5"/><path d="M3.5 20c.8-3.6 3.4-5.5 6.5-5.5 1.4 0 2.7.4 3.8 1.1"/><path d="M18.5 13v7M15 16.5h7"/>',
    discover: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
    chats: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.9A8 8 0 1 1 21 12z"/>',
    friends: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.7c1.9.7 3.1 2.4 3.5 5.3"/>',
    parties: '<rect x="3" y="5" width="18" height="13" rx="2"/><path d="M8 21h8M10 9.5l4.5 2.5-4.5 2.5z"/>',
    me: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    reels: '<rect x="3" y="3" width="18" height="18" rx="5"/><path d="M3 8.5h18M8.5 3l3 5.5M14.5 3l3 5.5"/><path d="M10 12v5.5l4.8-2.75z" fill="currentColor" stroke="none"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    heart: '<path d="M12 20s-7.5-4.6-9-9.4C2 7.3 4.3 4.5 7.4 4.5c1.9 0 3.5 1 4.6 2.6 1.1-1.6 2.7-2.6 4.6-2.6 3.1 0 5.4 2.8 4.4 6.1C19.5 15.4 12 20 12 20z"/>',
    bellOff: '<path d="M8.5 5.3A6 6 0 0 1 18 11v4M6 11v5l-1.5 2H17M10 20a2 2 0 0 0 4 0M3 3l18 18"/>',
    phone: '<rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
    sparkle: '<path d="M12 3.5c.6 3.9 2.6 5.9 6.5 6.5-3.9.6-5.9 2.6-6.5 6.5-.6-3.9-2.6-5.9-6.5-6.5 3.9-.6 5.9-2.6 6.5-6.5zM18.5 15.5c.3 1.6 1 2.3 2.5 2.5-1.5.2-2.2.9-2.5 2.5-.3-1.6-1-2.3-2.5-2.5 1.5-.2 2.2-.9 2.5-2.5z"/>',
    film: '<rect x="3.5" y="9" width="17" height="11.5" rx="2"/><path d="m3.5 9 1-4.2 15.8-1.8.4 3.8L4 9"/><path d="m8.6 4.4 2.2 3.4M14 3.8l2.2 3.4M10.5 12.5v5l4-2.5z"/>',
    eye: '<path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
    chat: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.9A8 8 0 1 1 21 12z"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.7c1.9.7 3.1 2.4 3.5 5.3"/>',
    userPlus: '<circle cx="10" cy="8" r="4"/><path d="M3 21c1-4 3.8-6 7-6 1.6 0 3 .4 4.2 1.2M19 14v6M16 17h6"/>',
    play: '<path d="M7 4.5v15l12.5-7.5z"/>',
    arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.8v.2"/>',
    lock: '<rect x="4.5" y="10.5" width="15" height="10" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>',
    star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
    tv: '<rect x="3" y="5" width="18" height="12.5" rx="2"/><path d="M8.5 21h7"/>',
    camera: '<path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2l1.5-2.5h6L16.5 7h2A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z"/><circle cx="12" cy="12.5" r="3.5"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    arrowLeft: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    chevronLeft: '<path d="m15 5-7 7 7 7"/>',
    chevronRight: '<path d="m9 5 7 7-7 7"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m3.5 6.5 8.5 6.5 8.5-6.5"/>',
    share: '<circle cx="18" cy="5.5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="18.5" r="2.5"/><path d="m8.2 10.8 7.6-4.1M8.2 13.2l7.6 4.1"/>',
    copy: '<rect x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path d="M15.5 8.5V6a2.5 2.5 0 0 0-2.5-2.5H6A2.5 2.5 0 0 0 3.5 6v7A2.5 2.5 0 0 0 6 15.5h2.5"/>',
    more: '<circle cx="5.5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="18.5" cy="12" r="1.2"/>',
    send: '<path d="M20.5 3.5 10 14M20.5 3.5 14 20.5l-4-6.5-6.5-4z"/>',
    edit: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
    trash: '<path d="M4 7h16M9.5 7V4.5h5V7M6 7l1 13h10l1-13M10 11v5.5M14 11v5.5"/>',
    link: '<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2"/>',
    globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.3 2.4 3.5 5.2 3.5 8.5s-1.2 6.1-3.5 8.5c-2.3-2.4-3.5-5.2-3.5-8.5s1.2-6.1 3.5-8.5z"/>',
    image: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="9.5" r="1.6"/><path d="m4 17 5-4.5 4 3.5 2.5-2 4.5 4"/>',
    at: '<circle cx="12" cy="12" r="4"/><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8"/>',
    flag: '<path d="M5 21V4.5M5 4.5h11l-2 4 2 4H5"/>',
    reply: '<path d="M9.5 7 4.5 12l5 5"/><path d="M5 12h9a5.5 5.5 0 0 1 5.5 5.5V19"/>',
    smile: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0M9 9.5v.5M15 9.5v.5"/>',
  };
  const svg = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[k]}</svg>`;
  // The same line icons for pages' inline scripts (social.html, notifications.html): window.hIcon('heart', 18).
  window.hIcon = (k, size = 20) => svg(k).replace('<svg ', `<svg class="ico" width="${size}" height="${size}" `);
  let page, hash;   // re-read on every check: social.html changes tab by hash without reloading
  const refresh = () => { page = location.pathname.replace(/^.*\//, '') || 'memories.html'; hash = location.hash.replace(/^#/, '').split('/')[0]; };
  refresh();
  const ownPage = () => new URLSearchParams(location.search).get('u') === ((window.getAuth && window.getAuth()) || {}).username;
  const at = (p, h) => page === p && (!h || hash === h || (h === 'discover' && !hash));
  const TOP = [['Home', 'memories.html', 'home', () => /^(memories|movie|post|review|session|search)\.html$/.test(page)],
    ['Find a film', 'find.html?from=menu', 'sparkle', () => page === 'find.html'],   // founder 12-24: a main feature
    ['New people', 'social.html#discover', 'newpeople', () => page === 'social.html' && hash !== 'friends'],   // founder 12-06: no doubt which is which
    ['My friends', 'contacts.html', 'friends', () => page === 'contacts.html' || at('social.html', 'friends') || (page === 'user.html' && !ownPage())],
    ['Groups', 'groups.html', 'users', () => page === 'groups.html']];   // Watch parties live under People
  const BOTTOM = [['Home', 'memories.html', 'home', TOP[0][3]], ['Find a film', 'find.html?from=menu', 'sparkle', () => page === 'find.html'], ['New people', 'social.html#discover', 'newpeople', () => at('social.html', 'discover') || at('social.html', 'matches') || at('social.html', 'parties')],
    ['Chats', 'social.html#chats', 'chats', () => at('social.html', 'chats')], ['My friends', 'contacts.html', 'friends', TOP[3][3]],
    ['Groups', 'groups.html', 'users', () => page === 'groups.html'],   // the dock on a computer; on a phone it's a tab on People and in the menu
    ['Pages', 'pages.html', 'star', () => page === 'pages.html'],
    ['Profile', 'watch-profile.html', 'me', () => /^(watch-profile|billing|upgrade|refer)\.html$/.test(page) || (page === 'user.html' && ownPage())]];

  const css = `
  /* the plan bar (founder 12-07: "make them look very good"): metallic gold for a paid plan, a soft blush with its hours and an
     Upgrade pill for free, a quiet lilac for a gift */
  /* left, small and quiet (founder 12-07: the text was "way too big" and centred — the font shorthand with "inherit" was invalid,
     so the page's own size showed); in line with the page's content on a wide screen */
  .an-plan { position: relative; display: flex; align-items: center; justify-content: flex-start; gap: 10px; min-height: 34px;
    padding: 5px max(16px, calc((100vw - 1120px) / 2)); background: linear-gradient(90deg, #FFF7FA, #FFE9F2 55%, #FFF3F8); color: #3B1D2C;
    border-bottom: 1px solid #F6D3E2; font-size: 12.5px; font-weight: 500; line-height: 1.3; letter-spacing: .15px; }
  .an-plan b { font-weight: 700; }
  .an-plan-txt { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
  .an-plan-meter { height: 4px; border-radius: 999px; background: rgba(214, 31, 105, .14); overflow: hidden; max-width: 240px; }
  .an-plan-meter > i { display: block; height: 100%; border-radius: inherit; background: #D61F69; }
  /* Plus (founder 12-07, twice: the gold bar "looks cheap"): quiet dark ink, gold only in the details — the name, the star, a hairline */
  .an-plan-star { flex: none; color: #E8C36A; font-size: 11px; line-height: 1; text-shadow: 0 0 10px rgba(232, 195, 106, .45); }
  .an-plan.is-paid { color: #D9CFC4; border-bottom: 1px solid rgba(212, 175, 55, .45); font-weight: 400;
    background: linear-gradient(90deg, #120E16, #1F1620 50%, #120E16); }
  .an-plan.is-paid b { font-weight: 700; letter-spacing: .3px; background: linear-gradient(100deg, #B8892B, #F3DC9B 45%, #D4A84B 70%, #F0D58C);
    -webkit-background-clip: text; background-clip: text; color: transparent; }
  .an-plan.is-gift { background: linear-gradient(90deg, #F8F5FF, #EFE8FF); color: #34245A; border-bottom-color: #E2D8FA; }
  [data-theme="dark"] .an-plan:not(.is-paid) { background: linear-gradient(90deg, #1B1620, #241A26); color: #F8FAFC; border-bottom-color: #33283A; }
  .an-plan-cta { flex: none; margin-left: auto; padding: 5px 14px; border-radius: 999px; background: #D61F69;   /* the plain button (founder 12-07: no orange gradients) */ color: #fff !important; text-decoration: none; font-weight: 700; font-size: 12.5px;
    box-shadow: 0 2px 8px rgba(214, 31, 105, .35); }
  body.has-app-nav > .topbar, body.has-app-nav > header.h-topbar, body.has-app-nav .topbar:not(.an-top) { display: none !important; }
  .an-top { position: sticky; top: 0; z-index: 50; display: flex; align-items: center; gap: 8px; height: 60px; padding: 0 max(16px, calc((100vw - 1120px) / 2));
    background: var(--nav-bg, rgba(11, 11, 15, .86)); backdrop-filter: saturate(1.4) blur(14px); -webkit-backdrop-filter: saturate(1.4) blur(14px); border-bottom: 1px solid var(--nav-line, rgba(255, 255, 255, .07));
    font-family: var(--font-sans, system-ui, sans-serif); }
  .an-brand { display: flex; align-items: center; margin-right: 16px; } .an-brand img { height: 26px; width: auto; display: block; }
  :root:not([data-theme="dark"]) .an-brand img { content: url("herae-logo.svg"); }   /* the dark-ink lock-up on light */
  .an-links { display: flex; gap: 2px; flex: 1; }
  .an-links a { display: inline-flex; align-items: center; gap: 8px; height: 40px; padding: 0 14px; border-radius: 10px; color: var(--nav-ink, #94A3B8); font-weight: 600; font-size: 14.5px; text-decoration: none; position: relative; }
  .an-links a svg { width: 18px; height: 18px; }
  .an-links a:hover { color: var(--nav-ink-on, #F8FAFC); background: var(--nav-hover, rgba(148, 163, 184, .1)); }
  .an-links a[aria-current="page"] { color: var(--nav-ink-on, #F8FAFC); background: var(--nav-active, rgba(var(--accent-rgb), .16)); }
  .an-right { display: flex; align-items: center; gap: 6px; margin-left: auto; }
  .an-icon { width: 40px; height: 40px; border-radius: 50%; display: grid; place-items: center; color: var(--nav-ink-on, #CBD5E1); background: none; border: 0; cursor: pointer; text-decoration: none; }
  .an-bell { position: relative; }   /* the bell's count sits on its corner */
  .an-icon:hover { background: var(--nav-hover, rgba(148, 163, 184, .12)); color: var(--nav-ink-on, #F8FAFC); } .an-icon svg { width: 20px; height: 20px; }
  .an-menu-btn { display: flex; align-items: center; gap: 7px; height: 38px; padding: 0 14px 0 11px; border-radius: 999px; border: 1px solid rgba(var(--fg-rgb, 255, 255, 255), .14); background: rgba(var(--fg-rgb, 255, 255, 255), .05); color: var(--nav-ink-on, #fff); font: 600 14px var(--font-sans, inherit); cursor: pointer; }
  .an-menu-btn svg { width: 20px; height: 20px; }
  .an-menu-btn:hover, .an-menu-btn[aria-expanded="true"] { background: rgba(var(--fg-rgb, 255, 255, 255), .1); }
  .an-menu-btn:focus-visible { outline: 2px solid var(--xa78bfa, #D61F69); outline-offset: 2px; }
  .an-menu-btn { width: 40px; height: 40px; min-height: 40px !important; padding: 0; justify-content: center; } .an-menu-btn span { display: none; }   /* icon only everywhere (founder 11-02); aria-label names it */
  .an-menu { position: absolute; right: max(16px, calc((100vw - 1120px) / 2)); top: 56px; min-width: 220px; padding: 6px; border-radius: 14px; background: var(--menu-bg, #111827); border: 1px solid var(--menu-line, #334155);
    box-shadow: 0 18px 48px rgba(12, 10, 14, .35); list-style: none; margin: 0; z-index: 60; }
  .an-menu .an-who { padding: 10px 12px 8px; color: var(--menu-ink-2, #94A3B8); font-size: 12.5px; border-bottom: 1px solid var(--menu-line, #1E293B); margin-bottom: 4px; } .an-menu .an-who b { display: block; color: var(--menu-ink, #F8FAFC); font-size: 14px; }
  .an-menu a, .an-menu button { display: block; box-sizing: border-box; width: 100%; text-align: left; padding: 10px 12px; border-radius: 9px; color: var(--menu-ink, #E2E8F0); font: 500 14px var(--font-sans, system-ui); text-decoration: none; background: none; border: 0; cursor: pointer; }
  .an-menu a:hover, .an-menu button:hover, .an-menu a:focus-visible, .an-menu button:focus-visible { background: var(--menu-hover, #1E293B); outline: none; }
  .an-badge { position: absolute; top: 4px; right: 4px; min-width: 17px; height: 17px; padding: 0 5px; border-radius: 9px; background: var(--xec4899, #D61F69); color: #fff; font: 700 11px/17px var(--font-sans, system-ui); text-align: center; }
  .an-bell .an-badge { top: 3px; right: 1px; min-width: 16px; height: 16px; padding: 0 4px; font: 600 10px/16px var(--font-sans, system-ui); box-shadow: 0 0 0 2px var(--page-bg, #0B0B0F); }
  .an-connect { position: relative; z-index: 45;   /* not sticky (10-28): stuck at the same top as the Discover tabs, it covered them on phones */ display: flex; align-items: center; gap: 12px; padding: 10px max(16px, calc((100vw - 1120px) / 2));
    background: linear-gradient(135deg, rgba(var(--accent-rgb), .95), rgba(124, 58, 237, .95) 55%, rgba(219, 39, 119, .95)); color: #fff; font: 500 14px/1.35 var(--font-sans, system-ui); }
  .an-connect span { flex: 1; }
  .an-connect a.an-connect-cta, .an-connect button.an-connect-cta { flex: none; padding: 8px 14px; border-radius: 999px; background: #fff; color: #B8185A; font-weight: 600; text-decoration: none; white-space: nowrap; }
  .an-connect-x { min-height: 36px !important; }
  .an-connect-x { flex: none; width: 32px; height: 32px; border-radius: 50%; border: 0; background: rgba(255, 255, 255, .16); color: #fff; cursor: pointer; display: grid; place-items: center; padding: 0; }
  /* The push / install bar (founder 11-02): refined red, sticky above the header; phones get icon + two lines + full-width actions. */
  .an-push { position: sticky; top: 0; z-index: 60; color: #fff; font-family: var(--font-sans, system-ui);
    background: #DC2648; box-shadow: none; border-bottom: 1px solid rgba(0, 0, 0, .12); }   /* founder 11-12: red = urgent */
  .an-push.is-droid { background: linear-gradient(90deg, #D61F69, #B4153A); }   /* founder 12-10: the Android app, in the brand colour */
  .an-push.is-on { background: linear-gradient(90deg, #16A34A, #15803D); box-shadow: none; }
  .an-push-in { display: flex; align-items: center; gap: 14px; padding: 10px max(16px, calc((100vw - 1120px) / 2)); }
  .an-push-ico { flex: none; width: 36px; height: 36px; border-radius: 50%; display: grid; place-items: center; background: rgba(255,255,255,.16); } .an-push-ico svg { width: 19px; height: 19px; }
  .an-push-txt { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
  .an-push-txt b { font-size: 15px; font-weight: 600; letter-spacing: -.01em; line-height: 1.25; }
  .an-push-txt span { font-size: 13px; line-height: 1.35; color: rgba(255,255,255,.86); }
  .an-push-acts { flex: none; display: flex; align-items: center; gap: 8px; }
  .an-push-btn { height: 38px; padding: 0 16px; border-radius: 999px; border: 0; font: 600 14px var(--font-sans, system-ui); cursor: pointer; white-space: nowrap; }
  .an-push-btn.is-primary { background: #fff; color: #B4153A; box-shadow: none; }
  .an-push-btn.is-ghost { background: transparent; color: #fff; box-shadow: inset 0 0 0 1px rgba(255,255,255,.6); }
  .an-push-btn.is-quiet { background: transparent; color: rgba(255,255,255,.88); font-weight: 600; padding: 0 8px; }
  .an-push-btn:disabled { opacity: .6; }
  .an-push-x { flex: none; width: 30px; height: 30px; border-radius: 50%; border: 0; background: rgba(255,255,255,.14); color: #fff; cursor: pointer; display: grid; place-items: center; padding: 0; } .an-push-x svg, .an-connect-x svg { width: 16px; height: 16px; }
  .an-top { top: var(--push-h, 0px); }
  @media (max-width: 760px) {
    .an-push-in { flex-wrap: wrap; gap: 10px 12px; padding: 12px 16px; }
    .an-push-txt { flex: 1 1 calc(100% - 52px); }
    .an-push-acts { flex: 1 1 100%; }
    .an-push-btn.is-primary { flex: 1; height: 42px; font-size: 15px; }
    .an-push-btn.is-ghost { flex: 1; height: 42px; }
  }
  .an-ios-tip { position: fixed; left: 50%; bottom: calc(18px + env(safe-area-inset-bottom)); transform: translateX(-50%); z-index: 90; max-width: 300px;
    padding: 14px 18px; border-radius: 16px; background: #fff; color: #111827; font: 700 15px/1.35 var(--font-sans, system-ui); text-align: center; box-shadow: 0 10px 30px rgba(0,0,0,.45); }
  .an-ios-tip::after { content: ''; position: absolute; left: 50%; bottom: -9px; margin-left: -9px; border: 9px solid transparent; border-bottom: 0; border-top-color: #fff; }
  /* The installed app's notifications popup: locks everything until it's on. */
  html.an-locked, html.an-locked body { overflow: hidden !important; }
  .an-lock { position: fixed; inset: 0; z-index: 200; display: grid; place-items: center; padding: 24px; background: rgba(12, 10, 14, .82);
    -webkit-backdrop-filter: blur(14px); backdrop-filter: blur(14px); font-family: var(--font-sans, system-ui); }
  .an-lock-card { width: 100%; max-width: 360px; padding: 32px 24px 24px; border-radius: 28px; text-align: center; color: #fff;
    background: var(--menu-bg, #17162E); color: var(--menu-ink, #E2E8F0); border: 1px solid var(--menu-line, rgba(255,255,255,.1)); box-shadow: 0 24px 60px rgba(0,0,0,.35); }
  .an-lock-ico { width: 76px; height: 76px; margin: 0 auto 18px; border-radius: 24px; display: grid; place-items: center; color: #fff;
    background: linear-gradient(135deg, #E0284A, #B4153A); box-shadow: none; border-radius: 50%; } .an-lock-ico svg { width: 34px; height: 34px; }
  .an-lock h2 { margin: 0 0 8px; font-size: 22px; font-weight: 600; letter-spacing: -.02em; }
  .an-lock p { margin: 0 0 22px; font-size: 15px; line-height: 1.5; color: var(--menu-ink-2, #A1A1AA); }
  .an-lock-btn { width: 100%; height: 52px; border: 0; border-radius: 999px; font: 600 16px var(--font-sans, system-ui); color: #fff; cursor: pointer;
    background: linear-gradient(90deg, #DC2648, #C21A42); box-shadow: none; }
  .an-lock-btn:disabled { opacity: .6; }
  .an-lock small { display: block; margin-top: 14px; font-size: 13px; line-height: 1.45; color: #94A3B8; }
  .an-lock small:empty { display: none; }
  .an-bottom { display: none; }
  .an-bottom a[data-key="sparkle"] svg { color: #fff !important; background: linear-gradient(130deg, #D61F69, #8E1450); border-radius: 9px; padding: 3px; box-sizing: content-box; margin: -3px 0; }   /* the one coloured tab */
  @media (max-width: 760px) { .an-bottom a[data-key="sparkle"], .an-bottom a[data-key="users"], .an-bottom a[data-key="star"] { display: none !important; } }   /* The film picker has its card on Home (founder 12-24); Groups and Pages: tabs on People and the menu on a phone */
  /* Desktop (founder 10-23): the same five destinations as the phone, as a floating dock — one way around the app on
     every screen, Chats and Me included (the top tabs only had Home / Watch buddies / Friends). */
  @media (min-width: 761px) {
    .an-links { display: none; }
    .an-bottom { display: flex; position: fixed; left: 50%; transform: translateX(-50%); bottom: 16px; z-index: 50; gap: 4px; padding: 6px;
      border-radius: 20px; background: var(--nav-bg, rgba(16, 16, 22, .92)); border: 1px solid var(--nav-line, rgba(255, 255, 255, .08)); box-shadow: 0 14px 36px -8px rgba(12, 10, 14, .45); backdrop-filter: saturate(1.4) blur(14px); -webkit-backdrop-filter: saturate(1.4) blur(14px); }
    body .an-bottom a { display: flex; flex-direction: column; align-items: center; gap: 3px; box-sizing: border-box; width: 80px; min-width: 0; min-height: 0; padding: 8px 0; margin: 0; border-radius: 12px;
      color: var(--nav-ink, #94A3B8); font: 600 12px var(--font-sans, system-ui); text-decoration: none; position: relative; }
    .an-bottom a:hover { color: var(--nav-ink-on, #F8FAFC); background: var(--nav-hover, rgba(148, 163, 184, .1)); }
    .an-bottom a svg { width: 22px; height: 22px; }
    .an-bottom a[aria-current="page"] { color: var(--nav-ink-on, #F8FAFC); background: none; } .an-bottom a[aria-current="page"] svg { color: var(--nav-icon-on, #A5B4FC); }
    .an-bottom a[aria-current="page"]::after { content: ''; position: absolute; left: 26%; right: 26%; bottom: 2px; height: 3px; border-radius: 3px; background: linear-gradient(90deg, var(--x6366f1, #D61F69), var(--xec4899, #D61F69)); }
    .an-bottom .an-badge { top: 4px; right: calc(50% - 22px); }
    body.has-app-nav { padding-bottom: 100px; }
    body.has-app-nav .wp-save { padding-bottom: 104px; }   /* above the dock, not under it, and nothing peeps out below it (12-25: Back, Next and Finish were behind it on every laptop) */
    body.has-app-nav.in-thread .an-bottom { display: none; } body.has-app-nav.in-thread { padding-bottom: 0; }
  }
  @media (max-width: 760px) {
    .an-links { display: none; } .an-top { height: 56px; } .an-connect { font-size: 13px; padding: 8px 12px; }   /* no top offset (10-30): left from the sticky days, it slid every banner 56 px down onto the tab row */
    .an-bottom { display: flex; position: fixed; left: 0; right: 0; bottom: 0; z-index: 50; height: calc(60px + env(safe-area-inset-bottom)); padding-bottom: env(safe-area-inset-bottom);
      background: var(--nav-bg, rgba(16, 16, 22, .94)); backdrop-filter: saturate(1.4) blur(14px); -webkit-backdrop-filter: saturate(1.4) blur(14px); border-top: 1px solid var(--nav-line, rgba(148, 163, 184, .16)); }
    .an-bottom a { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; color: var(--nav-ink, #94A3B8); font: 600 11px var(--font-sans, system-ui); text-decoration: none; position: relative; }
    .an-bottom a svg { width: 23px; height: 23px; }
    .an-bottom a[aria-current="page"] { color: var(--nav-ink-on, #F8FAFC); } .an-bottom a[aria-current="page"] svg { color: var(--nav-icon-on, #A5B4FC); }
    .an-bottom a[aria-current="page"]::after { content: ''; position: absolute; left: 30%; right: 30%; bottom: 5px; height: 3px; border-radius: 3px; background: linear-gradient(90deg, var(--x6366f1, #D61F69), var(--xec4899, #D61F69)); }
    .an-bottom .an-badge { top: 4px; right: calc(50% - 22px); }
    body.has-app-nav { padding-bottom: calc(64px + env(safe-area-inset-bottom)); }
    body.has-app-nav.in-thread .an-bottom { display: none; } body.has-app-nav.in-thread { padding-bottom: 0; }
    /* page action bars that stick to the bottom sit ON TOP of the tab bar, never under it */
    body.has-app-nav .wp-save { bottom: calc(60px + env(safe-area-inset-bottom)); }
  }`;

  // Herae's loading animation (founder 12-02: "a cool loading animation specific to the Herae brand" in place of "Loading…"):
  // the H beating inside a turning magenta ring — the app draws the same. Any element whose whole text is "Loading…" gets it;
  // the words stay for screen readers.
  const LOADER_CSS = `.h-loading { color: transparent !important; min-height: 88px; display: grid !important; place-items: center; }
  .h-loading::before { content: ""; grid-area: 1 / 1; width: 24px; height: 24px; background: url("herae-symbol.svg") center / contain no-repeat; animation: h-beat .62s ease-in-out infinite alternate; }
  .h-loading::after { content: ""; grid-area: 1 / 1; width: 54px; height: 54px; border-radius: 50%; border: 3px solid rgba(214, 31, 105, .14); border-top-color: #D61F69; border-right-color: #FF6FA8; animation: h-turn 1.1s linear infinite; }
  @keyframes h-beat { from { transform: scale(.88); } to { transform: scale(1.08); } }
  @keyframes h-turn { to { transform: rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) { .h-loading::before, .h-loading::after { animation: none; } }`;
  const isLoading = (t) => /^Loading(…|\.\.\.)$/.test(t.trim());
  const markLoading = (e) => {
    if (!e || e.nodeType !== 1) return;
    if (!e.children.length) { e.classList.toggle('h-loading', isLoading(e.textContent)); return; }
    for (const c of e.querySelectorAll('*')) if (!c.children.length && isLoading(c.textContent)) c.classList.add('h-loading');
  };
  function watchLoading() {
    const st = document.createElement('style'); st.textContent = LOADER_CSS; document.head.append(st);
    markLoading(document.body);
    new MutationObserver((ms) => { for (const m of ms) {
      if (m.type === 'characterData') markLoading(m.target.parentElement);
      else { if (m.target.classList && m.target.classList.contains('h-loading')) markLoading(m.target); m.addedNodes.forEach(markLoading); } }
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  function build() {
    if (document.querySelector('.an-top')) return;
    const style = document.createElement('style'); style.textContent = css; document.head.append(style);
    watchLoading();
    const top = document.createElement('header'); top.className = 'an-top'; top.setAttribute('role', 'banner');
    top.innerHTML = `<a class="an-brand" href="memories.html" aria-label="herae — home"><img src="herae-logo-on-dark.svg" alt="herae"></a>
      <nav class="an-links" aria-label="Main">${TOP.map(([t, h, i]) => `<a href="${h}" data-key="${i}">${svg(i)}<span>${t}</span></a>`).join('')}</nav>
      <div class="an-right"><a class="an-icon an-bell" href="notifications.html" aria-label="Notifications" data-key="bell">${svg('bell')}</a><a class="an-icon" href="search.html" aria-label="Search" data-search>${svg('search')}</a>
        <button class="an-menu-btn" type="button" aria-haspopup="menu" aria-expanded="false" aria-label="Menu">${svg('menu')}<span>Menu</span></button></div>`;
    const bottom = document.createElement('nav'); bottom.className = 'an-bottom'; bottom.setAttribute('aria-label', 'Main');
    bottom.innerHTML = BOTTOM.map(([t, h, i]) => `<a href="${h}" data-key="${i}">${svg(i)}<span>${t}</span></a>`).join('');
    document.body.prepend(top); document.body.append(bottom); document.body.classList.add('has-app-nav');
    planBar();
    // search: pages with their own search overlay keep it
    top.querySelector('[data-search]').onclick = (e) => { const own = document.getElementById('searchTrigger'); if (own) { e.preventDefault(); own.click(); } };
    // account menu
    const btn = top.querySelector('.an-menu-btn'); let menu = null, menuDone = null;
    const close = () => { if (menu) { menu.remove(); menu = null; btn.setAttribute('aria-expanded', 'false'); menuDone(); } };
    btn.onclick = () => {
      if (menu) return close();
      menu = document.createElement('ul'); menu.className = 'an-menu'; menu.setAttribute('role', 'menu');
      menu.innerHTML = `<li class="an-who" role="none"><b></b>Signed in</li>
        <li role="none"><a role="menuitem" href="memories.html?do=night"><b>Start a night</b></a></li>
        <li role="none"><a role="menuitem" href="user.html?u=${encodeURIComponent(me)}">Your page</a></li>
        <li role="none"><a role="menuitem" href="watch-profile.html">Watch profile &amp; privacy</a></li>
        <li role="none"><a role="menuitem" href="billing.html">Plan &amp; billing</a></li>
        <li role="none"><a role="menuitem" href="user.html?u=${encodeURIComponent(me)}&amp;settings=1">Account settings</a></li>
        <li role="none"><a role="menuitem" href="playlists.html">Playlists</a></li>
        <li role="none"><a role="menuitem" href="groups.html">Groups</a></li>
        <li role="none"><a role="menuitem" href="pages.html">Pages</a></li>
        <li role="none"><a role="menuitem" href="refer.html">Invite friends</a></li>
        <li role="none"><a role="menuitem" href="help.html">Help</a></li>
        <li role="none"><a role="menuitem" href="https://ig.me/m/heraeapp" target="_blank" rel="noopener">Message us on Instagram</a></li>
        <li role="none"><a role="menuitem" href="mailto:admin.herae@gmail.com">Email us<br><small>admin.herae@gmail.com</small></a></li>
        <li role="none"><button role="menuitem" type="button" data-logout>Log out</button></li>`;
      menu.querySelector('.an-who b').textContent = me;   // text, never markup
      menu.querySelector('[data-logout]').onclick = () => (typeof logout === 'function' ? logout() : (localStorage.removeItem('moments_auth'), location.href = 'index.html'));
      top.append(menu); btn.setAttribute('aria-expanded', 'true'); menu.querySelector('a').focus(); menuDone = window.heraeBackClose(close);
    };
    // btn.contains: a tap on the ☰ icon inside the button is still the button
    document.addEventListener('click', (e) => { if (menu && !menu.contains(e.target) && !btn.contains(e.target)) close(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && menu) { close(); btn.focus(); } });
    mark(); window.addEventListener('hashchange', () => { mark(); });
    badges(); setInterval(badges, 60000);
    pushLock();
    if (typeof webPushState === 'function') webPushState().catch(() => {});   // warms the push key alongside connect-state
    if (page !== 'review.html') connectBanner();   // right after a night: that page is about the night alone (founder 12-31)
  }
  // Founder 11-01 (emergency): people in matching weren't hearing about likes. 1 of 12 had push on; 5 had said no to the
  // browser's own box, which a cold prompt on profile save fired, and a "no" there is final. So: a red bar at the very top
  // of every app page, every visit, until this device can notify; ✕ hides it for this page view only. The browser's box
  // only ever opens from its button (a soft ask first, research 11-01). Blocked → the same button (founder 11-01: a button
  // that asks again, not long steps): it asks first, since Chrome lifts its own week-long block after repeated closes; only
  // a real "Block" can't be asked again by any site (Chrome 151 has no <permission> element), and then one line says where.
  // It turns itself on the moment they allow it (no reload). iPhone → Add to Home Screen (iOS push needs it). Never where the extension runs.
  const isIos = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  // iPhones are first asked to add Herae to the Home Screen ("Not now" = 7 days); opened from there it asks once for notifications.
  const isPhone = (isIos || /Android/.test(navigator.userAgent)) && !/HeraeAndroid\//.test(navigator.userAgent);   // the Herae Android app is an app already
  const inApp = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  // Android gets the Herae app and nothing else (founder 12-25): no website shortcut is offered (server: the manifest is not
  // installable there), and an old shortcut opens the app's page instead of the site.
  if (isPhone && !isIos && inApp && !/^\/(android|room)(\.html)?$/.test(location.pathname)) { location.replace('/android?utm_source=shortcut'); return; }
  const markInstalled = () => { try { localStorage.setItem('herae_app_installed', '1'); } catch (e) { /* storage blocked */ } };
  // On an iPhone's Home Screen it asks for notifications the moment it opens; Safari then never asks (the shortcut notifies).
  if (inApp) markInstalled();
  const appInstalled = () => { try { return localStorage.getItem('herae_app_installed') === '1'; } catch (e) { return false; } };
  // Safari has no install box: a bubble points at its Share button.
  function runInstall() {
    const tip = document.createElement('div'); tip.className = 'an-ios-tip'; tip.setAttribute('role', 'dialog');
    tip.textContent = 'Tap Share below, then “Add to Home Screen”.';
    tip.onclick = () => tip.remove(); document.body.append(tip); setTimeout(() => tip.remove(), 12000);
  }
  const installSaidNo = () => { try { return Date.now() - Number(localStorage.getItem('herae_install_no') || 0) < 7 * 864e5; } catch (e) { return false; } };
  const allowLine = () => (/Android/.test(navigator.userAgent) ? 'Tap ⋮ → Settings → Site settings → Notifications → Herae → Allow.'
    : 'Click the icon left of the address and set Notifications to Allow.');
  const unblockLine = () => `Your browser said no. ${allowLine()}`;
  // The bars (founder 11-02: persistent, fast, beautiful on phones): sticky at the very top, above the sticky header, which
  // (and Discover's tabs) move down by the bar's height (--push-h). Icon, a short title and line, one clear button.
  // The plan bar, as in the app (founder 12-01/12-03, 12-06 "don't mess this up again"): GOLD with the plan's star for a plan
  // someone pays for (their own, or their partner's Together); WHITE for a gift or a free month ("a gift"); WHITE with the
  // hours left and a pink Upgrade for the free plan. Not inside the Android app, which draws its own.
  async function planBar() {
    if (/HeraeAndroid\//.test(navigator.userAgent) || document.querySelector('.an-plan')) return;
    const st = await apiRequest('/api/subscription/status').catch(() => null);
    if (!st || !('unlimited' in st)) return;
    const paid = !!st.unlimited && ['own', 'partner', 'special'].includes(st.source);   // special: the founder's own Plus (12-07); a gift (comp) stays white
    const gift = !!st.unlimited && !paid; if (gift && st.quiet) return;   // nothing about plans before their first night (founder 12-26)
    const until = gift && st.compUntil ? new Date(st.compUntil).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '';
    const name = gift ? 'Unlimited nights' : st.plan === 'together' ? 'Herae Together' : st.plan === 'plus' ? 'Herae Plus' : 'Herae Unlimited';
    const fmt = (d) => (d % 1 === 0 ? String(d) : d.toFixed(1));
    const limit = st.hoursLimit > 0 ? st.hoursLimit : 6; const left = Math.max(0, Math.round((limit - (st.hoursUsed || 0)) * 10) / 10); const welcome = st.welcomeNightsLeft || 0;
    if (!st.unlimited && welcome && welcome === st.welcomeNightsTotal && !st.hoursUsed) return;   // no Upgrade before their first night (12-22)
    const rest = st.unlimited ? (gift ? `a gift${until ? ` until ${until}` : ''}` : st.source === 'partner' ? 'with your partner · unlimited nights' : 'unlimited nights')
      : st.inWelcomeNight && !welcome ? 'tonight is a welcome night' : welcome ? `${welcome} welcome night${welcome === 1 ? '' : 's'} left, then ${fmt(left)} h`
      : st.nightsLeft ? `${st.nightsLeft} movie night${st.nightsLeft === 1 ? '' : 's'} ready for you both`
      : st.atLimit ? `all ${fmt(limit)} h used this month` : `${fmt(left)} of ${fmt(limit)} h left this month`;
    const bar = document.createElement('div'); bar.className = `an-plan${paid ? ' is-paid' : st.unlimited ? ' is-gift' : ''}`; bar.setAttribute('role', 'status');
    if (paid) { const star = document.createElement('span'); star.className = 'an-plan-star'; star.setAttribute('aria-hidden', 'true'); star.textContent = '★'; bar.append(star); }
    const t = document.createElement('span'); t.className = 'an-plan-txt';
    const line = document.createElement('span'); const strong = document.createElement('b'); strong.textContent = st.unlimited ? name : 'Free';
    line.append(strong, ` · ${rest}`); t.append(line);
    if (!st.unlimited && !(st.inWelcomeNight && !welcome)) { const m = document.createElement('span'); m.className = 'an-plan-meter'; const f = document.createElement('i');
      f.style.width = `${Math.max(4, Math.min(100, Math.round(((st.hoursUsed || 0) / limit) * 100)))}%`; m.append(f); t.append(m); }
    bar.append(t);
    if (!st.unlimited && !/HeraePlay\b/.test(navigator.userAgent)) { const a = document.createElement('a'); a.className = 'an-plan-cta'; a.href = 'upgrade.html?from=planbar'; a.textContent = 'Upgrade'; bar.append(a); }
    const top = document.querySelector('.an-top'); if (top) top.before(bar);
    document.documentElement.style.setProperty('--plan-h', `${bar.offsetHeight}px`);   // pages sized to the screen (People's deck) leave room for it
  }
  const keepTop = (bar) => {
    const set = () => document.documentElement.style.setProperty('--push-h', `${bar.isConnected ? bar.offsetHeight : 0}px`);
    set(); if (window.ResizeObserver) new ResizeObserver(set).observe(bar);
    new MutationObserver(() => { if (!bar.isConnected) set(); }).observe(document.body, { childList: true });
  };
  const pushOn = () => window.dispatchEvent(new Event('herae:push-on'));   // Discover's button shows ✓ at once
  async function pushBanner(st, text) {
    if (!st || !(st.matching || isPhone) || typeof webPushState !== 'function') return;
    if (isPhone && !isIos) return androidBar();
    if (isPhone && inApp) return;   // the installed app asks with its own popup (pushLock)
    if (isPhone && !inApp && appInstalled()) return;   // the app asks there, not this browser
    // Phones can't run the extension: no 1.5 s wait for its answer there.
    const ext = isPhone ? false : await new Promise((resolve) => {
      const on = (e) => { if (e.source === window && e.data && e.data.__heraeExtension === true) { window.removeEventListener('message', on); resolve(e.data); } };
      window.addEventListener('message', on); window.postMessage({ __heraePing: true }, location.origin); setTimeout(() => resolve(false), 1500);
    });
    // The extension notifies on its devices, unless Chrome blocks its notifications (it says so from 2.7.52). Then the site's
    // own push takes over: Chrome's page shows that block as "Blocked by an extension" and won't let anyone change it there,
    // and with the extension silenced the two can't double an alert.
    const extOff = !!ext && ext.notify === 'denied';
    if (extOff && typeof trackEvent === 'function') trackEvent('web_push', { action: 'ext_off_shown' });
    const old = document.getElementById('pushBar'); if (old) old.remove();   // whatever comes next replaces it, or nothing does
    let state = ext && !extOff ? 'ext' : await webPushState().catch(() => 'unsupported');
    // Phone browser (founder 11-02): the install ask first; the notifications bar only once the install was turned down,
    // and then with both buttons (Install app, Turn on notifications).
    if (isPhone && !inApp) {   // the app is installed and signed in here (founder 12-06): it notifies; nothing to ask
      const app = await apiRequest('/api/push/app-installed').catch(() => null);
      if (app && app.installed) { try { localStorage.setItem('herae_installed', String(Date.now())); } catch (e) { /* fine */ } return; }
    }
    if (isPhone && !inApp && !installSaidNo()) state = 'install';
    else if (state === 'unsupported' && isIos && !inApp) return;   // said no to installing: an iPhone browser can't notify, email does
    if (state === 'ext' || state === 'on' || state === 'unsupported') return;
    if (document.getElementById('pushBar')) return;   // a second call raced this one
    const bar = document.createElement('div'); bar.className = 'an-push'; bar.id = 'pushBar'; bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', 'Notifications');
    bar.innerHTML = '<div class="an-push-in"><span class="an-push-ico" aria-hidden="true"></span><div class="an-push-txt"><b></b><span></span></div><div class="an-push-acts"></div></div>';
    const ico = bar.querySelector('.an-push-ico'), title = bar.querySelector('.an-push-txt b'), msg = bar.querySelector('.an-push-txt span'), acts = bar.querySelector('.an-push-acts');
    const say = (i, t, m) => { ico.innerHTML = svg(i); title.textContent = t; msg.textContent = m; };   // i = an icon key; title/message stay text only
    const button = (label, onclick, kind = '') => { const b = document.createElement('button'); b.type = 'button'; b.className = `an-push-btn ${kind}`; b.textContent = label; b.onclick = onclick; acts.append(b); return b; };
    const settle = (i, t, m) => { bar.classList.add('is-on'); acts.textContent = ''; say(i, t, m); setTimeout(() => bar.remove(), 3500); };
    const done = () => { pushOn(); settle('check', 'Notifications are on', 'You’ll hear about likes and messages on this device.'); };
    const waiting = Number(st.likedBy || 0);
    if (state === 'off') {
      if (text) say('bell', 'Get notified', text);
      else if (waiting) say('heart', waiting === 1 ? 'Someone likes you' : `${waiting} people like you`, 'Turn on notifications so you don’t miss them.');
      else say('bell', 'Get notified', 'Know the moment someone likes you or says hi.');
      const go = button('Turn on', async () => {
        go.disabled = true;
        if (await enableWebPush()) return done();
        go.disabled = false;
        if (Notification.permission === 'denied') return pushBanner(st, text);
        // Closed the box, or the browser showed only its quiet version of it. The old line said "tap the bell in the
        // address bar" to everyone — a phone has no such bell, and 52% of sign-ups are on one. mostafa… (11-26, android)
        // tapped Turn on four times, dismissed the box each time, was told to find the bell, and left.
        msg.textContent = `Your browser hid the question. Try again, or: ${allowLine()}`;
      }, 'is-primary');
    } else if (state === 'blocked') {
      say('bellOff', 'Notifications blocked', 'You’ll miss likes and messages.');
      const go = button('Turn on', async () => {
        go.disabled = true;
        if (await enableWebPush()) return done();
        go.disabled = false; msg.textContent = unblockLine();
      }, 'is-primary');
      // Allowed in the site settings while this page is open: subscribe then and there.
      navigator.permissions && navigator.permissions.query({ name: 'notifications' }).then((p) => {
        p.onchange = async () => { if (p.state === 'granted' && await enableWebPush()) { trackEvent('web_push', { action: 'unblocked' }); done(); } };
      }).catch(() => {});
    } else {   // iPhone: Safari's Share button
      const no = () => { try { localStorage.setItem('herae_install_no', String(Date.now())); } catch (e) { /* storage blocked */ }
        trackEvent('web_push', { action: 'install_no' }); pushBanner(st, text); };
      say('phone', 'Add Herae to your Home Screen', 'So your iPhone can tell you about messages and likes.');   // not "the app": the iPhone app isn't out yet
      button('Show me how', runInstall, 'is-primary');
      button('Not now', no, 'is-quiet');
    }
    // Desktop can tuck it away for this page; on phones, once the install was turned down, it stays (founder 11-02).
    if (state !== 'install' && !isPhone) {
      const x = document.createElement('button'); x.type = 'button'; x.className = 'an-push-x'; x.setAttribute('aria-label', 'Hide for now'); x.innerHTML = svg('x');
      x.onclick = () => bar.remove(); bar.querySelector('.an-push-in').append(x);
    }
    document.body.prepend(bar); keepTop(bar);
    const browse = document.querySelector('.an-connect[data-step="browse"]'); if (browse) browse.remove();   // see connectBanner: one bar, not two
    if (typeof trackEvent === 'function') trackEvent('web_push', { action: { off: 'shown', blocked: 'blocked_shown', install: 'install_shown' }[state] });
  }
  // Founder 12-10: "replace the install-app red bar for Android with the Android app" — every page, every visit, no
  // Not now (the app is the only way a phone can watch). Gone once the Herae app is signed in on this person's phone.
  async function androidBar() {
    // Members only (this file stops for strangers), and ✕ rests it for a week (founder 2027-01-02: "dont force the app on every site visit"; the old sheet was shown 176
    // times to 10 people and opened 8 times, nearly always on its first showing). Where the app is needed to watch, that button offers it.
    if (/^\/android(\.html)?$/.test(location.pathname)) return;
    try { if (Date.now() - Number(localStorage.getItem('herae_droid_bar') || 0) < 7 * 864e5) return; } catch (e) { /* storage blocked */ }
    const app = await apiRequest('/api/push/app-installed').catch(() => null);
    if ((app && app.installed) || document.getElementById('pushBar')) return;
    const bar = document.createElement('div'); bar.className = 'an-push is-droid'; bar.id = 'pushBar'; bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', 'Herae for Android');
    bar.innerHTML = `<div class="an-push-in"><span class="an-push-ico" aria-hidden="true">${svg('phone')}</span><div class="an-push-txt"><b>Herae is on Android</b>`
      + '<span>The film, the call and the chat on your phone, in sync.</span></div><div class="an-push-acts"></div></div>';
    const go = document.createElement('button'); go.type = 'button'; go.className = 'an-push-btn is-primary'; go.textContent = 'Get the app';
    go.onclick = () => { if (typeof trackEvent === 'function') trackEvent('connect_nudge', { step: 'android', action: 'open' }); location.href = '/android?utm_source=topbar'; };
    const x = document.createElement('button'); x.type = 'button'; x.className = 'an-push-x'; x.setAttribute('aria-label', 'Hide for now'); x.innerHTML = svg('x');
    x.onclick = () => { bar.remove(); try { localStorage.setItem('herae_droid_bar', String(Date.now())); } catch (e) { /* storage blocked */ } if (typeof trackEvent === 'function') trackEvent('connect_nudge', { step: 'android', action: 'hide' }); };
    bar.querySelector('.an-push-acts').append(go, x);
    document.body.prepend(bar); keepTop(bar);
    const browse = document.querySelector('.an-connect[data-step="browse"]'); if (browse) browse.remove();   // one bar, not two
    if (typeof trackEvent === 'function') trackEvent('connect_nudge', { step: 'android', action: 'shown' });
  }
  // The installed app on a phone (founder 11-02): until notifications are on, a popup that locks the whole app, shown the
  // instant it opens (no network needed to decide). Blocked → the one line to allow it; re-checked whenever they come back.
  function pushLock() {
    if (!(isIos && inApp) || !('Notification' in window) || !('PushManager' in window) || typeof enableWebPush !== 'function') return;
    if (Notification.permission === 'granted') {   // allowed already: make sure this device is subscribed, silently
      webPushState().then((st) => { if (st === 'off') enableWebPush().then((ok) => ok && pushOn()); }).catch(() => {});
      return;
    }
    if (document.getElementById('pushLock')) return;
    const lock = document.createElement('div'); lock.id = 'pushLock'; lock.className = 'an-lock';
    lock.setAttribute('role', 'dialog'); lock.setAttribute('aria-modal', 'true'); lock.setAttribute('aria-labelledby', 'pushLockT');
    lock.innerHTML = '<div class="an-lock-card"><div class="an-lock-ico" aria-hidden="true">' + svg('bell') + '</div><h2 id="pushLockT">Turn on notifications</h2>'
      + '<p></p><button type="button" class="an-lock-btn">Turn on notifications</button><small></small></div>';
    const p = lock.querySelector('p'), btn = lock.querySelector('button'), small = lock.querySelector('small');
    const blocked = () => { p.textContent = 'Notifications are blocked for Herae.'; small.textContent = unblockLine(); btn.textContent = 'I’ve allowed it'; };
    p.textContent = 'Herae tells you the moment someone likes you, messages you or is ready to watch.';
    if (Notification.permission === 'denied') blocked();
    // The popup lives outside <body>, so the whole page (and anything added to it later) is inert behind it.
    const unlock = () => { lock.remove(); document.body.inert = false; document.documentElement.classList.remove('an-locked'); pushOn(); };
    const check = async () => { if (Notification.permission === 'granted' && await enableWebPush()) { trackEvent('web_push', { action: 'on' }); unlock(); } };
    btn.onclick = async () => {
      btn.disabled = true;
      if (Notification.permission === 'default' && await enableWebPush()) { btn.disabled = false; return unlock(); }
      btn.disabled = false;
      if (Notification.permission === 'denied') blocked(); else await check();
    };
    document.addEventListener('visibilitychange', () => { if (!document.hidden && lock.isConnected) check(); });
    navigator.permissions && navigator.permissions.query({ name: 'notifications' }).then((s) => { s.onchange = () => { if (lock.isConnected) check(); }; }).catch(() => {});
    document.body.inert = true;   // nothing behind it can be reached
    document.documentElement.classList.add('an-locked');
    document.documentElement.append(lock);
    if (typeof trackEvent === 'function') trackEvent('web_push', { action: Notification.permission === 'denied' ? 'blocked_shown' : 'shown' });
    // Push not configured on this server: never trap anyone behind a popup that can't succeed.
    webPushState().then((st) => { if (st === 'unsupported') unlock(); }).catch(() => {});
  }
  // Discover's "after a yes" asks about THAT person through the same bar.
  window.heraePushBar = async (text) => { try { pushBanner(await apiRequest('/api/profile/watch/connect-state'), text); } catch (e) { /* signed out or offline */ } };
  // "Connect fast" (founder 2026-10-22): until someone has a person to watch with, every app page shows the ONE next
  // step for where they are. Dismissing hides it for an hour; it is always there for everyone (founder 10-22: persistent).
  // Nobody to watch with yet: the people here who want someone, on the pages they're already on (founder 12-23: "add this to as many pages as possible")
  function peopleHere() {
    const spot = { 'memories.html': () => document.querySelectorAll('.post-card')[2], 'contacts.html': () => document.querySelector('.page-wrap, main, #content'), 'search.html': () => document.querySelector('.page-wrap, main, #content'), 'tag.html': () => document.querySelector('.page-wrap, main, #content') }[page];
    if (!spot || document.querySelector('.an-people')) return; let n = 0;
    const put = () => { const at = spot(); if (!at) { if (n++ < 20) setTimeout(put, 600); return; }
      const s = document.createElement('section'); s.className = 'hbox an-people'; s.dataset.fanBox = ''; s.hidden = true;
      s.innerHTML = `<h2 data-fan-title>Nobody to watch with?</h2><p data-fan-text>Real people here, looking for someone to watch with.</p><div data-fan="any" data-from="${page.replace('.html', '')}"></div><a class="btn btn-primary" data-fan-go href="meet.html?from=${page.replace('.html', '')}">Meet them</a>`;
      at.after(s); if (window.heraeFanFill) window.heraeFanFill(); else { const f = document.createElement('script'); f.src = '/fan.js'; document.head.appendChild(f); } };
    put();
  }
  async function connectBanner() {
    let st; try { st = await apiRequest('/api/profile/watch/connect-state'); } catch (e) { return; }
    if (!st.partners) peopleHere();
    // ?push=1: the extension's popup sent them here because Chrome blocks its notifications (alerts plan A2). The same bar
    // and button, matching or not; the browser's box still opens only from the tap.
    const pushAsk = /[?&]push=1\b/.test(location.search);
    if (pushAsk) pushBanner({ ...st, matching: true }, 'Herae can’t notify you from the extension. Turn on notifications here instead.');
    else pushBanner(st);
    // Nobody in between (founder 10-23): no partner and no profile → the choice, from every app page.
    // "Someone I already know" (the fork) holds off the choice for an hour — the server holds 3 days once an invite went out.
    let skipped = false; try { skipped = Date.now() - Number(localStorage.getItem('herae_setup_skipped') || 0) < 36e5; } catch (e) { /* storage blocked */ }
    // A party link (#parties/…) opens the party it came for: joining one is the way to a night, not "in between".
    const partyLink = page === 'social.html' && /^#parties/.test(location.hash);
    // The film they came for opens (12-02: 3 sign-ups in 14 d opened a film, were sent to profile step 1 instead — one 3 times
    // in 2 minutes — and none got past it or had a night); the next step stays in the bar on the film's page.
    // So does the post, group or person they signed up from (12-23: a like from a public post ended on profile step 1).
    const filmPage = ['movie.html', 'post.html', 'groups.html', 'pages.html', 'user.html'].includes(page) || /[?&]do=(invite|night)\b/.test(location.search);   // or the invite steps the desktop notice promised (12-22)
    // Already chose (sign-up, the install guide, this site's choice screen — founder 10-24: never ask twice): "meet
    // someone new" goes straight to the profile steps, or Discover's one-tap switch for a saved profile; no choice screen.
    const onDiscover = page === 'social.html';
    // Your own profile holds Download my data, Sign out everywhere and Delete account: those are never behind a question.
    const ownProfile = page === 'user.html' && new URLSearchParams(location.search).get('u') === (getAuth() || {}).username;
    // Paying, the app and help are never behind the question (12-13: a Russian test account opening pricing.html from the
    // paywall landed on the choice screen instead of the ruble price)
    const neverGated = ['find.html', 'pricing.html', 'upgrade.html', 'billing.html', 'android.html', 'help.html'].includes(page);
    // Once per visit (12-21): 5 of 11 new installs who never invited left within 2 min, bounced back to profile step 1 from
    // every page they opened (one 6 times in 42 s). After the first time they may look around; the bar keeps the next step.
    let gatedOnce = false; try { gatedOnce = sessionStorage.getItem('herae_gated') === '1'; } catch (e) { /* storage blocked */ }
    if (st.setupFirst && !gatedOnce && !skipped && !partyLink && !filmPage && !ownProfile && !pushAsk && !neverGated && page !== 'watch-profile.html' && !(st.chosen === 'meet' && onDiscover)) {
      try { sessionStorage.setItem('herae_gated', '1'); } catch (e) { /* storage blocked: then it stays as before */ }
      location.replace(st.chosen === 'meet' ? 'social.html#discover' : 'watch-profile.html?start=public&gate=1');
      return;
    }
    // Chose "just people I invite" (or the fork's "someone I already know"): their next step is the invite, not a profile.
    let locked = false;   // out of free hours: "tonight?" would end at the block
    let step = st.inviteFirst || (skipped && st.step === 'no_profile') ? 'invite_first' : st.step;
    if (partyLink) return;   // a party they came for (founder 12-17, Dar-e-Nijaat): its page alone — no "first night is two steps away" on top of it
    // A couple who already watch together, while the Founding offer is open (to 31 Oct, program terms): the real next
    // step is that offer, not "find someone new". Never shown to anyone who pays or is covered by a partner who pays.
    if (step === 'connected') {
      try {
        const [cfg, ent] = await Promise.all([apiRequest('/api/subscription/config'), apiRequest('/api/subscription/status')]);
        locked = !!(ent.atLimit && !ent.canStartSession);
        if (cfg.founding && cfg.founding.open && !['own', 'partner', 'special'].includes(ent.source)) step = 'founding';
      } catch (e) { /* no offer bar if either call fails */ }
    }
    // (12-10: the Android app moved to the top bar, androidBar — this bar keeps its own next step, so they never double)
    const here = st.waiting >= 3 ? `${st.waiting} film lovers on Herae${st.online > 0 ? `, ${st.online} online now` : ''}.` : '';
    const MSG = {
      // The fastest route for people who signed up before the setup existed (founder 10-23: "old users, fast and quick"):
      // no profile → the 3-step setup that ends in Discover; profile but Discover off → the one-tap switch in Discover.
      invite_first: ['Your first night is one link away: send your person your link.', 'Get my link', 'memories.html?do=invite'],
      // A2 (matching plan 11-10): proof that people are here leads, but only from 3 up — real counts, never a padded one.
      no_profile: [`${here ? here + ' ' : ''}Meet someone to watch with.`, 'See who', 'social.html#discover'],
      discovery_off: [`${here ? here + ' ' : ''}Meet someone who loves the same films.`, 'See who', 'social.html#discover'],
      browse: st.waiting > 0 ? [`${st.waiting} ${st.waiting === 1 ? 'person is' : 'people are'} looking for someone to watch with.`, 'See who', 'social.html#discover']
        : ['We’ll tell you when someone with your taste joins.', 'Invite your person', 'contacts.html'],
      liked: [`${st.likedBy === 1 ? 'Someone wants' : `${st.likedBy} people want`} to watch with you. Say yes back and you’re matched.`, 'See who', 'social.html#discover'],
      say_hi: [`You have ${st.unchatted === 1 ? 'a match' : st.unchatted + ' matches'} waiting for a hello.`, 'Say hi', 'social.html#matches'],
      matched: ['Ready to watch? Suggest a film to your match.', 'Open chats', 'social.html#chats'],
      // Persistent (founder 10-22): even someone with a partner always has one tap to more people to watch with.
      android: ['Herae is on Android now: the film, the call and the chat on your phone, in sync.', 'Get the app', '/android'],
      // 12-20: was "Find someone new" for people who have a person (3,033 shown, 5 taps); the next step is a night with them
      connected: st.partner && locked ? [`Your free hours come back on the 1st. Pick your first night with ${st.partner} now?`, 'Plan a night', `memories.html?plan=1&with=${encodeURIComponent(st.partner)}&via=bar`]
        : st.partner ? (st.partnerOnline ? [`${st.partner} is on Herae now. Watch something together?`, 'Watch together', `room.html?with=${encodeURIComponent(st.partner)}`]
        : [`Watch with ${st.partner} tonight? Pick a time: they get a tap to say they’re in.`, 'Plan a night', `memories.html?plan=1&with=${encodeURIComponent(st.partner)}&via=bar`])
        : ['Meet someone new who loves the same films.', 'Find someone', 'social.html#discover'],
      founding: ['Founding price until 31 October: a whole year of Herae for both of you for $29 (less in some countries), and it stays that price while you keep it.', 'See the offer', 'upgrade.html?utm_source=app&utm_medium=founding_bar'],
    }[step];
    if (/^(no_profile|discovery_off|browse)$/.test(step) && page === 'social.html' && /^(#discover.*)?$/.test(location.hash)) return;   // New people shows the people themselves
    if (page === 'social.html' && /^#chats\/./.test(location.hash)) return;   // in a conversation the conversation is the next step (12-24: "a match is waiting" sat over that very match)
    if (page === 'find.html' || /^\/android(\.html)?$/.test(location.pathname)) return;   // one decision on those pages: the film, the app
    if (page === 'watch-profile.html' && /[?&](gate=1|start=public)/.test(location.search)) return;   // the form it asks them to fill in, and the first question stands alone (12-25: this bar and an empty profile card pushed it off a phone's screen)
    if (document.querySelector('.an-connect[data-step="waiting"]')) return;   // someone is waiting right now: that alone
    if (step === 'connected' && page === 'memories.html') return;   // home says it itself, bigger (tonight.js)
    if (!MSG || (step === 'connected' && (st.planned || st.inNight))) return;   // a planned night: the bell reminds them; in a night already: nothing to start
    const [text, cta, href] = MSG; const key = `hz-connect-${step}`;
    try { if (Date.now() - Number(localStorage.getItem(key) || 0) < 3600e3) return; } catch (e) { /* storage blocked: still show */ }   // "hide" lasts an hour, then it's back
    const [hPathQ, hTab] = href.split('#'); const hPath = hPathQ.split('?')[0]; const curTab = (location.hash.slice(1) || (hPath === 'social.html' ? 'discover' : '')).split('/')[0];
    if (location.pathname.endsWith(hPath) && (!hTab || curTab === hTab)) return;   // already there (#discover/<someone> is still Discover)
    if (step === 'browse' && document.getElementById('pushBar')) return;   // one bar on a phone: nothing to act on here, and notifications matter more
    const bar = document.createElement('div'); bar.className = 'an-connect'; bar.dataset.step = step; bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', 'Next step');
    bar.innerHTML = `<span></span><a class="an-connect-cta"></a><button type="button" class="an-connect-x" aria-label="Hide for now">${svg('x')}</button>`;
    bar.querySelector('span').textContent = text; const a = bar.querySelector('a'); a.textContent = cta; a.href = href;
    const track = (action) => { if (typeof trackEvent === 'function') trackEvent('connect_nudge', { step, action }); };
    bar.querySelector('button').onclick = () => { try { localStorage.setItem(key, String(Date.now())); } catch (e) { /* fine */ } bar.remove(); track('hide'); };
    a.onclick = () => track('open');
    document.querySelector('.an-top').after(bar);
    track('shown');
  }
  function mark() {
    refresh();
    for (const [links, defs] of [[document.querySelectorAll('.an-links a'), TOP], [document.querySelectorAll('.an-bottom a'), BOTTOM]]) {
      links.forEach((a, k) => { if (defs[k][3]()) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    }
  }
  // Their person pressed Watch and is there now: said on whatever page they're on, with the way in. The bell alone was missed (12-27)
  function waitingBar(w) {
    const old = document.querySelector('.an-connect[data-step="waiting"]');
    if (!w || page === 'room.html') { if (old) old.remove(); return; }
    let hid = 0; try { hid = Number(sessionStorage.getItem('hz-waiting') || 0); } catch (e) { /* storage blocked */ }
    if ((old && old.dataset.who === w.who) || Date.now() - hid < 10 * 60e3) return;
    document.querySelectorAll('.an-connect:not(.an-push)').forEach((b) => b.remove());
    const bar = document.createElement('div'); bar.className = 'an-connect'; bar.dataset.step = 'waiting'; bar.dataset.who = w.who; bar.setAttribute('role', 'status');
    bar.innerHTML = `<span></span><a class="an-connect-cta">Join now</a><button type="button" class="an-connect-x" aria-label="Hide for now">${svg('x')}</button>`;
    bar.querySelector('span').textContent = `${/^friend\d*(_\w{4})?$/.test(w.who) ? 'Your person' : w.who} is waiting to watch with you now.`;
    const track = (action) => { if (typeof trackEvent === 'function') trackEvent('connect_nudge', { step: 'waiting', action }); };
    const a = bar.querySelector('a'); a.href = `room.html?with=${encodeURIComponent(w.who)}`; a.onclick = () => track('open');
    bar.querySelector('button').onclick = () => { try { sessionStorage.setItem('hz-waiting', String(Date.now())); } catch (e) { /* fine */ } bar.remove(); track('hide'); };
    document.querySelector('.an-top').after(bar); track('shown');
  }
  async function badges() {
    try {
      const [c, f, nt, mt] = await Promise.all([apiRequest('/api/chats'), apiRequest('/api/contacts'), apiRequest('/api/notifications/count').catch(() => ({ unread: 0 })),
        apiRequest('/api/discover/matches').catch(() => ({ matches: [] }))]);
      const unread = (c.conversations || []).reduce((s, x) => s + (x.unread || 0), 0); const reqs = (f.incoming || []).length;
      const set = (key, n) => document.querySelectorAll(`[data-key="${key}"]`).forEach((a) => { let b = a.querySelector('.an-badge'); if (!n) { if (b) b.remove(); return; }
        if (!b) { b = document.createElement('span'); b.className = 'an-badge'; a.append(b); } b.textContent = n > 9 ? '9+' : String(n); b.setAttribute('aria-label', `${n} new`); });
      waitingBar(nt.waiting); set('chats', unread); set('friends', reqs); set('bell', page === 'notifications.html' ? 0 : nt.unread);
      set('newpeople', (mt.matches || []).filter((x) => x.isNew).length);
    } catch (e) { /* badges are a convenience */ }
  }
  window.heraeNavBadges = () => badges();
  // 11-12 (founder: "feels glitchy"): build as soon as this script runs, not at DOMContentLoaded. Every page loads it at
  // the end of <body>, so the page's old header could paint first and then jump when this replaced it.
  if (document.body) build(); else document.addEventListener('DOMContentLoaded', build);
})();

// Herae's own community accounts are named "Jess from Herae" (older apps, emails and alerts show it like that). On
// the site the name is plain and the label is a tag beside it, wherever it appears. Only those accounts can have such a
// name (server: plainName). What people write themselves (posts, comments, messages) is left alone.
(() => {
  const RE = /^((?:With )?[\p{L}]{2,20}) from Herae(?![\p{L}\p{N}])/u, SKIP = '.pc-body,.comment-text,.c-msg,.c-cap,.herae-tag,textarea,input,script,style';
  const tag = (root) => {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); const hits = [];
    for (let n = root.nodeType === 3 ? root : w.nextNode(); n; n = root.nodeType === 3 ? null : w.nextNode()) if (n.data.includes(' from Herae') && n.parentElement && !n.parentElement.closest(SKIP)) hits.push(n);
    for (const n of hits) {
      const m = RE.exec(n.data.trimStart()); if (!m) continue;
      const t = document.createElement('span'); t.className = 'herae-tag'; t.textContent = 'Herae team'; t.title = 'This account is run by the Herae team';
      t.style.cssText = 'display:inline-block;margin-left:6px;padding:1px 7px;border-radius:999px;border:1px solid currentColor;font-size:10px;font-weight:600;line-height:1.5;vertical-align:1px;white-space:nowrap;opacity:.65';
      const rest = n.data.trimStart().slice(m[0].length); n.data = m[1];
      // a name link clips what overflows (12-12 phone: "Annie…" with the tag cut off inside it): the tag goes after the link
      const a = !rest && n.parentElement.closest('a'); if (a && a.textContent.trim() === m[1]) a.after(t); else n.after(t, ...(rest ? [document.createTextNode(rest)] : []));
    }
  };
  const start = () => { tag(document.body); new MutationObserver((ms) => { for (const m of ms) { if (m.type === 'characterData') tag(m.target); else for (const a of m.addedNodes) if (a.nodeType === 1 || a.nodeType === 3) tag(a); } }).observe(document.body, { childList: true, subtree: true, characterData: true }); };
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();

// the header's Reels button: on the home page Reels open in place (memories.js sets heraeOpenReels); elsewhere it goes there
document.addEventListener('click', (e) => { const a = e.target.closest && e.target.closest('.an-reels'); if (a && window.heraeOpenReels) { e.preventDefault(); window.heraeOpenReels(); } });

// Every bottom sheet closes when pulled down (founder 12-15, 12-25: "all of these sliders should slide down"): from anywhere on it
// while its list is at the top (its top edge: always). It follows the finger; past ~90 px or on a quick flick it closes through its
// own close button (each sheet closes its own way), otherwise it springs back.
(() => {
  const SHEETS = '.ss2, .pf-sheet, .share-card, .mm-card, .rl-sheet, .fd-sheet > div';
  const CLOSE = '.ss2-x, .pf-x, .rl-sh-x, .mm-x, .fd-x, .share-close, [aria-label="Close"]';
  let sh = null, x0 = 0, y0 = 0, t0 = 0, dy = 0, on = false;
  const start = (e, x, y) => {
    const s = e.target.closest && e.target.closest(SHEETS); sh = null; if (!s || e.target.closest(CLOSE)) return;
    if (y - s.getBoundingClientRect().top > 76) {
      if (e.type !== 'touchstart' || e.target === document.activeElement) return;
      // a list that is scrolled down scrolls; a picture being cropped or a slider moves by itself
      for (let n = e.target; n; n = n === s ? null : n.parentElement) if (n.scrollTop > 0 || n.type === 'range' || getComputedStyle(n).touchAction === 'none') return;
    }
    sh = s; x0 = x; y0 = y; t0 = e.timeStamp; dy = 0; on = false;
  };
  const move = (e, x, y) => {
    if (!sh || (x === x0 && y === y0)) return;
    if (!on) { if (y <= y0 || Math.abs(x - x0) > y - y0) { sh = null; return; } on = true; sh.style.transition = sh.style.animation = 'none'; }
    if (e.cancelable) e.preventDefault();   // the page behind it neither scrolls nor reloads
    dy = Math.max(0, y - y0); sh.style.transform = `translateY(${dy}px)`;
  };
  const end = (e) => {
    const s = sh; sh = null; if (!s || !on) return; s.style.transition = s.style.transform = '';
    if (e.type !== 'touchcancel' && (dy > 90 || (dy > 24 && dy / (e.timeStamp - t0) > .35))) { const x = s.querySelector(CLOSE); if (x) x.click(); else s.parentElement.click(); }
  };
  addEventListener('touchstart', (e) => { if (e.touches.length > 1) { end({ type: 'touchcancel' }); return; } start(e, e.touches[0].clientX, e.touches[0].clientY); }, { capture: true, passive: true });
  // Only on the sheets: a listener that may stop the scroll, on the whole page, would make every page scroll less smoothly.
  const touchMove = (e) => move(e, e.touches[0].clientX, e.touches[0].clientY);
  window.heraeSheet = (s) => s.addEventListener('touchmove', touchMove, { passive: false });
  new MutationObserver((l) => l.forEach((m) => m.addedNodes.forEach((n) => { if (n.nodeType === 1) (n.matches(SHEETS) ? [n] : n.querySelectorAll(SHEETS)).forEach(window.heraeSheet); }))).observe(document.body, { childList: true });
  addEventListener('touchend', end); addEventListener('touchcancel', end);
  addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') start(e, e.clientX, e.clientY); }, true);
  addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') move(e, e.clientX, e.clientY); });
  addEventListener('pointerup', (e) => { if (e.pointerType === 'mouse') end(e); });
})();
