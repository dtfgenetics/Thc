// WebGL context-loss recovery for Plant Atlas, shared by the whole-plant
// (macro) and microscope (micro) render modes. preventDefault on loss so
// the browser may restore; banner while lost; on restore, flag every
// texture/material/program for re-upload, reset renderer state, restart
// the loop and request a frame.

export function attachContextRecovery({
  canvas, renderer, scene, host,
  requestRender = () => {}, stopLoop = () => {}, startLoop = () => {},
  onLost = () => {}, onRestored = () => {}, renderFrame = null,
} = {}) {
  let lost = false;
  // Banner is optional outside a DOM (Node tests drive the handlers directly).
  const banner = typeof document !== 'undefined' && host?.appendChild
    ? document.createElement('div') : { dataset: {}, setAttribute() {}, remove() {} };
  banner.className = 'atlas-context-banner';
  banner.dataset.atlasContextBanner = '';
  banner.setAttribute('role', 'alert');
  banner.hidden = true;
  banner.textContent = '3D graphics interrupted — restoring the specimen…';
  host?.appendChild?.(banner);

  const handleLost = (event) => {
    event.preventDefault();
    lost = true;
    banner.hidden = false;
    if (host) host.dataset.renderState = 'context-lost';
    stopLoop();
    onLost();
  };
  const handleRestored = () => {
    if (!lost) return;
    // Controls/UI come back only after a frame actually renders again;
    // a failed rebuild leaves the context-lost state (and banner) in place
    // so a later restore event can retry.
    try {
      renderFrame?.();
      scene?.traverse?.((object) => {
        const list = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of list.filter(Boolean)) {
          material.needsUpdate = true;
          for (const value of Object.values(material)) {
            if (value?.isTexture) value.needsUpdate = true;
          }
        }
        if (object.geometry) object.geometry.attributes.position && (object.geometry.attributes.position.needsUpdate = true);
      });
      renderer?.state?.reset?.();
    } catch (error) {
      console.warn('[Plant Atlas] Context recovery rebuild failed.', error);
      if (host) host.dataset.renderState = 'context-lost';
      return;
    }
    lost = false;
    banner.hidden = true;
    if (host) host.dataset.renderState = 'ready';
    startLoop();
    requestRender();
    onRestored();
  };
  canvas.addEventListener('webglcontextlost', handleLost);
  canvas.addEventListener('webglcontextrestored', handleRestored);
  return {
    get lost() { return lost; },
    dispose() {
      canvas.removeEventListener('webglcontextlost', handleLost);
      canvas.removeEventListener('webglcontextrestored', handleRestored);
      banner.remove();
    },
  };
}
