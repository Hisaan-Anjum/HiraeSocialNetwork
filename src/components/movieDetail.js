// movieDetail.js — ONE definition of "what a movie's detail view looks like",
// shared by the full-page view (pages/movie.js) and the modal the shared
// Watchlist opens. Extracted from movie.js unchanged in appearance — the markup
// and classes are the same, so both surfaces stay identical for free instead of
// drifting apart as two copies.
'use strict';

import { icon } from '../lib/icons.js';
import { escapeHtml, formatDuration } from '../lib/util.js';
import { renderCarousel, attachCarouselHandlers } from './carousel.js';
import { lockScroll } from '../lib/scrollLock.js';
import { shareFilm } from '../lib/shareFilm.js';
import { castRow } from './castRow.js';

const { getRecommendationById } = window;

// Wikidata's "science fiction film, thriller film, …" in people's words, three at most: a header is read in a glance (founder 12-24)
export function kindWords(genres) { const l = (genres || []).map((g) => String(g).replace(/\s*(film|movie|television series|tv series|series)s?$/i, '').replace(/^science[ -]fiction$/i, 'sci-fi').trim()).filter(Boolean).map((g) => g[0].toUpperCase() + g.slice(1)); return [...new Set(l)].slice(0, 3); }
export function movieMetaLine(rec) {
  const bits = [];
  if (rec.releaseYear) bits.push(rec.releaseYear);
  if (rec.runtimeMinutes) bits.push(formatDuration(rec.runtimeMinutes));
  const kinds = kindWords(rec.genres); if (kinds.length) bits.push(kinds.join(', '));
  return bits.join(' · ');
}

// `inModal` swaps the links for buttons: inside an overlay a plain <a> walks
// the user off the page they opened it from, losing the whole flow (that's what
// made "browse movies" feel broken). The page keeps real links, which are
// correct there and stay shareable/middle-clickable.
export function renderSimilarGrid(similar, { inModal = false } = {}) {
  if (!similar.length) return '';
  const inner = (m) => `
    <div class="movie-similar-art" style="${m.posterUrl ? `background-image:url('${m.posterUrl}')` : ''}">
      ${!m.posterUrl ? `<span class="recommendation-card-placeholder">${icon('film', 32)}</span>` : ''}
    </div>
    <div class="movie-similar-name">${escapeHtml(m.title)}</div>`;
  return `
    <div class="movie-similar-title">You might also watch together</div>
    <div class="movie-similar-grid">
      ${similar.map((m) => (inModal
    ? `<button type="button" class="movie-similar-card" data-mm="similar" data-id="${m.id}">${inner(m)}</button>`
    : `<a class="movie-similar-card" href="movie.html?id=${m.id}">${inner(m)}</a>`)).join('')}
    </div>
  `;
}

// Credit for catalogue titles. Not decoration — two of the sources require it:
// the description is Wikipedia prose under CC BY-SA 4.0, which obliges
// attribution plus a link to the licence, and TMDB's terms require the "not
// endorsed or certified" wording wherever their artwork appears. Shown only for
// imported rows, since admin-written entries use none of these sources.
function renderDataCredit(rec) {
  if (!rec.imported) return '';
  return `
    <div class="movie-credit">
      Title details from <a href="https://www.wikidata.org/" target="_blank" rel="noopener">Wikidata</a> (CC0).
      Description from <a href="https://en.wikipedia.org/" target="_blank" rel="noopener">Wikipedia</a>, used under
      <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a>.
      Artwork from <a href="https://www.themoviedb.org/" target="_blank" rel="noopener">TMDB</a> and
      <a href="https://commons.wikimedia.org/" target="_blank" rel="noopener">Wikimedia Commons</a>.
      This product uses the TMDB API but is not endorsed or certified by TMDB. TV show images and data from <a href="https://www.tvmaze.com" target="_blank" rel="noopener">TVmaze</a> (CC BY-SA).
    </div>`;
}

