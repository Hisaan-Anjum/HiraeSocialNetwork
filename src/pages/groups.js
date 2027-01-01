// groups.js — Groups (founder 12-06: "group communities like fb, and they can schedule group watch together events").
// groups.html            → your groups, groups to join (loaded as you scroll), start a group
// groups.html?g=<slug>   → one group: the same header as a person's page, watch events, the members' posts (as you scroll)
'use strict';

import { icon } from '../lib/icons.js';
import { escapeHtml } from '../lib/util.js';
import { renderAvatar, renderAvatarLink } from '../components/avatar.js';
import { mountComposer } from '../components/composer.js';
import { renderPostCard, attachPostCardHandlers } from '../components/postCard.js';
import { attachPostActionHandlers } from '../components/postActions.js';
import { mountNudgePopup, nudgeOptions, openNudgeMenu, renderBoard } from '../components/community.js';
import { coverInner, wireCover } from '../components/cover.js';
import { cropImage } from '../components/cropDialog.js';

const { requireAuth, apiRequest, getUserProfile } = window;
// Signed out (founder 12-17: "make public groups and pages publicly accessible"): a public group or Page, and the directory, read only;
// anything that needs an account goes through sign-up (and profile) and comes back to it done — Join/Follow (in=1), a like or a
// comment on that post (post.html do=…), anything else back to this page.
const pub = !(window.getAuth && window.getAuth());
if (pub) window.heraePublic = true;
const auth = pub ? null : requireAuth();
const root = document.getElementById('groupsRoot');
const slug = (new URLSearchParams(location.search).get('g') || (/^\/g\/([a-z0-9-]{1,80})/.exec(location.pathname) || [])[1] || '').toLowerCase().slice(0, 64);   // /g/<slug>: the public address
const linkToken = (new URLSearchParams(location.search).get('t') || '').slice(0, 64);   // the group's link (unlisted/private)
// Pages (founder 12-06: "allow people to create pages too") share this page: pages.html is the same screens for a
// community of kind 'page' — always public, followed rather than joined, its managers post as it.
const KIND = /pages\.html$/.test(location.pathname) || window.heraeGroupKind === 'page' ? 'page' : 'group';
const W = KIND === 'page'
  ? { file: 'pages.html', title: 'Pages', sub: 'Pages for film clubs, cinemas, creators and fans. Follow the ones you love; their posts come to your feed.',
      start: 'Create a page', create: 'Create page', yours: 'Pages you follow', forYou: 'Pages for you', noun: 'page', join: 'Follow', joined: 'Following',
      members: 'Followers', search: 'Search pages: a film club, a cinema, a creator…', none: 'No pages yet.', write: (n) => `Post as ${n}…`, leave: 'Unfollow', remove: 'Delete page' }
  : { file: 'groups.html', title: 'Groups', sub: 'Your film people in one place: post, talk films, and watch together on a schedule.',
      start: 'Start a group', create: 'Create group', yours: 'Your groups', forYou: 'Groups for you', noun: 'group', join: 'Join group', joined: 'Joined',
      members: 'Members', search: 'Search groups: a film, a genre, a language…', none: 'No groups yet.', write: (n) => `Write something to ${n}…`, leave: 'Leave group', remove: 'Delete group' };
const CATEGORIES = ['Film club', 'Cinema', 'Creator', 'Fan page', 'Festival', 'Podcast', 'Critic', 'Community', 'Other'];
// "Save my place" (herae.app/finale, save=1) puts them in the party too; a plain link only opens it
const toParty = async (id) => { if (new URLSearchParams(location.search).get('save') === '1') await apiRequest(`/api/parties/${id}/join`, { method: 'POST', body: '{}' }).catch(() => {});   // full or over: the party's page says so
  location.href = `social.html#parties/${id}`; };
const api = (path, opts) => apiRequest(`/api/${pub ? 'public/' : ''}groups${path}${KIND === 'page' && /^(\?|$)/.test(path) ? `${path.includes('?') ? '&' : '?'}kind=page` : ''}`, opts);
// Groups v2 (founder 12-06): who can join, the themes, the roles
const VIS = { public: ['globe', 'Public', 'Anyone can see the posts, also from Google; people on Herae can join'], private: ['lock', 'Private', 'Listed in Groups; only members see inside; you approve who joins'],
  unlisted: ['link', 'Unlisted', 'Never listed or searchable; only people you invite, by username or link, can join'] };
const THEMES = [['rose', 'Rose'], ['sunset', 'Sunset'], ['ocean', 'Ocean'], ['forest', 'Forest'], ['violet', 'Violet'], ['night', 'Night'], ['gold', 'Gold', true], ['aurora', 'Aurora', true], ['neon', 'Neon', true]];
const ROLE_NAME = { owner: 'Owner', admin: 'Admin', mod: 'Moderator', member: 'Member' };
const RANK = { owner: 3, admin: 2, mod: 1, member: 0 };
const mark = (g, cls = 'gr-mark') => g.logoUrl ? `<span class="${cls} has-logo" aria-hidden="true"><img src="${escapeHtml(g.logoUrl)}" alt="" loading="lazy"></span>`
  : `<span class="${cls}" aria-hidden="true">${escapeHtml((g.name || '?').trim().charAt(0).toUpperCase())}</span>`;
function toast(message) {   // the same toast as the relationship section
  const t = document.createElement('div'); t.className = 'ms-toast'; t.setAttribute('role', 'status'); t.textContent = message;
  document.body.appendChild(t); setTimeout(() => t.classList.add('is-in'), 10);
  setTimeout(() => { t.classList.remove('is-in'); setTimeout(() => t.remove(), 300); }, 3200);
}

// Load more when the end of a list comes near (one observer per list; it disconnects when the list is done).
function lazy(sentinel, more) {
  if (!('IntersectionObserver' in window)) { more(); return; }
  let busy = false;
  const io = new IntersectionObserver(async (es) => {
    if (busy || !es.some((e) => e.isIntersecting)) return;
    busy = true;
    try { again(await more()); } catch (x) { again(false); } finally { busy = false; }
  }, { rootMargin: '600px 0px' });
  // the H turns there while there is more; watched afresh after each page, or a short one would leave it turning
  const again = (go) => { io.disconnect(); sentinel.classList.toggle('h-load', !!go); if (go) io.observe(sentinel); };
  sentinel.classList.add('h-load');
  // the first page loads straight away, wherever the list starts on the page; then more as its end comes near
  busy = true;
  more().then((go) => { busy = false; again(go); }, () => { busy = false; again(false); });
}

const when = (s) => { const d = new Date(String(s).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(s)) ? '' : 'Z')); return isNaN(d) ? null : d; };
const groupCard = (g, join) => `
  <article class="gr-card" data-slug="${escapeHtml(g.slug)}" data-theme="${escapeHtml(g.theme || 'rose')}">
    <a class="gr-card-main" href="${W.file}?g=${encodeURIComponent(g.slug)}">
      ${mark(g)}
      <span class="gr-card-text"><b>${escapeHtml(g.name)}</b>
        ${g.why ? `<span class="gr-why">${icon('sparkle', 12)} ${escapeHtml(g.why)}</span>` : ''}
        ${g.invited ? `<span class="gr-why">${icon('mail', 12)} ${escapeHtml(g.invitedBy || 'Someone')} invited you</span>` : ''}
        <small>${KIND === 'page' ? `${escapeHtml(g.category || 'Page')} · ${g.members} follower${g.members === 1 ? '' : 's'}` : `${icon((VIS[g.visibility] || VIS.public)[0], 12)} ${(VIS[g.visibility] || VIS.public)[1]} · ${g.members} member${g.members === 1 ? '' : 's'}${g.weekPosts ? ` · ${g.weekPosts} post${g.weekPosts === 1 ? '' : 's'} this week` : ''}`}</small>
        ${g.about ? `<span class="gr-card-about">${escapeHtml(g.about)}</span>` : ''}</span>
    </a>
    ${g.invited ? `<span class="gr-inv-act"><button type="button" class="btn btn-primary gr-join" data-join="${escapeHtml(g.slug)}">Join</button><button type="button" class="btn btn-ghost gr-join" data-decline="${escapeHtml(g.slug)}">Decline</button></span>` : ''}
    ${join && !g.role && !g.invited ? `<button type="button" class="gr-x" data-hide="${escapeHtml(g.slug)}" aria-label="Don’t suggest this ${W.noun}" title="Don’t suggest this">${icon('x', 15)}</button><button type="button" class="btn btn-primary gr-join" data-join="${escapeHtml(g.slug)}"${g.requested ? ' disabled' : ''}>${g.requested ? 'Requested' : g.visibility === 'private' ? 'Ask to join' : KIND === 'page' ? 'Follow' : 'Join'}</button>` : ''}
  </article>`;

