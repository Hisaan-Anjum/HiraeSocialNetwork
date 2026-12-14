// linkMenu.js — a tap on a video link's name in a post (founder 12-14): watch it here, open it where it lives (its app or
// site), or watch it together with someone (the existing hand-off: watchLink.js startTogether). One small sheet, three
// plain choices; a video that can't be played here says so and keeps the other two.
'use strict';

import { icon } from '../lib/icons.js';
import { escapeHtml } from '../lib/util.js';
import { lockScroll } from '../lib/scrollLock.js';
import { labelOf, NAMES } from './embedPlayer.js';

/** e: the checked link ({ p, id, link, … }); playHere: plays it in its post, or null when it can't play here. */
export async function openLinkMenu(e, { playHere = null, unavailable = false } = {}) {
  if (!e || !e.link || document.querySelector('.lm-overlay')) return;
  let link; try { link = new URL(e.link); } catch (x) { return; }   // already checked by the server; checked again before it's opened
  const where = NAMES[e.p];
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay share-overlay lm-overlay';
  overlay.innerHTML = `
    <div class="modal-card share-card lm-card" role="dialog" aria-modal="true" aria-label="${escapeHtml(labelOf(e))}">
      <div class="share-head"><h2><span class="pc-vlink pc-vlink-${e.p}">${icon('play', 12)}<b>${escapeHtml(labelOf(e))}</b></span>${unavailable ? ' <span class="lm-na">Video not available</span>' : ''}</h2>
        <button class="share-close" data-lm="close" aria-label="Close">${icon('x', 18)}</button></div>
      <div class="share-list">
        ${playHere && !unavailable ? `<button class="share-row is-primary" data-lm="here">${icon('play', 18)}<span>Watch it here</span></button>` : ''}
        <button class="share-row" data-lm="together">${icon('users', 18)}<span>Watch it together with someone</span></button>
        <button class="share-row" data-lm="open">${icon('arrowRight', 18)}<span>Open in ${escapeHtml(where)}</span></button>
      </div>
      <div class="lm-who" hidden></div>
      <div class="share-status lm-note" aria-live="polite"></div>
    </div>`;
  document.body.appendChild(overlay);
  const release = lockScroll(() => close());
  function close() { overlay.remove(); release(); document.removeEventListener('keydown', esc); }
  const esc = (k) => { if (k.key === 'Escape') close(); };
  document.addEventListener('keydown', esc);
  overlay.querySelector('[data-lm]').focus();
  const note = overlay.querySelector('.lm-note');

  overlay.addEventListener('click', async (ev) => {
    if (ev.target === overlay) { close(); return; }
    const b = ev.target.closest('[data-lm]'); if (!b) return;
    const act = b.dataset.lm;
    if (act === 'close') close();
    else if (act === 'here') { close(); playHere(); }
    else if (act === 'open') { window.open(link.href, '_blank', 'noopener,noreferrer'); close(); }
    else if (act === 'together') { close(); const { openWatchSheet } = await import('./sendSheet.js'); openWatchSheet({ url: link.href, over: true }); }   // who with: the watch sheet (founder 12-15)
  });
}
