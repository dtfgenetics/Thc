import {
  FAMILY_PASSIVES,
  STARTING_GARDEN,
  createGame,
  legalPlay,
  playCard,
  attack,
  endTurn,
  chooseCpuAction
} from './engine.mjs';

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const FAMILY_IDS = ['kush', 'haze', 'skunk', 'gas', 'cookies', 'fruit', 'purple', 'frost'];
const RECORD_KEY = 'dtf-strain-showdown-record';
const FAMILY_CRESTS = {
  kush: './assets/kush.webp',
  haze: './assets/haze.webp',
  skunk: './assets/skunk.webp',
  gas: './assets/gas.webp',
  cookies: './assets/cookies.webp',
  fruit: './assets/fruit.webp',
  purple: './assets/purple.webp',
  frost: './assets/frost.webp'
};

const els = {
  familyScreen: $('#familyScreen'), battleScreen: $('#battleScreen'), familyGrid: $('#familyGrid'), recordStrip: $('#recordStrip'),
  runtimeStatus: $('#runtimeStatus'), cpuSummary: $('#cpuSummary'), playerSummary: $('#playerSummary'), cpuCrest: $('#cpuCrest'), playerCrest: $('#playerCrest'),
  cpuFamilyName: $('#cpuFamilyName'), playerFamilyName: $('#playerFamilyName'), cpuGarden: $('#cpuGarden'),
  playerGarden: $('#playerGarden'), cpuGardenBar: $('#cpuGardenBar'), playerGardenBar: $('#playerGardenBar'), cpuFocus: $('#cpuFocus'),
  playerFocus: $('#playerFocus'), cpuDeck: $('#cpuDeck'), playerDeck: $('#playerDeck'), turnBadge: $('#turnBadge'), roundLabel: $('#roundLabel'),
  matchupLabel: $('#matchupLabel'), cpuPassive: $('#cpuPassive'), cpuPassiveText: $('#cpuPassiveText'), playerPassive: $('#playerPassive'),
  playerPassiveText: $('#playerPassiveText'), cpuPassiveBox: $('#cpuPassiveBox'), playerPassiveBox: $('#playerPassiveBox'),
  cpuLanes: $('#cpuLanes'), playerLanes: $('#playerLanes'), hand: $('#hand'), selectionHint: $('#selectionHint'),
  cancelSelection: $('#cancelSelection'), endTurnButton: $('#endTurnButton'), battleLog: $('#battleLog'), rulesButton: $('#rulesButton'),
  rulesDialog: $('#rulesDialog'), closeRules: $('#closeRules'), soundButton: $('#soundButton'), toast: $('#toast'), restartButton: $('#restartButton'),
  resultOverlay: $('#resultOverlay'), resultCrest: $('#resultCrest'), resultTitle: $('#resultTitle'), resultText: $('#resultText'), resultStats: $('#resultStats'),
  rematchButton: $('#rematchButton'), changeFamilyButton: $('#changeFamilyButton'), arena: $('#arena')
};

let cards = [];
let families = [];
let effectCatalog = null;
let state = null;
let selectedHandIndex = null;
let currentPlayerFamily = null;
let currentCpuFamily = null;
let cpuRunning = false;
let soundOn = true;
let toastTimer = null;
let audioContext = null;
let resultRecorded = false;
let resultRevealTimer = null;
let restartArmedUntil = 0;
let restartResetTimer = null;
let matchToken = 0;

const familyName = (id) => families.find((family) => family.id === id)?.name || id;
const familyCrest = (id) => FAMILY_CRESTS[id] || './assets/kush.webp';
const prefersReducedMotion = () => Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);

