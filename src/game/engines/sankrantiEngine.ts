import type {
  GameEvent,
  RngStream,
  SankrantiWorldState,
  SkyEntity,
} from '../types.ts';

export interface SankrantiInput {
  moveX: number; // -1..1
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
      slashTimer: 0,
      slashCooldown: 0,
      boostTimer: 0,
      invulnTimer: 0,
      windGustX: trial ? 0 : 0.28,
      distance: 0,
      entities: [],
      starsCollected: 0,
      kitesCut: 0,
      lastCallout: trial
        ? 'Practice 1/4: Steer ← / → into Golden Stars (or press SPACE to Slash)!'
        : 'Collect Stars & press SPACE right near Rivals for KAI PO CHE!',
    },
  };
  for (let i = 0; i < 4; i++) {
    spawnSkyEntity(rt, -2.5 - i * 2.1);
  }
  return rt;
}

/** Triggers a 0.55s Golden Manja Slash Dash with a 1.6s cooldown (resets instantly on a Kite Cut!). */
export function triggerSankrantiSlash(rt: SankrantiRuntime): GameEvent[] {
  if (rt.world.slashTimer > 0 || rt.world.slashCooldown > 0) return [];
  rt.world = {
    ...rt.world,
    slashTimer: 0.55,
    slashCooldown: 1.6,
    lastCallout: '⚡ MANJA SLASH!',
  };
  return [{ type: 'kite_slash', x: rt.world.playerX }];
}

