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
import { renderUserLink, renderUserLinks } from '../components/userLink.js';
import { renderAvatarLink } from '../components/avatar.js';
import { attachPostActionHandlers, renderPostMenu, renderReviewBody } from '../components/postActions.js';
import { registerSessionForPanel, momentViewerOpts } from '../components/momentPanel.js';
import { mountSessionLink } from '../watchlist/sessionLink.js';
import { mountAiMoments } from '../components/aiMoments.js';
import { mountRatingAsk } from '../components/ratingAsk.js';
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
  mountYourPage(document.getElementById('aiMomentsMount'), auth.username);
  loadSession();
}

// Founder 11-01: people never find their Herae page. Tonight's moments and reviews land there, so this is the moment to
// point at it: one card under the moments, outside #content so a re-render can't drop it. A link, not a second window.
// A night with one partner points at the page you share (their profile holds your memories together, memories/section.js);
// a group night, or before the night has loaded, points at your own.
function mountYourPage(after, username) {
  if (!after || document.querySelector('.review-your-page')) return;
  const card = document.createElement('div');
  card.className = 'plan-next review-your-page';
  card.innerHTML = `<div class="plan-next-title">Tonight is on your Herae page</div>
    <div class="review-your-page-body">Your moments, reviews and the people you watch with, all in one place.</div>
    <div class="review-your-page-actions">
      <a class="btn btn-gold review-your-page-link" href="user.html?u=${encodeURIComponent(username)}&from=review">Open your page</a>
      <a class="btn btn-ghost" href="social.html?from=review#discover">Meet film friends</a>
    </div>`;
  after.insertAdjacentElement('afterend', card);
}
function pointYourPageAt(others) {
  const card = document.querySelector('.review-your-page');
  if (!card || others.length !== 1) return;
  card.querySelector('.plan-next-title').textContent = `Tonight is on your page with ${others[0]}`;
  card.querySelector('.review-your-page-body').textContent = 'Your moments together, your timeline and everything you have watched, in one place.';
  const link = card.querySelector('.review-your-page-link');
  link.href = `user.html?u=${encodeURIComponent(others[0])}&from=review`;
  link.textContent = `Open your page with ${others[0]}`;
}

// The only two things a link/unlink changes on this page: the banner across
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

  let banner = contentEl.querySelector('.review-session-title-banner');
  if (nextTitle) {
    if (!banner) {
      banner = document.createElement('div');
      banner.className = 'review-session-title-banner';
      contentEl.prepend(banner);
    }
    banner.textContent = nextTitle;
  } else if (banner) {
    banner.remove();
  }
}

