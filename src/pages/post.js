// post.js — post.html only. A single moment or a single review, reached
// via ?type=moment&id=X or ?type=review&id=Y (every card/carousel/review
// link across the site points here).
'use strict';

import { escapeHtml, formatDate, initBackLinks } from '../lib/util.js';
import { renderEmptyState, renderErrorState } from '../components/skeleton.js';
import { renderMomentCard, attachMomentCardHandlers } from '../components/momentCard.js';
import { renderReactionRow, attachReactionHandlers } from '../components/reactions.js';
import { attachMediaTileHandlers } from '../components/mediaTile.js';
import { renderMediaTile } from '../components/mediaTile.js';
import { renderUserLink, renderUserLinks } from '../components/userLink.js';
import { renderAvatarLink } from '../components/avatar.js';
import { attachPostActionHandlers, renderPostMenu, renderReviewBody } from '../components/postActions.js';
import { registerSessionForPanel, momentViewerOpts } from '../components/momentPanel.js';
import { openShareSheet } from '../components/shareSheet.js';
import { renderPostCard, attachPostCardHandlers } from '../components/postCard.js';
import { mountNudgePopup } from '../components/community.js';
import { icon } from '../lib/icons.js';
import { mountWatchWith } from '../components/watchWith.js';
import { embedsOf, ytPic } from '../components/embedPlayer.js';

const { requireAuth, getAuth, whenExtensionMaybeSignsIn, logout, getMomentById, getReviewById } = window;

// Signed out is not the same as not allowed: a moment its owners made public
// has a shareable link, and the person it was sent to usually has no account.
// They used to be sent to login (and from /post/<id>, to a 404). A public
// moment now shows what its chat preview already shows publicly; anything
// else still goes through requireAuth() exactly as before.
const auth = getAuth();

function getParams() {
  const params = new URLSearchParams(window.location.search);
  // Two URL shapes reach this page. /post/<id> is the shareable one — the
  // server injects that moment's Open Graph tags at that path, so a link
  // pasted into a chat previews as the memory itself (server/src/og.js).
  // /post.html?id=<id> is what every link shared before then looks like, and
  // what the in-app cards still use. Both must work, forever: a shared link is
  // permanent and lives in other people's message histories.
  const fromPath = window.location.pathname.match(/^\/post\/(\d+)\/?$/);
  const id = params.get('id') || (fromPath ? fromPath[1] : null);
  const t = params.get('type');
  return { type: t === 'review' || t === 'post' ? t : params.has('do') ? 'post' : 'moment', id };   // ?id=…&do=like (a public page's Like, after sign-up) is a post
}

if (auth) {
  document.getElementById('whoAmI').textContent = `logged in as ${auth.username}`;
  document.getElementById('logoutBtn').addEventListener('click', logout);
  const content = document.getElementById('content');
  initBackLinks();
  attachReactionHandlers(content);
  attachMomentCardHandlers(content);
  attachMediaTileHandlers(content, { viewerOptsFor: momentViewerOpts });
  // Deleting the very thing this page exists to show can't just remove the
  // card — that would leave a blank page — so this page overrides the
  // default removal and navigates back to the feed instead.
  attachPostActionHandlers(content, {
    onDeleted: () => { window.location.href = '/memories.html'; },
  });
  load();
} else if (window.__HERAE_POST__ && /^\/p\/\d+/.test(location.pathname)) {
  publicPost(window.__HERAE_POST__);
} else {
  rememberReferral();
  showPublicOrLogin();
}

// A shared moment link carries the sharer's referral code (?r=CODE, see
// shareSheet.js). Kept the same way /r/<CODE> keeps it (ref.html): api.js
// claims it on the first signed-in page, so a couple who signs up later, in
// the extension, is still credited to the two people who shared this.
function rememberReferral() {
  const code = new URLSearchParams(location.search).get('r');
  if (!/^[0-9A-F]{7}$/.test(code || '')) return;
  try {
    if (!localStorage.getItem('herae_ref')) localStorage.setItem('herae_ref', JSON.stringify({ code, at: Date.now() }));
    if (!localStorage.getItem('herae_first_touch')) localStorage.setItem('herae_first_touch', 'utm:shared-moment');
  } catch (e) { /* storage blocked: the visit still counts below */ }
}

