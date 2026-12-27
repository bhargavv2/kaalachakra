import type {
  BlastWave,
  CascadeOrb,
  DiwaliWorldState,
  GameEvent,
  RngStream,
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
  activeChainCount: number;
  rng: RngStream;
  world: DiwaliWorldState;
}

const ARENA_X = 4.2;
const ARENA_Z = 2.6;

export function createDiwaliRuntime(rng: RngStream, duration: number, trial = false): DiwaliRuntime {
  const rt: DiwaliRuntime = {
    score: 0,
    combo: 0,
    maxCombo: 0,
    elapsed: 0,
    duration,
    trial,
    nextId: 1,
    spawnTimer: 0.2,
    activeChainCount: 0,
    rng,
    world: {
      orbs: [],
      waves: [],
      reloadCooldown: 0,
      terraceGlow: 0.65,
      totalCascade: 0,
      bestChain: 0,
      lastCallout: trial
        ? 'Practice 1/4: Tap near glowing Sky Orbs to start a Domino Cascade!'
        : 'Tap crossing Sky Orbs to unleash expanding Firework Chains!',
    },
  };

  // Pre-populate night sky cleanly with drifting clusterable Sky Orbs
  const initialCount = trial ? 10 : 14;
  for (let i = 0; i < initialCount; i++) {
    spawnOrb(rt, true);
  }
  return rt;
}

function spawnOrb(rt: DiwaliRuntime, anywhere = false): void {
  const progress = Math.min(1, rt.elapsed / rt.duration);
  const rush = !rt.trial && (progress > 0.7 || rt.combo >= 4);
  const roll = rt.rng.next();
  const megaChance = rush ? 0.24 : 0.16;
  const dudChance = rt.trial ? 0 : 0.08 + progress * 0.06;
  const kind: CascadeOrb['kind'] =
    roll < megaChance ? 'mega' : roll < megaChance + dudChance ? 'dud' : 'orb';

  const angle = rt.rng.range(0, Math.PI * 2);
  const speed = rt.trial ? 0.85 : 1.15 + progress * 0.65;
  const edge = rt.rng.int(0, 3);
  let x = rt.rng.range(-ARENA_X * 0.82, ARENA_X * 0.82);
  let z = rt.rng.range(-ARENA_Z * 0.75, ARENA_Z * 0.75);
  if (!anywhere) {
    if (edge === 0) x = -ARENA_X;
    else if (edge === 1) x = ARENA_X;
    else if (edge === 2) z = -ARENA_Z;
    else z = ARENA_Z;
  }

  const orb: CascadeOrb = {
    id: rt.nextId++,
    kind,
    x,
    z,
    vx: Math.cos(angle) * speed,
    vz: Math.sin(angle) * speed,
    radius: kind === 'mega' ? 0.42 : 0.34,
    colorIndex: rt.rng.int(0, 3),
  };

  rt.world = {
    ...rt.world,
    orbs: [...rt.world.orbs, orb],
  };
}

