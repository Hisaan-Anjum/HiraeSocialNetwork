// embedPlayer.js — a video linked in a post plays in the post with Herae's own controls (founder 12-14): YouTube (and Shorts)
// and TikTok through their official embed players, driven by the messages those players document; Instagram and Facebook,
// which can't be driven from outside, as their own embed in place.
// Security (server/src/embeds.js): only { p, id, start } reach here, each checked again below; the address is always built
// here on the platform's official embed host; the frame is sandboxed (no pop-ups, no top navigation, no camera or mic); a
// message is believed only when it comes from that frame's own window AND that platform's origin, and is only ever read as
// numbers. The YouTube and TikTok frames take no taps at all (pointer-events: none): every tap is Herae's.
//
// <herae-embed> answers like a <video> (paused, play(), pause(), muted, currentTime, duration, buffered, playbackRate,
// preload, load(), and the same events), so videoPlayer.js and the feed's "the one in view plays" work unchanged.
'use strict';

import { playerControls } from './videoPlayer.js';

const CHECK = { youtube: /^[A-Za-z0-9_-]{11}$/, tiktok: /^\d{15,21}$/, instagram: /^[A-Za-z0-9_-]{5,40}$/, facebook: /^\d{5,20}$/ };
const ORIGIN = { youtube: 'https://www.youtube-nocookie.com', tiktok: 'https://www.tiktok.com', instagram: 'https://www.instagram.com', facebook: 'https://www.facebook.com' };
/** A YouTube video's picture: a Short's own tall one (1080×1920, no bars; founder 12-15 "compelling thumbnails"), else the standard. */
export const ytPic = (e) => `https://i.ytimg.com/vi/${e.id}/${e.tall ? 'oardefault' : 'hqdefault'}.jpg`;
export const NAMES = { youtube: 'YouTube', tiktok: 'TikTok', instagram: 'Instagram', facebook: 'Facebook' };
export const DRIVEN = new Set(['youtube', 'tiktok', 'facebook']);   // the one list (Reels uses it too: 12-15 its own copy left Facebook out)
// Facebook (founder 12-15, "only Herae's player, no exceptions"): its official player API runs on player.herae.app, an address of its
// own with nothing of Herae's on it (no sign-in, no storage), framed here; it answers in numbers and is told play / pause / mute / seek
const FB_PLAYER = 'https://player.herae.app';
/** Linked videos their platform refused on this page ("youtube:id"): Reels and later cards skip them. */
export const UNAVAILABLE = new Set();
/** What the link is called where it was written ("YouTube Short", "Instagram Reel"…). */
export const labelOf = (e) => (e.p === 'youtube' && e.tall ? 'YouTube Short' : e.p === 'instagram' ? (e.kind === 'p' ? 'Instagram post' : 'Instagram Reel') : e.p === 'facebook' ? (e.tall ? 'Facebook Reel' : 'Facebook video') : NAMES[e.p]);

/** One linked video, checked: { p, id, start, tall, kind, link } or null. */
export function checked(e) {
  if (!e || !CHECK[e.p] || !CHECK[e.p].test(String(e.id))) return null;
  return { p: e.p, id: String(e.id), start: Number.isInteger(e.start) && e.start > 0 && e.start < 43200 ? e.start : 0, tall: e.tall === true, kind: e.kind === 'p' ? 'p' : 'reel', link: typeof e.link === 'string' ? e.link : '' };
}
/** The post's linked videos, checked, in order (a server before 12-14 sent one `youtube`). */
export function embedsOf(post) {
  const list = post && Array.isArray(post.embeds) ? post.embeds : post && post.youtube ? [{ p: 'youtube', id: post.youtube.id, start: post.youtube.start, tall: post.youtube.short === true, link: post.youtube.link }] : [];
  return list.map(checked).filter(Boolean).slice(0, 10);
}

