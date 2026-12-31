import { icon, PATHS } from '../lib/icons.js';

// The card's mark: the line clapperboard drawn in the brand gradient (founder 11-02 mock-up), never a cartoon.
const ILL = `<div class="watch-link-ill" aria-hidden="true"><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="url(#wlg)" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><defs><linearGradient id="wlg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#D61F69"/><stop offset="1" stop-color="#D61F69"/></linearGradient></defs>${PATHS.film}</svg></div>`;
// watchLink.js — "Watch something together now": paste a movie / video link, pick your person, press Watch together.
//
// From a real customer (CUSTOMER_TALKS.md 2026-10-08, Jana): "I wanted to copy the link of the movie from Chrome,
// paste it in the app and watch it with my partner. When I didn't see that feature I didn't use the app." Herae could
// always do it — start on the page, the partner follows — but nothing SAID so. This box is the thing she looked for.
// It uses the same extension hand-off as the watchlist's "Watch now" (handOffToExtension → __heraeStartSession: the
// extension opens the link, starts the night and invites the partner). Shown to anyone with at least one contact.
import { escapeHtml } from '../lib/util.js';
import { handOffToExtension, offlineNote } from '../watchlist/panel.js';
import { personPick, defaultWith } from './personPick.js';

export async function mountWatchLink(anchor, { inviteBox = true } = {}) {
  if (!anchor || !window.getContacts) return null;
  let contacts = [];
  try { contacts = ((await window.getContacts()) || {}).contacts || []; } catch (e) { return null; }
  if (!contacts.length) {
    if (!inviteBox) return null;   // the first-night steps already carry the invite: one link on the page, not two
    // No partner connected yet: the box still appears (people look for it), but its first step is the invite.
    let invite = null; try { invite = window.getMyInvite ? await window.getMyInvite() : null; } catch (e) { /* none */ }
    const b = document.createElement('section'); b.className = 'watch-link';
    b.innerHTML = `
      ${ILL}
      <div class="watch-link-title">Watch something together</div>
      <div class="watch-link-sub">First, send your partner your link. They add Herae (free, no account needed) and you're connected. Then you can paste any movie link here and Herae opens it for both of you, in sync, with your call beside it.</div>
      ${invite && invite.url ? `<div class="watch-link-row"><input type="text" class="watch-link-url" readonly value="${escapeHtml(invite.url)}" aria-label="Your invite link"><button type="button" class="btn btn-gold watch-link-copy">Copy link</button></div>` : ''}
      <div class="watch-link-note" role="status"></div>`;
    anchor.after(b);
    const c = b.querySelector('.watch-link-copy');
    if (c) c.addEventListener('click', async () => { let ok = false; try { await navigator.clipboard.writeText(invite.url); ok = true; } catch (e) { /* insecure */ } c.textContent = ok ? 'Copied' : 'Select and copy'; setTimeout(() => { c.textContent = 'Copy link'; }, 1800); });
    return b;
  }
  // The person you're in a night with right now comes first, so "watch this" goes to them: the first contact by date was
  // picked instead and the night answered "busy" twice (11-25, a first night on Prime that never played).
  contacts = [...contacts].sort((a, b) => (b.watchingWithMe ? 1 : 0) - (a.watchingWithMe ? 1 : 0));
  const box = document.createElement('section');
  box.className = 'watch-link';
  const first = await defaultWith(contacts[0].username);
  const pick = `<input type="hidden" class="watch-link-who" value="${escapeHtml(first)}">`;
  box.innerHTML = `
    ${ILL}
    <div class="watch-link-title">Watch something together now</div>
    <div class="watch-link-sub">Paste the link to the movie or video (Netflix, Prime Video, YouTube or almost any site). Herae opens it for you and <span class="watch-link-pp"></span>, keeps you in sync, and puts your call beside it.</div>
    <form class="watch-link-row" novalidate>
      <input type="text" inputmode="url" autocapitalize="off" autocorrect="off" spellcheck="false" class="watch-link-url" placeholder="Paste a link — netflix.com/… or any site" aria-label="Movie or video link" required>
      <button type="submit" class="watch-link-go" aria-label="Watch together" title="Watch together">${icon('arrowRight', 22)}</button>
      ${pick}
    </form>
    <div class="watch-link-note" role="status"></div>`;
  anchor.after(box);
  box.querySelector('.watch-link-pp').replaceWith(personPick(contacts, first, (u) => { box.querySelector('.watch-link-who').value = u; }));   // the name is the picker (founder 12-22)
  const note = box.querySelector('.watch-link-note');
  box.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    // "flixmomo.bet" or "netflix.com/title/…" works as well as a full link (founder 12-03)
    const typed = box.querySelector('.watch-link-url').value.trim();
    const url = /^https?:\/\/\S+\.\S+/i.test(typed) ? typed
      : /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(:\d+)?([/?#]\S*)?$/i.test(typed) ? 'https://' + typed : null;
    const who = box.querySelector('.watch-link-who').value;
    if (!url) { note.textContent = 'That doesn\'t look like a link. Try something like netflix.com'; return; }
    const btn = box.querySelector('button'); btn.disabled = true;
    await startTogether(url, who, note);
    btn.disabled = false;
  });
  return box;
}