// ── the list ─────────────────────────────────────────────────────────
async function renderIndex() {
  document.title = `${W.title} — Herae`;
  root.innerHTML = `
    <div class="gr-top">
      <div><div class="page-title">${W.title}</div>
        <div class="page-sub">${W.sub} <a href="${KIND === 'page' ? 'groups.html' : 'pages.html'}">${KIND === 'page' ? 'See groups' : 'See pages'}</a></div></div>
      <button type="button" class="btn btn-primary gr-new-btn">${icon('plus', 16)} ${W.start}</button>
    </div>
    <form class="gr-new" hidden>
      <label>Name<input name="name" maxlength="60" required placeholder="Horror Fridays, Ghibli lovers, Film club…"></label>
      <label>What it’s about<textarea name="about" maxlength="600" rows="2" placeholder="What you watch, how often, who it’s for"></textarea></label>
      ${KIND === 'page' ? `<label>What kind of page<select name="category">${CATEGORIES.map((c) => `<option>${c}</option>`).join('')}</select></label>` : ''}
      <fieldset class="gr-vis"${KIND === 'page' ? ' hidden' : ''}><legend>Who can join</legend>
        <label><input type="radio" name="visibility" value="public" checked> <span><b>${icon('globe', 14)} Public</b><small>Anyone can see the posts, also from Google; people on Herae can join</small></span></label>
        <label><input type="radio" name="visibility" value="private"> <span><b>${icon('lock', 14)} Private</b><small>${VIS.private[2]}</small></span></label>
        <label><input type="radio" name="visibility" value="unlisted"> <span><b>${icon('link', 14)} Unlisted</b><small>${VIS.unlisted[2]}</small></span></label>
      </fieldset>
      <div class="gr-form-row"><button type="submit" class="btn btn-primary">${W.create}</button><button type="button" class="btn btn-ghost gr-cancel">Cancel</button></div>
      <div class="gr-err" role="alert" hidden></div>
    </form>
    <label class="gr-search"><input type="search" aria-label="Search groups" placeholder="Search groups: a film, a genre, a language…" autocomplete="off" maxlength="60"></label>
    <section class="gr-sec gr-inv-sec" hidden><h2 class="gr-h">Invitations</h2><div class="gr-list gr-invs"></div></section>
    <section class="gr-sec gr-mine-sec" hidden><h2 class="gr-h">${W.yours}</h2><div class="gr-grid gr-mine"></div></section>
    <section class="gr-sec"><h2 class="gr-h gr-list-h">${W.forYou}</h2><div class="gr-list gr-more"></div><div class="gr-sentinel" aria-hidden="true"></div></section>`;
  const form = root.querySelector('.gr-new');
  root.querySelector('.gr-new-btn').onclick = () => { form.hidden = false; form.name.focus(); };
  if (location.hash === '#new') { form.hidden = false; setTimeout(() => form.name.focus(), 50); }   // from Home's "Start a group" / "Create a page"
  root.querySelector('.gr-cancel').onclick = () => { form.hidden = true; };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const err = form.querySelector('.gr-err'); err.hidden = true;
    try {
      const { group } = await apiRequest('/api/groups', { method: 'POST', body: JSON.stringify(KIND === 'page' ? { kind: 'page', name: form.name.value, about: form.about.value, category: form.category.value }
        : { name: form.name.value, about: form.about.value, visibility: form.visibility.value }) });
      location.href = `${W.file}?g=${encodeURIComponent(group.slug)}`;
    } catch (x) { err.textContent = x.message || 'Could not create the group.'; err.hidden = false; }
  };
  const more = root.querySelector('.gr-more');
  root.addEventListener('click', async (e) => {
    const hx = e.target.closest('[data-hide]');
    if (hx) { hx.closest('.gr-card').remove(); api(`/${encodeURIComponent(hx.dataset.hide)}/hide`, { method: 'POST' }).catch(() => {}); return; }
    const d = e.target.closest('[data-decline]');
    if (d) { d.disabled = true; await api(`/${encodeURIComponent(d.dataset.decline)}/invites/decline`, { method: 'POST' }).catch(() => {}); d.closest('.gr-card').remove();
      root.querySelector('.gr-inv-sec').hidden = !root.querySelector('.gr-invs').children.length; return; }
    const b = e.target.closest('[data-join]'); if (!b) return;
    b.disabled = true;
    try { const r = await api(`/${encodeURIComponent(b.dataset.join)}/join`, { method: 'POST' });
      if (r.state === 'member') location.href = `${W.file}?g=${encodeURIComponent(b.dataset.join)}`; else { b.textContent = 'Requested'; } }
    catch (x) { toast(x.message || 'Could not join.'); b.disabled = false; }
  });
  // One list, two modes: groups for you (ranked by your taste and friends), or a search; both load as you scroll.
  let q = '', cursor = 0, first = true, gen = 0, io = null;
  const load = async (my) => {
    if (cursor == null || my !== gen) return false;
    let r; try { r = await api(`?cursor=${cursor}${q ? `&q=${encodeURIComponent(q)}` : ''}`); } catch (x) { more.insertAdjacentHTML('beforeend', `<p class="h-empty">${escapeHtml(x.message || 'Could not load groups.')}</p>`); return false; }
    if (my !== gen) return false;   // a newer search started meanwhile
    if (first) {
      first = false;
      if (!q) { root.querySelector('.gr-mine-sec').hidden = !r.mine.length; root.querySelector('.gr-mine').innerHTML = r.mine.map((g) => groupCard(g, false)).join('');
        const inv = r.invites || []; root.querySelector('.gr-inv-sec').hidden = !inv.length; root.querySelector('.gr-invs').innerHTML = inv.map((g) => groupCard(g, false)).join(''); }
      if (!r.groups.length) more.innerHTML = q ? `<div class="gr-empty">${icon('search', 26)}<b>No ${W.noun} matches “${escapeHtml(q)}”</b><span>Start it: the people who love it will find it here.</span></div>`
        : `<div class="gr-empty">${icon(KIND === 'page' ? 'star' : 'users', 28)}<b>${r.mine.length ? (KIND === 'page' ? 'You follow every page there is.' : 'You’re in every group there is.') : W.none}</b><span>${KIND === 'page' ? 'Make one for your film club, cinema or fans; people who love the same films will follow it.' : 'Start one for the films you love; people who love them too will find it here.'}</span></div>`;
    }
    more.insertAdjacentHTML('beforeend', r.groups.map((g) => groupCard(g, true)).join(''));
    cursor = r.nextCursor;
    return cursor != null;
  };
  const restart = () => {
    gen += 1; cursor = 0; first = true; more.innerHTML = '';
    root.querySelector('.gr-list-h').textContent = q ? 'Results' : W.forYou;
    root.querySelector('.gr-mine-sec').hidden = !!q || !root.querySelector('.gr-mine').children.length;
    if (io) io.disconnect();
    const my = gen;
    if (!('IntersectionObserver' in window)) { load(my); return; }
    let busy = false; const end = root.querySelector('.gr-sentinel'); end.classList.add('h-load');
    const mine = io = new IntersectionObserver(async (es) => { if (busy || !es.some((e) => e.isIntersecting)) return; busy = true;
      const go = await load(my); busy = false; if (my !== gen) return;   // watched afresh after each page, or a short one would leave the H turning
      mine.disconnect(); end.classList.toggle('h-load', go); if (go) mine.observe(end); }, { rootMargin: '600px 0px' });
    mine.observe(end);
  };
  let t = null;
  root.querySelector('.gr-search input').placeholder = W.search;
  root.querySelector('.gr-search input').addEventListener('input', (e) => { clearTimeout(t); t = setTimeout(() => { const v = e.target.value.trim(); if (v !== q) { q = v; restart(); } }, 300); });
  restart();
}

