'use strict';

// One explicit mode switch. Online is the default and checks for updates.
// Offline pins the selected release: no automatic release updates until the
// user switches back to Online. Drafts and saved jobs remain device-local.
(() => {
  const button = document.getElementById('refreshApp');
  const status = document.getElementById('appUpdateStatus');
  if (!button || !status) return;

  const workerURL = new URL('offline-worker.js', document.baseURI);
  const scope = new URL('./', workerURL);
  const cachePrefix = 'spv-old-school:' + scope.pathname + ':';
  const cacheName = cachePrefix + 'offline-selected';
  const setting = 'spv-old-school-offline-enabled';
  const serviceWorkers = navigator.serviceWorker;
  let mode = 'online';
  let busy = false;
  try { if (localStorage.getItem(setting) === 'true') mode = 'offline'; } catch {}

  function rememberMode() {
    try { localStorage.setItem(setting, String(mode === 'offline')); } catch {}
  }

  function paint(message) {
    button.textContent = mode === 'offline' ? 'Offline mode' : 'Online mode';
    button.classList.toggle('ws-mode-offline', mode === 'offline');
    button.classList.toggle('ws-mode-online', mode !== 'offline');
    button.setAttribute('aria-pressed', String(mode === 'offline'));
    button.setAttribute('aria-label', mode === 'offline' ? 'Offline mode active. Tap to switch online and check for updates.' : 'Online mode active. Tap to save an offline copy.');
    button.disabled = busy;
    status.textContent = message || (mode === 'offline'
      ? 'Drafts stay on this device · updates paused'
      : 'Drafts stay on this device · updates enabled');
  }

  function workerBelongsToApp(registration) {
    if (!registration || registration.scope !== scope.href) return false;
    return [registration.active, registration.waiting, registration.installing]
      .filter(Boolean).some(worker => {
        try { return new URL(worker.scriptURL).href === workerURL.href; }
        catch { return false; }
      });
  }

  async function retireOffline() {
    let success = true;
    if (serviceWorkers?.getRegistration) {
      try {
        const registration = await serviceWorkers.getRegistration(scope.href);
        if (workerBelongsToApp(registration)) await registration.unregister();
      } catch (error) {
        success = false;
        console.warn('Could not turn off the old offline worker:', error);
      }
    }
    if ('caches' in window) {
      try {
        const keys = await caches.keys();
        await Promise.all(keys.filter(key => key.startsWith(cachePrefix)).map(key => caches.delete(key)));
        if ((await caches.keys()).some(key => key.startsWith(cachePrefix))) success = false;
      } catch (error) {
        success = false;
        console.warn('Could not clear the old app cache:', error);
      }
    }
    return success;
  }

  async function waitForOfflineRelease(registration) {
    const hasCache = async () => 'caches' in window && (await caches.keys()).includes(cacheName);
    if (registration.active?.state === 'activated' && await hasCache()) return;
    const worker = registration.installing || registration.waiting || registration.active;
    if (!worker) throw Error('Offline worker was not installed.');
    if (worker.state !== 'activated') {
      await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(Error('Offline setup timed out.')), 25000);
        function changed() {
          if (worker.state !== 'activated' && worker.state !== 'redundant') return;
          clearTimeout(timeout);
          worker.removeEventListener?.('statechange', changed);
          if (worker.state === 'activated') resolve();
          else reject(Error('Offline setup could not finish.'));
        }
        worker.addEventListener('statechange', changed);
        changed();
      });
    }
    if (!await hasCache()) throw Error('Offline files did not finish downloading.');
  }

  async function enableOffline() {
    if (!serviceWorkers || !('caches' in window)) return paint('Offline unavailable · drafts stay on this device');
    if (!navigator.onLine) return paint('Connect once to save an offline copy · drafts stay on this device');
    busy = true;
    paint('Downloading the offline copy…');
    try {
      const registration = await serviceWorkers.register(workerURL.href, { updateViaCache: 'none' });
      await registration.update();
      await waitForOfflineRelease(registration);
      mode = 'offline';
      rememberMode();
      paint('Drafts stay on this device · updates paused');
    } catch (error) {
      console.warn('Could not enable Offline mode:', error);
      mode = 'online';
      rememberMode();
      await retireOffline();
      paint('Offline setup failed · drafts stay on this device');
    } finally {
      busy = false;
      paint(status.textContent);
    }
  }

  async function checkForUpdates() {
    if (!navigator.onLine) return paint('Drafts stay on this device · update check needs internet');
    try {
      const url = new URL('index.html', document.baseURI);
      url.searchParams.set('check', Date.now().toString(36));
      const response = await fetch(url.href, { cache: 'no-store' });
      if (!response.ok) throw Error('Could not reach the new version.');
      const html = await response.text();
      const remoteVersion = Number(html.match(/V0\.07\s*[–-]\s*U(\d+)/)?.[1]);
      const localVersion = Number(document.querySelector('meta[name="spv-release"]')?.content.match(/U(\d+)/)?.[1]);
      if (remoteVersion > 0 && localVersion > 0 && remoteVersion > localVersion) {
        if (window.wsMayReloadForUpdate?.() === false) {
          return paint('Update available · finish unsaved photos first');
        }
        status.textContent = 'Update found · loading…';
        const destination = new URL(window.location.href);
        destination.searchParams.set('update', Date.now().toString(36));
        window.location.replace(destination.href);
        return;
      }
      paint(remoteVersion > 0
        ? 'Drafts on this device · up to date'
        : 'Drafts on this device · update check unavailable');
    } catch (error) {
      console.warn('Could not check app updates:', error);
      paint('Drafts stay on this device · could not check updates');
    }
  }

  async function enableOnline() {
    if (!navigator.onLine) return paint('Connect to check updates · drafts stay on this device');
    busy = true;
    paint('Switching Online and checking updates…');
    const cleaned = await retireOffline();
    mode = 'online';
    rememberMode();
    if (cleaned) await checkForUpdates();
    else paint('Drafts on this device · old offline copy could not be removed');
    busy = false;
    button.disabled = false;
  }

  async function restoreOffline() {
    // Never check or download updates during Offline mode. The selected
    // release survives reloads until the person explicitly switches Online.
    try {
      const registration = await serviceWorkers?.getRegistration?.(scope.href);
      const cached = 'caches' in window && (await caches.keys()).includes(cacheName);
      if (workerBelongsToApp(registration) && cached) {
        return paint('Drafts stay on this device · updates paused');
      }
    } catch (error) {
      console.warn('Could not verify the offline copy:', error);
    }
    paint('Offline copy missing · switch Online, then Offline to prepare');
  }

  button.addEventListener('click', () => {
    if (busy) return;
    if (mode === 'online') enableOffline();
    else enableOnline();
  });

  window.addEventListener('online', () => {
    if (!busy) paint(mode === 'offline'
      ? 'Drafts stay on this device · updates paused'
      : 'Drafts stay on this device · updates enabled');
  });
  window.addEventListener('offline', () => {
    if (!busy) paint(mode === 'offline'
      ? 'Drafts stay on this device · updates paused'
      : 'Drafts stay on this device · update check needs internet');
  });

  paint();
  if (mode === 'online') {
    // Clean up any earlier cache-first worker without reloading the page.
    busy = true;
    paint('Preparing Online mode…');
    retireOffline().then(async success => {
      if (success) await checkForUpdates();
      else paint('Drafts on this device · old cache cleanup needs retry');
    }).catch(error => {
      console.warn('Offline cleanup could not finish:', error);
      paint('Drafts on this device · old cache cleanup needs retry');
    }).finally(() => { busy = false; paint(status.textContent); });
  } else restoreOffline();
})();
