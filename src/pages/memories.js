// memories.js — memories.html only. The premium mixed feed: your own watch
// sessions (GET /sessions/mine) as rich cards — each one leading with its
// review(s) when it has any, otherwise its captured moments — interleaved
// with contacts'/public activity (grouped from GET /feed) and admin-curated
// recommendation cards, with the single featured pick pinned at the top.
// Real cursor-paginated infinite scroll via IntersectionObserver.
'use strict';

import { renderEmptyState, renderErrorState, renderFeedSkeletons } from '../components/skeleton.js';
import { renderSessionCard, attachSessionShareHandlers } from '../components/sessionCard.js';
import { renderRecommendationCard, renderFeaturedHero } from '../components/recommendationCard.js';
import { attachReactionHandlers } from '../components/reactions.js';
import { attachMomentCardHandlers } from '../components/momentCard.js';
import { attachMediaTileHandlers } from '../components/mediaTile.js';
import { attachCarouselHandlers } from '../components/carousel.js';
import { attachPostActionHandlers } from '../components/postActions.js';
import { groupMomentsBySession } from '../lib/feedGrouping.js';
import { registerSessionForPanel, momentViewerOpts } from '../components/momentPanel.js';
import { escapeHtml, formatDate } from '../lib/util.js';
import { icon } from '../lib/icons.js';
import { renderAvatar } from '../components/avatar.js';
import { mountAvatarControls } from '../components/avatarUpload.js';
import { initSearch } from '../components/search.js';
import { mountGetStarted, getStartedShows } from '../components/getStarted.js';
import { mountFoundVia } from '../components/foundVia.js';
import { mountPlanNext } from '../components/planNext.js';
import { mountWatchLink } from '../components/watchLink.js';
import { mountComposer } from '../components/composer.js';
import { renderStrength } from '../components/pageStrength.js';
import { renderPostCard, attachPostCardHandlers } from '../components/postCard.js';

const {
  requireAuth, logout, getFeed, getSessionsMine, getRecommendations, getFeaturedRecommendation,
  getUserProfile, getPostFeed,
} = window;

const auth = requireAuth();

// Every session card (own + contacts'/public) rendered so far, for the
// search overlay's client-side session filter.
let allSessionsSeen = [];

const RECOMMENDATION_EVERY = 4; // deterministic, non-clustered interleave

const state = {
  ownSessionIds: new Set(),
  ownCursor: undefined,
  ownDone: false,
  feedCursor: undefined,
  feedDone: false,
  recBuffer: [],
  recIndex: 0,
  itemsRendered: 0, // real (non-recommendation) cards rendered, for the every-Nth placement
  loading: false,
  includeContactsFeed: true,
  mode: 'foryou',          // foryou (ranked posts, COMMUNITY-PLAN §3) | everyone (nights) | mine
  postCursor: undefined,
  postsDone: false,
  postIds: new Set(),
};

const contentEl = document.getElementById('content');
const sentinelEl = document.getElementById('scrollSentinel');
const heroEl = document.getElementById('feedHero');

if (auth) {
  document.getElementById('whoAmI').textContent = `logged in as ${auth.username}`;
  document.getElementById('logoutBtn').addEventListener('click', logout);
  attachReactionHandlers(contentEl);
  attachMomentCardHandlers(contentEl);
  attachMediaTileHandlers(contentEl, { viewerOptsFor: momentViewerOpts });
  attachCarouselHandlers(contentEl);
  attachPostActionHandlers(contentEl);
  // Sharing a night, from the same list the cards were rendered from.
  attachSessionShareHandlers(contentEl,
    (id) => allSessionsSeen.find((x) => x.clientSessionId === id) || null);
  initSearch({ getSessions: () => allSessionsSeen });

  attachPostCardHandlers(contentEl);
  document.querySelectorAll('.feed-scope-tab').forEach((tab) => {
    tab.addEventListener('click', () => selectTab(tab.dataset.scope));
  });
  mountHomeComposer();

  loadMyPanel();
  loadHero();
  primeRecommendations();
  resetAndLoad();
}

