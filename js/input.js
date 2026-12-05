/* Stonefall – Input: Tastatur (Desktop) + Touch (D-Pad & Swipe) für Mobile */
(function (root) {
  'use strict';

  const Input = {
    onDir: null, onPause: null, onConfirm: null, onMute: null,
    keys: {},

    attach(handlers) {
      this.onDir = handlers.onDir || null;
      this.onPause = handlers.onPause || null;
      this.onConfirm = handlers.onConfirm || null;
      this.onMute = handlers.onMute || null;

      const KEYMAP = {
        ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
        ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
      };
      window.addEventListener('keydown', (e) => {
        if (e.repeat) return;
        const d = KEYMAP[e.code];
        if (d) { e.preventDefault(); if (this.onDir) this.onDir(d); return; }
        if (e.code === 'KeyP' || e.code === 'Escape') { if (this.onPause) this.onPause(); }
        if (e.code === 'KeyM') { if (this.onMute) this.onMute(); }
        if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); if (this.onConfirm) this.onConfirm(); }
      });

      // Touch-D-Pad
      document.querySelectorAll('[data-dir]').forEach(btn => {
        const dir = btn.getAttribute('data-dir');
        const fire = (e) => { e.preventDefault(); if (this.onDir) this.onDir(dir); };
        btn.addEventListener('touchstart', fire, { passive: false });
        btn.addEventListener('mousedown', fire);
      });

      // Swipe auf dem Canvas
      const canvas = document.getElementById('game');
      let sx = 0, sy = 0, tracking = false;
      canvas.addEventListener('touchstart', (e) => {
        const t = e.changedTouches[0]; sx = t.clientX; sy = t.clientY; tracking = true;
      }, { passive: true });
      canvas.addEventListener('touchmove', (e) => {
        if (!tracking) return;
        const t = e.changedTouches[0];
        const dx = t.clientX - sx, dy = t.clientY - sy;
        if (Math.abs(dx) > 24 || Math.abs(dy) > 24) {
          tracking = false;
          const dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
          if (this.onDir) this.onDir(dir);
        }
        e.preventDefault();
      }, { passive: false });
      canvas.addEventListener('touchend', () => { tracking = false; });

      // Verhindere Scrollen/Zoomen auf der Spiel-Seite
      document.addEventListener('touchmove', (e) => {
        if (e.target.closest && e.target.closest('#game-wrap')) e.preventDefault();
      }, { passive: false });
      document.addEventListener('gesturestart', (e) => e.preventDefault());
    },
  };

  root.SFInput = Input;
})(typeof self !== 'undefined' ? self : this);
