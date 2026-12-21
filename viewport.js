'use strict';

const wsViewportMeta = document.querySelector('meta[name="viewport"]');
const wsDefaultViewport = wsViewportMeta.content;

window.wsResetViewZoom = () => {
  // Pinch zoom belongs to the browser. Request 1× during the transition,
  // then restore the original zoom range.
  if (window.visualViewport?.scale <= 1.01 || !window.visualViewport) return;
  if (wsViewportMeta.content !== wsDefaultViewport) return;

  wsViewportMeta.content = wsDefaultViewport + ',minimum-scale=1,maximum-scale=1';
  requestAnimationFrame(() => requestAnimationFrame(() => {
    wsViewportMeta.content = wsDefaultViewport;
  }));
};

window.wsShowDialog = dialog => {
  if (!dialog.open) window.wsResetViewZoom();
  dialog.showModal();
};
