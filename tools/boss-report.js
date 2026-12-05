// Weekly boss check (docs/boss-book.md): how often real users beat the boss, per day, from the sheet rows.
// Run: node tools/boss-report.js rows.json [since="2026-12-04 16:40"]
// rows.json = [[sheetDate, recordJson], ...] (download route: docs/boss-book.md). Only games with MIN_MOVES+ moves count.
// With `since`, also writes rows-since.json (games after that time) for tools/engine/grade-human.js -> fix-book.js.
const fs = require('fs');
const MIN_MOVES = 10;
const [file, since] = process.argv.slice(2);
const when = (d) => { // "2026. 12. 4 오후 2:55:13" (sheet locale) -> Date
  const m = /(\d+)\. (\d+)\. (\d+) (오전|오후) (\d+):(\d+):(\d+)/.exec(d);
  if (!m) return new Date(d);
  const h = +m[5] % 12 + (m[4] === '오후' ? 12 : 0);
  return new Date(+m[1], +m[2] - 1, +m[3], h, +m[6], +m[7]);
};
const rows = JSON.parse(fs.readFileSync(file, 'utf8')).map(([d, j]) => ({ t: when(d), d, j, x: JSON.parse(j) }))
  .filter(r => Array.isArray(r.x.m) && r.x.m.length >= MIN_MOVES);
const day = {};
for (const r of rows) {
  const k = r.t.toLocaleDateString('sv'), o = day[k] || (day[k] = { games: 0, human: 0 });
  o.games++; if (r.x.w && r.x.w !== r.x.ai) o.human++;
}
console.log(`games with ${MIN_MOVES}+ moves: ${rows.length}`);
for (const [k, o] of Object.entries(day)) console.log(`${k}  ${String(o.games).padStart(3)} games, human won ${String(o.human).padStart(3)} (${(100 * o.human / o.games).toFixed(0)}%)`);
if (since) {
  const s = new Date(since), after = rows.filter(r => r.t > s), won = after.filter(r => r.x.w && r.x.w !== r.x.ai).length;
  fs.writeFileSync('rows-since.json', JSON.stringify(after.map(r => [r.d, r.j])));
  console.log(`since ${since}: ${after.length} games, human won ${won}${after.length ? ` (${(100 * won / after.length).toFixed(0)}%)` : ''}; wrote rows-since.json`);
}
