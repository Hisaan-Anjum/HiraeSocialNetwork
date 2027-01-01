// review.js — review.html only. Opened by the extension via
// review.html?session=<clientSessionId> right after "Finish Session" (on
// BOTH sides of the session). Reviews are about the SESSION itself — they
// exist and work whether or not any moments were captured.
'use strict';

import { icon } from '../lib/icons.js';
import { escapeHtml } from '../lib/util.js';
import { renderEmptyState, renderErrorState } from '../components/skeleton.js';
import { renderReactionRow, attachReactionHandlers } from '../components/reactions.js';
import { renderStarPicker } from '../components/starRating.js';
import { renderMediaTile, attachMediaTileHandlers } from '../components/mediaTile.js';
import { attachCarouselHandlers } from '../components/carousel.js';
import { renderUserLink } from '../components/userLink.js';
import { renderAvatarLink } from '../components/avatar.js';
import { attachPostActionHandlers, renderPostMenu, renderReviewBody } from '../components/postActions.js';
import { registerSessionForPanel, momentViewerOpts } from '../components/momentPanel.js';
import { mountSessionLink } from '../watchlist/sessionLink.js';
import { mountAiMoments } from '../components/aiMoments.js';
import { openShareSheet } from '../components/shareSheet.js';
import { mountFoundVia } from '../components/foundVia.js';
import { mountPlanNext } from '../components/planNext.js';
import { mountRateHerae, RATE_ASKED_KEY as RATE_KEY } from '../components/rateHerae.js';

const { requireAuth, getSessionDetail, postReview, getUserProfile } = window;

const auth = requireAuth();

function getSessionIdFromUrl() {
  return new URLSearchParams(window.location.search).get('session') || '';
}

const contentEl = document.getElementById('content');
// read once, before tonight's rating ask is marked as seen: never both on one night
let referShown = false; let mayRefer = false; try { mayRefer = !localStorage.getItem('herae_referral_prompt') && !!localStorage.getItem(RATE_KEY); } catch (e) { /* storage blocked: skip */ }

if (auth) {
  document.getElementById('whoAmI').textContent = `logged in as ${auth.username}`;
  attachReactionHandlers(contentEl);
  attachMediaTileHandlers(contentEl, { viewerOptsFor: momentViewerOpts });
  attachCarouselHandlers(contentEl);
  // Deleting your own review from here re-renders the page: the "Your
  // review" form below flips back to its empty/write state, which patching
  // the DOM in place couldn't do correctly.
  attachPostActionHandlers(contentEl, { onDeleted: () => loadSession() });
  // ── Mounted FIRST, and never again ────────────────────────────────
  // The moments Herae found on this machine are the part of the night about
  // to be lost if nobody looks, and they owe the server nothing. Mounted
  // before the session is fetched, into a container outside #content, so
  // re-rendering the page (a review posted, one deleted) cannot take them
  // away mid-decision — and a server that never answers cannot hide them.
  //
  // Fire-and-forget: the page must render identically for somebody without
  // the extension, or with the feature switched off.
  mountAiMoments(document.getElementById('aiMomentsMount'),
    { sessionId: getSessionIdFromUrl() });
  loadSession();
}

// The page asks one thing at a time (founder 12-31: "so noisy and confusing"; it had grown to 43 buttons over four phone
// screens): your night, "How was the film?", the next night, a quiet way to your page together. One extra ask at most.
const filmName = (title) => String(title || '').split(/ [|–·-] /)[0].trim();
const lasted = (ms) => { const m = Math.round((ms || 0) / 60000); return m < 1 ? '' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; };
const partnerNameOf = (d) => d.participants.filter((p) => p !== auth.username).join(' & ') || 'your partner';
function headHtml(d, partnerName) {
  const line = [d.sessionTitle && `With ${partnerName}`, filmName(d.content?.title), lasted(d.durationMs)].filter(Boolean).map(escapeHtml).join(' · ');
  return `<h1>${d.sessionTitle ? escapeHtml(d.sessionTitle) : `Your night with ${escapeHtml(partnerName)}`}</h1>${line ? `<p>${line}</p>` : ''}`;
}

