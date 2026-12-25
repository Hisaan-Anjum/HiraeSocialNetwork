// tuneFeed.js — "Tune your feed" (founder 12-25): a small button by the feed's title opens the picker's sheet. What they tap leans the films in
// their posts and reels that way for a while, less each day and with each thing they do there, as the feed learns (server feed-steer.js, which also sends the words).
import { icon } from '../lib/icons.js';
import { escapeHtml } from '../lib/util.js';

const URL = '/api/posts/steer';

/** `changed()` runs once a new choice is saved: the caller loads its feed again. */
export async function mountTune(button, changed) {
  if (!button || !window.apiRequest) return;
  let r; try { r = await window.apiRequest(URL); } catch (e) { return; }   // no button rather than one that does nothing
  const groups = r.groups, none = () => Object.fromEntries(groups.map((g) => [g.key, []]));
  let want = r.want || none();
  const picked = (yes) => groups.flatMap((g) => g.options.filter(([k]) => want[g.key].includes(yes ? k : `-${k}`)).map(([, name]) => name));
  const paint = () => { const up = picked(true), on = up.length || picked(false).length;
    const said = up.length ? up[0] + (up.length > 1 ? ` +${up.length - 1}` : '') : on ? `Less ${picked(false)[0].toLowerCase()}` : 'Tune';
    button.classList.toggle('is-on', !!on); button.setAttribute('aria-label', on ? `Tune your feed. Now: ${said}` : 'Tune your feed'); button.innerHTML = `${icon('sliders', 16)}<span>${escapeHtml(said)}</span>`; button.hidden = false; };
  const state = (g, k) => (want[g].includes(k) ? 'true' : want[g].includes(`-${k}`) ? 'mixed' : 'false');
  const press = (b) => { const s = state(b.dataset.g, b.dataset.k); b.setAttribute('aria-pressed', s); b.setAttribute('aria-label', s === 'mixed' ? `Less ${b.textContent}` : b.textContent); };
  paint();
  button.onclick = () => {
    if (document.querySelector('.fd-sheet:not(.off)')) return;
    const before = want, w = document.createElement('div'); w.className = 'fd-sheet'; want = Object.fromEntries(Object.entries(before).map(([k, l]) => [k, [...l]]));
    w.innerHTML = `<div role="dialog" aria-modal="true" aria-label="Tune your feed" tabindex="-1"><i class="grab" aria-hidden="true"></i><div class="hd"><b>Tune your feed</b><button type="button" id="fc">Clear</button><button type="button" class="fd-x" aria-label="Close"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
      <p class="fd-tip">Tap once for more, twice for less. It’s a push, not a filter: what you watch, like and skip soon takes over.</p>
      <div class="bd">${groups.map((g) => `<h2>${escapeHtml(g.name)}</h2><div class="fd-chips">${g.options.map(([k, name]) => `<button type="button" data-g="${g.key}" data-k="${k}">${escapeHtml(name)}</button>`).join('')}</div>`).join('')}</div>
      <button type="button" class="fd-go" id="fg">Done</button></div>`;
    document.body.appendChild(w); const box = w.firstChild, go = box.querySelector('#fg'), chips = box.querySelectorAll('.fd-chips button'); chips.forEach(press);
    requestAnimationFrame(() => w.classList.add('on')); box.focus({ preventScroll: true });
    let shut = null;
    const close = () => { if (w.classList.contains('off')) return false; w.classList.remove('on'); w.classList.add('off'); setTimeout(() => w.remove(), 220); if (shut) shut(); button.focus({ preventScroll: true }); return true; };
    const leave = () => { if (close()) want = before; };   // closed without Done: nothing changed
    const save = async () => {
      if (JSON.stringify(want) === JSON.stringify(before)) return leave();
      go.disabled = true; go.textContent = 'Saving…';
      try { const now = want, d = await window.apiRequest(URL, { method: 'PUT', body: JSON.stringify(now) }); close(); want = d.want || none(); paint(); changed(); }
      catch (e) { go.disabled = false; go.textContent = 'That didn’t save. Try again'; }
    };
    if (window.heraeBackClose) shut = window.heraeBackClose(leave);
    w.addEventListener('click', (e) => {
      if (go.disabled) return;
      if (e.target === w || e.target.closest('.fd-x')) return leave(); if (e.target.closest('#fg')) return save();
      if (e.target.closest('#fc')) { want = none(); chips.forEach(press); return; }
      const b = e.target.closest('.fd-chips button'); if (!b) return;
      const { g, k } = b.dataset, was = state(g, k); want[g] = want[g].filter((x) => x !== k && x !== `-${k}`);   // yes, less, neither
      if (was === 'false') want[g].push(k); else if (was === 'true') want[g].push(`-${k}`); press(b);
    });
    w.addEventListener('keydown', (e) => { if (e.key === 'Escape') leave(); });
  };
}
