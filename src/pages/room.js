// room.js — a night in the web page itself, on any phone or laptop, nothing to install (founder 12-21). The server
// (server/src/rooms.js) holds the one truth: which video, playing or not, and where; this page follows it and sends what the
// person does with YouTube's own controls. With no ?with= it is the lobby: send your link, and it opens when they arrive.
'use strict';

import { escapeHtml as esc } from '../lib/util.js';
import { mountPlanNext } from '../components/planNext.js';
import { PICKS } from '../lib/roomPicks.js';
import { startTogether } from '../components/watchLink.js';

const $ = (id) => document.getElementById(id);
const root = $('rm');
const GUEST_KEY = 'herae_guest';   // a guest pass is used here only: the rest of the site needs a full account
let guest = (() => { try { const g = JSON.parse(localStorage.getItem(GUEST_KEY) || 'null'); return g && g.token ? g : null; } catch (e) { return null; } })();
const params = new URLSearchParams(location.search);
const other = String(params.get('with') || '').toLowerCase();
// A guest pass is for its host's room, or for whoever its owner invites when they started the night themselves (guest.url);
// a full account wins everywhere else.
const pick1 = () => (guest && (guest.url || guest.host === other) && !(getAuth() && getAuth().token) ? guest : getAuth());
let auth = pick1(); let isGuest = !!auth && auth === guest;
const myLink = () => (isGuest ? Promise.resolve(guest.url ? { url: guest.url } : null) : window.getMyInvite().catch(() => null));
// "friend12" is a name we made up: to the other person it's just their person.
const called = (u) => (/^friend\d*(_\w{4})?$/.test(u) ? 'your person' : u); const cap = (t) => t[0].toUpperCase() + t.slice(1); const name = called(other);