// The signed-in user's own profile panel, pinned above everything on the
// feed — the same header (and CSS) their profile page shows, just framed
// as a card. Picture management works right here too (same
// mountAvatarControls the profile page uses); the whole thing is a
// nice-to-have, so any failure simply leaves the feed as it was.
async function loadMyPanel() {
  const el = document.getElementById('myProfilePanel');
  if (!el) return;
  try {
    const p = await getUserProfile(auth.username);
    const profileHref = `user.html?u=${encodeURIComponent(p.username)}`;
    el.innerHTML = `
      <header class="profile-header profile-header-feed">
        <div class="profile-header-inner">
          <div class="profile-avatar-wrap" id="feedAvatarWrap">
            ${renderAvatar(p, { size: 'lg', className: 'profile-avatar' })}
          </div>
          <div class="profile-headtext">
            <h1 class="profile-name profile-name-feed"><a class="user-link" href="${profileHref}">${escapeHtml(p.username)}</a></h1>
            <div class="profile-meta">
              <span class="profile-presence is-online">● Online</span>
              ${p.joinedAt ? `<span class="profile-joined">Joined ${formatDate(p.joinedAt)}</span>` : ''}
            </div>
            <div class="profile-stats">
              <div class="profile-stat"><span class="profile-stat-num">${p.counts.nights || 0}</span> nights</div>
              <div class="profile-stat"><span class="profile-stat-num">${p.counts.posts || 0}</span> posts</div>
              <div class="profile-stat" title="Likes on your posts"><span class="profile-stat-num">${p.counts.popcorn || 0}</span> likes</div>
            </div>
          </div>
          <a class="profile-edit-pill" href="watch-profile.html"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M14 6l4 4"/></svg>Edit profile</a>
          <div class="profile-actions">
            <a class="btn btn-ghost" href="${profileHref}">View profile →</a>
          </div>
        </div>
      </header>`;
    mountAvatarControls(document.getElementById('feedAvatarWrap'), p.avatarUrl, () => {});
    // "Paste a movie link → watch together" (watchLink.js) for anyone with a partner connected.
    mountWatchLink(el.querySelector('header') || el.firstElementChild, { inviteBox: !(p.counts.sessions === 0 && getStartedShows()) }).catch(() => {});
    // Binge-moat B5: a milestone night ("Night 10 with Sam 💜 — …") or "A year ago tonight", once each, in the app only.
    mountHighlights(el.querySelector('header') || el.firstElementChild);
    // A brand-new account has nothing to remember yet; tell it how to get there.
    if (p.counts.sessions === 0) mountGetStarted(document.getElementById('getStarted'));
    // New accounts: one tap on where they heard about Herae (signup can't see the link that brought them).
    // Below the first-night steps, never above them: the invite is the thing that matters on day one.
    mountFoundVia((p.counts.sessions === 0 && document.getElementById('getStarted')) || el.querySelector('header') || el.firstElementChild, p.joinedAt);
    // ?plan=1 — from the "movie night #2?" email (server/src/night-plans.js): plan with the person they last watched with.
    if (new URLSearchParams(location.search).get('plan') === '1' && window.getSessionsMine) {
      window.getSessionsMine().then((r) => {
        const last = r && r.sessions && r.sessions[0];
        // &with= (the bell's and the emails' "are you in?" link) names the person; otherwise whoever they last watched with.
        const want = new URLSearchParams(location.search).get('with');
        const partner = (want && want !== p.username && want.slice(0, 64)) || (last && (last.participants || []).find((u) => u !== p.username));
        if (partner) mountPlanNext(el.querySelector('header') || el.firstElementChild, { partner, startedAt: (last && last.startedAt) || null, via: 'email' })
          .then((card) => card && card.scrollIntoView({ block: 'center', behavior: 'smooth' }));
      }).catch(() => {});
    }
  } catch (e) {
    el.innerHTML = '';
  }
}

async function mountHighlights(after) {
  if (!after || !window.apiRequest) return;
  let r = null;
  try { r = await window.apiRequest('/api/night-plans/highlights'); } catch (e) { return; }
  const seen = (k) => { try { return !!localStorage.getItem(`herae_hl:${k}`); } catch (e) { return false; } };
  const line = ((r && r.lines) || []).find((l) => l && l.key && !seen(l.key));
  if (!line) return;
  try { localStorage.setItem(`herae_hl:${line.key}`, '1'); } catch (e) { /* shown again next visit: harmless */ }
  const who = escapeHtml(line.with);
  const parts = line.kind === 'milestone'
    ? [line.hours >= 1 ? `${line.hours} hours` : '', line.moments ? `${line.moments} moment${line.moments === 1 ? '' : 's'}` : '', line.genre ? `most-watched: ${escapeHtml(line.genre)}` : ''].filter(Boolean)
    : [];
  const text = line.kind === 'milestone'
    ? `Night ${line.n} with ${who} 💜${parts.length ? ` — ${parts.join(', ')}` : ''}`
    : `A year ago tonight: ${line.film ? `${escapeHtml(String(line.film).split(/\s[|–—-]\s/)[0])} ` : ''}with ${who}${line.moments ? ` · ${line.moments} moment${line.moments === 1 ? '' : 's'}` : ''}`;
  const href = line.kind === 'on_this_day' ? `review.html?session=${encodeURIComponent(line.session)}` : `user.html?u=${encodeURIComponent(line.with)}#nights`;
  const div = document.createElement('div');
  div.className = 'home-highlight';
  div.innerHTML = `<span>${text}</span><a href="${href}">${line.kind === 'milestone' ? 'Your nights' : 'See it'}</a>`;
  after.insertAdjacentElement('afterend', div);
}

