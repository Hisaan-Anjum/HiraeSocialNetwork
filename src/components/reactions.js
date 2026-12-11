// reactions.js — the like + comment row shared by every likeable/
// commentable thing on the site (moment cards, review posts, session
// cards). One render function, one delegated event handler installed once
// per page (see attachReactionHandlers), same pattern the old postcard.js
// used — cards get re-rendered often (pagination, tab switches), so
// per-element listeners would mean constant rebind/leak bookkeeping.
'use strict';

import { icon } from '../lib/icons.js';
import { escapeHtml, formatRelative } from '../lib/util.js';
import { attachMentions } from './mentions.js';
import { renderAvatarLink } from './avatar.js';
import { renderUserLink } from './userLink.js';
// toggleMomentLike/commentOnMoment/toggleReviewLike/commentOnReview come
// from api.js — loaded on every page as a plain classic <script> (same
// file index.html/admin.html use), NOT an ES module. That's deliberate
// (see vite.config.js's comment): one shared, unduplicated copy of the
// auth/fetch model for the whole site, old pages and new. A classic
// script's top-level function declarations land on `window`, which a
// module can read directly — it just can't `import` them, since api.js
// isn't a module itself.
const {
  toggleMomentLike, commentOnMoment, toggleReviewLike, commentOnReview,
  updateComment, deleteComment, togglePostLike, commentOnPost,
} = window;
const LIKE = { moment: (id) => toggleMomentLike(id), review: (id) => toggleReviewLike(id), post: (id) => togglePostLike(id) };
const COMMENT = { moment: (id, t) => commentOnMoment(id, t), review: (id, t) => commentOnReview(id, t), post: (id, t, parent) => commentOnPost(id, t, parent) };

