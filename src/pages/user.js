// user.js — user.html only. Any account's profile: a header (picture,
// username, contact status + the button that acts on it, and — on your own
// profile — the upload/replace/remove picture controls), then everything of
// theirs this viewer is allowed to see.
//
// The content below the header is NOT a second feed implementation: it's the
// exact same GET /by/:username → groupMomentsBySession → renderSessionCard
// pipeline, with the same delegated reaction/media/carousel/post-action
// handlers, that the main feed and the old contact page used. This page
// replaced contact.html rather than sitting next to it — the two would
// otherwise have been the same page with a different heading.
'use strict';

import { escapeHtml, initBackLinks } from '../lib/util.js';
import { renderEmptyState, renderErrorState, renderFeedSkeletons } from '../components/skeleton.js';
import { renderSessionCard, attachSessionShareHandlers } from '../components/sessionCard.js';
import { attachReactionHandlers } from '../components/reactions.js';
import { attachMomentCardHandlers } from '../components/momentCard.js';
import { attachMediaTileHandlers } from '../components/mediaTile.js';
import { attachCarouselHandlers } from '../components/carousel.js';
import { attachPostActionHandlers } from '../components/postActions.js';
import { groupMomentsBySession } from '../lib/feedGrouping.js';
import { renderAvatar } from '../components/avatar.js';
import { initSearch } from '../components/search.js';
import { mountAvatarControls } from '../components/avatarUpload.js';
import { registerSessionForPanel, momentViewerOpts } from '../components/momentPanel.js';
import { mountMemoriesSection } from '../memories/section.js';
import { mountPairNights } from '../components/pairNights.js';
import { mountWatchlist } from '../watchlist/panel.js';
import { fetchPersonalWatchlist, mountPersonalWatchlist } from '../watchlist/personal.js';
import { lockScroll } from '../lib/scrollLock.js';
import { mountComposer } from '../components/composer.js';
import { renderPostCard, attachPostCardHandlers } from '../components/postCard.js';
import { icon } from '../lib/icons.js';
import { timeline, toMs } from '../lib/timeline.js';
import { renderBadges, renderStrength, renderLevel, levelPill } from '../components/pageStrength.js';
import { mountNudgePopup, nudgeOptions, openNudgeMenu } from '../components/community.js';
import { coverInner, wireCover } from '../components/cover.js';
import { wireAvatarViewer } from '../components/avatarViewer.js';

const {
  requireAuth, logout, getPostsByUser, getUserProfile,
  requestContact, acceptContactRequest, removeContact, openChatWith,
  deleteAccount, clearAuth, signOutEverywhere, getUserPosts, saveWatchProfile, mediaUrl,
} = window;

const auth = requireAuth();

const contentEl = document.getElementById('content');
const sentinelEl = document.getElementById('scrollSentinel');
const headerEl = document.getElementById('profileHeader');

const target = (new URLSearchParams(window.location.search).get('u') || '').toLowerCase().trim();

const state = { cursor: undefined, done: false, loading: false, profile: null, sessionsSeen: [], tab: 'posts', filter: { show: 'all', media: 'any', withMe: false, from: '', to: '' } };

// The premium Relationship Memory section lives above the feed. One container,
// re-mounted whenever the profile (and so the relationship) changes — e.g. the
// moment you become, or stop being, a contact.
let memoriesEl = null;
function mountMemories() {
  if (!memoriesEl) {
    memoriesEl = document.createElement('div');
    memoriesEl.id = 'memoriesSection';
    contentEl.parentNode.insertBefore(memoriesEl, contentEl);
  }
  memoriesEl.innerHTML = '';
  if (state.profile) {
    mountMemoriesSection(memoriesEl, {
      profile: state.profile,
      // For an accepted contact the memories module renders the unified
      // relationship banner INTO the top header (#profileHeader), replacing the
      // default one; it triggers contact removal through this callback.
      headerEl,
      onRemoveContact: () => runContactAction('remove'),
    });
  }
  mountWatchlistColumn();
  // Binge-moat B4: every night with this person, under the Memories block (nothing on your own page or a stranger's).
  if (!nightsEl) { nightsEl = document.createElement('div'); memoriesEl.insertAdjacentElement('afterend', nightsEl); }
  if (state.profile && auth && state.profile.username !== auth.username) mountPairNights(nightsEl, { me: auth.username, other: state.profile.username }).catch(() => {});
}
let nightsEl = null;

