import type {
  BoatOpponent,
  GameEvent,
  OnamWorldState,
  RiverItem,
  RngStream,
} from '../types.ts';

export interface OnamRuntime {
  score: number;
  combo: number;
  maxCombo: number;
  shields: number;
  elapsed: number;
  duration: number;
  trial: boolean;
  nextId: number;
  spawnTimer: number;
  rng: RngStream;
  world: OnamWorldState;
}

const LANE_XS = [-2.4, -1.2, 0, 1.2, 2.4] as const;

export function createOnamRuntime(rng: RngStream, duration: number, trial = false): OnamRuntime {
  const rivals: BoatOpponent[] = trial
    ? []
    : [
        { id: 1, name: 'Champakulam', lane: 0, x: LANE_XS[0], progress: 35, baseSpeed: 12.2, colorHex: '#EF4444' },
        { id: 2, name: 'Payippad', lane: 1, x: LANE_XS[1], progress: 55, baseSpeed: 13.0, colorHex: '#F59E0B' },
        { id: 3, name: 'Karichal', lane: 4, x: LANE_XS[4], progress: 75, baseSpeed: 13.6, colorHex: '#3B82F6' },
      ];

  const rt: OnamRuntime = {
    score: 0,
    combo: 0,
    maxCombo: 0,
    shields: 3,
    elapsed: 0,
    duration,
    trial,
    nextId: 10,
    spawnTimer: 0.2,
    rng,
    world: {
      playerX: 0,
      targetLane: 2,
      playerSpeed: 13.5,
      boostTimer: 0,
      stunTimer: 0,
      distance: 40,
      rowPhase: 0,
      rank: 3,
      rivals,
      items: [],
      flowersCollected: 0,
      overtakes: 0,
      lastCallout: trial
        ? 'Practice 1/4: Steer Left or Right to gather pink Lotus flowers!'
        : 'Collect lotus blossoms & hit blue currents to take 1st!',
    },
  };
  for (let i = 0; i < 5; i++) {
    spawnRiverItem(rt, -2.0 - i * 2.1);
  }
  return rt;
}

function spawnRiverItem(rt: OnamRuntime, overrideZ?: number): void {
  const progress = Math.min(1, rt.elapsed / rt.duration);
  const roll = rt.rng.next();
  const logChance = rt.trial ? 0 : 0.2 + progress * 0.12;
  const kind: RiverItem['kind'] = rt.trial
    ? roll < 0.8
      ? 'flower'
      : 'boost'
    : roll < 0.5
      ? 'flower'
      : roll < 0.5 + (1 - 0.5 - logChance)
        ? 'boost'
        : 'log';

  const lane = rt.rng.int(0, LANE_XS.length - 1);
  const item: RiverItem = {
    id: rt.nextId++,
    kind,
    x: LANE_XS[lane],
    z: overrideZ ?? -11.5,
    collected: false,
  };

  rt.world = {
    ...rt.world,
    items: [...rt.world.items, item],
  };
}

export function steerOnamLane(rt: OnamRuntime, delta: -1 | 1): void {
  const nextLane = Math.max(0, Math.min(LANE_XS.length - 1, rt.world.targetLane + delta));
  rt.world = { ...rt.world, targetLane: nextLane };
}

export function setOnamNormalizedX(rt: OnamRuntime, normX: number): void {
  const clamped = Math.max(-1, Math.min(1, normX));
  const lane = Math.round(((clamped + 1) / 2) * (LANE_XS.length - 1));
  rt.world = { ...rt.world, targetLane: Math.max(0, Math.min(LANE_XS.length - 1, lane)) };
}