export function stepDiwali(rt: DiwaliRuntime, dt: number): GameEvent[] {
  const events: GameEvent[] = [];
  rt.elapsed += dt;
  const progress = Math.min(1, rt.elapsed / rt.duration);
  const rush = !rt.trial && (progress > 0.7 || rt.combo >= 4);
  const reloadCooldown = Math.max(0, rt.world.reloadCooldown - dt);

  // Maintain lively clusterable orb density in the sky
  const targetDensity = rt.trial ? 11 : rush ? 18 : 15;
  rt.spawnTimer -= dt;
  if (rt.spawnTimer <= 0 && rt.world.orbs.length < targetDensity) {
    spawnOrb(rt);
    rt.spawnTimer = rush ? 0.16 : 0.28;
  }

  // Advance & bounce orbs smoothly within the sky arena
  const movedOrbs: CascadeOrb[] = rt.world.orbs.map((o) => {
    let nx = o.x + o.vx * dt;
    let nz = o.z + o.vz * dt;
    let vx = o.vx;
    let vz = o.vz;
    if (Math.abs(nx) > ARENA_X) {
      nx = Math.sign(nx) * ARENA_X;
      vx = -vx;
    }
    if (Math.abs(nz) > ARENA_Z) {
      nz = Math.sign(nz) * ARENA_Z;
      vz = -vz;
    }
    return { ...o, x: nx, z: nz, vx, vz };
  });

  // Expand active Shockwave Blast Rings smoothly over their lifetime
  const nextWaves: BlastWave[] = [];
  for (const w of rt.world.waves) {
    const age = w.age + dt;
    if (age >= w.life) continue;
    const norm = age / w.life;
    // Fast bloom (ease-out) then steady linger before fading
    const radius = w.maxRadius * Math.min(1, Math.sin(Math.min(1, norm * 1.45) * (Math.PI / 2)));
    nextWaves.push({ ...w, age, radius });
  }

  if (nextWaves.length === 0) {
    rt.activeChainCount = 0;
  }

  // Check Domino Collisions: any orb touched by an active blast wave spawns its OWN blast wave!
  const remainingOrbs: CascadeOrb[] = [];
  const spawnedWaves: BlastWave[] = [];
  let totalCascade = rt.world.totalCascade;
  let bestChain = rt.world.bestChain;
  let terraceGlow = Math.max(0.55, rt.world.terraceGlow - dt * 0.4);
  let lastCallout = rt.world.lastCallout;

  for (const orb of movedOrbs) {
    let hitWave: BlastWave | null = null;
    for (const w of nextWaves) {
      if (Math.hypot(orb.x - w.x, orb.z - w.z) <= w.radius + orb.radius) {
        hitWave = w;
        break;
      }
    }

    if (!hitWave) {
      remainingOrbs.push(orb);
      continue;
    }

    if (orb.kind === 'dud') {
      rt.score = Math.max(0, rt.score - 45);
      rt.combo = 0;
      events.push({ type: 'diwali_dud', x: orb.x, z: orb.z });
      lastCallout = 'Dark Dud fizzled! -45 pts';
      continue;
    }

    const isMega = orb.kind === 'mega';
    const depth = hitWave.depth + 1;
    rt.activeChainCount += 1;
    rt.combo = Math.max(rt.combo + 1, rt.activeChainCount);
    rt.maxCombo = Math.max(rt.maxCombo, rt.combo);
    bestChain = Math.max(bestChain, rt.activeChainCount);
    totalCascade += 1;

    const chainMult = Math.min(6, depth);
    const gained = (isMega ? 200 : 85) * chainMult;
    rt.score += gained;
    terraceGlow = isMega ? 1.45 : Math.min(1.3, terraceGlow + 0.14);

    spawnedWaves.push({
      id: rt.nextId++,
      x: orb.x,
      z: orb.z,
      radius: 0.25,
      maxRadius: isMega ? 2.6 : 1.78,
      age: 0,
      life: isMega ? 1.45 : 1.15,
      depth,
      colorIndex: orb.colorIndex,
    });

    events.push({
      type: 'diwali_cascade',
      x: orb.x,
      z: orb.z,
      depth,
      mega: isMega,
      colorIndex: orb.colorIndex,
    });

    lastCallout =
      rt.activeChainCount >= 4
        ? `🔥 ${rt.activeChainCount}× SKY CASCADE! +${gained}`
        : isMega
          ? `GOLDEN MEGA WAVE! +${gained}`
          : `Chain ×${depth}! +${gained}`;
  }

  rt.world = {
    ...rt.world,
    orbs: remainingOrbs,
    waves: [...nextWaves, ...spawnedWaves].slice(-20),
    reloadCooldown,
    terraceGlow,
    totalCascade,
    bestChain,
    lastCallout,
  };

  return events;
}

/** Drops an expanding Firework Trigger Ring at the clicked night-sky intersection! */
export function tapDiwaliAt(rt: DiwaliRuntime, worldX: number, worldZ: number): GameEvent[] {
  if (rt.world.reloadCooldown > 0) {
    return [];
  }

  const clampedX = Math.max(-ARENA_X, Math.min(ARENA_X, worldX));
  const clampedZ = Math.max(-ARENA_Z, Math.min(ARENA_Z, worldZ));
  rt.activeChainCount = 0;

  const triggerWave: BlastWave = {
    id: rt.nextId++,
    x: clampedX,
    z: clampedZ,
    radius: 0.35,
    maxRadius: rt.trial ? 2.25 : 1.95,
    age: 0,
    life: 1.25,
    depth: 1,
    colorIndex: rt.combo % 4,
  };

  const event: GameEvent = {
    type: 'diwali_cascade',
    x: clampedX,
    z: clampedZ,
    depth: 1,
    mega: false,
    colorIndex: rt.combo % 4,
  };

  rt.world = {
    ...rt.world,
    waves: [...rt.world.waves, triggerWave].slice(-20),
    reloadCooldown: rt.trial ? 0.35 : 0.72,
    terraceGlow: 1.05,
    lastCallout: '✨ Blast Wave Expanding — Catch the Chain!',
  };

  // Run one immediate collision check so clicking right on top of an orb explodes it on frame 0!
  const instantEvents = stepDiwali(rt, 0.016);
  return [event, ...instantEvents];
}
