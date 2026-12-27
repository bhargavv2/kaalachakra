import { describe, expect, it } from 'vitest';
import { ArcadeController } from '../src/game/arcadeController.ts';
import { createDiwaliRuntime, stepDiwali, tapDiwaliAt } from '../src/game/engines/diwaliEngine.ts';
import { createHoliRuntime, stepHoli, throwHoliAt } from '../src/game/engines/holiEngine.ts';
import {
  ONAM_LANES,
  createOnamRuntime,
  stepOnam,
  steerOnamLane,
} from '../src/game/engines/onamEngine.ts';
import {
  createSankrantiRuntime,
  stepSankranti,
  triggerSankrantiSlash,
} from '../src/game/engines/sankrantiEngine.ts';
import { FIXED_DT, ROUND_DURATION_SECONDS, createSeededRng } from '../src/game/types.ts';

describe('KAALACHAKRA — Four Festival Engines & Controller', () => {
  it('requires a non-empty player name at login before unlocking the 4 games', () => {
    const ctrl = new ArcadeController({ storage: null });
    expect(ctrl.getSnapshot().phase).toBe('login');
    expect(ctrl.loginPlayer('   ')).toBe(false);
    expect(ctrl.loginPlayer('Aarav')).toBe(true);
    expect(ctrl.getSnapshot().phase).toBe('lobby');
    expect(ctrl.getSnapshot().save.playerName).toBe('Aarav');
  });

  it('starts every game in a 4-step Practice Trial before Live Match', () => {
    const ctrl = new ArcadeController({ storage: null });
    ctrl.loginPlayer('Meera');
    ctrl.startGame('holi');
    expect(ctrl.getSnapshot().phase).toBe('trial');
    expect(ctrl.getSnapshot().trialStep).toBe(0);

    ctrl.skipTrial();
    expect(ctrl.getSnapshot().phase).toBe('playing');
    expect(ctrl.getSnapshot().duration).toBe(30);
    expect(ROUND_DURATION_SECONDS).toBe(30);

    // Advance into the final 8s Utsav Fever Rush window (2x score multiplier)
    for (let i = 0; i < 230; i++) ctrl.advanceTime(0.1);
    expect(ctrl.getSnapshot().feverActive).toBe(true);
    expect(ctrl.getSnapshot().scoreMultiplier).toBe(2);
  });

  it('Holi: throwing balloons hits moving targets and builds combo', () => {
    const rt = createHoliRuntime(createSeededRng('holi-test'), 45);
    const target = rt.world.targets.find((t) => t.kind !== 'decoy')!;
    expect(target).toBeTruthy();

    throwHoliAt(rt, target.x + target.vx * 0.14, target.z);
    for (let i = 0; i < 20; i++) stepHoli(rt, FIXED_DT);

    expect(rt.score).toBeGreaterThan(0);
    expect(rt.world.hits).toBeGreaterThanOrEqual(1);
  });

  it('Diwali: Sky Cascade expands shockwave rings to chain-detonate drifting Sky Orbs', () => {
    const rt = createDiwaliRuntime(createSeededRng('diwali-test'), 30);
    const orb = rt.world.orbs.find((o) => o.kind !== 'dud')!;
    expect(orb).toBeTruthy();

    const ev = tapDiwaliAt(rt, orb.x, orb.z);
    for (let i = 0; i < 45; i++) stepDiwali(rt, FIXED_DT);
    expect(ev.some((e) => e.type === 'diwali_cascade')).toBe(true);
    expect(rt.score).toBeGreaterThan(0);
    expect(rt.world.totalCascade).toBeGreaterThanOrEqual(1);
  });

  it('Sankranti: kite steers smoothly Left/Right (no vertical Y) and triggers SPACE Slash Dash', () => {
    const rt = createSankrantiRuntime(createSeededRng('sankranti-test'), 30);
    const ev = triggerSankrantiSlash(rt);
    expect(ev.some((e) => e.type === 'kite_slash')).toBe(true);
    expect(rt.world.slashTimer).toBeGreaterThan(0);

    for (let i = 0; i < 120; i++) {
      stepSankranti(rt, { moveX: 0.8 }, FIXED_DT);
    }
    expect(rt.world.distance).toBeGreaterThan(10);
    expect(rt.world.playerX).toBeGreaterThan(0);
    expect(rt.world.playerY).toBe(0);
  });

  it('Onam: uses 3 Subway-Surfers lanes (Left, Middle, Right) with single-step lane switching', () => {
    const rt = createOnamRuntime(createSeededRng('onam-test'), 45);
    expect(ONAM_LANES).toEqual([-1.8, 0, 1.8]);
    expect(rt.world.targetLane).toBe(1);

    expect(steerOnamLane(rt, 1)).toBe(2);
    expect(steerOnamLane(rt, 1)).toBe(2);
    expect(steerOnamLane(rt, -1)).toBe(1);
    expect(steerOnamLane(rt, -1)).toBe(0);
    expect(steerOnamLane(rt, -1)).toBe(0);

    steerOnamLane(rt, 1);
    for (let i = 0; i < 120; i++) {
      stepOnam(rt, FIXED_DT);
    }
    expect(rt.world.targetLane).toBe(1);
    expect(Math.abs(rt.world.playerX - ONAM_LANES[1])).toBeLessThan(0.05);
    expect(rt.world.distance).toBeGreaterThan(50);
  });

  it('supports Local Multiplayer (2-4 players) pass-and-play turns through Winner Podium', () => {
    const ctrl = new ArcadeController({
      storage: null,
      roundDuration: 1,
      skipTrialByDefault: true,
    });
    ctrl.loginPlayer('Host');
    ctrl.startMultiplayer('onam', ['Aarav', 'Diya']);

    expect(ctrl.getSnapshot().mode).toBe('multiplayer');
    expect(ctrl.getSnapshot().phase).toBe('playing');
    expect(ctrl.getSnapshot().multiplayerTurnIndex).toBe(0);

    ctrl.steerOnam(1);
    expect(ctrl.getSnapshot().onam?.targetLane).toBe(2);
    ctrl.steerOnam(-1);
    expect(ctrl.getSnapshot().onam?.targetLane).toBe(1);

    for (let i = 0; i < 30; i++) ctrl.advanceTime(0.05);
    expect(ctrl.getSnapshot().phase).toBe('round_over');
    expect(ctrl.getSnapshot().multiplayerStandings).toHaveLength(1);

    ctrl.nextMultiplayerTurn();
    expect(ctrl.getSnapshot().phase).toBe('playing');
    expect(ctrl.getSnapshot().multiplayerTurnIndex).toBe(1);

    for (let i = 0; i < 30; i++) ctrl.advanceTime(0.05);
    expect(ctrl.getSnapshot().phase).toBe('round_over');
    expect(ctrl.getSnapshot().multiplayerStandings).toHaveLength(2);

    ctrl.nextMultiplayerTurn();
    expect(ctrl.getSnapshot().phase).toBe('mp_summary');
  });
});