function src(e) {
  const o = ORIGIN[e.p];
  if (e.p === 'youtube') return `${o}/embed/${e.id}?enablejsapi=1&controls=0&disablekb=1&fs=0&iv_load_policy=3&modestbranding=1&playsinline=1&rel=0&cc_load_policy=0&mute=1&origin=${encodeURIComponent(location.origin)}${e.start ? `&start=${e.start}` : ''}`;
  if (e.p === 'tiktok') return `${o}/player/v1/${e.id}?controls=0&progress_bar=0&play_button=0&volume_control=0&fullscreen_button=0&timestamp=0&loop=1&autoplay=1&music_info=0&description=0&rel=0&native_context_menu=0&closed_caption=0`;
  if (e.p === 'instagram') return `${o}/${e.kind === 'p' ? 'p' : 'reel'}/${e.id}/embed/`;
  return `${FB_PLAYER}/fb.html#v=${e.id}${e.tall ? '&tall=1' : ''}&w=500`;
}
function frame(e) {
  const f = document.createElement('iframe');
  f.title = `${NAMES[e.p]} video`; f.src = src(e);
  f.setAttribute('sandbox', `allow-scripts allow-same-origin allow-presentation${e.p === 'tiktok' || e.p === 'facebook' ? ' allow-popups' : ''}`);
  f.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture'; f.referrerPolicy = 'strict-origin-when-cross-origin';
  f.setAttribute('loading', 'lazy');
  return f;
}

/** One slide of a post's carousel for a linked video (k: its place among all the slides, n: how many).
 *  YouTube / TikTok: Herae's controls, plays on its own when it's the slide in view. Instagram / Facebook can't be driven
 *  from outside and draw their own header, buttons and "View more on Instagram" inside their frame: founder 12-15, "only the
 *  videos and Herae's controls should be visible" — so the post shows Herae's card for it, and their player only once the
 *  person taps play on it (mountStatic). */
export function embedSlide(e, k, n) {
  const of = n > 1 ? ` ${k + 1} of ${n}` : '';
  if (!DRIVEN.has(e.p)) return `<div class="pc-slide is-emb is-emb-${e.p}" data-emb-key="${e.p}:${e.id}" data-emb="${e.p}" data-emb-id="${e.id}" data-emb-tall="${e.tall ? 1 : 0}" data-emb-kind="${e.kind}" aria-label="${labelOf(e)}${of}">
      <button type="button" class="emb-card" aria-label="Play the ${labelOf(e)}"><span class="emb-play" aria-hidden="true"><svg viewBox="0 0 24 24" width="30" height="30"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg></span><b>${labelOf(e)}</b></button></div>`;
  return `<div class="pc-slide is-video is-emb" data-emb-key="${e.p}:${e.id}" data-post-photo="${k}" role="button" tabindex="0" aria-label="${labelOf(e)}${of}">
      <herae-embed data-p="${e.p}" data-id="${e.id}" data-start="${e.start}"${e.tall ? ' data-tall="1"' : ''}></herae-embed>${playerControls()}</div>`;
}
/** The carousel's shape when it starts with a linked video: its platform's (Shorts, TikTok, Reels stand tall). */
export const embedShape = (e) => (e.tall || e.p === 'instagram' || e.p === 'tiktok' ? 9 / 16 : 16 / 9);
/** A carousel of linked videos only (the composer's preview). */
export function renderEmbeds(list) {
  if (!list.length) return '';
  const n = list.length;
  return `<div class="pc-media pc-ig pc-emb-ig${embedShape(list[0]) < 1 ? ' is-tall' : ''}" style="--ig-ar:${embedShape(list[0])}">
    <div class="pc-track">${list.map((e, k) => embedSlide(e, k, n)).join('')}</div>
    ${n > 1 ? `<span class="pc-count">1/${n}</span>${navButtons()}` : ''}</div>`;
}
/** Arrows for a carousel (a mouse can't swipe, and an Instagram or Facebook slide keeps its own touches). */
export const navButtons = () => '<button type="button" class="pc-nav pc-nav-prev" data-nav="-1" aria-label="Previous">\u2039</button><button type="button" class="pc-nav pc-nav-next" data-nav="1" aria-label="Next">\u203a</button>';
/** Instagram / Facebook frames go in once the slide is in the page (never built from a string). */
export function mountStatic(root) {
  root.querySelectorAll('[data-emb][data-go]:not([data-on])').forEach((box) => {
    const e = { p: box.dataset.emb, id: box.dataset.embId, tall: box.dataset.embTall === '1', kind: box.dataset.embKind };
    if (!CHECK[e.p] || DRIVEN.has(e.p) || !CHECK[e.p].test(e.id)) return;
    box.dataset.on = '1'; box.textContent = ''; box.appendChild(frame(e));
  });
}
// a tap on Herae's card for an Instagram / Facebook video: their player, in its place
document.addEventListener('click', (x) => { const c = x.target.closest && x.target.closest('.emb-card'); if (!c) return;
  const box = c.closest('[data-emb]'); if (!box) return; x.preventDefault(); x.stopPropagation(); box.dataset.go = '1'; mountStatic(box.parentElement || box); }, true);

