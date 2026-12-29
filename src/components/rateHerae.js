// rateHerae.js — after a real night, ask for a Chrome Web Store rating (STRATEGY_LOOP.md, search arm, 2026-10-05).
//
// The store ranks extensions on ratings and engagement; Herae had 4 ratings and never asked anyone. Extensions that ask
// at a success moment collect ratings every day (Web Highlights: 1.6k). Asked once per browser, only after a night of
// 10+ minutes, never with an incentive, and "something was off?" sits right next to it — everyone sees both, so it is
// a plain ask, not a filter that only sends happy people to the store.
'use strict';

const STORE_REVIEWS = 'https://chromewebstore.google.com/detail/kadhimjoddiaenogicbdnejoabdiimgn/reviews?utm_source=review_rate';
const ISSUE = 'https://herae.app/api/q/night/2';
export const RATE_ASKED_KEY = 'herae_rate_asked';
const KEY = RATE_ASKED_KEY;

export function mountRateHerae(anchor, { durationMs } = {}) {
  if (!anchor || !(durationMs >= 10 * 60 * 1000)) return null;
  if (window.HERAE_APP) return null;   // a Chrome Web Store review means nothing inside the Android app
  // 'shown' is from before 12-30, when it was written on page load even if the card was never scrolled to: those get one real ask.
  try { const was = localStorage.getItem(KEY); if (was && was !== 'shown') return null; } catch (e) { return null; }
  const track = (action) => { try { window.trackEvent && window.trackEvent('store_rating_ask', { action }); } catch (e) { /* best-effort */ } };
  const done = (action) => { try { localStorage.setItem(KEY, action); } catch (e) { /* ignore */ } };
  const card = document.createElement('div');
  card.className = 'rate-herae';
  card.innerHTML = `
    <div class="rate-herae-title">Did Herae make tonight easier?</div>
    <div class="rate-herae-sub">Ratings are how other long-distance couples find Herae in the Chrome Web Store. If tonight worked, a quick rating helps more than you'd think.</div>
    <div class="rate-herae-row">
      <a class="btn btn-gold rate-herae-go" href="${STORE_REVIEWS}" target="_blank" rel="noopener">Rate Herae</a>
      <a class="btn btn-ghost rate-herae-issue" href="${ISSUE}" target="_blank" rel="noopener">Something was off? Tell us</a>
      <button type="button" class="rate-herae-later">Not now</button>
    </div>`;
  anchor.after(card);
  // Once per browser even when ignored: marking only on a click showed it after every night (11-09: 14× in 12 days).
  const seen = new IntersectionObserver((es) => { if (es.some((en) => en.isIntersecting)) { seen.disconnect(); done('seen'); track('shown'); } }, { threshold: 0.6 });
  seen.observe(card);
  card.querySelector('.rate-herae-go').addEventListener('click', () => { track('rate'); done('rate'); card.querySelector('.rate-herae-sub').textContent = 'Thank you, it really helps.'; });
  card.querySelector('.rate-herae-issue').addEventListener('click', () => { track('issue'); done('issue'); });
  card.querySelector('.rate-herae-later').addEventListener('click', () => { track('dismiss'); done('dismiss'); card.remove(); });
  return card;
}
