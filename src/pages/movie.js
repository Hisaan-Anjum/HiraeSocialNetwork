// movie.js — movie.html only. One admin-curated recommendation's detail
// page: hero backdrop, poster, gallery carousel, full metadata, and a
// "similar" grid (genre-overlap heuristic — see server/src/
// recommendations.js's GET /:id) linking to other movie pages.
'use strict';

import { icon } from '../lib/icons.js';
import { escapeHtml } from '../lib/util.js';
import { renderErrorState } from '../components/skeleton.js';
import { attachCarouselHandlers } from '../components/carousel.js';
// The hero/body markup lives in components/movieDetail.js so this page and the
// watchlist's movie modal render the identical view from one definition.
import { renderMovieDetail, renderSimilarGrid } from '../components/movieDetail.js';
import { initSearch } from '../components/search.js';
import { mountComposer } from '../components/composer.js';
import { renderEmbeds, checked, ytPic } from '../components/embedPlayer.js';
import { attachPlayers, tapVideo } from '../components/videoPlayer.js';
import { renderPostCard, attachPostCardHandlers, postById } from '../components/postCard.js';
import { attachReactionHandlers } from '../components/reactions.js';
import { brandMark, brandOf } from '../watchlist/providers.js';
import { renderStars } from '../components/starRating.js';
import { mountNudgePopup } from '../components/community.js';
import { mountWatchWith } from '../components/watchWith.js';

const { requireAuth, logout, getRecommendationById } = window;

// Signed out, the film's page is public (founder 12-17: "the publicly accessible movie page should be this one"): /film/<id> and movie.html
// show the same view read-only; anything that needs an account (do=…) goes through sign-in first, then is done (see below)
const pub = !(window.getAuth && window.getAuth()) && (/^\/film\/\d+/.test(location.pathname) || /\/movie(\.html)?$/.test(location.pathname)) && !new URLSearchParams(location.search).get('do');
const auth = pub ? null : requireAuth();
const contentEl = document.getElementById('content');
if (pub) { window.heraePublic = true; try { sessionStorage.setItem('herae_android_pop', '1'); } catch (e) { /* private mode */ } loadPublic(); }   // someone arriving from a search gets the film, not an app sheet over it

if (auth) {
  document.getElementById('whoAmI').textContent = `logged in as ${auth.username}`;
  document.getElementById('logoutBtn').addEventListener('click', logout);
  attachCarouselHandlers(contentEl);
  attachReactionHandlers(contentEl);
  attachPostCardHandlers(contentEl);
  // Looking at one film is exactly when you want to go and find another, so the
  // same overlay the feed uses is available here. No sessions to offer from this
  // page — contacts and the movie catalogue are both searched server-side.
  initSearch({ getSessions: () => [] });
  load();
}

function getId() {
  return new URLSearchParams(window.location.search).get('id') || (/^\/film\/(\d+)/.exec(location.pathname) || [])[1] || '';
}

// A tap on the trailer (founder 12-17: "not Reels — a Reels-like scroll where scrolling down only shows the trailers of the films recommended
// on this page"): this trailer from where it was, then the recommended films' trailers in the page's own order.
async function openTrailers(rec, slide) {
  const v = slide && slide.querySelector('herae-embed'); const at = v ? v.currentTime || 0 : 0; if (v) v.pause();
  const ids = [...document.querySelectorAll('.movie-similar-card')].map((a) => (/(?:[?&]id=|\/film\/)(\d+)/.exec(a.getAttribute('href') || '') || [])[1]).filter(Boolean);
  let list = [];
  try { list = ((await (await fetch(`/api/public/trailers?ids=${[rec.id, ...ids].slice(0, 40).join(',')}`)).json()).trailers) || []; } catch (e) { list = []; }
  if (!list.length) { if (slide) tapVideo(slide); return; }   // nothing to scroll: it just plays here
  window.heraeSoundOn = true; window.heraeSoundChosen = true;   // a tap on the trailer asked for it, with its sound
  const { openReels } = await import('../components/reels.js');
  openReels(null, null, { trailers: list, at: list[0].film.id === rec.id ? at : 0 });
}

// The signed-out view: the app's hero (poster, title, Add to…, Find it on…), the description, the trailer directly above the reviews,
// the clips, posts and films like it. Every action is a link through sign-in (it's done once they're in); "Log in" brings them back
// focused on the reviews (founder 12-17).
// ── Shared by the signed-out and signed-in film page (founder 12-17: "trailer, reels, group suggestions, then reviews/posts", every block
// looking like the app's own: the Reels row of Home, the swipe cards of "People you may know", the On Herae tabs) ──

