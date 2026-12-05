/* Bot-Test: Ein einfacher Greedy-Bot spielt echte Level durch.
   Ziel: Nachweis, dass die Level prinzipiell lösbar sind. */
'use strict';
const path = require('path');
const E = require(path.join(__dirname, '..', 'js', 'engine.js'));
const { LEVELS } = require(path.join(__dirname, '..', 'js', 'levels.js'));

// BFS-Pfad vom Spieler zu einem Ziel, gefährliche Zellen meiden
function bfsPath(g, targets) {
  const p = g.player;
  const danger = new Set();
  // Zellen, in die gleich ein Stein fällt, meiden
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
    const c = g.grid[y][x];
    if (!c) continue;
    if ((c.t === 'boulder' || c.t === 'diamond')) {
      const below = E.cell(g, x, y + 1);
      if (!below || below.t === 'empty') danger.add(x + ',' + (y + 1));
      // Zelle direkt unter einem Stein ist riskant (Graben löst Fall aus)
      danger.add(x + ',' + (y + 1));
      danger.add(x + ',' + (y + 2));
    }
    if (c.t === 'firefly' || c.t === 'butterfly') {
      danger.add(x + ',' + y);
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => danger.add((x + dx) + ',' + (y + dy)));
    }
  }
  const pass = (x, y) => {
    const c = E.cell(g, x, y);
    if (!c) return true;
    return c.t === 'empty' || c.t === 'dirt' || c.t === 'diamond' || (c.t === 'exit' && g.exitOpen) || c.t === 'amoeba';
  };
  const start = p.x + ',' + p.y;
  const prev = new Map([[start, null]]);
  const q = [[p.x, p.y]];
  while (q.length) {
    const [x, y] = q.shift();
    if (targets.has(x + ',' + y) && !(x === p.x && y === p.y)) {
      const pathArr = [];
      let cur = x + ',' + y;
      while (cur && cur !== start) { const [cx, cy] = cur.split(',').map(Number); pathArr.unshift([cx, cy]); cur = prev.get(cur); }
      return pathArr;
    }
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      const nx = x + dx, ny = y + dy, k = nx + ',' + ny;
      if (prev.has(k) || !pass(nx, ny)) continue;
      if (danger.has(k) && !(targets.has(k))) continue;
      prev.set(k, x + ',' + y);
      q.push([nx, ny]);
    }
  }
  return null;
}

function playLevel(idx, maxMs) {
  const g = E.createGame(LEVELS[idx], { rng: Math.random });
  const dirs = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  let ms = 0;
  while (g.status === 'playing' && ms < maxMs) {
    E.step(g, 16); ms += 16;
    E.consumeEvents(g);
    if (g.status !== 'playing') break;
    if (ms % 120 < 16) {
      let targets = new Set();
      const needMore = g.diamondsGot < g.diamondsNeeded;
      for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
        const c = g.grid[y][x];
        if (c && c.t === 'diamond' && needMore) targets.add(x + ',' + y);
        if (c && c.t === 'exit' && g.exitOpen) targets.add(x + ',' + y);
      }
      if (!targets.size && !needMore) { /* Ausgang suchen */ }
      if (!needMore) {
        targets = new Set();
        targets.add(g.exit.x + ',' + g.exit.y);
      }
      const pathArr = bfsPath(g, targets);
      if (pathArr && pathArr.length) {
        const [nx, ny] = pathArr[0];
        const dx = nx - g.player.x, dy = ny - g.player.y;
        const d = dx === 1 ? 'right' : dx === -1 ? 'left' : dy === 1 ? 'down' : 'up';
        E.queueDir(g, d);
      }
    }
  }
  return g;
}

const toTest = process.argv[2] ? [Number(process.argv[2]) - 1] : [0, 1, 2, 3, 6, 9, 11];
let wins = 0;
for (const i of toTest) {
  const g = playLevel(i, (LEVELS[i].time + 10) * 1000);
  const ok = g.status === 'won';
  if (ok) wins++;
  console.log((ok ? '  ok  ' : '  FAIL ') + 'Level ' + (i + 1) + ' "' + LEVELS[i].name + '": Status=' + g.status +
    ', Diamanten ' + g.diamondsGot + '/' + g.diamondsNeeded + ', Restzeit ' + Math.ceil(g.timeLeft) + 's');
}
console.log(wins + '/' + toTest.length + ' Level vom Bot gewonnen');
process.exit(wins === toTest.length ? 0 : 1);
