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

export function strengthSteps(profile) {
  const t = profile.taste || { favorites: [], genres: [] };
  const me = `user.html?u=${encodeURIComponent(profile.username)}`;
  return [
    { done: !!profile.avatarUrl, label: 'Add a photo', href: me },
    { done: !!profile.about, label: 'Write an About', href: `${me}#about` },
    { done: t.favorites.length >= 3, label: 'Pick 3 favourite films', href: 'watch-profile.html' },
    { done: t.genres.length >= 1, label: 'Choose your genres', href: 'watch-profile.html' },
    { done: (profile.counts && profile.counts.posts) > 0, label: 'Write a first post', href: 'memories.html#compose' },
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
    <div class="pg-strength-steps">${next.map((s) => `<a class="pg-add" href="${s.href}">${icon('plus', 14)} ${s.label}</a>`).join('')}</div>
  </div>`;
}