// The only two things a link/unlink changes on this page: the heading at
// the top, and the session-name field. Everything else — the moments strip,
// the AI memories panel and whatever is playing inside it, the review form
// and its unsaved text, the scroll position — is deliberately left alone.
function applySessionLink({ linked, title } = {}) {
  if (!detail) return; // nothing mounted yet — nothing to patch
  const nextTitle = linked ? (title || '') : '';
  detail.sessionTitle = nextTitle;

  const input = document.getElementById('sessionTitleInput');
  // Never clobber something the person is in the middle of typing.
  if (input && document.activeElement !== input) input.value = nextTitle;

  const head = contentEl.querySelector('.night-head');
  if (head) head.innerHTML = headHtml(detail, partnerNameOf(detail));
}

// A session review has its own privacy (founder 12-05): everyone by default (founder 01-01; "Just us" until then), chosen right here where it's written, and
// changeable here any time — one tap, saved at once. Friends or Everyone puts it on your page (and Everyone on the film's
// page and in For you); the copy says what each one does and why sharing is worth it.
const REVIEW_AUDIENCES = {
  private: { icon: 'lock', label: 'Just us', help: 'Who you watched with' },
  friends: { icon: 'users', label: 'Friends', help: 'Your friends, on your page' },
  public: { icon: 'globe', label: 'Everyone', help: 'Your page and the film’s' },
};
function privacyHtml(current) {
  return `<div class="rv-privacy" id="reviewPrivacy">
    <div class="rv-privacy-title">Who can see it</div>
    <div class="rv-seg" role="radiogroup" aria-label="Who can see your review">
      ${Object.entries(REVIEW_AUDIENCES).map(([k, a]) => `<button type="button" role="radio" class="rv-opt" data-vis="${k}" aria-checked="${k === current}">
        ${icon(a.icon, 18)}<b>${a.label}</b><small>${a.help}</small></button>`).join('')}
    </div>
    <div class="rv-nudge"><span>With Everyone, the words and stars also show on the film’s public page, without your name.</span></div>
  </div>`;
}
const norm = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
// the night's page title ("Film | Netflix") → the catalogue film whose title it starts with, else the title itself
async function filmFor(title) {
  if (!title) return undefined;
  const head = title.split(/ [|–·-] /)[0].trim().slice(0, 120);
  const { recommendations } = await window.getRecommendations(null, head.slice(0, 80)).catch(() => ({}));
  const film = (recommendations || []).find((r) => norm(r.title).length >= 3 && (norm(title) + ' ').startsWith(norm(r.title) + ' '));
  return film ? { titleId: film.id } : head.length >= 2 ? { title: head } : undefined;
}

// `detail` is held at module scope so applySessionLink above can keep it in
// step without re-fetching — the page's own copy of the session it is
// describing, updated in place exactly as the DOM is.
let detail = null;