// Below the Memories section the page becomes two columns on desktop — the
// shared Watchlist on the left, the moments feed on the right — and stacks back
// to Watchlist-then-feed on mobile (the CSS does the switch; this only builds
// the structure). #content and #scrollSentinel keep their ids and their
// element identity, so the feed's own paging code is untouched by the move.
let splitEl = null;
let watchlistEl = null;
// Founder 10-24: one watchlist section, in the shared-watchlist style. Friends get big tabs — ❤️ Together (your shared
// list) and 📌 <their> list — opening on their list when nothing is shared yet. Your own page and a public stranger's
// page show just that person's list (strangers only when their profile is public and the list has something in it).
let watchlistMount = 0;
async function mountWatchlistColumn() {
  if (!state.profile) return;
  const profile = state.profile; const mine = ++watchlistMount;
  const isFriend = !profile.isMe && profile.contact?.status === 'accepted';
  const personal = await fetchPersonalWatchlist(profile.username);
  if (mine !== watchlistMount) return;   // a newer render took over while this one was loading
  const showPersonal = personal.allowed && (profile.isMe || isFriend || personal.items.length > 0);
  const wants = isFriend || showPersonal;

  if (!wants) {
    // Nothing to show — put the feed back to full width if a previous render had split it.
    if (splitEl) {
      for (const x of [...feedHead(), contentEl]) splitEl.parentNode.insertBefore(x, splitEl);
      splitEl.parentNode.insertBefore(sentinelEl, splitEl);
      splitEl.remove();
      splitEl = null; watchlistEl = null;
    }
    return;
  }

  if (!splitEl) {
    splitEl = document.createElement('div');
    splitEl.className = 'profile-split';
    watchlistEl = document.createElement('aside');
    watchlistEl.className = 'profile-split-side';
    const feedCol = document.createElement('div');
    feedCol.className = 'profile-split-main';
    contentEl.parentNode.insertBefore(splitEl, contentEl);
    splitEl.append(watchlistEl, feedCol);
    feedCol.append(...feedHead(), contentEl, sentinelEl); // moved, not recreated (the composer and tabs travel with the feed)
    if (tabsEl) paintTabs();
  }
  watchlistEl.innerHTML = '';
  const name = profile.username;
  if (!isFriend) { mountPersonalWatchlist(watchlistEl, { username: profile.username, isMe: !!profile.isMe, name, data: personal }); focusMyList(); return; }

  let shared = 0; try { shared = ((await window.getWatchlist(profile.username)).items || []).length; } catch (e) { /* show both anyway */ }
  if (mine !== watchlistMount) return;
  const tabs = document.createElement('div'); tabs.className = 'wl-tabs'; tabs.setAttribute('role', 'tablist');
  tabs.innerHTML = `<button type="button" role="tab" data-tab="shared">Together</button><button type="button" role="tab" data-tab="personal">${escapeHtml(name)}’s list</button>`;
  const sharedPane = document.createElement('div'); sharedPane.dataset.pane = 'shared';
  const personalPane = document.createElement('div'); personalPane.dataset.pane = 'personal';
  watchlistEl.append(tabs, sharedPane, personalPane);
  mountWatchlist(sharedPane, { profile });
  mountPersonalWatchlist(personalPane, { username: profile.username, isMe: false, name, data: personal });
  const show = (which) => {
    for (const b of tabs.querySelectorAll('[role=tab]')) b.setAttribute('aria-selected', String(b.dataset.tab === which));
    sharedPane.hidden = which !== 'shared'; personalPane.hidden = which !== 'personal';
  };
  tabs.addEventListener('click', (e) => { const b = e.target.closest('[role=tab]'); if (b) show(b.dataset.tab); });
  show(location.hash === '#my-watchlist' ? 'personal' : shared > 0 || !personal.items.length ? 'shared' : 'personal');   // nothing shared yet → their list first
  focusMyList();
}

// Arrived from "Add to… → My watchlist → See it" (#my-watchlist): bring the list into view and light it up briefly.
function focusMyList() {
  if (location.hash !== '#my-watchlist') return;
  const el = watchlistEl && watchlistEl.querySelector('.wl-personal');
  if (!el) return;
  setTimeout(() => { el.scrollIntoView({ block: 'start', behavior: 'smooth' }); el.classList.add('wl-flash'); setTimeout(() => el.classList.remove('wl-flash'), 2200); }, 300);
}

if (auth) {
  document.getElementById('whoAmI').textContent = `logged in as ${auth.username}`;
  document.getElementById('logoutBtn').addEventListener('click', logout);
  initBackLinks();
  attachReactionHandlers(contentEl);
  attachMomentCardHandlers(contentEl);
  attachMediaTileHandlers(contentEl, { viewerOptsFor: momentViewerOpts });
  attachCarouselHandlers(contentEl);
  attachPostActionHandlers(contentEl);
  attachPostCardHandlers(contentEl);
  // Sharing a night from a profile. The handler is delegated and needs the
  // sessions this page rendered — without it the button was inert here, which
  // is worse than not offering it: a control that does nothing reads as the
  // feature being broken rather than absent.
  attachSessionShareHandlers(contentEl,
    (id) => state.sessionsSeen.find((x) => x.clientSessionId === id) || null);
  initSearch({ getSessions: () => state.sessionsSeen });
  init();
}

// ── Header ───────────────────────────────────────────────────────────
const CONTACT_ACTIONS = {
  none: { label: `${icon('userPlus', 17)} Add friend`, cls: 'btn-primary', action: 'request' },
  pending_outgoing: { label: 'Cancel request', cls: 'btn-ghost', action: 'cancel', note: 'Friend request sent. Waiting for them to accept.' },
  pending_incoming: { label: `${icon('check', 17)} Accept`, cls: 'btn-primary', action: 'accept', note: 'They asked to be friends with you.' },
  accepted: { label: `${icon('check', 16)} Friends`, cls: 'btn-ghost', action: 'friendsmenu' },   // founder 12-06: Remove friend lives in its menu
  self: null,
};