function scrollToTop() {
  globalThis.scrollTo?.({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
}

function readRecord() {
  try {
    const raw = globalThis.localStorage?.getItem(RECORD_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return {
      wins: Number.isInteger(parsed?.wins) && parsed.wins >= 0 ? parsed.wins : 0,
      losses: Number.isInteger(parsed?.losses) && parsed.losses >= 0 ? parsed.losses : 0,
      draws: Number.isInteger(parsed?.draws) && parsed.draws >= 0 ? parsed.draws : 0
    };
  } catch {
    return { wins: 0, losses: 0, draws: 0 };
  }
}

function writeRecord(record) {
  try {
    globalThis.localStorage?.setItem(RECORD_KEY, JSON.stringify(record));
  } catch (error) {
    console.warn('Strain Showdown record storage unavailable.', error);
  }
  renderRecord();
}

function renderRecord() {
  const record = readRecord();
  els.recordStrip.textContent = `Match record: ${record.wins} W / ${record.losses} L${record.draws ? ` / ${record.draws} D` : ''}`;
}

function playTone(ctx, startAt, freqStart, freqEnd, duration, peakGain, waveform = 'triangle') {
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  oscillator.type = waveform;
  oscillator.frequency.setValueAtTime(freqStart, startAt);
  if (freqEnd !== freqStart) {
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), startAt + duration);
  }
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.linearRampToValueAtTime(peakGain, startAt + Math.min(0.012, duration * 0.25));
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
  oscillator.connect(gain).connect(ctx.destination);
  oscillator.start(startAt);
  oscillator.stop(startAt + duration + 0.02);
}

function sound(type = 'tap') {
  if (!soundOn) return;
  try {
    const AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioContextClass) return;
    audioContext ||= new AudioContextClass();
    if (audioContext.state === 'suspended') {
      audioContext.resume().catch(() => {});
    }
    const now = audioContext.currentTime;
    if (type === 'tap') {
      playTone(audioContext, now, 320, 240, 0.045, 0.032, 'triangle');
    } else if (type === 'play') {
      playTone(audioContext, now, 280, 410, 0.085, 0.048, 'triangle');
      playTone(audioContext, now + 0.025, 420, 520, 0.075, 0.025, 'sine');
    } else if (type === 'evolve') {
      playTone(audioContext, now, 440, 554, 0.14, 0.045, 'triangle');
      playTone(audioContext, now + 0.06, 554, 659, 0.16, 0.042, 'sine');
      playTone(audioContext, now + 0.12, 659, 880, 0.22, 0.038, 'sine');
    } else if (type === 'hit') {
      playTone(audioContext, now, 165, 62, 0.11, 0.068, 'sawtooth');
      playTone(audioContext, now, 110, 48, 0.13, 0.052, 'triangle');
    } else if (type === 'win') {
      playTone(audioContext, now, 523.25, 523.25, 0.16, 0.045, 'triangle');
      playTone(audioContext, now + 0.1, 659.25, 659.25, 0.18, 0.048, 'triangle');
      playTone(audioContext, now + 0.21, 783.99, 1046.5, 0.34, 0.052, 'sine');
    } else if (type === 'lose') {
      playTone(audioContext, now, 293.66, 261.63, 0.18, 0.042, 'triangle');
      playTone(audioContext, now + 0.14, 220, 146.83, 0.28, 0.048, 'sawtooth');
    } else {
      playTone(audioContext, now, 240, 240, 0.04, 0.03, 'triangle');
    }
  } catch {}
}

function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove('show'), 1900);
}

function safeRandomIndex(length) {
  if (length <= 1) return 0;
  try {
    const values = new Uint32Array(1);
    globalThis.crypto?.getRandomValues?.(values);
    if (values[0] || values[0] === 0) return values[0] % length;
  } catch {}
  return Math.floor(Math.random() * length);
}

function nextMatchSeed() {
  try {
    const values = new Uint32Array(1);
    globalThis.crypto?.getRandomValues?.(values);
    if (values[0]) return values[0];
  } catch {}
  return Date.now();
}

function renderFamilyChoices() {
  els.familyGrid.innerHTML = families.map((family) => {
    const passive = FAMILY_PASSIVES[family.id];
    const crest = familyCrest(family.id);
    return `<button class="family-choice" data-family="${family.id}" type="button">
      <div class="family-card-top">
        <div class="family-crest-wrap" aria-hidden="true">
          <img class="family-crest" src="${crest}" alt="" width="88" height="88" decoding="async">
        </div>
        <div class="family-heading">
          <span class="section-kicker">${family.identity.replaceAll('-', ' ')}</span>
          <div class="family-name">${family.name}</div>
        </div>
      </div>
      <p>${family.design}</p>
      <div class="family-passive-pill">
        <strong>${passive.name}</strong>
        <span class="family-cta" aria-hidden="true">Select →</span>
      </div>
    </button>`;
  }).join('');
  $$('.family-choice').forEach((button) => button.addEventListener('click', () => startNewMatch(button.dataset.family)));
}