// the tabs' numbers (founder 12-17): Reviews 3 · Posts 12
function tabCounts(sec, reviews, posts) {
  for (const [k, n] of [['reviews', reviews], ['posts', posts]]) { const t = sec.querySelector(`.frs-tab[data-kind="${k}"]`); if (!t || n == null) continue;
    let b = t.querySelector('.frs-n'); if (!b) { b = document.createElement('span'); b.className = 'frs-n'; t.appendChild(b); } b.textContent = n > 99 ? '99+' : String(n); b.hidden = !n; }   // none: no badge
}
// after switching tabs, the first one is in view (founder 12-17)
function toFirst(list) { const c = list.querySelector('.post-card, .frs-empty'); if (c) c.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
// a post's video on the film page opens Reels at that post (founder 12-17); its controls work in place
function videoToReels(box) {
  box.addEventListener('click', async (e) => {
    const sl = e.target.closest('.pc-slide.is-video'); if (!sl || e.target.closest('[data-vp], .vp-seek, .pc-nav')) return;
    const card = sl.closest('.post-card'), p = card && postById(card.dataset.postId); if (!p) return;
    e.preventDefault(); e.stopPropagation(); sl.querySelector('herae-embed, video')?.pause();
    window.heraeSoundOn = true; window.heraeSoundChosen = true;
    const { openReels } = await import('../components/reels.js'); openReels(p);
  }, true);
}
function filmOf(rec) { return { id: rec.id, title: rec.title, year: rec.releaseYear || null, posterUrl: rec.posterUrl || null }; }
function clipPic(c) { return c.p === 'youtube' ? (c.tall ? ytPic(c) : `https://i.ytimg.com/vi/${encodeURIComponent(c.id)}/hq720.jpg`) : c.p === 'tiktok' ? `/api/embed-thumb/tiktok/${encodeURIComponent(c.id)}` : ''; }

// The film's clips as Home's Reels row; a tap opens them full screen, that one first, the others after it.
function reelsRowHtml(rec, clips) {
  if (!(clips || []).length) return '';
  return `<div class="rs-head"><b>${icon('play', 16)} Reels</b><button type="button" class="rs-all">See all ${icon('chevronRight', 14)}</button></div>
    <div class="rs-row">${clips.map((c, i) => `<button type="button" class="rs-card" data-i="${i}" aria-label="${escapeHtml(c.caption || `A clip from ${rec.title}`)}">
      <img src="${escapeHtml(clipPic(c))}"${rec.posterUrl ? ` data-alt="${escapeHtml(rec.posterUrl)}"` : ''} alt="" loading="lazy" referrerpolicy="no-referrer"><span class="rs-play" aria-hidden="true">${icon('play', 20)}</span>
      <span class="rs-who rs-cap"><img class="rs-mark" src="/favicon.svg" alt=""><span>${escapeHtml((c.caption || rec.title).replace(/https?:\/\/\S+/g, '').trim() || rec.title)}</span></span></button>`).join('')}</div>`;
}
function mountReelsRow(rec, clips, after) {
  const html = reelsRowHtml(rec, clips); if (!html) return null;
  const sec = document.createElement('section'); sec.className = 'rs film-rs'; sec.id = 'film-reels'; sec.innerHTML = html;
  if (after && after.isConnected) after.after(sec); else contentEl.appendChild(sec);
  sec.addEventListener('error', (e) => { const i = e.target; if (i.tagName !== 'IMG' || !i.closest('.rs-card') || i.classList.contains('rs-mark')) return; if (i.dataset.alt) { i.src = i.dataset.alt; delete i.dataset.alt; } else i.remove(); }, true);
  sec.addEventListener('click', async (e) => {
    const c = e.target.closest('.rs-card'); if (!c && !e.target.closest('.rs-all')) return;
    const k = c ? Number(c.dataset.i) : 0, order = [...clips.slice(k), ...clips.slice(0, k)];
    window.heraeSoundOn = true; window.heraeSoundChosen = true;   // a tap asked for it, with its sound
    // each clip with its post (founder 12-17: comments on reels for everyone), from the film's public posts
    const posts = new Map(); await Promise.all(['posts', 'reviews'].map((kd) => fetch(`/api/public/film/${encodeURIComponent(rec.id)}/posts?kind=${kd}`).then((x) => x.json()).then((r) => (r.posts || []).forEach((q) => posts.set(q.id, q))).catch(() => {})));
    const { openReels } = await import('../components/reels.js');
    openReels(null, null, { title: 'Reels', trailers: order.map((x) => ({ id: x.id, p: x.p, tall: x.tall, start: x.start || 0, label: 'Clip', caption: x.caption, post: posts.get(x.post) || null, film: filmOf(rec) })) });
  });
  return sec;
}

// The film's groups as swipe cards (founder 12-17, the funnel: film-page sign-ups never joined a group and never came back). Signed out,
// Join goes through sign-up and comes back here with the join done (do=join&g=…).
function groupsHtml(rec, groups, signedIn) {
  if (!(groups || []).length) return '';
  const back = (g) => `/signup.html?next=${encodeURIComponent(`movie.html?id=${rec.id}&do=join&g=${g.slug}#film-groups`)}`;
  return `<div class="pf-head">${icon('users', 18)} Groups for people who love films like it</div>
    <div class="pymk-row">${groups.map((g) => `<div class="pymk pub-group" data-slug="${escapeHtml(g.slug)}">
      <a class="pymk-main" href="/groups.html?g=${encodeURIComponent(g.slug)}"><span class="gr-mark pymk-mark" data-theme="${escapeHtml(g.theme || 'rose')}">${g.logoUrl ? `<img src="${escapeHtml(window.mediaUrl ? window.mediaUrl(g.logoUrl) : g.logoUrl)}" alt="">` : escapeHtml((g.name || '?').trim().charAt(0).toUpperCase())}</span>
        <b>${escapeHtml(g.name)}</b><small>${g.members} member${g.members === 1 ? '' : 's'}</small></a>
      ${signedIn ? '<button type="button" class="btn btn-primary pymk-btn pub-group-join">Join</button>' : `<a class="btn btn-primary pymk-btn" href="${escapeHtml(back(g))}">Join</a>`}</div>`).join('')}</div>
    <a class="pf-all" href="/groups.html">All groups ${icon('chevronRight', 14)}</a>`;
}
function inLink(slug, state) { const a = document.createElement('a'); a.className = 'btn btn-ghost pymk-btn'; a.href = `/groups.html?g=${encodeURIComponent(slug)}`; a.textContent = state === 'requested' ? 'Requested' : 'You’re in · Open'; return a; }
async function joinGroup(row, slug) {
  const b = row && row.querySelector('.pub-group-join'); if (b) b.disabled = true;
  const r = await window.apiRequest(`/api/groups/${encodeURIComponent(slug)}/join`, { method: 'POST', body: '{}' }).catch(() => null);
  if (!row) return r;
  if (r && r.state) { const a = inLink(slug, r.state); if (b) b.replaceWith(a); else row.appendChild(a); row.classList.add('gr-flash'); }
  else if (b) b.disabled = false;
  return r;
}
function mountGroups(rec, groups, { before = null, signedIn = true } = {}) {
  const html = groupsHtml(rec, groups, signedIn); if (!html || document.getElementById('film-groups')) return null;
  const sec = document.createElement('section'); sec.className = 'feed-card pymk-card film-groups'; sec.id = 'film-groups'; sec.innerHTML = html;
  if (before && before.isConnected) before.before(sec); else contentEl.appendChild(sec);
  sec.addEventListener('error', (e) => { const i = e.target; const m = i.tagName === 'IMG' && i.closest('.pymk-mark'); if (m) m.textContent = (m.closest('.pymk').querySelector('b').textContent.trim().charAt(0) || '?').toUpperCase(); }, true);
  if (!signedIn) return sec;
  sec.addEventListener('click', (e) => { const b = e.target.closest('.pub-group-join'); if (b) joinGroup(b.closest('.pub-group'), b.closest('.pub-group').dataset.slug); });
  for (const g of groups) window.apiRequest(`/api/groups?q=${encodeURIComponent(g.name)}`).then((r) => {   // the ones they're already in say so
    const mine = (r && r.groups || []).find((x) => x.slug === g.slug && x.role === 'member'); const b = mine && sec.querySelector(`.pub-group[data-slug="${CSS.escape(g.slug)}"] .pub-group-join`);
    if (b) b.replaceWith(inLink(g.slug, 'member')); }).catch(() => {});
  return sec;
}

// Herae's own rating (founder 12-17: "every movie page should have an overall Herae rating, placed beautifully"): in the film's header,
// beside the critics' score; a tap goes to the reviews. With no ratings yet it asks for the first.
function mountHeraeRating(h) {
  const at = contentEl.querySelector('.movie-hero-info .movie-rating') || contentEl.querySelector('.movie-hero-info .movie-meta'); if (!at) return;
  contentEl.querySelector('.movie-herae')?.remove();
  const n = (h && h.n) || 0, avg = n ? Number(h.avg) : 0;
  at.insertAdjacentHTML('afterend', `<a class="movie-herae${n ? '' : ' is-new'}" href="#reviews" aria-label="${n ? `Herae rating ${avg} out of 5 from ${n} rating${n === 1 ? '' : 's'}` : 'No Herae ratings yet: rate it'}">
    <img src="/favicon.svg" alt="">${n ? `<b>${avg.toFixed(1)}</b><span class="mh-of">/5</span><span class="mh-n">${n} rating${n === 1 ? '' : 's'}</span>` : '<span class="mh-rate">Rate it</span>'}</a>`);
  contentEl.querySelector('.movie-herae').addEventListener('click', (e) => { const r = document.getElementById('reviews'); if (r) { e.preventDefault(); r.scrollIntoView({ block: 'start', behavior: 'smooth' }); } });
}

// Signed out: the same On Herae block as the app (Reviews | Posts), the stars asking for theirs through sign-up.
function publicReviewsHtml(rec, d) {
  const h = d.herae || { n: 0 };
  return `<div class="frs-head"><h2>On Herae</h2><div class="frs-sum">${h.n ? `${renderStars(Math.round(h.avg), { size: 'sm' })} <b>${escapeHtml(String(h.avg))}</b> · ${h.n} rating${h.n === 1 ? '' : 's'}` : ''}</div></div>
    <div class="frs-tabs" role="tablist"><button type="button" role="tab" class="frs-tab is-on" data-kind="reviews" aria-selected="true">Reviews</button><button type="button" role="tab" class="frs-tab" data-kind="posts" aria-selected="false">Posts</button></div>
    <div class="frs-compose"></div>
    <div class="frs-list feed-list" data-kind="reviews"></div><div class="frs-list feed-list" data-kind="posts" hidden></div>`;
}

async function loadPublic() {
  const id = getId(); let d = window.__HERAE_FILM__;
  if (!d || !d.recommendation || String(d.recommendation.id) !== String(id)) { try { d = await (await fetch(`/api/public/film/${encodeURIComponent(id)}`)).json(); } catch (e) { d = null; } }
  if (!d || !d.recommendation) return;   // the server's readable page stays
  if (window.heraeCss) await window.heraeCss;   // on a bad line the server's first page stands until this one can be drawn whole
  const touched = scrollY > 40 || performance.now() > 4000;   // already reading: never pull the page from under them
  const inView = (q) => { const e = document.querySelector(q), r = e && e.getBoundingClientRect(); return !!r && r.top < innerHeight * .75 && r.bottom > 80; }; const atPeople = touched && scrollY > 40 && inView('.pre-meet');
  if (innerWidth <= 760) for (const k of ['posterUrl', 'backdropUrl']) if (d.recommendation[k]) d.recommendation[k] = d.recommendation[k].replace('/media/moments/', '/img/320/');   // a phone's size
  const rec = d.recommendation, here = `movie.html?id=${rec.id}`, back = encodeURIComponent(`${here}#reviews`);
  if (!/^\/film\//.test(location.pathname)) document.title = `${rec.title}${rec.releaseYear ? ` (${rec.releaseYear})` : ''} — Herae`;   // /film/ keeps the server's: Google shows the last one it sees (12-23)
  const nav = document.querySelector('.nav-links'); if (nav) nav.style.display = 'none';
  document.body.classList.add('film-pub');   // the signed-out layout (centred blocks on a laptop)
  const right = document.querySelector('.topbar-right');
  if (right) right.innerHTML = `<a class="btn btn-ghost" href="/login.html?next=${back}">Log in</a><a class="btn btn-primary" href="/signup.html?next=${encodeURIComponent(`${here}&do=together`)}">Sign up free</a>`;
  const brand = document.querySelector('.brand-link'); if (brand) { brand.setAttribute('href', '/'); const img = brand.querySelector('img'); if (img) img.src = '/herae-logo.svg'; }   // the dark wordmark: the top bar is light
  const actionsHtml = `<div class="movie-modal-actions"><a class="btn btn-primary" href="${here}&do=add">${icon('heart', 17)} Add to…</a><a class="btn btn-pick" href="/find.html?like=${rec.id}&from=film">${icon('sparkle', 17)} Similar film</a>
    ${(rec.watchLinks || []).length ? `<a class="btn btn-ghost" href="#where">${icon('play', 16)} Where it’s on</a>` : ''}</div>`;
  if (touched) contentEl.classList.add('film-in');   // taking over from the server's first page: a fade, not a jump
  contentEl.innerHTML = renderMovieDetail({ ...rec, gallery: rec.gallery || [] }, { similar: [], cast: d.cast, actionsHtml });
  const add = (html, cls) => { const sec = document.createElement('section'); sec.className = cls || ''; sec.innerHTML = html; contentEl.appendChild(sec); return sec; };
  mountHeraeRating(d.herae);
  // under the header, in this order (founder 12-17): the recommendations (the signed-in box), the trailer, the film's reels, its groups,
  // then what people say
  // (founder 12-17, later: the header, description, gallery and recommendations exactly as signed in, all above the trailer; the way in just
  // under the trailer)
  let at = contentEl.querySelector('.movie-body') || contentEl.querySelector('.movie-hero');
  const put = (sec) => { if (!sec) return null; if (at) at.after(sec); else contentEl.prepend(sec); at = sec; return sec; };
  const recs = put(mountSimilar(rec.id, d.similar || [], null));
  if (recs) recs.querySelectorAll('a.movie-similar-card').forEach((a, i) => { if (d.similar[i] && d.similar[i].page) a.setAttribute('href', d.similar[i].page); });
  const tr = d.trailer && checked({ ...d.trailer, start: 0, link: `https://youtu.be/${d.trailer.id}` });
  let trSec = null;
  if (tr) { trSec = document.createElement('section'); trSec.className = 'movie-trailer'; trSec.id = 'trailer'; trSec.innerHTML = `<h2 class="recs-title">Trailer</h2>${renderEmbeds([tr])}`; put(trSec); attachPlayers(trSec);
    trSec.addEventListener('click', (x) => { if (x.target.closest('[data-vp], .vp-seek')) return; const sl = x.target.closest('.pc-slide'); if (!sl) return; openTrailers(rec, sl); }); }
  { const j = document.createElement('section'); j.className = 'pub-sec pub-join-sec';
    // the fastest way to it playing, by device (12-23: laptop sign-ups with the extension watched 14 of 22, without it 0 of 25; film pages never said it)
    const ua = navigator.userAgent, droid = /Android/i.test(ua), ios = /iPhone|iPad|iPod/i.test(ua), t = escapeHtml(rec.title), up = `/movie.html?id=${rec.id}&do=together`;
    const store = `https://chromewebstore.google.com/detail/kadhimjoddiaenogicbdnejoabdiimgn?utm_source=film_page`, signUp = `/signup.html?next=${encodeURIComponent(up.slice(1))}`;
    j.innerHTML = `<div class="pub-join"><b>Watch ${t} together</b>${droid
      ? `<p>Play it on your phone and on theirs at the same second, with your call on top. Free to start.</p><a class="btn btn-primary" href="${signUp}&utm_source=film_page">Start free</a>`
      : ios ? `<p>Herae plays it for both of you at the same second, on the service you already have, with a call beside it.</p><a class="btn btn-primary" href="${signUp}&utm_source=film_page">Start free</a><p class="pub-app"><a href="${store}" data-handoff-path="${up}">Send it to my laptop</a></p>${tr ? `<p class="pub-app">Only have this phone? <a rel="nofollow" href="/room.html?go=1&v=${encodeURIComponent(d.trailer.id)}&t=${encodeURIComponent(`${rec.title} trailer`)}&utm_source=film_room">Watch the trailer with someone now</a></p>` : ''}`
      : `<p>Add Herae to Chrome, open ${t} where you already watch it, and send your person a link. It plays for both of you at the same second, with a call beside it. They don't need an account.</p><a class="btn btn-primary" id="pubAdd" href="${store}" target="_blank" rel="noopener">Add to Chrome — free</a><p class="pub-app">Already have it? <a href="${signUp}">Watch ${t} together</a></p>`}</div>`;
    // the store opens in a new tab; this one goes on to sign-up with the film kept, on the address the extension signs in by itself
    const add = j.querySelector('#pubAdd'); if (add) add.addEventListener('click', () => setTimeout(() => { location.href = `${/(^|\.)herae\.app$/.test(location.hostname) ? 'https://app.herae.app' : ''}${up}`; }, 400));
    put(j);
    if (d.meet) { const m = document.createElement('section'), goTo = (who) => `/signup.html?next=${encodeURIComponent(`movie.html?id=${rec.id}&do=find${who ? `&who=${encodeURIComponent(who)}` : ''}`)}`, go = goTo(), t2 = escapeHtml(rec.title); m.className = 'pub-sec pub-join-sec'; put(m);   // always right under "Watch … together", itself under the trailer (founder 12-23); nobody to watch it with: the real people here who'd like this one (12-23)
      m.innerHTML = `<div class="pub-meet"><b>Nobody to watch ${t2} with?</b><p>${d.meet.word ? `Picked for this film: ${d.meet.n ? `${d.meet.n} members here` : 'members here'} who like ${escapeHtml(d.meet.word)} and want someone to watch with.` : 'Members here who want someone to watch with.'}</p><div class="pub-fan"></div><a class="btn btn-primary" href="${go}">Meet them</a></div>`;
      const fan = () => window.heraeFan && window.heraeFan(m.querySelector('.pub-fan'), d.meet.people, (p) => { location.href = goTo(p && p.name); }); if (!fan()) window.addEventListener('load', fan, { once: true }); if (atPeople) m.scrollIntoView({ block: 'center', behavior: 'instant' }); } }
  put(mountReelsRow(rec, d.clips, at));
  put(mountGroups(rec, d.groups, { signedIn: false }));
  const rv = document.createElement('section'); rv.className = 'film-reviews-sec pub-reviews'; rv.id = 'reviews'; rv.innerHTML = publicReviewsHtml(rec, d); put(rv);
  // the app's own composer (founder 12-17: "reviews and posts should look exactly like this"); any touch goes through sign-up and comes
  // back to it: a star saves those stars (do=rate), anything else opens the composer ready to write (do=review)
  { const box = rv.querySelector('.frs-compose');
    mountComposer(box, { me: { username: '' }, from: 'film', film: filmOf(rec), keepFilm: true, placeholder: `What did you think of ${rec.title}?` });
    { const av = box.querySelector('.avatar'); if (av) av.innerHTML = icon('user', 22); }   // signed out: a person, not a letter
    const toSignUp = (e) => { const star = e.target.closest('.star-picker-btn'); e.preventDefault(); e.stopPropagation(); if (e.type === 'focusin') e.target.blur();
      location.href = `/signup.html?next=${encodeURIComponent(`movie.html?id=${rec.id}&do=${star ? `rate&r=${star.dataset.value}` : 'review'}#reviews`)}`; };
    // only a real tap (a click) or keyboard focus: a scroll that starts on the composer is never a tap (founder 12-17: "too sensitive")
    ['click', 'focusin'].forEach((t) => box.addEventListener(t, toSignUp, true));
    box.addEventListener('pointerdown', (e) => { if (e.target.closest('textarea, input')) e.preventDefault(); }, true); }   // no keyboard pops up first
  // the posts themselves, as the app shows them (founder 12-17: "how they normally look"); anything that needs an account goes through
  // sign-up and comes back to it done: a like or a comment on that post (post.html do=…), the rest to these reviews
  const lists = {}, loadKind = async (kind) => { const l = rv.querySelector(`.frs-list[data-kind="${kind}"]`); if (lists[kind]) return; lists[kind] = 1;
    let r = null; try { r = await (await fetch(`/api/public/film/${encodeURIComponent(rec.id)}/posts?kind=${kind}`)).json(); } catch (e) { r = null; }
    const posts = (r && r.posts) || []; if (r && r.counts) tabCounts(rv, r.counts.reviews, r.counts.posts);
    l.innerHTML = posts.length ? posts.map(renderPostCard).join('') : kind === 'reviews'
      ? `<div class="frs-empty">${icon('star', 22)}<b>No reviews yet</b><span>Be the first to say what you thought of ${escapeHtml(rec.title)}.</span></div>`
      : `<div class="frs-empty">${icon('film', 22)}<b>No posts yet</b><span>Share a scene, a thought or a question about ${escapeHtml(rec.title)}.</span></div>`;
    attachPlayers(l); };
  const gate = (e) => { const card = e.target.closest('.post-card'); if (!card) return;
    if (e.target.closest('[data-vp], .vp-seek, .pc-nav, .pc-slide, a[href]')) return;   // videos, the carousel and links work as they are
    if (e.target.closest('.comment-toggle-btn, .comments-more, .comments-sort, .replies-more')) return;   // reading the comments is open to all (founder 12-17)
    const ctl = e.target.closest('button, input, textarea, select, label, [role="button"]'); if (!ctl) return;
    e.preventDefault(); e.stopPropagation(); if (e.type === 'focusin') ctl.blur();
    const pid = card.dataset.postId, act = ctl.closest('.like-btn') ? 'like' : /comment/.test(ctl.className + ' ' + (ctl.parentElement ? ctl.parentElement.className : '')) ? 'comment' : null;
    location.href = `/signup.html?next=${encodeURIComponent(act ? `post.html?id=${pid}&do=${act}` : `movie.html?id=${rec.id}#reviews`)}`; };
  rv.querySelectorAll('.frs-list').forEach((l) => { l.addEventListener('click', gate, true); l.addEventListener('focusin', gate, true);
    videoToReels(l); });
  attachReactionHandlers(rv);   // the comments open read only (the public list); writing goes through the gate above
  loadKind('reviews');
  rv.querySelector('.frs-tabs').addEventListener('click', (e) => { const b = e.target.closest('.frs-tab'); if (!b) return;
    rv.querySelectorAll('.frs-tab').forEach((t) => { const on = t === b; t.classList.toggle('is-on', on); t.setAttribute('aria-selected', on); });
    rv.querySelectorAll('.frs-list').forEach((l) => { l.hidden = l.dataset.kind !== b.dataset.kind; });
    Promise.resolve(loadKind(b.dataset.kind)).then(() => toFirst(rv.querySelector(`.frs-list[data-kind="${b.dataset.kind}"]`))); });
  // then where to watch it
  const links = (rec.watchLinks || []).filter((l) => l && /^https:\/\//.test(l.url || ''));
  // the same chips as “Find it on”, with each service's mark (founder 12-17)
  if (links.length) add(`<h2 class="recs-title" id="where">Where to watch ${escapeHtml(rec.title)}</h2><div class="wp-grid">${links.map((l) => { const b = brandOf(l);
    return `<a class="wp-chip${l.available === false ? ' wp-off' : ''}" href="${escapeHtml(l.url)}" target="_blank" rel="noopener nofollow" style="--wp-bg:${b.color};--wp-fg:${b.fg}"><span class="wp-chip-name">${brandMark(l, 20)}${escapeHtml(b.name)}</span>${l.available === true ? '<small>Streams in your country</small>' : l.available === false ? '<small>Not in your country</small>' : ''}</a>`; }).join('')}</div>`, 'pub-sec');
  mountReviewsJump();   // the same "Reviews ↓" as signed in
  // someone arriving starts at the trailer, every time (founder 12-17); they can scroll up to the header
  const focusOn = trSec || document.getElementById('film-reels');   // neither: the header, never an empty review box
  if (focusOn && !touched && !/^#(reviews|film-groups)$/.test(location.hash)) { history.scrollRestoration = 'manual';
    const go = () => { const top = document.querySelector('.topbar, header'); const off = top ? top.getBoundingClientRect().height : 0;
      window.scrollTo({ top: Math.max(0, focusOn.getBoundingClientRect().top + scrollY - off - 8), behavior: 'instant' }); };
    go(); requestAnimationFrame(go); setTimeout(go, 400); }
  // on a phone the trailer plays by itself while it's on screen and stops when they scroll on (founder 12-17); silent until they ask for sound
  const tv = trSec && trSec.querySelector('herae-embed, video');
  if (tv && matchMedia('(max-width: 760px)').matches && 'IntersectionObserver' in window) {
    new IntersectionObserver((es) => { const e = es[es.length - 1]; if (document.querySelector('.rl')) return;
      if (e.intersectionRatio >= 0.6) { tv.muted = !window.heraeSoundOn; const p = tv.play(); if (p && p.catch) p.catch(() => {}); } else if (!tv.paused || tv._want === 'play') tv.pause(); }, { threshold: [0, 0.6, 1] }).observe(trSec); }
}

// A film's reviews and posts (founder 12-05): what people on Herae say, most liked first, and a composer with the film
// already picked. Films outside the catalogue get the same page by title (movie.html?title=…).
async function mountReviews(film) {
  const sec = document.createElement('section');
  sec.className = 'film-reviews-sec'; sec.id = 'reviews';
  // Reviews (posts with a rating) and Posts apart, Reviews first (founder 12-15)
  sec.innerHTML = `<div class="frs-head"><h2>On Herae</h2><div class="frs-sum"></div></div>
    <div class="frs-tabs" role="tablist"><button type="button" role="tab" class="frs-tab is-on" data-kind="reviews" aria-selected="true">Reviews</button><button type="button" role="tab" class="frs-tab" data-kind="posts" aria-selected="false">Posts</button></div>
    <div class="frs-compose"></div><div class="frs-list feed-list"></div><div class="frs-more h-load" aria-hidden="true" hidden></div>`;
  contentEl.appendChild(sec);
  const list = sec.querySelector('.frs-list'), more = sec.querySelector('.frs-more');
  videoToReels(list);
  let cursor = null, kind = 'reviews';
  const me = await window.getUserProfile(auth.username).catch(() => null);
  mountComposer(sec.querySelector('.frs-compose'), { me: { username: auth.username, avatarUrl: me && me.avatarUrl }, from: 'film', film, keepFilm: true,
    placeholder: `What did you think of ${film.title}?`, onPosted: (post) => { const t = sec.querySelector(`.frs-tab[data-kind="${post.rating ? 'reviews' : 'posts'}"]`); if (t && !t.classList.contains('is-on')) { t.click(); return; }   // on its own tab
      list.querySelector('.frs-empty')?.remove(); list.insertAdjacentHTML('afterbegin', renderPostCard(post)); } });
  const page = async (first) => {
    more.hidden = false;   // the H turns while it loads, and for as long as there is more
    const k = kind; const r = await window.getFilmPosts(film, first ? null : cursor, first ? 5 : 10, k); if (k !== kind) return;   // a tab changed meanwhile   // the top 5 first (founder 12-13), then 10 at a time
    cursor = r.nextCursor;
    if (first && r.summary) {
      tabCounts(sec, r.summary.rated || 0, Math.max(0, (r.summary.posts || 0) - (r.summary.rated || 0)));
      sec.querySelector('.frs-sum').innerHTML = r.summary.rated ? `${renderStars(Math.round(r.summary.avg), { size: 'sm' })} <b>${escapeHtml(r.summary.avg)}</b> · ${r.summary.rated} rating${r.summary.rated === 1 ? '' : 's'}` : '';
    }
    if (first && !r.posts.length) list.innerHTML = kind === 'reviews' ? `<div class="frs-empty">${icon('star', 22)}<b>No reviews yet</b><span>Rate it and say what you thought. Reviews set to Public also show on the film’s page.</span></div>`
      : `<div class="frs-empty">${icon('film', 22)}<b>No posts yet</b><span>Share a scene, a thought or a question about ${escapeHtml(film.title)}.</span></div>`;
    list.insertAdjacentHTML('beforeend', r.posts.map(renderPostCard).join(''));
    more.hidden = cursor == null;
  };
  // loads as the reader nears the end (founder 12-06: lazy loading everywhere)
  let busy = false;
  const io = 'IntersectionObserver' in window && new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) go(); }, { rootMargin: '500px 0px' });
  // watched afresh after each page, or a short one would leave it turning
  const go = () => { if (busy || cursor == null) return; busy = true; page(false).catch(() => { cursor = null; more.hidden = true; }).finally(() => { busy = false; if (io) { io.unobserve(more); io.observe(more); } }); };
  sec.querySelector('.frs-tabs').addEventListener('click', (e) => { const b = e.target.closest('.frs-tab'); if (!b || b.dataset.kind === kind) return; kind = b.dataset.kind;
    sec.querySelectorAll('.frs-tab').forEach((t) => { const on = t === b; t.classList.toggle('is-on', on); t.setAttribute('aria-selected', on); });
    list.innerHTML = ''; cursor = null; page(true).then(() => { toFirst(list); if (io) { io.unobserve(more); io.observe(more); } }).catch(() => { more.hidden = true; }); });
  await page(true).catch(() => { list.innerHTML = ''; more.hidden = true; });
  if (io) io.observe(more);
  if (location.hash === '#reviews') sec.scrollIntoView({ block: 'start' });
}

// "Recommendations" (founder 12-13): a fixed-height box with side margins that scrolls by itself, a scroll bar always
// shown on the right, ranked for this person by the server and loading 12 more as they near the end of the box. The
// reviews come after it; a floating "Reviews" button takes them straight there.
function mountSimilar(id, first, next) {
  if (!first || !first.length) return null;
  const sec = document.createElement('section'); sec.className = 'movie-recs';
  sec.innerHTML = '<h2 class="recs-title">Recommendations</h2><div class="recs-box" tabindex="0" aria-label="Recommended films, scrolls">'
    + renderSimilarGrid(first).replace(/<div class="movie-similar-title">[\s\S]*?<\/div>/, '') + '<div class="sim-more' + (next == null ? '' : ' h-load') + '" aria-hidden="true"></div></div>';
  contentEl.appendChild(sec);
  const box = sec.querySelector('.recs-box'), grid = sec.querySelector('.movie-similar-grid'), end = sec.querySelector('.sim-more');
  if (next == null) return sec;   // signed out: the films the page came with
  let busy = false;
  const more = async () => {
    if (busy || next == null) return; busy = true;
    try {
      const r = await apiRequest(`/api/recommendations/${encodeURIComponent(id)}/similar?offset=${next}`);
      const tmp = document.createElement('div'); tmp.innerHTML = renderSimilarGrid(r.similar || []);
      tmp.querySelectorAll('.movie-similar-card').forEach((c) => grid.appendChild(c));
      next = r.next;
    } catch (e) { next = null; } finally { busy = false; end.classList.toggle('h-load', next != null); }
  };
  if ('IntersectionObserver' in window) new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) more(); }, { root: box, rootMargin: '0px 0px 400px 0px' }).observe(end);
  return sec;
}

