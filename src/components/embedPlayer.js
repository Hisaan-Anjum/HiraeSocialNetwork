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
    this._muted = !!v; if (!this._ready || this._sentMute === this._muted) return;   // not ready: sent once it is; no change: no command (each one shows YouTube's controls on a phone)
    this._sentMute = this._muted; this._cmd(v ? 'mute' : 'unmute');
    // unmuting a playing video: the browser may pause it (the tap was ours, not the frame's): play it again, with sound
    if (!v && this._want === 'play') { this._unmutedAt = Date.now(); this._cmd('play'); }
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
  pause() { this._want = 'pause'; this._apply(); }
  load() { if (this._f) { byWindow.delete(this._f.contentWindow); this._f.remove(); this._f = null; } this._ready = false; this._sentMute = true; this._mount(); }

  _fire(n) { if (n === 'error' && this._e) UNAVAILABLE.add(`${this._e.p}:${this._e.id}`); this.dispatchEvent(new Event(n)); }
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
  }
  _post(msg) { try { this._f && this._f.contentWindow && this._f.contentWindow.postMessage(this._e.p === 'youtube' ? JSON.stringify(msg) : msg, this._e.p === 'facebook' ? FB_PLAYER : ORIGIN[this._e.p]); } catch (x) { /* gone */ } }
  _cmd(what, v) {
    if (!this._ready) return;
    if (this._e.p === 'youtube') {
      const f = { play: 'playVideo', pause: 'pauseVideo', mute: 'mute', unmute: 'unMute', seek: 'seekTo', rate: 'setPlaybackRate' }[what];
      this._post({ event: 'command', func: f, args: what === 'seek' ? [v, true] : what === 'rate' ? [v] : [], id: 1, channel: 'widget' });
      if (what === 'play' || what === 'seek') this._cover();   // sound on/off draws nothing
    } else if (this._e.p === 'facebook') { if (what !== 'rate') this._post({ c: what, v }); if (what !== 'pause' && what !== 'rate') this._cover(what === 'unmute' || what === 'mute');
    } else {
      const t = { play: 'play', pause: 'pause', mute: 'mute', unmute: 'unMute', seek: 'seekTo' }[what]; if (!t) return;   // TikTok has no speeds
      this._post(what === 'seek' ? { type: t, value: v, 'x-tiktok-player': true } : { type: t, 'x-tiktok-player': true });
      if (what !== 'pause') this._cover();
    }
  }
  // A platform player draws its own controls for ~3 s after it starts, resumes, or is told anything (play, sound, seek): the
  // picture and Herae's loader cover exactly those seconds, then the live video shows (founder 12-14: nothing but the video and
  // Herae's controls).
  // Herae's loader over what a platform draws on its own (founder 12-15: "whenever the loading indicator is finished the video
  // should start without any of these", measured): on a phone YouTube draws its pause sign ~3 s after any start, resume or jump
  // (sound on/off doesn't), Facebook its controls ~3 s after a command. For those seconds the picture and Herae's loader stay and
  // the video is silent; then the picture goes and the sound comes back — nothing over it, nothing heard under the loader.
  _cover(keepSound) {
    const yt = this._e.p === 'youtube' && matchMedia('(pointer: coarse)').matches, fb = this._e.p === 'facebook';
    if (!yt && !fb) { if (!this._paused) { this.classList.add('is-live'); this._liveT = 1; } return; }
    clearTimeout(this._liveT); this.classList.remove('is-live'); if (!this._paused) this.classList.add('is-covering');
    if (!keepSound && !this._muted && !this._hush) { this._hush = true; this._raw('mute'); }
    this._liveT = setTimeout(() => { this.classList.remove('is-covering'); if (this._paused) return; this.classList.add('is-live');
      if (this._hush) { this._hush = false; if (!this._muted) this._raw('unmute'); } }, yt ? 4200 : 3000);   // measured 12-15: YouTube's title and sign stay ~4 s after playback starts (re-timed from the 'playing' state)
  }
  _raw(what) {   // a sound command with no side effects (no cover): sound on/off draws nothing on YouTube
    if (this._e.p === 'youtube') this._post({ event: 'command', func: what === 'mute' ? 'mute' : 'unMute', args: [], id: 1, channel: 'widget' });
    else if (this._e.p === 'facebook') this._post({ c: what });
  }
  _apply() {
    if (!this._ready) return; if (this._seekWhenReady) { const t = this._seekWhenReady; this._seekWhenReady = 0; this._cmd('seek', t); }   // a moment asked for before it was ready (Reels from a post)
    if (this._sentMute !== this._muted) { this._sentMute = this._muted; this._cmd(this._muted ? 'mute' : 'unmute'); }
    if (this._want !== this._sentWant) { this._sentWant = this._want; this._cmd(this._want); }   // only a change is sent (each command shows a phone player's controls)
    // a browser won't start a video WITH sound unless it was tapped: then it starts muted, as Instagram does (one tap for sound)
    // (still loading — buffering — is not a refusal: it waits, up to ~6 s)
    clearTimeout(this._mt); if (this._want === 'play' && !this._muted) { let tries = 0; const check = () => {
      if (this._want !== 'play' || !this._paused || this._muted) return;
      if (this._lastState === 3 && tries++ < 3) { this._mt = setTimeout(check, 1500); return; }
      this._muted = true; this._sentMute = true; this._cmd('mute'); this._cmd('play'); this._fire('volumechange'); };
      this._mt = setTimeout(check, 1500); }
  }
  _state(s) {   // -1 not started, 0 ended, 1 playing, 2 paused, 3 loading, 5 ready
    // founder 12-14: nothing but the video and Herae's controls. A platform player shows its own controls for its first seconds of
    // playing and while paused: the video's picture (and Herae's loader) covers those moments; the live video shows once they're gone.
    this._lastState = s;
    if (s === 1 || s === 2 || s === 0) this._sentWant = s === 1 ? 'play' : 'pause';   // what the player really does now
    if (s === 1) { const was = this._paused; this._paused = false; if (was) this._fire('play'); this._fire('playing'); if (was || !this._liveT) this._cover(); }
    else if (s === 2) { clearTimeout(this._liveT); this._liveT = 0; this.classList.remove('is-live', 'is-covering');
      if (this._want === 'play' && Date.now() - (this._unmutedAt || 0) < 1500) {   // paused by the unmute: once more, and if it won't, muted
        if (!this._retried) { this._retried = true; this._cmd('play'); return; }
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
      if (d.event === 'onError') { this._fire('error'); }
      if (i) {
        if ('playerState' in i) this._state(num(i.playerState, -9));
        if ('videoLoadedFraction' in i) { this._frac = Math.min(1, Math.max(0, num(i.videoLoadedFraction))); this._fire('progress'); }
        if ('muted' in i) this._muted = !!i.muted;
        this._time('currentTime' in i ? num(i.currentTime, NaN) : NaN, 'duration' in i ? num(i.duration, NaN) : NaN);
      }
      return;
    }
    if (this._e.p === 'facebook') { if (d.hfb !== 1) return;
      if (d.ready === 1 && !this._ready) { this._ready = true; this._sentWant = null; this._fire('canplay'); this._apply(); }
      if (d.err === 1) { this._fire('error'); return; }
      if (num(d.s, -9) !== this._lastState) this._state(num(d.s, -9)); this._time(num(d.t, NaN), num(d.d, NaN)); return; }
    if (d['x-tiktok-player'] !== true) return;
    if (d.type === 'onPlayerReady') { this._ready = true; this._sentWant = null; this._fire('canplay'); this._apply(); }
    else if (d.type === 'onStateChange') this._state(num(d.value, -9));
    else if (d.type === 'onCurrentTime' && d.value && typeof d.value === 'object') { const dur = num(d.value.duration, NaN); this._time(num(d.value.currentTime, NaN), dur); this._frac = 1; }
    else if (d.type === 'onMute') this._muted = !!d.value;
    else if (d.type === 'onError') this._fire('error');
  }
}
if (!customElements.get('herae-embed')) customElements.define('herae-embed', HeraeEmbed);