function chooseCpuFamily(playerFamily) {
  const options = families.filter((family) => family.id !== playerFamily);
  return options[safeRandomIndex(options.length)].id;
}

function clearRestartArm() {
  restartArmedUntil = 0;
  clearTimeout(restartResetTimer);
  restartResetTimer = null;
  if (els.restartButton) {
    els.restartButton.textContent = 'Restart Match';
    els.restartButton.setAttribute('aria-pressed', 'false');
  }
}

function startNewMatch(playerFamily, cpuFamily = null) {
  matchToken += 1;
  clearTimeout(resultRevealTimer);
  resultRevealTimer = null;
  resultRecorded = false;
  clearRestartArm();
  currentPlayerFamily = playerFamily;
  currentCpuFamily = cpuFamily || chooseCpuFamily(playerFamily);
  state = createGame({ cards, effectCatalog, playerFamily, cpuFamily: currentCpuFamily, seed: nextMatchSeed() });
  selectedHandIndex = null;
  cpuRunning = false;
  els.resultOverlay.hidden = true;
  els.familyScreen.hidden = true;
  els.battleScreen.hidden = false;
  sound('play');
  render();
  scrollToTop();
}

function focusCostForHand(card) {
  if (!state?.player) return card.stage;
  if (state.player.family === 'cookies' && card.stage === 1 && !state.player.flags?.cookiesDiscount) {
    return Math.max(0, card.stage - 1);
  }
  return card.stage;
}

function cardMarkup(card, { unit = false, side = 'player', lane = -1, handIndex = -1, playable = true } = {}) {
  const selected = !unit && selectedHandIndex === handIndex;
  const canAttack = unit && side === 'player' && state?.turn === 'player' && !state?.winner && !cpuRunning && !card.exhausted;
  const vigorText = unit ? `${Math.max(0, card.currentVigor)}/${card.maxVigor}` : `${card.vigor}`;
  const shield = unit && card.shield ? `<span class="shield-pill">Shield ${card.shield}</span>` : '';
  const stageLabel = card.stage === 1 ? 'Base' : card.stage === 2 ? 'Select' : 'Elite';
  const focusCost = !unit ? focusCostForHand(card) : card.stage;
  const discounted = !unit && focusCost < card.stage;
  const crest = familyCrest(card.family);
  const classes = ['card', `stage-${card.stage}`, selected ? 'selected' : '', unit && card.exhausted ? 'exhausted' : '', !unit && !playable ? 'unplayable' : '', !unit && playable ? 'playable' : ''].filter(Boolean).join(' ');
  const handAttrs = !unit
    ? `data-hand-index="${handIndex}" role="button" tabindex="0" aria-disabled="${playable ? 'false' : 'true'}" aria-label="${card.name}, Stage ${card.stage} ${stageLabel}, Cost ${focusCost} Focus, Vigor ${card.vigor}, Power ${card.power}${playable ? '' : ', currently not playable'}"`
    : '';
  return `<article class="${classes}" data-family="${card.family}" data-stage="${card.stage}" ${handAttrs}>
    <div class="card-head">
      <div class="card-stage">
        <span class="stage-pill stage-pill-${card.stage}">S${card.stage} · ${stageLabel}</span>
        ${!unit ? `<span class="cost-gem${discounted ? ' discounted' : ''}" title="Focus cost">${focusCost}</span>` : ''}
      </div>
      <h3>${card.name}</h3>
    </div>
    <div class="card-art" aria-hidden="true">
      <img class="card-crest" src="${crest}" alt="" width="76" height="76" decoding="async">
    </div>
    <div class="card-body">
      <div class="stat-box stat-vigor"><span>Vigor</span><b>${vigorText}</b></div>
      <div class="stat-box stat-power"><span>Power</span><b>${card.power}</b></div>
      <div class="stat-box role-tag"><span>Role</span><b>${card.roleTag.replaceAll('-', ' ')}</b></div>
    </div>
    <div class="ability-text"><strong>${card.abilityName}</strong><span>${card.effectRulesText}</span></div>
    ${unit ? `<div class="unit-footer"><span>${card.nameSource === 'DTF Genetics catalog' ? 'DTF Genetics' : familyName(card.family)}</span>${shield}</div>` : ''}
    ${unit && side === 'player' ? `<button class="attack-button" type="button" data-attack-lane="${lane}" ${canAttack ? '' : 'disabled'}>Attack ${lane + 1}</button>` : ''}
  </article>`;
}

