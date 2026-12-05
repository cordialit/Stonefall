/* Stonefall – Audio: prozedurale Chiptune-Musik + Soundeffekte via WebAudio */
(function (root) {
  'use strict';

  const AudioSys = {
    ctx: null, master: null, musicGain: null, sfxGain: null,
    musicOn: true, sfxOn: true, started: false, seqTimer: null, step: 0,

    ensure() {
      if (this.ctx) return true;
      try {
        this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        this.master = this.ctx.createGain(); this.master.gain.value = 0.9;
        this.master.connect(this.ctx.destination);
        this.musicGain = this.ctx.createGain(); this.musicGain.gain.value = this.musicOn ? 0.5 : 0;
        this.musicGain.connect(this.master);
        this.sfxGain = this.ctx.createGain(); this.sfxGain.gain.value = this.sfxOn ? 0.9 : 0;
        this.sfxGain.connect(this.master);
        return true;
      } catch (e) { return false; }
    },

    resume() { if (this.ensure() && this.ctx.state === 'suspended') this.ctx.resume(); },

    setMusic(on) { this.musicOn = on; if (this.musicGain) this.musicGain.gain.value = on ? 0.5 : 0; },
    setSfx(on) { this.sfxOn = on; if (this.sfxGain) this.sfxGain.gain.value = on ? 0.9 : 0; },

    // ---- Musik-Sequencer: Moll-Skala, Bass + Arpeggio ----
    // a-Moll: A2, ... Pattern über 32 Sechzehntel
    startMusic() {
      if (!this.ensure() || this.started) return;
      this.started = true;
      this.step = 0;
      const bass = [110, 0, 110, 0, 130.81, 0, 110, 0, 98, 0, 98, 0, 146.83, 0, 130.81, 0,
        110, 0, 110, 0, 130.81, 0, 110, 0, 164.81, 0, 146.83, 0, 130.81, 0, 98, 0];
      const lead = [440, 0, 523.25, 659.25, 0, 523.25, 440, 0, 392, 0, 440, 523.25, 0, 659.25, 880, 0,
        440, 0, 523.25, 659.25, 0, 587.33, 523.25, 440, 0, 0, 392, 0, 329.63, 392, 440, 0];
      const stepDur = 0.16;
      const tick = () => {
        if (!this.ctx) return;
        const t = this.ctx.currentTime + 0.05;
        const s = this.step % 32;
        if (bass[s]) this.note(bass[s], t, stepDur * 1.8, 'triangle', this.musicGain, 0.5);
        if (lead[s]) this.note(lead[s], t, stepDur * 0.9, 'square', this.musicGain, 0.12);
        if (s % 4 === 0) this.noise(t, 0.03, this.musicGain, 6000, 0.05);       // Hi-Hat
        if (s % 8 === 4) this.noise(t, 0.09, this.musicGain, 800, 0.12);        // Snare-ish
        this.step++;
      };
      tick();
      this.seqTimer = setInterval(tick, stepDur * 1000);
    },

    note(freq, t, dur, type, dest, vol) {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = type; o.frequency.value = freq;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g); g.connect(dest || this.sfxGain);
      o.start(t); o.stop(t + dur + 0.05);
    },

    noise(t, dur, dest, freq, vol) {
      const len = Math.floor(this.ctx.sampleRate * dur);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = this.ctx.createBufferSource(); src.buffer = buf;
      const f = this.ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = freq;
      const g = this.ctx.createGain(); g.gain.value = vol;
      src.connect(f); f.connect(g); g.connect(dest || this.sfxGain);
      src.start(t);
    },

    blip(freq, dur, type, vol, slide) {
      if (!this.ensure() || !this.sfxOn) return;
      const t = this.ctx.currentTime;
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = type || 'square'; o.frequency.setValueAtTime(freq, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
      g.gain.setValueAtTime(vol || 0.2, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g); g.connect(this.sfxGain);
      o.start(t); o.stop(t + dur + 0.02);
    },

    sfx(name) {
      if (!this.ensure() || !this.sfxOn) return;
      this.resume();
      const t = this.ctx.currentTime;
      switch (name) {
        case 'dig': this.noise(t, 0.07, this.sfxGain, 300, 0.25); break;
        case 'diamond': this.blip(1046, 0.12, 'square', 0.18); setTimeout(() => this.blip(1568, 0.18, 'square', 0.18), 70); break;
        case 'push': this.blip(140, 0.09, 'triangle', 0.3, -40); break;
        case 'explode':
          this.noise(t, 0.5, this.sfxGain, 120, 0.5);
          this.blip(70, 0.4, 'sawtooth', 0.3, -30);
          break;
        case 'die': this.blip(400, 0.6, 'sawtooth', 0.25, -350); break;
        case 'win': [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.blip(f, 0.22, 'square', 0.2), i * 110)); break;
        case 'lose': [392, 330, 262, 196].forEach((f, i) => setTimeout(() => this.blip(f, 0.25, 'triangle', 0.25), i * 130)); break;
        case 'exitOpen': this.blip(880, 0.15, 'sine', 0.25); setTimeout(() => this.blip(1174, 0.25, 'sine', 0.25), 120); break;
        case 'magic': this.blip(1200, 0.3, 'sine', 0.2, 600); break;
        case 'tick': this.blip(1800, 0.05, 'square', 0.12); break;
        case 'click': this.blip(700, 0.06, 'square', 0.15); break;
        case 'amoeba': this.blip(220, 0.2, 'sine', 0.2, 80); break;
      }
    },
  };

  root.SFAudio = AudioSys;
})(typeof self !== 'undefined' ? self : this);
