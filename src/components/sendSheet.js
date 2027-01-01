// sendSheet.js — send a post or a reel to someone in Herae's messages (founder 12-14: "allow sharing posts and reels to other
// people in messages"), or copy its link, or hand it to another app. The people are your conversations (friends and matches:
// the server only lets you message those), most recent first; anyone else by their exact username, as a message request.
'use strict';

import { icon } from '../lib/icons.js';
import { escapeHtml } from '../lib/util.js';
import { lockScroll } from '../lib/scrollLock.js';
import { aboveKeyboard } from '../lib/aboveKeyboard.js';
import { chosenWith, chooseWith } from './personPick.js';
import { filmLink } from '../lib/shareFilm.js';

/** Watch together (founder 12-15: "replace all those watch together with something like the send overlay"): pick people,
 *  then Add to list (a film: your shared list with each) / Suggest in chat / Watch now (one person only: it starts the night). */
export function openWatchSheet({ film = null, url = '', over = false } = {}) {
  return openSendSheet(null, { over, watch: { film, url } });
}

// A laptop without the extension can't play it for two: that comes first (12-23: nobody who skipped it ever watched). A phone never sees this.
async function needsHerae(box) {
  if (window.HERAE_APP || /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)) return;
  const { detectExtension } = await import('./getStarted.js'); if (await detectExtension() || !box.isConnected) return;
  const p = document.createElement('div'); p.className = 'ss2-add'; p.innerHTML = '<p><b>1. Add Herae to Chrome</b>, about a minute. It keeps both screens in step.</p><a class="btn btn-primary" target="_blank" rel="noopener" href="https://chromewebstore.google.com/detail/kadhimjoddiaenogicbdnejoabdiimgn?utm_source=watch_sheet">Add to Chrome — free</a><p><b>2. Send your link</b></p>';
  box.prepend(p); box.querySelector('.ss2-invite').classList.replace('btn-primary', 'btn-ghost');
}
export async function openSendSheet(post, { over = false, film = null, note: privacy = film ? 'Anyone with the link can open it, no account needed.' : '', watch = null } = {}) {   // privacy: who can open the link (posts' own note); film: send a film instead of a post
  if ((!watch && !film && (!post || !post.id)) || document.querySelector('.ss2-wrap')) return;
  const url = film ? filmLink(film.id) : watch ? (watch.url || `${location.origin}/movie.html?id=${watch.film && watch.film.id}`) : `${location.origin}/post.html?type=post&id=${post.id}`;
  const wrap = document.createElement('div'); wrap.className = `ss2-wrap${over ? ' is-over' : ''}`;
  const what = watch ? escapeHtml((watch.film && watch.film.title) || 'this video') : '';
  wrap.innerHTML = `<div class="ss2" role="dialog" aria-label="${watch ? 'Watch together' : 'Send'}"><div class="rl-grab" aria-hidden="true"></div>
    <div class="ss2-head"><b>${watch ? `Watch <i>${what}</i> with…` : film ? `Send <i>${escapeHtml(film.title)}</i> to` : 'Send to'}</b><button type="button" class="ss2-x" aria-label="Close">${icon('x', 20)}</button></div>
    <label class="ss2-search">${icon('search', 18)}<input type="search" placeholder="Search" aria-label="Search people" autocomplete="off"></label>
    <div class="ss2-people"><span class="rl-spin dark" aria-hidden="true"></span></div>
    ${watch ? `<div class="ss2-acts" hidden>${watch.film && watch.film.id ? `<button type="button" class="ss2-act" data-wa="list">${icon('heart', 18)}<span>Add to list</span></button>` : ''}
      <button type="button" class="ss2-act" data-wa="suggest">${icon('chat', 18)}<span>Suggest in chat</span></button>
      <button type="button" class="ss2-act is-main" data-wa="now">${icon('play', 18)}<span>Watch now</span></button></div>`
    : '<form class="ss2-send" hidden><input type="text" maxlength="600" placeholder="Write a message…" aria-label="Write a message"><button type="submit" class="ss2-go">Send</button></form>'}
    ${watch ? `<button type="button" class="ss2-find" data-ss="find">${icon('users', 20)}<span><b>Find someone new</b>People here who’d watch this with you</span>${icon('chevronRight', 16)}</button>` : ''}
    <div class="ss2-row"><button type="button" class="ss2-opt" data-ss="copy">${icon('link', 20)}<span>Copy link</span></button>
      ${navigator.share ? `<button type="button" class="ss2-opt" data-ss="apps">${icon('share', 20)}<span>Other apps</span></button>` : ''}</div>
    <p class="ss2-note" role="status">${escapeHtml(privacy || '')}</p></div>`;
  document.body.appendChild(wrap); requestAnimationFrame(() => wrap.classList.add('is-in'));
  const release = lockScroll(() => close()); aboveKeyboard(wrap);
  function close() { wrap.classList.remove('is-in'); setTimeout(() => wrap.remove(), 220); release(); }
  const note = wrap.querySelector('.ss2-note');
  const people = wrap.querySelector('.ss2-people');
  // who: the people you talked to last first (conversations, most recent message first), then friends you haven't messaged yet;
  // a search over all of them; 16 at a time, more as you scroll
  let all = [], shown = [], n = 0; const PAGE = 16; const picked = new Map();   // chosen people, kept through search and scrolling
  const person = (x) => `<button type="button" class="ss2-person${picked.has(x.chat ? `c${x.chat}` : `u${x.username}`) ? ' is-picked' : ''}" ${x.chat ? `data-chat="${Number(x.chat)}"` : `data-user="${escapeHtml(x.username)}"`}>
      ${x.avatarUrl ? `<img src="${escapeHtml(window.mediaUrl(x.avatarUrl))}" alt="" loading="lazy">` : `<span class="ss2-av">${escapeHtml((x.name || x.username || '?')[0].toUpperCase())}</span>`}
      <span class="ss2-tick" aria-hidden="true">${icon('check', 14)}</span><span class="ss2-name">${escapeHtml(x.name || x.username)}</span>${x.stranger ? '<span class="ss2-req">Sends a request</span>' : ''}</button>`;
  const more = () => { const next = shown.slice(n, n + PAGE); n += next.length; people.querySelector('.ss2-end')?.remove();
    people.insertAdjacentHTML('beforeend', next.map(person).join('') + (n < shown.length ? '<i class="ss2-end" aria-hidden="true"></i>' : '')); const end = people.querySelector('.ss2-end'); if (end) io.observe(end); };
  const io = new IntersectionObserver((es) => es.forEach((en) => { if (en.isIntersecting) { io.unobserve(en.target); more(); } }), { root: people, rootMargin: '120px' });
  // Someone you don't know yet (founder 12-14): only when you type their EXACT username — no browsing strangers. The server
  // answers only for people who take message requests and haven't blocked you (the same "not found" otherwise); sending to
  // them opens a message request, as on Instagram.
  const found = new Map(); let qN = 0;
  const show = async (q) => { const t = q.trim().toLowerCase().replace(/^@/, ''); const my = ++qN;
    shown = t ? all.filter((x) => (x.name || '').toLowerCase().includes(t) || (x.username || '').toLowerCase().includes(t)) : all;
    if (/^[a-z0-9_.-]{3,40}$/.test(t) && !all.some((x) => x.username === t)) {
      if (!found.has(t)) found.set(t, window.apiRequest(`/api/chats/lookup/${encodeURIComponent(t)}`).then((u) => (u && u.username ? { username: u.username, name: u.name, avatarUrl: u.avatarUrl, stranger: true } : null)).catch(() => null));
      const u = await found.get(t); if (my !== qN) return; if (u) shown = [u, ...shown]; }
    n = 0;
    // founder 12-15 ("make searching easy"): your own people match any part of a name; someone new only by their exact username
    // (privacy: nobody can be found by guessing), so the hint says exactly that, and only once there is enough to search
    // nobody on Herae yet and they want to WATCH (12-19 panic mode: the film page's "Watch it together" ended here): their own link,
    // the guest link their person opens without an account, instead of a dead end
    if (!shown.length && !t && watch) { people.innerHTML = `<div class="ss2-none ss2-inv"><p><b>Watch it with your person.</b> Send them your link: they join in one tap, no account needed, and ${what} plays for both of you.</p>
      <button type="button" class="btn btn-primary ss2-invite">${navigator.share ? `${icon('share', 17)} Send my invite link` : `${icon('link', 17)} Copy my invite link`}</button><p class="ss2-inv-msg" role="status"></p></div>`; needsHerae(people.querySelector('.ss2-inv'));
      wrap.querySelector('.ss2-search').hidden = true; wrap.querySelector('.ss2-row').hidden = true; return; }   // nobody to search, and a film link alone starts nothing
    people.innerHTML = shown.length ? '' : `<p class="ss2-none">${!t ? `When you have a friend or a match on Herae, you can send them ${film ? 'films' : 'posts'} here.`
      : t.length < 3 ? 'Keep typing a name or a username…' : `No one called <b>@${escapeHtml(t)}</b> among your people. To send it to someone new, type their exact username (it's on their profile).`}</p>`; if (shown.length) more(); };
  try {
    const [chats, contacts] = await Promise.all([window.apiRequest('/api/chats').catch(() => ({})), window.getContacts ? window.getContacts().catch(() => ({})) : {}]);
    const seenU = new Set();
    for (const c of (chats && chats.conversations) || []) { seenU.add(c.with.username); all.push({ chat: c.id, username: c.with.username, name: c.with.name, avatarUrl: c.with.avatarUrl }); }
    for (const c of (contacts && contacts.contacts) || []) if (c.username && !seenU.has(c.username)) { seenU.add(c.username); all.push({ username: c.username, name: c.displayName || c.username, avatarUrl: c.avatarUrl || null }); }
    if (watch) { const w = chosenWith(), i = all.findIndex((x) => x.username === w); if (i > 0) all.unshift(...all.splice(i, 1)); }   // the person picked last, first
    show('');
  } catch (e) { people.innerHTML = '<p class="ss2-none">Your conversations didn’t load. Copy the link instead.</p>'; }
  people.addEventListener('click', async (e) => { if (!e.target.closest('.ss2-invite')) return; const msg = people.querySelector('.ss2-inv-msg');
    try { const inv = await window.getMyInvite(); const text = `Watch ${(watch.film && watch.film.title) || 'this'} with me on Herae: ${inv.url}`;
      if (navigator.share) { try { await navigator.share({ title: 'Herae', text }); } catch (x) { if (x && x.name === 'AbortError') return; } }
      else { await navigator.clipboard.writeText(text); }
      if (msg) msg.textContent = navigator.share ? 'Sent. When they join, the night opens.' : 'Link copied. Paste it in your chat with them: when they join, the night opens.';
      try { window.trackEvent && window.trackEvent('partner_invite_sent', { via: navigator.share ? 'share' : 'copy', from: 'watch_sheet' }); } catch (x) { /* fine */ }
    } catch (x) { if (msg) msg.textContent = 'Your link didn’t load. Open Friends to copy it.'; } });
  const form = wrap.querySelector('.ss2-send'), go = wrap.querySelector('.ss2-go'), acts = wrap.querySelector('.ss2-acts');
  const paintSend = () => { if (form) { form.hidden = !picked.size; go.textContent = picked.size > 1 ? `Send separately (${picked.size})` : 'Send'; }
    if (acts) { acts.hidden = !picked.size; acts.querySelector('[data-wa="now"]').hidden = picked.size !== 1; }   // watching now is with one person
    people.querySelectorAll('[data-chat], [data-user]').forEach((b) => { const k = b.dataset.chat ? `c${b.dataset.chat}` : `u${b.dataset.user}`; b.classList.toggle('is-picked', picked.has(k)); }); };
  // watching: the person picked last is already chosen, so "Watch now" with them is one tap; tap someone else to change (founder 12-22)
  if (watch && all[0] && (all.length === 1 || all[0].username === chosenWith())) { const x = all[0]; picked.set(x.chat ? `c${x.chat}` : `u${x.username}`, x.chat ? { chat: String(x.chat) } : { user: x.username }); paintSend(); }
  // a chat with each picked person (a friend you haven't messaged yet gets one; someone new, a message request)
  const chatOf = async (t) => t.chat || (await window.apiRequest(`/api/chats/with/${encodeURIComponent(t.user)}`, { method: 'POST' })).id;
  const userOf = (t) => t.user || (all.find((x) => String(x.chat) === String(t.chat)) || {}).username;
  const sent = (text) => { note.innerHTML = `${icon('check', 16)} ${escapeHtml(text)}`; note.classList.add('is-sent'); picked.clear(); paintSend();
    setTimeout(() => { close(); const t = document.createElement('div'); t.className = 'ss2-toast'; t.setAttribute('role', 'status'); t.innerHTML = `${icon('check', 16)} ${escapeHtml(text)}`;
      document.body.appendChild(t); setTimeout(() => t.remove(), 1800); }, 700); };
  if (acts) acts.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-wa]'); if (!b || !picked.size) return; const to = [...picked.values()]; const film = watch.film;
    acts.querySelectorAll('button').forEach((x) => { x.disabled = true; }); let bad = 0;
    const done = () => acts.querySelectorAll('button').forEach((x) => { x.disabled = false; });
    if (b.dataset.wa === 'list') {   // your list together with each of them
      for (const t of to) { try { await window.addToWatchlist(userOf(t), film.id); } catch (x) { bad++; } }
      done(); if (bad === to.length) { note.textContent = 'That didn’t add. Try again.'; return; }
      sent(to.length > 1 ? `On your lists with ${to.length - bad} people` : 'On your list together'); return; }
    if (b.dataset.wa === 'suggest') {
      if (to.length === 1 && film && film.id) {   // one chat: its own "Suggest a watch" form, this film already in it (when, and where)
        // right here, not a trip to the chat (founder 12-17: "so they can continue where they were")
        try { const id = await chatOf(to[0]); const p = all.find((x) => (to[0].chat && String(x.chat) === String(to[0].chat)) || x.username === userOf(to[0])) || {};
          const { suggestFilm } = await import('./suggestFilm.js'); done();
          if (await suggestFilm({ chatId: id, name: p.name || userOf(to[0]), film: { id: film.id, title: film.title, releaseYear: film.year || null } })) sent(`Suggested to ${p.name || userOf(to[0])}`); }
        catch (x) { done(); note.textContent = x.message || 'That didn’t open. Try again.'; } return; }
      const text = film ? `Watch ${film.title} together?\n${url}` : `Watch this together?\n${url}`;
      for (const t of to) { try { await window.apiRequest(`/api/chats/${await chatOf(t)}/messages`, { method: 'POST', body: JSON.stringify({ body: text }) }); } catch (x) { bad++; } }
      done(); if (bad === to.length) { note.textContent = 'That didn’t send. Try again.'; return; }
      sent(to.length - bad > 1 ? `Suggested to ${to.length - bad} people` : 'Suggested'); return; }
    // Watch now, with one person: where it plays (the film's services, or the video's own link), then the night starts
    const who = userOf(to[0]); done();
    const start = async (link) => { const { startTogether } = await import('./watchLink.js'); note.classList.remove('is-sent'); await startTogether(link, who, note); };
    if (!film || (/Android/i.test(navigator.userAgent) && !window.HERAE_APP)) { start(url); return; }   // Android's browser: the app comes first, no question about services it can't use yet
    try { const { recommendation: rec } = await window.getRecommendationById(film.id); const { openWatchPicker } = await import('../watchlist/providers.js');
      if (!(rec.watchLinks || []).some((l) => l && l.url)) { if (window.HERAE_APP) return void start(''); note.textContent = `We don’t have a link for ${film.title} yet. Suggest it in chat, and pick where to watch there.`; return; }
      openWatchPicker(rec, { onPick: (l) => start(l.url) }); } catch (x) { note.textContent = x.message || 'That didn’t open. Try again.'; }
  });
  if (form) form.addEventListener('submit', async (e) => { e.preventDefault(); if (!picked.size) return; go.disabled = true; go.textContent = 'Sending…';
    const words = form.querySelector('input').value.trim(); const text = words ? `${words}\n${url}` : url;   // the link becomes a card in the chat (social.js)
    let bad = 0;
    for (const t of picked.values()) {
      try { let id = t.chat; if (!id) { const c = await window.apiRequest(`/api/chats/with/${encodeURIComponent(t.user)}`, { method: 'POST' }); id = c.id; }   // a friend you haven't messaged yet
        await window.apiRequest(`/api/chats/${id}/messages`, { method: 'POST', body: JSON.stringify({ body: text }) }); } catch (x) { bad++; } }
    go.disabled = false;
    if (bad) { note.textContent = bad === picked.size ? 'That didn’t send. Try again.' : `Sent, but ${bad} didn’t go through.`; paintSend(); return; }
    note.innerHTML = `${icon('check', 16)} ${picked.size > 1 ? `Sent to ${picked.size} people` : 'Sent'}`; note.classList.add('is-sent'); const said = note.textContent.trim(); picked.clear(); paintSend();
    setTimeout(() => { close(); const t = document.createElement('div'); t.className = 'ss2-toast'; t.setAttribute('role', 'status'); t.innerHTML = `${icon('check', 16)} ${escapeHtml(said)}`;
      document.body.appendChild(t); setTimeout(() => t.remove(), 1800); }, 700); });
  let qT = 0; wrap.querySelector('.ss2-search input').addEventListener('input', (e) => { clearTimeout(qT); qT = setTimeout(() => show(e.target.value), 120); });
  wrap.addEventListener('click', async (e) => {
    if (e.target === wrap || e.target.closest('.ss2-x')) { close(); return; }
    // tap people to choose them (several at once, as on Instagram); a message and one Send for all of them
    const who = e.target.closest('[data-chat], [data-user]');
    if (who) { const k = who.dataset.chat ? `c${who.dataset.chat}` : `u${who.dataset.user}`;
      if (picked.has(k)) picked.delete(k); else picked.set(k, who.dataset.chat ? { chat: who.dataset.chat } : { user: who.dataset.user });
      who.classList.toggle('is-picked', picked.has(k)); who.setAttribute('aria-pressed', String(picked.has(k))); paintSend();
      if (watch && picked.size === 1) chooseWith(who.dataset.user || (all.find((x) => String(x.chat) === who.dataset.chat) || {}).username);   // remembered for the next watch
      return; }
    const opt = e.target.closest('[data-ss]'); if (!opt) return;
    if (opt.dataset.ss === 'find') { close(); const { openFindSheet } = await import('./watchWith.js'); setTimeout(() => openFindSheet({ film: watch.film, from: 'watch_sheet', over }), 230); return; }
    if (opt.dataset.ss === 'copy') { try { await navigator.clipboard.writeText(url); note.textContent = 'Link copied.'; } catch (x) { note.textContent = url; } }
    else if (opt.dataset.ss === 'apps') { try { await navigator.share({ ...(film ? { title: film.title } : {}), url }); close(); } catch (x) { /* closed */ } }
  });
}

// back from sign-up or from their card, to finish asking someone (watchWith.js resume)
if (/[?&]do=(find|ask)\b/.test(location.search)) import('./watchWith.js').then((m) => m.resume()).catch(() => {});
