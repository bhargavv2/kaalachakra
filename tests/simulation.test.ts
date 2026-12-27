import { describe, expect, it } from 'vitest';
import { SoundEngine } from '../src/audio/soundEngine.ts';
import { FIXED_DT, GameController, MAX_FRAME_DT } from '../src/game/controller.ts';
import { CHAPTERS, computeNextMovePlan, isWalkableForChapter } from '../src/game/levels.ts';
import {
  SLOTS_PER_TAKE,
  TICKS_PER_COMMAND,
  TOTAL_TICKS,
  WIN_HOLD_TICKS,
  type ChapterId,
  type Command,
  type RoleId,
  type SealedTape,
} from '../src/game/state.ts';
import { createInitialSimState, stepSimulation } from '../src/game/step.ts';
import {
  DEFAULT_PROGRESS,
  PROGRESS_STORAGE_KEY,
  computeArrivalSlot,
  loadProgress,
  padTape,
  saveProgress,
  sealTape,
  undoLastTape,
} from '../src/game/tapes.ts';

function runRecordedTracks(
  chapterId: ChapterId,
  tracksByRole: Partial<Record<RoleId, readonly Command[]>>,
  maxTicks = TOTAL_TICKS,
) {
  const chapter = CHAPTERS[chapterId];
  const finalIndex = chapter.roles.length - 1;
  const sealedTapes: SealedTape[] = chapter.roles.slice(0, finalIndex).map((role) => ({
    role,
    commands: padTape(tracksByRole[role] ?? []),
    arrivalSlot: null,
  }));
  const activeCommands = padTape(tracksByRole[chapter.roles[finalIndex]] ?? []);

  let sim = createInitialSimState(chapter, sealedTapes, finalIndex);
  for (let t = 0; t < maxTicks; t++) {
    const slot = Math.floor(t / TICKS_PER_COMMAND);
    const isCommandTick = t % TICKS_PER_COMMAND === TICKS_PER_COMMAND - 1;
    sim = stepSimulation(sim, isCommandTick ? activeCommands[slot] : undefined);
    if (sim.won || sim.timedOut) {
      break;
    }
  }
  return sim;
}

describe('7x7 Courtyard geometry & pillars', () => {
  it('blocks sanctum walls and corner garden pillars while keeping 39 walkable cells', () => {
    const ch = CHAPTERS[3];
    let walkable = 0;
    for (let x = -3; x <= 3; x++) {
      for (let z = -3; z <= 3; z++) {
        if (isWalkableForChapter(ch, x, z)) walkable++;
      }
    }
    expect(walkable).toBe(39);
    // Sanctum flanking walls block backdoor entry to gated stations
    expect(isWalkableForChapter(ch, 3, -1)).toBe(false);
    expect(isWalkableForChapter(ch, 3, 1)).toBe(false);
    expect(isWalkableForChapter(ch, -1, -3)).toBe(false);
    expect(isWalkableForChapter(ch, 1, -3)).toBe(false);
    expect(isWalkableForChapter(ch, -1, 3)).toBe(false);
    expect(isWalkableForChapter(ch, 1, 3)).toBe(false);
    // Courtyard inner lanes and out-of-bounds checks
    expect(isWalkableForChapter(ch, -2, -1)).toBe(true);
    expect(isWalkableForChapter(ch, 4, 0)).toBe(false);
  });
});

