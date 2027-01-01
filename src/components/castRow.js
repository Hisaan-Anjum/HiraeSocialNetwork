// castRow.js — the faces under a film's details, and everything each of them is in (founder 2027-01-02: "a left to right slider just below
// details of cast and clicking it opens all the films that that cast member has done, searchable, lazy loaded, recent and popular first").
'use strict';

import { icon } from '../lib/icons.js';
import { escapeHtml } from '../lib/util.js';
import { lockScroll } from '../lib/scrollLock.js';
import { aboveKeyboard } from '../lib/aboveKeyboard.js';
import { renderSimilarGrid } from './movieDetail.js';

const face = (p) => `<span class="cr-face">${p.pic ? `<img src="${escapeHtml(p.pic)}" alt="" loading="lazy">` : escapeHtml(p.name.split(' ').map((w) => w[0]).filter((c, i, l) => !i || i === l.length - 1).join('').toUpperCase())}</span>`;

export function castRow(cast) {
  if (!(cast || []).length) return '';
  return `<section class="cr"><div class="cr-head"><h2>Cast</h2><a href="/photo-credits.html">Photo credits</a></div>
    <div class="cr-row">${cast.map((p) => `<button type="button" class="cr-one" data-person="${escapeHtml(p.name)}" aria-label="Everything with ${escapeHtml(p.name)}">${face(p)}<span class="cr-name">${escapeHtml(p.name)}</span></button>`).join('')}</div></section>`;
}
document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-person]'); if (b) openPerson(b.dataset.person, b.querySelector('img')?.getAttribute('src') || null); });

function openPerson(name, pic) {
  if (document.querySelector('.ss2-wrap')) return;
  const first = escapeHtml(name), wrap = document.createElement('div'); wrap.className = 'ss2-wrap';
  wrap.innerHTML = `<div class="ss2 cr-sheet" role="dialog" aria-modal="true" aria-label="Everything with ${first}"><div class="rl-grab" aria-hidden="true"></div>
    <div class="cr-top">${face({ name, pic })}<div><h2>${first}</h2><p role="status"></p></div><button type="button" class="ss2-x" aria-label="Close">${icon('x', 20)}</button></div>
    <label class="ss2-search">${icon('search', 18)}<input type="search" placeholder="Search their films and shows" aria-label="Search films and shows with ${first}" autocomplete="off" enterkeyhint="search"></label>
    <div class="cr-list" tabindex="0" aria-label="Films and shows"><div class="movie-similar-grid"></div><div class="cr-end h-load" aria-hidden="true"></div></div></div>`;
  document.body.appendChild(wrap); requestAnimationFrame(() => wrap.classList.add('is-in'));
  const release = lockScroll(() => close()); aboveKeyboard(wrap);
  const close = () => { document.removeEventListener('keydown', key); wrap.classList.remove('is-in'); setTimeout(() => wrap.remove(), 220); release(); };
  const key = (e) => { if (e.key === 'Escape') close(); }; document.addEventListener('keydown', key);
  wrap.addEventListener('click', (e) => { if (e.target === wrap || e.target.closest('.ss2-x')) close(); });
  const list = wrap.querySelector('.cr-list'), grid = wrap.querySelector('.movie-similar-grid'), end = wrap.querySelector('.cr-end'), box = wrap.querySelector('input'), count = wrap.querySelector('.cr-top p');
  const pub = !(window.getAuth && window.getAuth()); let page = 0, more = true, turn = 0, busy = false, wait;
  const load = async () => {
    if (busy || !more) return; busy = true; const my = turn, q = box.value.trim(); end.className = 'cr-end h-load'; end.textContent = '';
    try {
      const x = await fetch(`/api/public/finder/person?who=${encodeURIComponent(name)}&q=${encodeURIComponent(q)}&page=${page + 1}`), r = await x.json(); if (my !== turn) return; if (!x.ok) throw new Error(r.error);
      page += 1; more = r.more; count.textContent = `${r.all} film${r.all === 1 ? '' : 's'} and shows`; if (page === 1) { grid.innerHTML = ''; list.scrollTop = 0; }
      const t = document.createElement('div'); t.innerHTML = renderSimilarGrid(r.films.map((f) => ({ id: f.id, title: f.title, posterUrl: f.poster })));
      t.querySelectorAll('.movie-similar-card').forEach((c, i) => { const f = r.films[i]; if (pub) c.href = `/film/${f.id}`; if (f.year) c.insertAdjacentHTML('beforeend', `<div class="cr-year">${Number(f.year)}</div>`); grid.append(c); });
      if (!more) { end.className = 'cr-end'; end.textContent = r.n ? (q ? '' : 'That’s everything.') : `Nothing called that with ${name}.`; }
    } catch (e) { if (my !== turn) return; end.className = 'cr-end'; end.innerHTML = '<button type="button" class="btn btn-ghost">Couldn’t load. Try again</button>'; end.firstChild.onclick = () => { busy = false; load(); }; return; }
    finally { if (my === turn) busy = false; }
    if (more) { io.unobserve(end); io.observe(end); }   // a short page: the next one right away
  };
  const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) load(); }, { root: list, rootMargin: '0px 0px 500px 0px' });
  box.addEventListener('input', () => { clearTimeout(wait); wait = setTimeout(() => { turn += 1; page = 0; more = true; busy = false; load(); }, 200); });
  load();
}
