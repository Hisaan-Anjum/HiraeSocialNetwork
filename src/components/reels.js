// reels.js — Reels (founder 12-14: "a section for scrolling reels/videos that only has videos… just like TikTok or Instagram"):
// every video in the feed — posted clips and linked YouTube / TikTok videos — one at a time, full screen, scroll or swipe for
// the next. It starts at the video tapped (or the feed's first), plays with sound, moves on by itself when one ends, and loads
// more as you go. Light: only the one in view and its two neighbours hold a player; the rest are pictures.
'use strict';

import { icon } from '../lib/icons.js';
import { escapeHtml } from '../lib/util.js';
import { lockScroll } from '../lib/scrollLock.js';
import { playerControls, attachPlayers, tapVideo } from './videoPlayer.js';
import { embedsOf, labelOf, UNAVAILABLE } from './embedPlayer.js';
import { postById } from './postCard.js';
import { openLinkMenu } from './linkMenu.js';

const DRIVEN = new Set(['youtube', 'tiktok']);
const keyOf = (m) => (m.p ? `${m.p}:${m.id}` : m.url);
/** A post's videos as reels: its own clips, then the YouTube / TikTok videos it links (Instagram and Facebook keep their own
 *  player and touches, which a swipe can't pass, so they stay in the post). */
const reelsOf = (post) => [...(post.media || []).filter((m) => m.kind === 'video'), ...embedsOf(post).filter((e) => DRIVEN.has(e.p) && !UNAVAILABLE.has(`${e.p}:${e.id}`))].map((m) => ({ post, m }));

function player(m) {
  if (m.p) return `<herae-embed data-p="${m.p}" data-id="${m.id}" data-start="${m.start || 0}"${m.tall ? ' data-tall="1"' : ''}></herae-embed>`;
  return `<video src="${escapeHtml(window.mediaUrl(m.url))}" poster="${escapeHtml(window.mediaUrl(m.posterUrl || ''))}" playsinline preload="auto"></video>`;
}
function poster(m) {
  const u = m.p === 'youtube' ? `https://i.ytimg.com/vi/${m.id}/hqdefault.jpg` : m.p ? '' : window.mediaUrl(m.posterUrl || '');
  return u ? `<img class="rl-poster" src="${escapeHtml(u)}" alt="" referrerpolicy="no-referrer">` : '';
}
// the post's words: escaped, each linked video as its coloured name (never the address), other links plain text
function textHtml(post) {
  const es = embedsOf(post).filter((e) => e.link); let out = escapeHtml((post.body || '').trim());
  for (const e of es) out = out.split(escapeHtml(e.link)).join(`<span class="pc-vlink pc-vlink-${e.p}" role="button" tabindex="0" data-emb-key="${e.p}:${e.id}">▶ <b>${escapeHtml(labelOf(e))}</b></span>`);
  return out.replace(/\n+/g, '<br>');
}
const filmHtml = (post) => { const f = post.film; if (!f || !f.title) return '';
  const href = f.id ? `movie.html?id=${f.id}` : `movie.html?title=${encodeURIComponent(f.title)}`;
  return `<a class="rl-film" href="${escapeHtml(href)}">${f.posterUrl ? `<img src="${escapeHtml(window.mediaUrl(f.posterUrl))}" alt="">` : '<span class="rl-film-ph"></span>'}<span><b>${escapeHtml(f.title)}</b>${post.rating ? `<small aria-label="${post.rating} out of 5">${'★'.repeat(post.rating)}${'☆'.repeat(5 - post.rating)}</small>` : f.year ? `<small style="color:#ddd">${escapeHtml(String(f.year))}</small>` : ''}</span></a>`; };

