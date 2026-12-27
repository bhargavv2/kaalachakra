import type {
  GameEvent,
  RngStream,
  SankrantiWorldState,
  SkyEntity,
} from '../types.ts';

export interface SankrantiInput {
  moveX: number; // -1..1
  moveY: number; // -1..1
}

export interface SankrantiRuntime {
  score: number;
  combo: number;
  maxCombo: number;
  shields: number;
  elapsed: number;
  duration: number;
  trial: boolean;
  nextId: number;
  spawnTimer: number;
  windTimer: number;
  rng: RngStream;
  world: SankrantiWorldState;
}

export function createSankrantiRuntime(rng: RngStream, duration: number, trial = false): SankrantiRuntime {
  const rt: SankrantiRuntime = {
    score: 0,
    combo: 0,
    maxCombo: 0,
    shields: 3,
    elapsed: 0,
    duration,
    trial,
    nextId: 1,
    spawnTimer: 0.2,
    windTimer: 3.5,
    rng,
    world: {
      playerX: 0,
      playerY: 0,
      playerTilt: 0,
      boostTimer: 0,
      invulnTimer: 0,
      windGustX: trial ? 0 : 0.35,
      distance: 0,
      entities: [],
      starsCollected: 0,
      kitesCut: 0,
      lastCallout: trial
        ? 'Practice 1/4: Steer (Arrows or Drag) to catch Golden Stars!'
        : 'Collect golden stars & swoop behind rival kites!',
    },
  };
  for (let i = 0; i < 4; i++) {
    spawnSkyEntity(rt, -2.5 - i * 2.1);
  }
  return rt;
}

function spawnSkyEntity(rt: SankrantiRuntime, overrideZ?: number): void {
  const progress = Math.min(1, rt.elapsed / rt.duration);
  const roll = rt.rng.next();
  const kind: SkyEntity['kind'] = rt.trial
    ? 'star'
    : roll < 0.48
      ? 'star'
      : roll < 0.58
        ? 'power'
        : roll < 0.8
          ? 'rival'
          : 'crow';

  const entity: SkyEntity = {
    id: rt.nextId++,
    kind,
    x: rt.trial ? rt.rng.range(-2.2, 2.2) : rt.rng.range(-3.6, 3.6),
    y: rt.trial ? rt.rng.range(-0.6, 0.8) : rt.rng.range(-1.4, 1.5),
    z: overrideZ ?? -10.5,
    vx: kind === 'rival' ? rt.rng.range(-1.3, 1.3) : 0,
    vz: (rt.trial ? 3.2 : 4.2 + progress * 2.2) * (kind === 'crow' ? 1.15 : 1),
    colorIndex: rt.rng.int(0, 3),
    collected: false,
    nearMissed: false,
  };

  rt.world = {
    ...rt.world,
    entities: [...rt.world.entities, entity],
  };
}

