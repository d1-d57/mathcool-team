'use strict';
let pending = false;
try {
  pending = Object.keys(localStorage).some(k => /^(mc-oral:v2:|mc-domino:v1:|mathcool-priem-v1:q:)/.test(k));
} catch {}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
if (pending && document.getElementById('info')) {
  document.getElementById('info').textContent = 'На этом устройстве остались записи старой тренировки. Они не перенесутся в рабочий тур.';
} else {
  location.replace('https://d1-d57.github.io/mathcool-team/priem/');
}
