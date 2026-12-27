import type { ActorState, RoleId, VisualEvent } from '../game/state.ts';

interface VoiceNodes {
  readonly osc: OscillatorNode;
  readonly gain: GainNode;
  readonly baseFreq: number;
}

const ROLE_FREQUENCIES: Readonly<Record<RoleId, number>> = {
  holi: 261.63, // C4
  diwali: 329.63, // E4
  sankranti: 392.0, // G4
  onam: 523.25, // C5
};

const ROLE_WAVEFORMS: Readonly<Record<RoleId, OscillatorType>> = {
  holi: 'triangle',
  diwali: 'sine',
  sankranti: 'sine',
  onam: 'triangle',
};

type AudioContextCtor = new () => AudioContext;

function resolveAudioContextCtor(): AudioContextCtor | null {
  try {
    if (typeof globalThis === 'undefined') {
      return null;
    }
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
  private voices = new Map<RoleId, VoiceNodes>();
  private muted = false;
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
    if (this.disposed) {
      return false;
    }
    try {
      if (!this.ctx) {
        const Ctor = resolveAudioContextCtor();
        if (!Ctor) {
          return false;
        }
        const ctx = new Ctor();
        const master = ctx.createGain();
        master.gain.setValueAtTime(this.effectiveMasterLevel(), ctx.currentTime);
        master.connect(ctx.destination);
        this.ctx = ctx;
        this.masterGain = master;
        this.initRoleVoices(ctx, master);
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

  public syncRoleVoices(actors: readonly ActorState[]): void {
    if (!this.ctx || !this.masterGain || this.disposed) {
      return;
    }
    try {
      const now = this.ctx.currentTime;
      const activeSet = new Set<RoleId>();
      for (const actor of actors) {
        if (actor.atStation) {
          activeSet.add(actor.role);
        }
      }
      for (const [role, voice] of this.voices.entries()) {
        const target = !this.muted && !this.paused && activeSet.has(role) ? 0.045 : 0;
        voice.gain.gain.cancelScheduledValues(now);
        voice.gain.gain.setTargetAtTime(target, now, 0.08);
      }
    } catch {
      // Ignore audio scheduling errors in restricted contexts.
    }
  }

  public handleEvents(events: readonly VisualEvent[]): void {
    for (const event of events) {
      switch (event.type) {
        case 'step':
          this.playStep(event.role);
          break;
        case 'relic_collected':
          this.playRelicChime(event.role, event.remaining);
          break;
        case 'station_entered':
          this.playGateChime(event.role);
          break;
        case 'station_needs_relics':
        case 'gate_blocked':
          this.playGateBlocked();
          break;
        case 'mirror_rotated':
          this.playMirrorClick();
          break;
        case 'kite_toggled':
          this.playKiteWhoosh();
          break;
        case 'won':
          this.playChapterHarmony(event.chapterId === 3);
          break;
        default:
          break;
      }
    }
  }

  public playStep(role: RoleId): void {
    const ready = this.readyAudio();
    if (!ready) {
      return;
    }
    const { ctx, master } = ready;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const base = ROLE_FREQUENCIES[role] * 0.5;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(base * 1.15, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(60, base * 0.72), now + 0.065);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.09, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

      osc.connect(gain);
      gain.connect(master);
      osc.start(now);
      osc.stop(now + 0.08);
    } catch {
      // No-op if audio node creation fails.
    }
  }

  public playRelicChime(role: RoleId, remaining = 0): void {
    const ready = this.readyAudio();
    if (!ready) {
      return;
    }
    const { ctx, master } = ready;
    try {
      const now = ctx.currentTime;
      const base = ROLE_FREQUENCIES[role] * (remaining === 0 ? 1.5 : 1.25);
      this.triggerTone(ctx, master, base, now, 0.22, 0.09, 'sine');
      this.triggerTone(ctx, master, base * 1.25, now + 0.045, 0.26, 0.07, 'triangle');
    } catch {
      // No-op.
    }
  }

  public playGateChime(role: RoleId): void {
    const ready = this.readyAudio();
    if (!ready) {
      return;
    }
    const { ctx, master } = ready;
    try {
      const now = ctx.currentTime;
      const base = ROLE_FREQUENCIES[role];
      this.triggerTone(ctx, master, base, now, 0.38, 0.11, 'sine');
      this.triggerTone(ctx, master, base * 1.5, now + 0.04, 0.42, 0.07, 'triangle');
    } catch {
      // No-op.
    }
  }

  public playGateBlocked(): void {
    const ready = this.readyAudio();
    if (!ready) {
      return;
    }
    const { ctx, master } = ready;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(118, now);
      osc.frequency.exponentialRampToValueAtTime(72, now + 0.12);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.14, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

      osc.connect(gain);
      gain.connect(master);
      osc.start(now);
      osc.stop(now + 0.14);
    } catch {
      // No-op.
    }
  }

  public playMirrorClick(): void {
    const ready = this.readyAudio();
    if (!ready) {
      return;
    }
    const { ctx, master } = ready;
    try {
      const now = ctx.currentTime;
      this.triggerTone(ctx, master, 1046.5, now, 0.14, 0.09, 'sine');
      this.triggerTone(ctx, master, 1567.98, now + 0.02, 0.12, 0.05, 'triangle');
    } catch {
      // No-op.
    }
  }

  public playKiteWhoosh(): void {
    const ready = this.readyAudio();
    if (!ready) {
      return;
    }
    const { ctx, master } = ready;
    try {
      const now = ctx.currentTime;
      const duration = 0.28;
      const bufferSize = Math.max(1, Math.floor(ctx.sampleRate * duration));
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.sin((i / bufferSize) * Math.PI);
      }

      const source = ctx.createBufferSource();
      source.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(380, now);
      filter.frequency.exponentialRampToValueAtTime(1450, now + duration);
      filter.Q.setValueAtTime(1.8, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.14, now + 0.06);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

      source.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      source.start(now);
      source.stop(now + duration + 0.01);
    } catch {
      // No-op.
    }
  }

  public playSealEcho(): void {
    const ready = this.readyAudio();
    if (!ready) {
      return;
    }
    const { ctx, master } = ready;
    try {
      const now = ctx.currentTime;
      const notes = [392.0, 523.25, 659.25, 783.99];
      for (let i = 0; i < notes.length; i++) {
        this.triggerTone(ctx, master, notes[i], now + i * 0.055, 0.34, 0.075, 'sine');
      }
    } catch {
      // No-op.
    }
  }

  public playChapterHarmony(isFinale = false): void {
    const ready = this.readyAudio();
    if (!ready) {
      return;
    }
    const { ctx, master } = ready;
    try {
      const now = ctx.currentTime;
      const chord = isFinale
        ? [261.63, 329.63, 392.0, 523.25, 659.25, 783.99]
        : [261.63, 329.63, 392.0, 523.25];
      const sustain = isFinale ? 1.5 : 0.95;

      for (let i = 0; i < chord.length; i++) {
        this.triggerTone(ctx, master, chord[i], now + i * 0.07, sustain, 0.08, 'triangle');
      }
    } catch {
      // No-op.
    }
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    try {
      for (const voice of this.voices.values()) {
        try {
          voice.osc.stop();
          voice.osc.disconnect();
          voice.gain.disconnect();
        } catch {
          // Ignore already stopped oscillators.
        }
      }
      this.voices.clear();
      if (this.ctx) {
        void this.ctx.close().catch(() => {});
      }
    } catch {
      // No-op.
    } finally {
      this.ctx = null;
      this.masterGain = null;
    }
  }

  private initRoleVoices(ctx: AudioContext, master: GainNode): void {
    const roles: readonly RoleId[] = ['holi', 'diwali', 'sankranti', 'onam'];
    for (const role of roles) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const baseFreq = ROLE_FREQUENCIES[role];
      osc.type = ROLE_WAVEFORMS[role];
      osc.frequency.setValueAtTime(baseFreq, ctx.currentTime);
      gain.gain.setValueAtTime(0, ctx.currentTime);
      osc.connect(gain);
      gain.connect(master);
      osc.start(ctx.currentTime);
      this.voices.set(role, { osc, gain, baseFreq });
    }
  }

  private triggerTone(
    ctx: AudioContext,
    master: GainNode,
    freq: number,
    startTime: number,
    duration: number,
    peakGain: number,
    type: OscillatorType,
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    gain.connect(master);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  private readyAudio(): { ctx: AudioContext; master: GainNode } | null {
    if (this.disposed || this.muted || this.paused) {
      return null;
    }
    if (!this.ctx || !this.masterGain) {
      return null;
    }
    return { ctx: this.ctx, master: this.masterGain };
  }

  private effectiveMasterLevel(): number {
    return this.muted || this.paused ? 0 : 0.75;
  }

  private updateMasterGain(): void {
    if (!this.ctx || !this.masterGain) {
      return;
    }
    try {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.effectiveMasterLevel(), now, 0.03);
    } catch {
      // No-op.
    }
  }
}
