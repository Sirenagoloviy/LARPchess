/* ============================================================
   LARPchess engine — full rules chess, no dependencies.
   Board is a 64-length array. Index i -> file = i % 8 (a..h),
   rank = i >> 3 (0 = rank 1). White pawns move +8 (up in rank).
   Pieces are two-char strings: color ('w'|'b') + type ('p n b r q k').
   ============================================================ */
(function () {
  'use strict';

  const KNIGHT_D = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
  const KING_D   = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
  const DIAG_D   = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  const ORTHO_D  = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const FILES = 'abcdefgh';

  const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

  function sqName(i) { return FILES[i % 8] + ((i >> 3) + 1); }
  function parseSq(s) { return (s.charCodeAt(1) - 49) * 8 + (s.charCodeAt(0) - 97); }
  function onBoard(r, f) { return r >= 0 && r < 8 && f >= 0 && f < 8; }

  class Game {
    constructor() { this.reset(); }

    reset() {
      this.board = new Array(64).fill(null);
      // back ranks
      const back = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
      for (let f = 0; f < 8; f++) {
        this.board[f] = 'w' + back[f];
        this.board[8 + f] = 'wp';
        this.board[48 + f] = 'bp';
        this.board[56 + f] = 'b' + back[f];
      }
      this.turn = 'w';
      this.castling = { wK: true, wQ: true, bK: true, bQ: true };
      this.ep = -1;          // en passant target square index or -1
      this.half = 0;         // halfmove clock
      this.full = 1;         // fullmove number
      this.hist = [];        // undo snapshots
      this.repetition = Object.create(null); // position key -> count
      this.repetition[this.positionKey()] = 1;
      this.sanList = [];     // SAN strings per ply
      this.moveList = [];    // structured move records per ply
      this.result = null;    // {outcome:'1-0'|'0-1'|'1/2-1/2', reason}
    }

    positionKey() {
      let s = this.turn;
      s += this.castling.wK ? 'K' : ''; s += this.castling.wQ ? 'Q' : '';
      s += this.castling.bK ? 'k' : ''; s += this.castling.bQ ? 'q' : '';
      s += this.ep >= 0 ? sqName(this.ep) : '-';
      for (let i = 0; i < 64; i++) s += this.board[i] ? this.board[i] : '.';
      return s;
    }

    kingSq(color) {
      const k = color + 'k';
      for (let i = 0; i < 64; i++) if (this.board[i] === k) return i;
      return -1;
    }

    /* Is square `sq` attacked by any piece of color `by`? */
    attacked(sq, by) {
      const r = sq >> 3, f = sq % 8, b = this.board;
      // pawns
      const pr = by === 'w' ? r - 1 : r + 1;
      if (pr >= 0 && pr < 8) {
        if (f > 0 && b[pr * 8 + f - 1] === by + 'p') return true;
        if (f < 7 && b[pr * 8 + f + 1] === by + 'p') return true;
      }
      // knights
      for (const [dr, df] of KNIGHT_D) {
        const nr = r + dr, nf = f + df;
        if (onBoard(nr, nf) && b[nr * 8 + nf] === by + 'n') return true;
      }
      // king
      for (const [dr, df] of KING_D) {
        const nr = r + dr, nf = f + df;
        if (onBoard(nr, nf) && b[nr * 8 + nf] === by + 'k') return true;
      }
      // sliders
      const scan = (dirs, types) => {
        for (const [dr, df] of dirs) {
          let nr = r + dr, nf = f + df;
          while (onBoard(nr, nf)) {
            const p = b[nr * 8 + nf];
            if (p) {
              if (p[0] === by && types.includes(p[1])) return true;
              break;
            }
            nr += dr; nf += df;
          }
        }
        return false;
      };
      if (scan(DIAG_D, ['b', 'q'])) return true;
      if (scan(ORTHO_D, ['r', 'q'])) return true;
      return false;
    }

    inCheck(color) {
      const ks = this.kingSq(color);
      return ks >= 0 && this.attacked(ks, color === 'w' ? 'b' : 'w');
    }

    /* Pseudo-legal moves for `color` (no self-check filtering). */
    _pseudo(color) {
      const b = this.board, moves = [];
      const push = (m) => moves.push(m);
      for (let i = 0; i < 64; i++) {
        const p = b[i];
        if (!p || p[0] !== color) continue;
        const r = i >> 3, f = i % 8, t = p[1];
        if (t === 'p') {
          const dir = color === 'w' ? 1 : -1;
          const startR = color === 'w' ? 1 : 6;
          const promoR = color === 'w' ? 7 : 0;
          const one = (r + dir) * 8 + f;
          if (r + dir >= 0 && r + dir < 8 && !b[one]) {
            if (r + dir === promoR) {
              for (const pr of ['q', 'r', 'b', 'n']) push({ from: i, to: one, piece: p, capture: null, promo: pr });
            } else {
              push({ from: i, to: one, piece: p, capture: null });
              if (r === startR) {
                const two = (r + 2 * dir) * 8 + f;
                if (!b[two]) push({ from: i, to: two, piece: p, capture: null, double: true });
              }
            }
          }
          for (const df of [-1, 1]) {
            const nr = r + dir, nf = f + df;
            if (!onBoard(nr, nf)) continue;
            const j = nr * 8 + nf, q = b[j];
            if (q && q[0] !== color) {
              if (nr === promoR) {
                for (const pr of ['q', 'r', 'b', 'n']) push({ from: i, to: j, piece: p, capture: q, promo: pr });
              } else push({ from: i, to: j, piece: p, capture: q });
            } else if (!q && j === this.ep) {
              push({ from: i, to: j, piece: p, capture: (color === 'w' ? 'b' : 'w') + 'p', ep: true });
            }
          }
        } else if (t === 'n' || t === 'k') {
          const dirs = t === 'n' ? KNIGHT_D : KING_D;
          for (const [dr, df] of dirs) {
            const nr = r + dr, nf = f + df;
            if (!onBoard(nr, nf)) continue;
            const j = nr * 8 + nf, q = b[j];
            if (!q || q[0] !== color) push({ from: i, to: j, piece: p, capture: q || null });
          }
        } else {
          const dirs = t === 'b' ? DIAG_D : t === 'r' ? ORTHO_D : KING_D; // queen = both
          const rays = t === 'q' ? DIAG_D.concat(ORTHO_D) : dirs;
          for (const [dr, df] of rays) {
            let nr = r + dr, nf = f + df;
            while (onBoard(nr, nf)) {
              const j = nr * 8 + nf, q = b[j];
              if (!q) push({ from: i, to: j, piece: p, capture: null });
              else { if (q[0] !== color) push({ from: i, to: j, piece: p, capture: q }); break; }
              nr += dr; nf += df;
            }
          }
        }
      }
      // castling
      const home = color === 'w' ? 0 : 7;
      const opp = color === 'w' ? 'b' : 'w';
      const kSq = home * 8 + 4;
      if (b[kSq] === color + 'k') {
        const canK = (color === 'w' ? this.castling.wK : this.castling.bK);
        const canQ = (color === 'w' ? this.castling.wQ : this.castling.bQ);
        if (canK && !b[kSq + 1] && !b[kSq + 2] && b[kSq + 3] === color + 'r' &&
            !this.attacked(kSq, opp) && !this.attacked(kSq + 1, opp) && !this.attacked(kSq + 2, opp)) {
          push({ from: kSq, to: kSq + 2, piece: b[kSq], capture: null, castle: 'K' });
        }
        if (canQ && !b[kSq - 1] && !b[kSq - 2] && !b[kSq - 3] && b[kSq - 4] === color + 'r' &&
            !this.attacked(kSq, opp) && !this.attacked(kSq - 1, opp) && !this.attacked(kSq - 2, opp)) {
          push({ from: kSq, to: kSq - 2, piece: b[kSq], capture: null, castle: 'Q' });
        }
      }
      return moves;
    }

    /* All fully-legal moves for the side to move. */
    legalMoves() {
      const us = this.turn, them = us === 'w' ? 'b' : 'w';
      const out = [];
      for (const m of this._pseudo(us)) {
        const snap = this._apply(m);
        const ks = this.kingSq(us);
        if (ks < 0 || !this.attacked(ks, them)) out.push(m);
        this._revert(m, snap);
      }
      return out;
    }

    /* Apply a pseudo move and return an undo snapshot. */
    _apply(m) {
      const b = this.board;
      const snap = {
        castling: { ...this.castling }, ep: this.ep, half: this.half, full: this.full,
        epCaptured: null, key: null
      };
      b[m.from] = null;
      if (m.ep) snap.epCaptured = b[m.to + (m.piece[0] === 'w' ? -8 : 8)];
      if (m.ep) b[m.to + (m.piece[0] === 'w' ? -8 : 8)] = null;
      b[m.to] = m.promo ? m.piece[0] + m.promo : m.piece;
      if (m.castle === 'K') { b[m.from + 1] = b[m.from + 3]; b[m.from + 3] = null; }
      if (m.castle === 'Q') { b[m.from - 1] = b[m.from - 4]; b[m.from - 4] = null; }
      // castling rights
      const p = m.piece;
      if (p[1] === 'k') { if (p[0] === 'w') { this.castling.wK = this.castling.wQ = false; } else { this.castling.bK = this.castling.bQ = false; } }
      if (p[1] === 'r') {
        if (m.from === 0) this.castling.wQ = false;
        if (m.from === 7) this.castling.wK = false;
        if (m.from === 56) this.castling.bQ = false;
        if (m.from === 63) this.castling.bK = false;
      }
      if (m.capture) {
        if (m.to === 0) this.castling.wQ = false;
        if (m.to === 7) this.castling.wK = false;
        if (m.to === 56) this.castling.bQ = false;
        if (m.to === 63) this.castling.bK = false;
      }
      // en passant target
      this.ep = m.double ? (m.from + m.to) / 2 : -1;
      // clocks
      this.half = (p[1] === 'p' || m.capture) ? 0 : this.half + 1;
      if (this.turn === 'b') this.full++;
      this.turn = this.turn === 'w' ? 'b' : 'w';
      return snap;
    }

    _revert(m, snap) {
      const b = this.board;
      b[m.from] = m.piece;
      b[m.to] = m.capture && !m.ep ? m.capture : null;
      if (m.ep) b[m.to + (m.piece[0] === 'w' ? -8 : 8)] = snap.epCaptured;
      if (m.castle === 'K') { b[m.from + 3] = b[m.from + 1]; b[m.from + 1] = null; }
      if (m.castle === 'Q') { b[m.from - 4] = b[m.from - 1]; b[m.from - 1] = null; }
      this.castling = snap.castling; this.ep = snap.ep;
      this.half = snap.half; this.full = snap.full;
      this.turn = this.turn === 'w' ? 'b' : 'w';
    }

    /* Public: make a legal move, record SAN + history. */
    move(m) {
      const san = this.san(m);
      const snap = this._apply(m);
      const key = this.positionKey();
      snap.key = key;
      this.repetition[key] = (this.repetition[key] || 0) + 1;
      this.hist.push({ m, snap });
      // suffix check/mate
      let suffix = '';
      const opp = this.turn;
      if (this.inCheck(opp)) suffix = this.legalMoves().length === 0 ? '#' : '+';
      const rec = { m, san: san + suffix };
      this.sanList.push(rec.san);
      this.moveList.push(rec);
      return rec;
    }

    undo() {
      const h = this.hist.pop();
      if (!h) return null;
      this.repetition[h.snap.key]--;
      if (this.repetition[h.snap.key] <= 0) delete this.repetition[h.snap.key];
      this._revert(h.m, h.snap);
      this.sanList.pop();
      this.moveList.pop();
      this.result = null;
      return h.m;
    }

    /* SAN for a (pseudo-legal, soon-legal) move — call BEFORE applying. */
    san(m) {
      if (m.castle === 'K') return 'O-O';
      if (m.castle === 'Q') return 'O-O-O';
      const t = m.piece[1];
      let s = '';
      if (t === 'p') {
        if (m.capture) s += FILES[m.from % 8] + 'x';
        s += sqName(m.to);
        if (m.promo) s += '=' + m.promo.toUpperCase();
      } else {
        s += t.toUpperCase();
        // disambiguation among same-type pieces that can reach m.to
        const others = [];
        for (const o of this._pseudo(m.piece[0])) {
          if (o !== m && o.to === m.to && o.piece === m.piece && o.from !== m.from) others.push(o.from);
        }
        if (others.length) {
          const sameFile = others.some(o => o % 8 === m.from % 8);
          const sameRank = others.some(o => (o >> 3) === (m.from >> 3));
          if (!sameFile) s += FILES[m.from % 8];
          else if (!sameRank) s += String((m.from >> 3) + 1);
          else s += sqName(m.from);
        }
        if (m.capture) s += 'x';
        s += sqName(m.to);
      }
      return s;
    }

    /* Check / mate / draw detection for the side to move. */
    status() {
      const moves = this.legalMoves();
      const check = this.inCheck(this.turn);
      if (moves.length === 0) {
        if (check) {
          const winner = this.turn === 'w' ? 'b' : 'w';
          return { over: true, outcome: winner === 'w' ? '1-0' : '0-1', reason: 'checkmate', check: true };
        }
        return { over: true, outcome: '1/2-1/2', reason: 'stalemate', check: false };
      }
      if (this.half >= 100) return { over: true, outcome: '1/2-1/2', reason: 'fifty-move rule', check };
      if (this.repetition[this.positionKey()] >= 3)
        return { over: true, outcome: '1/2-1/2', reason: 'threefold repetition', check };
      if (this.insufficientMaterial())
        return { over: true, outcome: '1/2-1/2', reason: 'insufficient material', check };
      return { over: false, outcome: null, reason: null, check };
    }

    insufficientMaterial() {
      const minors = [];
      for (let i = 0; i < 64; i++) {
        const p = this.board[i];
        if (!p || p[1] === 'k') continue;
        if (p[1] === 'p' || p[1] === 'r' || p[1] === 'q') return false;
        minors.push({ t: p[1], c: p[0], sq: i });
      }
      if (minors.length === 0) return true;                       // K vs K
      if (minors.length === 1) return true;                       // K+N / K+B vs K
      if (minors.length === 2 && minors[0].t === 'b' && minors[1].t === 'b' &&
          minors[0].c !== minors[1].c) {
        const col = (sq) => ((sq >> 3) + (sq % 8)) % 2;
        if (col(minors[0].sq) === col(minors[1].sq)) return true;  // same-color bishops
      }
      return false;
    }

    resign(color) {
      this.result = { outcome: color === 'w' ? '0-1' : '1-0', reason: 'resignation' };
      return this.result;
    }

    flag(color) {
      this.result = { outcome: color === 'w' ? '0-1' : '1-0', reason: 'timeout' };
      return this.result;
    }

    fen() {
      let empty = 0, rows = [];
      for (let r = 7; r >= 0; r--) {
        let row = '';
        for (let f = 0; f < 8; f++) {
          const p = this.board[r * 8 + f];
          if (p) { if (empty) { row += empty; empty = 0; } row += p[0] === 'w' ? p[1].toUpperCase() : p[1]; }
          else empty++;
        }
        if (empty) { row += empty; empty = 0; }
        rows.push(row);
      }
      let c = (this.castling.wK ? 'K' : '') + (this.castling.wQ ? 'Q' : '') +
              (this.castling.bK ? 'k' : '') + (this.castling.bQ ? 'q' : '');
      return rows.join('/') + ' ' + this.turn + ' ' + (c || '-') + ' ' +
        (this.ep >= 0 ? sqName(this.ep) : '-') + ' ' + this.half + ' ' + this.full;
    }
  }

  /* ---------------- Computer opponent (small alpha-beta AI) ---------------- */
  const AI = (function () {
    const VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
    // tiny piece-square nudge: center is good, edges are meh
    const CENTER = [
      0, 1, 2, 3, 3, 2, 1, 0,
      1, 3, 4, 5, 5, 4, 3, 1,
      2, 4, 6, 7, 7, 6, 4, 2,
      3, 5, 7, 8, 8, 7, 5, 3,
      3, 5, 7, 8, 8, 7, 5, 3,
      2, 4, 6, 7, 7, 6, 4, 2,
      1, 3, 4, 5, 5, 4, 3, 1,
      0, 1, 2, 3, 3, 2, 1, 0
    ];
    const PAWN_ADV = [0, 0, 0, 0, 8, 16, 32, 0]; // by relative rank for pawns

    let JITTER = 4;
    let RANDOM_CHANCE = 0;

    function evaluate(g, forColor) {
      let s = 0;
      for (let i = 0; i < 64; i++) {
        const p = g.board[i];
        if (!p) continue;
        let v = VAL[p[1]];
        v += CENTER[i] * 2;
        if (p[1] === 'p') {
          const relRank = p[0] === 'w' ? (i >> 3) : 7 - (i >> 3);
          v += PAWN_ADV[relRank];
        }
        s += p[0] === forColor ? v : -v;
      }
      return s + (Math.random() * 2 - 1) * JITTER; // personality: easy bots are sloppier
    }

    function search(g, depth, alpha, beta, forColor) {
      if (depth === 0) {
        // mate-aware leaf: a check with no escape is decisive even at the horizon
        if (g.inCheck(g.turn) && !g.legalMoves().length) {
          return { score: g.turn === forColor ? -99999 : 99999 };
        }
        return { score: evaluate(g, forColor) };
      }
      const color = g.turn;
      const moves = g._pseudo(color);
      // order: captures first (most valuable victim first)
      moves.sort((a, b) => (b.capture ? VAL[b.capture[1]] : 0) - (a.capture ? VAL[a.capture[1]] : 0));
      let best = null, any = false;
      const them = color === 'w' ? 'b' : 'w';
      const maximizing = color === forColor;
      for (const m of moves) {
        const snap = g._apply(m);
        const ks = g.kingSq(color);
        let legal = ks < 0 || !g.attacked(ks, them);
        if (legal) {
          any = true;
          const r = search(g, depth - 1, alpha, beta, forColor);
          if (!best || (maximizing ? r.score > best.score : r.score < best.score)) {
            best = { score: r.score, move: m };
          }
          if (maximizing) alpha = Math.max(alpha, r.score);
          else beta = Math.min(beta, r.score);
        }
        g._revert(m, snap);
        if (beta <= alpha) break;
      }
      if (!any) {
        // mate or stalemate at horizon
        if (g.inCheck(color)) return { score: maximizing ? -99999 + depth : 99999 - depth };
        return { score: 0 };
      }
      return best;
    }

    function pickMove(g, opts) {
      JITTER = (opts && opts.jitter != null) ? opts.jitter : 4;
      RANDOM_CHANCE = (opts && opts.randomChance) || 0;
      // easy: sometimes just plays a random legal move
      if (RANDOM_CHANCE > 0 && Math.random() < RANDOM_CHANCE) {
        const legal = g.legalMoves();
        if (legal.length) return legal[Math.floor(Math.random() * legal.length)];
      }
      const d = (opts && opts.depth) || 2;
      const r = search(g, d, -Infinity, Infinity, g.turn);
      return r && r.move ? r.move : null;
    }
    function bestScore(g, depth) {
      const prev = JITTER;
      JITTER = 0;                       // analysis should be deterministic
      const r = search(g, depth, -Infinity, Infinity, g.turn);
      JITTER = prev;
      return r && typeof r.score === 'number' ? r.score : 0;
    }

    return { pickMove, bestScore };
  })();

  /* Rebuild a game from a FEN string (used for move analysis). */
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
    g.ep = parts[3] === '-' ? -1 : parseSq(parts[3]);
    g.half = +parts[4];
    g.full = +parts[5];
    g.repetition = Object.create(null);
    g.repetition[g.positionKey()] = 1;
    g.hist = []; g.sanList = []; g.moveList = []; g.result = null;
    return g;
  }

  window.LARP = window.LARP || {};
  window.LARP.engine = { Game, AI, sqName, parseSq, FILES, START_FEN, load };
})();
