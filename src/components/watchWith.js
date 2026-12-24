// watchWith.js — real people who'd watch this (founder 12-24): one quiet row above a film's reviews and under a post, and "Find someone new" in Watch
// together. A tap opens one person at a time. Faces and names only for members in matching (server: discovery.js /watch-with); everyone else sees
// nameless cards that lead to meet.html, where they join in.
'use strict';

import '../../person.js';
import { icon } from '../lib/icons.js';
import { escapeHtml as esc } from '../lib/util.js';
import { lockScroll } from '../lib/scrollLock.js';

const fetchFor = (id, ask, one) => window.apiRequest(`/api/discover/watch-with?${id ? `film=${Number(id)}` : ''}${ask ? '&ask=1' : ''}${one ? `&first=${encodeURIComponent(one)}` : ''}`).catch(() => null);
const track = (step, from) => { try { window.trackEvent && window.trackEvent('meet_step', { step, from }); } catch (e) { /* best effort */ } };
const first = (n) => String(n || '').trim().split(' ')[0];
const meetUrl = (film, from) => `/meet.html?${film && film.id ? `film=${Number(film.id)}&` : ''}from=${from}`;

// Someone without a photo still looks like someone: their picture or initial in front, the films they love behind it (founder 12-24: a film's poster
// filling the card looked like a film, not a person). Shared look: style.css .pa, social.html personArt().
const { art, stage } = window.heraePerson;   // person.js: imported above
const face = (p, k = 0) => art(p, { k, lazy: true, cls: 'ww-pic' });
const BUDDY = 'Looking for a watch buddy';   // when they wrote nothing: true of everyone in matching
const tags = (p, n = 2) => { const g = (p.genres || p.tags || []).slice(0, n); return g.length ? `<span class="ww-tags">${g.map((x) => `<i>${esc(x)}</i>`).join('')}</span>` : ''; };
const now = (p) => (p.online ? '<em class="ww-now">Here now</em>' : '');
function photos(root, list) {
  root.querySelectorAll('[data-ph]').forEach((el) => { const p = list[Number(el.dataset.ph)]; if (!p || !p.photo || el.dataset.on) return; el.dataset.on = '1';
    window.apiImage(p.photo).then((u) => { const box = el.querySelector('.ww-pic'); if (!u || !box) return; const i = new Image(); i.alt = p.name; i.onload = () => { box.className = 'ww-pic'; box.replaceChildren(i); }; i.src = u; }).catch(() => {}); });
}

/** The row. `place(section)` puts it on the page; nothing is added when there's nobody to show. */
export async function mountWatchWith({ film = null, from = 'film', place }) {
  const d = await fetchFor(film && film.id); const known = !!(d && d.cards && d.cards.length), list = known ? d.cards : (d && d.people) || [];
  if (list.length < 2) return null;
  const sec = document.createElement('section'); sec.className = 'ww'; sec.id = 'watch-with'; sec.setAttribute('aria-label', 'People to watch with');
  sec.innerHTML = `<div class="ww-head"><h2>${film ? 'Watch it with someone here' : 'Watch with someone here'}</h2><p>${known ? 'Pick someone. If they say yes too, you can chat.' : 'Real members looking for someone to watch with.'}</p></div>
    <div class="ww-row">${list.map((p, i) => `<button type="button" class="ww-card${known ? '' : ' ww-anon'}" data-ph="${i}" aria-label="${esc(known ? `${p.name}. ${p.why}` : p.line)}">${face(p, i)}${known ? now(p) : ''}
      <span class="ww-txt"><b>${esc(p.name || p.line)}</b>${known ? `<small>${esc(p.say || BUDDY)}</small>` : `<small>${esc(p.name ? p.say || p.line : BUDDY)}</small>`}${p.why && (known || !/^Into /.test(p.line)) ? `<span class="ww-tag">${esc(p.why)}</span>` : ''}${tags(p)}</span></button>`).join('')}</div>`;
  sec.addEventListener('click', (e) => { const b = e.target.closest('.ww-card'); if (!b) return;
    if (known) openFindSheet({ film, from, cards: list, at: Number(b.dataset.ph) }); else openFindSheet({ film, from }); });
  place(sec); photos(sec, list); return sec;
}