// The page header (founder 12-05: "make it perfect and beautiful"): a cover in the person's colours (their favourite
// film's art when they have one), the picture overlapping it, the name big, one quiet line of handle / online / joined,
// the numbers in one line, then About, badges and taste. Actions sit top-right, like every social app people know.
function renderHeader(profile) {
  headerEl.onclick = null; // drop any relationship-banner handler from a prior render
  const conf = CONTACT_ACTIONS[profile.contact.status];
  const counts = profile.counts;
  const name = profile.displayName || profile.username;
  const art = profile.taste && (profile.taste.favorites || []).find((f) => f.posterUrl);
  const joined = profile.joinedAt ? new Date(String(profile.joinedAt).replace(' ', 'T') + (/[zZ+]/.test(String(profile.joinedAt)) ? '' : 'Z')) : null;
  const stat = (n, label, title) => `<span class="ph-stat"${title ? ` title="${escapeHtml(title)}"` : ''}><b>${Number(n || 0).toLocaleString()}</b> ${label}</span>`;
  headerEl.innerHTML = `
    <header class="ph">
      <div class="ph-cover">${coverInner({ coverUrl: profile.coverUrl, artUrl: art ? mediaUrl(art.posterUrl) : null, editable: profile.isMe })}</div>
      <div class="ph-body">
        <div class="ph-row">
          <div class="ph-avatar" id="profileAvatarWrap">${renderAvatar(profile, { size: 'xl', className: 'profile-avatar' })}</div>
          <div class="ph-actions" id="profileActions">
            ${profile.isMe ? `<a class="btn btn-ghost ph-btn" href="watch-profile.html">${icon('edit', 16)} Edit profile</a>` : ''}
            ${!profile.isMe ? `<button class="btn ${profile.contact.status === 'accepted' ? 'btn-primary' : 'btn-ghost'} ph-btn" data-action="message">${icon('chat', 16)} Message</button>` : ''}
            ${conf ? `<div class="ph-more-wrap"><button class="btn ${conf.cls} ph-btn" id="contactActionBtn" data-action="${conf.action}">${conf.label}</button>
              ${conf.action === 'friendsmenu' ? `<div class="ph-menu" role="menu" hidden><button type="button" role="menuitem" data-action="remove">Remove friend</button></div>` : ''}</div>` : ''}
            ${profile.contact.status === 'pending_incoming' ? '<button class="btn btn-ghost ph-btn" id="contactDeclineBtn" data-action="decline">Decline</button>' : ''}
          </div>
        </div>
        <h1 class="ph-name">${escapeHtml(name)}${(profile.badges || []).some((b) => b.id === 'supporter') ? ` <span class="pc-supporter ph-supporter" title="Supports Herae with Together">${icon('heart', 13)}</span>` : ''}</h1>
        <div class="ph-sub">
          <span>@${escapeHtml(profile.username)}</span>
          ${levelPill(profile.level)}
          ${profile.private ? `<span>${icon('lock', 13)} Private page</span>` : `<span class="ph-presence${profile.online || profile.isMe ? ' is-online' : ''}">${profile.online || profile.isMe ? 'Online now' : 'Offline'}</span>`}
          ${joined && !isNaN(joined) ? `<span>${icon('calendar', 13)} Joined ${joined.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</span>` : ''}
        </div>
        <div class="ph-stats"${profile.private ? ' hidden' : ''}>
          ${stat(counts.nights, counts.nights === 1 ? 'night' : 'nights')}
          ${stat(counts.posts, counts.posts === 1 ? 'post' : 'posts')}
          ${stat(counts.popcorn, counts.popcorn === 1 ? 'like' : 'likes', 'Likes on their posts')}
          ${stat(counts.moments, counts.moments === 1 ? 'moment' : 'moments')}
        </div>
        ${conf?.note && profile.contact.status !== 'accepted' ? `<div class="ph-note">${escapeHtml(conf.note)}</div>` : ''}
        <div id="pageAbout"></div>
      </div>
    </header>`;

  renderAbout(profile);
  if (profile.isMe && location.hash === '#about') document.querySelector('#pageAbout [data-about="edit"]')?.click();   // from the page-strength steps
  if (profile.isMe && location.hash === '#photo') setTimeout(() => { const b = document.querySelector('#profileAvatarWrap .avatar-edit-btn'); if (b) { b.scrollIntoView({ block: 'center' }); b.click(); } }, 300);   // a picker can't open without a tap: the picture's menu does
  // Your own profile is where you manage your picture — same page a viewer
  // sees, so what you set is exactly what they get.
  if (profile.isMe) {
    mountAvatarControls(document.getElementById('profileAvatarWrap'), profile.avatarUrl, (newUrl) => {
      state.profile.avatarUrl = newUrl;
    });
  }

  // Scoped to #profileActions, NOT the whole header: the avatar controls
  // mounted just above carry their own data-action buttons ("pick",
  // "remove"), and a header-wide query would wire "remove picture" up to
  // the remove-contact handler too.
  document.getElementById('profileActions').querySelectorAll('button[data-action]').forEach((btn) => {
    btn.addEventListener('click', () => runContactAction(btn.dataset.action, btn));
  });
}

// ── About and film taste (COMMUNITY-PLAN §2) ─────────────────────────
const WHEN = { weekday_evenings: 'Weekday evenings', weekend_days: 'Weekend days', weekend_evenings: 'Weekend evenings', late_nights: 'Late nights', flexible: 'Any time' };
function renderAbout(profile) {
  const el = document.getElementById('pageAbout'); if (!el) return;
  const t = profile.taste;
  const tasteHtml = t ? `
    <div class="pg-taste">
      ${t.favorites.length ? `<div><div class="pg-label">Favourite films</div><div class="pg-favs">${t.favorites.map((f) => `
        <a class="pg-fav" ${f.id ? `href="movie.html?id=${f.id}"` : ''} title="${escapeHtml(f.title)}">${f.posterUrl ? `<img src="${escapeHtml(mediaUrl(f.posterUrl))}" alt="" loading="lazy">` : `<span class="pg-fav-ph">${icon('film', 20)}</span>`}<span>${escapeHtml(f.title)}</span></a>`).join('')}</div></div>` : ''}
      ${t.genres.length ? `<div><div class="pg-label">Loves</div><div class="pg-chips">${t.genres.map((g) => `<span class="pg-chip">${escapeHtml(g)}</span>`).join('')}</div></div>` : ''}
      ${t.creators.length ? `<div><div class="pg-label">Favourite creators</div><div class="pg-chips">${t.creators.map((g) => `<span class="pg-chip">${escapeHtml(g)}</span>`).join('')}</div></div>` : ''}
      ${t.languages.length || t.when.length ? `<div><div class="pg-label">Languages and times</div><div class="pg-chips">${t.languages.map((g) => `<span class="pg-chip">${icon('globe', 12)} ${escapeHtml(g)}</span>`).join('')}${t.when.map((w) => `<span class="pg-chip">${icon('clock', 12)} ${escapeHtml(WHEN[w] || w)}</span>`).join('')}</div></div>` : ''}
    </div>` : '';
  const badges = (profile.badges || []).filter((b) => b.id !== 'supporter' || profile.isMe);   // the heart by the name says Supporter
  if (!profile.isMe) { el.innerHTML = (profile.about ? `<div class="pg-about">${escapeHtml(profile.about)}</div>` : '') + renderBadges(badges) + tasteHtml; return; }
  // your own page: edit About in place; say plainly whether the page shows it
  el.innerHTML = `
    ${profile.about ? `<div class="pg-about">${escapeHtml(profile.about)} <button type="button" class="pg-edit-inline" data-about="edit" aria-label="Edit About">${icon('edit', 14)}</button></div>`
      : `<button type="button" class="pg-add" data-about="edit">${icon('plus', 14)} Add an About: a line about you and what you love to watch</button>`}
    ${renderLevel(profile.level, profile.nextBadges)}
    ${renderBadges(badges)}
    ${tasteHtml}
    ${renderStrength(profile)}
    ${t && !(t.genres.length || t.favorites.length) ? `<a class="pg-add" href="watch-profile.html">${icon('film', 14)} Add your favourite films and genres</a>` : ''}
    <div class="pg-taste-off">${profile.pageTaste ? `${icon('globe', 13)} Your About and film taste show on your page.` : `${icon('lock', 13)} Your About and film taste are hidden from your page.`}
      <button type="button" class="pg-taste-btn" data-about="toggle">${profile.pageTaste ? 'Hide' : 'Show on my page'}</button></div>
    <div class="pg-taste-off pg-privacy">${profile.pagePrivate ? `${icon('lock', 13)} Your page is private: only friends see your posts, nights and taste.` : `${icon('globe', 13)} Your page is public: anyone can see it, also from Google.`}
      <button type="button" class="pg-taste-btn" data-about="private">${profile.pagePrivate ? 'Make it public' : 'Make it private'}</button></div>
    <div class="pg-taste-off pg-privacy">${icon('at', 13)} <label for="mentionFrom">Who can mention you</label>
      <select id="mentionFrom" class="pg-mention-sel">${[['everyone', 'Everyone'], ['friends', 'Friends'], ['none', 'No one']].map(([k, l]) => `<option value="${k}"${(profile.mentionFrom || 'everyone') === k ? ' selected' : ''}>${l}</option>`).join('')}</select></div>`;
  const sel = el.querySelector('#mentionFrom');   // founder 12-11: tagging, with the rules other social media have
  if (sel) sel.onchange = async () => { sel.disabled = true; try { await window.apiRequest('/api/me/mentions', { method: 'PUT', body: JSON.stringify({ from: sel.value }) }); profile.mentionFrom = sel.value; } catch (err) { window.alert(err.message); } sel.disabled = false; };
  el.onclick = async (e) => {
    const b = e.target.closest('[data-about]'); if (!b) return;
    if (b.dataset.about === 'private') {   // founder 12-06: your page, public or friends only
      b.disabled = true;
      try { await window.apiRequest('/api/me/page', { method: 'PUT', body: JSON.stringify({ private: !profile.pagePrivate }) }); await loadProfile(); } catch (err) { window.alert(err.message); b.disabled = false; }
      return;
    }
    if (b.dataset.about === 'toggle') {
      b.disabled = true;
      try { await saveWatchProfile({ page_taste: !profile.pageTaste }); await loadProfile(); } catch (err) { window.alert(err.message); b.disabled = false; }
      return;
    }
    if (b.dataset.about === 'edit') {
      el.innerHTML = `<div class="pg-about-edit"><textarea maxlength="280" placeholder="A line about you and what you love to watch">${escapeHtml(profile.about || '')}</textarea>
        <div class="pg-row"><button type="button" class="btn btn-primary" data-about="save">Save</button><button type="button" class="btn btn-ghost" data-about="cancel">Cancel</button>
        <span class="pg-taste-off">${icon('globe', 13)} Shown on your page to anyone signed in to Herae</span></div></div>`;
      el.querySelector('textarea').focus();
    } else if (b.dataset.about === 'cancel') renderAbout(profile);
    else if (b.dataset.about === 'save') {
      b.disabled = true;
      try { await saveWatchProfile({ bio: el.querySelector('textarea').value, page_taste: true }); await loadProfile(); }
      catch (err) { window.alert(err.message); b.disabled = false; }
    }
  };
}

// ── Posts / Nights tabs ───────────────────────────────────────────────
let tabsEl = null, pageComposerEl = null;
const feedHead = () => [pageComposerEl, tabsEl].filter(Boolean);
function mountTabs() {
  if (!tabsEl) {
    tabsEl = document.createElement('div'); tabsEl.className = 'pg-tabs pg-tabs-phone'; tabsEl.setAttribute('role', 'tablist');
    contentEl.before(tabsEl);
    tabsEl.addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) { state.mlist = b.dataset.tab === 'list'; paintTabs(); } });
  }
  if (state.profile && state.profile.isMe && !pageComposerEl) {
    pageComposerEl = document.createElement('div');
    tabsEl.before(pageComposerEl);
    mountComposer(pageComposerEl, { me: { username: auth.username, avatarUrl: state.profile.avatarUrl }, from: 'page',
      onPosted: (post) => { contentEl.querySelector('.empty-state')?.remove(); contentEl.insertAdjacentHTML('afterbegin', renderPostCard(post)); } });
  }
  paintTabs();
}
// One timeline (founder 12-05: posts and nights blended, newest first). On a phone with a watchlist, a two-way switch
// between the timeline and the list; on a computer the list is the left column and there is no switch.
function paintTabs() {
  tabsEl.hidden = !splitEl;
  tabsEl.innerHTML = [['all', 'Posts & nights', 'sparkle'], ['list', 'Watchlist', 'bookmark']].map(([k, l, ic]) => `<button type="button" role="tab" class="pg-tab" data-tab="${k}"
    aria-selected="${(k === 'list') === !!state.mlist}">${icon(ic, 15)} ${l}</button>`).join('');
  if (splitEl) splitEl.dataset.mtab = state.mlist ? 'list' : 'feed';
}

