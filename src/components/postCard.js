// postCard.js — one post in a feed or on a page (COMMUNITY-PLAN). Who wrote it, who can see it (always shown: the
// founder asked that public be clear), the text, the film with its stars, photos or the video, likes and comments,
// and the next step a post should lead to: watch that film together, or meet the person.
'use strict';

import { icon } from '../lib/icons.js';
import { escapeHtml, formatRelative } from '../lib/util.js';
import { renderAvatarLink } from './avatar.js';
import { renderUserLink } from './userLink.js';
import { renderStars } from './starRating.js';
import { renderReactionRow, renderDown, withMentions, attachReactionHandlers } from './reactions.js';
import { playerControls, attachPlayers, tapVideo, paintSound } from './videoPlayer.js';
import { AUDIENCES, styleClasses, mountComposer } from './composer.js';
import { embedsOf, embedSlide, embedShape, navButtons, mountStatic, labelOf } from './embedPlayer.js';
import { openLinkMenu } from './linkMenu.js';
import { openReels } from './reels.js';
import { openSendSheet, openWatchSheet } from './sendSheet.js';
import { openSaveSheet } from './playlists.js';

const { mediaUrl, updatePost, deletePost, reportContent, requestContact } = window;
const REASONS = [['inappropriate', 'Nudity or something inappropriate'], ['harassment', 'Harassment or hate'], ['spam', 'Spam'],
  ['privacy', 'It shares someone’s private information'], ['impersonation', 'Pretending to be someone'], ['other', 'Something else']];

