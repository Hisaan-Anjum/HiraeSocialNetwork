// pageStrength.js — badges on a page, and the owner's "page strength" (COMMUNITY-PLAN §2 and §4). Badges come from the
// server (real events only). Strength is five honest steps that make a page worth visiting: picture, About, 3 favourite
// films, genres, a first post. Shown to the owner only: on their page, and on Home until it's complete.
'use strict';

import { icon } from '../lib/icons.js';
import { escapeHtml } from '../lib/util.js';

export function renderBadges(badges) {
  if (!badges || !badges.length) return '';
  return `<div class="pg-badges">${badges.map((b) => `<span class="pg-badge pg-badge-${escapeHtml(b.id.split('_')[0])}" title="${escapeHtml(b.help)}">${icon(b.icon, 13)} ${escapeHtml(b.label)}</span>`).join('')}</div>`;
}

// The level (founder 12-06: gamified, never bland): a pill by the name everywhere; on your own page a card with the bar
// to the next level and the three badges you're closest to, each with its own progress ring.
export const levelPill = (level) => (level ? `<span class="lv-pill lv-${Math.min(level.n, 7)}" title="${escapeHtml(`${level.points} points`)}">Lv ${level.n} · ${escapeHtml(level.name)}</span>` : '');
export function renderLevel(level, next) {
  if (!level) return '';
  return `<div class="lv">
    <div class="lv-top"><span class="lv-num lv-${Math.min(level.n, 7)}">${level.n}</span>
      <div class="lv-text"><b>${escapeHtml(level.name)}</b><small>${level.points.toLocaleString()} points${level.next ? ` · ${(level.next.at - level.points).toLocaleString()} to ${escapeHtml(level.next.name)}` : ' · the top level'}</small></div></div>
    <div class="lv-bar" role="progressbar" aria-valuenow="${level.pct}" aria-valuemin="0" aria-valuemax="100" aria-label="Progress to the next level"><span style="width:${level.pct}%"></span></div>
    ${next && next.length ? `<div class="lv-next">${next.map((b) => `<div class="lv-nb"><span class="lv-ring" style="--p:${Math.round((b.have / b.need) * 100)}">${icon(b.icon, 15)}</span>
      <span class="lv-nb-t"><b>${escapeHtml(b.label)}</b><small>${b.have}/${b.need} · ${escapeHtml(b.how)}</small></span></div>`).join('')}</div>` : ''}
  </div>`;
}

export function strengthSteps(profile) {
  const t = profile.taste || { favorites: [], genres: [] };
  const me = `user.html?u=${encodeURIComponent(profile.username)}`;
  return [
    { done: !!profile.avatarUrl, label: 'Add a photo', href: `${me}#photo`, step: 'photo' },
    { done: !!profile.about, label: 'Write an About', href: `${me}#about`, step: 'about' },
    { done: t.favorites.length >= 3, label: 'Pick 3 favourite films', href: 'watch-profile.html#favorites', step: 'films' },
    { done: t.genres.length >= 1, label: 'Choose your genres', href: 'watch-profile.html#genres', step: 'genres' },
    { done: (profile.counts && profile.counts.posts) > 0, label: 'Write a first post', href: 'memories.html#compose', step: 'post' },
  ];
}

/** '' when complete. `home`: the card on Home (a dismiss for a week); otherwise the line on the owner's page. */
export function renderStrength(profile, { home = false } = {}) {
  const steps = strengthSteps(profile);
  const done = steps.filter((s) => s.done).length;
  if (done === steps.length) return '';
  const pct = Math.round((done / steps.length) * 100);
  const next = steps.filter((s) => !s.done);
  return `<div class="pg-strength${home ? ' pg-strength-home' : ''}">
    <div class="pg-strength-top"><b>Your page is ${pct}% ready</b>${home ? `<button type="button" class="icon-btn pg-strength-x" aria-label="Hide for a week">${icon('x', 16)}</button>` : ''}</div>
    <div class="pg-strength-bar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><span style="width:${pct}%"></span></div>
    <div class="pg-strength-sub">A full page tells people who they’d be watching with.</div>
    <div class="pg-strength-steps">${next.map((s) => `<a class="pg-add" href="${s.href}" data-step="${s.step}">${icon('plus', 14)} ${s.label}</a>`).join('')}</div>
  </div>`;
}

// Each step does its thing right where you are when it can (founder 12-07: "clicking these does nothing" — a link to the
// page you're already on, or one that only changes the #, goes nowhere): the photo picker, the About editor, the post box.
// Otherwise the link goes to the page, which opens the same thing from its # (user.js, memories.js, watch-profile.html).
document.addEventListener('click', (e) => {
  const a = e.target.closest && e.target.closest('.pg-add[data-step]'); if (!a) return;
  const here = (() => { const u = new URL(a.href, location.href); return u.pathname === location.pathname && u.search === location.search; })();
  const step = a.dataset.step; let done = false;
  if (step === 'photo') { const f = document.querySelector('#profileAvatarWrap .avatar-file-input, #feedAvatarWrap .avatar-file-input'); if (f) { f.click(); done = true; } }
  else if (step === 'about') { const b = document.querySelector('#pageAbout [data-about="edit"]'); if (b) { b.scrollIntoView({ block: 'center' }); b.click(); done = true; } }
  else if (step === 'post') { const t = document.querySelector('.cmp-text'); if (t) { t.scrollIntoView({ block: 'center' }); t.focus(); done = true; } }
  if (done || here) e.preventDefault();
  if (!done && here) location.reload();
});
