/* Weedopolis local property-trading extension. */
(function () {
  'use strict';

  const Game = window.WeedopolisGame;
  if (!Game) return;

  function cashValue(value) {
    const amount = Number(value || 0);
    return Number.isInteger(amount) && amount >= 0 ? amount : null;
  }

  function groupHasUpgrades(space) {
    if (!space || space.type !== 'property' || !space.colorGroup) return false;
    return Game.state.spaces.some(function (candidate) {
      return candidate.type === 'property' &&
        candidate.colorGroup === space.colorGroup &&
        Number(candidate.upgrades || 0) > 0;
    });
  }

  Game.tradeEligibility = function (spaceIndex, ownerId) {
    if (!this.state) return { ok: false, reason: 'No game is running.' };
    const space = this.state.spaces[Number(spaceIndex)];
    if (!space || !this.isOwnable(space)) return { ok: false, reason: 'Choose an ownable space.' };
    if (space.owner !== Number(ownerId)) return { ok: false, reason: 'The selected player does not own that space.' };
    if (space.mortgaged) return { ok: false, reason: 'Mortgaged spaces must be unmortgaged before trading.' };
    if (Number(space.upgrades || 0) > 0) return { ok: false, reason: 'Sell all Grow Tents or the Dispensary before trading this space.' };
    if (groupHasUpgrades(space)) return { ok: false, reason: 'A color group with upgrades cannot be split by a trade.' };
    return { ok: true, space };
  };

  // A trade is useful when it completes a group; do not dismantle completed groups.
  function completesGroup(space, playerId) {
    if (space.type !== 'property') return false;
    const group = Game.state.spaces.filter(s => s.type === 'property' && s.colorGroup === space.colorGroup);
    return group.length > 1 && group.every(s => s.index === space.index || s.owner === playerId && !s.mortgaged);
  }

  Game.computerTradeOffer = function (humanTargets = false) {
    const player = this.currentPlayer();
    if (!player?.computer || player.bankrupt || this.state.phase !== 'end' || player.money < 0) return null;
    const reserve = this.computerProfile().tradeReserve;
    const own = this.state.spaces.filter(s => s.owner === player.id && this.tradeEligibility(s.index,player.id).ok && !completesGroup(s,player.id));
    for (const target of this.activePlayers()) {
      if (Boolean(target.computer) === humanTargets || target.id === player.id || target.money < 0) continue;
      const wants = this.state.spaces.filter(s => s.owner === target.id && this.tradeEligibility(s.index,target.id).ok && completesGroup(s,player.id) && !completesGroup(s,target.id));
      for (const requested of wants) {
        const offered = own.find(s => completesGroup(s,target.id) && s.colorGroup !== requested.colorGroup);
        if (offered) {
          const delta = requested.price - offered.price;
          if (player.money - Math.max(0,delta) >= reserve && target.money - Math.max(0,-delta) >= reserve) {
            return { targetPlayerId:target.id, offerSpaceIndex:offered.index, requestSpaceIndex:requested.index, offerCash:Math.max(0,delta), requestCash:Math.max(0,-delta) };
          }
        }
        const premium = Math.ceil(requested.price * 2.5);
        if (player.money - premium >= reserve) return { targetPlayerId:target.id, requestSpaceIndex:requested.index, offerCash:premium, requestCash:0 };
      }
    }
    return null;
  };

  Game.queueHumanTrade = function () {
    if (!this.state || this.state.humanTrade || this.state.humanTradeAttempted) return false;
    const offer = this.computerTradeOffer(true);
    if (!offer) return false;
    this.state.humanTradeAttempted = true;
    this.state.humanTrade = { ...offer, fromPlayerId: this.currentPlayer().id };
    this.emit();
    return true;
  };

  const humanConsent = Symbol('humanConsent');
  Game.respondHumanTrade = function (accept) {
    const offer = this.state?.humanTrade;
    if (!offer || this.state.phase !== 'end' || this.currentPlayer()?.id !== offer.fromPlayerId || !this.currentPlayer().computer) return { ok:false, reason:'No current computer offer.' };
    this.state.humanTrade = null;
    if (accept === true) {
      const result = this.trade(offer, humanConsent);
      if (!result.ok) this.emit();
      return result;
    }
    this.log(this.state.players[offer.targetPlayerId].name + ' declined the computer trade offer.');
    this.emit();
    return {ok:true, declined:true};
  };

  Game.trade = function (input, acceptedOffer) {
    if (!this.state) return { ok: false, reason: 'No game is running.' };
    if (!['roll', 'end'].includes(this.state.phase)) {
      return { ok: false, reason: 'Trades are available before rolling or after landing actions are resolved.' };
    }

    const from = this.currentPlayer();
    const targetId = Number(input && input.targetPlayerId);
    const target = this.state.players[targetId];
    if (!from || from.bankrupt) return { ok: false, reason: 'The current player cannot trade.' };
    if (!target || target.bankrupt || target.id === from.id) return { ok: false, reason: 'Choose another active player.' };

    if (from.computer && !target.computer && acceptedOffer !== humanConsent) return {ok:false,reason:'Human consent is required for this offer.'};

    const offerCash = cashValue(input && input.offerCash);
    const requestCash = cashValue(input && input.requestCash);
    if (offerCash === null || requestCash === null) return { ok: false, reason: 'Trade cash values must be whole Bud Bucks at or above zero.' };
    if (offerCash > from.money) return { ok: false, reason: from.name + ' cannot afford the offered Bud Bucks.' };
    if (requestCash > target.money) return { ok: false, reason: target.name + ' cannot afford the requested Bud Bucks.' };

    const offerIndex = input && input.offerSpaceIndex !== '' && input.offerSpaceIndex !== null && input.offerSpaceIndex !== undefined
      ? Number(input.offerSpaceIndex)
      : null;
    const requestIndex = input && input.requestSpaceIndex !== '' && input.requestSpaceIndex !== null && input.requestSpaceIndex !== undefined
      ? Number(input.requestSpaceIndex)
      : null;

    if (offerIndex === null && requestIndex === null) {
      return { ok: false, reason: 'A trade must move at least one property, category, or utility space.' };
    }
    if (offerIndex !== null && requestIndex !== null && offerIndex === requestIndex) {
      return { ok: false, reason: 'The same space cannot be on both sides of a trade.' };
    }

    let offeredSpace = null;
    let requestedSpace = null;
    if (offerIndex !== null) {
      const eligibility = this.tradeEligibility(offerIndex, from.id);
      if (!eligibility.ok) return eligibility;
      offeredSpace = eligibility.space;
    }
    if (requestIndex !== null) {
      const eligibility = this.tradeEligibility(requestIndex, target.id);
      if (!eligibility.ok) return eligibility;
      requestedSpace = eligibility.space;
    }

    // Human offers must be evaluated by the computer, not approved on its behalf.
    if (target.computer && !from.computer) {
      const reserve = this.computerProfile().tradeReserve;
      const incoming = offerCash + (offeredSpace ? offeredSpace.price * (completesGroup(offeredSpace,target.id) ? 2.5 : 1) : 0);
      const outgoing = requestCash + (requestedSpace ? requestedSpace.price * (completesGroup(requestedSpace,target.id) || completesGroup(requestedSpace,from.id) ? 2.5 : 1.25) : 0);
      if (target.money + offerCash - requestCash < reserve || incoming < outgoing || incoming <= 0) {
        return { ok:false, reason:target.name + ' declined this offer. Try a more valuable exchange or additional Bud Bucks.' };
      }
    }

    from.money -= offerCash;
    target.money += offerCash;
    target.money -= requestCash;
    from.money += requestCash;
    if (offeredSpace) offeredSpace.owner = target.id;
    if (requestedSpace) requestedSpace.owner = from.id;

    const fromPieces = [];
    const targetPieces = [];
    if (offeredSpace) fromPieces.push(offeredSpace.name);
    if (offerCash) fromPieces.push(offerCash + ' BB');
    if (requestedSpace) targetPieces.push(requestedSpace.name);
    if (requestCash) targetPieces.push(requestCash + ' BB');
    if (fromPieces.length === 0) fromPieces.push('no extra cash');
    if (targetPieces.length === 0) targetPieces.push('no extra cash');

    this.log(from.name + ' traded ' + fromPieces.join(' + ') + ' to ' + target.name + ' for ' + targetPieces.join(' + ') + '.');
    this.emit();
    return {
      ok: true,
      fromPlayerId: from.id,
      targetPlayerId: target.id,
      offeredSpaceIndex: offeredSpace ? offeredSpace.index : null,
      requestedSpaceIndex: requestedSpace ? requestedSpace.index : null,
      offerCash,
      requestCash
    };
  };
})();