// One listener for every frame: a message counts only from a frame we made, from its platform's own origin.
const byWindow = new Map();
{ const c = navigator.connection; if (!(c && (c.saveData || /(^|-)(2g|3g)$/.test(c.effectiveType || '')))) document.documentElement.classList.add('emb-hq'); }   // a good line: sharp video (style.css)
// the line is back: what couldn't load, loads; what should be playing, plays (12-16: after a drop YouTube stayed paused)
addEventListener('online', () => document.querySelectorAll('herae-embed').forEach((e) => { if (e._f && !e._ready) { e._tries = 0; e.load(); } else if (e._want === 'play' && e._lastState !== 1) { e._stuck = 0; e._sentWant = null; e._apply(); } }));
// a video that should be playing and isn't (a stall, a drop, a player that stopped by itself): play again at 5 s, a fresh player at
// 12 s (not while it's still loading — that's progress on a slow line). One check a second, only for the one or two meant to play.
setInterval(() => { if (navigator.onLine !== false) document.querySelectorAll('herae-embed').forEach((e) => e._watchdog && e._watchdog()); }, 1000);
addEventListener('blur', () => setTimeout(() => {   // a tap that went through to Facebook's frame (_fbHole): it has its tap now; sound on
  const f = document.activeElement, el = f && f.tagName === 'IFRAME' ? f.parentElement : null;
  if (!el || !el.classList || !el.classList.contains('is-fbtap')) return;
  el._fbAct = true; el._fbHole(); f.blur(); const b = el.parentElement && el.parentElement.querySelector('[data-vp="mute"]');
  // a mouse moves focus on the press: sound on once Facebook has the whole click (12-17: at once, it refused); a click on Facebook's picture
  // also pauses it there, so it's told to play again (with its tap, now with sound)
  setTimeout(() => { if (b && el.muted) b.click(); if (el._want === 'play') { el._sentWant = null; el._apply(); } }, 300);
}, 0));
addEventListener('message', (m) => {
  const el = byWindow.get(m.source); if (!el || m.origin !== (el._e.p === 'facebook' ? FB_PLAYER : ORIGIN[el._e.p])) return;
  let d = m.data; if (typeof d === 'string') { if (d.length > 20000) return; try { d = JSON.parse(d); } catch (x) { return; } }
  if (d && typeof d === 'object') el._on(d);
});
const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
class HeraeEmbed extends HTMLElement {
  constructor() { super(); this._paused = true; this._muted = true; this._t = 0; this._d = NaN; this._frac = 0; this._rate = 1; this._ready = false; this._want = 'pause'; this._preload = 'none'; this._meta = false; this._sentMute = true; }   // the frame starts muted (mute=1)
  connectedCallback() {
    const e = { p: this.dataset.p, id: this.dataset.id, start: Math.floor(num(this.dataset.start)), tall: this.dataset.tall === '1' };
    if (!DRIVEN.has(e.p) || !CHECK[e.p].test(e.id || '')) return;
    this._e = e;
    if (!this._poster) {   // the picture until it plays (TikTok's comes from its player: black with a spinner till then)
      this._poster = document.createElement('div'); this._poster.className = 'emb-poster';
      if (e.p === 'youtube') { const i = new Image(); i.alt = ''; i.loading = 'lazy'; i.referrerPolicy = 'no-referrer'; i.src = ytPic(e); this._poster.appendChild(i); }
      this.appendChild(this._poster);
    }
  }
  disconnectedCallback() { if (this._f) byWindow.delete(this._f.contentWindow); }
  // the <video> surface videoPlayer.js and postCard.js use
  get paused() { return this._paused; }
  get muted() { return this._muted; }
  set muted(v) {
    this._muted = !!v; this._unmuteOnPlay = false; this._soundAt = Date.now(); if (!this._ready || this._sentMute === this._muted) return;   // not ready: sent once it is; no change: no command (each one shows YouTube's controls on a phone)
    if (!v && this._paused && /^(youtube|facebook)$/.test(this._e.p)) { this._unmuteOnPlay = true; return; }   // paused: its sound comes the moment it plays (_state, 12-16)
    this._sentMute = this._muted; this._cmd(v ? 'mute' : 'unmute');
    // unmuting a playing video: the browser (or Facebook) may pause it: _state plays it again, or silent if it won't. Never a play
    // command on top (12-16: on a phone each one brings YouTube's title, pause sign and logo back over the video for seconds)
    if (!v && this._want === 'play') { this._unmutedAt = Date.now(); this._retried = false; }
  }
  get currentTime() { return this._t; }
  set currentTime(s) { this._t = Math.max(0, num(s)); if (!this._ready) this._seekWhenReady = this._t; this._cmd('seek', this._t); this._fire('timeupdate'); this._fire('seeked'); }
  get duration() { return this._d; }
  get buffered() { const end = this._frac * (this._d || 0); return end > 0 ? { length: 1, end: () => end } : { length: 0, end: () => 0 }; }
  get playbackRate() { return this._rate; }
  set playbackRate(r) { this._rate = num(r, 1); this._cmd('rate', this._rate); }
  get preload() { return this._preload; }
  set preload(v) { this._preload = v; if (v !== 'none') this._mount(); }
  get videoWidth() { return this._e && this._e.tall ? 9 : 16; }
  get videoHeight() { return this._e && this._e.tall ? 16 : 9; }
  play() { this._want = 'play'; this._mount(); this._apply(); return Promise.resolve(); }
  pause() {
    this._want = 'pause'; this._apply();
    if (this._lastState === 3 && !this._paused) { this._paused = true; clearTimeout(this._liveT); this._liveT = 0; this.classList.remove('is-live'); this._fire('pause'); }   // stopped while loading: the player may never say so (12-26); if it starts after all, _state and the watchdog stop it
  }
  /** Far off screen: its player goes (a long feed on a slow phone kept dozens alive); the picture stays, and it comes back near. */
  unload() {
    if (!this._f) return; clearTimeout(this._readyT); clearTimeout(this._liveT); byWindow.delete(this._f.contentWindow); this._f.remove(); this._f = null;
    if (this._e.p === 'youtube' && this._e.tall) this._t = 0; else if (this._t > 0) this._seekWhenReady = this._t;   /* a Short starts again from its start, as Shorts do */
    this._ready = false; this._sentWant = null; this._sentMute = true; this._preload = 'none'; this._warm = 0; this._warmDone = 0; this._fbAct = false; this._fbHole();
    this.classList.remove('is-live'); if (!this._paused) { this._paused = true; this._fire('pause'); }
  }
  load() { this._ccOff = 0; this._fbAct = false; if (this._f) { byWindow.delete(this._f.contentWindow); this._f.remove(); this._f = null; } this._ready = false; this._sentMute = true; this._mount(); }

