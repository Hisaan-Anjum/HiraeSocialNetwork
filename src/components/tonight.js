// tonight.js — the first thing on Home for someone with a person to watch with (12-22): that person, and one tap to be watching.
// Walking the site as a couple the day after night one, Home never mentioned the partner: 44 of 56 couples had no second night in 3 days.
import { escapeHtml as esc } from '../lib/util.js';

export async function mountTonight(before) {
  const st = await apiRequest('/api/profile/watch/connect-state').catch(() => null);
  if (!st || !st.partner || document.querySelector('.tonight')) return;
  const guest = /^friend\d*(_\w{4})?$/.test(st.partner); const who = guest ? 'your person' : st.partner; const q = encodeURIComponent(st.partner);
  const el = document.createElement('section'); el.className = 'tonight'; el.setAttribute('aria-label', 'Watch together');
  el.innerHTML = `<div class="tonight-txt"><b>${st.partnerOnline ? `${esc(who[0].toUpperCase() + who.slice(1))} is here now` : `Watch with ${esc(who)} tonight?`}</b>
      <span>${st.planned ? 'Your next night is planned. Or start early.' : 'Open your room. We tell them you’re waiting, and it plays for you both.'}</span></div>
    <div class="tonight-acts"><a class="btn btn-primary" href="room.html?with=${q}">Watch now</a>${st.planned || guest ? '' : `<a class="btn btn-ghost" href="memories.html?plan=1&with=${q}&via=bar">Pick a time</a>`}</div>`;
  const note = (action) => { if (typeof trackEvent === 'function') trackEvent('connect_nudge', { step: 'tonight', action }); };
  el.querySelectorAll('a').forEach((a) => { a.onclick = () => note('open'); });
  before.before(el); note('shown');
}