function spawnSkyEntity(rt: SankrantiRuntime, overrideZ?: number): void {
  const progress = Math.min(1, rt.elapsed / rt.duration);
  const rush = !rt.trial && (progress > 0.7 || rt.combo >= 4);
  const roll = rt.rng.next();
  const kind: SkyEntity['kind'] = rt.trial
    ? 'star'
    : roll < 0.48
      ? 'star'
      : roll < 0.6
        ? 'power'
        : roll < (rush ? 0.85 : 0.82)
          ? 'rival'
          : 'crow';

  const entity: SkyEntity = {
    id: rt.nextId++,
    kind,
    x: rt.trial ? rt.rng.range(-2.3, 2.3) : rt.rng.range(-3.45, 3.45),
    y: 0, // Flat intuitive Left/Right flight plane — zero confusing Y height offset!
    z: overrideZ ?? -11.0,
    vx: kind === 'rival' ? rt.rng.range(-1.25, 1.25) : 0,
    vz: (rt.trial ? 3.5 : 4.6 + progress * 2.2) * (kind === 'crow' ? 1.1 : 1),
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
    windGustX = rt.rng.range(-0.75, 0.75);
    rt.windTimer = rt.rng.range(3.2, 5.2);
  }

  const slashActive = rt.world.slashTimer > 0;
  let slashTimer = Math.max(0, rt.world.slashTimer - dt);
  let slashCooldown = Math.max(0, rt.world.slashCooldown - dt);
  let boostTimer = Math.max(0, rt.world.boostTimer - dt);
  let invulnTimer = Math.max(0, rt.world.invulnTimer - dt);

  const speedX = slashActive ? 7.2 : 5.8;
  const px = Math.max(
    -3.75,
    Math.min(3.75, rt.world.playerX + (input.moveX * speedX + windGustX * 0.4) * dt),
  );
  const targetTilt = -input.moveX * 0.36;
  const playerTilt = rt.world.playerTilt + (targetTilt - rt.world.playerTilt) * Math.min(1, dt * 12);

  const forwardSpeed = slashActive ? 1.55 : boostTimer > 0 ? 1.45 : 1.0;

  rt.spawnTimer -= dt;
  const rush = !rt.trial && (progress > 0.7 || rt.combo >= 4);
  if (rt.spawnTimer <= 0 && rt.world.entities.length < (rush ? 17 : 13)) {
    spawnSkyEntity(rt);
    if (rush && rt.rng.next() < 0.4) spawnSkyShotCluster(rt);
    rt.spawnTimer = rush ? 0.28 : Math.max(0.32, 0.68 - progress * 0.28);
  }

  let starsCollected = rt.world.starsCollected;
  let kitesCut = rt.world.kitesCut;
  let lastCallout = rt.world.lastCallout;
  const magnetRadius = boostTimer > 0 ? 2.25 : slashActive ? 1.45 : 1.0;

  const nextEntities: SkyEntity[] = [];
  for (const e of rt.world.entities) {
    if (e.collected) continue;
    let ex = e.x + e.vx * dt;
    let vx = e.vx;
    if (Math.abs(ex) > 3.65) {
      vx = -vx;
      ex = Math.sign(ex) * 3.65;
    }
    const ez = e.z + e.vz * forwardSpeed * dt;
    if (ez > 5.2) continue;

    if (boostTimer > 0 && (e.kind === 'star' || e.kind === 'power')) {
      const dxm = px - ex;
      const dzm = 2.1 - ez;
      if (Math.hypot(dxm, dzm) < 3.0) {
        ex += dxm * dt * 4.5;
      }
    }

    const dx = Math.abs(ex - px);
    const dz = ez - 2.1;
    const hitWindow = e.kind === 'star' || e.kind === 'power' ? magnetRadius : slashActive ? 1.25 : 0.75;

    if (Math.abs(dz) < (slashActive ? 1.05 : 0.72) && dx < hitWindow) {
      if (e.kind === 'star' || e.kind === 'power') {
        rt.combo += 1;
        rt.maxCombo = Math.max(rt.maxCombo, rt.combo);
        const isPower = e.kind === 'power';
        const gained = isPower ? 180 : 100 + Math.min(4, Math.floor(rt.combo / 3)) * 25;
        rt.score += gained;
        starsCollected += 1;
        if (isPower) {
          boostTimer = 5.5;
          lastCallout = `TURBO RING! Magnet + Shield (+${gained})`;
        } else {
          lastCallout = `Golden Star +${gained}`;
        }
        events.push({ type: 'kite_star', x: ex, y: 0, z: ez, power: isPower });
        continue;
      }

      if (e.kind === 'rival' && (slashActive || boostTimer > 0)) {
        rt.combo += 2;
        rt.maxCombo = Math.max(rt.maxCombo, rt.combo);
        const gained = 250 + Math.min(4, Math.floor(rt.combo / 3)) * 30;
        rt.score += gained;
        kitesCut += 1;
        // Instant Slash Cooldown Reset on Kite Cut!
        slashCooldown = 0;
        lastCallout = `KAI PO CHE! +${gained} · Slash Refreshed!`;
        events.push({ type: 'kite_cut', x: ex, y: 0, z: ez });
        continue;
      }

      if (e.kind === 'crow' && (slashActive || boostTimer > 0)) {
        rt.score += 80;
        lastCallout = 'Crow Dodged with Manja Shield! +80';
        events.push({ type: 'kite_cut', x: ex, y: 0, z: ez });
        continue;
      }

      if (invulnTimer <= 0) {
        rt.combo = 0;
        rt.shields = Math.max(0, rt.shields - 1);
        rt.score = Math.max(0, rt.score - 80);
        invulnTimer = 1.2;
        lastCallout =
          e.kind === 'rival'
            ? `Rival tangled you! Press SPACE to slice! (${rt.shields} left)`
            : `Crow strike! ${rt.shields} shields left`;
        events.push({ type: 'hit_hazard', x: ex, y: 0, z: ez });
        continue;
      }
    } else if (
      !e.nearMissed &&
      (e.kind === 'rival' || e.kind === 'crow') &&
      ez > 2.35 &&
      ez < 3.1 &&
      dx < 1.35
    ) {
      rt.combo += 1;
      rt.maxCombo = Math.max(rt.maxCombo, rt.combo);
      rt.score += 65;
      lastCallout = 'CLOSE SWOOP! +65';
      nextEntities.push({ ...e, x: ex, z: ez, vx, nearMissed: true });
      continue;
    }

    nextEntities.push({ ...e, x: ex, z: ez, vx });
  }

  rt.world = {
    ...rt.world,
    playerX: px,
    playerY: 0,
    playerTilt,
    slashTimer,
    slashCooldown,
    boostTimer,
    invulnTimer,
    windGustX,
    distance: rt.world.distance + dt * 18 * forwardSpeed,
    entities: nextEntities,
    starsCollected,
    kitesCut,
    lastCallout,
  };

  return events;
}

function spawnSkyShotCluster(rt: SankrantiRuntime): void {
  const star: SkyEntity = {
    id: rt.nextId++,
    kind: 'star',
    x: rt.rng.range(-3.2, 3.2),
    y: 0,
    z: -12.4,
    vx: 0,
    vz: 5.2,
    colorIndex: 1,
    collected: false,
    nearMissed: false,
  };
  rt.world = {
    ...rt.world,
    entities: [...rt.world.entities, star],
  };
}
