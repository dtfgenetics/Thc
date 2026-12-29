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
    if (p.t === 'k') { n.castle[p.s + 'K'] = 0; n.castle[p.s + 'Q'] = 0; }
    const rookHome = { '7,0': 'wQ', '7,7': 'wK', '0,0': 'bQ', '0,7': 'bK' };
    if (rookHome[m.fr + ',' + m.fc]) n.castle[rookHome[m.fr + ',' + m.fc]] = 0;
    if (rookHome[m.tr + ',' + m.tc]) n.castle[rookHome[m.tr + ',' + m.tc]] = 0;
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
    const counts = { w: 0, b: 0 };
    for (const row of g.board) for (const p of row) if (p) counts[p.s]++;
    if (!counts.w) return { over: true, result: 'b', reason: 'all pieces captured' };
    if (!counts.b) return { over: true, result: 'w', reason: 'all pieces captured' };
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
  function checkerTurns(g) {
    const first = legalCheckerMoves(g), out = [];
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
  function checkersAI(g, depth, rand) {
    const turns = checkerTurns(g); if (!turns.length) return null;
    let best = g.turn === 'w' ? -Infinity : Infinity, pool = [];
    for (const t of turns) { const v = searchCheckers(t.game, depth - 1, -Infinity, Infinity) + (rand ? rand() * (depth <= 2 ? 30 : 4) : 0);
      if (g.turn === 'w' ? v > best + 0.01 : v < best - 0.01) { best = v; pool = [t]; } else if (Math.abs(v - best) <= 0.01) pool.push(t); }
    return pool[Math.floor((rand ? rand() : Math.random()) * pool.length)];
  }

  const api = { chessStart, legalChessMoves, applyChess, chessSAN, chessStatus, chessAI, evalChess, inCheck, posKey,
    checkersStart, legalCheckerMoves, applyCheckerStep, checkersStatus, checkersAI, checkerTurns, evalCheckers };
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
    chess: null, checkers: null, sel: null, legal: [], chain: null, over: null, busy: false, lastMove: null };
  const aiSide = () => state.mode === 'ai-w' ? 'b' : state.mode === 'ai-b' ? 'w' : null;
  const cur = () => state.game === 'chess' ? state.chess : state.checkers;
  const sideName = (s) => state.game === 'chess' ? (s === 'w' ? 'White' : 'Black') : (s === 'w' ? 'Red' : 'Black');

  function newGame() {
    state.chess = E.chessStart(); state.chess.reps[E.posKey(state.chess)] = 1;
    state.checkers = E.checkersStart();
    state.sel = null; state.chain = null; state.over = null; state.lastMove = null; state.busy = false;
    state.flip = state.mode === 'ai-b';
    render(); maybeAI();
  }
  function statusText() {
    if (state.over) return state.over;
    const g = cur();
    let s = sideName(g.turn) + ' to move';
    if (state.game === 'chess' && E.inCheck(g, g.turn)) s += ' — check!';
    if (state.chain) s += ' — jump again!';
    if (aiSide() === g.turn) s = 'Computer is thinking…';
    return s;
  }
  function capturedText() {
    if (state.game !== 'chess') {
      const c = { w: 0, b: 0 }; for (const row of state.checkers.board) for (const p of row) if (p) c[p.s]++;
      return 'Red pieces: ' + c.w + ' · Black pieces: ' + c.b;
    }
    const start = { p: 8, n: 2, b: 2, r: 2, q: 1 }, now = { w: {}, b: {} };
    for (const row of state.chess.board) for (const p of row) if (p && p.t !== 'k') now[p.s][p.t] = (now[p.s][p.t] || 0) + 1;
    const lost = (s) => Object.keys(start).flatMap((t) => Array(Math.max(0, start[t] - (now[s][t] || 0))).fill(GLYPH[s + t])).join(' ');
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
    try { localStorage.setItem('dtf-chess-checkers', JSON.stringify({ game: state.game, mode: state.mode, level: state.level, chess: state.chess, checkers: state.checkers, over: state.over })); } catch (e) { /* private mode */ }
  }
  function refreshLegal() {
    const g = cur();
    state.legal = state.game === 'chess' ? E.legalChessMoves(g) : E.legalCheckerMoves(g, g.turn, state.chain);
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
    const k = E.posKey(state.chess); state.chess.reps[k] = (state.chess.reps[k] || 0) + 1;
    state.lastMove = m; state.sel = null; finishIfOver(); render(); maybeAI();
  }
  function doCheckerStep(m) {
    const before = state.checkers;
    const r = E.applyCheckerStep(before, m);
    r.game.history = (before.history || []).concat('abcdefgh'[m.fc] + (8 - m.fr) + (m.cap ? 'x' : '-') + 'abcdefgh'[m.tc] + (8 - m.tr));
    state.checkers = r.game; state.chain = r.mustContinue; state.lastMove = m;
    state.sel = r.mustContinue;
    if (!r.mustContinue) finishIfOver();
    refreshLegal(); render(); maybeAI();
  }
  function onSquare(r, c) {
    if (state.busy || state.over) return;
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
    if (state.chain) return; // must continue the jump with the same piece
    const p = g.board[r][c];
    state.sel = (p && p.s === g.turn && state.legal.some((m) => m.fr === r && m.fc === c)) ? [r, c] : null;
    render();
  }
  function askPromotion(cand) {
    const dlg = $('promo'); dlg.hidden = false;
    dlg.querySelectorAll('button').forEach((b) => { b.textContent = GLYPH[cur().turn + b.dataset.promo];
      b.onclick = () => { dlg.hidden = true; doChess(cand.find((m) => m.promo === b.dataset.promo)); }; });
    dlg.querySelector('button').focus();
  }
  function maybeAI() {
    const g = cur();
    if (state.over || state.chain || aiSide() !== g.turn) return;
    state.busy = true; render();
    setTimeout(() => {
      state.busy = false;
      if (state.game === 'chess') { const m = E.chessAI(state.chess, state.level); if (m) doChess(m); }
      else { const t = E.checkersAI(state.checkers, state.level === 1 ? 2 : state.level === 2 ? 5 : 7);
        if (t) { let i = 0; const step = () => { if (i < t.steps.length) { doCheckerStep(t.steps[i++]); if (i < t.steps.length) setTimeout(step, 350); } }; step(); } }
      render();
    }, 60);
  }
  function undo() {
    if (state.busy) return;
    // Rebuild from history is complex; keep snapshots instead.
    const stack = state.game === 'chess' ? undoStack.chess : undoStack.checkers;
    const steps = aiSide() ? 2 : 1;
    let snap = null;
    for (let i = 0; i < steps && stack.length; i++) snap = stack.pop();
    if (!snap) return;
    if (state.game === 'chess') state.chess = snap; else state.checkers = snap;
    state.over = null; state.sel = null; state.chain = null; state.lastMove = null;
    refreshLegal(); render();
  }
  const undoStack = { chess: [], checkers: [] };
  // Snapshot before each move for undo:
  const _doChess = doChess, _doChecker = doCheckerStep;
  doChess = function (m) { undoStack.chess.push(JSON.parse(JSON.stringify(state.chess))); _doChess(m); };
  doCheckerStep = function (m) { if (!state.chain) undoStack.checkers.push(JSON.parse(JSON.stringify(state.checkers))); _doChecker(m); };

  document.querySelectorAll('[data-game]').forEach((b) => b.addEventListener('click', () => { state.game = b.dataset.game; state.sel = null; state.chain = null; state.over = null; state.lastMove = null; finishIfOver(); refreshLegal(); render(); maybeAI(); }));
  $('mode').addEventListener('change', (e) => { state.mode = e.target.value; newGame(); });
  $('level').addEventListener('change', (e) => { state.level = Number(e.target.value); });
  $('new').addEventListener('click', newGame);
  $('undo').addEventListener('click', undo);
  $('flip').addEventListener('click', () => { state.flip = !state.flip; render(); });
  $('resign').addEventListener('click', () => { if (!state.over) { state.over = sideName(cur().turn) + ' resigns. ' + sideName(cur().turn === 'w' ? 'b' : 'w') + ' wins!'; render(); } });
  $('draw').addEventListener('click', () => {
    if (state.over) return;
    if (!aiSide()) { state.over = 'Draw agreed.'; return render(); }
    const ev = state.game === 'chess' ? E.evalChess(state.chess) : E.evalCheckers(state.checkers);
    const aiWinning = aiSide() === 'w' ? ev > 150 : ev < -150;
    state.over = aiWinning ? null : 'Draw agreed with the computer.';
    if (!state.over) $('status').textContent = 'The computer declines the draw — it likes its position.';
    else render();
  });

  // Restore saved game if present.
  try {
    const saved = JSON.parse(localStorage.getItem('dtf-chess-checkers') || 'null');
    if (saved && saved.chess && saved.checkers) {
      state.game = saved.game; state.mode = saved.mode; state.level = saved.level;
      state.chess = saved.chess; state.checkers = saved.checkers; state.over = saved.over;
      $('mode').value = state.mode; $('level').value = String(state.level);
      state.flip = state.mode === 'ai-b';
      refreshLegal(); render(); maybeAI();
    } else newGame();
  } catch (e) { newGame(); }
}