  _watchdog() {
    if (this._f && this._ready && this._want === 'pause' && this._lastState === 1) { this._cmd('pause'); return; }   // it ignored a stop (told while still loading) and says nothing more: asked until it does (12-26: two videos heard at once)
    // "playing" with a clock that doesn't move is stuck too (12-16: after a drop a player said playing, frozen at 0.39 s)
    const frozen = this._lastState === 1 && this._t === this._wdT; this._wdT = this._t;
    if (!this._f || !this._ready || this._want !== 'play' || (this._lastState === 1 && !frozen) || this._e.p === 'tiktok' || document.hidden) { this._stuck = 0; return; }
    this._stuck = (this._stuck || 0) + 1;
    // still "loading" is progress on a slow line — but not for ever (12-16: a player stuck loading after a jump never moved again)
    const loading = this._lastState === 3, again = loading ? 10 : 5, fresh = loading ? 20 : 12;
    if (this._stuck === again) { this._sentWant = null; this._apply(); } else if (this._stuck >= fresh) { this._stuck = 0; this._reload(); }
  }
  _fire(n) { if (n === 'error' && this._e) UNAVAILABLE.add(`${this._e.p}:${this._e.id}`); this.dispatchEvent(new Event(n)); }
  _reload() { if (this._t > 0) this._seekWhenReady = this._t; this._sentWant = null; this._paused = true; this.classList.remove('is-live'); this.load(); }   // _want stays: it plays again once ready
  _mount() {
    if (this._f || !this._e) return;
    const f = frame(this._e); f.removeAttribute('loading'); if (this._e.p === 'facebook') f.src = f.src.replace(/&w=\d+/, `&w=${Math.round(this.clientWidth || 500)}`);
    this._f = f; this.insertBefore(f, this._poster || null); byWindow.set(f.contentWindow, this);   // listening from the start
    f.addEventListener('load', () => {
      byWindow.set(f.contentWindow, this);
      if (this._e.p !== 'youtube') return;   // TikTok speaks first (onPlayerReady)
      let n = 0; const hello = () => { if (this._ready || this._f !== f || n++ > 40) return;   // YouTube's handshake, as its own API does it
        this._post({ event: 'listening', id: 1, channel: 'widget' }); setTimeout(hello, 250); };
      hello();
    });
    this._fire('waiting');
    // a line that dropped or crawled while it loaded (12-16: "connection drops … everything handled"): a player that never got
    // ready is loaded again — when the line is back, or after a while — never a loader forever
    clearTimeout(this._readyT); const wait = 12000 * ((this._tries || 0) + 1);
    this._readyT = setTimeout(() => { if (this._f === f && !this._ready && this._e.p !== 'tiktok' && navigator.onLine !== false && (this._tries = (this._tries || 0) + 1) <= 3) this.load(); }, wait);
  }
  _post(msg) { try { this._f && this._f.contentWindow && this._f.contentWindow.postMessage(this._e.p === 'youtube' ? JSON.stringify(msg) : msg, this._e.p === 'facebook' ? FB_PLAYER : ORIGIN[this._e.p]); } catch (x) { /* gone */ } }
  _cmd(what, v) {
    if (!this._ready) return; if (what === 'mute' || what === 'unmute') this._soundAt = Date.now();   // Facebook's own report waits for it (_on)
    if (this._e.p === 'youtube') {
      const f = { play: 'playVideo', pause: 'pauseVideo', mute: 'mute', unmute: 'unMute', seek: 'seekTo', rate: 'setPlaybackRate' }[what];
      this._post({ event: 'command', func: f, args: what === 'seek' ? [v, true] : what === 'rate' ? [v] : [], id: 1, channel: 'widget' });
      if (what === 'play' || what === 'seek') this._cover();   // sound on/off draws nothing
    } else if (this._e.p === 'facebook') {
      if (what === 'rate') return;
      this._post({ c: what, v }); if (what === 'play' || what === 'seek') this._cover();
    } else {
      const t = { play: 'play', pause: 'pause', mute: 'mute', unmute: 'unMute', seek: 'seekTo' }[what]; if (!t) return;   // TikTok has no speeds
      this._post(what === 'seek' ? { type: t, value: v, 'x-tiktok-player': true } : { type: t, 'x-tiktok-player': true });
      if (what !== 'pause') this._cover();
    }
  }
  // The video shows, with its sound, the moment it plays — never hidden while it runs (founder 12-16, final: "don't make the user
  // miss even a second … never compromise user experience or speed … if nothing works leave the origin's controls as is"). A
  // platform may draw its own controls for its first seconds; the warm-ups (postCard.js, reels.js) load each video ahead, stop it
  // on its first frame and rewind it, so it starts at once and from its very start when it's reached.
  _cover() {
    if (this._e.p !== 'facebook') { if (!this._paused) { this.classList.add('is-live'); this._liveT = 1; } return; }
    // Facebook draws its play button for a blink as it starts (founder 12-16, Reels): the picture stays 0.25 s more — nothing missed
    clearTimeout(this._liveT); this._liveT = setTimeout(() => { if (!this._paused) { this.classList.add('is-live'); this._fbHole(); } }, 250);
  }
  // Facebook plays sound only after a tap inside its own frame: its page sends Permissions-Policy autoplay=(), so a tap on Herae never
  // counts and the sound went off again (founder 12-17). Until this frame has had that tap, a tap on Herae's sound button goes through
  // to Facebook's frame (a cover with a hole there keeps every other tap Herae's); the frame taking focus tells us, and sound goes on.
  _fbHole() {
    const need = this._e && this._e.p === 'facebook' && this._f && !this._fbAct && this._muted && this.classList.contains('is-live');
    const b = need && this.parentElement && this.parentElement.querySelector('[data-vp="mute"]'), row = b && b.closest('.vp-row');
    if (!row) { this.classList.remove('is-fbtap'); if (this._guard) { this._guard.remove(); this._guard = null; } if (this._row) { this._row.style.top = this._row.style.bottom = ''; this._row = null; } return; }
    const r = this.getBoundingClientRect(); if (!r.height) return;
    if (this._vr) {   // the button over Facebook's picture (a wide video in a tall reel has black above and below it, outside Facebook's frame)
      const top = r.top + this._vr[0] * r.height, bot = r.top + this._vr[1] * r.height, br = b.getBoundingClientRect(), cy = br.top + br.height / 2;
      if (cy < top + 6 || cy > bot - 6) { row.style.top = `${Math.round(top - row.offsetParent.getBoundingClientRect().top + 8)}px`; row.style.bottom = 'auto'; this._row = row; }
    }
    const br = b.getBoundingClientRect(), x0 = Math.round(br.left - r.left), y0 = Math.round(br.top - r.top), x1 = x0 + Math.round(br.width), y1 = y0 + Math.round(br.height);
    if (!this._guard) { this._guard = document.createElement('div'); this._guard.className = 'emb-guard'; this.appendChild(this._guard); }
    this._guard.style.clipPath = `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${x0}px ${y0}px, ${x0}px ${y1}px, ${x1}px ${y1}px, ${x1}px ${y0}px, ${x0}px ${y0}px)`;
    this.classList.add('is-fbtap');
  }
  _apply() {
    if (!this._ready) return; if (this._seekWhenReady) { const t = this._seekWhenReady; this._seekWhenReady = 0; this._cmd('seek', t); }   // a moment asked for before it was ready (Reels from a post)
    // a paused YouTube player told "sound on, then play" can sit loading for seconds (12-16, Reels after a swipe): it starts
    // silent and its sound comes the moment it plays (_state)
    if (this._sentMute !== this._muted) {
      if (!this._muted && this._paused && this._want === 'play' && /^(youtube|facebook)$/.test(this._e.p)) this._unmuteOnPlay = true;
      else { this._sentMute = this._muted; this._cmd(this._muted ? 'mute' : 'unmute'); } }
    if (this._want !== this._sentWant) { this._sentWant = this._want; this._cmd(this._want); }   // only a change is sent (each command shows a phone player's controls)
    // a browser won't start a video WITH sound unless it was tapped: then it starts muted, as Instagram does (one tap for sound)
    // (still loading — buffering — is not a refusal: it waits, up to ~6 s)
    clearTimeout(this._mt); if (this._want === 'play' && !this._muted && !this._unmuteOnPlay) { let tries = 0, again = 0; const check = () => {
      if (this._want !== 'play' || !this._paused || this._muted) return;
      if (this._lastState === 3 && tries++ < 3) { this._mt = setTimeout(check, 1500); return; }
      if (!again++) { this._sentWant = null; this._cmd('play'); this._mt = setTimeout(check, 1500); return; }   // slow to resume isn't a refusal: asked once more (12-17: it muted a video that was only slow)
      this._muted = true; this._sentMute = true; this._cmd('mute'); this._cmd('play'); this._fire('volumechange'); };
      this._mt = setTimeout(check, 1500); }
  }
  _state(s) {   // -1 not started, 0 ended, 1 playing, 2 paused, 3 loading, 5 ready
    // founder 12-14: nothing but the video and Herae's controls. A platform player shows its own controls for its first seconds of
    // playing and while paused: the video's picture (and Herae's loader) covers those moments; the live video shows once they're gone.
    this._lastState = s; if (s === 1) { this._retries = 0; this._played = true; }
    if (s === 1 && this._unmuteOnPlay) { this._unmuteOnPlay = false; if (!this._muted && this._sentMute !== false) { this._sentMute = false; this._unmutedAt = Date.now(); this._retried = false; this._cmd('unmute'); } }
    // captions again once it plays: YouTube turns an uploader's default captions on at playback, after the ready-time "off" (12-16, a trailer)
    if (s === 1 && this._e.p === 'youtube' && !this._ccOff) { this._ccOff = 1; for (const a of [['unloadModule', ['captions']], ['unloadModule', ['cc']], ['setOption', ['captions', 'track', {}]]]) this._post({ event: 'command', func: a[0], args: a[1], id: 1, channel: 'widget' }); }   // playing again: a later hiccup gets its fresh player too
    if (s === 1 || s === 2 || s === 0) this._sentWant = s === 1 && this._want === 'play' ? 'play' : 'pause';   // what the player really does now (playing against our word: a stop is on its way, so the next play must be sent)
    // playing while Herae wants it stopped (a platform that starts or resumes by itself, a late answer to an old play): stopped again
    // (founder 12-17: "scrolling or sliding the carousel, earlier videos still play")
    if (s === 1 && this._want === 'pause' && Date.now() - (this._enfAt || 0) > 700) { this._enfAt = Date.now(); this._cmd('pause'); }
    if (s === 1) { const was = this._paused; this._paused = false; if (was) this._fire('play'); this._fire('playing'); if (was || !this._liveT) this._cover(); }
    else if (s === 2) { clearTimeout(this._liveT); this._liveT = 0; this.classList.remove('is-live');
      if (this._want === 'play' && Date.now() - (this._unmutedAt || 0) < 1500) {   // paused by the unmute: once more, and if it won't, muted
        if (this._retried && Date.now() - this._retriedAt < 850) return;   // the same pause told twice (YouTube does, 1 ms apart: it muted every trailer again, 12-23); the wait below decides
        if (!this._retried) { this._retried = true; this._retriedAt = Date.now(); this._cmd('play');
          // no answer (Facebook stays paused, 12-16): silent then, but never stuck
          setTimeout(() => { if (this._want === 'play' && this._lastState !== 1) { this._muted = true; this._sentMute = true; this._cmd('mute'); this._cmd('play'); this._fire('volumechange'); } }, 900); return; }
        this._muted = true; this._sentMute = true; this._cmd('mute'); this._cmd('play'); this._fire('volumechange'); this._unmutedAt = 0; return;
      }
      this._retried = false; if (!this._paused) { this._paused = true; this._fire('pause'); } }
    else if (s === 3) this._fire('waiting');
    else if (s === 0) { if (!this._paused) { this._paused = true; this._fire('pause'); } this._want = 'pause'; this._fire('ended'); }   // done: the feed moves on (postCard.js)
    else if (s === 5 || s === -1) this._fire('canplay');
  }
  _time(t, d) {
    if (Number.isFinite(d) && d > 0 && d !== this._d) { this._d = d; if (!this._meta) { this._meta = true; this._fire('loadedmetadata'); } }
    if (Number.isFinite(t) && t >= 0) { this._t = t; this._fire('timeupdate'); }
  }
  _on(d) {
    if (this._e.p === 'youtube') {
      if (d.event === 'onReady' || (d.event === 'initialDelivery' && !this._ready)) {
        if (!this._ready) { this._ready = true; this._sentWant = null; for (const ev of ['onStateChange', 'onError']) this._post({ event: 'command', func: 'addEventListener', args: [ev], id: 1, channel: 'widget' }); this._post({ event: 'command', func: 'unloadModule', args: ['captions'], id: 1, channel: 'widget' }); this._post({ event: 'command', func: 'unloadModule', args: ['cc'], id: 1, channel: 'widget' }); this._post({ event: 'command', func: 'setOption', args: ['captions', 'track', {}], id: 1, channel: 'widget' }); this._fire('canplay'); this._apply(); }
      }
      const i = d.info && typeof d.info === 'object' ? d.info : null;
      if (d.event === 'onStateChange') this._state(num(d.info, -9));
      // 5 is YouTube's passing playback hiccup (a slow line, a busy phone), not a missing video: a fresh player, at the same second (12-16: it took a working video out of its post)
      if (d.event === 'onError') { if (num(d.info, 0) === 5 && (this._retries = (this._retries || 0) + 1) <= 2) this._reload(); else this._fire('error'); }
      if (i) {
        if ('playerState' in i) this._state(num(i.playerState, -9));
        if ('videoLoadedFraction' in i) { this._frac = Math.min(1, Math.max(0, num(i.videoLoadedFraction))); this._fire('progress'); }
        // YouTube's own word on sound, except while Herae's choice is on its way (12-17: a video starting with sound on reported "muted" before
        // the deferred unmute went, and that report silenced every post after the first — "I have to unmute every one")
        if ('muted' in i && !this._unmuteOnPlay && Date.now() - (this._soundAt || 0) > 1500 && !!i.muted !== this._muted) { this._muted = !!i.muted; this._fire('volumechange'); }
        this._time('currentTime' in i ? num(i.currentTime, NaN) : NaN, 'duration' in i ? num(i.duration, NaN) : NaN);
      }
      return;
    }
    if (this._e.p === 'facebook') { if (d.hfb !== 1) return;
      if (d.ready === 1 && !this._ready) { this._ready = true; this._sentWant = null; this._fire('canplay'); this._apply(); }
      if (d.err === 1) { this._fire('error'); return; }
      if (num(d.s, -9) !== this._lastState) this._state(num(d.s, -9)); this._time(num(d.t, NaN), num(d.d, NaN));
      if (Array.isArray(d.vr) && d.vr.length === 2) { const a = num(d.vr[0], 0), z = num(d.vr[1], 1); if (a >= 0 && z <= 1 && z > a) this._vr = [a, z]; }
      // Facebook decides about sound itself (12-16: it sometimes refuses it, even after a tap): its own answer is what the button shows
      if ((d.m === 0 || d.m === 1) && Date.now() - (this._soundAt || 0) > 1500 && (d.m === 1) !== this._muted) {
        this._muted = this._sentMute = d.m === 1; this._fire('volumechange'); }
      this._fbHole(); return; }
    if (d['x-tiktok-player'] !== true) return;
    if (d.type === 'onPlayerReady') { this._ready = true; this._sentWant = null; this._fire('canplay'); this._apply(); }
    else if (d.type === 'onStateChange') this._state(num(d.value, -9));
    else if (d.type === 'onCurrentTime' && d.value && typeof d.value === 'object') { const dur = num(d.value.duration, NaN); this._time(num(d.value.currentTime, NaN), dur); this._frac = 1; }
    else if (d.type === 'onMute') this._muted = !!d.value;
    else if (d.type === 'onError') this._fire('error');
  }
}
if (!customElements.get('herae-embed')) customElements.define('herae-embed', HeraeEmbed);