// ── Delete account ─────────────────────────────────────────────────────
// Rendered only on your own profile, below the header. Opens a confirmation
// modal that re-authenticates (password for a local account, username for a
// Google one — see profile.authProvider) before calling DELETE /api/me.
function renderDangerZone(profile) {
  const zone = document.createElement('div');
  zone.className = 'danger-zone';
  let themePref = 'light';
  try { themePref = localStorage.getItem('herae_theme') || 'light'; } catch (e) { /* storage blocked: Light */ }
  zone.innerHTML = `
    <div class="danger-zone-inner settings-theme" style="margin-bottom:14px">
      <div>
        <h3>Appearance</h3>
        <p>Light, dark, or Auto to match your device.</p>
      </div>
      <div class="theme-seg" role="radiogroup" aria-label="Theme">
        ${[['light', 'Light'], ['dark', 'Dark'], ['auto', 'Auto']].map(([v, l]) =>
          `<button type="button" role="radio" data-theme-choice="${v}" aria-checked="${themePref === v}">${l}</button>`).join('')}
      </div>
    </div>
    <div class="danger-zone-inner" style="margin-bottom:14px">
      <div>
        <h3>Sign out everywhere</h3>
        <p>Ends your sessions on every computer and phone, including this one. Use it if you've lost a device or something looks wrong.</p>
      </div>
      <button class="btn" id="signOutAllBtn">Sign out everywhere</button>
    </div>
    <div class="danger-zone-inner">
      <div>
        <h3>Delete account</h3>
        <p>Permanently delete your Herae account, your Moments and their photos and videos, your
           reviews and comments, and your contacts. This can't be undone.
           <a href="account-deletion.html">Learn what's removed</a>.</p>
      </div>
      <button class="btn btn-danger" id="deleteAccountBtn">Delete account</button>
    </div>`;
  headerEl.appendChild(zone);
  zone.querySelector('#deleteAccountBtn').addEventListener('click', () => openDeleteModal(profile));
  zone.querySelectorAll('[data-theme-choice]').forEach((btn) => btn.addEventListener('click', () => {
    const v = btn.dataset.themeChoice;
    try { localStorage.setItem('herae_theme', v); } catch (e) { /* storage blocked: this page only */ }
    if (typeof window.heraeApplyTheme === 'function') window.heraeApplyTheme();
    else document.documentElement.dataset.theme = v === 'auto' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : v;
    zone.querySelectorAll('[data-theme-choice]').forEach((o) => o.setAttribute('aria-checked', String(o === btn)));
  }));
  zone.querySelector('#signOutAllBtn').addEventListener('click', async (e) => {
    const b = e.currentTarget;
    if (!window.confirm('Sign out on every device, including this one?')) return;
    b.disabled = true;
    try { await signOutEverywhere(); clearAuth(); window.location.href = 'index.html'; }
    catch (err) { b.disabled = false; b.textContent = 'Try again'; }
  });
}