// The link of the video playing in the post shows as its platform's label, never as the address (founder 12-14).
export const vlinkChip = (e) => `<span class="pc-vlink pc-vlink-${e.p}" role="button" tabindex="0" aria-haspopup="dialog" data-emb-key="${e.p}:${e.id}">${icon('play', 12)}<b>${labelOf(e)}</b></span>`;
function renderText(body, all = false, embs = []) {
  // escaped, line breaks kept, links made clickable (http/https only, never javascript:); a link that plays in the post shows
  // as its platform's name and takes you to its slide (first: the slide of the first link, after the post's own media)
  const mine = new Map(embs.filter((e) => e.link).map((e) => [escapeHtml(e.link), e]));
  // a link written <like this> is a button, never a player (founder 12-15: "keep the link, don't embed the video")
  const btns = []; const keep = (h) => `\u0000${btns.push(h) - 1}\u0000`;
  return withMentions(escapeHtml(body).replace(/\n/g, '<br>')
    .replace(/&lt;(https?:\/\/(?:[^\s<&]|&amp;){3,200}?)&gt;/g, (m, u) => keep(linkButton(u)))
    .replace(/(https?:\/\/[^\s<\u0000]{3,200})/g, (u) => (mine.has(u) ? vlinkChip(mine.get(u)) : `<a href="${u}" target="_blank" rel="noopener nofollow ugc">${u.length > 48 ? u.slice(0, 45) + '…' : u}</a>`))
    // #hashtags (founder 12-06): only after a space, a line start or a bracket, so an escaped &#39; or a link's #part never is one
    .replace(/(^|[\s(>])#([\p{L}\p{N}_]{2,40})/gu, (m, pre, t) => `${pre}<a class="pc-tag" href="tag.html?t=${encodeURIComponent(t.toLowerCase())}">#${t}</a>`)
    .replace(/\u0000(\d+)\u0000/g, (m, i) => btns[Number(i)]), all);
}
/** A link kept as a link: a button with where it goes (an escaped address in, so it's already safe in HTML). */
function linkButton(u) {
  const host = (u.match(/^https?:\/\/(?:www\.|m\.)?([^/?#]+)/i) || [])[1] || '';
  const name = /youtu\.?be/.test(host) ? 'Watch the full video on YouTube' : /tiktok/.test(host) ? 'Watch on TikTok' : /facebook|fb\.watch/.test(host) ? 'Watch on Facebook'
    : /instagram/.test(host) ? 'Open on Instagram' : /twitch/.test(host) ? 'Watch on Twitch' : `Open ${host}`;
  return `<a class="pc-lbtn" href="${u}" target="_blank" rel="noopener nofollow ugc">${icon('play', 13)}<span>${name}</span>${icon('chevronRight', 14)}</a>`;
}

// like Instagram: videos start muted; one tap turns sound on for every video after it (the nights' clips share it: window.heraeSoundOn)

// Photos and videos like Instagram (founder 12-07): edge to edge, swipe between them, videos play muted as they scroll
// into view and loop, tap a video for sound, tap a photo to open it, double-tap to like.
function renderMedia(post) {
  const m = post.media || [], es = embedsOf(post), n = m.length + es.length;   // its own photos and videos, then the videos it links (12-14)
  if (!n) return '';
  // shortcut: sizes aren't stored, so a post that starts with a video (phone video) gets 4:5, photos a square; store w×h on upload to fit each exactly
  const lead = !m.length ? embedShape(es[0]) : 0;   // starting with a linked video: its platform's shape
  return `<div class="pc-media pc-ig${lead ? ' pc-emb-ig' : ''}${(m[0] && m[0].kind === 'video') || (lead && lead < 1) ? ' is-tall' : ''}"${lead ? ` style="--ig-ar:${lead}"` : ''}>
    <div class="pc-track">${m.map((x, i) => `<div class="pc-slide${x.kind === 'video' ? ' is-video' : ''}" data-post-photo="${i}" role="button" tabindex="0" aria-label="${x.kind === 'video' ? 'Video' : 'Photo'} ${i + 1} of ${m.length}">
      ${x.kind === 'video' ? `<video src="${escapeHtml(mediaUrl(x.url))}" poster="${escapeHtml(mediaUrl(x.posterUrl || ''))}" muted playsinline preload="none"></video>${playerControls()}`
        : `<img src="${escapeHtml(mediaUrl(x.url))}" alt="" loading="lazy" decoding="async" draggable="false">`}
    </div>`).join('')}${es.map((e, j) => embedSlide(e, m.length + j, n)).join('')}</div>
    ${n > 1 ? `<span class="pc-count">1/${n}</span><div class="pc-dots" aria-hidden="true">${Array.from({ length: n }, (_, i) => `<i${i ? '' : ' class="on"'}></i>`).join('')}</div>${navButtons()}` : ''}
    <span class="pc-burst" aria-hidden="true">${icon('heart', 92)}</span>
  </div>`;
}

const slideAt = (track) => Math.round(track.scrollLeft / (track.clientWidth || 1));
/** A slide's own shape (width / height), kept between 9:16 and 1.91:1; null while it isn't known yet. */
function slideShape(sl) {
  if (!sl) return null; const e = sl.querySelector('herae-embed'), m = sl.querySelector('img, video');
  const pic = e && e.dataset.tall === '1' && e.querySelector('.emb-poster img[src*="oardefault"]'), own = pic && pic.naturalWidth > 120 ? pic.naturalWidth / pic.naturalHeight : 0;   // a fallback picture (api.js) isn't the Short's shape
  const ar = e ? (own || (e.dataset.tall === '1' || e.dataset.p === 'tiktok' ? 9 / 16 : 16 / 9)) : m ? (m.naturalWidth || m.videoWidth) / (m.naturalHeight || m.videoHeight) : NaN;
  return Number.isFinite(ar) && ar > 0 ? Math.min(1.91, Math.max(0.5625, ar)) : null;
}
// the slide in view plays (sound as last chosen) while the post is on screen; every other video waits
function pcToast(text) { const t = document.createElement('div'); t.className = 'ss2-toast'; t.setAttribute('role', 'status'); t.innerHTML = `${icon('check', 16)} ${escapeHtml(text)}`; document.body.appendChild(t); setTimeout(() => t.remove(), 1800); }
/** Loads a linked video ahead: it plays silently until its first frame, then waits there, back at its start — when it's reached
 *  it starts at once and nothing of it was missed (founder 12-16). away(): it's still not the one to play. */
function warmUp(v, away) {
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
function playIn(ig) {
  const at = slideAt(ig.querySelector('.pc-track'));
  ig.querySelectorAll('.pc-slide').forEach((sl, k) => { const v = sl.querySelector('video, herae-embed'); if (!v) return;
    if (document.fullscreenElement === sl) return;
    if (ig._vis && k === at && !document.querySelector('.rl')) { if (sl._held || sl._scrub || (navigator.connection && navigator.connection.saveData)) return; v.preload = 'auto'; v.muted = !window.heraeSoundOn; paintSound(sl);   /* one choice for every post and reel (founder 12-17: "I have to unmute every one") */ v.play().catch(() => {}); }   // the feed plays silent, as Instagram's (founder 12-15); its sound button, or Reels, for sound
    // on a good line a carousel's linked videos either side load too, and wait on their first frame: a swipe starts one at once,
    // from its start (founder 12-16: fast, never a second missed)
    else if (ig._vis && Math.abs(k - at) === 1 && v.tagName === 'HERAE-EMBED' && /^(youtube|facebook)$/.test(v.dataset.p) && document.documentElement.classList.contains('emb-hq') && !document.querySelector('.rl')) {
      // the one just watched stops (12-17: a Short, or a video that played without a warm-up, kept playing beside the next slide)
      if (!v.paused && !(v._warm && !v._warmDone)) { v.pause(); v._warm = v._warmDone = 1; }
      else { const track = ig.querySelector('.pc-track'), away = () => !(ig._vis && slideAt(track) === k); warmUp(v, away); if (v._warmDone && !v.paused && away()) v.pause(); } }
    else { v.pause(); sl._held = false; sl.classList.remove('is-held'); if (ig._vis && Math.abs(k - at) === 1) v.preload = 'auto'; } });   // the slides either side ready for a swipe
}
// of the posts at least half on screen — in every list on the page, one choice for all (12-17: two lists each played their own) — the
// one nearest the middle plays: never two at once
const onScreen = new Set(); let front = null, due = 0, pageWide = false;
function mediaBehaviour(container) {
  const choose = () => { due = 0; let best = null, far = Infinity;
    for (const ig of onScreen) { if (!ig.isConnected) { onScreen.delete(ig); continue; } if (!ig.querySelector('video, herae-embed')) continue; const r = ig.getBoundingClientRect(), d = Math.abs(r.top + r.height / 2 - innerHeight / 2); if (d < far) { far = d; best = ig; } }
    if (best === front) return; if (front) { front._vis = false; playIn(front); } front = best; if (best) { best._vis = true; playIn(best); } };
  const soonChoose = () => { if (!due) due = requestAnimationFrame(choose); };
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => { es.forEach((en) => { if (en.isIntersecting) onScreen.add(en.target); else onScreen.delete(en.target); }); soonChoose(); }, { threshold: 0.5 }) : null;
  if (!pageWide) { pageWide = true;
    addEventListener('scroll', () => { if (onScreen.size > 1) soonChoose(); }, { passive: true });
    document.addEventListener('visibilitychange', () => { if (front) { front._vis = !document.hidden; playIn(front); } }); }
  // full screen on a post's video: Reels from that video (founder 12-14); caught before the player's own full screen
  container.addEventListener('click', (e) => {
    const b = e.target.closest('[data-vp="full"]'); const card = b && b.closest('.post-card'); if (!card) return;
    e.stopImmediatePropagation(); e.preventDefault(); const post = postById(card.dataset.postId); if (!post) return;
    const sl = b.closest('.pc-slide'); const v = sl && sl.querySelector('video, herae-embed'); if (v) v.pause();
    const em = sl && sl.dataset.embKey ? sl.dataset.embKey : null; const k = em || (post.media || [])[Number(sl && sl.dataset.postPhoto)]?.url;
    openReels(post, k, { at: v ? v.currentTime : 0 });   // carries on from where the post was (founder 12-15)
  }, true);
  // a tap or typing anywhere in a post (its video too — founder 12-17 "only when I'm not interacting"): they're with it (the 'ended'
  // rule below). Not a scroll: a click never fires for a drag, so doom-scrolling past doesn't count
  for (const t of ['click', 'keydown', 'input']) container.addEventListener(t, (e) => { const cd = e.target.closest && e.target.closest('.post-card'); if (cd) cd._touchedAt = Date.now(); }, { capture: true, passive: true });
  attachPlayers(container);
  // a linked video its platform won't play (private, deleted, not allowed here): its slide goes, its name says so (founder 12-14)
  container.addEventListener('error', (e) => {
    if (e.target.tagName !== 'HERAE-EMBED') return; e.stopImmediatePropagation();
    const sl = e.target.closest('.pc-slide'), card = sl && sl.closest('.post-card'), ig = sl && sl.closest('.pc-ig'); if (!sl) return;
    const key = sl.dataset.embKey;
    if (e.target.dataset.p === 'tiktok') { const id = e.target.dataset.id; sl.classList.add('is-tt-out'); sl.innerHTML = `<a class="emb-card emb-card-tt" href="https://www.tiktok.com/video/${encodeURIComponent(id)}" target="_blank" rel="noopener"><span class="emb-play" aria-hidden="true"><svg viewBox="0 0 24 24" width="30" height="30"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg></span><b>Watch on TikTok</b></a>`; return; }
    sl.remove();
    if (card) card.querySelectorAll(`.pc-vlink[data-emb-key="${CSS.escape(key)}"]:not(.is-na)`).forEach((c) => { c.classList.add('is-na'); c.insertAdjacentHTML('beforeend', '<span class="pc-vlink-na">Video not available</span>'); });
    const left = ig ? ig.querySelectorAll('.pc-slide').length : 0;
    if (ig && !left) { ig.remove(); return; }
    if (ig) { const c = ig.querySelector('.pc-count'); if (left < 2) { ig.querySelectorAll('.pc-count, .pc-dots, .pc-nav').forEach((x) => x.remove()); } else { if (c) c.textContent = `${slideAt(ig.querySelector('.pc-track')) + 1}/${left}`; const d = ig.querySelectorAll('.pc-dots i'); if (d.length) d[d.length - 1].remove(); } playIn(ig); }
  }, true);
  // a video that finished: the next slide, or the next post (founder 12-14: "when a video finishes, focus on the next post")
  container.addEventListener('ended', (e) => {
    const sl = e.target.closest && e.target.closest('.pc-slide'); if (!sl || document.fullscreenElement) return;
    // only while they're just scrolling (founder 12-17): reading its comments or its words, typing, a menu or sheet open — it stays
    const cd = sl.closest('.post-card'), ae = document.activeElement;
    if (cd && (Date.now() - (cd._touchedAt || 0) < 15000 || [...cd.querySelectorAll('.comments-block')].some((b) => b.style.display === 'block')
      || (ae && ae !== document.body && cd.contains(ae) && !ae.closest('.pc-slide')) || String(getSelection() || '').trim()
      || document.querySelector('.rl, .modal-overlay, dialog[open], .ss2-wrap, .pf-wrap'))) return;
    const next = sl.nextElementSibling;
    if (next) { sl.parentElement.scrollTo({ left: next.offsetLeft, behavior: 'smooth' }); return; }
    const card = sl.closest('.post-card'); let n = card && card.nextElementSibling;
    while (n && !n.classList.contains('post-card') && !n.querySelector('.post-card')) n = n.nextElementSibling;
    if (n) (n.classList.contains('post-card') ? n : n.querySelector('.post-card')).scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, true);
  // a screen and a half ahead the first clip starts loading, so it plays the moment it's reached
  const near = 'IntersectionObserver' in window ? new IntersectionObserver((es) => es.forEach((en) => { if (!en.isIntersecting) return;
    const v = en.target.querySelector('video, herae-embed'); if (v && v.preload === 'none' && v.dataset.p !== 'tiktok') v.preload = 'metadata'; }), { rootMargin: '100% 0px' }) : null;
  // eight screens away, a linked video's player goes (founder 12-16: slow phones; at three, scrolling back met cold players); near again, it comes back (above)
  const far = 'IntersectionObserver' in window ? new IntersectionObserver((es) => es.forEach((en) => { if (en.isIntersecting) return;
    en.target.querySelectorAll('herae-embed').forEach((w) => { if (w.paused && w.unload) w.unload(); }); }), { rootMargin: '800% 0px' }) : null;   // TikTok only when it's about to show (it limits requests, 12-15)   // its start only (see carousel.js)
  // the post takes its first picture's own shape, kept between Instagram's 4:5 (tall) and 1.91:1 (wide) — a wide shot
  // lost its sides in a square (founder 12-07: "should look like Instagram")
  const shape = (el) => { if (el.classList.contains('pc-emb-ig')) {   // a linked video: its platform's shape, a Short its own (from its tall picture)
      const pic = el.querySelector('.pc-slide:first-child herae-embed[data-tall="1"] .emb-poster img'); if (!pic) return;
      const set = () => { if (pic.naturalWidth > 120 && /oardefault/.test(pic.src)) el.style.setProperty('--ig-ar', String(Math.min(1, Math.max(0.5625, pic.naturalWidth / pic.naturalHeight)))); };
      if (pic.complete) set(); else pic.addEventListener('load', set, { once: true }); return; }
    const m = el.querySelector('.pc-slide img, .pc-slide video'); if (!m) return;
    const set = () => { const w = m.naturalWidth || m.videoWidth, h = m.naturalHeight || m.videoHeight; if (w && h) el.style.setProperty('--ig-ar', String(Math.min(1.91, Math.max(m.tagName === 'VIDEO' ? 0.7 : 0.8, w / h)))); };
    if ((m.naturalWidth || m.videoWidth)) set(); else m.addEventListener(m.tagName === 'VIDEO' ? 'loadedmetadata' : 'load', set, { once: true }); };
  // half a screen before it arrives, the clip in front loads in full: it plays the moment it's reached (founder 12-07)
  const soon = 'IntersectionObserver' in window ? new IntersectionObserver((es) => es.forEach((en) => {
    if (!en.isIntersecting) { en.target.querySelectorAll('herae-embed').forEach((w) => { if (w._warm && !en.target._vis && !w.paused) w.pause(); if (w.dataset.tall === '1' && w.dataset.p === 'youtube' && w.unload) w.unload(); }); return; }   /* a Short off screen: its player goes, fresh when back */   // a warmed clip scrolled past: stops
    const ig = en.target, v = ig.querySelectorAll('.pc-slide')[slideAt(ig.querySelector('.pc-track'))]?.querySelector('video, herae-embed'); if (!v) return; v.preload = 'auto';
    // a YouTube clip loads nothing until it's told to play (12-15: 0.8-1 s to start, even preloaded): it starts silently while it's
    // still on its way, and stops at its first frames — when it's reached, its start is already there
    // (not on a data-saver or 2G line: there the clip on screen gets the whole connection)
    const slow = navigator.connection && (navigator.connection.saveData || /2g/.test(navigator.connection.effectiveType || ''));
    if (!slow && v.tagName === 'HERAE-EMBED' && /^(youtube|facebook)$/.test(v.dataset.p) && v.paused && !ig._vis) warmUp(v, () => !ig._vis); }), { rootMargin: '150% 0px' }) : null;
  const watch = () => { mountStatic(container); container.querySelectorAll('.pc-ig:not([data-io])').forEach((el) => { el.dataset.io = '1'; shape(el); if (io) io.observe(el); if (near) near.observe(el); if (far) far.observe(el); if (soon) soon.observe(el); }); };
  new MutationObserver(watch).observe(container, { childList: true, subtree: true }); watch();
  container.addEventListener('scroll', (e) => {   // swiping: the counter, the dots, and which video plays
    const t = e.target; if (!t.classList || !t.classList.contains('pc-track')) return;
    const ig = t.parentElement; const at = slideAt(t);
    const c = ig.querySelector('.pc-count'); if (c) c.textContent = `${at + 1}/${t.children.length}`;
    ig.querySelectorAll('.pc-dots i').forEach((d, k) => d.classList.toggle('on', k === at));
    playIn(ig);
    // each item its own shape (founder 12-15: "don't keep fixed dimensions, change according to the video"): when the swipe settles,
    // the carousel takes the shape of the one in view — a Short tall, a YouTube video wide, a photo its own
    clearTimeout(t._shapeT); t._shapeT = setTimeout(() => { const ar = slideShape(t.children[slideAt(t)]); if (ar) { ig.style.setProperty('--ig-ar', String(ar)); ig.classList.toggle('is-tall', ar < 1); } }, 140);
  }, true);
}
/** Two taps on a video: like it, or unlike it if it was liked (founder 12-15); the heart bursts only for a like. */
function toggleLike(card) {
  const like = card.querySelector('.like-btn'); if (!like) return;
  if (!like.classList.contains('like-btn-active')) { const b = card.querySelector('.pc-burst'); if (b) { b.classList.remove('go'); void b.offsetWidth; b.classList.add('go'); } }
  like.click();
}
function doubleTapLike(card) {
  const b = card.querySelector('.pc-burst'); if (b) { b.classList.remove('go'); void b.offsetWidth; b.classList.add('go'); }
  const like = card.querySelector('.like-btn'); if (like && !like.classList.contains('like-btn-active')) like.click();
}

function renderBody(post) {
  if (!post.body) return '';
  const st = post.style || {};
  const big = !!st.bg && !(post.media || []).length; const embs = embedsOf(post);
  return `<div class="pc-body ${styleClasses(st, { canBg: big })}">${big ? `<span>${renderText(post.body, post.mentionsAll, embs)}</span>` : renderText(post.body, post.mentionsAll, embs)}</div>`;
}

/** A post's film: poster, title, year, the stars, and Watch together (the watch sheet). Also in Reels' comments sheet. */
export function renderFilm(post) {
  if (!post.film) return '';
  return `<a class="pc-film" href="${escapeHtml(filmHref(post.film))}">
        ${post.film.posterUrl ? `<img src="${escapeHtml(mediaUrl(post.film.posterUrl))}" alt="" loading="lazy">` : `<span class="pc-film-ico">${icon('film', 22)}</span>`}
        <span class="pc-film-text"><b>${escapeHtml(post.film.title)}</b>${post.film.year ? ` <span>${post.film.year}</span>` : ''}
          ${post.rating ? renderStars(post.rating, { size: 'sm' }) : ''}</span>
        ${post.film.id ? `<span class="pc-film-go" role="button" tabindex="0" data-post-act="watch">${icon('play', 14)} Watch together</span>` : `<span class="pc-film-go">${icon('chat', 14)} Reviews</span>`}
      </a>${post.film.id ? rateRow(post.film) : ''}`;
}
/** The small "Rate it" under a linked film (founder 12-15), and a few words with it (founder 12-17: "a small box for a tiny review …
 *  wherever the same film is, your review and rating, edited or deleted"). Stars save at once; the words are an invitation, never a
 *  step (no keyboard pops up). After that, the same film anywhere shows your card: stars, your words, edit, delete. */
const filmRate = new Map();   // film id → { rating, review } as this person left it (every copy on the page agrees)
const stars = (n, cls = '') => [1, 2, 3, 4, 5].map((k) => `<button type="button" data-rate="${k}" class="${n >= k ? 'on' : ''}${cls}" aria-label="${k} star${k > 1 ? 's' : ''}">${n >= k ? '★' : '☆'}</button>`).join('');
function rateInner(st, mode, draft) {
  if (!st || !st.rating) return `<div class="pc-rate-ask"><span>Rate it</span>${stars(0)}</div>`;
  if (mode === 'edit') return `<div class="pc-rate-ask"><span>Your rating</span>${stars(draft ? draft.rating : st.rating)}</div>
    <div class="pc-rv-edit"><textarea class="pc-rv-text" rows="2" maxlength="500" placeholder="What did you think? (optional)" aria-label="A few words about it">${escapeHtml(draft ? draft.review : st.review || '')}</textarea>
      <div class="pc-rv-acts"><label class="pc-rv-anon" title="Others see “A Herae member”, not your name"><input type="checkbox" class="pc-rv-anon-in"${(draft ? draft.anonymous : st.anonymous) ? ' checked' : ''}> Anonymous</label><button type="button" class="pc-rv-quiet" data-rv="${st.review || st.saved ? 'cancel' : 'skip'}">${st.review || st.saved ? 'Cancel' : 'Skip'}</button><button type="button" class="pc-rv-save" data-rv="save">Save</button></div></div>`;
  if (mode === 'del') return `<div class="pc-rv-card is-del"><span>Delete your rating${st.review ? ' and review' : ''}?</span><div class="pc-rv-acts"><button type="button" class="pc-rv-quiet" data-rv="keep">Keep</button><button type="button" class="pc-rv-danger" data-rv="del-yes">Delete</button></div></div>`;
  return `<div class="pc-rv-card"><div class="pc-rv-head"><span class="pc-rv-stars" aria-label="${st.rating} of 5 stars">${'★'.repeat(st.rating)}<i>${'★'.repeat(5 - st.rating)}</i></span><b>Your review</b>${st.anonymous ? '<span class="pc-rv-anon-tag">Anonymous</span>' : ''}
      <button type="button" class="pc-rv-ico" data-rv="edit" aria-label="Edit your review">${icon('edit', 15)}</button><button type="button" class="pc-rv-ico" data-rv="del" aria-label="Delete your review">${icon('trash', 15)}</button></div>
    ${st.review ? `<p class="pc-rv-words">${escapeHtml(st.review)}</p>` : '<button type="button" class="pc-rv-add" data-rv="edit">Add a few words</button>'}</div>`;
}
const rateRow = (f) => { const id = Number(f.id); if (!filmRate.has(id) && f.myRating) filmRate.set(id, { rating: f.myRating, review: f.myReview || '', anonymous: !!f.myAnonymous, saved: true });
  return `<div class="pc-rate" data-rate-film="${id}">${rateInner(filmRate.get(id), 'mine')}</div>`; };
const paintAll = (id, mode = 'mine', except = null) => document.querySelectorAll(`.pc-rate[data-rate-film="${id}"]`).forEach((r) => { if (r !== except) r.innerHTML = rateInner(filmRate.get(id), mode); });
document.addEventListener('click', async (e) => {
  const row = e.target.closest && e.target.closest('.pc-rate'); if (!row) return;
  const b = e.target.closest('[data-rate], [data-rv]'); e.stopPropagation(); if (!b) return; e.preventDefault();   // inside the box: never the post's own tap
  const id = Number(row.dataset.rateFilm), st = filmRate.get(id); if (row.dataset.busy) return;
  const save = async (body) => { row.dataset.busy = '1'; try { return await window.apiRequest('/api/posts/film-rate', { method: 'POST', body: JSON.stringify({ titleId: id, ...body }) }); } finally { delete row.dataset.busy; } };
  const draft = () => ({ rating: row.querySelectorAll('[data-rate].on').length, review: (row.querySelector('.pc-rv-text') || {}).value || '', anonymous: !!(row.querySelector('.pc-rv-anon-in') || {}).checked });
  if (b.dataset.rate) { const k = Number(b.dataset.rate);
    if (row.querySelector('.pc-rv-edit')) { row.querySelectorAll('[data-rate]').forEach((x) => { const on = Number(x.dataset.rate) <= k; x.classList.toggle('on', on); x.textContent = on ? '★' : '☆'; }); return; }   // editing: stars change with Save
    const before = st ? { ...st } : null; filmRate.set(id, { rating: k, review: st ? st.review : '', anonymous: !!(st && st.anonymous), saved: !!(st && st.saved) });
    row.innerHTML = rateInner(filmRate.get(id), 'edit'); paintAll(id, 'mine', row); row.querySelector('.pc-rv-edit').classList.add('is-in');
    try { await save({ rating: k }); } catch (x) { if (before) filmRate.set(id, before); else filmRate.delete(id); paintAll(id); } return; }
  const act = b.dataset.rv;
  if (act === 'edit') { row.innerHTML = rateInner(st, 'edit'); const t = row.querySelector('.pc-rv-text'); row.querySelector('.pc-rv-edit').classList.add('is-in'); if (t) { t.focus(); t.setSelectionRange(t.value.length, t.value.length); } return; }
  if (act === 'skip' || act === 'cancel' || act === 'keep') { if (st) st.saved = true; row.innerHTML = rateInner(st, 'mine'); return; }
  if (act === 'del') { row.innerHTML = rateInner(st, 'del'); return; }
  if (act === 'save') { const d = draft(); if (!d.rating) return; b.disabled = true;
    try { await save({ rating: d.rating, review: d.review.trim(), anonymous: d.anonymous }); filmRate.set(id, { rating: d.rating, review: d.review.trim(), anonymous: d.anonymous, saved: true }); paintAll(id); }
    catch (x) { b.disabled = false; const n = row.querySelector('.pc-rv-note') || row.querySelector('.pc-rv-edit').appendChild(Object.assign(document.createElement('p'), { className: 'pc-rv-note' })); n.textContent = x.message || 'That didn’t save. Try again.'; } return; }
  if (act === 'del-yes') { row.dataset.busy = '1';
    try { await window.apiRequest(`/api/posts/film-rate/${id}`, { method: 'DELETE' }); filmRate.delete(id); paintAll(id); } catch (x) { row.innerHTML = rateInner(st, 'mine'); } finally { delete row.dataset.busy; } }
}, true);
// Ctrl / ⌘ + Enter saves the words
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && e.target.classList && e.target.classList.contains('pc-rv-text')) { const s2 = e.target.closest('.pc-rate').querySelector('[data-rv="save"]'); if (s2) s2.click(); } });
function filmHref(film) { return film.id ? `movie.html?id=${film.id}` : `movie.html?title=${encodeURIComponent(film.title)}`; }

// a post is where people meet (COMMUNITY-PLAN: connect): one tap to ask its author to be friends
// A round icon (founder 12-12, phone: the worded chip cut names to "Kai…" and "Public" in two); its name stays for screen readers.
const SENT = `<span class="pc-friend is-sent" role="img" aria-label="Friend request sent" title="Friend request sent">${icon('check', 15)}</span>`;
function friendChip(post) {
  if (post.isMine || !post.contact || post.contact === 'friends') return '';
  if (post.contact === 'requested') return ` ${SENT}`;
  if (post.contact === 'asked_you') return ` <a class="pc-friend is-ask" href="contacts.html" aria-label="Accept friend request" title="Accept friend request">${icon('userPlus', 15)}</a>`;
  return ` <button type="button" class="pc-friend" data-post-act="addfriend" aria-label="Add friend" title="Add friend">${icon('userPlus', 15)}</button>`;
}

// A poll, voted on right in the post (founder 12-11). The numbers show once you've voted; a tap on another choice moves
// your vote. url: the same vote's public page, which is what Share sends (anyone can vote there without an account).
export function renderPoll(poll) {
  if (!poll) return '';
  const tot = Math.max(1, poll.total);
  return `<div class="pc-poll${poll.shown ? ' is-shown' : ''}" role="group" aria-label="Poll">${poll.options.map((o, i) => {
    const pct = poll.shown ? Math.round((100 * o.votes) / tot) : 0;
    return `<button type="button" class="pc-opt${poll.mine === i ? ' is-mine' : ''}" data-post-act="vote" data-choice="${i}" aria-pressed="${poll.mine === i}">
      ${poll.shown ? `<i style="width:${pct}%"></i>` : ''}<span>${escapeHtml(o.text)}${poll.mine === i ? ` ${icon('check', 15)}` : ''}</span>${poll.shown ? `<b>${pct}%</b>` : ''}</button>`;
  }).join('')}<div class="pc-poll-n">${poll.total === 1 ? '1 vote' : `${poll.total} votes`}${poll.shown ? '' : ' · vote to see the result'}</div></div>`;
}

/** Who can open this post's link, for the Share and Copy link notes (founder 12-11: "make sure privacy is super respected"). */
function linkAudience(post) {
  if (post.group && post.group.kind !== 'page' && post.group.visibility !== 'public') return `Only members of ${post.group.name} can open this link.`;
  if (post.group) return '';   // a public group or a Page: anyone can read it
  if (post.visibility === 'friends') return post.isMine ? 'Only your friends can open this link.' : `Only ${post.displayName || post.username}’s friends can open this link.`;
  if (post.visibility === 'private') return 'Only you can open this link.';
  return '';
}
const ROLE_TAG = { owner: 'Admin', admin: 'Admin', mod: 'Moderator' };

// every post drawn on this page, by id: the link menu and Reels need the whole post (data-post-json keeps only the media)
const POSTS = new Map();
export const postById = (id) => POSTS.get(Number(id)) || null;
// A post's YouTube video is also a way into a night: the room opens on it (12-22; no post led to one before)
function watchTogether(post) {
  const e = embedsOf(post).find((x) => x.p === 'youtube' && /^[\w-]{11}$/.test(x.id));
  return e ? `<p class="pc-room"><a class="btn btn-ghost btn-sm" rel="nofollow" href="/room.html?go=1&v=${e.id}">${icon('users', 15)} Watch this with someone</a></p>` : '';
}

export function renderPostCard(post, opts) {   // opts.focus: a comment's id, shown instead of the best two
  if (post && post.id) POSTS.set(Number(post.id), post);
  const focus = (opts && Number(opts.focus)) || 0;   // (lists call this with map(), whose second argument is a number)
  const a = AUDIENCES[post.visibility] || AUDIENCES.public;
  const name = post.displayName || post.username;
  const pagePost = !!(post.group && post.group.kind === 'page');   // a Page's post: the Page is the author (founder 12-06)
  // Like Facebook (founder 12-11): a Page's or group's post leads with its logo and name, the person who posted it small on
  // the logo's corner and named underneath. Inside the group itself the person leads, as everyone there knows the group.
  const g = post.group; const gHref = g ? `${pagePost ? 'pages' : 'groups'}.html?g=${encodeURIComponent(g.slug)}` : '';
  const led = !!g && (pagePost || !((location.pathname.endsWith('/groups.html') && new URLSearchParams(location.search).get('g') === g.slug) || location.pathname === `/g/${g.slug}`));   // /g/<slug>: its public address
  const person = { username: post.username, avatarUrl: post.avatarUrl };
  const anon = !!post.anonymous && !post.isMine;   // an anonymous review (founder 12-17): no name, picture or profile for anyone else
  return `
  <article class="feed-card post-card${post.pinned ? ' is-pinned' : ''}" data-post-id="${post.id}" data-post-owner="${escapeHtml(post.username)}" data-link-note="${escapeHtml(linkAudience(post))}"${g ? ` data-group="${escapeHtml(g.slug)}"` : ''}${post.poll && post.poll.url ? ` data-poll-url="${escapeHtml(post.poll.url)}${post.poll.mine == null ? '' : `/${post.poll.mine}`}"` : ''} data-post-json='${escapeHtml(JSON.stringify({ id: post.id, visibility: post.visibility, media: (post.media || []).map((x) => ({ u: x.url, k: x.kind, p: x.posterUrl || null })) }))}'>
    ${post.pinned ? `<div class="pc-why pc-pinned">${icon('tack', 13)} ${g && g.kind !== 'page' ? 'Pinned by the moderators' : 'Pinned'}</div>` : ''}${post.why ? `<div class="pc-why">Because ${escapeHtml(post.why)}</div>` : ''}
    <header class="pc-head">
      ${led ? `<div class="pc-duo"><a class="pc-page-mark" href="${gHref}" aria-hidden="true" tabindex="-1">${g.logoUrl ? `<img src="${escapeHtml(g.logoUrl)}" alt="">` : escapeHtml(g.name.trim().charAt(0).toUpperCase())}</a>${renderAvatarLink(person, { size: 'sm' })}</div>`
        : anon ? `<span class="avatar avatar-md pc-anon-av" aria-hidden="true">${icon('user', 20)}</span>` : renderAvatarLink(person, { size: 'md' })}
      <div class="pc-who">
        <div class="pc-name">${led ? `<a class="user-link" href="${gHref}">${escapeHtml(g.name)}</a>${!pagePost || g.manages || post.isMine || typeof g.following !== 'boolean' ? '' : pageFollowBtn(g.slug, g.following)}`
          : anon ? '<span class="pc-anon">A Herae member</span>' : `${renderUserLink(post.username, { label: name })}${post.supporter ? ` <span class="pc-supporter" title="Supports Herae with Together">${icon('heart', 12)}</span>` : ''}`}</div>
        <div class="pc-sub">${!led && post.displayName && !anon ? `<span class="pc-handle">@${escapeHtml(post.username)}</span> · ` : ''}${led ? `${renderUserLink(post.username, { label: name, className: 'pc-by' })}${ROLE_TAG[post.role] && !pagePost ? ` <span class="herae-tag role-tag">${ROLE_TAG[post.role]}</span>` : ''} · ` : ''}<time datetime="${escapeHtml(post.createdAt)}">${escapeHtml(formatRelative(post.createdAt))}</time>${post.editedAt ? ' · edited' : ''}
          · ${pagePost ? `<span class="pc-aud">${icon('globe', 13)} Public</span>` : g ? `<span class="pc-aud" title="Posted in this group: its members see it">${icon('users', 13)} Group</span>`
            : post.isMine ? `<button type="button" class="pc-aud pc-aud-btn" data-post-act="audmenu" title="${escapeHtml(a.help)} · tap to change">${icon(a.icon, 13)} ${a.label}</button>`
            : `<span class="pc-aud" title="${escapeHtml(a.help)}">${icon(a.icon, 13)} ${a.label}</span>`}${post.anonymous && post.isMine ? ' · <span class="pc-aud" title="Others see “A Herae member”, not your name">Anonymous</span>' : ''}${post.rising ? ` · <span class="pc-rising">${icon('zap', 12)} Rising</span>` : ''}${post.hidden ? ' · <span class="pc-hidden">Hidden while it’s reviewed</span>' : ''}</div>
      </div>
      ${pagePost || anon ? '' : friendChip(post)}
      <div class="pc-menu-wrap">
        <button type="button" class="icon-btn pc-menu-btn" aria-label="More" aria-haspopup="menu">${icon('more', 18)}</button>
        <div class="pc-menu" role="menu" hidden>
          <button type="button" role="menuitem" data-post-act="saveto">${icon('bookmark', 16)} <span>Save to playlist…</span></button>
          ${post.likes.count ? `<button type="button" role="menuitem" data-post-act="likes">${icon('heart', 16)} Who liked it</button>` : ''}
          <button type="button" role="menuitem" data-post-act="copy">${icon('link', 16)} <span>Copy link</span></button>
          ${(g && g.manages) || (post.isMine && !g) ? `<button type="button" role="menuitem" data-post-act="pin">${icon('tack', 16)} ${post.pinned ? 'Unpin' : g ? 'Pin to the top' : 'Pin to your page'}</button>` : ''}
          ${post.pinned && ((g && g.manages) || (post.isMine && !g)) ? `<button type="button" role="menuitem" data-post-act="pinup">${icon('chevronUp', 16)} Move up</button><button type="button" role="menuitem" data-post-act="pindown">${icon('chevronDown', 16)} Move down</button>` : ''}
          ${post.isMine || (g && g.manages) ? `<button type="button" role="menuitem" data-post-act="lock">${icon('chat', 16)} ${post.locked ? 'Turn comments on' : 'Turn off comments'}</button>` : ''}
          ${g && g.manages && !post.isMine ? `<button type="button" role="menuitem" data-post-act="modrm" class="pc-danger">${icon('trash', 16)} Remove from the ${g.kind === 'page' ? 'page' : 'group'}</button>` : ''}
          ${post.isMine ? `
            ${post.group ? '' : Object.entries(AUDIENCES).map(([k, x]) => `<button type="button" role="menuitemradio" aria-checked="${k === post.visibility}" data-post-act="aud" data-aud="${k}">${icon(x.icon, 16)} ${x.label}</button>`).join('')}
            <button type="button" role="menuitem" data-post-act="edit">${icon('edit', 16)} Edit post</button>
            <button type="button" role="menuitem" data-post-act="delete" class="pc-danger">${icon('trash', 16)} Delete post</button>`
          : `<button type="button" role="menuitem" data-post-act="hide">${icon('x', 16)} Not interested</button>
            <button type="button" role="menuitem" data-post-act="report">${icon('info', 16)} Report post</button>`}
        </div>
      </div>
    </header>
    ${renderMedia(post)}
    ${renderBody(post)}
    ${watchTogether(post)}
    ${renderPoll(post.poll)}
    ${renderFilm(post)}
    <div class="pc-foot">
      ${renderReactionRow('post', post.id, post.likes, post.comments, { focus, count: post.commentCount ?? post.comments.length, locked: !!post.locked, canComment: post.isMine || !!(g && g.manages) })}
      <button type="button" class="pc-share" data-post-act="share" aria-label="Share">${icon('share', 18)}<span>Share</span></button>
      ${renderDown(post)}
    </div>
  </article>`;
}

/** Menus, audience changes, delete, report, photo viewer: one delegated handler per container. */
// Follow / Following by a page's name on its posts (founder 12-07): one tap either way, every post from that page agrees
const pageFollowBtn = (slug, on) => `<button type="button" class="pc-follow${on ? ' is-on' : ''}" data-page-follow="${escapeHtml(slug)}" aria-pressed="${on ? 'true' : 'false'}">${on ? 'Following' : 'Follow'}</button>`;
async function togglePageFollow(btn) {
  const slug = btn.dataset.pageFollow; const on = btn.classList.contains('is-on');
  const set = (v) => document.querySelectorAll(`[data-page-follow="${CSS.escape(slug)}"]`).forEach((b) => { b.classList.toggle('is-on', v); b.setAttribute('aria-pressed', String(v)); b.textContent = v ? 'Following' : 'Follow'; });
  set(!on);
  try { await window.apiRequest(`/api/groups/${encodeURIComponent(slug)}/${on ? 'leave' : 'join'}`, { method: 'POST' }); }
  catch (err) { set(on); window.alert(err.message || 'Could not do that.'); }
}

// Posts that were really on screen (half of the card for a second) are told to the server in batches, so the feed can put
// them behind what's new next time (founder 12-07, as Instagram does). Your own posts aren't counted.
const seenQ = new Set(), seenSent = new Set(); let seenT = 0;
const flushSeen = () => { clearTimeout(seenT); seenT = 0; if (!seenQ.size || !window.apiRequest) return; const ids = [...seenQ].slice(0, 60); ids.forEach((i) => { seenQ.delete(i); seenSent.add(i); });
  window.apiRequest('/api/posts/seen', { method: 'POST', body: JSON.stringify({ ids }), keepalive: true }).catch(() => {}); };
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushSeen(); });
function watchSeen(container) {
  if (!('IntersectionObserver' in window)) return;
  const io = new IntersectionObserver((es) => es.forEach((en) => { const c = en.target;
    if (en.isIntersecting) { c._seenT = setTimeout(() => { const id = Number(c.dataset.postId); io.unobserve(c);
      if (id && !seenSent.has(id)) { seenQ.add(id); if (!seenT) seenT = setTimeout(flushSeen, 4000); } }, 1000); }
    else clearTimeout(c._seenT); }), { threshold: 0.5 });
  const watch = () => container.querySelectorAll('.post-card:not([data-seen-io])').forEach((c) => { c.dataset.seenIo = '1'; if (c.dataset.postOwner !== ((window.getAuth && window.getAuth()) || {}).username) io.observe(c); });
  new MutationObserver(watch).observe(container, { childList: true, subtree: true }); watch();
}

export function attachPostCardHandlers(container, { onDeleted } = {}) {
  attachReactionHandlers(container);   // likes, comments, replies: group and hashtag pages never had them (12-12)
  mediaBehaviour(container); watchSeen(container);
  container.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('pc-vlink')) { e.preventDefault(); e.target.click(); } });
  container.addEventListener('click', async (e) => {
    const card = e.target.closest('.post-card');
    if (!card) return;
    const vl = e.target.closest('.pc-vlink'); if (vl) {   // the link's name: watch it here, where it lives, or together (linkMenu.js)
      e.preventDefault(); const key = vl.dataset.embKey; const post = postById(card.dataset.postId) || {};
      const em = embedsOf(post).find((x) => `${x.p}:${x.id}` === key); if (!em) return;
      const sl = card.querySelector(`.pc-slide[data-emb-key="${CSS.escape(key)}"]`);
      openLinkMenu(em, { unavailable: vl.classList.contains('is-na'), playHere: sl ? () => {
        const ig = sl.closest('.pc-ig'); ig.scrollIntoView({ behavior: 'smooth', block: 'center' }); ig.querySelector('.pc-track').scrollTo({ left: sl.offsetLeft, behavior: 'smooth' });
        const v = sl.querySelector('herae-embed, video'); if (v) { window.heraeSoundOn = true; v.muted = false; sl._held = false; v.play(); } } : null });
      return; }
    const nav = e.target.closest('[data-nav]'); if (nav) { const t = nav.closest('.pc-ig').querySelector('.pc-track'); t.scrollBy({ left: Number(nav.dataset.nav) * t.clientWidth, behavior: 'smooth' }); return; }
    const pf = e.target.closest('[data-page-follow]'); if (pf) { togglePageFollow(pf); return; }
    const menuBtn = e.target.closest('.pc-menu-btn');
    const menu = card.querySelector('.pc-menu');
    if (menuBtn) { const open = menu.hidden; container.querySelectorAll('.pc-menu').forEach((m) => { m.hidden = true; }); menu.hidden = !open; return; }
    const photo = e.target.closest('[data-post-photo]');
    // one tap on a video: Reels, at this video and this moment, at once (founder 12-15) — its own controls keep their jobs
    // two quick taps: like or unlike (never a pause, founder 12-15)
    if (photo && photo.querySelector('video, herae-embed') && !e.target.closest('[data-vp], .vp-seek')) {
      if (Date.now() - (photo._skipTap || 0) < 400) return;
      clearTimeout(photo._timer);
      if (Date.now() - (photo._t || 0) < 250) { photo._t = 0; toggleLike(card); return; }
      photo._t = Date.now();
      photo._timer = setTimeout(() => { const post = postById(card.dataset.postId); const v = photo.querySelector('video, herae-embed'); if (!post || !v) return;
        v.pause(); openReels(post, photo.dataset.embKey || (post.media || [])[Number(photo.dataset.postPhoto)]?.url, { at: v.currentTime || 0 }); }, 250);
      return;
    }
    if (photo) {   // one tap: a photo opens; two quick taps: like
      clearTimeout(photo._timer);
      if (Date.now() - (photo._t || 0) < 300) { photo._t = 0; doubleTapLike(card); return; }
      photo._t = Date.now();
      photo._timer = setTimeout(() => {
        if (photo.querySelector('video, herae-embed')) { if (Date.now() - (photo._skipTap || 0) > 400) tapVideo(photo); }
        else openPhotos(JSON.parse(card.dataset.postJson).media, Number(photo.dataset.postPhoto));
      }, 300);
      return;
    }
    const act = e.target.closest('[data-post-act]');
    if (!act) return;
    const id = card.dataset.postId;
    // the film's Watch together: who with, then add to your list together / suggest in chat / watch now (founder 12-15)
    if (act.dataset.postAct === 'saveto') { const p = postById(id); if (p) { act.closest('.pc-menu').hidden = true; openSaveSheet(p); } return; }   // Saved or a playlist (founder 12-15)
    if (act.dataset.postAct === 'watch') { e.preventDefault(); const p = postById(id); if (p && p.film) openWatchSheet({ film: p.film }); return; }
    if (act.dataset.postAct === 'audmenu') {   // the audience chip on your own post opens the same menu, already at "who sees it"
      container.querySelectorAll('.pc-menu').forEach((m) => { if (m !== menu) m.hidden = true; }); menu.hidden = !menu.hidden; return;
    }
    if (act.dataset.postAct === 'vote') {
      const box = act.closest('.pc-poll'); if (box.dataset.busy) return; box.dataset.busy = '1';
      try {
        const { poll } = await window.apiRequest(`/api/posts/${encodeURIComponent(id)}/vote`, { method: 'POST', body: JSON.stringify({ choice: Number(act.dataset.choice) }) });
        if (poll.url) card.dataset.pollUrl = `${poll.url}/${poll.mine}`;
        box.outerHTML = renderPoll(poll);
      } catch (err) { delete box.dataset.busy; window.alert(err.message); }
      return;
    }
    if (act.dataset.postAct === 'share') { const p = postById(id); if (p) openSendSheet(p, { note: card.dataset.linkNote }); else sharePost(id, act, card.dataset.pollUrl, card.dataset.linkNote); return; }   // send it to someone in messages, or copy / other apps (founder 12-14)
    if (act.dataset.postAct === 'pinup' || act.dataset.postAct === 'pindown') {   // the order of the pins (founder 12-16)
      menu.hidden = true; const up = act.dataset.postAct === 'pinup';
      try { await window.apiRequest(`/api/posts/${encodeURIComponent(id)}/pin-move`, { method: 'POST', body: JSON.stringify({ dir: up ? 'up' : 'down' }) });
        const sib = up ? card.previousElementSibling : card.nextElementSibling;
        if (sib && sib.classList.contains('is-pinned')) { if (up) sib.before(card); else sib.after(card); card.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
        pcToast(up ? 'Moved up' : 'Moved down');
      } catch (err) { window.alert(err.message); }
      return;
    }
    if (['pin', 'lock', 'modrm'].includes(act.dataset.postAct)) {   // moderators (and, for comments off, the author)
      menu.hidden = true; const slugG = card.dataset.group; const enc = encodeURIComponent(id);
      try {
        if (act.dataset.postAct === 'modrm') { if (!window.confirm('Remove this post? Its author is not told who removed it; the other moderators see it in the log.')) return; await window.apiRequest(`/api/groups/${encodeURIComponent(slugG)}/posts/${enc}`, { method: 'DELETE' }); card.remove(); return; }
        const r = await window.apiRequest(`/api/posts/${enc}/${act.dataset.postAct === 'pin' ? 'pin' : 'lock'}`, { method: 'POST' });
        const { post } = await window.getPost(id); if (r.pinned !== undefined) post.pinned = r.pinned || undefined;   // a single post carries no pin of its own page
        const tmp = document.createElement('div'); tmp.innerHTML = renderPostCard(post); const fresh = tmp.firstElementChild; card.replaceWith(fresh);
        if (r.pinned) { const list = fresh.parentElement, first = list && [...list.children].find((x) => x !== fresh && x.classList.contains('post-card')); if (first && first !== fresh) first.before(fresh); }   // on top, as it will be
        if (r.pinned !== undefined) pcToast(r.pinned ? (card.dataset.group ? 'Pinned to the top' : 'Pinned to your page') : 'Unpinned');
      } catch (err) { window.alert(err.message); }
      return;
    }
    if (['save', 'hide', 'likes', 'copy'].includes(act.dataset.postAct)) {
      try {
        if (act.dataset.postAct === 'copy') { await navigator.clipboard.writeText(card.dataset.pollUrl || `${location.origin}/post.html?type=post&id=${encodeURIComponent(id)}`); act.querySelector('span').textContent = card.dataset.linkNote ? `Link copied. ${card.dataset.linkNote}` : 'Link copied'; return; }
        if (act.dataset.postAct === 'likes') { menu.hidden = true; whoLiked((await window.apiRequest(`/api/posts/${encodeURIComponent(id)}/likes`)).people); return; }
        const r = await window.apiRequest(`/api/posts/${encodeURIComponent(id)}/${act.dataset.postAct}`, { method: 'POST' });
        if (act.dataset.postAct === 'save') act.querySelector('span').textContent = r.saved ? 'Saved · remove' : 'Save post';
        else {   // not interested: the card steps aside, with the way back
          menu.hidden = true; const gone = document.createElement('div'); gone.className = 'feed-card pc-gone'; gone.innerHTML = '<span>You won’t see this post again.</span><button type="button" class="pc-undo">Undo</button>';
          gone.querySelector('button').onclick = async () => { try { await window.apiRequest(`/api/posts/${encodeURIComponent(id)}/hide`, { method: 'POST' }); gone.replaceWith(card); } catch (err) { window.alert(err.message); } };
          card.replaceWith(gone);
        }
      } catch (err) { window.alert(err.message); }
      return;
    }
    if (act.dataset.postAct === 'addfriend') {
      act.disabled = true;
      try {
        await requestContact(card.dataset.postOwner);
        container.querySelectorAll(`.post-card[data-post-owner="${CSS.escape(card.dataset.postOwner)}"] [data-post-act="addfriend"]`)
          .forEach((b) => { b.outerHTML = SENT; });
      } catch (err) { act.disabled = false; window.alert(err.message); }
      return;
    }
    if (act.dataset.postAct === 'report') {   // the reason, then it's sent
      menu.innerHTML = '<div class="pc-menu-title">Why are you reporting it?</div>' + REASONS.map(([k, l]) =>
        `<button type="button" role="menuitem" data-post-act="reportwhy" data-why="${k}">${l}</button>`).join('');
      return;
    }
    menu.hidden = true;
    if (act.dataset.postAct === 'edit') {   // founder 12-07: an edit has everything a new post has — the same form, filled in
      let post; try { ({ post } = await window.apiRequest(`/api/posts/${encodeURIComponent(id)}`)); } catch (err) { window.alert(err.message); return; }
      const prev = document.activeElement;
      const bd = document.createElement('div'); bd.className = 'cd-backdrop mm-backdrop pe-backdrop';
      bd.innerHTML = `<div class="mm-card pe-card" role="dialog" aria-modal="true" aria-labelledby="peT"><div class="mm-head"><h2 id="peT">Edit post</h2>
        <button type="button" class="icon-btn mm-x" aria-label="Close">${icon('x', 18)}</button></div><div class="pe-body"></div></div>`;
      document.body.appendChild(bd); document.body.classList.add('cd-open');
      let back = null; const close = () => { bd.remove(); document.body.classList.remove('cd-open'); document.removeEventListener('keydown', onKey); if (back) back(); if (prev && prev.focus) prev.focus(); };
      if (window.heraeBackClose) back = window.heraeBackClose(close);   // Back closes it (founder 12-17)
      const onKey = (e) => { if (e.key === 'Escape') close(); };
      document.addEventListener('keydown', onKey);
      bd.addEventListener('click', (e) => { if (e.target === bd || e.target.closest('.mm-x')) close(); });
      const me = { username: post.username, avatarUrl: post.avatarUrl };
      mountComposer(bd.querySelector('.pe-body'), { me, edit: post, onCancel: close,
        onSaved: (p) => { const now = document.querySelector(`.post-card[data-post-id="${CSS.escape(String(id))}"]`); if (now) now.outerHTML = renderPostCard(p); close(); } }).focus();
      return;
    }
    try {
      if (act.dataset.postAct === 'aud') {
        const { post } = await updatePost(id, { visibility: act.dataset.aud });
        card.outerHTML = renderPostCard(post);
      } else if (act.dataset.postAct === 'delete') {
        if (!window.confirm('Delete this post? Its photos, likes and comments go too.')) return;
        await deletePost(id); card.remove(); if (onDeleted) onDeleted(id);
      } else if (act.dataset.postAct === 'reportwhy') {
        await reportContent({ type: 'post', id: String(id), username: card.dataset.postOwner, reason: act.dataset.why });
        const note = document.createElement('div'); note.className = 'pc-reported'; note.textContent = 'Thanks — we’ll look at it. You can also block them from their page.';
        card.querySelector('.pc-head').after(note);
      }
    } catch (err) { window.alert(err.message); }
  });
  document.addEventListener('click', (e) => { if (!e.target.closest('.pc-menu-wrap')) container.querySelectorAll('.pc-menu').forEach((m) => { m.hidden = true; }); });
}

