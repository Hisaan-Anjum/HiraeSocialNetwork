// meet.js — meet.html: from a film (or a kind of film) to a real person who'd watch it, in four small steps.
(function () {
  'use strict';
  var auth = window.requireAuth(); if (!auth) return;
  var qs = new URLSearchParams(location.search), filmId = /^\d{1,9}$/.test(qs.get('film') || '') ? qs.get('film') : '';
  var back = qs.get('back') || ''; if (!/^\/(?!\/)[^\s<>"\\]*$/.test(back)) back = '';   // a page of this site, never another address
  var root = document.getElementById('v'), film = null, kinds = [], word = '', folk = [], first1 = qs.get('card') === '1', cards = [], me = null, ready = false, hasPhoto = false, line = '', shot = null;
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var $ = function (q) { return root.querySelector(q); };
  var track = function (step, more) { try { window.trackEvent && window.trackEvent('meet_step', Object.assign({ step: step, from: String(qs.get('from') || '').replace(/[^a-z_-]/g, '').slice(0, 20) }, more || {})); } catch (e) { /* best effort */ } };
  function view(html) { root.className = 'view'; root.innerHTML = html; root.style.animation = 'none'; void root.offsetWidth; root.style.animation = ''; window.scrollTo(0, 0); }
  function api(p, m, b) { return window.apiRequest(p, m ? { method: m, body: JSON.stringify(b || {}) } : undefined); }
  function fail(e) { var x = $('.err'); if (x) x.textContent = (e && e.message) || 'That didn’t work. Try again.'; }
  var HEART = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 21s-7.5-4.6-10-9.3C.3 8.200 2 4.500 5.600 4.100c2.300-.2 4.300 1 6.400 3.300 2.100-2.300 4.100-3.500 6.400-3.300 3.600.4 5.300 4.100 3.600 7.600C19.500 16.400 12 21 12 21z"/></svg>';
  try { sessionStorage.setItem('herae_gated', '1'); } catch (e) { /* storage blocked */ }   // seen: Home doesn't send them back here
  var was = ''; if (back) { try { var bu = new URL(back, location.origin); ['do', 'who', 'wf'].forEach(function (k) { bu.searchParams.delete(k); }); was = bu.pathname + bu.search; document.getElementById('later').href = was; } catch (e) { back = ''; } }   // not now: the page they came from, as it was
  if (first1) document.getElementById('later').textContent = 'Not now';
  document.getElementById('later').addEventListener('click', function () { try { localStorage.setItem('herae_setup_skipped', String(Date.now())); } catch (e) { /* fine */ } });
  var ALL = ['Drama', 'Comedy', 'Romance', 'Thriller', 'Horror', 'Sci-fi', 'Fantasy', 'Action', 'Anime', 'Crime'];
  view('<div class="spin" role="status" aria-label="Loading"></div>');

  Promise.resolve(window.heraeSeeded).then(function () { return Promise.all([fetch(filmId ? '/api/public/film/' + filmId : '/api/public/lookers').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }), api('/api/profile/watch').catch(function () { return {}; })]); }).then(function (r) {
    if (r[0] && !r[0].recommendation && r[0].meet) folk = r[0].meet.people || [];
    if (r[0] && r[0].recommendation) { film = r[0].recommendation; if (r[0].meet) { kinds = r[0].meet.genres; word = r[0].meet.word; folk = r[0].meet.people || []; } }
    me = (r[1] && r[1].profile) || {};
    var said = false; try { said = sessionStorage.getItem('herae_meet_adult') === '1'; } catch (e) { /* storage blocked */ }   // the sign-up said it above its button
    if ((me.adult_confirmed_at || said) && (kinds.length || (me.genres || []).length || filmId)) save(me.adult_confirmed_at ? {} : { confirm_adult: true }).then(first1 ? join : people, function () { who(); }); else who();
  });

  // the film they came for and its kind join what they've already said
  function save(extra) {
    var up = Object.assign({}, extra), g = (me.genres || []).slice(); kinds.forEach(function (k) { if (g.indexOf(k) < 0) g.push(k); }); up.genres = g.slice(0, 10);
    if (film) { var w = (me.watchlist || []).slice(); if (w.indexOf(film.title) < 0) w.unshift(film.title); up.watchlist = w.slice(0, 10); }
    return api('/api/profile/watch', 'PUT', up).then(function (r) { me = (r && r.profile) || me; });
  }

  function who() {
    track('who'); var pick = kinds.length ? null : (qs.get('k') || '').split(',').filter(function (x) { return ALL.indexOf(x) >= 0; });   // k: what the films they were just looking at are
    if (qs.get('from') === 'people' || first1) folk = [];   // they just saw these cards on New people
    view((folk.length ? '<div id="fan"></div>' : '') + '<h1 class="c">' + (first1 ? 'What do you like to watch?' : film ? 'Who’s watching <em>' + esc(film.title) + '</em> with you?' : 'Who’s watching with you?') + '</h1><p class="c">' + (first1 ? 'People who like the same can find you.' : 'Real members looking for someone to watch with' + (word ? ', starting with the ones who like ' + esc(word) : '') + '.') + '</p>'
      + (pick ? '<div class="lbl">' + (first1 ? 'Tap a few' : 'I feel like') + '</div><div class="chips" id="k">' + ALL.map(function (x) { return '<button type="button" aria-pressed="' + (pick.indexOf(x) >= 0) + '">' + x + '</button>'; }).join('') + '</div>' : '')
      + '<div class="err" role="alert"></div><button class="go" id="n"' + (pick && !pick.length ? ' disabled' : '') + '>I’m 18 or older, ' + (first1 ? 'next' : 'show me') + '</button>');
    if (folk.length) window.heraeFan($('#fan'), folk, function () { var b = $('#n'); if (!b.disabled) b.click(); else $('#k button').focus(); });
    if (pick) $('#k').onclick = function (e) { var b = e.target.closest('button'); if (!b) return; var t = b.textContent, i = pick.indexOf(t); if (i < 0) pick.push(t); else pick.splice(i, 1); b.setAttribute('aria-pressed', i < 0); $('#n').disabled = !pick.length; };
    $('#n').onclick = function () { var b = this; b.disabled = true; if (pick) kinds = pick; save({ confirm_adult: true }).then(first1 ? join : people).catch(function (e) { fail(e); b.disabled = false; }); };
  }

  var seen = [], trail = [], more = false, coming = null;   // nobody comes round twice, and one tap brings the last person back (founder 12-24)
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function deal(one, n) { n = n || 0; return Promise.race([api('/api/discover/first?' + (filmId ? 'film=' + filmId : '') + (one ? '&first=' + encodeURIComponent(one) : '') + (seen.length ? '&seen=' + seen.slice(-200).map(encodeURIComponent).join(',') : '')), wait(9000 + n * 5000).then(function () { throw new Error('That didn’t load. Try again.'); })]).catch(function (e) { if (n >= 2 || (e && e.code)) throw e; return wait(500 + n * 1200).then(function () { return deal(one, n + 1); }); }); }
  function ahead() { if (!more || coming || cards.length > 2) return coming; seen = seen.concat(cards.map(function (c) { return c.username; }).filter(function (u) { return seen.indexOf(u) < 0; })); coming = deal().then(function (r) { coming = null; more = !!r.more && r.cards.length > 0; cards = cards.concat(r.cards.filter(function (c) { return seen.indexOf(c.username) < 0; })); return true; }).catch(function () { coming = null; return false; }); return coming; }
  function people() { var y0 = qs.get('yes'); return deal(y0).then(function (r) { cards = r.cards || []; more = !!r.more; ready = r.ready; hasPhoto = r.hasPhoto; line = r.tagline;
    var y = qs.get('yes'), at = y ? cards.findIndex(function (c) { return c.username === y; }) : -1; qs.delete('yes');   // chosen in the sheet on a film or post (watchWith.js)
    if (at >= 0) { var c = cards.splice(at, 1)[0]; cards.unshift(c); if (!ready) { track('yes'); return intro(c, String(c.name).split(' ')[0]); } } card(); }).catch(function (e) { if (e && e.code === 'who') who(); else { view('<div class="c"><h1>That didn’t load</h1><p>Check your connection and try again.</p><button class="go" id="a">Try again</button></div>'); $('#a').onclick = people; } }); }

  function card() {
    var c = cards[0], load = ahead(); if (!c && load) { view('<div class="spin" role="status" aria-label="Loading"></div>'); return load.then(function (ok) { if (ok || cards.length) return card(); view('<div class="c"><h1>That didn’t load</h1><p>Your connection dropped for a moment.</p><button class="go" id="a">Try again</button></div>'); $('#a').onclick = card; }); }
    if (!c) return nobody(); if (seen.indexOf(c.username) < 0) seen.push(c.username);
    track(c.wide ? 'card_wide' : 'card'); var first = String(c.name).split(' ')[0];
    view((c.wide ? '<p class="wide">' + (film ? 'That’s everyone for <i>' + esc(film.title) + '</i>. Here’s who’s closest to you.' : 'We looked further. Here’s who’s closest to you.') + '</p>' : '') + '<article class="card"><div class="art"></div>' + (trail.length ? '<button type="button" class="prev" id="p" aria-label="Back to ' + esc(String(trail[trail.length - 1].name).split(' ')[0]) + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>' : '')
      + '<div class="who"><h2>' + esc(c.name) + '</h2>' + '<p>' + esc(c.about || 'Looking for a watch buddy') + '</p>' + '<div class="why">' + (c.why || []).slice(0, 2).map(function (w) { return '<span>' + esc(w) + '</span>'; }).join('') + (c.online ? '<span>Here now</span>' : '') + (c.genres || []).slice(0, 3).map(function (g) { return '<span class="g">' + esc(g) + '</span>'; }).join('') + '</div></div></article>'
      + '<button class="go" id="y">Watch with ' + esc(first) + '</button><button class="go q" id="s">' + 'Someone else' + '</button>');
    var step = window.heraePerson.stage($('.card .art'), c, { photos: (c.photos || []).map(function (p) { return p.url; }) });
    if ($('#p')) $('#p').onclick = function (e) { e.stopPropagation(); prev(); };
    $('.card').onclick = function (e) { var r = this.getBoundingClientRect(); step(e.clientX < r.left + r.width / 2 ? -1 : 1); };
    $('#s').onclick = function () { this.disabled = true; $('.card').classList.add('out'); api('/api/discover/skip', 'POST', { username: c.username }).catch(function () {}); setTimeout(function () { trail.push(cards.shift()); card(); }, 230); };
    $('#y').onclick = function () { track('yes'); if (ready) ask(c, this); else intro(c, first); };
  }

  function prev() { var c = trail.pop(); api('/api/discover/skip/undo', 'POST', { username: c.username }).catch(function () {}); cards.unshift(c); card(); }

  function intro(c, first) {
    track('photo_ask'); var g = me.gender || '', both = hasPhoto ? '' : ' The photo is your profile picture too, until you pick another.', own = line || (film ? 'Up for ' + film.title : 'Up for a film tonight');
    view((first1 ? '<h1>Your card</h1><p>One photo and one line, so someone who loves the same films can say yes to watching with you. Only adults on Herae who are also looking see it.' + both + '</p>' : '<h1>Let ' + esc(first) + ' see who’s asking</h1><p>One photo and one line. Only adults on Herae who are also looking see your card.' + both + '</p>')
      + '<label class="photo' + (hasPhoto ? ' has' : '') + '"><span>' + (hasPhoto ? 'Photo added' : 'Add a photo') + '</span><input type="file" accept="image/*" id="f" aria-label="Add a photo"></label>'
      + (me.gender ? '' : '<div class="lbl">I am</div><div class="chips" id="g">' + [['woman', 'A woman'], ['man', 'A man'], ['nonbinary', 'Non-binary']].map(function (x) { return '<button type="button" data-g="' + x[0] + '" aria-pressed="false">' + x[1] + '</button>'; }).join('') + '</div>')
      + '<label class="lbl" for="l">Your line</label><input class="line" id="l" maxlength="44" value="' + esc(own.slice(0, 44)) + '"><label class="pub"><input type="checkbox" id="pc"' + (me.public_card ? ' checked' : '') + '><span>Also show my card to people who haven’t joined yet. More people see you. Turn it off any time.</span></label><div class="err" role="alert"></div><button class="go" id="a"' + (hasPhoto ? '' : ' disabled') + '>' + (first1 ? 'Save, and keep picking' : 'Watch with ' + esc(first)) + '</button><button class="go q" id="b">Back</button>');
    if (hasPhoto) api('/api/photos/mine').then(function (r) { return window.apiImage(r.photos[0].url); }).then(function (u) { var p = $('.photo'); if (!u || !p || shot) return; var i = new Image(); i.alt = 'Your photo'; i.src = u; p.insertBefore(i, $('#f')); }).catch(function () {});
    $('#b').onclick = card; var can = function () { $('#a').disabled = !((shot || hasPhoto) && g); }; can();
    if ($('#g')) $('#g').onclick = function (e) { var b = e.target.closest('button'); if (!b) return; g = b.dataset.g; this.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', x === b); }); can(); };
    $('#f').onchange = function () { var f = this.files[0]; if (!f) return; crop(f).then(function (d) { shot = d; var p = $('.photo'); p.classList.add('has'); var i = p.querySelector('img') || p.appendChild(new Image()); i.alt = 'Your photo'; i.src = d; p.appendChild($('#f')); $('.err').textContent = ''; can(); }, function () { fail({ message: 'That picture didn’t open. Try another one.' }); }); };
    $('#a').onclick = function () { var b = this, l = $('#l').value.trim(); if (!l) { fail({ message: 'Write one short line first.' }); $('#l').focus(); return; } b.disabled = true;
      (shot ? api('/api/photos/mine', 'POST', { image: shot, width: 1080, height: 1350, face: true }).then(function () { shot = null; hasPhoto = true; }) : Promise.resolve())
        .then(function () { return api('/api/profile/watch', 'PUT', { tagline: l, gender: g, public_card: $('#pc').checked, discoverable: true }); }).then(function () { ready = true; line = l; if (back && (c.username || first1)) { track('back'); location.replace(back); return; } return ask(c, b); }).catch(function (e) { b.disabled = false; fail(e); }); };
  }
  function crop(file) { return new Promise(function (ok, no) { var u = URL.createObjectURL(file), i = new Image(); i.onerror = no; i.onload = function () { var k = Math.max(1080 / i.width, 1350 / i.height), c = document.createElement('canvas'); c.width = 1080; c.height = 1350; var w = i.width * k, h = i.height * k;
    c.getContext('2d').drawImage(i, (1080 - w) / 2, (1350 - h) * .35, w, h); URL.revokeObjectURL(u); var q = .86, d = c.toDataURL('image/jpeg', q); while (d.length > 1.9e6 && q > .4) { q -= .12; d = c.toDataURL('image/jpeg', q); } ok(d); }; i.src = u; }); }

  function ask(c, b) { if (b) b.disabled = true;
    return api('/api/discover/interest', 'POST', { username: c.username, film: Number(filmId) || undefined }).then(function (r) { cards.shift(); if (r.matched) matched(c, r.conversationId, r.why); else sent(c); }).catch(function (e) { if (b) b.disabled = false; if ($('.err')) fail(e); else { cards.shift(); card(); } }); }
  // both faces, theirs opening the moment yours is in: real photos only, a letter for whoever has none
  function faces(c) { var L = function (n) { return '<i>' + esc((n || '?').trim()[0].toUpperCase()) + '</i>'; }; return '<div class="two"><b id="mine">' + L(me.display_name || auth.username) + '</b><b id="theirs">' + L(c.name) + '</b>' + HEART + '</div>'; }
  function open2(c) { var put = function (el, r) { var p = r && r.photos && r.photos[0]; return p && window.apiImage(p.url).then(function (u) { var box = $(el); if (!u || !box) return; var i = new Image(); i.alt = ''; i.onload = function () { box.appendChild(i); }; i.src = u; }); };
    api('/api/photos/mine').then(function (r) { return put('#mine', r); }).catch(function () {}); setTimeout(function () { api('/api/photos/of/' + encodeURIComponent(c.username)).then(function (r) { return put('#theirs', r); }).catch(function () {}); }, 350); }
  function chat(id) { return 'social.html#chats' + (id ? '/' + encodeURIComponent(id) : ''); }
  function matched(c, id, why) { track('matched'); window.heraeBurst && window.heraeBurst(34); var n = esc(String(c.name).split(' ')[0]); try { navigator.vibrate && navigator.vibrate([30, 60, 40]); } catch (e) { /* not supported */ }
    view('<div class="c">' + faces(c) + '<h1>You and ' + n + ' both said yes</h1><p>' + (why && why.length ? esc(why.join('. ')) + '.' : 'Say hi and pick a time.') + '</p><a class="go" href="' + chat(id) + '">Say hi to ' + n + '</a>' + (cards.length ? '<button class="go q" id="m">Meet one more</button>' : '') + '</div>'); open2(c); if ($('#m')) $('#m').onclick = card; }
  // honest about what happens now; meanwhile the one thing that makes the night possible on this device
  function sent(c) { track('sent'); window.heraeBurst && window.heraeBurst(12); var n = esc(String(c.name).split(' ')[0]), ua = navigator.userAgent, droid = /Android/i.test(ua), phone = /Mobi|iPhone|iPad/i.test(ua);
    view('<div class="c">' + faces(c) + '<h1>Your yes is in</h1><p>If ' + n + ' says yes too, we tell you both and the chat opens. ' + (cards.length ? 'Say yes to a few people and you won’t be waiting on one.' : '') + '</p>'
      + (cards.length ? '<button class="go" id="m">Meet ' + 'someone else' + '</button>' : droid ? '<a class="go" href="/android?utm_source=meet">Get the app, so you’re ready</a>' : !phone ? '<a class="go" target="_blank" rel="noopener" href="https://chromewebstore.google.com/detail/kadhimjoddiaenogicbdnejoabdiimgn?utm_source=meet">Add Herae to Chrome, so you’re ready</a>' : '<a class="go" href="social.html#discover">See everyone</a>')
      + '<a class="go q" href="' + (film ? 'movie.html?id=' + filmId + '&do=together' : 'memories.html?do=invite') + '">Or watch with someone you know</a></div>'); open2(c); if ($('#m')) $('#m').onclick = card; }
  function nobody() { track('nobody');
    var t = film ? esc(film.title) : '';   // tell me when the next one joins: bell, browser and email, all opening on that person (people-alerts.js)
    view('<div class="c"><h1>You’ve met everyone for now</h1><p>' + (t ? 'Someone new who’d watch films like ' + t + ' could join any day.' : 'Someone new who fits you could join any day.') + ' We’ll tell you the moment they do.</p><button class="go" id="tell">Tell me when someone joins</button><div class="err" role="alert"></div>'
      + (trail.length ? '<button class="go q" id="p">Back to the last person</button>' : ready ? '<a class="go q" href="' + (film ? 'movie.html?id=' + filmId + '&do=together' : 'memories.html?do=invite') + '">Watch with someone you know</a>' : '<button class="go q" id="i">Add my card, so they see me too</button>') + '</div>');
    if ($('#p')) $('#p').onclick = prev; if ($('#i')) $('#i').onclick = function () { join(); };
    $('#tell').onclick = function () { var b = this; b.disabled = true; var push = window.webPushState && window.enableWebPush ? window.webPushState().then(function (s) { return s === 'off' ? window.enableWebPush() : s === 'on'; }).catch(function () { return false; }) : Promise.resolve(false);
      api('/api/discover/alert', 'POST', { film: Number(filmId) || undefined }).then(function () { track('alert'); var say = function (on) { view('<div class="c"><h1>You’ll hear first</h1><p>' + (on ? 'We’ll send a notification here and an email.' : 'We’ll email you and put it in your Herae notifications.') + ' One tap opens their card.</p>' + (ready ? '<a class="go" href="' + (was || 'memories.html') + '">Done</a>' : '<button class="go" id="i">Add my card, so they see me too</button><a class="go q" href="' + (was || 'memories.html') + '">Done</a>') + '</div>'); if ($('#i')) $('#i').onclick = function () { join(); }; }; say(false); push.then(function (on) { if (on) say(true); }); }).catch(function (e) { b.disabled = false; fail(e); }); };
  }
  // nobody to ask yet: the card alone, so the next person has someone
  function join() { intro({ name: 'the next person', username: '', photoCount: 0 }, 'the next person'); $('#b').onclick = first1 ? function () { who(); } : nobody; }
  var ask0 = ask; ask = function (c, b) { return c.username ? ask0(c, b) : Promise.resolve().then(nobody); };
})();