/** Open Reels at this post's video (key: the media url or "platform:id" of the one tapped), or at the feed's first. */
export function openReels(start = null, key = null) {
  if (document.querySelector('.rl')) return;
  window.heraeSoundOn = true;   // reels play with sound, as TikTok does (opening them was a tap)
  const items = [], seen = new Set();
  const add = (post) => { if (!post || seen.has(post.id)) return; seen.add(post.id); for (const r of reelsOf(post)) items.push(r); };
  if (start) { seen.add(start.id); const all = reelsOf(start); const k = Math.max(0, all.findIndex((r) => keyOf(r.m) === key)); items.push(...all.slice(k)); }
  // the posts already on the page after it, then the feed's next pages
  const cards = [...document.querySelectorAll('.post-card[data-post-id]')];
  const from = start ? cards.findIndex((c) => Number(c.dataset.postId) === start.id) : -1;
  for (const c of cards.slice(from + 1)) add(postById(c.dataset.postId));
  let cursor = null, more = true, loading = false;

  const el = document.createElement('div'); el.className = 'rl'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Reels');
  el.innerHTML = `<div class="rl-list"></div><button type="button" class="rl-close" aria-label="Close reels">${icon('x', 22)}</button><div class="rl-title">Reels</div>
    <div class="rl-empty" hidden>Loading…</div>`;
  document.body.appendChild(el);
  const list = el.querySelector('.rl-list'); attachPlayers(list);
  const release = lockScroll(() => close());
  function close() { list.querySelectorAll('video').forEach((v) => { v.pause(); v.removeAttribute('src'); v.load(); }); el.remove(); release(); document.removeEventListener('keydown', keys); }
  el.querySelector('.rl-close').onclick = close;

  const shell = (r, i) => {
    const p = r.post, likes = (p.likes && p.likes.count) || 0, mine = !!(p.likes && p.likes.likedByMe);
    const d = document.createElement('section'); d.className = 'rl-item'; d.dataset.i = String(i);
    d.innerHTML = `<div class="pc-slide is-video rl-slide" role="button" tabindex="0" aria-label="Video ${i + 1}">${poster(r.m)}</div>
      <div class="rl-info"><a class="rl-who" href="user.html?u=${encodeURIComponent(p.username)}">${p.avatarUrl ? `<img src="${escapeHtml(window.mediaUrl(p.avatarUrl))}" alt="">` : `<span class="rl-av">${escapeHtml((p.displayName || p.username || '?')[0].toUpperCase())}</span>`}${escapeHtml(p.displayName || p.username)}</a>
        ${p.body && p.body.trim() ? `<p class="rl-text">${textHtml(p)}</p><button type="button" class="rl-more" hidden>more</button>` : ''}${filmHtml(p)}</div>
      <div class="rl-rail">
        <button type="button" class="rl-act rl-like${mine ? ' is-on' : ''}" aria-pressed="${mine}" aria-label="Like">${icon('heart', 28)}<span>${likes || ''}</span></button>
        <a class="rl-act" href="post.html?type=post&id=${p.id}" aria-label="Comments">${icon('chat', 28)}<span>${p.commentCount || ''}</span></a>
        <button type="button" class="rl-act rl-share" aria-label="Share">${icon('share', 26)}</button>
      </div>`;
    d._r = r; return d;
  };
  const paint = () => { const have = list.children.length; items.slice(have).forEach((r, k) => list.appendChild(shell(r, have + k))); el.querySelector('.rl-empty').hidden = items.length > 0; el.querySelector('.rl-empty').textContent = more ? 'Loading…' : 'No videos yet.'; };
  async function load() {
    if (loading || !more || !window.getPostFeed) return; loading = true;
    try { const r = await window.getPostFeed(cursor); (r.posts || []).forEach(add); cursor = r.nextCursor; more = !!cursor; } catch (e) { more = false; }
    loading = false; paint(); if (items.length - at < 4 && more) load();
  }

  // the one in view plays; its neighbours are ready; everything further has no player at all
  let at = 0;
  const mount = (d) => { const sl = d.querySelector('.rl-slide'); if (sl.querySelector('video, herae-embed')) return; sl.insertAdjacentHTML('afterbegin', player(d._r.m)); sl.insertAdjacentHTML('beforeend', playerControls()); };
  const unmount = (d) => { const sl = d.querySelector('.rl-slide'); const v = sl.querySelector('video'); if (v) { v.pause(); v.removeAttribute('src'); v.load(); }
    sl.querySelectorAll('video, herae-embed, .vp').forEach((x) => x.remove()); sl.classList.remove('is-loading', 'is-held'); };
  const focus = (i) => {
    at = i; [...list.children].forEach((d, k) => {
      if (Math.abs(k - i) <= 1) mount(d); else unmount(d);
      const v = d.querySelector('video, herae-embed'); if (!v) return;
      if (k === i) { v.muted = !window.heraeSoundOn; v.play().catch(() => { v.muted = true; v.play().catch(() => {}); }); } else { v.pause(); if (v.currentTime) v.currentTime = 0; }
    });
    if (items.length - i < 4) load();
  };
  const io = new IntersectionObserver((es) => es.forEach((en) => { if (en.isIntersecting) focus(Number(en.target.dataset.i)); }), { root: list, threshold: 0.6 });
  new MutationObserver(() => list.querySelectorAll('.rl-item:not([data-io])').forEach((d) => { d.dataset.io = '1'; io.observe(d); })).observe(list, { childList: true });
  const go = (d) => { const n = list.children[at + d]; if (n) n.scrollIntoView({ behavior: 'smooth' }); };
  // finished: the next one (founder 12-14)
  list.addEventListener('ended', () => go(1), true);
  list.addEventListener('error', (e) => { if (e.target.tagName === 'HERAE-EMBED') go(1); }, true);   // a video its platform won't play: straight on
  const cutCheck = (d) => { const t = d.querySelector('.rl-text'), m = d.querySelector('.rl-more'); if (t && m && !t.classList.contains('is-open')) m.hidden = t.scrollHeight <= t.clientHeight + 2; };
  new MutationObserver(() => list.querySelectorAll('.rl-item:not([data-cut])').forEach((d) => { d.dataset.cut = '1'; requestAnimationFrame(() => cutCheck(d)); })).observe(list, { childList: true });
  list.addEventListener('click', async (e) => {
    const more = e.target.closest('.rl-more');
    if (more) { const t = more.previousElementSibling; const open = t.classList.toggle('is-open'); more.textContent = open ? 'less' : 'more'; return; }
    const vl = e.target.closest('.pc-vlink');
    if (vl) { const d = vl.closest('.rl-item'); const em = embedsOf(d._r.post).find((x) => `${x.p}:${x.id}` === vl.dataset.embKey); if (em) openLinkMenu(em, {}); return; }
    const like = e.target.closest('.rl-like');
    if (like) { const d = like.closest('.rl-item'); const p = d._r.post; const on = !like.classList.contains('is-on'); like.classList.toggle('is-on', on); like.setAttribute('aria-pressed', String(on));
      const n = like.querySelector('span'); n.textContent = String(Math.max(0, (Number(n.textContent) || 0) + (on ? 1 : -1)) || '');
      try { await window.apiRequest(`/api/posts/${p.id}/like`, { method: 'POST' }); } catch (x) { like.classList.toggle('is-on', !on); } return; }
    const share = e.target.closest('.rl-share');
    if (share) { const u = `${location.origin}/post.html?type=post&id=${share.closest('.rl-item')._r.post.id}`; try { if (navigator.share) await navigator.share({ url: u }); else { await navigator.clipboard.writeText(u); share.classList.add('is-done'); } } catch (x) { /* closed */ } return; }
    const sl = e.target.closest('.rl-slide'); if (sl && !e.target.closest('[data-vp], .vp-seek')) tapVideo(sl);
  });
  const keys = (e) => { if (e.key === 'Escape') close(); else if (e.key === 'ArrowDown' || e.key === 'PageDown') { e.preventDefault(); go(1); } else if (e.key === 'ArrowUp' || e.key === 'PageUp') { e.preventDefault(); go(-1); } };
  document.addEventListener('keydown', keys);
  paint(); if (items.length < 4) load();
  el.querySelector('.rl-close').focus();
}