describe('Chapter I–III solutions, relics & scoring', () => {
  it('wins Chapter I with verified solution tapes and awards 3 stars & score', () => {
    const sim = runRecordedTracks(1, CHAPTERS[1].solutionTapes);
    expect(sim.won).toBe(true);
    expect(sim.stars).toBe(3);
    expect(sim.score).toBeGreaterThan(500);
    expect(sim.heldWinTicks).toBe(WIN_HOLD_TICKS);
  });

  it('wins Chapter II with mirror rotation and verified solution tapes', () => {
    const sim = runRecordedTracks(2, CHAPTERS[2].solutionTapes);
    expect(sim.won).toBe(true);
    expect(sim.mirrorDirection).toBe('north');
    expect(sim.stars).toBe(3);
  });

  it('wins Chapter III with mirror rotation and extended kite line', () => {
    const sim = runRecordedTracks(3, CHAPTERS[3].solutionTapes);
    expect(sim.won).toBe(true);
    expect(sim.mirrorDirection).toBe('north');
    expect(sim.kiteLine).toBe('long');
    expect(sim.stars).toBe(3);
  });

  it('requires collecting all festival offerings before station activates and opens gate', () => {
    // Holi walks straight left to (-3, 0) without gathering (-2, -1) and (-2, 1)
    const sim = runRecordedTracks(1, {
      holi: ['L', 'L', 'L'],
      diwali: CHAPTERS[1].solutionTapes.diwali,
    });
    expect(sim.won).toBe(false);
    expect(sim.actors.holi?.onStationCell).toBe(true);
    expect(sim.actors.holi?.allRelicsCollected).toBe(false);
    expect(sim.actors.holi?.atStation).toBe(false);
    expect(sim.eastGateOpen).toBe(false);
  });

  it('blocks (0, -2) in Chapter II when Diwali skips rotating the mirror north', () => {
    const diwaliNoRotate = CHAPTERS[2].solutionTapes.diwali!.filter((c) => c !== 'E');
    const sim = runRecordedTracks(2, {
      holi: CHAPTERS[2].solutionTapes.holi,
      diwali: diwaliNoRotate,
      sankranti: CHAPTERS[2].solutionTapes.sankranti,
    });
    expect(sim.won).toBe(false);
    expect(sim.mirrorDirection).toBe('south');
    expect(sim.northGateOpen).toBe(false);
  });

  it('blocks (0, 2) in Chapter III when Sankranti skips extending the kite line', () => {
    const sankrantiShort = CHAPTERS[3].solutionTapes.sankranti!.filter((c) => c !== 'E');
    const sim = runRecordedTracks(3, {
      holi: CHAPTERS[3].solutionTapes.holi,
      diwali: CHAPTERS[3].solutionTapes.diwali,
      sankranti: sankrantiShort,
      onam: CHAPTERS[3].solutionTapes.onam,
    });
    expect(sim.won).toBe(false);
    expect(sim.kiteLine).toBe('short');
    expect(sim.southGateOpen).toBe(false);
  });
});

describe('BFS Move Coach & Gate Invariants', () => {
  it('plans shortest route around pillars toward nearest uncollected offering then station', () => {
    const ch = CHAPTERS[1];
    let sim = createInitialSimState(ch, [], 0);
    const plan0 = computeNextMovePlan(ch, sim);
    expect(plan0.goalKind).toBe('relic');
    expect(plan0.direction).toBe('L');

    // Follow BFS coach step by step for Holi until reaching station (-3, 0)
    for (let s = 0; s < 10; s++) {
      const p = computeNextMovePlan(ch, sim);
      if (!p.direction) break;
      for (let t = 0; t < TICKS_PER_COMMAND; t++) {
        sim = stepSimulation(sim, t === TICKS_PER_COMMAND - 1 ? p.direction : undefined);
      }
    }
    expect(sim.actors.holi?.allRelicsCollected).toBe(true);
    expect(sim.actors.holi?.atStation).toBe(true);
    expect(sim.eastGateOpen).toBe(true);
  });

  it('allows an actor inside [2, 0] to exit even after Holi leaves [-3, 0]', () => {
    const holiLeaves: Command[] = [...CHAPTERS[1].solutionTapes.holi!, '.', '.', '.', '.', 'R']; // leaves at slot 11
    let sim = createInitialSimState(
      CHAPTERS[1],
      [{ role: 'holi', commands: padTape(holiLeaves), arrivalSlot: null }],
      1,
    );
    const diwaliToGate = CHAPTERS[1].solutionTapes.diwali!.slice(0, 10); // arrives at (2,0) at slot 9
    let wasInsideEastGate = false;
    let exitedAfterClosed = false;

    for (let slot = 0; slot < 16; slot++) {
      const cmd: Command =
        slot < diwaliToGate.length ? diwaliToGate[slot] : slot === 13 ? 'L' : '.';
      for (let sub = 0; sub < TICKS_PER_COMMAND; sub++) {
        sim = stepSimulation(sim, sub === TICKS_PER_COMMAND - 1 ? cmd : undefined);
      }
      if (sim.actors.diwali?.pos[0] === 2 && sim.actors.diwali?.pos[1] === 0) {
        wasInsideEastGate = true;
      }
      if (wasInsideEastGate && !sim.eastGateOpen && sim.actors.diwali?.pos[0] === 1) {
        exitedAfterClosed = true;
      }
    }
    expect(wasInsideEastGate).toBe(true);
    expect(exitedAfterClosed).toBe(true);
  });
});