async function loadSession() {
  const sessionId = getSessionIdFromUrl();
  if (!sessionId) {
    contentEl.innerHTML = renderEmptyState('info', 'No session to review — this page is meant to be opened from the extension.');
    return;
  }

  try {
    detail = await getSessionDetail(sessionId, new URLSearchParams(window.location.search).get('also') || '');
  } catch (err) {
    // ── The AI moments are not the server's to lose ──────────────────
    // They have never been uploaded: they live inside the extension until
    // somebody keeps one. So they must render whether or not this session can
    // be fetched — and for an evening RESCUED from a crash it often cannot be,
    // because the session never ended cleanly enough to exist server-side.
    //
    // Returning here is why the recovery prompt appeared to do nothing: it
    // opened the review, the fetch failed, and the one thing the prompt was
    // about was never mounted.
    contentEl.innerHTML = renderErrorState(escapeHtml(err.message));
    return;
  }

  registerSessionForPanel(detail);
  const others = detail.participants.filter((p) => p !== auth.username);
  const partnerName = partnerNameOf(detail);
  const myReview = detail.reviews.find((r) => r.username === auth.username);
  // Every OTHER participant's review, not just one — a session can have
  // 3+ people (group calls), and each of them can leave their own review.
  const otherReviews = detail.reviews.filter((r) => r.username !== auth.username);
  const title = detail.content?.title;

  // Binge-moat B3: tonight's reel — in the order they were kept, the film time (or caption) under each, the count in the
  // title ("Night 4 · 3 moments" once the night number is known).
  const nMoments = `${detail.moments.length} moment${detail.moments.length === 1 ? '' : 's'}`;
  // The end of a night is when it feels best, so that is where sharing is
  // offered (MOMENTS_LOOP.md): one moment, one tap. A video beats a photo.
  const best = detail.moments.find((m) => m.mediaType === 'video' && m.videoUrl) || detail.moments[0] || null;
  const momentsStrip = best
    ? `<section class="night-moments"><div class="review-strip-head"><span class="review-strip-title">${nMoments}</span><button type="button" class="night-link" id="shareNightBtn">${icon('share', 16)} Share</button></div>
      <div class="review-moment-strip">${detail.moments.map((m) => `
        <div class="review-moment-strip-item">${renderMediaTile(m, { className: 'review-strip-media' })}${m.description ? `<div class="review-strip-cap">${escapeHtml(m.description)}</div>` : ''}</div>
      `).join('')}</div></section>`
    : '';
  const ru = /^ru/i.test(navigator.language || '');

  contentEl.innerHTML = `
    <header class="night-head">${headHtml(detail, partnerName)}</header>
    ${momentsStrip}
    <section class="night-card">
      <h2 id="nightAsk">${myReview ? 'Your review' : title ? 'How was the film?' : 'How was your night?'}</h2>
      <div id="starPickerMount"></div>
      <div id="reviewForm" ${myReview ? '' : 'hidden'}>
        <div class="field"><textarea id="reviewText" aria-label="What did you think of the film?" placeholder="Add a few words, if you like">${myReview ? escapeHtml(myReview.text) : ''}</textarea></div>
        ${myReview ? '' : `<div class="tg-chips rv-quick">${['Loved it', 'Made me cry', 'So funny', 'Edge of my seat', 'Not for me'].map((q) => `<button type="button" class="tg-chip">${q}</button>`).join('')}</div>`}
        ${privacyHtml((myReview && myReview.visibility) || 'public')}
        <button class="btn btn-gold" id="saveReviewBtn">${myReview ? 'Update' : 'Save'}</button>
        <div class="save-confirm" id="saveConfirm" aria-live="polite"></div>
        <details class="night-more">
          <summary>Name the night ${icon('chevronDown', 16)}</summary>
          <div class="field">
            <label for="sessionTitleInput">Name this night (you both see it)</label>
            <input type="text" id="sessionTitleInput" maxlength="120" autocomplete="off"
                   placeholder="e.g. Finale night" value="${escapeHtml(detail.sessionTitle || '')}">
            <div id="sessionLinkMount"></div>
          </div>
          ${myReview ? `<button class="btn-inline btn-inline-danger" id="deleteMyReviewBtn">${icon('trash', 15)} Delete my review</button>` : ''}
        </details>
        ${myReview && (myReview.visibility !== 'private' || myReview.likes?.count || myReview.comments?.length) ? renderReactionRow('review', myReview.id, myReview.likes, myReview.comments) : ''}
      </div>
      ${otherReviews.map((r) => `
        <div class="partner-review-box">
          <div class="review-head-row">
            ${renderAvatarLink({ username: r.username, avatarUrl: r.avatarUrl }, { size: 'sm' })}
            <span class="review-author">${renderUserLink(r.username)}</span>
            ${renderPostMenu('review', r.id, r.canEdit)}
          </div>
          ${renderReviewBody(r)}
          ${renderReactionRow('review', r.id, r.likes, r.comments)}
        </div>
      `).join('')}
    </section>
    <div id="nightNext"><i hidden></i></div>
    ${detail.moments.length ? '' : `<p class="night-tip">${ru ? 'В следующий раз нажмите 📸 во время звонка: четыре быстрых фото вас двоих, сохранятся полоской.' : 'Next time, press 📸 on the call: four quick photos of you two, saved as a strip.'}</p>`}
    <div class="night-foot"><a class="review-all-nights" href="user.html?u=${encodeURIComponent(others.length === 1 ? others[0] : auth.username)}&from=review${others.length === 1 ? '#nights' : ''}">${others.length === 1 ? `Your page with ${escapeHtml(others[0])}` : 'Your Herae page'} →</a></div>
  `;

  // OFFER-2027 #7: the booth invitation outside the call was shown (the read pairs it with night_summary.booth next night).
  if (!detail.moments.length) { try { window.trackEvent && window.trackEvent('booth_invite', { surface: 'review', action: 'shown' }); } catch (e) { /* best-effort */ } }
  document.getElementById('shareNightBtn')?.addEventListener('click', () => openShareSheet(best));
  if (others.length === 1 && window.apiRequest) {
    window.apiRequest(`/api/night-plans/next?partner=${encodeURIComponent(others[0])}&session=${encodeURIComponent(sessionId)}`).then((r) => {
      const el = contentEl.querySelector('.review-strip-title');
      if (el && r && r.night) el.textContent = `Night ${r.night} · ${nMoments}`;
      // Binge-moat B4: every night the two have had.
      if (r && r.nights >= 2) contentEl.querySelector('.review-all-nights').textContent = `All ${r.nights} nights with ${others[0]} →`;
    }).catch(() => {});
  }

  // The next night, planned before they say goodnight (PMF.md 2026-10-03: the second night is the funnel's biggest leak).
  const foot = contentEl.querySelector('.night-foot');
  if (others.length) mountPlanNext(contentEl.querySelector('#nightNext > i'), { partner: others[0], startedAt: detail.startedAt || null, via: 'review', session: sessionId }).catch(() => {});

  // ONE extra ask at the very end, never two: a store rating first (rateHerae.js, once per browser); on a later night of
  // 30+ min another couple apart (Program Terms Part C, once per browser); else "where did you hear about us" for accounts
  // under 14 days (foundVia.js). A rough night gets none. The hours left and Upgrade are in the plan bar at the top.
  if (new URLSearchParams(window.location.search).get('rough') || mountRateHerae(foot, { durationMs: detail.durationMs })) { /* enough */ }
  else if (mayRefer && detail.durationMs >= 30 * 60000) {
    const mark = (action) => { try { localStorage.setItem('herae_referral_prompt', action); window.trackEvent && window.trackEvent('referral_prompt', { action }); } catch (e) { /* best-effort */ } };
    const line = document.createElement('div'); line.className = 'review-refer-line';
    line.innerHTML = `Know another couple who live apart? <a href="refer.html?utm_source=review&utm_medium=referral_prompt">Invite them</a> <button type="button" class="ms-link-btn" aria-label="Hide">${icon('x', 16)}</button>`;
    line.querySelector('a').onclick = () => mark('open');
    line.querySelector('button').onclick = () => { mark('dismiss'); mayRefer = false; line.remove(); };
    foot.append(line); if (!referShown) { referShown = true; mark('shown'); }
  } else if (getUserProfile) getUserProfile(auth.username).then((p) => { if (p) mountFoundVia(foot, p.joinedAt); }).catch(() => {});

  // 0 reviews from real people in 14 days while 13 opened this page (12-07): a blank box is the hard part — a tap writes the first words
  contentEl.querySelector('.rv-quick')?.addEventListener('click', (e) => { const q = e.target.closest('.tg-chip'); if (!q) return;
    const t = document.getElementById('reviewText'); t.value = t.value.trim() ? `${t.value.trim()} ${q.textContent}.` : `${q.textContent}.`; t.focus(); });
  const picker = renderStarPicker(document.getElementById('starPickerMount'), myReview?.rating || 0, () => { document.getElementById('reviewForm').hidden = false; });   // the words box waits for the first tap

  // Offer to file this night under a film on the pair's shared watchlist —
  // autocomplete while naming it, or a one-tap "was this …?" when the detected
  // title already matches something on the list. Entirely optional; the page
  // works exactly as before if they ignore it (or aren't contacts).
  mountSessionLink({
    mount: document.getElementById('sessionLinkMount'),
    input: document.getElementById('sessionTitleInput'),
    detail,
    me: auth.username,
    // Patch, do not reload. Filing a night under a film used to rebuild the
    // whole page: the moments strip flickered, any AI memory that was
    // mid-playback stopped dead, an open caption field was wiped, and the
    // scroll jumped to the top — all to change one line of text. Filing is a
    // small, confident action and it should feel like one.
    onLinked: (info) => applySessionLink(info),
  });

  // Editing your own review here stays the existing "type into the form and
  // save" flow (postReview upserts) — the ⋯ menu's inline editor is for the
  // OTHER reviews on this page and everywhere else on the site. Deleting is
  // the one thing that form can't express, so it gets its own button.
  document.getElementById('deleteMyReviewBtn')?.addEventListener('click', async (e) => {
    if (!confirm("Delete your review? This can't be undone.")) return;
    e.currentTarget.disabled = true;
    try {
      await window.deleteReview(myReview.id);
      loadSession();
    } catch (err) {
      alert(err.message);
      e.currentTarget.disabled = false;
    }
  });

  // who can see it: before the first save it is part of what Save sends; after, a tap saves it at once
  let vis = (myReview && myReview.visibility) || 'public';
  const privacyEl = document.getElementById('reviewPrivacy');
  privacyEl.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-vis]'); if (!b || b.dataset.vis === vis) return;
    const prev = vis; vis = b.dataset.vis;
    privacyEl.querySelectorAll('[data-vis]').forEach((x) => x.setAttribute('aria-checked', String(x.dataset.vis === vis)));
    if (!myReview) return;
    const confirmEl = document.getElementById('saveConfirm');
    try {
      await window.setReviewVisibility(myReview.id, vis, await filmFor(title));
      myReview.visibility = vis;
      confirmEl.style.color = '#16a34a';
      confirmEl.textContent = vis === 'private' ? 'Saved · only the people you watched with see it' : vis === 'friends' ? 'Saved · on your page for your friends' : 'Saved · shared on your page and the film’s page';
    } catch (err) {
      vis = prev; privacyEl.querySelectorAll('[data-vis]').forEach((x) => x.setAttribute('aria-checked', String(x.dataset.vis === vis)));
      confirmEl.style.color = '#f87171'; confirmEl.textContent = err.message;
    }
  });

  document.getElementById('saveReviewBtn').addEventListener('click', async () => {
    const btn = document.getElementById('saveReviewBtn');
    const confirmEl = document.getElementById('saveConfirm');
    const text = document.getElementById('reviewText').value.trim();
    // Always sent (even empty) so clearing the field clears the title —
    // the server treats '' as "clear" and undefined as "don't touch".
    const sessionTitle = document.getElementById('sessionTitleInput').value.trim();
    const titleChanged = sessionTitle !== (detail.sessionTitle || '');
    // Both fields are optional and independent: naming the session without
    // writing a review is a perfectly good thing to want, so only complain
    // when there's genuinely nothing to save.
    const rating = picker.getValue() || null;
    if (!text && !rating && !titleChanged) {
      confirmEl.style.color = '#f87171';
      confirmEl.textContent = 'Pick your stars, write a few words, or name this night.';
      return;
    }
    btn.disabled = true;
    const was = btn.textContent; btn.textContent = 'Saving…';
    try {
      if (!text && !rating) await window.setSessionTitle(sessionId, sessionTitle);
      else await postReview(sessionId, text, { rating, sessionTitle, content: detail.content || undefined, visibility: vis, film: vis === 'private' ? undefined : await filmFor(title) });
      confirmEl.style.color = '#16a34a';
      confirmEl.textContent = !text && !rating ? 'Saved' : vis === 'private' ? 'Saved · just for the people you watched with' : 'Saved · shared';
      btn.textContent = text || rating ? 'Update' : was;
      // A FIRST review swaps the form into its "written" state, which is a
      // genuine structural change and worth a rebuild. A rename is not — it
      // is the same one line applySessionLink already knows how to patch.
      if (!myReview) loadSession().then(() => {   // the rebuild drops the line above: say it again
        const c = document.getElementById('saveConfirm'); if (c && (text || rating)) { c.style.color = '#16a34a'; c.textContent = vis === 'private' ? 'Saved · just for the people you watched with' : 'Saved · shared';
          // the night (the tool) hands over to people (the network), only to someone who loved the film
          if (rating >= 4 && title && title.length <= 80) c.insertAdjacentHTML('afterend', `<a class="night-link night-love" href="watch-profile.html?love=${encodeURIComponent(title.slice(0, 60))}">Meet people who love ${escapeHtml(filmName(title))} too →</a>`); }
      });
      else if (titleChanged) applySessionLink({ linked: !!sessionTitle, title: sessionTitle });
    } catch (err) {
      btn.textContent = was; confirmEl.style.color = '#f87171';
      confirmEl.textContent = err.message;
    } finally {
      btn.disabled = false;
    }
  });
}