export function stepOnam(rt: OnamRuntime, steerDir: number, dt: number): GameEvent[] {
  const events: GameEvent[] = [];
  rt.elapsed += dt;
  const progress = Math.min(1, rt.elapsed / rt.duration);

  const boostTimer = Math.max(0, rt.world.boostTimer - dt);
  const stunTimer = Math.max(0, rt.world.stunTimer - dt);

  let targetX: number = LANE_XS[rt.world.targetLane];
  if (steerDir !== 0) {
    targetX = Math.max(-2.5, Math.min(2.5, rt.world.playerX + steerDir * 4.5 * dt));
    const nearest = LANE_XS.reduce(
      (bestIdx, lx, idx) => (Math.abs(lx - targetX) < Math.abs(LANE_XS[bestIdx] - targetX) ? idx : bestIdx),
      2,
    );
    rt.world = { ...rt.world, targetLane: nearest };
  }

  const playerX = rt.world.playerX + (targetX - rt.world.playerX) * Math.min(1, dt * 11);
  const playerSpeed =
    stunTimer > 0 ? 8.8 : boostTimer > 0 ? 20.5 : 14.2 + Math.min(2.2, rt.combo * 0.25);

  const distance = rt.world.distance + playerSpeed * dt;
  const rowPhase = rt.world.rowPhase + dt * (boostTimer > 0 ? 11.5 : 7.5);

  rt.spawnTimer -= dt;
  if (rt.spawnTimer <= 0 && rt.world.items.length < 15) {
    spawnRiverItem(rt);
    rt.spawnTimer = Math.max(0.32, 0.68 - progress * 0.26);
  }

  let flowersCollected = rt.world.flowersCollected;
  let overtakes = rt.world.overtakes;
  let lastCallout = rt.world.lastCallout;
  let nextBoost = boostTimer;
  let nextStun = stunTimer;

  const scrollSpeed = playerSpeed * 0.48;
  const nextItems: RiverItem[] = [];
  for (const item of rt.world.items) {
    if (item.collected) continue;
    const iz = item.z + scrollSpeed * dt;
    if (iz > 5.5) continue;

    if (Math.abs(iz - 2.0) < 0.72 && Math.abs(item.x - playerX) < 0.75) {
      if (item.kind === 'flower') {
        rt.combo += 1;
        rt.maxCombo = Math.max(rt.maxCombo, rt.combo);
        const gained = 90 + Math.min(4, Math.floor(rt.combo / 3)) * 20;
        rt.score += gained;
        flowersCollected += 1;
        lastCallout = `Lotus Collected +${gained}`;
        events.push({ type: 'boat_pickup', x: item.x, z: iz, boost: false });
        continue;
      }
      if (item.kind === 'boost') {
        rt.score += 140;
        nextBoost = 2.6;
        lastCallout = 'CURRENT SURGE! +140';
        events.push({ type: 'boat_pickup', x: item.x, z: iz, boost: true });
        continue;
      }
      if (nextStun <= 0) {
        rt.combo = 0;
        rt.shields = Math.max(0, rt.shields - 1);
        rt.score = Math.max(0, rt.score - 60);
        nextStun = 1.0;
        nextBoost = 0;
        lastCallout = 'Driftwood hit! -60 pts';
        events.push({ type: 'hit_hazard', x: item.x, y: 0.25, z: iz });
        continue;
      }
    }

    nextItems.push({ ...item, z: iz });
  }

  // Adaptive rival boat racing AI + rank & overtake tracking
  const nextRivals = rt.world.rivals.map((rival, idx) => {
    const rubberBand = rival.progress < distance - 12 ? 1.15 : rival.progress > distance + 16 ? 0.92 : 1;
    const wave = Math.sin(rt.elapsed * 1.4 + idx * 1.8) * 0.6;
    const rProgress = rival.progress + (rival.baseSpeed * rubberBand + wave) * dt;
    return { ...rival, progress: rProgress };
  });

  const aheadCount = nextRivals.filter((r) => r.progress > distance).length;
  const rank = aheadCount + 1;
  if (!rt.trial && rank < rt.world.rank) {
    overtakes += rt.world.rank - rank;
    const gained = 180 * (rt.world.rank - rank);
    rt.score += gained;
    lastCallout = `OVERTAKE! Now #${rank} (+${gained})`;
    events.push({ type: 'overtake', rank });
  }

  rt.world = {
    ...rt.world,
    playerX,
    playerSpeed,
    boostTimer: nextBoost,
    stunTimer: nextStun,
    distance,
    rowPhase,
    rank,
    rivals: nextRivals,
    items: nextItems,
    flowersCollected,
    overtakes,
    lastCallout,
  };

  return events;
}
