// personal.js — a person's own watchlist on their Herae page (founder 2026-10-24), drawn like the shared watchlist:
// poster, title, year. Filled by "Add to… → My watchlist" (addTo.js). On your own page each film can be removed.
'use strict';

import { icon } from '../lib/icons.js';
import { escapeHtml } from '../lib/util.js';
import { openMovieModal } from '../components/movieDetail.js';
import { openAddMovie } from './addMovie.js';
import { listState, visibleItems, searchBox, moreSpot, noMatch, wireListView } from './listView.js';

const { apiRequest } = window;

// Resolves { allowed, items: [{ title, film|null }] } — allowed is false when the viewer may not see it.
export function fetchPersonalWatchlist(username) {
  return apiRequest(`/api/profile/watch/watchlist/${encodeURIComponent(username)}`).catch(() => ({ allowed: false, items: [] }));
}

export function mountPersonalWatchlist(container, { username, isMe, name, data }) {
  const panel = document.createElement('section');
  panel.className = 'wl-panel wl-personal';
  container.appendChild(panel);
  let items = data.items || [];
  const st = listState(); wireListView(panel, st, () => render());

  function render() {
    panel.innerHTML = `
      <div class="wl-head"><h2>${isMe ? 'My watchlist' : `${escapeHtml(name)}’s watchlist`}</h2>
        ${items.length ? `<span class="wl-count">${items.length} film${items.length === 1 ? '' : 's'}</span>` : ''}</div>
      ${searchBox(st, items.length)}
      ${(() => { const v = visibleItems(st, items, (x) => x.title); return items.length && !v.total ? noMatch(st) : items.length ? `<ul class="wl-list">${v.rows.map(({ it, i }) => {
        const m = it.film;
        const stars = [1, 2, 3, 4, 5].map((n) => isMe
          ? `<button class="wl-star${it.rating >= n ? ' is-on' : ''}" data-pw="rate" data-i="${i}" data-rating="${n}" aria-label="Rate ${n} of 5">${icon('star', 16)}</button>`
          : `<span class="wl-star${it.rating >= n ? ' is-on' : ''}" aria-hidden="true">${icon('star', 14)}</span>`).join('');
        return `<li class="wl-item${it.watched ? ' is-watched' : ''}">
          <span class="wl-art" ${m ? `data-pw="open" data-movie="${m.id}" role="button" tabindex="0"` : ''}
            style="${m && m.posterUrl ? `background-image:url('${m.posterUrl}')` : ''}">${!m || !m.posterUrl ? `<span class="recommendation-card-placeholder">${icon('film', 28)}</span>` : ''}</span>
          <div class="wl-main">
            <div class="wl-title" ${m ? `data-pw="open" data-movie="${m.id}" role="button" tabindex="0"` : ''}>${escapeHtml(it.title)}</div>
            <div class="wl-meta">${m && m.releaseYear ? m.releaseYear : ''}${it.watched ? ' · Watched' : ''}</div>
            ${isMe || it.rating ? `<div class="wl-stars" role="group" aria-label="Rating">${stars}</div>` : ''}
            ${it.note ? `<div class="wl-comment">“${escapeHtml(it.note)}”</div>` : ''}
            ${isMe ? `<div class="wl-actions">
              <button class="wl-chip" data-pw="watched" data-i="${i}">${it.watched ? icon('check', 14) + ' Watched' : 'Mark watched'}</button>
              <button class="wl-chip" data-pw="note" data-i="${i}">${it.note ? 'Edit note' : 'Add note'}</button>
              ${m && (m.watchLinks || []).length ? `<button class="wl-chip wl-chip-go" data-pw="watch" data-i="${i}">${icon('play', 14)} Watch now</button>` : ''}
              <button class="wl-chip" data-pw="remove" data-i="${i}">Remove</button></div>` : ''}
          </div></li>`;
      }).join('')}</ul>${moreSpot(v.more)}`
      : `<div class="wl-empty">${isMe ? 'Nothing yet — add the films you want to watch.' : 'Nothing here yet.'}</div>`; })()}
      ${isMe ? '<button class="btn btn-primary wl-add-btn" data-pw="add">＋ Add Movie</button>' : ''}`;
  }

  panel.addEventListener('click', async (e) => {
    const open = e.target.closest('[data-pw="open"]');
    if (open) { openMovieModal(Number(open.dataset.movie)); return; }
    // "＋ Add Movie" (founder 10-24): the same catalogue browser as the shared watchlist, adding to your own list.
    if (e.target.closest('[data-pw="add"]') && isMe) {
      const has = (title) => items.some((x) => String(x.title).toLowerCase() === String(title).toLowerCase());
      openAddMovie({
        isOnList: (id) => items.some((x) => x.film && x.film.id === id),
        onAdd: async (id) => {
          const { recommendation: rec } = await window.getRecommendationById(id);
          if (has(rec.title)) return;
          if (items.length >= 20) throw new Error('Your watchlist is full (20). Remove one first.');
          // Shown newest first, stored oldest first (the server reverses it on the way out): the new film leads, saved reversed.
          const next = [{ title: rec.title, film: rec, watched: false, rating: 0, note: null }, ...items];
          await apiRequest('/api/profile/watch', { method: 'PUT', body: JSON.stringify({ watchlist: next.map((x) => x.title).reverse() }) });
          items = next; render();
        },
      });
      return;
    }
    // The shared watchlist's extras on your own films: watched, stars, a note, and where to watch it.
    const act = e.target.closest('[data-pw="watched"], [data-pw="rate"], [data-pw="note"], [data-pw="watch"]');
    if (act && isMe) {
      const it = items[Number(act.dataset.i)]; if (!it) return;
      if (act.dataset.pw === 'watch') { const { openWatchPicker } = await import('./providers.js'); openWatchPicker(it.film, { onPick: (l) => window.open(l.url, '_blank', 'noopener') }); return; }
      let body = null;
      if (act.dataset.pw === 'watched') body = { watched: !it.watched };
      if (act.dataset.pw === 'rate') { const r = Number(act.dataset.rating); body = { rating: it.rating === r ? 0 : r }; }
      if (act.dataset.pw === 'note') { const note = window.prompt(`A note about ${it.title}`, it.note || ''); if (note === null) return; body = { note }; }
      try { const { item } = await apiRequest('/api/profile/watch/watchlist-item', { method: 'PUT', body: JSON.stringify({ title: it.title, ...body }) }); Object.assign(it, item); render(); }
      catch (err) { act.textContent = 'Try again'; }
      return;
    }
    const rm = e.target.closest('[data-pw="remove"]');
    if (rm && isMe) {
      const next = items.filter((_, i) => i !== Number(rm.dataset.i));
      rm.disabled = true;
      try { await apiRequest('/api/profile/watch', { method: 'PUT', body: JSON.stringify({ watchlist: next.map((x) => x.title).reverse() }) }); items = next; render(); }
      catch (err) { rm.disabled = false; rm.textContent = 'Try again'; }
    }
  });
  render();
  return panel;
}