describe('Win hold boundary (119 vs 120 ticks & reset on gap)', () => {
  it('does not win at 119 consecutive ticks and wins at the 120th tick', () => {
    const ch1 = CHAPTERS[1];
    const holiTape = padTape(ch1.solutionTapes.holi!);
    const diwaliCmds = ch1.solutionTapes.diwali!;
    // First command reaches (3, 0) at slot 10 -> tick 109 (110th tick), win occurs at +119 ticks = tick 229
    let sim = createInitialSimState(ch1, [{ role: 'holi', commands: holiTape, arrivalSlot: null }], 1);
    for (let t = 0; t < 228; t++) {
      const slot = Math.floor(t / TICKS_PER_COMMAND);
      const isCmd = t % TICKS_PER_COMMAND === TICKS_PER_COMMAND - 1;
      sim = stepSimulation(sim, isCmd ? diwaliCmds[slot] ?? '.' : undefined);
    }
    expect(sim.heldWinTicks).toBe(119);
    expect(sim.won).toBe(false);

    sim = stepSimulation(sim);
    expect(sim.heldWinTicks).toBe(120);
    expect(sim.won).toBe(true);
  });

  it('resets heldWinTicks to 0 if an actor steps off station for a slot', () => {
    const ch1 = CHAPTERS[1];
    const holiTape = padTape(ch1.solutionTapes.holi!);
    const diwaliGap: Command[] = [...ch1.solutionTapes.diwali!, '.', 'L', 'R'];
    const sim = runRecordedTracks(1, { holi: holiTape, diwali: diwaliGap }, 235);
    expect(sim.won).toBe(false);
    expect(sim.heldWinTicks).toBeLessThan(120);
  });
});

describe('30 fps vs 60 fps accumulator equivalence', () => {
  it('produces identical simulation states for 30 fps and 60 fps frame deltas', () => {
    const ch1 = CHAPTERS[1];
    const holiTape = padTape(ch1.solutionTapes.holi!);

    const ctrl60 = new GameController({ initialChapter: 1, startImmediately: true, storage: null });
    ctrl60.setReducedMotion(true);
    const ctrl30 = new GameController({ initialChapter: 1, startImmediately: true, storage: null });
    ctrl30.setReducedMotion(true);

    // Run Holi solution on both
    const drive = (ctrl: GameController, frameDt: number, framesPerSlot: number) => {
      for (const cmd of holiTape.slice(0, 8)) {
        ctrl.queueCommand(cmd);
        for (let f = 0; f < framesPerSlot; f++) ctrl.advanceTime(frameDt);
      }
      ctrl.sealTake();
      for (const cmd of ch1.solutionTapes.diwali!) {
        ctrl.queueCommand(cmd);
        for (let f = 0; f < framesPerSlot; f++) ctrl.advanceTime(frameDt);
      }
      for (let f = 0; f < 130 * (framesPerSlot / 10); f++) ctrl.advanceTime(frameDt);
    };

    drive(ctrl60, FIXED_DT, 10);
    drive(ctrl30, FIXED_DT * 2, 5);

    expect(ctrl60.getSnapshot().phase).toBe('chapter_won');
    expect(ctrl30.getSnapshot().phase).toBe('chapter_won');
    expect(ctrl60.getSnapshot().sim.tick).toBe(ctrl30.getSnapshot().sim.tick);
    expect(ctrl60.getSnapshot().sim.score).toBe(ctrl30.getSnapshot().sim.score);
  });

  it('clamps huge frame deltas to MAX_FRAME_DT (0.1s -> 6 ticks)', () => {
    const ctrl = new GameController({ initialChapter: 1, startImmediately: true, storage: null });
    ctrl.advanceTime(MAX_FRAME_DT * 5);
    expect(ctrl.getSnapshot().sim.tick).toBe(6);
  });
});

