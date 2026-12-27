import { describe, expect, it } from 'vitest';
import { SoundEngine } from '../src/audio/soundEngine.ts';
import { FIXED_DT, GameController } from '../src/game/controller.ts';
import { CHAPTERS, getSolutionCommands } from '../src/game/levels.ts';
import {
  SLOTS_PER_TAKE,
  TICKS_PER_COMMAND,
  TOTAL_TICKS,
  WIN_HOLD_TICKS,
  isWalkableCell,
  type ChapterId,
  type Command,
  type SealedTape,
  type SimState,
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

function runChapterSolution(chapterId: ChapterId): SimState {
  const chapter = CHAPTERS[chapterId];
  let tapes: SealedTape[] = [];
  const lastIndex = chapter.roles.length - 1;

  for (let i = 0; i < lastIndex; i++) {
    const role = chapter.roles[i];
    tapes = sealTape(tapes, role, getSolutionCommands(chapterId, role), chapter);
  }

  const finalRole = chapter.roles[lastIndex];
  const finalCommands = padTape(getSolutionCommands(chapterId, finalRole));
  let sim = createInitialSimState(chapter, tapes, lastIndex);

  for (let tick = 0; tick < TOTAL_TICKS; tick++) {
    const slot = Math.floor(tick / TICKS_PER_COMMAND);
    sim = stepSimulation(sim, finalCommands[slot]);
    if (sim.won || sim.timedOut) {
      break;
    }
  }

  return sim;
}

function stepSlots(
  initial: SimState,
  slotCommands: readonly Command[],
): { sim: SimState; events: SimState['events'][number][] } {
  let sim = initial;
  const events: SimState['events'][number][] = [];
  for (const cmd of slotCommands) {
    for (let sub = 0; sub < TICKS_PER_COMMAND; sub++) {
      sim = stepSimulation(sim, cmd);
      events.push(...sim.events);
    }
  }
  return { sim, events };
}

describe('Walkable grid geometry', () => {
  it('accepts only the 13 cross cells within radius 3', () => {
    const walkable: string[] = [];
    for (let x = -4; x <= 4; x++) {
      for (let z = -4; z <= 4; z++) {
        if (isWalkableCell(x, z)) {
          walkable.push(`${x},${z}`);
        }
      }
    }
    expect(walkable).toHaveLength(13);
    expect(isWalkableCell(0, 0)).toBe(true);
    expect(isWalkableCell(-3, 0)).toBe(true);
    expect(isWalkableCell(3, 0)).toBe(true);
    expect(isWalkableCell(0, -3)).toBe(true);
    expect(isWalkableCell(0, 3)).toBe(true);
    expect(isWalkableCell(1, 1)).toBe(false);
    expect(isWalkableCell(-4, 0)).toBe(false);
    expect(isWalkableCell(0, 4)).toBe(false);
  });
});

describe('Appendix timing contract', () => {
  it('wins Chapter I (2 roles) at tick 179', () => {
    const sim = runChapterSolution(1);
    expect(sim.won).toBe(true);
    expect(sim.timedOut).toBe(false);
    expect(sim.heldWinTicks).toBe(WIN_HOLD_TICKS);
    expect(sim.tick).toBe(179);
  });

  it('wins Chapter II (3 roles) at tick 209', () => {
    const sim = runChapterSolution(2);
    expect(sim.won).toBe(true);
    expect(sim.timedOut).toBe(false);
    expect(sim.heldWinTicks).toBe(WIN_HOLD_TICKS);
    expect(sim.tick).toBe(209);
  });

  it('wins Chapter III (4 roles) at tick 239', () => {
    const sim = runChapterSolution(3);
    expect(sim.won).toBe(true);
    expect(sim.timedOut).toBe(false);
    expect(sim.heldWinTicks).toBe(WIN_HOLD_TICKS);
    expect(sim.tick).toBe(239);
  });

  it('enforces before-state gate check on simultaneous arrival (slot 2)', () => {
    const chapter = CHAPTERS[1];
    const tapes = sealTape([], 'holi', ['L', 'L', 'L'], chapter);
    const initial = createInitialSimState(chapter, tapes, 1);

    // Slot 0: Diwali -> (1,0), Holi -> (-1,0)
    // Slot 1: Diwali waits '.', Holi -> (-2,0)
    // Slot 2: Holi moves (-2,0)->(-3,0), Diwali tries (1,0)->(2,0) simultaneously.
    // Because `before` has Holi at (-2,0), Diwali is blocked at (1,0).
    const { sim, events } = stepSlots(initial, ['R', '.', 'R']);
    expect(sim.actors.holi?.pos).toEqual([-3, 0]);
    expect(sim.actors.diwali?.pos).toEqual([1, 0]);
    expect(events).toContainEqual({ type: 'gate_blocked', role: 'diwali', cell: [2, 0] });
  });

  it('fails gate entry when Holi leaves the west station before Diwali enters', () => {
    const chapter = CHAPTERS[1];
    // Holi arrives at slot 2, then steps right back to (-2, 0) at slot 4.
    const tapes = sealTape([], 'holi', ['L', 'L', 'L', '.', 'R'], chapter);
    const initial = createInitialSimState(chapter, tapes, 1);

    // Diwali reaches (1,0) at slot 3, tries to enter (2,0) at slot 4 while Holi leaves (-3,0).
    // Wait: at slot 4 `before`, Holi is still at (-3,0), so slot 4 enters (2,0),
    // whereas at slot 5 `before`, Holi is at (-2,0) and blocks entry to (2,0).
    const { sim, events } = stepSlots(initial, ['.', '.', '.', 'R', '.', 'R']);
    expect(sim.actors.holi?.pos).toEqual([-2, 0]);
    expect(sim.actors.diwali?.pos).toEqual([1, 0]);
    expect(events).toContainEqual({ type: 'gate_blocked', role: 'diwali', cell: [2, 0] });
  });
});

describe('Chapter II mirror puzzle', () => {
  it('blocks (0, -2) when mirror stays south, and opens when Diwali presses E', () => {
    const chapter = CHAPTERS[2];
    let tapes = sealTape([], 'holi', ['L', 'L', 'L'], chapter);
    // Diwali reaches (3, 0) without pressing E (mirror remains 'south')
    tapes = sealTape(tapes, 'diwali', ['.', '.', '.', 'R', 'R', 'R'], chapter);

    const blockedStart = createInitialSimState(chapter, tapes, 2);
    const blockedRes = stepSlots(blockedStart, ['.', '.', '.', '.', '.', '.', 'U', 'U', 'U']);
    expect(blockedRes.sim.mirrorDirection).toBe('south');
    expect(blockedRes.sim.actors.sankranti?.pos).toEqual([0, -1]);
    expect(blockedRes.events).toContainEqual({
      type: 'gate_blocked',
      role: 'sankranti',
      cell: [0, -2],
    });

    // Now Diwali presses E at slot 6 to rotate mirror north
    tapes = sealTape(tapes, 'diwali', ['.', '.', '.', 'R', 'R', 'R', 'E'], chapter);
    const openStart = createInitialSimState(chapter, tapes, 2);
    const openRes = stepSlots(openStart, ['.', '.', '.', '.', '.', '.', 'U', 'U', 'U']);
    expect(openRes.sim.mirrorDirection).toBe('north');
    expect(openRes.sim.actors.sankranti?.pos).toEqual([0, -3]);
    expect(openRes.events).toContainEqual({
      type: 'mirror_rotated',
      role: 'diwali',
      direction: 'north',
    });
  });
});

describe('Chapter III kite line and mirror puzzle', () => {
  it('blocks (0, 2) while kite line is short, and opens after Sankranti presses E', () => {
    const chapter = CHAPTERS[3];
    let tapes = sealTape([], 'holi', ['L', 'L', 'L'], chapter);
    tapes = sealTape(tapes, 'diwali', ['.', '.', '.', 'R', 'R', 'R', 'E'], chapter);
    tapes = sealTape(
      tapes,
      'sankranti',
      ['.', '.', '.', '.', '.', '.', 'U', 'U', 'U'],
      chapter,
    );

    const blockedStart = createInitialSimState(chapter, tapes, 3);
    const blockedRes = stepSlots(blockedStart, [
      '.',
      '.',
      '.',
      '.',
      '.',
      '.',
      '.',
      '.',
      '.',
      'D',
      'D',
      'D',
    ]);
    expect(blockedRes.sim.kiteLine).toBe('short');
    expect(blockedRes.sim.actors.onam?.pos).toEqual([0, 1]);
    expect(blockedRes.events).toContainEqual({
      type: 'gate_blocked',
      role: 'onam',
      cell: [0, 2],
    });

    tapes = sealTape(
      tapes,
      'sankranti',
      ['.', '.', '.', '.', '.', '.', 'U', 'U', 'U', 'E'],
      chapter,
    );
    const openStart = createInitialSimState(chapter, tapes, 3);
    const openRes = stepSlots(openStart, [
      '.',
      '.',
      '.',
      '.',
      '.',
      '.',
      '.',
      '.',
      '.',
      'D',
      'D',
      'D',
    ]);
    expect(openRes.sim.kiteLine).toBe('long');
    expect(openRes.sim.actors.onam?.pos).toEqual([0, 3]);
    expect(openRes.events).toContainEqual({
      type: 'kite_toggled',
      role: 'sankranti',
      mode: 'long',
    });
  });
});

describe('Gate entry-only invariant', () => {
  it('allows an actor inside [2, 0] to exit even after Holi leaves [-3, 0]', () => {
    const chapter = CHAPTERS[1];
    // Holi reaches (-3,0) at slot 2, stays at slot 3 and 4, then leaves to (-2,0) at slot 5
    const tapes = sealTape([], 'holi', ['L', 'L', 'L', '.', '.', 'R'], chapter);
    const initial = createInitialSimState(chapter, tapes, 1);

    // Diwali steps into [2, 0] at slot 4 (before Holi leaves), then at slot 5 exits [2, 0] -> [1, 0]
    const atGate = stepSlots(initial, ['.', '.', '.', 'R', 'R']);
    expect(atGate.sim.actors.diwali?.pos).toEqual([2, 0]);

    const exitedLeft = stepSlots(atGate.sim, ['L']);
    expect(exitedLeft.sim.eastGateOpen).toBe(false);
    expect(exitedLeft.sim.actors.diwali?.pos).toEqual([1, 0]);

    // Also verify forward exit [2, 0] -> [3, 0] when gate closes
    const exitedRight = stepSlots(atGate.sim, ['R']);
    expect(exitedRight.sim.eastGateOpen).toBe(false);
    expect(exitedRight.sim.actors.diwali?.pos).toEqual([3, 0]);
  });
});

describe('Win hold boundary (119 vs 120 ticks & reset on gap)', () => {
  it('does not win at 119 consecutive ticks and wins at the 120th tick', () => {
    const chapter = CHAPTERS[1];
    const tapes = sealTape([], 'holi', ['L', 'L', 'L'], chapter);
    let sim = createInitialSimState(chapter, tapes, 1);
    const diwaliCmds = getSolutionCommands(1, 'diwali');

    // Run 178 ticks: arrival happens at tick 59 (heldWinTicks=1), so tick 178 has heldWinTicks=119
    for (let tick = 0; tick < 178; tick++) {
      const slot = Math.floor(tick / TICKS_PER_COMMAND);
      sim = stepSimulation(sim, diwaliCmds[slot] ?? '.');
    }

    expect(sim.tick).toBe(178);
    expect(sim.heldWinTicks).toBe(119);
    expect(sim.won).toBe(false);

    // 179th tick completes 120 consecutive hold ticks
    sim = stepSimulation(sim, '.');
    expect(sim.tick).toBe(179);
    expect(sim.heldWinTicks).toBe(120);
    expect(sim.won).toBe(true);
  });

  it('resets heldWinTicks to 0 if an actor steps off station for a slot', () => {
    const chapter = CHAPTERS[1];
    const tapes = sealTape([], 'holi', ['L', 'L', 'L'], chapter);
    let sim = createInitialSimState(chapter, tapes, 1);
    const diwaliCmds = getSolutionCommands(1, 'diwali');

    // Reach both stations at slot 5 (tick 60) and hold until slot 10 (tick 100 -> heldWinTicks = 41)
    for (let tick = 0; tick < 100; tick++) {
      const slot = Math.floor(tick / TICKS_PER_COMMAND);
      sim = stepSimulation(sim, diwaliCmds[slot] ?? '.');
    }
    expect(sim.heldWinTicks).toBe(41);

    // Step off station for 1 slot (slot 10: 'L' to [2,0]), then step back (slot 11: 'R' to [3,0])
    const steppedOff = stepSlots(sim, ['L']);
    expect(steppedOff.sim.actors.diwali?.pos).toEqual([2, 0]);
    expect(steppedOff.sim.allAtStations).toBe(false);
    expect(steppedOff.sim.heldWinTicks).toBe(0);

    const steppedBack = stepSlots(steppedOff.sim, ['R']);
    expect(steppedBack.sim.actors.diwali?.pos).toEqual([3, 0]);
    expect(steppedBack.sim.allAtStations).toBe(true);
    expect(steppedBack.sim.heldWinTicks).toBe(1);

    // Must hold another 119 ticks to win
    sim = steppedBack.sim;
    for (let i = 0; i < 118; i++) {
      sim = stepSimulation(sim, '.');
    }
    expect(sim.heldWinTicks).toBe(119);
    expect(sim.won).toBe(false);

    sim = stepSimulation(sim, '.');
    expect(sim.heldWinTicks).toBe(120);
    expect(sim.won).toBe(true);
  });
});

describe('30 fps vs 60 fps accumulator equivalence', () => {
  it('produces identical simulation states for 30 fps and 60 fps frame deltas', () => {
    const ctrl30 = new GameController({ initialChapter: 1, startImmediately: true, storage: null });
    const ctrl60 = new GameController({ initialChapter: 1, startImmediately: true, storage: null });

    ctrl30.pressDirection('L');
    ctrl60.pressDirection('L');

    // Run 0.5 seconds (30 ticks): 15 frames at 30 fps vs 30 frames at 60 fps
    for (let i = 0; i < 15; i++) {
      ctrl30.advanceTime(1 / 30);
    }
    for (let i = 0; i < 30; i++) {
      ctrl60.advanceTime(FIXED_DT);
    }

    ctrl30.releaseDirection('L');
    ctrl60.releaseDirection('L');

    // Seal Holi and run Diwali for 3 seconds (90 frames at 30fps vs 180 frames at 60fps)
    ctrl30.sealTake();
    ctrl60.sealTake();
    // Advance through rewind
    for (let i = 0; i < 30; i++) {
      ctrl30.advanceTime(1 / 30);
    }
    for (let i = 0; i < 60; i++) {
      ctrl60.advanceTime(FIXED_DT);
    }

    ctrl30.pressDirection('R');
    ctrl60.pressDirection('R');
    for (let i = 0; i < 90; i++) {
      ctrl30.advanceTime(1 / 30);
    }
    for (let i = 0; i < 180; i++) {
      ctrl60.advanceTime(FIXED_DT);
    }

    const snap30 = ctrl30.getSnapshot();
    const snap60 = ctrl60.getSnapshot();
    expect(snap30.sim.tick).toBe(snap60.sim.tick);
    expect(snap30.sim.actors).toEqual(snap60.sim.actors);
    expect(snap30.sim.heldWinTicks).toBe(snap60.sim.heldWinTicks);
    expect(snap30.sim.won).toBe(snap60.sim.won);
    expect(snap30.phase).toBe(snap60.phase);
    expect(snap30.phase).toBe('chapter_won');
  });

  it('clamps huge frame deltas to MAX_FRAME_DT (0.1s -> 6 ticks)', () => {
    const ctrl = new GameController({ initialChapter: 1, startImmediately: true, storage: null });
    ctrl.advanceTime(5.0);
    expect(ctrl.getSnapshot().sim.tick).toBe(6);
  });
});

describe('Tapes, controller rewind, timeout preservation, and storage resilience', () => {
  it('pads, computes arrival slots, seals, and undoes tapes cleanly', () => {
    const ch1 = CHAPTERS[1];
    expect(padTape(['L', 'L'])).toHaveLength(SLOTS_PER_TAKE);
    expect(computeArrivalSlot(['L', 'L', 'L'], 'holi', ch1)).toBe(2);
    expect(computeArrivalSlot(['.', '.', '.', 'R', 'R', 'R'], 'diwali', ch1)).toBe(5);
    expect(computeArrivalSlot(['R', 'R', 'R'], 'diwali', ch1)).toBeNull();

    let tapes = sealTape([], 'holi', ['L', 'L', 'L'], ch1);
    expect(tapes).toHaveLength(1);
    expect(tapes[0].arrivalSlot).toBe(2);

    tapes = sealTape(tapes, 'diwali', ['.', '.', '.', 'R', 'R', 'R'], ch1);
    expect(tapes).toHaveLength(2);
    expect(tapes[1].arrivalSlot).toBe(5);

    const undone = undoLastTape(tapes);
    expect(undone).toHaveLength(1);
    expect(undone[0].role).toBe('holi');
  });

  it('preserves sealed tapes on timeout and take restart, clears on chapter restart', () => {
    const ctrl = new GameController({ initialChapter: 2, startImmediately: true, storage: null });
    ctrl.setReducedMotion(true);

    // Move Holi to station and seal Take 1
    ctrl.pressDirection('L');
    for (let i = 0; i < 30; i++) {
      ctrl.advanceTime(FIXED_DT);
    }
    ctrl.releaseDirection('L');
    expect(ctrl.sealTake()).toBe(true);
    expect(ctrl.getSnapshot().sealedTapes).toHaveLength(1);
    expect(ctrl.getSnapshot().sim.activeRole).toBe('diwali');

    // Idle until timeout (TOTAL_TICKS = 1800 = 30s)
    for (let i = 0; i < TOTAL_TICKS; i++) {
      ctrl.advanceTime(FIXED_DT);
    }

    const timedOutSnap = ctrl.getSnapshot();
    expect(timedOutSnap.phase).toBe('timed_out');
    expect(timedOutSnap.sim.timedOut).toBe(true);
    expect(timedOutSnap.sim.tick).toBe(TOTAL_TICKS);
    expect(timedOutSnap.sealedTapes).toHaveLength(1);

    // Restarting the take preserves sealed tapes
    ctrl.restartTake();
    const restartedTake = ctrl.getSnapshot();
    expect(restartedTake.phase).toBe('playing');
    expect(restartedTake.sim.tick).toBe(0);
    expect(restartedTake.sealedTapes).toHaveLength(1);
    expect(restartedTake.sim.activeRole).toBe('diwali');

    // Undo restores activeRole to Holi
    expect(ctrl.undoTake()).toBe(true);
    expect(ctrl.getSnapshot().sealedTapes).toHaveLength(0);
    expect(ctrl.getSnapshot().sim.activeRole).toBe('holi');

    // Seal again and restart chapter clears everything
    ctrl.sealTake();
    expect(ctrl.getSnapshot().sealedTapes).toHaveLength(1);
    ctrl.restartChapter();
    expect(ctrl.getSnapshot().sealedTapes).toHaveLength(0);
    expect(ctrl.getSnapshot().sim.activeRole).toBe('holi');
  });

  it('plays reverse rewind animation unless reducedMotion is enabled', () => {
    const ctrl = new GameController({ initialChapter: 1, startImmediately: true, storage: null });
    ctrl.pressDirection('L');
    for (let i = 0; i < 30; i++) {
      ctrl.advanceTime(FIXED_DT);
    }
    ctrl.releaseDirection('L');
    expect(ctrl.getSnapshot().sim.tick).toBe(30);

    ctrl.restartTake();
    expect(ctrl.getSnapshot().phase).toBe('rewinding');
    let prevTick = ctrl.getSnapshot().sim.tick;
    let guard = 0;
    while (ctrl.getSnapshot().phase === 'rewinding' && guard < 100) {
      ctrl.advanceTime(FIXED_DT);
      const snap = ctrl.getSnapshot();
      if (snap.phase === 'rewinding') {
        expect(snap.sim.tick).toBeLessThan(prevTick);
        prevTick = snap.sim.tick;
      }
      guard++;
    }
    expect(guard).toBeGreaterThan(1);
    expect(ctrl.getSnapshot().phase).toBe('playing');
    expect(ctrl.getSnapshot().sim.tick).toBe(0);
  });

  it('retries held directional input on command boundaries and ignores repeat single actions', () => {
    const ctrl = new GameController({ initialChapter: 1, startImmediately: true, storage: null });
    ctrl.setReducedMotion(true);

    // Repeated Space keydown should NOT seal multiple times
    const mockSpaceRepeat = {
      code: 'Space',
      repeat: true,
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      preventDefault: () => {},
    } as unknown as KeyboardEvent;
    ctrl.handleKeyDown(mockSpaceRepeat);
    expect(ctrl.getSnapshot().sealedTapes).toHaveLength(0);

    // Seal Holi empty and verify Diwali retries held 'R' past closed gate once Holi isn't there
    // Instead: seal Holi arriving at slot 2, start Diwali holding 'R' from tick 0.
    // Slot 0: (1,0). Slot 1: blocked at (1,0). Slot 2: blocked at (1,0). Slot 3: enters (2,0)!
    ctrl.pressDirection('L');
    for (let i = 0; i < 30; i++) {
      ctrl.advanceTime(FIXED_DT);
    }
    ctrl.releaseDirection('L');
    ctrl.sealTake();

    ctrl.pressDirection('R');
    for (let i = 0; i < 50; i++) {
      ctrl.advanceTime(FIXED_DT);
    }
    expect(ctrl.getSnapshot().sim.actors.diwali?.pos).toEqual([3, 0]);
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
      expect(activeCallbacks.size).toBe(1);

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

    const corruptedStorage = {
      getItem: () => '{invalid json',
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    expect(loadProgress(corruptedStorage)).toEqual(DEFAULT_PROGRESS);
    expect(saveProgress(DEFAULT_PROGRESS, corruptedStorage)).toBe(false);

    const invalidFieldsStorage = {
      getItem: () =>
        JSON.stringify({
          version: 99,
          highestUnlockedChapter: 9,
          completedChapters: [1, 99, 'bad', 2],
          muted: 'yes',
          reducedMotion: true,
        }),
    };
    expect(loadProgress(invalidFieldsStorage)).toEqual({
      version: 1,
      highestUnlockedChapter: 3,
      completedChapters: [1, 2],
      muted: false,
      reducedMotion: true,
    });

    const store = new Map<string, string>();
    const workingStorage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
    };
    const saved = saveProgress(
      {
        version: 1,
        highestUnlockedChapter: 2,
        completedChapters: [1],
        muted: true,
        reducedMotion: false,
      },
      workingStorage,
    );
    expect(saved).toBe(true);
    expect(store.has(PROGRESS_STORAGE_KEY)).toBe(true);
    expect(loadProgress(workingStorage)).toEqual({
      version: 1,
      highestUnlockedChapter: 2,
      completedChapters: [1],
      muted: true,
      reducedMotion: false,
    });
  });

  it('safe-guards SoundEngine when AudioContext is unavailable', () => {
    const sound = new SoundEngine(false);
    expect(sound.unlock()).toBe(false);
    sound.playStep('holi');
    sound.playGateChime('diwali');
    sound.playGateBlocked();
    sound.playMirrorClick();
    sound.playKiteWhoosh();
    sound.playSealEcho();
    sound.playChapterHarmony(true);
    sound.setMuted(true);
    expect(sound.isMuted()).toBe(true);
    sound.dispose();
  });
});