// ── one group ────────────────────────────────────────────────────────
async function renderGroup() {
  let g;
  try { g = (await api(`/${encodeURIComponent(slug)}${linkToken ? `?t=${encodeURIComponent(linkToken)}` : ''}`)).group; }
  catch (x) { root.innerHTML = `<div class="gr-empty">${icon('users', 28)}<b>This ${W.noun} isn’t available.</b><span>It may be private, invitation-only, or no longer exist.</span><a class="btn btn-primary" href="${W.file}">See ${W.title.toLowerCase()}</a></div>`; return; }
  if (!/^\/g\//.test(location.pathname)) document.title = `${g.name} — Herae`;   // the public page keeps the title Google was sent
  const member = !!g.role, rank = member ? RANK[g.role] : -1, mod = rank >= 1, admin = rank >= 2;
  const straightIn = g.visibility === 'public' || g.viaLink;
  const action = member ? `${admin ? `<button type="button" class="btn btn-ghost ph-btn" data-g="edit" aria-label="Settings">${icon('settings', 16)} <span class="ph-lbl">Settings</span></button>` : ''}${mod ? `<div class="ph-more-wrap"><button type="button" class="btn btn-ghost ph-btn" data-g="nudge">${icon('bell', 16)} Nudge</button></div>` : ''}<button type="button" class="btn btn-ghost ph-btn" data-g="invite">${icon('userPlus', 16)} Invite</button>
      <div class="gr-more-wrap"><button type="button" class="btn btn-ghost ph-btn gr-joined" data-g="menu" aria-haspopup="menu">${icon('check', 16)} ${ROLE_NAME[g.role] === 'Member' ? W.joined : ROLE_NAME[g.role]}</button>
        <div class="gr-menu" role="menu" hidden>${admin ? `<button type="button" role="menuitem" data-g="edit">${KIND === 'page' ? 'Page' : 'Group'} settings</button>` : ''}
          <button type="button" role="menuitem" data-g="members">${W.members}${mod ? ' and roles' : ''}</button>
          ${mod ? '<button type="button" role="menuitem" data-g="modtools">Mod tools</button>' : `${(g.rules || []).length ? '<button type="button" role="menuitem" data-g="rules">Rules</button>' : ''}`}
          ${g.role === 'owner' ? `<button type="button" role="menuitem" data-g="delete" class="pc-danger">${W.remove}</button>` : `<button type="button" role="menuitem" data-g="leave" class="pc-danger">${W.leave}</button>`}</div></div>`
    : g.invited ? `<button type="button" class="btn btn-primary ph-btn" data-g="join">${W.join}</button><button type="button" class="btn btn-ghost ph-btn" data-g="decline">Decline</button>`
    : g.requested ? '<button type="button" class="btn btn-ghost ph-btn" disabled>Requested</button>'
      : `<button type="button" class="btn btn-primary ph-btn" data-g="join">${straightIn ? W.join : 'Ask to join'}</button>`;
  const vis = VIS[g.visibility] || VIS.public;
  root.innerHTML = `
    ${g.invited ? `<div class="gr-invited">${icon('mail', 16)} <span><b>${escapeHtml(g.invitedBy || 'Someone')}</b> invited you to ${KIND === 'page' ? 'follow this page' : 'join this group'}.</span></div>` : ''}
    <header class="ph ph-group" data-theme="${escapeHtml(g.theme || 'rose')}">
      <div class="ph-cover">${coverInner({ coverUrl: g.coverUrl, artUrl: null, editable: admin })}</div>
      <div class="ph-body">
        <div class="ph-row">
          <div class="ph-avatar gr-avatar${admin ? ' is-editable' : ''}"${admin ? ' data-g="logo" role="button" tabindex="0" aria-label="Change the group’s picture"' : ' aria-hidden="true"'}>${g.logoUrl ? `<img src="${escapeHtml(g.logoUrl)}" alt="">` : `<span>${escapeHtml(g.name.trim().charAt(0).toUpperCase())}</span>`}${admin ? `<i class="gr-logo-cam">${icon('camera', 14)}</i><input type="file" accept="image/jpeg,image/png,image/webp" hidden class="gr-logo-in">` : ''}</div>
          <div class="ph-actions">${action}</div>
        </div>
        <h1 class="ph-name">${escapeHtml(g.name)}</h1>
        <div class="ph-sub">${KIND === 'page' ? `<span>${icon('star', 13)} ${escapeHtml(g.category || 'Page')}</span>` : `<span title="${escapeHtml(vis[2])}">${icon(vis[0], 13)} ${vis[1]} group</span>`}
          <span>${g.members.toLocaleString()} ${KIND === 'page' ? 'follower' : 'member'}${g.members === 1 ? '' : 's'}</span></div>
        ${g.about ? `<p class="gr-about">${escapeHtml(g.about)}</p>` : ''}
        ${(g.faces || []).length ? `<button type="button" class="gr-faces" data-g="members" aria-label="See all ${g.members} members">${g.faces.slice(0, 8).map((f) => renderAvatar(f, { size: 'sm' })).join('')}<span>See all</span></button>` : ''}
        <div class="cd-backdrop mm-backdrop gs-backdrop" hidden><div class="mm-card gs-card" role="dialog" aria-modal="true" aria-labelledby="gsTitle">
        <div class="mm-head"><h2 id="gsTitle">${KIND === 'page' ? 'Page' : 'Group'} settings</h2><button type="button" class="icon-btn mm-x" data-g="editx" aria-label="Close">${icon('x', 18)}</button></div>
        <form class="gr-edit">
          <label>Name<input name="name" maxlength="60" value="${escapeHtml(g.name)}"></label>
          <label>What it’s about<textarea name="about" maxlength="600" rows="2">${escapeHtml(g.about || '')}</textarea></label>
          ${KIND === 'page' ? `<label>What kind of page<select name="category">${CATEGORIES.map((c) => `<option${c === g.category ? ' selected' : ''}>${c}</option>`).join('')}</select></label>` : ''}
          <fieldset class="gr-vis"${KIND === 'page' ? ' hidden' : ''}><legend>Who can join</legend>${Object.entries(VIS).map(([k, [ic, l, d]]) => `<label><input type="radio" name="visibility" value="${k}"${g.visibility === k ? ' checked' : ''}> <span><b>${icon(ic, 14)} ${l}</b><small>${d}</small></span></label>`).join('')}</fieldset>
          <fieldset class="gr-themes"><legend>Theme</legend>${THEMES.map(([k, l, tog]) => `<label class="gr-theme" data-theme="${k}" title="${l}${tog ? ' · comes with Together' : ''}"><input type="radio" name="theme" value="${k}"${(g.theme || 'rose') === k ? ' checked' : ''}><span class="gr-swatch"></span><small>${l}${tog ? ' ★' : ''}</small></label>`).join('')}</fieldset>
          <div class="gr-form-row"><button class="btn btn-primary" type="submit">Save</button><button class="btn btn-ghost" type="button" data-g="editx">Cancel</button></div>
        </form>
        <div class="gs-more">
          <button type="button" class="gs-row" data-g="logo">${icon('image', 18)}<span>Change the picture</span>${icon('chevronRight', 16)}</button>
          <button type="button" class="gs-row" data-g="members">${icon('users', 18)}<span>${W.members} and roles</span>${icon('chevronRight', 16)}</button>
          <button type="button" class="gs-row" data-g="copylink">${icon('link', 18)}<span>Copy the link</span>${icon('chevronRight', 16)}</button>
          ${g.role === 'owner' ? `<button type="button" class="gs-row pc-danger" data-g="delete">${icon('trash', 18)}<span>${W.remove}</span></button>` : ''}
        </div></div></div>
      </div>
    </header>
    <div class="gr-body">
      ${member ? `<section class="gr-panel gr-invite" hidden><h2 class="gr-h">Invite people</h2>
        <form class="gr-inv-form"><input name="u" placeholder="Their Herae username" autocomplete="off" maxlength="64" aria-label="Username"><button class="btn btn-primary" type="submit">Invite</button></form>
        <p class="gr-inv-note">${g.visibility === 'public' || mod ? 'They get it in their notifications and join with one tap.' : 'They get it in their notifications; a moderator approves them.'}</p>
        ${g.visibility === 'public' || mod ? `<div class="gr-link-row"><button type="button" class="btn btn-ghost" data-g="copylink">${icon('link', 15)} Copy the group’s link</button>${admin && g.visibility !== 'public' ? `<button type="button" class="btn btn-quiet" data-g="resetlink">New link</button>` : ''}</div>
        ${g.visibility !== 'public' ? '<p class="gr-inv-note">Anyone with this link joins straight away. Make a new one to turn the old link off.</p>' : ''}` : ''}</section>
` : ''}
      ${(g.rules || []).length || mod ? `<section class="gr-panel gr-rules"><div class="gr-h-row"><h2 class="gr-h">Rules</h2>${mod ? `<button type="button" class="btn btn-ghost gr-sched-btn" data-g="modtools">${icon('settings', 15)} Mod tools</button>` : ''}</div>
        ${(g.rules || []).length ? `<ol class="gr-rule-list">${g.rules.map((r) => `<li><b>${escapeHtml(r.title)}</b>${r.body ? `<span>${escapeHtml(r.body)}</span>` : ''}</li>`).join('')}</ol>` : `<p class="gr-inv-note">No rules yet. ${admin ? 'Add a few in Mod tools: people read them before they post.' : 'The admins can add them.'}</p>`}</section>` : ''}
      ${(g.requests || []).length ? `<section class="gr-panel gr-reqs"><h2 class="gr-h">Asking to join <span class="gr-count">${g.requests.length}</span></h2>
        ${g.requests.map((r) => `<div class="gr-req" data-user="${escapeHtml(r.username)}">${renderAvatarLink({ username: r.username }, { size: 'sm' })}<a href="user.html?u=${encodeURIComponent(r.username)}">${escapeHtml(r.username)}</a>
          <span class="gr-req-act"><button type="button" class="btn btn-primary" data-req="approve">Approve</button><button type="button" class="btn btn-ghost" data-req="reject">Decline</button></span></div>`).join('')}</section>` : ''}
      ${member || g.visibility === 'public' ? `
      <section class="gr-panel gr-peek"><div class="gr-h-row"><h2 class="gr-h">${W.members} <span class="gr-count">${g.members.toLocaleString()}</span></h2></div>
        <div class="gr-peek-list"></div>
        ${g.members > 5 ? `<button type="button" class="btn btn-ghost gr-see-all" data-g="members">See all ${g.members.toLocaleString()} ${W.members.toLowerCase()} ${icon('chevronRight', 14)}</button>` : ''}</section>
      <section class="gr-panel gr-events">
        <div class="gr-h-row"><h2 class="gr-h">Watch events</h2>${member && (KIND !== 'page' || mod) ? `<button type="button" class="btn btn-ghost gr-sched-btn" data-g="schedule">${icon('calendar', 15)} Schedule</button>` : ''}</div>
        <form class="gr-sched" hidden>
          <label>What you’ll watch<input name="film" maxlength="120" placeholder="Start typing a film or show" required autocomplete="off" aria-autocomplete="list"></label>
          <div class="gr-film-hits" role="listbox" hidden></div><div class="gr-film-where" hidden></div>
          <label>When<input name="at" type="datetime-local" required></label>
          <label>Link <small>(optional)</small><input name="url" inputmode="url" placeholder="https://… where you’ll watch it"></label>
          <label>A note <small>(optional)</small><input name="note" maxlength="200" placeholder="Snacks at the ready"></label>
          <div class="gr-form-row"><button class="btn btn-primary" type="submit">Schedule it</button><button class="btn btn-ghost" type="button" data-g="schedx">Cancel</button></div>
          <div class="gr-err" role="alert" hidden></div>
        </form>
        <div class="gr-ev-list">${eventsHtml(g.events || [], member)}</div>
      </section>
      ${member ? `<div class="gr-board"></div>${KIND !== 'page' || mod ? '<div class="gr-compose"></div>' : ''}` : ''}
      <div class="gr-feed"></div><div class="gr-sentinel" aria-hidden="true"></div>`
    : `<div class="gr-empty">${icon('lock', 28)}<b>This group is ${g.visibility === 'unlisted' ? 'invitation-only' : 'private'}</b><span>${g.requested ? 'Your request is waiting for a moderator.' : g.invited || g.viaLink ? 'Join to see its posts and watch events.' : 'Ask to join to see its posts and watch events.'}</span></div>`}
    </div>`;

  root.addEventListener('click', (e) => onGroupClick(e, g));
  const edit = root.querySelector('.gr-edit');
  if (edit) edit.onsubmit = async (e) => {
    e.preventDefault();
    try { await api(`/${encodeURIComponent(g.slug)}`, { method: 'PATCH', body: JSON.stringify(KIND === 'page' ? { name: edit.name.value, about: edit.about.value, category: edit.category.value, theme: edit.theme.value }
      : { name: edit.name.value, about: edit.about.value, visibility: edit.visibility.value, theme: edit.theme.value }) }); location.reload(); }
    catch (x) { toast(x.message || 'Could not save.'); if (x.status === 402 || /Together/.test(x.message || '')) setTimeout(() => { if (window.confirm('Upgrade to Together to use this theme?')) location.href = 'upgrade.html?from=group-theme'; }, 300); }
  };
  // live preview of a theme while choosing
  if (edit) edit.addEventListener('change', (e) => { if (e.target.name === 'theme') root.querySelector('.ph-group').dataset.theme = e.target.value; });
  const invForm = root.querySelector('.gr-inv-form');
  if (invForm) invForm.onsubmit = async (e) => {
    e.preventDefault(); const u = invForm.u.value.trim().replace(/^@/, ''); if (!u) return;
    try { const r = await api(`/${encodeURIComponent(g.slug)}/invites`, { method: 'POST', body: JSON.stringify({ username: u }) }); invForm.reset(); toast(r.state === 'member' ? `${u} is in.` : `Invited ${u}.`); }
    catch (x) { toast(x.message || 'Could not invite them.'); }
  };
  const logoIn = root.querySelector('.gr-logo-in');
  if (logoIn) logoIn.onchange = async () => {
    const f = logoIn.files && logoIn.files[0]; if (!f) return;
    // positioned in a square before it is sent (founder 12-07); any size of photo, it's made small here
    const image = await cropImage(f, { w: 400, h: 400, title: 'Position the picture' }); logoIn.value = ''; if (!image) return;
    try { await api(`/${encodeURIComponent(g.slug)}/logo`, { method: 'PUT', body: JSON.stringify({ image }) }); location.reload(); }
    catch (x) { toast(x.message || 'Could not save the picture.'); }
  };
  const sched = root.querySelector('.gr-sched');
  if (sched) {
    const local = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    const next = new Date(Date.now() + 864e5); next.setMinutes(0, 0, 0);
    sched.at.value = local(next); sched.at.min = local(new Date());
    // the film as you type, from the catalogue, then where it plays (founder 12-07: as in a chat's "Suggest a watch")
    const hits = sched.querySelector('.gr-film-hits'), where = sched.querySelector('.gr-film-where'); let ft = 0, fn = 0;
    sched.film.addEventListener('input', () => { clearTimeout(ft); where.hidden = true; const q = sched.film.value.trim(); const n = ++fn;
      if (q.length < 2) { hits.hidden = true; return; }
      ft = setTimeout(async () => { let r; try { r = await window.getRecommendations(null, q); } catch (x) { return; } if (n !== fn) return;
        const list = (r.recommendations || []).slice(0, 6); hits.hidden = !list.length; hits._list = list;
        hits.innerHTML = list.map((m, i) => `<button type="button" role="option" class="gr-film-hit" data-i="${i}">${m.posterUrl ? `<img src="${escapeHtml(window.mediaUrl(m.posterUrl))}" alt="" loading="lazy">` : `<span class="gr-film-ph">${icon('film', 14)}</span>`}
          <span><b>${escapeHtml(m.title)}</b> ${escapeHtml(String(m.releaseYear || m.release_year || ''))}</span></button>`).join(''); }, 220); });
    hits.addEventListener('click', (e) => { const b = e.target.closest('.gr-film-hit'); if (!b) return; const m = hits._list[+b.dataset.i];
      sched.film.value = m.title; hits.hidden = true;
      const links = (m.watchLinks || []).filter((l) => l && l.url && l.available !== false && /^https:\/\//.test(l.url));
      where.hidden = !links.length;
      where.innerHTML = links.length ? `<small>Where you’ll watch it</small><div>${links.map((l, i) => `<button type="button" class="gr-where" data-url="${escapeHtml(l.url)}">${escapeHtml(l.name || l.provider || 'Watch here')}</button>`).join('')}</div>` : ''; });
    where.addEventListener('click', (e) => { const b = e.target.closest('.gr-where'); if (!b) return;
      const on = !b.classList.contains('is-on'); where.querySelectorAll('.gr-where').forEach((x) => x.classList.remove('is-on')); b.classList.toggle('is-on', on); sched.url.value = on ? b.dataset.url : ''; });
    sched.onsubmit = async (e) => {
      e.preventDefault();
      const err = sched.querySelector('.gr-err'); err.hidden = true;
      try {
        const film = sched.film.value.trim();
        await api(`/${encodeURIComponent(g.slug)}/events`, { method: 'POST', body: JSON.stringify({ title: film, film_title: film, film_url: sched.url.value.trim() || null,
          description: sched.note.value.trim() || null, starts_at: new Date(sched.at.value).toISOString() }) });
        const fresh = (await api(`/${encodeURIComponent(g.slug)}`)).group;
        root.querySelector('.gr-ev-list').innerHTML = eventsHtml(fresh.events || [], true);
        sched.hidden = true; sched.reset(); sched.at.value = local(next); hits.hidden = true; where.hidden = true;
        toast('Scheduled. Everyone in the group can join it.');
      } catch (x) { err.textContent = x.message || 'Could not schedule it.'; err.hidden = false; }
    };
  }
  loadPeek(g);
  // arrived from the public page's Join / a watch party (founder 12-17: "the action is done after sign-up, and they see it"): joined at once,
  // or — already in — straight on to the party; back from joining, it says so and points at it
  { const qp = new URLSearchParams(location.search), party = /^\d{1,9}$/.test(qp.get('party') || '') ? qp.get('party') : null;
    if (qp.get('joined') === '1') { toast(`You're in ${g.name}`); const j = root.querySelector('.gr-joined'); if (j) { j.scrollIntoView({ block: 'center' }); j.classList.add('gr-flash'); }
      history.replaceState(history.state, '', `${W.file}?g=${encodeURIComponent(g.slug)}`); }
    else if (member && party) toParty(party);
    else if (qp.get('in') === '1' && !member) { const b = root.querySelector('[data-g="join"]'); if (b) b.click(); } }
  // from the bell: a moderator's queue, or the requests to join
  if (mod && location.hash === '#queue') openModTools(g, 'queue');
  if (location.hash === '#requests') root.querySelector('.gr-reqs')?.scrollIntoView({ block: 'center' });
  if (admin) wireCover(root.querySelector('.ph-group'), `/api/groups/${encodeURIComponent(g.slug)}/cover`, () => location.reload());
  const boardEl = root.querySelector('.gr-board');   // Top this week, inside the group (Herae Play)
  if (boardEl) api(`/${encodeURIComponent(g.slug)}/board`).then((b) => { const h = renderBoard(b, 'Top this week in the group'); if (h) boardEl.innerHTML = `<section class="gr-panel">${h}</section>`; }).catch(() => {});
  const feed = root.querySelector('.gr-feed');
  if (!feed) return;
  attachPostCardHandlers(feed);
  attachPostActionHandlers(feed);
  const composeEl = root.querySelector('.gr-compose');
  if (composeEl) {
    let me = null; try { me = await getUserProfile(auth.username); } catch (x) { /* initial instead of picture */ }
    mountComposer(composeEl, { me: { username: auth.username, avatarUrl: me && me.avatarUrl }, from: 'group', group: { slug: g.slug, name: g.name },
      placeholder: W.write(g.name),
      onPosted: (post) => { feed.querySelector('.gr-empty')?.remove(); feed.insertAdjacentHTML('afterbegin', renderPostCard(post)); } });
  }
  let cursor; let first = true;
  lazy(root.querySelector('.gr-sentinel'), async () => {
    if (cursor === null) return false;
    let r; try { r = await api(`/${encodeURIComponent(g.slug)}/posts${cursor ? `?cursor=${cursor}` : ''}`); } catch (x) { return false; }
    if (first && !r.posts.length) feed.innerHTML = `<div class="gr-empty">${icon('chat', 28)}<b>No posts yet</b><span>${member ? 'Say hello, or share what you’re watching.' : 'Join to be the first to post.'}</span></div>`;
    first = false;
    feed.insertAdjacentHTML('beforeend', r.posts.map(renderPostCard).join(''));
    cursor = r.nextCursor;
    return cursor != null;
  });
}

// Members (founder 12-06: "a top few list here, then a button that opens a popup, lazy loaded, paginated, searchable,
// with all the actions"). One row for both: their picture and name, their role, Message, and what you may do to them —
// give a role below yours, remove, ban, hand the group over (owner).
function memberRow(g, m) {
  const myRank = RANK[g.role] ?? -1; const me = auth.username; const r = RANK[m.role] ?? 0; const acts = [];
  if (m.username !== me && r < myRank && myRank >= 1) {
    if (myRank >= 3 && m.role !== 'admin') acts.push(['role:admin', 'Make admin']);
    if (myRank >= 2 && m.role !== 'mod') acts.push(['role:mod', 'Make moderator']);
    if (myRank >= 2 && m.role !== 'member') acts.push(['role:member', 'Make a member']);
    if (myRank >= 3) acts.push(['owner', 'Make owner']);
    acts.push(['remove', 'Remove from the group'], ['ban', 'Ban']);
  }
  return `<div class="gr-mem" data-user="${escapeHtml(m.username)}">${renderAvatarLink(m, { size: 'sm' })}
    <a class="gr-mem-name" href="user.html?u=${encodeURIComponent(m.username)}"><b>${escapeHtml(m.name || m.username)}${m.username === me ? ' (you)' : ''}</b><small>@${escapeHtml(m.username)}</small></a>
    ${m.role !== 'member' ? `<span class="gr-role gr-role-${m.role}">${ROLE_NAME[m.role]}</span>` : ''}
    ${m.username !== me ? `<button type="button" class="icon-btn gr-mem-msg" data-g="memmsg" aria-label="Message ${escapeHtml(m.username)}" title="Message">${icon('chat', 17)}</button>` : ''}
    ${acts.length ? `<span class="gr-mem-more"><button type="button" class="icon-btn" data-g="memmenu" aria-label="Manage ${escapeHtml(m.username)}">${icon('more', 18)}</button>
      <span class="gr-menu gr-mem-menu" role="menu" hidden>${acts.map(([v, l]) => `<button type="button" role="menuitem" data-g="memact" data-v="${v}"${/remove|ban/.test(v) ? ' class="pc-danger"' : ''}>${l}</button>`).join('')}</span></span>` : ''}
  </div>`;
}
async function loadPeek(g) {
  if (pub) return;   // who the members are is for signed-in people
  const el = root.querySelector('.gr-peek-list'); if (!el) return;
  try { const r = await api(`/${encodeURIComponent(g.slug)}/members?limit=5`); el.innerHTML = r.members.map((m) => memberRow(g, m)).join(''); } catch (x) { /* the count still shows */ }
}

// The row actions, wherever the row is (the page's top few, or the pop-up). `after` redraws that list.
async function onMemberClick(e, g, scope, after) {
  const t = e.target.closest('[data-g]'); if (!t) { scope.querySelectorAll('.gr-mem-menu').forEach((x) => { x.hidden = true; }); return false; }
  const act = t.dataset.g; const row = t.closest('.gr-mem'); const who = row && row.dataset.user; const enc = encodeURIComponent(g.slug);
  if (act === 'memmenu') { const m = t.parentElement.querySelector('.gr-mem-menu'); scope.querySelectorAll('.gr-mem-menu').forEach((x) => { if (x !== m) x.hidden = true; }); m.hidden = !m.hidden; return true; }
  if (act === 'memmsg') { try { await window.openChatWith(who); } catch (x) { toast(x.message || 'Could not open the chat.'); } return true; }
  if (act === 'memunban') {
    try { await api(`/${enc}/members/${encodeURIComponent(who)}/unban`, { method: 'POST' }); toast(`${who} can ask to join again.`); after(); } catch (x) { toast(x.message || 'Could not do that.'); }
    return true;
  }
  if (act !== 'memact') return false;
  const [kind, val] = t.dataset.v.split(':');
  const ask = { remove: `Remove ${who} from the group? They can ask to join again.`, ban: `Ban ${who}? They’re removed and can’t come back.`, owner: `Hand ${g.name} to ${who}? They become the owner and you an admin.` }[kind];
  if (ask && !window.confirm(ask)) return true;
  try {
    if (kind === 'role') await api(`/${enc}/roles/${encodeURIComponent(who)}`, { method: 'POST', body: JSON.stringify({ role: val }) });
    else if (kind === 'owner') await api(`/${enc}/owner/${encodeURIComponent(who)}`, { method: 'POST' });
    else await api(`/${enc}/members/${encodeURIComponent(who)}/remove`, { method: 'POST', body: JSON.stringify({ ban: kind === 'ban' }) });
    if (kind === 'owner') { location.reload(); return true; }
    toast(kind === 'role' ? `${who} is now ${ROLE_NAME[val] === 'Member' ? 'a member' : `${/^[AEIOU]/.test(ROLE_NAME[val]) ? 'an' : 'a'} ${ROLE_NAME[val].toLowerCase()}`}.` : kind === 'ban' ? `${who} is banned.` : `${who} was removed.`);
    after(); loadPeek(g);
  } catch (x) { toast(x.message || 'Could not do that.'); }
  return true;
}

// Settings as a sheet over the group (founder 12-07: a Settings button that opens settings in an overlay, as in the app)
var settingsBack = null;   // var: hoisted, never in a dead zone
function openSettings(open) {
  const bd = root.querySelector('.gs-backdrop'); if (!bd) return;
  if (open === !bd.hidden) return;   // already so
  bd.hidden = !open; document.body.classList.toggle('cd-open', open); if (window.heraeSheet) window.heraeSheet(bd.firstElementChild);
  if (open && window.heraeBackClose) settingsBack = window.heraeBackClose(() => openSettings(false));   // Back closes it (founder 12-17)
  if (!open && settingsBack) { const b = settingsBack; settingsBack = null; b(); }
  if (open) { bd.onclick = (e) => { if (e.target === bd) openSettings(false); }; document.addEventListener('keydown', settingsKey); bd.querySelector('input[name=name]').focus(); }
  else document.removeEventListener('keydown', settingsKey);
}
function settingsKey(e) { if (e.key === 'Escape') openSettings(false); }

// Everyone, in a pop-up: search as you type, more as you scroll; moderators also see who is banned.
function openMembers(g) {
  const mod = (RANK[g.role] ?? -1) >= 1; const prev = document.activeElement;
  const bd = document.createElement('div'); bd.className = 'cd-backdrop mm-backdrop';
  bd.innerHTML = `<div class="mm-card" role="dialog" aria-modal="true" aria-labelledby="mmTitle">
    <div class="mm-head"><h2 id="mmTitle">${W.members} <span class="gr-count">${g.members.toLocaleString()}</span></h2><button type="button" class="icon-btn mm-x" aria-label="Close">${icon('x', 18)}</button></div>
    ${mod ? `<div class="mm-tabs" role="tablist"><button type="button" role="tab" data-tab="members" aria-selected="true">${W.members}</button><button type="button" role="tab" data-tab="banned" aria-selected="false">Banned</button></div>` : ''}
    <label class="mm-search">${icon('search', 16)}<input type="search" placeholder="Search by name or username" aria-label="Search members" autocomplete="off" maxlength="40"></label>
    <div class="mm-list"><div class="mm-items"></div><div class="mm-sentinel" aria-hidden="true"></div></div></div>`;
  document.body.appendChild(bd); document.body.classList.add('cd-open');
  const items = bd.querySelector('.mm-items'); const list = bd.querySelector('.mm-list'); const input = bd.querySelector('input');
  let q = '', tab = 'members', cursor = 0, gen = 0, busy = false, banned = null;
  let back = null; const close = () => { io.disconnect(); bd.remove(); document.body.classList.remove('cd-open'); document.removeEventListener('keydown', onKey); if (back) back(); if (prev && prev.focus) prev.focus(); };
  if (window.heraeBackClose) back = window.heraeBackClose(close);   // Back closes it (founder 12-17)
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  const empty = (text) => { items.innerHTML = `<p class="mm-empty">${escapeHtml(text)}</p>`; };
  const load = async () => {
    if (busy || cursor == null) return; busy = true; const my = gen; bd.querySelector('.mm-sentinel').classList.add('h-load');
    try {
      if (tab === 'banned') {
        banned = banned || (await api(`/${encodeURIComponent(g.slug)}/banned`)).banned;
        const hit = banned.filter((u) => !q || u.includes(q.toLowerCase()));
        if (my !== gen) return;
        if (!hit.length) empty(q ? 'Nobody banned matches that.' : 'Nobody is banned.');
        else items.innerHTML = hit.map((u) => `<div class="gr-mem" data-user="${escapeHtml(u)}">${renderAvatarLink({ username: u }, { size: 'sm' })}
          <a class="gr-mem-name" href="user.html?u=${encodeURIComponent(u)}"><b>${escapeHtml(u)}</b><small>Banned</small></a>
          <button type="button" class="btn btn-ghost" data-g="memunban">Unban</button></div>`).join('');
        cursor = null; return;
      }
      const r = await api(`/${encodeURIComponent(g.slug)}/members?cursor=${cursor}${q ? `&q=${encodeURIComponent(q)}` : ''}`);
      if (my !== gen) return;
      if (cursor === 0 && !r.members.length) empty(q ? `Nobody here matches “${q}”.` : 'No members yet.');
      else items.insertAdjacentHTML('beforeend', r.members.map((m) => memberRow(g, m)).join(''));
      cursor = r.nextCursor;
    } catch (x) { if (my === gen) empty(x.message || 'Could not load the members.'); cursor = null; }
    finally { busy = false; }
    if (my === gen) bd.querySelector('.mm-sentinel').classList.toggle('h-load', cursor != null);
    // a short page never reaches the sentinel: keep going while it shows
    if (cursor != null && bd.isConnected) { const s = bd.querySelector('.mm-sentinel').getBoundingClientRect(); if (s.top < list.getBoundingClientRect().bottom + 200) load(); }
  };
  const restart = () => { gen += 1; cursor = 0; busy = false; items.innerHTML = ''; if (tab === 'banned') banned = null; load(); };
  const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) load(); }, { root: list, rootMargin: '300px 0px' });
  io.observe(bd.querySelector('.mm-sentinel'));
  let timer = null;
  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { const v = input.value.trim(); if (v !== q) { q = v; restart(); } }, 250); });
  bd.addEventListener('click', async (e) => {
    if (e.target === bd || e.target.closest('.mm-x')) { close(); return; }
    const tb = e.target.closest('[data-tab]');
    if (tb) { tab = tb.dataset.tab; bd.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b === tb))); restart(); return; }
    await onMemberClick(e, g, bd, restart);
  });
  restart();
  setTimeout(() => input.focus(), 50);
}

