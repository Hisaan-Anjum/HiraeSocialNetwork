// composer.js — write a post (COMMUNITY-PLAN §1): as simple as a tweet, with photos, a video, a film and stars when
// wanted. Public by default (founder 12-05) and impossible to miss: the audience chip sits next to Post, says who will
// see it, and the very first post spells it out once. The last audience someone picked is remembered.
'use strict';

import { icon } from '../lib/icons.js';
import { escapeHtml } from '../lib/util.js';
import { renderAvatar } from './avatar.js';
import { renderStarPicker } from './starRating.js';
import { fileToPostDataUrl, fileToPostVideo } from '../lib/imageResize.js';

const { uploadPostMedia, dropPostMedia, createPost, getRecommendations, mediaUrl } = window;

export const AUDIENCES = {
  public: { icon: 'globe', label: 'Public', help: 'Anyone on Herae can see this' },
  friends: { icon: 'users', label: 'Friends', help: 'Only your friends can see this' },
  private: { icon: 'lock', label: 'Only me', help: 'Only you can see this' },
};
const MAX = 1000, MAX_MEDIA = 10;
const AUDIENCE_KEY = 'herae_post_audience', POSTED_KEY = 'herae_posted_once';
const store = { get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } } };

/**
 * mountComposer(el, { me: { username, avatarUrl }, from, film, placeholder, onPosted })
 * film: { id, title, year, posterUrl } to start with a film already picked (after a night, from a film page).
 */
