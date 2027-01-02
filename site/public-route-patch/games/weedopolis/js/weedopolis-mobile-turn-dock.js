/* Weedopolis mobile primary-action bridge.
 * Keeps the existing roll handler authoritative during the roll phase.
 * During buy/auction/end phases, the same dock control becomes a direct route
 * to the Turn panel so required actions stay reachable on small screens.
 */
window.addEventListener('DOMContentLoaded', function () {
  'use strict';

  const Game = window.WeedopolisGame;
  const mobilePrimaryButton = document.getElementById('mobileRollBtn');
  const turnSection = document.getElementById('turnSection');

  if (!Game || !mobilePrimaryButton || !turnSection) return;

  function scrollToTurnActions() {
    const reducedMotion = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    turnSection.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
    const actionable = turnSection.querySelector('button:not(:disabled), input:not(:disabled)');
    if (actionable instanceof HTMLElement) {
      window.requestAnimationFrame(function () {
        actionable.focus({ preventScroll: true });
      });
    }
  }

  function phaseActionLabel(state) {
    if (!state) return 'Turn Actions';
    if (state.humanTrade) return 'Review Trade Offer';
    if (state.phase === 'action' && state.pending?.type === 'buy') return 'Buy or Auction';
    if (state.phase === 'auction') return 'Resolve Auction';
    if (state.phase === 'end') return Game.grantDoublesRoll?.(state.players[state.turn]) ? 'Roll Again' : 'End Turn';
    return 'Turn Actions';
  }

  function syncMobilePrimaryAction(state) {
    const player = state && state.players ? state.players[state.turn] : null;
    // Online authority takes precedence over the local turn dock. Auctions
    // and offers may still expose a server-authorized response in the panel.
    if (Game.onlineActive?.() && !Game.onlineCanAct()) {
      const actionable = turnSection.querySelector('button:not(:disabled), input:not(:disabled)');
      const mayRespond = Boolean(actionable);
      mobilePrimaryButton.textContent = mayRespond ? 'Respond' : 'Waiting for turn';
      mobilePrimaryButton.disabled = !mayRespond;
      mobilePrimaryButton.setAttribute('aria-disabled', String(!mayRespond));
      mobilePrimaryButton.setAttribute('aria-label', mayRespond ? 'Open online response actions' : 'Waiting for the current online player');
      mobilePrimaryButton.dataset.mobileAction = mayRespond ? 'turn-actions' : 'inactive';
      mobilePrimaryButton.classList.toggle('turn-action-mode', mayRespond);
      return;
    }
    if (player?.computer && !state.humanTrade && state.phase !== 'auction' && state.phase !== 'finished') {
      mobilePrimaryButton.textContent = 'Computer turn';
      mobilePrimaryButton.disabled = true;
      mobilePrimaryButton.setAttribute('aria-disabled', 'true');
      mobilePrimaryButton.setAttribute('aria-label', 'Computer is taking its turn');
      mobilePrimaryButton.dataset.mobileAction = 'inactive';
      return;
    }
    const canRoll = Boolean(state && state.phase === 'roll' && player && !player.bankrupt && !player.computer);
    const needsTurnAction = Boolean(state && !canRoll && state.phase !== 'finished');

    mobilePrimaryButton.classList.toggle('turn-action-mode', needsTurnAction);
    mobilePrimaryButton.dataset.mobileAction = canRoll ? 'roll' : needsTurnAction ? 'turn-actions' : 'inactive';

    if (canRoll) {
      mobilePrimaryButton.textContent = 'Roll Dice';
      mobilePrimaryButton.disabled = false;
      mobilePrimaryButton.setAttribute('aria-disabled', 'false');
      mobilePrimaryButton.setAttribute('aria-label', 'Roll dice for the current player');
      return;
    }

    if (needsTurnAction) {
      const label = phaseActionLabel(state);
      mobilePrimaryButton.textContent = label;
      mobilePrimaryButton.disabled = false;
      mobilePrimaryButton.setAttribute('aria-disabled', 'false');
      mobilePrimaryButton.setAttribute('aria-label', `${label}. Jump to the current required turn actions`);
      return;
    }

    mobilePrimaryButton.textContent = state?.phase === 'finished' ? 'Game Over' : 'Roll Dice';
    mobilePrimaryButton.disabled = true;
    mobilePrimaryButton.setAttribute('aria-disabled', 'true');
    mobilePrimaryButton.setAttribute('aria-label', state?.phase === 'finished' ? 'Game finished' : 'Roll dice unavailable');
  }

  mobilePrimaryButton.addEventListener('click', function () {
    const state = Game.state;
    if (!state || mobilePrimaryButton.dataset.mobileAction !== 'turn-actions') return;
    scrollToTurnActions();
  });

  Game.onChange(syncMobilePrimaryAction);
  syncMobilePrimaryAction(Game.state);
});