function eventsHtml(events, member) {
  if (!events.length) return `<p class="gr-ev-none">${member ? 'Nothing scheduled yet. Pick a film and a time; everyone here can join with one tap.' : 'Nothing scheduled yet.'}</p>`;
  return events.map((ev) => {
    const d = ev.startsAt && when(ev.startsAt);
    return `<a class="gr-ev" href="social.html#parties/${ev.id}">
      <span class="gr-ev-date">${d ? `<small>${d.toLocaleDateString(undefined, { month: 'short' })}</small><b>${d.getDate()}</b>` : `${icon('play', 18)}`}</span>
      <span class="gr-ev-text"><b>${escapeHtml(ev.filmTitle || ev.title)}</b>
        <small>${d ? `${d.toLocaleDateString(undefined, { weekday: 'short' })} ${d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })} · ` : ''}${ev.going} going · hosted by ${escapeHtml(ev.host)}</small></span>
      <span class="gr-ev-go">${member ? 'Open' : 'See'} ${icon('chevronRight', 14)}</span>
    </a>`;
  }).join('');
}

async function onGroupClick(e, g) {
  const t = e.target.closest('[data-g], [data-req]');
  const menu = root.querySelector('.gr-menu');
  if (!t) { if (menu && !e.target.closest('.gr-more-wrap')) menu.hidden = true; if (!e.target.closest('.gr-mem-more')) root.querySelectorAll('.gr-mem-menu').forEach((x) => { x.hidden = true; }); return; }
  const enc = encodeURIComponent(g.slug);
  if (t.dataset.req) {
    const row = t.closest('.gr-req'); t.disabled = true;
    try { await api(`/${enc}/requests/${encodeURIComponent(row.dataset.user)}/${t.dataset.req}`, { method: 'POST' }); row.remove(); }
    catch (x) { toast(x.message || 'Could not do that.'); t.disabled = false; }
    return;
  }
  const act = t.dataset.g;
  if (t.closest('.gs-more')) openSettings(false);   // picture, members, link, delete: the sheet steps aside
  if (act === 'menu') { menu.hidden = !menu.hidden; return; }
  if (act === 'nudge') {   // owners and moderators: one nudge a day to everyone in the group (founder 12-06)
    if (t.parentElement.querySelector('.nudge-menu')) { openNudgeMenu(t); return; }
    const o = await nudgeOptions({ group: g.slug }); if (o) openNudgeMenu(t, { group: g.slug }, o); else toast('Nothing to send right now.');
    return;
  }
  if (act === 'join') {
    t.disabled = true;
    try { const r = await api(`/${enc}/join`, { method: 'POST', body: JSON.stringify(linkToken ? { t: linkToken } : {}) });
      // from the public page (signed up for it): a watch party it pointed at opens next; otherwise back here, saying it's done (founder 12-17)
      const qp = new URLSearchParams(location.search), party = /^\d{1,9}$/.test(qp.get('party') || '') ? qp.get('party') : null;
      if (r.state === 'member') { if (party) await toParty(party); else location.href = `${W.file}?g=${enc}${qp.get('in') === '1' ? '&joined=1' : ''}`; } else { t.textContent = 'Requested'; toast('Asked. A moderator will let you in.'); } }
    catch (x) { toast(x.message || 'Could not join.'); t.disabled = false; }
  } else if (act === 'decline') {
    await api(`/${enc}/invites/decline`, { method: 'POST' }).catch(() => {}); location.href = W.file;
  } else if (act === 'invite') {
    const p = root.querySelector('.gr-invite'); p.hidden = !p.hidden; if (!p.hidden) { p.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); p.querySelector('input').focus(); }
  } else if (act === 'copylink' || act === 'resetlink') {
    if (act === 'resetlink' && !window.confirm('Make a new link? The old one stops working.')) return;
    try { const r = await api(`/${enc}/link${act === 'resetlink' ? '/reset' : ''}`, { method: act === 'resetlink' ? 'POST' : 'GET' });
      const url = `${location.origin}/${r.path}`;
      if (navigator.share && act === 'copylink') await navigator.share({ title: g.name, text: `Join ${g.name} on Herae`, url }).catch(() => {});
      else { await navigator.clipboard.writeText(url); toast(act === 'resetlink' ? 'New link copied. The old one no longer works.' : 'Link copied.'); } }
    catch (x) { toast(x.message || 'Could not get the link.'); }
  } else if (act === 'logo') { root.querySelector('.gr-logo-in').click(); }
  else if (act === 'members') { if (menu) menu.hidden = true; openMembers(g); }
  else if (act === 'modtools') { if (menu) menu.hidden = true; openModTools(g); }
  else if (act === 'rules') { if (menu) menu.hidden = true; root.querySelector('.gr-rules')?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  else if (['memmenu', 'memact', 'memmsg'].includes(act)) await onMemberClick(e, g, root, () => loadPeek(g));
  else if (act === 'schedule') { const f = root.querySelector('.gr-sched'); f.hidden = !f.hidden; if (!f.hidden) f.film.focus(); }
  else if (act === 'schedx') root.querySelector('.gr-sched').hidden = true;
  else if (act === 'edit') { if (menu) menu.hidden = true; openSettings(true); }
  else if (act === 'editx') openSettings(false);
  else if (act === 'leave' || act === 'delete') {
    menu.hidden = true;
    if (!window.confirm(act === 'leave' ? `${W.leave}: ${g.name}?` : `Delete ${g.name}? Nobody will be able to open it again.`)) return;
    try { await api(act === 'leave' ? `/${enc}/leave` : `/${enc}`, { method: act === 'leave' ? 'POST' : 'DELETE' }); location.href = W.file; }
    catch (x) { toast(x.message || 'Could not do that.'); }
  }
}