function whoLiked(people) {
  const d = document.createElement('dialog'); d.className = 'pc-likes'; d.setAttribute('aria-label', 'Who liked it');
  d.innerHTML = `<header><b>Liked by</b><button type="button" class="icon-btn" aria-label="Close">${icon('x', 18)}</button></header>${people.map((u) => `<div class="pc-liker">${renderAvatarLink(u, { size: 'md' })}${renderUserLink(u.username)}${u.official ? '<span class="herae-tag">Herae team</span>' : ''}</div>`).join('') || '<p>Nobody yet.</p>'}`;
  d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('.icon-btn')) d.close(); }); d.addEventListener('close', () => d.remove()); document.body.append(d); d.showModal();
}

// Share: the phone's own share sheet where there is one, else the link is copied. The link opens the post for anyone
// signed in (a public post is never on the open web, except a film review's words on the film's page); a Herae poll's link
// is its public vote page.
async function sharePost(id, btn, pollUrl, note) {
  const url = pollUrl || `${location.origin}/post.html?type=post&id=${encodeURIComponent(id)}`;
  // not public: the link only, with who can open it (anyone else gets "not available", and nothing about the post)
  if (note && !pollUrl) { linkDialog(url, note); try { window.trackEvent && window.trackEvent('post_share', { surface: 'card', audience: 'limited' }); } catch (e) { /* best-effort */ } return; }
  try {
    if (navigator.share) { await navigator.share({ title: 'A post on Herae', url }); return; }
    await navigator.clipboard.writeText(url);
    const label = btn.querySelector('span'); const was = label.textContent; label.textContent = 'Link copied';
    setTimeout(() => { label.textContent = was; }, 1800);
  } catch (e) { /* closed the share sheet */ }
  try { window.trackEvent && window.trackEvent('post_share', { surface: 'card' }); } catch (e) { /* best-effort */ }
}

