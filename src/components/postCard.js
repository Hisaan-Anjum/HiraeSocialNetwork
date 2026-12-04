// postCard.js — one post in a feed or on a page (COMMUNITY-PLAN). Who wrote it, who can see it (always shown: the
// founder asked that public be clear), the text, the film with its stars, photos or the video, likes and comments,
// and the next step a post should lead to: watch that film together, or meet the person.
'use strict';

import { icon } from '../lib/icons.js';
import { escapeHtml, formatRelative } from '../lib/util.js';
import { renderAvatarLink } from './avatar.js';
import { renderUserLink } from './userLink.js';
import { renderStars } from './starRating.js';
import { renderReactionRow } from './reactions.js';
import { AUDIENCES } from './composer.js';

const { mediaUrl, updatePost, deletePost, reportContent, requestContact } = window;
const REASONS = [['inappropriate', 'Nudity or something inappropriate'], ['harassment', 'Harassment or hate'], ['spam', 'Spam'],
  ['privacy', 'It shares someone’s private information'], ['impersonation', 'Pretending to be someone'], ['other', 'Something else']];

function renderText(body) {
  // escaped, line breaks kept, links made clickable (http/https only, never javascript:)
  return escapeHtml(body).replace(/\n/g, '<br>')
    .replace(/(https?:\/\/[^\s<]{3,200})/g, (u) => `<a href="${u}" target="_blank" rel="noopener nofollow ugc">${u.length > 48 ? u.slice(0, 45) + '…' : u}</a>`);
}

function renderMedia(post) {
  const m = post.media || [];
  if (!m.length) return '';
  if (m[0].kind === 'video') {
    return `<div class="pc-media pc-video"><video src="${escapeHtml(mediaUrl(m[0].url))}" poster="${escapeHtml(mediaUrl(m[0].posterUrl || ''))}"
      controls playsinline preload="none"></video></div>`;
  }
  const shown = m.slice(0, 4);
  return `<div class="pc-media pc-grid pc-n${shown.length}">${shown.map((x, i) => `
    <button type="button" class="pc-photo" data-post-photo="${i}" aria-label="Open photo ${i + 1} of ${m.length}">
      <img src="${escapeHtml(mediaUrl(x.url))}" alt="" loading="lazy" decoding="async">
      ${i === 3 && m.length > 4 ? `<span class="pc-more">+${m.length - 4}</span>` : ''}
    </button>`).join('')}</div>`;
}

// a post is where people meet (COMMUNITY-PLAN: connect): one tap to ask its author to be friends
function friendChip(post) {
  if (post.isMine || !post.contact || post.contact === 'friends') return '';
  if (post.contact === 'requested') return ' <span class="pc-friend is-sent">Requested</span>';
  if (post.contact === 'asked_you') return ` <a class="pc-friend" href="contacts.html">${icon('userPlus', 13)} Accept</a>`;
  return ` <button type="button" class="pc-friend" data-post-act="addfriend">${icon('userPlus', 13)} Add friend</button>`;
}

export function renderPostCard(post) {
  const a = AUDIENCES[post.visibility] || AUDIENCES.public;
  const name = post.displayName || post.username;
  return `
  <article class="feed-card post-card" data-post-id="${post.id}" data-post-owner="${escapeHtml(post.username)}" data-post-json='${escapeHtml(JSON.stringify({ id: post.id, visibility: post.visibility, media: (post.media || []).map((x) => x.url) }))}'>
    <header class="pc-head">
      ${renderAvatarLink({ username: post.username, avatarUrl: post.avatarUrl }, { size: 'md' })}
      <div class="pc-who">
        <div class="pc-name">${renderUserLink(post.username, { label: name })}${post.supporter ? ` <span class="pc-supporter" title="Supports Herae with Together">${icon('heart', 12)}</span>` : ''}${post.displayName ? ` <span class="pc-handle">@${escapeHtml(post.username)}</span>` : ''}${friendChip(post)}</div>
        <div class="pc-sub"><time datetime="${escapeHtml(post.createdAt)}">${escapeHtml(formatRelative(post.createdAt))}</time>${post.editedAt ? ' · edited' : ''}
          · <span class="pc-aud" title="${escapeHtml(a.help)}">${icon(a.icon, 13)} ${a.label}</span>${post.hidden ? ' · <span class="pc-hidden">Hidden while it’s reviewed</span>' : ''}</div>
      </div>
      <div class="pc-menu-wrap">
        <button type="button" class="icon-btn pc-menu-btn" aria-label="More" aria-haspopup="menu">${icon('more', 18)}</button>
        <div class="pc-menu" role="menu" hidden>
          ${post.isMine ? `
            ${Object.entries(AUDIENCES).map(([k, x]) => `<button type="button" role="menuitemradio" aria-checked="${k === post.visibility}" data-post-act="aud" data-aud="${k}">${icon(x.icon, 16)} ${x.label}</button>`).join('')}
            <button type="button" role="menuitem" data-post-act="delete" class="pc-danger">${icon('trash', 16)} Delete post</button>`
          : `<button type="button" role="menuitem" data-post-act="report">${icon('info', 16)} Report post</button>`}
        </div>
      </div>
    </header>
    ${post.body ? `<div class="pc-body">${renderText(post.body)}</div>` : ''}
    ${post.film ? `
      <a class="pc-film" href="movie.html?id=${post.film.id}">
        ${post.film.posterUrl ? `<img src="${escapeHtml(mediaUrl(post.film.posterUrl))}" alt="" loading="lazy">` : `<span class="pc-film-ico">${icon('film', 22)}</span>`}
        <span class="pc-film-text"><b>${escapeHtml(post.film.title)}</b>${post.film.year ? ` <span>${post.film.year}</span>` : ''}
          ${post.rating ? renderStars(post.rating, { size: 'sm' }) : ''}</span>
        <span class="pc-film-go">${icon('play', 14)} Watch together</span>
      </a>` : ''}
    ${renderMedia(post)}
    ${renderReactionRow('post', post.id, post.likes, post.comments)}
  </article>`;
}