// a group's picture that won't load: its letter, never a broken image
root.addEventListener('error', (e) => { const i = e.target; if (i.tagName !== 'IMG') return; const m = i.closest('.gr-avatar, .gr-mark, .pc-page-mark, .pymk-mark'); if (!m) return;
  const name = (m.closest('.ph-group, .gr-card, .post-card, .pymk') || document).querySelector('.ph-name, .gr-name, b, .user-link'); const l = document.createElement('span'); l.textContent = ((name && name.textContent) || '?').trim().charAt(0).toUpperCase(); m.classList.remove('has-logo'); i.replaceWith(l); }, true);   // the same as a group without a picture
if (pub) mountPublic();
if (auth || pub) (slug ? renderGroup() : renderIndex()).catch(() => { root.innerHTML = '<p class="h-empty">Something went wrong. Reload the page.</p>'; });

function mountPublic() {
  try { sessionStorage.setItem('herae_android_pop', '1'); } catch (e) { /* private mode */ }   // someone from a search gets the group, not an app sheet
  const here = () => { const q = new URLSearchParams(location.search); ['in', 'joined', 'party', 'save'].forEach((k) => q.delete(k)); if (slug && !q.has('g')) q.set('g', slug); const s2 = q.toString(); return `${W.file}${s2 ? `?${s2}` : ''}`; };
  const join = (next) => `/signup.html?next=${encodeURIComponent(next)}`;
  document.querySelector('.s-tabs')?.remove();
  const top = document.createElement('header'); top.className = 'pub-top';
  top.innerHTML = `<a class="pub-top-brand" href="/" aria-label="Herae, home"><img src="/herae-logo.svg" alt="herae"></a>
    <span class="pub-top-r"><a class="btn btn-ghost" href="/login.html?next=${encodeURIComponent(here())}">Log in</a><a class="btn btn-primary" href="${join(here())}">Sign up free</a></span>`;
  document.body.prepend(top);
  const gate = (e) => {
    const t = e.target;
    if (t.closest('[data-vp], .vp-seek, .pc-nav, .pc-slide, .comment-toggle-btn, .comments-more, .comments-sort, .replies-more')) return;   // watching and reading stay open
    const a = t.closest('a[href]'); if (a && !a.closest('[data-g], .pymk-btn')) return;   // links work
    const ctl = t.closest('button, input, textarea, select, label, [role="button"], [data-g], [data-join]'); if (!ctl) return;
    e.preventDefault(); e.stopPropagation(); if (e.type === 'focusin') ctl.blur();
    const card = ctl.closest('.post-card'), pid = card && card.dataset.postId;
    let next = here();
    if (pid && ctl.closest('.like-btn')) next = `post.html?id=${pid}&do=like`;
    else if (pid && /comment/.test(`${ctl.className} ${(ctl.parentElement || {}).className || ''}`)) next = `post.html?id=${pid}&do=comment`;
    else if (ctl.closest('[data-g="join"]') && slug) { const q = new URLSearchParams(location.search); next = `${W.file}?g=${encodeURIComponent(slug)}&in=1${['party', 'save'].map((k) => (/^\d{1,9}$/.test(q.get(k) || '') ? `&${k}=${q.get(k)}` : '')).join('')}`; }   // the watch party they came for survives the sign-up
    else if (ctl.closest('[data-join]')) next = `${W.file}?g=${encodeURIComponent(ctl.closest('[data-join]').dataset.join)}&in=1`;
    location.href = join(next);
  };
  root.addEventListener('click', gate, true); root.addEventListener('focusin', gate, true);
  // the people here who want someone to watch with (fan.js fills it, or it stays away)
  root.insertAdjacentHTML('afterend', '<section class="hbox gr-people" data-fan-box hidden><h2 data-fan-title>Nobody to watch with?</h2><p data-fan-text>Real members looking for someone to watch with. Their names and photos open once you’ve signed up.</p><div data-fan="any" data-from="group"></div><a class="btn btn-primary" data-fan-go href="/signup.html?next=meet.html%3Ffrom%3Dgroup">Meet them</a></section>');
  const f = document.createElement('script'); f.src = '/fan.js'; document.body.appendChild(f);
}
mountNudgePopup();   // one community suggestion, at most every 2 hours (founder 12-06)

