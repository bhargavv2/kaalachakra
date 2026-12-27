import { describe, expect, it } from 'vitest';
import { SoundEngine } from '../src/audio/soundEngine.ts';
import { ArcadeController } from '../src/game/arcadeController.ts';
import { createDiwaliRuntime, stepDiwali, tapDiwaliAt } from '../src/game/engines/diwaliEngine.ts';
import { createHoliRuntime, stepHoli, throwHoliAt } from '../src/game/engines/holiEngine.ts';
import {
  createOnamRuntime,
  setOnamNormalizedX,
  stepOnam,
  steerOnamLane,
} from '../src/game/engines/onamEngine.ts';
import { createSankrantiRuntime, stepSankranti } from '../src/game/engines/sankrantiEngine.ts';
import {
  DEFAULT_ARCADE_PROGRESS,
  SAVE_STORAGE_KEY,
  loadProgress,
  saveProgress,
} from '../src/game/storage.ts';
import {
  FIXED_DT,
  MAX_FRAME_DT,
  TRIAL_STEPS_REQUIRED,
  createSeededRng,
} from '../src/game/types.ts';

describe('Login, Persistence & SoundEngine Resilience', () => {
  it('validates login name, enters lobby, and persists cleanly', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    };
    const ctrl = new ArcadeController({ storage });
    expect(ctrl.getSnapshot().phase).toBe('login');
    expect(ctrl.loginPlayer('   ')).toBe(false);
    expect(ctrl.loginPlayer('Bhargav')).toBe(true);
    expect(ctrl.getSnapshot().phase).toBe('lobby');
    expect(ctrl.getSnapshot().save.playerName).toBe('Bhargav');
    expect(loadProgress(storage).hasLoggedIn).toBe(true);
  });

  it('handles corrupted, null, and throwing storage gracefully', () => {
    expect(loadProgress(null)).toEqual(DEFAULT_ARCADE_PROGRESS);
    const broken = {
      getItem: () => '{bad json',
      setItem: () => {
        throw new Error('QuotaExceeded');
      },
    };
    expect(loadProgress(broken)).toEqual(DEFAULT_ARCADE_PROGRESS);
    expect(saveProgress(DEFAULT_ARCADE_PROGRESS, broken)).toBe(false);

    const map = new Map<string, string>();
    const okStore = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => void map.set(k, v),
    };
    expect(
      saveProgress({ ...DEFAULT_ARCADE_PROGRESS, playerName: 'Aarav', hasLoggedIn: true }, okStore),
    ).toBe(true);
    expect(map.has(SAVE_STORAGE_KEY)).toBe(true);
    expect(loadProgress(okStore).playerName).toBe('Aarav');
  });

  it('safe-guards SoundEngine when AudioContext is absent', () => {
    const sound = new SoundEngine(false);
    expect(sound.unlock()).toBe(false);
    sound.handleEvents([
      { type: 'holi_hit', x: 0, y: 1, z: 0, golden: true, combo: 5 },
      { type: 'diya_lit', x: 0, y: 0, z: 0, chain: true },
      { type: 'kite_cut', x: 0, y: 0, z: 2 },
      { type: 'overtake', rank: 1 },
      { type: 'round_complete', gameId: 'onam', score: 1500, stars: 3 },
    ]);
    sound.dispose();
  });
});