const request = (path, body) => fetch(getSavedServerUrl().replace(/\/+$/, '') + path, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth.token}` }, body: body ? JSON.stringify(body) : undefined })
  .then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'Something went wrong.'); return d; });

// ?v=<YouTube id>&t=<title>: what they were looking at when they tapped "Watch this with someone"; it plays once both are in.
const FIRST = 'rm_first'; if (/^[A-Za-z0-9_-]{11}$/.test(params.get('v') || '')) sessionStorage.setItem(FIRST, JSON.stringify({ id: params.get('v'), title: (params.get('t') || '').slice(0, 120) }));
const first = () => { try { return JSON.parse(sessionStorage.getItem(FIRST) || 'null'); } catch (e) { return null; } };
const heading = () => (first() && first().title ? `Watch “${esc(first().title)}” together` : 'Watch together right now');

// Every step is counted, guests too (trackEvent only knows full accounts): where people stop is how the next leak is found.
const note = (action) => { if (auth) request('/api/analytics/event', { name: 'room', props: { action, phone: /Mobi|Android/i.test(navigator.userAgent) } }).catch(() => {}); };

/** One tap to send the link the way they already talk. */
const inviteText = (url) => `Watch something with me? Tap this, it plays for both of us: ${url}?room=1`;
function shareLink(url, name) {
  const text = inviteText(url);
  note('share'); try { if (!isGuest) trackEvent('partner_invite_sent', { via: 'room' }); } catch (e) { /* never blocks */ }
  if (navigator.share) return navigator.share({ text }).catch(() => {});
  return navigator.clipboard.writeText(text).then(() => { const b = $('rmShare'); if (b) { b.textContent = 'Link copied'; setTimeout(() => { b.textContent = name; }, 2000); } }).catch(() => window.prompt('Copy your link:', `${url}?room=1`));
}

const shareText = (text) => (navigator.share ? navigator.share({ text }) : navigator.clipboard.writeText(text).then(() => { $('rmLine').textContent = 'Copied. Paste it to them.'; })).catch(() => {});

/** Nobody signed in: one tap makes a link, and both watch without an account (12-22). An email at the end keeps the night. */
function start() {
  root.innerHTML = `<section class="rm-lobby"><h1>${heading()}</h1><p>You get a link to send. The moment your person taps it, you’re both watching the same thing. Any phone or laptop, nothing to install, no account.</p>
    <button type="button" class="rm-btn" id="rmStart">Get my link</button><a class="rm-btn quiet" href="/login.html">I have an account</a><p class="rm-line" role="status" id="rmLine"></p>${HELP}</section>`;
  const go = async () => {
    const b = $('rmStart'); if (b.disabled) return; b.disabled = true; b.textContent = 'Getting your link…';
    try {
      const r = await fetch(getSavedServerUrl().replace(/\/+$/, '') + '/api/guest/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ devices: typeof deviceIds === 'function' ? deviceIds() : undefined }) });
      const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'That didn’t work. Try again.');
      guest = { token: d.token, username: d.username, url: d.url }; localStorage.setItem(GUEST_KEY, JSON.stringify(guest)); auth = guest; isGuest = true;
      history.replaceState(null, '', '/room.html'); lobby();
    } catch (e) { b.disabled = false; b.textContent = 'Get my link'; $('rmLine').textContent = e.message; }
  };
  $('rmStart').onclick = go; if (params.get('go') === '1') go();   // they already tapped "Watch together now" to come here
}

async function lobby() {
  let lapsed = false;
  const [invite, list] = await Promise.all([myLink(), request('/api/contacts').catch(() => { lapsed = isGuest; return { contacts: [] }; })]);
  if (lapsed) { root.innerHTML = `<section class="rm-lobby"><h1>Your guest day is over</h1><div id="rmEnd"></div>${HELP}</section>`; return keepForm($('rmEnd')); }
  const people = (list.contacts || []).filter((c) => !c.official); const known = new Set(people.map((c) => c.username));
  root.innerHTML = `<section class="rm-lobby"><h1>${heading()}</h1>
    <p>${people.length ? 'Pick who’s watching with you, or send someone new your link.' : 'Send your person your link and stay here. The moment they tap it, you’re both in.'} Works on any phone or laptop, with nothing to install.</p>
    ${invite ? `<button type="button" class="rm-btn" id="rmShare">Send your link</button><a class="rm-btn quiet" href="https://wa.me/?text=${encodeURIComponent(inviteText(invite.url))}" target="_blank" rel="noopener" id="rmWa">WhatsApp</a>` : ''}
    <div class="rm-friends">${people.slice(0, 12).map((c) => `<a class="rm-btn quiet" href="/room.html?with=${encodeURIComponent(c.username)}">${esc(cap(called(c.username)))}${c.online ? ' <span class="rm-dot on"></span>' : ''}</a>`).join('')}</div>
    <p class="rm-line" role="status" id="rmLine">${invite ? 'Waiting for your person…' : ''}</p>${HELP}</section>`;
  if (invite) { $('rmShare').onclick = () => shareLink(invite.url, 'Send your link'); $('rmWa').onclick = () => { note('whatsapp'); try { if (!isGuest) trackEvent('partner_invite_sent', { via: 'room_whatsapp' }); } catch (e) { /* fine */ } }; }
  note('lobby');
  // Someone new accepted the link: into the room with them. Asked on return too (they were in WhatsApp sending it).
  const look = async () => {
    if (document.hidden) return;
    const now = await request('/api/contacts').catch(() => null);
    const fresh = now && (now.contacts || []).find((c) => !known.has(c.username) && !c.official);
    if (fresh) location.replace(`/room.html?with=${encodeURIComponent(fresh.username)}`);
  };
  setInterval(look, 4000); document.addEventListener('visibilitychange', look);
}

// founder 12-22: iPhone people hear that their app is coming, wherever they are in the room
const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const SOON = IOS ? '<p class="rm-soon"><b>Herae for iPhone is coming soon.</b> Netflix and the rest, on your phone, in step. We’re building it now.</p>' : '';
const HELP = SOON + '<p class="rm-help">Stuck? <a href="mailto:admin.herae@gmail.com">admin.herae@gmail.com</a> or <a href="https://ig.me/m/heraeapp" target="_blank" rel="noopener">message us on Instagram</a></p>';

/** A guest keeps the night: one email field, no password. */
let kept = false;
function keepForm(el, minutes) {
  note('keep_shown');
  el.innerHTML = `<section class="rm-end"><h2>${minutes ? `${minutes} minute${minutes === 1 ? '' : 's'} together with ${esc(name)}` : 'Keep your nights'}</h2><p>Add your email to keep it and watch together again any time. Nothing else to fill in.</p>
    <form class="rm-form" id="rmKeep"><input type="email" id="rmEmail" placeholder="your email" aria-label="Your email" autocomplete="email" required><button class="rm-btn" type="submit">Keep it</button></form><p class="rm-line" id="rmKeepMsg" role="status"></p></section>`;
  $('rmKeep').onsubmit = async (e) => {
    e.preventDefault(); const b = $('rmKeep').querySelector('button'); b.disabled = true;
    try { const r = await request('/api/guest/claim', { email: $('rmEmail').value, quick: true }); localStorage.removeItem(GUEST_KEY); kept = true; note('kept'); setAuth({ token: r.token, username: r.username, serverUrl: getSavedServerUrl() }); el.innerHTML = '<section class="rm-end"><h2>Kept. This is your Herae now.</h2><a class="rm-btn" href="/memories.html">Open Herae</a></section>'; } catch (x) { $('rmKeepMsg').textContent = x.message; b.disabled = false; }
  };
}

function room() {
  root.classList.add('is-room'); $('rmLeave').hidden = false;
  root.innerHTML = `<div class="rm-main"><div class="rm-stage" id="rmStage"><div class="rm-cover" id="rmCover"><h1>Opening your room…</h1></div></div></div>
    <div class="rm-side rm-pad"><div class="rm-line" id="rmLine" role="status"></div>
      <div class="rm-acts"><button type="button" class="rm-btn" id="rmSound" hidden>Turn on the sound</button><button type="button" class="rm-btn quiet" id="rmCall">Start a video call</button>${isGuest && !guest.url ? '' : `<button type="button" class="rm-btn quiet" id="rmShare">Send ${esc(name)} the link</button>`}</div>
      <p class="rm-line" id="rmCallLine" role="status" hidden></p><div class="rm-tiles" id="rmTiles" hidden><video id="rmThem" playsinline autoplay></video><video id="rmMe" class="mine" playsinline autoplay muted></video></div>
      <section class="rm-chat" aria-label="Chat"><div class="rm-log" id="rmLog" aria-live="polite"></div><form class="rm-form" id="rmForm"><input id="rmText" maxlength="400" placeholder="Say something" aria-label="Message" autocomplete="off"><button class="rm-btn" type="submit">Send</button></form></section></div>
    <div class="rm-main rm-pad"><div id="rmEnd"></div>
      <form class="rm-form" id="rmPaste"><input id="rmUrl" inputmode="url" placeholder="Paste any YouTube link" aria-label="YouTube link" autocomplete="off"><button class="rm-btn" type="submit">Watch</button></form>
      <p class="rm-help rm-what">Almost anything on YouTube works: copy its link and paste it above. Netflix and the rest need Herae on a laptop or an Android phone, on both sides.</p>
      <div id="rmPicks">${PICKS.map((r) => `<h2>${esc(r.name)}</h2><div class="rm-row">${r.items.map(([id, title, mins]) => `<button type="button" class="rm-pick" data-id="${id}" data-title="${esc(title)}"><img src="https://i.ytimg.com/vi/${id}/mqdefault.jpg" alt="" loading="lazy">${esc(title)}<small>${mins} min</small></button>`).join('')}</div>`).join('')}</div>${HELP}</div>`;

  let ws = null, opened = false, tries = 0, over = false, lag = 0.05;
  let S = null, here = [], blocked = false;   // S: the server's last word, with when it arrived
  const now = () => performance.now() / 1000;
  const target = () => (S.playing ? S.pos + (now() - S.recv) + lag : S.pos);
  const tell = (o) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };
  const line = (t) => { $('rmLine').textContent = t; };
  const together = () => here.includes(other);

  // ── the socket, or the same thing over ordinary requests (server/src/rooms.js, Line) ──
  let viaHttp = false, heard = 0;   // heard: when anything last came in
  function httpLine(q) {
    const cid = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join(''); const stop = new AbortController(); let sent = Promise.resolve();
    const url = `${getSavedServerUrl().replace(/\/+$/, '')}/api/room/`; const headers = { Authorization: `Bearer ${auth.token}`, 'Content-Type': 'application/json' };
    const l = { readyState: 0, close: () => stop.abort(),
      send(s) { sent = sent.then(() => fetch(`${url}send`, { method: 'POST', headers, body: `{"cid":"${cid}","m":${s}}` })).then((r) => { if (r.status === 404) stop.abort(); }).catch(() => {}); } };   // in order, one after another
    (async () => {
      let code = 1006;
      try {
        const r = await fetch(`${url}stream?cid=${cid}&${q}`, { headers, signal: stop.signal, cache: 'no-store' });
        if (r.status === 401) code = 4003; if (!r.ok) throw new Error('refused');
        const rd = r.body.getReader(), dec = new TextDecoder(); let buf = ''; l.readyState = 1; l.onopen();
        for (;;) {
          const { done, value } = await rd.read(); if (done) break;
          buf += dec.decode(value, { stream: true }); const parts = buf.split('\n'); buf = parts.pop();
          for (const p of parts) if (p) { const m = JSON.parse(p); if (m.type === '_close') code = m.code; else l.onmessage({ data: p }); }
        }
      } catch (e) { /* closed or cut off: the same as a dropped socket */ }
      l.readyState = 3; l.onclose({ code });
    })();
    return l;
  }
  function connect() {
    const base = getSavedServerUrl().replace(/^http/, 'ws').replace(/\/+$/, '');
    const q = `with=${encodeURIComponent(other)}${opened ? '&re=1' : ''}`;
    ws = viaHttp ? httpLine(q) : new WebSocket(`${base}/ws?role=room&${q}`, ['herae.v1', `tok.${auth.token}`]);
    const mine = ws;
    // Some networks let pages through but not WebSockets (12-23: two phones waited for each other in the same room).
    const useHttp = () => { viaHttp = true; note('ws_blocked'); connect(); try { mine.close(); } catch (e) { /* never opened */ } };
    if (!viaHttp) setTimeout(() => { if (mine === ws && !over && !document.hidden && mine.readyState === 0) useHttp(); }, 4000);
    ws.onopen = () => { opened = true; tries = 0; heard = now(); tell(S && S.video ? { type: 'resume', video: S.video, playing: S.playing, pos: target(), rev: S.rev, sid: S.sid } : { type: 'resume' }); tell({ type: 'ping', t: now() }); };
    ws.onmessage = (e) => { if (mine === ws) { heard = now(); onMessage(JSON.parse(e.data)); } };
    ws.onclose = (e) => {
      if (mine !== ws || over) return;
      if (!opened && !viaHttp && !document.hidden && e.code === 1006) return useHttp();
      if (e.code === 4009) { over = true; cover('This room is open in another tab', 'Carry on there, or take it back here.', 'Watch here', () => location.reload()); return; }
      if (e.code === 4010) { over = true; cover(`You and ${name} aren’t connected yet`, 'Send them your link first. The moment they tap it, you’re both in.', 'Send your link', () => { location.href = '/room.html'; }); return; }
      if (e.code === 4003 || e.code === 4007 || e.code === 4001) { over = true; signedOut(); return; }
      line('Reconnecting…'); setTimeout(connect, Math.min(8000, 500 * 2 ** tries++));
    };
  }
  // A line can die without closing (a phone back from WhatsApp, a carrier's proxy): the page sat there, its taps going nowhere, until the night was
  // over (12-25, two nights of one couple). Every ping is answered, so silence means it is dead: a new line, at once.
  const alive = (since) => { if (over || document.hidden || !ws || ws.readyState !== 1 || heard >= since) return true; const dead = ws; line('Reconnecting…'); tries = 0; connect(); try { dead.close(); } catch (e) { /* gone already */ } return false; };
  setInterval(() => { if (alive(now() - 19)) tell({ type: 'ping', t: now() }); }, 8000);
  let closing = false; addEventListener('pageshow', () => { closing = false; });   // closed is not stepped away: the server waits 1 minute for one, 5 for the other
  addEventListener('pagehide', () => { closing = true; tell({ type: 'away', away: false }); });
  document.addEventListener('visibilitychange', () => {
    tell({ type: 'away', away: document.hidden && !closing });
    if (document.hidden || over) return;
    if (ws && ws.readyState > 1) { tries = 0; connect(); } else if (alive(now() - 19)) { const asked = now(); tell({ type: 'ping', t: asked }); setTimeout(() => alive(asked), 5000); follow(); }   // the phone paused it in the background: back in step
  });

  function onMessage(m) {
    if (m.type === 'pong') { lag = Math.min(1, Math.max(0, (now() - m.t) / 2)); return; }
    if (m.type === 'who') { const was = together(); here = m.here; who(); if (together() && S && !S.video) playFirst(); if (together() && !was) { line(''); rtcPeerBack(); } if (!together() && was) rtcPeerGone(); return; }
    if (m.type === 'state') { S = { ...m, recv: now() }; blocked = false; root.classList.toggle('has-video', !!m.video); if (!m.video && together()) playFirst(); follow(m.by); return; }
    if (m.type === 'chat') return say(m.from, m.text);
    if (m.type === 'rtc') return onRtc(m.data).catch(() => {});
    if (m.type === 'away') { if (together()) line(m.away ? `${cap(name)} stepped away for a second` : ''); return; }
    if (m.type === 'blocked') return onBlocked(m);
    if (m.type === 'ended') return ended(m.minutes);
  }
  const playFirst = () => { const f = first(); if (f && !blocked) { sessionStorage.removeItem(FIRST); tell({ type: 'load', id: f.id, title: f.title }); } };
  function who() {
    $('rmDot').classList.toggle('on', together());
    $('rmWho').textContent = together() ? `You and ${name}` : `Waiting for ${name}`;
    if ($('rmShare')) $('rmShare').hidden = together();   // 12-27: tapped with both in the room; on a phone it put the page to sleep and ended the night
    if (!S || !S.video) emptyCover();
  }
  function emptyCover() {
    // 12-23 to 12-26: six people sat here together and one ever chose something from the rows below. One tap starts it for both.
    // 2 January: someone left after 27 seconds to look for a film; whole films were a row further down and nothing said so.
    if (together()) { const [id, , mins] = PICKS[0].items[1]; cover('You’re both here', 'YouTube plays here for you both, whole films too.', `Play a ${mins}-minute short`, () => root.querySelector(`.rm-pick[data-id="${id}"]`).click(),
      'Whole films', () => { note('films'); $('rmPicks').querySelectorAll('h2')[1].scrollIntoView({ behavior: 'smooth' }); }); }
    // Sending the link puts their page to sleep behind WhatsApp: the one who arrives can call them back (12-23)
    else if (isGuest && !guest.url) cover(`Waiting for ${name}`, 'They may still be in their messages. Tell them you’re in, then pick something below.', `Tell ${name} you’re here`, () => { note('call_back'); shareText('I’m in! Go back to the Herae page and it starts for both of us.'); });
    else cover(`Waiting for ${name}`, isGuest ? 'They’ll be here in a moment. Pick something meanwhile.' : `We’ve told ${name} you’re here. Pick something meanwhile, or send them the link.`);
  }
  function cover(title, text, button, act, second, act2) {
    const c = $('rmCover'); c.hidden = false;
    c.innerHTML = `<h1>${esc(title)}</h1>${text ? `<p>${esc(text)}</p>` : ''}<div class="rm-acts">${button ? `<button type="button" class="rm-btn">${esc(button)}</button>` : ''}${second ? `<button type="button" class="rm-btn quiet">${esc(second)}</button>` : ''}</div>`;
    const b = c.querySelectorAll('button'); if (button) b[0].onclick = act; if (second) b[1].onclick = act2;
  }
  function signedOut() {
    if (!isGuest) return cover('Please sign in again', '', 'Sign in', () => { sessionStorage.setItem('moments_return_to', location.pathname + location.search); location.href = '/login.html'; });
    cover('Your guest pass has ended', 'It lasts a day. Keep your nights with your email below, or open their link again.'); keepForm($('rmEnd'));
  }
  function onBlocked(m) {
    blocked = true; const me = m.who === auth.username; pauseVideo();
    if (m.reason === 'busy') return cover(`${me ? 'You’re' : `${cap(called(m.who))} is`} already in a night with Herae open`, 'Finish that one first, then come back here.', 'Try again', () => location.reload());
    if (m.reason === 'verify') return cover(me ? 'Confirm your email to keep watching' : `${cap(called(m.who))} needs to confirm their email`, me ? 'We sent you a link when you signed up. One tap and you’re back.' : 'One tap on the link we sent them, then you’re both in.', 'Try again', () => location.reload());
    cover(me ? 'Your free hours for this month are used up' : `${cap(called(m.who))}’s free hours for this month are used up`, 'They come back on the 1st. Or carry on tonight with Herae Together: one plan covers you both.', isGuest ? '' : 'See Together', () => { location.href = '/upgrade.html'; });
  }

  // ── YouTube's player ──
  let P = null, ready = false, loaded = '', state = -1, sentReady = false, last = null, fixAt = 0, fixGap = 8, startAt = 0;
  const cur = () => { try { return P.getCurrentTime() || 0; } catch (e) { return 0; } };
  const pauseVideo = () => { if (ready) P.pauseVideo(); };
  // soon: a jump the other person made is checked 2 s later, not after the usual wait (12-22: YouTube's iPhone player lands a seek ~2 s off)
const seek = (t, soon) => { last = null; fixAt = soon ? now() - fixGap + 2 : now(); P.seekTo(Math.max(0, t), true); };
  let api = null;
  const loadApi = () => (api ||= new Promise((ok) => { window.onYouTubeIframeAPIReady = ok; const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; document.head.append(s); }));
  async function load(id, at) {
    loaded = id; sentReady = false; last = null; state = -1; startAt = now(); $('rmCover').hidden = true; if (!$('rmKeep')) $('rmEnd').innerHTML = '';
    if (P) { if (ready) P.loadVideoById({ videoId: id, startSeconds: at }); return; }
    const f = document.createElement('iframe'); f.id = 'rmYt'; f.title = 'Video'; f.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture'; f.allowFullscreen = true;
    f.referrerPolicy = 'strict-origin-when-cross-origin';   // the site sends no referrer; YouTube refuses to play without one
    // an iPhone starts a film by itself only without sound: with sound, both had to find YouTube's own button first, and a couple sat 5 minutes in front of it (1 Jan)
    f.src = `https://www.youtube-nocookie.com/embed/${id}?enablejsapi=1&autoplay=1${IOS ? '&mute=1' : ''}&playsinline=1&rel=0&start=${Math.floor(at)}&origin=${encodeURIComponent(location.origin)}`;
    $('rmStage').prepend(f); P = {};
    await loadApi();
    P = new window.YT.Player(f, { events: { onReady: () => { ready = true; if (S.video.id !== id) load(S.video.id, target()); else follow(); }, onStateChange: (e) => onState(e.data),
      onError: () => { note('cant_play'); line('That one can’t play here. Pick another.'); } } });
  }
  function follow(by) {
    if (blocked || !S || !S.video) { if (!S || !S.video) who(); return; }
    if (S.video.id !== loaded || (S.hold && by)) {   // `by` on a held start: someone chose it, maybe the same one again
      const go = () => load(S.video.id, target());
      if (P || IOS || !navigator.userActivation || navigator.userActivation.hasBeenActive) go();   // sound needs one tap on this page first; an iPhone starts without it
      else cover(`${together() ? `${cap(name)} is here` : 'Your film is ready'}`, S.video.title, together() ? `Watch with ${name}` : 'Start', go);
      return;
    }
    if (!ready) return;
    if (S.hold) { line(sentReady ? (together() ? `Starting the moment ${name}’s video is ready…` : `It starts when ${name} is here`) : ''); return; }
    if (by && by !== auth.username) line(S.playing ? '' : `${cap(called(by))} paused`); else line('');
    if (S.playing) { if (Math.abs(cur() - target()) > 0.7) seek(target(), true); P.playVideo(); } else { P.pauseVideo(); if (Math.abs(cur() - S.pos) > 0.7) seek(S.pos); }
  }
  // started silent (iPhone): one tap of ours gives it its sound
  $('rmSound').onclick = () => { note('sound'); P.unMute(); P.setVolume(100); P.playVideo(); $('rmSound').hidden = true; };
  // What the person did with the player: only a change that differs from what the server last said is theirs.
  let pauseTimer = 0;
  function onState(s) {
    state = s; clearTimeout(pauseTimer);
    if (!S || S.hold || blocked || document.hidden) return;   // a phone pauses a page in the background: the partner's film goes on
    if (s === 2 && S.playing) pauseTimer = setTimeout(() => { if (state === 2 && S.playing && !document.hidden) { S.playing = false; S.pos = cur(); tell({ type: 'pause', pos: cur() }); } }, 350);   // scrubbing pauses for a moment too
    if (s === 1 && !S.playing) { S = { ...S, playing: true, pos: cur(), recv: now() }; tell({ type: 'play', pos: cur() }); }
    if (s === 0 && S.playing) { S.playing = false; tell({ type: 'pause', pos: cur() }); line('That’s the end. What’s next?'); $('rmPicks').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
  }
  setInterval(() => {
    if (!ready || !S || !S.video || blocked || document.hidden) { last = null; return; }
    const t = cur(), at = now();
    if (IOS) $('rmSound').hidden = !(S.playing && state === 1 && P.isMuted());
    if (S.hold) {
      if (!sentReady && state === 1 && t > S.pos + 0.05) { sentReady = true; P.pauseVideo(); P.seekTo(S.pos, true); tell({ type: 'ready', id: S.video.id }); }
      else if (!sentReady && at - startAt > 2.5) line('Tap the red ▶ in the middle to start. It plays right here, for both of you.');   // iPhones refuse to start it themselves, and YouTube's own button there leaves Herae (12-27)
      return;
    }
    if ((state === 1 || state === 3) && last) {   // 3: buffering, which every scrub starts with
      const moved = t - last.t;
      if ((moved < -2.5 || moved > at - last.at + 2.5) && Math.abs(t - target()) > 2.5) {   // our own seeks land on the target
        S = { ...S, pos: t, recv: at }; last = { t, at }; tell({ type: 'seek', pos: t }); return; }   // they scrubbed
    }
    if (state !== 3) last = state === 1 ? { t, at } : null;
    // Behind or ahead (an ad, a slow moment): put right once, then ever more rarely, so a slow connection is never chased.
    if (S.playing && state === 1) { const d = Math.abs(t - target()); if (d > 1.5 && at - fixAt > fixGap) { fixGap = Math.min(60, fixGap * 2); seek(target() + 0.3); } else if (d < 0.8 && at - fixAt > 20) fixGap = 8; }
  }, 500);

  // Ten minutes in, a guest is asked once to keep the night: 0 of 32 couples whose partner stayed a guest had a second one.
  let watched = 0;
  if (isGuest) setInterval(() => { if (S && S.playing && together() && ++watched === 20 && !kept && !$('rmKeep')) keepForm($('rmEnd')); }, 30_000);

  // ── choosing, chat, leaving ──
  const pick = (id, title) => { if (blocked) return; tell({ type: 'load', id, title }); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  $('rmPicks').onclick = (e) => { const b = e.target.closest('.rm-pick'); if (b) pick(b.dataset.id, b.dataset.title); };
  $('rmPaste').onsubmit = (e) => {
    e.preventDefault(); const m = /(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([A-Za-z0-9_-]{11})/.exec($('rmUrl').value);
    if (!m) return line('That isn’t a YouTube link. Copy one from the YouTube app or site.'); $('rmUrl').value = ''; pick(m[1], '');
  };
  function say(from, text) { const d = document.createElement('div'); d.className = from === auth.username ? 'me' : ''; const b = document.createElement('b'); b.textContent = from === auth.username ? 'You ' : `${cap(called(from))} `; d.append(b, text); const l = $('rmLog'); l.append(d); while (l.children.length > 200) l.firstChild.remove(); l.scrollTop = l.scrollHeight; }
  $('rmForm').onsubmit = (e) => { e.preventDefault(); const v = $('rmText').value.trim(); if (v) { tell({ type: 'chat', text: v }); $('rmText').value = ''; } };
  $('rmLeave').onclick = () => { tell({ type: 'leave' }); over = true; stopCall(); pauseVideo(); if (ANDROID && !/HeraeAndroid\//.test(UA)) cover('See you next time', 'Next time, use the Herae app: Netflix, YouTube and the rest, in sync on this phone, with your call over the film.', 'Get the app', () => { location.href = '/android?utm_source=room_end'; }); else cover('See you next time', '', isGuest ? '' : 'Back to Herae', () => { location.href = '/memories.html'; }); $('rmLeave').hidden = true; };
  const share = $('rmShare'); if (share) share.onclick = async () => { const i = await myLink(); if (i) shareLink(i.url, `Send ${name} the link`); };

  function ended(minutes) {
    pauseVideo(); if (!minutes) return;
    const el = $('rmEnd'); if (isGuest) return keepForm(el, minutes);
    el.innerHTML = `<section class="rm-end"><h2>${minutes} minute${minutes === 1 ? '' : 's'} together with ${esc(name)}</h2><p>Pick your next night while you’re both here.</p><div id="rmPlan"></div></section>`;
    mountPlanNext($('rmPlan'), { partner: other, via: 'finish' });
  }
  // ── the video call: optional, between the two browsers ("perfect negotiation": the later name gives way) ──
  let pc = null, mine = null, theirs = false, joined = false, making = false, ignoring = false; const polite = auth.username > other;
  // one place says where the call is: someone who sees and hears the other easily believes they're seen too (2 January: a guest called 11 times)
  const callLine = (t) => { $('rmCallLine').textContent = t; $('rmCallLine').hidden = !t; };   // its own line: every pause and skip clears the other
  function callLook(said) {
    const b = $('rmCall'); b.textContent = mine ? 'End the call' : theirs ? 'Join the call' : 'Start a video call'; b.classList.toggle('quiet', !!mine || !theirs); $('rmTiles').hidden = !mine && !theirs; $('rmMe').hidden = !mine || !mine.getVideoTracks().length; $('rmThem').hidden = !theirs;
    callLine(said || (!together() ? '' : mine && !theirs ? `Calling ${cap(name)}. They need to tap “Join the call”.` : theirs && !mine ? `${cap(name)} is calling. They can’t see or hear you until you join.` : ''));
    if (mine && theirs && !joined) { joined = true; note('call_on'); } if (!mine || !theirs) joined = false;
  }
  function playThem() { $('rmThem').play().catch((e) => { if (e.name !== 'NotAllowedError' || !theirs) return; note('call_tap'); callLine(`Tap here to see and hear ${cap(name)}.`); document.addEventListener('click', () => { callLook(); playThem(); }, { once: true }); }); }
  async function peer() {
    if (pc) return pc;
    const ice = await request('/api/ice-servers').catch(() => ({ iceServers: [] })); if (pc) return pc;
    const c = pc = new RTCPeerConnection({ iceServers: ice.iceServers });
    c.onicecandidate = (e) => { if (e.candidate) tell({ type: 'rtc', data: { ice: e.candidate } }); };
    c.ontrack = (e) => { if (c !== pc) return; $('rmThem').srcObject = e.streams[0]; if (!theirs) { theirs = true; callLook(); } playThem(); };
    c.onnegotiationneeded = async () => { try { making = true; await c.setLocalDescription(); tell({ type: 'rtc', data: { sdp: c.localDescription, on: true } }); } catch (e) { /* the next change retries */ } finally { making = false; } };
    c.oniceconnectionstatechange = () => { if (c !== pc) return; if (c.iceConnectionState === 'failed') { note('call_fail'); callLook('The call lost its connection. Trying again…'); c.restartIce(); } else if (c.iceConnectionState === 'connected') callLook(); };
    if (mine) mine.getTracks().forEach((t) => c.addTrack(t, mine));
    return c;
  }
  let rtcChain = Promise.resolve();
  function onRtc(d) { return (rtcChain = rtcChain.then(() => rtc(d)).catch(() => {})); }
  async function rtc(d) {
    if (!d) return;
    if (d.bye) { const was = mine; hangUp(); callLook(was ? `${cap(name)} ended the call.` : ''); return; }
    const c = await peer();
    if (d.sdp) {
      const clash = d.sdp.type === 'offer' && (making || c.signalingState !== 'stable'); ignoring = !polite && clash; if (ignoring) return;
      await c.setRemoteDescription(d.sdp);
      if (d.sdp.type === 'offer') { await c.setLocalDescription(); tell({ type: 'rtc', data: { sdp: c.localDescription } }); }
    } else if (d.ice) await c.addIceCandidate(d.ice).catch((e) => { if (!ignoring) throw e; });
  }
  function rtcPeerGone() { if (pc) { pc.close(); pc = null; } $('rmThem').srcObject = null; if (theirs) { theirs = false; callLook(); } }
  function rtcPeerBack() { if (mine) { if (pc) { pc.close(); pc = null; } peer(); } }
  function hangUp() { if (mine) mine.getTracks().forEach((t) => t.stop()); mine = null; $('rmMe').srcObject = null; rtcPeerGone(); callLook(); }
  function stopCall() { if (mine || pc) tell({ type: 'rtc', data: { bye: 1 } }); hangUp(); }
  $('rmCall').onclick = async () => {
    if (mine) return stopCall();
    const sound = { echoCancellation: true, noiseSuppression: true };
    try { mine = await navigator.mediaDevices.getUserMedia({ video: { width: 480, facingMode: 'user' }, audio: sound }).catch(() => navigator.mediaDevices.getUserMedia({ audio: sound })); } catch (e) { line('Allow the camera or microphone for this site, then tap it again.'); return; }
    $('rmMe').srcObject = mine; callLook(); note('call');
    if (pc) mine.getTracks().forEach((t) => pc.addTrack(t, mine)); else await peer();
  };

  note('enter'); connect(); emptyCover();
  window.heraeRoom = { get state() { return S; }, cur, tell, get here() { return here; } };   // tests/qa/room-qa.js reads it
}

// This page is the last resort (founder 12-22): Android phones get the app, always; laptops get Herae for Chrome; an iPhone opens the
// room only once its owner says there's no Android phone or laptop to use. Someone already waiting here for you (their link said
// room=1, or "X is waiting in your room") is the exception: you join them where they are.
const UA = navigator.userAgent;
const ANDROID = /Android/i.test(UA);
const ONLY_IPHONE = 'herae_only_iphone';
const STORE = 'https://chromewebstore.google.com/detail/kadhimjoddiaenogicbdnejoabdiimgn?utm_source=room';
const hasExtension = () => new Promise((ok) => { const on = (e) => { if (e.source === window && e.data && e.data.__heraeExtension === true) { removeEventListener('message', on); ok(true); } };
  addEventListener('message', on); try { postMessage({ __heraePing: true }, location.origin); } catch (e) { /* fine */ } setTimeout(() => ok(false), 1200); });
const CHROMIUM = /Chrome\//.test(UA) && !ANDROID && !IOS;
/** A laptop with Herae in Chrome: the extension starts the night with this person. This page sent them back to Home instead (12-22 to 12-26),
 *  so every "Watch now" did nothing. By itself only straight from a tap on our own pages: a reload or an outside link never invites anyone. */
function extensionNight(justAdded) {
  if (!other) { location.replace('/memories.html'); return; }
  const v = params.get('v'), url = /^[A-Za-z0-9_-]{11}$/.test(v || '') ? `https://www.youtube.com/watch?v=${v}` : '';
  root.innerHTML = `<section class="rm-lobby"><h1>Watch with ${esc(name)}</h1><p>Herae opens a window for you both. Pick anything in it, and it plays on both screens at the same second.</p>
    <button type="button" class="rm-btn" id="rmGo">Start watching</button><a class="rm-btn quiet" href="/memories.html">Back to Home</a><div class="rm-line" role="status" id="rmLine"></div></section>`;
  const go = async () => { const b = $('rmGo'); b.disabled = true; await startTogether(url, other, $('rmLine')); b.disabled = false; b.textContent = 'Start again'; };
  $('rmGo').onclick = go;
  const nav = window.navigation && window.navigation.activation;   // .from: our own page before this one (null from outside); the site sends no referrer
  if (!justAdded && nav && nav.from && (nav.navigationType === 'push' || nav.navigationType === 'replace')) go();
}
function gate() {
  const waitedFor = params.get('in') === '1' || params.get('from') === 'push';
  if (waitedFor || /HeraeAndroid\//.test(UA)) return Promise.resolve(true);
  return new Promise(async (pass) => {
    // However they came (bell, Friends, Home): with Herae in Chrome they were sent Home while their person sat here on an iPhone (12-26)
    if (auth && other && await request('/api/contacts').then((d) => ((d && d.contacts) || []).some((c) => c.username === other && c.inRoom), () => false)) return pass(true);
    const screen = (h, p, buttons) => { root.innerHTML = `<section class="rm-lobby"><h1>${h}</h1><p>${p}</p>${buttons}<p class="rm-line" role="status" id="rmLine"></p>${HELP}</section>`; };
    const later = (el, path) => { el.onclick = () => { root.querySelector('.rm-lobby').insertAdjacentHTML('beforeend', `<form id="rmMail" class="rm-mail"><input type="email" required placeholder="your email" aria-label="Your email" autocomplete="email"><button class="rm-btn" type="submit">Email me the link</button></form>`); el.remove();
      $('rmMail').onsubmit = async (e) => { e.preventDefault(); const r = await fetch('/api/handoff', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: $('rmMail').querySelector('input').value.trim(), src: 'room-gate', path }) }).catch(() => null);
        $('rmLine').textContent = r && r.ok ? 'Sent. Open it on your laptop.' : 'That didn’t send. Check the address.'; }; }; };
    const back = location.pathname + location.search;
    if (ANDROID) {
      note('gate_android');
      screen(other ? `Watch with ${esc(name)} on the Herae app` : 'Watch together on the Herae app', 'The film plays on both phones at the same second, with your call and chat over it, in Netflix, YouTube and the apps you already use. It’s free.',
        `<a class="rm-btn" href="/android?utm_source=room">Get the app</a><button type="button" class="rm-btn quiet" id="rmNoApp">Watch YouTube here for now</button>`);
      $('rmNoApp').onclick = () => { note('gate_no_app'); pass(true); }; return;
    }
    if (IOS) {
      if (localStorage.getItem(ONLY_IPHONE) === '1') return pass(true);
      note('gate_iphone');
      screen('Do you have a laptop or an Android phone?', 'Herae works best there: Netflix, YouTube and more, in step, with your call beside it.',
        `<button type="button" class="rm-btn" id="rmLaptop">I have a laptop</button><a class="rm-btn quiet" href="/android?utm_source=room_iphone">I have an Android phone</a><button type="button" class="rm-btn quiet" id="rmOnly">I only have this iPhone</button>`);
      later($('rmLaptop'), back);
      $('rmOnly').onclick = () => { localStorage.setItem(ONLY_IPHONE, '1'); note('gate_only_iphone'); pass(true); };
      return;
    }
    if (await hasExtension()) return extensionNight(false);
    note('gate_laptop');
    const waits = !!auth && !!other && await request('/api/notifications/count').then((d) => !!(d.waiting && d.waiting.who === other), () => false);
    screen(waits ? `${esc(cap(name))} is waiting for you` : other ? `Watch with ${esc(name)}` : 'Watch together', 'Add Herae to Chrome: Netflix, YouTube, Prime and more play for you both at the same second, with your call beside it. Free, about a minute.',
      `<a class="rm-btn" href="${STORE}" target="_blank" rel="noopener">Add Herae to Chrome</a><button type="button" class="rm-btn quiet" id="rmNoExt"${CHROMIUM ? ' hidden' : ''}>It won’t add? Watch YouTube here</button>`);
    // 12-26: the only two people who ever saw "I can't add it here" both took it, played nothing in the room, and added Herae minutes later
    root.querySelector('.rm-lobby > a').onclick = () => { note('gate_add'); $('rmNoExt').hidden = false; };
    let entered = false; $('rmNoExt').onclick = () => { entered = true; note('gate_no_ext'); pass(true); };
    while (!entered) { await new Promise((r) => setTimeout(r, 1500)); if (!entered && await hasExtension()) { if (!entered) extensionNight(true); return; } }   // just added: carry on with the same person
  });
}
// On herae.app this page is on its way to app.herae.app (api.js): starting here made a guest nobody ever used.
if (location.hostname !== 'herae.app') gate().then(() => {
  if (!auth && guest && guest.host && !other) location.replace(`/room.html?with=${encodeURIComponent(guest.host)}`);
  else if (!auth && !other) start(); else if (!auth) requireAuth(); else if (other && other !== auth.username) room(); else lobby();
});
