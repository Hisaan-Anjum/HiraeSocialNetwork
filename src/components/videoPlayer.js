// videoPlayer.js — the player for videos in posts (founder 12-11: "a lot better, like Instagram and Facebook"): a tap for
// sound, then taps pause and play; drag the line to any moment; hold for double speed; full screen; time left; a spinner
// while it loads. One delegated set of listeners per page, like the rest of the card.
'use strict';

const svg = (d, n = 18) => `<svg width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const SPK = (on) => svg(`<path d="M11 5 6 9H2v6h4l5 4z" fill="currentColor"/>${on ? '<path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/>' : '<path d="m22 9-6 6M16 9l6 6"/>'}`, 17);
const FULL = svg('<path d="M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5"/>', 16);
const PLAY = svg('<path d="M7 4v16l13-8z" fill="currentColor"/>', 30), PAUSE = svg('<path d="M8 5v14M16 5v14" stroke-width="4"/>', 30);
const clock = (s) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '');
const videoOf = (el) => el.querySelector('video, herae-embed');   // a linked YouTube / TikTok answers like a video (embedPlayer.js)
const box = (el) => el.closest('.pc-slide');

export const playerControls = () => `<div class="vp"><span class="vp-big" aria-hidden="true"></span><span class="vp-spin" aria-hidden="true"></span><span class="vp-speed" aria-hidden="true">2× speed</span>
  <div class="vp-row"><span class="vp-time"></span><button type="button" data-vp="mute" aria-label="Sound on">${SPK(false)}</button><button type="button" data-vp="full" aria-label="Full screen">${FULL}</button></div>
  <div class="vp-seek" role="slider" tabindex="0" aria-label="Where you are in the video" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i class="vp-buf"></i><i class="vp-now"></i><span class="vp-tip"></span></div></div>`;

export function paintSound(slide) {
  const b = slide.querySelector('[data-vp="mute"]'); if (!b) return; const v = videoOf(slide), on = v ? !v.muted : !!window.heraeSoundOn;   // a linked video may have had to start muted
  b.innerHTML = SPK(on); b.setAttribute('aria-label', on ? 'Mute' : 'Sound on');
}
function sound(on, own) {   // own: the video whose button it was; it always listens (12-23: a film's trailer has no feed watching it, so its button did nothing)
    // one choice for every video on the page (the nights' clips share it: window.heraeSoundOn)
  window.heraeSoundOn = on; window.heraeSoundChosen = true;   // chosen: Reels opened from here keep it, and so does the feed after (founder 12-17)
  document.querySelectorAll('.pc-slide.is-video').forEach((sl) => { sl._sound = on; const v = videoOf(sl), ig = sl.closest('.pc-ig');
    // a feed clip loading silently ahead keeps quiet (12-16: it played a second sound, and the browser paused it); it gets the sound when it's reached
    // a reel: only the one on screen (the next one warming up off screen takes the choice when it starts, reels.js)
    const r = !ig && v && v.getBoundingClientRect(), mid = innerHeight / 2;
    if (v && (sl === own || (ig ? ig._vis : r.top < mid && r.bottom > mid))) v.muted = !on; paintSound(sl); });   // _sound: a post keeps the sound it was given (the feed starts silent)
}
function flash(slide, html) { const b = slide.querySelector('.vp-big'); if (!b) return; b.innerHTML = html; b.classList.remove('go'); void b.offsetWidth; b.classList.add('go'); }
function toggle(slide) {
  const v = videoOf(slide); if (!v) return;
  if (v.paused) { slide._held = false; slide.classList.remove('is-held'); v.play().catch(() => {}); flash(slide, PLAY); }
  else { slide._held = true; slide.classList.add('is-held'); v.pause(); flash(slide, PAUSE); }   // held: scrolling by doesn't start it again
}
/** One tap: the first turns the sound on (as they start muted), then taps pause and play. */
export function tapVideo(slide) {
  const v = videoOf(slide); if (!v) return;
  if (slide.classList.contains('is-broken')) { slide.classList.remove('is-broken'); v.load(); v.play().catch(() => {}); return; }
  if (!v.paused && v.muted) { sound(true, slide); flash(slide, SPK(true)); } else toggle(slide);
}
function full(slide) {
  const v = videoOf(slide);
  if (document.fullscreenElement) { document.exitFullscreen().catch(() => {}); return; }
  sound(true, slide);
  if (slide.requestFullscreen) slide.requestFullscreen().catch(() => {}); else if (v.webkitEnterFullscreen) v.webkitEnterFullscreen();   // iPhone: only the video itself
}
function paint(slide) {
  const v = videoOf(slide), d = v.duration; if (!Number.isFinite(d) || !d) return;
  const p = (100 * v.currentTime) / d; const bar = slide.querySelector('.vp-seek'); if (!bar) return;
  bar.querySelector('.vp-now').style.width = `${p}%`; bar.setAttribute('aria-valuenow', String(Math.round(p))); bar.setAttribute('aria-valuetext', `${clock(v.currentTime)} of ${clock(d)}`);
  slide.querySelector('.vp-time').textContent = clock(Math.max(0, d - v.currentTime));
  const b = v.buffered; if (b.length) bar.querySelector('.vp-buf').style.width = `${(100 * b.end(b.length - 1)) / d}%`;
}

export function attachPlayers(container) {
  // a video's own events don't bubble: caught on the way down
  const on = (name, f) => container.addEventListener(name, (e) => { if (e.target.tagName !== 'VIDEO' && e.target.tagName !== 'HERAE-EMBED') return; const sl = box(e.target); if (sl && sl.querySelector('.vp')) f(sl, e.target); }, true);
  on('timeupdate', (sl) => { if (!sl._scrub) paint(sl); }); on('loadedmetadata', paint); on('progress', paint); on('seeked', paint);
  on('waiting', (sl) => sl.classList.add('is-loading')); on('volumechange', paintSound); on('playing', (sl) => { sl.classList.remove('is-loading', 'is-broken'); paintSound(sl); }); on('canplay', (sl) => sl.classList.remove('is-loading')); on('pause', (sl) => sl.classList.remove('is-loading'));
  on('error', (sl) => { sl.classList.remove('is-loading'); sl.classList.add('is-broken'); });

  container.addEventListener('click', (e) => {
    const b = e.target.closest('[data-vp]'); if (!b && !e.target.closest('.vp-seek')) return;
    e.stopImmediatePropagation();   // a control, not a tap on the post
    if (b) { if (b.dataset.vp === 'mute') { const v = videoOf(box(b)); sound(v ? v.muted : !window.heraeSoundOn, box(b)); } else full(box(b)); }
  }, true);

  // the line: press or drag to any moment
  const at = (bar, x) => { const r = bar.getBoundingClientRect(); return Math.min(1, Math.max(0, (x - r.left) / r.width)); };
  const move = (sl, bar, x) => { const v = videoOf(sl), p = at(bar, x); if (!v.duration) return; v.currentTime = p * v.duration; bar.querySelector('.vp-now').style.width = `${p * 100}%`; const tip = bar.querySelector('.vp-tip'); tip.textContent = clock(p * v.duration); tip.style.left = `${Math.min(94, Math.max(6, p * 100))}%`; };
  container.addEventListener('pointerdown', (e) => {
    const bar = e.target.closest('.vp-seek');
    if (bar) {
      const sl = box(bar), v = videoOf(sl); const was = !v.paused; e.preventDefault(); sl._scrub = true; sl.classList.add('is-scrub'); try { bar.setPointerCapture(e.pointerId); } catch (x) { /* fine */ }
      v.preload = 'auto'; move(sl, bar, e.clientX); const go = (m) => move(sl, bar, m.clientX);
      const end = () => { bar.removeEventListener('pointermove', go); bar.removeEventListener('pointerup', end); bar.removeEventListener('pointercancel', end); sl._scrub = false; sl.classList.remove('is-scrub'); if (was) v.play().catch(() => {}); };
      v.pause(); bar.addEventListener('pointermove', go); bar.addEventListener('pointerup', end); bar.addEventListener('pointercancel', end);
      return;
    }
    // hold anywhere on it: double speed until let go
    const sl = e.target.closest('.pc-slide.is-video'); if (!sl || e.target.closest('[data-vp]') || (e.button && e.button !== 0)) return;
    const v = videoOf(sl), x0 = e.clientX, y0 = e.clientY; let fast = false;
    const t = setTimeout(() => { if (v.paused) return; fast = true; v.playbackRate = 2; sl.classList.add('is-fast'); }, 450);
    const stop = (x) => { clearTimeout(t); if (fast) { v.playbackRate = 1; sl.classList.remove('is-fast'); sl._skipTap = Date.now(); } for (const n of ['pointerup', 'pointercancel']) document.removeEventListener(n, stop); document.removeEventListener('pointermove', drift); return x; };
    const drift = (m) => { if (!fast && Math.hypot(m.clientX - x0, m.clientY - y0) > 10) stop(); };   // a scroll or a swipe, not a hold
    for (const n of ['pointerup', 'pointercancel']) document.addEventListener(n, stop); document.addEventListener('pointermove', drift);
  });
  container.addEventListener('contextmenu', (e) => { if (e.target.closest('.pc-slide.is-video')) e.preventDefault(); });   // a long press is the double speed

  container.addEventListener('keydown', (e) => {
    const sl = e.target.closest('.pc-slide.is-video'); if (!sl || e.target.closest('button')) return; const v = videoOf(sl); const k = e.key.toLowerCase();
    if (k === ' ' || k === 'k' || k === 'enter') toggle(sl); else if (k === 'm') sound(v.muted, sl); else if (k === 'f') full(sl);
    else if ((k === 'arrowleft' || k === 'arrowright') && v.duration) { v.currentTime = Math.min(v.duration - 0.1, Math.max(0, v.currentTime + (k === 'arrowright' ? 5 : -5))); paint(sl); } else return;
    e.preventDefault(); e.stopPropagation();
  });
}

export function warmUp(v, away) {
  // not a Short: a Short paused on its first frame and played later comes with YouTube's channel / title / like panel over it, and
  // it starts no sooner (12-16, screenshots + timings) — Shorts start fresh when reached, as in Reels
  // Shorts too (12-17, founder: "videos load very slowly" — a Short cold-started in ~1-4 s, warmed in ~0.02 s); its info panel stays outside
  // the box since the posts' taller-frame fix. YouTube shows its own pause sign for ~2 s as a warmed Short starts: founder 12-17, "not a big
  // deal, don't break speed for it" (every way round it was slower or broke playback)
  if (v._warm || document.querySelector('.rl')) return;   // nothing under Reels starts (12-17)
  v._warm = 1; v.muted = true; const from = Number(v.dataset.start) || 0;
  // back to its start only if it got further than a moment (12-16: a jump right after the pause left YouTube buffering for ever)
  v.addEventListener('playing', () => { v._warmDone = 1; if (away()) { v.pause(); if (v.currentTime - from > 1) v.currentTime = from; } }, { once: true }); v.play();
}
