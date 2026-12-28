// getStarted.js — the "what do I do now" card for an account that has never
// had a watch session. Signing up on the website used to land people on a feed
// of other people's memories with no mention of the extension or of their
// partner; most of them never did anything else. The three steps here are the
// only three that stand between a new account and a first night together.
//
// Shown only while the account has zero sessions, so it disappears on its own
// once it has done its job. Everything in it is best-effort: if the invite
// request fails the step still says what to do, it just has no link to copy.
'use strict';

import { icon } from '../lib/icons.js';
import { escapeHtml } from '../lib/util.js';
import { mountPlanNext } from './planNext.js';

const STORE_URL = 'https://chromewebstore.google.com/detail/kadhimjoddiaenogicbdnejoabdiimgn?utm_source=get_started';
const HIDE_KEY = 'herae_get_started_hidden';

// Same handshake invite.html and api.js use: the content script answers a
// __heraePing with __heraeExtension. Silence within the window means no install.
// The content script can attach a moment after the page loads, so ping a few times over two seconds; a single
// 0.7 s ping told people who had just installed Herae to "Add Herae to Chrome" (journey test 2026-10-01).
export function detectExtension(timeoutMs = 2000) {
  return new Promise((resolve) => {
    let done = false;
    const onMsg = (e) => {
      if (e.source !== window || !e.data || e.data.__heraeExtension !== true) return;
      finish(true);
    };
    const finish = (v) => { if (done) return; done = true; window.removeEventListener('message', onMsg); resolve(v); };
    window.addEventListener('message', onMsg);
    const ping = () => { try { window.postMessage({ __heraePing: true }, location.origin); } catch (e) { /* ignore */ } };
    ping(); setTimeout(ping, 400); setTimeout(ping, 900); setTimeout(ping, 1500);
    setTimeout(() => finish(false), timeoutMs);
  });
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch (e) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand('copy'); ta.remove(); return ok;
    } catch (e2) { return false; }
  }
}

function step(n, done, title, body) {
  return `
    <li class="gs-step${done ? ' is-done' : ''}">
      <span class="gs-num" aria-hidden="true">${done ? icon('check', 14) : n}</span>
      <div class="gs-body">
        <div class="gs-title">${title}</div>
        ${body}
      </div>
    </li>`;
}

// ?do=invite: the desktop notice for people with nobody yet promised their link, so the steps show and open at it (12-22)
const WANTS_LINK = /[?&]do=invite\b/.test(location.search);
export function getStartedShows() { try { return WANTS_LINK || localStorage.getItem(HIDE_KEY) !== '1'; } catch (e) { return true; } }

