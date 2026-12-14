// reels.js — Reels (founder 12-14: "a section for scrolling reels/videos that only has videos… just like TikTok or Instagram"):
// every video in the feed — posted clips and linked YouTube / TikTok videos — one at a time, fitted to the screen, scroll or
// swipe for the next. It starts at the video tapped (or the feed's first), plays with sound, moves on by itself when one ends,
// and loads more as you go. Everything a post holds is here: its words (links as their names), its poll, its film; comments
// open in a sheet, as on TikTok. The bottom bar stays; Back closes the sheet, then Reels.
// Light: only the one in view and its two neighbours hold a player; the rest are pictures.
'use strict';

import { icon } from '../lib/icons.js';
import { escapeHtml, formatRelative } from '../lib/util.js';
import { lockScroll } from '../lib/scrollLock.js';
import { playerControls, attachPlayers, tapVideo } from './videoPlayer.js';
import { embedsOf, labelOf, UNAVAILABLE } from './embedPlayer.js';
import { postById, renderPoll } from './postCard.js';
import { openLinkMenu } from './linkMenu.js';

const DRIVEN = new Set(['youtube', 'tiktok']);
const keyOf = (m) => (m.p ? `${m.p}:${m.id}` : m.url);
const count = (n) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : n ? String(n) : '');
/** A post's videos as reels: its own clips, then the YouTube / TikTok videos it links (Instagram and Facebook keep their own
 *  player and touches, which a swipe can't pass, so they stay in the post). */
const reelsOf = (post) => [...(post.media || []).filter((m) => m.kind === 'video'),
  ...embedsOf(post).filter((e) => DRIVEN.has(e.p) && !UNAVAILABLE.has(`${e.p}:${e.id}`))].map((m) => ({ post, m }));

function player(m) {
  if (m.p) return `<herae-embed data-p="${m.p}" data-id="${m.id}" data-start="${m.start || 0}"${m.tall ? ' data-tall="1"' : ''}></herae-embed>`;
  return `<video src="${escapeHtml(window.mediaUrl(m.url))}" poster="${escapeHtml(window.mediaUrl(m.posterUrl || ''))}" playsinline preload="auto"></video>`;
}
function poster(m) {
  const u = m.p === 'youtube' ? `https://i.ytimg.com/vi/${m.id}/hqdefault.jpg` : m.p ? '' : window.mediaUrl(m.posterUrl || '');
  return u ? `<img class="rl-poster" src="${escapeHtml(u)}" alt="" referrerpolicy="no-referrer">` : '';
}
const avatar = (p, cls = '') => (p.avatarUrl ? `<img class="rl-av ${cls}" src="${escapeHtml(window.mediaUrl(p.avatarUrl))}" alt="">`
  : `<span class="rl-av ${cls}">${escapeHtml((p.displayName || p.username || '?')[0].toUpperCase())}</span>`);
