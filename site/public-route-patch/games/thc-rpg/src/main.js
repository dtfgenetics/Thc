import { browserStorage } from './game/BrowserStorage.js';
import { Game } from './game/Game.js';
import {
    ASSET_PATHS,
    LOCATION_ICONS,
    SLOT_ICONS,
    characterAssetPath,
    createIcon,
    ensureIconSprite,
    environmentAssetPath,
    iconMarkup,
    plantAssetPath,
    strainAccent
} from './ui-assets.js';

const SAVE_KEY = 'thc-rpg-save';
const UPDATE_INTERVAL_MS = 3000;

let gameData = null;
let game = null;
let particles = null;
let updateTimer = null;
let lastFocusedElement = null;

const $ = id => document.getElementById(id);
const refs = {
    app: $('app'), loading: $('loading'), loadBar: $('loadBar'), loadText: $('loadText'), loadError: $('loadError'),
    startModal: $('startModal'), nameInput: $('nameInput'), startBtn: $('startBtn'), loadBtn: $('loadBtn'),
    dialogModal: $('dialogModal'), dialogTitle: $('dialogTitle'), dialogText: $('dialogText'), dialogChoices: $('dialogChoices'), dialogClose: $('dialogClose'),
    inventoryModal: $('inventoryModal'), inventoryList: $('inventoryList'), inventoryClose: $('inventoryClose'), journalModal: $('journalModal'),
    playerName: $('playerName'), playerLevel: $('playerLevel'), playerXp: $('playerXp'), xpBar: $('xpBar'), playerMoney: $('playerMoney'),
    plantStatus: $('plantStatus'), plantHealth: $('plantHealth'), btnInteract: $('btnInteract'), btnPlant: $('btnPlant'), btnWater: $('btnWater'), btnHarvest: $('btnHarvest'),
    btnInventory: $('btnInventory'), btnSave: $('btnSave'), sceneContent: $('sceneContent'), particleCanvas: $('particleCanvas')
};

const Audio = {
    ctx: null,
    enabled: true,
    init() {
        if (this.ctx || !this.enabled) return;
        try {
            const Context = window.AudioContext || window.webkitAudioContext;
            if (!Context) throw new Error('Web Audio unavailable');
            this.ctx = new Context();
        } catch {
            this.enabled = false;
        }
    },
    play(type = 'click') {
        this.init();
        if (!this.enabled || !this.ctx) return;
        try {
            void this.ctx.resume();
            const sounds = {
                click: { freq: 560, dur: 0.07, vol: 0.07 },
                plant: { freq: 420, dur: 0.18, vol: 0.09 },
                water: { freq: 310, dur: 0.14, vol: 0.06 },
                harvest: { freq: 760, dur: 0.28, vol: 0.09 },
                levelup: { freq: 540, dur: 0.36, vol: 0.11 },
                purchase: { freq: 690, dur: 0.16, vol: 0.09 }
            };
            const s = sounds[type] || sounds.click;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.frequency.value = s.freq;
            gain.gain.setValueAtTime(s.vol, this.ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + s.dur);
            osc.start(this.ctx.currentTime);
            osc.stop(this.ctx.currentTime + s.dur);
        } catch {
            // Audio is non-critical.
        }
    }
};

class Particles {
    constructor(canvas) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.parts = [];
        this.raf = null;
        this.ambientTimer = null;
        this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        this.resize = this.resize.bind(this);
        this.loop = this.loop.bind(this);
        window.addEventListener('resize', this.resize, { passive: true });
        this.resize();
    }

    resize() {
        const rect = this.canvas.parentElement?.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        this.w = Math.max(1, rect?.width || window.innerWidth);
        this.h = Math.max(1, rect?.height || window.innerHeight);
        this.canvas.width = Math.floor(this.w * dpr);
        this.canvas.height = Math.floor(this.h * dpr);
        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    emit(x, y, count, opts = {}) {
        if (this.reducedMotion) return;
        for (let i = 0; i < count; i += 1) {
            const angle = Math.random() * Math.PI * 2;
            const speed = (opts.speed ?? 1.8) + Math.random() * 1.8;
            this.parts.push({
                x: x ?? this.w / 2,
                y: y ?? this.h / 2,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed - (opts.upward ? 1.2 : 0),
                life: 1,
                decay: 0.008 + Math.random() * 0.014,
                size: (opts.size ?? 3.5) + Math.random() * 3.5,
                color: opts.color || `hsl(${85 + Math.random() * 45}, 55%, 56%)`,
                gravity: opts.gravity ?? 0.015
            });
        }
    }

    update() {
        for (let i = this.parts.length - 1; i >= 0; i -= 1) {
            const p = this.parts[i];
            p.x += p.vx;
            p.y += p.vy;
            p.vy += p.gravity;
            p.life -= p.decay;
            if (p.life <= 0) this.parts.splice(i, 1);
        }
    }

    render() {
        this.ctx.clearRect(0, 0, this.w, this.h);
        for (const p of this.parts) {
            this.ctx.globalAlpha = p.life * 0.45;
            this.ctx.fillStyle = p.color;
            this.ctx.shadowColor = p.color;
            this.ctx.shadowBlur = 12;
            this.ctx.beginPath();
            this.ctx.arc(p.x, p.y, p.size * p.life * 0.65, 0, Math.PI * 2);
            this.ctx.fill();
        }
        this.ctx.globalAlpha = 1;
        this.ctx.shadowBlur = 0;
    }

    loop() {
        this.update();
        this.render();
        this.raf = requestAnimationFrame(this.loop);
    }

    start() {
        if (this.reducedMotion || this.raf) return;
        this.raf = requestAnimationFrame(this.loop);
        this.ambientTimer = window.setInterval(() => {
            if (document.hidden || this.parts.length >= 28 || Math.random() <= 0.72) return;
            this.emit(Math.random() * this.w, this.h * 0.88, 1, {
                upward: true,
                size: 2,
                speed: 0.4,
                color: 'rgba(213, 177, 90, 0.35)'
            });
        }, 900);
    }
}

