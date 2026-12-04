// imageResize.js — turns a picked <input type="file"> image into a small
// square JPEG data URL before it ever leaves the browser.
//
// This is the whole "optimize uploads" story for profile pictures: a phone
// photo is 3-8MB and 4000px wide, but an avatar is never rendered above
// ~160px. Downscaling client-side means the request is tens of KB instead of
// megabytes, the server does no image processing at all (no native image
// library to install or keep patched), and /media/avatars stays tiny.
//
// admin.js has its own resizeImageFile for recommendation artwork — that one
// is deliberately left alone: it preserves aspect ratio for posters/backdrops
// at much larger dimensions, which is the opposite of what a square,
// center-cropped avatar wants.
'use strict';

const AVATAR_SIZE = 320; // 2x the largest rendered size (160px profile header)
const JPEG_QUALITY = 0.85;

export const MAX_UPLOAD_BYTES = 12 * 1024 * 1024; // guard before decoding

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("That file doesn't look like an image.")); };
    img.src = url;
  });
}

// Center-crops to a square, then scales to AVATAR_SIZE — so a portrait or
// landscape photo fills the circle instead of being squashed into it.
export async function fileToAvatarDataUrl(file) {
  if (!file) throw new Error('No file selected.');
  if (!/^image\//.test(file.type)) throw new Error('Please choose an image file.');
  if (file.size > MAX_UPLOAD_BYTES) throw new Error('That image is too large (max 12MB).');

  const img = await loadImage(file);
  const side = Math.min(img.naturalWidth, img.naturalHeight);
  const sx = (img.naturalWidth - side) / 2;
  const sy = (img.naturalHeight - side) / 2;

  const canvas = document.createElement('canvas');
  canvas.width = AVATAR_SIZE;
  canvas.height = AVATAR_SIZE;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE);

  // JPEG, not PNG: a photo as PNG is several times larger for no visible
  // gain at this size, and the server accepts jpeg/png/webp either way.
  return canvas.toDataURL('image/jpeg', JPEG_QUALITY);
}

// A post's photo: keeps its shape, longest side at most 1600 px (sharp on a phone, ~200-500 KB as JPEG).
const POST_MAX_SIDE = 1600;
export async function fileToPostDataUrl(file) {
  if (!file) throw new Error('No file selected.');
  if (!/^image\//.test(file.type)) throw new Error('Please choose an image file.');
  if (file.size > 30 * 1024 * 1024) throw new Error('That image is too large (max 30MB).');
  const img = await loadImage(file);
  const scale = Math.min(1, POST_MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', JPEG_QUALITY);
}

// A post's video: the file as it is (MP4 or WebM, 30 MB at most), its length, and its first frame as the poster.
// shortcut: no re-encoding on the phone, so a long 1080p clip is refused by size; upgrade to a streamed upload if
// people hit the size limit often (post_cap_hit / the error rate says).
export async function fileToPostVideo(file) {
  if (!file) throw new Error('No file selected.');
  if (!/^video\/(mp4|webm)$/.test(file.type)) throw new Error('Please choose an MP4 or WebM video.');
  if (file.size > 30 * 1024 * 1024) throw new Error('That video is too big (30 MB at most). Try a shorter clip.');
  const url = URL.createObjectURL(file);
  try {
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
    await new Promise((resolve, reject) => { v.onloadeddata = resolve; v.onerror = () => reject(new Error("That video can't be read.")); });
    const durationMs = Math.round((v.duration || 0) * 1000);
    await new Promise((resolve) => { v.onseeked = resolve; v.currentTime = Math.min(0.5, (v.duration || 1) / 2); setTimeout(resolve, 1500); });
    const scale = Math.min(1, 960 / Math.max(v.videoWidth || 1, v.videoHeight || 1));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round((v.videoWidth || 640) * scale)); c.height = Math.max(1, Math.round((v.videoHeight || 360) * scale));
    c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
    const poster = c.toDataURL('image/jpeg', 0.8);
    const video = await new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = () => reject(new Error("That video can't be read.")); r.readAsDataURL(file); });
    return { video, poster, durationMs };
  } finally { URL.revokeObjectURL(url); }
}
