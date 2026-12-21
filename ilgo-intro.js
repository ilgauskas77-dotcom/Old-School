'use strict';

document.addEventListener('DOMContentLoaded', () => {
  const intro = document.getElementById('ilgoIntro');
  const skip = document.getElementById('ilgoSkip');
  if (!intro || !skip) return;

  const root = document.documentElement;
  const theme = document.querySelector('meta[name="theme-color"]');
  const originalTheme = theme?.content;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const timers = [];

  function close() {
    if (intro.classList.contains('spv-intro-out')) return;
    timers.forEach(clearTimeout);
    intro.classList.add('spv-intro-out');
    intro.inert = true;
    document.removeEventListener('keydown', handleEscape);
    root.classList.remove('spv-intro-dark');
    if (theme) theme.content = originalTheme;
    setTimeout(() => intro.remove(), reducedMotion ? 0 : 400);
  }

  function handleEscape(event) {
    if (event.key === 'Escape') close();
  }

  skip.onclick = close;
  document.addEventListener('keydown', handleEscape);
  timers.push(setTimeout(close, reducedMotion ? 1700 : 5100));
  if (reducedMotion) {
    intro.classList.add('flip-finished');
  } else {
    timers.push(setTimeout(() => intro.classList.add('flip-start'), 1150));
    timers.push(setTimeout(() => intro.classList.add('flip-finished'), 3150));
  }

  intro.hidden = false;
  root.classList.add('spv-intro-dark');
  root.classList.remove('spv-intro-pending');
  if (theme) theme.content = '#050e1c';
  skip.focus({ preventScroll: true });
}, { once: true });
