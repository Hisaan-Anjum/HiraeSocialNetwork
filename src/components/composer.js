// composer.js — write a post (COMMUNITY-PLAN; v2 founder 12-05): as simple as a tweet, as expressive as Facebook. Text
// with emoji, a font and a size, or a big line on a colour card; photos and videos together; a film from the catalogue
// or any title (a review, with stars). Public by default and impossible to miss: the audience chip sits next to Post and
// says who will see it. The last audience someone picked is remembered.
'use strict';

import { icon } from '../lib/icons.js';
import { escapeHtml } from '../lib/util.js';
import { renderAvatar } from './avatar.js';
import { attachMentions } from './mentions.js';
import { renderStarPicker } from './starRating.js';
import { fileToPostDataUrl, fileToPostVideo } from '../lib/imageResize.js';
import { renderEmbeds, mountStatic, labelOf, checked } from './embedPlayer.js';
import { attachPlayers, tapVideo } from './videoPlayer.js';

const { uploadPostMedia, dropPostMedia, createPost, updatePost, getRecommendations, mediaUrl } = window;

export const AUDIENCES = {
  public: { icon: 'globe', label: 'Public', help: 'Anyone can see this, on Herae and on Google' },
  friends: { icon: 'users', label: 'Friends', help: 'Only your friends can see this' },
  private: { icon: 'lock', label: 'Only me', help: 'Only you can see this' },
};
// the same names the server accepts (posts.js STYLE); how each looks lives in style.css (.ps-*)
export const BACKGROUNDS = ['sunset', 'berry', 'night', 'ocean', 'forest', 'gold', 'blush'];
export const FONTS = [['sans', 'Clean'], ['display', 'Bold'], ['serif', 'Classic'], ['mono', 'Typewriter']];
export const SIZES = [['s', 'Small'], ['m', 'Medium'], ['l', 'Large']];
const BG_MAX = 220;
const EMOJI = ['😂', '🥹', '😍', '🥰', '😭', '😱', '🤯', '😴', '🤔', '😅', '🙌', '👏', '❤️', '💔', '🔥', '✨', '⭐', '🍿', '🎬', '🎥', '📺', '🎧', '🍕', '🍫',
  '🥂', '🌙', '☔', '🎃', '🎄', '💌', '🫶', '👀', '💯', '😈', '👻', '🤍', '💜', '🥲', '😎', '🤩', '🙈', '💀', '🫠', '😤', '🤝', '🎉', '📽️', '🛋️'];
const MAX = 1000, MAX_MEDIA = 10;
const AUDIENCE_KEY = 'herae_post_audience', POSTED_KEY = 'herae_posted_once';
const store = { get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } } };

/** The classes that draw a post's text style (shared with the post card). */
export function styleClasses(style, { canBg = true } = {}) {
  const s = style || {};
  return [s.font && s.font !== 'sans' ? `ps-font-${s.font}` : '', s.size && s.size !== 'm' ? `ps-size-${s.size}` : '', canBg && s.bg ? `ps-bg ps-bg-${s.bg}` : ''].filter(Boolean).join(' ');
}

/**
 * mountComposer(el, { me: { username, avatarUrl }, from, film, placeholder, onPosted })
 * film: { id, title, year, posterUrl } to start with a film already picked (after a night, from a film page).
 * edit: a post (as the server hydrates it) to change — the same form, filled in, saved with "Save" (founder 12-07: editing a
 *   post has everything a new post has); onSaved(post) after.
 */
