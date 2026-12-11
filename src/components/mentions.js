// mentions.js — typing @ in a comment or a post offers people by username (founder 12-11). The bell tells them.
'use strict';

import { escapeHtml } from '../lib/util.js';

const AT = /(^|\s)@([a-z0-9_]{1,24})$/i; const FIELD = '.comment-input, .cmp-text';
export function attachMentions(container) {
  if (container._mentions) return; container._mentions = true;
  let pop = null, field = null, n = 0, t = 0;
  const close = () => { if (pop) pop.remove(); pop = null; };
  const pick = (u) => { const at = field.selectionStart ?? field.value.length; const head = field.value.slice(0, at).replace(AT, `$1@${u} `); field.value = head + field.value.slice(at); close(); field.focus(); field.setSelectionRange(head.length, head.length); field.dispatchEvent(new Event('input', { bubbles: true })); };
  container.addEventListener('input', (e) => {
    if (!e.target.matches || !e.target.matches(FIELD)) return; field = e.target; clearTimeout(t);
    const m = AT.exec(field.value.slice(0, field.selectionStart ?? field.value.length)); if (!m) { n++; close(); return; }
    t = setTimeout(async () => {
      const my = ++n; let users = []; try { users = (await window.apiRequest(`/api/users?q=${encodeURIComponent(m[2])}&limit=6`)).users || []; } catch (x) { /* no list, then */ }
      if (my !== n || !field.isConnected) return; close(); if (!users.length) return;
      pop = document.createElement('div'); pop.className = 'at-pop'; pop.setAttribute('role', 'listbox'); pop.innerHTML = users.slice(0, 6).map((u) => `<button type="button" role="option" data-at="${escapeHtml(u.username)}">@${escapeHtml(u.username)}</button>`).join('');
      const r = field.getBoundingClientRect(); pop.style.left = `${r.left}px`; pop.style.width = `${Math.min(280, r.width)}px`; if (r.bottom + 260 < innerHeight) pop.style.top = `${r.bottom + 4}px`; else pop.style.bottom = `${innerHeight - r.top + 4}px`;
      pop.addEventListener('mousedown', (x) => { const b = x.target.closest('[data-at]'); if (b) { x.preventDefault(); pick(b.dataset.at); } }); document.body.append(pop);
    }, 180);
  });
  container.addEventListener('keydown', (e) => {
    if (!pop || !e.target.matches(FIELD)) return; const list = [...pop.children], at = list.findIndex((b) => b.classList.contains('is-on'));
    if (e.key === 'Escape') { close(); e.stopPropagation(); } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const k = (at + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length; list.forEach((b, i) => b.classList.toggle('is-on', i === k)); }
    else if ((e.key === 'Enter' || e.key === 'Tab') && at >= 0) { e.preventDefault(); e.stopImmediatePropagation(); pick(list[at].dataset.at); }
  }, true);
  container.addEventListener('focusout', () => setTimeout(close, 150)); addEventListener('scroll', close, { passive: true });
}
