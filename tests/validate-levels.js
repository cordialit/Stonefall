/* Level-Validierung: Dimensionen, Zeichen, Start/Ausgang, Erreichbarkeit, Diamanten-Bestand */
'use strict';
const path = require('path');
const Engine = require(path.join(__dirname, '..', 'js', 'engine.js'));
const { LEVELS } = require(path.join(__dirname, '..', 'js', 'levels.js'));

let errors = 0;
function err(msg) { errors++; console.error('  FEHLER: ' + msg); }

// Flood-Fill ab P durch für den Spieler passierbare Zellen (ohne Schwerkraft – konservativ für "erreichbar")
function reachable(level) {
  const rows = level.map;
  const seen = new Set();
  let start = null, exit = null;
  const passable = (ch) => ch === ' ' || ch === '.' || ch === '*' || ch === 'P' || ch === 'E' || ch === 'A';
  for (let y = 0; y < rows.length; y++) for (let x = 0; x < rows[y].length; x++) {
    if (rows[y][x] === 'P') start = [x, y];
    if (rows[y][x] === 'E') exit = [x, y];
  }
  const q = [start];
  seen.add(start.join(','));
  while (q.length) {
    const [x, y] = q.pop();
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      const nx = x + dx, ny = y + dy;
      if (ny < 0 || ny >= rows.length || nx < 0 || nx >= rows[ny].length) continue;
      const k = nx + ',' + ny;
      if (seen.has(k) || !passable(rows[ny][nx])) continue;
      seen.add(k); q.push([nx, ny]);
    }
  }
  // Diamanten nur zaehlen, wenn erreichbar; Feinde/Felsen/Magie zaehlen global (nutzbare Mechaniken)
  let diamonds = 0, butterflies = 0, fireflies = 0, boulders = 0, amoeba = 0, magic = 0;
  for (let y = 0; y < rows.length; y++) for (let x = 0; x < rows[y].length; x++) {
    const ch = rows[y][x];
    if (ch === '*') { if (seen.has(x + ',' + y)) diamonds++; }
    else if (ch === 'T') butterflies++;
    else if (ch === 'F') fireflies++;
    else if (ch === 'O') boulders++;
    else if (ch === 'A') { if (seen.has(x + ',' + y)) amoeba++; else amoeba++; }
    else if (ch === 'M') magic++;
  }
  return { diamonds, butterflies, fireflies, boulders, amoeba, magic, exitReachable: exit ? seen.has(exit.join(',')) : false };
}

console.log('Validiere ' + LEVELS.length + ' Level ...\n');
if (LEVELS.length < 25) err('Weniger als 25 Level!');

LEVELS.forEach((lv, i) => {
  const n = i + 1;
  let bad = false;
  const fail = (m) => { bad = true; err('Level ' + n + ' "' + lv.name + '": ' + m); };
  try { Engine.createGame(lv, { rng: () => 0.5 }); }
  catch (e) { fail('Engine-Parse: ' + e.message); }

  if (lv.map.length !== Engine.H) fail('Höhe ist ' + lv.map.length + ', erwartet ' + Engine.H);
  lv.map.forEach((row, y) => {
    if (row.length !== Engine.W) fail('Zeile ' + y + ' Länge ' + row.length + ' != ' + Engine.W);
  });
  const counts = { P: 0, E: 0 };
  lv.map.forEach(r => { for (const ch of r) { if (ch === 'P' || ch === 'E') counts[ch]++; } });
  if (counts.P !== 1) fail('genau 1x P erwartet, gefunden ' + counts.P);
  if (counts.E !== 1) fail('genau 1x E erwartet, gefunden ' + counts.E);
  if (!(lv.diamonds > 0)) fail('diamonds-Anforderung fehlt/0');
  if (!(lv.time >= 30)) fail('Zeit zu knapp: ' + lv.time);

  const r = reachable(lv);
  const potential = r.diamonds + r.butterflies * 9 + (r.magic > 0 ? r.boulders : 0) + (r.amoeba > 0 ? Math.min(r.amoeba * 3, 40) : 0);
  console.log(
    'Level ' + String(n).padStart(2) + ' "' + lv.name + '" | Zeit ' + lv.time +
    's | nötig ' + lv.diamonds + ' | Dia ' + r.diamonds + ', Schmett ' +
    r.butterflies + ', Feuerfl ' + r.fireflies + ', Felsen ' + r.boulders + ', Amöbe ' +
    r.amoeba + ', Magie ' + r.magic + ' | Ausgang erreichbar: ' + (r.exitReachable ? 'ja' : 'NEIN') +
    ' | Potenzial ~' + potential
  );
  if (!r.exitReachable) fail('Ausgang nicht erreichbar (Flood-Fill ohne Physik)');
  if (lv.diamonds > potential) fail('Anforderung ' + lv.diamonds + ' übersteigt Potenzial ' + potential);
  if (lv.diamonds > r.diamonds + r.butterflies * 9 && r.amoeba === 0 && r.boulders === 0)
    console.log('  Hinweis: Level ' + n + ' braucht evtl. Feind-Kills/Magie (ok, wenn gewollt)');
  if (!bad && r.diamonds === 0 && lv.diamonds > 0 && r.butterflies === 0 && r.amoeba === 0)
    fail('keine Diamanten und keine Quelle vorhanden');
});

console.log('\n' + (errors ? errors + ' FEHLER gefunden' : 'Alle Level OK'));
process.exit(errors ? 1 : 0);
