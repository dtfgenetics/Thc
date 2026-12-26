import { createOnlineLiveOpsAdapter } from '/games/shared-platform/index.mjs';

const adapter = createOnlineLiveOpsAdapter({
  gameId: 'bud-or-bluff',
  releaseVersion: 'protocol-v1',
  onAvailabilityChange(availability) {
    if (typeof document === 'undefined') return;
    const statusEl = document.getElementById('connectionStatus');
    if (!statusEl) return;
    if (!availability.available) {
      statusEl.textContent = availability.mode === 'maintenance'
        ? 'Maintenance'
        : (availability.mode === 'disabled' ? 'Offline' : 'Multiplayer paused');
      statusEl.classList.add('bad');
    }
  },
});

window.BudOrBluffLiveOps = Object.freeze(adapter);
window.dispatchEvent(new CustomEvent('dtf:bud-or-bluff:liveops-ready', { detail: adapter }));