// The floating "Reviews ↓" button: shown until the reviews are on screen, one tap scrolls to them.
function mountReviewsJump() {
  const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'reviews-jump'; btn.hidden = true; btn.innerHTML = `${icon('star', 16)} Reviews <span aria-hidden="true">↓</span>`;
  btn.addEventListener('click', () => document.getElementById('reviews')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  document.body.appendChild(btn);
  const watch = () => { const r = document.getElementById('reviews'); if (!r) return setTimeout(watch, 300);
    if ('IntersectionObserver' in window) { const on = new Map(), io = new IntersectionObserver((es) => { es.forEach((e) => on.set(e.target, e.isIntersecting)); btn.hidden = [...on.values()].some(Boolean); }, { rootMargin: '-120px 0px 0px' }); io.observe(r); const hero = contentEl.querySelector('.movie-hero'); if (hero) io.observe(hero); } };   // not over the header's own buttons either (12-24)
  watch();
}

async function load() {
  const id = getId();
  const byTitle = (new URLSearchParams(window.location.search).get('title') || '').trim().slice(0, 120);
  if (!id && byTitle) {   // a film that isn't in the catalogue: its reviews only
    document.title = `${byTitle} — reviews on Herae`;
    contentEl.innerHTML = `<div class="frs-title"><span class="frs-title-ico">${icon('film', 26)}</span><div><h1>${escapeHtml(byTitle)}</h1><p>Not in the Herae film list yet. Here is what people said about it.</p></div></div>`;
    await mountReviews({ id: null, title: byTitle });
    return;
  }
  if (!id) {
    contentEl.innerHTML = renderErrorState('No recommendation specified.');
    return;
  }
  try {
    const res = await getRecommendationById(id);
    const { recommendation: rec, similar } = res;
    document.title = `${rec.title} — Herae Memories`;
    // A watchlist belongs to a relationship, so from here — a page that isn't
    // about any one contact — adding has to ask who it's for.
    const actionsHtml = `
      <div class="movie-modal-actions">
        <button class="btn btn-primary" id="movieWatchTogether">${icon('play', 17)} Watch it together</button>
        <a class="btn btn-pick" href="find.html?like=${rec.id}&from=film">${icon('sparkle', 17)} Similar film</a>
        <button class="btn btn-ghost" id="movieAddWatchlist">${icon('heart', 17)} Add to…</button>
        ${(rec.watchLinks || []).length ? `<button class="btn btn-ghost" id="movieFindOn">${icon('play', 16)} Where it’s on</button>` : ''}
        <span class="movie-modal-msg" id="movieActionMsg"></span>
      </div>`;
    contentEl.innerHTML = renderMovieDetail(rec, { similar: [], cast: res.cast, actionsHtml });   // recommendations and reviews are mounted below
    // the film's trailer (founder 12-15), in Herae's player: a tap plays it with sound
    const tr = res.trailer && checked({ ...res.trailer, start: 0, link: `https://youtu.be/${res.trailer.id}` });
    if (tr) { const sec = document.createElement('section'); sec.className = 'movie-trailer'; sec.innerHTML = `<h2 class="recs-title">Trailer</h2>${renderEmbeds([tr])}`;
      const at = contentEl.querySelector('.movie-hero'); if (at) at.after(sec); else contentEl.prepend(sec);   // full width, under the film's header
      attachPlayers(sec);
      sec.addEventListener('click', (x) => { if (x.target.closest('[data-vp], .vp-seek')) return; const sl = x.target.closest('.pc-slide'); if (!sl) return; openTrailers(rec, sl); }); }
    if ((rec.watchLinks || []).length) import('../watchlist/providers.js').then((m) => m.refreshAvailability(rec, contentEl)).catch(() => {});
    // the film's public side (one cached request): its reels under the recommendations, Herae's rating in the header, its groups before the reviews
    const pubData = fetch(`/api/public/film/${encodeURIComponent(rec.id)}`).then((x) => (x.ok ? x.json() : null)).catch(() => null);
    pubData.then((d) => { if (!d) return; mountHeraeRating(d.herae); mountReelsRow(rec, d.clips, contentEl.querySelector('.movie-recs') || contentEl.querySelector('.movie-body') || contentEl.querySelector('.movie-trailer') || contentEl.querySelector('.movie-hero')); });   // below the recommendations (founder 12-17)

    // "Add to…" (founder 10-23): a shared watchlist, a suggestion in a chat, or my own watchlist.
    document.getElementById('movieWatchTogether')?.addEventListener('click', async () => {   // with someone on Herae, or their invite link (12-19)
      const { openWatchSheet } = await import('../components/sendSheet.js');
      openWatchSheet({ film: { id: rec.id, title: rec.title, posterUrl: rec.posterUrl, year: rec.releaseYear || rec.year } }); });
    document.getElementById('movieAddWatchlist')?.addEventListener('click', async () => {
      const { openAddTo } = await import('../watchlist/addTo.js');
      openAddTo({ movie: rec, onDone: (kind, who) => {
        const msg = document.getElementById('movieActionMsg');
        if (msg && kind === 'shared' && who) msg.textContent = `Added to your list with ${who}`;
      } });
    });
    document.getElementById('movieFindOn')?.addEventListener('click', async () => {
      const { openWatchPicker } = await import('../watchlist/providers.js');
      openWatchPicker(rec, { onPick: (link) => window.open(link.url, '_blank', 'noopener') });
    });
    mountSimilar(rec.id, similar, res.similarNext);   // recommendations first, then the reviews (founder 12-13)
    mountReviews({ id: rec.id, title: rec.title, year: rec.releaseYear || null, posterUrl: rec.posterUrl || null })
      .then(() => pubData).then((d) => d && mountGroups(rec, d.groups, { before: document.getElementById('reviews') }))
      .then((sec) => { mountWatchWith({ film: { id: rec.id, title: rec.title }, from: 'film', place: (s) => document.getElementById('reviews')?.before(s) }).catch(() => {}); return sec; })   // right above the reviews (founder 12-24)
      .then(async (sec) => { const qp = new URLSearchParams(location.search);
        if (sec && location.hash === '#film-groups') { const g = qp.get('g'), row = g && sec.querySelector(`.pub-group[data-slug="${CSS.escape(g)}"]`);
          row?.scrollIntoView({ block: 'center', behavior: 'smooth' }); } })
      .then(() => { if (location.hash === '#reviews') setTimeout(() => document.getElementById('reviews')?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 300); }).catch(() => {});   // back from signing in on the public page (founder 12-17)
    mountReviewsJump();
    // signed up / in from the film's public page (founder 12-17: "whatever they tapped is done after sign-up, and they see it"):
    // do=add → the Add to… menu, do=suggest → straight to "suggest it in a chat", do=rate&r=1-5 → the stars saved, do=watch → Find it on…
    { const qp = new URLSearchParams(location.search), doIt = qp.get('do') || (qp.get('via') === 'email' ? 'together' : ''), btn = document.getElementById('movieAddWatchlist');
      if (doIt === 'add' || doIt === 'suggest') { btn?.scrollIntoView({ block: 'center' }); btn?.click();
        if (doIt === 'suggest') setTimeout(() => document.querySelector('.at-opt[data-opt="suggest"]')?.click(), 600); }
      else if (doIt === 'rate' && /^[1-5]$/.test(qp.get('r') || '')) {
        const k = Number(qp.get('r'));
        window.apiRequest('/api/posts/film-rate', { method: 'POST', body: JSON.stringify({ titleId: rec.id, rating: k }) })
          .then(() => { const m = document.getElementById('movieActionMsg'); if (m) { m.textContent = `You rated it ${'★'.repeat(k)}`; m.scrollIntoView({ block: 'center' }); m.classList.add('gr-flash'); } })
          .catch(() => {}); }
      else if (doIt === 'watch') document.getElementById('movieFindOn')?.click();
      else if (doIt === 'together') document.getElementById('movieWatchTogether')?.click();   // the public page's "Watch it together →" (12-19)
      else if (doIt === 'review') { const t = setInterval(() => { const x = document.querySelector('#reviews .cmp-text'); if (!x) return; clearInterval(t); x.scrollIntoView({ block: 'center' }); x.focus(); }, 300); setTimeout(() => clearInterval(t), 15000); }
      else if (doIt === 'join' && /^[a-z0-9-]{1,80}$/.test(qp.get('g') || '')) {   // joined now; the card under the reviews shows it once it's there
        const g = qp.get('g'); joinGroup(null, g).then((r) => { const t = setInterval(() => { const row = document.querySelector(`.pub-group[data-slug="${g}"]`); if (!row) return; clearInterval(t);
          const b = row.querySelector('.pub-group-join'); if (r && r.state && b) b.replaceWith(inLink(g, r.state));
          row.classList.add('gr-flash'); row.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 300); setTimeout(() => clearInterval(t), 15000); }); }
      if (doIt) { qp.delete('do'); qp.delete('via'); qp.delete('r'); qp.delete('g'); history.replaceState(history.state, '', `${location.pathname}?${qp}`); } }
  } catch (err) {
    contentEl.innerHTML = renderErrorState(escapeHtml(err.message));
  }
}
mountNudgePopup();   // one community suggestion, at most every 2 hours (founder 12-06)
