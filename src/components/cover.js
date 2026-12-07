// cover.js — a page's or a group's cover picture (founder 12-06: "allow the background splash to be changed too,
// profile and groups"). Without one: the favourite film's blurred art (a person) or the theme (a group).
import { icon } from '../lib/icons.js';
import { escapeHtml } from '../lib/util.js';
import { cropImage } from './cropDialog.js';

/** The inside of a .ph-cover: the chosen picture, else the film art; and, for whoever may change it, the button. */
export function coverInner({ coverUrl, artUrl, editable }) {
  return `${coverUrl ? `<div class="ph-cover-img" style="background-image:url('${escapeHtml(coverUrl)}')"></div>`
    : artUrl ? `<div class="ph-cover-art" style="background-image:url('${escapeHtml(artUrl)}')"></div>` : ''}
    ${editable ? `<span class="ph-cover-acts">${coverUrl ? '<button type="button" class="ph-cover-edit" data-cover-remove>Remove</button>' : ''}
      <button type="button" class="ph-cover-edit" data-cover-edit>${icon('camera', 15)} ${coverUrl ? 'Change cover' : 'Add a cover'}</button></span>
      <input type="file" accept="image/jpeg,image/png,image/webp" hidden data-cover-file>` : ''}`;
}

/** Wire the button inside `root`: choose (or remove) the cover, PUT it to `endpoint`, then `after()`. */
export function wireCover(root, endpoint, after) {
  const btn = root.querySelector('[data-cover-edit]'); const input = root.querySelector('[data-cover-file]');
  if (!btn || !input) return;
  btn.addEventListener('click', (e) => { e.stopPropagation(); input.click(); });
  const rm = root.querySelector('[data-cover-remove]');
  if (rm) rm.addEventListener('click', (e) => { e.stopPropagation(); if (!window.confirm('Remove the cover picture?')) return;
    window.apiRequest(endpoint, { method: 'PUT', body: JSON.stringify({ image: null }) }).then(after).catch((x) => window.alert(x.message)); });
  input.addEventListener('change', async () => {
    const f = input.files && input.files[0]; input.value = ''; if (!f) return;
    // the part the cover shows, chosen by them (founder 12-07), 3:1 like the cover itself
    const image = await cropImage(f, { w: 1500, h: 500, title: 'Position your cover' }); if (!image) return;
    btn.disabled = true; btn.textContent = 'Saving…';
    try { await window.apiRequest(endpoint, { method: 'PUT', body: JSON.stringify({ image }) }); after(); }
    catch (x) { window.alert(x.message || 'Could not save the cover.'); btn.disabled = false; btn.textContent = 'Change cover'; }
  });
}