/** One person at a time. */
export async function openFindSheet({ film = null, from = 'sheet', cards = null, at = 0, over = false, ask = '', who = '' } = {}) {
  if (document.querySelector('.ww-wrap')) return;
  const wrap = document.createElement('div'); wrap.className = `ss2-wrap ww-wrap${over ? ' is-over' : ''}`;
  wrap.innerHTML = `<div class="ss2 ww-sheet" role="dialog" tabindex="-1" aria-modal="true" aria-label="Find someone to watch with"><div class="rl-grab" aria-hidden="true"></div>
    <div class="ss2-head"><b>${film && film.title ? `Watch <i>${esc(film.title)}</i>` : 'Find someone to watch with'}</b><button type="button" class="ss2-x" aria-label="Close">${icon('x', 20)}</button></div>
    <div class="ww-body" aria-live="polite"><span class="rl-spin dark" aria-hidden="true"></span></div></div>`;
  document.body.appendChild(wrap); requestAnimationFrame(() => wrap.classList.add('is-in'));
  const back = document.activeElement, release = lockScroll(() => close());
  function close() { wrap.classList.remove('is-in'); setTimeout(() => wrap.remove(), 220); release(); document.removeEventListener('keydown', key); if (back && back.focus) back.focus(); }
  const key = (e) => { if (e.key === 'Escape') close(); }; document.addEventListener('keydown', key);
  const body = wrap.querySelector('.ww-body'); wrap.querySelector('.ww-sheet').focus({ preventScroll: true });
  let list = cards, i = at, ready = true, step = () => {}; const asked = new Set();
  const land = () => { const k = list.findIndex((p) => (ask ? p.username === ask : who && p.name === who)); i = Math.max(0, k); show(); if (ask && k >= 0) body.querySelector('.ww-go').click(); };   // back from sign-up or their card: on the person they tapped, the ask sent
  if (!list) { const d = await fetchFor(film && film.id, true, ask); if (!wrap.isConnected) return;
    if (!d) { body.innerHTML = '<p class="ww-say">That didn’t load. Check your connection and try again.</p>'; return; }
    if (!d.cards.length) nameless(d.people || []); else { list = d.cards; ready = d.ready !== false; } }
  const left = () => list.filter((p) => !asked.has(p.username)).length;
  const next = () => { for (let n = 0; n < list.length; n++) { i = (i + 1) % list.length; if (!asked.has(list[i].username)) return show(); } none(); };
  function show() { const p = list[i], n = first(p.name), films = (p.films || []).filter((x) => !film || x.title !== film.title).slice(0, 2); track('card', from);
    body.innerHTML = `<div class="ww-one"><div class="ww-pic"></div>${now(p)}<div class="ww-txt"><h3>${esc(p.name)}</h3><p>${esc(p.say || BUDDY)}</p><span class="ww-tag">${esc(p.why)}</span></div></div>
      ${films.length ? `<div class="ww-films">${films.map((x) => `<figure><img src="${esc(x.poster)}" alt="" loading="lazy"><figcaption><small>${x.loves ? 'Loves' : 'Wants to watch'}</small>${esc(x.title)}</figcaption></figure>`).join('')}</div>` : ''}
      ${[...(p.genres || []), ...(p.more || [])].length ? `<div class="ww-chips">${[...(p.genres || []), ...(p.more || [])].slice(0, 6).map((x) => `<span>${esc(x)}</span>`).join('')}</div>` : ''}<button type="button" class="btn btn-primary ww-go">Ask ${esc(n)} to watch</button>${left() > 1 ? '<button type="button" class="btn btn-ghost ww-next">Someone else</button>' : ''}<p class="ww-msg" role="status"></p>`;
    step = stage(body.querySelector('.ww-one .ww-pic'), p, { photos: p.photos || (p.photo ? [p.photo] : []) }); }
  function none() { body.innerHTML = '<p class="ww-say"><b>That’s everyone for now</b>New people join every week.</p><a class="btn btn-ghost" href="/social.html#parties">See watch parties</a>'; }
  // One tap and they see who these people are (as on meet.html): the names were promised to adults who are looking too
  function nameless(people) {
    if (!people.length) return none();
    body.innerHTML = `<div class="ww-row ww-still">${people.slice(0, 3).map((p, k) => `<div class="ww-card" data-ph="${k}">${face(p, k)}<span class="ww-txt"><b>${esc(p.name || p.line)}</b>${tags(p, 1)}</span></div>`).join('')}</div>
      <p class="ww-say">Real members, looking for someone to watch with too.</p><button type="button" class="btn btn-primary ww-adult">I’m 18 or older, show me who</button><p class="ww-msg" role="status"></p>`; photos(body, people); }
  body.addEventListener('click', async (e) => {
    const one = e.target.closest('.ww-one'); if (one) { const r = one.getBoundingClientRect(); return step(e.clientX < r.left + r.width / 2 ? -1 : 1); }   // round their photos and films
    if (e.target.closest('.ww-next')) return next();
    const yes18 = e.target.closest('.ww-adult');
    if (yes18) { yes18.disabled = true; track('who', from);
      try { await window.apiRequest('/api/profile/watch', { method: 'PUT', body: JSON.stringify({ confirm_adult: true }) }); const d = await fetchFor(film && film.id, true);
        if (!d) throw new Error('That didn’t load. Try again.'); if (!d.cards.length) return none(); list = d.cards; ready = d.ready !== false; return land();
      } catch (x) { yes18.disabled = false; body.querySelector('.ww-msg').textContent = x.message || 'That didn’t work. Try again.'; return; } }
    const b = e.target.closest('.ww-go'); if (!b) return; const p = list[i], n = esc(first(p.name)); b.disabled = true; track('yes', from);
    if (!ready) { const u = new URL(location.href); u.hash = ''; for (const [k, v] of [['do', 'ask'], ['who', p.username], ['wf', film && film.id ? String(film.id) : '']]) u.searchParams.set(k, v);
      location.href = `${meetUrl(film, from)}&yes=${encodeURIComponent(p.username)}&back=${encodeURIComponent(u.pathname + u.search)}`; return; }   // their own photo and line first, then this yes goes out (meet.html)
    try { const r = await window.apiRequest('/api/discover/interest', { method: 'POST', body: JSON.stringify({ username: p.username, film: film && Number(film.id) || undefined }) }); asked.add(p.username); track(r.matched ? 'matched' : 'sent', from);
      const more = left() ? '<button type="button" class="btn btn-ghost ww-next">Ask someone else too</button>' : '';
      body.innerHTML = r.matched ? `<p class="ww-say"><b>You and ${n} both said yes</b>${r.why && r.why.length ? `${esc(r.why.join('. '))}.` : 'Say hi and pick a time.'}</p><a class="btn btn-primary" href="/social.html#chats${r.conversationId ? `/${encodeURIComponent(r.conversationId)}` : ''}">Say hi to ${n}</a>${more}`
        : `<p class="ww-say"><b>Your yes to ${n} is in</b>We tell them someone wants to watch. If they say yes too, you both find out and the chat opens.</p>${more || '<button type="button" class="btn btn-primary ww-done">Done</button>'}`;
      document.querySelectorAll('#watch-with .ww-card').forEach((c) => { if (c.dataset.ph === String(i) && cards) c.classList.add('is-asked'); });
    } catch (x) { b.disabled = false; body.querySelector('.ww-msg').textContent = x.message || 'That didn’t send. Try again.'; } });
  wrap.addEventListener('click', (e) => { if (e.target === wrap || e.target.closest('.ss2-x, .ww-done')) close(); });
  if (list) land();
}

