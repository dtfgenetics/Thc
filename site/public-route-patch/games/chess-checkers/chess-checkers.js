'use strict';
/* DTF Chess & Checkers — complete rules engines + AI + UI. Zero dependencies.
   Chess: legal moves, castling, en passant, promotion, check/mate/stalemate,
   50-move, threefold repetition, insufficient material. AI: alpha-beta.
   Checkers (American/English): mandatory captures, multi-jumps, kinging ends
   the turn, kings move one square diagonally. AI: alpha-beta. */
(function (root) {
  const inB = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;
  const opp = (s) => (s === 'w' ? 'b' : 'w');

  /* ---------------- CHESS ---------------- */
  const VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };
  const PST = {
    p: [0,0,0,0,0,0,0,0,50,50,50,50,50,50,50,50,10,10,20,30,30,20,10,10,5,5,10,25,25,10,5,5,0,0,0,20,20,0,0,0,5,-5,-10,0,0,-10,-5,5,5,10,10,-20,-20,10,10,5,0,0,0,0,0,0,0,0],
    n: [-50,-40,-30,-30,-30,-30,-40,-50,-40,-20,0,0,0,0,-20,-40,-30,0,10,15,15,10,0,-30,-30,5,15,20,20,15,5,-30,-30,0,15,20,20,15,0,-30,-30,5,10,15,15,10,5,-30,-40,-20,0,5,5,0,-20,-40,-50,-40,-30,-30,-30,-30,-40,-50],
    b: [-20,-10,-10,-10,-10,-10,-10,-20,-10,0,0,0,0,0,0,-10,-10,0,5,10,10,5,0,-10,-10,5,5,10,10,5,5,-10,-10,0,10,10,10,10,0,-10,-10,10,10,10,10,10,10,-10,-10,5,0,0,0,0,5,-10,-20,-10,-10,-10,-10,-10,-10,-20],
    r: [0,0,0,0,0,0,0,0,5,10,10,10,10,10,10,5,-5,0,0,0,0,0,0,-5,-5,0,0,0,0,0,0,-5,-5,0,0,0,0,0,0,-5,-5,0,0,0,0,0,0,-5,-5,0,0,0,0,0,0,-5,0,0,0,5,5,0,0,0],
    q: [-20,-10,-10,-5,-5,-10,-10,-20,-10,0,0,0,0,0,0,-10,-10,0,5,5,5,5,0,-10,-5,0,5,5,5,5,0,-5,0,0,5,5,5,5,0,-5,-10,5,5,5,5,5,0,-10,-10,0,5,0,0,0,0,-10,-20,-10,-10,-5,-5,-10,-10,-20],
    k: [-30,-40,-40,-50,-50,-40,-40,-30,-30,-40,-40,-50,-50,-40,-40,-30,-30,-40,-40,-50,-50,-40,-40,-30,-30,-40,-40,-50,-50,-40,-40,-30,-20,-30,-30,-40,-40,-30,-30,-20,-10,-20,-20,-20,-20,-20,-20,-10,20,20,0,0,0,0,20,20,20,30,10,0,0,10,30,20],
  };
  function chessStart() {
    const back = ['r','n','b','q','k','b','n','r'];
    const b = Array.from({ length: 8 }, () => Array(8).fill(null));
    for (let c = 0; c < 8; c++) {
      b[0][c] = { t: back[c], s: 'b' }; b[1][c] = { t: 'p', s: 'b' };
      b[6][c] = { t: 'p', s: 'w' }; b[7][c] = { t: back[c], s: 'w' };
    }
    return { board: b, turn: 'w', castle: { wK: 1, wQ: 1, bK: 1, bQ: 1 }, ep: null, half: 0, full: 1, history: [], reps: {} };
  }
  const cloneChess = (g) => JSON.parse(JSON.stringify(g));
  function attacked(b, r, c, by) {
    const pd = by === 'w' ? 1 : -1; // pawn that attacks r,c sits at r+pd
    for (const dc of [-1, 1]) { const p = inB(r + pd, c + dc) && b[r + pd][c + dc]; if (p && p.s === by && p.t === 'p') return true; }
    for (const [dr, dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]) { const p = inB(r+dr,c+dc) && b[r+dr][c+dc]; if (p && p.s === by && p.t === 'n') return true; }
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { if (!dr && !dc) continue; const p = inB(r+dr,c+dc) && b[r+dr][c+dc]; if (p && p.s === by && p.t === 'k') return true; }
    const rays = [[-1,0,'rq'],[1,0,'rq'],[0,-1,'rq'],[0,1,'rq'],[-1,-1,'bq'],[-1,1,'bq'],[1,-1,'bq'],[1,1,'bq']];
    for (const [dr, dc, types] of rays) { let nr = r + dr, nc = c + dc; while (inB(nr, nc)) { const p = b[nr][nc]; if (p) { if (p.s === by && types.includes(p.t)) return true; break; } nr += dr; nc += dc; } }
    return false;
  }
  function kingPos(b, s) { for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) { const p = b[r][c]; if (p && p.t === 'k' && p.s === s) return [r, c]; } return null; }
  const inCheck = (g, s) => { const k = kingPos(g.board, s); return k ? attacked(g.board, k[0], k[1], opp(s)) : false; };
  function pseudoMoves(g, r, c) {
    const b = g.board, p = b[r][c]; if (!p) return [];
    const ms = [], add = (tr, tc, extra) => ms.push(Object.assign({ fr: r, fc: c, tr, tc }, extra || {}));
    if (p.t === 'p') {
      const d = p.s === 'w' ? -1 : 1, start = p.s === 'w' ? 6 : 1, last = p.s === 'w' ? 0 : 7;
      const pushPawn = (tr, tc, extra) => { if (tr === last) for (const pr of ['q','r','b','n']) add(tr, tc, Object.assign({ promo: pr }, extra)); else add(tr, tc, extra); };
      if (inB(r + d, c) && !b[r + d][c]) { pushPawn(r + d, c); if (r === start && !b[r + 2 * d][c]) add(r + 2 * d, c, { dbl: 1 }); }
      for (const dc of [-1, 1]) { const tr = r + d, tc = c + dc; if (!inB(tr, tc)) continue; const q = b[tr][tc];
        if (q && q.s !== p.s) pushPawn(tr, tc);
        else if (!q && g.ep && g.ep[0] === tr && g.ep[1] === tc) add(tr, tc, { ep: 1 }); }
    } else if (p.t === 'n' || p.t === 'k') {
      const ds = p.t === 'n' ? [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]] : [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
      for (const [dr, dc] of ds) { const tr = r + dr, tc = c + dc; if (inB(tr, tc) && (!b[tr][tc] || b[tr][tc].s !== p.s)) add(tr, tc); }
      if (p.t === 'k') {
        const home = p.s === 'w' ? 7 : 0, enemy = opp(p.s);
        if (r === home && c === 4 && !attacked(b, home, 4, enemy)) {
          if (g.castle[p.s + 'K'] && !b[home][5] && !b[home][6] && b[home][7] && b[home][7].t === 'r' && b[home][7].s === p.s && !attacked(b, home, 5, enemy) && !attacked(b, home, 6, enemy)) add(home, 6, { castle: 'K' });
          if (g.castle[p.s + 'Q'] && !b[home][3] && !b[home][2] && !b[home][1] && b[home][0] && b[home][0].t === 'r' && b[home][0].s === p.s && !attacked(b, home, 3, enemy) && !attacked(b, home, 2, enemy)) add(home, 2, { castle: 'Q' });
        }
      }
    } else {
      const ds = p.t === 'b' ? [[-1,-1],[-1,1],[1,-1],[1,1]] : p.t === 'r' ? [[-1,0],[1,0],[0,-1],[0,1]] : [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
      for (const [dr, dc] of ds) { let tr = r + dr, tc = c + dc; while (inB(tr, tc)) { const q = b[tr][tc]; if (!q) add(tr, tc); else { if (q.s !== p.s) add(tr, tc); break; } tr += dr; tc += dc; } }
    }
    return ms;
  }
  function applyChess(g, m) {
    const n = cloneChess(g), b = n.board, p = b[m.fr][m.fc];
    const captured = m.ep ? b[m.fr][m.tc] : b[m.tr][m.tc];
    n.half = (p.t === 'p' || captured) ? 0 : n.half + 1;
    if (m.ep) b[m.fr][m.tc] = null;
    b[m.tr][m.tc] = m.promo ? { t: m.promo, s: p.s } : p; b[m.fr][m.fc] = null;
    if (m.castle === 'K') { b[m.tr][5] = b[m.tr][7]; b[m.tr][7] = null; }
    if (m.castle === 'Q') { b[m.tr][3] = b[m.tr][0]; b[m.tr][0] = null; }
    if (p.t === 'k' && p.s === 'w') { n.castle.wK = 0; n.castle.wQ = 0; }
    if (p.t === 'k' && p.s === 'b') { n.castle.bK = 0; n.castle.bQ = 0; }
    const revokeRook = (r,c) => {
      if (r === 7 && c === 0) n.castle.wQ = 0;
      if (r === 7 && c === 7) n.castle.wK = 0;
      if (r === 0 && c === 0) n.castle.bQ = 0;
      if (r === 0 && c === 7) n.castle.bK = 0;
    };
    revokeRook(m.fr,m.fc); revokeRook(m.tr,m.tc);
    n.ep = m.dbl ? [(m.fr + m.tr) / 2, m.fc] : null;
    if (n.turn === 'b') n.full++;
    n.turn = opp(n.turn);
    return n;
  }
  function legalChessMoves(g, side) {
    const s = side || g.turn, out = [];
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) { const p = g.board[r][c]; if (!p || p.s !== s) continue;
      for (const m of pseudoMoves(g, r, c)) { const n = applyChess(g, m); if (!inCheck(n, s)) out.push(m); } }
    return out;
  }
  const sqName = (r, c) => 'abcdefgh'[c] + (8 - r);
  function chessSAN(g, m) {
    if (m.castle) return m.castle === 'K' ? 'O-O' : 'O-O-O';
    const p = g.board[m.fr][m.fc], cap = !!(g.board[m.tr][m.tc] || m.ep);
    let s = '';
    if (p.t === 'p') s = (cap ? 'abcdefgh'[m.fc] + 'x' : '') + sqName(m.tr, m.tc) + (m.promo ? '=' + m.promo.toUpperCase() : '');
    else {
      s = p.t.toUpperCase();
      const others = legalChessMoves(g).filter((x) => x.tr === m.tr && x.tc === m.tc && !(x.fr === m.fr && x.fc === m.fc) && g.board[x.fr][x.fc] && g.board[x.fr][x.fc].t === p.t);
      if (others.length) s += others.some((x) => x.fc === m.fc) ? String(8 - m.fr) : 'abcdefgh'[m.fc];
      s += (cap ? 'x' : '') + sqName(m.tr, m.tc);
    }
    const n = applyChess(g, m);
    if (inCheck(n, n.turn)) s += legalChessMoves(n).length ? '+' : '#';
    return s;
  }
  function posKey(g) {
    let s = g.turn + JSON.stringify(g.castle) + JSON.stringify(g.ep);
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) { const p = g.board[r][c]; s += p ? (p.s === 'w' ? p.t.toUpperCase() : p.t) : '.'; }
    return s;
  }
  function insufficient(b) {
    const ps = [];
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) { const p = b[r][c]; if (p && p.t !== 'k') ps.push({ p, r, c }); }
    if (!ps.length) return true;
    if (ps.length === 1) return ps[0].p.t === 'b' || ps[0].p.t === 'n';
    if (ps.length === 2 && ps.every((x) => x.p.t === 'b') && ps[0].p.s !== ps[1].p.s) return ((ps[0].r + ps[0].c) % 2) === ((ps[1].r + ps[1].c) % 2);
    return false;
  }
  function chessStatus(g) {
    const moves = legalChessMoves(g), check = inCheck(g, g.turn);
    if (!moves.length) return check ? { over: true, result: opp(g.turn), reason: 'checkmate' } : { over: true, result: 'draw', reason: 'stalemate' };
    if (g.half >= 100) return { over: true, result: 'draw', reason: '50-move rule' };
    if (insufficient(g.board)) return { over: true, result: 'draw', reason: 'insufficient material' };
    if ((g.reps[posKey(g)] || 0) >= 3) return { over: true, result: 'draw', reason: 'threefold repetition' };
    return { over: false, check };
  }
  function evalChess(g) {
    let s = 0;
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) { const p = g.board[r][c]; if (!p) continue;
      const idx = p.s === 'w' ? r * 8 + c : (7 - r) * 8 + c;
      s += (p.s === 'w' ? 1 : -1) * (VAL[p.t] + PST[p.t][idx]); }
    return s;
  }
  function searchChess(g, depth, alpha, beta) {
    const st = chessStatus(g);
    if (st.over) return st.result === 'draw' ? 0 : (st.result === 'w' ? 1 : -1) * (100000 + depth * 100);
    if (!depth) return evalChess(g);
    const moves = legalChessMoves(g).sort((a, b2) => scoreMove(g, b2) - scoreMove(g, a));
    if (g.turn === 'w') { let best = -Infinity; for (const m of moves) { best = Math.max(best, searchChess(applyChess(g, m), depth - 1, alpha, beta)); alpha = Math.max(alpha, best); if (beta <= alpha) break; } return best; }
    let best = Infinity; for (const m of moves) { best = Math.min(best, searchChess(applyChess(g, m), depth - 1, alpha, beta)); beta = Math.min(beta, best); if (beta <= alpha) break; } return best;
  }
  function scoreMove(g, m) { const q = g.board[m.tr][m.tc]; return (q ? VAL[q.t] * 10 - VAL[g.board[m.fr][m.fc].t] : 0) + (m.promo ? VAL[m.promo] : 0); }
  function chessAI(g, depth, rand) {
    const moves = legalChessMoves(g); if (!moves.length) return null;
    let best = g.turn === 'w' ? -Infinity : Infinity, pool = [];
    for (const m of moves) { const v = searchChess(applyChess(g, m), depth - 1, -Infinity, Infinity) + (rand ? rand() * (depth === 1 ? 60 : 8) : 0);
      if (g.turn === 'w' ? v > best + 0.01 : v < best - 0.01) { best = v; pool = [m]; } else if (Math.abs(v - best) <= 0.01) pool.push(m); }
    return pool[Math.floor((rand ? rand() : Math.random()) * pool.length)];
  }

  /* ---------------- CHECKERS ---------------- */
  function checkersStart() {
    const b = Array.from({ length: 8 }, () => Array(8).fill(null));
    for (let r = 0; r < 3; r++) for (let c = 0; c < 8; c++) if ((r + c) % 2) b[r][c] = { s: 'b', king: false };
    for (let r = 5; r < 8; r++) for (let c = 0; c < 8; c++) if ((r + c) % 2) b[r][c] = { s: 'w', king: false };
    return { board: b, turn: 'w', half: 0, history: [] };
  }
  const cloneCheckers = (g) => JSON.parse(JSON.stringify(g));
  function checkerDirs(p) { return p.king ? [[-1,-1],[-1,1],[1,-1],[1,1]] : (p.s === 'w' ? [[-1,-1],[-1,1]] : [[1,-1],[1,1]]); }
  function checkerCapturesFrom(b, r, c) {
    const p = b[r][c]; if (!p) return [];
    const out = [];
    for (const [dr, dc] of checkerDirs(p)) { const mr = r + dr, mc = c + dc, tr = r + 2 * dr, tc = c + 2 * dc;
      if (inB(tr, tc) && b[mr][mc] && b[mr][mc].s !== p.s && !b[tr][tc]) out.push({ fr: r, fc: c, tr, tc, cap: [mr, mc] }); }
    return out;
  }
  function legalCheckerMoves(g, side, onlyFrom) {
    const s = side || g.turn; let caps = [], quiet = [];
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) { const p = g.board[r][c]; if (!p || p.s !== s) continue;
      if (onlyFrom && (onlyFrom[0] !== r || onlyFrom[1] !== c)) continue;
      caps.push(...checkerCapturesFrom(g.board, r, c));
      if (!onlyFrom) for (const [dr, dc] of checkerDirs(p)) { const tr = r + dr, tc = c + dc; if (inB(tr, tc) && !g.board[tr][tc]) quiet.push({ fr: r, fc: c, tr, tc }); } }
    return caps.length ? caps : quiet; // captures are mandatory
  }
  /* Apply one step. Returns {game, mustContinue:[r,c]|null, crowned} — a multi-jump
     keeps the turn with the same piece; crowning ends the turn immediately. */
  function applyCheckerStep(g, m) {
    const n = cloneCheckers(g), b = n.board, p = b[m.fr][m.fc];
    b[m.tr][m.tc] = p; b[m.fr][m.fc] = null;
    if (m.cap) b[m.cap[0]][m.cap[1]] = null;
    n.half = (m.cap || !p.king) ? 0 : n.half + 1;
    let crowned = false;
    if (!p.king && (m.tr === 0 || m.tr === 7)) { p.king = true; crowned = true; }
    if (m.cap && !crowned && checkerCapturesFrom(b, m.tr, m.tc).length) return { game: n, mustContinue: [m.tr, m.tc], crowned };
    n.turn = opp(n.turn);
    return { game: n, mustContinue: null, crowned };
  }
  function checkersStatus(g) {
    const pieces = g.board.flat().filter(Boolean);
    if (!pieces.some(p => p.s === 'w')) return { over: true, result: 'b', reason: 'all pieces captured' };
    if (!pieces.some(p => p.s === 'b')) return { over: true, result: 'w', reason: 'all pieces captured' };
    if (!legalCheckerMoves(g).length) return { over: true, result: opp(g.turn), reason: 'no legal moves' };
    if (g.half >= 80) return { over: true, result: 'draw', reason: '40 king-only moves each' };
    return { over: false };
  }
  function evalCheckers(g) {
    let s = 0;
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) { const p = g.board[r][c]; if (!p) continue;
      let v = p.king ? 300 : 100 + (p.s === 'w' ? (7 - r) : r) * 4 + (c >= 2 && c <= 5 ? 4 : 0);
      s += p.s === 'w' ? v : -v; }
    return s;
  }
  /* Full-turn moves for search: expand multi-jumps into complete sequences. */
  function checkerTurns(g, onlyFrom = null) {
    const first = legalCheckerMoves(g, g.turn, onlyFrom), out = [];
    const expand = (game, seq, from) => {
      const steps = from ? legalCheckerMoves(game, game.turn, from) : first;
      for (const m of steps) { const r = applyCheckerStep(game, m);
        if (r.mustContinue) expand(r.game, seq.concat(m), r.mustContinue);
        else out.push({ steps: seq.concat(m), game: r.game }); }
    };
    expand(g, [], null);
    return out;
  }
  function searchCheckers(g, depth, alpha, beta) {
    const st = checkersStatus(g);
    if (st.over) return st.result === 'draw' ? 0 : (st.result === 'w' ? 1 : -1) * (100000 + depth * 100);
    if (!depth) return evalCheckers(g);
    const turns = checkerTurns(g);
    if (g.turn === 'w') { let best = -Infinity; for (const t of turns) { best = Math.max(best, searchCheckers(t.game, depth - 1, alpha, beta)); alpha = Math.max(alpha, best); if (beta <= alpha) break; } return best; }
    let best = Infinity; for (const t of turns) { best = Math.min(best, searchCheckers(t.game, depth - 1, alpha, beta)); beta = Math.min(beta, best); if (beta <= alpha) break; } return best;
  }
  function checkersAI(g, depth, rand, onlyFrom = null) {
    const turns = checkerTurns(g, onlyFrom); if (!turns.length) return null;
    let best = g.turn === 'w' ? -Infinity : Infinity, pool = [];
    for (const t of turns) { const v = searchCheckers(t.game, depth - 1, -Infinity, Infinity) + (rand ? rand() * (depth <= 2 ? 30 : 4) : 0);
      if (g.turn === 'w' ? v > best + 0.01 : v < best - 0.01) { best = v; pool = [t]; } else if (Math.abs(v - best) <= 0.01) pool.push(t); }
    return pool[Math.floor((rand ? rand() : Math.random()) * pool.length)];
  }

  const validSide = value => value === 'w' || value === 'b';
  const validCoord = value => Array.isArray(value) && value.length === 2 &&
    value.every(n => Number.isInteger(n) && n >= 0 && n < 8);
  const boundedInt = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
  const validMode = value => value === 'ai-w' || value === 'ai-b' || value === '2p';
  const validGame = value => value === 'chess' || value === 'checkers';
  function restoreBoard(board, isChess) {
    if (!Array.isArray(board) || board.length !== 8 || board.some(row => !Array.isArray(row) || row.length !== 8)) throw new Error('invalid board');
    const restored = board.map((row,r) => row.map((piece,c) => {
      if (piece === null) return null;
      if (!piece || !validSide(piece.s)) throw new Error('invalid piece side');
      if (isChess) {
        if (typeof piece.t !== 'string' || !['p','n','b','r','q','k'].includes(piece.t)) throw new Error('invalid chess piece');
        return { t: piece.t, s: piece.s };
      }
      if ((r+c)%2 !== 1 || typeof piece.king !== 'boolean') throw new Error('invalid checker');
      return { s: piece.s, king: piece.king };
    }));
    if (isChess && ['w','b'].some(side => restored.flat().filter(p => p?.s === side && p.t === 'k').length !== 1)) throw new Error('invalid kings');
    return restored;
  }
  function restoreHistory(history, isChess) {
    const syntax = isChess ? /^[a-hKQRBN0-9O=x+#-]{1,24}$/ : /^[a-h][1-8][x-][a-h][1-8]$/;
    if (!Array.isArray(history) || history.length > 4096 || history.some(m => typeof m !== 'string' || !syntax.test(m))) throw new Error('invalid history');
    return history.slice();
  }
  function restoreChess(value) {
    if (!value || !validSide(value.turn) || !boundedInt(value.half,0,4096) || !boundedInt(value.full,1,4097) ||
        !value.castle || ![value.castle.wK,value.castle.wQ,value.castle.bK,value.castle.bQ].every(n=>n===0||n===1) ||
        !(value.ep===null||(validCoord(value.ep)&&[2,5].includes(value.ep[0]))) ||
        !value.reps || typeof value.reps !== 'object' || Array.isArray(value.reps)) throw new Error('invalid chess state');
    const entries = Object.entries(value.reps);
    const positionSyntax = /^[wb]\{"wK":[01],"wQ":[01],"bK":[01],"bQ":[01]\}(?:null|\[[25],[0-7]\])[PNBRQKpnbrqk.]{64}$/;
    if (entries.length > 4096 || entries.some(([k,n]) => !positionSyntax.test(k)||!boundedInt(n,1,4096))) throw new Error('invalid repetition state');
    return { board:restoreBoard(value.board,true),turn:value.turn,castle:{wK:value.castle.wK,wQ:value.castle.wQ,bK:value.castle.bK,bQ:value.castle.bQ},
      ep:value.ep===null?null:value.ep.slice(),half:value.half,full:value.full,history:restoreHistory(value.history,true),reps:Object.fromEntries(entries) };
  }
  function restoreCheckers(value) {
    if (!value || !validSide(value.turn) || !boundedInt(value.half,0,4096)) throw new Error('invalid checkers state');
    return {board:restoreBoard(value.board,false),turn:value.turn,half:value.half,history:restoreHistory(value.history,false)};
  }
  function restoreResult(value,game) {
    if (value == null) return null;
    const names=game==='chess'?['White','Black']:['Red','Black'];
    const reasons=game==='chess'?['checkmate']:['all pieces captured','no legal moves'];
    const draws=game==='chess'?['stalemate','50-move rule','insufficient material','threefold repetition']:['40 king-only moves each'];
    const allowed=['Draw agreed.','Draw agreed with the computer.',...draws.map(reason=>'Draw — '+reason+'.')];
    for(const side of names){
      allowed.push(side+' resigns. '+names.find(name=>name!==side)+' wins!');
      for(const reason of reasons)allowed.push(side+' wins by '+reason+'!');
    }
    if (!allowed.includes(value)) throw new Error('invalid result');
    return value;
  }
  function parseBoardSave(raw) {
    if (typeof raw!=='string'||raw.length>1024*1024) throw new Error('invalid save size');
    const value=JSON.parse(raw);
    if (!value||!validGame(value.game)||!validMode(value.mode)||!boundedInt(value.level,1,3)||
        (value.version!==undefined&&value.version!==2)) throw new Error('invalid save version');
    const chess=restoreChess(value.chess),checkers=restoreCheckers(value.checkers);
    const chessOver=restoreResult(value.version===2?value.chessOver:(value.game==='chess'?value.over:null),'chess');
    const checkersOver=restoreResult(value.version===2?value.checkersOver:(value.game==='checkers'?value.over:null),'checkers');
    let checkersChain=null;
    const last=checkers.history.at(-1);
    if (last?.includes('x')) {
      const from=[8-Number(last.at(-1)),'abcdefgh'.indexOf(last.at(-2))];
      if (legalCheckerMoves(checkers,checkers.turn,from).length) checkersChain=from;
    }
    if (value.version===2) {
      const chain=value.checkersChain;
      if ((chain!==null&&!validCoord(chain)) ||
          (chain===null)!==(checkersChain===null) ||
          (chain!==null&&(chain[0]!==checkersChain[0]||chain[1]!==checkersChain[1]))) throw new Error('invalid jump continuation');
    }
    return {game:value.game,mode:value.mode,level:value.level,chess,checkers,chessOver,checkersOver,checkersChain};
  }

  const api = { chessStart, legalChessMoves, applyChess, chessSAN, chessStatus, chessAI, evalChess, inCheck, posKey,
    checkersStart, legalCheckerMoves, applyCheckerStep, checkersStatus, checkersAI, checkerTurns, evalCheckers, parseBoardSave };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.DTFBoardGames = api;
  if (typeof document !== 'undefined') document.addEventListener('DOMContentLoaded', () => initUI(api));
})(typeof window !== 'undefined' ? window : globalThis);

