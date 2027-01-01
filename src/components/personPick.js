// personPick.js — who you watch with, as a name inside the sentence that you tap to change (founder 12-22).
// One choice for the whole site (localStorage herae_with): Home's "Watch with X tonight?", the paste-a-link box and the
// watch sheet on films and reels all start with the person picked last.
import { escapeHtml as esc, formatRelative } from '../lib/util.js';
import { renderAvatar } from './avatar.js';
import { icon } from '../lib/icons.js';
import { lockScroll } from '../lib/scrollLock.js';
import { aboveKeyboard } from '../lib/aboveKeyboard.js';

const KEY = 'herae_with';
export const chosenWith = () => { try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; } };
export const chooseWith = (u) => { try { if (u) localStorage.setItem(KEY, u); } catch (e) { /* private mode */ } if (u) dispatchEvent(new CustomEvent('herae-with', { detail: u })); };
let list = null;
// friends, as the server sorts them: watching with you now, online, last night together, newest
export const watchPeople = () => (list ||= Promise.resolve(window.getContacts ? window.getContacts() : {}).then((r) => (r && r.contacts) || []).catch(() => []));
export const isGuestName = (u) => /^friend\d*(_\w{4})?$/.test(u || '');
export const shownName = (u) => (isGuestName(u) ? 'your person' : u);
// the person picked last if still a friend, else `fallback`, else the top friend
export async function defaultWith(fallback) {
  const ps = await watchPeople(); const has = (u) => u && ps.some((p) => p.username === u);
  return has(chosenWith()) ? chosenWith() : has(fallback) ? fallback : fallback || (ps[0] && ps[0].username) || '';
}
const status = (c) => (c.watchingWithMe ? 'Watching with you now' : c.online ? 'Online now' : c.lastNight ? `Watched ${formatRelative(c.lastNight)}` : 'No nights yet');

/** The tappable name. `onPick(username)` runs after a change; `light` for a name on a pink card. */
export function personPick(people, current, onPick, { light = false } = {}) {
  const el = document.createElement('span'); el.className = `pp${light ? ' pp-light' : ''}`;
  el.innerHTML = `<button type="button" class="pp-name" aria-haspopup="dialog"><span class="pp-n"></span>${icon('chevronDown', 16)}</button>`;
  const btn = el.firstElementChild;
  const paint = () => { btn.firstElementChild.textContent = shownName(current); btn.setAttribute('aria-label', `Watching with ${shownName(current)}. Tap to change`); };
  btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation();
    openPeople(people, current, (u) => { chooseWith(u); btn.focus({ preventScroll: true }); }); });
  // every picker on the page follows one pick (Home's card and the paste-a-link box)
  addEventListener('herae-with', (e) => { if (!el.isConnected || e.detail === current || !people.some((c) => c.username === e.detail)) return; current = e.detail; paint(); onPick && onPick(current); });
  paint();
  return el;
}

