// avatarViewer.js — a profile picture, big, over the page (founder 12-06: "clicking someone's profile pic should open in an
// overlay where you can zoom in, but again privacy respect"). Only the picture the page already shows (never more), no
// download button, no long-press save menu or dragging the image out; pinch, wheel or double-tap to zoom, drag to look
// around, Escape / ✕ / a tap outside to close.
const MAX = 4;

export function openAvatar(url, name = '') {
  if (!url) return;
  const bd = document.createElement('div'); bd.className = 'av-view'; bd.setAttribute('role', 'dialog'); bd.setAttribute('aria-modal', 'true'); bd.setAttribute('aria-label', name ? `${name}’s picture` : 'Picture');
  bd.innerHTML = '<button type="button" class="av-view-x" aria-label="Close">✕</button><div class="av-view-stage"><img alt="" draggable="false"></div><p class="av-view-hint">Pinch or scroll to zoom</p>';
  const img = bd.querySelector('img'); img.src = url;
  let s = 1, x = 0, y = 0;
  const paint = () => { img.style.transform = `translate(${x}px, ${y}px) scale(${s})`; bd.classList.toggle('is-zoomed', s > 1.01); };
  const clamp = () => { s = Math.min(MAX, Math.max(1, s)); if (s === 1) { x = 0; y = 0; } paint(); };
  let back = null;   // Back closes it (founder 12-17: Back closes the open overlay first, everywhere)
  const close = () => { bd.remove(); document.removeEventListener('keydown', onKey); document.body.classList.remove('cd-open'); if (back) back(); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  bd.addEventListener('contextmenu', (e) => e.preventDefault());   // no "save image" menu
  bd.addEventListener('click', (e) => { if (e.target === bd || e.target.closest('.av-view-x')) close(); });
  bd.addEventListener('wheel', (e) => { e.preventDefault(); s *= e.deltaY < 0 ? 1.15 : 1 / 1.15; clamp(); }, { passive: false });
  let lastTap = 0;
  img.addEventListener('click', (e) => { e.stopPropagation(); const now = Date.now(); if (now - lastTap < 300) { s = s > 1.01 ? 1 : 2.5; clamp(); } lastTap = now; });
  // pinch (two pointers) and pan (one pointer, when zoomed)
  const pts = new Map(); let start = null;
  img.addEventListener('pointerdown', (e) => { img.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); start = { s, x, y, pts: new Map(pts) }; });
  img.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId) || !start) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const now = [...pts.values()], was = [...start.pts.values()];
    if (now.length >= 2 && was.length >= 2) { const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y); s = start.s * (d(now[0], now[1]) / Math.max(1, d(was[0], was[1]))); clamp(); }
    else if (now.length === 1 && s > 1.01) { x = start.x + (now[0].x - was[0].x); y = start.y + (now[0].y - was[0].y); paint(); }
  });
  const up = (e) => { pts.delete(e.pointerId); start = { s, x, y, pts: new Map(pts) }; };
  img.addEventListener('pointerup', up); img.addEventListener('pointercancel', up);
  document.body.appendChild(bd); document.body.classList.add('cd-open'); paint(); if (window.heraeBackClose) back = window.heraeBackClose(close);
  bd.querySelector('.av-view-x').focus();
}

// Any profile picture in a page header opens the viewer (your own camera button still changes it).
export function wireAvatarViewer(root = document) {
  root.addEventListener('click', (e) => {
    const im = e.target.closest('.ph-avatar .avatar-img, .ph-avatar img.avatar-img'); if (!im) return;
    if (e.target.closest('.avatar-controls')) return;
    e.preventDefault(); openAvatar(im.currentSrc || im.src, im.getAttribute('alt') || '');
  });
}