function openDeleteModal(profile) {
  const isGoogle = profile.authProvider && profile.authProvider !== 'local';
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal-card" role="dialog" aria-modal="true" aria-label="Delete account">
      <h2>Delete your account?</h2>
      <div class="modal-warn">
        This is permanent. Your Moments (and their photos and videos), reviews, comments, and
        contacts will be deleted for good. There is no undo and no recovery period.
      </div>
      <p>${isGoogle
        ? `To confirm, type your username <strong>${escapeHtml(profile.username)}</strong> below.`
        : 'Enter your password to confirm.'}</p>
      <div class="field" style="margin-bottom:6px">
        <input type="${isGoogle ? 'text' : 'password'}" id="deleteConfirmInput"
               placeholder="${isGoogle ? 'your username' : 'your password'}"
               autocomplete="${isGoogle ? 'off' : 'current-password'}"
               autocapitalize="none" spellcheck="false">
      </div>
      <div class="error-text" id="deleteError"></div>
      <div class="modal-actions">
        <button class="btn btn-ghost" id="deleteCancel">Cancel</button>
        <button class="btn btn-danger" id="deleteConfirm">Delete forever</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  const releaseScroll = lockScroll(() => close());

  const input = overlay.querySelector('#deleteConfirmInput');
  const errEl = overlay.querySelector('#deleteError');
  const confirmBtn = overlay.querySelector('#deleteConfirm');
  input.focus();

  const close = () => { releaseScroll(); overlay.remove(); };
  overlay.querySelector('#deleteCancel').addEventListener('click', close);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  overlay.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });

  confirmBtn.addEventListener('click', async () => {
    errEl.textContent = '';
    const val = input.value;
    if (!val) { errEl.textContent = isGoogle ? 'Type your username to confirm.' : 'Enter your password.'; return; }
    confirmBtn.disabled = true;
    confirmBtn.textContent = 'Deleting…';
    try {
      await deleteAccount(isGoogle ? { confirmUsername: val } : { password: val });
      // Clear the local session and leave for the marketing home. replace()
      // so the now-dead profile page isn't left in history.
      clearAuth();
      window.location.replace('index.html');
    } catch (err) {
      errEl.textContent = err.message || 'Could not delete your account.';
      confirmBtn.disabled = false;
      confirmBtn.textContent = 'Delete forever';
    }
  });
}

