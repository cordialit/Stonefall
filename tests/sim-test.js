/* Headless-Physiktests: Engine ohne Browser gegen synthetische Mini-Szenarien */
'use strict';
const path = require('path');
const E = require(path.join(__dirname, '..', 'js', 'engine.js'));

let failures = 0;
function check(name, cond) {
  if (cond) console.log('  ok  ' + name);
  else { failures++; console.error('  FAIL ' + name); }
}
// row('..O') -> 40-stellige Zeile mit Stahl-Rand; Rest mit Leerraum
const row = (inner) => '#' + String(inner).padEnd(38, ' ').slice(0, 38) + '#';
function mk(innerRows, extra) {
  const map = [row('')];
  for (const r of innerRows) map.push(row(r));
  while (map.length < 21) map.push(row(''));
  map.push('#'.repeat(40));
  return Object.assign({ map, time: 999, diamonds: 1 }, extra || {});
}
function run(g, ms, each) {
  for (let t = 0; t < ms && g.status === 'playing'; t += 16) { E.step(g, 16); if (each) each(g); }
}
function find(g, t) {
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) { const c = g.grid[y][x]; if (c && c.t === t) return c; }
  return null;
}
function findAll(g, t) {
  const out = [];
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) { const c = g.grid[y][x]; if (c && c.t === t) out.push(c); }
  return out;
}
function count(g, t) { return findAll(g, t).length; }

console.log('Physik-Tests ...');

// 1. Fels fällt gerade nach unten bis auf den Stahlboden
{
  const g = E.createGame(mk(['  O', '  ', '  ', ' P              E']), { rng: () => 0.5 });
  run(g, 3000);
  const o = find(g, 'boulder');
  check('Fels fällt bis auf den Boden (y=20)', !!o && o.y === 20 && !o.falling);
}

// 2. Fels rollt seitlich von einem anderen Fels herunter
{
  const g = E.createGame(mk(['  O', '  O', '  ', ' P              E']), { rng: () => 0.5 });
  run(g, 4000);
  const cells = findAll(g, 'boulder');
  check('Oberer Fels rollt ab (nebeneinander auf y=20)', cells.length === 2 && cells.every(c => c.y === 20) && cells[0].x !== cells[1].x);
}

// 3. Fallender Fels (>=2 Felder Fallhöhe) erschlägt Spieler
{
  const g = E.createGame(mk(['  O', '  ', '  P', '                 E'], { diamonds: 99 }), { rng: () => 0.5 });
  run(g, 3000);
  check('Fels nach 2+ Feldern Fallhöhe tödlich', g.status === 'lost' && g.loseReason === 'crushed');
}

// 3c. Fallhöhe < 2: Spieler stützt den Stein, überlebt
{
  const g = E.createGame(mk(['  O', '  P', '                 E'], { diamonds: 99 }), { rng: () => 0.5 });
  run(g, 2000);
  check('Fels nach nur 1 Feld Fallhöhe: Spieler stützt, lebt', g.status === 'playing' && g.player.alive);
}

// 3a. Spieler gräbt sich unter einen ruhenden Stein -> Stein fällt -> Tod (Spieler ist KEINE Stütze)
{
  const g = E.createGame(mk(['  O', '  .', '  P', '                 E'], { diamonds: 99 }), { rng: () => 0.5 });
  E.queueDir(g, 'up'); run(g, 800);
  check('Untergraben (1 Feld Fall): Spieler stützt Stein und lebt', g.status === 'playing' && g.player.alive);
}

// 3b. Fallender Diamant tötet NICHT, sondern wird eingesammelt
{
  const g = E.createGame(mk(['  *', '  P', '                 E'], { diamonds: 99 }), { rng: () => 0.5 });
  run(g, 2000);
  check('Fallender Diamant wird eingesammelt (kein Tod)', g.player.alive && g.diamondsGot === 1 && g.status === 'playing');
}

// 4. Spieler sammelt Diamant, Ausgang öffnet sich, Sieg durch Ausgang
{
  const g = E.createGame(mk(['  *', '  P', '                 E'], { diamonds: 1 }), { rng: () => 0.5 });
  E.queueDir(g, 'up'); run(g, 400);
  check('Diamant gesammelt & Ausgang geöffnet', g.diamondsGot === 1 && g.exitOpen === true);
  for (const d of ['down', 'down']) { E.queueDir(g, d); run(g, 200); }   // y=2 -> y=4
  for (let i = 0; i < 15; i++) { E.queueDir(g, 'right'); run(g, 130); }      // x=3 -> x=18
  E.queueDir(g, 'up'); run(g, 300);                                          // y=4 -> y=3 = Ausgang
  check('Spieler gewinnt durch Ausgang', g.status === 'won');
}

