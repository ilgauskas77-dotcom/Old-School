'use strict';
if (/iPhone/i.test(navigator.userAgent) &&
    (navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches)) {
  document.documentElement.classList.add('ws-iphone-home-screen');
}
if(/Android/i.test(navigator.userAgent))document.documentElement.classList.add('ws-android');

// Show the intro cover in the first paint, before the deferred app scripts run.
{
  const root = document.documentElement;
  root.classList.add('spv-intro-pending');
  setTimeout(() => root.classList.remove('spv-intro-pending'), 7000);
}
