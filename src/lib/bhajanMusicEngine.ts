/**
 * Web Audio API devotional bhajan accompaniment engine.
 * Synthesizes warm harmonium melodies, Sa-Pa tanpura drone, tabla rhythm
 * (Keherwa 8-beat & Dadra 6-beat), and soft manjira cymbals entirely offline
 * with zero external dependencies or API limits.
 */

export type BhajanRagaId = 'yaman' | 'bhairavi' | 'desh';
export type PlaybackStyle = 'recite' | 'song' | 'melody';

interface RagaPreset {
  label: string;
  taalLabel: string;
  tonicHz: number;
  bpm: number;
  beatsPerCycle: 6 | 8;
  // Scale ratios from tonic Sa (pure just-intonation devotional intervals)
  melody: Array<{ ratio: number; dur: number } | null>;
  // Tabla strokes per beat: 'dha' | 'ge' | 'na' | 'tin' | 'te' | null
  tabla: Array<'dha' | 'ge' | 'na' | 'tin' | 'te' | null>;
  // Manjira accent beats
  manjira: number[];
}

// Pure harmonic/just-intonation intervals for rich, serene Indian tonal feel
const RAGA_PRESETS: Record<BhajanRagaId, RagaPreset> = {
  // Raga Yaman / Bhupali inspired — serene, uplifting evening bhajans & aartis
  yaman: {
    label: 'Raga Yaman',
    taalLabel: 'Keherwa · 8 Beat',
    tonicHz: 277.18, // C#4 (classic temple harmonium Sa)
    bpm: 84,
    beatsPerCycle: 8,
    melody: [
      { ratio: 0.9375, dur: 1 }, // Ni (lower)
      { ratio: 1.0, dur: 1 },    // Sa
      { ratio: 1.125, dur: 1 },  // Re
      { ratio: 1.25, dur: 1 },   // Ga
      { ratio: 1.40625, dur: 1 },// Ma tivra (gentle Yaman color)
      { ratio: 1.5, dur: 2 },    // Pa (hold)
      { ratio: 1.25, dur: 1 },   // Ga
      { ratio: 1.5, dur: 1 },    // Pa
      { ratio: 1.6667, dur: 1 }, // Dha
      { ratio: 1.875, dur: 1 },  // Ni
      { ratio: 2.0, dur: 2 },    // Sa'
      { ratio: 1.6667, dur: 1 }, // Dha
      { ratio: 1.5, dur: 1 },    // Pa
      { ratio: 1.40625, dur: 1 },// Ma#
      { ratio: 1.25, dur: 1 },   // Ga
      { ratio: 1.125, dur: 2 },  // Re
      { ratio: 1.0, dur: 2 },    // Sa
      { ratio: 0.9375, dur: 1 }, // Ni (lower)
      { ratio: 1.0, dur: 1 },    // Sa
    ],
    tabla: ['dha', 'ge', 'na', 'tin', 'na', 'te', 'dha', 'na'],
    manjira: [0, 4],
  },

  // Raga Bhairavi inspired — soulful, meditative morning devotion & dhuns
  bhairavi: {
    label: 'Raga Bhairavi',
    taalLabel: 'Keherwa · 8 Beat',
    tonicHz: 261.63, // C4
    bpm: 74,
    beatsPerCycle: 8,
    melody: [
      { ratio: 1.0, dur: 1.5 },    // Sa
      { ratio: 1.0667, dur: 0.5 }, // re (komal)
      { ratio: 1.2, dur: 1 },      // ga (komal)
      { ratio: 1.3333, dur: 1 },   // ma
      { ratio: 1.5, dur: 2 },      // Pa
      { ratio: 1.3333, dur: 1 },   // ma
      { ratio: 1.2, dur: 1 },      // ga
      { ratio: 1.3333, dur: 1 },   // ma
      { ratio: 1.5, dur: 1 },      // Pa
      { ratio: 1.6, dur: 1 },      // dha (komal)
      { ratio: 1.5, dur: 1 },      // Pa
      { ratio: 1.3333, dur: 1 },   // ma
      { ratio: 1.2, dur: 1 },      // ga
      { ratio: 1.0667, dur: 1 },   // re
      { ratio: 1.0, dur: 2 },      // Sa
    ],
    tabla: ['dha', 'ge', 'na', 'te', 'na', 'tin', 'dha', 'ge'],
    manjira: [0, 2, 4, 6],
  },

  // Raga Desh / Pilu inspired — joyful, tender Krishna & Bal Ram bhajans
  desh: {
    label: 'Raga Desh',
    taalLabel: 'Dadra · 6 Beat',
    tonicHz: 293.66, // D4
    bpm: 92,
    beatsPerCycle: 6,
    melody: [
      { ratio: 1.0, dur: 1 },    // Sa
      { ratio: 1.125, dur: 1 },  // Re
      { ratio: 1.3333, dur: 1 }, // ma
      { ratio: 1.5, dur: 2 },    // Pa
      { ratio: 1.6667, dur: 1 }, // Dha
      { ratio: 1.5, dur: 1 },    // Pa
      { ratio: 1.3333, dur: 1 }, // ma
      { ratio: 1.25, dur: 1 },   // Ga
      { ratio: 1.125, dur: 1 },  // Re
      { ratio: 1.0, dur: 2 },    // Sa
      { ratio: 1.5, dur: 1 },    // Pa
      { ratio: 1.875, dur: 1 },  // Ni
      { ratio: 2.0, dur: 2 },    // Sa'
      { ratio: 1.7778, dur: 1 }, // ni (komal)
      { ratio: 1.6667, dur: 1 }, // Dha
      { ratio: 1.5, dur: 1 },    // Pa
      { ratio: 1.3333, dur: 1 }, // ma
      { ratio: 1.25, dur: 1 },   // Ga
      { ratio: 1.125, dur: 1 },  // Re
      { ratio: 1.0, dur: 2 },    // Sa
    ],
    tabla: ['dha', 'tin', 'na', 'dha', 'te', 'na'],
    manjira: [0, 3],
  },
};

