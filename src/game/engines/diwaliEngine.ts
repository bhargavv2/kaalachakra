import type {
  DiwaliWorldState,
  DiyaSlot,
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
  gustCooldown: number;
  passiveAccum: number;
  rng: RngStream;
  world: DiwaliWorldState;
}

const DIYA_COORDS: readonly (readonly [number, number, number])[] = [
  [-2.8, 0.7, -2.0],
  [-0.95, 0.7, -2.0],
  [0.95, 0.7, -2.0],
  [2.8, 0.7, -2.0],
  [-2.8, 0.45, 0.0],
  [-0.95, 0.45, 0.0],
  [0.95, 0.45, 0.0],
  [2.8, 0.45, 0.0],
  [-2.8, 0.2, 2.0],
  [-0.95, 0.2, 2.0],
  [0.95, 0.2, 2.0],
  [2.8, 0.2, 2.0],
];

export function createDiwaliRuntime(rng: RngStream, duration: number, trial = false): DiwaliRuntime {
  const initialUnlit = new Set(trial ? [1, 4, 6, 9, 10] : [1, 4, 7, 10]);
  const diyas: DiyaSlot[] = DIYA_COORDS.map(([x, y, z], id) => ({
    id,
    x,
    y,
    z,
    lit: !initialUnlit.has(id),
    golden: !trial && (id === 5 || id === 7),
    flameLife: rng.range(4.2, 7.2),
  }));

  return {
    score: 0,
    combo: 0,
    maxCombo: 0,
    elapsed: 0,
    duration,
    trial,
    gustCooldown: 1.8,
    passiveAccum: 0,
    rng,
    world: {
      diyas,
      windActive: 0,
      windDirection: 1,
      litCount: diyas.filter((d) => d.lit).length,
      totalIgnited: 0,
      lastCallout: trial
        ? 'Practice 1/4: Tap any dark diya to light it!'
        : 'Tap dark unlit diyas to illuminate the palace!',
    },
  };
}

export function stepDiwali(rt: DiwaliRuntime, dt: number): GameEvent[] {
  const events: GameEvent[] = [];
  if (rt.trial) return events; // Wind stays calm during gentle practice trial
  rt.elapsed += dt;
  const progress = Math.min(1, rt.elapsed / rt.duration);

  rt.gustCooldown -= dt;
  let windActive = Math.max(0, rt.world.windActive - dt);
  let windDirection = rt.world.windDirection;
  const diyas = rt.world.diyas.map((d) => ({ ...d }));

  // Natural flame countdown
  const burnRate = 1 + progress * 1.15;
  for (const d of diyas) {
    if (d.lit) {
      d.flameLife -= dt * burnRate;
      if (d.flameLife <= 0) {
        d.lit = false;
        d.golden = rt.rng.next() < 0.22;
        events.push({ type: 'diya_out', x: d.x, y: d.y, z: d.z });
      }
    }
  }

  // Night wind waves extinguish 1-3 diyas faster as round progresses
  if (rt.gustCooldown <= 0) {
    windActive = 0.85;
    windDirection = rt.rng.next() < 0.5 ? -1 : 1;
    const countToExtinguish = progress > 0.6 ? 3 : progress > 0.25 ? 2 : 1;
    const litIndices = diyas
      .map((d, idx) => (d.lit ? idx : -1))
      .filter((idx) => idx >= 0);

    for (let k = 0; k < countToExtinguish && litIndices.length > 0; k++) {
      const pickPos = rt.rng.int(0, litIndices.length - 1);
      const targetIdx = litIndices.splice(pickPos, 1)[0];
      diyas[targetIdx].lit = false;
      diyas[targetIdx].golden = rt.rng.next() < 0.26;
      events.push({
        type: 'diya_out',
        x: diyas[targetIdx].x,
        y: diyas[targetIdx].y,
        z: diyas[targetIdx].z,
      });
    }
    rt.gustCooldown = Math.max(0.85, 2.35 - progress * 1.35);
  }

  const litCount = diyas.filter((d) => d.lit).length;

  // Award steady brightness points every half-second when keeping >= 7 diyas lit
  rt.passiveAccum += dt;
  if (rt.passiveAccum >= 0.5) {
    rt.passiveAccum -= 0.5;
    if (litCount >= 8) {
      rt.score += litCount * 3;
    }
  }

  rt.world = {
    ...rt.world,
    diyas,
    windActive,
    windDirection,
    litCount,
  };

  return events;
}

export function tapDiwaliAt(rt: DiwaliRuntime, worldX: number, worldZ: number): GameEvent[] {
  const events: GameEvent[] = [];
  let bestSlot: DiyaSlot | null = null;
  let bestDist = Infinity;

  for (const d of rt.world.diyas) {
    const dist = Math.hypot(d.x - worldX, d.z - worldZ);
    if (dist <= 0.95 && dist < bestDist) {
      bestDist = dist;
      bestSlot = d;
    }
  }

  if (!bestSlot || bestSlot.lit) {
    return events;
  }

  const diyas = rt.world.diyas.map((d) => ({ ...d }));
  const target = diyas[bestSlot.id];
  target.lit = true;
  target.flameLife = rt.rng.range(4.2, 7.2);

  let ignitedNow = 1;
  const isChain = target.golden;
  if (isChain) {
    for (const neighbor of diyas) {
      if (!neighbor.lit && Math.hypot(neighbor.x - target.x, neighbor.z - target.z) <= 2.75) {
        neighbor.lit = true;
        neighbor.flameLife = rt.rng.range(4.5, 7.5);
        neighbor.golden = false;
        ignitedNow += 1;
        events.push({ type: 'diya_lit', x: neighbor.x, y: neighbor.y, z: neighbor.z, chain: true });
      }
    }
  }
  target.golden = false;

  const litCount = diyas.filter((d) => d.lit).length;
  const fullPalaceBonus = !rt.trial && litCount === diyas.length ? 300 : 0;

  rt.combo += ignitedNow;
  rt.maxCombo = Math.max(rt.maxCombo, rt.combo);
  const mult = Math.min(4, 1 + Math.floor(rt.combo / 4));
  const gained = (isChain ? 200 : 80) * ignitedNow + (mult - 1) * 20 + fullPalaceBonus;
  rt.score += gained;

  events.push({ type: 'diya_lit', x: target.x, y: target.y, z: target.z, chain: isChain || fullPalaceBonus > 0 });

  rt.world = {
    ...rt.world,
    diyas,
    litCount,
    totalIgnited: rt.world.totalIgnited + ignitedNow,
    lastCallout:
      fullPalaceBonus > 0
        ? `ALL 12 LIT! MAHA JACKPOT +${gained}!`
        : isChain
          ? `GOLDEN CHAIN WAVE! +${gained} (${ignitedNow} lit)`
          : `Diya Lit! +${gained} (${litCount}/12 Bright)`,
  };

  return events;
}