// Sent from the page after it ran, so chat-preview crawlers and link scanners
// (which fetch /post/<id> but run no script) are not counted as visitors.
function countVisit(isPublic) {
  const r = new URLSearchParams(location.search).get('r') || '';
  fetch('/api/moment-visit', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ public: isPublic, r }), keepalive: true,
  }).catch(() => {});
}

const STORE_URL = 'https://chromewebstore.google.com/detail/kadhimjoddiaenogicbdnejoabdiimgn?utm_source=shared-moment';

async function showPublicOrLogin() {
  const { type, id } = getParams();
  let pub = null;
  if (type === 'moment' && id) {
    try {
      const r = await fetch(`/og/moment/${encodeURIComponent(id)}.json`);
      if (r.ok) pub = await r.json();
    } catch (e) { /* treat as not public */ }
  }
  countVisit(!!pub);
  if (!pub) {
    // Private (or deleted): a visitor without an account used to land on a bare
    // login page. Say what this is and offer Herae; owners can still log in.
    if (id && type === 'post') renderPostSignedOut(); else if (id) renderPrivate(); else requireAuth();
    whenExtensionMaybeSignsIn(() => window.location.reload(), () => {});
    return;
  }
  renderPublic(pub);
  // Someone who has the extension is signed in there even when this site
  // isn't yet; when the mirror lands, give them the full page.
  whenExtensionMaybeSignsIn(() => window.location.reload(), () => {});
}

function renderPublic(pub) {
  for (const sel of ['.nav-links', '.topbar-right', '[data-back]']) {
    const node = document.querySelector(sel);
    if (node) node.style.display = 'none';
  }
  document.title = `${pub.title} — Herae`;
  const media = pub.videoUrl
    ? `<video src="${escapeHtml(pub.videoUrl)}" ${pub.image ? `poster="${escapeHtml(pub.image)}"` : ''} controls playsinline muted autoplay loop style="width:100%;display:block;border-radius:14px;background:#000"></video>`
    : null;
  const image = media || (pub.image
    ? `<div style="position:relative"><img src="${escapeHtml(pub.image)}" alt="${escapeHtml(pub.title)}" style="width:100%;display:block;border-radius:14px">
       ${pub.isVideo ? '<span style="position:absolute;left:12px;bottom:12px;background:rgba(0,0,0,.6);color:#fff;font-size:12.5px;padding:4px 10px;border-radius:999px">▶ Video moment</span>' : ''}</div>`
    : '');
  sessionStorage.setItem('moments_return_to', location.pathname + location.search);
  document.getElementById('content').innerHTML = `
    <div class="post-detail-card">
      ${image}
      <div class="moment-body">
        <div style="font-weight:800;font-size:18px;margin-bottom:6px">${escapeHtml(pub.title)}</div>
        <div style="color:var(--ink-dim);font-size:14px">${escapeHtml(pub.description)}</div>
      </div>
    </div>
    ${visitorCta('Watch together, however far apart')}`;
}