function laneMarkup(unit, side, lane) {
  const valid = side === 'player' && selectedHandIndex !== null && state?.turn === 'player' && !cpuRunning && legalPlay(state, 'player', selectedHandIndex, lane).ok;
  return `<div class="lane ${valid ? 'valid-target' : ''}" data-lane="${lane}" data-side="${side}"${valid ? ' role="button" tabindex="0"' : ''}>
    <span class="lane-index">0${lane + 1}</span>
    ${unit ? cardMarkup(unit, { unit: true, side, lane }) : `<span class="empty-lane">${valid ? 'Play here' : 'Open lane'}</span>`}
  </div>`;
}

function renderBoard() {
  els.cpuLanes.innerHTML = state.cpu.lanes.map((unit, lane) => laneMarkup(unit, 'cpu', lane)).join('');
  els.playerLanes.innerHTML = state.player.lanes.map((unit, lane) => laneMarkup(unit, 'player', lane)).join('');
  $$('#playerLanes .lane').forEach((lane) => {
    lane.addEventListener('click', (event) => {
      if (event.target.closest('.attack-button')) return;
      if (selectedHandIndex === null || state.turn !== 'player' || cpuRunning) return;
      tryPlaySelected(Number(lane.dataset.lane));
    });
    lane.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      if (!lane.classList.contains('valid-target')) return;
      event.preventDefault();
      tryPlaySelected(Number(lane.dataset.lane));
    });
  });
  $$('[data-attack-lane]').forEach((button) => button.addEventListener('click', () => playerAttack(Number(button.dataset.attackLane))));
}

function playabilityForHand(index) {
  const checks = state.player.lanes.map((_, lane) => legalPlay(state, 'player', index, lane));
  return { playable: checks.some((check) => check.ok), reason: checks.find((check) => !check.ok)?.reason || 'No valid lane.' };
}

function renderHand() {
  els.hand.innerHTML = state.player.hand.map((card, index) => {
    const { playable } = playabilityForHand(index);
    return cardMarkup(card, { handIndex: index, playable });
  }).join('');

  $$('#hand .card').forEach((card) => {
    const select = () => {
      if (state.turn !== 'player' || cpuRunning || state.winner) return;
      const index = Number(card.dataset.handIndex);
      const status = playabilityForHand(index);
      if (!status.playable) {
        showToast(status.reason);
        sound('tap');
        return;
      }
      selectedHandIndex = selectedHandIndex === index ? null : index;
      sound('tap');
      render();
    };
    card.addEventListener('click', select);
    card.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        select();
      }
    });
  });

  if (selectedHandIndex === null) {
    els.selectionHint.textContent = state.turn === 'cpu' || cpuRunning
      ? 'Rival turn in progress. Your hand will unlock when the rival finishes.'
      : 'Select a playable card, then choose a glowing lane.';
    els.cancelSelection.hidden = true;
  } else {
    const card = state.player.hand[selectedHandIndex];
    if (!card) {
      selectedHandIndex = null;
      renderHand();
      return;
    }
    const cost = focusCostForHand(card);
    els.selectionHint.textContent = `${card.name} selected — Stage ${card.stage} costs ${cost} Focus. Choose a glowing lane.`;
    els.cancelSelection.hidden = false;
  }
}

