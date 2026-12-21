// ru-pay.js — is this visitor in Russia? Paddle refuses Russia, so these people get the ruble checkout instead. The time
// zone counts as well as the country, because a VPN hides the country (founder 11-05).
// Countries Paddle takes no payment from (developer.paddle.com/concepts/sell/supported-countries-locales, read 12-21):
// its checkout just fails there, so say so instead (12-21: someone in Zimbabwe opened it twice and gave up).
const PADDLE_NO = 'AF AN AQ BY CD CF CS CU HT IR KP LY ML MM NI RU SD SO SS SY VE YE ZW'.split(' ');
/** null, or { country, text } when this visitor's country can't pay through Paddle. */
window.heraePaddleBlocked = async () => {
  const { country } = await fetch('/api/fx').then((r) => r.json()).catch(() => ({}));
  if (!PADDLE_NO.includes(country)) return null;
  let name = 'your country'; try { name = new Intl.DisplayNames(['en'], { type: 'region' }).of(country); } catch (e) { /* old browser */ }
  return { country, text: `Paddle, the company that takes our payments, doesn’t accept payments from ${name} yet, so checkout won’t work there. Nothing was charged.` };
};
window.heraeInRussia = async () => {
  // ?ru=1 is the "Pay with a Russian card" link: a VPN plus a non-Russian clock would otherwise hide the ruble page.
  if (new URLSearchParams(location.search).get('ru') === '1') return true;
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  if (/^(Europe\/(Moscow|Samara|Volgograd|Kaliningrad|Kirov|Saratov|Ulyanovsk|Astrakhan)|Asia\/(Yekaterinburg|Omsk|Novosibirsk|Krasnoyarsk|Irkutsk|Vladivostok|Yakutsk|Magadan|Kamchatka|Barnaul|Tomsk|Novokuznetsk|Chita|Sakhalin))$/.test(tz)) return true;
  const fx = await fetch('/api/fx').then((r) => r.json()).catch(() => ({}));
  return fx.country === 'RU';
};