// 5. Schmetterling explodiert zu 9 Diamanten, wenn Fels drauf fällt
{
  const g = E.createGame(mk(['  O', '  T', 'P', '                 E'], { diamonds: 99 }), { rng: () => 0.5 });
  run(g, 3000);
  check('Schmetterling zu >=9 Diamanten', count(g, 'diamond') >= 9);
  check('Spieler lebt (Explosion stoppt Fels)', g.player.alive);
}

// 6. Magische Wand konvertiert fallenden Fels zu Diamant
{
  const g = E.createGame(mk(['  O', '  ', '  M', ' P              E'], { diamonds: 99 }), { rng: () => 0.5 });
  run(g, 4000);
  check('Fels wurde an Magiewand zu Diamant', count(g, 'diamond') >= 1 && count(g, 'boulder') === 0);
}

// 7. Amöbe wächst und wird eingeschlossen -> Diamanten
{
  const g = E.createGame(mk([' AA', ' AA', ' P              E'], { diamonds: 99 }), { rng: () => 0.5 });
  run(g, 2500);
  check('Amöbe wächst in Leerraum', g.amoebaCount > 4 || g.amoebaDone);
  const g2 = E.createGame(mk([' AA', ' AA', ' P              E'], { diamonds: 99 }), { rng: () => 0.5 });
  const put = (x, y) => { g2.grid[y][x] = { t: 'steel', x, y, falling: false, rollDir: 0, dir: 'left', nextMove: 0, rx: x, ry: y, phase: 0 }; };
  for (let x = 1; x <= 4; x++) { put(x, 0); put(x, 3); }
  for (let y = 0; y <= 3; y++) { put(1, y); put(4, y); }
  g2.amoebaCount = count(g2, 'amoeba');
  run(g2, 4000);
  check('Eingeschlossene Amöbe wird zu Diamanten', count(g2, 'amoeba') === 0 && count(g2, 'diamond') >= 4);
}

// 8. Zeitlimit führt zu Niederlage
{
  const g = E.createGame(mk([' P              E'], { time: 1, diamonds: 99 }), { rng: () => 0.5 });
  run(g, 5000);
  check('Zeit abgelaufen -> verloren', g.status === 'lost' && g.loseReason === 'time');
}

// 9. Fels seitlich schiebbar, nicht nach oben
{
  const g = E.createGame(mk([' .PO', '                 E'], { diamonds: 99 }), { rng: () => 0.5 });
  E.queueDir(g, 'right'); run(g, 300);
  const o = find(g, 'boulder');
  check('Fels seitlich geschoben', !!o && o.x === 5 && g.player.x === 4);
  const g2 = E.createGame(mk(['  O', '  P', '                 E'], { diamonds: 99 }), { rng: () => 0.5 });
  E.queueDir(g2, 'up'); run(g2, 300);
  const o2 = find(g2, 'boulder');
  check('Fels nicht nach oben schiebbar (Spieler bleibt y=2)', !!o2 && g2.player.y === 2);
}

// 10. Feuerfliege tötet bei Berührung
{
  const g = E.createGame(mk(['  F', '  P', '                 E'], { diamonds: 99 }), { rng: () => 0.99 });
  E.queueDir(g, 'up'); run(g, 400);
  check('Berührung mit Feuerfliege tötet', g.status === 'lost');
}

// 11. Alle echten Level: 20s-Simulation ohne Crash
{
  const { LEVELS } = require(path.join(__dirname, '..', 'js', 'levels.js'));
  let ok = 0;
  const dirs = ['up', 'down', 'left', 'right'];
  for (const lv of LEVELS) {
    const g = E.createGame(lv, { rng: () => 0.5 });
    let i = 0;
    for (let t = 0; t < 20000 && g.status === 'playing'; t += 16) {
      if (t % 500 < 16) E.queueDir(g, dirs[i++ % 4]);
      E.step(g, 16);
      E.consumeEvents(g);
    }
    ok++;
  }
  check('Alle ' + LEVELS.length + ' Level 20s simulierbar ohne Crash', ok === LEVELS.length);
}

console.log('\n' + (failures ? failures + ' FEHLER' : 'Alle Physiktests bestanden'));
process.exit(failures ? 1 : 0);