// Every branch ends by re-reading the profile rather than patching the
// button locally — the server owns the relationship state (and the other
// side may have changed it since this page loaded), and it's one small
// request on an explicit user action, not a render-loop cost.
async function runContactAction(action, btn) {
  // `btn` is optional — the default header passes its button (to disable it),
  // but the relationship banner's "Remove contact" calls this without one.
  if (btn) btn.disabled = true;
  if (action === 'friendsmenu') {   // the quiet "Friends" button opens its little menu (Remove friend)
    const m = btn && btn.parentElement.querySelector('.ph-menu'); if (btn) btn.disabled = false;
    if (m) { m.hidden = !m.hidden; if (!m.hidden) setTimeout(() => document.addEventListener('click', function off(e) { if (!m.contains(e.target)) { m.hidden = true; document.removeEventListener('click', off); } }), 0); }
    return;
  }
  if (action === 'message') {   // founder 11-02: straight into your chat with them
    try { await openChatWith(target); } catch (err) { alert(err.message); if (btn) btn.disabled = false; }
    return;
  }
  try {
    if (action === 'request') await requestContact(target);
    else if (action === 'accept') await acceptContactRequest(state.profile.contact.id);
    else if (action === 'cancel' || action === 'decline') await removeContact(state.profile.contact.id);
    else if (action === 'remove') {
      if (!confirm(`Remove ${target} from your contacts?`)) { if (btn) btn.disabled = false; return; }
      await removeContact(state.profile.contact.id);
    }
    await loadProfile();
    // What's visible to you can change the moment you become (or stop
    // being) a contact — 'contacts'-privacy posts appear/disappear — so the
    // content below the header is reloaded, not left stale.
    resetFeed();
  } catch (err) {
    alert(err.message);
    if (btn) btn.disabled = false;
  }
}

async function loadProfile() {
  const profile = await getUserProfile(target);
  state.profile = profile;
  document.title = `${profile.username} — Herae Memories`;
  document.getElementById('brandSub').textContent = `${profile.username}'s profile`;
  renderHeader(profile);
  mountMemories();
  mountTabs();
  if (profile.isMe) wireCover(headerEl, '/api/me/cover', () => loadProfile());
  if (!profile.isMe) mountNudgeButton(profile);
  else mountNudgePopup();
}

// Nudge (founder 12-06): a friend, match or group-mate can be nudged into something — write about their night, my
// latest post, one of my groups. Only shown when there is something to send.
async function mountNudgeButton(profile) {
  const opts = await nudgeOptions({ to: profile.username }); const acts = document.getElementById('profileActions');
  if (!opts || !acts || state.profile !== profile) return;
  const w = document.createElement('div'); w.className = 'ph-more-wrap';
  w.innerHTML = `<button type="button" class="btn btn-ghost ph-btn" data-nudge>${icon('bell', 16)} Nudge</button>`;
  acts.appendChild(w);
  w.firstElementChild.addEventListener('click', (e) => { e.stopPropagation(); openNudgeMenu(e.currentTarget, { to: profile.username }, opts); });
}

// ── Their content (the shared feed pipeline) ─────────────────────────
async function init() {
  // Account settings live on their own page (founder 11-02), not on your Herae page: ?settings=1, always your own account.
  if (new URLSearchParams(window.location.search).get('settings') === '1') {
    document.title = 'Account settings — Herae';
    document.getElementById('brandSub').textContent = 'Account settings';
    contentEl.innerHTML = ''; sentinelEl.classList.add('hidden');
    headerEl.innerHTML = '<h1 class="profile-name">Account settings</h1>';
    try { renderDangerZone(await getUserProfile(auth.username)); }
    catch (err) { headerEl.insertAdjacentHTML('beforeend', renderErrorState(escapeHtml(err.message))); }
    return;
  }
  if (!target) {
    headerEl.innerHTML = '';
    contentEl.innerHTML = renderEmptyState('info', 'No profile specified.');
    sentinelEl.classList.add('hidden');
    return;
  }

  try {
    await loadProfile();
  } catch (err) {
    headerEl.innerHTML = '';
    contentEl.innerHTML = renderErrorState(escapeHtml(err.message));
    sentinelEl.classList.add('hidden');
    return;
  }
  wireAvatarViewer(headerEl);
  // a private page (founder 12-06): the header and the ways in, nothing else
  if (state.profile && state.profile.private) {
    const nm = escapeHtml(state.profile.displayName || state.profile.username);
    contentEl.innerHTML = `<div class="pg-private">${icon('lock', 28)}<b>${nm}’s page is private</b><span>${state.profile.contact && state.profile.contact.status === 'pending_outgoing'
      ? `You asked to be friends. Once ${nm} says yes, you’ll see their posts and nights here.` : `Only ${nm}’s friends see their posts and nights. Add them as a friend, or send a message.`}</span></div>`;
    sentinelEl.classList.add('hidden');
    return;
  }

  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting && !state.done) loadMore(false);
    }, { rootMargin: '400px 0px' });
    io.observe(sentinelEl);
  } else {
    // Very old browser with no IntersectionObserver — a manual button beats
    // a feed that silently never loads page 2 (mirrors memories.js).
    sentinelEl.textContent = '';
    const btn = document.createElement('button');
    btn.className = 'btn btn-ghost';
    btn.textContent = 'Load more';
    btn.addEventListener('click', () => loadMore(false));
    sentinelEl.appendChild(btn);
  }

  resetFeed();
}

