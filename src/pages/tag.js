// tag.js — tag.html?t=<hashtag> (founder 12-06: hashtags). The posts with that tag that you may see, newest first, as
// you scroll; trending tags to hop between. Without a tag: just what's trending.
'use strict';

import { icon } from '../lib/icons.js';
import { escapeHtml } from '../lib/util.js';
import { renderPostCard, attachPostCardHandlers } from '../components/postCard.js';
import { attachPostActionHandlers } from '../components/postActions.js';

const { requireAuth, apiRequest } = window;
const auth = requireAuth();
const root = document.getElementById('tagRoot');
const saved = new URLSearchParams(location.search).get('saved') === '1';   // Saved posts (founder 12-11), from the menu
const tag = (new URLSearchParams(location.search).get('t') || '').replace(/^#/, '').toLowerCase().slice(0, 40);

async function render() {
  document.title = saved ? 'Saved posts — Herae' : tag ? `#${tag} — Herae` : 'Hashtags — Herae';
  root.innerHTML = `
    <div class="tg-head"><div class="page-title">${saved ? 'Saved posts' : tag ? `#${escapeHtml(tag)}` : 'Trending on Herae'}</div>
      <div class="page-sub">${saved ? 'Only you can see these.' : tag ? 'Posts with this hashtag: from people you know and the most loved first.' : 'The hashtags people are using this week. Add one to your post with #.'}</div></div>
    <div class="tg-trend" hidden><div class="tg-h">${icon('zap', 15)} Trending</div><div class="tg-chips"></div></div>
    <div class="tg-feed feed-list"></div><div class="tg-sentinel" aria-hidden="true"></div>`;
  apiRequest('/api/posts/tags/trending').then((r) => {
    const tags = (r.tags || []).filter((t) => t.tag !== tag); if (!tags.length) return;
    const box = root.querySelector('.tg-trend'); box.hidden = false;
    box.querySelector('.tg-chips').innerHTML = tags.map((t) => `<a class="tg-chip" href="tag.html?t=${encodeURIComponent(t.tag)}">#${escapeHtml(t.tag)} <small>${t.posts}</small></a>`).join('');
  }).catch(() => {});
  if (!tag && !saved) return;
  const feed = root.querySelector('.tg-feed');
  attachPostCardHandlers(feed); attachPostActionHandlers(feed);
  let cursor = '', first = true, busy = false;
  const more = async () => {
    if (cursor === null || busy) return; busy = true; root.querySelector('.tg-sentinel').classList.add('h-load');
    try {
      const r = await apiRequest(saved ? '/api/posts/saved' : `/api/posts/tag/${encodeURIComponent(tag)}${cursor ? `?cursor=${cursor}` : ''}`);
      if (first && saved && !r.posts.length) feed.innerHTML = `<div class="gr-empty">${icon('bookmark', 26)}<b>Nothing saved yet</b><span>Tap ⋯ on a post, then Save post.</span></div>`;
      else if (first && !r.posts.length && r.nextCursor == null) feed.innerHTML = `<div class="gr-empty">${icon('edit', 26)}<b>No posts with #${escapeHtml(tag)} yet</b><span>Be the first: write a post and add #${escapeHtml(tag)}.</span><a class="btn btn-primary" href="memories.html#compose">Write a post</a></div>`;
      first = false;
      feed.insertAdjacentHTML('beforeend', r.posts.map(renderPostCard).join(''));
      cursor = r.nextCursor;
    } catch (e) { cursor = null; }
    finally { busy = false; }
    const s = root.querySelector('.tg-sentinel'); s.classList.toggle('h-load', cursor != null); if (cursor != null && s.getBoundingClientRect().top < window.innerHeight + 600) more();
  };
  if ('IntersectionObserver' in window) new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) more(); }, { rootMargin: '600px 0px' }).observe(root.querySelector('.tg-sentinel'));
  more();
}

if (auth) render().catch(() => { root.innerHTML = '<p class="h-empty">Something went wrong. Reload the page.</p>'; });