/* ---------------- UI ---------------- */
function initUI(E) {
  const $ = (id) => document.getElementById(id);
  const GLYPH = { wk: '♔', wq: '♕', wr: '♖', wb: '♗', wn: '♘', wp: '♙', bk: '♚', bq: '♛', br: '♜', bb: '♝', bn: '♞', bp: '♟' };
  const NAME = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };
  const state = { game: 'chess', mode: 'ai-w', level: 2, flip: false,
    chess: null, checkers: null, sel: null, legal: [], checkersChain: null, chessOver: null, checkersOver: null, over: null, busy: false, lastMove: null, pendingPromotion: false };
  const aiSide = () => state.mode === 'ai-w' ? 'b' : state.mode === 'ai-b' ? 'w' : null;
  const cur = () => state.game === 'chess' ? state.chess : state.checkers;
  const sideName = (s) => state.game === 'chess' ? (s === 'w' ? 'White' : 'Black') : (s === 'w' ? 'Red' : 'Black');

  const activeChain = () => state.game === 'checkers' ? state.checkersChain : null;
  const undoStack = { chess: [], checkers: [] };
  let timer = null, epoch = 0;
  function invalidatePending() {
    epoch++;
    if (timer !== null) clearTimeout(timer);
    timer = null; state.busy = false; state.pendingPromotion = false;
    $('promo').hidden = true;
  }
  function newGame() {
    invalidatePending();
    undoStack.chess.length = 0; undoStack.checkers.length = 0;
    state.chess = E.chessStart(); state.chess.reps[E.posKey(state.chess)] = 1;
    state.checkers = E.checkersStart();
    state.sel = null; state.checkersChain = null; state.over = null; state.chessOver = null; state.checkersOver = null; state.lastMove = null;
    state.flip = state.mode === 'ai-b';
    refreshLegal(); render(); maybeAI();
  }
  function statusText() {
    if (state.over) return state.over;
    const g = cur();
    let s = sideName(g.turn) + ' to move';
    if (state.game === 'chess' && E.inCheck(g, g.turn)) s += ' — check!';
    if (activeChain()) s += ' — jump again!';
    if (aiSide() === g.turn) s = 'Computer is thinking…';
    return s;
  }
  function capturedText() {
    if (state.game !== 'chess') {
      const pieces = state.checkers.board.flat().filter(Boolean);
      return 'Red pieces: ' + pieces.filter(p=>p.s==='w').length + ' · Black pieces: ' + pieces.filter(p=>p.s==='b').length;
    }
    const start = [['p',8],['n',2],['b',2],['r',2],['q',1]], pieces = state.chess.board.flat().filter(Boolean);
    const lost = side => start.flatMap(([type,count])=>Array(Math.max(0,count-pieces.filter(p=>p.s===side&&p.t===type).length)).fill(GLYPH[side+type])).join(' ');
    const diff = Math.round(E.evalChess(state.chess) / 100 * 10) / 10;
    return 'Captured by White: ' + (lost('b') || '—') + ' · by Black: ' + (lost('w') || '—') + (diff ? ' · ' + (diff > 0 ? 'White +' + diff : 'Black +' + (-diff)) : '');
  }
  function render() {
    const g = cur(), board = $('board'); board.replaceChildren();
    board.setAttribute('aria-label', (state.game === 'chess' ? 'Chess' : 'Checkers') + ' board. ' + statusText());
    const targets = state.sel ? state.legal.filter((m) => m.fr === state.sel[0] && m.fc === state.sel[1]) : [];
    const rows = state.flip ? [7,6,5,4,3,2,1,0] : [0,1,2,3,4,5,6,7];
    const cols = state.flip ? [7,6,5,4,3,2,1,0] : [0,1,2,3,4,5,6,7];
    for (const r of rows) for (const c of cols) {
      const btn = document.createElement('button'); btn.type = 'button';
      btn.className = 'sq ' + ((r + c) % 2 ? 'dark' : 'light');
      if (state.sel && state.sel[0] === r && state.sel[1] === c) btn.classList.add('sel');
      if (state.lastMove && ((state.lastMove.fr === r && state.lastMove.fc === c) || (state.lastMove.tr === r && state.lastMove.tc === c))) btn.classList.add('last');
      const tgt = targets.find((m) => m.tr === r && m.tc === c);
      if (tgt) btn.classList.add(g.board[r][c] || tgt.cap || tgt.ep ? 'capture' : 'target');
      const p = g.board[r][c];
      const coord = 'abcdefgh'[c] + (8 - r);
      if (state.game === 'chess') {
        btn.textContent = p ? GLYPH[p.s + p.t] : '';
        if (p) btn.classList.add(p.s === 'w' ? 'pw' : 'pb');
        if (p && p.t === 'k' && E.inCheck(g, p.s)) btn.classList.add('check');
        btn.setAttribute('aria-label', coord + (p ? ' ' + sideName(p.s) + ' ' + NAME[p.t] : ' empty') + (tgt ? ', legal move' : ''));
      } else {
        if (p) { const d = document.createElement('span'); d.className = 'disc ' + (p.s === 'w' ? 'red' : 'black') + (p.king ? ' king' : ''); d.textContent = p.king ? '♛' : ''; btn.appendChild(d); }
        btn.setAttribute('aria-label', coord + (p ? ' ' + sideName(p.s) + (p.king ? ' king' : ' piece') : ' empty') + (tgt ? ', legal move' : ''));
      }
      if (c === cols[0]) { const s = document.createElement('span'); s.className = 'coord rank'; s.textContent = 8 - r; btn.appendChild(s); }
      if (r === rows[7]) { const s = document.createElement('span'); s.className = 'coord file'; s.textContent = 'abcdefgh'[c]; btn.appendChild(s); }
      btn.addEventListener('click', () => onSquare(r, c));
      board.appendChild(btn);
    }
    $('status').textContent = statusText();
    $('captured').textContent = capturedText();
    const hist = g.history || [];
    const movesEl = $('moves'); movesEl.replaceChildren();
    if (!hist.length) { const li = document.createElement('li'); li.className = 'dim'; li.textContent = 'No moves yet'; movesEl.appendChild(li); }
    for (let i = 0; i < hist.length; i += 2) { const li = document.createElement('li'); li.textContent = hist[i] + (hist[i + 1] ? ' ' + hist[i + 1] : ''); movesEl.appendChild(li); }
    $('moves').scrollTop = $('moves').scrollHeight;
    document.querySelectorAll('[data-game]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.game === state.game)));
    if (state.game === 'chess') state.chessOver = state.over; else state.checkersOver = state.over;
    const save = { version:2, game:state.game, mode:state.mode, level:state.level, chess:state.chess, checkers:state.checkers,
      chessOver:state.chessOver, checkersOver:state.checkersOver, checkersChain:state.checkersChain };
    try { localStorage.setItem('dtf-chess-checkers', JSON.stringify(save)); } catch (e) { /* private mode */ }
  }
  function refreshLegal() {
    const g = cur();
    state.legal = state.game === 'chess' ? E.legalChessMoves(g) : E.legalCheckerMoves(g, g.turn, activeChain());
  }
  function finishIfOver() {
    const st = state.game === 'chess' ? E.chessStatus(state.chess) : E.checkersStatus(state.checkers);
    if (st.over) state.over = st.result === 'draw' ? 'Draw — ' + st.reason + '.' : sideName(st.result) + ' wins by ' + st.reason + '!';
    return st.over;
  }
  function doChess(m) {
    const san = E.chessSAN(state.chess, m);
    state.chess = E.applyChess(state.chess, m);
    state.chess.history = (state.chess.history || []).concat(san);
    const k = E.posKey(state.chess);
    state.chess.reps = Object.fromEntries([...Object.entries(state.chess.reps).filter(([key])=>key!==k),[k,(state.chess.reps[k]||0)+1]]);
    state.lastMove = m; state.sel = null; finishIfOver(); render(); maybeAI();
  }
  function doCheckerStep(m) {
    const before = state.checkers;
    const r = E.applyCheckerStep(before, m);
    r.game.history = (before.history || []).concat('abcdefgh'[m.fc] + (8 - m.fr) + (m.cap ? 'x' : '-') + 'abcdefgh'[m.tc] + (8 - m.tr));
    state.checkers = r.game; state.checkersChain = r.mustContinue; state.lastMove = m;
    state.sel = r.mustContinue;
    if (!r.mustContinue) finishIfOver();
    refreshLegal(); render(); maybeAI();
  }
  function onSquare(r, c) {
    if (state.busy || state.over || state.pendingPromotion) return;
    const g = cur();
    if (aiSide() === g.turn) return;
    refreshLegal();
    if (state.sel) {
      const cand = state.legal.filter((m) => m.fr === state.sel[0] && m.fc === state.sel[1] && m.tr === r && m.tc === c);
      if (cand.length) {
        if (state.game === 'chess' && cand[0].promo) return askPromotion(cand);
        return state.game === 'chess' ? doChess(cand[0]) : doCheckerStep(cand[0]);
      }
    }
    if (activeChain()) return; // must continue the jump with the same piece
    const p = g.board[r][c];
    state.sel = (p && p.s === g.turn && state.legal.some((m) => m.fr === r && m.fc === c)) ? [r, c] : null;
    render();
  }
  function askPromotion(cand) {
    const dlg = $('promo'), board = state.chess, generation = epoch;
    state.pendingPromotion = true; dlg.hidden = false;
    dlg.querySelectorAll('button').forEach(b => { b.textContent = GLYPH[cur().turn + b.dataset.promo];
      b.onclick = () => {
        if (!state.pendingPromotion || generation !== epoch || state.game !== 'chess' || state.chess !== board || state.over) return;
        const move = cand.find(m=>m.promo===b.dataset.promo);
        if (!move) return;
        dlg.hidden = true; state.pendingPromotion = false; doChess(move);
      };
    });
    dlg.querySelector('button').focus();
  }
  function maybeAI() {
    const g = cur(), side = aiSide(), active = state.game, generation = epoch;
    if (state.over || state.busy || side !== g.turn) return;
    state.busy = true; render();
    const scheduled = setTimeout(() => {
      if (epoch !== generation || timer !== scheduled || state.game !== active || state.over || cur() !== g || aiSide() !== side || g.turn !== side) return;
      timer = null; state.busy = false;
      if (active === 'chess') {
        const m = E.chessAI(g,state.level);
        if (m) return doChess(m);
      } else {
        const t = E.checkersAI(g,state.level===1?2:state.level===2?5:7,undefined,activeChain());
        if (t?.steps.length) return doCheckerStep(t.steps[0]);
      }
      render();
    },activeChain()?350:60);
    timer=scheduled;
  }
  function undo() {
    if (state.busy) return;
    // Rebuild from history is complex; keep snapshots instead.
    const stack = state.game === 'chess' ? undoStack.chess : undoStack.checkers;
    const steps = aiSide() && !activeChain() ? 2 : 1;
    if (stack.length < steps) return;
    invalidatePending();
    let snap = null;
    for (let i = 0; i < steps && stack.length; i++) snap = stack.pop();
    if (!snap) return;
    if (state.game === 'chess') state.chess = snap; else state.checkers = snap;
    state.over = null; state.sel = null; if (state.game === 'checkers') state.checkersChain = null; state.lastMove = null;
    refreshLegal(); render(); maybeAI();
  }
  // Snapshot before each move for undo:
  const _doChess = doChess, _doChecker = doCheckerStep;
  doChess = function (m) { undoStack.chess.push(JSON.parse(JSON.stringify(state.chess))); _doChess(m); };
  doCheckerStep = function (m) { if (!activeChain()) undoStack.checkers.push(JSON.parse(JSON.stringify(state.checkers))); _doChecker(m); };

  document.querySelectorAll('[data-game]').forEach(b => b.addEventListener('click', () => {
    if (b.dataset.game === state.game || !['chess','checkers'].includes(b.dataset.game)) return;
    invalidatePending(); state.game = b.dataset.game;
    state.sel = activeChain(); state.over = state.game === 'chess' ? state.chessOver : state.checkersOver; state.lastMove = null;
    if (!state.over && !activeChain()) finishIfOver();
    refreshLegal(); render(); maybeAI();
  }));
  $('mode').addEventListener('change', (e) => { if (['ai-w','ai-b','2p'].includes(e.target.value)) { state.mode=e.target.value; newGame(); } });
  $('level').addEventListener('change', (e) => { const level=Number(e.target.value); if ([1,2,3].includes(level)) {state.level=level; render();} });
  $('new').addEventListener('click', newGame);
  $('undo').addEventListener('click', undo);
  $('flip').addEventListener('click', () => { state.flip = !state.flip; render(); });
  $('resign').addEventListener('click', () => { if (!state.over) { invalidatePending(); state.over = sideName(cur().turn) + ' resigns. ' + sideName(cur().turn === 'w' ? 'b' : 'w') + ' wins!'; render(); } });
  $('draw').addEventListener('click', () => {
    if (state.over) return;
    if (!aiSide()) { invalidatePending(); state.over = 'Draw agreed.'; return render(); }
    const ev = state.game === 'chess' ? E.evalChess(state.chess) : E.evalCheckers(state.checkers);
    const aiWinning = aiSide() === 'w' ? ev > 150 : ev < -150;
    state.over = aiWinning ? null : 'Draw agreed with the computer.';
    if (!state.over) $('status').textContent = 'The computer declines the draw — it likes its position.';
    else { invalidatePending(); render(); }
  });

  // Restore saved game if present.
  try {
    const raw = localStorage.getItem('dtf-chess-checkers');
    if (raw) {
      const saved = E.parseBoardSave(raw);
      state.game = saved.game; state.mode = saved.mode; state.level = saved.level;
      state.chess = saved.chess; state.checkers = saved.checkers;
      state.chessOver = saved.chessOver; state.checkersOver = saved.checkersOver; state.checkersChain = saved.checkersChain;
      state.over=state.game==='chess'?state.chessOver:state.checkersOver; state.sel=activeChain();
      $('mode').value = state.mode; $('level').value = String(state.level);
      state.flip = state.mode === 'ai-b';
      if (!state.over&&!activeChain()) finishIfOver();
      refreshLegal(); render(); maybeAI();
    } else newGame();
  } catch (e) { newGame(); }
}
