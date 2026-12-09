// headless engine validation (run with node)
global.window = {};
require('./chess.js');
const { Game } = window.LARP.engine;

function perft(g, depth) {
  if (depth === 0) return 1;
  let n = 0;
  for (const m of g.legalMoves()) {
    const rec = g.move(m);
    n += perft(g, depth - 1);
    g.undo();
  }
  return n;
}

const t0 = Date.now();
const g = new Game();
console.log('perft(1) =', perft(g, 1), '(expect 20)');
console.log('perft(2) =', perft(g, 2), '(expect 400)');
console.log('perft(3) =', perft(g, 3), '(expect 8902)');

// Kiwipete position: castling, ep, promotions galore
function load(fen) {
  const parts = fen.split(' ');
  const rows = parts[0].split('/');
  const g = new Game();
  g.board = new Array(64).fill(null);
  for (let r = 0; r < 8; r++) {
    let f = 0;
    for (const ch of rows[r]) {
      if (/\d/.test(ch)) { f += +ch; continue; }
      g.board[(7 - r) * 8 + f] = (ch === ch.toUpperCase() ? 'w' : 'b') + ch.toLowerCase();
      f++;
    }
  }
  g.turn = parts[1];
  const c = parts[2];
  g.castling = { wK: c.includes('K'), wQ: c.includes('Q'), bK: c.includes('k'), bQ: c.includes('q') };
  g.ep = parts[3] === '-' ? -1 : window.LARP.engine.parseSq(parts[3]);
  g.half = +parts[4]; g.full = +parts[5];
  g.repetition = Object.create(null);
  g.repetition[g.positionKey()] = 1;
  g.hist = []; g.sanList = []; g.moveList = []; g.result = null;
  return g;
}

const kiwi = load('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1');
console.log('kiwiperft(1) =', perft(kiwi, 1), '(expect 48)');
console.log('kiwiperft(2) =', perft(kiwi, 2), '(expect 2039)');
console.log('kiwiperft(3) =', perft(kiwi, 3), '(expect 97862)');

// en passant pin trick position
const ep = load('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1');
console.log('epPerft(1) =', perft(ep, 1), '(expect 14)');
console.log('epPerft(2) =', perft(ep, 2), '(expect 191)');
console.log('epPerft(3) =', perft(ep, 3), '(expect 2812)');

// promotion-heavy
const promo = load('n1n5/PPPk4/8/8/8/8/4Kppp/5N1N w - - 0 1');
console.log('promoPerft(1) =', perft(promo, 1), '(expect 24)');
console.log('promoPerft(2) =', perft(promo, 2), '(expect 496)');
console.log('promoPerft(3) =', perft(promo, 3), '(expect 9483)');

// fool's mate detection: f3 e5 g4 Qh4#
const fm = new Game();
fm.move({ from: 13, to: 29, piece: 'wp' });                        // f3
fm.move({ from: 52, to: 36, piece: 'bp', double: true });          // e5
fm.move({ from: 14, to: 30, piece: 'wp' });                        // g4
const qm = fm.legalMoves().find(m => m.from === 59 && m.to === 31); // Qh4#
console.log('fools mate SAN =', qm ? fm.move(qm).san : 'MOVE MISSING');
console.log('status after =', JSON.stringify(fm.status()));
console.log('undo restores start =', (() => { fm.undo(); fm.undo(); fm.undo(); fm.undo(); return fm.fen() === window.LARP.engine.START_FEN; })());
console.log('elapsed ms =', Date.now() - t0);
