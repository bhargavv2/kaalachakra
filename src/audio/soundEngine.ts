import type { GameEvent } from '../game/types.ts';

type AudioContextCtor = new () => AudioContext;

function resolveAudioContextCtor(): AudioContextCtor | null {
  try {
    if (typeof globalThis === 'undefined') return null;
    const g = globalThis as unknown as {
      AudioContext?: AudioContextCtor;
      webkitAudioContext?: AudioContextCtor;
    };
    return g.AudioContext ?? g.webkitAudioContext ?? null;
  } catch {
    return null;
  }
}

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private muted: boolean;
  private paused = false;
  private disposed = false;

  constructor(initialMuted = false) {
    this.muted = initialMuted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.updateMasterGain();
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    this.updateMasterGain();
  }

  public unlock(): boolean {
    if (this.disposed) return false;
    try {
      if (!this.ctx) {
        const Ctor = resolveAudioContextCtor();
        if (!Ctor) return false;
        const ctx = new Ctor();
        const master = ctx.createGain();
        master.gain.setValueAtTime(this.effectiveMasterLevel(), ctx.currentTime);
        master.connect(ctx.destination);
        this.ctx = ctx;
        this.masterGain = master;
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      this.updateMasterGain();
      return true;
    } catch {
      return false;
    }
  }

  private static readonly PENTATONIC_SCALE = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.5] as const;

  public handleEvents(events: readonly GameEvent[]): void {
    for (const ev of events) {
      switch (ev.type) {
        case 'holi_hit': {
          const note =
            SoundEngine.PENTATONIC_SCALE[
              Math.min(SoundEngine.PENTATONIC_SCALE.length - 1, Math.max(0, ev.combo - 1))
            ];
          this.playChime(ev.golden ? 1046.5 : note, ev.golden ? 0.25 : 0.14);
          if (ev.golden) this.playChime(1318.5, 0.22, 0.05);
          break;
        }
        case 'holi_decoy':
        case 'diwali_dud':
        case 'hit_hazard':
          this.playThud();
          break;
        case 'diwali_cascade': {
          const note =
            SoundEngine.PENTATONIC_SCALE[
              Math.min(SoundEngine.PENTATONIC_SCALE.length - 1, Math.max(0, ev.depth - 1))
            ];
          this.playChime(ev.mega ? 1046.5 : note, ev.mega ? 0.28 : 0.16);
          if (ev.mega || ev.depth >= 3) {
            this.playChime(1318.5, 0.22, 0.045);
          }
          break;
        }
        case 'kite_star':
          this.playChime(ev.power ? 880 : 659.25, ev.power ? 0.26 : 0.14);
          if (ev.power) this.playChime(1174.66, 0.22, 0.06);
          break;
        case 'kite_slash':
          this.playChime(740, 0.1);
          this.playChime(987.77, 0.12, 0.035);
          break;
        case 'kite_cut':
          this.playChime(659.25, 0.18);
          this.playChime(987.77, 0.22, 0.06);
          break;
        case 'boat_pickup':
          this.playChime(ev.boost ? 783.99 : 587.33, ev.boost ? 0.24 : 0.13);
          break;
        case 'overtake':
          this.playChime(523.25, 0.16);
          this.playChime(659.25, 0.18, 0.07);
          this.playChime(1046.5, 0.24, 0.14);
          break;
        case 'round_complete':
          this.playFanfare();
          break;
        default:
          break;
      }
    }
  }

  public playTick(urgent = false): void {
    this.playChime(urgent ? 987.77 : 740, 0.07, 0);
  }

  public playChime(freq: number, duration = 0.16, delay = 0): void {
    const ready = this.readyAudio();
    if (!ready) return;
    const { ctx, master } = ready;
    try {
      const start = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.11, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0008, start + duration);
      osc.connect(gain);
      gain.connect(master);
      osc.start(start);
      osc.stop(start + duration + 0.02);
    } catch {
      // No-op in restricted contexts.
    }
  }

  public playThud(): void {
    const ready = this.readyAudio();
    if (!ready) return;
    const { ctx, master } = ready;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.exponentialRampToValueAtTime(58, now + 0.16);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.12, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
      osc.connect(gain);
      gain.connect(master);
      osc.start(now);
      osc.stop(now + 0.18);
    } catch {
      // No-op.
    }
  }

  public playFanfare(): void {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
      this.playChime(f, 0.34, idx * 0.075);
    });
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    try {
      if (this.ctx && typeof this.ctx.close === 'function') {
        void this.ctx.close().catch(() => {});
      }
    } catch {
      // Ignore audio teardown errors.
    }
    this.ctx = null;
    this.masterGain = null;
  }

  private readyAudio(): { ctx: AudioContext; master: GainNode } | null {
    if (this.disposed || this.muted || this.paused) return null;
    if (!this.ctx || !this.masterGain) {
      if (!this.unlock()) return null;
    }
    if (!this.ctx || !this.masterGain) return null;
    return { ctx: this.ctx, master: this.masterGain };
  }

  private effectiveMasterLevel(): number {
    return this.muted || this.paused ? 0 : 0.72;
  }

  private updateMasterGain(): void {
    if (!this.ctx || !this.masterGain || this.disposed) return;
    try {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.effectiveMasterLevel(), now, 0.04);
    } catch {
      // Ignore Web Audio gain failures.
    }
  }
}
