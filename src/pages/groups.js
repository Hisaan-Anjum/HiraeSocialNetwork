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

const { requireAuth, apiRequest, getUserProfile } = window;
const auth = requireAuth();
const root = document.getElementById('groupsRoot');
const slug = (new URLSearchParams(location.search).get('g') || '').toLowerCase().slice(0, 64);
const api = (path, opts) => apiRequest(`/api/groups${path}`, opts);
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
    try { if (!(await more())) io.disconnect(); } finally { busy = false; }
  }, { rootMargin: '600px 0px' });
  io.observe(sentinel);
}

const when = (s) => { const d = new Date(String(s).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(s)) ? '' : 'Z')); return isNaN(d) ? null : d; };
const groupCard = (g, join) => `
  <article class="gr-card" data-slug="${escapeHtml(g.slug)}">
    <a class="gr-card-main" href="groups.html?g=${encodeURIComponent(g.slug)}">
      <span class="gr-mark" aria-hidden="true">${escapeHtml((g.name || '?').trim().charAt(0).toUpperCase())}</span>
      <span class="gr-card-text"><b>${escapeHtml(g.name)}</b>
        ${g.why ? `<span class="gr-why">${icon('sparkle', 12)} ${escapeHtml(g.why)}</span>` : ''}
        <small>${icon(g.visibility === 'private' ? 'lock' : 'globe', 12)} ${g.visibility === 'private' ? 'Private' : 'Public'} · ${g.members} member${g.members === 1 ? '' : 's'}${g.weekPosts ? ` · ${g.weekPosts} post${g.weekPosts === 1 ? '' : 's'} this week` : ''}</small>
        ${g.about ? `<span class="gr-card-about">${escapeHtml(g.about)}</span>` : ''}</span>
    </a>
    ${join && !g.role ? `<button type="button" class="btn btn-primary gr-join" data-join="${escapeHtml(g.slug)}"${g.requested ? ' disabled' : ''}>${g.requested ? 'Requested' : g.visibility === 'private' ? 'Ask to join' : 'Join'}</button>` : ''}
  </article>`;

