/* Stonefall – Engine: reine Spiellogik (läuft in Browser & Node, keine DOM-Abhängigkeiten) */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SFEngine = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const W = 40, H = 22;

  // Timing (ms) – Spieler ist etwas schneller als fallende Steine (klassisch: gleich schnell, seitlich entkommen)
  const T = {
    player: 95,
    fall: 125,
    enemy: 150,
    amoeba: 240,
    magicDefault: 8000,
    amoebaGrowTime: 45000,
  };

  const TILE = {
    EMPTY: 'empty', DIRT: 'dirt', STEEL: 'steel', BRICK: 'brick',
    BOULDER: 'boulder', DIAMOND: 'diamond', MAGIC: 'magic', EXIT: 'exit',
    AMOEBA: 'amoeba', FIREFLY: 'firefly', BUTTERFLY: 'butterfly', PLAYER: 'player',
  };

  const CHAR_MAP = {
    ' ': TILE.EMPTY, '.': TILE.DIRT, '#': TILE.STEEL, 'B': TILE.BRICK,
    'O': TILE.BOULDER, '*': TILE.DIAMOND, 'M': TILE.MAGIC, 'E': TILE.EXIT,
    'A': TILE.AMOEBA, 'F': TILE.FIREFLY, 'T': TILE.BUTTERFLY,
  };

  const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  const OPP = { up: 'down', down: 'up', left: 'right', right: 'left' };

  function makeCell(t, x, y) {
    return { t, x, y, falling: false, fallDist: 0, rollDir: 0, dir: 'left', nextMove: 0, rx: x, ry: y, phase: Math.random() * Math.PI * 2 };
  }

  // Treffer auf den Spieler: 'crush' (tödlich ab >=2 Feldern Fallhöhe inkl. ausstehendem Schritt),
  // 'support' (Spieler stützt), 'diamond' (einsammeln)
  function playerHitKind(c, pending) {
    if (c.t === TILE.DIAMOND) return 'diamond';
    return (c.fallDist + (pending || 0)) >= 2 ? 'crush' : 'support';
  }

  function parseLevel(def) {
    const rows = def.map;
    if (rows.length !== H) throw new Error('Level braucht ' + H + ' Zeilen, hat ' + rows.length);
    const grid = [];
    let player = null, exit = null;
    for (let y = 0; y < H; y++) {
      if (rows[y].length !== W) throw new Error('Zeile ' + y + ' muss ' + W + ' Zeichen haben, hat ' + rows[y].length);
      grid.push([]);
      for (let x = 0; x < W; x++) {
        const ch = rows[y][x];
        if (ch === 'P') { grid[y].push(null); player = { x, y }; continue; }
        const t = CHAR_MAP[ch];
        if (t === undefined) throw new Error('Unbekanntes Zeichen "' + ch + '" bei ' + x + ',' + y);
        if (t === TILE.EMPTY) grid[y].push(null);
        else {
          const c = makeCell(t, x, y);
          if (t === TILE.EXIT) exit = c;
          grid[y].push(c);
        }
      }
    }
    if (!player) throw new Error('Level braucht genau einen Spieler-Start (P)');
    if (!exit) throw new Error('Level braucht einen Ausgang (E)');
    return { grid, player, exit };
  }

  function createGame(def, opts) {
    opts = opts || {};
    const parsed = parseLevel(def);
    const g = {
      def,
      w: W, h: H,
      grid: parsed.grid,
      player: {
        x: parsed.player.x, y: parsed.player.y,
        rx: parsed.player.x, ry: parsed.player.y,
        alive: true, dir: 'down', nextMove: 0, moving: 0, dead: 0,
      },
      exit: parsed.exit,
      exitOpen: false,
      diamondsNeeded: def.diamonds,
      diamondsGot: 0,
      diamondValue: def.diamondValue || 10,
      timeLeft: def.time,
      timeMax: def.time,
      score: opts.score || 0,
      status: 'playing', // playing | won | lost
      loseReason: '',
      events: [],          // Event-Queue für Renderer/Audio: {type, x, y, ...}
      magicActive: false,
      magicTimer: 0,
      amoebaCount: 0,
      amoebaAge: 0,
      amoebaDone: false,
      elapsed: 0,
      rng: opts.rng || Math.random,
      shake: 0,
    };
    g.grid.forEach(row => row.forEach(c => { if (c) countSpecial(g, c); }));
    g.exit.open = false;
    return g;
  }

  function countSpecial(g, c) {
    if (c.t === TILE.AMOEBA) g.amoebaCount++;
  }

  function cell(g, x, y) {
    if (x < 0 || y < 0 || x >= g.w || y >= g.h) return { t: TILE.STEEL, x, y };
    return g.grid[y][x];
  }
  function setCell(g, x, y, c) { g.grid[y][x] = c; if (c) { c.x = x; c.y = y; } }
  function ev(g, type, x, y, extra) { const e = Object.assign({ type, x, y }, extra || {}); g.events.push(e); return e; }

  function isSolidForFall(t) { // wird von unten getragen (kein Rollen)
    return t === TILE.STEEL || t === TILE.DIRT || t === TILE.AMOEBA || t === TILE.EXIT;
  }
  function isRoundTop(t) { // Stein rollt seitlich herunter
    return t === TILE.BOULDER || t === TILE.DIAMOND || t === TILE.BRICK;
  }
  function magicBlocks(g) { return !g.magicActive; }

  function explodeInto(g, cx, cy, t) {
    if (g.player.alive && Math.abs(g.player.x - cx) <= 1 && Math.abs(g.player.y - cy) <= 1) killPlayer(g, 'blast');
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= g.w || ny >= g.h) continue;
      const c = cell(g, nx, ny);
      if (c && (c.t === TILE.STEEL || c.t === TILE.EXIT || c.t === TILE.MAGIC)) continue;
      if (c && c.t === TILE.AMOEBA) { g.amoebaCount--; }
      setCell(g, nx, ny, t === TILE.EMPTY ? null : makeCell(t, nx, ny));
    }
  }

  function killPlayer(g, reason) {
    if (!g.player.alive) return;
    g.player.alive = false;
    g.player.dead = 1;
    g.status = 'lost';
    g.loseReason = reason;
    g.shake = Math.max(g.shake, 10);
    ev(g, 'die', g.player.x, g.player.y, { reason });
  }

  function moveEntityDown(g, c) {
    const nx = c.x, ny = c.y + 1;
    const target = cell(g, nx, ny);
    if (!target) {
      if (g.player.alive && g.player.x === nx && g.player.y === ny) {
        const kind = playerHitKind(c, 1);
        if (kind === 'diamond') { setCell(g, c.x, c.y, null); collectDiamond(g, nx, ny); return true; }
        if (kind === 'crush') {
          setCell(g, c.x, c.y, null); setCell(g, nx, ny, c); c.falling = false;
          killPlayer(g, 'crushed');
          return true;
        }
        c.falling = false; // Spieler stützt den Stein: Stein bleibt liegen, kein Tod
        return true;
      }
      setCell(g, c.x, c.y, null); setCell(g, nx, ny, c); c.falling = true; c.fallDist++;
      return true;
    }
    if (target.t === TILE.MAGIC) {
      if (g.magicActive) {
        // konvertiert und fällt durch die Wand hindurch (Wand bleibt stehen)
        const nt = c.t === TILE.BOULDER ? TILE.DIAMOND : TILE.BOULDER;
        setCell(g, c.x, c.y, null);
        ev(g, 'magic', nx, ny, { to: nt });
        let ty = ny;
        for (;;) {
          const below = cell(g, nx, ty + 1);
          if (!below) { const nc = makeCell(nt, nx, ty + 1); nc.falling = true; nc.fallDist = c.fallDist + (ty + 1 - c.y); setCell(g, nx, ty + 1, nc); return true; }
          if (below.t === TILE.MAGIC && g.magicActive) { ty++; continue; }
          if (below.t === TILE.FIREFLY || below.t === TILE.BUTTERFLY) {
            const intoD = below.t === TILE.BUTTERFLY;
            setCell(g, nx, ty + 1, null);
            if (intoD) { explodeInto(g, nx, ty + 1, TILE.DIAMOND); ev(g, 'explode', nx, ty + 1, { kind: 'butterfly' }); }
            else { explodeInto(g, nx, ty + 1, TILE.EMPTY); ev(g, 'explode', nx, ty + 1, { kind: 'firefly' }); }
            g.shake = Math.max(g.shake, 14);
            ev(g, 'boom', nx, ty + 1, { big: true });
            return true;
          }
          if (g.player.alive && g.player.x === nx && g.player.y === ty + 1) {
            if (nt === TILE.DIAMOND) { collectDiamond(g, nx, ty + 1); return true; }
            const dist = c.fallDist + (ty + 1 - c.y);
            const nc = makeCell(nt, c.x, c.y); nc.falling = false; nc.fallDist = dist;
            if (dist >= 2) { setCell(g, c.x, c.y, nc); killPlayer(g, 'crushed'); return true; }
            setCell(g, c.x, c.y, nc); // Stützen
            return true;
          }
          // landet auf der magischen Wand (belegt deren Zelle nicht, bleibt darüber stehen)
          const nc = makeCell(nt, c.x, c.y); nc.falling = false;
          setCell(g, c.x, c.y, nc);
          return true;
        }
      }
      return false; // inaktive magische Wand hält wie Stahl
    }
    if (target.t === TILE.FIREFLY || target.t === TILE.BUTTERFLY) {
      const intoD = target.t === TILE.BUTTERFLY;
      setCell(g, nx, ny, null);
      setCell(g, c.x, c.y, null);
      if (intoD) { explodeInto(g, nx, ny, TILE.DIAMOND); ev(g, 'explode', nx, ny, { kind: 'butterfly' }); }
      else { explodeInto(g, nx, ny, TILE.EMPTY); ev(g, 'explode', nx, ny, { kind: 'firefly' }); }
      g.shake = Math.max(g.shake, 14);
      ev(g, 'boom', nx, ny, { big: true });
      return true;
    }
    // Spieler wird getroffen, sobald fallender Stein seine Zelle erreicht
    if (g.player.alive && g.player.x === nx && g.player.y === ny) {
      const kind = playerHitKind(c, 1);
      if (kind === 'diamond') { setCell(g, c.x, c.y, null); collectDiamond(g, nx, ny); return true; }
      if (kind === 'crush') {
        setCell(g, c.x, c.y, null); setCell(g, nx, ny, c); c.falling = false;
        killPlayer(g, 'crushed');
        return true;
      }
      c.falling = false; // Stützen: kein Tod bei Fallhöhe < 2
      return true;
    }
    return false;
  }

  function collectDiamond(g, x, y) {
    g.diamondsGot++;
    g.score += g.diamondValue;
    ev(g, 'diamond', x, y);
    if (g.diamondsGot >= g.diamondsNeeded) openExit(g);
  }

  function tryRoll(g, c) {
    const below = cell(g, c.x, c.y + 1);
    if (!below || !(isRoundTop(below.t) || below.t === TILE.BRICK)) return false;
    if (below.t === TILE.MAGIC && magicBlocks(g)) return false;
    const trySide = (dx) => {
      const side = cell(g, c.x + dx, c.y);
      const diag = cell(g, c.x + dx, c.y + 1);
      return (!side || side.t === TILE.EMPTY) && (!diag || diag.t === TILE.EMPTY);
    };
    let dx = 0;
    if (c.rollDir !== 0 && trySide(c.rollDir)) dx = c.rollDir;
    else if (trySide(-1)) dx = -1;
    else if (trySide(1)) dx = 1;
    else { c.falling = false; return false; }
    c.rollDir = dx;
    const nx = c.x + dx, ny = c.y;
    const target = cell(g, nx, ny);
    if (target && target.t === TILE.FIREFLY || target && target.t === TILE.BUTTERFLY) {
      // rollt in Gegner hinein -> Explosion
      const intoD = target.t === TILE.BUTTERFLY;
      setCell(g, c.x, c.y, null); setCell(g, nx, ny, null);
      if (intoD) { explodeInto(g, nx, ny, TILE.DIAMOND); ev(g, 'explode', nx, ny, { kind: 'butterfly' }); }
      else { explodeInto(g, nx, ny, TILE.EMPTY); ev(g, 'explode', nx, ny, { kind: 'firefly' }); }
      g.shake = Math.max(g.shake, 12);
      ev(g, 'boom', nx, ny, { big: true });
      return true;
    }
    if (g.player.alive && g.player.x === nx && g.player.y === ny) {
      const kind = playerHitKind(c, 0);
      if (kind === 'diamond') { setCell(g, c.x, c.y, null); collectDiamond(g, nx, ny); return true; }
      if (kind === 'crush') {
        setCell(g, c.x, c.y, null); setCell(g, nx, ny, c); c.falling = false;
        killPlayer(g, 'crushed');
        return true;
      }
      return false; // gerollter Stein mit Fallhöhe < 2: Spieler blockt, kein Tod
    }
    if (target) return false;
    setCell(g, c.x, c.y, null); setCell(g, nx, ny, c);
    return true;
  }

  function gravityTick(g, c) {
    if (c.t !== TILE.BOULDER && c.t !== TILE.DIAMOND) return;
    const below = cell(g, c.x, c.y + 1);
    if (!below || below.t === TILE.EMPTY) {
      if (!c.falling) c.fallDist = 0; // neuer Fall beginnt
      moveEntityDown(g, c); return;
    }
    if (below.t === TILE.MAGIC) {
      if (g.magicActive) { if (!c.falling) c.fallDist = 0; moveEntityDown(g, c); return; }
      if (c.falling) { // fallender Stein schlägt die Wand ein und aktiviert sie
        g.magicActive = true;
        g.magicTimer = g.def.magicTime || T.magicDefault;
        ev(g, 'magicOn', c.x, c.y + 1);
        moveEntityDown(g, c);
        return;
      }
      c.falling = false; return;
    }
    if (isSolidForFall(below.t)) { c.falling = false; return; }
    if (isRoundTop(below.t)) { tryRoll(g, c); return; }
    // Gegner oder Spieler direkt darunter wird beim Fallen getroffen (siehe moveEntityDown)
    if (below.t === TILE.FIREFLY || below.t === TILE.BUTTERFLY || (g.player.alive && g.player.x === c.x && g.player.y === c.y + 1)) {
      if (!c.falling) c.fallDist = 0;
      moveEntityDown(g, c); return;
    }
    c.falling = false;
  }

  function enemyFreeDirs(g, c) {
    const free = [];
    for (const d of ['up', 'down', 'left', 'right']) {
      const [dx, dy] = DIRS[d];
      const t = cell(g, c.x + dx, c.y + dy);
      if (!t || t.t === TILE.EMPTY) free.push(d);
    }
    return free;
  }

  function enemyTick(g, c) {
    const [dx, dy] = DIRS[c.dir];
    let t = cell(g, c.x + dx, c.y + dy);
    let dir = c.dir;
    if (t && t.t !== TILE.EMPTY) {
      const free = enemyFreeDirs(g, c);
      if (!free.length) { c.dir = OPP[c.dir]; return; }
      // Geradeaus bevorzugt, sonst zufällige freie Richtung
      if (!free.includes(c.dir)) {
        dir = free[Math.floor(g.rng() * free.length)];
      }
      c.dir = dir;
    } else {
      // manchmal Richtung wechseln (zufälliges Umherirren wie im Original)
      if (g.rng() < 0.25) {
        const free = enemyFreeDirs(g, c);
        if (free.length > 1) dir = free[Math.floor(g.rng() * free.length)];
        c.dir = dir;
      }
    }
    const [mx, my] = DIRS[c.dir];
    const target = cell(g, c.x + mx, c.y + my);
    if (!target || target.t !== TILE.EMPTY) return;
    if (g.player.alive && g.player.x === c.x + mx && g.player.y === c.y + my) {
      killPlayer(g, c.t === TILE.FIREFLY ? 'firefly' : 'butterfly');
      return;
    }
    setCell(g, c.x, c.y, null); setCell(g, c.x + mx, c.y + my, c);
    if (g.player.alive && g.player.x === c.x && g.player.y === c.y) killPlayer(g, 'touch');
  }

  function amoebaTick(g) {
    if (g.amoebaDone) return;
    g.amoebaAge += T.amoeba;
    if (g.amoebaAge >= T.amoebaGrowTime) { g.amoebaDone = true; ev(g, 'amoebaStop'); return; }
    // alle Amöben-Zellen wachsen (von unten nach oben, damit Ketten klappen)
    const cells = [];
    for (let y = g.h - 1; y >= 0; y--) for (let x = 0; x < g.w; x++) {
      const c = g.grid[y][x];
      if (c && c.t === TILE.AMOEBA) cells.push(c);
    }
    let grew = false;
    for (const c of cells) {
      const opts = [];
      for (const d of ['up', 'down', 'left', 'right']) {
        const [dx, dy] = DIRS[d];
        const t = cell(g, c.x + dx, c.y + dy);
        if (t && (t.t === TILE.DIRT || t.t === TILE.EMPTY)) opts.push([c.x + dx, c.y + dy]);
      }
      if (opts.length) {
        const [nx, ny] = opts[Math.floor(g.rng() * opts.length)];
        setCell(g, nx, ny, makeCell(TILE.AMOEBA, nx, ny));
        g.amoebaCount++;
        grew = true;
      }
    }
    if (!grew && g.amoebaCount > 0) {
      // eingeschlossen -> erstickt -> wird zu Diamanten
      for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
        const c = g.grid[y][x];
        if (c && c.t === TILE.AMOEBA) setCell(g, x, y, makeCell(TILE.DIAMOND, x, y));
      }
      g.amoebaCount = 0;
      g.amoebaDone = true;
      ev(g, 'amoebaDiamonds');
      ev(g, 'boom', g.w / 2, g.h / 2, { big: false });
    }
  }

  function openExit(g) {
    if (g.exitOpen) return;
    g.exitOpen = true;
    g.exit.open = true;
    ev(g, 'exitOpen', g.exit.x, g.exit.y);
  }

  function playerMove(g, dir) {
    const p = g.player;
    if (!p.alive || g.status !== 'playing') return false;
    const [dx, dy] = DIRS[dir];
    p.dir = dir;
    const nx = p.x + dx, ny = p.y + dy;
    const t = cell(g, nx, ny);
    if (!t || t.t === TILE.EMPTY) {
      p.x = nx; p.y = ny; p.moving = 1;
      return true;
    }
    switch (t.t) {
      case TILE.DIRT:
        setCell(g, nx, ny, null);
        p.x = nx; p.y = ny; p.moving = 1;
        ev(g, 'dig', nx, ny);
        return true;
      case TILE.DIAMOND: {
        setCell(g, nx, ny, null);
        p.x = nx; p.y = ny; p.moving = 1;
        collectDiamond(g, nx, ny);
        return true;
      }
      case TILE.BOULDER: {
        if (t.falling) return false;
        const bx = nx + dx, by = ny + dy;
        const beyond = cell(g, bx, by);
        if ((!beyond || beyond.t === TILE.EMPTY) && dx !== 0) {
          setCell(g, nx, ny, null);
          setCell(g, bx, by, t);
          t.falling = false; t.rollDir = 0;
          p.x = nx; p.y = ny; p.moving = 1;
          ev(g, 'push', bx, by);
          return true;
        }
        return false;
      }
      case TILE.EXIT:
        if (g.exitOpen) { p.x = nx; p.y = ny; g.status = 'won'; ev(g, 'win', nx, ny); return true; }
        return false;
      case TILE.FIREFLY:
      case TILE.BUTTERFLY:
        killPlayer(g, t.t);
        return false;
      default:
        return false; // Stahl, Ziegel, Amöbe, inaktive Magiewand
    }
  }

  // Ein Simulationsschritt mit dt in ms
  function step(g, dt) {
    if (g.status !== 'playing') { g.elapsed += dt; drain(g); return g; }
    g.elapsed += dt;
    g.timeLeft -= dt / 1000;
    if (g.timeLeft <= 0) {
      g.timeLeft = 0;
      g.status = 'lost'; g.loseReason = 'time';
      ev(g, 'die', g.player.x, g.player.y, { reason: 'time' });
      drain(g); return g;
    }
    if (g.magicActive) {
      g.magicTimer -= dt;
      if (g.magicTimer <= 0) { g.magicActive = false; ev(g, 'magicOff'); }
    }

    const p = g.player;
    if (p.alive && p.nextMove <= g.elapsed) {
      if (p.queuedDir) {
        if (playerMove(g, p.queuedDir)) p.nextMove = g.elapsed + T.player;
        else p.nextMove = g.elapsed + 40; // Blockade: kurzer Retry
        p.queuedDir = null;
      }
    }

    // Schwerkraft: von unten nach oben scannen
    for (let y = g.h - 1; y >= 0; y--) {
      for (let x = 0; x < g.w; x++) {
        const c = g.grid[y][x];
        if (!c) continue;
        if (c.t === TILE.BOULDER || c.t === TILE.DIAMOND) {
          if (g.elapsed >= c.nextMove) {
            gravityTick(g, c);
            c.nextMove = g.elapsed + T.fall;
          }
        } else if (c.t === TILE.FIREFLY || c.t === TILE.BUTTERFLY) {
          if (g.elapsed >= c.nextMove) {
            enemyTick(g, c);
            c.nextMove = g.elapsed + T.enemy;
          }
        }
      }
    }
    if (g.amoebaCount > 0 && g.elapsed >= (g.amoebaNext || 0)) {
      amoebaTick(g);
      g.amoebaNext = g.elapsed + T.amoeba;
    }
    drain(g);
    return g;
  }

  function drain(g) { /* Events werden vom Aufrufer konsumiert */ }

  function queueDir(g, dir) {
    if (g && g.player && g.player.alive) g.player.queuedDir = dir;
  }

  function consumeEvents(g) {
    const e = g.events; g.events = []; return e;
  }

  return {
    W, H, T, TILE, DIRS,
    createGame, step, queueDir, consumeEvents, cell, playerMove,
  };
});