/** Menus, audience changes, delete, report, photo viewer: one delegated handler per container. */
export function attachPostCardHandlers(container, { onDeleted } = {}) {
  container.addEventListener('click', async (e) => {
    const card = e.target.closest('.post-card');
    if (!card) return;
    const menuBtn = e.target.closest('.pc-menu-btn');
    const menu = card.querySelector('.pc-menu');
    if (menuBtn) { const open = menu.hidden; container.querySelectorAll('.pc-menu').forEach((m) => { m.hidden = true; }); menu.hidden = !open; return; }
    const photo = e.target.closest('[data-post-photo]');
    if (photo) {
      const urls = JSON.parse(card.dataset.postJson).media.map(mediaUrl);
      openPhotos(urls, Number(photo.dataset.postPhoto));
      return;
    }
    const act = e.target.closest('[data-post-act]');
    if (!act) return;
    const id = card.dataset.postId;
    if (act.dataset.postAct === 'addfriend') {
      act.disabled = true;
      try {
        await requestContact(card.dataset.postOwner);
        container.querySelectorAll(`.post-card[data-post-owner="${CSS.escape(card.dataset.postOwner)}"] [data-post-act="addfriend"]`)
          .forEach((b) => { b.outerHTML = '<span class="pc-friend is-sent">Requested</span>'; });
      } catch (err) { act.disabled = false; window.alert(err.message); }
      return;
    }
    if (act.dataset.postAct === 'report') {   // the reason, then it's sent
      menu.innerHTML = '<div class="pc-menu-title">Why are you reporting it?</div>' + REASONS.map(([k, l]) =>
        `<button type="button" role="menuitem" data-post-act="reportwhy" data-why="${k}">${l}</button>`).join('');
      return;
    }
    menu.hidden = true;
    try {
      if (act.dataset.postAct === 'aud') {
        const { post } = await updatePost(id, { visibility: act.dataset.aud });
        card.outerHTML = renderPostCard(post);
      } else if (act.dataset.postAct === 'delete') {
        if (!window.confirm('Delete this post? Its photos, likes and comments go too.')) return;
        await deletePost(id); card.remove(); if (onDeleted) onDeleted(id);
      } else if (act.dataset.postAct === 'reportwhy') {
        await reportContent({ type: 'post', id: String(id), username: card.dataset.postOwner, reason: act.dataset.why });
        const note = document.createElement('div'); note.className = 'pc-reported'; note.textContent = 'Thanks — we’ll look at it. You can also block them from their page.';
        card.querySelector('.pc-head').after(note);
      }
    } catch (err) { window.alert(err.message); }
  });
  document.addEventListener('click', (e) => { if (!e.target.closest('.pc-menu-wrap')) container.querySelectorAll('.pc-menu').forEach((m) => { m.hidden = true; }); });
}

function openPhotos(urls, start) {
  let i = start;
  const o = document.createElement('div');
  o.className = 'pc-viewer'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-label', 'Photos');
  const paint = () => {
    o.innerHTML = `<img src="${escapeHtml(urls[i])}" alt="">
      ${urls.length > 1 ? `<button type="button" class="pc-v-prev" aria-label="Previous">${icon('chevronLeft', 26)}</button><button type="button" class="pc-v-next" aria-label="Next">${icon('chevronRight', 26)}</button><span class="pc-v-count">${i + 1} / ${urls.length}</span>` : ''}
      <button type="button" class="pc-v-close" aria-label="Close">${icon('x', 22)}</button>`;
  };
  const close = () => { o.remove(); document.removeEventListener('keydown', key); };
  const key = (e) => { if (e.key === 'Escape') close(); if (e.key === 'ArrowRight') { i = (i + 1) % urls.length; paint(); } if (e.key === 'ArrowLeft') { i = (i - 1 + urls.length) % urls.length; paint(); } };
  o.addEventListener('click', (e) => {
    if (e.target.closest('.pc-v-next')) { i = (i + 1) % urls.length; paint(); }
    else if (e.target.closest('.pc-v-prev')) { i = (i - 1 + urls.length) % urls.length; paint(); }
    else if (e.target.closest('.pc-v-close') || e.target === o) close();
  });
  document.addEventListener('keydown', key);
  paint(); document.body.appendChild(o);
}
