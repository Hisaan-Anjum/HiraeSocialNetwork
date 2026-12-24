// playlists.js — playlists.html (founder 12-15, YouTube's Library): your playlists as cards (cover, name, how many, private
// or public); ?id=N one playlist: its cover, Play all (in Reels, in this order), and its posts — each only if you may see it.
'use strict';

import { icon } from '../lib/icons.js';
import { escapeHtml } from '../lib/util.js';
import { renderPostCard, attachPostCardHandlers } from '../components/postCard.js';
import { attachPostActionHandlers } from '../components/postActions.js';
import { openReels } from '../components/reels.js';

const { requireAuth, apiRequest } = window;
requireAuth();
const root = document.getElementById('plRoot');
const id = Number(new URLSearchParams(location.search).get('id')) || 0;
const cover = (u) => (u ? `<img src="${escapeHtml(window.mediaUrl ? window.mediaUrl(u) : u)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<span class="pl-ph">${icon('play', 26)}</span>`);

async function library() {
  document.title = 'Playlists — Herae';
  root.innerHTML = `<div class="tg-head"><div class="page-title">Playlists</div><div class="page-sub">Films, posts and reels you saved, in your own lists.</div></div><div class="pl-grid"><span class="rl-spin dark"></span></div>`;
  let lists = []; try { lists = (await apiRequest('/api/playlists')).playlists || []; } catch (e) { /* below */ }
  root.querySelector('.pl-grid').innerHTML = `<a class="pl-card" href="tag.html?saved=1"><span class="pl-cover is-saved">${icon('bookmark', 28)}</span><b>Saved</b><small>Private</small></a>`
    + lists.map((l) => `<a class="pl-card" href="playlists.html?id=${l.id}"><span class="pl-cover">${cover(l.cover)}<i>${l.count}</i></span><b>${escapeHtml(l.name)}</b><small>${l.privacy === 'public' ? 'Public' : 'Private'} · ${l.count} saved</small></a>`).join('')
    + (lists.length ? '' : `<p class="pl-hint">On any film tap Add to…, on any post or reel tap ${icon('bookmark', 14)} Save, then pick or make a playlist.</p>`);
}

async function one() {
  let r; try { r = await apiRequest(`/api/playlists/${id}`); } catch (e) { root.innerHTML = `<div class="gr-empty">${icon('lock', 26)}<b>This playlist isn’t available</b><span>It may be private, or gone.</span><a class="btn btn-primary" href="playlists.html">Your playlists</a></div>`; return; }
  const l = r.playlist, posts = r.posts || [], films = r.films || [], n = posts.length + films.length; document.title = `${l.name} — Herae`;
  const first = posts.find((p) => (p.media || []).some((m) => m.kind === 'video' || m.kind === 'photo') || (p.embeds || []).length);
  const pic = first ? ((first.media || []).find((m) => m.kind === 'video') || {}).posterUrl || ((first.embeds || []).find((e) => e.p === 'youtube') ? (({ id, tall }) => `https://i.ytimg.com/vi/${id}/${tall ? 'oardefault' : 'hqdefault'}.jpg`)(first.embeds.find((e) => e.p === 'youtube')) : ((first.media || [])[0] || {}).url) : films[0] ? films[0].posterUrl : null;
  root.innerHTML = `<section class="pl-hero"><span class="pl-cover big">${cover(pic)}</span><div><div class="page-title">${escapeHtml(l.name)}</div>
      <div class="page-sub">${escapeHtml(l.owner.name)} · ${n} saved · ${l.privacy === 'public' ? 'Public' : 'Private'}</div>
      <div class="pl-acts">${posts.length ? `<button type="button" class="btn btn-primary" data-pl="play">${icon('play', 16)} Play all</button>` : films.length ? `<a class="btn btn-primary" href="find.html?like=${films[0].id}">${icon('sparkle', 16)} Find one like these</a>` : ''}
      ${l.mine ? `<button type="button" class="btn btn-ghost" data-pl="priv">${l.privacy === 'public' ? 'Make private' : 'Make public'}</button><button type="button" class="btn btn-ghost" data-pl="del">Delete</button>` : ''}
      ${l.privacy === 'public' ? `<button type="button" class="btn btn-ghost" data-pl="copy">${icon('link', 16)} Copy link</button>` : ''}</div><p class="pl-note" role="status"></p></div></section>
    ${films.length ? `<div class="pl-films">${films.map((f) => `<div class="pl-film"><a href="movie.html?id=${f.id}">${f.posterUrl ? `<img src="${escapeHtml(window.mediaUrl ? window.mediaUrl(f.posterUrl) : f.posterUrl)}" alt="" loading="lazy">` : `<span class="pl-ph">${icon('film', 26)}</span>`}<b>${escapeHtml(f.title)}</b><small>${f.releaseYear || ''}</small></a>${l.mine ? `<button type="button" data-out="${f.id}" aria-label="Take ${escapeHtml(f.title)} out">${icon('x', 16)}</button>` : ''}</div>`).join('')}</div>` : ''}
    <div class="tg-feed feed-list">${posts.length ? posts.map(renderPostCard).join('') : films.length ? '' : `<div class="gr-empty">${icon('bookmark', 26)}<b>Nothing here yet</b><span>Save a film, post or reel to this playlist.</span></div>`}</div>`;
  const feed = root.querySelector('.tg-feed'); attachPostCardHandlers(feed); attachPostActionHandlers(feed);
  root.querySelector('.pl-films')?.addEventListener('click', async (e) => { const b = e.target.closest('[data-out]'); if (!b) return; b.disabled = true;
    try { await apiRequest(`/api/playlists/${id}/films/${b.dataset.out}`, { method: 'DELETE' }); one(); } catch (x) { b.disabled = false; root.querySelector('.pl-note').textContent = x.message; } });
  root.querySelector('.pl-hero').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-pl]'); if (!b) return; const note = root.querySelector('.pl-note');
    if (b.dataset.pl === 'play') openReels(null, null, { list: posts });
    else if (b.dataset.pl === 'copy') { try { await navigator.clipboard.writeText(location.href); note.textContent = 'Link copied. People signed in to Herae can open it.'; } catch (x) { note.textContent = location.href; } }
    else if (b.dataset.pl === 'priv') { try { await apiRequest(`/api/playlists/${id}`, { method: 'PATCH', body: JSON.stringify({ privacy: l.privacy === 'public' ? 'private' : 'public' }) }); one(); } catch (x) { note.textContent = x.message; } }
    else if (b.dataset.pl === 'del' && window.confirm(`Delete “${l.name}”? What’s in it stays on Herae.`)) { try { await apiRequest(`/api/playlists/${id}`, { method: 'DELETE' }); location.href = 'playlists.html'; } catch (x) { note.textContent = x.message; } }
  });
}
(id ? one : library)();
