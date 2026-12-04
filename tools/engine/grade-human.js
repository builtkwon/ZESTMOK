// Grades the boss in collected human games (sheet rows, docs/boss-book.md) with local Rapfi, then re-asks the CURRENT boss
// (ai.js + ai-open.js + ai-book.js) at every position where the recorded boss blundered. PC only.
// Run: RAPFI=/path/to/pbrain-rapfi node tools/engine/grade-human.js rows.json [nodes=200000] [out=grade-human.jsonl] [--no-retest]
// rows.json = [[any, recordJson], ...] (same as build-book.js --rows). Blunder = boss winrate drop > DROP after its move.
// Output lines: {g, ply, pos, p, boss, best, wrBefore, wrAfter} per boss move; {g, retest: {move, wrAfter}} per re-asked blunder.
const fs = require('fs');
global.window = globalThis; // ai-book.js / ai-open.js assign window.AI_*
const AI = require('../../ai.js');
require('../../ai-open.js'); AI.setOpening(globalThis.AI_OPEN);
require('../../ai-book.js'); AI.setBook(globalThis.AI_BOOK);
const Rapfi = require('./rapfi.js');
const args = process.argv.slice(2).filter(a => a !== '--no-retest'), RETEST = !process.argv.includes('--no-retest');
const ROWS = JSON.parse(fs.readFileSync(args[0], 'utf8')), NODES = +args[1] || 200000, OUT = args[2] || 'grade-human.jsonl';
const N = 15, DROP = 0.2, MIN_MOVES = 10;
const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];
const wins = (b, r, c) => { const p = b[r][c]; return DIRS.some(([dr, dc]) => { let n = 1; for (const s of [1, -1]) for (let k = 1; b[r + dr * s * k] && b[r + dr * s * k][c + dc * s * k] === p; k++) n++; return p === 1 ? n === 5 : n >= 5; }); };
const board = (pos) => { const b = Array.from({ length: N }, () => Array(N).fill(0)); pos.forEach(([r, c], i) => b[r][c] = i % 2 ? 2 : 1); return b; };

(async () => {
  const e = new Rapfi(); await e.start({ nodes: NODES });
  const memo = new Map();
  const ask = async (pos) => { // Rapfi for the side to move: {move, wr}; never an ai.js-forbidden black move
    const k = JSON.stringify(pos); if (memo.has(k)) return memo.get(k);
    const b = board(pos), block = []; let a;
    for (;;) { a = await e.best(pos, block); const [r, c] = a.move; if (pos.length % 2 || !AI.forbidden(b, r, c)) break; block.push(r + ',' + c); }
    memo.set(k, a); return a;
  };
  const after = async (pos, mv) => { // boss winrate after playing mv at pos
    const b = board(pos); b[mv[0]][mv[1]] = pos.length % 2 ? 2 : 1;
    if (wins(b, mv[0], mv[1])) return 1;
    return 1 - (await ask([...pos, mv])).wr;
  };
  const out = fs.createWriteStream(OUT), blunders = [];
  let g = 0, moves = 0;
  for (const [, j] of ROWS) {
    const rec = JSON.parse(j);
    if (!Array.isArray(rec.m) || rec.m.length < MIN_MOVES) continue;
    g++;
    for (let i = 0; i < rec.m.length; i++) {
      const p = i % 2 ? 2 : 1;
      if (p !== rec.ai) continue;
      const pos = rec.m.slice(0, i), before = await ask(pos), wrAfter = await after(pos, rec.m[i]);
      const row = { g, w: rec.w, ai: rec.ai, ply: i, pos, p, boss: rec.m[i], best: before.move, wrBefore: before.wr, wrAfter };
      out.write(JSON.stringify(row) + '\n'); moves++;
      if (before.wr - wrAfter > DROP) blunders.push(row);
    }
  }
  console.log(`graded ${g} games, ${moves} boss moves, ${blunders.length} blunders (drop > ${DROP})`);
  if (RETEST) {
    let fixed = 0, n = 0;
    for (const x of blunders) {
      AI.setMemory({ avoid: {}, hum: {}, streak: 0 }); // site visitor with no own memory: book + opening only
      const mv = AI.bestMove(board(x.pos), x.p, 'boss');
      if (!mv) continue;
      const wr = await after(x.pos, [mv.row, mv.col]); n++;
      if (x.wrBefore - wr <= DROP) fixed++;
      out.write(JSON.stringify({ g: x.g, ply: x.ply, retest: { move: [mv.row, mv.col], wrAfter: wr } }) + '\n');
    }
    console.log(`current boss at those ${n} positions: ${fixed} no longer a blunder (${(100 * fixed / Math.max(1, n)).toFixed(1)}%)`);
  }
  out.end(); e.quit();
})();
