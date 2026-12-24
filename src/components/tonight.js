// tonight.js — the first thing on Home for someone with a person to watch with (12-22): that person, and one tap to be watching.
// Walking the site as a couple the day after night one, Home never mentioned the partner: 44 of 56 couples had no second night in 3 days.
import { icon } from '../lib/icons.js';
import { personPick, watchPeople, defaultWith, isGuestName } from './personPick.js';

// Nobody to watch with yet: the same card, the same place, still the first thing on Home (founder 12-24: "the main function … super easy for people to quickly do").
// One button shows the steps for this device (getStarted.js) under it; before that the page isn't a wall of instructions.
function alone(before, steps) {
  const el = document.createElement('section'); el.className = 'tonight'; el.setAttribute('aria-label', 'Watch together');
  el.innerHTML = `<div class="tonight-txt"><b>Watch together tonight</b><span>Send one link. They tap it, and it plays for you both, with your call on top.</span></div>
    <div class="tonight-acts"><button type="button" class="btn btn-primary">${icon('play', 18)}<span>Start a night</span></button><a class="btn btn-ghost" href="social.html#discover">${icon('users', 18)}<span>Find someone</span></a><a class="btn btn-ghost" href="find.html?from=tonight">${icon('film', 18)}<span>Pick a film</span></a></div>`;
  const note = (action) => { if (typeof trackEvent === 'function') trackEvent('connect_nudge', { step: 'tonight_alone', action }); };
  const go = el.querySelector('button'), open = async () => { go.disabled = true; await steps(); go.disabled = false; const c = document.querySelector('.gs-card'); if (c) c.scrollIntoView({ block: 'start', behavior: 'smooth' }); };
  go.onclick = () => { note('open'); open(); }; el.querySelectorAll('a').forEach((a) => { a.onclick = () => note('open'); });
  before.before(el); note('shown'); if (/[?&]do=night\b/.test(location.search)) open();
}
/** → 'partner', 'alone' or null (couldn't ask). */
export async function mountTonight(before, steps) {
  const st = await apiRequest('/api/profile/watch/connect-state').catch(() => null);
  if (!st || document.querySelector('.tonight')) return null; if (!st.partner) { alone(before, steps); return 'alone'; }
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
    el.querySelector('.tonight-acts').innerHTML = `<a class="btn btn-primary" href="room.html?with=${q}">${icon('play', 18)}<span>Watch now</span></a>${(isPartner && st.planned) || isGuestName(who) ? '' : `<a class="btn btn-ghost" href="memories.html?plan=1&with=${q}&via=bar">${icon('calendar', 18)}<span>Pick a time</span></a>`}${isGuestName(who) ? '' : `<a class="btn btn-ghost" href="find.html?from=tonight&with=${q}">${icon('film', 18)}<span>Pick a film</span></a>`}`;
    el.querySelectorAll('.tonight-acts a').forEach((a) => { a.onclick = () => note('open'); });
  }
  paint(); before.before(el); note('shown'); return 'partner';
}
