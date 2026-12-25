// shareFilm.js — send a film to anyone (founder 12-25: "allow to share film cards, film pages and make them public"). herae.app/f/<id> is the film's own
// public page: it opens without an account and shows its picture wherever it's pasted. Members get the Send sheet (their people, copy, other apps).
'use strict';

export const filmLink = (id) => `https://herae.app/f/${Number(id)}`;
export async function shareFilm(film, from) {
  try { window.trackEvent && window.trackEvent('finder_step', { step: 'share', from }); } catch (e) { /* fine */ }
  if (((window.getAuth && window.getAuth()) || {}).token) { const { openSendSheet } = await import('../components/sendSheet.js'); return openSendSheet(null, { film, over: true }); }
  const url = filmLink(film.id);
  if (navigator.share) { try { await navigator.share({ title: film.title, url }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
  let said = 'Link copied. Anyone can open it.'; try { await navigator.clipboard.writeText(url); } catch (e) { said = url; }
  const t = document.createElement('div'); t.className = 'ss2-toast'; t.setAttribute('role', 'status'); t.textContent = said; document.body.appendChild(t); setTimeout(() => t.remove(), 2600);
}