function renderHud() {
  const playerPassive = FAMILY_PASSIVES[state.player.family];
  const cpuPassive = FAMILY_PASSIVES[state.cpu.family];
  els.playerSummary.dataset.family = state.player.family;
  els.cpuSummary.dataset.family = state.cpu.family;
  els.playerPassiveBox.dataset.family = state.player.family;
  els.cpuPassiveBox.dataset.family = state.cpu.family;
  els.playerCrest.src = familyCrest(state.player.family);
  els.cpuCrest.src = familyCrest(state.cpu.family);
  els.playerFamilyName.textContent = familyName(state.player.family);
  els.cpuFamilyName.textContent = familyName(state.cpu.family);
  els.playerGarden.textContent = state.player.garden;
  els.cpuGarden.textContent = state.cpu.garden;
  els.playerGardenBar.style.width = `${Math.max(0, Math.min(100, state.player.garden / STARTING_GARDEN * 100))}%`;
  els.cpuGardenBar.style.width = `${Math.max(0, Math.min(100, state.cpu.garden / STARTING_GARDEN * 100))}%`;
  els.playerFocus.textContent = `Focus ${state.player.focus}/${state.player.maxFocus}`;
  els.cpuFocus.textContent = `Focus ${state.cpu.focus}/${state.cpu.maxFocus}`;
  els.playerDeck.textContent = `Deck ${state.player.deck.length}`;
  els.cpuDeck.textContent = `Deck ${state.cpu.deck.length}`;
  els.roundLabel.textContent = `Round ${state.round}`;
  els.matchupLabel.textContent = `${familyName(state.player.family)} vs ${familyName(state.cpu.family)}`;
  els.turnBadge.textContent = state.turn === 'player' ? 'YOUR TURN' : 'RIVAL TURN';
  els.turnBadge.classList.toggle('cpu', state.turn === 'cpu');
  els.playerPassive.textContent = playerPassive.name;
  els.playerPassiveText.textContent = playerPassive.text;
  els.cpuPassive.textContent = cpuPassive.name;
  els.cpuPassiveText.textContent = cpuPassive.text;
  els.endTurnButton.disabled = state.turn !== 'player' || cpuRunning || Boolean(state.winner);
  document.body.dataset.battleTurn = cpuRunning || state.turn === 'cpu' ? 'cpu' : 'player';
  els.arena.dataset.selecting = selectedHandIndex === null ? 'false' : 'true';
}

function renderLog() {
  els.battleLog.innerHTML = state.log.map((entry) => `<li><b>R${entry.round}</b><span>${entry.text}</span></li>`).join('');
}

function render() {
  if (!state) return;
  renderHud();
  renderBoard();
  renderHand();
  renderLog();
  if (state.winner) showResult();
}

function tryPlaySelected(lane) {
  if (selectedHandIndex === null) return;
  const result = playCard(state, 'player', selectedHandIndex, lane);
  if (!result.ok) {
    showToast(result.reason);
    sound('tap');
    return;
  }
  selectedHandIndex = null;
  sound(result.evolving ? 'evolve' : 'play');
  render();
}

function pulseLane(side, lane) {
  const target = document.querySelector(`#${side === 'cpu' ? 'cpuLanes' : 'playerLanes'} .lane[data-lane="${lane}"]`);
  if (!target) return;
  target.classList.remove('hit');
  requestAnimationFrame(() => target.classList.add('hit'));
  setTimeout(() => target.classList.remove('hit'), 320);
}

function playerAttack(lane) {
  if (state.turn !== 'player' || cpuRunning || state.winner) return;
  const result = attack(state, 'player', lane);
  if (!result.ok) {
    showToast(result.reason);
    return;
  }
  sound('hit');
  pulseLane('cpu', lane);
  render();
}

