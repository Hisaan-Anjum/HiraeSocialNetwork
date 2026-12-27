// panel.js — the ❤️ Shared Watchlist on a contact profile.
//
// One list per relationship, editable by both partners (see
// server/src/watchlist.js). Every entry shows its poster, title, who added it,
// when, and an optional shared rating and comment; each can be marked watched,
// rated, commented, reordered by drag & drop, removed, or started.
//
// Every mutation re-renders from the server's returned list rather than from
// patched local state, so what's on screen is always what's stored — and the
// partner's changes land the next time anything is touched.
'use strict';

import { listState, visibleItems, searchBox, moreSpot, noMatch, wireListView } from './listView.js';
import { icon } from '../lib/icons.js';
import { escapeHtml, formatDate } from '../lib/util.js';
import { openAddMovie } from './addMovie.js';
import { openMovieModal } from '../components/movieDetail.js';
import { openWatchPicker, hasWatchLinks } from './providers.js';

const {
  getWatchlist, addToWatchlist, updateWatchlistItem, removeFromWatchlist, reorderWatchlist,
} = window;

function toast(message) {
  const t = document.createElement('div');
  t.className = 'ms-toast'; t.textContent = message;
  document.body.appendChild(t);
  setTimeout(() => t.classList.add('is-in'), 10);
  setTimeout(() => { t.classList.remove('is-in'); setTimeout(() => t.remove(), 300); }, 3200);
}

// Offers a "watch this together" hand-off to the Herae extension. Resolves with
// the extension's own answer — { handled, switched, busy, error } — or
// { handled:false } when there's no extension (or it declined, e.g. this origin
// isn't the one the user is signed in against), so the caller can fall back to
// simply opening the link.
//
// `url` may be empty: that means "just start a session with this person", which
// is what the profile's Watch Together action does — the extension opens its
// blank sync window and invites, leaving them to pick something together.
// offline: the partner isn't online, so no invite reached them. autoStart: the extension (2.7.31+) will start the night
// by itself the moment they come online; an older one can't, so the person must try again (friend14 10-24).
export function handOffToExtension(url, target, { timeoutMs = 900, title = '' } = {}) {
  return new Promise((resolve) => {
    let settled = false, acked = false;
    const done = (v) => { if (!settled) { settled = true; window.removeEventListener('message', onAck); resolve(v); } };
    async function onAck(e) {
      if (e.source !== window) return;
      const d = e.data;
      if (d && d.__heraeStartSessionAck === true) {
        acked = true;   // the partner check below must not lose the race to the no-extension timer
        const r = { handled: true, switched: !!d.switched, busy: !!d.busy, error: d.error || null, autoStart: !!d.offline, offline: !!d.offline };
        if (!r.error && !r.switched) { const c = await partner(target); if (c) { r.offline = r.offline || !c.online; r.needsHerae = r.offline && !!c.needsHerae; } }
        done(r);
      }
    }
    window.addEventListener('message', onAck);
    try {
      window.postMessage({ __heraeStartSession: true, target, url, title }, window.location.origin);
    } catch (e) { return done({ handled: false }); }
    setTimeout(() => { if (!acked) done({ handled: false }); }, timeoutMs);
  });
}

async function partner(username) {
  if (!getAuth()) return null;   // a guest pass: the friends call would send them to the front page (12-26)
  try {
    return (((await window.getContacts()) || {}).contacts || []).find((x) => x.username === username) || null;
  } catch (e) { return null; }
}

export function offlineNote(who, r) {
  if (r.needsHerae) return `${who} hasn't added Herae yet, so the film can't open for them.${r.autoStart ? ` We've told them, and your night starts by itself once they have it.` : ''}`;
  return r.autoStart
    ? `${who} isn't online right now. We've told them, and your night starts by itself the moment they're back. No need to press again.`
    : `${who} isn't online right now, so the invite didn't reach them. Try again once ${who} has Chrome open.`;
}