// /p/<id>, signed out (founder 12-23: "exactly like on the feed … clicking leads to reels … just limit the actions that would need an account"): the
// feed's own card and handlers, then more public posts under it. Watching, opening Reels, the carousel, links, sharing and reading comments work;
// anything that needs an account goes through sign-up and comes back to this post with it done.
async function publicPost(d) {
  window.heraePublic = true; window.heraePublicReels = d.more || []; const { post } = d; const box = document.getElementById('content');
  if (window.heraeCss) await window.heraeCss;
  document.body.classList.add('post-page', 'post-pub'); document.querySelector('.nav-links').style.display = 'none'; document.querySelector('[data-back]')?.remove();
  const brand = document.querySelector('.brand-link'); brand.setAttribute('href', '/'); brand.querySelector('img').src = '/herae-logo.svg'; brand.querySelector('.brand-sub')?.remove();
  const next = encodeURIComponent(`post.html?type=post&id=${post.id}`);
  document.querySelector('.topbar-right').innerHTML = `<a class="btn btn-ghost" href="/login.html?next=${next}">Log in</a><a class="btn btn-primary" href="/signup.html?next=${next}">Sign up free</a>`;
  const film = post.film && post.film.id ? post.film : null;
  box.innerHTML = `<h1 class="pp-h1">${escapeHtml(document.title.replace(/ — Herae$/, ''))}</h1>${renderPostCard(post)}
    <section class="hbox pp-people" data-fan-box hidden><h2>${film ? `Nobody to watch ${escapeHtml(film.title)} with?` : 'Nobody to watch with?'}</h2><p data-fan-text>Real members looking for someone to watch with. Their names and photos open once you’ve signed up.</p><div ${film ? `data-fan-film="${Number(film.id)}"` : 'data-fan="any"'} data-from="post" data-fan-next="post.html?type=post&amp;id=${Number(post.id)}&amp;do=find${film ? `&amp;wf=${Number(film.id)}` : ''}"></div><a class="btn btn-primary" data-fan-go href="/signup.html?next=${encodeURIComponent(`post.html?type=post&id=${post.id}&do=find${film ? `&wf=${film.id}` : ''}`)}">Meet them</a></section>
    ${reelStrip(d.more)}
    <a class="btn btn-primary pp-join" href="/signup.html?next=${next}">Sign up free</a>`;
  const gate = (e) => { const card = e.target.closest('.post-card'); if (!card) return;
    if (e.target.closest('[data-vp], .vp-seek, .pc-nav, .pc-slide, a[href], .comment-toggle-btn, .comments-more, .comments-sort, .replies-more, .pc-more, .pc-vlink')) return;
    const ctl = e.target.closest('button, input, textarea, select, label, [role="button"]'); if (!ctl) return;
    if (/share/i.test(`${ctl.className} ${ctl.dataset.postAct || ''} ${ctl.getAttribute('aria-label') || ''}`)) { if (e.type !== 'click') return; e.preventDefault(); e.stopPropagation(); share(card.dataset.postId, ctl); return; }
    e.preventDefault(); e.stopPropagation(); if (e.type === 'focusin') { ctl.blur(); return; }
    const pid = Number(card.dataset.postId), act = ctl.closest('.like-btn') ? 'like' : /comment/.test(`${ctl.className} ${(ctl.parentElement || {}).className || ''}`) ? 'comment' : null, f = ctl.closest('.pc-film') && (pid === post.id ? film : ((d.more || []).find((x) => x.id === pid) || {}).film);
    location.href = `/signup.html?next=${encodeURIComponent(f && f.id ? `movie.html?id=${f.id}&do=together` : `post.html?type=post&id=${pid}${act ? `&do=${act}` : ''}`)}`; };
  box.addEventListener('click', gate, true); box.addEventListener('focusin', gate, true);
  wireStrip(box, (id) => (d.more || []).find((x) => x.id === id)); attachPostCardHandlers(box, {}); if (window.heraeFanFill) window.heraeFanFill();
}
// The film page's Reels strip, for a post (founder 12-23): this film's own reels first, then films like it. A tap opens Reels there and it goes on.
function reelStrip(posts) {
  const cards = (posts || []).map((p) => { const e = embedsOf(p)[0], m = (p.media || []).find((x) => x.kind === 'video'); const pic = e ? (e.p === 'youtube' ? ytPic(e) : e.p === 'tiktok' ? `/api/embed-thumb/tiktok/${encodeURIComponent(e.id)}` : '') : m && m.posterUrl; if (!pic) return '';
    const words = String((p.film && p.film.title) || p.body || '').replace(/https?:\/\/\S+/g, '').trim();
    return `<button type="button" class="rs-card" data-post="${Number(p.id)}" aria-label="${escapeHtml(`Open the reel: ${words}`)}"><img src="${escapeHtml(pic)}"${p.film && p.film.posterUrl ? ` data-alt="${escapeHtml(p.film.posterUrl)}"` : ''} alt="" loading="lazy" referrerpolicy="no-referrer"><span class="rs-play" aria-hidden="true">${icon('play', 20)}</span><span class="rs-who rs-cap"><img class="rs-mark" src="/favicon.svg" alt=""><span>${escapeHtml(words)}</span></span></button>`; }).join('');
  return cards ? `<section class="rs film-rs pp-reels"><div class="rs-head"><b>${icon('play', 16)} Reels</b><button type="button" class="rs-all">See all ${icon('chevronRight', 14)}</button></div><div class="rs-row">${cards}</div></section>` : '';
}
function wireStrip(box, find) {
  const sec = box.querySelector('.pp-reels'); if (!sec) return;
  sec.addEventListener('error', (e) => { const i = e.target; if (i.tagName !== 'IMG' || i.classList.contains('rs-mark')) return; if (i.dataset.alt) { i.src = i.dataset.alt; delete i.dataset.alt; } else i.closest('.rs-card')?.remove(); }, true);
  sec.addEventListener('click', async (e) => { const c = e.target.closest('.rs-card') || (e.target.closest('.rs-all') && sec.querySelector('.rs-card')); if (!c) return;
    window.heraeSoundOn = true; window.heraeSoundChosen = true; const post = await find(Number(c.dataset.post)); if (!post) return; const { openReels } = await import('../components/reels.js'); openReels(post); });
}
async function share(id, ctl) {
  const url = `https://herae.app/p/${Number(id)}`; if (navigator.share) { try { await navigator.share({ title: document.title, url }); } catch (e) { /* closed */ } return; }
  try { await navigator.clipboard.writeText(url); const was = ctl.innerHTML; ctl.textContent = 'Link copied'; setTimeout(() => { ctl.innerHTML = was; }, 1600); } catch (e) { /* not allowed here */ }
}

