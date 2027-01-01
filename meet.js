// meet.js — meet.html: from a film (or a kind of film) to a real person who'd watch it, in four small steps.
(function () {
  'use strict';
  var auth = window.requireAuth(); if (!auth) return;
  var qs = new URLSearchParams(location.search), filmId = /^\d{1,9}$/.test(qs.get('film') || '') ? qs.get('film') : '';
  var back = qs.get('back') || ''; if (!/^\/(?!\/)[^\s<>"\\]*$/.test(back)) back = '';   // a page of this site, never another address
  // no film in question: New people is the place to look (founder 12-26). Here: a film's own people, and their card
  if (!filmId && qs.get('card') !== '1' && !qs.get('yes')) { location.replace('social.html#discover'); return; }
  var root = document.getElementById('v'), film = null, kinds = [], word = '', folk = [], first1 = qs.get('card') === '1', cards = [], me = null, ready = false, hasPhoto = false, line = '', shot = null, art = [];
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var $ = function (q) { return root.querySelector(q); };
  var track = function (step, more) { try { window.trackEvent && window.trackEvent('meet_step', Object.assign({ step: step, from: String(qs.get('from') || '').replace(/[^a-z_-]/g, '').slice(0, 20) }, more || {})); } catch (e) { /* best effort */ } };
  function view(html) { root.className = 'view'; root.onclick = null; root.innerHTML = html; root.style.animation = 'none'; void root.offsetWidth; root.style.animation = ''; window.scrollTo(0, 0); }
  function api(p, m, b) { return window.apiRequest(p, m ? { method: m, body: JSON.stringify(b || {}) } : undefined); }
  function fail(e) { var x = $('.err'); if (x) x.textContent = (e && e.message) || 'That didn’t work. Try again.'; }
  var HEART = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 21s-7.5-4.6-10-9.3C.3 8.200 2 4.500 5.600 4.100c2.300-.2 4.300 1 6.400 3.300 2.100-2.300 4.100-3.500 6.400-3.300 3.600.4 5.300 4.100 3.600 7.600C19.500 16.400 12 21 12 21z"/></svg>';
  try { sessionStorage.setItem('herae_gated', '1'); } catch (e) { /* storage blocked */ }   // seen: Home doesn't send them back here
  var was = ''; if (back) { try { var bu = new URL(back, location.origin); ['do', 'who', 'wf'].forEach(function (k) { bu.searchParams.delete(k); }); was = bu.pathname + bu.search; document.getElementById('later').href = was; } catch (e) { back = ''; } }   // not now: the page they came from, as it was
  if (first1) document.getElementById('later').textContent = 'Not now';
  document.getElementById('later').addEventListener('click', function () { try { localStorage.setItem('herae_setup_skipped', String(Date.now())); } catch (e) { /* fine */ } });
  var ALL = ['Drama', 'Comedy', 'Romance', 'Thriller', 'Horror', 'Sci-fi', 'Fantasy', 'Action', 'Anime', 'Crime'];
  view('<div class="spin" role="status" aria-label="Loading"></div>');

  Promise.resolve(window.heraeSeeded).then(function () { return Promise.all([fetch(filmId ? '/api/public/film/' + filmId : '/api/public/lookers').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }), api('/api/profile/watch').catch(function () { return {}; }), api('/api/profile/watch/draft').catch(function () { return null; }), api('/api/photos/mine').catch(function () { return null; })]); }).then(function (r) {
    if (r[0] && !r[0].recommendation && r[0].meet) folk = r[0].meet.people || [];
    if (r[0] && r[0].recommendation) { film = r[0].recommendation; if (r[0].meet) { kinds = r[0].meet.genres; word = r[0].meet.word; folk = r[0].meet.people || []; } }
    me = (r[1] && r[1].profile) || {};
    // their card fills itself: the films they loved in the picker or watched here, and the languages their own browser asks for. Shown on it before anything is saved
    var d = (r[2] && r[2].draft) || {}, mix = function (k, max) { me[k] = (me[k] || []).concat((d[k] || []).filter(function (x) { return (me[k] || []).indexOf(x) < 0; })).slice(0, max); };
    art = d.films || []; mix('favorite_titles', 10); mix('availability', 5); if (!(me.genres || []).length) mix('genres', 4);
    if (!(me.languages || []).length) me.languages = tongues();
    line = me.tagline || ''; hasPhoto = !!(r[3] && r[3].photos && r[3].photos.length);
    if (first1) { kinds = (qs.get('k') || '').split(',').filter(function (x) { return ALL.indexOf(x) >= 0; }); return join(); }   // straight to the card: what they like is asked on it
    var said = false; try { said = sessionStorage.getItem('herae_meet_adult') === '1'; } catch (e) { /* storage blocked */ }   // the sign-up said it above its button
    if ((me.adult_confirmed_at || said) && (kinds.length || (me.genres || []).length || filmId || qs.get('yes'))) save(me.adult_confirmed_at ? {} : { confirm_adult: true }).then(people, function () { who(); }); else who();
  });

  // the languages this browser is set to, by name, as the profile lists them
  function tongues() { try { var n = new Intl.DisplayNames(['en'], { type: 'language' }); return (navigator.languages || []).map(function (l) { return n.of(l.split('-')[0]); }).filter(function (x, i, l) { return x && /^[A-Z]/.test(x) && l.indexOf(x) === i; }).slice(0, 2); } catch (e) { return []; } }
  // the film they came for and its kind join what they've already said
  function save(extra) {
    var up = Object.assign({}, extra), g = (me.genres || []).slice(); kinds.forEach(function (k) { if (g.indexOf(k) < 0) g.push(k); }); up.genres = g.slice(0, 12); if (up.discoverable) ['favorite_titles', 'availability', 'languages'].forEach(function (k) { if ((me[k] || []).length) up[k] = me[k]; });
    if (film) { var w = (me.watchlist || []).slice(); if (w.indexOf(film.title) < 0) w.unshift(film.title); up.watchlist = w.slice(0, 10); }
    return api('/api/profile/watch', 'PUT', up).then(function (r) { me = (r && r.profile) || me; });
  }

  function who() {
    track('who'); var pick = kinds.length ? null : (qs.get('k') || '').split(',').filter(function (x) { return ALL.indexOf(x) >= 0; });   // k: what the films they were just looking at are
    if (qs.get('from') === 'people') folk = [];   // they just saw these cards on New people
    view((folk.length ? '<div id="fan"></div>' : '') + '<h1 class="c">' + (film ? 'Who’s watching <em>' + esc(film.title) + '</em> with you?' : 'Who’s watching with you?') + '</h1><p class="c">' + 'Real people, looking for someone too.' + '</p>'
      + (pick ? '<div class="chips" id="k">' + ALL.map(function (x) { return '<button type="button" aria-pressed="' + (pick.indexOf(x) >= 0) + '">' + x + '</button>'; }).join('') + '</div>' : '')
      + '<div class="err" role="alert"></div><button class="go" id="n"' + (pick && !pick.length ? ' disabled' : '') + '>I’m 18 or older, ' + 'show me' + '</button>');
    if (folk.length) window.heraeFan($('#fan'), folk, function () { var b = $('#n'); if (!b.disabled) b.click(); else $('#k button').focus(); });
    if (pick) $('#k').onclick = function (e) { var b = e.target.closest('button'); if (!b) return; var t = b.textContent, i = pick.indexOf(t); if (i < 0) pick.push(t); else pick.splice(i, 1); b.setAttribute('aria-pressed', i < 0); $('#n').disabled = !pick.length; };
    $('#n').onclick = function () { var b = this; b.disabled = true; if (pick) kinds = pick; save({ confirm_adult: true }).then(people).catch(function (e) { fail(e); b.disabled = false; }); };
  }

  var kept = window.heraeKept, seen = kept.list().map(function (x) { return x.u; }), trail = [], more = false, coming = null;   // nobody comes round twice, and one tap brings the last person back (founder 12-24)
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function deal(one, n) { n = n || 0; return Promise.race([api('/api/discover/first?' + (filmId ? 'film=' + filmId : '') + (one ? '&first=' + encodeURIComponent(one) : '') + (seen.length ? '&seen=' + seen.slice(-200).map(encodeURIComponent).join(',') : '')), wait(9000 + n * 5000).then(function () { throw new Error('That didn’t load. Try again.'); })]).catch(function (e) { if (n >= 2 || (e && e.code)) throw e; return wait(500 + n * 1200).then(function () { return deal(one, n + 1); }); }); }
  function ahead() { if (!more || coming || cards.length > 2) return coming; seen = seen.concat(cards.map(function (c) { return c.username; }).filter(function (u) { return seen.indexOf(u) < 0; })); coming = deal().then(function (r) { coming = null; more = !!r.more && r.cards.length > 0; cards = cards.concat(r.cards.filter(function (c) { return seen.indexOf(c.username) < 0; })); return true; }).catch(function () { coming = null; return false; }); return coming; }
  function people() { var y0 = qs.get('yes'); seen = seen.filter(function (u) { return u !== y0; }); return deal(y0).then(function (r) { cards = r.cards || []; more = !!r.more; ready = r.ready; hasPhoto = r.hasPhoto; line = r.tagline; if (ready && kept.list().length) kept.send();
    var y = qs.get('yes'), at = y ? cards.findIndex(function (c) { return c.username === y; }) : -1; qs.delete('yes');   // chosen in the sheet on a film or post (watchWith.js)
    if (at >= 0) { var c = cards.splice(at, 1)[0]; cards.unshift(c); if (!ready) { track('yes'); return intro(c, String(c.name).split(' ')[0]); } } card(); }).catch(function (e) { if (e && e.code === 'who') who(); else { view('<div class="c"><h1>That didn’t load</h1><p>Check your connection and try again.</p><button class="go" id="a">Try again</button></div>'); $('#a').onclick = people; } }); }

  function card() {
    var c = cards[0], load = ahead(); if (!c && load) { view('<div class="spin" role="status" aria-label="Loading"></div>'); return load.then(function (ok) { if (ok || cards.length) return card(); view('<div class="c"><h1>That didn’t load</h1><p>Your connection dropped for a moment.</p><button class="go" id="a">Try again</button></div>'); $('#a').onclick = card; }); }
    if (!c) return nobody(); if (seen.indexOf(c.username) < 0) seen.push(c.username);
    track(c.wide ? 'card_wide' : 'card'); var first = String(c.name).split(' ')[0];
    view((c.wide ? '<p class="wide">' + (film ? 'That’s everyone for <i>' + esc(film.title) + '</i>. Here’s who’s closest to you.' : 'We looked further. Here’s who’s closest to you.') + '</p>' : '') + '<article class="card"><div class="art"></div>' + (trail.length ? '<button type="button" class="prev" id="p" aria-label="Back to ' + esc(String(trail[trail.length - 1].name).split(' ')[0]) + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>' : '')
      + '<div class="who"><h2>' + esc(c.name) + '</h2>' + '<p>' + esc(c.about || 'Looking for a watch buddy') + '</p>' + '<div class="why">' + (c.why || []).slice(0, 2).map(function (w) { return '<span>' + esc(w) + '</span>'; }).join('') + (c.online ? '<span>Here now</span>' : '') + (c.genres || []).filter(function (g) { return (c.why || []).slice(0, 2).join(' ').indexOf(g) < 0; }).slice(0, 2).concat((c.more || []).slice(0, 3)).map(function (g) { return '<span class="g">' + esc(g) + '</span>'; }).join('') + '</div></div></article>'
      + '<button class="go" id="y">Watch with ' + esc(first) + '</button><button class="go q" id="s">' + 'Someone else' + '</button>');
    var step = window.heraePerson.stage($('.card .art'), c, { photos: (c.photos || []).map(function (p) { return p.url; }) });
    if ($('#p')) $('#p').onclick = function (e) { e.stopPropagation(); prev(); };
    $('.card').onclick = function (e) { var r = this.getBoundingClientRect(); step(e.clientX < r.left + r.width / 2 ? -1 : 1); };
    $('#s').onclick = function () { this.disabled = true; $('.card').classList.add('out'); api('/api/discover/skip', 'POST', { username: c.username }).catch(function () {}); setTimeout(function () { trail.push(cards.shift()); card(); }, 230); };
    $('#y').onclick = function () { track('yes'); if (ready) ask(c, this); else intro(c, first); };
  }

  function prev() { var c = trail.pop(); api('/api/discover/skip/undo', 'POST', { username: c.username }).catch(function () {}); cards.unshift(c); card(); }

  // Their own card, as the next person will see it: a photo, who they are, done. The button always says the one thing left to do (founder 12-25: "super duper simple").
  function intro(c, first) {
    track('photo_ask'); if (c.username) kept.add(c, Number(filmId)); var g = me.gender || 'man', own = line || (film ? 'Up for ' + film.title : 'Up for a film tonight').slice(0, 44), last = (first ? 'Watch with ' + esc(first) : 'Done'), F = function (id, v, max, what) { return '<label class="on" for="' + id + '"><input id="' + id + '" maxlength="' + max + '" value="' + esc(v) + '" aria-label="' + what + '" autocomplete="off">' + PEN + '</label>'; };
    // what they like is always asked here (founder 12-26), with what we know already tapped
    var likes = kinds.concat((me.genres || []).filter(function (x) { return kinds.indexOf(x) < 0; })), tagsOf = function () { return likes.slice(0, 3).concat((me.languages || []).slice(0, 2)).map(function (t) { return '<span class="g">' + esc(t) + '</span>'; }).join(''); };
    // "I am" starts on the answer most members give, in plain sight above the button (founder 12-25; 28 of 43 that day)
    view('<h1 class="c">' + (first ? 'Let ' + esc(first) + ' see you' : 'Your card') + '</h1><p class="c">' + (kept.list().length ? 'Your yes to ' + esc(kept.names()) + ' is saved, and goes out with your card. ' : '') + 'Only adults looking too can see it.</p>'
      + '<article class="card mine"><div class="art pa-stage on-art">' + window.heraePerson.art({ username: auth.username, name: me.display_name || auth.username, films: art, genres: me.genres, favoriteTitles: me.favorite_titles }) + '</div><label class="photo"><span>' + CAM + 'Add a photo</span><input type="file" accept="image/*" id="f" aria-label="Add a photo"></label>'
      + '<div class="who">' + F('nm', me.display_name || auth.username, 40, 'Your name') + F('l', own, 44, 'Your line') + '<div class="why" id="tg">' + tagsOf() + '</div></div></article>'
      + '<div class="lbl">What do you like?</div><div class="chips roll" id="lk" role="group" aria-label="What do you like?">' + likes.concat(ALL.filter(function (x) { return likes.indexOf(x) < 0; })).map(function (x) { return '<button type="button" aria-pressed="' + (likes.indexOf(x) >= 0) + '">' + esc(x) + '</button>'; }).join('') + '</div>'
      + (me.gender ? '' : '<div class="chips c" id="g" role="group" aria-label="I am"><span>I am</span>' + [['woman', 'Woman'], ['man', 'Man'], ['nonbinary', 'Non-binary']].map(function (x) { return '<button type="button" data-g="' + x[0] + '" aria-pressed="' + (x[0] === g) + '">' + x[1] + '</button>'; }).join('') + '</div>')
      + '<div class="err" role="alert"></div><button class="go" id="a"></button>' + (me.adult_confirmed_at ? '' : '<p class="small">By going on you confirm you’re 18 or older.</p>') + (first1 ? '' : '<button class="go q" id="b">' + (c.username ? 'Look at someone else first' : 'Back') + '</button>'));
    var face = function (u) { var p = $('.mine'); if (!p || !u) return; p.classList.add('has'); $('.art').classList.remove('on-art'); var o = p.querySelector('.pa-over') || $('.art').appendChild(document.createElement('span')); o.className = 'pa-over'; o.innerHTML = '<img class="pa-soft" alt=""><img class="pa-pic" alt="Your photo">'; [].forEach.call(o.children, function (i) { i.src = u; }); };
    var next = function () { $('#a').textContent = !(shot || hasPhoto) ? 'Add a photo' : !likes.length ? 'Tap what you like' : last; }; next();
    $('#lk').onclick = function (e) { var b = e.target.closest('button'); if (!b) return; var t = b.textContent, i = likes.indexOf(t); if (i >= 0) likes.splice(i, 1); else if (likes.length < 12) likes.push(t); b.setAttribute('aria-pressed', likes.indexOf(t) >= 0); $('#tg').innerHTML = tagsOf(); $('.err').textContent = ''; next(); };
    if (shot) face(shot); else if (hasPhoto) api('/api/photos/mine').then(function (r) { return window.apiImage(r.photos[0].url); }).then(function (u) { if (!shot) face(u); }).catch(function () {});
    if ($('#b')) $('#b').onclick = c.username ? (filmId ? function () { cards = cards.filter(function (x) { return x.username !== c.username; }); card(); } : function () { location.replace('social.html#discover'); }) : nobody;   // their yes stays; going on is never a no to the person they chose
    if ($('#g')) $('#g').onclick = function (e) { var b = e.target.closest('button'); if (!b) return; g = b.dataset.g; this.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', x === b); }); $('.err').textContent = ''; next(); };
    $('#f').onchange = function () { var f = this.files[0]; if (!f) return; crop(f).then(function (d) { shot = d; face(d); $('.err').textContent = ''; next(); }, function () { fail({ message: 'That picture didn’t open. Try another one.' }); }); };
    $('#a').onclick = function () { var b = this, l = $('#l').value.trim() || own; if (!(shot || hasPhoto)) return $('#f').click(); if (!likes.length) { $('.err').textContent = 'Tap at least one kind of film you like.'; $('#lk button').focus(); return; } b.disabled = true;
      me.display_name = $('#nm').value.trim() || me.display_name || auth.username; me.gender = g; me.genres = likes.slice(); kinds = [];
      (shot ? api('/api/photos/mine', 'POST', { image: shot, width: 1080, height: 1350, face: true }).then(function () { shot = null; hasPhoto = true; }) : Promise.resolve())
        .then(function () { return save({ display_name: me.display_name, tagline: l, gender: g, confirm_adult: true, discoverable: true }); }).then(function () { ready = true; line = l; track('card_done');
          if (back && c.username) { kept.drop(c.username); track('back'); location.replace(back); return; }
          if (c.username) { kept.drop(c.username); kept.send(); return ask(c, b); }
          var names = kept.names(); return (names ? kept.send() : Promise.resolve([])).then(function (yes) { if (yes.length) return matched(yes[0], yes[0].id, yes[0].why); more1('You’re in', names ? 'Your yes to ' + esc(names) + ' is on its way. A few taps, and they know you better.' : 'A few taps, and people know you better.', function () { location.replace(back || 'social.html#discover'); }); }); }).catch(function (e) { b.disabled = false; fail(e); }); };
  }
  var PEN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20l1-4L16 5l3 3L8 19z"/></svg>', CAM = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l1.500-2.500h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.400"/></svg>';
  // More of them, by tapping only, when it matters most to them: right after their first yes, or once their card is up. Skipped with one tap, asked once (founder 12-25: full, good cards)
  var FREE = [['weekday_evenings', 'Weekday evenings'], ['weekend_evenings', 'Weekend evenings'], ['weekend_days', 'Weekend days'], ['late_nights', 'Late nights'], ['flexible', 'Any time']], AM = [['chatty', 'Chatty'], ['calm', 'Calm'], ['romantic', 'Romantic'], ['jokester', 'Jokester'], ['deep_talks', 'Deep talks'], ['curious', 'Curious'], ['homebody', 'Homebody'], ['adventurous', 'Adventurous']];
  function askedMore() { try { return localStorage.getItem('herae_more_asked') === auth.username; } catch (e) { return true; } }
  function more1(title, sub, then) {
    if ((me.favorite_titles || []).length >= 3 && (me.availability || []).length && (me.personality || []).length) return then();
    try { localStorage.setItem('herae_more_asked', auth.username); } catch (e) { /* asked again another day */ }
    track('more'); var loves = (me.favorite_titles || []).slice(), pick = { availability: (me.availability || []).slice(), personality: (me.personality || []).slice() };
    var row = function (k, list) { return '<div class="chips roll" data-k="' + k + '">' + list.map(function (x) { return '<button type="button" data-v="' + x[0] + '" aria-pressed="' + (pick[k].indexOf(x[0]) >= 0) + '">' + x[1] + '</button>'; }).join('') + '</div>'; };
    view('<h1 class="c">' + title + '</h1><p class="c">' + sub + '</p>' + '<label class="lbl" for="fq">Films you love</label><input type="search" id="fq" class="fq" placeholder="Search a film, series or actor" autocomplete="off" enterkeyhint="search"><div class="reel" id="fl"></div>'
      + '<div class="lbl">Free</div>' + row('availability', FREE) + '<div class="lbl">You are</div>' + row('personality', AM)
      + '<label class="pub"><input type="checkbox" id="pc"' + (me.public_card ? ' checked' : '') + '><span>Show my whole card to people who haven’t joined yet, too</span></label><div class="err" role="alert"></div><button class="go" id="a">Done</button><button class="go q" id="full">Add more about you</button>');
    var known = {}, first18 = [], reel = $('#fl'), seq = 0, keep = function (l) { l.forEach(function (f) { if (f.poster && !known[f.title]) known[f.title] = f.poster; }); return l; };
    var fill = function (l) { reel.innerHTML = l.map(function (t) { return '<button type="button" aria-pressed="' + (loves.indexOf(t) >= 0) + '" data-t="' + esc(t) + '" aria-label="' + esc(t) + '"><img src="' + esc(known[t]) + '" alt="" loading="lazy"></button>'; }).join(''); reel.scrollLeft = 0; };
    var mine = function () { return loves.filter(function (t) { return known[t]; }); }, only = function (l) { return l.filter(function (t, i) { return known[t] && l.indexOf(t) === i; }); };
    keep(art); fill(only(mine()));
    api('/api/finder/start?page=1').then(function (r) { first18 = keep(r.films || []).map(function (f) { return f.title; }).slice(0, 24); if ($('#fl') === reel && !$('#fq').value.trim()) fill(only(mine().concat(first18))); }).catch(function () { /* the search still finds them */ });
    var typing = 0; $('#fq').oninput = function () { var q = this.value.trim(), n = ++seq; clearTimeout(typing); if (q.length < 2) return fill(only(mine().concat(first18)));
      typing = setTimeout(function () { fetch('/api/public/finder/search?q=' + encodeURIComponent(q)).then(function (r) { return r.json(); }).then(function (r) { if (n !== seq || $('#fl') !== reel) return; var l = keep(r.films || []).map(function (f) { return f.title; }); if (l.length) fill(only(l)); else reel.innerHTML = '<p class="none">Nothing by that name. Try another one.</p>'; }).catch(function () { if (n === seq && $('#fl') === reel) reel.innerHTML = '<p class="none">That didn’t load. Try again.</p>'; }); }, 220); };
    $('#fq').onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); this.blur(); } };
    root.onclick = function (e) { var b = e.target.closest('[data-t], [data-v]'); if (!b) return; var k = b.dataset.t ? null : b.parentNode.dataset.k, l = k ? pick[k] : loves, v = b.dataset.t || b.dataset.v, i = l.indexOf(v), max = k === 'personality' ? 3 : 10; if (i >= 0) l.splice(i, 1); else if (l.length < max) l.push(v); else { l.shift(); l.push(v); } var on = b.parentNode.querySelectorAll('button'); [].forEach.call(on, function (x) { x.setAttribute('aria-pressed', l.indexOf(x.dataset.t || x.dataset.v) >= 0); }); };
    var put = function (b, go) { b.disabled = true; api('/api/profile/watch', 'PUT', { favorite_titles: loves, availability: pick.availability, personality: pick.personality, public_card: $('#pc').checked && (me.public_card === 1 || 2) }).then(function (r) { me = (r && r.profile) || me; go(); }).catch(function (e) { b.disabled = false; fail(e); }); };
    $('#a').onclick = function () { put(this, then); }; $('#full').onclick = function () { track('full'); put(this, function () { location.href = 'watch-profile.html?wizard=1'; }); };   // everything else a profile can say, a step at a time (founder 12-26)
  }
  function crop(file) { return new Promise(function (ok, no) { var u = URL.createObjectURL(file), i = new Image(); i.onerror = no; i.onload = function () { var k = Math.max(1080 / i.width, 1350 / i.height), c = document.createElement('canvas'); c.width = 1080; c.height = 1350; var w = i.width * k, h = i.height * k;
    c.getContext('2d').drawImage(i, (1080 - w) / 2, (1350 - h) * .35, w, h); URL.revokeObjectURL(u); var q = .86, d = c.toDataURL('image/jpeg', q); while (d.length > 1.9e6 && q > .4) { q -= .12; d = c.toDataURL('image/jpeg', q); } ok(d); }; i.src = u; }); }

  function ask(c, b) { if (b) b.disabled = true;
    return api('/api/discover/interest', 'POST', { username: c.username, film: Number(filmId) || undefined }).then(function (r) { cards.shift(); if (r.matched) matched(c, r.conversationId, r.why); else if (b && !askedMore()) { more1('Your yes is in', 'Show ' + esc(String(c.name).split(' ')[0]) + ' a little more of you.', function () { sent(c); }); } else sent(c); }).catch(function (e) { if (b) b.disabled = false; if ($('.err')) fail(e); else { cards.shift(); card(); } }); }
  // both faces, theirs opening the moment yours is in: real photos only, a letter for whoever has none
  function faces(c) { var L = function (n) { return '<i>' + esc((n || '?').trim()[0].toUpperCase()) + '</i>'; }; return '<div class="two"><b id="mine">' + L(me.display_name || auth.username) + '</b><b id="theirs">' + L(c.name) + '</b>' + HEART + '</div>'; }
  function open2(c) { var put = function (el, r) { var p = r && r.photos && r.photos[0]; return p && window.apiImage(p.url).then(function (u) { var box = $(el); if (!u || !box) return; var i = new Image(); i.alt = ''; i.onload = function () { box.appendChild(i); }; i.src = u; }); };
    api('/api/photos/mine').then(function (r) { return put('#mine', r); }).catch(function () {}); setTimeout(function () { api('/api/photos/of/' + encodeURIComponent(c.username)).then(function (r) { return put('#theirs', r); }).catch(function () {}); }, 350); }
  function chat(id) { return 'social.html#chats' + (id ? '/' + encodeURIComponent(id) : ''); }
  function matched(c, id, why) { track('matched'); window.heraeBurst && window.heraeBurst(34); var n = esc(String(c.name).split(' ')[0]); try { navigator.vibrate && navigator.vibrate([30, 60, 40]); } catch (e) { /* not supported */ }
    view('<div class="c">' + faces(c) + '<h1>You and ' + n + ' both said yes</h1><p>' + (why && why.length ? esc(why.join('. ')) + '.' : 'Say hi and pick a time.') + '</p><a class="go" href="' + chat(id) + '">Say hi to ' + n + '</a>' + (!filmId ? '<a class="go q" href="social.html#discover">Meet one more</a>' : cards.length ? '<button class="go q" id="m">Meet one more</button>' : '') + '</div>'); open2(c); if ($('#m')) $('#m').onclick = card; }
  // honest about what happens now; meanwhile the one thing that makes the night possible on this device
  function sent(c) { track('sent'); window.heraeBurst && window.heraeBurst(12); var n = esc(String(c.name).split(' ')[0]), ua = navigator.userAgent, droid = /Android/i.test(ua), phone = /Mobi|iPhone|iPad/i.test(ua);
    view('<div class="c">' + faces(c) + '<h1>Your yes is in</h1><p>If ' + n + ' says yes too, we tell you both and the chat opens. ' + (cards.length || !filmId ? 'Say yes to a few people and you won’t be waiting on one.' : '') + '</p>'
      + (!filmId ? '<a class="go" href="social.html#discover">Meet someone else</a>' : cards.length ? '<button class="go" id="m">Meet someone else</button>' : droid ? '<a class="go" href="/android?utm_source=meet">Get the app, so you’re ready</a>' : !phone ? '<a class="go" target="_blank" rel="noopener" href="https://chromewebstore.google.com/detail/kadhimjoddiaenogicbdnejoabdiimgn?utm_source=meet">Add Herae to Chrome, so you’re ready</a>' : '<a class="go" href="social.html#discover">See everyone</a>')
      + '<a class="go q" href="' + (film ? 'movie.html?id=' + filmId + '&do=together' : 'memories.html?do=invite') + '">Or watch with someone you know</a></div>'); open2(c); if ($('#m')) $('#m').onclick = card; }
  function nobody() { track('nobody'); var mine = ready ? '' : kept.names();
    var t = film ? esc(film.title) : '';   // tell me when the next one joins: bell, browser and email, all opening on that person (people-alerts.js)
    view('<div class="c"><h1>You’ve met everyone for now</h1><p>' + (t ? 'Someone new who’d watch films like ' + t + ' could join any day.' : 'Someone new who fits you could join any day.') + ' We’ll tell you the moment they do.</p>' + (mine ? '<p>Your yes to ' + esc(mine) + ' is saved. It goes out with your card.</p><button class="go" id="i">Finish my card</button>' : '') + '<button class="go' + (mine ? ' q' : '') + '" id="tell">Tell me when someone joins</button><div class="err" role="alert"></div>'
      + (trail.length ? '<button class="go q" id="p">Back to the last person</button>' : ready ? '<a class="go q" href="' + (film ? 'movie.html?id=' + filmId + '&do=together' : 'memories.html?do=invite') + '">Watch with someone you know</a>' : mine ? '' : '<button class="go q" id="i">Add my card, so they see me too</button>') + '</div>');
    if ($('#p')) $('#p').onclick = prev; if ($('#i')) $('#i').onclick = function () { join(); };
    $('#tell').onclick = function () { var b = this; b.disabled = true; var push = window.webPushState && window.enableWebPush ? window.webPushState().then(function (s) { return s === 'off' ? window.enableWebPush() : s === 'on'; }).catch(function () { return false; }) : Promise.resolve(false);
      api('/api/discover/alert', 'POST', { film: Number(filmId) || undefined }).then(function () { track('alert'); var say = function (on) { view('<div class="c"><h1>You’ll hear first</h1><p>' + (on ? 'We’ll send a notification here and an email.' : 'We’ll email you and put it in your Herae notifications.') + ' One tap opens their card.</p>' + (ready ? '<a class="go" href="' + (was || 'memories.html') + '">Done</a>' : '<button class="go" id="i">Add my card, so they see me too</button><a class="go q" href="' + (was || 'memories.html') + '">Done</a>') + '</div>'); if ($('#i')) $('#i').onclick = function () { join(); }; }; say(false); push.then(function (on) { if (on) say(true); }); }).catch(function (e) { b.disabled = false; fail(e); }); };
  }
  // nobody to ask yet: the card alone, so the next person has someone
  function join() { intro({ name: '', username: '' }, ''); }
})();