export function mountWatchlist(container, { profile }) {
  if (profile.isMe || profile.contact?.status !== 'accepted') return; // a shared list needs two people
  const username = profile.username;
  let items = [];

  const panel = document.createElement('section');
  panel.className = 'wl-panel';
  container.appendChild(panel);
  const st = listState(); wireListView(panel, st, () => render());

  const onList = (recId) => items.some((i) => i.movie.id === recId);

  render(true);
  load();

  async function load() {
    try {
      const { items: list } = await getWatchlist(username);
      items = list || [];
      render();
    } catch (e) {
      panel.innerHTML = wrap('<div class="wl-empty">Could not load your watchlist.</div>');
    }
  }

  function wrap(inner) {
    const unwatched = items.filter((i) => !i.watched).length;
    return `
      <div class="wl-head">
        <h2>Shared watchlist</h2>
        ${items.length ? `<span class="wl-count">${unwatched} to watch</span>` : ''}
      </div>
      ${searchBox(st, items.length)}
      ${inner}
      <button class="btn btn-primary wl-add-btn" data-wl="add">＋ Add Movie</button>`;
  }

  function renderItem(it) {
    const m = it.movie;
    return `
      <li class="wl-item${it.watched ? ' is-watched' : ''}" draggable="true" data-id="${it.id}">
        <span class="wl-grip" aria-hidden="true">⠿</span>
        <span class="wl-art" data-wl="open" data-movie="${m.id}" role="button" tabindex="0"
              style="${m.posterUrl ? `background-image:url('${m.posterUrl}')` : ''}">
          ${!m.posterUrl ? `<span class="recommendation-card-placeholder">${icon('film', 28)}</span>` : ''}
        </span>
        <div class="wl-main">
          <div class="wl-title" data-wl="open" data-movie="${m.id}" role="button" tabindex="0">${escapeHtml(m.title)}</div>
          <div class="wl-meta">
            Added by ${escapeHtml(it.addedBy)} · ${escapeHtml(formatDate(it.addedAt))}
          </div>
          <div class="wl-stars" role="group" aria-label="Rate this movie">
            ${[1, 2, 3, 4, 5].map((n) => `
              <button class="wl-star${it.rating >= n ? ' is-on' : ''}" data-wl="rate" data-id="${it.id}" data-rating="${n}"
                      aria-label="${n} star${n === 1 ? '' : 's'}">${icon('star', 16)}</button>`).join('')}
            ${it.rating ? `<button class="wl-clear" data-wl="rate" data-id="${it.id}" data-rating="0" aria-label="Clear rating">${icon('x', 14)}</button>` : ''}
          </div>
          ${!it.rating && it.sessionRating ? `
            <div class="wl-derived" title="Averaged across everyone who reviewed those nights">
              ${icon('star', 13)} ${it.sessionRating} from ${it.sessionCount} movie night${it.sessionCount === 1 ? '' : 's'}
            </div>` : ''}
          ${it.rating && it.sessionCount ? `
            <div class="wl-derived">${icon('play', 13)} Watched ${it.sessionCount} time${it.sessionCount === 1 ? '' : 's'} together</div>` : ''}
          ${it.comment ? `<div class="wl-comment">“${escapeHtml(it.comment)}”</div>` : ''}
          <div class="wl-actions">
            <button class="wl-chip" data-wl="watched" data-id="${it.id}">${it.watched ? icon('check', 14) + ' Watched' : 'Mark watched'}</button>
            <button class="wl-chip" data-wl="comment" data-id="${it.id}">${it.comment ? 'Edit note' : 'Add note'}</button>
            ${hasWatchLinks(m) ? `<button class="wl-chip wl-chip-go" data-wl="start" data-id="${it.id}">${icon('play', 14)} Watch now</button>` : ''}
            <button class="wl-chip wl-chip-danger" data-wl="remove" data-id="${it.id}" aria-label="Remove">${icon('x', 14)}</button>
          </div>
        </div>
      </li>`;
  }

  function render(loading = false) {
    if (loading) { panel.innerHTML = wrap('<div class="spinner-text">Loading…</div>'); return; }
    const v = visibleItems(st, items, (it) => it.movie && it.movie.title);
    panel.innerHTML = wrap(items.length && !v.total ? noMatch(st) : items.length
      ? `<ul class="wl-list" id="wlList">${v.rows.map(({ it }) => renderItem(it)).join('')}</ul>${moreSpot(v.more)}`
      : `<div class="wl-empty">
           <div class="wl-empty-emoji">${icon('film', 28)}</div>
           <div class="wl-empty-title">Nothing on your list yet.</div>
           <div class="wl-empty-sub">Add a film you both want to see — it'll be waiting here for movie night.</div>
         </div>`);
    attachDrag();
  }

  // ── drag & drop reorder ──
  // Order is persisted the moment a drop lands (the server rewrites sort_order
  // in one transaction), so it survives a reload without an explicit "save".
  function attachDrag() {
    const list = panel.querySelector('#wlList');
    if (!list) return;
    let dragEl = null;

    list.addEventListener('dragstart', (e) => {
      const li = e.target.closest('.wl-item');
      if (!li) return;
      dragEl = li;
      li.classList.add('is-dragging');
      e.dataTransfer.effectAllowed = 'move';
      try { e.dataTransfer.setData('text/plain', li.dataset.id); } catch (err) { /* Safari */ }
    });

    list.addEventListener('dragover', (e) => {
      e.preventDefault();
      if (!dragEl) return;
      const over = e.target.closest('.wl-item');
      if (!over || over === dragEl) return;
      const rect = over.getBoundingClientRect();
      const after = e.clientY > rect.top + rect.height / 2;
      list.insertBefore(dragEl, after ? over.nextSibling : over);
    });

    list.addEventListener('dragend', async () => {
      if (!dragEl) return;
      dragEl.classList.remove('is-dragging');
      dragEl = null;
      // the drawn ones in their new order; any not drawn (searched out, or not loaded yet) keep their places after them
      const drawn = [...list.querySelectorAll('.wl-item')].map((li) => Number(li.dataset.id));
      const ids = [...drawn, ...items.map((x) => x.id).filter((x) => !drawn.includes(x))];
      const before = items.slice();
      try {
        const { items: updated } = await reorderWatchlist(username, ids);
        items = updated; render();
      } catch (e) {
        items = before; render();
        toast('Could not save the new order.');
      }
    });
  }

  // ── actions ──
  panel.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-wl]');
    if (!t) return;
    const act = t.dataset.wl;
    const id = Number(t.dataset.id);

    if (act === 'add') {
      return openAddMovie({
        isOnList: onList,
        // The list belongs to both of you, so the suggestions weigh both tastes.
        withUser: username,
        onAdd: async (recId) => {
          const { items: updated } = await addToWatchlist(username, recId);
          items = updated; render();
        },
      });
    }
    if (act === 'open') return openMovieModal(Number(t.dataset.movie), { alreadyAdded: true });

    const it = items.find((x) => x.id === id);
    if (!it) return;

    if (act === 'watched') return mutate(id, { watched: !it.watched });
    if (act === 'rate') {
      const n = Number(t.dataset.rating);
      // Clicking the current rating again clears it — no separate "unrate" step.
      return mutate(id, { rating: n === 0 || it.rating === n ? null : n });
    }
    if (act === 'comment') {
      const next = window.prompt('Add a note about this film', it.comment || '');
      if (next === null) return;
      return mutate(id, { comment: next.trim() });
    }
    if (act === 'remove') {
      if (!confirm(`Remove "${it.movie.title}" from your watchlist?`)) return;
      try {
        const { items: updated } = await removeFromWatchlist(username, id);
        items = updated; render();
      } catch (err) { toast(err.message || 'Could not remove that.'); }
      return;
    }
    if (act === 'start') {
      // Pick a service, open the title there, and pin the film to the top of
      // the list as what's up next. The extension is what actually runs a watch
      // party and exposes no "start a session" hook to this page, so the last
      // step is theirs: hit Herae in the new tab.
      return openWatchPicker(it.movie, {
        onPick: async (link) => {
          // Ask the extension to open the title in its sync window AND invite
          // them, in one click. It only accepts this on a trusted Herae page
          // (content.js's isTrustedMomentsPage guard) and acknowledges when it
          // does — so a browser WITHOUT the extension falls back to simply
          // opening the link, and one WITH it never gets a duplicate tab.
          const r = await handOffToExtension(link.url, username, { title: it.movie.title });

          // Already in a session with someone else — the extension refuses
          // rather than hijacking it, and nothing else should happen either.
          if (r.handled && r.error) return toast(r.error);

          // A phone can't run Herae: opening the film alone isn't watching together. Email this page to their computer.
          if (!r.handled && window.heraeSendToLaptop) window.heraeSendToLaptop({ path: location.pathname + location.search });
          else if (!r.handled) window.open(link.url, '_blank', 'noopener');
          try {
            const ids = [id, ...items.filter((x) => x.id !== id).map((x) => x.id)];
            const { items: updated } = await reorderWatchlist(username, ids);
            items = updated; render();
          } catch (err) { /* pinning is a nicety, not the point */ }

          if (r.handled && r.offline) return toast(offlineNote(username, r));
          if (!r.handled && window.heraeSendToLaptop) return;   // its sheet says what happens next
          toast(
            r.switched ? `Switched you both to “${it.movie.title}” on ${link.name}`
              : r.handled ? `Opening “${it.movie.title}” on ${link.name} — inviting ${username}`
                : `Opening “${it.movie.title}” on ${link.name} — start the party from the Herae extension`,
          );
        },
      });
    }
  });

  async function mutate(id, patch) {
    const before = items.slice();
    try {
      const { items: updated } = await updateWatchlistItem(username, id, patch);
      items = updated; render();
    } catch (err) {
      items = before; render();
      toast(err.message || 'Could not save that.');
    }
  }
}