/** The one thing missing is Herae on their side: the page that adds it and comes back to this night, ready to send. */
function offerLink(note) {
  const link = `${location.origin}/room.html?with=${encodeURIComponent(getAuth().username)}`;
  const b = document.createElement('button'); b.type = 'button'; b.className = 'btn btn-primary'; b.textContent = 'Copy a link for them';
  b.onclick = async () => { let ok = false; try { await navigator.clipboard.writeText(link); ok = true; } catch (e) { /* no clipboard: show it */ } if (ok) b.textContent = 'Copied. Send it to them'; else b.replaceWith(link); };
  const row = document.createElement('div'); row.style.marginTop = '10px'; row.append(b); note.append(row);
}

/** Open a link for two (the existing hand-off: the extension opens it, starts the night and invites `who`); `note` says
 *  what happened in words. Shared by this box and a post's video link (linkMenu.js). */
export async function startTogether(url, who, note) {
  const track = (result) => { try { window.trackEvent && window.trackEvent('watch_link_start', { result }, { keepalive: true }); } catch (e) { /* best-effort */ } };
  note.textContent = 'Opening it…';
  // They're already sitting in the web room (an iPhone has nothing else): the extension would call them offline (12-26, a first night lost)
  const inRoom = await Promise.resolve(getAuth() && window.getContacts && window.getContacts()).then((d) => ((d && d.contacts) || []).some((c) => c.username === who && c.inRoom && !c.online), () => false);
  if (inRoom) {
    track('in_room');
    note.textContent = `${who} is waiting for you in your watch room right now. It plays YouTube for you both. `;
    const go = document.createElement('a'); go.className = 'btn btn-primary'; go.href = `/room.html?with=${encodeURIComponent(who)}`; go.textContent = `Join ${who}`;
    const row = document.createElement('div'); row.style.marginTop = '10px'; row.append(go); note.append(row); return;
  }
  const r = await handOffToExtension(url, who, { timeoutMs: 1500 });
  if (!r.handled) {
    track('no_extension');
    // founder 12-22: an Android phone watches in the Herae app, always
    if (/Android/i.test(navigator.userAgent)) { note.textContent = 'On Android you watch in the Herae app. Opening it…'; location.href = '/android?utm_source=watch_sheet'; return; }   // a small link here was missed ten taps in a row (12-29)
    // A phone can't run Herae: say so, and email this page to their computer in one tap (src-tag.js).
    if (window.heraeSendToLaptop) {
      note.textContent = 'Watching together runs in Chrome on a computer. ';
      const send = document.createElement('button'); send.type = 'button'; send.className = 'link-btn'; send.textContent = 'Send me the link for my computer';
      send.onclick = () => window.heraeSendToLaptop({ path: location.pathname + location.search });
      note.append(send);
      return;
    }
    note.innerHTML = 'Herae isn\'t running in this browser. Open this page in Chrome on the computer where you added Herae, or <a href="https://chromewebstore.google.com/detail/kadhimjoddiaenogicbdnejoabdiimgn?utm_source=watch-link" target="_blank" rel="noopener">add it to Chrome</a>.';
    return;
  }
  if (r.busy) { track('busy'); note.textContent = 'You\'re already in a movie night with someone else. Finish it first, then try again.'; return; }
  if (r.error) { track('error'); note.textContent = 'That didn\'t start: ' + r.error; return; }
  if (r.offline) { track('offline'); note.textContent = offlineNote(who, r); if (r.needsHerae) offerLink(note); return; }
  track('ok');
  // Already watching together: it's on both screens now — "gets your invite" was wrong there (ui-start-paths U3).
  note.textContent = r.switched
    ? `It's on both your screens now. Press play when you're both ready.`
    : `Opened. ${who} gets your invite; when they join, Herae takes them to the same page.`;
}