// Comments on posts (founder 12-11, like other social media): replies under the comment they answer, up and down votes, the
// best first. (A comment carries a score only there; moments and reviews keep their simple list.)
const social = (c) => c.score !== undefined;
const best = (list) => [...list].sort((a, b) => (b.score || 0) - (a.score || 0) || b.id - a.id);
export const withMentions = (html) => html.replace(/(^|[\s(>])@([a-z0-9_]{3,32})(?![a-z0-9_])/gi, (m, pre, u) => `${pre}<a class="pc-at" href="user.html?u=${encodeURIComponent(u.toLowerCase())}">@${u}</a>`);   // on already escaped text
const ARROW = (up) => `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" aria-hidden="true"><path d="${up ? 'M12 4l8 9h-5v7H9v-7H4z' : 'M12 20l8-9h-5V4H9v7H4z'}"/></svg>`;

// One comment line: the author's picture and clickable name, the text, and
// — only when the server said `canEdit` — an edit/delete pair. canEdit is a
// rendering hint; /api/comments/:id re-checks authorship on every call.
export function renderCommentLine(c) {
  return `
    <div class="comment-line" data-comment-id="${c.id}">
      ${renderAvatarLink({ username: c.username, avatarUrl: c.avatarUrl }, { size: 'sm' })}
      <div class="comment-body">
        <span class="comment-author">${renderUserLink(c.username)}${c.official ? ' <span class="herae-tag">Herae team</span>' : ''}</span>
        <span class="comment-text">${social(c) ? withMentions(escapeHtml(c.text)) : escapeHtml(c.text)}</span>
        ${social(c) ? `<div class="comment-foot"><button type="button" class="cv cv-up${c.myVote === 1 ? ' is-on' : ''}" data-v="1" aria-label="Up vote" aria-pressed="${c.myVote === 1}">${ARROW(true)}</button><b class="cv-n">${Number(c.up) || 0}</b><button type="button" class="cv cv-down${c.myVote === -1 ? ' is-on' : ''}" data-v="-1" aria-label="Down vote" aria-pressed="${c.myVote === -1}">${ARROW(false)}</button><b class="cv-d"${c.down ? '' : ' hidden'}>${Number(c.down) || 0}</b>
          <button type="button" class="c-reply" data-user="${escapeHtml(c.username)}">Reply</button><time>${escapeHtml(formatRelative(c.createdAt))}</time>${c.canEdit || c.mine ? '' : '<button type="button" class="c-report">Report</button>'}</div>` : ''}
      </div>
      ${c.canEdit || c.canRemove ? `
        <div class="comment-actions">
          ${c.canEdit ? `<button class="comment-edit-btn icon-btn" title="Edit comment" aria-label="Edit comment">${icon('edit', 15)}</button>` : ''}
          <button class="comment-delete-btn icon-btn" title="Delete comment" aria-label="Delete comment">${icon('trash', 15)}</button>
        </div>` : ''}
    </div>
  `;
}

const KEEP = 2;   // replies shown before "View more replies"
function renderThread(c, replies = []) {
  const rs = [...replies].sort((a, b) => a.id - b.id);
  return `<div class="comment-thread" data-thread="${c.id}" data-score="${Number(c.score) || 0}">${renderCommentLine(c)}<div class="comment-replies">${rs.map((r, i) => (i < KEEP ? renderCommentLine(r) : renderCommentLine(r).replace('class="comment-line"', 'class="comment-line is-more" hidden'))).join('')}${rs.length > KEEP ? `<button type="button" class="replies-more">View ${rs.length - KEEP} more repl${rs.length - KEEP === 1 ? 'y' : 'ies'}</button>` : ''}</div></div>`;
}
/** The first comments of each thread, with their replies (a reply whose comment I can't see stands on its own). */
function threads(comments) {
  const ids = new Set(comments.map((c) => c.id)); const roots = comments.filter((c) => !c.parentId || !ids.has(c.parentId));
  return best(roots).map((c) => ({ c, replies: comments.filter((r) => r.parentId === c.id) }));
}
function renderCommentsList(comments) {
  if (!comments.length) return '<div class="comment-empty">No comments yet.</div>';
  if (!social(comments[0])) return comments.map(renderCommentLine).join('');
  const list = threads(comments);
  return `${list.length > 3 ? '<div class="comments-sort" role="group" aria-label="Order"><button type="button" data-sort="top" aria-pressed="true">Top</button><button type="button" data-sort="new" aria-pressed="false">Newest</button></div>' : ''}${list.map((x) => renderThread(x.c, x.replies)).join('')}`;
}

// Like other social media (founder 12-11): the latest two comments are always visible, with the way to the rest. Opening the
// whole list hides them.
function renderTopComments(comments, key, focus) {
  if (!comments.length) return '';
  // opened from a notification: that comment, instead of the best two (founder 12-11); a reply comes with what it answers
  const it = focus && social(comments[0]) ? comments.find((c) => c.id === focus) : null;
  if (it) {
    const over = it.parentId ? comments.find((c) => c.id === it.parentId) : null; const plain = (c) => renderCommentLine({ ...c, canEdit: false, canRemove: false, mine: c.canEdit }), mark = (c) => plain(c).replace('class="comment-line"', 'class="comment-line is-focus"');
    return `<div class="comments-top" data-post-id="${key}">${comments.length > (over ? 2 : 1) ? `<button type="button" class="comments-all">View all ${comments.length} comments</button>` : ''}${over ? `<div class="comment-thread">${plain(over)}<div class="comment-replies">${mark(it)}</div></div>` : mark(it)}<button type="button" class="comments-all comments-add">Write a comment…</button></div>`;
  }
  // on a post the two best, each with its first reply under it; elsewhere the two newest
  const line = (c) => renderCommentLine({ ...c, canEdit: false, canRemove: false, mine: c.canEdit });
  const list = social(comments[0]) ? threads(comments).slice(0, 2).map((x) => ({ c: x.c, r: best(x.replies)[0] })) : [...comments].sort((a, b) => a.id - b.id).slice(-2).map((c) => ({ c }));
  const shown = list.length + list.filter((x) => x.r).length;
  const top = list.map((x) => (x.r ? `<div class="comment-thread">${line(x.c)}<div class="comment-replies">${line(x.r)}</div></div>` : line(x.c))).join('');
  return `<div class="comments-top" data-post-id="${key}">${comments.length > shown ? `<button type="button" class="comments-all">View all ${comments.length} comments</button>` : ''}${top}<button type="button" class="comments-all comments-add">Write a comment…</button></div>`;
}

/** A post's down vote: quiet, at the far end of the row (founder 12-11: beside the heart it looked odd). */
export const renderDown = (post) => (post.isMine ? '' : `<button type="button" class="down-btn${post.likes.downedByMe ? ' is-on' : ''}" data-post-id="${post.id}" aria-label="Down vote: show me less like this" aria-pressed="${!!post.likes.downedByMe}" title="Show me less like this">${icon('thumbDown', 18)}<span class="down-n">${post.likes.downs || ''}</span></button>`);

export function renderReactionRow(postType, postId, likes, comments, { focus = 0 } = {}) {
  const key = `${postType}-${postId}`;
  return `
    <div class="reaction-row">
      <button class="like-btn${likes.likedByMe ? ' like-btn-active' : ''}" data-post-type="${postType}" data-post-id="${postId}">
        <span class="like-icon">${icon('heart', 20)}</span> <span class="like-count">${likes.count}</span>
      </button>
      <button class="comment-toggle-btn" data-target="comments-${key}">
        ${icon('chat', 20)} <span class="comment-count">${comments.length}</span>
      </button>
    </div>
    <div class="comments-block" id="comments-${key}" data-post-id="${postId}" style="display:none">
      <div class="comments-list">${renderCommentsList(comments)}</div>
      <div class="comment-input-row">
        <input type="text" class="comment-input" data-post-type="${postType}" data-post-id="${postId}" placeholder="Write a comment…" maxlength="1000">
        <button class="comment-submit-btn" data-post-type="${postType}" data-post-id="${postId}">Post</button>
      </div>
    </div>
    ${renderTopComments(comments, postId, focus)}
  `;
}

function showAll(block, on) {
  block.style.display = on ? 'block' : 'none';
  const top = block.nextElementSibling; if (top && top.classList.contains('comments-top')) top.hidden = on;
}

// Attach once, to any ancestor container that will ever hold a reaction
// row (usually the page's whole feed/content element).
export function attachReactionHandlers(container) {
  attachMentions(container);
  container.addEventListener('click', async (e) => {
    const likeBtn = e.target.closest('.like-btn');
    if (likeBtn) {
      const { postType, postId } = likeBtn.dataset;
      likeBtn.disabled = true;
      try {
        const { liked } = await LIKE[postType](postId);
        const countEl = likeBtn.querySelector('.like-count');
        const current = parseInt(countEl.textContent, 10) || 0;
        countEl.textContent = String(current + (liked ? 1 : -1));
        likeBtn.classList.toggle('like-btn-active', liked);
        if (liked) { const d = likeBtn.closest('.pc-foot')?.querySelector('.down-btn'); if (d && d.classList.contains('is-on')) { d.classList.remove('is-on'); d.setAttribute('aria-pressed', 'false'); const n = d.querySelector('.down-n'); n.textContent = String(Math.max(0, (Number(n.textContent) || 0) - 1) || ''); } }
      } catch (err) {
        alert(err.message);
      } finally {
        likeBtn.disabled = false;
      }
      return;
    }

    const downBtn = e.target.closest('.down-btn');
    if (downBtn) {
      downBtn.disabled = true;
      try {
        const r = await window.apiRequest(`/api/posts/${encodeURIComponent(downBtn.dataset.postId)}/down`, { method: 'POST' });
        downBtn.classList.toggle('is-on', r.downed); downBtn.setAttribute('aria-pressed', String(r.downed)); downBtn.querySelector('.down-n').textContent = r.downs || '';
        if (r.unliked) { const l = downBtn.parentElement.querySelector('.like-btn'); l.classList.remove('like-btn-active'); const n = l.querySelector('.like-count'); n.textContent = String(Math.max(0, (parseInt(n.textContent, 10) || 0) - 1)); }
      } catch (err) { alert(err.message); } finally { downBtn.disabled = false; }
      return;
    }

    // a comment's votes: shown at once, put back if it didn't go through
    const cv = e.target.closest('.cv');
    if (cv) {
      const line = cv.closest('.comment-line'), cid = line.dataset.commentId, pid = cv.closest('[data-post-id]').dataset.postId;
      const on = line.querySelector('.cv.is-on'), was = on ? Number(on.dataset.v) : 0, v = was === Number(cv.dataset.v) ? 0 : Number(cv.dataset.v), num = (q) => Number(line.querySelector(q).textContent) || 0, u0 = num('.cv-n'), d0 = num('.cv-d');
      const paint = (mine, up, down) => document.querySelectorAll(`.comment-line[data-comment-id="${CSS.escape(cid)}"]`).forEach((l) => { l.querySelectorAll('.cv').forEach((b) => { const is = Number(b.dataset.v) === mine; b.classList.toggle('is-on', is); b.setAttribute('aria-pressed', String(is)); }); const t = l.querySelector('.cv-n'), d = l.querySelector('.cv-d'); if (t) t.textContent = String(up); if (d) { d.textContent = String(down); d.hidden = !down; } const th = l.parentElement.closest('.comment-thread'); if (th && th.dataset.thread === cid) th.dataset.score = String(up - down); });
      paint(v, u0 - (was === 1) + (v === 1), d0 - (was === -1) + (v === -1));
      try { const r = await window.apiRequest(`/api/posts/${encodeURIComponent(pid)}/comments/${encodeURIComponent(cid)}/vote`, { method: 'POST', body: JSON.stringify({ v }) }); paint(r.myVote, r.up, r.down); }
      catch (err) { paint(was, u0, d0); alert(err.message); }
      return;
    }
    const more = e.target.closest('.replies-more');
    if (more) { more.parentElement.querySelectorAll('.is-more').forEach((l) => { l.hidden = false; }); more.remove(); return; }
    const sort = e.target.closest('[data-sort]');
    if (sort) {
      const list = sort.closest('.comments-list'); list.querySelectorAll('[data-sort]').forEach((b) => b.setAttribute('aria-pressed', String(b === sort)));
      [...list.querySelectorAll('.comment-thread')].sort((a, b) => (sort.dataset.sort === 'top' ? Number(b.dataset.score) - Number(a.dataset.score) : 0) || Number(b.dataset.thread) - Number(a.dataset.thread)).forEach((t) => list.append(t));
      return;
    }
    const report = e.target.closest('.c-report');
    if (report) {
      if (!confirm('Report this comment to Herae?')) return;
      const line = report.closest('.comment-line');
      try { await window.reportContent({ type: 'comment', id: line.dataset.commentId, username: line.querySelector('.c-reply').dataset.user, reason: 'inappropriate' }); report.textContent = 'Reported'; report.disabled = true; } catch (err) { alert(err.message); }
      return;
    }
    const reply = e.target.closest('.c-reply');
    if (reply) {
      const cid = reply.closest('.comment-line').dataset.commentId; const top = reply.closest('.comments-top'); const block = top ? top.previousElementSibling : reply.closest('.comments-block');
      if (top) showAll(block, true);
      const line = block.querySelector(`.comment-line[data-comment-id="${CSS.escape(cid)}"]`), thread = line.closest('.comment-thread'); block.querySelectorAll('.reply-row').forEach((x) => x.remove());
      const row = document.createElement('div'); row.className = 'comment-input-row reply-row'; row.dataset.parent = cid;
      row.innerHTML = `<input type="text" class="comment-input" data-post-type="post" data-post-id="${escapeHtml(block.dataset.postId)}" placeholder="Reply to ${escapeHtml(reply.dataset.user)}…" maxlength="1000"><button class="comment-submit-btn" data-post-type="post" data-post-id="${escapeHtml(block.dataset.postId)}">Reply</button>`;
      thread.append(row); const input = row.querySelector('input');
      if (thread.dataset.thread !== cid) input.value = `@${reply.dataset.user} `;   // answering a reply: says whom
      input.focus(); row.scrollIntoView({ block: 'nearest' });
      return;
    }

    const toggleBtn = e.target.closest('.comment-toggle-btn');
    if (toggleBtn) {
      // Sibling-first, id as fallback: the block is always rendered right
      // after this button's own .reaction-row, and the id alone is
      // ambiguous — the media viewer's panel shows the same moment as the
      // card behind it, so getElementById finds the hidden card's block
      // and the panel's toggle looks dead.
      const sibling = toggleBtn.closest('.reaction-row')?.nextElementSibling;
      const block = (sibling && sibling.classList.contains('comments-block'))
        ? sibling
        : document.getElementById(toggleBtn.dataset.target);
      if (block) showAll(block, block.style.display === 'none');
      return;
    }
    const all = e.target.closest('.comments-all');
    if (all) {
      const block = all.closest('.comments-top').previousElementSibling; showAll(block, true);
      if (all.classList.contains('comments-add')) block.querySelector('.comment-input').focus();
      return;
    }

    const submitBtn = e.target.closest('.comment-submit-btn');
    if (submitBtn) {
      const { postType, postId } = submitBtn.dataset;
      const row = submitBtn.closest('.comment-input-row');
      const input = row.querySelector('.comment-input');
      const text = input.value.trim();
      if (!text) return;
      submitBtn.disabled = true;
      try {
        const parent = row.dataset.parent;
        const comment = await COMMENT[postType](postId, text, parent ? Number(parent) : undefined);
        if (postType === 'post' && window.heraeXp && row.closest('[data-post-owner]')?.dataset.postOwner !== (window.getAuth && (window.getAuth() || {}).username)) window.heraeXp(2, 'points');
        const block = row.closest('.comments-block');
        const list = block.querySelector('.comments-list');
        if (list.querySelector('.comment-empty')) list.innerHTML = '';
        // The POST response carries the same avatarUrl/canEdit the list
        // endpoints do, so a just-posted comment renders through the exact
        // same function as one that came back from the server — no
        // second, subtly-different inline template to keep in sync.
        // Prepended, not appended: the server orders the signed-in user's
        // own comments first, so the fresh one must land where a reload
        // would put it — at the top.
        if (comment.parentId) { const th = list.querySelector(`.comment-thread[data-thread="${CSS.escape(String(comment.parentId))}"]`); th.querySelector('.comment-replies').insertAdjacentHTML('beforeend', renderCommentLine(comment)); }
        else { const so = list.querySelector('.comments-sort'); const html = social(comment) ? renderThread(comment) : renderCommentLine(comment); if (so) so.insertAdjacentHTML('afterend', html); else list.insertAdjacentHTML('afterbegin', html); }
        const countEl = block.parentElement.querySelector('.comment-count');
        countEl.textContent = String((parseInt(countEl.textContent, 10) || 0) + 1);
        input.value = ''; if (parent) row.remove();
      } catch (err) {
        alert(err.message);
      } finally {
        submitBtn.disabled = false;
      }
      return;
    }

    // ── Editing a comment: swap the text for an input in place, so the
    //    rest of the line (avatar, author, actions) never re-renders. ──
    const editBtn = e.target.closest('.comment-edit-btn');
    if (editBtn) {
      const line = editBtn.closest('.comment-line');
      if (line.querySelector('.comment-edit-input')) return; // already editing
      const textEl = line.querySelector('.comment-text');
      const original = textEl.textContent;
      // Stashed so Cancel can put the line back exactly as it was without
      // needing to re-fetch the comment.
      line.dataset.originalText = original;
      textEl.innerHTML = `
        <input type="text" class="comment-edit-input" maxlength="1000" value="${escapeHtml(original)}">
        <button class="comment-edit-save btn-inline">Save</button>
        <button class="comment-edit-cancel btn-inline btn-inline-ghost">Cancel</button>`;
      const input = textEl.querySelector('.comment-edit-input');
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
      return;
    }

    const cancelEdit = e.target.closest('.comment-edit-cancel');
    if (cancelEdit) {
      const line = cancelEdit.closest('.comment-line');
      line.querySelector('.comment-text').textContent = line.dataset.originalText ?? '';
      return;
    }

    const saveEdit = e.target.closest('.comment-edit-save');
    if (saveEdit) {
      const line = saveEdit.closest('.comment-line');
      const textEl = line.querySelector('.comment-text');
      const input = textEl.querySelector('.comment-edit-input');
      const text = input.value.trim();
      if (!text) return;
      saveEdit.disabled = true;
      try {
        const updated = await updateComment(line.dataset.commentId, text);
        textEl.textContent = updated.text;
      } catch (err) {
        alert(err.message);
        saveEdit.disabled = false;
      }
      return;
    }

    const delBtn = e.target.closest('.comment-delete-btn');
    if (delBtn) {
      const line = delBtn.closest('.comment-line'); const th = line.closest('.comment-thread');
      const whole = th && th.dataset.thread === line.dataset.commentId ? th : null; const kids = whole ? whole.querySelectorAll('.comment-replies .comment-line').length : 0;
      if (!confirm(kids ? `Delete this comment and its ${kids} repl${kids === 1 ? 'y' : 'ies'}?` : 'Delete this comment?')) return;
      delBtn.disabled = true;
      try {
        await deleteComment(line.dataset.commentId);
        const block = line.closest('.comments-block');
        const list = block.querySelector('.comments-list');
        (whole || line).remove();
        const countEl = block.parentElement.querySelector('.comment-count');
        countEl.textContent = String(Math.max(0, (parseInt(countEl.textContent, 10) || 0) - 1 - kids));
        if (!list.querySelector('.comment-line')) list.innerHTML = '<div class="comment-empty">No comments yet.</div>';
      } catch (err) {
        alert(err.message);
        delBtn.disabled = false;
      }
      return;
    }
  });

  container.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.classList.contains('comment-input')) {
      e.preventDefault();
      e.target.closest('.comment-input-row').querySelector('.comment-submit-btn').click();
      return;
    }
    // Same keyboard affordances while editing an existing comment as while
    // writing a new one: Enter commits, Escape backs out.
    if (e.target.classList.contains('comment-edit-input')) {
      if (e.key === 'Enter') {
        e.preventDefault();
        e.target.closest('.comment-text').querySelector('.comment-edit-save').click();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.target.closest('.comment-text').querySelector('.comment-edit-cancel').click();
      }
    }
  });
}
