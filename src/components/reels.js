// reels.js — Reels (founder 12-14: "a section for scrolling reels/videos that only has videos… just like TikTok or Instagram"):
// posted clips, linked YouTube / TikTok videos and the moments of your nights, one at a time, fitted to the screen; swipe up for
// the next post, sideways between a post's own videos. The order is the For-you ranking (server: GET /api/posts/reels — people,
// taste, engagement, freshness; what you've seen steps back; no one person twice in a row). It starts at the video tapped, plays
// with sound, moves on by itself when one ends, and loads more as you go. The caption is short ("… more"); "more" and the
// comments button open one sheet: the whole post (words, poll, film) and its comments. Polls and the film stay on the reel too.
// The bottom bar stays; Back closes a sheet, then Reels. Light: only the reel in view and its two neighbours hold players.
'use strict';

import { icon } from '../lib/icons.js';
import { escapeHtml, formatRelative } from '../lib/util.js';
import { lockScroll } from '../lib/scrollLock.js';
import { playerControls, attachPlayers, tapVideo } from './videoPlayer.js';
import { embedsOf, labelOf, UNAVAILABLE, ytPic, DRIVEN } from './embedPlayer.js';
import { postById, renderPoll, renderFilm } from './postCard.js';
import { openLinkMenu } from './linkMenu.js';
import { openSendSheet, openWatchSheet } from './sendSheet.js';
import { openSaveSheet } from './playlists.js';

const CAPTION = 90;   // characters on the reel itself; the rest is one tap away
const keyOf = (m) => (m.p ? `${m.p}:${m.id}` : m.url);
const count = (n) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : n ? String(n) : '');
/** A post's videos: its own clips, then the YouTube / TikTok videos it links (Instagram and Facebook keep their own player and
 *  touches, which a swipe can't pass, so they stay in the post). */
const videosOf = (post) => [...(post.media || []).filter((m) => m.kind === 'video'),
  ...embedsOf(post).filter((e) => DRIVEN.has(e.p) && !UNAVAILABLE.has(`${e.p}:${e.id}`))];

function player(m) {
  if (m.p) return `<herae-embed data-p="${m.p}" data-id="${m.id}" data-start="${m.start || 0}" data-nocover="1"${m.tall ? ' data-tall="1"' : ''}></herae-embed>`;
  return `<video src="${escapeHtml(window.mediaUrl(m.url))}" poster="${escapeHtml(window.mediaUrl(m.posterUrl || ''))}" playsinline preload="auto"></video>`;
}
function poster(m) {
  const u = m.p === 'youtube' ? ytPic(m) : m.p ? '' : window.mediaUrl(m.posterUrl || '');
  return u ? `<img class="rl-poster" src="${escapeHtml(u)}" alt="" referrerpolicy="no-referrer">` : '';
}
const avatar = (p, cls = '') => (p.avatarUrl ? `<img class="rl-av ${cls}" src="${escapeHtml(window.mediaUrl(p.avatarUrl))}" alt="">`
  : `<span class="rl-av ${cls}">${escapeHtml((p.displayName || p.username || '?')[0].toUpperCase())}</span>`);
