import type {
  GameEvent,
  HoliProjectile,
  HoliTarget,
  HoliWorldState,
  RngStream,
} from '../types.ts';

export interface HoliRuntime {
  score: number;
  combo: number;
  maxCombo: number;
  nextId: number;
  spawnTimer: number;
  elapsed: number;
  duration: number;
  trial: boolean;
  rng: RngStream;
  world: HoliWorldState;
}

const LANE_ZS = [-1.85, 0, 1.85] as const;

export function createHoliRuntime(rng: RngStream, duration: number, trial = false): HoliRuntime {
  const rt: HoliRuntime = {
    score: 0,
    combo: 0,
    maxCombo: 0,
    nextId: 1,
    spawnTimer: 0.15,
    elapsed: 0,
    duration,
    trial,
    rng,
    world: {
      targets: [],
      projectiles: [],
      slowMoTimer: 0,
      hits: 0,
      misses: 0,
      lastCallout: trial
        ? 'Practice 1/4: Click any bright balloon!'
        : 'Throw balloons at moving colour targets!',
    },
  };
  // Spawn 4 initial staggered targets so plaza is immediately alive on second 0
  for (let i = 0; i < 4; i++) {
    spawnTarget(rt, rng.range(-2.6, 2.6), i % 3);
  }
  return rt;
}

function spawnTarget(rt: HoliRuntime, overrideX?: number, overrideLane?: number): void {
  const progress = Math.min(1, rt.elapsed / rt.duration);
  const rush = !rt.trial && (progress > 0.7 || rt.combo >= 4);
  const roll = rt.rng.next();
  const decoyChance = rt.trial ? 0 : 0.1 + progress * 0.12;
  const goldenChance = rush ? 0.26 : 0.15;
  const kind: HoliTarget['kind'] =
    roll < goldenChance ? 'golden' : roll < goldenChance + decoyChance ? 'decoy' : 'color';

  const laneIdx = overrideLane ?? rt.rng.int(0, LANE_ZS.length - 1);
  const z = LANE_ZS[laneIdx];
  const fromLeft = rt.rng.next() < 0.5;
  const baseSpeed = rt.trial ? 0.75 : 1.45 + progress * 1.25;
  const speed = baseSpeed * (kind === 'golden' ? 1.2 : 1);
  const x = overrideX ?? (fromLeft ? -4.8 : 4.8);
  const vx = (fromLeft ? 1 : -1) * speed;

  const target: HoliTarget = {
    id: rt.nextId++,
    kind,
    x,
    y: kind === 'golden' ? 0.95 : 0.72,
    z,
    vx,
    bobPhase: rt.rng.range(0, Math.PI * 2),
    radius: kind === 'golden' ? 0.54 : 0.58,
    colorIndex: rt.rng.int(0, 3),
    hit: false,
  };
  rt.world = {
    ...rt.world,
    targets: [...rt.world.targets, target],
  };
}

export function stepHoli(rt: HoliRuntime, dt: number): GameEvent[] {
  const events: GameEvent[] = [];
  const slowMo = rt.world.slowMoTimer > 0;
  const worldScale = slowMo ? 0.45 : 1;
  const simDt = dt * worldScale;
  rt.elapsed += dt;

  const nextSlowMo = Math.max(0, rt.world.slowMoTimer - dt);
  const progress = Math.min(1, rt.elapsed / rt.duration);

  rt.spawnTimer -= simDt;
  const rush = !rt.trial && (progress > 0.7 || rt.combo >= 4);
  const interval = rush ? 0.36 : Math.max(0.42, 0.88 - progress * 0.44);
  if (rt.spawnTimer <= 0 && rt.world.targets.length < (rush ? 12 : 9)) {
    spawnTarget(rt);
    rt.spawnTimer = interval;
  }

  const nextTargets: HoliTarget[] = [];
  for (const t of rt.world.targets) {
    if (t.hit) continue;
    const nx = t.x + t.vx * simDt;
    if (Math.abs(nx) > 5.7) continue;
    const bob = Math.sin(rt.elapsed * 4.5 + t.bobPhase) * 0.14;
    nextTargets.push({ ...t, x: nx, y: (t.kind === 'golden' ? 0.95 : 0.72) + bob });
  }

  const nextProjectiles: HoliProjectile[] = [];
  for (const p of rt.world.projectiles) {
    const np = p.progress + dt * 6.5;
    if (np < 1) {
      nextProjectiles.push({ ...p, progress: np });
    }
  }

  rt.world = {
    ...rt.world,
    targets: nextTargets,
    projectiles: nextProjectiles,
    slowMoTimer: nextSlowMo,
  };

  return events;
}