async function runCpuTurn(token) {
  if (state.winner || token !== matchToken) return;
  cpuRunning = true;
  selectedHandIndex = null;
  render();
  await sleep(420);
  if (token !== matchToken) return;

  let safety = 0;
  while (!state.winner && state.turn === 'cpu' && safety < 16 && token === matchToken) {
    safety += 1;
    const action = chooseCpuAction(state);
    if (action.type === 'play') {
      const result = playCard(state, 'cpu', action.cardIndex, action.lane);
      if (!result.ok) break;
      sound(result.evolving ? 'evolve' : 'play');
      render();
      await sleep(500);
      if (token !== matchToken) return;
      continue;
    }
    if (action.type === 'attack') {
      const result = attack(state, 'cpu', action.lane);
      if (!result.ok) break;
      sound('hit');
      pulseLane('player', action.lane);
      render();
      await sleep(500);
      if (token !== matchToken) return;
      continue;
    }
    break;
  }

  if (token !== matchToken) return;
  if (!state.winner && state.turn === 'cpu') endTurn(state, 'cpu');
  cpuRunning = false;
  render();
}

async function handleEndTurn() {
  if (!state || state.turn !== 'player' || cpuRunning || state.winner) return;
  sound('tap');
  endTurn(state, 'player');
  render();
  await runCpuTurn(matchToken);
}

function showResult() {
  if (resultRecorded || !els.resultOverlay.hidden) return;
  resultRecorded = true;
  const token = matchToken;
  const win = state.winner === 'player';
  const draw = state.winner === 'draw';
  const record = readRecord();
  if (win) record.wins += 1;
  else if (draw) record.draws += 1;
  else record.losses += 1;
  writeRecord(record);
  els.resultOverlay.dataset.outcome = win ? 'win' : draw ? 'draw' : 'loss';
  els.resultCrest.src = familyCrest(win ? state.player.family : draw ? state.player.family : state.cpu.family);
  els.resultTitle.textContent = win ? 'SHOWDOWN WON' : draw ? 'DEAD EVEN' : 'RIVAL TAKES IT';
  els.resultText.textContent = `${state.reason}. ${familyName(state.player.family)} finished with ${state.player.garden} Garden; ${familyName(state.cpu.family)} finished with ${state.cpu.garden}.`;
  els.resultStats.innerHTML = `<div><b>${state.round}</b><span>Rounds</span></div><div><b>${state.player.stats.evolutions}</b><span>Evolutions</span></div><div><b>${state.player.stats.attacks}</b><span>Attacks</span></div><div><b>${state.player.stats.damage}</b><span>Damage</span></div><div><b>${state.player.stats.cardsLost}</b><span>Cards Lost</span></div><div><b>${record.wins}-${record.losses}</b><span>Record</span></div>`;
  sound(win ? 'win' : 'lose');
  clearTimeout(resultRevealTimer);
  resultRevealTimer = setTimeout(() => {
    if (token !== matchToken) return;
    els.resultOverlay.hidden = false;
    resultRevealTimer = null;
  }, 350);
}

function resetToFamilyScreen() {
  matchToken += 1;
  clearTimeout(resultRevealTimer);
  resultRevealTimer = null;
  resultRecorded = false;
  clearRestartArm();
  state = null;
  currentPlayerFamily = null;
  currentCpuFamily = null;
  selectedHandIndex = null;
  cpuRunning = false;
  els.resultOverlay.hidden = true;
  els.battleScreen.hidden = true;
  els.familyScreen.hidden = false;
  delete document.body.dataset.battleTurn;
  renderRecord();
  scrollToTop();
}

function requestRestart() {
  if (!currentPlayerFamily) return;
  if (state?.winner) {
    startNewMatch(currentPlayerFamily, currentCpuFamily);
    return;
  }
  const now = Date.now();
  if (now > restartArmedUntil) {
    restartArmedUntil = now + 4000;
    els.restartButton.textContent = 'Confirm Restart';
    els.restartButton.setAttribute('aria-pressed', 'true');
    showToast('Tap Confirm Restart within 4 seconds to abandon this battle.');
    clearTimeout(restartResetTimer);
    restartResetTimer = setTimeout(clearRestartArm, 4100);
    return;
  }
  startNewMatch(currentPlayerFamily, currentCpuFamily);
}

