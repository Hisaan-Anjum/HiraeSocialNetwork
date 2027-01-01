// aboveKeyboard.js — a sheet with a text box stays whole above the phone's keyboard. The keyboard covers the page without making it smaller,
// so what a search found sat behind it (1 Jan, an iPhone: the watch sheet's people). Ends by itself when the sheet is gone.
'use strict';

export function aboveKeyboard(wrap) {
  const vv = window.visualViewport; if (!vv) return;
  const fit = () => {
    if (!wrap.isConnected) { vv.removeEventListener('resize', fit); vv.removeEventListener('scroll', fit); return; }
    const up = vv.scale < 1.01 && window.innerHeight - vv.height > 120;   // a keyboard, not a browser bar coming and going, nor a pinch
    wrap.classList.toggle('has-keys', up);
    wrap.style.top = up ? `${vv.offsetTop}px` : ''; wrap.style.bottom = up ? 'auto' : ''; wrap.style.height = up ? `${vv.height}px` : '';
  };
  vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit);
}