describe('Tapes, controller rewind, timeout preservation, and storage resilience', () => {
  it('pads, computes arrival slots, seals, and undoes tapes cleanly', () => {
    const ch1 = CHAPTERS[1];
    expect(padTape(['L', 'L'])).toHaveLength(SLOTS_PER_TAKE);
    expect(computeArrivalSlot(ch1.solutionTapes.holi!, 'holi', ch1)).toBe(6);
    expect(computeArrivalSlot(ch1.solutionTapes.diwali!, 'diwali', ch1)).toBe(10);
    expect(computeArrivalSlot(['L', 'L', 'L'], 'holi', ch1)).toBeNull();

    let tapes = sealTape([], 'holi', ch1.solutionTapes.holi!, ch1);
    expect(tapes).toHaveLength(1);
    expect(tapes[0].arrivalSlot).toBe(6);

    const undone = undoLastTape(tapes);
    expect(undone).toHaveLength(0);
  });

  it('preserves sealed tapes on timeout and take restart, clears on chapter restart', () => {
    const ctrl = new GameController({ initialChapter: 2, startImmediately: true, storage: null });
    ctrl.setReducedMotion(true);

    for (const cmd of CHAPTERS[2].solutionTapes.holi!) {
      ctrl.queueCommand(cmd);
      for (let i = 0; i < 10; i++) ctrl.advanceTime(FIXED_DT);
    }
    expect(ctrl.sealTake()).toBe(true);
    expect(ctrl.getSnapshot().sealedTapes).toHaveLength(1);
    expect(ctrl.getSnapshot().sim.activeRole).toBe('diwali');

    for (let i = 0; i < TOTAL_TICKS; i++) {
      ctrl.advanceTime(FIXED_DT);
    }
    expect(ctrl.getSnapshot().phase).toBe('timed_out');
    expect(ctrl.getSnapshot().sealedTapes).toHaveLength(1);

    ctrl.restartTake();
    expect(ctrl.getSnapshot().phase).toBe('playing');
    expect(ctrl.getSnapshot().sealedTapes).toHaveLength(1);

    expect(ctrl.undoTake()).toBe(true);
    expect(ctrl.getSnapshot().sealedTapes).toHaveLength(0);

    ctrl.sealTake();
    ctrl.restartChapter();
    expect(ctrl.getSnapshot().sealedTapes).toHaveLength(0);
    expect(ctrl.getSnapshot().sim.activeRole).toBe('holi');
  });

  it('maintains at most one active RAF loop across restarts', () => {
    let nextId = 1;
    const activeCallbacks = new Map<number, FrameRequestCallback>();
    const origRaf = globalThis.requestAnimationFrame;
    const origCancel = globalThis.cancelAnimationFrame;

    globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) => {
      const id = nextId++;
      activeCallbacks.set(id, cb);
      return id;
    }) as typeof requestAnimationFrame;
    globalThis.cancelAnimationFrame = ((id: number) => {
      activeCallbacks.delete(id);
    }) as typeof cancelAnimationFrame;

    try {
      const ctrl = new GameController({ initialChapter: 1, startImmediately: true, storage: null });
      ctrl.startLoop();
      ctrl.startLoop();
      expect(activeCallbacks.size).toBe(1);
      ctrl.stopLoop();
      expect(activeCallbacks.size).toBe(0);
    } finally {
      globalThis.requestAnimationFrame = origRaf;
      globalThis.cancelAnimationFrame = origCancel;
    }
  });

  it('handles corrupted, invalid, and throwing storage gracefully', () => {
    expect(loadProgress(null)).toEqual(DEFAULT_PROGRESS);
    const corrupted = {
      getItem: () => '{invalid json',
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    expect(loadProgress(corrupted)).toEqual(DEFAULT_PROGRESS);
    expect(saveProgress(DEFAULT_PROGRESS, corrupted)).toBe(false);

    const store = new Map<string, string>();
    const working = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    };
    expect(
      saveProgress(
        {
          version: 1,
          highestUnlockedChapter: 2,
          completedChapters: [1],
          bestStars: { 1: 3 },
          bestScores: { 1: 1200 },
          muted: false,
          reducedMotion: false,
          coachEnabled: true,
        },
        working,
      ),
    ).toBe(true);
    expect(store.has(PROGRESS_STORAGE_KEY)).toBe(true);
    expect(loadProgress(working).bestStars[1]).toBe(3);
  });

  it('safe-guards SoundEngine when AudioContext is unavailable', () => {
    const sound = new SoundEngine(false);
    expect(sound.unlock()).toBe(false);
    sound.playRelicChime('holi', 1);
    sound.playStep('holi');
    sound.playGateChime('diwali');
    sound.playGateBlocked();
    sound.playMirrorClick();
    sound.playKiteWhoosh();
    sound.playSealEcho();
    sound.playChapterHarmony(true);
    sound.dispose();
  });

  it('persists Guided vs Pure Puzzle preference and awards +20% mastery score bonus', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    };

    const guided = new GameController({ initialChapter: 1, startImmediately: true, storage: null });
    guided.setReducedMotion(true);
    for (const cmd of CHAPTERS[1].solutionTapes.holi!) {
      guided.queueCommand(cmd);
      for (let i = 0; i < 10; i++) guided.advanceTime(FIXED_DT);
    }
    guided.sealTake();
    for (const cmd of CHAPTERS[1].solutionTapes.diwali!) {
      guided.queueCommand(cmd);
      for (let i = 0; i < 10; i++) guided.advanceTime(FIXED_DT);
    }
    for (let i = 0; i < 120; i++) guided.advanceTime(FIXED_DT);
    const guidedScore = guided.getSnapshot().sim.score;

    const pure = new GameController({ initialChapter: 1, startImmediately: true, storage });
    pure.setReducedMotion(true);
    pure.toggleCoach();
    expect(pure.getSnapshot().progress.coachEnabled).toBe(false);
    expect(loadProgress(storage).coachEnabled).toBe(false);

    for (const cmd of CHAPTERS[1].solutionTapes.holi!) {
      pure.queueCommand(cmd);
      for (let i = 0; i < 10; i++) pure.advanceTime(FIXED_DT);
    }
    pure.sealTake();
    for (const cmd of CHAPTERS[1].solutionTapes.diwali!) {
      pure.queueCommand(cmd);
      for (let i = 0; i < 10; i++) pure.advanceTime(FIXED_DT);
    }
    for (let i = 0; i < 120; i++) pure.advanceTime(FIXED_DT);
    const pureSnap = pure.getSnapshot();
    expect(pureSnap.phase).toBe('chapter_won');
    expect(pureSnap.sim.score).toBe(Math.round(guidedScore * 1.2));
    expect(pureSnap.progress.bestScores[1]).toBe(pureSnap.sim.score);
  });
});