function renderPostSignedOut() {
  // a public post has its own page, readable signed out (/p/<id>, 12-12); ?in=1 is that page's "Reply / Log in": sign in, then back here
  const q = new URLSearchParams(location.search);
  if (q.get('in') !== '1') { location.replace(`/p/${encodeURIComponent(q.get('id'))}`); return; }
  q.delete('in'); sessionStorage.setItem('moments_return_to', `${location.pathname}?${q}`); location.href = q.get('do') ? '/signup.html' : '/login.html';   // Like or Reply from the public page: new here; it's done once they're in
}

function renderPrivate() {
  for (const sel of ['.nav-links', '.topbar-right', '[data-back]']) {
    const node = document.querySelector(sel);
    if (node) node.style.display = 'none';
  }
  sessionStorage.setItem('moments_return_to', location.pathname + location.search);
  document.getElementById('content').innerHTML = `
    <div class="post-detail-card"><div class="moment-body">
      <div style="font-weight:800;font-size:18px;margin-bottom:6px">This moment is just for the two people in it</div>
      <div style="color:var(--ink-dim);font-size:14px;line-height:1.55">It's from a night two people spent watching a film together on Herae. If it's yours, log in to see it.</div>
    </div></div>
    ${visitorCta('Make your own nights like this')}`;
}

// What a visitor who isn't on Herae needs: what it is, and the next step on
// whichever device they're holding. Herae runs in Chrome on a computer, and most
// shared links are opened on phones, so phones get "email me the link" (the
// same handoff as the landing page, handoff.js) instead of a dead store link.
function visitorCta(heading) {
  const phone = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  return `
    <div style="margin-top:18px;border:1px solid rgba(var(--accent-rgb),.45);background:rgba(var(--accent-rgb),.08);border-radius:16px;padding:18px">
      <div style="font-weight:800;margin-bottom:6px">${escapeHtml(heading)}</div>
      <div style="color:var(--ink-dim);font-size:14px;line-height:1.55">Herae plays the same film for two people at the same second, on Netflix, Prime Video, YouTube and almost any site, with a video call beside it. It catches your best moments too. Free on Chrome.</div>
      ${phone ? `
        <form id="handoffForm" style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
          <input type="email" required placeholder="Your email" aria-label="Your email" id="handoffEmail" style="flex:1 1 180px;min-width:0;padding:10px 12px;border-radius:10px;border:1px solid var(--border);background:rgba(255,255,255,.05);color:var(--ink)">
          <button class="btn btn-primary" type="submit">Email me the link</button>
        </form>
        <div id="handoffMsg" style="font-size:13px;color:var(--ink-dim);margin-top:8px">Herae runs on a computer. We'll send the link once, so it's waiting on your laptop.</div>`
      : `<a class="btn btn-primary" href="${STORE_URL}" target="_blank" rel="noopener" style="margin-top:12px;display:inline-flex">Try Herae — free</a>`}
      <a class="btn btn-ghost" href="/login.html" style="margin-top:12px;${phone ? '' : 'margin-left:8px;'}display:inline-flex">Log in</a>
    </div>`;
}

