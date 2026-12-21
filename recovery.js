'use strict';
// Standalone repair entrypoint: no dependency on the Timesheet application JS.
(() => {
  const button = document.getElementById('resetTestApp');
  const status = document.getElementById('recoveryStatus');
  const reopen = document.getElementById('reopenApp');
  const workerURL = new URL('offline-worker.js', document.baseURI);
  const scope = new URL('./', workerURL);
  const cachePrefix = 'spv-old-school:' + scope.pathname + ':';

  async function retireWorker() {
    if (!navigator.serviceWorker?.getRegistration) return true;
    try {
      const registration = await navigator.serviceWorker.getRegistration(scope.href);
      const workers = [registration?.active, registration?.waiting, registration?.installing].filter(Boolean);
      if (registration?.scope !== scope.href || !workers.some(worker => worker.scriptURL === workerURL.href)) return true;
      await registration.unregister();
      return true;
    } catch (error) { console.warn('Old worker could not be removed:', error); return false; }
  }

  async function clearAppCaches() {
    if (!('caches' in window)) return true;
    try {
      const keys = await caches.keys();
      await Promise.all(keys.filter(key => key.startsWith(cachePrefix)).map(key => caches.delete(key)));
      return !(await caches.keys()).some(key => key.startsWith(cachePrefix));
    } catch (error) { console.warn('Old cache could not be removed:', error); return false; }
  }

  function clearAppStorage() {
    let ok = true;
    try {
      const keys = Object.keys(localStorage);
      for (const key of keys) if (key.startsWith('spv-') || key === 'ws-navigation-theme') localStorage.removeItem(key);
      // Leave Offline disabled even if an old tab is still running.
      localStorage.setItem('spv-old-school-offline-enabled', 'false');
    } catch (error) { console.warn('Old test data could not be removed:', error); ok = false; }
    try {
      for (const key of Object.keys(sessionStorage)) if (key.startsWith('spv-')) sessionStorage.removeItem(key);
    } catch (error) { console.warn('Old session data could not be removed:', error); ok = false; }
    return ok;
  }

  async function clearTestPhotos() {
    if (!('indexedDB' in window)) return true;
    return new Promise(resolve => {
      let finished = false;
      const finish = result => { if (finished) return; finished = true; clearTimeout(timer); resolve(result); };
      const timer = setTimeout(() => finish(false), 6000);
      try {
        const request = indexedDB.deleteDatabase('spv-worksnap-attached-photos-v1');
        request.onsuccess = () => finish(true);
        request.onerror = () => finish(false);
        request.onblocked = () => finish(false);
      } catch (error) { console.warn('Photo store could not be reset:', error); finish(false); }
    });
  }

  button.addEventListener('click', async () => {
    if (!confirm('Delete ALL Old School test drafts, saved jobs, site lists and attached photos on this device? This cannot be undone.')) return;
    button.disabled = true;
    status.textContent = 'Resetting test app…';
    const workerOk = await retireWorker();
    const cacheOk = await clearAppCaches();
    const storageOk = clearAppStorage();
    const photosOk = await clearTestPhotos();
    button.disabled = false;
    if (workerOk && cacheOk && storageOk && photosOk) {
      status.textContent = 'Reset complete. Press Open Timesheet below.';
      reopen.href = './?recovered=' + Date.now().toString(36);
    } else {
      status.textContent = 'Some data is still open in another tab. Close all Old School tabs, then try Reset again.';
    }
  });
})();
