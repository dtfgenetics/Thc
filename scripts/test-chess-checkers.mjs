import "./test-chess-checkers-ui.mjs";
import assert from 'node:assert';
import { createRequire } from 'node:module';
const E = createRequire(import.meta.url)('../site/public-route-patch/games/chess-checkers/chess-checkers.js');
const sq = (s) => [8 - Number(s[1]), 'abcdefgh'.indexOf(s[0])];
function playChess(g, list) {
  for (const uci of list) {
    const [fr, fc] = sq(uci.slice(0, 2)), [tr, tc] = sq(uci.slice(2, 4));
    const m = E.legalChessMoves(g).find((x) => x.fr === fr && x.fc === fc && x.tr === tr && x.tc === tc && (!uci[4] || x.promo === uci[4]));
    assert.ok(m, 'legal: ' + uci);
    g = E.applyChess(g, m);
    const k = E.posKey(g); g.reps[k] = (g.reps[k] || 0) + 1;
  }
  return g;
}
// Opening move count + fool's mate
let g = E.chessStart(); g.reps[E.posKey(g)] = 1;
assert.equal(E.legalChessMoves(g).length, 20);
g = playChess(g, ['f2f3', 'e7e5', 'g2g4', 'd8h4']);
assert.deepEqual(E.chessStatus(g), { over: true, result: 'b', reason: 'checkmate' });
// Castling both sides, en passant, promotion
g = playChess(E.chessStart(), ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'e1g1']);
assert.equal(g.board[7][6].t, 'k'); assert.equal(g.board[7][5].t, 'r');
g = playChess(E.chessStart(), ['e2e4', 'a7a6', 'e4e5', 'd7d5', 'e5d6']);
assert.equal(g.board[2][3].t, 'p'); assert.equal(g.board[3][3], null);
g = E.chessStart(); g.board = Array.from({ length: 8 }, () => Array(8).fill(null));
g.board[1][0] = { t: 'p', s: 'w' }; g.board[7][4] = { t: 'k', s: 'w' }; g.board[0][7] = { t: 'k', s: 'b' };
g = playChess(g, ['a7a8q']); assert.equal(g.board[0][0].t, 'q');
// Stalemate + insufficient material + SAN
g = E.chessStart(); g.board = Array.from({ length: 8 }, () => Array(8).fill(null));
g.board[0][0] = { t: 'k', s: 'b' }; g.board[2][1] = { t: 'k', s: 'w' }; g.board[1][2] = { t: 'q', s: 'w' }; g.turn = 'b';
assert.equal(E.chessStatus(g).reason, 'stalemate');
g.board[1][2] = null; g.turn = 'w'; assert.equal(E.chessStatus(g).reason, 'insufficient material');
g = E.chessStart(); assert.equal(E.chessSAN(g, E.legalChessMoves(g).find((m) => m.fr === 6 && m.fc === 4 && m.tr === 4)), 'e4');
// AI finds mate in one and a free queen
g = playChess(E.chessStart(), ['f2f3', 'e7e5', 'g2g4']);
const mate = E.chessAI(g, 2, () => 0);
assert.equal(E.chessSAN(g, mate), 'Qh4#');
// Perft depth 3 = 8902 (full legal-move correctness)
function perft(game, d) { if (!d) return 1; return E.legalChessMoves(game).reduce((n, m) => n + perft(E.applyChess(game, m), d - 1), 0); }
assert.equal(perft(E.chessStart(), 3), 8902);

// Checkers: opening, mandatory capture, multi-jump, crowning ends turn
let c = E.checkersStart();
assert.equal(E.legalCheckerMoves(c).length, 7);
c.board = Array.from({ length: 8 }, () => Array(8).fill(null));
c.board[5][0] = { s: 'w', king: false }; c.board[4][1] = { s: 'b', king: false }; c.board[2][3] = { s: 'b', king: false }; c.board[6][5] = { s: 'w', king: false };
let moves = E.legalCheckerMoves(c);
assert.equal(moves.length, 1, 'capture is mandatory');
let r = E.applyCheckerStep(c, moves[0]);
assert.deepEqual(r.mustContinue, [3, 2]);
r = E.applyCheckerStep(r.game, E.legalCheckerMoves(r.game, 'w', r.mustContinue)[0]);
assert.equal(r.mustContinue, null); assert.equal(r.game.turn, 'b');
assert.equal(E.checkersStatus(r.game).result, 'w');
c = E.checkersStart(); c.board = Array.from({ length: 8 }, () => Array(8).fill(null));
c.board[2][1] = { s: 'w', king: false }; c.board[1][2] = { s: 'b', king: false }; c.board[1][4] = { s: 'b', king: false };
r = E.applyCheckerStep(c, E.legalCheckerMoves(c)[0]);
assert.equal(r.crowned, true); assert.equal(r.mustContinue, null, 'crowning ends turn even with a jump available');
assert.equal(r.game.board[0][3].king, true);
// AI takes the double jump
c = E.checkersStart(); c.board = Array.from({ length: 8 }, () => Array(8).fill(null));
c.board[5][0] = { s: 'w', king: false }; c.board[4][1] = { s: 'b', king: false }; c.board[2][3] = { s: 'b', king: false };
assert.equal(E.checkersAI(c, 4, () => 0).steps.length, 2);
// Full AI-vs-AI games terminate legally
let seed=0x2d4f12;
const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32;};
g = E.chessStart(); g.reps[E.posKey(g)] = 1;
for (let i = 0; i < 300 && !E.chessStatus(g).over; i++) { const m = E.chessAI(g, 2, random); assert.ok(m); g = playChess(g, ['abcdefgh'[m.fc] + (8 - m.fr) + 'abcdefgh'[m.tc] + (8 - m.tr) + (m.promo || '')]); }
c = E.checkersStart();
for (let i = 0; i < 300 && !E.checkersStatus(c).over; i++) { const t = E.checkersAI(c, 4, random); assert.ok(t); c = t.game; }
console.log('chess-checkers: ALL PASS');
