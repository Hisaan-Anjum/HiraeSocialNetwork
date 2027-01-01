// playlists.js — "Save to…" (founder 12-15: "copy YouTube exact UI … playlists, not movie watchlists"). One sheet: Saved at
// the top (your quick list), then every playlist of yours with a tick for whether this post is in it, and New playlist.
// A tap puts it in or takes it out at once, as on YouTube. Private unless you make one public.
'use strict';

import { icon } from '../lib/icons.js';
import { escapeHtml } from '../lib/util.js';
import { lockScroll } from '../lib/scrollLock.js';
import { aboveKeyboard } from '../lib/aboveKeyboard.js';

const lock = icon('lock', 14);
const globe = icon('globe', 14);

/** post: a post or a reel; { film: true }: a film, which has no Saved row (that is My watchlist). */
export async function openSaveSheet(post, { over = false, film = false } = {}) {
  const key = film ? 'filmId' : 'postId';
  if (!post || !post.id || document.querySelector('.pl-wrap')) return;
  const wrap = document.createElement('div'); wrap.className = `ss2-wrap pl-wrap${over ? ' is-over' : ''}`;
  wrap.innerHTML = `<div class="ss2 pl" role="dialog" aria-label="Save to"><div class="rl-grab" aria-hidden="true"></div>
    <div class="ss2-head"><b>Save to…</b><button type="button" class="ss2-x" aria-label="Close">${icon('x', 20)}</button></div>
    <div class="pl-list" role="group" aria-label="Your playlists"><span class="rl-spin dark" aria-hidden="true"></span></div>
    <form class="pl-new" hidden><input type="text" maxlength="80" placeholder="Playlist name" aria-label="Playlist name" required>
      <label class="pl-priv"><select aria-label="Who can see it"><option value="private">Private</option><option value="public">Public (anyone with the link)</option></select></label>
      <button type="submit" class="ss2-go">Create</button></form>
    <button type="button" class="pl-add">${icon('plus', 20)}<span>New playlist</span></button>
    <p class="ss2-note" role="status"></p></div>`;
  document.body.appendChild(wrap); requestAnimationFrame(() => wrap.classList.add('is-in'));
  const release = lockScroll(() => close()); aboveKeyboard(wrap);
  function close() { wrap.classList.remove('is-in'); setTimeout(() => wrap.remove(), 220); release(); }
  const box = wrap.querySelector('.pl-list'), note = wrap.querySelector('.ss2-note');
  const row = (k, name, on, priv, count) => `<label class="pl-row"><input type="checkbox" data-pl="${k}"${on ? ' checked' : ''}><span class="pl-box" aria-hidden="true">${icon('check', 14)}</span>
      <span class="pl-name">${escapeHtml(name)}</span><span class="pl-meta">${priv === 'public' ? globe : lock}${count != null ? ` ${count}` : ''}</span></label>`;
  const form = wrap.querySelector('.pl-new'), add = wrap.querySelector('.pl-add');
  add.onclick = () => { add.hidden = true; form.hidden = false; form.querySelector('input').focus(); };
  let lists = [];
  const paint = () => { box.innerHTML = (film ? '' : row('saved', 'Saved', !!post.saved, 'private')) + lists.map((l) => row(l.id, l.name, l.has, l.privacy, l.count)).join(''); };
  try { lists = (await window.apiRequest(`/api/playlists?${film ? 'film' : 'post'}=${post.id}`)).playlists || []; paint(); if (film && !lists.length) add.click(); }
  catch (e) { box.innerHTML = '<p class="ss2-none">Your playlists didn’t load. Try again.</p>'; }
  box.addEventListener('change', async (e) => {
    const c = e.target.closest('[data-pl]'); if (!c) return; const on = c.checked; const k = c.dataset.pl; c.disabled = true;
    try {
      if (k === 'saved') { const r = await window.apiRequest(`/api/posts/${post.id}/save`, { method: 'POST' }); post.saved = !!r.saved; c.checked = post.saved; }
      else if (on) await window.apiRequest(`/api/playlists/${k}/items`, { method: 'POST', body: JSON.stringify({ [key]: post.id }) });
      else await window.apiRequest(`/api/playlists/${k}/${film ? 'films' : 'items'}/${post.id}`, { method: 'DELETE' });
      const l = lists.find((x) => String(x.id) === k); if (l) { l.has = on; l.count += on ? 1 : -1; }
      note.textContent = c.checked ? `Saved to ${k === 'saved' ? 'Saved' : l.name}` : `Removed from ${k === 'saved' ? 'Saved' : l.name}`;
    } catch (x) { c.checked = !on; note.textContent = x.message || 'That didn’t save. Try again.'; }
    c.disabled = false;
  });
  form.addEventListener('submit', async (e) => { e.preventDefault(); const name = form.querySelector('input').value.trim(); if (!name) return;
    try { const r = await window.apiRequest('/api/playlists', { method: 'POST', body: JSON.stringify({ name, privacy: form.querySelector('select').value, [key]: post.id }) });
      lists.unshift(r.playlist); paint(); form.hidden = true; add.hidden = false; form.querySelector('input').value = ''; note.textContent = `Saved to ${r.playlist.name}`; }
    catch (x) { note.textContent = x.message || 'That didn’t work. Try again.'; } });
  wrap.addEventListener('click', (e) => { if (e.target === wrap || e.target.closest('.ss2-x')) close(); });
}