function linkDialog(url, note) {
  const d = document.createElement('dialog'); d.className = 'pc-likes link-dialog'; d.setAttribute('aria-label', 'Share this post');
  d.innerHTML = `<header><b>Share this post</b><button type="button" class="icon-btn" data-x aria-label="Close">${icon('x', 18)}</button></header><p class="link-note">${icon('lock', 15)} ${escapeHtml(note)} Anyone else who opens it sees only that it isn’t available.</p><div class="link-row"><input readonly value="${escapeHtml(url)}" aria-label="Link"><button type="button" class="btn btn-primary" data-copy>Copy link</button></div>`;
  d.addEventListener('click', async (e) => {
    if (e.target === d || e.target.closest('[data-x]')) { d.close(); return; }
    const b = e.target.closest('[data-copy]'); if (!b) return;
    try { await navigator.clipboard.writeText(url); b.textContent = 'Copied'; } catch (x) { d.querySelector('input').select(); }
  });
  d.addEventListener('close', () => d.remove()); document.body.append(d); d.showModal();
}

function openPhotos(items, start) {
  let i = start;
  const o = document.createElement('div');
  o.className = 'pc-viewer'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-label', 'Photos and videos');
  const urls = items;
  const paint = () => {
    const it = items[i];
    o.innerHTML = `${it.k === 'video' ? `<video src="${escapeHtml(mediaUrl(it.u))}" poster="${escapeHtml(mediaUrl(it.p || ''))}" controls autoplay playsinline></video>`
      : `<img src="${escapeHtml(mediaUrl(it.u))}" alt="">`}
      ${urls.length > 1 ? `<button type="button" class="pc-v-prev" aria-label="Previous">${icon('chevronLeft', 26)}</button><button type="button" class="pc-v-next" aria-label="Next">${icon('chevronRight', 26)}</button><span class="pc-v-count">${i + 1} / ${urls.length}</span>` : ''}
      <button type="button" class="pc-v-close" aria-label="Close">${icon('x', 22)}</button>`;
  };
  const close = () => { o.remove(); document.removeEventListener('keydown', key); };
  const key = (e) => { if (e.key === 'Escape') close(); if (e.key === 'ArrowRight') { i = (i + 1) % urls.length; paint(); } if (e.key === 'ArrowLeft') { i = (i - 1 + urls.length) % urls.length; paint(); } };
  o.addEventListener('click', (e) => {
    if (e.target.closest('.pc-v-next')) { i = (i + 1) % urls.length; paint(); }
    else if (e.target.closest('.pc-v-prev')) { i = (i - 1 + urls.length) % urls.length; paint(); }
    else if (e.target.closest('.pc-v-close') || e.target === o) close();
  });
  document.addEventListener('keydown', key);
  paint(); document.body.appendChild(o);
}