// The modal (founder 12-22: "a modal with searchable lazy loaded contacts"), in the watch sheet's own look (ss2).
// shortcut: friends come in one request and appear 20 at a time as you scroll; page the request itself if anyone has thousands.
function openPeople(people, current, done) {
  if (document.querySelector('.pp-wrap')) return;
  const wrap = document.createElement('div'); wrap.className = 'ss2-wrap pp-wrap';
  wrap.innerHTML = `<div class="ss2 pp-sheet" role="dialog" aria-modal="true" aria-label="Watch with"><div class="rl-grab" aria-hidden="true"></div>
    <div class="ss2-head"><b>Watch with…</b><button type="button" class="ss2-x" aria-label="Close">${icon('x', 20)}</button></div>
    <label class="ss2-search">${icon('search', 18)}<input type="search" placeholder="Search your friends" aria-label="Search your friends" autocomplete="off"></label>
    <div class="pp-list" role="listbox" aria-label="Your friends"></div>
    <button type="button" class="pp-opt pp-new"><span class="pp-plus">${icon('link', 18)}</span><span class="pp-txt"><b>Someone new</b><small>Send them your link: they join in one tap</small></span></button>
    <p class="pp-msg" role="status" hidden></p></div>`;
  document.body.append(wrap); requestAnimationFrame(() => wrap.classList.add('is-in'));
  const list = wrap.querySelector('.pp-list'), input = wrap.querySelector('input'), PAGE = 20; let shown = people, n = 0;
  const row = (c) => `<button type="button" class="pp-opt" role="option" aria-selected="${c.username === current}" data-u="${esc(c.username)}">
      <span class="pp-av${c.online || c.watchingWithMe ? ' is-on' : ''}">${renderAvatar(c, { size: 'sm' })}</span>
      <span class="pp-txt"><b>${esc(isGuestName(c.username) ? 'Your guest' : c.username)}</b><small>${esc(status(c))}</small></span>${c.username === current ? `<span class="pp-tick">${icon('check', 18)}</span>` : ''}</button>`;
  const io = new IntersectionObserver((es) => es.forEach((en) => { if (en.isIntersecting) { io.unobserve(en.target); more(); } }), { root: list, rootMargin: '160px' });
  function more() { list.querySelector('.pp-end')?.remove(); const next = shown.slice(n, n + PAGE); n += next.length;
    list.insertAdjacentHTML('beforeend', next.map(row).join('') + (n < shown.length ? '<i class="pp-end" aria-hidden="true"></i>' : ''));
    const end = list.querySelector('.pp-end'); if (end) io.observe(end); }
  function show(q) { const t = q.trim().toLowerCase().replace(/^@/, ''); n = 0;
    shown = t ? people.filter((c) => c.username.toLowerCase().includes(t) || (c.displayName || '').toLowerCase().includes(t)) : people;
    list.innerHTML = shown.length ? '' : `<p class="ss2-none">${t ? `None of your friends is called “${esc(t)}”. Someone new? Send them your link below.` : 'No friends yet. Send someone your link below.'}</p>`;
    if (shown.length) more(); }
  let qT = 0; input.addEventListener('input', () => { clearTimeout(qT); qT = setTimeout(() => show(input.value), 100); });
  const release = lockScroll(() => close()); aboveKeyboard(wrap);
  function close() { io.disconnect(); wrap.classList.remove('is-in'); setTimeout(() => wrap.remove(), 220); release(); document.removeEventListener('keydown', key, true); }
  const key = (e) => { if (e.key === 'Escape') close(); }; document.addEventListener('keydown', key, true);
  wrap.addEventListener('click', async (e) => {
    if (e.target === wrap || e.target.closest('.ss2-x')) return close();
    const o = e.target.closest('.pp-opt'); if (!o) return;
    if (o.dataset.u) { close(); if (o.dataset.u !== current) done(o.dataset.u); return; }
    const msg = wrap.querySelector('.pp-msg'); msg.hidden = false;   // someone new: their own invite link, shared or copied
    try { const inv = await window.getMyInvite(); const text = `Watch something with me on Herae: ${inv.url}`;
      if (navigator.share) { try { await navigator.share({ title: 'Herae', text }); } catch (y) { if (y && y.name === 'AbortError') { msg.hidden = true; return; } } }
      else await navigator.clipboard.writeText(text);
      msg.textContent = navigator.share ? 'Sent. Most who join do it within the hour, so stay close: Herae tells you the moment they’re here.' : 'Link copied. Send it to them now if they’re around: most who join do it within the hour, and Herae tells you the moment they’re here.';
      try { window.trackEvent && window.trackEvent('partner_invite_sent', { via: navigator.share ? 'share' : 'copy' }); } catch (y) { /* fine */ }
    } catch (y) { msg.textContent = 'Your link didn’t load. Open My friends to copy it.'; }
  });
  show('');
  if (matchMedia('(hover: hover)').matches) input.focus({ preventScroll: true });   // a phone keeps its keyboard down until they tap search
}
