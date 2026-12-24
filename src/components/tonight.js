// tonight.js — the first thing on Home for someone with a person to watch with (12-22): that person, and one tap to be watching.
// Walking the site as a couple the day after night one, Home never mentioned the partner: 44 of 56 couples had no second night in 3 days.
import { personPick, watchPeople, defaultWith, isGuestName } from './personPick.js';

export async function mountTonight(before) {
  const st = await apiRequest('/api/profile/watch/connect-state').catch(() => null);
  if (!st || !st.partner || document.querySelector('.tonight')) return;
  const people = await watchPeople(); let who = await defaultWith((people[0] && people[0].username) || st.partner);   // the same first person as every other picker
  const el = document.createElement('section'); el.className = 'tonight'; el.setAttribute('aria-label', 'Watch together');
  el.innerHTML = '<div class="tonight-txt"><b></b><span></span></div><div class="tonight-acts"></div>';
  const note = (action) => { if (typeof trackEvent === 'function') trackEvent('connect_nudge', { step: 'tonight', action }); };
  // the name in the title is the person picker (founder 12-22): change it, and both buttons go to that person
  const pick = personPick(people.length ? people : [{ username: st.partner, online: st.partnerOnline }], who, (u) => { who = u; paint(); note('pick'); }, { light: true });
  function paint() {
    const c = people.find((x) => x.username === who) || {}; const isPartner = who === st.partner; const on = isPartner ? st.partnerOnline : c.online;
    const t = el.querySelector('.tonight-txt b'); t.textContent = ''; t.append(on ? '' : 'Watch with ', pick, on ? ' is here now' : ' tonight?');
    el.querySelector('.tonight-txt > span').textContent = isPartner && st.planned ? 'Your next night is planned. Or start early.' : 'Open your room. We tell them you’re waiting, and it plays for you both.';
    const q = encodeURIComponent(who);
    el.querySelector('.tonight-acts').innerHTML = `<a class="btn btn-primary" href="room.html?with=${q}">Watch now</a>${(isPartner && st.planned) || isGuestName(who) ? '' : `<a class="btn btn-ghost" href="memories.html?plan=1&with=${q}&via=bar">Pick a time</a>`}${isGuestName(who) ? '' : `<a class="btn btn-ghost" href="find.html?from=tonight&with=${q}">Pick a film for us</a>`}`;
    el.querySelectorAll('.tonight-acts a').forEach((a) => { a.onclick = () => note('open'); });
  }
  paint(); before.before(el); note('shown');
}
