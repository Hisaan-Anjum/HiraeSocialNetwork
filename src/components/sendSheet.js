// sendSheet.js — send a post or a reel to someone in Herae's messages (founder 12-14: "allow sharing posts and reels to other
// people in messages"), or copy its link, or hand it to another app. The people are your conversations (friends and matches:
// the server only lets you message those), most recent first; one tap sends the post's link with a short note.
'use strict';

import { icon } from '../lib/icons.js';
import { escapeHtml } from '../lib/util.js';
import { lockScroll } from '../lib/scrollLock.js';

export async function openSendSheet(post, { over = false, note: privacy = '' } = {}) {   // privacy: who can open the link (posts' own note)
  if (!post || !post.id || document.querySelector('.ss2-wrap')) return;
  const url = `${location.origin}/post.html?type=post&id=${post.id}`;
  const wrap = document.createElement('div'); wrap.className = `ss2-wrap${over ? ' is-over' : ''}`;
  wrap.innerHTML = `<div class="ss2" role="dialog" aria-label="Send"><div class="rl-grab" aria-hidden="true"></div>
    <div class="ss2-head"><b>Send to</b><button type="button" class="ss2-x" aria-label="Close">${icon('x', 20)}</button></div>
    <div class="ss2-people"><span class="rl-spin dark" aria-hidden="true"></span></div>
    <div class="ss2-row"><button type="button" class="ss2-opt" data-ss="copy">${icon('link', 20)}<span>Copy link</span></button>
      ${navigator.share ? `<button type="button" class="ss2-opt" data-ss="apps">${icon('share', 20)}<span>Other apps</span></button>` : ''}</div>
    <p class="ss2-note" role="status">${escapeHtml(privacy || '')}</p></div>`;
  document.body.appendChild(wrap); requestAnimationFrame(() => wrap.classList.add('is-in'));
  const release = lockScroll(() => close());
  function close() { wrap.classList.remove('is-in'); setTimeout(() => wrap.remove(), 220); release(); }
  const note = wrap.querySelector('.ss2-note');
  const people = wrap.querySelector('.ss2-people');
  try {
    const { conversations = [] } = await window.apiRequest('/api/chats');
    people.innerHTML = conversations.length ? conversations.slice(0, 12).map((c) => `<button type="button" class="ss2-person" data-chat="${Number(c.id)}">
        ${c.with.avatarUrl ? `<img src="${escapeHtml(window.mediaUrl(c.with.avatarUrl))}" alt="">` : `<span class="ss2-av">${escapeHtml((c.with.name || c.with.username || '?')[0].toUpperCase())}</span>`}
        <span class="ss2-name">${escapeHtml(c.with.name || c.with.username)}</span><span class="ss2-sent" hidden>${icon('check', 14)} Sent</span></button>`).join('')
      : '<p class="ss2-none">When you have a friend or a match on Herae, you can send them posts here.</p>';
  } catch (e) { people.innerHTML = '<p class="ss2-none">Your conversations didn’t load. Copy the link instead.</p>'; }
  wrap.addEventListener('click', async (e) => {
    if (e.target === wrap || e.target.closest('.ss2-x')) { close(); return; }
    const who = e.target.closest('[data-chat]');
    if (who && !who.classList.contains('is-sent')) {
      who.disabled = true;
      const text = `Look at this on Herae: ${url}`;
      try { await window.apiRequest(`/api/chats/${who.dataset.chat}/messages`, { method: 'POST', body: JSON.stringify({ body: text }) });
        who.classList.add('is-sent'); who.querySelector('.ss2-sent').hidden = false; note.textContent = ''; }
      catch (x) { who.disabled = false; note.textContent = x.message || 'That didn’t send. Try again.'; }
      return;
    }
    const opt = e.target.closest('[data-ss]'); if (!opt) return;
    if (opt.dataset.ss === 'copy') { try { await navigator.clipboard.writeText(url); note.textContent = 'Link copied.'; } catch (x) { note.textContent = url; } }
    else if (opt.dataset.ss === 'apps') { try { await navigator.share({ url }); close(); } catch (x) { /* closed */ } }
  });
}