export function pickRagaForTrack(trackId: string, verseType: string): BhajanRagaId {
  if (
    trackId === 'bhajan-62' ||
    trackId === 'bhajan-63' ||
    trackId === 'bhajan-64' ||
    trackId === 'bhajan-68' ||
    trackId === 'bhagwat-29'
  ) {
    return 'desh';
  }
  if (
    trackId === 'bhajan-60' ||
    trackId === 'bhajan-61' ||
    trackId === 'bhajan-65' ||
    trackId === 'bhajan-67' ||
    trackId === 'stuti-23-full' ||
    trackId === 'shiv-57'
  ) {
    return 'bhairavi';
  }
  if (verseType === 'Aarti' || trackId === 'bhajan-59' || trackId === 'bhajan-69') {
    return 'yaman';
  }
  return 'yaman';
}

export function getRagaMeta(ragaId: BhajanRagaId): { label: string; taalLabel: string } {
  const p = RAGA_PRESETS[ragaId];
  return { label: p.label, taalLabel: p.taalLabel };
}

export class BhajanMusicEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private droneOscs: OscillatorNode[] = [];
  private noiseBuffer: AudioBuffer | null = null;
  private timer: number | null = null;
  private running = false;

  private activeRaga: BhajanRagaId = 'yaman';
  private nextBeatTime = 0;
  private beatIdx = 0;
  private melodyIdx = 0;
  private nextMelodyTime = 0;
  private targetVolume = 0.28;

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
    if (!this.noiseBuffer) {
      const len = Math.floor(this.ctx.sampleRate * 0.15);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i += 1) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }
    return this.ctx;
  }

  public unlock() {
    this.ensureContext();
  }

  public isRunning(): boolean {
    return this.running;
  }

  public setVolume(vol: number) {
    this.targetVolume = Math.max(0.02, Math.min(0.85, vol));
    if (this.masterGain && this.ctx && this.running) {
      this.masterGain.gain.setTargetAtTime(this.targetVolume, this.ctx.currentTime, 0.12);
    }
  }

  public start(ragaId: BhajanRagaId, volume: number) {
    if (this.running && this.activeRaga === ragaId) {
      this.setVolume(volume);
      return;
    }
    this.stopImmediate();

    const ctx = this.ensureContext();
    if (!ctx) return;

    this.activeRaga = ragaId;
    this.targetVolume = Math.max(0.02, Math.min(0.85, volume));

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, ctx.currentTime);
    master.gain.exponentialRampToValueAtTime(this.targetVolume, ctx.currentTime + 0.35);
    master.connect(ctx.destination);
    this.masterGain = master;

    // Subtle warm Sa-Pa-Sa' harmonium/tanpura bed
    const preset = RAGA_PRESETS[ragaId];
    const droneFilter = ctx.createBiquadFilter();
    droneFilter.type = 'lowpass';
    droneFilter.frequency.setValueAtTime(420, ctx.currentTime);
    const droneGain = ctx.createGain();
    droneGain.gain.setValueAtTime(0.22, ctx.currentTime);
    droneFilter.connect(droneGain);
    droneGain.connect(master);

    const droneFreqs = [preset.tonicHz * 0.5, preset.tonicHz * 0.75, preset.tonicHz];
    this.droneOscs = droneFreqs.map((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = idx === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(f, ctx.currentTime);
      g.gain.setValueAtTime(idx === 0 ? 0.3 : 0.18, ctx.currentTime);
      osc.connect(g);
      g.connect(droneFilter);
      osc.start();
      return osc;
    });

    this.beatIdx = 0;
    this.melodyIdx = 0;
    this.nextBeatTime = ctx.currentTime + 0.06;
    this.nextMelodyTime = ctx.currentTime + 0.08;
    this.running = true;

    this.scheduler();
    this.timer = window.setInterval(() => this.scheduler(), 60);
  }

  public stop() {
    if (!this.running) return;
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.running = false;
    const ctx = this.ctx;
    const master = this.masterGain;
    const oscs = [...this.droneOscs];
    this.droneOscs = [];
    this.masterGain = null;

    if (ctx && master) {
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setTargetAtTime(0.0001, now, 0.12);
      setTimeout(() => {
        oscs.forEach((o) => {
          try {
            o.stop();
            o.disconnect();
          } catch {
            // already stopped
          }
        });
        try {
          master.disconnect();
        } catch {
          // ignore
        }
      }, 450);
    }
  }

  private stopImmediate() {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.running = false;
    this.droneOscs.forEach((o) => {
      try {
        o.stop();
        o.disconnect();
      } catch {
        // ignore
      }
    });
    this.droneOscs = [];
    if (this.masterGain) {
      try {
        this.masterGain.disconnect();
      } catch {
        // ignore
      }
      this.masterGain = null;
    }
  }

  private scheduler() {
    if (!this.running || !this.ctx || !this.masterGain) return;
    const preset = RAGA_PRESETS[this.activeRaga];
    const secPerBeat = 60 / preset.bpm;
    const lookahead = 0.22;

    // Schedule tabla + manjira beats
    while (this.nextBeatTime < this.ctx.currentTime + lookahead) {
      const stroke = preset.tabla[this.beatIdx % preset.beatsPerCycle];
      if (stroke) {
        this.triggerTabla(stroke, this.nextBeatTime);
      }
      if (preset.manjira.includes(this.beatIdx % preset.beatsPerCycle)) {
        this.triggerManjira(this.nextBeatTime);
      }
      this.nextBeatTime += secPerBeat;
      this.beatIdx += 1;
    }

    // Schedule warm harmonium melody phrase
    while (this.nextMelodyTime < this.ctx.currentTime + lookahead) {
      const note = preset.melody[this.melodyIdx % preset.melody.length];
      const durBeats = note ? note.dur : 1;
      const durSec = durBeats * secPerBeat;
      if (note) {
        this.triggerHarmonium(preset.tonicHz * note.ratio, this.nextMelodyTime, durSec * 0.94);
      }
      this.nextMelodyTime += durSec;
      this.melodyIdx += 1;
    }
  }

  private triggerHarmonium(freq: number, time: number, dur: number) {
    const ctx = this.ctx;
    const out = this.masterGain;
    if (!ctx || !out) return;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(980, time);
    filter.Q.setValueAtTime(0.85, time);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(0.32, time + 0.055);
    env.gain.setTargetAtTime(0.22, time + 0.14, 0.15);
    env.gain.setTargetAtTime(0.0001, time + Math.max(0.08, dur - 0.14), 0.06);

    // Classic slightly detuned double-reed harmonium shimmer
    const osc1 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, time);

    const osc2 = ctx.createOscillator();
    osc2.type = 'sawtooth';
    osc2.frequency.setValueAtTime(freq * 1.0035, time);
    const reedMix = ctx.createGain();
    reedMix.gain.setValueAtTime(0.18, time);

    osc1.connect(filter);
    osc2.connect(reedMix);
    reedMix.connect(filter);
    filter.connect(env);
    env.connect(out);

    osc1.start(time);
    osc2.start(time);
    const stopAt = time + dur + 0.25;
    osc1.stop(stopAt);
    osc2.stop(stopAt);
  }

  private triggerTabla(stroke: 'dha' | 'ge' | 'na' | 'tin' | 'te', time: number) {
    const ctx = this.ctx;
    const out = this.masterGain;
    if (!ctx || !out) return;

    // Bass bayan ("dha" / "ge")
    if (stroke === 'dha' || stroke === 'ge') {
      const bass = ctx.createOscillator();
      const bEnv = ctx.createGain();
      bass.type = 'sine';
      bass.frequency.setValueAtTime(stroke === 'dha' ? 116 : 104, time);
      bass.frequency.exponentialRampToValueAtTime(stroke === 'dha' ? 66 : 74, time + 0.22);
      bEnv.gain.setValueAtTime(0.0001, time);
      bEnv.gain.linearRampToValueAtTime(stroke === 'dha' ? 0.52 : 0.34, time + 0.008);
      bEnv.gain.exponentialRampToValueAtTime(0.0001, time + 0.3);
      bass.connect(bEnv);
      bEnv.connect(out);
      bass.start(time);
      bass.stop(time + 0.34);
    }

    // Treble dayan ring ("dha" / "na" / "tin")
    if (stroke === 'dha' || stroke === 'na' || stroke === 'tin') {
      const dayan = ctx.createOscillator();
      const dEnv = ctx.createGain();
      dayan.type = 'sine';
      const pitch = stroke === 'tin' ? 352 : stroke === 'na' ? 330 : 294;
      dayan.frequency.setValueAtTime(pitch * 1.03, time);
      dayan.frequency.exponentialRampToValueAtTime(pitch, time + 0.08);
      dEnv.gain.setValueAtTime(0.0001, time);
      dEnv.gain.linearRampToValueAtTime(stroke === 'na' ? 0.22 : 0.16, time + 0.004);
      dEnv.gain.exponentialRampToValueAtTime(0.0001, time + 0.2);
      dayan.connect(dEnv);
      dEnv.connect(out);
      dayan.start(time);
      dayan.stop(time + 0.24);
    }

    // Crisp rim tap ("te" / "na")
    if ((stroke === 'te' || stroke === 'na') && this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(stroke === 'te' ? 1450 : 2400, time);
      bp.Q.setValueAtTime(2.6, time);
      const nEnv = ctx.createGain();
      nEnv.gain.setValueAtTime(0.0001, time);
      nEnv.gain.linearRampToValueAtTime(stroke === 'te' ? 0.18 : 0.12, time + 0.003);
      nEnv.gain.exponentialRampToValueAtTime(0.0001, time + 0.048);
      src.connect(bp);
      bp.connect(nEnv);
      nEnv.connect(out);
      src.start(time);
      src.stop(time + 0.06);
    }
  }

  private triggerManjira(time: number) {
    const ctx = this.ctx;
    const out = this.masterGain;
    if (!ctx || !out) return;

    const partials = [
      { f: 4180, g: 0.045, d: 0.24 },
      { f: 6290, g: 0.028, d: 0.16 },
    ];
    partials.forEach((p) => {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(p.f, time);
      env.gain.setValueAtTime(0.0001, time);
      env.gain.linearRampToValueAtTime(p.g, time + 0.003);
      env.gain.exponentialRampToValueAtTime(0.0001, time + p.d);
      osc.connect(env);
      env.connect(out);
      osc.start(time);
      osc.stop(time + p.d + 0.03);
    });
  }
}

export const bhajanMusicEngine = new BhajanMusicEngine();