export function stepSankranti(
  rt: SankrantiRuntime,
  input: SankrantiInput,
  dt: number,
): GameEvent[] {
  const events: GameEvent[] = [];
  rt.elapsed += dt;
  const progress = Math.min(1, rt.elapsed / rt.duration);

  rt.windTimer -= dt;
  let windGustX = rt.world.windGustX;
  if (rt.windTimer <= 0) {
    windGustX = rt.rng.range(-1.1, 1.1);
    rt.windTimer = rt.rng.range(3.0, 5.2);
  }

  const speedX = 5.4;
  const speedY = 3.8;
  const px = Math.max(
    -3.9,
    Math.min(3.9, rt.world.playerX + (input.moveX * speedX + windGustX * 0.55) * dt),
  );
  const py = Math.max(-1.6, Math.min(1.65, rt.world.playerY + input.moveY * speedY * dt));
  const targetTilt = -input.moveX * 0.35;
  const playerTilt = rt.world.playerTilt + (targetTilt - rt.world.playerTilt) * Math.min(1, dt * 10);

  const boostTimer = Math.max(0, rt.world.boostTimer - dt);
  const invulnTimer = Math.max(0, rt.world.invulnTimer - dt);
  const forwardSpeed = boostTimer > 0 ? 1.45 : 1.0;

  rt.spawnTimer -= dt;
  const rush = !rt.trial && (progress > 0.7 || rt.combo >= 4);
  if (rt.spawnTimer <= 0 && rt.world.entities.length < (rush ? 18 : 14)) {
    spawnSkyEntity(rt);
    if (rush && rt.rng.next() < 0.45) {
      spawnSkyEntity(rt, -11.9);
    }
    rt.spawnTimer = rush ? 0.28 : Math.max(0.32, 0.7 - progress * 0.3);
  }

  let starsCollected = rt.world.starsCollected;
  let kitesCut = rt.world.kitesCut;
  let lastCallout = rt.world.lastCallout;
  const magnetRadius = boostTimer > 0 ? 2.15 : 0.98;

  const nextEntities: SkyEntity[] = [];
  for (const e of rt.world.entities) {
    if (e.collected) continue;
    let ex = e.x + e.vx * dt;
    let vx = e.vx;
    if (Math.abs(ex) > 3.85) {
      vx = -vx;
      ex = Math.sign(ex) * 3.85;
    }
    const ez = e.z + e.vz * forwardSpeed * dt;
    if (ez > 5.5) continue;

    // Gentle star magnet pull while golden wind aura is active
    if (boostTimer > 0 && (e.kind === 'star' || e.kind === 'power')) {
      const dxm = px - ex;
      const dzm = 2.1 - ez;
      if (Math.hypot(dxm, dzm) < 2.8) {
        ex += dxm * dt * 4.2;
      }
    }

    const dx = Math.abs(ex - px);
    const dy = Math.abs(e.y - py);
    const dz = ez - 2.1; // Player hovers near z = 2.1
    const dist2d = Math.hypot(dx, dy);

    if (Math.abs(dz) < 0.72 && dist2d < (e.kind === 'star' || e.kind === 'power' ? magnetRadius : 0.78)) {
      if (e.kind === 'star' || e.kind === 'power') {
        rt.combo += 1;
        rt.maxCombo = Math.max(rt.maxCombo, rt.combo);
        const isPower = e.kind === 'power';
        const gained = isPower ? 180 : 100 + Math.min(4, Math.floor(rt.combo / 3)) * 25;
        rt.score += gained;
        starsCollected += 1;
        if (isPower) {
          lastCallout = `WIND AURA! Magnet + Speed (+${gained})`;
        } else {
          lastCallout = `Golden Star +${gained}`;
        }
        events.push({ type: 'kite_star', x: ex, y: e.y, z: ez, power: isPower });
        if (isPower) {
          rt.world = { ...rt.world, boostTimer: 6.0 };
        }
        continue;
      }

      // Rival kite: cutting from slightly higher or centered beats rival, crow hurts!
      if (e.kind === 'rival' && (py >= e.y - 0.15 || boostTimer > 0)) {
        rt.combo += 2;
        rt.maxCombo = Math.max(rt.maxCombo, rt.combo);
        const gained = 220;
        rt.score += gained;
        kitesCut += 1;
        lastCallout = `KITE CUT! +${gained}`;
        events.push({ type: 'kite_cut', x: ex, y: e.y, z: ez });
        continue;
      }

      if (invulnTimer <= 0) {
        rt.combo = 0;
        rt.shields = Math.max(0, rt.shields - 1);
        rt.score = Math.max(0, rt.score - 80);
        lastCallout = `Thread tangle! ${rt.shields} shields left`;
        events.push({ type: 'hit_hazard', x: ex, y: e.y, z: ez });
        rt.world = { ...rt.world, invulnTimer: 1.25 };
        continue;
      }
    } else if (
      !e.nearMissed &&
      (e.kind === 'rival' || e.kind === 'crow') &&
      ez > 2.35 &&
      ez < 3.1 &&
      dist2d < 1.32
    ) {
      rt.combo += 1;
      rt.maxCombo = Math.max(rt.maxCombo, rt.combo);
      rt.score += 65;
      lastCallout = 'ADRENALINE NEAR MISS! +65';
      nextEntities.push({ ...e, x: ex, z: ez, vx, nearMissed: true });
      continue;
    }

    nextEntities.push({ ...e, x: ex, z: ez, vx });
  }

  rt.world = {
    ...rt.world,
    playerX: px,
    playerY: py,
    playerTilt,
    boostTimer: events.some((ev) => ev.type === 'kite_star' && ev.power) ? 6.0 : boostTimer,
    invulnTimer: events.some((ev) => ev.type === 'hit_hazard') ? 1.25 : invulnTimer,
    windGustX,
    distance: rt.world.distance + dt * 18 * forwardSpeed,
    entities: nextEntities,
    starsCollected,
    kitesCut,
    lastCallout,
  };

  return events;
}
