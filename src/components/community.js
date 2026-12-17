// community.js — nudges into community actions (founder 12-06): "Today on Herae" (quests, streak, Herae's suggestions)
// on Home, a small pop-up elsewhere with the one suggestion that matters now, and the Nudge menu people use to send
// one themselves (a person's page, a group's page). Everything here comes from /api/nudges; every line is real.
import { escapeHtml } from '../lib/util.js';
import { icon } from '../lib/icons.js';

const SEEN = 'herae_nudge_seen'; const LAST = 'herae_nudge_pop_at';
const seen = () => { try { return JSON.parse(localStorage.getItem(SEEN) || '[]'); } catch (e) { return []; } };
const markSeen = (key) => { try { localStorage.setItem(SEEN, JSON.stringify([key, ...seen().filter((k) => k !== key)].slice(0, 80))); } catch (e) { /* private mode */ } };

export function loadCommunity() { return window.apiRequest('/api/nudges'); }

export function renderTodayCard(d) {
  if (!d || !d.quests) return '';
  const q = d.quests; const done = q.items.filter((i) => i.done).length;
  const sugs = (d.suggestions || []).slice(0, 3);
  return `<section class="feed-card td-card" aria-label="Today on Herae">
    <div class="td-head"><span class="td-title">${icon('zap', 18)} Today on Herae</span>
      <span class="td-streak${q.streak ? ' is-on' : ''}"${q.saves ? ` title="${q.saves} streak save${q.saves === 1 ? '' : 's'}: a missed day won’t end your streak"` : ''}>${q.streak ? `${q.streak}-day streak` : 'Start a streak today'}${q.saves ? ` · ${q.saves} save${q.saves === 1 ? '' : 's'}` : ''}</span></div>
    ${q.week ? weekBlock(q.week) : ''}
    ${q.savedNow ? `<p class="td-saved">${icon('zap', 13)} A streak save kept your streak going.</p>` : ''}
    <div class="td-progress" aria-label="${done} of ${q.items.length} done"><span style="width:${Math.round((done / q.items.length) * 100)}%"></span></div>
    <ul class="td-quests">${q.items.map((i) => `<li class="${i.done ? 'is-done' : ''}"><a href="${escapeHtml(i.href)}">
      <span class="td-tick" aria-hidden="true">${i.done ? icon('check', 13) : ''}</span><span class="td-label">${escapeHtml(i.label)}</span>
      ${i.points ? `<span class="td-pts">+${i.points}</span>` : ''}</a></li>`).join('')}</ul>
    ${(d.pairs || []).length ? `<div class="td-pairs">${d.pairs.map((p) => `<a class="td-pair${p.atRisk ? ' is-risk' : ''}" href="user.html?u=${encodeURIComponent(p.username)}">
      <span class="td-pair-n">${p.weeks}</span><span><b>${p.weeks}-week movie-night streak</b> with ${escapeHtml(p.name)}${p.atRisk ? ' · ends Sunday' : ''}</span></a>`).join('')}</div>` : ''}
    ${renderBoard(d.board, 'This week among friends')}
    ${d.togetherHint ? `<a class="td-together" href="upgrade.html?from=streak">${icon('zap', 13)} Together adds a streak save every week, so a busy day never ends your streak.</a>` : ''}
    ${sugs.length ? `<div class="td-sugs">${sugs.map((s) => `<a class="td-sug" href="${escapeHtml(s.href)}" data-nudge-key="${escapeHtml(s.key)}">
      <span>${escapeHtml(s.text)}</span><b>${escapeHtml(s.cta || 'Open')} ${icon('chevronRight', 13)}</b></a>`).join('')}</div>` : ''}
  </section>`;
}

// This week's movie-night goal: a fresh start every Monday, the bar fills as the nights happen (goal gradient).
function weekBlock(w) {
  const pct = Math.min(100, Math.round((w.nights / w.goal) * 100)); const left = Math.max(0, w.goal - w.nights);
  const line = w.done ? `Goal met: ${w.nights} night${w.nights === 1 ? '' : 's'} together this week`
    : w.newWeek && !w.nights ? `New week, fresh start: ${w.goal} nights together is the goal`
    : `${left} more night${left === 1 ? '' : 's'} together to reach this week’s goal · ${w.daysLeft ? `${w.daysLeft} day${w.daysLeft === 1 ? '' : 's'} left` : 'ends tonight'}`;
  return `<a class="td-week${w.done ? ' is-done' : ''}" href="memories.html#watch">
    <span class="td-week-n">${Math.min(w.nights, w.goal)}/${w.goal}</span>
    <span class="td-week-text"><b>This week’s movie nights</b><small>${escapeHtml(line)}</small><span class="td-week-bar"><span style="width:${pct}%"></span></span></span></a>`;
}