document.addEventListener('submit', async (e) => {
  if (e.target.id !== 'handoffForm') return;
  e.preventDefault();
  const msg = document.getElementById('handoffMsg');
  const btn = e.target.querySelector('button');
  btn.disabled = true;
  try {
    const r = await fetch('/api/handoff', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: document.getElementById('handoffEmail').value.trim(),
        src: 'shared-moment',
        ref: new URLSearchParams(location.search).get('r') || undefined,
      }),
    });
    const body = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(body.error || 'Could not send it. Try again.');
    msg.textContent = 'Sent. Open it on your computer.';
    msg.style.color = '#86efac';
  } catch (err) {
    btn.disabled = false;
    msg.textContent = err.message;
    msg.style.color = '#fca5a5';
  }
});

// A post this person can't open: one message for every reason (private, friends only, a group's, deleted), so a link
// tells a stranger nothing about what is behind it.
function notAvailable() {
  return `<div class="post-detail-card"><div class="moment-body"><div style="font-weight:800;font-size:18px;margin-bottom:6px">This post isn’t available</div>
    <div style="color:var(--ink-dim);font-size:14px;line-height:1.55">It may be shared only with certain people, or it was deleted.</div>
    <a class="btn btn-primary" href="memories.html" style="margin-top:14px;display:inline-flex">Go to Home</a></div></div>`;
}
// Opened from a notification: the comment stays in the middle of the screen while pictures, polls and bars above it load
// and push it down (founder 12-11: it opened the post but not the comment), until the person scrolls themselves.
function keepInView(el) {
  const go = () => { if (el.isConnected) el.scrollIntoView({ block: 'center' }); };
  let stop = false; const end = () => { stop = true; ro.disconnect(); ['wheel', 'touchstart', 'keydown', 'mousedown'].forEach((t) => removeEventListener(t, end, true)); };
  const ro = new ResizeObserver(() => { if (!stop) go(); }); ro.observe(document.body);
  ['wheel', 'touchstart', 'keydown', 'mousedown'].forEach((t) => addEventListener(t, end, { capture: true, passive: true }));
  requestAnimationFrame(go); setTimeout(end, 6000);
}