els.endTurnButton.addEventListener('click', handleEndTurn);
els.cancelSelection.addEventListener('click', () => { selectedHandIndex = null; render(); });
els.restartButton.addEventListener('click', requestRestart);
els.rematchButton.addEventListener('click', () => { if (currentPlayerFamily) startNewMatch(currentPlayerFamily, currentCpuFamily); });
els.changeFamilyButton.addEventListener('click', resetToFamilyScreen);
els.rulesButton.addEventListener('click', () => {
  if (typeof els.rulesDialog.showModal === 'function') els.rulesDialog.showModal();
  else els.rulesDialog.setAttribute('open', '');
});
els.closeRules.addEventListener('click', () => {
  if (typeof els.rulesDialog.close === 'function') els.rulesDialog.close();
  else els.rulesDialog.removeAttribute('open');
});
els.rulesDialog.addEventListener('click', (event) => {
  if (event.target !== els.rulesDialog) return;
  if (typeof els.rulesDialog.close === 'function') els.rulesDialog.close();
  else els.rulesDialog.removeAttribute('open');
});
els.soundButton.addEventListener('click', () => {
  soundOn = !soundOn;
  els.soundButton.textContent = `Sound: ${soundOn ? 'On' : 'Off'}`;
  els.soundButton.setAttribute('aria-pressed', String(soundOn));
  if (soundOn) sound('tap');
});

async function loadLegacyData() {
  const [familiesResponse, effectsResponse, ...rosterResponses] = await Promise.all([
    fetch('./data/families.json', { cache: 'no-store', credentials: 'same-origin' }),
    fetch('./data/effect-profiles.json', { cache: 'no-store', credentials: 'same-origin' }),
    ...FAMILY_IDS.map((id) => fetch(`./data/roster/${id}.json`, { cache: 'no-store', credentials: 'same-origin' }))
  ]);
  if (!familiesResponse.ok || !effectsResponse.ok || rosterResponses.some((response) => !response.ok)) throw new Error('Game data failed to load.');
  const loadedFamilies = await familiesResponse.json();
  const loadedEffects = await effectsResponse.json();
  const rosterGroups = await Promise.all(rosterResponses.map((response) => response.json()));
  return { families: loadedFamilies, effects: loadedEffects, cards: rosterGroups.flat(), source: 'backup roster' };
}

async function loadGameData() {
  try {
    const response = await fetch('./data/browser-bundle.json', { cache: 'no-store', credentials: 'same-origin' });
    if (!response.ok) throw new Error(`bundle HTTP ${response.status}`);
    const bundle = await response.json();
    if (bundle.schemaVersion !== 2 || bundle.cardCount !== 96 || bundle.familyCount !== 8 || bundle.cards?.length !== 96 || bundle.families?.length !== 8 || bundle.effects?.activeInBrowserRules !== true || bundle.effects?.profiles?.length !== 24) {
      throw new Error('canonical browser bundle is incomplete');
    }
    return { families: bundle.families, effects: bundle.effects, cards: bundle.cards, source: 'ready' };
  } catch (error) {
    console.warn('Strain Showdown primary roster bundle unavailable; using backup roster data.', error);
    return loadLegacyData();
  }
}

async function boot() {
  try {
    const loaded = await loadGameData();
    families = loaded.families;
    cards = loaded.cards;
    effectCatalog = loaded.effects;
    const ids = new Set(families.map((family) => family.id));
    if (cards.length !== 96 || families.length !== 8 || FAMILY_IDS.some((id) => !ids.has(id))) throw new Error('Canonical roster is incomplete.');
    for (const familyId of FAMILY_IDS) {
      if (cards.filter((card) => card.family === familyId).length !== 12) throw new Error(`Canonical ${familyId} roster is incomplete.`);
    }
    renderRecord();
    renderFamilyChoices();
    if (els.runtimeStatus) els.runtimeStatus.textContent = '96 cards · 24 active abilities · Ready';
  } catch (error) {
    if (els.runtimeStatus) els.runtimeStatus.textContent = 'Roster unavailable';
    els.familyGrid.innerHTML = `<div class="intro-panel"><h2>Game data could not load.</h2><p>${error.message}</p></div>`;
    console.error(error);
  }
}

boot();