// the post's words: escaped, each linked video as its coloured name (never the address), #tags as links
function textHtml(post) {
  let out = escapeHtml((post.body || '').trim());
  for (const e of embedsOf(post).filter((x) => x.link)) out = out.split(escapeHtml(e.link)).join(`<span class="pc-vlink pc-vlink-${e.p}" role="button" tabindex="0" data-emb-key="${e.p}:${e.id}">${icon('play', 11)}<b>${escapeHtml(labelOf(e))}</b></span>`);
  return out.replace(/(^|[\s(>])#([\p{L}\p{N}_]{2,40})/gu, (m, pre, t) => `${pre}<a class="rl-tag" href="tag.html?t=${encodeURIComponent(t.toLowerCase())}">#${t}</a>`).replace(/\n+/g, '<br>');
}
const filmHtml = (post) => { const f = post.film; if (!f || !f.title) return '';
  const href = f.id ? `movie.html?id=${f.id}` : `movie.html?title=${encodeURIComponent(f.title)}`;
  return `<a class="rl-film" href="${escapeHtml(href)}">${f.posterUrl ? `<img src="${escapeHtml(window.mediaUrl(f.posterUrl))}" alt="">` : `<span class="rl-film-ph">${icon('film', 18)}</span>`}
    <span class="rl-film-t"><b>${escapeHtml(f.title)}</b>${post.rating ? `<small class="rl-stars" aria-label="${post.rating} out of 5">${'★'.repeat(post.rating)}${'☆'.repeat(5 - post.rating)}</small>` : f.year ? `<small>${escapeHtml(String(f.year))}</small>` : ''}</span>${icon('chevronRight', 16)}</a>`; };

/** Open Reels at this post's video (key: the media url or "platform:id" of the one tapped), or at the feed's first. */
export function openReels(start = null, key = null) {
  if (document.querySelector('.rl')) return;
  window.heraeSoundOn = true;   // reels play with sound, as TikTok does (opening them was a tap)
  const items = [], seen = new Set();
  const add = (post) => { if (!post || seen.has(post.id)) return; seen.add(post.id); for (const r of reelsOf(post)) items.push(r); };
  if (start) { seen.add(start.id); const all = reelsOf(start); const k = Math.max(0, all.findIndex((r) => keyOf(r.m) === key)); items.push(...all.slice(k)); }
  const cards = [...document.querySelectorAll('.post-card[data-post-id]')];
  const from = start ? cards.findIndex((c) => Number(c.dataset.postId) === start.id) : -1;
  for (const c of cards.slice(from + 1)) add(postById(c.dataset.postId));   // the posts already on the page after it, then the feed's pages
  let cursor = null, more = true, loading = false, at = 0;

  const el = document.createElement('div'); el.className = 'rl'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Reels');
  el.innerHTML = `<div class="rl-list"></div>
    <div class="rl-top"><button type="button" class="rl-close" aria-label="Close reels">${icon('arrowLeft', 22)}</button><span class="rl-title">Reels</span><span class="rl-gap"></span></div>
    <div class="rl-empty" hidden><span class="rl-spin" aria-hidden="true"></span></div>`;
  document.body.appendChild(el); document.body.classList.add('rl-open');
  const list = el.querySelector('.rl-list'); attachPlayers(list);
  const release = lockScroll(() => close());
  function close() { list.querySelectorAll('video').forEach((v) => { v.pause(); v.removeAttribute('src'); v.load(); }); el.remove(); release(); document.body.classList.remove('rl-open');
    document.removeEventListener('keydown', keys); if (location.hash === '#reels') history.replaceState(history.state, '', location.pathname + location.search); }
  el.querySelector('.rl-close').onclick = close;

  const shell = (r, i) => {
    const p = r.post, likes = (p.likes && p.likes.count) || 0, mine = !!(p.likes && p.likes.likedByMe), tall = r.m.tall;
    const d = document.createElement('section'); d.className = `rl-item${tall ? ' is-tall' : ''}`; d.dataset.i = String(i);
    d.innerHTML = `<div class="pc-slide is-video rl-slide" role="button" tabindex="0" aria-label="Video ${i + 1}, tap to pause">${poster(r.m)}</div>
      <div class="rl-shade" aria-hidden="true"></div>
      <div class="rl-info">
        <a class="rl-who" href="user.html?u=${encodeURIComponent(p.username)}">${avatar(p)}<span>${escapeHtml(p.displayName || p.username)}</span></a>
        ${p.body && p.body.trim() ? `<p class="rl-text">${textHtml(p)}</p><button type="button" class="rl-more" hidden>more</button>` : ''}
        <div class="rl-poll">${renderPoll(p.poll)}</div>${filmHtml(p)}
      </div>
      <div class="rl-rail">
        <button type="button" class="rl-act rl-like${mine ? ' is-on' : ''}" aria-pressed="${mine}" aria-label="Like"><span class="rl-ico">${icon('heart', 26)}</span><span class="rl-n">${count(likes)}</span></button>
        <button type="button" class="rl-act rl-cmt" aria-label="Comments"><span class="rl-ico">${icon('chat', 25)}</span><span class="rl-n">${count(p.commentCount || 0)}</span></button>
        <button type="button" class="rl-act rl-share" aria-label="Share"><span class="rl-ico">${icon('share', 24)}</span><span class="rl-n">Share</span></button>
      </div>`;
    d._r = r; return d;
  };
  const paint = () => { const have = list.children.length; items.slice(have).forEach((r, k) => list.appendChild(shell(r, have + k)));
    const e = el.querySelector('.rl-empty'); e.hidden = items.length > 0; if (!more && !items.length) e.innerHTML = '<p>No videos yet. Post one and it shows here.</p>'; };
  async function load() {
    if (loading || !more || !window.getPostFeed) return; loading = true;
    try { const r = await window.getPostFeed(cursor); (r.posts || []).forEach(add); cursor = r.nextCursor; more = !!cursor; } catch (e) { more = false; }
    loading = false; paint(); if (items.length - at < 4 && more) load();
  }

  // the one in view plays; its neighbours are ready; everything further has no player at all
  const mount = (d) => { const sl = d.querySelector('.rl-slide'); if (sl.querySelector('video, herae-embed')) return; sl.insertAdjacentHTML('beforeend', player(d._r.m)); sl.insertAdjacentHTML('beforeend', playerControls()); };
  const unmount = (d) => { const sl = d.querySelector('.rl-slide'); const v = sl.querySelector('video'); if (v) { v.pause(); v.removeAttribute('src'); v.load(); }
    sl.querySelectorAll('video, herae-embed, .vp').forEach((x) => x.remove()); sl.classList.remove('is-loading', 'is-held'); };
  const cutCheck = (d) => { const t = d.querySelector('.rl-text'), m = d.querySelector('.rl-more'); if (t && m && !t.classList.contains('is-open')) m.hidden = t.scrollHeight <= t.clientHeight + 2; };
  const focus = (i) => {
    at = i; [...list.children].forEach((d, k) => {
      if (Math.abs(k - i) <= 1) mount(d); else unmount(d);
      const v = d.querySelector('video, herae-embed'); if (!v) return;
      if (k === i) { cutCheck(d); v.muted = !window.heraeSoundOn; v.play().catch(() => { v.muted = true; v.play().catch(() => {}); }); } else { v.pause(); if (v.currentTime) v.currentTime = 0; }
    });
    if (items.length - i < 4) load();
  };
  const io = new IntersectionObserver((es) => es.forEach((en) => { if (en.isIntersecting) focus(Number(en.target.dataset.i)); }), { root: list, threshold: 0.6 });
  new MutationObserver(() => list.querySelectorAll('.rl-item:not([data-io])').forEach((d) => { d.dataset.io = '1'; io.observe(d); })).observe(list, { childList: true });
  const go = (d) => { const n = list.children[at + d]; if (n) n.scrollIntoView({ behavior: 'smooth' }); };
  list.addEventListener('ended', () => go(1), true);   // finished: the next one (founder 12-14)
  list.addEventListener('error', (e) => { if (e.target.tagName === 'HERAE-EMBED') go(1); }, true);   // a video its platform won't play: straight on

  list.addEventListener('click', async (e) => {
    const d = e.target.closest('.rl-item'); if (!d) return; const p = d._r.post;
    const moreBtn = e.target.closest('.rl-more');
    if (moreBtn) { const open = d.querySelector('.rl-text').classList.toggle('is-open'); d.classList.toggle('is-open', open); moreBtn.textContent = open ? 'less' : 'more'; return; }
    const vl = e.target.closest('.pc-vlink');
    if (vl) { const em = embedsOf(p).find((x) => `${x.p}:${x.id}` === vl.dataset.embKey); if (em) openLinkMenu(em, {}); return; }
    const vote = e.target.closest('[data-post-act="vote"]');
    if (vote) { const box = vote.closest('.pc-poll'); if (box.dataset.busy) return; box.dataset.busy = '1';
      try { const { poll } = await window.apiRequest(`/api/posts/${p.id}/vote`, { method: 'POST', body: JSON.stringify({ choice: Number(vote.dataset.choice) }) }); p.poll = poll; box.outerHTML = renderPoll(poll); }
      catch (x) { delete box.dataset.busy; } return; }
    const like = e.target.closest('.rl-like');
    if (like) { const on = !like.classList.contains('is-on'); like.classList.toggle('is-on', on); like.classList.remove('pop'); void like.offsetWidth; if (on) like.classList.add('pop');
      like.setAttribute('aria-pressed', String(on)); p.likes = p.likes || { count: 0 }; p.likes.count = Math.max(0, (p.likes.count || 0) + (on ? 1 : -1)); p.likes.likedByMe = on;
      like.querySelector('.rl-n').textContent = count(p.likes.count);
      try { await window.apiRequest(`/api/posts/${p.id}/like`, { method: 'POST' }); } catch (x) { like.classList.toggle('is-on', !on); } return; }
    if (e.target.closest('.rl-cmt')) { openComments(d); return; }
    const share = e.target.closest('.rl-share');
    if (share) { const u = `${location.origin}/post.html?type=post&id=${p.id}`; try { if (navigator.share) await navigator.share({ url: u }); else { await navigator.clipboard.writeText(u); share.querySelector('.rl-n').textContent = 'Copied'; } } catch (x) { /* closed */ } return; }
    const sl = e.target.closest('.rl-slide'); if (sl && !e.target.closest('[data-vp], .vp-seek')) tapVideo(sl);
  });
  list.addEventListener('dblclick', (e) => { const d = e.target.closest('.rl-item'); if (!d || !e.target.closest('.rl-slide')) return; const l = d.querySelector('.rl-like'); if (!l.classList.contains('is-on')) l.click(); });

  // comments, as on TikTok: a sheet over the video (it keeps playing); Back or a tap above it closes it
  function openComments(d) {
    const p = d._r.post; if (el.querySelector('.rl-sheet-wrap')) return;
    const sh = document.createElement('div'); sh.className = 'rl-sheet-wrap';
    sh.innerHTML = `<div class="rl-sheet" role="dialog" aria-label="Comments"><div class="rl-grab" aria-hidden="true"></div>
      <div class="rl-sh-head"><b class="rl-sh-n">Comments</b><button type="button" class="rl-sh-x" aria-label="Close comments">${icon('x', 20)}</button></div>
      <div class="rl-sh-list"><span class="rl-spin dark" aria-hidden="true"></span></div>
      ${p.locked ? '<p class="rl-sh-off">Comments are turned off.</p>' : `<form class="rl-sh-form"><input type="text" maxlength="1000" placeholder="Add a comment…" aria-label="Add a comment"><button type="submit" aria-label="Post comment">${icon('send', 18)}</button></form>`}</div>`;
    el.appendChild(sh); requestAnimationFrame(() => sh.classList.add('is-in'));
    const rel = lockScroll(() => shut());
    function shut() { sh.classList.remove('is-in'); setTimeout(() => sh.remove(), 220); rel(); }
    sh.addEventListener('click', (x) => { if (x.target === sh || x.target.closest('.rl-sh-x')) shut(); });
    const listEl = sh.querySelector('.rl-sh-list');
    const line = (c) => `<div class="rl-c${c.parentId ? ' is-reply' : ''}">${avatar(c, 'sm')}<div><b>${escapeHtml(c.displayName || c.username || '')}</b> <span class="rl-c-t">${escapeHtml(c.createdAt ? formatRelative(c.createdAt) : '')}</span><p>${escapeHtml(c.text || '')}</p></div></div>`;
    (async () => {
      try { const r = await window.apiRequest(`/api/posts/${p.id}/comments?sort=top`);
        sh.querySelector('.rl-sh-n').textContent = r.total ? `${r.total} comment${r.total === 1 ? '' : 's'}` : 'Comments';
        listEl.innerHTML = (r.comments || []).length ? r.comments.map(line).join('') : '<p class="rl-sh-none">No comments yet. Say something.</p>'; }
      catch (x) { listEl.innerHTML = '<p class="rl-sh-none">Comments didn’t load. Try again.</p>'; }
    })();
    const form = sh.querySelector('.rl-sh-form');
    if (form) form.addEventListener('submit', async (x) => { x.preventDefault(); const inp = form.querySelector('input'); const text = inp.value.trim(); if (!text) return; inp.disabled = true;
      try { await window.apiRequest(`/api/posts/${p.id}/comments`, { method: 'POST', body: JSON.stringify({ text }) });
        const me = (window.getAuth && window.getAuth()) || {}; listEl.querySelector('.rl-sh-none')?.remove();
        listEl.insertAdjacentHTML('afterbegin', line({ username: me.username, text, createdAt: new Date().toISOString() })); inp.value = '';
        p.commentCount = (p.commentCount || 0) + 1; d.querySelector('.rl-cmt .rl-n').textContent = count(p.commentCount); }
      catch (y) { window.alert(y.message || 'Could not post that.'); } inp.disabled = false; inp.focus(); });
  }

  const keys = (e) => { if (el.querySelector('.rl-sheet-wrap') || /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
    if (e.key === 'Escape') close(); else if (e.key === 'ArrowDown' || e.key === 'PageDown') { e.preventDefault(); go(1); } else if (e.key === 'ArrowUp' || e.key === 'PageUp') { e.preventDefault(); go(-1); } };
  document.addEventListener('keydown', keys);
  new MutationObserver(() => list.querySelectorAll('.rl-item:not([data-cut])').forEach((d) => { d.dataset.cut = '1'; requestAnimationFrame(() => cutCheck(d)); })).observe(list, { childList: true });
  paint(); if (items.length < 4) load();
  el.querySelector('.rl-close').focus();
}