// ── the list ─────────────────────────────────────────────────────────
async function renderIndex() {
  document.title = 'Groups — Herae';
  root.innerHTML = `
    <div class="gr-top">
      <div><div class="page-title">Groups</div>
        <div class="page-sub">Your film people in one place: post, talk films, and watch together on a schedule.</div></div>
      <button type="button" class="btn btn-primary gr-new-btn">${icon('plus', 16)} Start a group</button>
    </div>
    <form class="gr-new" hidden>
      <label>Name<input name="name" maxlength="60" required placeholder="Horror Fridays, Ghibli lovers, Film club…"></label>
      <label>What it’s about<textarea name="about" maxlength="600" rows="2" placeholder="What you watch, how often, who it’s for"></textarea></label>
      <fieldset class="gr-vis"><legend>Who can join</legend>
        <label><input type="radio" name="visibility" value="public" checked> <span><b>${icon('globe', 14)} Public</b><small>Anyone on Herae can see the posts and join</small></span></label>
        <label><input type="radio" name="visibility" value="private"> <span><b>${icon('lock', 14)} Private</b><small>Only members see inside; you approve who joins</small></span></label>
      </fieldset>
      <div class="gr-form-row"><button type="submit" class="btn btn-primary">Create group</button><button type="button" class="btn btn-ghost gr-cancel">Cancel</button></div>
      <div class="gr-err" role="alert" hidden></div>
    </form>
    <label class="gr-search"><input type="search" aria-label="Search groups" placeholder="Search groups: a film, a genre, a language…" autocomplete="off" maxlength="60"></label>
    <section class="gr-sec gr-mine-sec" hidden><h2 class="gr-h">Your groups</h2><div class="gr-grid gr-mine"></div></section>
    <section class="gr-sec"><h2 class="gr-h gr-list-h">Groups for you</h2><div class="gr-list gr-more"></div><div class="gr-sentinel" aria-hidden="true"></div></section>`;
  const form = root.querySelector('.gr-new');
  root.querySelector('.gr-new-btn').onclick = () => { form.hidden = false; form.name.focus(); };
  root.querySelector('.gr-cancel').onclick = () => { form.hidden = true; };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const err = form.querySelector('.gr-err'); err.hidden = true;
    try {
      const { group } = await api('', { method: 'POST', body: JSON.stringify({ name: form.name.value, about: form.about.value, visibility: form.visibility.value }) });
      location.href = `groups.html?g=${encodeURIComponent(group.slug)}`;
    } catch (x) { err.textContent = x.message || 'Could not create the group.'; err.hidden = false; }
  };
  const more = root.querySelector('.gr-more');
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-join]'); if (!b) return;
    b.disabled = true;
    try { const r = await api(`/${encodeURIComponent(b.dataset.join)}/join`, { method: 'POST' });
      if (r.state === 'member') location.href = `groups.html?g=${encodeURIComponent(b.dataset.join)}`; else { b.textContent = 'Requested'; } }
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
      if (!q) { root.querySelector('.gr-mine-sec').hidden = !r.mine.length; root.querySelector('.gr-mine').innerHTML = r.mine.map((g) => groupCard(g, false)).join(''); }
      if (!r.groups.length) more.innerHTML = q ? `<div class="gr-empty">${icon('search', 26)}<b>No group matches “${escapeHtml(q)}”</b><span>Start it: the people who love it will find it here.</span></div>`
        : `<div class="gr-empty">${icon('users', 28)}<b>${r.mine.length ? 'You’re in every group there is.' : 'No groups yet.'}</b><span>Start one for the films you love; people who love them too will find it here.</span></div>`;
    }
    more.insertAdjacentHTML('beforeend', r.groups.map((g) => groupCard(g, true)).join(''));
    cursor = r.nextCursor;
    return cursor != null;
  };
  const restart = () => {
    gen += 1; cursor = 0; first = true; more.innerHTML = '';
    root.querySelector('.gr-list-h').textContent = q ? 'Results' : 'Groups for you';
    root.querySelector('.gr-mine-sec').hidden = !!q || !root.querySelector('.gr-mine').children.length;
    if (io) io.disconnect();
    const my = gen;
    if (!('IntersectionObserver' in window)) { load(my); return; }
    let busy = false;
    io = new IntersectionObserver(async (es) => { if (busy || !es.some((e) => e.isIntersecting)) return; busy = true;
      try { if (!(await load(my))) io.disconnect(); } finally { busy = false; } }, { rootMargin: '600px 0px' });
    io.observe(root.querySelector('.gr-sentinel'));
  };
  let t = null;
  root.querySelector('.gr-search input').addEventListener('input', (e) => { clearTimeout(t); t = setTimeout(() => { const v = e.target.value.trim(); if (v !== q) { q = v; restart(); } }, 300); });
  restart();
}

