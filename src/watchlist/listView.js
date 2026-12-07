// listView.js — search and load-as-you-scroll for a watchlist (founder 12-07: "lazy load and search watchlists
// everywhere"). The list keeps its items; this decides which of them are drawn: the ones matching the search, 20 at a
// time, more as the end comes near. Used by the shared watchlist (panel.js) and a person's own (personal.js).
import { icon } from '../lib/icons.js';
import { escapeHtml } from '../lib/util.js';

const STEP = 20, SEARCH_FROM = 6;

export function listState() { return { q: '', shown: STEP }; }

/** [{ it, i }] of the items to draw: matching the search (by title), the first `shown` of them; and whether more wait. */
export function visibleItems(st, items, titleOf) {
  const q = st.q.trim().toLowerCase();
  const all = items.map((it, i) => ({ it, i })).filter(({ it }) => !q || String(titleOf(it) || '').toLowerCase().includes(q));
  return { rows: all.slice(0, st.shown), more: all.length > st.shown, total: all.length };
}

/** The search box (only for a list long enough to need one) and, after the list, the spot that loads more. */
export function searchBox(st, count) {
  return count > SEARCH_FROM ? `<label class="wl-search">${icon('search', 16)}<input type="search" data-wl-search placeholder="Search this list" aria-label="Search this list" value="${escapeHtml(st.q)}" autocomplete="off"></label>` : '';
}
export const moreSpot = (more) => (more ? '<div class="wl-more" data-wl-more aria-hidden="true"></div>' : '');
export const noMatch = (st) => `<div class="wl-empty">Nothing on this list matches “${escapeHtml(st.q)}”.</div>`;

/** Wire a panel once: typing filters (the box keeps its focus across the redraw), the end of the list loads more. */
export function wireListView(panel, st, redraw) {
  let t = 0;
  panel.addEventListener('input', (e) => {
    if (!e.target.matches('[data-wl-search]')) return;
    clearTimeout(t); const v = e.target.value;
    t = setTimeout(() => { st.q = v; st.shown = STEP; redraw();
      const box = panel.querySelector('[data-wl-search]'); if (box) { box.focus(); box.setSelectionRange(box.value.length, box.value.length); } }, 150);
  });
  if (!('IntersectionObserver' in window)) return;
  const io = new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) { st.shown += STEP; redraw(); } }, { rootMargin: '400px 0px' });
  new MutationObserver(() => { io.disconnect(); const spot = panel.querySelector('[data-wl-more]'); if (spot) io.observe(spot); }).observe(panel, { childList: true, subtree: true });
}