export async function mountGetStarted(el, asked = false) {   // asked: they tapped "Start a night", so it shows even if they hid it once
  if (!el) return;
  if (!asked && !getStartedShows()) return;

  // On a phone the store can't install anything: say so, and src-tag.js turns the button into "send it to my laptop"
  // (2026-10-11: 8 of 10 site sign-ups never used the extension). Nor is there an extension to wait two seconds for.
  const onPhone = /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
    || (window.matchMedia && matchMedia('(pointer: coarse)').matches && window.innerWidth < 900);
  const android = /Android/i.test(navigator.userAgent);
  const [hasExtension, invite] = await Promise.all([
    onPhone ? false : detectExtension(),
    window.getMyInvite().catch(() => null),
  ]);
  const invited = !!(invite && invite.invitedCount > 0);

  const installBody = window.HERAE_APP
    ? ''
    : hasExtension
    ? ''
    : onPhone
      ? android   // the app always; an iPhone the laptop first, the room last (founder 12-22; room.js gate() is the same order)
      ? `<p class="gs-text">Free. Works with Netflix, YouTube and more.</p>
       <a class="btn btn-gold gs-cta" href="/android?utm_source=get_started">Get the app</a>`
      : `<p class="gs-text">Works with Netflix, YouTube and more. The iPhone app is coming soon.</p>
       <a class="btn btn-gold gs-cta" href="${STORE_URL}" target="_blank" rel="noopener" data-handoff-email="${escapeHtml((invite && invite.email) || '')}">Send it to my laptop</a>
       <p class="gs-text"><a href="room.html">I only have this iPhone</a></p>`
      : `<p class="gs-text">Free. Works with Netflix, YouTube and more.</p>
       <a class="btn btn-gold gs-cta" href="${STORE_URL}" target="_blank" rel="noopener">Add to Chrome — free</a>
       <p class="gs-text">Can't add it on this computer? <a href="room.html">Watch YouTube together here</a>.</p>`;

  // One tap to send it the way they already talk (2026-10-01: "even a non-tech user should be able to do it").
  // no Herae in this browser: the link opens the web room, where they'll be waiting (room.js)
  if (invite && !hasExtension && !window.HERAE_APP) invite.url += '?room=1';
  const shareText = invite ? `Watch something with me? It plays on both our screens at the same time and we can talk while it's on: ${invite.url}` : '';
  const inviteBody = invite
    ? `<p class="gs-text">They don’t need an account.</p>
       <div class="gs-share">
         <a class="btn btn-gold gs-share-btn" href="https://wa.me/?text=${encodeURIComponent(shareText)}" target="_blank" rel="noopener">${icon('chat', 16)} WhatsApp</a>
         <a class="btn btn-ghost gs-share-btn gs-sec" href="mailto:?subject=${encodeURIComponent('Movie night?')}&body=${encodeURIComponent(shareText)}">${icon('mail', 16)} Email</a>
         <button type="button" class="btn btn-ghost gs-share-btn gs-sec gs-native" hidden>${icon('share', 16)} Share</button>
       </div>
       <div class="gs-link-row">
         <code class="gs-link">${escapeHtml(invite.url)}</code>
         <button type="button" class="btn btn-ghost gs-copy">${icon('copy', 15)} Copy link</button>
       </div>
       <form class="gs-email" novalidate>
         <label class="gs-email-label" for="gsEmail">Or let Herae email them the setup</label>
         <div class="gs-email-row">
           <input id="gsEmail" class="gs-email-input" type="email" inputmode="email" autocomplete="off" placeholder="their email address" maxlength="254">
           <button type="submit" class="btn btn-ghost gs-email-send">Send</button>
         </div>
         <div class="gs-email-msg" aria-live="polite"></div>
       </form>`
    : `<p class="gs-text">Open Herae from your Chrome toolbar and use <b>Invite</b> to get a link to send them.</p>`;

  const watchBody = `<p class="gs-text">Open any film. It stays in step for you both, with your call right there.</p>
       <div class="gs-plan-anchor"></div>`;

  el.innerHTML = `
    <section class="gs-card" aria-labelledby="gsHeading">
      <div class="gs-head">
        <h2 id="gsHeading">Your first night, in three steps</h2>
        <button type="button" class="gs-hide" title="Hide this">Hide</button>
      </div>
      <ol class="gs-steps">
        ${step(1, hasExtension || window.HERAE_APP, window.HERAE_APP ? 'Get Herae' : android ? 'Get the Herae app' : onPhone ? 'Open Herae on your laptop' : 'Add Herae to Chrome', installBody)}
        ${step(2, invited, 'Send your person your link', inviteBody)}
        ${step(3, false, 'Press play together', watchBody)}
      </ol>
    </section>`;
  el.hidden = false;
  if (WANTS_LINK) setTimeout(() => { const s = el.querySelectorAll('.gs-steps > li')[1]; if (s) s.scrollIntoView({ block: 'center' }); }, 300);

  // Copying or sharing the link was the one step in activation with no instrument at all, so four straight days of
  // "nobody connected" could not be read as "they never tried" or "they tried and their person never arrived" (10-21).
  const sent = (via) => { try { window.trackEvent && window.trackEvent('partner_invite_sent', { via }); } catch (e) { /* never block */ } };

  // WhatsApp is the big button and was never counted (12-29): someone who used it looked like someone who gave up
  for (const [q, via] of [['[href^="https://wa.me/"]', 'whatsapp'], ['[href^="mailto:"]', 'email']]) { const a = el.querySelector('.gs-share ' + q); if (a) a.addEventListener('click', () => sent(via)); }
  const native = el.querySelector('.gs-native');
  if (native && navigator.share) {
    native.hidden = false; if (onPhone) el.querySelector('.gs-share [href^="mailto:"]').remove();   // a phone's Share has mail in it
    native.addEventListener('click', () => { sent('share'); navigator.share({ text: shareText }).catch(() => {}); });
  }
  const copyBtn = el.querySelector('.gs-copy');
  if (copyBtn) {
    copyBtn.addEventListener('click', async () => {
      const ok = await copyText(invite.url);
      if (ok) sent('copy');
      copyBtn.textContent = ok ? 'Copied' : 'Press Ctrl+C';
      setTimeout(() => { copyBtn.innerHTML = `${icon('copy', 15)} Copy`; }, 1800);
    });
  }
  // Connected but no night yet → pick the evening now (PMF.md 2026-10-05: "we haven't had a free evening yet").
  // Same card as after a night, in its first-night mode; best-effort, the steps above work without it.
  const planAnchor = el.querySelector('.gs-plan-anchor');
  if (planAnchor && window.getContacts && !/[?&]plan=1\b/.test(location.search)) {   // ?plan=1: the same card leads the page (memories.js)
    window.getContacts().then((r) => {
      const partner = ((r && r.contacts) || [])[0];
      if (partner && partner.username) mountPlanNext(planAnchor, { partner: partner.username, via: 'first', shareLink: invite && invite.url });
    }).catch(() => {});
  }
  // "Let Herae email them" (server/src/partner-invite-email.js, PMF.md 2026-10-04): the inviter stops being the
  // middleman — Herae sends the three steps, plus one reminder a day later if they haven't joined.
  const emailForm = el.querySelector('.gs-email');
  if (emailForm) {
    emailForm.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const input = emailForm.querySelector('.gs-email-input');
      const btn = emailForm.querySelector('.gs-email-send');
      const msg = emailForm.querySelector('.gs-email-msg');
      const addr = input.value.trim();
      if (!addr) { msg.textContent = 'Type their email address first.'; input.focus(); return; }
      btn.disabled = true; msg.textContent = 'Sending…';
      try {
        await window.apiRequest('/api/invite/email', { method: 'POST', body: JSON.stringify({ email: addr }) });
        msg.textContent = `Sent. ${addr} will get the three steps from Herae, and one reminder tomorrow if they haven't joined yet.`;
        input.value = '';
      } catch (e) {
        msg.textContent = (e && e.message) || 'Could not send it. Try again, or send them your link above.';
      }
      btn.disabled = false;
    });
  }
  el.querySelector('.gs-hide').addEventListener('click', () => {
    try { localStorage.setItem(HIDE_KEY, '1'); } catch (e) { /* ignore */ }
    el.hidden = true;
  });
}