// ── one group ────────────────────────────────────────────────────────
async function renderGroup() {
  let g;
  try { g = (await api(`/${encodeURIComponent(slug)}`)).group; }
  catch (x) { root.innerHTML = `<div class="gr-empty">${icon('users', 28)}<b>This group isn’t available.</b><span>It may be private or no longer exist.</span><a class="btn btn-primary" href="groups.html">See groups</a></div>`; return; }
  document.title = `${g.name} — Herae`;
  const member = !!g.role, mod = g.role === 'owner' || g.role === 'mod';
  const action = member ? `<button type="button" class="btn btn-ghost ph-btn" data-g="invite">${icon('share', 16)} Invite</button>
      <div class="gr-more-wrap"><button type="button" class="btn btn-ghost ph-btn gr-joined" data-g="menu" aria-haspopup="menu">${icon('check', 16)} Joined</button>
        <div class="gr-menu" role="menu" hidden>${mod ? '<button type="button" role="menuitem" data-g="edit">Edit group</button>' : ''}
          ${g.role === 'owner' ? '<button type="button" role="menuitem" data-g="delete" class="pc-danger">Delete group</button>' : '<button type="button" role="menuitem" data-g="leave" class="pc-danger">Leave group</button>'}</div></div>`
    : g.requested ? '<button type="button" class="btn btn-ghost ph-btn" disabled>Requested</button>'
      : `<button type="button" class="btn btn-primary ph-btn" data-g="join">${g.visibility === 'private' ? 'Ask to join' : 'Join group'}</button>`;
  root.innerHTML = `
    <header class="ph ph-group">
      <div class="ph-cover"></div>
      <div class="ph-body">
        <div class="ph-row">
          <div class="ph-avatar gr-avatar" aria-hidden="true"><span>${escapeHtml(g.name.trim().charAt(0).toUpperCase())}</span></div>
          <div class="ph-actions">${action}</div>
        </div>
        <h1 class="ph-name">${escapeHtml(g.name)}</h1>
        <div class="ph-sub"><span>${icon(g.visibility === 'private' ? 'lock' : 'globe', 13)} ${g.visibility === 'private' ? 'Private group' : 'Public group'}</span>
          <span>${g.members.toLocaleString()} member${g.members === 1 ? '' : 's'}</span></div>
        ${g.about ? `<p class="gr-about">${escapeHtml(g.about)}</p>` : ''}
        ${(g.faces || []).length ? `<div class="gr-faces">${g.faces.map((f) => renderAvatarLink(f, { size: 'sm' })).join('')}</div>` : ''}
        <form class="gr-edit" hidden>
          <label>Name<input name="name" maxlength="60" value="${escapeHtml(g.name)}"></label>
          <label>What it’s about<textarea name="about" maxlength="600" rows="2">${escapeHtml(g.about || '')}</textarea></label>
          <label class="gr-inline"><input type="checkbox" name="priv" ${g.visibility === 'private' ? 'checked' : ''}> Private: only members see inside, you approve who joins</label>
          <div class="gr-form-row"><button class="btn btn-primary" type="submit">Save</button><button class="btn btn-ghost" type="button" data-g="editx">Cancel</button></div>
        </form>
      </div>
    </header>
    <div class="gr-body">
      ${(g.requests || []).length ? `<section class="gr-panel gr-reqs"><h2 class="gr-h">Asking to join <span class="gr-count">${g.requests.length}</span></h2>
        ${g.requests.map((r) => `<div class="gr-req" data-user="${escapeHtml(r.username)}">${renderAvatarLink({ username: r.username }, { size: 'sm' })}<a href="user.html?u=${encodeURIComponent(r.username)}">${escapeHtml(r.username)}</a>
          <span class="gr-req-act"><button type="button" class="btn btn-primary" data-req="approve">Approve</button><button type="button" class="btn btn-ghost" data-req="reject">Decline</button></span></div>`).join('')}</section>` : ''}
      ${member || g.visibility === 'public' ? `
      <section class="gr-panel gr-events">
        <div class="gr-h-row"><h2 class="gr-h">Watch events</h2>${member ? `<button type="button" class="btn btn-ghost gr-sched-btn" data-g="schedule">${icon('calendar', 15)} Schedule</button>` : ''}</div>
        <form class="gr-sched" hidden>
          <label>What you’ll watch<input name="film" maxlength="120" placeholder="A film or show" required></label>
          <label>When<input name="at" type="datetime-local" required></label>
          <label>Link <small>(optional)</small><input name="url" inputmode="url" placeholder="https://… where you’ll watch it"></label>
          <label>A note <small>(optional)</small><input name="note" maxlength="200" placeholder="Snacks at the ready"></label>
          <div class="gr-form-row"><button class="btn btn-primary" type="submit">Schedule it</button><button class="btn btn-ghost" type="button" data-g="schedx">Cancel</button></div>
          <div class="gr-err" role="alert" hidden></div>
        </form>
        <div class="gr-ev-list">${eventsHtml(g.events || [], member)}</div>
      </section>
      ${member ? '<div class="gr-compose"></div>' : ''}
      <div class="gr-feed"></div><div class="gr-sentinel" aria-hidden="true"></div>`
    : `<div class="gr-empty">${icon('lock', 28)}<b>This group is private</b><span>${g.requested ? 'Your request is waiting for a moderator.' : 'Ask to join to see its posts and watch events.'}</span></div>`}
    </div>`;

  root.addEventListener('click', (e) => onGroupClick(e, g));
  const edit = root.querySelector('.gr-edit');
  if (edit) edit.onsubmit = async (e) => {
    e.preventDefault();
    try { await api(`/${encodeURIComponent(g.slug)}`, { method: 'PATCH', body: JSON.stringify({ name: edit.name.value, about: edit.about.value, visibility: edit.priv.checked ? 'private' : 'public' }) }); location.reload(); }
    catch (x) { toast(x.message || 'Could not save.'); }
  };
  const sched = root.querySelector('.gr-sched');
  if (sched) {
    const local = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    const next = new Date(Date.now() + 864e5); next.setMinutes(0, 0, 0);
    sched.at.value = local(next); sched.at.min = local(new Date());
    sched.onsubmit = async (e) => {
      e.preventDefault();
      const err = sched.querySelector('.gr-err'); err.hidden = true;
      try {
        const film = sched.film.value.trim();
        await api(`/${encodeURIComponent(g.slug)}/events`, { method: 'POST', body: JSON.stringify({ title: film, film_title: film, film_url: sched.url.value.trim() || null,
          description: sched.note.value.trim() || null, starts_at: new Date(sched.at.value).toISOString() }) });
        const fresh = (await api(`/${encodeURIComponent(g.slug)}`)).group;
        root.querySelector('.gr-ev-list').innerHTML = eventsHtml(fresh.events || [], true);
        sched.hidden = true; sched.reset(); sched.at.value = local(next);
        toast('Scheduled. Everyone in the group can join it.');
      } catch (x) { err.textContent = x.message || 'Could not schedule it.'; err.hidden = false; }
    };
  }
  const feed = root.querySelector('.gr-feed');
  if (!feed) return;
  attachPostCardHandlers(feed);
  attachPostActionHandlers(feed);
  const composeEl = root.querySelector('.gr-compose');
  if (composeEl) {
    let me = null; try { me = await getUserProfile(auth.username); } catch (x) { /* initial instead of picture */ }
    mountComposer(composeEl, { me: { username: auth.username, avatarUrl: me && me.avatarUrl }, from: 'group', group: { slug: g.slug, name: g.name },
      placeholder: `Write something to ${g.name}…`,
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
  if (!t) { if (menu && !e.target.closest('.gr-more-wrap')) menu.hidden = true; return; }
  const enc = encodeURIComponent(g.slug);
  if (t.dataset.req) {
    const row = t.closest('.gr-req'); t.disabled = true;
    try { await api(`/${enc}/requests/${encodeURIComponent(row.dataset.user)}/${t.dataset.req}`, { method: 'POST' }); row.remove(); }
    catch (x) { toast(x.message || 'Could not do that.'); t.disabled = false; }
    return;
  }
  const act = t.dataset.g;
  if (act === 'menu') { menu.hidden = !menu.hidden; return; }
  if (act === 'join') {
    t.disabled = true;
    try { const r = await api(`/${enc}/join`, { method: 'POST' }); if (r.state === 'member') location.reload(); else { t.textContent = 'Requested'; toast('Asked. A moderator will let you in.'); } }
    catch (x) { toast(x.message || 'Could not join.'); t.disabled = false; }
  } else if (act === 'invite') {
    const url = `${location.origin}/groups.html?g=${enc}`;
    try { if (navigator.share) await navigator.share({ title: g.name, text: `Join ${g.name} on Herae`, url }); else { await navigator.clipboard.writeText(url); toast('Link copied. Send it to someone who’d love this group.'); } }
    catch (x) { /* closed the share sheet */ }
  } else if (act === 'schedule') { const f = root.querySelector('.gr-sched'); f.hidden = !f.hidden; if (!f.hidden) f.film.focus(); }
  else if (act === 'schedx') root.querySelector('.gr-sched').hidden = true;
  else if (act === 'edit') { menu.hidden = true; root.querySelector('.gr-edit').hidden = false; }
  else if (act === 'editx') root.querySelector('.gr-edit').hidden = true;
  else if (act === 'leave' || act === 'delete') {
    menu.hidden = true;
    if (!window.confirm(act === 'leave' ? `Leave ${g.name}?` : `Delete ${g.name}? Nobody will be able to open it again.`)) return;
    try { await api(act === 'leave' ? `/${enc}/leave` : `/${enc}`, { method: act === 'leave' ? 'POST' : 'DELETE' }); location.href = 'groups.html'; }
    catch (x) { toast(x.message || 'Could not do that.'); }
  }
}

if (auth) (slug ? renderGroup() : renderIndex()).catch(() => { root.innerHTML = '<p class="h-empty">Something went wrong. Reload the page.</p>'; });
