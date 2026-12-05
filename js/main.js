/* Stonefall – Hauptlogik: Spielzustände, HUD, Persistenz, Game-Loop */
(function () {
  'use strict';
  const E = window.SFEngine, LEVELS = window.SFLevels.LEVELS;
  const Audio = window.SFAudio, Render = window.SFRender, Input = window.SFInput;

  const canvas = document.getElementById('game');
  const renderer = Render.create(canvas);
  const $ = (id) => document.getElementById(id);

  const store = {
    get(k, d) { try { const v = localStorage.getItem('stonefall_' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('stonefall_' + k, JSON.stringify(v)); } catch (e) { /* privatmodus */ } },
  };

  const state = {
    mode: 'menu', // menu | playing | paused | over
    levelIndex: 0,
    game: null,
    score: 0,
    lives: 3,
    unlocked: store.get('unlocked', 0),
    highscore: store.get('highscore', 0),
    music: store.get('music', true),
    sfx: store.get('sfx', true),
    lastTickSecond: -1,
  };
  Audio.musicOn = state.music; Audio.sfxOn = state.sfx;

  const panels = ['menu', 'levelselect', 'howto', 'paused', 'message'];
  function showPanel(id) {
    panels.forEach(p => $(p).classList.toggle('hidden', p !== id));
    $('overlay').classList.toggle('hidden', !id);
    $('hud').classList.toggle('hidden', !(id === null && state.mode === 'playing'));
    $('dpad').classList.toggle('hidden', !(id === null && state.mode === 'playing'));
  }
  function toMenu() {
    state.mode = 'menu';
    $('menu-highscore').textContent = state.highscore;
    showPanel('menu');
  }

  function startLevel(i) {
    state.levelIndex = i;
    state.game = E.createGame(LEVELS[i], { score: state.score, rng: Math.random });
    state.mode = 'playing';
    state.lastTickSecond = -1;
    showPanel(null);
    Audio.resume(); Audio.startMusic();
  }

  function updateHUD() {
    const g = state.game;
    if (!g) return;
    $('hud-diamonds').textContent = g.diamondsGot + '/' + g.diamondsNeeded;
    const t = Math.ceil(g.timeLeft);
    const timeEl = $('hud-time');
    timeEl.textContent = t;
    timeEl.classList.toggle('low', t <= 10 && g.status === 'playing');
    $('hud-score').textContent = g.score;
    $('hud-level').textContent = (state.levelIndex + 1) + '/' + LEVELS.length;
  }

  function handleEvents(events) {
    for (const e of events) {
      switch (e.type) {
        case 'dig': Audio.sfx('dig'); renderer.spawn('dig', e.x, e.y); break;
        case 'diamond': Audio.sfx('diamond'); renderer.spawn('diamond', e.x, e.y); break;
        case 'push': Audio.sfx('push'); break;
        case 'explode': case 'boom': Audio.sfx('explode'); renderer.spawn('boom', e.x, e.y); renderer.shake = Math.max(renderer.shake, 12); break;
        case 'die': Audio.sfx('die'); renderer.spawn('die', e.x, e.y); break;
        case 'win': Audio.sfx('win'); break;
        case 'exitOpen': Audio.sfx('exitOpen'); renderer.spawn('diamond', e.x, e.y); break;
        case 'magic': case 'magicOn': Audio.sfx('magic'); renderer.spawn('magic', e.x, e.y); break;
        case 'amoebaDiamonds': Audio.sfx('amoeba'); break;
      }
    }
  }

  function levelComplete() {
    const g = state.game;
    const bonus = Math.ceil(g.timeLeft) * 5;
    g.score += bonus;
    state.score = g.score;
    if (state.score > state.highscore) { state.highscore = state.score; store.set('highscore', state.highscore); }
    if (state.levelIndex + 1 > state.unlocked && state.unlocked < LEVELS.length - 1) {
      state.unlocked = state.levelIndex + 1; store.set('unlocked', state.unlocked);
    }
    const isLast = state.levelIndex === LEVELS.length - 1;
    $('msg-title').textContent = isLast ? '🏆 STONEFALL GESCHAFFT!' : 'Level ' + (state.levelIndex + 1) + ' geschafft!';
    $('msg-body').innerHTML = 'Punkte: <b>' + g.score + '</b> (Zeitbonus +' + bonus + ')<br>' +
      'Diamanten: ' + g.diamondsGot + '/' + g.diamondsNeeded + ' · Restzeit: ' + Math.ceil(g.timeLeft) + 's';
    $('btn-next').style.display = isLast ? 'none' : '';
    state.mode = 'over';
    showPanel('message');
    if (isLast) Audio.sfx('win');
  }

  function levelFailed() {
    const g = state.game;
    state.lives--;
    Audio.sfx('lose');
    if (state.lives <= 0) {
      state.score = 0; state.lives = 3;
      $('msg-title').textContent = '💀 Game Over';
      $('msg-body').textContent = 'Der Schacht hat dich verschlungen. Level ' + (state.levelIndex + 1) + ' – versuch es erneut!';
      $('btn-next').style.display = 'none';
    } else {
      $('msg-title').textContent = '💥 Verloren!';
      $('msg-body').textContent = (g.loseReason === 'time' ? 'Die Zeit ist abgelaufen!' : 'Du wurdest erledigt!') +
        ' Noch ' + state.lives + (state.lives === 1 ? ' Leben' : ' Leben') + ' – Level ' + (state.levelIndex + 1) + ' startet neu.';
      $('btn-next').textContent = '↻ Nochmal (' + state.lives + ' ♥)';
      $('btn-next').style.display = '';
    }
    state.mode = 'over';
    showPanel('message');
  }

  // ---- UI-Events ----
  $('btn-start').addEventListener('click', () => { Audio.sfx('click'); startLevel(Math.min(state.unlocked, LEVELS.length - 1)); });
  $('btn-levels').addEventListener('click', () => { Audio.sfx('click'); buildLevelGrid(); showPanel('levelselect'); });
  $('btn-howto').addEventListener('click', () => { Audio.sfx('click'); showPanel('howto'); });
  $('btn-levels-back').addEventListener('click', () => { Audio.sfx('click'); toMenu(); });
  $('btn-howto-back').addEventListener('click', () => { Audio.sfx('click'); toMenu(); });
  $('btn-resume').addEventListener('click', () => { Audio.sfx('click'); state.mode = 'playing'; showPanel(null); });
  $('btn-restart').addEventListener('click', () => { Audio.sfx('click'); startLevel(state.levelIndex); });
  $('btn-quit').addEventListener('click', () => { Audio.sfx('click'); toMenu(); });
  $('btn-pause').addEventListener('click', () => { if (state.mode === 'playing') { state.mode = 'paused'; showPanel('paused'); } });
  $('btn-mute').addEventListener('click', toggleMute);
  $('btn-next').addEventListener('click', () => {
    Audio.sfx('click');
    if (state.game && state.game.status === 'won') startLevel(Math.min(state.levelIndex + 1, LEVELS.length - 1));
    else startLevel(state.levelIndex);
  });
  $('btn-retry').addEventListener('click', () => { Audio.sfx('click'); startLevel(state.levelIndex); });
  $('btn-msg-menu').addEventListener('click', () => { Audio.sfx('click'); toMenu(); });

  function toggleMute() {
    state.music = !state.music;
    Audio.setMusic(state.music);
    store.set('music', state.music);
    $('btn-mute').textContent = state.music ? '🔊' : '🔇';
    if (state.music) Audio.sfx('click');
  }
  $('btn-mute').textContent = state.music ? '🔊' : '🔇';

  function buildLevelGrid() {
    const grid = $('level-grid');
    grid.innerHTML = '';
    LEVELS.forEach((lv, i) => {
      const b = document.createElement('button');
      b.className = 'level-cell' + (i <= state.unlocked ? (i < state.unlocked || i === 0 ? ' done' : '') : ' locked');
      if (i === state.unlocked && i > 0) b.classList.remove('done');
      b.innerHTML = (i + 1) + '<small>' + lv.time + 's</small>';
      if (i <= state.unlocked) b.addEventListener('click', () => { Audio.sfx('click'); startLevel(i); });
      grid.appendChild(b);
    });
  }

  Input.attach({
    onDir: (d) => { if (state.mode === 'playing' && state.game) E.queueDir(state.game, d); },
    onPause: () => {
      if (state.mode === 'playing') { state.mode = 'paused'; showPanel('paused'); }
      else if (state.mode === 'paused') { state.mode = 'playing'; showPanel(null); }
    },
    onConfirm: () => {
      if (state.mode === 'menu') startLevel(Math.min(state.unlocked, LEVELS.length - 1));
    },
    onMute: toggleMute,
  });

  window.addEventListener('resize', () => renderer.resize());
  renderer.resize();
  toMenu();

  // ---- Game-Loop ----
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(100, now - last);
    last = now;
    if (state.mode === 'playing' && state.game) {
      E.step(state.game, dt);
      handleEvents(E.consumeEvents(state.game));
      const g = state.game;
      const sec = Math.ceil(g.timeLeft);
      if (g.status === 'playing' && sec <= 10 && sec !== state.lastTickSecond) {
        state.lastTickSecond = sec; Audio.sfx('tick');
      }
      if (g.status === 'won') levelComplete();
      else if (g.status === 'lost') levelFailed();
      updateHUD();
    }
    renderer.draw(state.mode === 'playing' || state.mode === 'paused' ? state.game : (state.game && state.mode === 'over' ? state.game : null), dt);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
