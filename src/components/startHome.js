// startHome.js — the simple Home (founder 12-25): a newcomer sees only what they came for, watching with someone they know, meeting someone new or
// finding a film, until they have done one thing here (a film, a swipe, a night). Then the whole Home, exactly as it was, for good. The server decides which
// (watch-profile.js startOf); the parts are the ones Home already has, one at a time.
import { icon } from '../lib/icons.js';
import { escapeHtml } from '../lib/util.js';
import { mountGetStarted } from './getStarted.js';
import { mountTonight } from './tonight.js';

const DONE = 'herae_home_full';   // this person's Home is the whole one: no question to the server next time
const DOORS = {
  know: ['heart', 'With someone I know', 'Send one link. Same film, same second, their face beside it.'],
  meet: ['users', 'With someone new', 'Meet people who love the films you love.'],
  film: ['sparkle', 'Help me pick a film', 'Tap a few you love and get one for tonight.'],
};
// what each of the first three gives, as a picture (founder 01-01: "simple but enticing, it looks very boring")
const ART = { know: `<img src="/img/start-him.jpg" alt=""><img src="/img/start-her.jpg" alt=""><u>${icon('heart', 18)}</u>`, meet: '<img src="/img/people-card.jpg" alt="">', film: '' };
const cls = document.body.classList, tell = (choice) => window.apiRequest('/api/profile/watch/choice', { method: 'POST', body: JSON.stringify({ choice, via: 'site' }) }).catch(() => null);

/** `full()` draws the whole Home: at once for everyone it is for, else when they ask for it. */
export async function mountStart(me, full) {
  const known = () => { try { return localStorage.getItem(DONE) === me; } catch (e) { return false; } }, keep = () => { try { localStorage.setItem(DONE, me); } catch (e) { /* asked again next time */ } };
  let drawn = false;   // an impatient finger must not draw Home twice
  const whole = () => { if (drawn) return; drawn = true; cls.remove('home-wait', 'home-start'); const box = document.getElementById('startHome'); if (box) box.remove(); full(); };
  // a link to something on the whole Home (a plan, a post to write, a reel)
  if (known() || location.hash.length > 1 || /[?&]plan=/.test(location.search)) return whole();
  cls.add('home-wait');
  const st = await Promise.race([window.apiRequest('/api/profile/watch/connect-state').catch(() => null), new Promise((r) => setTimeout(r, 4000))]);   // no answer: the whole Home, as always
  if (!st || !st.start) { if (st) keep(); return whole(); }
  addEventListener('pageshow', (e) => { if (e.persisted && cls.contains('home-start')) location.reload(); });   // Back to here from the browser's memory: it may have worked meanwhile
  const box = document.createElement('div'); box.id = 'startHome'; document.querySelector('.page-wrap').prepend(box);
  const note = (action, k) => { if (typeof trackEvent === 'function') trackEvent('connect_nudge', { step: `home_${k}`, action }); };
  const door = (k) => `<button type="button" class="sh-door" data-door="${k}"><i>${icon(DOORS[k][0], 22)}</i><span><b>${DOORS[k][1]}</b><small>${DOORS[k][2]}</small></span>${icon('chevronRight', 18)}<em class="sh-art" aria-hidden="true">${ART[k]}</em></button>`;
  const draw = async (k) => {
    cls.remove('home-wait'); cls.add('home-start'); document.body.dataset.start = k; note('shown', k);
    const others = Object.keys(DOORS).filter((x) => x !== k);
    box.innerHTML = `${k === 'ask' ? '<h1>Make tonight a movie night</h1>' : k === 'meet' ? '<h1>Someone to watch with</h1>' : ''}<div class="sh-main"></div>${k === 'ask' ? '' : '<p class="sh-or">Or</p>'}<div class="sh-doors">${others.map(door).join('')}</div>
      <button type="button" class="sh-all">Show everything on Herae</button>`;
    const main = box.querySelector('.sh-main');
    if (k === 'ask') fetch('/api/public/finder/start').then((r) => (r.ok ? r.json() : null)).then((d) => { const fan = box.querySelector('[data-door=film] .sh-art'); if (fan && d && d.films && d.films.length > 2) fan.innerHTML = d.films.slice(0, 3).map((x) => `<img src="${escapeHtml(x.poster)}" alt="">`).join(''); }).catch(() => { /* the words are enough */ });
    if (k === 'know') {
      // their person is here already: that card and one tap. Not yet: the steps for this device, with their link
      if (st.partner) { const at = document.createElement('div'); main.append(at); await mountTonight(at, () => {}); } else { const s = document.createElement('div'); s.className = 'sh-wait'; main.append(s); await mountGetStarted(s, true).catch(() => {}); s.className = ''; }
    } else if (k === 'meet') {
      main.innerHTML = `<p>${st.likedBy ? `${st.likedBy === 1 ? 'Someone' : `${st.likedBy} people`} already want${st.likedBy === 1 ? 's' : ''} to watch with you.` : 'Real people. Nobody can write to you unless you both say yes.'}</p>
        <div data-fan-box><div data-fan="any" data-from="home"></div></div><a class="btn btn-primary sh-go" href="social.html#discover">See who</a>`;
      if (window.heraeFanFill) window.heraeFanFill(); else { const f = document.createElement('script'); f.src = '/fan.js'; document.head.append(f); }
      main.querySelector('.sh-go').onclick = () => note('open', 'meet');
    } else if (k === 'film') { const p = document.getElementById('pickHome'); main.append(p); p.addEventListener('click', (e) => { if (e.target.closest('a')) note('open', 'film'); }); }
  };
  box.addEventListener('click', async (e) => {
    if (e.target.closest('.sh-all')) { note('hide', document.body.dataset.start); const p = document.getElementById('pickHome'); if (box.contains(p)) box.after(p); keep(); tell('all'); window.scrollTo({ top: 0 }); return whole(); }
    const d = e.target.closest('[data-door]'); if (!d) return; const k = d.dataset.door; note('pick', k); box.querySelectorAll('.sh-door').forEach((x) => { x.disabled = true; });
    await Promise.race([tell(k), new Promise((r) => setTimeout(r, 1500))]);
    if (k === 'meet') location.href = 'social.html#discover'; else if (k === 'film') location.href = 'find.html?from=home';
    else { draw('know'); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  });
  // "Get my link" (the bar, the notices): the link itself, not the question again (12-27)
  if (/[?&]do=invite\b/.test(location.search)) { if (st.start === 'ask') tell('know'); return draw('know'); }
  draw(DOORS[st.start] || st.start === 'ask' ? st.start : 'ask');
}