// A level reached or a badge earned is celebrated once, the next time Home opens (a reward when it's real, never a
// lottery: the points and badges come from what people actually did).
export function celebrate(profile) {
  if (!profile || !profile.level) return;
  let seen; try { seen = JSON.parse(localStorage.getItem('herae_seen_play') || 'null'); } catch (e) { seen = null; }
  const now = { level: profile.level.n, badges: (profile.badges || []).map((b) => b.id) };
  try { localStorage.setItem('herae_seen_play', JSON.stringify(now)); } catch (e) { /* private mode */ }
  if (!seen) return;   // the first look sets the baseline: nothing to celebrate yet
  const fresh = (profile.badges || []).filter((b) => !seen.badges.includes(b.id));
  const up = now.level > seen.level;
  if (!up && !fresh.length) return;
  const el = document.createElement('div'); el.className = 'cd-backdrop cel-backdrop';
  el.innerHTML = `<div class="cel-card" role="dialog" aria-modal="true" aria-label="Well done">
    <div class="cel-burst" aria-hidden="true">${'<i></i>'.repeat(14)}</div>
    <div class="cel-ico">${icon(up ? 'trophy' : 'star', 34)}</div>
    <h2>${up ? `Level ${profile.level.n}: ${escapeHtml(profile.level.name)}` : fresh.length === 1 ? `New badge: ${escapeHtml(fresh[0].label)}` : `${fresh.length} new badges`}</h2>
    <p>${up ? (profile.level.next ? `${profile.level.next.at - profile.level.points} points to ${escapeHtml(profile.level.next.name)}. Nights together count most.` : 'The top level on Herae.')
      : escapeHtml(fresh.map((b) => b.help || b.label).join(' · '))}</p>
    ${up && fresh.length ? `<p class="cel-also">And new: ${escapeHtml(fresh.map((b) => b.label).join(', '))}</p>` : ''}
    <button type="button" class="btn btn-primary">Nice</button></div>`;
  let back = null; const close = () => { el.remove(); if (back) back(); };
  el.addEventListener('click', (e) => { if (e.target === el || e.target.closest('button')) close(); });
  document.body.appendChild(el); if (window.heraeBackClose) back = window.heraeBackClose(close);   // Back closes it (founder 12-17)
}

// This week's points (Herae Play): the top 3, and you if you're further down.
export function renderBoard(b, title) {
  if (!b || !b.top || b.top.length < 2) return '';
  const rows = b.top.slice(0, 3); if (b.me.rank > 3) { const m = b.top.find((r) => r.me); if (m) rows.push(m); }
  return `<div class="td-board"><div class="td-board-h">${icon('trophy', 14)} ${escapeHtml(title)}</div>
    ${rows.map((r) => `<a class="td-row${r.me ? ' is-me' : ''}" href="user.html?u=${encodeURIComponent(r.username)}"><span class="td-rank">${r.rank}</span>
      ${r.avatarUrl ? `<img class="td-av" src="${escapeHtml(r.avatarUrl)}" alt="" loading="lazy">` : `<span class="td-av">${escapeHtml((r.name || '?').charAt(0).toUpperCase())}</span>`}
      <span class="td-name">${r.me ? 'You' : escapeHtml(r.name)}</span><span class="td-pts">${r.pts} pts</span></a>`).join('')}
    <p class="td-board-note">A night together 10 · a post 4 · a comment 2 · a like on your post 2. Starts again every Monday.</p></div>`;
}

// Points, the moment they're earned (Herae Play): a small "+4" that floats up.
export function xpToast(n, label) {
  if (!n) return;
  const t = document.createElement('div'); t.className = 'xp-toast'; t.setAttribute('role', 'status');
  t.innerHTML = `<b>+${n}</b> ${escapeHtml(label || 'points')}`;
  document.body.appendChild(t); requestAnimationFrame(() => t.classList.add('is-in'));
  setTimeout(() => { t.classList.remove('is-in'); setTimeout(() => t.remove(), 300); }, 2200);
}
window.heraeXp = xpToast;

