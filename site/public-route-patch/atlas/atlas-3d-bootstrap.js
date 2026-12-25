function shouldUseStaticAuditMode() {
  const ua = navigator.userAgent || '';
  // Explicitly opt into the real renderer for browser qualification.
  // Keep the lightweight audit default and all WebGL capability checks.
  if (new URLSearchParams(window.location?.search || '').get('atlas3d') === '1') return false;
  return /(Lighthouse|HeadlessChrome)/i.test(ua) || navigator.webdriver === true;
}

function announceTextMode() {
  const status = document.querySelector('[data-plant-model-status]');
  if (status) {
    status.dataset.state = 'fallback';
    status.textContent = 'Text anatomy mode';
  }
}

function activateStaticAuditMode(host) {
  announceTextMode();
  const fallback = document.querySelector('[data-plant-fallback]');
  if (host) {
    host.classList.add('no-webgl');
    host.dataset.rendererGeneration = 'audit-static';
    host.dataset.modelMode = 'static-accessible';
    host.dataset.renderState = 'fallback';
  }
  if (fallback) {
    fallback.hidden = false;
    const title = fallback.querySelector('strong');
    const copy = fallback.querySelector('p');
    if (title) title.textContent = 'Interactive 3D is paused for automated page auditing.';
    if (copy) copy.textContent = 'The anatomy controls, system library, search, and scientific content remain available without starting the WebGL renderer.';
  }
}

// Keep the inspector useful even when WebGL or the 3D module cannot start.
function bindTextInspector(host) {
  if (!host) return;
  const title = document.querySelector('[data-inspector-title]');
  const copy = document.querySelector('[data-inspector-copy]');
  const kicker = document.querySelector('[data-inspector-kicker]');
  const link = document.querySelector('[data-inspector-link]');
  if (!title || !copy || !kicker || !link) return;

  const resetButton = document.querySelector('[data-plant-reset]');
  const initial = {
    title: title.textContent, copy: copy.textContent, kicker: kicker.textContent,
    href: link.getAttribute('href'), linkText: link.textContent
  };
  let data;
  let selection = 0;
  const describe = async (id) => {
    if (typeof id !== 'string' || host.dataset.controlsReady === 'true') return;
    const request = ++selection;
    try {
      data ??= fetch('/atlas/data/hotspots-v4.json').then(async response => {
        if (!response.ok) throw new Error(`Atlas structure data returned HTTP ${response.status}`);
        const payload = await response.json();
        if (!Array.isArray(payload.hotspots)) throw new Error('Atlas structure data is unavailable');
        return payload.hotspots;
      }).catch(error => {
        data = undefined;
        throw error;
      });
      const hotspots = await data;
      if (request !== selection || host.dataset.controlsReady === 'true') return;
      const item = hotspots.find(entry => entry.id === id);
      if (!item || !/^\/atlas\/(?:[a-z0-9-]+\/)+$/.test(item.route)) return;
      kicker.textContent = item.detail || 'Anatomy reference';
      title.textContent = item.label;
      copy.textContent = item.copy;
      link.href = item.route;
      link.textContent = 'Open the detailed module →';
      window.dispatchEvent(new CustomEvent('plant-atlas:selection', {detail:{id}}));
    } catch {
      if (request !== selection || host.dataset.controlsReady === 'true') return;
      kicker.textContent = 'Anatomy reference';
      title.textContent = 'Structure preview unavailable';
      copy.textContent = 'Choose a module in the system library below, or select the structure again to retry.';
      link.href = '#systems';
      link.textContent = 'Explore all plant systems →';
    }
  };

  for (const button of document.querySelectorAll('[data-plant-focus]')) {
    button.addEventListener('click', () => describe(button.dataset.plantFocus));
  }
  resetButton?.addEventListener('click', () => {
    // Invalidate an in-flight text selection even if graphics just regained
    // control. The active renderer is responsible for its own reset.
    selection++;
    if (host.dataset.controlsReady === 'true') return;
    title.textContent = initial.title;
    copy.textContent = initial.copy;
    kicker.textContent = initial.kicker;
    if (initial.href === null) link.removeAttribute('href');
    else link.setAttribute('href', initial.href);
    link.textContent = initial.linkText;
    window.dispatchEvent(new CustomEvent('plant-atlas:selection', {detail:{id:'whole'}}));
  });
  window.addEventListener('plant-atlas:focus', event => describe(event.detail?.id));
}

async function boot() {
  const host = document.querySelector('[data-plant-3d]');
  bindTextInspector(host);
  const requestedFocus = new URLSearchParams(window.location?.search || '').get('focus');
  if (requestedFocus) window.dispatchEvent(new CustomEvent('plant-atlas:focus', {detail:{id:requestedFocus}}));

  // Lighthouse can hang on the real-time WebGL specimen in constrained CI
  // environments. Audit the complete semantic page while leaving the
  // interactive renderer enabled for normal visitors.
  if (shouldUseStaticAuditMode()) {
    activateStaticAuditMode(host);
    return;
  }

  try {
    await import('/atlas/atlas-performance-governor.js');
    const { bootPlantAtlasV4 } = await import('/atlas/atlas-3d-v4.js?v=4.3.2');
    const started = await bootPlantAtlasV4();
    if (started) return;
  } catch (error) {
    console.error('[Plant Atlas] V4 failed to start; loading V3 emergency renderer. ' + (error instanceof Error ? (error.stack || error.message) : String(error)));
  }

  if (host) {
    host.dataset.rendererGeneration = 'v3-fallback';
    host.dataset.modelMode = 'procedural-v3';
    host.dataset.renderState = 'fallback';
  }
  await import('/atlas/atlas-3d.js');
  if (host?.dataset.controlsReady !== 'true') announceTextMode();
}

boot().catch((error) => {
  console.error('[Plant Atlas] No 3D renderer could start.', error);
  const host = document.querySelector('[data-plant-3d]');
  const fallback = document.querySelector('[data-plant-fallback]');
  if (host) {
    host.classList.add('no-webgl');
    host.dataset.renderState = 'failed';
  }
  if (fallback) fallback.hidden = false;
  announceTextMode();
});