export function throwHoliAt(rt: HoliRuntime, worldX: number, worldZ: number): GameEvent[] {
  const events: GameEvent[] = [];
  const proj: HoliProjectile = {
    id: rt.nextId++,
    startX: 0,
    startZ: 4.1,
    targetX: worldX,
    targetZ: worldZ,
    progress: 0,
    colorIndex: rt.combo % 4,
  };

  let hitTarget: HoliTarget | null = null;
  let bestDist = Infinity;

  for (const t of rt.world.targets) {
    if (t.hit) continue;
    const dx = t.x - worldX;
    const dz = t.z - worldZ;
    const d = Math.hypot(dx, dz);
    if (d <= t.radius + 0.55 && d < bestDist) {
      bestDist = d;
      hitTarget = t;
    }
  }

  if (!hitTarget) {
    // Miss breaks combo gently without harsh penalty
    rt.combo = 0;
    rt.world = {
      ...rt.world,
      projectiles: [...rt.world.projectiles, proj],
      misses: rt.world.misses + 1,
      lastCallout: 'Missed! Aim straight at moving balloons.',
    };
    return events;
  }

  let remaining = rt.world.targets.filter((t) => t.id !== hitTarget!.id);
  if (hitTarget.kind === 'decoy') {
    rt.combo = 0;
    rt.score = Math.max(0, rt.score - 75);
    events.push({ type: 'holi_decoy', x: hitTarget.x, y: hitTarget.y, z: hitTarget.z });
    rt.world = {
      ...rt.world,
      targets: remaining,
      projectiles: [...rt.world.projectiles, proj],
      misses: rt.world.misses + 1,
      lastCallout: 'Dark decoy! -75 pts · Combo reset',
    };
    return events;
  }

  const golden = hitTarget.kind === 'golden';
  let splashChainCount = 0;
  // Rainbow Golden orbs trigger an addictive chain splash popping up to 2 nearby color balloons!
  if (golden && !rt.trial) {
    const chainIds = new Set<number>();
    for (const candidate of remaining) {
      if (candidate.kind !== 'decoy' && chainIds.size < 2 && Math.hypot(candidate.x - hitTarget.x, candidate.z - hitTarget.z) <= 3.2) {
        chainIds.add(candidate.id);
        splashChainCount += 1;
        events.push({
          type: 'holi_hit',
          x: candidate.x,
          y: candidate.y,
          z: candidate.z,
          golden: false,
          combo: rt.combo + splashChainCount,
        });
      }
    }
    remaining = remaining.filter((t) => !chainIds.has(t.id));
  }

  rt.combo += 1 + splashChainCount;
  rt.maxCombo = Math.max(rt.maxCombo, rt.combo);
  const mult = Math.min(5, 1 + Math.floor((rt.combo - 1) / 2));
  const gained = ((golden ? 220 : 100) + splashChainCount * 110) * mult;
  rt.score += gained;

  events.push({
    type: 'holi_hit',
    x: hitTarget.x,
    y: hitTarget.y,
    z: hitTarget.z,
    golden,
    combo: rt.combo,
  });

  rt.world = {
    ...rt.world,
    targets: remaining,
    projectiles: [...rt.world.projectiles, proj],
    slowMoTimer: golden ? 0.55 : rt.world.slowMoTimer,
    hits: rt.world.hits + 1 + splashChainCount,
    lastCallout: golden
      ? `RAINBOW SPLASH! +${gained} (${mult}× Combo)`
      : `+${gained} · ${rt.combo} Streak (${mult}×)`,
  };

  return events;
}