async function load() {
  const contentEl = document.getElementById('content');
  const { type, id } = getParams();
  if (!id) {
    contentEl.innerHTML = renderEmptyState('info', 'No post specified.');
    return;
  }

  try {
    if (type === 'post') {   // a post (COMMUNITY-PLAN): where the bell's "liked / commented on your post" leads
      const focus = Number(new URLSearchParams(location.search).get('comment')) || 0;   // a notification about one comment (founder 12-11)
      let post;
      try { ({ post } = await window.apiRequest(`/api/posts/${encodeURIComponent(id)}${focus ? `?comment=${focus}` : ''}`)); }
      catch (e) { contentEl.innerHTML = notAvailable(); return; }   // the same words whether it's private, a group's, or gone
      document.body.classList.add('post-page'); contentEl.innerHTML = renderPostCard(post, { focus });
      const spot = contentEl.querySelector('.comments-top .is-focus, .comment-gone'); if (spot) keepInView(spot);
      mountWatchWith({ film: post.film && post.film.id ? post.film : null, from: 'post', place: (s) => contentEl.querySelector('.post-card')?.after(s) }).catch(() => {});   // people first, reels under them
      fetch(`/api/public/post/${encodeURIComponent(id)}/reels`).then((r) => (r.ok ? r.json() : null)).then((r) => { const html = r && reelStrip(r.posts); if (!html || contentEl.querySelector('.pp-reels')) return; contentEl.insertAdjacentHTML('beforeend', html);
        wireStrip(contentEl, (k) => window.apiRequest(`/api/posts/${k}`).then((x) => x.post).catch(() => null)); }).catch(() => {});
      if (!contentEl.dataset.postHandlers) { contentEl.dataset.postHandlers = '1'; attachPostCardHandlers(contentEl, { onDeleted: () => { location.href = 'memories.html'; } }); }
      if (location.hash === '#comments') contentEl.querySelector('.comment-toggle-btn')?.click();
      // signed up / in from the public post page's Like or Reply (founder 12-17: "the action is done after sign-up, and they see it")
      { const doIt = new URLSearchParams(location.search).get('do');
        if (doIt === 'like') { const lb = contentEl.querySelector('.like-btn'); if (lb && !lb.classList.contains('like-btn-active')) lb.click(); if (lb) { lb.scrollIntoView({ block: 'center' }); lb.classList.add('gr-flash'); } }
        else if (doIt === 'comment') { contentEl.querySelector('.comment-toggle-btn')?.click(); setTimeout(() => { const i = contentEl.querySelector('.comment-input'); if (i) { i.scrollIntoView({ block: 'center' }); i.focus(); } }, 500); }
        if (doIt) { const u = new URL(location.href); u.searchParams.delete('do'); history.replaceState(history.state, '', u); } }
    } else if (type === 'review') {
      const { review, moment } = await getReviewById(id);
      if (moment) {
        registerSessionForPanel({
          clientSessionId: moment.clientSessionId, sessionTitle: moment.sessionTitle || null,
          content: moment.content, moments: [moment], reviews: moment.reviews || [],
        });
      }
      // `moment` is deliberately nullable here — GET /api/reviews/:id
      // returns the review alone when none of its session's moments pass
      // the per-moment privacy check (the accompanying photo is only
      // illustrative context; see that route's comment). Every use of it
      // below is guarded accordingly.
      contentEl.innerHTML = `
        <div class="post-detail-card">
          ${moment ? renderMediaTile(moment, { className: 'post-detail-media' }) : ''}
          <div class="moment-body">
            ${moment ? `
              <div class="moment-meta">
                <span class="moment-people">${renderUserLinks(moment.participants)}</span>
                <span class="moment-date">${formatDate(moment.createdAt)}</span>
              </div>` : ''}
            <div class="review-block">
              <div class="review-head-row">
                ${renderAvatarLink({ username: review.username, avatarUrl: review.avatarUrl }, { size: 'sm' })}
                <span class="review-author">${renderUserLink(review.username)}</span>
                <span class="moment-date">${formatDate(review.createdAt)}</span>
                ${renderPostMenu('review', review.id, review.canEdit)}
              </div>
              ${renderReviewBody(review)}
              ${renderReactionRow('review', review.id, review.likes, review.comments)}
            </div>
            ${moment ? `
              <div style="text-align:center;margin-top:18px">
                <a class="btn btn-ghost" href="post.html?type=moment&id=${moment.id}">See the full moment →</a>
              </div>` : ''}
          </div>
        </div>
      `;
    } else {
      const { moment } = await getMomentById(id);
      registerSessionForPanel({
        clientSessionId: moment.clientSessionId, sessionTitle: moment.sessionTitle || null,
        content: moment.content, moments: [moment], reviews: moment.reviews || [],
      });
      contentEl.innerHTML = renderMomentCard(moment, { detail: true, showPrivacyControl: moment.isMine });
      // ?share=1 — "Share" on a fresh photo-booth strip in the extension opens this page with the share sheet
      // already up (Send to my phone, Instagram, TikTok…), so sharing is one tap from the moment it was taken.
      if (moment.isMine && new URLSearchParams(location.search).get('share') === '1') openShareSheet(moment);
      const focus = new URLSearchParams(location.search).get('comment');   // the bell's "commented on your moment" points at that comment
      if (focus) { contentEl.querySelector('.comment-toggle-btn')?.click(); setTimeout(() => { const f = contentEl.querySelector(`.comment-line[data-comment-id="${CSS.escape(focus)}"]`); if (f) { f.classList.add('is-focus'); keepInView(f); } }, 300); }
    }
  } catch (err) {
    contentEl.innerHTML = renderErrorState(escapeHtml(err.message));
  }
}
mountNudgePopup();   // one community suggestion, at most every 2 hours (founder 12-06)