describe('Four Festival Engines & Guided 4-Move Trial', () => {
  it('runs 4-step guided Diwali practice trial before auto-starting live game', () => {
    const ctrl = new ArcadeController({ storage: null, roundDuration: 45 });
    ctrl.loginPlayer('Grandpa');
    ctrl.startGame('diwali');
    expect(ctrl.getSnapshot().phase).toBe('trial');
    expect(ctrl.getSnapshot().trialTotal).toBe(TRIAL_STEPS_REQUIRED);

    for (let i = 0; i < 4; i++) {
      const snap = ctrl.getSnapshot();
      expect(snap.timeLeft).toBe(45); // Clock stays paused during warm-up trial
      const unlit = snap.diwali!.diyas.find((d) => !d.lit)!;
      ctrl.handleWorldClick(unlit.x, unlit.z);
    }

    // Automatically promotes to real round with fresh timer once 4 practice steps finish
    expect(ctrl.getSnapshot().phase).toBe('playing');
    expect(ctrl.getSnapshot().timeLeft).toBe(45);
  });

  it('Holi: scores escalating combo hits, golden slow-mo, and penalizes decoys', () => {
    const rt = createHoliRuntime(createSeededRng('holi-test'), 45, false);
    rt.world = {
      ...rt.world,
      targets: [
        { id: 901, kind: 'color', x: 1, y: 0.72, z: 0, vx: 1, bobPhase: 0, radius: 0.58, colorIndex: 0, hit: false },
        { id: 902, kind: 'golden', x: -1, y: 0.95, z: 0, vx: 1, bobPhase: 0, radius: 0.54, colorIndex: 1, hit: false },
        { id: 903, kind: 'decoy', x: 2.5, y: 0.72, z: 0, vx: 1, bobPhase: 0, radius: 0.58, colorIndex: 2, hit: false },
      ],
    };

    expect(throwHoliAt(rt, 1, 0)[0]?.type).toBe('holi_hit');
    expect(rt.score).toBe(100);
    expect(rt.combo).toBe(1);

    expect(throwHoliAt(rt, -1, 0)[0]?.type).toBe('holi_hit');
    expect(rt.world.slowMoTimer).toBe(0.5);
    expect(rt.score).toBe(320);

    expect(throwHoliAt(rt, 2.5, 0)[0]?.type).toBe('holi_decoy');
    expect(rt.combo).toBe(0);
    expect(rt.score).toBe(245);

    stepHoli(rt, FIXED_DT);
    expect(rt.elapsed).toBeCloseTo(FIXED_DT);
  });

  it('Diwali: ignites dark diyas and triggers golden chain reactions', () => {
    const rt = createDiwaliRuntime(createSeededRng('diwali-test'), 45, false);
    rt.world = {
      ...rt.world,
      diyas: rt.world.diyas.map((d) =>
        d.id === 4 ? { ...d, lit: false, golden: false } : d.id === 5 ? { ...d, lit: false, golden: true } : d,
      ),
    };
    const chainEv = tapDiwaliAt(rt, -0.95, 0);
    expect(chainEv.filter((e) => e.type === 'diya_lit').length).toBeGreaterThanOrEqual(2);
    stepDiwali(rt, FIXED_DT);
    expect(rt.elapsed).toBeCloseTo(FIXED_DT);
  });

  it('Sankranti: flies kite, collects stars, cuts rival kites from above, and handles crow hits', () => {
    const rt = createSankrantiRuntime(createSeededRng('kite-test'), 45, false);
    rt.world = {
      ...rt.world,
      playerX: 0,
      playerY: 0.4,
      entities: [
        { id: 50, kind: 'star', x: 0, y: 0.4, z: 2.1, vx: 0, vz: 0, colorIndex: 0, collected: false, nearMissed: false },
        { id: 51, kind: 'rival', x: 0, y: 0.1, z: 2.1, vx: 0, vz: 0, colorIndex: 1, collected: false, nearMissed: false },
        { id: 52, kind: 'crow', x: 0, y: 0.4, z: 2.1, vx: 0, vz: 0, colorIndex: 0, collected: false, nearMissed: false },
      ],
    };

    const events = stepSankranti(rt, { moveX: 0, moveY: 0 }, FIXED_DT);
    expect(events.some((e) => e.type === 'kite_star')).toBe(true);
    expect(events.some((e) => e.type === 'kite_cut')).toBe(true);
    expect(events.some((e) => e.type === 'hit_hazard')).toBe(true);
    expect(rt.world.starsCollected).toBe(1);
    expect(rt.world.kitesCut).toBe(1);
    expect(rt.shields).toBe(2);
  });

  it('Onam: steers lanes, triggers speed surge, and awards overtake bonus', () => {
    const rt = createOnamRuntime(createSeededRng('onam-test'), 45, false);
    steerOnamLane(rt, 1);
    expect(rt.world.targetLane).toBe(3);
    setOnamNormalizedX(rt, -1);
    expect(rt.world.targetLane).toBe(0);

    rt.world = {
      ...rt.world,
      playerX: 0,
      targetLane: 2,
      rank: 3,
      items: [
        { id: 80, kind: 'flower', x: 0, z: 2.0, collected: false },
        { id: 81, kind: 'boost', x: 0, z: 2.0, collected: false },
      ],
      rivals: rt.world.rivals.map((r) => ({ ...r, progress: rt.world.distance - 5 })),
    };

    const events = stepOnam(rt, 0, FIXED_DT);
    expect(events.filter((e) => e.type === 'boat_pickup')).toHaveLength(2);
    expect(events.some((e) => e.type === 'overtake')).toBe(true);
    expect(rt.world.rank).toBe(1);
  });

  it('completes round at 120 Hz fixed stepping and maintains single active RAF loop', () => {
    let nextId = 1;
    const rafs = new Map<number, FrameRequestCallback>();
    const origRaf = globalThis.requestAnimationFrame;
    const origCancel = globalThis.cancelAnimationFrame;

    globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) => {
      const id = nextId++;
      rafs.set(id, cb);
      return id;
    }) as typeof requestAnimationFrame;
    globalThis.cancelAnimationFrame = ((id: number) => void rafs.delete(id)) as typeof cancelAnimationFrame;

    try {
      const ctrl = new ArcadeController({ roundDuration: 1, storage: null, skipTrialByDefault: true });
      ctrl.loginPlayer('Player');
      ctrl.startGame('holi');
      ctrl.advanceTime(MAX_FRAME_DT * 4);
      expect(ctrl.getSnapshot().elapsed).toBeCloseTo(0.1, 2);

      for (let i = 0; i < 120; i++) ctrl.advanceTime(FIXED_DT);
      expect(ctrl.getSnapshot().phase).toBe('round_over');
      expect(ctrl.getSnapshot().lastResult?.playerName).toBe('Player');

      ctrl.startLoop();
      ctrl.startLoop();
      expect(rafs.size).toBe(1);
      ctrl.stopLoop();
      expect(rafs.size).toBe(0);
    } finally {
      globalThis.requestAnimationFrame = origRaf;
      globalThis.cancelAnimationFrame = origCancel;
    }
  });
});