function setLoading(percent, text) {
    refs.loadBar.style.width = `${Math.max(0, Math.min(100, percent))}%`;
    refs.loadText.textContent = text;
}

function showFatalError(message) {
    refs.loadText.textContent = 'THC RPG could not start.';
    refs.loadError.style.display = 'block';
    refs.loadError.textContent = message;
}

async function loadGameData() {
    const url = new URL('./data/game-data.json', import.meta.url);
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) throw new Error(`Game data failed to load (${response.status}).`);
    const data = await response.json();
    if (!data?.genetics || !data?.locations || !data?.quests) throw new Error('Game data is missing required sections.');
    return data;
}

function ensureParticles() {
    if (!particles && refs.particleCanvas) {
        particles = new Particles(refs.particleCanvas);
        particles.start();
    }
    return particles;
}

function startUpdateLoop() {
    if (updateTimer) clearInterval(updateTimer);
    updateTimer = setInterval(() => {
        if (!game || !game.plant || document.hidden) return;
        game.update(Date.now());
        updateUI();
    }, UPDATE_INTERVAL_MS);
}

function syncProductionShell() {
    const header = document.querySelector('.dtf-global-header');
    const height = header ? Math.ceil(header.getBoundingClientRect().height) : 0;
    document.documentElement.style.setProperty('--thc-shell-header', `${height}px`);
    document.body.style.setProperty('--thc-shell-header', `${height}px`);
}

function startNewGame() {
    const name = refs.nameInput.value.trim() || 'Green Thumb';
    browserStorage.removeItem(SAVE_KEY);
    game = new Game(name, gameData);
    refs.startModal.style.display = 'none';
    ensureParticles();
    startUpdateLoop();
    updateUI();
    Audio.play('click');
    showDialog('Welcome, Grower', `Welcome to THC RPG, ${name}!\n\nOld Man Jenkins has a task for you. Visit the Mentor Shop to get started.`, [
        { label: 'Go to Main Street', icon: 'travel', action: () => travelTo('main_street') }
    ], { portrait: characterAssetPath('old_man_jenkins') });
}

function loadGame() {
    const raw = browserStorage.getItem(SAVE_KEY);
    if (!raw) {
        showDialog('No Save Found', 'No saved game was found in this browser.');
        return;
    }
    try {
        const data = JSON.parse(raw);
        game = new Game(data.player?.name || 'Green Thumb', gameData);
        game.load(data);
        refs.startModal.style.display = 'none';
        ensureParticles();
        startUpdateLoop();
        updateUI();
        Audio.play('click');
        showDialog('Save Loaded', 'Your saved progress loaded successfully.');
    } catch (error) {
        console.error('Failed to load save:', error);
        showDialog('Save Error', 'The save data is invalid or from an unsupported version. Your existing save was not overwritten.');
    }
}

function saveGame() {
    if (!game) return;
    try {
        browserStorage.setItem(SAVE_KEY, JSON.stringify(game.save()));
        Audio.play('click');
        showDialog('Progress Saved', 'Game saved successfully in this browser.');
    } catch (error) {
        console.error('Failed to save:', error);
        showDialog('Save Error', 'The browser could not save the game. Progress remains in this tab only; allow site storage before leaving or reloading.');
    }
}

function travelTo(locationId) {
    if (!game) return false;
    if (!game.moveTo(locationId)) {
        showDialog('Cannot Travel There', 'That location is not connected to your current position.');
        return false;
    }
    Audio.play('click');
    updateUI();
    if (refs.sceneContent) refs.sceneContent.scrollTop = 0;
    return true;
}

function formatTrait(trait) {
    return String(trait || '').replaceAll('_', ' ').replace(/\b\w/g, letter => letter.toUpperCase());
}

function formatStage(stage) {
    return String(stage || '').replaceAll('_', ' ').replace(/\b\w/g, letter => letter.toUpperCase());
}

function phenotypeSeedLabel(seed) {
    return `#${Number(seed || 0).toString(16).padStart(8, '0').toUpperCase()}`;
}

function questObjectiveText(state) {
    return state.objectives
        .map(objective => `${objective.completed ? '[Done]' : '[Todo]'} ${objective.description}${objective.required > 1 ? ` (${objective.current}/${objective.required})` : ''}`)
        .join('\n');
}

function questRewardText(questId) {
    const quest = gameData.quests?.[questId];
    if (!quest) return '';
    const rewards = quest.rewards || {};
    const parts = [];
    if (rewards.xp) parts.push(`+${rewards.xp} XP`);
    if (rewards.money) parts.push(`+$${rewards.money}`);
    for (const [category, entries] of Object.entries(rewards.items || {})) {
        for (const [id, count] of Object.entries(entries || {})) {
            const data = gameData.genetics[id] || gameData.items[id];
            const label = data?.name || formatTrait(id);
            parts.push(`${count} ${label}${count === 1 ? '' : category === 'seed' ? ' seeds' : ''}`);
        }
    }
    return parts.join(', ');
}