export function mountComposer(el, opts = {}) {
  const ed = opts.edit || null;
  const s = {
    media: ed ? (ed.media || []).map((m) => ({ id: m.id, kind: m.kind, kept: true, durationMs: m.durationMs, preview: mediaUrl(m.kind === 'video' ? (m.posterUrl || '') : m.url) })) : [],
    film: ed ? ed.film || null : opts.film || null, rating: ed ? ed.rating || 0 : 0, busy: false, style: ed && ed.style ? { ...ed.style } : {},
    visibility: ed ? ed.visibility : AUDIENCES[store.get(AUDIENCE_KEY)] ? store.get(AUDIENCE_KEY) : 'public',
  };
  const firstPost = !ed && !store.get(POSTED_KEY) && !opts.group;   // opts.group { slug, name }: a group's post, seen by its members only
  el.classList.add('cmp');
  el.innerHTML = `
    <div class="cmp-row">
      ${renderAvatar(opts.me || {}, { size: 'md' })}
      <div class="cmp-main">
        <div class="cmp-canvas">
          <div class="cmp-hl" aria-hidden="true" hidden></div>
          <textarea class="cmp-text" rows="2" maxlength="${MAX}" aria-label="Write a post"${(opts.group || (ed && ed.group)) ? ` data-group="${escapeHtml((opts.group || ed.group).slug)}"` : ''}
            placeholder="${escapeHtml(opts.placeholder || 'What are you watching? Say something…')}"></textarea>
        </div>
        <div class="cmp-vprev" hidden></div>
        <div class="cmp-film" hidden></div>
        <div class="cmp-media" hidden></div>
        <div class="cmp-filmsearch" hidden>
          <input class="cmp-filmq" type="search" placeholder="Search a film or show" aria-label="Search a film or show" autocomplete="off">
          <div class="cmp-filmres" role="listbox"></div>
        </div>
        <div class="cmp-poll" hidden></div>
        <div class="cmp-style" hidden>
          <div class="cmp-style-row" role="radiogroup" aria-label="Colour card">
            <button type="button" class="cmp-swatch cmp-swatch-none" data-bg="" aria-label="No colour">${icon('x', 14)}</button>
            ${BACKGROUNDS.map((b) => `<button type="button" class="cmp-swatch ps-bg-${b}" data-bg="${b}" aria-label="${b} card"></button>`).join('')}
          </div>
          <div class="cmp-style-row" role="radiogroup" aria-label="Font">
            ${FONTS.map(([k, l]) => `<button type="button" class="cmp-chip ps-font-${k}" data-font="${k}">${l}</button>`).join('')}
          </div>
          <div class="cmp-style-row" role="radiogroup" aria-label="Text size">
            ${SIZES.map(([k, l]) => `<button type="button" class="cmp-chip" data-size="${k}">${l}</button>`).join('')}
          </div>
          <div class="cmp-style-note" hidden>Colour cards are for short posts without photos.</div>
        </div>
        <div class="cmp-emoji" role="listbox" aria-label="Emoji" hidden>${EMOJI.map((e) => `<button type="button" class="cmp-emo" data-emo="${e}">${e}</button>`).join('')}</div>
        ${firstPost ? '<div class="cmp-firstnote">' + icon('globe', 14) + ' <span>Posts are <b>public</b>: anyone can see them, on Herae and on Google. Tap <b>Public</b> to choose friends or only you, now or any time later.</span></div>' : ''}
        <div class="cmp-webnote" hidden>${icon('globe', 13)} <span class="cmp-webnote-t"></span><label class="cmp-anon" title="Others see “A Herae member”, not your name"><input type="checkbox" class="cmp-anon-in"${ed && ed.anonymous ? ' checked' : ''}> Anonymous</label></div>
        <div class="cmp-error" role="alert" hidden></div>
        <div class="cmp-bar">
          <div class="cmp-tools">
            <label class="cmp-tool" title="Add photos and videos">${icon('image', 20)}<span>Photo/video</span><input type="file" accept="image/*,video/mp4,video/webm" multiple hidden data-pick="media"></label>
            <button type="button" class="cmp-tool" data-act="film" title="A film or show (a review)">${icon('film', 20)}<span>Film</span></button>
            ${ed ? '' : '<button type="button" class="cmp-tool cmp-tool-ico" data-act="poll" title="Poll" aria-label="Poll"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h10M4 12h16M4 18h7"/></svg></button>'}
            <button type="button" class="cmp-tool cmp-tool-ico" data-act="tag" title="Tag people" aria-label="Tag people"><b class="cmp-at">@</b></button>
            <button type="button" class="cmp-tool cmp-tool-ico" data-act="emoji" title="Emoji" aria-label="Emoji">${icon('smile', 20)}</button>
            <button type="button" class="cmp-tool cmp-tool-ico cmp-aa" data-act="style" title="Text style and colour" aria-label="Text style and colour"><span class="cmp-aa-t">Aa</span></button>
          </div>
          <div class="cmp-send">
            <span class="cmp-count" hidden></span>
            <div class="cmp-aud-wrap">
              <button type="button" class="cmp-aud" aria-haspopup="menu" aria-expanded="false"></button>
              <div class="cmp-aud-menu" role="menu" hidden>
                ${Object.entries(AUDIENCES).map(([k, a]) => `<button type="button" role="menuitemradio" data-aud="${k}">${icon(a.icon, 18)}<span><b>${a.label}</b><small>${a.help}</small></span></button>`).join('')}
              </div>
            </div>
            ${ed ? '<button type="button" class="btn btn-ghost cmp-cancel">Cancel</button>' : ''}<button type="button" class="btn btn-primary cmp-post" disabled>${ed ? 'Save' : 'Post'}</button>
          </div>
        </div>
      </div>
    </div>`;
  const $ = (q) => el.querySelector(q);
  attachMentions(el);   // @ offers people (mentions.js)
  const text = $('.cmp-text'), postBtn = $('.cmp-post'), errEl = $('.cmp-error'), canvas = $('.cmp-canvas');

  // Video links (founder 12-14): after a space (or pasted) each folds into its platform's name in bold letters, with the
  // videos playing below exactly as the post will show them (a carousel when there are several); Backspace into a name brings
  // its link back. The names are only on screen: what's sent has the links.
  const prevBox = $('.cmp-vprev'); attachPlayers(prevBox);
  prevBox.addEventListener('click', (e) => {
    const nav = e.target.closest('[data-nav]'); if (nav) { const t = prevBox.querySelector('.pc-track'); t.scrollBy({ left: Number(nav.dataset.nav) * t.clientWidth, behavior: 'smooth' }); return; }
    if (e.target.closest('[data-act]')) return; const sl = e.target.closest('.pc-slide.is-video'); if (sl) tapVideo(sl); });
  const BOLD = (t) => [...t].map((c) => { const o = c.codePointAt(0); return String.fromCodePoint(o >= 65 && o <= 90 ? 0x1D5D4 + o - 65 : o >= 97 && o <= 122 ? 0x1D5EE + o - 97 : o); }).join('');
  let vls = [], prevText = '', asking = 0;   // vls: [{ at, len, url, e }] — where each name sits in the text, in order
  // a link can play in the post or stay a link, as a button (founder 12-15): `only` writes it <like this>, which never embeds
  const outText = () => vls.reduceRight((t, v) => t.slice(0, v.at) + (v.only ? `<${v.url}>` : v.url) + t.slice(v.at + v.len), text.value);
  const played = () => vls.filter((v) => !v.only);
  const slideIn = () => { const t = prevBox.querySelector('.pc-track'); return t ? Math.round(t.scrollLeft / (t.clientWidth || 1)) : 0; };
  // the names in their platform's colour (founder 12-14): a layer behind the box draws the same text, each name a coloured pill;
  // the box's own letters go see-through while there is a name, so what shows is that layer (same box, same wrapping)
  const hl = $('.cmp-hl');
  const paintNames = () => {
    hl.hidden = !vls.length; text.classList.remove('has-names'); if (!vls.length) return;
    const cs = getComputedStyle(text); hl.style.color = cs.color; text.classList.add('has-names');   // its own colour first (a colour card is white)
    for (const k of ['font', 'letterSpacing', 'wordSpacing', 'lineHeight', 'textIndent', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'boxSizing', 'textAlign']) hl.style[k] = cs[k];
    hl.style.paddingRight = `${parseFloat(cs.paddingRight) + (text.offsetWidth - text.clientWidth - parseFloat(cs.borderLeftWidth) - parseFloat(cs.borderRightWidth))}px`;   // the box's scrollbar
    hl.style.width = `${text.offsetWidth}px`; hl.style.height = `${text.offsetHeight}px`;
    let at = 0, out = '';
    for (const v of vls) { out += escapeHtml(text.value.slice(at, v.at)) + `<mark class="cmp-hl-${v.only ? 'link' : v.e.p}">${escapeHtml(text.value.slice(v.at, v.at + v.len))}</mark>`; at = v.at + v.len; }
    hl.innerHTML = out + escapeHtml(text.value.slice(at)) + '\u200b'; hl.scrollTop = text.scrollTop;
  };
  text.addEventListener('scroll', () => { hl.scrollTop = text.scrollTop; });
  addEventListener('resize', () => { if (vls.length) paintNames(); });
  const paintPreview = () => {
    paintNames();
    prevBox.hidden = !vls.length; if (!vls.length) { prevBox.innerHTML = ''; prevBox.dataset.k = ''; return; }
    const k = vls.map((v) => v.e.p + v.e.id + (v.only ? '-' : '')).join(','); if (prevBox.dataset.k === k) return; prevBox.dataset.k = k;
    const pl = played(), links = vls.filter((v) => v.only);
    prevBox.innerHTML = `${pl.length ? `<div class="cmp-vprev-media">${renderEmbeds(pl.map((v) => v.e))}<button type="button" class="cmp-vprev-x" data-act="unvideo" aria-label="Remove this video">${icon('x', 16)}</button>
      <button type="button" class="cmp-vprev-only" data-act="linkonly" title="Keep it as a link: a button in the post, no video">${icon('link', 14)} Just a link</button></div>` : ''}
      ${links.map((v) => `<div class="cmp-linkrow"><span class="cmp-linkrow-ico">${icon('link', 15)}</span><span class="cmp-linkrow-t"><b>${escapeHtml(labelOf(v.e))}</b> shows as a button</span>
        <button type="button" class="cmp-linkrow-go" data-act="playhere" data-i="${vls.indexOf(v)}">${icon('play', 13)} Play it here</button></div>`).join('')}`;
    mountStatic(prevBox); playPreview();
    const t = prevBox.querySelector('.pc-track'); if (t) t.addEventListener('scroll', () => { const c = prevBox.querySelector('.pc-count'); if (c) c.textContent = `${slideIn() + 1}/${played().length}`; playPreview(); }, { passive: true });
  };
  const playPreview = () => prevBox.querySelectorAll('.pc-slide').forEach((sl, i) => { const v = sl.querySelector('herae-embed'); if (!v) return;
    if (i === slideIn()) { v.muted = !window.heraeSoundOn; v.play(); } else v.pause(); });
  const setOnly = (v, on) => { if (!v) return; v.only = on; paintPreview(); refresh(); };
  const fold = (at, url, e) => {   // the link at `at` becomes the name (only if it's still there, untouched, and not already a name)
    if (text.value.slice(at, at + url.length) !== url || vls.some((v) => at < v.at + v.len && v.at < at + url.length) || vls.length >= 10) return;
    const name = `▶ ${BOLD(labelOf(e))}`, d = name.length - url.length, caret = text.selectionStart;
    text.value = text.value.slice(0, at) + name + text.value.slice(at + url.length);
    vls.forEach((v) => { if (v.at > at) v.at += d; }); vls.push({ at, len: name.length, url, e }); vls.sort((x, y) => x.at - y.at);
    prevText = text.value; const c = caret >= at + url.length ? caret + d : caret; text.setSelectionRange(c, c); grow(); refresh(); paintPreview();
  };
  const ask = async (at, url) => {
    const n = ++asking;
    try { const r = await window.apiRequest('/api/posts/embed', { method: 'POST', body: JSON.stringify({ text: url }) }); if (r && r.embed && n === asking) fold(at, url, { ...r.embed, link: url }); }
    catch (err) { /* stays a plain link */ }
  };
  const onText = (pasted) => {
    const now = text.value, was = prevText; prevText = now;
    if (vls.length && now !== was) {   // where did the edit happen, compared with before?
      let a = 0; while (a < was.length && a < now.length && was[a] === now[a]) a++;
      let b = 0; while (b < was.length - a && b < now.length - a && was[was.length - 1 - b] === now[now.length - 1 - b]) b++;
      const wasEnd = was.length - b, delta = now.length - was.length; let open = null; const keep = [];
      for (const v of vls) {
        if (v.at + v.len <= a) keep.push(v);   // before the edit: stays
        else if (v.at >= wasEnd) { v.at += delta; keep.push(v); }   // after it: moves
        else if (a <= v.at && wasEnd >= v.at + v.len) { /* the whole name went: so did its video */ }
        else if (!open) open = v;   // Backspace (or any edit) inside a name: its link comes back, whole
      }
      vls = keep;
      if (open) {
        const end = Math.max(open.at, open.at + open.len + delta), shift = open.url.length - (end - open.at);
        text.value = now.slice(0, open.at) + open.url + now.slice(end); prevText = text.value;
        vls.forEach((v) => { if (v.at > open.at) v.at += shift; });
        text.setSelectionRange(open.at + open.url.length, open.at + open.url.length); paintPreview(); grow(); refresh(); return;
      }
      paintPreview();
    }
    // a link just ended (a space or a new line after it), or one was pasted: does it hold a video?
    const caret = text.selectionStart ?? now.length, before = now.slice(0, caret);
    const m = (pasted ? /(https?:\/\/[^\s<>"']{6,300})\s*$/ : /(https?:\/\/[^\s<>"']{6,300})\s$/).exec(before);
    if (m) ask(m.index, m[1]);
  };
  text.addEventListener('paste', () => setTimeout(() => onText(true), 0));

  const canBg = () => !s.media.length && text.value.trim().length <= BG_MAX;
  const paintStyle = () => {
    const bgOk = canBg();
    canvas.className = `cmp-canvas ${styleClasses(s.style, { canBg: bgOk })}`;
    $('.cmp-style-note').hidden = !(s.style.bg && !bgOk);
    el.querySelectorAll('[data-bg]').forEach((b) => b.setAttribute('aria-checked', String((s.style.bg || '') === b.dataset.bg)));
    el.querySelectorAll('[data-font]').forEach((b) => b.setAttribute('aria-checked', String((s.style.font || 'sans') === b.dataset.font)));
    el.querySelectorAll('[data-size]').forEach((b) => b.setAttribute('aria-checked', String((s.style.size || 'm') === b.dataset.size)));
    $('.cmp-aa').classList.toggle('is-on', !!(s.style.bg || (s.style.font && s.style.font !== 'sans') || (s.style.size && s.style.size !== 'm')));
  };
  const paintAudience = () => {
    if (opts.group || (ed && ed.group)) {
      const gname = opts.group ? opts.group.name : ed.group.name;   // the group is the audience; nothing to choose
      $('.cmp-aud').innerHTML = `${icon('users', 16)}<span>${escapeHtml(gname)}</span>`; $('.cmp-aud').disabled = true; $('.cmp-aud').title = 'Members of this group';
      $('.cmp-webnote').hidden = true; return;
    }
    const a = AUDIENCES[s.visibility];
    $('.cmp-aud').innerHTML = `${icon(a.icon, 16)}<span>${a.label}</span>${icon('chevronRight', 14, 'cmp-aud-caret')}`;
    $('.cmp-aud').title = a.help;
    el.querySelectorAll('[data-aud]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.aud === s.visibility)));
    // a review is public with the name by default; Anonymous hides it from everyone else (founder 12-17)
    const wn = $('.cmp-webnote'); wn.hidden = !(s.film && !opts.group && !(ed && ed.group));
    const an = $('.cmp-anon-in').checked;
    $('.cmp-webnote-t').textContent = an ? 'Shows as “A Herae member”' : 'Shows with your name';
  };
  $('.cmp-anon-in').addEventListener('change', () => paintAudience());
  const showError = (msg, upgrade) => {
    errEl.hidden = !msg;
    errEl.innerHTML = msg ? escapeHtml(msg) + (upgrade ? ' <a href="upgrade.html?from=post">See Together</a>' : '') : '';
  };
  const choices = () => (s.poll || []).map((x) => x.trim()).filter(Boolean);
  const paintPoll = () => {
    const box = $('.cmp-poll'); box.hidden = !s.poll; if (!s.poll) { box.innerHTML = ''; return; }
    box.innerHTML = s.poll.map((x, i) => `<div class="cmp-poll-row"><input type="text" maxlength="60" data-pollopt="${i}" value="${escapeHtml(x)}" placeholder="Choice ${i + 1}" aria-label="Choice ${i + 1}">${s.poll.length > 2 ? `<button type="button" class="icon-btn" data-act="unpollopt" data-i="${i}" aria-label="Remove this choice">${icon('x', 16)}</button>` : ''}</div>`).join('')
      + `<div class="cmp-poll-foot">${s.poll.length < 6 ? '<button type="button" class="btn btn-ghost" data-act="addpollopt">Add a choice</button>' : ''}<button type="button" class="btn btn-ghost" data-act="unpoll">Remove the poll</button></div>`;
  };
  const ready = () => !s.busy && !s.media.some((m) => m.uploading) && (!s.poll || (choices().length > 1 && (text.value.trim() || s.media.length))) && (text.value.trim() || s.media.some((m) => m.id) || s.film);
  const refresh = () => {
    postBtn.disabled = !ready();
    const n = text.value.length; const c = $('.cmp-count');
    c.hidden = n < MAX - 150; c.textContent = String(MAX - n); c.classList.toggle('is-over', n > MAX - 20);
    paintStyle();
  };
  const paintFilm = () => {
    const f = $('.cmp-film');
    f.hidden = !s.film;
    paintAudience();
    if (!s.film) { f.innerHTML = ''; return; }
    f.innerHTML = `
      <div class="cmp-filmchip">
        ${s.film.posterUrl ? `<img src="${escapeHtml(mediaUrl(s.film.posterUrl))}" alt="">` : `<span class="cmp-film-ph">${icon('film', 22)}</span>`}
        <div><b>${escapeHtml(s.film.title)}</b>${s.film.year ? ` <span>${s.film.year}</span>` : ''}<div class="cmp-stars-label">Your rating</div><div class="cmp-stars"></div></div>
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
        ${m.kind === 'video' ? `<span class="cmp-vid">${icon('play', 12)} ${Math.round((m.durationMs || 0) / 1000)}s</span>` : ''}
        ${m.uploading ? '<span class="cmp-spin" aria-label="Uploading"></span>' : ''}
        <button type="button" class="cmp-x" data-act="unmedia" aria-label="Remove">${icon('x', 14)}</button>
      </div>`).join('');
    refresh();
  };

  async function addFiles(files) {
    showError('');
    for (const file of [...files].slice(0, MAX_MEDIA - s.media.length)) {
      const kind = /^video\//.test(file.type) ? 'video' : 'photo';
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
    const typed = q.trim();
    if (!typed) { res.innerHTML = ''; return; }
    // any title works: the catalogue's matches first, then "use what I typed" for a film that isn't in it
    const own = typed.length >= 2 ? `<button type="button" role="option" class="cmp-filmopt cmp-filmown" data-film='${escapeHtml(JSON.stringify({ id: null, title: typed.slice(0, 120) }))}'>
      <span class="cmp-film-ph">${icon('edit', 18)}</span><span><b>${escapeHtml(typed.slice(0, 120))}</b><small>Not in the list? Review it anyway</small></span></button>` : '';
    try {
      const { recommendations } = await getRecommendations(null, typed);
      if (n !== searchN) return;
      res.innerHTML = (recommendations || []).slice(0, 6).map((r) => `
        <button type="button" role="option" class="cmp-filmopt" data-film='${escapeHtml(JSON.stringify({ id: r.id, title: r.title, year: r.releaseYear || r.release_year || null, posterUrl: r.posterUrl || null }))}'>
          ${r.posterUrl ? `<img src="${escapeHtml(mediaUrl(r.posterUrl))}" alt="" loading="lazy">` : `<span class="cmp-film-ph">${icon('film', 18)}</span>`}
          <span><b>${escapeHtml(r.title)}</b> ${r.releaseYear || r.release_year || ''}</span>
        </button>`).join('') + own;
    } catch (e) { if (n === searchN) res.innerHTML = own || '<div class="cmp-filmnone">Search is unavailable right now.</div>'; }
  }

  async function submit() {
    if (!ready()) return;
    s.busy = true; refresh(); showError('');
    postBtn.textContent = ed ? 'Saving…' : 'Posting…';
    try {
      const style = { ...s.style }; if (!canBg()) delete style.bg;
      if (ed) {
        const { post } = await updatePost(ed.id, { body: outText(), ...(ed.group ? {} : { visibility: s.visibility }),
          titleId: s.film && s.film.id ? s.film.id : null, filmTitle: s.film && !s.film.id ? s.film.title : null,
          rating: s.film && s.rating ? s.rating : null, media: s.media.map((m) => m.id).filter(Boolean), style, anonymous: !!$('.cmp-anon-in').checked });
        if (opts.onSaved) opts.onSaved(post);
        return;
      }
      const { post } = await createPost({ body: outText(), visibility: s.visibility,
        titleId: s.film && s.film.id ? s.film.id : null, filmTitle: s.film && !s.film.id ? s.film.title : null,
        rating: s.film && s.rating ? s.rating : null, media: s.media.map((m) => m.id).filter(Boolean), style, anonymous: !!$('.cmp-anon-in').checked, ...(s.poll ? { poll: { options: choices() } } : {}), from: opts.from || null, ...(opts.group ? { group: opts.group.slug } : {}) });
      store.set(POSTED_KEY, '1'); $('.cmp-firstnote')?.remove();
      text.value = ''; prevText = ''; vls = []; paintPreview(); s.media = []; s.film = opts.keepFilm ? s.film : null; s.rating = 0; s.style = {}; s.poll = null; paintPoll();
      $('.cmp-style').hidden = true; $('.cmp-emoji').hidden = true;
      paintMedia(); paintFilm(); text.style.height = '';
      if (opts.onPosted) opts.onPosted(post);
      if (post && post.visibility !== 'private' && window.heraeXp) window.heraeXp(4, 'points · counts for today’s streak');   // Herae Play
    } catch (err) {
      showError(err.message, /Together/.test(err.message));
    } finally {
      s.busy = false; postBtn.textContent = ed ? 'Save' : 'Post'; refresh();
    }
  }

  const grow = () => { text.style.height = 'auto'; text.style.height = Math.min(360, text.scrollHeight) + 'px'; };
  const insert = (str) => {
    const a = text.selectionStart ?? text.value.length, b = text.selectionEnd ?? a;
    text.value = text.value.slice(0, a) + str + text.value.slice(b);
    text.focus(); text.setSelectionRange(a + str.length, a + str.length); onText(false); grow(); refresh();
  };
  text.addEventListener('input', (e) => { if (e.inputType !== 'insertFromPaste') onText(false); grow(); refresh(); paintNames(); });
  el.addEventListener('input', (e) => { const i = e.target.dataset && e.target.dataset.pollopt; if (i !== undefined && s.poll) { s.poll[Number(i)] = e.target.value; refresh(); } });
  text.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); submit(); } });
  postBtn.addEventListener('click', submit);
  el.addEventListener('change', (e) => {
    const pick = e.target.dataset && e.target.dataset.pick;
    if (pick && e.target.files && e.target.files.length) { addFiles(e.target.files); e.target.value = ''; }
  });
  $('.cmp-filmq').addEventListener('input', (e) => { clearTimeout(searchT); searchT = setTimeout(() => searchFilms(e.target.value), 250); });
  el.addEventListener('click', (e) => {
    const t = e.target.closest('[data-act], [data-aud], .cmp-aud, .cmp-filmopt, [data-bg], [data-font], [data-size], [data-emo]');
    if (!t) { if (!e.target.closest('.cmp-aud-wrap')) $('.cmp-aud-menu').hidden = true; return; }
    if (t.classList.contains('cmp-aud')) { const m = $('.cmp-aud-menu'); m.hidden = !m.hidden; t.setAttribute('aria-expanded', String(!m.hidden)); return; }
    if (t.dataset.aud) { s.visibility = t.dataset.aud; if (!ed) store.set(AUDIENCE_KEY, s.visibility); $('.cmp-aud-menu').hidden = true; $('.cmp-aud').setAttribute('aria-expanded', 'false'); paintAudience(); return; }
    if (t.dataset.emo) { insert(t.dataset.emo); return; }
    if (t.dataset.bg !== undefined) { s.style.bg = t.dataset.bg || undefined; if (s.style.bg && !s.style.size) s.style.size = 'l'; paintStyle(); text.focus(); return; }
    if (t.dataset.font) { s.style.font = t.dataset.font; paintStyle(); text.focus(); return; }
    if (t.dataset.size) { s.style.size = t.dataset.size; paintStyle(); text.focus(); return; }
    if (t.classList.contains('cmp-filmopt')) {
      try { s.film = JSON.parse(t.dataset.film); } catch (err) { return; }
      $('.cmp-filmsearch').hidden = true; $('.cmp-filmq').value = ''; $('.cmp-filmres').innerHTML = ''; paintFilm(); refresh(); return;
    }
    const act = t.dataset.act;
    const toggle = (q) => { const box = $(q); const open = box.hidden; for (const o of ['.cmp-filmsearch', '.cmp-style', '.cmp-emoji']) $(o).hidden = true; box.hidden = !open; return open; };
    if (act === 'tag') { const before = text.value.slice(0, text.selectionStart ?? text.value.length); insert(/(^|\s)$/.test(before) ? '@' : ' @'); text.dispatchEvent(new Event('input', { bubbles: true })); return; }
    if (act === 'film') { if (toggle('.cmp-filmsearch')) $('.cmp-filmq').focus(); }
    else if (act === 'style') toggle('.cmp-style');
    else if (act === 'emoji') toggle('.cmp-emoji');
    else if (act === 'poll') { s.poll = s.poll ? null : ['', '']; paintPoll(); refresh(); if (s.poll) $('[data-pollopt]').focus(); }
    else if (act === 'unpoll') { s.poll = null; paintPoll(); refresh(); }
    else if (act === 'addpollopt') { s.poll.push(''); paintPoll(); const l = el.querySelectorAll('[data-pollopt]'); l[l.length - 1].focus(); }
    else if (act === 'unpollopt') { s.poll.splice(Number(t.dataset.i), 1); paintPoll(); refresh(); }
    else if (act === 'linkonly') setOnly(played()[slideIn()], true);   // this video stays a link (a button), not a player
    else if (act === 'playhere') setOnly(vls[Number(t.dataset.i)], false);
    else if (act === 'unvideo') {   // the video in view goes, and its name with it
      const v = played()[slideIn()]; if (v) { text.value = text.value.slice(0, v.at) + text.value.slice(v.at + v.len); vls = vls.filter((x) => x !== v); vls.forEach((x) => { if (x.at > v.at) x.at -= v.len; }); prevText = text.value; paintPreview(); grow(); refresh(); } }
    else if (act === 'unfilm') { s.film = null; s.rating = 0; paintFilm(); refresh(); }
    else if (act === 'unmedia') {
      const i = Number(t.closest('.cmp-thumb').dataset.i); const [m] = s.media.splice(i, 1);
      if (m && m.id && !m.kept) dropPostMedia(m.id).catch(() => {});   // a kept one goes when the edit is saved
      paintMedia();
    }
  });
  document.addEventListener('click', (e) => { if (!el.contains(e.target)) { const m = el.querySelector('.cmp-aud-menu'); if (m) m.hidden = true; } });

  if (ed) { text.value = ed.body || ''; prevText = text.value;
    let from = 0; for (const e0 of (ed.embeds || []).map(checked).filter((x) => x && x.link)) { const at0 = text.value.indexOf(e0.link, from); if (at0 >= 0) { fold(at0, e0.link, e0); from = at0 + 1; } }
    grow(); el.querySelector('.cmp-cancel').addEventListener('click', () => opts.onCancel && opts.onCancel()); }
  paintAudience(); paintFilm(); paintMedia();
  return { focus: () => text.focus(), setFilm: (f) => { s.film = f; paintFilm(); refresh(); } };
}
