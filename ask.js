// ask.js — one in-product question, answered with one tap (founder 12-13: feedback emails get ~1% answered).
// The server picks the question that's true for this person (server/src/ask.js, GET /api/ask/next); the pricing pages
// ask "paywall" directly with data-ask="paywall" on this script tag. One tap records the answer (ask_answer), then an
// optional sentence. "Not now" hides it for 3 days on this browser. Answer numbers must match server ASKS (analytics.js).
(function () {
  if (window.__heraeAsk) return; window.__heraeAsk = 1;
  var Q = {
    paywall: ['What’s stopping you from upgrading?', ['The price is too high for us', 'I can’t pay from my country or with my card', 'We’re just trying Herae out', 'Something else']],
    back: ['What kept you two away from movie nights?', ['We just haven’t had the time', 'Something didn’t work last time', 'The free time ran out', 'We use something else now']],
    waiting: ['Your partner hasn’t joined yet. What’s in the way?', ['They haven’t seen the link', 'They’re on a phone', 'Setting it up is confusing', 'We haven’t picked a time']],
    device: ['Where will you two watch?', ['On laptops', 'On Android phones', 'On iPhones']],
    tester: ['Have an Android phone?', ['Get the Android app', 'I have an iPhone', 'Not now']],
    plus_back: ['What’s kept you two from watching lately?', ['We’ve just been busy', 'Something didn’t work last time', 'We forgot Herae was there', 'We’re thinking of cancelling']],
  };
  var auth = null; try { auth = JSON.parse(localStorage.getItem('moments_auth') || 'null'); } catch (e) { /* no storage */ }
  if (!auth || !auth.token) return;
  var api = function (path, opt) {
    opt = opt || {}; opt.headers = Object.assign({ 'Content-Type': 'application/json', Authorization: 'Bearer ' + auth.token }, opt.headers || {});
    return fetch(path, opt).then(function (r) { return r.ok ? r.json() : null; });
  };
  var snoozed = function (q) { try { return Date.now() - Number(localStorage.getItem('herae_ask_' + q) || 0) < 3 * 864e5; } catch (e) { return false; } };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  // worded with this person's own details from the server (founder 12-13: "specific to each user")
  var when = function (iso) { try { return new Date(iso + 'T12:00:00Z').toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); } catch (e) { return iso; } };
  function title(q, r) {
    var p = r.partner ? esc(r.partner) : '';
    if (q === 'paywall') return (p ? 'You and ' + p + ' used this month’s free time. ' : 'You’ve used this month’s free time. ') + 'What’s stopping you from upgrading?';
    if (q === 'back') return (p ? 'You and ' + p : 'You') + ' haven’t had a movie night since ' + esc(when(r.since)) + '. What kept you away?';
    if (q === 'plus_back') return (p ? 'You and ' + p : 'You') + ' have Plus, but your last night was ' + esc(when(r.since)) + '. What’s kept you from watching?';
    if (q === 'waiting') return 'You sent your invite on ' + esc(when(r.since)) + ' and nobody has joined yet. What’s in the way?';
    if (q === 'device') return 'You signed up on your phone. Where will you two watch?';
    // founder 12-22: ask what they want, not what we need (20 saw "Google won't put Herae's app on Play until…", 0 said yes)
    if (q === 'tester') return 'Want to watch on your phone' + (/Android/i.test(navigator.userAgent) ? '' : ' too') + '?</h3><p class="ht">Netflix, YouTube and more play on both your phones at the same second, with your call on top. It’s free.</p><h3 hidden>';
    return esc(Q[q][0]);
  }
  function show(q, r) {
    var d = Q[q]; if (!d || snoozed(q) || document.getElementById('heraeAsk')) return;
    var css = document.createElement('style');
    css.textContent = '.hask{position:fixed;left:12px;right:12px;bottom:84px;z-index:9998;max-width:460px;margin:0 auto;background:#fff;color:#1a1020;border-radius:18px;'
      + 'box-shadow:0 12px 40px rgba(20,10,30,.28);padding:16px;font-family:"DM Sans",system-ui,sans-serif}.hask h3{margin:0 28px 10px 0;font-size:16px;line-height:1.35}'
      + '.hask button{display:block;width:100%;text-align:left;margin:6px 0 0;padding:11px 14px;border-radius:12px;border:1px solid rgba(214,31,105,.35);background:#fff;color:#1a1020;font:inherit;font-size:15px;cursor:pointer}'
      + '.hask button:hover{background:#fdeef4}.hask .hx{position:absolute;top:10px;right:10px;width:32px;height:32px;padding:0;border:0;text-align:center;font-size:20px;color:#6b5f73;margin:0}'
      + '.hask textarea{width:100%;box-sizing:border-box;margin-top:8px;border-radius:12px;border:1px solid #d8d0de;padding:10px;font:inherit;font-size:15px;min-height:64px}'
      + '.hask .hs{background:#D61F69;color:#fff;border-color:#D61F69;text-align:center;font-weight:700}.hask p{margin:0;font-size:14px;color:#6b5f73}.hask .ht{margin:0 0 12px;font-size:15px;line-height:1.45}';
    document.head.appendChild(css);
    var box = document.createElement('div'); box.className = 'hask'; box.id = 'heraeAsk'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'A quick question');
    box.innerHTML = '<button type="button" class="hx" aria-label="Not now">×</button><h3>' + title(q, r || {}) + '</h3>'
      + d[1].map(function (a, i) { return q === 'tester' && i === 1 && /Android/i.test(navigator.userAgent) ? '' : '<button type="button"' + (q === 'tester' && i === 0 ? ' class="hs"' : '') + ' data-a="' + (i + 1) + '">' + esc(a) + '</button>'; }).join('');
    document.body.appendChild(box);
    // once per tab session: the answer rate needs who saw it (PROBLEMS.md 11, pass = 15%+ answer)
    try { if (!sessionStorage.getItem('herae_ask_seen_' + q) && typeof trackEvent === 'function') { sessionStorage.setItem('herae_ask_seen_' + q, '1'); trackEvent('ask_shown', { q: q }); } } catch (e) { /* fine */ }
    box.querySelector('.hx').onclick = function () { try { localStorage.setItem('herae_ask_' + q, String(Date.now())); } catch (e) { /* fine */ } box.remove(); };
    box.querySelectorAll('[data-a]').forEach(function (b) {
      b.onclick = function () {
        var a = Number(b.getAttribute('data-a'));
        api('/api/analytics/event', { method: 'POST', body: JSON.stringify({ name: 'ask_answer', props: { q: q, a: a } }) });
        if (q === 'tester' && a === 1) { setTimeout(function () { location.href = '/android?utm_source=ask'; }, 300); return; }   // straight to the steps
        if (q === 'tester' && a === 3) { try { localStorage.setItem('herae_ask_' + q, String(Date.now())); } catch (e) { /* fine */ } box.remove(); return; }
        if (q === 'tester') { box.innerHTML = '<button type="button" class="hx" aria-label="Close">×</button><h3>The iPhone app is coming</h3><p class="ht">Until then, watch together on a laptop in Chrome.</p><button type="button" class="hs">OK</button>';
          box.querySelector('.hx').onclick = function () { box.remove(); }; box.querySelector('.hs').onclick = function () { box.remove(); }; return; }
        box.innerHTML = '<button type="button" class="hx" aria-label="Close">×</button><h3>Thank you. Anything to add? (optional)</h3>'
          + '<textarea maxlength="400" aria-label="Anything to add"></textarea><button type="button" class="hs">Send</button><p>We read every one.</p>';
        box.querySelector('.hx').onclick = function () { box.remove(); };
        box.querySelector('.hs').onclick = function () {
          var note = box.querySelector('textarea').value.trim();
          if (note) api('/api/analytics/event', { method: 'POST', body: JSON.stringify({ name: 'ask_answer', props: { q: q, a: a, note: note } }) });
          box.innerHTML = '<h3 style="margin:0">Thanks. That really helps.</h3>'; setTimeout(function () { box.remove(); }, 2200);
        };
      };
    });
  }
  var me = document.currentScript && document.currentScript.getAttribute('data-ask');
  // the server decides (it knows who hit the limit and who already pays); a pricing page waits while they read the prices
  // never in the way of what they came to do (founder 12-17, Dar-e-Nijaat: the question covered the party's Join for someone who had just
  // signed up for it): not on a party, not when a tap brought them (in= / do= / party= / plan=), not over "Who do you want to watch with?" (12-22: it hid both choices), not in their first 20 minutes
  var busy = function () { try { if (document.body.classList.contains('on-deck')) return true;   // choosing people: it covered the whole card (12-24)
    if (/^#(parties|chats)\/.*/.test(location.hash) || /[?&](in|do|party|plan|gate|meet|start)=/.test(location.search)) return true;
    return Date.now() - Number(localStorage.getItem('herae_signup_at') || 0) < 20 * 60e3; } catch (e) { return false; } };
  var go = function () { if (busy() || document.querySelector('.home-start') || /\/(find|meet|watch-profile)\.html$/.test(location.pathname)) return;   // nothing over tonight's film (12-24), nor over their card while they make it (12-25: it covered Save on a phone), nor under a newcomer's one question
    api('/api/ask/next').then(function (r) { if (r && r.q && (!me || r.q === me) && !(r.q === 'tester' && (/^\/android/.test(location.pathname) || /iPhone|iPad/.test(navigator.userAgent)))) show(r.q, r); }).catch(function () {}); };
  var wait = me ? 8000 : 1500;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(go, wait); }); else setTimeout(go, wait);
})();