function talkToJenkins() {
    if (!game) return;
    const portrait = characterAssetPath('old_man_jenkins');
    if (game.location !== 'mentor_shop') {
        showDialog('Old Man Jenkins', 'Jenkins is at the Mentor Shop. Travel there to speak with him.', null, { portrait });
        return;
    }

    Audio.play('click');
    const npc = gameData.npcs.old_man_jenkins;
    const active = game.getActiveQuestStates();

    if (active.length) {
        const ready = active.filter(state => state.objectives.every(objective => objective.completed));
        if (ready.length) {
            const completed = game.completeReadyQuests();
            if (completed.length) {
                Audio.play('levelup');
                updateUI();
                const summary = completed.map(id => `${gameData.quests[id].title}: ${questRewardText(id)}`).join('\n');
                showDialog(npc.name, `Good work. That chapter is complete.\n\n${summary}`, null, { portrait });
                return;
            }
        }

        const state = active[0];
        const intro = state.id === 'first_seed'
            ? (game.plant ? npc.dialog.after_plant.join('\n\n') : 'You have the seed. Head to your grow room and plant it.')
            : npc.dialog.dial_it_in.join('\n\n');
        showDialog(state.title, `${intro}\n\n${questObjectiveText(state)}`, null, { portrait });
        return;
    }

    const available = game.getAvailableQuests();
    if (!available.length) {
        showDialog(npc.name, npc.dialog.all_complete.join('\n\n'), null, { portrait });
        return;
    }

    const quest = available[0];
    if (!game.startQuest(quest.id)) {
        showDialog(npc.name, 'I do not have another task for you yet.', null, { portrait });
        return;
    }

    if (quest.id === 'first_seed') {
        game.inventory.add('seed', 'blue_mango', 1);
        showDialog(npc.name, npc.dialog.first_meeting.join('\n\n'), [
            { label: 'Accept the Blue Mango seed', icon: 'plant', action: () => updateUI() }
        ], { portrait });
    } else {
        showDialog(quest.title, `${npc.dialog.dial_it_in.join('\n\n')}\n\n${questObjectiveText(game.getQuestProgress(quest.id))}`, null, { portrait });
    }
    updateUI();
}

function roomSummary() {
    const environment = game.getEnvironmentStatus();
    const room = game.environment;
    return `Room score: ${Math.round(environment.score)}% (${formatTrait(environment.status)})\nTemperature: ${room.temperature.toFixed(0)}°F\nHumidity: ${room.humidity.toFixed(0)}%\nVPD: ${environment.vpd.toFixed(2)} kPa\nLight: ${room.light.toFixed(0)}%\npH: ${room.ph.toFixed(1)}\nEC: ${room.ec.toFixed(1)}`;
}

function interact() {
    if (!game) return;
    Audio.play('click');
    if (game.location === 'grow_room') {
        if (!game.plant) {
            showDialog('Empty Grow Space', `Your grow space is empty. Plant a seed to get started.\n\n${roomSummary()}\n\nThese are THC RPG simulation values.`);
            return;
        }
        const p = game.plant;
        const traits = p.dominantTraits.length ? p.dominantTraits.map(formatTrait).join(', ') : 'None expressed';
        showDialog(p.name, `Stage: ${formatStage(p.stage)}\nHealth: ${Math.round(p.health)}%\nMoisture: ${Math.round(p.hydration)}%\nStress: ${Math.round(p.stress)}%\nDevelopment: ${Math.round(p.development)}%\n\nPhenotype ${phenotypeSeedLabel(p.phenotype.seed)}\nVigor: ${Math.round(p.vigor)}%\nYield potential: ${Math.round(p.yieldPotential)}%\nQuality potential: ${Math.round(p.qualityPotential)}%\nResilience: ${Math.round(p.resilience)}%\nFlowering expression: ${p.floweringDays} game days\nDominant traits: ${traits}\n\n${roomSummary()}\n\nRoom values are game simulation controls, not real-world instructions.`);
    } else if (game.location === 'mentor_shop') talkToJenkins();
    else showDialog('Main Street', 'Choose a connected district card below to continue your journey.');
}

function getPlantableSeed() {
    const seeds = game?.inventory.getAll('seed') || {};
    const activeStates = game?.getActiveQuestStates?.() || [];
    const requested = activeStates
        .flatMap(state => state.objectives)
        .find(objective => objective.type === 'plant_seed' && !objective.completed && objective.target)?.target;
    if (requested && (seeds[requested] || 0) > 0) return requested;
    if ((seeds.blue_mango || 0) > 0) return 'blue_mango';
    return Object.keys(seeds).find(id => gameData.genetics[id]) || null;
}

function plantSeed() {
    if (!game) return;
    if (game.location !== 'grow_room') {
        showDialog('Grow Room Required', 'Travel to your grow room before planting.');
        return;
    }
    if (game.plant) {
        showDialog('Already Growing', 'You already have a plant in this grow space.');
        return;
    }
    const geneticsId = getPlantableSeed();
    if (!geneticsId) {
        showDialog('No Seeds', 'You do not have a plantable seed. Talk to Old Man Jenkins at the Mentor Shop.');
        return;
    }
    if (!game.plantSeed(geneticsId)) {
        showDialog('Planting Failed', 'The seed could not be planted.');
        return;
    }
    const genetics = gameData.genetics[geneticsId];
    Audio.play('plant');
    ensureParticles()?.emit(undefined, undefined, 18, { color: 'hsl(92, 58%, 55%)', size: 4 });
    showDialog('Seed Planted', `${genetics.name} has been planted. This individual received phenotype ${phenotypeSeedLabel(game.plant.phenotype.seed)}. Keep the simulation room stable and watch stress as it develops.`, [
        { label: 'Water now', icon: 'water', action: waterPlant }
    ]);
    updateUI();
}

function waterPlant() {
    if (!game) return;
    if (game.location !== 'grow_room') {
        showDialog('Grow Room Required', 'Travel to your grow room before watering.');
        return;
    }
    if (!game.plant) {
        showDialog('No Plant', 'Plant a seed first.');
        return;
    }
    if (game.plant.stage === 'harvest_ready') {
        showDialog('Ready to Harvest', 'This plant is finished growing and ready to harvest.');
        return;
    }
    game.plant.water(10);
    Audio.play('water');
    const hydration = Math.round(game.plant.hydration);
    const message = hydration > 92 ? 'The medium is very wet. More water can increase stress.' : hydration >= 45 ? 'Moisture is in a healthy game range.' : 'The plant is still dry and may need attention.';
    showDialog('Watering Complete', `Moisture: ${hydration}%\n\n${message}`);
    updateUI();
}

