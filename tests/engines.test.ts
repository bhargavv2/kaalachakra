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
  isCosmeticUnlocked,
  loadProgress,
  saveProgress,
} from '../src/game/storage.ts';
import {
  FIXED_DT,
  MAX_FRAME_DT,
  createSeededRng,
  getTodaySeedCode,
} from '../src/game/types.ts';

describe('Seeded Daily PRNG & Storage Resilience', () => {
  it('generates identical deterministic sequences for identical daily seeds', () => {
    const code = getTodaySeedCode(new Date('2026-12-27T10:00:00Z'));
    expect(code).toBe('FEST-20261227');
    const a = createSeededRng(code);
    const b = createSeededRng(code);
    for (let i = 0; i < 12; i++) {
      expect(a.next()).toBe(b.next());
    }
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
    expect(saveProgress({ ...DEFAULT_ARCADE_PROGRESS, playerName: 'Bhargav' }, okStore)).toBe(true);
    expect(map.has(SAVE_STORAGE_KEY)).toBe(true);
    expect(loadProgress(okStore).playerName).toBe('Bhargav');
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

describe('Four Festival Arcade Engines', () => {
  it('Holi: scores escalating combo hits, golden slow-mo, and penalizes decoys', () => {
    const rt = createHoliRuntime(createSeededRng('holi-test'), 45);
    const colorTarget = rt.world.targets.find((t) => t.kind === 'color') ?? rt.world.targets[0];
    rt.world = {
      ...rt.world,
      targets: [
        { ...colorTarget, id: 901, kind: 'color', x: 1, z: 0 },
        { ...colorTarget, id: 902, kind: 'golden', x: -1, z: 0 },
        { ...colorTarget, id: 903, kind: 'decoy', x: 2.5, z: 0 },
      ],
    };

    const e1 = throwHoliAt(rt, 1, 0);
    expect(e1[0]?.type).toBe('holi_hit');
    expect(rt.score).toBe(100);
    expect(rt.combo).toBe(1);

    const e2 = throwHoliAt(rt, -1, 0);
    expect(e2[0]?.type).toBe('holi_hit');
    expect(rt.world.slowMoTimer).toBe(0.5);
    expect(rt.score).toBe(320); // +220 golden * 1

    const e3 = throwHoliAt(rt, 2.5, 0);
    expect(e3[0]?.type).toBe('holi_decoy');
    expect(rt.combo).toBe(0);
    expect(rt.score).toBe(245);

    stepHoli(rt, FIXED_DT);
    expect(rt.elapsed).toBeCloseTo(FIXED_DT);
  });

  it('Diwali: ignites dark diyas, triggers golden chain reactions, and scales wind', () => {
    const rt = createDiwaliRuntime(createSeededRng('diwali-test'), 45);
    const unlit = rt.world.diyas.find((d) => !d.lit)!;
    const ev = tapDiwaliAt(rt, unlit.x, unlit.z);
    expect(ev.some((e) => e.type === 'diya_lit')).toBe(true);
    expect(rt.score).toBeGreaterThanOrEqual(80);

    // Golden diya at slot 5 (-0.95, 0) lights neighbor slot 4 (-2.8, 0)
    rt.world = {
      ...rt.world,
      diyas: rt.world.diyas.map((d) =>
        d.id === 4 ? { ...d, lit: false, golden: false } : d.id === 5 ? { ...d, lit: false, golden: true } : d,
      ),
    };
    const chainEv = tapDiwaliAt(rt, -0.95, 0);
    expect(chainEv.filter((e) => e.type === 'diya_lit').length).toBeGreaterThanOrEqual(2);

    // Advance past gust cooldown
    for (let i = 0; i < 120; i++) stepDiwali(rt, FIXED_DT);
    expect(rt.elapsed).toBeCloseTo(2);
  });

  it('Sankranti: flies kite, collects stars, cuts rival kites from above, and handles crow hits', () => {
    const rt = createSankrantiRuntime(createSeededRng('kite-test'), 45);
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
    const rt = createOnamRuntime(createSeededRng('onam-test'), 45);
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
    expect(rt.world.boostTimer).toBeGreaterThan(2);
  });
});

describe('ArcadeController: Championship, Family Mode, Clamping & Achievements', () => {
  it('completes all 4 Championship rounds and unlocks Grand Champion', () => {
    const ctrl = new ArcadeController({ roundDuration: 1, storage: null });
    ctrl.startChampionship();

    for (let g = 0; g < 4; g++) {
      expect(ctrl.getSnapshot().phase).toBe('playing');
      for (let t = 0; t < 65; t++) ctrl.advanceTime(FIXED_DT);
      expect(ctrl.getSnapshot().phase).toBe('round_over');
      ctrl.nextTurnOrRound();
    }

    const end = ctrl.getSnapshot();
    expect(end.phase).toBe('summary');
    expect(end.championshipResults).toHaveLength(4);
    expect(end.save.achievements).toContain('grand_champion');
  });

  it('runs Family Pass-and-Play across turns and tracks standings', () => {
    const ctrl = new ArcadeController({ roundDuration: 1, storage: null });
    ctrl.startFamilyMode(['Aarav', 'Diya'], 'diwali');
    expect(ctrl.getSnapshot().familyPlayers).toEqual(['Aarav', 'Diya']);

    for (let i = 0; i < 65; i++) ctrl.advanceTime(FIXED_DT);
    expect(ctrl.getSnapshot().phase).toBe('round_over');
    ctrl.nextTurnOrRound();
    expect(ctrl.getSnapshot().familyTurnIndex).toBe(1);

    for (let i = 0; i < 65; i++) ctrl.advanceTime(FIXED_DT);
    ctrl.nextTurnOrRound();
    expect(ctrl.getSnapshot().phase).toBe('summary');
    expect(ctrl.getSnapshot().familyBoard).toHaveLength(2);
  });

  it('clamps huge frame deltas and keeps at most one active RAF loop', () => {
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
      const ctrl = new ArcadeController({ roundDuration: 10, storage: null });
      ctrl.startQuickPlay('holi');
      ctrl.advanceTime(MAX_FRAME_DT * 4);
      expect(ctrl.getSnapshot().elapsed).toBeCloseTo(0.1, 3);

      ctrl.startLoop();
      ctrl.startLoop();
      expect(rafs.size).toBe(1);
      ctrl.stopLoop();
      expect(rafs.size).toBe(0);

      expect(isCosmeticUnlocked(ctrl.getSnapshot().save, 'classic')).toBe(true);
    } finally {
      globalThis.requestAnimationFrame = origRaf;
      globalThis.cancelAnimationFrame = origCancel;
    }
  });
});
