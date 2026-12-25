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
    return '<span class="pa' + (f.length ? '' : ' pa-bare') + (o.cls ? ' ' + o.cls : '') + '" style="--hue:' + h + '" aria-hidden="true">' + (f.length ? '<img class="pa-bg" src="' + esc(f[0].poster) + '" alt=""' + lazy + '>' : '') + '<span class="pa-words">' + esc(wall) + '</span>'
      + (f.length ? '<span class="pa-films" data-n="' + f.length + '">' + f.map(function (x) { return '<img src="' + esc(x.poster) + '" alt=""' + lazy + '>'; }).join('') + '</span>' : '')
      + '<i class="pa-face">' + (p.avatarUrl ? '<img src="' + esc(window.mediaUrl ? window.mediaUrl(p.avatarUrl) : p.avatarUrl) + '" alt="">' : esc((p.name || p.i || '?').trim()[0].toUpperCase())) + '</i></span>'; }
  var met = {};   // each person's films pop once per visit
  // o.photos: [url]; o.still: no animation (the card waiting behind)
  function stage(box, p, o) {
    var urls = (o && o.photos) || [], still = (o && o.still) || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches), first = !still && !met[p.username], n = urls.length + 1, i = 0, src = [], timer = 0, t0 = Date.now();
    if (!still) met[p.username] = 1;
    box.classList.add('pa-stage', 'on-art'); if (first) box.classList.add('pa-pop');
    box.innerHTML = art(p, { cls: o && o.cls }) + (urls.length ? '<span class="pa-over"><img class="pa-soft" alt=""><img class="pa-pic" alt=""></span>' : '') + (urls.length ? '<span class="pa-bars" aria-hidden="true">' + new Array(n + 1).join('<i></i>') + '</span>' : '');
    if (!urls.length) return function () {};
    var over = box.querySelector('.pa-pic'), soft = box.querySelector('.pa-soft'), bars = box.querySelector('.pa-bars').children, faceEl = box.querySelector('.pa-face');
    var load = function (k) { return src[k] ? Promise.resolve(src[k]) : window.apiImage(urls[k]).then(function (u) { src[k] = u; return u; }); };
    function done() { box.classList.remove('pa-go', 'pa-pop', 'on-art'); }
    function show(k) { i = k; [].forEach.call(bars, function (b, j) { b.className = j === k ? 'on' : ''; });
      if (k === n - 1) { box.classList.remove('pa-go'); box.classList.add('on-art'); return; }
      load(k).then(function (u) { if (!u || i !== k) return; over.alt = p.name + ', photo ' + (k + 1) + ' of ' + urls.length; over.src = soft.src = u; return (over.decode ? over.decode().catch(function () {}) : null); }).then(function () { if (i !== k || !over.src) return;
        if (k === 0 && !p.avatarUrl && !faceEl.querySelector('img')) { var f = new Image(); f.alt = ''; f.src = over.src; faceEl.replaceChildren(f); }
        if (!first) return done(); first = false;   // the films first, for a moment; then their face opens into the photo
        timer = setTimeout(function () { box.classList.add('pa-go'); timer = setTimeout(done, 620); }, Math.max(0, 1500 - (Date.now() - t0))); }).catch(function () {}); }
    show(0); if (!still) urls.slice(1).forEach(function (x, k) { setTimeout(function () { load(k + 1).catch(function () {}); }, 1800); });
    return function (dir) { clearTimeout(timer); first = false; box.classList.remove('pa-go', 'pa-pop'); show((i + dir + n) % n); };
  }
  window.heraePerson = { art: art, stage: stage };
})();
