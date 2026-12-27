import type {
  DiwaliWorldState,
  GameEvent,
  RngStream,
  SkyShotRocket,
} from '../types.ts';

export interface DiwaliRuntime {
  score: number;
  combo: number;
  maxCombo: number;
  elapsed: number;
  duration: number;
  trial: boolean;
  nextId: number;
  spawnTimer: number;
  rng: RngStream;
  world: DiwaliWorldState;
}

export function createDiwaliRuntime(rng: RngStream, duration: number, trial = false): DiwaliRuntime {
  const rt: DiwaliRuntime = {
    score: 0,
    combo: 0,
    maxCombo: 0,
    elapsed: 0,
    duration,
    trial,
    nextId: 1,
    spawnTimer: 0.18,
    rng,
    world: {
      rockets: [],
      terraceGlow: 0.65,
      totalBurst: 0,
      misses: 0,
      lastCallout: trial
        ? 'Practice 1/4: Tap any bright rising Sky Shot!'
        : 'Burst rising Diwali Sky Shots & Golden Chakras!',
    },
  };

  for (let i = 0; i < 4; i++) {
    spawnSkyShot(rt, -1.5 + i * 1.15);
  }
  return rt;
}

function spawnSkyShot(rt: DiwaliRuntime, overrideZ?: number): void {
  const progress = Math.min(1, rt.elapsed / rt.duration);
  const rush = !rt.trial && (progress > 0.7 || rt.combo >= 4);
  const roll = rt.rng.next();
  const megaChance = rush ? 0.25 : 0.15;
  const smokeChance = rt.trial ? 0 : 0.11 + progress * 0.1;
  const kind: SkyShotRocket['kind'] =
    roll < megaChance ? 'mega' : roll < megaChance + smokeChance ? 'smoke' : 'shot';

  const rocket: SkyShotRocket = {
    id: rt.nextId++,
    kind,
    x: rt.trial ? rt.rng.range(-2.6, 2.6) : rt.rng.range(-3.7, 3.7),
    z: overrideZ ?? 2.65,
    speed: (rt.trial ? 1.05 : 1.75 + progress * 1.05) * (kind === 'mega' ? 1.15 : 1),
    colorIndex: rt.rng.int(0, 3),
    wobblePhase: rt.rng.range(0, Math.PI * 2),
    burst: false,
  };

  rt.world = {
    ...rt.world,
    rockets: [...rt.world.rockets, rocket],
  };
}

export function stepDiwali(rt: DiwaliRuntime, dt: number): GameEvent[] {
  const events: GameEvent[] = [];
  rt.elapsed += dt;
  const progress = Math.min(1, rt.elapsed / rt.duration);
  const rush = !rt.trial && (progress > 0.7 || rt.combo >= 4);

  rt.spawnTimer -= dt;
  const interval = rt.trial ? 0.65 : rush ? 0.34 : Math.max(0.38, 0.78 - progress * 0.35);
  if (rt.spawnTimer <= 0 && rt.world.rockets.length < (rush ? 12 : 9)) {
    spawnSkyShot(rt);
    rt.spawnTimer = interval;
  }

  const nextRockets: SkyShotRocket[] = [];
  for (const r of rt.world.rockets) {
    if (r.burst) continue;
    const nz = r.z - r.speed * dt;
    if (nz < -3.35) continue;
    const nx = Math.max(-4.1, Math.min(4.1, r.x + Math.sin(rt.elapsed * 3.5 + r.wobblePhase) * 0.45 * dt));
    nextRockets.push({ ...r, x: nx, z: nz });
  }

  const terraceGlow = Math.max(0.55, rt.world.terraceGlow - dt * 0.35);

  rt.world = {
    ...rt.world,
    rockets: nextRockets,
    terraceGlow,
  };
  return events;
}

export function tapDiwaliAt(rt: DiwaliRuntime, worldX: number, worldZ: number): GameEvent[] {
  const events: GameEvent[] = [];
  let hit: SkyShotRocket | null = null;
  let bestDist = Infinity;

  for (const r of rt.world.rockets) {
    if (r.burst) continue;
    const dist = Math.hypot(r.x - worldX, r.z - worldZ);
    if (dist <= 1.05 && dist < bestDist) {
      bestDist = dist;
      hit = r;
    }
  }

  if (!hit) {
    rt.combo = 0;
    rt.world = {
      ...rt.world,
      misses: rt.world.misses + 1,
      lastCallout: 'Missed! Tap directly on a glowing Sky Shot.',
    };
    return events;
  }

  let remaining = rt.world.rockets.filter((r) => r.id !== hit!.id);
  const hitY = Math.max(0.45, (2.7 - hit.z) * 0.34);

  if (hit.kind === 'smoke') {
    rt.combo = 0;
    rt.score = Math.max(0, rt.score - 65);
    events.push({ type: 'diwali_fizzle', x: hit.x, y: hitY, z: hit.z });
    rt.world = {
      ...rt.world,
      rockets: remaining,
      misses: rt.world.misses + 1,
      lastCallout: 'Smoke Bomb! -65 pts · Watch for bright rockets',
    };
    return events;
  }

  const isMega = hit.kind === 'mega';
  let chainCount = 0;
  // Golden Mega Sky Shots detonate up to 3 nearby rockets in a dazzling sky firework wave!
  if (isMega && !rt.trial) {
    const blown = new Set<number>();
    for (const other of remaining) {
      if (other.kind !== 'smoke' && blown.size < 3 && Math.hypot(other.x - hit.x, other.z - hit.z) <= 3.6) {
        blown.add(other.id);
        chainCount += 1;
        events.push({
          type: 'diwali_shot',
          x: other.x,
          y: Math.max(0.45, (2.7 - other.z) * 0.34),
          z: other.z,
          mega: false,
          colorIndex: other.colorIndex,
        });
      }
    }
    remaining = remaining.filter((r) => !blown.has(r.id));
  }

  rt.combo += 1 + chainCount;
  rt.maxCombo = Math.max(rt.maxCombo, rt.combo);
  const mult = Math.min(5, 1 + Math.floor((rt.combo - 1) / 2));
  const gained = ((isMega ? 240 : 100) + chainCount * 110) * mult;
  rt.score += gained;

  events.push({
    type: 'diwali_shot',
    x: hit.x,
    y: hitY,
    z: hit.z,
    mega: isMega,
    colorIndex: hit.colorIndex,
  });

  rt.world = {
    ...rt.world,
    rockets: remaining,
    terraceGlow: isMega ? 1.4 : Math.min(1.25, rt.world.terraceGlow + 0.25),
    totalBurst: rt.world.totalBurst + 1 + chainCount,
    lastCallout: isMega
      ? `GOLDEN SKY JACKPOT! +${gained} (${mult}× Combo)`
      : `SKY BOOM! +${gained} · ${rt.combo} Streak (${mult}×)`,
  };

  return events;
}
