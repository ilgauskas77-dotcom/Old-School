'use strict';
if (/iPhone/i.test(navigator.userAgent) &&
    (navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches)) {
  document.documentElement.classList.add('ws-iphone-home-screen');
}
if(/Android/i.test(navigator.userAgent))document.documentElement.classList.add('ws-android');

// Show the intro cover only on the first open of a session, before deferred scripts run.
{
  let seen = false;
  try { seen = sessionStorage.getItem('spv-intro-seen') === '1'; } catch {}
  if (!seen) {
    const root = document.documentElement;
    root.classList.add('spv-intro-pending');
    setTimeout(() => root.classList.remove('spv-intro-pending'), 4000);
  }
}
