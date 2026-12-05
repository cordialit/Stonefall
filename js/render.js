/* Stonefall – Renderer: Canvas-Atlassprites, Partikel, Licht, Screen-Shake */
(function (root) {
  'use strict';
  const E = root.SFEngine;

  // roundRect-Fallback für ältere Browser
  if (typeof CanvasRenderingContext2D !== 'undefined' && !CanvasRenderingContext2D.prototype.roundRect) {
    CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
      this.moveTo(x + r, y); this.arcTo(x + w, y, x + w, y + h, r); this.arcTo(x + w, y + h, x, y + h, r);
      this.arcTo(x, y + h, x, y, r); this.arcTo(x, y, x + w, y, r); this.closePath();
    };
  }


  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }

  // Deterministischer Mini-Zufall für Texturen
  function rng(seed) {
    let s = seed >>> 0;
    return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }

  const Renderer = {
    create(canvas) {
      const ctx = canvas.getContext('2d');
      const R = {
        canvas, ctx, ts: 32, ox: 0, oy: 0,
        atlas: {}, particles: [], shake: 0, time: 0,
        bg: null, bgKey: '',
      };

      R.resize = function () {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = window.innerWidth, h = window.innerHeight;
        canvas.width = Math.floor(w * dpr); canvas.height = Math.floor(h * dpr);
        canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        // "Sicht näher": gezoomte Kamera (~20x11 sichtbare Felder), folgt dem Spieler
        R.ts = Math.max(20, Math.min(72, Math.floor(Math.min(w / 20, (h - 90) / 11.5))));
        R.vw = Math.min(E.W, Math.ceil(w / R.ts));
        R.vh = Math.min(E.H, Math.ceil((h - 90) / R.ts));
        R.camX = 0; R.camY = 0;
        R.ox = 0; R.oy = 40;
        R.atlas = {};
        R.bgKey = '';
      };

      function tileArt(t, ts, time) {
        const key = t + '_' + ts;
        if (R.atlas[key] && t !== 'magic') return R.atlas[key];
        const c = makeCanvas(ts, ts), g = c.getContext('2d');
        const rand = rng(t.length * 7919 + ts * 131);
        switch (t) {
          case E.TILE.DIRT: {
            const gr = g.createLinearGradient(0, 0, 0, ts);
            gr.addColorStop(0, '#7a5230'); gr.addColorStop(1, '#5d3d22');
            g.fillStyle = gr; g.fillRect(0, 0, ts, ts);
            for (let i = 0; i < ts * 0.9; i++) {
              const x = rand() * ts, y = rand() * ts, r = 1 + rand() * ts * 0.06;
              g.fillStyle = rand() > 0.5 ? 'rgba(0,0,0,0.25)' : 'rgba(255,220,170,0.12)';
              g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
            }
            g.fillStyle = 'rgba(0,0,0,0.18)';
            g.fillRect(0, ts - 2, ts, 2);
            break;
          }
          case E.TILE.STEEL: {
            const gr = g.createLinearGradient(0, 0, ts, ts);
            gr.addColorStop(0, '#9aa4b5'); gr.addColorStop(0.5, '#6b7688'); gr.addColorStop(1, '#454e5e');
            g.fillStyle = gr; g.fillRect(0, 0, ts, ts);
            g.strokeStyle = 'rgba(20,24,32,0.8)'; g.lineWidth = Math.max(1, ts * 0.06);
            g.strokeRect(1, 1, ts - 2, ts - 2);
            g.fillStyle = '#c8d2e0';
            const r = Math.max(1.5, ts * 0.07);
            [[ts * 0.2, ts * 0.2], [ts * 0.8, ts * 0.2], [ts * 0.2, ts * 0.8], [ts * 0.8, ts * 0.8]].forEach(([x, y]) => {
              g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
            });
            g.fillStyle = 'rgba(255,255,255,0.25)';
            g.fillRect(2, 2, ts - 4, Math.max(2, ts * 0.12));
            break;
          }
          case E.TILE.BRICK: {
            g.fillStyle = '#4a2c22'; g.fillRect(0, 0, ts, ts);
            const bh = ts / 3, bw = ts / 2;
            for (let rowI = 0; rowI < 3; rowI++) {
              const off = rowI % 2 ? bw / 2 : 0;
              for (let x = -bw; x < ts + bw; x += bw) {
                const gr = g.createLinearGradient(0, rowI * bh, 0, (rowI + 1) * bh);
                gr.addColorStop(0, '#a0522d'); gr.addColorStop(1, '#7c3a20');
                g.fillStyle = gr;
                g.fillRect(x + off + 1, rowI * bh + 1, bw - 2, bh - 2);
              }
            }
            break;
          }
          case E.TILE.MAGIC: {
            const gr = g.createLinearGradient(0, 0, ts, ts);
            gr.addColorStop(0, '#7b2ff7'); gr.addColorStop(1, '#3b0f8f');
            g.fillStyle = gr; g.fillRect(0, 0, ts, ts);
            g.strokeStyle = 'rgba(230,180,255,0.9)'; g.lineWidth = Math.max(1, ts * 0.05);
            for (let i = 0; i < 4; i++) {
              const x = (i + 0.5) * ts / 4;
              g.beginPath(); g.moveTo(x, 2); g.lineTo(x, ts - 2); g.stroke();
            }
            break;
          }
          case E.TILE.EXIT: break; // dynamisch gezeichnet
          default: break;
        }
        R.atlas[key] = c;
        return c;
      }

      function drawDiamond(g, x, y, ts, time, phase) {
        const s = ts * 0.72, cx = x + ts / 2, cy = y + ts / 2;
        const bob = Math.sin(time / 300 + phase) * ts * 0.04;
        g.save();
        g.translate(cx, cy + bob);
        g.rotate(Math.PI / 4);
        const gr = g.createLinearGradient(-s / 2, -s / 2, s / 2, s / 2);
        gr.addColorStop(0, '#bffbff'); gr.addColorStop(0.5, '#38d6e8'); gr.addColorStop(1, '#0e8fb0');
        g.fillStyle = gr;
        g.fillRect(-s / 2, -s / 2, s, s);
        g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = Math.max(1, ts * 0.05);
        g.strokeRect(-s / 2, -s / 2, s, s);
        g.fillStyle = 'rgba(255,255,255,0.9)';
        g.beginPath(); g.moveTo(-s / 4, -s / 2); g.lineTo(0, -s / 6); g.lineTo(-s / 6, -s / 4); g.fill();
        const glint = (time / 700 + phase) % 1;
        if (glint < 0.25) {
          g.globalAlpha = 1 - glint * 4;
          g.fillStyle = '#fff';
          g.fillRect(s / 4 - 1, -s / 2 - 2, 2, 2);
        }
        g.restore();
      }

      function drawBoulder(g, x, y, ts, phase) {
        const r = ts * 0.44;
        g.save();
        g.translate(x + ts / 2, y + ts / 2);
        const gr = g.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.2, 0, 0, r);
        gr.addColorStop(0, '#b9c0cc'); gr.addColorStop(0.6, '#7d8592'); gr.addColorStop(1, '#4a505b');
        g.fillStyle = gr;
        g.beginPath();
        const rand = rng(phase * 977 + 13);
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          const rr = r * (0.82 + rand() * 0.25);
          const px = Math.cos(a) * rr, py = Math.sin(a) * rr;
          i ? g.lineTo(px, py) : g.moveTo(px, py);
        }
        g.closePath(); g.fill();
        g.strokeStyle = 'rgba(15,18,24,0.7)'; g.lineWidth = Math.max(1, ts * 0.05); g.stroke();
        g.fillStyle = 'rgba(255,255,255,0.28)';
        g.beginPath(); g.ellipse(-r * 0.3, -r * 0.35, r * 0.28, r * 0.16, -0.6, 0, 7); g.fill();
        g.restore();
      }

      function drawPlayer(g, x, y, ts, time, p) {
        const cx = x + ts / 2, cy = y + ts / 2;
        g.save();
        g.translate(cx, cy);
        if (!p.alive) { // Tod: wirbeln & verblassen
          const t = (1 - p.dead) * 2;
          g.rotate(t * 6); g.globalAlpha = Math.max(0, p.dead);
        }
        const step = p.moving > 0 ? Math.sin(time / 60) * ts * 0.06 : 0;
        // Beine
        g.fillStyle = '#2b3a67';
        g.fillRect(-ts * 0.22, ts * 0.18 + step, ts * 0.16, ts * 0.2);
        g.fillRect(ts * 0.06, ts * 0.18 - step, ts * 0.16, ts * 0.2);
        // Körper (Overall)
        const gr = g.createLinearGradient(0, -ts * 0.2, 0, ts * 0.25);
        gr.addColorStop(0, '#e8b23a'); gr.addColorStop(1, '#c98a1b');
        g.fillStyle = gr;
        g.beginPath(); g.roundRect(-ts * 0.26, -ts * 0.12, ts * 0.52, ts * 0.36, ts * 0.08); g.fill();
        // Kopf
        g.fillStyle = '#f2c89b';
        g.beginPath(); g.arc(0, -ts * 0.28, ts * 0.2, 0, 7); g.fill();
        // Helm mit Lampe
        g.fillStyle = '#e8e8f0';
        g.beginPath(); g.arc(0, -ts * 0.3, ts * 0.21, Math.PI, 0); g.fill();
        g.fillRect(-ts * 0.23, -ts * 0.32, ts * 0.46, ts * 0.06);
        const lampOn = (time % 900) < 700;
        g.fillStyle = lampOn ? '#fff7c0' : '#8a8a7a';
        g.beginPath(); g.arc(0, -ts * 0.3, ts * 0.06, 0, 7); g.fill();
        // Augen je Blickrichtung
        const ex = p.dir === 'left' ? -ts * 0.07 : p.dir === 'right' ? ts * 0.07 : 0;
        g.fillStyle = '#20242e';
        g.beginPath(); g.arc(ex - ts * 0.06, -ts * 0.27, ts * 0.03, 0, 7); g.fill();
        g.beginPath(); g.arc(ex + ts * 0.06, -ts * 0.27, ts * 0.03, 0, 7); g.fill();
        g.restore();
      }

      function drawFirefly(g, x, y, ts, time, c) {
        const cx = x + ts / 2, cy = y + ts / 2;
        const pulse = 0.7 + Math.sin(time / 120 + c.phase) * 0.3;
        const glow = g.createRadialGradient(cx, cy, 1, cx, cy, ts * 0.55);
        glow.addColorStop(0, 'rgba(255,200,60,' + 0.85 * pulse + ')');
        glow.addColorStop(1, 'rgba(255,120,20,0)');
        g.fillStyle = glow; g.fillRect(x - ts * 0.3, y - ts * 0.3, ts * 1.6, ts * 1.6);
        g.fillStyle = '#ffb03a';
        g.beginPath(); g.ellipse(cx, cy, ts * 0.2, ts * 0.14, 0, 0, 7); g.fill();
        const flap = Math.sin(time / 50 + c.phase) * ts * 0.12;
        g.fillStyle = 'rgba(255,240,200,0.85)';
        g.beginPath(); g.ellipse(cx - ts * 0.12, cy - ts * 0.18 - flap, ts * 0.14, ts * 0.07, -0.5, 0, 7); g.fill();
        g.beginPath(); g.ellipse(cx + ts * 0.12, cy - ts * 0.18 + flap, ts * 0.14, ts * 0.07, 0.5, 0, 7); g.fill();
      }

      function drawButterfly(g, x, y, ts, time, c) {
        const cx = x + ts / 2, cy = y + ts / 2;
        const flap = Math.abs(Math.sin(time / 90 + c.phase)) * ts * 0.22;
        g.fillStyle = '#d66ae0';
        g.beginPath(); g.ellipse(cx - ts * 0.16, cy - ts * 0.1, ts * 0.18, ts * 0.12 + flap * 0.4, -0.6, 0, 7); g.fill();
        g.beginPath(); g.ellipse(cx + ts * 0.16, cy - ts * 0.1, ts * 0.18, ts * 0.12 + flap * 0.4, 0.6, 0, 7); g.fill();
        g.fillStyle = '#8f3bb5';
        g.beginPath(); g.ellipse(cx - ts * 0.13, cy + ts * 0.12, ts * 0.12, ts * 0.09 + flap * 0.3, 0.5, 0, 7); g.fill();
        g.beginPath(); g.ellipse(cx + ts * 0.13, cy + ts * 0.12, ts * 0.12, ts * 0.09 + flap * 0.3, -0.5, 0, 7); g.fill();
        g.fillStyle = '#3a1d4d';
        g.beginPath(); g.ellipse(cx, cy, ts * 0.09, ts * 0.2, 0, 0, 7); g.fill();
      }

      function drawAmoeba(g, x, y, ts, time, c) {
        const pulse = 1 + Math.sin(time / 260 + c.phase) * 0.08;
        const r = ts * 0.46 * pulse;
        const gr = g.createRadialGradient(x + ts / 2 - r * 0.3, y + ts / 2 - r * 0.3, r * 0.2, x + ts / 2, y + ts / 2, r);
        gr.addColorStop(0, '#9dff5e'); gr.addColorStop(0.6, '#4fbf2a'); gr.addColorStop(1, '#2c7a14');
        g.fillStyle = gr;
        g.beginPath(); g.arc(x + ts / 2, y + ts / 2, r, 0, 7); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.35)';
        g.beginPath(); g.arc(x + ts / 2 - r * 0.25, y + ts / 2 - r * 0.3, r * 0.18, 0, 7); g.fill();
      }

      function drawExit(g, x, y, ts, open, time) {
        g.fillStyle = '#241a12';
        g.fillRect(x + ts * 0.12, y + ts * 0.05, ts * 0.76, ts * 0.95);
        if (open) {
          const glow = g.createRadialGradient(x + ts / 2, y + ts / 2, 2, x + ts / 2, y + ts / 2, ts * 0.7);
          glow.addColorStop(0, 'rgba(120,255,160,' + (0.75 + Math.sin(time / 200) * 0.25) + ')');
          glow.addColorStop(1, 'rgba(40,180,90,0)');
          g.fillStyle = glow;
          g.fillRect(x - ts * 0.3, y - ts * 0.3, ts * 1.6, ts * 1.6);
          g.fillStyle = '#baffd0';
          g.fillRect(x + ts * 0.2, y + ts * 0.12, ts * 0.6, ts * 0.88);
        } else {
          const gr = g.createLinearGradient(x, y, x, y + ts);
          gr.addColorStop(0, '#5a6472'); gr.addColorStop(1, '#333a46');
          g.fillStyle = gr;
          g.fillRect(x + ts * 0.2, y + ts * 0.12, ts * 0.6, ts * 0.88);
          g.fillStyle = '#1c212b';
          g.fillRect(x + ts * 0.44, y + ts * 0.5, ts * 0.12, ts * 0.12);
        }
      }

      R.spawn = function (type, x, y, extra) {
        const px = R.ox + (x + 0.5) * R.ts, py = R.oy + (y + 0.5) * R.ts;
        const n = type === 'boom' ? 26 : type === 'die' ? 22 : 10;
        for (let i = 0; i < n; i++) {
          const a = Math.random() * Math.PI * 2, sp = R.ts * (1.5 + Math.random() * 3.5);
          R.particles.push({
            x: px, y: py, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - R.ts,
            life: 1, decay: 0.02 + Math.random() * 0.03, size: 1.5 + Math.random() * 3.5,
            color: pickColor(type), grav: type === 'dig' ? 0.25 : 0.12,
          });
        }
        function pickColor(t) {
          switch (t) {
            case 'dig': return Math.random() > 0.5 ? '#8a5c34' : '#5d3d22';
            case 'diamond': return ['#bffbff', '#38d6e8', '#ffffff'][Math.floor(Math.random() * 3)];
            case 'boom': return ['#ffdd55', '#ff9a3a', '#ff5a2a', '#666'][Math.floor(Math.random() * 4)];
            case 'die': return ['#e8b23a', '#f2c89b', '#ffffff'][Math.floor(Math.random() * 3)];
            case 'magic': return ['#c99aff', '#7b2ff7', '#ffffff'][Math.floor(Math.random() * 3)];
            default: return '#ccc';
          }
        }
      };

      R.updateParticles = function (dt) {
        const k = dt / 16.7;
        R.particles = R.particles.filter(p => {
          p.x += p.vx * k; p.y += p.vy * k; p.vy += p.grav * R.ts * 0.06 * k;
          p.life -= p.decay * k;
          return p.life > 0;
        });
      };

      R.drawParticles = function () {
        for (const p of R.particles) {
          ctx.globalAlpha = Math.max(0, p.life);
          ctx.fillStyle = p.color;
          ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
        }
        ctx.globalAlpha = 1;
      };

      function drawBackground(w, h) {
        const key = w + 'x' + h;
        if (R.bgKey !== key) {
          const c = makeCanvas(Math.max(2, w >> 1), Math.max(2, h >> 1));
          const g = c.getContext('2d');
          const gr = g.createLinearGradient(0, 0, 0, c.height);
          gr.addColorStop(0, '#0b0e1a'); gr.addColorStop(0.6, '#141021'); gr.addColorStop(1, '#1d1226');
          g.fillStyle = gr; g.fillRect(0, 0, c.width, c.height);
          const rand = rng(42);
          g.fillStyle = 'rgba(0,0,0,0.5)';
          for (let i = 0; i < 26; i++) { // Stalaktiten oben
            const x = rand() * c.width, len = c.height * (0.05 + rand() * 0.16);
            g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 6, 0); g.lineTo(x + 3, len); g.fill();
          }
          R.bg = c; R.bgKey = key;
        }
        ctx.drawImage(R.bg, 0, 0, w, h);
        // schwebender Staub
        const rand = rng(Math.floor(R.time / 900));
        ctx.fillStyle = 'rgba(180,160,220,0.10)';
        for (let i = 0; i < 24; i++) {
          const x = rand() * w, y = (rand() * h + R.time / 40 * (0.3 + rand())) % h;
          ctx.fillRect(x, y, 2, 2);
        }
      }

      R.draw = function (g, dtMs, uiState) {
        R.time += dtMs;
        const w = window.innerWidth, h = window.innerHeight;
        ctx.clearRect(0, 0, w, h);
        drawBackground(w, h);
        if (!g) { R.updateParticles(dtMs); R.drawParticles(); return; }

        R.shake = Math.max(0, R.shake - dtMs / 40);
        const shx = (Math.random() - 0.5) * R.shake, shy = (Math.random() - 0.5) * R.shake;

        // Kamera folgt dem Spieler, am Stahl-Rand abgebremst
        const p0 = g.player;
        let tx = p0.rx + 0.5 - R.vw / 2, ty = p0.ry + 0.5 - R.vh / 2;
        tx = Math.max(0, Math.min(E.W - R.vw, tx));
        ty = Math.max(0, Math.min(E.H - R.vh, ty));
        const ck = Math.min(1, dtMs / 120);
        R.camX += (tx - R.camX) * ck;
        R.camY += (ty - R.camY) * ck;
        R.ox = Math.round((w - R.vw * R.ts) / 2 - R.camX * R.ts);
        R.oy = 40 + Math.round(((h - 90) - R.vh * R.ts) / 2 - R.camY * R.ts);

        ctx.save();
        ctx.translate(shx, shy);

        // Spielfeld-Hintergrund (sichtbarer Ausschnitt)
        const bw = R.vw * R.ts, bh = R.vh * R.ts;
        ctx.fillStyle = 'rgba(8,6,12,0.85)';
        ctx.fillRect(R.ox - 4, R.oy - 4, bw + 8, bh + 8);

        // Statische Tiles (nur sichtbarer Bereich)
        const x0 = Math.max(0, Math.floor(R.camX)), x1 = Math.min(E.W - 1, Math.ceil(R.camX + R.vw));
        const y0 = Math.max(0, Math.floor(R.camY)), y1 = Math.min(E.H - 1, Math.ceil(R.camY + R.vh));
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
          const c = g.grid[y][x];
          if (!c) continue;
          const px = R.ox + x * R.ts, py = R.oy + y * R.ts;
          switch (c.t) {
            case E.TILE.DIRT: case E.TILE.STEEL: case E.TILE.BRICK:
              ctx.drawImage(tileArt(c.t, R.ts), px, py); break;
            case E.TILE.MAGIC: {
              ctx.drawImage(tileArt(E.TILE.STEEL, R.ts), px, py);
              const a = g.magicActive ? 0.9 : 0.45 + Math.sin(R.time / 300 + x) * 0.2;
              ctx.globalAlpha = a;
              ctx.drawImage(tileArt(E.TILE.MAGIC, R.ts), px, py);
              ctx.globalAlpha = 1;
              break;
            }
            case E.TILE.EXIT:
              drawExit(ctx, px, py, R.ts, g.exitOpen, R.time);
              break;
          }
        }

        // Dynamische Entities (interpoliert, nur sichtbarer Bereich)
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
          const c = g.grid[y][x];
          if (!c) continue;
          c.rx += (c.x - c.rx) * Math.min(1, dtMs / 70);
          c.ry += (c.y - c.ry) * Math.min(1, dtMs / 70);
          const px = R.ox + c.rx * R.ts, py = R.oy + c.ry * R.ts;
          switch (c.t) {
            case E.TILE.BOULDER: drawBoulder(ctx, px, py, R.ts, c.phase); break;
            case E.TILE.DIAMOND: drawDiamond(ctx, px, py, R.ts, R.time, c.phase); break;
            case E.TILE.AMOEBA: drawAmoeba(ctx, px, py, R.ts, R.time, c); break;
            case E.TILE.FIREFLY: drawFirefly(ctx, px, py, R.ts, R.time, c); break;
            case E.TILE.BUTTERFLY: drawButterfly(ctx, px, py, R.ts, R.time, c); break;
          }
        }

        // Spieler
        const p = g.player;
        p.rx += (p.x - p.rx) * Math.min(1, dtMs / 60);
        p.ry += (p.y - p.ry) * Math.min(1, dtMs / 60);
        if (p.alive || p.dead > 0) {
          if (!p.alive) p.dead = Math.max(0, p.dead - dtMs / 900);
          p.moving = Math.max(0, p.moving - dtMs / 120);
          drawPlayer(ctx, R.ox + p.rx * R.ts, R.oy + p.ry * R.ts, R.ts, R.time, p);
        }

        R.updateParticles(dtMs);
        R.drawParticles();

        // Lichtschein um den Spieler + Vignette
        const lx = R.ox + (p.rx + 0.5) * R.ts, ly = R.oy + (p.ry + 0.5) * R.ts;
        const lg = ctx.createRadialGradient(lx, ly, R.ts, lx, ly, R.ts * 7);
        lg.addColorStop(0, 'rgba(255,240,190,0.10)');
        lg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = lg;
        ctx.fillRect(R.ox - R.ts * 7, R.oy - R.ts * 7, bw + R.ts * 14, bh + R.ts * 14);
        const vg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
        vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.55)');
        ctx.fillStyle = vg; ctx.fillRect(0, 0, w, h);
        ctx.restore();
      };

      return R;
    },
  };

  root.SFRender = Renderer;
})(typeof self !== 'undefined' ? self : this);