function harvestPlant() {
    if (!game) return;
    if (game.location !== 'grow_room') {
        showDialog('Grow Room Required', 'Travel to your grow room before harvesting.');
        return;
    }
    if (!game.plant) {
        showDialog('No Plant', 'There is nothing to harvest.');
        return;
    }
    if (game.plant.stage !== 'harvest_ready') {
        showDialog('Not Ready Yet', `Your plant is currently in the ${formatStage(game.plant.stage)} stage.`);
        return;
    }
    const result = game.harvest();
    if (!result) return;
    const completed = game.completeReadyQuests();
    Audio.play('harvest');
    ensureParticles()?.emit(undefined, undefined, 26, { color: 'hsl(43, 82%, 65%)', size: 5 });
    if (completed.length) Audio.play('levelup');
    const rewardText = completed.length
        ? `\n\n${completed.map(id => `Quest complete — ${gameData.quests[id].title}: ${questRewardText(id)}`).join('\n')}`
        : '';
    showDialog('Harvest Complete', `Yield: ${result.yield}g\nQuality: ${result.quality}%\nHarvest XP: +${result.xp}\nHarvest value: +$${result.money}${rewardText}`);
    updateUI();
}

function locationNameText(id) {
    return gameData.locations[id]?.name || formatTrait(id);
}

function inventoryItemIcon(category, id) {
    if (category === 'seed') return 'plant';
    if (category === 'harvest') return 'jar';
    if (id === 'nutrients') return 'flask';
    if (id === 'small_pot') return 'room';
    return 'inventory';
}

function renderInventory() {
    refs.inventoryList.replaceChildren();
    const sections = ['seed', 'harvest', 'item'];
    let itemCount = 0;
    for (const category of sections) {
        for (const [id, count] of Object.entries(game.inventory.getAll(category))) {
            itemCount += 1;
            const row = document.createElement('div');
            row.className = 'inv-item';
            const name = document.createElement('span');
            name.className = 'name';
            name.append(createIcon(inventoryItemIcon(category, id), 'ui-icon'));
            const data = gameData.genetics[id] || gameData.items[id] || gameData.genetics[id.replace('_harvest', '')];
            const label = document.createElement('span');
            label.textContent = data?.name || formatTrait(id);
            name.append(label);
            const amount = document.createElement('span');
            amount.className = 'count';
            amount.textContent = category === 'harvest' ? `${count}g` : `×${count}`;
            row.append(name, amount);
            refs.inventoryList.append(row);
        }
    }
    if (itemCount === 0) {
        const empty = document.createElement('div');
        empty.className = 'inv-empty';
        empty.textContent = 'Your bag is empty. Visit Old Man Jenkins to receive your first seed.';
        refs.inventoryList.append(empty);
    }
    const money = document.createElement('div');
    money.className = 'inv-item inventory-money';
    const moneyName = document.createElement('span');
    moneyName.className = 'name';
    moneyName.append(createIcon('money', 'ui-icon'));
    const moneyText = document.createElement('span');
    moneyText.textContent = 'Money';
    moneyName.append(moneyText);
    const amount = document.createElement('span');
    amount.className = 'count';
    amount.textContent = `$${game.player.money}`;
    money.append(moneyName, amount);
    refs.inventoryList.append(money);
}

function openInventory() {
    if (!game) return;
    Audio.play('click');
    renderInventory();
    lastFocusedElement = document.activeElement;
    refs.inventoryModal.style.display = 'flex';
    const box = refs.inventoryModal.querySelector('.modal-box');
    if (box) box.scrollTop = 0;
    refs.inventoryClose.focus({ preventScroll: true });
}

function closeInventory() {
    refs.inventoryModal.style.display = 'none';
    lastFocusedElement?.focus?.();
}

function closeDialog() {
    refs.dialogModal.style.display = 'none';
    refs.dialogChoices.replaceChildren();
    const oldPortrait = refs.dialogModal.querySelector('.dialog-header-row');
    if (oldPortrait) {
        oldPortrait.replaceWith(refs.dialogTitle);
    }
    lastFocusedElement?.focus?.();
}

function showDialog(title, text, choices = null, options = {}) {
    lastFocusedElement = document.activeElement;
    const existingRow = refs.dialogModal.querySelector('.dialog-header-row');
    if (existingRow) {
        existingRow.replaceWith(refs.dialogTitle);
    }
    refs.dialogTitle.textContent = title;
    if (options.portrait) {
        const row = document.createElement('div');
        row.className = 'dialog-header-row';
        const img = document.createElement('img');
        img.className = 'dialog-portrait';
        img.src = options.portrait;
        img.width = 60;
        img.height = 60;
        img.alt = '';
        refs.dialogTitle.before(row);
        row.append(img, refs.dialogTitle);
    }
    refs.dialogText.textContent = text;
    refs.dialogChoices.replaceChildren();
    if (choices?.length) {
        for (const choice of choices) {
            const button = document.createElement('button');
            button.type = 'button';
            if (choice.icon) button.append(createIcon(choice.icon, 'ui-icon'));
            const span = document.createElement('span');
            span.textContent = choice.label;
            button.append(span);
            button.addEventListener('click', () => {
                if (!choice.keepOpen) closeDialog();
                choice.action?.();
            });
            refs.dialogChoices.append(button);
        }
        refs.dialogClose.style.display = 'block';
    } else refs.dialogClose.style.display = 'block';
    refs.dialogModal.style.display = 'flex';
    const box = refs.dialogModal.querySelector('.modal-box');
    if (box) box.scrollTop = 0;
    requestAnimationFrame(() => (refs.dialogChoices.querySelector('button') || refs.dialogClose)?.focus({ preventScroll: true }));
}

function equipmentPrecisionLabel(definition) {
    const entries = Object.entries(definition?.controlSteps || {});
    if (!entries.length) return 'No room controls';
    const names = { temperature: 'Temp', humidity: 'Humidity', light: 'Light', ph: 'pH', ec: 'EC' };
    return entries.map(([field, step]) => `${names[field] || field} ±${step}`).join(' • ');
}

