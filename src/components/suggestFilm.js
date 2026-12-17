// suggestFilm.js — "suggest it in a chat" right where they are (founder 12-17: from Reels, a post, a film page, the catalogue — never a
// trip to the chat and back). The same choices as the chat's own "Suggest a watch": the film, where to watch it, now or at a time;
// it arrives in the chat as the same suggestion card (POST /api/chats/:id/proposals). Nothing starts until they accept.
'use strict';

import { icon } from '../lib/icons.js';
import { escapeHtml } from '../lib/util.js';
import { lockScroll } from '../lib/scrollLock.js';

const SERVICES = [['netflix', 'Netflix', 'https://www.netflix.com/search?q='], ['prime', 'Prime Video', 'https://www.primevideo.com/search/?phrase='],
  ['disney', 'Disney+', 'https://www.disneyplus.com/search?q='], ['apple', 'Apple TV', 'https://tv.apple.com/search?term='], ['youtube', 'YouTube', 'https://www.youtube.com/results?search_query=']];

/** film: { id, title, releaseYear?, watchLinks? }; chatId; name: who it goes to. Resolves true once sent. */
export async function suggestFilm({ chatId, name, film }) {
  if (!film || !film.title || !chatId || document.querySelector('.sg-overlay')) return false;
  let links = Array.isArray(film.watchLinks) ? film.watchLinks : [];
  if (!links.length && film.id && window.getRecommendationById) { try { links = ((await window.getRecommendationById(film.id)).recommendation || {}).watchLinks || []; } catch (x) { /* the services' own search */ } }
  const known = links.filter((l) => l && l.available !== false && /^https:\/\//.test(l.url || ''));
  const opts = [...known.map((l) => [l.name || l.provider || 'Watch it here', l.url]),
    ...SERVICES.filter(([id, n]) => !known.some((l) => l.provider === id || String(l.name || '').toLowerCase().includes(n.toLowerCase()))).map(([, n, s]) => [n, s + encodeURIComponent(film.title)]),
    ['Decide when we start', '']];
  const local = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const who = escapeHtml(name || 'them');
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay share-overlay sg-overlay';
  overlay.innerHTML = `
    <form class="modal-card share-card sg-card" role="dialog" aria-modal="true" aria-label="Suggest a watch to ${who}">
      <div class="share-head"><h2>Suggest a watch to ${who}</h2><button type="button" class="share-close" data-sg="close" aria-label="Close">${icon('x', 18)}</button></div>
      <div class="sg-film">${icon('film', 16)} ${escapeHtml(film.title)}${film.releaseYear ? ` (${escapeHtml(String(film.releaseYear))})` : ''}</div>
      <fieldset class="sg-set"><legend>Where are you watching it?</legend>
        ${opts.map(([n, u], i) => `<label class="sg-opt"><input type="radio" name="sgWhere" value="${escapeHtml(u)}"${i === 0 ? ' checked' : ''}> ${escapeHtml(n)}</label>`).join('')}</fieldset>
      <fieldset class="sg-set"><legend>When</legend>
        <label class="sg-opt"><input type="radio" name="sgWhen" value="now" checked> Now</label>
        <label class="sg-opt"><input type="radio" name="sgWhen" value="later"> At a time</label>
        <input type="datetime-local" class="sg-dt" aria-label="When" value="${local(new Date(Date.now() + 864e5))}" min="${local(new Date(Date.now() + 6e5))}" hidden></fieldset>
      <p class="sg-help">Nothing starts until ${who} accepts.</p>
      <div class="share-status sg-note" aria-live="polite"></div>
      <button type="submit" class="sg-send">Send suggestion</button>
    </form>`;
  document.body.appendChild(overlay);
  const form = overlay.querySelector('form'), dt = overlay.querySelector('.sg-dt'), note = overlay.querySelector('.sg-note'), sendB = overlay.querySelector('.sg-send');
  const release = lockScroll(() => close(false));
  let done; const result = new Promise((r) => { done = r; });
  function close(v) { overlay.remove(); release(); document.removeEventListener('keydown', esc); done(v); }
  const esc = (k) => { if (k.key === 'Escape') close(false); };
  document.addEventListener('keydown', esc);
  overlay.addEventListener('click', (e) => { if (e.target === overlay || e.target.closest('[data-sg="close"]')) close(false); });
  form.addEventListener('change', () => { const later = form.sgWhen.value === 'later'; dt.hidden = !later; if (later) dt.focus(); });
  form.addEventListener('submit', async (e) => {
    e.preventDefault(); sendB.disabled = true; note.textContent = '';
    const later = form.sgWhen.value === 'later';
    if (later && !(new Date(dt.value).getTime() > Date.now())) { note.textContent = 'Pick a time that hasn’t passed.'; sendB.disabled = false; return; }
    try {
      await window.apiRequest(`/api/chats/${encodeURIComponent(chatId)}/proposals`, { method: 'POST', body: JSON.stringify({ title: film.title, url: form.sgWhere.value || null, when: later ? new Date(dt.value).toISOString() : 'now' }) });
      close(true); toast(`Suggested to ${name || 'them'}`);
    } catch (x) { note.textContent = x.message || 'That didn’t send. Try again.'; sendB.disabled = false; }
  });
  setTimeout(() => sendB.focus(), 50);
  return result;
}
function toast(text) { const t = document.createElement('div'); t.className = 'ss2-toast'; t.setAttribute('role', 'status'); t.innerHTML = `${icon('check', 16)} ${escapeHtml(text)}`; document.body.appendChild(t); setTimeout(() => t.remove(), 2200); }
