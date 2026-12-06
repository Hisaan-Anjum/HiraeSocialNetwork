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
import { AUDIENCES, styleClasses } from './composer.js';

const { mediaUrl, updatePost, deletePost, reportContent, requestContact } = window;
const REASONS = [['inappropriate', 'Nudity or something inappropriate'], ['harassment', 'Harassment or hate'], ['spam', 'Spam'],
  ['privacy', 'It shares someone’s private information'], ['impersonation', 'Pretending to be someone'], ['other', 'Something else']];

function renderText(body) {
  // escaped, line breaks kept, links made clickable (http/https only, never javascript:)
  return escapeHtml(body).replace(/\n/g, '<br>')
    .replace(/(https?:\/\/[^\s<]{3,200})/g, (u) => `<a href="${u}" target="_blank" rel="noopener nofollow ugc">${u.length > 48 ? u.slice(0, 45) + '…' : u}</a>`)
    // #hashtags (founder 12-06): only after a space, a line start or a bracket, so an escaped &#39; or a link's #part never is one
    .replace(/(^|[\s(>])#([\p{L}\p{N}_]{2,40})/gu, (m, pre, t) => `${pre}<a class="pc-tag" href="tag.html?t=${encodeURIComponent(t.toLowerCase())}">#${t}</a>`);
}

function renderMedia(post) {
  const m = post.media || [];
  if (!m.length) return '';
  if (m.length === 1 && m[0].kind === 'video') {
    return `<div class="pc-media pc-video"><video src="${escapeHtml(mediaUrl(m[0].url))}" poster="${escapeHtml(mediaUrl(m[0].posterUrl || ''))}"
      controls playsinline preload="none"></video></div>`;
  }
  // photos and videos together: tiles; a video tile shows its first frame and a play mark, and plays in the viewer
  const shown = m.slice(0, 4);
  return `<div class="pc-media pc-grid pc-n${shown.length}">${shown.map((x, i) => `
    <button type="button" class="pc-photo${x.kind === 'video' ? ' is-video' : ''}" data-post-photo="${i}" aria-label="Open ${x.kind === 'video' ? 'video' : 'photo'} ${i + 1} of ${m.length}">
      <img src="${escapeHtml(mediaUrl(x.kind === 'video' ? x.posterUrl || '' : x.url))}" alt="" loading="lazy" decoding="async">
      ${x.kind === 'video' ? `<span class="pc-play">${icon('play', 22)}</span>` : ''}
      ${i === 3 && m.length > 4 ? `<span class="pc-more">+${m.length - 4}</span>` : ''}
    </button>`).join('')}</div>`;
}

function renderBody(post) {
  if (!post.body) return '';
  const st = post.style || {};
  const big = !!st.bg && !(post.media || []).length;
  return `<div class="pc-body ${styleClasses(st, { canBg: big })}">${big ? `<span>${renderText(post.body)}</span>` : renderText(post.body)}</div>`;
}

function filmHref(film) { return film.id ? `movie.html?id=${film.id}` : `movie.html?title=${encodeURIComponent(film.title)}`; }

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
  const pagePost = !!(post.group && post.group.kind === 'page');   // a Page's post: the Page is the author (founder 12-06)
  return `
  <article class="feed-card post-card" data-post-id="${post.id}" data-post-owner="${escapeHtml(post.username)}" data-post-json='${escapeHtml(JSON.stringify({ id: post.id, visibility: post.visibility, media: (post.media || []).map((x) => ({ u: x.url, k: x.kind, p: x.posterUrl || null })) }))}'>
    <header class="pc-head">
      ${pagePost ? `<a class="pc-page-mark" href="pages.html?g=${encodeURIComponent(post.group.slug)}" aria-hidden="true" tabindex="-1">${post.group.logoUrl ? `<img src="${escapeHtml(post.group.logoUrl)}" alt="">` : escapeHtml(post.group.name.trim().charAt(0).toUpperCase())}</a>`
        : renderAvatarLink({ username: post.username, avatarUrl: post.avatarUrl }, { size: 'md' })}
      <div class="pc-who">
        <div class="pc-name">${pagePost ? `<a class="user-link" href="pages.html?g=${encodeURIComponent(post.group.slug)}">${escapeHtml(post.group.name)}</a> <span class="pc-handle">${escapeHtml(post.group.category || 'Page')}</span>` : `${renderUserLink(post.username, { label: name })}`}${post.supporter ? ` <span class="pc-supporter" title="Supports Herae with Together">${icon('heart', 12)}</span>` : ''}${!pagePost && post.displayName ? ` <span class="pc-handle">@${escapeHtml(post.username)}</span>` : ''}${pagePost ? '' : friendChip(post)}</div>
        <div class="pc-sub"><time datetime="${escapeHtml(post.createdAt)}">${escapeHtml(formatRelative(post.createdAt))}</time>${post.editedAt ? ' · edited' : ''}
          · ${pagePost ? `<span class="pc-aud">${icon('globe', 13)} Public</span>` : post.group ? `<a class="pc-aud pc-group" href="groups.html?g=${encodeURIComponent(post.group.slug)}" title="Posted in this group: its members see it">${icon('users', 13)} ${escapeHtml(post.group.name)}</a>`
            : post.isMine ? `<button type="button" class="pc-aud pc-aud-btn" data-post-act="audmenu" title="${escapeHtml(a.help)} · tap to change">${icon(a.icon, 13)} ${a.label}</button>`
            : `<span class="pc-aud" title="${escapeHtml(a.help)}">${icon(a.icon, 13)} ${a.label}</span>`}${post.rising ? ` · <span class="pc-rising">${icon('zap', 12)} Rising</span>` : ''}${post.hidden ? ' · <span class="pc-hidden">Hidden while it’s reviewed</span>' : ''}</div>
      </div>
      <div class="pc-menu-wrap">
        <button type="button" class="icon-btn pc-menu-btn" aria-label="More" aria-haspopup="menu">${icon('more', 18)}</button>
        <div class="pc-menu" role="menu" hidden>
          ${post.isMine ? `
            ${post.group ? '' : Object.entries(AUDIENCES).map(([k, x]) => `<button type="button" role="menuitemradio" aria-checked="${k === post.visibility}" data-post-act="aud" data-aud="${k}">${icon(x.icon, 16)} ${x.label}</button>`).join('')}
            <button type="button" role="menuitem" data-post-act="edit">${icon('edit', 16)} Edit post</button>
            <button type="button" role="menuitem" data-post-act="delete" class="pc-danger">${icon('trash', 16)} Delete post</button>`
          : `<button type="button" role="menuitem" data-post-act="report">${icon('info', 16)} Report post</button>`}
        </div>
      </div>
    </header>
    ${renderBody(post)}
    ${post.film ? `
      <a class="pc-film" href="${escapeHtml(filmHref(post.film))}">
        ${post.film.posterUrl ? `<img src="${escapeHtml(mediaUrl(post.film.posterUrl))}" alt="" loading="lazy">` : `<span class="pc-film-ico">${icon('film', 22)}</span>`}
        <span class="pc-film-text"><b>${escapeHtml(post.film.title)}</b>${post.film.year ? ` <span>${post.film.year}</span>` : ''}
          ${post.rating ? renderStars(post.rating, { size: 'sm' }) : ''}</span>
        <span class="pc-film-go">${post.film.id ? `${icon('play', 14)} Watch together` : `${icon('chat', 14)} Reviews`}</span>
      </a>` : ''}
    ${renderMedia(post)}
    <div class="pc-foot">
      ${renderReactionRow('post', post.id, post.likes, post.comments)}
      ${post.visibility === 'public' ? `<button type="button" class="pc-share" data-post-act="share" aria-label="Share">${icon('share', 18)}<span>Share</span></button>` : ''}
    </div>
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
      openPhotos(JSON.parse(card.dataset.postJson).media, Number(photo.dataset.postPhoto));
      return;
    }
    const act = e.target.closest('[data-post-act]');
    if (!act) return;
    const id = card.dataset.postId;
    if (act.dataset.postAct === 'audmenu') {   // the audience chip on your own post opens the same menu, already at "who sees it"
      container.querySelectorAll('.pc-menu').forEach((m) => { if (m !== menu) m.hidden = true; }); menu.hidden = !menu.hidden; return;
    }
    if (act.dataset.postAct === 'share') { sharePost(id, act); return; }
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
    if (act.dataset.postAct === 'edit') {   // founder 12-06: posts are editable — the text, in place
      if (card.querySelector('.pc-edit')) return;
      const bodyEl = card.querySelector('.pc-body');
      const form = document.createElement('form'); form.className = 'pc-edit';
      form.innerHTML = '<textarea maxlength="5000" rows="3" aria-label="Edit your post"></textarea><div class="pc-edit-row"><button type="submit" class="btn btn-primary">Save</button><button type="button" class="btn btn-ghost" data-x>Cancel</button></div>';
      const ta = form.querySelector('textarea'); ta.value = bodyEl ? bodyEl.innerText.trim() : '';
      if (bodyEl) bodyEl.replaceWith(form); else card.querySelector('.pc-head').after(form);
      ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
      form.querySelector('[data-x]').onclick = () => { if (bodyEl) form.replaceWith(bodyEl); else form.remove(); };
      form.onsubmit = async (e) => { e.preventDefault();
        try { const { post } = await updatePost(id, { body: ta.value }); card.outerHTML = renderPostCard(post); } catch (err) { window.alert(err.message); } };
      return;
    }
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

// Share: the phone's own share sheet where there is one, else the link is copied. The link opens the post for anyone
// signed in (a public post is never on the open web, except a film review's words on the film's page).
async function sharePost(id, btn) {
  const url = `${location.origin}/post.html?type=post&id=${encodeURIComponent(id)}`;
  try {
    if (navigator.share) { await navigator.share({ title: 'A post on Herae', url }); return; }
    await navigator.clipboard.writeText(url);
    const label = btn.querySelector('span'); const was = label.textContent; label.textContent = 'Link copied';
    setTimeout(() => { label.textContent = was; }, 1800);
  } catch (e) { /* closed the share sheet */ }
  try { window.trackEvent && window.trackEvent('post_share', { surface: 'card' }); } catch (e) { /* best-effort */ }
}

function openPhotos(items, start) {
  let i = start;
  const o = document.createElement('div');
  o.className = 'pc-viewer'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-label', 'Photos and videos');
  const urls = items;
  const paint = () => {
    const it = items[i];
    o.innerHTML = `${it.k === 'video' ? `<video src="${escapeHtml(mediaUrl(it.u))}" poster="${escapeHtml(mediaUrl(it.p || ''))}" controls autoplay playsinline></video>`
      : `<img src="${escapeHtml(mediaUrl(it.u))}" alt="">`}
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