function purchaseEquipment(id) {
    if (!game || game.location !== 'mentor_shop') return;
    const item = gameData.equipment?.[id];
    if (!item) return;
    if (!game.purchaseEquipment(id)) {
        const reason = game.equipment.has(id)
            ? 'You already own this upgrade.'
            : game.player.money < Number(item.price)
                ? `You need $${item.price}, but currently have $${game.player.money}.`
                : 'The upgrade could not be purchased.';
        showDialog('Upgrade Not Purchased', reason);
        return;
    }
    Audio.play('purchase');
    updateUI();
    showDialog('Upgrade Installed', `${item.name} is now equipped in the ${formatTrait(item.slot)} slot.\n\n${equipmentPrecisionLabel(item)}\n\nBalance: $${game.player.money}`);
}

function equipOwnedEquipment(id) {
    if (!game || game.location !== 'mentor_shop') return;
    const item = gameData.equipment?.[id];
    if (!item || !game.equipEquipment(id)) return;
    Audio.play('click');
    updateUI();
}

function makeCardHeader(iconName, titleText, subtitleText, rightHtml) {
    const header = document.createElement('div');
    header.className = 'environment-header';

    const wrap = document.createElement('div');
    wrap.className = 'environment-title-wrap';
    const badge = document.createElement('span');
    badge.className = 'environment-icon-badge';
    badge.append(createIcon(iconName, 'ui-icon'));
    const copy = document.createElement('div');
    copy.className = 'environment-title-copy';
    const title = document.createElement('strong');
    title.textContent = titleText;
    const sub = document.createElement('span');
    sub.textContent = subtitleText;
    copy.append(title, sub);
    wrap.append(badge, copy);

    const score = document.createElement('div');
    score.className = rightHtml.className;
    score.innerHTML = rightHtml.markup;

    header.append(wrap, score);
    return header;
}

function renderEquipmentShop() {
    const catalog = game.getEquipmentCatalog();
    if (!catalog.length) return;

    const shop = document.createElement('section');
    shop.className = 'environment-card';
    shop.append(makeCardHeader(
        'gear',
        'Equipment Counter',
        'Upgrade your game controls',
        { className: 'environment-score good', markup: `<strong>$${game.player.money}</strong><span>Balance</span>` }
    ));

    const note = document.createElement('div');
    note.className = 'vpd-readout';
    note.textContent = 'Upgrades improve control precision; they do not directly change genetics.';
    shop.append(note);

    const list = document.createElement('div');
    list.className = 'shop-grid';

    for (const item of catalog) {
        const row = document.createElement('div');
        row.className = `environment-row shop-row${item.equipped ? ' is-equipped' : ''}`;

        const main = document.createElement('div');
        main.className = 'shop-row-main';
        const slotIcon = document.createElement('span');
        slotIcon.className = 'shop-slot-icon';
        slotIcon.append(createIcon(SLOT_ICONS[item.slot] || 'gear', 'ui-icon'));

        const info = document.createElement('div');
        info.className = 'environment-label';
        const name = document.createElement('strong');
        name.textContent = `${item.equipped ? '✓ ' : ''}${item.name}`;
        name.style.color = item.equipped ? 'var(--dtf-green-soft)' : 'var(--dtf-ink)';
        const meta = document.createElement('span');
        meta.textContent = `${formatTrait(item.slot)} • ${equipmentPrecisionLabel(item)}`;
        info.append(name, meta);
        main.append(slotIcon, info);

        const action = document.createElement('button');
        action.type = 'button';
        action.className = 'shop-action-btn';
        if (item.equipped) {
            action.textContent = 'Equipped';
            action.disabled = true;
        } else if (item.owned) {
            action.textContent = 'Equip';
            action.dataset.equipEquipment = item.id;
        } else {
            action.classList.add('is-buy');
            action.textContent = `Buy $${item.price}`;
            action.dataset.buyEquipment = item.id;
            action.disabled = game.player.money < Number(item.price);
            if (action.disabled) action.title = `Need $${item.price}`;
        }
        row.append(main, action);
        list.append(row);
    }

    shop.append(list);
    const disclaimer = document.createElement('p');
    disclaimer.className = 'simulation-note';
    disclaimer.textContent = 'Equipment values are THC RPG progression mechanics, not real-world cultivation specifications.';
    shop.append(disclaimer);
    refs.sceneContent.append(shop);
}

function renderQuestTracker() {
    const active = game.getActiveQuestStates();
    if (!active.length) return;

    const state = active[0];
    const tracker = document.createElement('section');
    tracker.className = 'environment-card';
    const completedCount = state.objectives.filter(objective => objective.completed).length;
    tracker.append(makeCardHeader(
        'quest',
        state.title,
        'Active quest',
        {
            className: `environment-score ${completedCount === state.objectives.length ? 'good' : 'warning'}`,
            markup: `<strong>${completedCount}/${state.objectives.length}</strong><span>Objectives</span>`
        }
    ));

    const list = document.createElement('div');
    list.className = 'environment-grid';
    list.style.marginTop = '12px';
    for (const objective of state.objectives) {
        const row = document.createElement('div');
        row.className = 'environment-row';
        const label = document.createElement('div');
        label.className = `environment-label${objective.completed ? ' is-complete' : ''}`;
        const name = document.createElement('strong');
        name.append(createIcon(objective.completed ? 'check' : 'quest', 'ui-icon ui-icon-sm'));
        const text = document.createElement('span');
        text.textContent = objective.description;
        name.append(text);
        name.style.color = objective.completed ? 'var(--dtf-green-soft)' : 'var(--dtf-ink)';
        label.append(name);
        const progress = document.createElement('strong');
        progress.className = 'environment-value';
        progress.textContent = `${objective.current}/${objective.required}`;
        row.append(label, progress);
        list.append(row);
    }
    tracker.append(list);
    refs.sceneContent.append(tracker);
}