const chip = (e) => `<span class="pc-vlink pc-vlink-${e.p}" role="button" tabindex="0" data-emb-key="${e.p}:${e.id}">${icon('play', 11)}<b>${escapeHtml(labelOf(e))}</b></span>`;
const tags = (h) => h.replace(/(^|[\s(>])#([\p{L}\p{N}_]{2,40})/gu, (m, pre, t) => `${pre}<a class="rl-tag" href="tag.html?t=${encodeURIComponent(t.toLowerCase())}">#${t}</a>`);
// the post's words as pieces: text, and each linked video as its name (never the address)
function pieces(post) {
  const body = (post.body || '').trim(); const es = embedsOf(post).filter((x) => x.link); const out = []; let at = 0;
  const found = es.map((e) => ({ e, i: body.indexOf(e.link) })).filter((x) => x.i >= 0).sort((a, b) => a.i - b.i);
  for (const { e, i } of found) { if (i < at) continue; if (i > at) out.push({ s: body.slice(at, i) }); out.push({ e }); at = i + e.link.length; }
  if (at < body.length) out.push({ s: body.slice(at) });
  return out;
}
const html = (ps) => ps.map((x) => (x.e ? chip(x.e) : tags(escapeHtml(x.s)).replace(/\n+/g, '<br>'))).join('');
/** The caption on the reel: the first CAPTION characters (a link counts as its name), cut at a word, then "… more". */
function caption(post) {
  const ps = pieces(post); let left = CAPTION; const keep = []; let cut = false;
  for (const x of ps) {
    const len = x.e ? labelOf(x.e).length : x.s.length;
    if (len <= left) { keep.push(x); left -= len; continue; }
    cut = true; if (!x.e && left > 12) { const s = x.s.slice(0, left); keep.push({ s: s.slice(0, Math.max(s.lastIndexOf(' '), left - 12)).replace(/\s+$/, '') }); }
    break;
  }
  return { html: html(keep).replace(/(<br>)+$/, ''), cut };
}
const filmHtml = (post) => { const f = post.film; if (!f || !f.title) return '';
  const href = f.id ? `movie.html?id=${f.id}` : `movie.html?title=${encodeURIComponent(f.title)}`;
  return `<a class="rl-film" href="${escapeHtml(href)}">${f.posterUrl ? `<img src="${escapeHtml(window.mediaUrl(f.posterUrl))}" alt="">` : `<span class="rl-film-ph">${icon('film', 18)}</span>`}
    <span class="rl-film-t"><b>${escapeHtml(f.title)}</b>${post.rating ? `<small class="rl-stars" aria-label="${post.rating} out of 5">${'★'.repeat(post.rating)}${'☆'.repeat(5 - post.rating)}</small>` : f.year ? `<small>${escapeHtml(String(f.year))}</small>` : ''}</span>${icon('chevronRight', 16)}</a>`; };

// what the reels have been shown: told to the server in a batch (the ranking moves on to what's new, as on the feed)
const seenQ = new Set(); let seenT = 0;
const markSeen = (id) => { if (!id || !window.apiRequest) return; seenQ.add(id); clearTimeout(seenT); seenT = setTimeout(() => { const ids = [...seenQ]; seenQ.clear();
  window.apiRequest('/api/posts/seen', { method: 'POST', body: JSON.stringify({ ids }), keepalive: true }).catch(() => {}); }, 3000); };
// how much of each reel was watched (the ranking's strongest signal, founder 12-15): the furthest point and the length, sent
// when the reel is left, in a batch
const watchQ = []; let watchT = 0;
const reportWatch = (w) => { if (!w || !w.id || !window.apiRequest || w.max < 300 || !(window.getAuth && window.getAuth())) return;   // signed out: no account to learn for
  watchQ.push({ id: w.id, ms: Math.round(w.max), dur: Math.round(w.dur || 0) }); clearTimeout(watchT);
  watchT = setTimeout(() => { const items = watchQ.splice(0, 30); window.apiRequest('/api/posts/watched', { method: 'POST', body: JSON.stringify({ items }), keepalive: true }).catch(() => {}); }, 2000); };

/** Open Reels at this post's video (key: the media url or "platform:id" of the one tapped), or at the top of the ranking. */
// someone signed out (the public film page): Reels read only, comments included (founder 12-17); acting goes through sign-up and back
const signedOut = () => !(window.getAuth && window.getAuth());
const joinHref = (next) => `/signup.html?next=${encodeURIComponent(next)}`;
/** The film picker from any reel (founder 12-24): a film like this one, or one for tonight when the reel has no film. */
const findLike = (f) => { const id = Number(f && f.id) || 0; return `<a class="rl-act rl-find" href="/find.html?${id ? `like=${id}&` : ''}from=reel" aria-label="${id ? `Find a film like ${escapeHtml(f.title || 'this')}` : 'Find a film'}"><span class="rl-ico">${icon('sparkle', 24)}</span><span class="rl-n">${id ? 'Like this' : 'Find one'}</span></a>`; };

/** Reels starting at this post: a reel sent in a chat, or Back from its film. */
export const reelAt = (id) => window.apiRequest(`/api/posts/${id}`).then((r) => openReels(r.post || r)).catch(() => openReels());
// any other page with reels on it (a film, a profile, a group) that had to load again: the same reel opens. Home does its own
if (!/memories\.html$/.test(location.pathname)) { const m = /^#reel-(\d{1,10})$/.exec(location.hash); if (m && history.state && history.state.heraeOverlay) { history.replaceState(history.state, '', location.pathname + location.search); setTimeout(() => reelAt(m[1]), 400); } }
export function openReels(start = null, key = null, { list: only = null, at: moment = 0, moment: night = null, onClose = null, trailers = null, title = null } = {}) {   // trailers: a film page's trailer scroll [{ id, film }] (12-17)   // night: a video moment to start at (its viewer, tapped again); onClose: what to put back
  let startAt = Number(moment) > 0 ? Number(moment) : 0;   // full screen from a post: its moment
  if (document.querySelector('.rl')) return;   // already open: a second call must not touch Reels' own videos (12-17: it paused the reel on screen)
  document.querySelectorAll('video, herae-embed').forEach((x) => x.pause());   // nothing under Reels plays (founder 12-15; 12-17: a film page's trailer, the Reels row too)   // only: a playlist's posts, in order (Play all)
  if (!window.heraeSoundChosen) window.heraeSoundOn = true;   // the sound they chose in the posts carries in (founder 12-17); never chosen: reels play with sound, as TikTok does (opening them was a tap)
  const units = [], seen = new Set();   // a unit: a post (one or more videos) or a night's moment
  const addPost = (post, from = null) => { if (!post || seen.has(post.id)) return; seen.add(post.id); let v = videosOf(post);
    if (from) { const k = v.findIndex((m) => keyOf(m) === from); if (k > 0) v = [...v.slice(k), ...v.slice(0, k)]; }
    if (v.length) units.push({ post, videos: v }); };
  if (night && night.videoUrl) units.push({ moment: night, m: { url: night.videoUrl, posterUrl: night.url } });
  if (start) addPost(start, key);
  const cards = [...document.querySelectorAll('.post-card[data-post-id]')];
  const from = start ? cards.findIndex((c) => Number(c.dataset.postId) === start.id) : -1;
  if (start) for (const c of cards.slice(from + 1, from + 4)) addPost(postById(c.dataset.postId));   // what was just below it on the page, then the ranking
  let cursor = null, more = true, loading = false, at = 0, moments = null;

  const el = document.createElement('div'); el.className = 'rl'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Reels');
  el.innerHTML = `<div class="rl-list"></div>
    <div class="rl-top"><button type="button" class="rl-close" aria-label="Close reels">${icon('arrowLeft', 22)}</button><span class="rl-title">Reels</span><span class="rl-gap"></span></div>
    <div class="rl-empty" hidden><span class="rl-spin" aria-hidden="true"></span></div>`;
  if (trailers) { const t = el.querySelector('.rl-title'); if (t) t.textContent = title || 'Trailers'; el.setAttribute('aria-label', title || 'Trailers'); }   // a film page's clips: its own title   // the film page's trailer scroll
  document.body.appendChild(el); document.body.classList.add('rl-open');
  const list = el.querySelector('.rl-list'); attachPlayers(list);
  const release = lockScroll(() => close());
  function close() { if (/^#reel-/.test(location.hash)) history.replaceState(history.state, '', location.pathname + location.search); clearInterval(watchTick); reportWatch(watching); watching = null; list.querySelectorAll('video').forEach((v) => { v.pause(); v.removeAttribute('src'); v.load(); }); el.remove(); release(); document.body.classList.remove('rl-open');
    document.removeEventListener('keydown', keys); if (location.hash === '#reels') history.replaceState(history.state, '', location.pathname + location.search); if (onClose) onClose(); }
  el.querySelector('.rl-close').onclick = close;

  const shell = (u, i) => {
    const d = document.createElement('section'); d.className = 'rl-item'; d.dataset.i = String(i); d._u = u;
    const vids = u.videos || [u.m];
    const track = `<div class="rl-track">${vids.map((m, k) => `<div class="pc-slide is-video rl-slide" data-k="${k}" role="button" tabindex="0" aria-label="Video ${k + 1} of ${vids.length}, tap to pause">${poster(m)}</div>`).join('')}</div>
      ${vids.length > 1 ? `<span class="rl-count">1/${vids.length}</span><div class="rl-dots" aria-hidden="true">${vids.map((_, k) => `<i${k ? '' : ' class="on"'}></i>`).join('')}</div>` : ''}
      <div class="rl-shade" aria-hidden="true"></div>`;
    if (u.people) {   // the people here who want someone to watch with, as one swipe of the feed (12-23)
      d.classList.add('rl-people'); const go = signedOut() ? `/signup.html?next=${encodeURIComponent(u.film ? `movie.html?id=${Number(u.film.id)}&do=find` : 'meet.html?from=reel')}` : '';
      const find = async (p) => { if (go) { location.href = go + (p && p.name && u.film ? encodeURIComponent(`&who=${encodeURIComponent(p.name)}`) : ''); return; } (await import('./watchWith.js')).openFindSheet({ film: u.film ? { id: u.film.id, title: u.film.title } : null, from: 'reel', over: true, who: (p && p.name) || '' }); };
      d.innerHTML = `<div class="rl-ppl"><b>${u.film ? `Nobody to watch ${escapeHtml(u.film.title)} with?` : 'Nobody to watch with?'}</b><p>Real members looking for someone to watch with.${signedOut() ? ' Their names and photos open once you’ve signed up.' : ''}</p><div class="rl-fan"></div><button type="button" class="btn btn-primary rl-meet">Meet them</button></div>`;
      d.querySelector('.rl-meet').onclick = () => find(); window.heraeFan(d.querySelector('.rl-fan'), u.people, find); return d;
    }
    if (u.trailer) {   // a film's trailer (the film page's trailer scroll, founder 12-17): the film, and the way to watch it together
      const f = u.trailer.film;
      d.innerHTML = `${track}<div class="rl-info"><span class="rl-moment">${icon('film', 14)} ${escapeHtml(u.trailer.label || 'Trailer')}</span>
        <p class="rl-text"><b>${escapeHtml(f.title)}</b>${f.year ? ` (${f.year})` : ''}</p>${u.trailer.caption ? `<p class="rl-text">${escapeHtml(u.trailer.caption.replace(/https?:\/\/\S+/g, '').trim())}</p>` : ''}
        <a class="rl-film" href="movie.html?id=${Number(f.id)}">${f.posterUrl ? `<img class="rl-film-img" src="${escapeHtml(f.posterUrl)}" alt="">` : `<span class="rl-film-ph">${icon('play', 16)}</span>`}<span class="rl-film-t"><b>Watch it together</b></span>${icon('chevronRight', 16)}</a></div>
        <div class="rl-rail">${findLike(f)}${u.post ? `<button type="button" class="rl-act rl-cmt" aria-label="Comments"><span class="rl-ico">${icon('chat', 25)}</span><span class="rl-n">${count(u.post.commentCount || 0)}</span></button>` : ''}</div>`;   // its post's comments (founder 12-17)
      return d;
    }
    if (!u.post) {   // a moment of a night: whose, which film, and the way to the night
      const mo = u.moment, who = (mo.participants || []).filter(Boolean).join(' & '), what = mo.sessionTitle || (mo.content && mo.content.title) || (mo.sessionMovie && mo.sessionMovie.title) || '';
      d.innerHTML = `${track}<div class="rl-info"><span class="rl-moment">${icon('film', 14)} A moment from ${escapeHtml(who ? `${who}’s` : 'a')} night</span>
        ${what ? `<p class="rl-text">${escapeHtml(what)}</p>` : ''}${mo.description ? `<p class="rl-text">${escapeHtml(mo.description)}</p>` : ''}
        <a class="rl-film" href="session.html?session=${encodeURIComponent(mo.clientSessionId)}"><span class="rl-film-ph">${icon('play', 16)}</span><span class="rl-film-t"><b>Open the night</b></span>${icon('chevronRight', 16)}</a></div>`;
      return d;
    }
    const p = u.post, likes = (p.likes && p.likes.count) || 0, mine = !!(p.likes && p.likes.likedByMe), cap = caption(p);
    d.innerHTML = `${track}
      <div class="rl-info">
        ${p.anonymous && !p.isMine ? `<span class="rl-who">${avatar(p)}<span>A Herae member</span></span>` : `<a class="rl-who" href="user.html?u=${encodeURIComponent(p.username)}">${avatar(p)}<span>${escapeHtml(p.displayName || p.username)}</span></a>`}
        ${cap.html ? `<p class="rl-text">${cap.html}${cap.cut ? '<button type="button" class="rl-more">… more</button>' : ''}</p>` : ''}
        ${p.poll ? '<button type="button" class="rl-more rl-poll-btn">Poll · tap to vote</button>' : ''}${filmHtml(p)}
      </div>
      <div class="rl-rail">
        ${p.film && p.film.id ? `<button type="button" class="rl-act rl-watch" aria-label="Watch ${escapeHtml(p.film.title || 'it')} with someone"><span class="rl-ico">${icon('users', 24)}</span><span class="rl-n">Watch</span></button>` : ''}
        ${findLike(p.film)}
        <button type="button" class="rl-act rl-like${mine ? ' is-on' : ''}" aria-pressed="${mine}" aria-label="Like"><span class="rl-ico">${icon('heart', 26)}</span><span class="rl-n">${count(likes)}</span></button>
        <button type="button" class="rl-act rl-cmt" aria-label="Comments"><span class="rl-ico">${icon('chat', 25)}</span><span class="rl-n">${count(p.commentCount || 0)}</span></button>
        <button type="button" class="rl-act rl-send" aria-label="Send or share"><span class="rl-ico">${icon('send', 24)}</span><span class="rl-n">Send</span></button>
        <button type="button" class="rl-act rl-save" aria-label="Save to a playlist"><span class="rl-ico">${icon('bookmark', 24)}</span><span class="rl-n">Save</span></button>
      </div>`;
    return d;
  };
  const paint = () => { const have = list.children.length; units.slice(have).forEach((u, k) => list.appendChild(shell(u, have + k)));
    const e = el.querySelector('.rl-empty'); e.hidden = units.length > 0; if (!more && !units.length) e.innerHTML = '<p>No videos yet. Post one and it shows here.</p>'; };
  // once, a few reels in, for whoever has nobody to watch with (or isn't signed in): picked for the film they just saw
  let asked = false;
  async function people() {
    if (asked || units.length < 4) return; asked = true;
    try {
      if (!signedOut()) { const st = await window.apiRequest('/api/profile/watch/connect-state'); if (!st || st.partners) return; }
      const f = units.slice(0, 4).map((u) => (u.trailer ? u.trailer.film : u.post && u.post.film)).filter((x) => x && x.id)[0] || null;
      const r = await (await fetch(f ? `/api/public/film/${Number(f.id)}` : '/api/public/lookers')).json(); if (!r.meet || !r.meet.people.length) return;
      if (!window.heraeFan) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = '/fan.js'; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
      const at1 = Math.max(list.children.length, 4); units.splice(at1, 0, { people: r.meet.people, film: r.meet.word ? f : null, videos: [] });
    } catch (e) { /* the feed goes on without it */ }
  }
  async function load() {
    if (only) { more = false; only.forEach((p) => addPost(p)); only = null; paint(); return; }   // a playlist: just its reels, nothing ranked after
    if (trailers) { more = false; trailers.forEach((t) => units.push({ trailer: t, post: t.post || null, videos: [{ p: t.p || 'youtube', id: t.id, start: t.start || 0, tall: !!t.tall }] })); trailers = null; await people(); paint(); return; }   // trailers only
    if (signedOut() && window.heraePublicReels) { more = false; window.heraePublicReels.forEach((p) => addPost(p)); await people(); paint(); return; }   // a public post's page: the public posts it came with
    if (loading || !more || !window.apiRequest) return; loading = true;
    try {
      const q = [cursor ? `cursor=${encodeURIComponent(cursor)}` : '', start && start.id ? `like=${Number(start.id)}` : ''].filter(Boolean).join('&');   // the opened reel seeds the rest: its kind, other films (12-18)
      const r = await window.apiRequest(`/api/posts/reels${q ? `?${q}` : ''}`); cursor = r.nextCursor; more = !!cursor;
      if (moments === null) { moments = []; try { const f = window.getFeed ? await window.getFeed() : null;   // the video moments of nights (yours and friends', as the server allows), every fourth reel
        for (const m of (f && f.moments) || []) if (m.mediaType === 'video' && m.videoUrl) moments.push({ moment: m, m: { url: m.videoUrl, posterUrl: m.url } }); } catch (x) { /* none */ } }
      for (const p of r.posts || []) { addPost(p); if (units.length % 4 === 3 && moments.length) units.push(moments.shift()); }
    } catch (e) { more = false; }
    await people(); loading = false; paint(); if (units.length - at < 4 && more) load();
  }

  // the reel in view plays its video in view; its neighbours are ready; everything further has no player at all
  const slideIn = (d) => { const t = d.querySelector('.rl-track'); return t ? Math.round(t.scrollLeft / (t.clientWidth || 1)) : 0; };
  const mount = (sl, m) => { if (sl.querySelector('video, herae-embed')) return; sl.insertAdjacentHTML('beforeend', player(m)); sl.insertAdjacentHTML('beforeend', playerControls()); };
  const unmount = (sl) => { const v = sl.querySelector('video'); if (v) { v.pause(); v.removeAttribute('src'); v.load(); }
    sl.querySelectorAll('video, herae-embed, .vp').forEach((x) => x.remove()); sl.classList.remove('is-loading', 'is-held'); };
  const vidsOf = (d) => d._u.videos || [d._u.m];
  // the next reel's YouTube / Facebook video loads only once it's told to play (~1-2 s): it starts silently while the one before
  // plays and stops at its first frames, so a swipe starts it at once (founder 12-16: "plays instantly"). Not on a 2G / data-saver line.
  const warm = (v, i) => { if (!v || v.tagName !== 'HERAE-EMBED' || v._warm || !/^(youtube|facebook)$/.test(v.dataset.p)) return;
    const c = navigator.connection; if (c && (c.saveData || /2g/.test(c.effectiveType || ''))) return;
    v._warm = 1; v.muted = true; v.addEventListener('playing', () => { v._warmDone = 1; if (at !== i) { v.pause(); const from = Number(v.dataset.start) || 0; if (v.currentTime - from > 1) v.currentTime = from; } }, { once: true }); v.play(); };   /* back at its start: nothing missed */
  const playIn = (d, on) => { const k = slideIn(d), vids = vidsOf(d);
    d.querySelectorAll('.rl-slide').forEach((sl, j) => { if (on && Math.abs(j - k) <= 1) mount(sl, vids[j]); else if (!on || Math.abs(j - k) > 1) unmount(sl);
      const v = sl.querySelector('video, herae-embed'); if (!v) return;
      if (on && j === k) { if (startAt) { v.currentTime = startAt; startAt = 0; } v.muted = !window.heraeSoundOn; v.play().catch(() => { v.muted = true; v.play().catch(() => {}); }); }   /* one choice for every reel (founder 12-16): sound on for one is on for all */ else { v.pause(); if (v.currentTime) v.currentTime = 0; } });
    const c = d.querySelector('.rl-count'); if (c) c.textContent = `${k + 1}/${vids.length}`; d.querySelectorAll('.rl-dots i').forEach((x, j) => x.classList.toggle('on', j === k)); };
  let seenTimer = 0; let watching = null;
  const watchTick = setInterval(() => { if (!watching) return; const v = watching.d.querySelector('.rl-slide video, .rl-slide herae-embed'); if (!v) return;
    const t = (v.currentTime || 0) * 1000, dur = (Number.isFinite(v.duration) ? v.duration : 0) * 1000; if (dur) watching.dur = dur;
    if (t + 600 < watching.last && watching.last > watching.dur * 0.8) watching.max = watching.dur;   // it came round again: watched to the end
    watching.max = Math.max(watching.max, t); watching.last = t; }, 500);
  const focus = (i) => {
    { const d0 = list.children[i]; if (!watching || watching.d !== d0) { reportWatch(watching); watching = d0 && d0._u.post ? { id: d0._u.post.id, d: d0, max: 0, dur: 0, last: 0 } : null; } }
    at = i; { const u = list.children[i] && list.children[i]._u; if (u && u.post && u.post.id) history.replaceState(history.state, '', `#reel-${u.post.id}`); }   // back from a film: this same reel (founder 12-15)
    [...list.children].forEach((d, k) => { if (Math.abs(k - i) <= 1) { if (k === i) playIn(d, true); else { const sl = d.querySelector('.rl-slide'); if (!sl) return; mount(sl, vidsOf(d)[0]); const v = sl.querySelector('video, herae-embed'); if (v && k === i + 1 && !v._warm && v.paused) warm(v, k); else if (v) v.pause(); d.querySelectorAll('.rl-slide:not(:first-child)').forEach(unmount); } }
      else d.querySelectorAll('.rl-slide').forEach(unmount); });
    clearTimeout(seenTimer); const d = list.children[i]; if (d && d._u.post) seenTimer = setTimeout(() => markSeen(d._u.post.id), 1500);
    if (units.length - i < 4) load();
  };
  const io = new IntersectionObserver((es) => es.forEach((en) => { if (en.isIntersecting) focus(Number(en.target.dataset.i)); }), { root: list, threshold: 0.6 });
  new MutationObserver(() => list.querySelectorAll('.rl-item:not([data-io])').forEach((d) => { d.dataset.io = '1'; io.observe(d); })).observe(list, { childList: true });
  list.addEventListener('scroll', (e) => { const t = e.target; if (t.classList && t.classList.contains('rl-track')) { const d = t.closest('.rl-item'); if (Number(d.dataset.i) === at) playIn(d, true); } }, true);
  const go = (n) => { const x = list.children[at + n]; if (x) x.scrollIntoView({ behavior: 'smooth' }); };
  const next = () => { if (el.querySelector('.rl-sheet-wrap, .rl-item.is-open') || document.querySelector('.ss2-wrap, .lm-overlay, .modal-overlay') || /INPUT|TEXTAREA/.test((document.activeElement || {}).tagName || '')) return;   // reading its comments or words, typing: it stays (founder 12-17)
    const d = list.children[at]; const t = d && d.querySelector('.rl-track'); const k = d ? slideIn(d) : 0;   // a post's next video, then the next reel
    if (t && k + 1 < t.children.length) t.scrollTo({ left: (k + 1) * t.clientWidth, behavior: 'smooth' }); else go(1); };
  list.addEventListener('ended', next, true);   // finished: what's next (founder 12-14)
  list.addEventListener('error', (e) => { if (e.target.tagName === 'HERAE-EMBED') next(); }, true);   // a video its platform won't play: straight on

  list.addEventListener('click', async (e) => {
    const d = e.target.closest('.rl-item'); if (!d) return; const p = d._u.post;
    const vl0 = e.target.closest('.pc-vlink, a, [data-post-act]');
    if (p && (e.target.closest('.rl-more, .rl-cmt') || (e.target.closest('.rl-text') && !vl0))) { openSheet(d); return; }   // the caption opens the post and its comments (founder 12-14)
    if (p && signedOut() && e.target.closest('.rl-like, .rl-send, .rl-save, .rl-watch, [data-post-act="vote"]')) {   // signed out: through sign-up, back to it done
      location.href = joinHref(e.target.closest('.rl-like') ? `post.html?id=${p.id}&do=like` : `${location.pathname.replace(/^\//, '')}${location.search}`); return; }
    const vl = e.target.closest('.pc-vlink');
    if (vl && p) { const em = embedsOf(p).find((x) => `${x.p}:${x.id}` === vl.dataset.embKey); if (em) openLinkMenu(em, {}); return; }
    const vote = e.target.closest('[data-post-act="vote"]');
    if (vote && p) { vote3(p, vote); return; }
    const like = e.target.closest('.rl-like');
    if (like && p) { const on = !like.classList.contains('is-on'); like.classList.toggle('is-on', on); like.classList.remove('pop'); void like.offsetWidth; if (on) like.classList.add('pop');
      like.setAttribute('aria-pressed', String(on)); p.likes = p.likes || { count: 0 }; p.likes.count = Math.max(0, (p.likes.count || 0) + (on ? 1 : -1)); p.likes.likedByMe = on;
      like.querySelector('.rl-n').textContent = count(p.likes.count);
      try { await window.apiRequest(`/api/posts/${p.id}/like`, { method: 'POST' }); } catch (x) { like.classList.toggle('is-on', !on); } return; }
    if (e.target.closest('.rl-send') && p) { openSendSheet(p, { over: true }); return; }
    if (e.target.closest('.rl-watch') && p && p.film) { try { window.trackEvent && window.trackEvent('watch_tap', { from: 'reel' }); } catch (x) { /* fine */ } openWatchSheet({ film: p.film, over: true }); return; }   // the film, with someone, from the reel (founder 12-22)
    if (e.target.closest('.rl-save') && p) { openSaveSheet(p, { over: true }); return; }   // Save to… a playlist (founder 12-15)
    // one tap: pause or play; two quick taps: like or unlike, never a pause (founder 12-15)
    const sl = e.target.closest('.rl-slide'); if (!sl || e.target.closest('[data-vp], .vp-seek')) return;
    clearTimeout(sl._tapT);
    if (Date.now() - (sl._t || 0) < 250) { sl._t = 0; const l = !signedOut() && d && d._u.post && d.querySelector('.rl-like'); if (l) l.click(); return; }
    sl._t = Date.now(); sl._tapT = setTimeout(() => tapVideo(sl), 250);
  });
  async function vote3(p, vote) { const box = vote.closest('.pc-poll'); if (box.dataset.busy) return; box.dataset.busy = '1';
    try { const { poll } = await window.apiRequest(`/api/posts/${p.id}/vote`, { method: 'POST', body: JSON.stringify({ choice: Number(vote.dataset.choice) }) }); p.poll = poll;
      el.querySelectorAll(`.rl-item`).forEach((d) => { if (d._u.post === p) { const b = d.querySelector('.rl-info .rl-poll'); if (b) b.innerHTML = renderPoll(poll); }; });
      const sb = el.querySelector('.rl-sheet .rl-poll'); if (sb) sb.innerHTML = renderPoll(poll); }
    catch (x) { delete box.dataset.busy; } }


  // "… more" or the comments button: one sheet over the video (it keeps playing) — the whole post, then its comments, as on
  // TikTok. Back or a tap above it closes it.
  function openSheet(d) {
    const p = d._u.post; if (el.querySelector('.rl-sheet-wrap')) return;
    const sh = document.createElement('div'); sh.className = 'rl-sheet-wrap';
    sh.innerHTML = `<div class="rl-sheet" role="dialog" aria-label="The post and its comments"><div class="rl-grab" aria-hidden="true"></div>
      <div class="rl-sh-head"><b class="rl-sh-n">Comments</b><button type="button" class="rl-sh-x" aria-label="Close">${icon('x', 20)}</button></div>
      <div class="rl-sh-list">
        <div class="rl-sh-post">${p.anonymous && !p.isMine ? `<span class="rl-who dark">${avatar(p, 'sm')}<span>A Herae member</span></span>` : `<a class="rl-who dark" href="user.html?u=${encodeURIComponent(p.username)}">${avatar(p, 'sm')}<span>${escapeHtml(p.displayName || p.username)}</span></a>`}
          ${p.createdAt ? `<span class="rl-c-t">${escapeHtml(formatRelative(p.createdAt))}</span>` : ''}
          ${(p.body || '').trim() ? `<p class="rl-sh-body">${html(pieces(p))}</p>` : ''}<div class="rl-poll">${renderPoll(p.poll)}</div>${renderFilm(p)}</div>
        <div class="rl-sh-cmts"><span class="rl-spin dark" aria-hidden="true"></span></div></div>
      ${p.locked ? '<p class="rl-sh-off">Comments are turned off.</p>' : signedOut() ? `<a class="rl-sh-join" href="${escapeHtml(joinHref(`post.html?id=${p.id}&do=comment`))}">${icon('chat', 16)} Sign up free to comment</a>` : `<form class="rl-sh-form"><input type="text" maxlength="1000" placeholder="Add a comment…" aria-label="Add a comment"><button type="submit" aria-label="Post comment">${icon('send', 18)}</button></form>`}</div>`;
    // as on TikTok (founder 12-15): the video moves up and shrinks into the space above the comments, still playing
    el.appendChild(sh); requestAnimationFrame(() => { sh.classList.add('is-in'); d.classList.add('is-sheet'); el.classList.add('has-sheet'); });
    const rel = lockScroll(() => shut());
    function shut() { sh.classList.remove('is-in'); d.classList.remove('is-sheet'); el.classList.remove('has-sheet'); setTimeout(() => sh.remove(), 220); rel(); drag.off(); }
    // pulled down by its handle or header, it follows the finger and closes past ~90 px (founder 12-15: "slide down easily")
    const drag = (() => { const sheet = sh.querySelector('.rl-sheet'); let y0 = null, dy = 0;
      const down = (x) => { if (!x.target.closest('.rl-grab, .rl-sh-head') || x.target.closest('.rl-sh-x')) return; y0 = x.clientY; dy = 0; sheet.style.transition = 'none'; };
      const move = (x) => { if (y0 == null) return; dy = Math.max(0, x.clientY - y0); sheet.style.transform = dy ? `translateY(${dy}px)` : ''; };
      const up = () => { if (y0 == null) return; y0 = null; sheet.style.transition = ''; sheet.style.transform = ''; if (dy > 90) shut(); };
      sheet.addEventListener('pointerdown', down); addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
      return { off: () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); } }; })();
    sh.addEventListener('click', (x) => {
      if (x.target === sh || x.target.closest('.rl-sh-x')) { shut(); return; }
      const vl = x.target.closest('.pc-vlink'); if (vl) { const em = embedsOf(p).find((y) => `${y.p}:${y.id}` === vl.dataset.embKey); if (em) openLinkMenu(em, {}); return; }
      const vote = x.target.closest('[data-post-act="vote"]'); if (vote) vote3(p, vote);
      if (x.target.closest('[data-post-act="watch"]') && p.film) { x.preventDefault(); openWatchSheet({ film: p.film, over: true }); }   // as on a post (founder 12-15)
    });
    const cm = sh.querySelector('.rl-sh-cmts');
    const line = (c) => `<div class="rl-c${c.parentId ? ' is-reply' : ''}">${avatar(c, 'sm')}<div><b>${escapeHtml(c.displayName || c.username || '')}</b> <span class="rl-c-t">${escapeHtml(c.createdAt ? formatRelative(c.createdAt) : 'now')}</span><p>${escapeHtml(c.text || '')}</p></div></div>`;
    (async () => {
      try { const r = await window.apiRequest(`/api/posts/${p.id}/comments?sort=top`);
        sh.querySelector('.rl-sh-n').textContent = r.total ? `${r.total} comment${r.total === 1 ? '' : 's'}` : 'Comments';
        cm.innerHTML = (r.comments || []).length ? r.comments.map(line).join('') : '<p class="rl-sh-none">No comments yet. Say something.</p>'; }
      catch (x) { cm.innerHTML = '<p class="rl-sh-none">Comments didn’t load. Try again.</p>'; }
    })();
    const form = sh.querySelector('.rl-sh-form');
    if (form) form.addEventListener('submit', async (x) => { x.preventDefault(); const inp = form.querySelector('input'); const text = inp.value.trim(); if (!text) return; inp.disabled = true;
      try { await window.apiRequest(`/api/posts/${p.id}/comments`, { method: 'POST', body: JSON.stringify({ text }) });
        const me = (window.getAuth && window.getAuth()) || {}; cm.querySelector('.rl-sh-none')?.remove();
        cm.insertAdjacentHTML('afterbegin', line({ username: me.username, text })); inp.value = '';
        p.commentCount = (p.commentCount || 0) + 1; d.querySelector('.rl-cmt .rl-n').textContent = count(p.commentCount); }
      catch (y) { window.alert(y.message || 'Could not post that.'); } inp.disabled = false; inp.focus(); });
  }

  const keys = (e) => { if (el.querySelector('.rl-sheet-wrap') || document.querySelector('.ss2-wrap, .lm-overlay') || /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
    if (e.key === 'Escape') close(); else if (e.key === 'ArrowDown' || e.key === 'PageDown') { e.preventDefault(); go(1); } else if (e.key === 'ArrowUp' || e.key === 'PageUp') { e.preventDefault(); go(-1); }
    else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { const t = list.children[at] && list.children[at].querySelector('.rl-track'); if (t) t.scrollBy({ left: (e.key === 'ArrowRight' ? 1 : -1) * t.clientWidth, behavior: 'smooth' }); } };
  document.addEventListener('keydown', keys);
  paint(); load();
  if (matchMedia('(pointer: fine)').matches) el.querySelector('.rl-close').focus();   // a keyboard starts inside; a phone shows no ring
}

/** Reels in the feed (founder 12-14: "place it somewhere better", as Facebook and Instagram do): a row of tall video pictures at the
 *  top of Home — what's waiting is right there, and a tap opens Reels at that one. Hidden when there are none. */
export async function mountReelsShelf(box) {
  if (!box || !window.apiRequest) return;
  let r; try { r = await window.apiRequest('/api/posts/reels'); } catch (e) { return; }
  const list = (r.posts || []).map((p) => ({ p, v: videosOf(p)[0] })).filter((x) => x.v).slice(0, 12);
  if (!list.length) return;
  const pic0 = (m) => (m.p === 'youtube' ? ytPic(m) : !m.p ? window.mediaUrl(m.posterUrl || '') : '');
  // a TikTok (no picture of its own we may use): the film's poster, never just words
  const film = (p) => (p && p.film && p.film.posterUrl ? window.mediaUrl(p.film.posterUrl) : '');
  // a TikTok: its own cover (founder 12-17), the film's poster if that doesn't come
  const pic = (m, p) => pic0(m) || (m.p === 'tiktok' ? window.mediaUrl(`/api/embed-thumb/tiktok/${m.id}`) : film(p));
  box.innerHTML = `<div class="rs-head"><b>${icon('play', 16)} Reels</b><button type="button" class="rs-all">See all ${icon('chevronRight', 14)}</button></div>
    <div class="rs-row">${list.map(({ p, v }, i) => `<button type="button" class="rs-card" data-i="${i}" aria-label="Reel by ${escapeHtml(p.displayName || p.username)}">
      ${pic(v, p) ? `<img src="${escapeHtml(pic(v, p))}"${v.p === 'tiktok' && film(p) ? ` data-alt="${escapeHtml(film(p))}"` : ''} alt="" loading="lazy" referrerpolicy="no-referrer">` : !v.p && v.url ? `<video src="${escapeHtml(window.mediaUrl(v.url))}#t=0.5" muted playsinline preload="metadata"></video>` : `<span class="rs-text">${escapeHtml(((p.body || '').replace(/https?:\/\/\S+/g, '').trim() || (p.film && p.film.title) || '').slice(0, 70))}</span>`}<span class="rs-play" aria-hidden="true">${icon('play', 20)}</span>
      <span class="rs-who">${avatar(p, 'sm')}<span>${escapeHtml(p.displayName || p.username)}</span></span></button>`).join('')}</div>`;
  box.hidden = false;
  box.addEventListener('error', (e) => { const i = e.target; if (i.tagName !== 'IMG' || !i.closest('.rs-card')) return; if (i.dataset.alt) { i.src = i.dataset.alt; delete i.dataset.alt; } else i.remove(); }, true);
  box.addEventListener('click', (e) => {
    if (e.target.closest('.rs-all')) { openReels(); return; }
    const c = e.target.closest('.rs-card'); if (!c) return; const { p, v } = list[Number(c.dataset.i)]; openReels(p, keyOf(v));
  });
}
