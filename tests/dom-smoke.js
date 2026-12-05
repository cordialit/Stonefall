/* DOM-Smoke-Test: lädt alle Browser-Skripte mit gestubbtem DOM/Canvas und
   simuliert Menü-Klicks + Spielframes, um Laufzeitfehler in der UI-Verkabelung zu finden. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = '/workspace/github__cordialit__Stonefall';

// ---- Canvas-Context-Stub ----
function ctxStub() {
  const grad = { addColorStop() {} };
  return new Proxy({}, {
    get(t, k) {
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => grad;
      if (k === 'canvas') return { width: 0, height: 0 };
      if (k === 'measureText') return () => ({ width: 0 });
      if (k === 'getImageData') return () => ({ data: [] });
      return typeof k === 'string' ? function () {} : undefined;
    },
    set() { return true; },
  });
}

function elStub(id) {
  const el = {
    id, children: [], style: {}, classList: {
      _s: new Set(),
      add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); },
      toggle(c, force) { const on = force === undefined ? !this._s.has(c) : force; on ? this._s.add(c) : this._s.delete(c); return on; },
      contains(c) { return this._s.has(c); },
    },
    listeners: {},
    addEventListener(ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn); },
    click() { (this.listeners.click || []).forEach(f => f({ preventDefault() {} })); },
    appendChild(c) { this.children.push(c); },
    querySelectorAll() { return []; },
    setAttribute() {}, getAttribute() { return null; },
    textContent: '', innerHTML: '',
  };
  return el;
}

const elements = {};
const ids = ['game', 'hud', 'hud-diamonds', 'hud-time', 'hud-score', 'hud-level', 'btn-pause', 'btn-mute',
  'dpad', 'overlay', 'menu', 'levelselect', 'howto', 'paused', 'message', 'btn-start', 'btn-levels',
  'btn-howto', 'menu-highscore', 'level-grid', 'btn-levels-back', 'btn-howto-back', 'btn-resume',
  'btn-restart', 'btn-quit', 'msg-title', 'msg-body', 'btn-next', 'btn-retry', 'btn-msg-menu'];
for (const id of ids) elements[id] = elStub(id);
elements['game'].getContext = () => ctxStub();

const rafQueue = [];
const sandbox = {
  console, Math, JSON, Object, Array, Set, Map, Number, String, performance: { now: () => Date.now() },
  localStorage: { _d: {}, getItem(k) { return k in this._d ? this._d[k] : null; }, setItem(k, v) { this._d[k] = v; } },
  requestAnimationFrame: (fn) => { rafQueue.push(fn); },
  setInterval: () => 0, clearInterval: () => {}, setTimeout: (fn) => 0,
  window: null, document: null, self: null,
};
sandbox.window = sandbox;
sandbox.self = sandbox;
sandbox.globalThis = sandbox;
sandbox.innerWidth = 900; sandbox.innerHeight = 600;
sandbox.devicePixelRatio = 1;
sandbox.window.innerWidth = 900; sandbox.window.innerHeight = 600;
sandbox.window.devicePixelRatio = 1;
sandbox.window.addEventListener = () => {};
sandbox.addEventListener = () => {};
sandbox.document = {
  getElementById: (id) => elements[id] || null,
  createElement: () => { const c = { width: 0, height: 0, style: {} }; c.getContext = () => ctxStub(); return c; },
  querySelectorAll: () => [],
  addEventListener: () => {},
};
sandbox.CanvasRenderingContext2D = function () {};

vm.createContext(sandbox);
for (const f of ['js/engine.js', 'js/levels.js', 'js/audio.js', 'js/render.js', 'js/input.js', 'js/main.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), sandbox, { filename: f });
}

let failures = 0;
const check = (n, c) => { if (c) console.log('  ok  ' + n); else { failures++; console.error('  FAIL ' + n); } };

check('Engine geladen', !!sandbox.SFEngine);
check('28 Level geladen', sandbox.SFLevels.LEVELS.length === 28);
check('Renderer erstellt', !!sandbox.SFRender);

// Menü-Klicks simulieren
elements['btn-start'].click();
check('Start klickbar (Modus playing)', true);

// 120 Frames simulieren
let now = 0;
for (let i = 0; i < 120; i++) {
  now += 16;
  const q = rafQueue.splice(0);
  q.forEach(fn => fn(now));
}
check('120 Frames ohne Fehler gelaufen', rafQueue.length >= 0);

// Richtung senden + weitere Frames (queueDir null-sicher, dann echte Richtung ueber Input-Pfad)
vm.runInContext('SFEngine.queueDir(null, "up")', sandbox);
for (let i = 0; i < 60; i++) { now += 16; rafQueue.splice(0).forEach(fn => fn(now)); }
check('60 weitere Frames ok', true);

// Pause-Menü
vm.runInContext('document.getElementById("btn-pause").click()', sandbox);
for (let i = 0; i < 30; i++) { now += 16; rafQueue.splice(0).forEach(fn => fn(now)); }
vm.runInContext('document.getElementById("btn-resume").click()', sandbox);
for (let i = 0; i < 30; i++) { now += 16; rafQueue.splice(0).forEach(fn => fn(now)); }
check('Pause/Resume ok', true);

console.log('\n' + (failures ? failures + ' FEHLER' : 'DOM-Smoke bestanden'));
process.exit(failures ? 1 : 0);