function renderSceneBanner(loc) {
    const banner = document.createElement('header');
    banner.className = 'scene-banner';
    const img = document.createElement('img');
    img.className = 'scene-banner-img';
    img.src = environmentAssetPath(game.location);
    img.alt = '';
    const scrim = document.createElement('div');
    scrim.className = 'scene-banner-scrim';
    const copy = document.createElement('div');
    copy.className = 'scene-banner-copy';
    const title = document.createElement('div');
    title.className = 'location-name';
    title.append(createIcon(LOCATION_ICONS[game.location] || 'travel', 'ui-icon'));
    const titleText = document.createElement('span');
    titleText.textContent = loc?.name || game.location;
    title.append(titleText);
    const description = document.createElement('div');
    description.className = 'location-desc';
    description.textContent = loc?.description || '';
    copy.append(title, description);
    banner.append(img, scrim, copy);
    refs.sceneContent.append(banner);
}

function renderMainStreetHub(exits) {
    const grid = document.createElement('div');
    grid.className = 'district-grid';
    for (const exitId of exits) {
        const dest = gameData.locations[exitId];
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'district-card';
        card.dataset.travel = exitId;

        const art = document.createElement('img');
        art.className = 'district-card-art';
        art.src = environmentAssetPath(exitId);
        art.alt = '';

        const body = document.createElement('div');
        body.className = 'district-card-body';
        const copy = document.createElement('div');
        const heading = document.createElement('strong');
        heading.append(createIcon(LOCATION_ICONS[exitId] || 'travel', 'ui-icon'));
        const label = document.createElement('span');
        label.textContent = dest?.name || formatTrait(exitId);
        heading.append(label);
        const desc = document.createElement('span');
        desc.textContent = dest?.description || 'Travel to this location';
        copy.append(heading, desc);

        const arrow = document.createElement('span');
        arrow.className = 'district-go';
        arrow.append(createIcon('arrow-right', 'ui-icon'));

        body.append(copy, arrow);
        card.append(art, body);
        grid.append(card);
    }
    refs.sceneContent.append(grid);
}

function renderScene() {
    if (!game) return;
    refs.sceneContent.replaceChildren();
    const loc = gameData.locations[game.location];
    renderSceneBanner(loc);
    renderQuestTracker();

    if (game.location === 'grow_room') {
        renderGrowRoom();
        renderTravelOptions(loc?.exits || []);
    } else if (game.location === 'mentor_shop') {
        const npc = gameData.npcs.old_man_jenkins;
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'npc-card';
        card.dataset.action = 'talk-jenkins';
        card.innerHTML = `
            <img class="npc-portrait" src="${characterAssetPath('old_man_jenkins')}" width="88" height="88" alt="Old Man Jenkins" />
            <div class="npc-copy">
                <span class="npc-name">${npc.name}</span>
                <span class="npc-title">${npc.title}</span>
                <span class="npc-hint-text">Check active objectives, claim rewards, or receive heirloom seeds.</span>
            </div>
            <span class="npc-cta">${iconMarkup('talk', 'ui-icon ui-icon-sm')}<span>Talk</span></span>`;
        refs.sceneContent.append(card);
        renderTravelOptions(loc?.exits || []);
        renderEquipmentShop();
    } else {
        renderMainStreetHub(loc?.exits || []);
    }
}

function makeProfileItem(label, value) {
    const item = document.createElement('div');
    item.className = 'profile-item';
    const key = document.createElement('span');
    key.className = 'profile-label';
    key.textContent = label;
    const result = document.createElement('strong');
    result.className = 'profile-value';
    result.textContent = value;
    item.append(key, result);
    return item;
}

function renderPhenotypeProfile(plant) {
    const profile = document.createElement('section');
    profile.className = 'phenotype-profile';
    const header = document.createElement('div');
    header.className = 'profile-heading';
    header.append(createIcon('dna', 'ui-icon ui-icon-sm'));
    const headingText = document.createElement('span');
    headingText.textContent = `Phenotype ${phenotypeSeedLabel(plant.phenotype.seed)}`;
    header.append(headingText);
    const grid = document.createElement('div');
    grid.className = 'profile-grid';
    grid.append(
        makeProfileItem('Vigor', `${Math.round(plant.vigor)}%`),
        makeProfileItem('Yield', `${Math.round(plant.yieldPotential)}%`),
        makeProfileItem('Quality', `${Math.round(plant.qualityPotential)}%`),
        makeProfileItem('Resilience', `${Math.round(plant.resilience)}%`),
        makeProfileItem('Flower', `${plant.floweringDays}d`)
    );
    profile.append(header, grid);

    const traitRow = document.createElement('div');
    traitRow.className = 'trait-row';
    for (const trait of plant.dominantTraits) {
        const chip = document.createElement('span');
        chip.className = 'trait-chip';
        chip.textContent = formatTrait(trait);
        traitRow.append(chip);
    }
    if (!plant.dominantTraits.length) {
        const chip = document.createElement('span');
        chip.className = 'trait-chip muted';
        chip.textContent = 'No dominant traits';
        traitRow.append(chip);
    }
    profile.append(traitRow);
    return profile;
}

function addEnvironmentControl(container, field, label, value, unit = '') {
    const step = game.getEnvironmentControlStep(field);
    const row = document.createElement('div');
    row.className = 'environment-row';
    const name = document.createElement('span');
    name.className = 'environment-label';
    name.textContent = `${label} · ±${step}`;
    const controls = document.createElement('div');
    controls.className = 'environment-controls';
    const decrease = document.createElement('button');
    decrease.type = 'button';
    decrease.className = 'env-step';
    decrease.dataset.envField = field;
    decrease.dataset.envDirection = '-1';
    decrease.setAttribute('aria-label', `Decrease ${label} by ${step}`);
    decrease.textContent = '−';
    const current = document.createElement('strong');
    current.className = 'environment-value';
    current.textContent = `${value}${unit}`;
    const increase = document.createElement('button');
    increase.type = 'button';
    increase.className = 'env-step';
    increase.dataset.envField = field;
    increase.dataset.envDirection = '1';
    increase.setAttribute('aria-label', `Increase ${label} by ${step}`);
    increase.textContent = '+';
    controls.append(decrease, current, increase);
    row.append(name, controls);
    container.append(row);
}

