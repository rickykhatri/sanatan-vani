// Pure Web Audio API devotional soundscape: brass temple bell, soft tanpura drone, tactile clicks

class DevotionalAudioEngine {
  private ctx: AudioContext | null = null;
  private droneGain: GainNode | null = null;
  private droneOscs: OscillatorNode[] = [];
  private droneRunning = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public playKeyClick() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(210, now + 0.032);
    gain.gain.setValueAtTime(0.035, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.045);
  }

  public playTempleBell(volume = 0.16) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Authentic inharmonic brass temple bell partials
    const partials = [
      { freq: 528, gain: 0.55, decay: 2.8 },
      { freq: 1056, gain: 0.25, decay: 1.9 },
      { freq: 1584, gain: 0.18, decay: 1.4 },
      { freq: 2138, gain: 0.12, decay: 0.9 },
      { freq: 2810, gain: 0.06, decay: 0.55 },
    ];
    const master = ctx.createGain();
    master.gain.setValueAtTime(volume, now);
    master.connect(ctx.destination);

    partials.forEach((p) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(p.freq, now);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(p.gain, now + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, now + p.decay);
      osc.connect(g);
      g.connect(master);
      osc.start(now);
      osc.stop(now + p.decay + 0.05);
    });
  }

  public setTanpuraDrone(enabled: boolean, volume = 0.06) {
    if (enabled === this.droneRunning) {
      if (this.droneGain && this.ctx) {
        this.droneGain.gain.setTargetAtTime(enabled ? volume : 0.0001, this.ctx.currentTime, 0.25);
      }
      return;
    }

    if (!enabled) {
      if (this.droneGain && this.ctx) {
        const now = this.ctx.currentTime;
        this.droneGain.gain.setTargetAtTime(0.0001, now, 0.25);
        const oscs = [...this.droneOscs];
        setTimeout(() => {
          oscs.forEach((o) => {
            try {
              o.stop();
              o.disconnect();
            } catch {
              // already stopped
            }
          });
        }, 650);
      }
      this.droneOscs = [];
      this.droneRunning = false;
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx) return;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(460, ctx.currentTime);
    filter.Q.setValueAtTime(1.4, ctx.currentTime);

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, ctx.currentTime);
    master.gain.exponentialRampToValueAtTime(Math.max(0.01, volume), ctx.currentTime + 0.9);

    filter.connect(master);
    master.connect(ctx.destination);

    // Classic Sa - Pa - Sa (C#3 / G#3 / C#4) subtle devotional tanpura harmonic chord
    const freqs = [138.59, 207.65, 277.18, 277.95];
    const oscs: OscillatorNode[] = [];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = idx < 2 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(f, ctx.currentTime);
      g.gain.setValueAtTime(idx === 0 ? 0.36 : 0.2, ctx.currentTime);
      osc.connect(g);
      g.connect(filter);
      osc.start();
      oscs.push(osc);
    });

    this.droneGain = master;
    this.droneOscs = oscs;
    this.droneRunning = true;
  }
}

export const devotionalAudio = new DevotionalAudioEngine();