// The hero + body of a movie. `actionsHtml` is an optional slot under the
// title — the modal drops "❤️ Add to Shared Watchlist" in there; the page
// passes nothing and looks exactly as it always has.
// the share button of every film page and film window, signed in or not
document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-share-film]'); if (b) shareFilm({ id: Number(b.dataset.shareFilm), title: b.dataset.title }, 'film'); });
export function renderMovieDetail(rec, { similar = [], cast = [], actionsHtml = '', inModal = false } = {}) {
  const bg = rec.backdropUrl || rec.posterUrl;
  const galleryItems = rec.gallery.map((url) => `
    <div class="carousel-item"><img src="${url}" alt="${escapeHtml(rec.title)} gallery image" class="movie-gallery-img" loading="lazy"></div>
  `);
  return `
    <div class="movie-hero" style="${bg ? `background-image: linear-gradient(180deg, rgba(20, 10, 17, .5) 0%, rgba(20, 10, 17, .82) 55%, #140a11 100%), url('${bg}')` : ''}">
      <button type="button" class="movie-share" data-share-film="${Number(rec.id)}" data-title="${escapeHtml(rec.title)}" aria-label="Share ${escapeHtml(rec.title)}">${icon('share', 20)}</button>
      <div class="movie-hero-inner">
        ${rec.posterUrl ? `<img src="${rec.posterUrl}" alt="${escapeHtml(rec.title)} poster" class="movie-poster">` : ''}
        <div class="movie-hero-info">
          ${inModal ? `<div class="movie-title">${escapeHtml(rec.title)}</div>` : `<h1 class="movie-title">${escapeHtml(rec.title)}</h1>`}
          <div class="movie-meta">${escapeHtml(movieMetaLine(rec))}</div>
          ${rec.rating ? `<div class="movie-rating">${icon('star', 17)}<b>${rec.rating.toFixed(1)}</b><span>/10</span></div>` : ''}
          <div class="region-off" data-region ${rec.availableHere === false ? '' : 'hidden'}>Not available in your region</div>
        </div>
        ${actionsHtml}
      </div>
    </div>

    <div class="page-wrap movie-body">
      ${rec.description ? `<div class="movie-description">${escapeHtml(rec.description)}</div>` : ''}
      ${renderDataCredit(rec)}
      ${castRow(cast)}
      ${rec.gallery.length ? `<div class="movie-gallery-title">Gallery</div>${renderCarousel(galleryItems, { className: 'movie-gallery-carousel' })}` : ''}
      ${renderSimilarGrid(similar, { inModal })}
    </div>
  `;
}

// Opens the movie detail as a modal with "Add to…" (watchlist/addTo.js). `sharedWith` + `onAdd(rec)` — when the page
// is about one person — make its "Shared watchlist" choice add straight to that list. Historically `onAdd(rec)` rendered the
// "Add to Shared Watchlist" button and is awaited on click, so the button can
// report success/failure inline. `alreadyAdded` renders it as a done state.
export function openMovieModal(recommendationId, { onAdd = null, alreadyAdded = false, sharedWith = null } = {}) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay movie-modal-overlay';
  overlay.innerHTML = `
    <div class="modal-card movie-modal" role="dialog" aria-modal="true" aria-label="Movie details">
      <button class="share-close movie-modal-close" data-mm="close" aria-label="Close">${icon('x', 18)}</button>
      <div class="movie-modal-body" id="movieModalBody">
        <div class="spinner-text">Loading…</div>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  const releaseScroll = lockScroll(() => close());

  const close = () => {
    document.removeEventListener('keydown', onKey);
    releaseScroll();
    overlay.remove();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay || e.target.closest('[data-mm="close"]')) close();
  });

  const body = overlay.querySelector('#movieModalBody');

  // Loads (or swaps to) a movie IN PLACE. Clicking a "you might also watch"
  // card re-renders the overlay instead of navigating, so browsing several
  // titles never drops you out of whatever flow opened it.
  async function show(id) {
    body.innerHTML = '<div class="spinner-text">Loading…</div>';
    body.scrollTop = 0;
    let rec; let similar = []; let cast;
    try { ({ recommendation: rec, similar, cast } = await getRecommendationById(id)); }
    catch (err) {
      body.innerHTML = `<div class="empty-state">${escapeHtml(err.message || 'Could not load that movie.')}</div>`;
      return;
    }
    // "Find it on" only appears when we actually hold links for this title —
    // most of the long tail has none, and a dead button is worse than none.
    const canWatch = Array.isArray(rec.watchLinks) && rec.watchLinks.length > 0;
    const added = typeof alreadyAdded === 'function' ? alreadyAdded(rec.id) : alreadyAdded;
    // "Add to…" is offered on every film (founder 10-23); "Find it on" only with links.
    const actions = `<div class="movie-modal-actions">
           <button class="btn btn-primary" data-mm="add">${onAdd && added ? 'On your list together · Add to…' : icon('heart', 17) + ' Add to…'}</button>
           ${canWatch ? `<button class="btn btn-ghost" data-mm="watch">${icon('play', 16)} Find it on…</button>` : ''}
           <span class="movie-modal-msg" id="movieModalMsg"></span>
         </div>`;
    body.innerHTML = renderMovieDetail(rec, { similar, cast, actionsHtml: actions, inModal: true });
    attachCarouselHandlers(body);
    if (canWatch) import('../watchlist/providers.js').then((m) => m.refreshAvailability(rec, body)).catch(() => {});

    body.querySelector('[data-mm="watch"]')?.addEventListener('click', async () => {
      const { openWatchPicker } = await import('../watchlist/providers.js');
      openWatchPicker(rec, { onPick: (link) => window.open(link.url, '_blank', 'noopener') });
    });

    // "Add to…" (founder 10-23): shared watchlist (with this page's person when there is one) / suggest in a chat / mine.
    body.querySelector('[data-mm="add"]')?.addEventListener('click', async () => {
      const { openAddTo } = await import('../watchlist/addTo.js');
      openAddTo({ movie: rec, sharedWith, onShared: onAdd ? (m) => onAdd(m) : null });
    });
  }

  // Delegated so it survives every in-place swap.
  body.addEventListener('click', (e) => {
    const sim = e.target.closest('[data-mm="similar"]');
    if (sim) show(Number(sim.dataset.id));
  });

  show(recommendationId);

  return { close };
}