// Back where they were, finishing what they tapped (founder 12-24): ?do=find (a people card, before they had an account) opens this sheet, on the person if
// that card had a name; ?do=ask (their photo and line are in now, meet.html) sends the ask here. Read at load: the page clears `do` itself.
const came = new URLSearchParams(location.search), todo = came.get('do');
export async function resume() {
  if (resume.done || !/^(find|ask)$/.test(todo || '') || !(window.getAuth && window.getAuth())) return; resume.done = true;
  const u = new URL(location.href); for (const k of ['do', 'who', 'wf']) u.searchParams.delete(k); history.replaceState(history.state, '', u);
  const id = Number(came.get('wf') || (/movie\.html$|^\/film\//.test(location.pathname) && (came.get('id') || (/^\/film\/(\d+)/.exec(location.pathname) || [])[1])) || 0);
  const film = id ? await fetch(`/api/public/film/${id}`).then((r) => r.json()).then((d) => ({ id, title: d.recommendation.title })).catch(() => ({ id })) : null;
  if (window.heraeSeeded) await window.heraeSeeded;
  // the sign-up said "you confirm you’re 18 or older" above its button (signup.html): not asked twice
  try { if (todo === 'find' && sessionStorage.getItem('herae_meet_adult') === '1') { sessionStorage.removeItem('herae_meet_adult'); await window.apiRequest('/api/profile/watch', { method: 'PUT', body: JSON.stringify({ confirm_adult: true }) }); } } catch (e) { /* asked in the sheet then */ }
  openFindSheet({ film, from: todo === 'ask' ? 'back' : 'signup', ask: todo === 'ask' ? came.get('who') || '' : '', who: todo === 'find' ? came.get('who') || '' : '' });
}