async function loadHero() {
  try {
    const { recommendation, personalised } = await getFeaturedRecommendation();
    heroEl.innerHTML = renderFeaturedHero(recommendation, personalised);
  } catch (e) {
    heroEl.innerHTML = '';
  }
}

// One batch of recommendations, fetched once up front for the feed's periodic
// interleave. Each card shows once: the server already leaves out the header's
// film, and founder 11-02 wants no film twice on a page, so no re-cycling.
async function primeRecommendations() {
  try {
    const { recommendations } = await getRecommendations();
    state.recBuffer = recommendations;
  } catch (e) { /* the feed still works without recommendation cards */ }
}

function nextRecommendation() {
  if (state.recIndex >= state.recBuffer.length) return null;
  const rec = state.recBuffer[state.recIndex];
  state.recIndex += 1;
  return rec;
}

function selectTab(scope) {
  if (scope === state.mode) return;
  document.querySelectorAll('.feed-scope-tab').forEach((t) => t.classList.toggle('feed-scope-tab-active', t.dataset.scope === scope));
  state.mode = scope;
  state.includeContactsFeed = scope === 'everyone';
  resetAndLoad();
}

// Writing a post, right at the top of Home (founder 12-05: "super simple, like Twitter or Facebook"). A new post shows at
// once at the top of For you.
let composer = null;
async function mountHomeComposer() {
  const el = document.getElementById('composer'); if (!el) return;
  let mine = null;
  try { mine = await getUserProfile(auth.username); } catch (e) { /* the initial is fine */ }
  // day one (COMMUNITY-PLAN §5): someone who has never posted is asked the easiest first post there is
  const neverPosted = mine && mine.counts && !mine.counts.posts;
  composer = mountComposer(el, {
    me: { username: auth.username, avatarUrl: mine ? mine.avatarUrl : null }, from: 'home',
    placeholder: neverPosted ? 'Introduce yourself: what’s your all-time favourite film?' : undefined,
    onPosted: (post) => {
      if (state.mode !== 'foryou') selectTab('foryou');
      else { contentEl.querySelector('.empty-state')?.remove(); contentEl.insertAdjacentHTML('afterbegin', renderPostCard(post)); state.postIds.add(post.id); }
    },
  });  if (location.hash === '#compose') { el.scrollIntoView({ block: 'center' }); el.querySelector('.cmp-text')?.focus({ preventScroll: true }); }
  // what's new, once (founder 12-05: get the people already here posting): the new kinds of post and the Founding badge
  const NEWS = 'herae_news_posts_v2';
  if (mine && !localStorage.getItem(NEWS) && Date.now() < Date.parse('2027-01-05T00:00:00Z') && !(mine.badges || []).some((b) => b.id === 'founding')) {
    el.insertAdjacentHTML('beforebegin', `<section class="news-card" id="newsPostsV2">
      <button type="button" class="news-x" aria-label="Hide">${icon('x', 16)}</button>
      <div class="news-eyebrow">${icon('sparkle', 14)} New on Herae</div>
      <div class="news-title">Post anything: photos, videos, big colourful text</div>
      <p>Reviews, movie-night photos, a thought at 2am. Post before 5 January and you’re a <b>Founding member</b>, with the badge on your page for good.</p>
      <div class="news-demo"><span class="ps-bg-sunset">Movie night!</span><span class="ps-bg-ocean">10/10 cried</span><span class="ps-bg-night">who’s up?</span></div>
      <button type="button" class="btn btn-primary news-go">Write my first post</button></section>`);
    const card = document.getElementById('newsPostsV2');
    const done = () => { localStorage.setItem(NEWS, '1'); card.remove(); };
    card.querySelector('.news-x').addEventListener('click', done);
    card.querySelector('.news-go').addEventListener('click', () => { done(); el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.querySelector('.cmp-text')?.focus({ preventScroll: true }); });
  }
  // page strength on Home until the page is complete; hidden for a week from its ✕
  const HIDE = 'herae_strength_hidden_until';
  if (mine && Number(localStorage.getItem(HIDE) || 0) < Date.now()) {
    const html = renderStrength(mine, { home: true });
    if (html) {
      el.insertAdjacentHTML('beforebegin', html);
      const card = el.previousElementSibling;
      card.querySelector('.pg-strength-x').addEventListener('click', () => { localStorage.setItem(HIDE, String(Date.now() + 7 * 864e5)); card.remove(); });
    }
  }
}