let feed = null;
// ── A profile's filter (founder 12-15): posts or moments, videos or photos, nights with me, a date range ──
const FILTER_ICON = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4"/></svg>';
const filterQs = (kind) => { const f = state.filter, q = new URLSearchParams();
  if (f.media !== 'any') q.set('media', f.media); if (f.from) q.set('from', f.from); if (f.to) q.set('to', f.to); if (kind === 'night' && f.withMe) q.set('with', 'me');
  return q.toString(); };
const fmtDay = (d) => new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
function filterChips() { const f = state.filter, out = [];
  if (f.withMe) out.push(['withMe', `Nights with you`]); else if (f.show !== 'all') out.push(['show', f.show === 'posts' ? 'Posts' : 'Moments']);
  if (f.media !== 'any') out.push(['media', f.media === 'video' ? 'Videos' : 'Photos']);
  if (f.from || f.to) out.push(['dates', f.from && f.to ? `${fmtDay(f.from)} – ${fmtDay(f.to)}` : f.from ? `Since ${fmtDay(f.from)}` : `Until ${fmtDay(f.to)}`]);
  return out; }
function paintFilterBar() {
  let bar = document.getElementById('pfBar');
  if (!bar) { bar = document.createElement('div'); bar.id = 'pfBar'; bar.className = 'pf-bar'; contentEl.before(bar);
    bar.addEventListener('click', (e) => { const x = e.target.closest('[data-clear]'); if (x) { const k = x.dataset.clear;
        if (k === 'all') state.filter = { show: 'all', media: 'any', withMe: false, from: '', to: '' };
        else if (k === 'withMe') state.filter.withMe = false; else if (k === 'show') state.filter.show = 'all'; else if (k === 'media') state.filter.media = 'any'; else { state.filter.from = ''; state.filter.to = ''; }
        paintFilterBar(); resetFeed(); return; }
      if (e.target.closest('.pf-btn')) openFilterSheet(); }); }
  const chips = filterChips();
  bar.innerHTML = `<div class="pf-chips">${chips.length ? '' : '<span class="pf-title">Posts and nights</span>'}${chips.map(([k, l]) => `<button type="button" class="pf-chip" data-clear="${k}" aria-label="Remove ${escapeHtml(l)}">${escapeHtml(l)} <span aria-hidden="true">×</span></button>`).join('')}${chips.length > 1 ? '<button type="button" class="pf-clear" data-clear="all">Clear</button>' : ''}</div>
    <button type="button" class="pf-btn${chips.length ? ' is-on' : ''}" aria-label="Filter what you see">${FILTER_ICON}${chips.length ? '<i class="pf-dot"></i>' : ''}</button>`;
}
function openFilterSheet() {
  const f = { ...state.filter }; const other = state.profile && !state.profile.isMe;
  const wrap = document.createElement('div'); wrap.className = 'pf-wrap';
  const seg = (name, opts) => `<div class="pf-seg" role="radiogroup" data-name="${name}">${opts.map(([v, l]) => `<button type="button" role="radio" data-v="${v}">${l}</button>`).join('')}</div>`;
  wrap.innerHTML = `<div class="pf-sheet" role="dialog" aria-label="Filter"><div class="pf-grab" aria-hidden="true"></div>
    <div class="pf-head"><b>Filter</b><button type="button" class="pf-x" aria-label="Close">${icon('x', 20)}</button></div>
    <div class="pf-body">
      <p class="pf-l">Show</p>${seg('show', [['all', 'Everything'], ['posts', 'Posts'], ['moments', 'Moments']])}
      <p class="pf-l">Type</p>${seg('media', [['any', 'Any'], ['video', 'Videos'], ['photo', 'Photos']])}
      ${other ? `<label class="pf-sw"><span><b>Your moments together</b><small>Only nights you watched with ${escapeHtml(state.profile.displayName || target)}</small></span><input type="checkbox" class="pf-with"><i aria-hidden="true"></i></label>` : ''}
      <p class="pf-l">When</p><div class="pf-quick"><button type="button" data-q="7">This week</button><button type="button" data-q="30">This month</button><button type="button" data-q="365">This year</button></div>
      <div class="pf-dates"><label>From<input type="date" class="pf-from"></label><label>To<input type="date" class="pf-to"></label></div>
    </div>
    <div class="pf-foot"><button type="button" class="btn btn-ghost pf-reset">Reset</button><button type="button" class="btn btn-primary pf-go">Show results</button></div></div>`;
  document.body.appendChild(wrap);
  const $ = (q) => wrap.querySelector(q);
  const paint = () => { wrap.querySelectorAll('.pf-seg').forEach((g) => g.querySelectorAll('button').forEach((b) => { const on = f[g.dataset.name] === b.dataset.v; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); }));
    if ($('.pf-with')) $('.pf-with').checked = f.withMe; $('.pf-from').value = f.from; $('.pf-to').value = f.to;
    wrap.querySelector('[data-name="show"]').classList.toggle('is-off', f.withMe); };
  const close = () => { wrap.classList.remove('is-in'); setTimeout(() => wrap.remove(), 220); };
  const iso = (d) => d.toISOString().slice(0, 10);
  wrap.addEventListener('click', (e) => {
    if (e.target === wrap || e.target.closest('.pf-x')) { close(); return; }
    const b = e.target.closest('.pf-seg button'); if (b) { f[b.closest('.pf-seg').dataset.name] = b.dataset.v; if (b.closest('[data-name="show"]')) f.withMe = false; paint(); return; }
    const q = e.target.closest('[data-q]'); if (q) { f.from = iso(new Date(Date.now() - (Number(q.dataset.q) - 1) * 864e5)); f.to = ''; paint(); return; }
    if (e.target.closest('.pf-reset')) { Object.assign(f, { show: 'all', media: 'any', withMe: false, from: '', to: '' }); paint(); return; }
    if (e.target.closest('.pf-go')) { if (f.from && f.to && f.from > f.to) [f.from, f.to] = [f.to, f.from]; state.filter = f; close(); paintFilterBar(); resetFeed(); }
  });
  wrap.addEventListener('change', (e) => { if (e.target.classList.contains('pf-with')) { f.withMe = e.target.checked; if (f.withMe) f.show = 'moments'; paint(); }
    if (e.target.classList.contains('pf-from')) f.from = e.target.value; if (e.target.classList.contains('pf-to')) f.to = e.target.value; });
  paint(); requestAnimationFrame(() => wrap.classList.add('is-in'));
}