// Mod tools, like Reddit's (founder 12-12): the reports about this group's posts and comments (keep or remove), what the
// moderators did (the log), and the rules (admins write them; everyone sees them on the group's page).
const ACTION = { remove_post: 'removed a post', remove_comment: 'removed a comment', keep_post: 'kept a reported post', keep_comment: 'kept a reported comment', pin: 'pinned a post', unpin: 'unpinned a post',
  lock: 'turned off comments on a post', unlock: 'turned comments back on', ban: 'banned', unban: 'lifted the ban on', remove_member: 'removed', role: 'changed the role of', rules: 'updated the rules' };
function openModTools(g, start = 'queue') {
  const enc = encodeURIComponent(g.slug); const admin = (RANK[g.role] ?? -1) >= 2;
  const d = document.createElement('dialog'); d.className = 'pc-likes mt-dialog'; d.setAttribute('aria-label', 'Mod tools');
  d.innerHTML = `<header><b>Mod tools</b><button type="button" class="icon-btn" data-mt="x" aria-label="Close">${icon('x', 18)}</button></header>
    <div class="mm-tabs" role="tablist">${[['queue', 'Reports'], ['log', 'Mod log'], ['rules', 'Rules']].map(([k, l]) => `<button type="button" role="tab" data-mt-tab="${k}" aria-selected="${k === start}">${l}</button>`).join('')}</div><div class="mt-body"></div>`;
  const body = d.querySelector('.mt-body');
  const show = async (tab) => {
    d.querySelectorAll('[data-mt-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.mtTab === tab))); body.innerHTML = '<p class="gr-inv-note">Loading…</p>';
    try {
      if (tab === 'queue') {
        const { items } = await api(`/${enc}/queue`);
        body.innerHTML = items.length ? items.map((it) => `<div class="mt-item" data-kind="${it.kind}" data-id="${it.id}"><div class="mt-what">${it.kind === 'post' ? 'Post' : 'Comment'} by <a href="user.html?u=${encodeURIComponent(it.username || '')}">@${escapeHtml(it.username || '')}</a> · ${it.reporters} report${it.reporters === 1 ? '' : 's'}: ${escapeHtml((it.reasons || []).join(', '))}</div>
          <blockquote>${escapeHtml(it.text || '')}</blockquote><div class="mt-acts"><a class="btn btn-ghost" href="post.html?type=post&id=${it.postId}${it.kind === 'comment' ? `&comment=${it.id}` : ''}">Open</a><button type="button" class="btn btn-ghost" data-mt="keep">Keep</button><button type="button" class="btn btn-primary" data-mt="remove">Remove</button></div></div>`).join('')
          : '<p class="gr-inv-note">Nothing reported. When someone reports a post or comment here, it shows up for you to keep or remove. Herae’s team looks at every report too.</p>';
      } else if (tab === 'log') {
        const { log } = await api(`/${enc}/modlog`);
        body.innerHTML = log.length ? `<ul class="mt-log">${log.map((l) => `<li><b>@${escapeHtml(l.actor)}</b> ${escapeHtml(ACTION[l.action] || l.action)}${l.target ? ` <b>@${escapeHtml(l.target)}</b>` : ''}${l.action === 'role' && l.detail ? ` (${escapeHtml(ROLE_NAME[l.detail] || l.detail)})` : l.detail && !/^post \d+$/.test(l.detail) ? ` · ${escapeHtml(l.detail)}` : ''}<time>${new Date(l.at).toLocaleString()}</time></li>`).join('')}</ul>` : '<p class="gr-inv-note">Nothing yet. Everything the moderators do here is listed, for the other moderators to see.</p>';
      } else {
        const rules = g.rules || [];
        body.innerHTML = admin ? `<form class="mt-rules">${[...rules, { title: '', body: '' }].slice(0, 10).map((r, i) => `<fieldset><legend>Rule ${i + 1}</legend><input name="t" maxlength="100" placeholder="e.g. No spoilers without a warning" value="${escapeHtml(r.title)}"><textarea name="b" maxlength="500" rows="2" placeholder="A line about it (optional)">${escapeHtml(r.body || '')}</textarea></fieldset>`).join('')}
          <div class="gr-form-row"><button type="button" class="btn btn-ghost" data-mt="addrule"${rules.length >= 9 ? ' hidden' : ''}>Add a rule</button><button class="btn btn-primary" type="submit">Save rules</button></div></form>`
          : (rules.length ? `<ol class="gr-rule-list">${rules.map((r) => `<li><b>${escapeHtml(r.title)}</b>${r.body ? `<span>${escapeHtml(r.body)}</span>` : ''}</li>`).join('')}</ol>` : '<p class="gr-inv-note">No rules yet. Admins write them.</p>');
        const f = body.querySelector('.mt-rules');
        if (f) f.onsubmit = async (e) => { e.preventDefault(); const list = [...f.querySelectorAll('fieldset')].map((fs) => ({ title: fs.querySelector('[name=t]').value, body: fs.querySelector('[name=b]').value }));
          try { const r = await api(`/${enc}/rules`, { method: 'PUT', body: JSON.stringify({ rules: list }) }); g.rules = r.rules; toast('Rules saved.'); location.reload(); } catch (x) { toast(x.message || 'Could not save the rules.'); } };
      }
    } catch (x) { body.innerHTML = `<p class="gr-inv-note">${escapeHtml(x.message || 'Could not load that.')}</p>`; }
  };
  d.addEventListener('click', async (e) => {
    if (e.target === d) { d.close(); return; }
    const tb = e.target.closest('[data-mt-tab]'); if (tb) { show(tb.dataset.mtTab); return; }
    const b = e.target.closest('[data-mt]'); if (!b) return;
    if (b.dataset.mt === 'x') { d.close(); return; }
    if (b.dataset.mt === 'addrule') { const f = body.querySelector('.mt-rules'); const n = f.querySelectorAll('fieldset').length; if (n >= 10) return; f.querySelector('.gr-form-row').insertAdjacentHTML('beforebegin', `<fieldset><legend>Rule ${n + 1}</legend><input name="t" maxlength="100"><textarea name="b" maxlength="500" rows="2" placeholder="A line about it (optional)"></textarea></fieldset>`); if (n + 1 >= 10) b.hidden = true; return; }
    const item = b.closest('.mt-item'); if (!item) return;
    if (b.dataset.mt === 'remove' && !window.confirm(`Remove this ${item.dataset.kind}?`)) return;
    b.disabled = true;
    try { await api(`/${enc}/queue/${item.dataset.kind}/${item.dataset.id}/${b.dataset.mt}`, { method: 'POST' }); item.remove(); toast(b.dataset.mt === 'remove' ? 'Removed.' : 'Kept.'); if (!body.querySelector('.mt-item')) show('queue'); }
    catch (x) { b.disabled = false; toast(x.message || 'Could not do that.'); }
  });
  d.addEventListener('close', () => { d.remove(); if (location.hash === '#queue') history.replaceState(null, '', location.pathname + location.search); });
  document.body.append(d); d.showModal(); show(start);
}