// Real watch parties open to join (COMMUNITY-PLAN §3: the feed leads to watching), live ones first — the server's own
// list (/api/parties/featured: 18+ only, open, not full, blocked hosts out). None → no card.
function renderPartiesCard(parties) {
  const when = (p) => p.status === 'live' ? `<span class="pf-live">Watching now · ${p.live}</span>`
    : p.startsAt ? `Starts ${escapeHtml(new Date(String(p.startsAt).replace(' ', 'T') + 'Z').toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }))}` : `${p.members} in`;
  return `<section class="feed-card pf-card"><div class="pf-head">${icon('users', 18)} Watch parties you can join</div>
    ${parties.map((p) => `<a class="pf-row" href="social.html#parties/${p.id}">
      <span class="pf-text"><b>${escapeHtml(p.title)}</b>${p.filmTitle ? `<span>${escapeHtml(p.filmTitle)}</span>` : ''}</span>
      <span class="pf-when">${when(p)}</span></a>`).join('')}
    <a class="pf-all" href="social.html#parties">All watch parties ${icon('chevronRight', 14)}</a></section>`;
}

// This week's top creators (status only, never a prize): who got the most love for their posts. Fewer than 3 → no card.
function renderTopCreators(list) {
  return `<section class="feed-card tc-card"><div class="pf-head">${icon('trophy', 18)} Top creators this week</div>
    <div class="tc-row">${list.map((c) => `<a class="tc-person" href="user.html?u=${encodeURIComponent(c.username)}">
      <span class="tc-av">${renderAvatar({ username: c.username, avatarUrl: c.avatarUrl }, { size: 'lg' })}<span class="tc-rank">${c.rank}</span></span>
      <b>${escapeHtml(c.displayName || c.username)}</b><span>${c.likes + c.comments} ${c.likes + c.comments === 1 ? 'reaction' : 'reactions'}</span></a>`).join('')}</div>
    <div class="tc-foot">Post something people love and you could be here next week.</div></section>`;
}