function resetFeed() {
  paintFilterBar();
  state.done = false;
  state.loading = false;
  state.sessionsSeen = [];
  state.recapDone = false;
  const seenSessions = new Set(); const box = { pins: [] };   // their pinned posts, above the timeline (founder 12-16)
  feed = timeline([
    ...(state.filter.show === 'moments' || state.filter.withMe ? [] : [{ kind: 'post', at: (p) => toMs(p.createdAt), fetch: async (c) => { const r = await getUserPosts(target, c, [filterQs('post'), 'pins=1'].filter(Boolean).join('&')); if (r.pinned) box.pins = r.pinned; return { items: r.posts, nextCursor: r.nextCursor }; } }]),
    ...(state.filter.show === 'posts' ? [] : [{ kind: 'night', at: (g) => toMs(g.lastActivityAt), fetch: async (c) => {
      const r = await getPostsByUser(target, c, filterQs('night'));
      // one card per night; a night split across two pages shows once
      const items = groupMomentsBySession(r.moments).filter((g) => !seenSessions.has(g.clientSessionId));
      items.forEach((g) => seenSessions.add(g.clientSessionId));
      return { items: items.sort((a, b) => toMs(b.lastActivityAt) - toMs(a.lastActivityAt)), nextCursor: r.nextCursor };
    } }]),
  ]);
  feed.box = box;
  contentEl.innerHTML = renderFeedSkeletons(2);
  sentinelEl.classList.remove('hidden');
  loadMore(true);
}

async function loadMore(isFirstPage = false) {
  if (state.loading || state.done || !feed) return;
  state.loading = true;
  sentinelEl.classList.remove('hidden');
  if (!sentinelEl.querySelector('button')) sentinelEl.textContent = 'Loading more…';
  const mine = feed;   // a load for a timeline that has since been replaced (a filter changed meanwhile) is dropped
  try {
    const items = await mine.next();
    if (mine !== feed) return;
    state.done = feed.done;
    const pins = isFirstPage && mine.box ? mine.box.pins : [];
    if (isFirstPage && !items.length && !pins.length) {
      const isMe = state.profile?.isMe;
      if (filterChips().length) { contentEl.innerHTML = renderEmptyState('search', 'Nothing matches these filters.'); sentinelEl.classList.add('hidden'); return; }
      contentEl.innerHTML = renderEmptyState('edit', isMe
        ? 'Nothing here yet. Write your first post above, or watch a film together: your nights show up here too.'
        : `${escapeHtml(state.profile?.displayName || target)} hasn't shared anything you can see yet.`);
      sentinelEl.classList.add('hidden');
      return;
    }
    const nights = items.filter((x) => x.kind === 'night').map((x) => x.item);
    state.sessionsSeen = state.sessionsSeen.concat(nights);
    nights.forEach(registerSessionForPanel);
    const html = pins.map((p) => renderPostCard(p)).join('') + items.map((x) => (x.kind === 'post' ? renderPostCard(x.item) : renderSessionCard(x.item))).join('');
    if (isFirstPage) contentEl.innerHTML = html;
    else contentEl.insertAdjacentHTML('beforeend', html);
    if (state.done) sentinelEl.textContent = "That's everything";
    else if (!sentinelEl.querySelector('button')) sentinelEl.textContent = 'Loading more…';
  } catch (err) {
    if (isFirstPage) contentEl.innerHTML = renderErrorState(escapeHtml(err.message));
    sentinelEl.classList.add('hidden');
  } finally {
    if (mine === feed) state.loading = false;
  }
  // a short page never reaches the sentinel: keep going while it is on screen
  if (!state.done && sentinelEl.getBoundingClientRect().top < window.innerHeight + 400) loadMore(false);
}
