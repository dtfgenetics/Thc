import { createOnlineLiveOpsAdapter } from '/games/shared-platform/index.mjs';

const adapter = createOnlineLiveOpsAdapter({
  gameId: 'protect-the-plants',
  releaseVersion: 'protocol-v1',
  onAvailabilityChange(availability) {
    if (typeof document === 'undefined') return;
    const badge = document.querySelector('.status-pill');
    if (badge && !availability.available) {
      badge.textContent = availability.mode === 'maintenance'
        ? 'Maintenance'
        : (availability.mode === 'disabled' ? 'Offline' : 'Multiplayer paused');
      badge.classList.remove('yours');
    }
  },
});

window.BurnBudsLiveOps = Object.freeze(adapter);
window.dispatchEvent(new CustomEvent('dtf:protect-the-plants:liveops-ready', { detail: adapter }));
