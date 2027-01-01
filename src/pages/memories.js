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
import { mountTonight } from '../components/tonight.js';
import { mountComposer } from '../components/composer.js';
import { renderStrength, levelPill } from '../components/pageStrength.js';
import { renderPostCard, attachPostCardHandlers } from '../components/postCard.js';
import { timeline, toMs } from '../lib/timeline.js';
import { loadCommunity, renderTodayCard, celebrate } from '../components/community.js';
import { coverInner, wireCover } from '../components/cover.js';
import { wireAvatarViewer } from '../components/avatarViewer.js';
import { openReels, reelAt, mountReelsShelf } from '../components/reels.js';
import { mountTune } from '../components/tuneFeed.js';
import { mountStart } from '../components/startHome.js';

const {
  requireAuth, logout, getFeed, getSessionsMine, getRecommendations, getFeaturedRecommendation,
  getUserProfile, getPostFeed,
} = window;

const auth = requireAuth();

// Every session card (own + contacts'/public) rendered so far, for the
// search overlay's client-side session filter.
let allSessionsSeen = [];
let composer = null, feed = null;   // above init: it runs at load and touches both (TDZ otherwise)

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
  // Reels (founder 12-14): the header's Reels button opens memories.html#reels; here that opens them
  // #reel-<id> (a reel sent in a chat, founder 12-15): Reels, starting at that post
  const reelsHash = () => { const m = /^#reel(?:s|-(\d{1,10}))$/.exec(location.hash); if (!m) return; history.replaceState(history.state, '', location.pathname + location.search);
    if (!m[1]) { setTimeout(() => openReels(), 300); return; }
    reelAt(m[1]); };
  addEventListener('hashchange', reelsHash); reelsHash();
  window.heraeOpenReels = () => openReels();
  // a position bar under every swipe row (people, groups, pages), always shown, as in the app (founder 12-07)
  const syncLine = (row) => { const bar = row.nextElementSibling; const max = row.scrollWidth - row.clientWidth;
    bar.hidden = max <= 4; if (max <= 4) return;
    const w = Math.max(0.18, row.clientWidth / row.scrollWidth); bar.firstChild.style.width = `${w * 100}%`;
    bar.firstChild.style.transform = `translateX(${(row.scrollLeft / max) * (1 - w) / w * 100}%)`; };
  const addLines = () => contentEl.querySelectorAll('.pymk-row').forEach((row) => {
    if (row.nextElementSibling && row.nextElementSibling.classList.contains('hs-line')) return;
    row.insertAdjacentHTML('afterend', '<div class="hs-line" aria-hidden="true"><i></i></div>');
    row.addEventListener('scroll', () => syncLine(row), { passive: true }); syncLine(row); });
  new MutationObserver(addLines).observe(contentEl, { childList: true });
  window.addEventListener('resize', () => contentEl.querySelectorAll('.pymk-row').forEach((r) => r.nextElementSibling && syncLine(r)));
  contentEl.addEventListener('click', async (e) => {   // ✕ on a suggestion (founder 12-06): gone, and never suggested again
    const px = e.target.closest('[data-pymk-hide]'); const gx = e.target.closest('[data-ghide]');
    if (px) { px.closest('.pymk').remove(); window.apiRequest('/api/users/suggestions/hide', { method: 'POST', body: JSON.stringify({ username: px.dataset.pymkHide }) }).catch(() => {}); return; }
    if (gx) { gx.closest('.pymk').remove(); window.apiRequest(`/api/groups/${encodeURIComponent(gx.dataset.ghide)}/hide`, { method: 'POST' }).catch(() => {}); return; }
  });
  contentEl.addEventListener('click', async (e) => {   // People you may know: a friend request in one tap
    const b = e.target.closest('[data-pymk-add]'); if (!b) return;
    b.disabled = true;
    try { await window.requestContact(b.dataset.pymkAdd); b.textContent = 'Requested'; } catch (err) { b.disabled = false; window.alert(err.message); }
  });
  contentEl.addEventListener('click', async (e) => {   // Groups / Pages you might like: join or follow in one tap, stay in the feed
    const b = e.target.closest('[data-gjoin]'); if (!b) return;
    b.disabled = true;
    try { const r = await window.apiRequest(`/api/groups/${encodeURIComponent(b.dataset.gjoin)}/join`, { method: 'POST' });
      b.textContent = r.state === 'member' ? b.dataset.done : 'Requested'; }
    catch (err) { b.disabled = false; }
  });
  document.querySelectorAll('.feed-scope-tab').forEach((tab) => {
    tab.addEventListener('click', () => selectTab(tab.dataset.scope));
  });
  mountStart(auth.username, () => {
    mountTune(document.getElementById('tuneFeed'), () => { window.heraeForget(/^\/api\/posts\/(feed|reels|steer)/); mountReelsShelf(document.getElementById('reelsShelf')); resetAndLoad(); });   // what they feel like leans the film posts (founder 12-25)
    mountReelsShelf(document.getElementById('reelsShelf'));   // Reels live in the feed, as on Facebook and Instagram   // the header button, on this page: straight in, no extra Back step
    mountHomeComposer();
    loadMyPanel();
    loadHero();
    primeRecommendations();
    resetAndLoad();
  });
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
    // Founder 12-06: the same header as the person's page, everywhere (cover, picture, name, numbers, actions top-right).
    const art = p.taste && (p.taste.favorites || []).find((f) => f.posterUrl);
    const stat = (n, one, many) => `<span class="ph-stat"><b>${Number(n || 0).toLocaleString()}</b> ${n === 1 ? one : many}</span>`;
    el.innerHTML = `
      <header class="ph ph-home">
        <div class="ph-cover">${coverInner({ coverUrl: p.coverUrl, artUrl: art && window.mediaUrl ? window.mediaUrl(art.posterUrl) : null, editable: true })}</div>
        <div class="ph-body">
          <div class="ph-row">
            <div class="ph-avatar" id="feedAvatarWrap">${renderAvatar(p, { size: 'xl', className: 'profile-avatar' })}</div>
            <div class="ph-actions">
              <a class="btn btn-ghost ph-btn" href="watch-profile.html">${icon('edit', 16)} Edit profile</a>
              <a class="btn btn-primary ph-btn" href="${profileHref}">Your page</a>
            </div>
          </div>
          <h1 class="ph-name"><a class="user-link" href="${profileHref}">${escapeHtml(p.displayName || p.username)}</a></h1>
          <div class="ph-sub"><span>@${escapeHtml(p.username)}</span>${levelPill(p.level)}<span class="ph-presence is-online">Online now</span></div>
          <div class="ph-stats">${stat(p.counts.nights, 'night', 'nights')}${stat(p.counts.posts, 'post', 'posts')}${stat(p.counts.popcorn, 'like', 'likes')}</div>
        </div>
      </header>`;
    wireCover(el, '/api/me/cover', () => loadMyPanel());
    if (!el.dataset.avView) { el.dataset.avView = '1'; wireAvatarViewer(el); }
    celebrate(p);   // a level reached or a badge earned since the last visit
    mountAvatarControls(document.getElementById('feedAvatarWrap'), p.avatarUrl, () => {});
    // the night first, above the film picker: it is what Herae is for (founder 12-24)
    const steps = () => mountGetStarted(document.getElementById('getStarted'), true);
    mountTonight(document.getElementById('nightSpot') || el, steps).catch(() => null).then((who) => { if (p.counts.sessions === 0 && (who !== 'alone' || /[?&]do=invite\b/.test(location.search))) mountGetStarted(document.getElementById('getStarted')); });
    // "Paste a movie link → watch together" (watchLink.js) for anyone with a partner connected.
    mountWatchLink(el.querySelector('header') || el.firstElementChild, { inviteBox: !(p.counts.sessions === 0 && getStartedShows()) }).catch(() => {});
    // Binge-moat B5: a milestone night ("Night 10 with Sam 💜 — …") or "A year ago tonight", once each, in the app only.
    mountHighlights(el.querySelector('header') || el.firstElementChild);
    // New accounts: one tap on where they heard about Herae (signup can't see the link that brought them).
    // Below their header: the night comes first on day one.
    mountFoundVia(el.querySelector('header') || el.firstElementChild, p.joinedAt);
    // ?plan=1 — from the "movie night #2?" email (server/src/night-plans.js): plan with the person they last watched with.
    if (new URLSearchParams(location.search).get('plan') === '1' && window.getSessionsMine) {
      window.getSessionsMine().then((r) => {
        const last = r && r.sessions && r.sessions[0];
        // &with= (the bell's and the emails' "are you in?" link) names the person; otherwise whoever they last watched with.
        const want = new URLSearchParams(location.search).get('with');
        const partner = (want && want !== p.username && want.slice(0, 64)) || (last && (last.participants || []).find((u) => u !== p.username));
        // 12-27: first on the page. It sat under the profile, and cards loading above it stopped the scroll short: "are you in?" was never seen.
        const top = document.createElement('div'); document.getElementById('nightSpot').before(top);
        if (partner) mountPlanNext(top, { partner, startedAt: (last && last.startedAt) || null, via: ['bell', 'bar'].includes(new URLSearchParams(location.search).get('via')) ? new URLSearchParams(location.search).get('via') : 'email' });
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
    ? [line.hours >= 1 ? `${line.hours} hour${line.hours === 1 ? '' : 's'}` : '', line.moments ? `${line.moments} moment${line.moments === 1 ? '' : 's'}` : '', line.genre ? `most-watched: ${escapeHtml(line.genre)}` : ''].filter(Boolean)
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

// The film picker (founder 12-24: "make it more prominent, it's a main feature"): one tap picks, or a mood first. Drawn at once; the posters follow.
(function mountPick() {
  const el = document.getElementById('pickHome'); if (!el) return;
  const MOODS = [['comedy', 'Something funny'], ['horror', 'Scary'], ['romance', 'Romantic'], ['thriller', 'Tense'], ['action', 'Action'], ['scifi', 'Sci-fi'], ['drama', 'Drama'], ['animation', 'Animated']];
  el.innerHTML = `<div class="pick-home-in"><h2>What are we watching tonight?</h2><p>By vibe, something like a film you love, or let us pick.</p><a class="pick-home-go" href="find.html?from=home">${icon('sparkle', 20)} Find tonight’s film</a></div>
    <a class="pick-home-fan" href="find.html?from=home" tabindex="-1" aria-hidden="true"></a>
    <div class="pick-home-moods">${MOODS.map(([k, t]) => `<a href="find.html?genre=${k}&from=home">${t}</a>`).join('')}<a href="find.html?tab=films&from=home">Films I love</a></div>`;
  fetch('/api/public/finder/start').then((r) => (r.ok ? r.json() : null)).then((d) => { const fan = el.querySelector('.pick-home-fan'); if (d && d.films && d.films.length > 2) fan.innerHTML = d.films.slice(0, 3).map((x) => `<img src="${escapeHtml(x.poster)}" alt="">`).join(''); }).catch(() => { /* the words are enough */ });
}());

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
  });
  // "Write" links (memories.html#compose) open the composer — also from Home itself, where the link only changed the hash
  // and nothing happened (founder 12-07: "the link for writing doesn't work")
  const openCompose = () => { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.querySelector('.cmp-text')?.focus({ preventScroll: true }); };
  if (location.hash === '#compose') openCompose();
  document.addEventListener('click', (e) => { const a = e.target.closest('a[href*="#compose"]'); if (!a) return;
    const u = new URL(a.getAttribute('href'), location.href); if (u.pathname !== location.pathname) return;
    e.preventDefault(); openCompose(); });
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
      el.insertAdjacentHTML('afterend', html);   // under the post box (which sits right under the film hero)
      const card = el.nextElementSibling;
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

// The discovery cards: always something, even with nothing to suggest (then the way to start one).
let disc = { people: [], groups: [], pages: [], browse: [], shown: new Set() };
function discoveryCard(kind) {
  disc.shown.add(kind);
  if (kind === 'people') return disc.people.length ? renderPeopleRow(disc.people, 'People you may know', true)
    : disc.browse.length ? renderPeopleRow(disc.browse, 'People on Herae', false)
    : ctaCard('userPlus', 'Bring your people', 'Herae is better with the people you watch with. Send your link; whoever opens it is connected to you.', 'refer.html', 'Invite friends', 'search.html', 'Find people');
  if (kind === 'groups') return disc.groups.length ? renderCommunityRow(disc.groups, false)
    : ctaCard('users', 'Groups for the films you love', 'Horror Fridays, Ghibli lovers, a film club: post, talk films and schedule watch nights together.', 'groups.html', 'See groups', 'groups.html#new', 'Start a group');
  return disc.pages.length ? renderCommunityRow(disc.pages, true)
    : ctaCard('star', 'Pages for clubs, cinemas and creators', 'Make a page for your film club, cinema or fan community. People follow it and your posts reach them.', 'pages.html', 'See pages', 'pages.html#new', 'Create a page');
}
function ctaCard(ic, title, text, href1, label1, href2, label2) {
  return `<section class="feed-card disc-cta"><div class="pf-head">${icon(ic, 18)} ${escapeHtml(title)}</div><p>${escapeHtml(text)}</p>
    <div class="disc-acts"><a class="btn btn-primary" href="${href2}">${escapeHtml(label2)}</a><a class="btn btn-ghost" href="${href1}">${escapeHtml(label1)}</a></div></section>`;
}

// A row of people to swipe through (Facebook's "People you may know"): their picture, name, why, and one button.
function renderPeopleRow(list, title, add) {
  return `<section class="feed-card pymk-card"><div class="pf-head">${icon(add ? 'userPlus' : 'users', 18)} ${escapeHtml(title)}</div>
    <div class="pymk-row">${list.map((u) => `<div class="pymk">${add ? `<button type="button" class="pymk-x" data-pymk-hide="${escapeHtml(u.username)}" aria-label="Don’t suggest ${escapeHtml(u.displayName || u.username)}" title="Don’t suggest">${icon('x', 14)}</button>` : ''}
      <a class="pymk-main" href="user.html?u=${encodeURIComponent(u.username)}">${renderAvatar({ username: u.username, avatarUrl: u.avatarUrl }, { size: 'lg' })}
        <b>${escapeHtml(u.displayName || u.username)}</b><small>${escapeHtml(u.why || '@' + u.username)}</small></a>
      ${add ? `<button type="button" class="btn btn-primary pymk-btn" data-pymk-add="${escapeHtml(u.username)}">${icon('userPlus', 14)} Add friend</button>`
        : `<a class="btn btn-ghost pymk-btn" href="user.html?u=${encodeURIComponent(u.username)}">See their page</a>`}</div>`).join('')}</div>
    <a class="pf-all" href="search.html">${add ? 'Find more people' : 'All of People on Herae'} ${icon('chevronRight', 14)}</a></section>`;
}

// Groups and Pages you might like, as swipe cards like People you may know (founder 12-07): only ones you are not in yet,
// ranked for you by the server; join/follow in one tap, ✕ to never see it again, and the way to start one as the last card.
function renderCommunityRow(list, page) {
  const base = page ? 'pages.html' : 'groups.html';
  return `<section class="feed-card pymk-card"><div class="pf-head">${icon(page ? 'star' : 'users', 18)} ${page ? 'Pages' : 'Groups'} you might like</div>
    <div class="pymk-row">${list.map((g) => `<div class="pymk"><button type="button" class="pymk-x" data-ghide="${escapeHtml(g.slug)}" aria-label="Don’t suggest ${escapeHtml(g.name)}" title="Don’t suggest">${icon('x', 14)}</button>
      <a class="pymk-main" href="${base}?g=${encodeURIComponent(g.slug)}"><span class="gr-mark pymk-mark" data-theme="${escapeHtml(g.theme || 'rose')}">${g.logoUrl ? `<img src="${escapeHtml(g.logoUrl)}" alt="">` : escapeHtml((g.name || '?').trim().charAt(0).toUpperCase())}</span>
        <b>${escapeHtml(g.name)}</b><small>${escapeHtml(g.why || (page ? `${g.category || 'Page'} · ${g.members} follower${g.members === 1 ? '' : 's'}` : `${g.members} member${g.members === 1 ? '' : 's'}`))}</small></a>
      <button type="button" class="btn btn-primary pymk-btn" data-gjoin="${escapeHtml(g.slug)}" data-done="${page ? 'Following' : 'Joined'}">${page ? 'Follow' : 'Join'}</button></div>`).join('')}
      <a class="pymk pymk-new" href="${base}#new"><span class="pymk-mark pymk-plus">${icon('plus', 26)}</span><b>${page ? 'Create a page' : 'Start a group'}</b></a></div>
    <a class="pf-all" href="${base}">All ${page ? 'pages' : 'groups'} ${icon('chevronRight', 14)}</a></section>`;
}

// Nights for Home: your own and your friends' (and public ones), newest first, from the two night lists.
function nightsSource() {
  const seen = new Set();
  const tl = timeline([
    { kind: 'own', at: (x) => toMs(x.lastActivityAt), fetch: async (c) => { const r = await getSessionsMine(c); return { items: r.sessions, nextCursor: r.nextCursor }; } },
    { kind: 'feed', at: (x) => toMs(x.lastActivityAt), fetch: async (c) => { const r = await getFeed(c);
      return { items: groupMomentsBySession(r.moments).sort((a, b) => toMs(b.lastActivityAt) - toMs(a.lastActivityAt)), nextCursor: r.nextCursor }; } },
  ], { page: 10 });
  // each batch ranked, not just newest first (founder 12-07): yours, then reviews and moments, fading over two days
  const me = (window.getAuth && (window.getAuth() || {}).username) || '';
  const nightScore = (g) => { const ageH = Math.max(0, (Date.now() - toMs(g.lastActivityAt)) / 3.6e6);
    return (1 + ((g.participants || []).includes(me) ? 1.5 : 0) + Math.min(3, (g.reviews || []).length) + Math.min(2, (g.moments || []).length * 0.25)) * Math.pow(0.5, ageH / 48); };
  return { kind: 'night', at: (x) => toMs(x.lastActivityAt), fetch: async () => {
    const items = (await tl.next()).map((x) => x.item).filter((g) => !seen.has(g.clientSessionId) && seen.add(g.clientSessionId)).sort((a, b) => nightScore(b) - nightScore(a));
    return { items, nextCursor: tl.done ? null : 'more' };
  } };
}

// For you (founder 12-05: one feed, not tabs): the ranked posts, a night after every 3 posts, then cards that lead to
// watching and meeting (open parties, this week's top creators, films).
async function loadPosts(isFirstPage) {
  if (state.loading || state.postsDone || !feed) return;
  state.loading = true;
  sentinelEl.classList.remove('hidden'); sentinelEl.classList.add('is-loading'); sentinelEl.textContent = 'Loading more…';
  try {
    const [items, parties, top, groups, today, pymk, pages, browse, trending] = await Promise.all([
      feed.next(),
      isFirstPage ? window.apiRequest('/api/parties/featured').then((r) => r.parties || []).catch(() => []) : [],
      isFirstPage ? window.getTopCreators().then((r) => r.creators || []).catch(() => []) : [],
      isFirstPage ? window.apiRequest('/api/groups').then((r) => (r.groups || []).slice(0, 10)).catch(() => []) : [],
      isFirstPage ? loadCommunity().catch(() => null) : null,   // Today on Herae: quests, streak, what to do now (founder 12-06)
      isFirstPage ? window.apiRequest('/api/users/suggestions').then((r) => r.people || []).catch(() => []) : [],
      isFirstPage ? window.apiRequest('/api/groups?kind=page').then((r) => (r.groups || []).slice(0, 10)).catch(() => []) : [],   // real Pages (founder 12-06)
      isFirstPage ? window.apiRequest('/api/users/browse').then((r) => (r.users || []).slice(0, 10)).catch(() => []) : [],
      isFirstPage ? window.apiRequest('/api/posts/tags/trending').then((r) => (r.tags || []).slice(0, 8)).catch(() => []) : [],   // hashtags (founder 12-06)
    ]);
    if (isFirstPage) disc = { people: pymk, groups, pages, browse, shown: new Set() };
    state.postsDone = feed.done;
    const fresh = items.filter((x) => x.kind !== 'post' || !state.postIds.has(x.item.id));
    if (isFirstPage && !fresh.length) {
      contentEl.innerHTML = `<div class="empty-state post-empty"><div class="empty-title">Nothing here yet — start it</div>
        <p>Post what you watched last, a film you love, or a photo from movie night. The people you watch with see it first.</p>
        <div class="post-empty-acts"><button class="btn btn-primary" data-empty="write">Write a post</button>
        <a class="btn btn-ghost" href="social.html">Meet new people</a></div></div>`;
      contentEl.querySelector('[data-empty="write"]').addEventListener('click', () => { composer && composer.focus(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
      // nothing to read yet: people, groups and pages to discover, right here (founder 12-06: "always show somewhere")
      contentEl.insertAdjacentHTML('beforeend', ['people', 'groups', 'pages'].map(discoveryCard).join(''));
      sentinelEl.classList.add('hidden');
      return;
    }
    const html = [];
    if (today) html.push(renderTodayCard(today));
    if (trending.length) html.push(`<section class="feed-card tg-home"><div class="tg-h">${icon('zap', 15)} Trending on Herae</div><div class="tg-chips">${trending.map((t) => `<a class="tg-chip" href="tag.html?t=${encodeURIComponent(t.tag)}">#${escapeHtml(t.tag)}</a>`).join('')}</div></section>`);
    for (const x of fresh) {
      if (x.kind === 'post') { state.postIds.add(x.item.id); html.push(renderPostCard(x.item)); }
      else { registerSessionForPanel(x.item); allSessionsSeen.push(x.item); html.push(renderSessionCard(x.item)); }
      state.itemsRendered += 1;
      if (state.itemsRendered === 2 && parties.length) html.push(renderPartiesCard(parties));
      if (state.itemsRendered === 5 && top.length >= 3) html.push(renderTopCreators(top));
      // people, groups and pages to discover (founder 12-06: "always show somewhere, and users always see it"): early, after
      // the 1st, 3rd and 5th item, then one of the three every 5 items however long the feed is
      const at = { 1: 'people', 3: 'groups', 5: 'pages' }[state.itemsRendered]
        || (state.itemsRendered > 5 && state.itemsRendered % 5 === 0 ? ['people', 'groups', 'pages'][(state.itemsRendered / 5 - 2) % 3] : null);
      if (at) html.push(discoveryCard(at));
      if (state.itemsRendered % 6 === 0) { const rec = nextRecommendation(); if (rec) html.push(renderRecommendationCard(rec)); }
    }
    if (isFirstPage) contentEl.innerHTML = html.join(''); else contentEl.insertAdjacentHTML('beforeend', html.join(''));
    // a short feed: whichever of the three had no place yet comes at its end
    if (state.postsDone) contentEl.insertAdjacentHTML('beforeend', ['people', 'groups', 'pages'].filter((k) => !disc.shown.has(k)).map(discoveryCard).join(''));
    if (state.postsDone) sentinelEl.classList.remove('is-loading'), sentinelEl.innerHTML = `You’re all caught up · <a href="social.html">Meet new people</a> · <a href="user.html?u=${encodeURIComponent(auth.username)}">Your page</a>`;
  } catch (err) {
    if (isFirstPage) contentEl.innerHTML = renderErrorState(err.message);
    sentinelEl.classList.add('hidden');
  } finally {
    state.loading = false;
  }
  if (!state.postsDone && sentinelEl.getBoundingClientRect().top < window.innerHeight + 400) loadPosts(false);
}

function resetAndLoad() {
  if (state.mode === 'foryou') {
    state.postCursor = undefined; state.postsDone = false; state.postIds = new Set(); state.itemsRendered = 0; state.recIndex = 0;
    state.ownDone = true; state.feedDone = true; allSessionsSeen = [];
    feed = timeline([
      { kind: 'post', at: (p) => toMs(p.createdAt), fetch: async (c) => { const r = await getPostFeed(c); return { items: r.posts, nextCursor: r.nextCursor }; } },
      nightsSource(),
    ], { every: ['night', 3], page: 12 });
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
  sentinelEl.classList.remove('hidden'); sentinelEl.classList.add('is-loading');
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
      sentinelEl.classList.remove('is-loading'); sentinelEl.textContent = "You're all caught up";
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
