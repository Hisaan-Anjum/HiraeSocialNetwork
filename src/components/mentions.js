// mentions.js — typing @ in a comment or a post offers people (founder 12-11: "allow tagging people and make it easy").
// The server picks who (server/src/mentions.js): people in this conversation, friends, the group's members, then anyone
// matching — only people who can see the post and who allow mentions from you; @all for a group's moderators.
'use strict';

import { escapeHtml } from '../lib/util.js';

const AT = /(^|\s)@([a-z0-9_]{0,24})$/i; const FIELD = '.comment-input, .cmp-text';
const initial = (u) => escapeHtml((u.displayName || u.username || '?').trim().charAt(0).toUpperCase());
export function attachMentions(container) {
  if (container._mentions) return; container._mentions = true;
  let pop = null, field = null, n = 0, t = 0;
  const close = () => { if (pop) pop.remove(); pop = null; };
  // beside the field, below it if there's room; follows it when the page or a box scrolls
  const place = () => { if (!pop || !field) return; const rc = field.getBoundingClientRect();
    pop.style.left = `${Math.max(8, Math.min(rc.left, innerWidth - 308))}px`; pop.style.width = `${Math.min(300, Math.max(240, rc.width))}px`;
    if (rc.bottom + 300 < innerHeight) { pop.style.top = `${rc.bottom + 4}px`; pop.style.bottom = ''; } else { pop.style.bottom = `${innerHeight - rc.top + 4}px`; pop.style.top = ''; } };
  const pick = (u) => { const at = field.selectionStart ?? field.value.length; const head = field.value.slice(0, at).replace(AT, `$1@${u} `); field.value = head + field.value.slice(at); close(); field.focus(); field.setSelectionRange(head.length, head.length); field.dispatchEvent(new Event('input', { bubbles: true })); };
  container.addEventListener('input', (e) => {
    if (e._mention || !e.target.matches || !e.target.matches(FIELD)) return; e._mention = true; field = e.target; clearTimeout(t);   // (nested containers: one popup)
    const m = AT.exec(field.value.slice(0, field.selectionStart ?? field.value.length)); if (!m) { n++; close(); return; }
    t = setTimeout(async () => {
      const my = ++n; const post = field.dataset.postType === 'post' ? field.dataset.postId : field.closest('[data-post-id]')?.closest('.post-card')?.dataset.postId;
      const qs = new URLSearchParams({ q: m[2] }); if (post) qs.set('post', post); else if (field.dataset.group) qs.set('group', field.dataset.group);
      let r = { people: [], all: false }; try { r = await window.apiRequest(`/api/posts/mention-suggest?${qs}`); } catch (x) { /* no list, then */ }
      if (my !== n || !field.isConnected) return; close(); if (!r.people.length && !r.all) return;
      pop = document.createElement('div'); pop.className = 'at-pop'; pop.setAttribute('role', 'listbox'); pop.setAttribute('aria-label', 'People to mention');
      pop.innerHTML = (r.all ? '<button type="button" role="option" data-at="all"><span class="at-av at-all">@</span><span><b>@all</b><small>Tell everyone in the group (once a day)</small></span></button>' : '')
        + r.people.map((u) => `<button type="button" role="option" data-at="${escapeHtml(u.username)}"><span class="at-av">${u.avatarUrl ? `<img src="${escapeHtml(u.avatarUrl)}" alt="">` : initial(u)}</span><span><b>${escapeHtml(u.displayName || u.username)}</b><small>@${escapeHtml(u.username)}</small></span></button>`).join('');
      place();
      pop.addEventListener('mousedown', (x) => { const b = x.target.closest('[data-at]'); if (b) { x.preventDefault(); pick(b.dataset.at); } }); document.body.append(pop);
    }, m[2] ? 160 : 0);
  });
  container.addEventListener('keydown', (e) => {
    if (!pop || !e.target.matches(FIELD)) return; const list = [...pop.children], at = list.findIndex((b) => b.classList.contains('is-on'));
    if (e.key === 'Escape') { close(); e.stopPropagation(); } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const k = (at + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length; list.forEach((b, i) => b.classList.toggle('is-on', i === k)); }
    else if ((e.key === 'Enter' || e.key === 'Tab') && at >= 0) { e.preventDefault(); e.stopImmediatePropagation(); pick(list[at].dataset.at); }
  }, true);
  container.addEventListener('focusout', () => setTimeout(close, 150)); addEventListener('scroll', (e) => { if (pop && !pop.contains(e.target)) place(); }, { passive: true, capture: true });
}