// The pop-up: one suggestion, at most once every 2 hours, never the same one twice; closing it counts as seen.
export async function mountNudgePopup() {
  if (!(window.getAuth && (window.getAuth() || {}).token)) return;
  // never over what they just came back to do (a do=… intent after sign-up), nor in their first minutes
  try { if (/[?&](do|in|party)=/.test(location.search) || Date.now() - Number(localStorage.getItem('herae_signup_at') || 0) < 20 * 6e4) return; } catch (e) { /* */ }
  await new Promise((r) => setTimeout(r, 4000));   // after the page has settled, never over it while it loads
  try { if (Date.now() - Number(localStorage.getItem(LAST) || 0) < 2 * 36e5) return; } catch (e) { return; }
  let d; try { d = await loadCommunity(); } catch (e) { return; }
  const s = (d.suggestions || []).find((x) => !seen().includes(x.key)); if (!s) return;
  const el = document.createElement('div'); el.className = 'nudge-pop'; el.setAttribute('role', 'status');
  el.innerHTML = `<span class="nudge-pop-ico" aria-hidden="true">${icon('sparkle', 18)}</span><span class="nudge-pop-text">${escapeHtml(s.text)}</span>
    <a class="btn btn-primary nudge-pop-go" href="${escapeHtml(s.href)}">${escapeHtml(s.cta || 'Open')}</a>
    <button type="button" class="nudge-pop-x" aria-label="Close">${icon('x', 16)}</button>`;
  const close = () => { markSeen(s.key); el.classList.remove('is-in'); setTimeout(() => el.remove(), 250); };
  el.querySelector('.nudge-pop-x').onclick = close;
  el.querySelector('.nudge-pop-go').onclick = () => markSeen(s.key);
  document.body.appendChild(el); requestAnimationFrame(() => el.classList.add('is-in'));
  try { localStorage.setItem(LAST, String(Date.now())); } catch (e) { /* */ }
  setTimeout(() => { if (el.isConnected) close(); }, 14000);
}
// a suggestion clicked in the card is seen too, so the pop-up never repeats it
document.addEventListener('click', (e) => { const a = e.target.closest && e.target.closest('[data-nudge-key]'); if (a) markSeen(a.dataset.nudgeKey); });

const WHY = { off: 'They’ve turned nudges off.', stranger: 'Nudges are for friends, matches and people in your groups.', today: 'This group already had a nudge today. Try again tomorrow.' };

// Options for a person ({ to }) or a group ({ group }). Returns null when there is nothing to send (no button then).
export async function nudgeOptions(target) {
  const r = await window.apiRequest(target.group ? `/api/nudges/group/${encodeURIComponent(target.group)}` : `/api/nudges/to/${encodeURIComponent(target.to)}`).catch(() => null);
  return r && r.options && r.options.length ? r : null;
}

// The menu under `anchor` (its parent is positioned): each option sends once; a sent one says so.
export function openNudgeMenu(anchor, target, opts) {
  const wrap = anchor.parentElement; let m = wrap.querySelector('.nudge-menu');
  if (m) { m.remove(); return; }
  m = document.createElement('div'); m.className = 'ph-menu nudge-menu'; m.setAttribute('role', 'menu');
  m.innerHTML = `<div class="nudge-menu-head">${target.group ? 'Nudge everyone in the group' : 'Send a nudge'}</div>
    ${opts.can ? '' : `<p class="nudge-menu-why">${escapeHtml(WHY[opts.reason] || 'Nothing to send right now.')}</p>`}
    ${opts.options.map((o, i) => `<button type="button" role="menuitem" data-i="${i}" ${o.sent || !opts.can ? 'disabled' : ''}>${escapeHtml(o.label)}${o.sent ? ' · sent' : ''}</button>`).join('')}
    <p class="nudge-menu-note">${target.group ? 'Everyone in the group sees it in their notifications.' : 'They see it in their notifications, from you.'}</p>`;
  wrap.appendChild(m);
  if (m.getBoundingClientRect().left < 8) { m.style.left = '0'; m.style.right = 'auto'; }   // a button on the left opens to the right
  m.addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-i]'); if (!b || b.disabled) return;
    const o = opts.options[+b.dataset.i]; b.disabled = true;
    try {
      await window.apiRequest('/api/nudges', { method: 'POST', body: JSON.stringify({ ...target, kind: o.kind, ref: o.ref }) });
      o.sent = true; b.textContent = `${o.label} · sent`;
      if (target.group) { opts.can = false; m.querySelectorAll('button[data-i]').forEach((x) => { x.disabled = true; }); }
    } catch (err) { b.disabled = false; const p = document.createElement('p'); p.className = 'nudge-menu-why'; p.textContent = err.message || 'Couldn’t send that.'; b.after(p); }
  });
  setTimeout(() => document.addEventListener('click', function off(e) { if (!m.contains(e.target) && e.target !== anchor && !anchor.contains(e.target)) { m.remove(); document.removeEventListener('click', off); } }), 0);
}