function createEnvironmentPanel() {
    const status = game.getEnvironmentStatus();
    const room = game.environment;
    const card = document.createElement('section');
    card.className = `environment-card status-${status.status}`;

    card.append(makeCardHeader(
        'climate',
        'Grow Room',
        'Climate & equipment controls',
        {
            className: `environment-score ${status.status}`,
            markup: `<strong>${Math.round(status.score)}%</strong><span>${formatTrait(status.status)}</span>`
        }
    ));

    const vpd = document.createElement('div');
    vpd.className = 'vpd-readout';
    const equipped = game.equipment.getEquippedDefinitions();
    const gearNames = Object.values(equipped).map(item => item.name).join(' • ');
    vpd.textContent = `VPD ${status.vpd.toFixed(2)} kPa • ${gearNames}`;

    const controls = document.createElement('div');
    controls.className = 'environment-grid';
    addEnvironmentControl(controls, 'temperature', 'Temperature', room.temperature.toFixed(0), '°F');
    addEnvironmentControl(controls, 'humidity', 'Humidity', room.humidity.toFixed(0), '%');
    addEnvironmentControl(controls, 'light', 'Light', room.light.toFixed(0), '%');
    addEnvironmentControl(controls, 'ph', 'pH', room.ph.toFixed(1));
    addEnvironmentControl(controls, 'ec', 'EC', room.ec.toFixed(1));

    const note = document.createElement('p');
    note.className = 'simulation-note';
    const stage = game.plant?.stage;
    const stageHint = stage === 'seed'
        ? 'Seed stage scores best with milder light and higher humidity. '
        : stage === 'seedling'
            ? 'Seedlings want moderate light and steady humidity. '
            : stage === 'flowering'
                ? 'Flowering prefers brighter light and drier air. '
                : '';
    note.textContent = `${stageHint}Upgrade gear at the Mentor Shop for finer game controls. These are simulation values, not real-world cultivation instructions.`;

    card.append(vpd, controls, note);
    return card;
}

function renderGrowRoom() {
    const grid = document.createElement('div');
    grid.className = 'grow-room-grid';

    if (!game.plant) {
        const empty = document.createElement('div');
        empty.className = 'empty-space';
        empty.innerHTML = `
            <div class="plant-stage-frame">
                <img class="plant-art" src="${ASSET_PATHS.plants.empty}" width="140" height="140" alt="Empty smart pot ready for a seed" />
            </div>
            <div class="title">Empty Grow Space</div>
            <div class="subtitle">Use Plant below once you have a seed in your bag.</div>`;
        grid.append(empty, createEnvironmentPanel());
        refs.sceneContent.append(grid);
        return;
    }

    const p = game.plant;
    const accent = strainAccent(p.genetics.id);
    const isReady = p.stage === 'harvest_ready';
    const healthColor = p.health > 70 ? 'good' : p.health > 40 ? 'warning' : 'danger';
    const moistureColor = p.hydration >= 45 && p.hydration <= 90 ? 'good' : p.hydration >= 25 ? 'warning' : 'danger';
    const card = document.createElement('div');
    card.className = 'plant-card';
    card.style.setProperty('--strain-primary', accent.primary);
    card.style.setProperty('--strain-secondary', accent.secondary);
    card.innerHTML = `
        <div class="plant-stage-frame ${isReady ? 'harvest-ready' : ''}">
            <img class="plant-art" src="${plantAssetPath(p.stage)}" width="156" height="156" alt="" />
        </div>
        <div class="plant-header-line">
            <div class="plant-name"></div>
            <div class="plant-badge ${p.stage}">${isReady ? 'Ready to Harvest' : formatStage(p.stage)}</div>
        </div>
        <div class="plant-stats">
            <div class="plant-stat"><span class="plant-stat-label">${iconMarkup('health', 'ui-icon ui-icon-sm')}Health</span><span class="stat-value">${Math.round(p.health)}%</span><div class="stat-bar"><div class="stat-bar-fill ${healthColor}" style="width:${Math.round(p.health)}%"></div></div></div>
            <div class="plant-stat"><span class="plant-stat-label">${iconMarkup('vigor', 'ui-icon ui-icon-sm')}Vigor</span><span class="stat-value">${Math.round(p.vigor)}%</span><div class="stat-bar"><div class="stat-bar-fill good" style="width:${Math.round(p.vigor)}%"></div></div></div>
            <div class="plant-stat"><span class="plant-stat-label">${iconMarkup('water', 'ui-icon ui-icon-sm')}Moisture</span><span class="stat-value">${Math.round(p.hydration)}%</span><div class="stat-bar"><div class="stat-bar-fill ${moistureColor}" style="width:${Math.round(p.hydration)}%"></div></div></div>
            <div class="plant-stat"><span class="plant-stat-label">${iconMarkup('stress', 'ui-icon ui-icon-sm')}Stress</span><span class="stat-value">${Math.round(p.stress)}%</span><div class="stat-bar"><div class="stat-bar-fill ${p.stress < 25 ? 'good' : p.stress < 60 ? 'warning' : 'danger'}" style="width:${Math.round(p.stress)}%"></div></div></div>
            <div class="plant-stat"><span class="plant-stat-label">${iconMarkup('growth', 'ui-icon ui-icon-sm')}Growth</span><span class="stat-value">${Math.round(p.development)}% · harvest at 80%</span><div class="stat-bar"><div class="stat-bar-fill good" style="width:${Math.round(p.development)}%"></div></div></div>
            <div class="plant-stat"><span class="plant-stat-label">${iconMarkup('room', 'ui-icon ui-icon-sm')}Room</span><span class="stat-value">${Math.round(p.environmentScore)}%</span><div class="stat-bar"><div class="stat-bar-fill ${p.environmentScore >= 75 ? 'good' : p.environmentScore >= 45 ? 'warning' : 'danger'}" style="width:${Math.round(p.environmentScore)}%"></div></div></div>
        </div>`;
    card.querySelector('.plant-name').textContent = p.name;
    card.querySelector('.plant-art').alt = `${p.name} in ${formatStage(p.stage)} stage`;
    card.append(renderPhenotypeProfile(p));
    grid.append(card, createEnvironmentPanel());
    refs.sceneContent.append(grid);
}

