// cropDialog.js — position a picture in a w×h frame before it's sent (founder 12-07: "when you select an image it should
// open a cropping section, the part the cover shows, then send the cropped image"). Drag to move; slider, wheel or pinch to
// zoom. Same behaviour as the photo cropper on watch-profile.html. Resolves a JPEG data URL, or null when cancelled.
import { icon } from '../lib/icons.js';

export function cropImage(file, { w, h, title = 'Position your photo', maxChars = 1900000 } = {}) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const bd = document.createElement('div'); bd.className = 'cd-backdrop mm-backdrop crop-backdrop';
    bd.innerHTML = `<div class="mm-card crop-card" role="dialog" aria-modal="true" aria-labelledby="cropT">
      <div class="mm-head"><h2 id="cropT"></h2><button type="button" class="icon-btn mm-x" data-crop="x" aria-label="Cancel">${icon('x', 18)}</button></div>
      <p class="crop-hint">Drag to move, slide to zoom.</p>
      <div class="crop-frame" style="aspect-ratio:${w} / ${h}"><img alt="The picture being positioned" draggable="false"></div>
      <input type="range" class="crop-range" min="1" max="3" step="0.01" value="1" aria-label="Zoom">
      <div class="crop-acts"><button type="button" class="btn btn-ghost" data-crop="x">Cancel</button><button type="button" class="btn btn-primary" data-crop="use">Use this</button></div></div>`;
    bd.querySelector('#cropT').textContent = title;
    document.body.appendChild(bd); document.body.classList.add('cd-open');
    const stage = bd.querySelector('.crop-frame'), img = stage.querySelector('img'), zoom = bd.querySelector('.crop-range');
    let W, H, base, x = 0, y = 0, z = 1; const pts = new Map(); let last = null;
    const clamp = () => { const s = base * z; x = Math.min(0, Math.max(W - img.naturalWidth * s, x)); y = Math.min(0, Math.max(H - img.naturalHeight * s, y)); };
    const draw = () => { clamp(); img.style.transform = `translate(${x}px, ${y}px) scale(${base * z})`; };
    const zoomTo = (nz) => { nz = Math.min(3, Math.max(1, nz)); const cx = W / 2, cy = H / 2, k = nz / z; x = cx - (cx - x) * k; y = cy - (cy - y) * k; z = nz; zoom.value = nz; draw(); };
    const close = (v) => { bd.remove(); document.body.classList.remove('cd-open'); URL.revokeObjectURL(url); document.removeEventListener('keydown', onKey); if (back) back(); resolve(v); };
    const back = window.heraeBackClose ? window.heraeBackClose(() => close(null)) : null;   // Back = cancel (founder 12-17)
    const onKey = (e) => { if (e.key === 'Escape') close(null); };
    document.addEventListener('keydown', onKey);
    img.onload = () => { W = stage.clientWidth; H = stage.clientHeight; base = Math.max(W / img.naturalWidth, H / img.naturalHeight);
      x = (W - img.naturalWidth * base) / 2; y = (H - img.naturalHeight * base) / 2; draw(); };
    img.onerror = () => { close(null); window.alert('That file doesn’t look like a photo.'); };
    // one finger drags; two fingers pinch
    stage.onpointerdown = (e) => { stage.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); last = null; };
    stage.onpointermove = (e) => { if (!pts.has(e.pointerId)) return; const p = pts.get(e.pointerId); const dx = e.clientX - p.x, dy = e.clientY - p.y;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 1) { x += dx; y += dy; draw(); return; }
      const [a, b] = [...pts.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); if (last) zoomTo(z * d / last); last = d; };
    stage.onpointerup = stage.onpointercancel = (e) => { pts.delete(e.pointerId); last = null; };
    stage.onwheel = (e) => { e.preventDefault(); zoomTo(z * (e.deltaY < 0 ? 1.08 : 0.93)); };
    zoom.oninput = () => zoomTo(+zoom.value);
    bd.addEventListener('click', (e) => {
      if (e.target === bd || e.target.closest('[data-crop="x"]')) return close(null);
      if (!e.target.closest('[data-crop="use"]')) return;
      const c = document.createElement('canvas'); c.width = w; c.height = h; const k = w / W; const ctx = c.getContext('2d'); ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, x * k, y * k, img.naturalWidth * base * z * k, img.naturalHeight * base * z * k);
      let q = 0.86, out = c.toDataURL('image/jpeg', q);
      while (out.length > maxChars && q > 0.5) { q -= 0.1; out = c.toDataURL('image/jpeg', q); }
      close(out);
    });
    img.src = url;
  });
}