async function loadPosts(isFirstPage) {
  if (state.loading || state.postsDone) return;
  state.loading = true;
  sentinelEl.classList.remove('hidden'); sentinelEl.textContent = 'Loading more…';
  try {
    const { posts, nextCursor } = await getPostFeed(state.postCursor);
    state.postCursor = nextCursor; state.postsDone = nextCursor == null;
    const fresh = posts.filter((p) => !state.postIds.has(p.id));
    fresh.forEach((p) => state.postIds.add(p.id));
    if (isFirstPage && !fresh.length) {
      contentEl.innerHTML = `<div class="empty-state post-empty"><div class="empty-title">Nothing here yet — start it</div>
        <p>Post what you watched last, a film you love, or a photo from movie night. The people you watch with see it first.</p>
        <div class="post-empty-acts"><button class="btn btn-primary" data-empty="write">Write a post</button>
        <a class="btn btn-ghost" href="social.html">Meet people who love films</a></div></div>`;
      contentEl.querySelector('[data-empty="write"]').addEventListener('click', () => { composer && composer.focus(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
      sentinelEl.classList.add('hidden');
      return;
    }
    const html = [];
    const [parties, top] = isFirstPage ? await Promise.all([
      window.apiRequest('/api/parties/featured').then((r) => r.parties || []).catch(() => []),
      window.getTopCreators().then((r) => r.creators || []).catch(() => []),
    ]) : [[], []];
    for (const p of fresh) {
      html.push(renderPostCard(p));
      state.itemsRendered += 1;
      if (state.itemsRendered === 2 && parties.length) html.push(renderPartiesCard(parties));
      if (state.itemsRendered === 5 && top.length >= 3) html.push(renderTopCreators(top));
      if (state.itemsRendered % RECOMMENDATION_EVERY === 0) { const rec = nextRecommendation(); if (rec) html.push(renderRecommendationCard(rec)); }
    }
    if (isFirstPage) contentEl.innerHTML = html.join(''); else contentEl.insertAdjacentHTML('beforeend', html.join(''));
    if (state.postsDone) {
      sentinelEl.innerHTML = 'You’re all caught up · <a href="social.html">Meet new people</a> · <a href="#" data-to-nights>See your nights</a>';
      sentinelEl.querySelector('[data-to-nights]').addEventListener('click', (e) => { e.preventDefault(); selectTab('everyone'); window.scrollTo({ top: 0 }); });
    }
  } catch (err) {
    if (isFirstPage) contentEl.innerHTML = renderErrorState(err.message);
    sentinelEl.classList.add('hidden');
  } finally {
    state.loading = false;
  }
}

function resetAndLoad() {
  if (state.mode === 'foryou') {
    state.postCursor = undefined; state.postsDone = false; state.postIds = new Set(); state.itemsRendered = 0; state.recIndex = 0;
    state.ownDone = true; state.feedDone = true;
    contentEl.innerHTML = renderFeedSkeletons(3);
    loadPosts(true);
    return;
  }
  state.ownSessionIds = new Set();
  state.ownCursor = undefined;
  state.ownDone = false;
  state.feedCursor = undefined;
  state.feedDone = !state.includeContactsFeed;
  state.itemsRendered = 0;
  state.recIndex = 0;
  allSessionsSeen = [];
  contentEl.innerHTML = renderFeedSkeletons(3);
  loadMore(true);
}

// Fetches the next page from whichever source(s) still have more, merges
// by recency, and renders — used both for the very first page and every
// subsequent IntersectionObserver-triggered load.
async function loadMore(isFirstPage = false) {
  if (state.mode === 'foryou') return loadPosts(isFirstPage);
  if (state.loading || (state.ownDone && state.feedDone)) return;
  state.loading = true;
  sentinelEl.classList.remove('hidden');
  sentinelEl.textContent = 'Loading more…';

  try {
    const [ownPage, feedGroups] = await Promise.all([
      state.ownDone ? Promise.resolve(null) : getSessionsMine(state.ownCursor),
      state.feedDone ? Promise.resolve(null) : getFeed(state.feedCursor),
    ]);

    const batch = [];
    if (ownPage) {
      state.ownCursor = ownPage.nextCursor;
      state.ownDone = ownPage.nextCursor == null;
      for (const s of ownPage.sessions) {
        state.ownSessionIds.add(s.clientSessionId);
        batch.push(s);
      }
    }
    if (feedGroups) {
      state.feedCursor = feedGroups.nextCursor;
      state.feedDone = feedGroups.nextCursor == null;
      const grouped = groupMomentsBySession(feedGroups.moments)
        .filter((g) => !state.ownSessionIds.has(g.clientSessionId));
      batch.push(...grouped);
    }

    batch.sort((a, b) => (a.lastActivityAt < b.lastActivityAt ? 1 : -1));
    allSessionsSeen = allSessionsSeen.concat(batch);

    if (isFirstPage && !batch.length) {
      contentEl.innerHTML = renderEmptyState('film',
        'No moments yet — capture one on your next watch together, or write a review after your session ends.');
      sentinelEl.classList.add('hidden');
      return;
    }

    const html = [];
    for (const session of batch) {
      registerSessionForPanel(session);
      html.push(renderSessionCard(session));
      state.itemsRendered += 1;
      if (state.itemsRendered % RECOMMENDATION_EVERY === 0) {
        const rec = nextRecommendation();
        if (rec) html.push(renderRecommendationCard(rec));
      }
    }
    if (isFirstPage) contentEl.innerHTML = html.join('');
    else contentEl.insertAdjacentHTML('beforeend', html.join(''));

    if (state.ownDone && state.feedDone) {
      sentinelEl.textContent = "You're all caught up";
    } else {
      sentinelEl.textContent = 'Loading more…';
    }
  } catch (err) {
    if (isFirstPage) contentEl.innerHTML = renderErrorState(err.message);
    sentinelEl.classList.add('hidden');
  } finally {
    state.loading = false;
  }
}

if ('IntersectionObserver' in window) {
  const io = new IntersectionObserver((entries) => {
    if (entries[0].isIntersecting && (state.mode === 'foryou' ? !state.postsDone : !(state.ownDone && state.feedDone))) loadMore(false);
  }, { rootMargin: '400px 0px' });
  io.observe(sentinelEl);
} else {
  // No IntersectionObserver support (very old browser) — a manual "load
  // more" fallback beats a feed that silently never loads page 2.
  sentinelEl.textContent = '';
  const btn = document.createElement('button');
  btn.className = 'btn btn-ghost';
  btn.textContent = 'Load more';
  btn.addEventListener('click', () => loadMore(false));
  sentinelEl.appendChild(btn);
}
