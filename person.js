// person.js — one person on a card, the same on New people, in the find sheet and on meet.html (style: person.css .pa).
// art(p): their films, a wall of their words and their face. stage(box, p, o): that, then their photos (founder 12-24): the first time, the films pop in and
// their face opens into the photo; a tap left or right goes round the photos and the film screen. Moves and fades only, so the phone's graphics chip does it.
(function () {
  'use strict';
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); };
  var hue = function (t) { return String(t || '').split('').reduce(function (n, c) { return (n * 31 + c.charCodeAt(0)) % 360; }, 7); };
  // a nameless card (watchWith.js) has one line and its poster instead of films
  function filmsOf(p) { return p.films ? p.films : p.poster && /^(Loves|Wants)/.test(p.line || '') ? [{ poster: p.poster }] : []; }
  function art(p, o) { o = o || {};
    var f = filmsOf(p), w = [].concat(p.favoriteTitles || f.map(function (x) { return x.title; }), p.watchlist || [], p.genres || [], p.more || [], (p.line || '').replace(/^(Loves|Wants to watch|Wants|Into) /, '')).filter(Boolean);
    var wall = ((w.length ? w : ['Herae']).join(' · ') + ' · ').repeat(30).slice(0, 420), h = p.username ? hue(p.username) : (hue(p.i + p.line) + (o.k || 0) * 71) % 360, lazy = o.lazy ? ' loading="lazy"' : '';
    return '<span class="pa' + (f.length ? '' : ' pa-bare') + (o.cls ? ' ' + o.cls : '') + '" style="--hue:' + h + '" aria-hidden="true">' + (f.length ? '<img class="pa-bg" src="' + esc(f[0].poster) + '" alt=""' + lazy + '>' : '') + '<span class="pa-words" data-w="' + esc(wall) + '"></span>'
      + (f.length ? '<span class="pa-films" data-n="' + f.length + '">' + f.map(function (x) { return '<img src="' + esc(x.poster) + '" alt=""' + lazy + '>'; }).join('') + '</span>' : '')
      + '<i class="pa-face">' + (p.avatarUrl ? '<img src="' + esc(window.mediaUrl ? window.mediaUrl(p.avatarUrl) : p.avatarUrl) + '" alt="">' : esc((p.name || p.i || '?').trim()[0].toUpperCase())) + '</i></span>'; }
  // every film cover here and decoded, or not in time (founder 12-26: the films popped in before their covers had loaded, and the moment was gone); a cover that can't load leaves
  function covers(box) { var l = [].slice.call(box.querySelectorAll('.pa-films img')); return Promise.race([Promise.all(l.map(function (i) { return i.decode().catch(function () { if (!i.complete || !i.naturalWidth) i.remove(); }); })).then(function () { return true; }), new Promise(function (r) { setTimeout(r, 4000); })]); }
  var met = {};   // each person's films pop once per visit
  // o.photos: [url]; o.still: no animation (the card waiting behind)
  function stage(box, p, o) {
    var urls = (o && o.photos) || [], still = (o && o.still) || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches), first = !still && !met[p.username], n = urls.length + 1, i = 0, src = [], timer = 0, t0 = Date.now();
    if (!still) met[p.username] = 1;
    box.classList.add('pa-stage', 'on-art'); if (first) box.classList.add('pa-hold');
    box.innerHTML = art(p, { cls: o && o.cls }) + (urls.length ? '<span class="pa-over"><img class="pa-soft" alt=""><img class="pa-pic" alt=""></span>' : '') + (urls.length ? '<span class="pa-bars" aria-hidden="true">' + new Array(n + 1).join('<i></i>') + '</span>' : '');
    var held = first ? covers(box).then(function (ok) { box.classList.remove('pa-hold'); if (!first) return; t0 = ok ? Date.now() : 0; if (ok) box.classList.add('pa-pop'); }) : Promise.resolve();   // the films' moment starts when they can be seen
    if (!urls.length) return function () {};
    var over = box.querySelector('.pa-pic'), soft = box.querySelector('.pa-soft'), bars = box.querySelector('.pa-bars').children, faceEl = box.querySelector('.pa-face');
    var load = function (k) { return src[k] ? Promise.resolve(src[k]) : window.apiImage(urls[k]).then(function (u) { src[k] = u; return u; }); };
    function done() { box.classList.remove('pa-go', 'pa-pop', 'on-art'); }
    function show(k) { i = k; [].forEach.call(bars, function (b, j) { b.className = j === k ? 'on' : ''; });
      if (k === n - 1) { box.classList.remove('pa-go'); box.classList.add('on-art'); return; }
      load(k).then(function (u) { if (!u || i !== k) return; over.alt = p.name + ', photo ' + (k + 1) + ' of ' + urls.length; over.src = soft.src = u; return (over.decode ? over.decode().catch(function () {}) : null); }).then(function () { return first ? held : null; }).then(function () { if (i !== k || !over.src) return;
        if (k === 0 && !p.avatarUrl && !faceEl.querySelector('img')) { var f = new Image(); f.alt = ''; f.src = over.src; faceEl.replaceChildren(f); }
        if (!first) return done(); first = false;   // the films first, for a moment; then their face opens into the photo
        timer = setTimeout(function () { box.classList.add('pa-go'); timer = setTimeout(done, 620); }, Math.max(0, 1500 - (Date.now() - t0))); }).catch(function () {}); }
    show(0); if (!still) urls.slice(1).forEach(function (x, k) { setTimeout(function () { load(k + 1).catch(function () {}); }, 1800); });
    return function (dir) { clearTimeout(timer); first = false; box.classList.remove('pa-go', 'pa-pop', 'pa-hold'); show((i + dir + n) % n); };
  }
  window.heraePerson = { art: art, stage: stage };

  // A yes pressed before they have a card: kept, and sent the moment the card is up (12-30: 4 of 5 turned back at the photo, and going on skipped the very person they'd chosen).
  // shortcut: kept in this browser only; keep it on the server if people start finishing their card on another device
  var KEEP = 30 * 864e5, key = function () { var a = window.getAuth && window.getAuth(); return 'herae_yes_kept:' + ((a && a.username) || ''); };
  var list = function () { try { return (JSON.parse(localStorage.getItem(key())) || []).filter(function (x) { return x && x.u && Date.now() - x.t < KEEP; }); } catch (e) { return []; } };
  var put = function (l) { try { localStorage.setItem(key(), JSON.stringify(l.slice(-50))); } catch (e) { /* storage blocked: as before */ } };
  var drop = function (u) { put(list().filter(function (x) { return x.u !== u; })); };
  window.heraeKept = { list: list, drop: drop,
    has: function (u) { return list().some(function (x) { return x.u === u; }); },
    add: function (c, film) { if (c && c.username) put(list().filter(function (x) { return x.u !== c.username; }).concat({ u: c.username, n: String(c.name || c.username).split(' ')[0].slice(0, 24), f: film || undefined, t: Date.now() })); },
    names: function () { var l = list(); return !l.length ? '' : l.length === 1 ? l[0].n : l.length === 2 ? l[0].n + ' and ' + l[1].n : l[0].n + ' and ' + (l.length - 1) + ' more'; },
    // every one of them, one after another; someone who has left by now is let go, a dropped connection keeps the rest for next time. Resolves to who said yes back.
    send: function () { var back = []; return list().reduce(function (p, x) { return p.then(function () { return window.apiRequest('/api/discover/interest', { method: 'POST', body: JSON.stringify({ username: x.u, film: x.f }) })
      .then(function (r) { drop(x.u); if (r && r.matched) back.push({ username: x.u, name: x.n, id: r.conversationId, why: r.why }); }, function (e) { if (e && e.status >= 400 && e.status < 500 && e.status !== 401 && e.status !== 429) drop(x.u); }); }); }, Promise.resolve()).then(function () { return back; }); } };
})();