export function mountComposer(el, opts = {}) {
  const s = {
    media: [], film: opts.film || null, rating: 0, busy: false,
    visibility: AUDIENCES[store.get(AUDIENCE_KEY)] ? store.get(AUDIENCE_KEY) : 'public',
  };
  const firstPost = !store.get(POSTED_KEY);
  el.classList.add('cmp');
  el.innerHTML = `
    <div class="cmp-row">
      ${renderAvatar(opts.me || {}, { size: 'md' })}
      <div class="cmp-main">
        <textarea class="cmp-text" rows="2" maxlength="${MAX}" aria-label="Write a post"
          placeholder="${escapeHtml(opts.placeholder || 'What are you watching? Say something…')}"></textarea>
        <div class="cmp-film" hidden></div>
        <div class="cmp-media" hidden></div>
        <div class="cmp-filmsearch" hidden>
          <input class="cmp-filmq" type="search" placeholder="Search a film or show" aria-label="Search a film or show" autocomplete="off">
          <div class="cmp-filmres" role="listbox"></div>
        </div>
        ${firstPost ? '<div class="cmp-firstnote">' + icon('globe', 14) + ' <span>Posts are <b>public</b>: anyone signed in to Herae can see them. Tap <b>Public</b> to choose friends or only you, now or any time later.</span></div>' : ''}
        <div class="cmp-error" role="alert" hidden></div>
        <div class="cmp-bar">
          <div class="cmp-tools">
            <label class="cmp-tool" title="Add photos">${icon('image', 20)}<span>Photo</span><input type="file" accept="image/*" multiple hidden data-pick="photo"></label>
            <label class="cmp-tool" title="Add a short video">${icon('video', 20)}<span>Video</span><input type="file" accept="video/mp4,video/webm" hidden data-pick="video"></label>
            <button type="button" class="cmp-tool" data-act="film" title="Tag a film or show">${icon('film', 20)}<span>Film</span></button>
          </div>
          <div class="cmp-send">
            <span class="cmp-count" hidden></span>
            <div class="cmp-aud-wrap">
              <button type="button" class="cmp-aud" aria-haspopup="menu" aria-expanded="false"></button>
              <div class="cmp-aud-menu" role="menu" hidden>
                ${Object.entries(AUDIENCES).map(([k, a]) => `<button type="button" role="menuitemradio" data-aud="${k}">${icon(a.icon, 18)}<span><b>${a.label}</b><small>${a.help}</small></span></button>`).join('')}
              </div>
            </div>
            <button type="button" class="btn btn-primary cmp-post" disabled>Post</button>
          </div>
        </div>
      </div>
    </div>`;
  const $ = (q) => el.querySelector(q);
  const text = $('.cmp-text'), postBtn = $('.cmp-post'), errEl = $('.cmp-error');

  const paintAudience = () => {
    const a = AUDIENCES[s.visibility];
    $('.cmp-aud').innerHTML = `${icon(a.icon, 16)}<span>${a.label}</span>${icon('chevronRight', 14, 'cmp-aud-caret')}`;
    $('.cmp-aud').title = a.help;
    el.querySelectorAll('[data-aud]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.aud === s.visibility)));
  };
  const showError = (msg, upgrade) => {
    errEl.hidden = !msg;
    errEl.innerHTML = msg ? escapeHtml(msg) + (upgrade ? ' <a href="upgrade.html?from=post">See Together</a>' : '') : '';
  };
  const ready = () => !s.busy && !s.media.some((m) => m.uploading) && (text.value.trim() || s.media.some((m) => m.id) || s.film);
  const refresh = () => {
    postBtn.disabled = !ready();
    const n = text.value.length; const c = $('.cmp-count');
    c.hidden = n < MAX - 150; c.textContent = String(MAX - n); c.classList.toggle('is-over', n > MAX - 20);
  };
  const paintFilm = () => {
    const f = $('.cmp-film');
    f.hidden = !s.film;
    if (!s.film) { f.innerHTML = ''; return; }
    f.innerHTML = `
      <div class="cmp-filmchip">
        ${s.film.posterUrl ? `<img src="${escapeHtml(mediaUrl(s.film.posterUrl))}" alt="">` : icon('film', 22)}
        <div><b>${escapeHtml(s.film.title)}</b>${s.film.year ? ` <span>${s.film.year}</span>` : ''}<div class="cmp-stars"></div></div>
        <button type="button" class="icon-btn" data-act="unfilm" aria-label="Remove the film">${icon('x', 16)}</button>
      </div>`;
    renderStarPicker(f.querySelector('.cmp-stars'), s.rating, (v) => { s.rating = v; });
  };
  const paintMedia = () => {
    const box = $('.cmp-media');
    box.hidden = !s.media.length;
    box.innerHTML = s.media.map((m, i) => `
      <div class="cmp-thumb${m.uploading ? ' is-loading' : ''}" data-i="${i}">
        ${m.preview ? `<img src="${escapeHtml(m.preview)}" alt="">` : ''}
        ${m.kind === 'video' ? `<span class="cmp-vid">${icon('play', 14)} ${Math.round((m.durationMs || 0) / 1000)}s</span>` : ''}
        ${m.uploading ? '<span class="cmp-spin" aria-label="Uploading"></span>' : ''}
        <button type="button" class="cmp-x" data-act="unmedia" aria-label="Remove">${icon('x', 14)}</button>
      </div>`).join('');
    refresh();
  };

  async function addFiles(files, kind) {
    showError('');
    const list = [...files];
    if (kind === 'video') {
      if (s.media.length) return showError('A post can have photos or one video. Remove the photos first.');
      list.splice(1);
    } else if (s.media.some((m) => m.kind === 'video')) return showError('A post can have photos or one video. Remove the video first.');
    for (const file of list.slice(0, MAX_MEDIA - s.media.length)) {
      const item = { kind, uploading: true, preview: null };
      s.media.push(item); paintMedia();
      try {
        let body;
        if (kind === 'video') { const v = await fileToPostVideo(file); item.preview = v.poster; item.durationMs = v.durationMs; paintMedia(); body = { kind: 'video', ...v }; }
        else { const img = await fileToPostDataUrl(file); item.preview = img; paintMedia(); body = { kind: 'photo', image: img }; }
        const r = await uploadPostMedia(body);
        item.id = r.id; item.uploading = false;
      } catch (err) {
        s.media.splice(s.media.indexOf(item), 1);
        showError(err.message, /Together/.test(err.message));
      }
      paintMedia();
    }
  }

  let searchT = 0, searchN = 0;
  async function searchFilms(q) {
    const n = ++searchN; const res = $('.cmp-filmres');
    if (!q.trim()) { res.innerHTML = ''; return; }
    try {
      const { recommendations } = await getRecommendations(null, q.trim());
      if (n !== searchN) return;
      res.innerHTML = (recommendations || []).slice(0, 6).map((r) => `
        <button type="button" role="option" class="cmp-filmopt" data-film='${escapeHtml(JSON.stringify({ id: r.id, title: r.title, year: r.releaseYear || r.release_year || null, posterUrl: r.posterUrl || null }))}'>
          ${r.posterUrl ? `<img src="${escapeHtml(mediaUrl(r.posterUrl))}" alt="" loading="lazy">` : icon('film', 20)}
          <span><b>${escapeHtml(r.title)}</b> ${r.releaseYear || r.release_year || ''}</span>
        </button>`).join('') || '<div class="cmp-filmnone">Nothing found. Try another title.</div>';
    } catch (e) { res.innerHTML = '<div class="cmp-filmnone">Search is unavailable right now.</div>'; }
  }

  async function submit() {
    if (!ready()) return;
    s.busy = true; refresh(); showError('');
    postBtn.textContent = 'Posting…';
    try {
      const { post } = await createPost({ body: text.value, visibility: s.visibility, titleId: s.film ? s.film.id : null,
        rating: s.film && s.rating ? s.rating : null, media: s.media.map((m) => m.id).filter(Boolean), from: opts.from || null });
      store.set(POSTED_KEY, '1'); $('.cmp-firstnote')?.remove();
      text.value = ''; s.media = []; s.film = opts.keepFilm ? s.film : null; s.rating = 0;
      paintMedia(); paintFilm(); text.style.height = '';
      if (opts.onPosted) opts.onPosted(post);
    } catch (err) {
      showError(err.message, /Together/.test(err.message));
    } finally {
      s.busy = false; postBtn.textContent = 'Post'; refresh();
    }
  }

  text.addEventListener('input', () => { text.style.height = 'auto'; text.style.height = Math.min(320, text.scrollHeight) + 'px'; refresh(); });
  text.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); submit(); } });
  postBtn.addEventListener('click', submit);
  el.addEventListener('change', (e) => {
    const pick = e.target.dataset && e.target.dataset.pick;
    if (pick && e.target.files && e.target.files.length) { addFiles(e.target.files, pick); e.target.value = ''; }
  });
  $('.cmp-filmq').addEventListener('input', (e) => { clearTimeout(searchT); searchT = setTimeout(() => searchFilms(e.target.value), 250); });
  el.addEventListener('click', (e) => {
    const t = e.target.closest('[data-act], [data-aud], .cmp-aud, .cmp-filmopt');
    if (!t) { if (!e.target.closest('.cmp-aud-wrap')) $('.cmp-aud-menu').hidden = true; return; }
    if (t.classList.contains('cmp-aud')) { const m = $('.cmp-aud-menu'); m.hidden = !m.hidden; t.setAttribute('aria-expanded', String(!m.hidden)); return; }
    if (t.dataset.aud) { s.visibility = t.dataset.aud; store.set(AUDIENCE_KEY, s.visibility); $('.cmp-aud-menu').hidden = true; $('.cmp-aud').setAttribute('aria-expanded', 'false'); paintAudience(); return; }
    if (t.classList.contains('cmp-filmopt')) {
      try { s.film = JSON.parse(t.dataset.film); } catch (err) { return; }
      $('.cmp-filmsearch').hidden = true; $('.cmp-filmq').value = ''; $('.cmp-filmres').innerHTML = ''; paintFilm(); refresh(); return;
    }
    const act = t.dataset.act;
    if (act === 'film') { const box = $('.cmp-filmsearch'); box.hidden = !box.hidden; if (!box.hidden) $('.cmp-filmq').focus(); }
    else if (act === 'unfilm') { s.film = null; s.rating = 0; paintFilm(); refresh(); }
    else if (act === 'unmedia') {
      const i = Number(t.closest('.cmp-thumb').dataset.i); const [m] = s.media.splice(i, 1);
      if (m && m.id) dropPostMedia(m.id).catch(() => {});
      paintMedia();
    }
  });
  document.addEventListener('click', (e) => { if (!el.contains(e.target)) { const m = el.querySelector('.cmp-aud-menu'); if (m) m.hidden = true; } });

  paintAudience(); paintFilm(); paintMedia();
  return { focus: () => text.focus(), setFilm: (f) => { s.film = f; paintFilm(); refresh(); } };
}