// A session review has its own privacy (founder 12-05): "Just us" by default, chosen right here where it's written, and
// changeable here any time — one tap, saved at once. Friends or Everyone puts it on your page (and Everyone on the film's
// page and in For you); the copy says what each one does and why sharing is worth it.
const REVIEW_AUDIENCES = {
  private: { icon: 'lock', label: 'Just us', help: 'Only the people you watched with' },
  friends: { icon: 'users', label: 'Friends', help: 'Your friends, on your page' },
  public: { icon: 'globe', label: 'Everyone', help: 'Your page, the film’s page and For you' },
};
function privacyHtml(current) {
  return `<div class="rv-privacy" id="reviewPrivacy">
    <div class="rv-privacy-title">Who can see your review</div>
    <div class="rv-seg" role="radiogroup" aria-label="Who can see your review">
      ${Object.entries(REVIEW_AUDIENCES).map(([k, a]) => `<button type="button" role="radio" class="rv-opt" data-vis="${k}" aria-checked="${k === current}">
        ${icon(a.icon, 18)}<b>${a.label}</b><small>${a.help}</small></button>`).join('')}
    </div>
    <div class="rv-nudge">${icon('sparkle', 14)} <span>Shared reviews get likes and comments, count toward your Critic badge, and help other people pick their next film night. Change it any time, right here. With Everyone, the words and stars also show on the film’s public page, without your name.</span></div>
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
  pointYourPageAt(others);
  const partnerName = others.length ? others.join(' & ') : 'your partner';
  const myReview = detail.reviews.find((r) => r.username === auth.username);
  // Every OTHER participant's review, not just one — a session can have
  // 3+ people (group calls), and each of them can leave their own review.
  const otherReviews = detail.reviews.filter((r) => r.username !== auth.username);
  const stillWaitingOn = others.filter((u) => !otherReviews.some((r) => r.username === u));
  const title = detail.content?.title;

  // Binge-moat B3: tonight's reel — in the order they were kept, the film time (or caption) under each, the count in the
  // title ("Night 4 · 3 moments" once the night number is known), and "Add a line" = the review below.
  const nMoments = `${detail.moments.length} moment${detail.moments.length === 1 ? '' : 's'}`;
  const momentsStrip = detail.moments.length
    ? `<div class="review-strip-head"><span class="review-strip-title">${nMoments}</span><a class="review-add-line" href="#reviewText">Add a line</a></div>
      <div class="review-moment-strip">${detail.moments.map((m) => `
        <div class="review-moment-strip-item">${renderMediaTile(m, { className: 'review-strip-media' })}${m.description ? `<div class="review-strip-cap">${escapeHtml(m.description)}</div>` : ''}</div>
      `).join('')}</div>`
    // Nothing saved yet is the usual case (AI Moments is off unless turned on; its finds wait in the extension panel
    // above until kept). "No moments were captured" contradicted that panel and ended a good night on a shrug, so the
    // night itself is the memory here (2026-10-15).
    : `<div class="review-no-moments">${detail.durationMs >= 60000 ? `${Math.round(detail.durationMs / 60000)} minutes together` : `Your night with ${escapeHtml(partnerName)}`}${title ? ` · ${escapeHtml(title)}` : ''}<br><span class="review-no-moments-tip">${/^ru/i.test(navigator.language || '') ? 'В следующий раз нажмите 📸 во время звонка: четыре быстрых фото вас двоих, сохранятся полоской.' : 'Next time, press 📸 on the call: four quick photos of you two, saved as a strip.'}</span></div>`;

  // The end of a night is when it feels best, so that is where sharing is
  // offered (MOMENTS_LOOP.md): one moment, one tap. A video beats a photo.
  const best = detail.moments.find((m) => m.mediaType === 'video' && m.videoUrl) || detail.moments[0] || null;
  const shareNight = best ? `
    <div class="review-share-night">
      <div>
        <div class="review-share-night-title">Share your night</div>
        <div class="review-share-night-sub">Post your favourite moment to your Story or TikTok and tag ${others.length ? escapeHtml(others[0]) : 'your person'}. On a computer, "Send to my phone" puts it on your phone in a tap.</div>
      </div>
      <button class="btn btn-primary" id="shareNightBtn">Share a moment</button>
    </div>` : '';

  contentEl.innerHTML = `
    ${detail.sessionTitle ? `<div class="review-session-title-banner">${escapeHtml(detail.sessionTitle)}</div>` : ''}
    ${title ? `<div class="review-content-banner">${icon('tv', 16)} ${escapeHtml(title)}</div>` : ''}
    ${title && title.length <= 80 ? `<a class="review-meet" href="watch-profile.html?love=${encodeURIComponent(title.slice(0, 60))}">Loved <b>${escapeHtml(title)}</b>? Add it to your watch profile and meet people who love it too →</a>` : ''}
    ${momentsStrip}
    ${shareNight}
    <div class="review-panel">
      <div class="review-section-title">Watched with ${others.length ? renderUserLinks(others) : escapeHtml(partnerName)}</div>

      ${otherReviews.map((r) => `
        <div class="review-section-title" style="margin-top:16px">${renderUserLink(r.username)}'s review</div>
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
      ${stillWaitingOn.map((u) => `
        <div class="review-section-title" style="margin-top:16px">${renderUserLink(u)}'s review</div>
        <div class="partner-review-box partner-review-waiting">Waiting for ${escapeHtml(u)} to write theirs…</div>
      `).join('')}

      <div class="review-section-title review-own-title" style="margin-top:22px">
        <span>Your review <span style="font-weight:400;color:var(--ink-faint)">(totally optional)</span></span>
        ${myReview ? `<button class="btn-inline btn-inline-danger" id="deleteMyReviewBtn">${icon('trash', 15)} Delete</button>` : ''}
      </div>
      <div class="field">
        <label>Your rating of the film</label>
        <div id="starPickerMount"></div>
      </div>
      <div class="field">
        <textarea id="reviewText" placeholder="What did you think of the film?">${myReview ? escapeHtml(myReview.text) : ''}</textarea>
        ${myReview ? '' : `<div class="tg-chips rv-quick" style="margin-top:8px">${['Loved it', 'Made me cry', 'So funny', 'Edge of my seat', 'Beautiful to look at', 'Not for me'].map((q) => `<button type="button" class="tg-chip">${q}</button>`).join('')}</div>`}
      </div>
      <div class="field">
        <label for="sessionTitleInput">Name this session <span style="font-weight:400;color:var(--ink-faint);text-transform:none;letter-spacing:0">(optional — you both see it)</span></label>
        <input type="text" id="sessionTitleInput" maxlength="120" autocomplete="off"
               placeholder="e.g. Finale night" value="${escapeHtml(detail.sessionTitle || '')}">
        <div id="sessionLinkMount"></div>
      </div>
      ${privacyHtml((myReview && myReview.visibility) || 'private')}
      <button class="btn btn-gold" id="saveReviewBtn" style="width:100%">${myReview ? 'Update review' : 'Save review'}</button>
      <div class="save-confirm" id="saveConfirm"></div>
      ${myReview ? `<div style="margin-top:14px">${renderReactionRow('review', myReview.id, myReview.likes, myReview.comments)}</div>` : ''}
    </div>
  `;

  // OFFER-2027 #7: the booth invitation outside the call was shown (the read pairs it with night_summary.booth next night).
  if (!detail.moments.length) { try { window.trackEvent && window.trackEvent('booth_invite', { surface: 'review', action: 'shown' }); } catch (e) { /* best-effort */ } }
  document.getElementById('shareNightBtn')?.addEventListener('click', () => openShareSheet(best));
  contentEl.querySelector('.review-add-line')?.addEventListener('click', (e) => {
    e.preventDefault();
    const t = document.getElementById('reviewText');
    if (t) { t.scrollIntoView({ behavior: 'smooth', block: 'center' }); t.focus({ preventScroll: true }); }
  });
  if (others.length === 1 && window.apiRequest) {
    window.apiRequest(`/api/night-plans/next?partner=${encodeURIComponent(others[0])}&session=${encodeURIComponent(sessionId)}`).then((r) => {
      const el = contentEl.querySelector('.review-strip-title');
      if (el && r && r.night) el.textContent = `Night ${r.night} · ${nMoments}`;
      // Binge-moat B4: the title leads to every night the two have had.
      const banner = contentEl.querySelector('.review-content-banner');
      if (r && r.nights >= 2 && !contentEl.querySelector('.review-all-nights')) {
        const a = document.createElement('a');
        a.className = 'review-all-nights';
        a.href = `user.html?u=${encodeURIComponent(others[0])}&from=review#nights`;
        a.textContent = `All ${r.nights} nights with ${others[0]} →`;
        (banner || contentEl.firstElementChild)?.insertAdjacentElement(banner ? 'afterend' : 'beforebegin', a);
      }
    }).catch(() => {});
  }

  // The next night, planned before they say goodnight (PMF.md 2026-10-03: the second night is the funnel's biggest
  // leak). Below the share card, above the review.
  if (others.length) {
    // 12-20: 32 of 34 people who watched reached this page and 1 planned anything; the card sat under the moments and the share card. It leads now.
    const anchor = contentEl.querySelector('.review-content-banner') || contentEl.querySelector('.review-share-night') || contentEl.querySelector('.review-moment-strip, .review-no-moments');
    mountPlanNext(anchor, { partner: others[0], startedAt: detail.startedAt || null, via: 'review', session: sessionId }).catch(() => {});
  }

  // After a proper night (30+ min), the one place a couple who loved it sees what keeps it going (PRICING_2026-10.md
  // item 6): one quiet line, no countdown, nothing for paying couples. A granted month says until when.
  if (detail.durationMs >= 30 * 60000 && window.apiRequest) {
    // After the plan card when there is one: the next night comes before the price.
    Promise.all([window.apiRequest('/api/subscription/status'), new Promise((r) => setTimeout(r, 1500))]).then(([s]) => {
      const at = contentEl.querySelector('.plan-next') || contentEl.querySelector('.review-share-night') || contentEl.querySelector('.review-moment-strip, .review-no-moments');
      if (!s || !at || (s.unlimited && s.source !== 'comp')) return;
      const line = document.createElement('div');
      line.className = 'review-plan-line';
      line.innerHTML = s.unlimited
        ? (s.compUntil ? `Herae Together is on for you until ${escapeHtml(new Date(s.compUntil).toLocaleDateString(undefined, { month: 'long', day: 'numeric' }))}: every night unlimited.` : '')
        : 'Every night unlimited for both of you: Herae Together (see the price in your currency). <a href="upgrade.html">See your price</a>';
      if (line.innerHTML) at.insertAdjacentElement('afterend', line);
    }).catch(() => {});
  }

  // After a proper night (30+ min): one quiet line inviting another couple apart (Program Terms Part C). Prod 30 d to
  // 10-26: 0 referral events — nothing ever asked. Once per browser, placed after the plan/price line, and only on a
  // night after the rating ask has already been answered or dismissed.
  if (detail.durationMs >= 30 * 60000) {
    // One ask per night, not five: the referral line waits until the store-rating card has had its turn (a later night).
    let seen = true; try { seen = !!localStorage.getItem('herae_referral_prompt') || !localStorage.getItem(RATE_KEY); } catch (e) { /* storage blocked: skip */ }
    const at = contentEl.querySelector('.review-share-night') || contentEl.querySelector('.review-moment-strip, .review-no-moments');
    if (!seen && at) {
      const track = (action) => { try { window.trackEvent && window.trackEvent('referral_prompt', { action }); } catch (e) { /* best-effort */ } };
      const line = document.createElement('div'); line.className = 'review-plan-line review-refer-line';
      line.innerHTML = 'Know another couple who live apart? Send them your invite. <a href="refer.html?utm_source=review&utm_medium=referral_prompt">Invite a couple</a> <button type="button" class="ms-link-btn" aria-label="Hide">' + icon('x', 16) + '</button>';
      line.querySelector('a').onclick = () => { track('open'); try { localStorage.setItem('herae_referral_prompt', 'open'); } catch (e) { /* ignore */ } };
      line.querySelector('button').onclick = () => { track('dismiss'); try { localStorage.setItem('herae_referral_prompt', 'dismiss'); } catch (e) { /* ignore */ } line.remove(); };
      try { localStorage.setItem('herae_referral_prompt', 'shown'); } catch (e) { /* ignore */ }
      setTimeout(() => { (contentEl.querySelector('.review-plan-line:not(.review-refer-line)') || contentEl.querySelector('.plan-next') || at).insertAdjacentElement('afterend', line); track('shown'); }, 1800);
    }
  }

  // After a real night: one ask for a store rating (rateHerae.js) — ratings drive the store's search ranking.
  mountRateHerae(contentEl.querySelector('.review-share-night') || contentEl.querySelector('.review-moment-strip, .review-no-moments'), { durationMs: detail.durationMs });

  // "Where did you first hear about Herae?" — the review page is where most new accounts actually land (it opens
  // after their first night); on the feed alone, none of the first 8 answered in a day because none went there.
  // foundVia.js shows it once per browser, to accounts under 14 days old.
  if (getUserProfile) {
    getUserProfile(auth.username).then((p) => {
      const anchor = contentEl.querySelector('.review-share-night') || contentEl.querySelector('.review-moment-strip, .review-no-moments');
      if (p && anchor) mountFoundVia(anchor, p.joinedAt);
    }).catch(() => {});
  }

  // 0 reviews from real people in 14 days while 13 opened this page (12-07): a blank box is the hard part — a tap writes the first words
  contentEl.querySelector('.rv-quick')?.addEventListener('click', (e) => { const q = e.target.closest('.tg-chip'); if (!q) return;
    const t = document.getElementById('reviewText'); t.value = t.value.trim() ? `${t.value.trim()} ${q.textContent}.` : `${q.textContent}.`; t.focus(); });
  const picker = renderStarPicker(document.getElementById('starPickerMount'), myReview?.rating || 0, () => {});

  // Offer to file this night under a film on the pair's shared watchlist —
  // autocomplete while naming it, or a one-tap "was this …?" when the detected
  // title already matches something on the list. Entirely optional; the page
  // works exactly as before if they ignore it (or aren't contacts).
  // After a real night (30+ min), ask once for a store rating (ratingAsk.js).
  if (!new URLSearchParams(window.location.search).get('rough')) mountRatingAsk(document.getElementById('content'), detail);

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
  let vis = (myReview && myReview.visibility) || 'private';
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
      confirmEl.textContent = 'Pick your stars, write a few words, or name this session.';
      return;
    }
    btn.disabled = true;
    btn.textContent = 'Saving…';
    try {
      if (!text && !rating) await window.setSessionTitle(sessionId, sessionTitle);
      else await postReview(sessionId, text, { rating, sessionTitle, content: detail.content || undefined, visibility: vis, film: vis === 'private' ? undefined : await filmFor(title) });
      confirmEl.style.color = '#16a34a';
      confirmEl.textContent = !text && !rating ? 'Saved' : vis === 'private' ? 'Saved · just for the people you watched with' : 'Saved · shared';
      if (text || rating) btn.textContent = 'Update review';
      // A FIRST review swaps the form into its "written" state, which is a
      // genuine structural change and worth a rebuild. A rename is not — it
      // is the same one line applySessionLink already knows how to patch.
      if (!myReview) loadSession().then(() => {   // the rebuild drops the line above: say it again
        const c = document.getElementById('saveConfirm'); if (c && (text || rating)) { c.style.color = '#16a34a'; c.textContent = vis === 'private' ? 'Saved · just for the people you watched with' : 'Saved · shared'; }
      });
      else if (titleChanged) applySessionLink({ linked: !!sessionTitle, title: sessionTitle });
    } catch (err) {
      confirmEl.style.color = '#f87171';
      confirmEl.textContent = err.message;
    } finally {
      btn.disabled = false;
    }
  });
}