function renderTravelOptions(exits) {
    if (!exits.length) return;
    const wrapper = document.createElement('div');
    wrapper.className = 'travel-list';
    for (const exit of exits) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'travel-button';
        button.dataset.travel = exit;
        button.append(createIcon(LOCATION_ICONS[exit] || 'travel', 'ui-icon'));
        const label = document.createElement('span');
        label.textContent = locationNameText(exit);
        button.append(label);
        wrapper.append(button);
    }
    refs.sceneContent.append(wrapper);
}

function updateUI() {
    if (!game) return;
    const p = game.player;
    refs.playerName.textContent = p.name;
    refs.playerLevel.textContent = String(p.level);
    refs.playerXp.textContent = `${Math.floor(p.xp)} / ${p.xpToNext}`;
    refs.xpBar.style.width = `${Math.min(100, (p.xp / p.xpToNext) * 100)}%`;
    refs.playerMoney.textContent = `$${p.money}`;
    if (game.plant) {
        refs.plantStatus.replaceChildren(createIcon(game.plant.stage === 'harvest_ready' ? 'harvest' : 'plant', 'ui-icon ui-icon-sm'));
        const statusText = document.createElement('span');
        statusText.textContent = game.plant.stage === 'harvest_ready' ? 'Ready' : formatStage(game.plant.stage);
        refs.plantStatus.append(statusText);
        refs.plantHealth.textContent = `${Math.round(game.plant.health)}%`;
        refs.plantHealth.style.color = game.plant.health > 70 ? '#96cf6e' : game.plant.health > 40 ? '#f0d887' : '#e46b5e';
    } else {
        refs.plantStatus.textContent = 'None';
        refs.plantHealth.textContent = '—';
        refs.plantHealth.style.color = '#8fa596';
    }
    const inGrowRoom = game.location === 'grow_room';
    refs.btnPlant.disabled = !inGrowRoom || Boolean(game.plant) || !getPlantableSeed();
    refs.btnWater.disabled = !inGrowRoom || !game.plant || game.plant.stage === 'harvest_ready';
    refs.btnHarvest.disabled = !inGrowRoom || game.plant?.stage !== 'harvest_ready';
    renderScene();
}

function adjustRoomControl(control) {
    if (!game || game.location !== 'grow_room') return;
    const field = control.dataset.envField;
    const direction = Number(control.dataset.envDirection);
    if (!field || ![-1, 1].includes(direction)) return;
    if (!game.nudgeEnvironment(field, direction)) return;
    Audio.play('click');
    updateUI();
}

function bindEvents() {
    refs.startBtn.addEventListener('click', startNewGame);
    refs.loadBtn.addEventListener('click', loadGame);
    refs.btnInteract.addEventListener('click', interact);
    refs.btnPlant.addEventListener('click', plantSeed);
    refs.btnWater.addEventListener('click', waterPlant);
    refs.btnHarvest.addEventListener('click', harvestPlant);
    refs.btnInventory.addEventListener('click', openInventory);
    refs.btnSave.addEventListener('click', saveGame);
    refs.dialogClose.addEventListener('click', closeDialog);
    refs.inventoryClose.addEventListener('click', closeInventory);
    refs.sceneContent.addEventListener('click', event => {
        const buyButton = event.target.closest('[data-buy-equipment]');
        if (buyButton) {
            purchaseEquipment(buyButton.dataset.buyEquipment);
            return;
        }
        const equipButton = event.target.closest('[data-equip-equipment]');
        if (equipButton) {
            equipOwnedEquipment(equipButton.dataset.equipEquipment);
            return;
        }
        const envControl = event.target.closest('[data-env-field]');
        if (envControl) {
            adjustRoomControl(envControl);
            return;
        }
        const travel = event.target.closest('[data-travel]');
        if (travel) travelTo(travel.dataset.travel);
        else if (event.target.closest('[data-action]')?.dataset.action === 'talk-jenkins') talkToJenkins();
    });
    refs.nameInput.addEventListener('keydown', event => { if (event.key === 'Enter') startNewGame(); });
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape') {
            if (refs.dialogModal.style.display === 'flex') closeDialog();
            else if (refs.inventoryModal.style.display === 'flex') closeInventory();
            return;
        }
        const gameplayOverlayOpen = [refs.dialogModal, refs.inventoryModal, refs.journalModal].some(modal => modal?.style.display === 'flex');
        if (!game || gameplayOverlayOpen || event.target instanceof HTMLInputElement || event.ctrlKey || event.metaKey || event.altKey) return;
        switch (event.key.toLowerCase()) {
            case 'e': interact(); break;
            case 'p': plantSeed(); break;
            case 'w': waterPlant(); break;
            case 'h': harvestPlant(); break;
            case 'i': openInventory(); break;
            case 's': saveGame(); break;
            default: break;
        }
    });
}

async function bootstrap() {
    bindEvents();
    syncProductionShell();
    window.addEventListener('resize', syncProductionShell, { passive: true });
    try {
        setLoading(15, 'Loading cultivation assets...');
        await ensureIconSprite();
        setLoading(45, 'Loading genetics & campaign data...');
        gameData = await loadGameData();
        setLoading(75, 'Preparing grow room...');
        refs.loadBtn.disabled = !browserStorage.getItem(SAVE_KEY);
        refs.app.style.display = 'flex';
        refs.startModal.style.display = 'flex';
        setLoading(100, 'Ready to grow');
        await new Promise(resolve => setTimeout(resolve, 120));
        refs.loading.style.display = 'none';
        syncProductionShell();
        refs.nameInput.focus({ preventScroll: true });
    } catch (error) {
        console.error(error);
        showFatalError(error instanceof Error ? error.message : 'Unknown startup error.');
    }
}

void bootstrap();
