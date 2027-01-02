/* Weedopolis browser interface. */
window.addEventListener('DOMContentLoaded', function () {
  'use strict';

  const DATA = window.WEEDOPOLIS_EDITION;
  const ASSETS = window.WEEDOPOLIS_ASSETS || { bySpaceIndex: {} };
  const Game = window.WeedopolisGame;

  const board = document.getElementById('board');
  const setup = document.getElementById('setupPanel');
  const names = document.getElementById('playerNameGrid');
  const turn = document.getElementById('turnPanel');
  const players = document.getElementById('playersPanel');
  const manage = document.getElementById('managePanel');
  const log = document.getElementById('logPanel');
  const loadButton = document.getElementById('loadGameBtn');
  const newGameButton = document.getElementById('newGameTopBtn');
  const startButton = document.getElementById('startGameBtn');
  const currentBalance = document.getElementById('currentBalance');
  const mobileRollButton = document.getElementById('mobileRollBtn');
  const propertyArtSlot = document.getElementById('propertyArtSlot');
  const propertyAssetChip = document.getElementById('propertyAssetChip');

  let selectedSpaceIndex = null;
  let previousMovement = null;
  let previousPositions = new Map();
  let movementCleanup = null;
  let computerTimer = null;
  let soloMode;
  let opponentCount;
  let difficultySelect;
  let previousRoll = null;

  function makeElement(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined && text !== null) element.textContent = String(text);
    return element;
  }

  function makeButton(label, onClick, options) {
    const config = options || {};
    const button = makeElement('button', config.className || '', label);
    button.type = 'button';
    button.disabled = Boolean(config.disabled);
    if (config.title) button.title = config.title;
    button.addEventListener('click', onClick);
    return button;
  }

  function formatMoney(value) {
    return Number(value || 0).toLocaleString() + ' BB';
  }

  function boardPosition(spaceNumber) {
    if (spaceNumber === 1) return { row: 11, column: 11 };
    if (spaceNumber >= 2 && spaceNumber <= 10) return { row: 11, column: 12 - spaceNumber };
    if (spaceNumber === 11) return { row: 11, column: 1 };
    if (spaceNumber >= 12 && spaceNumber <= 20) return { row: 22 - spaceNumber, column: 1 };
    if (spaceNumber === 21) return { row: 1, column: 1 };
    if (spaceNumber >= 22 && spaceNumber <= 30) return { row: 1, column: spaceNumber - 20 };
    if (spaceNumber === 31) return { row: 1, column: 11 };
    return { row: spaceNumber - 30, column: 11 };
  }

  function isOwnable(space) {
    return Boolean(space && ['property', 'category', 'utility'].includes(space.type));
  }

  function buildPlayerInputs() {
    names.textContent = '';
    const modeLabel = makeElement('label', 'player-name-field');
    modeLabel.appendChild(makeElement('span', '', 'Game mode'));
    soloMode = document.createElement('select');
    for (const [value, label] of [['local','Local pass-and-play'],['solo','Solo vs computer']]) {
      const option = makeElement('option', '', label);
      option.value = value;
      soloMode.appendChild(option);
    }
    modeLabel.appendChild(soloMode);
    names.appendChild(modeLabel);
    const countLabel = makeElement('label','player-name-field');
    countLabel.appendChild(makeElement('span','','Computer opponents'));
    opponentCount = document.createElement('select');
    for (let n=1;n<=7;n++) {
      const option = makeElement('option','',String(n));
      option.value = String(n);
      opponentCount.appendChild(option);
    }
    countLabel.appendChild(opponentCount);
    countLabel.hidden = true;
    names.appendChild(countLabel);
    const difficultyLabel = makeElement('label','player-name-field');
    difficultyLabel.appendChild(makeElement('span','','Computer strategy'));
    difficultySelect = document.createElement('select');
    for (const [value,label] of [['relaxed','Relaxed — conservative spending'],['standard','Standard — balanced strategy'],['expert','Expert — aggressive investment']]) {
      const option = makeElement('option','',label);
      option.value = value;
      difficultySelect.appendChild(option);
    }
    difficultySelect.value = 'standard';
    difficultyLabel.appendChild(difficultySelect);
    difficultyLabel.hidden = true;
    names.appendChild(difficultyLabel);
    for (let i = 1; i <= 8; i += 1) {
      const label = makeElement('label', 'player-name-field');
      const caption = makeElement('span', '', 'Player ' + i + (i <= 2 ? ' (required)' : ' (optional)'));
      const input = document.createElement('input');
      input.type = 'text';
      input.maxLength = 24;
      input.autocomplete = 'off';
      input.placeholder = 'Player ' + i;
      input.setAttribute('aria-label', 'Player ' + i + ' name');
      if (i <= 2) input.value = 'Player ' + i;
      label.append(caption, input);
      names.appendChild(label);
    }
    soloMode.addEventListener('change', () => {
      const solo = soloMode.value === 'solo';
      countLabel.hidden = !solo;
      difficultyLabel.hidden = !solo;
      Array.from(names.querySelectorAll('input')).forEach((input, index) => {
        input.disabled = solo && index > 0;
        input.closest('label').hidden = solo && index > 0;
      });
    });
  }

  function selectSpace(spaceIndex, state) {
    selectedSpaceIndex = Number(spaceIndex);
    movementCleanup?.();
    // Keep the selected board element mounted so keyboard focus survives inspection.
    board.querySelectorAll('.tile').forEach(tile=>{
      const selected=Number(tile.dataset.spaceIndex)===selectedSpaceIndex;
      tile.classList.toggle('selected-space',selected);
      if(tile.getAttribute('role')==='button') tile.setAttribute('aria-pressed',String(selected));
    });
    renderManage(state);
    if (state?.players[state.turn]?.computer) manage.querySelectorAll('button,input,select').forEach(control=>{control.disabled=true;});
  }

  function renderBoard(state) {
    board.textContent = '';

    const center = makeElement('section', 'board-center');
    center.setAttribute('aria-label', 'Weedopolis game status');
    center.appendChild(makeElement('p', 'eyebrow', 'DTF Genetics'));
    center.appendChild(makeElement('h2', '', 'Weedopolis'));
    center.appendChild(makeElement('p', '', 'Strain City Edition'));

    const dice = makeElement('div', 'dice-display');
    dice.setAttribute('aria-label', 'Current dice');
    const diceValues = state && state.dice ? state.dice : [0, 0];
    diceValues.forEach(function (value) {
      const die = makeElement('span','die',value || '–');
      if (value >= 1 && value <= 6) {
        die.dataset.face = String(value);
        die.setAttribute('aria-label',String(value));
        die.setAttribute('role','img');
      }
      dice.appendChild(die);
    });
    center.appendChild(dice);

    if (state) {
      const current = state.players[state.turn];
      center.appendChild(makeElement('p', '', current.name + ' · ' + formatMoney(current.money)));
      center.appendChild(makeElement('p', '', 'Phase: ' + state.phase.replace(/\b\w/g, function (letter) { return letter.toUpperCase(); })));
    } else {
      center.appendChild(makeElement('p', '', 'Enter at least two players to begin.'));
    }
    board.appendChild(center);

    const spaces = state ? state.spaces : DATA.spaces;
    spaces.forEach(function (space) {
      const position = boardPosition(space.spaceNumber);
      const tile = makeElement('article', 'tile ' + space.side + ' ' + space.type);
      tile.style.gridRow = String(position.row);
      tile.style.gridColumn = String(position.column);
      tile.style.setProperty('--space-color', space.color || DATA.colors.none);
      tile.dataset.spaceIndex = String(space.index);
      tile.title = space.notes || space.name;

      if (isOwnable(space)) {
        tile.tabIndex = 0;
        tile.setAttribute('role', 'button');
        tile.setAttribute('aria-pressed', String(space.index === selectedSpaceIndex));
        tile.setAttribute('aria-label', 'View ' + space.name + ' property details');
        tile.addEventListener('click', function () { selectSpace(space.index, state); });
        tile.addEventListener('keydown', function (event) {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            selectSpace(space.index, state);
          }
        });
      }

      if (space.index === selectedSpaceIndex) tile.classList.add('selected-space');

      if (state) {
        const current = state.players[state.turn];
        if (current && current.position === space.index) tile.classList.add('current-space');
        if (space.owner !== null) tile.classList.add('owned');
        if (space.mortgaged) tile.classList.add('mortgaged');
      }

      tile.appendChild(makeElement('span', 'tile-number', space.spaceNumber));
      tile.appendChild(makeElement('strong', 'tile-name', space.name));

      if (space.price) tile.appendChild(makeElement('span', 'tile-price', formatMoney(space.price)));

      if (state && space.owner !== null) {
        const owner = state.players[space.owner];
        tile.appendChild(makeElement('span', 'owner-badge', owner ? owner.name : 'Owned'));
      }

      if (state && space.upgrades > 0) {
        const upgradeText = space.upgrades === 5
          ? '◆ Dispensary'
          : '△ ' + space.upgrades + ' Grow Tent' + (space.upgrades === 1 ? '' : 's');
        tile.appendChild(makeElement('span', 'upgrade-badge', upgradeText));
      }

      const tokenRow = makeElement('div', 'token-row');
      if (state) {
        state.players
          .filter(function (player) { return !player.bankrupt && player.position === space.index; })
          .forEach(function (player) {
            const token = makeElement('span', 'player-token', player.token);
            token.dataset.playerId = String(player.id);
            token.title = player.name;
            token.setAttribute('aria-label', player.name + ' token');
            tokenRow.appendChild(token);
          });
      }
      tile.appendChild(tokenRow);
      board.appendChild(tile);
    });
  }

  function renderPlayers(state) {
    players.textContent = '';
    if (!state) {
      players.appendChild(makeElement('p', 'empty-state', 'No game is running.'));
      return;
    }

    const list = makeElement('ul', 'player-list');
    state.players.forEach(function (player, index) {
      const item = makeElement('li', 'player-card' + (index === state.turn ? ' current' : ''));
      const header = makeElement('header');
      const name = makeElement('strong', '', player.token + ' ' + player.name);
      header.appendChild(name);
      if (index === state.turn && state.phase !== 'finished') {
        header.appendChild(makeElement('span', 'status-badge', 'Current'));
      } else if (player.bankrupt) {
        header.appendChild(makeElement('span', 'status-badge', 'Bankrupt'));
      }
      item.appendChild(header);
      const owned = state.spaces.filter(space=>space.owner===player.id);
      const mortgaged = owned.filter(space=>space.mortgaged).length;
      const tents = owned.reduce((sum,space)=>sum+(space.upgrades===5?0:space.upgrades||0),0);
      const dispensaries = owned.filter(space=>space.upgrades===5).length;
      const groups = [...new Set(owned.filter(space=>space.type==='property').map(space=>space.colorGroup))].filter(group=>Game.ownsFullGroup(player.id,group));
      item.appendChild(makeElement('p','portfolio-location',(player.computer?'Computer · ':'Human · ')+state.spaces[player.position].name));
      const stats = makeElement('dl','portfolio-stats');
      for(const [label,value] of [['Cash',formatMoney(player.money)],['Owned spaces',owned.length],['Complete groups',groups.length],['Mortgaged',mortgaged],['Grow Tents',tents],['Dispensaries',dispensaries]]) {
        stats.append(makeElement('dt','',label),makeElement('dd','',String(value)));
      }
      item.appendChild(stats);
      if(owned.length){
        const portfolio=makeElement('details','portfolio-holdings');
        portfolio.appendChild(makeElement('summary','','View holdings ('+owned.length+')'));
        const holdings=makeElement('ul','portfolio-holding-list');
        for(const space of owned){
          const entry=makeElement('li');
          const button=makeButton(space.name,()=>selectSpace(space.index,state),{className:'portfolio-deed-link'});
          button.style.setProperty('--holding-color',space.color);
          entry.append(button,makeElement('span','',space.mortgaged?'Mortgaged':space.upgrades===5?'Dispensary':space.upgrades?space.upgrades+' tents':'Owned'));
          holdings.appendChild(entry);
        }
        portfolio.appendChild(holdings);
        item.appendChild(portfolio);
      }
      if (player.inJail) item.appendChild(makeElement('p', '', 'In Trim Jail · turn ' + player.jailTurns));
      list.appendChild(item);
    });
    players.appendChild(list);
  }

  function renderAuction(state, container) {
    const pending = state.pending;
    const space = pending && state.spaces[pending.spaceIndex];
    if (!space) return;

    container.appendChild(makeElement('p', 'pending-card', 'Auction: ' + space.name + ' · listed at ' + formatMoney(space.price)));
    const grid = makeElement('div', 'auction-grid');

    state.players.filter(function (player) { return !player.bankrupt; }).forEach(function (player) {
      const label = makeElement('label', 'auction-field');
      label.appendChild(makeElement('span', '', player.token + ' ' + player.name + ' (max ' + formatMoney(player.money) + ')'));
      if (player.computer) {
        label.appendChild(makeElement('span', '', 'Computer bid calculated automatically'));
        grid.appendChild(label);
        return;
      }
      const input = document.createElement('input');
      input.type = 'number';
      input.min = '0';
      input.max = String(Math.max(0, player.money));
      input.step = '1';
      input.value = '0';
      input.dataset.playerId = String(player.id);
      input.setAttribute('aria-label', player.name + ' auction bid');
      label.appendChild(input);
      grid.appendChild(label);
    });

    container.appendChild(grid);
    container.appendChild(makeButton('Resolve Auction', function () {
      const bids = Object.fromEntries(state.players.filter(p => p.computer && !p.bankrupt).map(p => [p.id, Game.computerBid(p, space)]));
      grid.querySelectorAll('input').forEach(function (input) {
        bids[input.dataset.playerId] = Math.max(0, Number(input.value || 0));
      });
      Game.auctionCurrent(bids);
    }, { className: 'primary' }));
  }

  function turnGuidance(state, player) {
    if (state.phase === 'finished') return 'The session is complete. Start a new game to play again.';
    if (state.humanTrade) return 'Review the proposed exchange. Declining leaves ownership and balances unchanged.';
    if (state.phase === 'auction') return 'Enter your bid in Bud Bucks, or leave it at zero to pass. Computer bids are calculated automatically.';
    if (player.computer) return 'The computer is playing its turn automatically. Review the board and wait for your turn.';
    if (state.phase === 'roll') return player.inJail ? 'Roll for doubles or use an available release option.' : 'Roll the dice to move. Inspect any ownership space to compare its price and rent.';
    if (state.phase === 'action' && state.pending?.type === 'buy') return 'Buy this space at its listed price or send it to auction. Keep cash available for rent.';
    if (state.phase === 'end' && Game.grantDoublesRoll?.(player)) return 'You rolled doubles. Review the board, then roll again.';
    if (state.phase === 'end') return 'Review your properties, negotiate trades or develop complete color groups, then end your turn.';
    return 'Review the current landing and available actions.';
  }

  function renderTurn(state) {
    turn.textContent = '';
    if (!state) {
      turn.appendChild(makeElement('p', 'empty-state', 'Start a new game or load a saved game.'));
      return;
    }

    const player = state.players[state.turn];
    const space = state.spaces[player.position];
    const summary = makeElement('p', 'turn-summary', player.token + ' ' + player.name + ' is on ' + space.name + ' with ' + formatMoney(player.money) + '.');
    summary.setAttribute('aria-live', 'polite');
    turn.appendChild(summary);
    const guidance = makeElement('details','turn-guidance');
    guidance.open = true;
    guidance.append(makeElement('summary','','What to do next'),makeElement('p','',turnGuidance(state,player)));
    turn.appendChild(guidance);

    if (state.lastDiceTotal) {
      turn.appendChild(makeElement('p', '', 'Last roll: ' + state.dice[0] + ' + ' + state.dice[1] + ' = ' + state.lastDiceTotal + (state.doubles ? ' (doubles)' : '')));
    }

    const revealedCards = Array.isArray(state.turnCards) && state.turnCards.length ? state.turnCards : state.pending?.card ? [state.pending.card] : [];
    for (const drawnCard of revealedCards) {
      const deckCard = makeElement('article', 'pending-card deck-card');
      const deckSlug = String(drawnCard.deck || 'card').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      deckCard.dataset.deck = deckSlug;
      deckCard.dataset.cardNumber = String(drawnCard.approvedNumber ?? drawnCard.id);
      deckCard.appendChild(makeElement('span','deck-reveal-label','Card drawn this turn'));
      deckCard.setAttribute('aria-label', drawnCard.deck + ' card: ' + drawnCard.text);

      const deckHeader = makeElement('header', 'deck-card-header');
      deckHeader.appendChild(makeElement('span', 'deck-card-kicker', drawnCard.deck));
      if (Number.isInteger(drawnCard.approvedNumber)) {
        deckHeader.appendChild(makeElement('span', 'deck-card-number', '#' + drawnCard.approvedNumber));
      }
      deckCard.appendChild(deckHeader);
      deckCard.appendChild(makeElement('p', 'deck-card-copy', drawnCard.text));
      if (drawnCard.webReady && drawnCard.webImage) {
        const image=new Image();
        image.alt=drawnCard.deck+' #'+drawnCard.approvedNumber+' artwork';
        image.className='deck-original-art';
        image.addEventListener('error',()=>image.remove(),{once:true});
        image.src=drawnCard.webImage;
        deckCard.appendChild(image);
      }
      turn.appendChild(deckCard);
    }

    const actions = makeElement('div', 'action-row');

    if (Game.onlineSpecial?.(turn)) { return; }
    if (state.humanTrade) {
      const offer = state.humanTrade;
      const target = state.players[offer.targetPlayerId];
      const give = [offer.offerSpaceIndex == null ? null : state.spaces[offer.offerSpaceIndex]?.name, offer.offerCash ? formatMoney(offer.offerCash) : null].filter(Boolean).join(' + ') || 'Nothing';
      const receive = [offer.requestSpaceIndex == null ? null : state.spaces[offer.requestSpaceIndex]?.name, offer.requestCash ? formatMoney(offer.requestCash) : null].filter(Boolean).join(' + ') || 'Nothing';
      turn.appendChild(makeElement('p','pending-card',player.name + ' offers ' + target.name + ': ' + give + ' in exchange for ' + receive + '.'));
      actions.appendChild(makeButton('Accept Offer', () => Game.respondHumanTrade(true), {className:'primary'}));
      actions.appendChild(makeButton('Decline Offer', () => Game.respondHumanTrade(false)));
    } else if (player.computer && state.phase !== 'auction' && state.phase !== 'finished') {
      turn.appendChild(makeElement('p', 'pending-card', player.name + ' is taking a turn…'));
    } else if (state.phase === 'roll') {
      actions.appendChild(makeButton('Roll Dice', function () { Game.rollDice(); }, { className: 'primary' }));
      if (player.inJail) {
        actions.appendChild(makeButton(player.jailFreeCards > 0 ? 'Use Trim Jail Card' : 'Pay 50 BB to Leave', function () { Game.payToLeaveJail(); }));
      }
    } else if (state.phase === 'action' && state.pending && state.pending.type === 'buy') {
      const buySpace = state.spaces[state.pending.spaceIndex];
      turn.appendChild(makeElement('p', 'pending-card', buySpace.name + ' is available for ' + formatMoney(buySpace.price) + '.'));
      actions.appendChild(makeButton('Buy ' + buySpace.name, function () { Game.buyCurrent(); }, {
        className: 'primary',
        disabled: player.money < buySpace.price,
        title: player.money < buySpace.price ? 'Not enough Bud Bucks' : ''
      }));
      actions.appendChild(makeButton('Send to Auction', function () { Game.declineCurrent(); }));
    } else if (state.phase === 'auction') {
      renderAuction(state, turn);
    } else if (state.phase === 'end') {
      actions.appendChild(makeButton(Game.grantDoublesRoll?.(player) ? 'Roll Again' : 'End Turn', function () { Game.nextTurn(); }, { className: 'primary' }));
    } else if (state.phase === 'finished') {
      const winner = Game.activePlayers()[0];
      turn.appendChild(makeElement('p', 'pending-card', (winner ? winner.name : 'No player') + ' wins Weedopolis.'));
    }

    turn.appendChild(actions);
  }

  function renderPropertyArt(space) {
    propertyArtSlot.textContent = '';
    propertyArtSlot.style.removeProperty('background-image');
    propertyArtSlot.dataset.assetId = '';
    propertyArtSlot.removeAttribute('role');
    propertyArtSlot.removeAttribute('aria-label');
    propertyArtSlot.dataset.artStatus = 'runtime-deed';
    if (!space || !isOwnable(space)) {
      propertyAssetChip.textContent = 'Property details';
      propertyArtSlot.appendChild(makeElement('span', '', 'Select an ownership space'));
      return;
    }
    const asset = ASSETS.bySpaceIndex?.[space.index];
    propertyArtSlot.dataset.assetId = asset?.id || '';
    propertyAssetChip.textContent = space.type === 'property' ? 'Property deed' : 'Ownership card';
    const deed = makeElement('article','runtime-deed');
    deed.style.setProperty('--deed-color',space.color);
    const header = makeElement('header','deed-header');
    header.append(makeElement('small','','Weedopolis · '+(space.type==='category'?'Premium Line':space.type==='utility'?'Utility':'Property')),makeElement('strong','',space.name));
    deed.appendChild(header);
    const rows = [['Purchase',formatMoney(space.price)],['Mortgage',formatMoney(space.mortgageValue)],['Redeem',formatMoney(Math.ceil(space.mortgageValue*1.1))]];
    if (space.type==='property') {
      rows.push(['Base rent',formatMoney(space.rent[0])],['Complete group',formatMoney(space.rent[0]*2)]);
      for(let n=1;n<=4;n++) rows.push([n+' Grow Tent'+(n===1?'':'s'),formatMoney(space.rent[n])]);
      rows.push(['Dispensary',formatMoney(space.rent[5])],['Each upgrade',formatMoney(space.upgradeCost)]);
    } else if (space.type==='category') {
      DATA.categoryRent.forEach((rent,i)=>rows.push([(i+1)+' Premium Line'+(i?'s':''),formatMoney(rent)]));
    } else {
      rows.push(['One utility',DATA.utilityMultipliers.one+' × roll basis'],['Both utilities',DATA.utilityMultipliers.both+' × roll basis'],['Roll basis','Greater of dice total or 7']);
    }
    const details=makeElement('dl','deed-details');
    for(const [label,value] of rows) details.append(makeElement('dt','',label),makeElement('dd','',value));
    deed.append(details,makeElement('p','deed-status',space.mortgaged?'Mortgaged · no rent':space.owner===null?'Available to purchase':'Owned by '+(Game.state?.players[space.owner]?.name || 'player')));
    propertyArtSlot.appendChild(deed);
    if (!asset?.webReady) return;
    const image=new Image();
    image.alt=asset.name+' original ownership card';
    image.loading='lazy';
    image.decoding='async';
    image.addEventListener('load',()=>{if(image.parentNode===propertyArtSlot) propertyArtSlot.dataset.artStatus='verified-web-export-loaded';});
    image.addEventListener('error',()=>image.remove());
    image.src=asset.webImage;
    propertyArtSlot.appendChild(image);
  }

  function renderManage(state) {
    manage.textContent = '';
    if (!state) {
      renderPropertyArt(null);
      manage.appendChild(makeElement('p', 'empty-state', 'Property management appears after a game starts.'));
      return;
    }

    const player = state.players[state.turn];
    const currentSpace = state.spaces[player.position];
    const focusSpace = selectedSpaceIndex !== null ? state.spaces[selectedSpaceIndex] : currentSpace;
    renderPropertyArt(focusSpace);

    if (isOwnable(focusSpace)) {
      const focusCard = makeElement('div', 'selected-property-summary');
      const focusHeader = makeElement('header');
      focusHeader.appendChild(makeElement('strong', '', focusSpace.name));
      focusHeader.appendChild(makeElement('span', 'status-badge', focusSpace.owner === null ? 'Unowned' : (focusSpace.owner === player.id ? 'Yours' : 'Owned')));
      focusCard.appendChild(focusHeader);
      focusCard.appendChild(makeElement('p', '', 'Purchase ' + formatMoney(focusSpace.price) + ' · Mortgage ' + formatMoney(focusSpace.mortgageValue)));
      manage.appendChild(focusCard);
    }

    if (Game.onlineActive?.() && !Game.onlineCanAct()) return;
    const owned = state.spaces.filter(function (space) { return space.owner === player.id; });
    if (owned.length === 0) {
      manage.appendChild(makeElement('p', 'empty-state', player.name + ' does not own any spaces yet.'));
      return;
    }

    const list = makeElement('ul', 'property-list');
    owned.forEach(function (space) {
      const item = makeElement('li', 'property-card' + (space.index === selectedSpaceIndex ? ' selected' : ''));
      const header = makeElement('header');
      const select = makeButton(space.name, function () { selectSpace(space.index, state); }, { className: 'property-select-button' });
      header.appendChild(select);
      header.appendChild(makeElement('span', 'status-badge', space.mortgaged ? 'Mortgaged' : (space.upgrades === 5 ? 'Dispensary' : space.upgrades + ' tents')));
      item.appendChild(header);
      item.appendChild(makeElement('p', '', 'Mortgage ' + formatMoney(space.mortgageValue) + ' · Upgrade ' + formatMoney(space.upgradeCost)));

      const actions = makeElement('div', 'manage-actions');
      if (space.type === 'property') {
        actions.appendChild(makeButton('Add Upgrade', function () { Game.upgrade(space.index); }, {
          disabled: !Game.canUpgrade(space.index),
          title: 'Requires a complete color group, even building, and sufficient Bud Bucks.'
        }));
      }
      if (space.mortgaged) {
        actions.appendChild(makeButton('Unmortgage', function () { Game.unmortgage(space.index); }));
      } else {
        actions.appendChild(makeButton('Mortgage', function () { Game.mortgage(space.index); }, { disabled: space.upgrades > 0 }));
      }
      item.appendChild(actions);
      list.appendChild(item);
    });
    manage.appendChild(list);
  }

  function renderLog(state) {
    log.textContent = '';
    if (!state || !state.log.length) {
      log.appendChild(makeElement('li', 'empty-state', 'Game events will appear here.'));
      return;
    }
    state.log.slice(0, 30).forEach(function (message) { log.appendChild(makeElement('li', '', message)); });
  }

  function syncTopControls(state) {
    const player = state && state.players ? state.players[state.turn] : null;
    currentBalance.textContent = Number(player ? player.money : DATA.startMoney).toLocaleString();
    const canRoll = Boolean((!Game.onlineActive?.() || Game.onlineCanAct()) && state && state.phase === 'roll' && player && !player.bankrupt && !player.computer);
    mobileRollButton.disabled = !canRoll;
    mobileRollButton.setAttribute('aria-disabled', String(!canRoll));
  }

  // Animate only a newly observed, authoritative route. Never replay a saved
  // movement or infer intermediate spaces from the final destination.
  function animateMovement(state) {
    const movement = state?.lastMovement;
    const oldPosition = movement ? previousPositions.get(movement.playerId) : undefined;
    const player = state?.players.find(p => p.id === movement?.playerId);
    const fresh = movement && movement !== previousMovement && oldPosition === movement.from;
    previousMovement = movement;
    previousPositions = new Map((state?.players ?? []).map(p => [p.id, p.position]));
    movementCleanup?.();
    if (!fresh || !player || player.bankrupt || player.position !== movement.to ||
        !Array.isArray(movement.path) || !movement.path.length ||
        movement.path.length > state.spaces.length ||
        movement.path.at(-1) !== movement.to ||
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    const tiles = new Map(Array.from(board.querySelectorAll('[data-space-index]'), tile => [Number(tile.dataset.spaceIndex), tile]));
    const target = Array.from(board.querySelectorAll('[data-player-id]')).find(token => token.dataset.playerId === String(player.id));
    if (!target || typeof target.animate !== 'function') return;
    const route = [movement.from, ...movement.path].map(index => tiles.get(index));
    if (route.some(tile => !tile)) return;
    // The board tiles clip their children; a fixed visual proxy can cross
    // tile boundaries without altering the actual token or board geometry.
    const end = route.at(-1).getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    if (!targetRect.width || !targetRect.height) return;
    const proxy = target.cloneNode(true);
    proxy.removeAttribute('data-player-id');
    proxy.setAttribute('aria-hidden', 'true');
    Object.assign(proxy.style, {
      position: 'fixed', left: targetRect.left + 'px', top: targetRect.top + 'px',
      width: targetRect.width + 'px', height: targetRect.height + 'px',
      margin: '0', zIndex: '1000', pointerEvents: 'none'
    });
    const points = route.map(tile => {
      const rect = tile.getBoundingClientRect();
      return { transform: 'translate(' + (rect.left + rect.width / 2 - end.left - end.width / 2) + 'px,' +
        (rect.top + rect.height / 2 - end.top - end.height / 2) + 'px)' };
    });
    document.body.appendChild(proxy);
    const priorVisibility = target.style.visibility;
    target.style.visibility = 'hidden';
    let animation;
    const cleanup = () => {
      if (movementCleanup !== cleanup) return;
      movementCleanup = null;
      animation?.cancel();
      proxy.remove();
      target.style.visibility = priorVisibility;
      window.removeEventListener('resize', cleanup);
      window.removeEventListener('scroll', cleanup, true);
    };
    movementCleanup = cleanup;
    try {
      animation = proxy.animate(points, {
        duration: Math.min(1800, Math.max(180, movement.path.length * 125)),
        easing: 'linear'
      });
      animation.onfinish = cleanup;
      animation.oncancel = cleanup;
      window.addEventListener('resize', cleanup);
      window.addEventListener('scroll', cleanup, true);
    } catch {
      cleanup();
    }
  }

  function scheduleComputer(state) {
    clearTimeout(computerTimer);
    computerTimer = null;
    const current = state?.players[state.turn];
    if (!current?.computer || state.humanTrade || state.phase === 'finished' || state.phase === 'auction') return;
    const delay = movementCleanup ? 1900 : 500;
    computerTimer = setTimeout(() => {
      if (Game.state !== state || !Game.currentPlayer()?.computer || state.phase === 'auction') return;
      if (Game.cityPresentationBusy?.()) { scheduleComputer(state); return; }
      if (state.humanTrade || Game.queueHumanTrade?.()) return;
      Game.stepComputer();
    }, delay);
  }

  function render(state) {
    setup.classList.toggle('hidden', Boolean(state));
    if (state && state.pending && Number.isInteger(state.pending.spaceIndex)) selectedSpaceIndex = state.pending.spaceIndex;
    renderBoard(state);
    const roll = state?.rollSequence;
    if (state?.lastDiceTotal && roll !== previousRoll && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      board.querySelectorAll('.die').forEach(die=>die.classList.add('die-settle'));
    }
    previousRoll = roll;
    renderTurn(state);
    renderPlayers(state);
    renderManage(state);
    renderLog(state);
    syncTopControls(state);
    animateMovement(state);
    scheduleComputer(state);
    if (state?.players[state.turn]?.computer) {
      manage.querySelectorAll('button, input, select').forEach(control => { control.disabled = true; });
    }
  }

  buildPlayerInputs();
  Game.onChange(render);
  render(Game.state);

  startButton.addEventListener('click', function () {
    const playerNames = Array.from(names.querySelectorAll('input')).map(function (input) { return input.value; });
    selectedSpaceIndex = null;
    if (soloMode.value === 'solo') {
      const count = Math.max(1,Math.min(7,Number(opponentCount.value)||1));
      const computerSeats = Array.from({length:count},(_,i)=>i+1);
      const characterStyles=[Number(document.querySelector('#characterChoices select')?.value??0),...computerSeats.map(i=>i)];
      Game.newGame([playerNames[0].trim() || 'Player 1', ...computerSeats.map(i=>'Computer '+i)], {computerSeats,difficulty:difficultySelect.value,characterStyles});
    }
    else Game.newGame(playerNames,{characterStyles:playerNames.map((name,i)=>({name,style:Number(document.querySelectorAll('#characterChoices select')[i]?.value??i)})).filter(p=>p.name.trim()).map(p=>p.style)});
  });

  loadButton.addEventListener('click', function () {
    const loaded = Game.load();
    if (!loaded) {
      turn.textContent = '';
      turn.appendChild(makeElement('p', 'pending-card', 'No valid saved game was found in this browser.'));
    }
  });

  mobileRollButton.addEventListener('click', function () {
    if (mobileRollButton.dataset.mobileAction === 'roll' && Game.state?.phase === 'roll' && !Game.currentPlayer()?.computer && (!Game.onlineActive?.() || Game.onlineCanAct())) Game.rollDice();
  });

  newGameButton.addEventListener('click', function () {
    const shouldReset = !Game.state || window.confirm('Start a new game? The current local save will be cleared.');
    if (!shouldReset) return;
    Game.clearSave();
    window.location.reload();
  });
});
