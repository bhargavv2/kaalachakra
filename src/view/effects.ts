import * as THREE from 'three';
import { computeNextMovePlan, type BfsPathStep } from '../game/levels.ts';
import { sameGridPos, type ActorState, type RoleId, type SimulationSnapshot } from '../game/state.ts';

export const ROLES: RoleId[] = ['holi', 'diwali', 'sankranti', 'onam'];
export const COLORS = [0xf43f8e, 0xffb72b, 0x2ec7f6, 0x2cd493];
export const GULAL_PALETTE = [0xf43f8e, 0xfbbf24, 0x22d3ee, 0xa855f7];

export const CELLS_7X7: readonly (readonly [number, number])[] = (() => {
  const cells: [number, number][] = [];
  for (let z = -3; z <= 3; z++) {
    for (let x = -3; x <= 3; x++) {
      cells.push([x, z]);
    }
  }
  return cells;
})();

export const GATES = [
  [2, 0],
  [0, -2],
  [0, 2],
] as const;

export const clamp = (n: number) => Math.max(0, Math.min(1, n));
export const frameDelta = (dt: number) => (Number.isFinite(dt) ? Math.max(0, Math.min(dt, 0.1)) : 0);

/** Compute the exact next tile and yaw angle guiding the active player via BFS around pillars. */
export function nextMoveTarget(s: SimulationSnapshot): {
  x: number;
  z: number;
  goalX: number;
  goalZ: number;
  angle: number;
  isStation: boolean;
  isRelicGoal: boolean;
  path: readonly BfsPathStep[];
} {
  const plan = computeNextMovePlan(s.chapter, s.sim);
  const actor = s.sim.actors[s.sim.activeRole];
  const [ax, az] = actor?.pos ?? [0, 0];
  const dx = plan.nextCell[0] - ax;
  const dz = plan.nextCell[1] - az;
  const angle = dx === 0 && dz === 0 ? 0 : Math.atan2(dx, dz);
  return {
    x: plan.nextCell[0],
    z: plan.nextCell[1],
    goalX: plan.goalCell[0],
    goalZ: plan.goalCell[1],
    angle,
    isStation: plan.distance === 0 && plan.goalKind === 'station',
    isRelicGoal: plan.goalKind === 'relic',
    path: plan.path,
  };
}

/** Keep command origins because intermediate simulation ticks collapse prevPos. */
export class ActorMotion {
  private origins = new Map<RoleId, { slot: number; x: number; z: number; tx: number; tz: number }>();

  position(actor: ActorState, snapshot: SimulationSnapshot): [number, number, number] {
    const slot = Math.floor(snapshot.sim.tick / 10);
    let cached = this.origins.get(actor.role);
    if (!cached || cached.slot !== slot || cached.tx !== actor.pos[0] || cached.tz !== actor.pos[1]) {
      const missedBoundary =
        cached && cached.slot < slot && actor.prevPos[0] === actor.pos[0] && actor.prevPos[1] === actor.pos[1];
      cached = {
        slot,
        x: missedBoundary ? cached!.tx : actor.prevPos[0],
        z: missedBoundary ? cached!.tz : actor.prevPos[1],
        tx: actor.pos[0],
        tz: actor.pos[1],
      };
      this.origins.set(actor.role, cached);
    }
    const moving = cached.x !== cached.tx || cached.z !== cached.tz;
    const t =
      snapshot.phase === 'rewinding' || snapshot.sim.won || snapshot.sim.timedOut
        ? 1
        : clamp((snapshot.sim.tick % 10) / 10);
    const hop = moving && snapshot.phase === 'playing' ? Math.sin(t * Math.PI) * 0.25 : 0;
    return [cached.x + (cached.tx - cached.x) * t, cached.z + (cached.tz - cached.z) * t, hop];
  }
}

export function flatRing(
  radius: number,
  color: number,
  width = 0.03,
): THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial> {
  const mesh = new THREE.Mesh(
    new THREE.RingGeometry(radius - width, radius, 64),
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.16;
  return mesh;
}

export class FestivalEffects {
  readonly root = new THREE.Group();
  readonly pulses = [0, 0, 0];
  private lastSim: SimulationSnapshot['sim'] | null = null;
  private time = 0;
  private cursor = 0;

  private readonly count = 320;
  private readonly positions = new Float32Array(this.count * 3);
  private readonly velocities = new Float32Array(this.count * 3);
  private readonly life = new Float32Array(this.count);
  private readonly powder: THREE.Points;
  private readonly powderColors: THREE.BufferAttribute;

  private readonly mirror = new THREE.Group();
  private readonly beamOuter: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly beamCore: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly previews = new THREE.Group();

  private readonly kitePrimary = new THREE.Group();
  private readonly kiteCompanion = new THREE.Group();
  private readonly ribbonPrimary: THREE.Line;
  private readonly ribbonCompanion: THREE.Line;
  private readonly shadow: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly shadowGlow: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly windStream: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly flags: THREE.Mesh[] = [];

  private readonly water: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly waveLines: THREE.Mesh[] = [];
  private readonly petals: THREE.InstancedMesh;
  private readonly ripples = [
    flatRing(0.36, 0xffc457, 0.032),
    flatRing(0.36, 0xf43f8e, 0.032),
    flatRing(0.36, 0x34d399, 0.032),
  ];
  private readonly harmony = flatRing(0.72, 0xffe484, 0.07);
  private readonly harmonyHalo = flatRing(0.84, 0xffffff, 0.025);
  private readonly stencil = new THREE.Group();
  private readonly matrix = new THREE.Object3D();

  // Floating 3D festival relics per role/slot
  private readonly relicGroup = new THREE.Group();
  private readonly relicMeshes: Array<{ role: RoleId; idx: number; mesh: THREE.Group }> = [];

  // Pulsing next-move waypoint beacon & step-by-step column arrow path
  private readonly beaconGroup = new THREE.Group();
  private readonly beaconRing = flatRing(0.41, 0xffd56b, 0.052);
  private readonly beaconChevron: THREE.Mesh<THREE.ConeGeometry, THREE.MeshBasicMaterial>;
  private readonly pathArrowGroup = new THREE.Group();
  private readonly pathArrows: THREE.Mesh<THREE.ConeGeometry, THREE.MeshBasicMaterial>[] = [];

  constructor() {
    this.positions.fill(0);
    for (let i = 0; i < this.count; i++) this.positions[i * 3 + 1] = -999;

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    const colors = new Float32Array(this.count * 3);
    for (let i = 0; i < this.count; i++) new THREE.Color(GULAL_PALETTE[i % 4]).toArray(colors, i * 3);
    this.powderColors = new THREE.BufferAttribute(colors, 3);
    geometry.setAttribute('color', this.powderColors);
    this.powder = new THREE.Points(
      geometry,
      new THREE.PointsMaterial({ size: 0.14, vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false }),
    );
    this.powder.frustumCulled = false;
    this.root.add(this.powder);

    // Ornate rotating Diwali brass mirror & glowing prism core
    const brass = new THREE.MeshStandardMaterial({ color: 0xe2a83e, metalness: 0.6, roughness: 0.25 });
    const crystal = new THREE.MeshStandardMaterial({
      color: 0xffe8a3,
      emissive: 0xffb82e,
      emissiveIntensity: 0.95,
      roughness: 0.15,
    });
    const mirrorRim = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.05, 10, 28), brass);
    const mirrorLens = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.05, 24), crystal);
    mirrorLens.rotation.x = Math.PI / 2;
    this.mirror.add(mirrorRim, mirrorLens);
    this.mirror.position.set(3, 0.78, 0);
    this.root.add(this.mirror);

    // Layered volumetric-feeling lamp beam
    this.beamOuter = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshBasicMaterial({ color: 0xffbe3d, transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.beamOuter.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
    this.beamOuter.frustumCulled = false;

    this.beamCore = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshBasicMaterial({ color: 0xfff3b8, transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.beamCore.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
    this.beamCore.frustumCulled = false;
    this.root.add(this.beamOuter, this.beamCore, this.previews);

    for (const sign of [-1, 1]) {
      for (let j = 1; j <= 18; j++) {
        const dot = new THREE.Mesh(
          new THREE.SphereGeometry(0.032, 6, 4),
          new THREE.MeshBasicMaterial({ color: sign === -1 ? 0xffe07d : 0xf4a261, transparent: true, opacity: 0.55 }),
        );
        dot.position.set(3 * (1 - j / 18), 0.2, (sign * (sign === 1 ? 3.85 : 2) * j) / 18);
        this.previews.add(dot);
      }
    }

    // Twin colorful Sankranti kites + ribbons + projected reflection shadow + wind stream
    this.buildKite(this.kitePrimary, 0x2ec7f6, 0xffd166, 0.58);
    this.buildKite(this.kiteCompanion, 0xf43f8e, 0xfbbf24, 0.36);
    this.root.add(this.kitePrimary, this.kiteCompanion);

    this.shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.46, 0.46),
      new THREE.MeshBasicMaterial({ color: 0x0f3b4a, transparent: true, opacity: 0.28, depthWrite: false }),
    );
    this.shadow.rotation.set(-Math.PI / 2, 0, Math.PI / 4);
    this.shadow.position.y = 0.17;

    this.shadowGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.58, 0.58),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.22, depthWrite: false }),
    );
    this.shadowGlow.rotation.set(-Math.PI / 2, 0, Math.PI / 4);
    this.shadowGlow.position.y = 0.165;

    this.windStream = new THREE.Mesh(
      new THREE.PlaneGeometry(0.16, 4.9),
      new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.2, depthWrite: false }),
    );
    this.windStream.rotation.x = -Math.PI / 2;
    this.windStream.position.set(0, 0.162, -0.5);
    this.root.add(this.shadow, this.shadowGlow, this.windStream);

    this.ribbonPrimary = new THREE.Line(
      new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(60), 3)),
      new THREE.LineBasicMaterial({ color: 0xffc857 }),
    );
    this.ribbonPrimary.frustumCulled = false;

    this.ribbonCompanion = new THREE.Line(
      new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(60), 3)),
      new THREE.LineBasicMaterial({ color: 0xf472b6 }),
    );
    this.ribbonCompanion.frustumCulled = false;
    this.root.add(this.ribbonPrimary, this.ribbonCompanion);

    for (const [idx, x] of [-0.34, 0.34].entries()) {
      const flag = new THREE.Mesh(
        new THREE.PlaneGeometry(0.32, 0.21, 5, 1),
        new THREE.MeshBasicMaterial({ color: idx === 0 ? 0x2ec7f6 : 0xffb72b, side: THREE.DoubleSide }),
      );
      flag.position.set(x, 0.98, -3);
      this.flags.push(flag);
      this.root.add(flag);
    }

    // Lush Onam turquoise water channel + animated wave crests + Pookalam petals
    this.water = new THREE.Mesh(
      new THREE.PlaneGeometry(0.8, 2.85),
      new THREE.MeshBasicMaterial({ color: 0x2dd4bf, transparent: true, opacity: 0.38, depthWrite: false }),
    );
    this.water.rotation.x = -Math.PI / 2;
    this.water.position.set(0, 0.15, 1.6);
    this.root.add(this.water);

    for (let i = 0; i < 6; i++) {
      const crest = new THREE.Mesh(
        new THREE.PlaneGeometry(0.56, 0.045),
        new THREE.MeshBasicMaterial({ color: 0xa7f3d0, transparent: true, opacity: 0.5, depthWrite: false }),
      );
      crest.rotation.x = -Math.PI / 2;
      crest.position.set(0, 0.155, 0.5 + i * 0.42);
      this.waveLines.push(crest);
      this.root.add(crest);
    }

    this.petals = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.065, 6, 4),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
      96,
    );
    for (let i = 0; i < 96; i++) {
      const c = new THREE.Color([0xfbbf24, 0xf43f8e, 0xfb923c, 0xfef08a][i % 4]);
      this.petals.setColorAt(i, c);
    }
    this.petals.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.petals.frustumCulled = false;
    this.root.add(this.petals, this.harmony, this.harmonyHalo);
    this.harmony.position.y = 0.18;
    this.harmonyHalo.position.y = 0.175;

    for (const ripple of this.ripples) {
      ripple.position.z = 3;
      this.root.add(ripple);
    }

    for (let j = -3; j <= 3; j++) {
      const color = j < 0 ? GULAL_PALETTE[(j + 3) % 4] : j === 0 ? 0xfbbf24 : 0xffb72b;
      const ring = flatRing(0.35, color, 0.032);
      ring.position.x = j;
      ring.position.y = 0.165;
      this.stencil.add(ring);
    }
    this.root.add(this.stencil);

    // Pre-allocate 8 high-contrast, luminous 3D festival collectible tokens (2 per role)
    const tokenColors = [0xff1e8a, 0xffa600, 0x00d4ff, 0x00e68a];
    ROLES.forEach((role, rIdx) => {
      for (let idx = 0; idx < 2; idx++) {
        const g = new THREE.Group();
        const col = tokenColors[rIdx];

        // Dark obsidian contrast pad so tokens stand out vividly on warm cream tiles
        const pad = new THREE.Mesh(
          new THREE.CircleGeometry(0.35, 24),
          new THREE.MeshBasicMaterial({ color: 0x181224, transparent: true, opacity: 0.85, depthWrite: false }),
        );
        pad.rotation.x = -Math.PI / 2;
        pad.position.y = 0.162;

        const ring = flatRing(0.36, 0xffe885, 0.055);
        ring.position.y = 0.172;

        const innerRing = flatRing(0.24, col, 0.04);
        innerRing.position.y = 0.176;

        const orb = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.23, 0),
          new THREE.MeshStandardMaterial({
            color: col,
            emissive: col,
            emissiveIntensity: 1.45,
            roughness: 0.18,
            metalness: 0.15,
          }),
        );
        orb.position.y = 0.56;
        orb.name = 'orb';

        const halo = new THREE.Mesh(
          new THREE.TorusGeometry(0.3, 0.032, 8, 24),
          new THREE.MeshBasicMaterial({ color: 0xfff3b0 }),
        );
        halo.position.y = 0.56;
        halo.rotation.x = Math.PI / 3;
        halo.name = 'halo';

        const beam = new THREE.Mesh(
          new THREE.CylinderGeometry(0.06, 0.18, 0.72, 12, 1, true),
          new THREE.MeshBasicMaterial({
            color: col,
            transparent: true,
            opacity: 0.28,
            side: THREE.DoubleSide,
            depthWrite: false,
          }),
        );
        beam.position.y = 0.52;
        beam.name = 'beam';

        g.add(pad, ring, innerRing, beam, orb, halo);
        g.visible = false;
        this.relicMeshes.push({ role, idx, mesh: g });
        this.relicGroup.add(g);
      }
    });
    this.root.add(this.relicGroup);

    // Next-Move Tile Waypoint Beacon + Courtyard Column Arrow Path
    this.beaconRing.position.y = 0.18;
    this.beaconChevron = new THREE.Mesh(
      new THREE.ConeGeometry(0.19, 0.4, 4),
      new THREE.MeshBasicMaterial({ color: 0xffdf6b, transparent: true, opacity: 0.98 }),
    );
    this.beaconChevron.rotation.x = Math.PI / 2;
    this.beaconChevron.position.y = 0.4;
    this.beaconGroup.add(this.beaconRing, this.beaconChevron);
    this.root.add(this.beaconGroup);

    const arrowGeo = new THREE.ConeGeometry(0.14, 0.3, 4);
    for (let i = 0; i < 8; i++) {
      const arrow = new THREE.Mesh(
        arrowGeo,
        new THREE.MeshBasicMaterial({ color: 0xffe484, transparent: true, opacity: 0.88 }),
      );
      arrow.rotation.x = Math.PI / 2;
      arrow.position.y = 0.3;
      arrow.visible = false;
      this.pathArrows.push(arrow);
      this.pathArrowGroup.add(arrow);
    }
    this.root.add(this.pathArrowGroup);
  }

  private buildKite(group: THREE.Group, bodyColor: number, trimColor: number, size: number): void {
    const diamond = new THREE.Mesh(
      new THREE.PlaneGeometry(size, size),
      new THREE.MeshBasicMaterial({ color: bodyColor, side: THREE.DoubleSide }),
    );
    diamond.rotation.z = Math.PI / 4;
    const inner = new THREE.Mesh(
      new THREE.PlaneGeometry(size * 0.45, size * 0.45),
      new THREE.MeshBasicMaterial({ color: trimColor, side: THREE.DoubleSide }),
    );
    inner.rotation.z = Math.PI / 4;
    inner.position.z = 0.01;
    group.add(diamond, inner);
  }

  private burst(x: number, z: number, amount: number, role?: RoleId): void {
    const roleIdx = role ? ROLES.indexOf(role) : -1;
    for (let j = 0; j < amount; j++) {
      const i = this.cursor++ % this.count;
      const a = i * 2.39996;
      const speed = 0.55 + (i % 5) * 0.16;
      this.positions.set([x, 0.25, z], i * 3);
      this.velocities.set([Math.cos(a) * speed, 0.5 + (i % 7) * 0.12, Math.sin(a) * speed], i * 3);
      this.life[i] = 1.15;
      const hex = role === 'holi' || roleIdx < 0 ? GULAL_PALETTE[i % 4] : COLORS[roleIdx];
      const col = new THREE.Color(hex);
      this.powderColors.setXYZ(i, col.r, col.g, col.b);
    }
    this.powderColors.needsUpdate = true;
  }

  update(s: SimulationSnapshot, dt: number, reduced: boolean, low: boolean): void {
    dt = frameDelta(dt);
    if (!reduced && s.phase !== 'paused') this.time += dt;
    const t = this.time;

    if (s.sim !== this.lastSim) {
      if (this.lastSim && (s.sim.tick < this.lastSim.tick || s.sim.activeRole !== this.lastSim.activeRole)) {
        this.life.fill(0);
      }
      if (s.phase !== 'rewinding') {
        for (const event of s.sim.events) {
          if (event.type === 'gate_blocked') {
            const i = GATES.findIndex((p) => p[0] === event.cell[0] && p[1] === event.cell[1]);
            if (i >= 0) this.pulses[i] = 1;
          }
          if (!reduced && event.type === 'relic_collected') {
            this.burst(event.cell[0], event.cell[1], low ? 20 : 48, event.role);
          }
          if (!reduced && (event.type === 'step' || event.type === 'station_entered')) {
            const p = event.type === 'step' ? event.to : event.cell;
            const amount = event.role === 'holi' ? (low ? 14 : 28) : event.type === 'station_entered' ? 26 : 6;
            this.burst(p[0], p[1], amount, event.role);
          }
        }
      }
      if (s.phase === 'finale' && this.lastSim?.won !== true && !reduced) {
        this.burst(0, 0, this.count);
      }
      this.lastSim = s.sim;
    }

    this.pulses.forEach((v, i) => {
      this.pulses[i] = Math.max(0, v - dt * 2);
    });

    for (let i = 0; i < this.count; i++) {
      this.life[i] -= dt;
      if (this.life[i] <= 0 || reduced) {
        this.positions[i * 3 + 1] = -999;
      } else {
        for (let k = 0; k < 3; k++) this.positions[i * 3 + k] += this.velocities[i * 3 + k] * dt;
      }
    }
    this.powder.geometry.attributes.position.needsUpdate = true;

    // Update Floating Festival Relics (show uncollected relics for the active role bright; others subtle)
    for (const item of this.relicMeshes) {
      const roleRelics = s.chapter.relics[item.role] ?? [];
      const pos = roleRelics[item.idx];
      const actor = s.sim.actors[item.role];
      const collected = pos ? (actor?.collectedRelics ?? []).some((c) => sameGridPos(c, pos)) : true;
      const isRoleInChapter = s.chapter.roles.includes(item.role);
      const isCurrentRole = item.role === s.sim.activeRole;

      item.mesh.visible = Boolean(pos && isRoleInChapter && !collected && isCurrentRole);
      if (item.mesh.visible && pos) {
        item.mesh.position.set(pos[0], 0, pos[1]);
        const orb = item.mesh.getObjectByName('orb');
        const halo = item.mesh.getObjectByName('halo');
        if (orb) {
          orb.rotation.y = t * 2.2 + item.idx;
          orb.position.y = reduced ? 0.48 : 0.48 + Math.sin(t * 3 + item.idx) * 0.08;
        }
        if (halo) {
          halo.rotation.z = t * 1.6;
          halo.position.y = orb ? orb.position.y : 0.48;
        }
      }
    }

    // Next-Move Waypoint Beacon & Column Path Arrows
    const showBeacon = s.progress.coachEnabled && (s.phase === 'playing' || s.phase === 'paused' || s.phase === 'title');
    this.beaconGroup.visible = showBeacon;
    this.pathArrowGroup.visible = showBeacon;
    this.pathArrows.forEach((a) => {
      a.visible = false;
    });
    if (showBeacon) {
      const target = nextMoveTarget(s);
      const lunge = reduced ? 0 : Math.sin(t * 5.5) * 0.11;
      this.beaconGroup.position.set(target.goalX, 0, target.goalZ);
      const pulse = reduced ? 1 : 1 + Math.sin(t * 5.5) * 0.12;
      this.beaconRing.scale.setScalar(pulse);
      this.beaconChevron.visible = !target.isStation && target.path.length === 0;
      this.beaconChevron.rotation.y = target.angle;
      this.beaconChevron.position.set(
        Math.sin(target.angle) * lunge,
        reduced ? 0.38 : 0.38 + Math.sin(t * 5.5) * 0.06,
        Math.cos(target.angle) * lunge,
      );

      target.path.slice(0, this.pathArrows.length).forEach((step, idx) => {
        const arrow = this.pathArrows[idx];
        const dx = step.pos[0] - step.from[0];
        const dz = step.pos[1] - step.from[1];
        const ang = Math.atan2(dx, dz);
        const wave = reduced ? 0 : Math.sin(t * 6 - idx * 0.8) * 0.06;
        arrow.visible = true;
        arrow.rotation.y = ang;
        arrow.position.set(
          (step.from[0] + step.pos[0]) * 0.5 + Math.sin(ang) * wave,
          0.32,
          (step.from[1] + step.pos[1]) * 0.5 + Math.cos(ang) * wave,
        );
        arrow.material.opacity = idx === 0 ? 0.96 : 0.72;
      });
    }

    // Diwali mirror + dual-layer light beam
    this.mirror.visible = this.beamOuter.visible = this.beamCore.visible = this.previews.visible = s.chapter.hasMirror;
    const north = s.sim.mirrorDirection === 'north';
    this.mirror.rotation.y +=
      ((north ? -0.78 : 0.78) - this.mirror.rotation.y) * (reduced ? 1 : Math.min(1, dt * 10));
    const z = north ? -2 : 3.85;
    (this.beamOuter.geometry.attributes.position.array as Float32Array).set([3, 0.65, 0, -0.5, 0.18, z, 0.5, 0.18, z]);
    (this.beamCore.geometry.attributes.position.array as Float32Array).set([3, 0.65, 0, -0.2, 0.19, z, 0.2, 0.19, z]);
    this.beamOuter.geometry.attributes.position.needsUpdate = true;
    this.beamCore.geometry.attributes.position.needsUpdate = true;
    const lit = s.sim.actors.diwali?.atStation === true;
    this.beamOuter.material.opacity = lit ? 0.36 : 0.11;
    this.beamCore.material.opacity = lit ? 0.48 : 0.14;

    // Sankranti kites + wind ribbons + projected shadow + wind stream
    const hasKite = s.chapter.roles.includes('sankranti');
    this.kitePrimary.visible = this.ribbonPrimary.visible = this.shadow.visible = this.shadowGlow.visible = hasKite;
    this.kiteCompanion.visible = this.ribbonCompanion.visible = hasKite && s.chapter.hasKiteLine;
    this.windStream.visible = hasKite && s.sim.southGateOpen;

    this.kitePrimary.position.set(0.36 + Math.sin(t * 1.1) * 0.18, 1.9 + Math.sin(t * 1.7) * 0.1, -2.45);
    this.kitePrimary.rotation.z = Math.sin(t * 1.5) * 0.12;
    this.kiteCompanion.position.set(-0.48 + Math.cos(t * 0.9) * 0.14, 1.65 + Math.cos(t * 1.4) * 0.08, -2.7);
    this.kiteCompanion.rotation.z = -Math.sin(t * 1.3) * 0.14;

    const r1 = this.ribbonPrimary.geometry.attributes.position;
    const r2 = this.ribbonCompanion.geometry.attributes.position;
    for (let i = 0; i < 20; i++) {
      r1.setXYZ(
        i,
        this.kitePrimary.position.x + Math.sin(t * 3 - i * 0.48) * i * 0.015,
        this.kitePrimary.position.y - i * 0.036,
        this.kitePrimary.position.z + i * 0.042,
      );
      r2.setXYZ(
        i,
        this.kiteCompanion.position.x + Math.cos(t * 2.6 - i * 0.45) * i * 0.013,
        this.kiteCompanion.position.y - i * 0.03,
        this.kiteCompanion.position.z + i * 0.035,
      );
    }
    r1.needsUpdate = true;
    r2.needsUpdate = true;

    const longLine = s.sim.kiteLine === 'long';
    this.shadow.position.z = longLine ? 2 : 0.8;
    this.shadow.scale.set(0.85, longLine ? 2.15 : 1.0, 1);
    this.shadowGlow.position.z = this.shadow.position.z;
    this.shadowGlow.scale.copy(this.shadow.scale);
    this.shadowGlow.material.opacity = longLine ? 0.36 : 0.12;

    this.flags.forEach((flag, i) => {
      flag.visible = s.chapter.hasKiteLine;
      flag.rotation.y = Math.sin(t * 4.5 + i * 1.1) * 0.55;
    });

    // Onam water strip + wave crests + Pookalam petals + ripples
    const hasOnam = s.chapter.roles.includes('onam');
    this.water.visible = this.petals.visible = hasOnam;
    this.water.material.opacity = 0.34 + Math.sin(t * 2.2) * 0.06;
    this.waveLines.forEach((crest, i) => {
      crest.visible = hasOnam;
      const offset = (t * 0.4 + i / 6) % 1;
      crest.position.z = 0.35 + offset * 2.55;
      (crest.material as THREE.MeshBasicMaterial).opacity = Math.sin(offset * Math.PI) * 0.5;
    });

    for (let i = 0; i < 96; i++) {
      const a = i * 2.39996;
      const r = 0.14 + (i % 8) * 0.045;
      this.matrix.position.set(Math.cos(a + t * 0.1) * r, 0.19, 3 + Math.sin(a + t * 0.1) * r);
      this.matrix.scale.set(1, 0.25, 1.65);
      this.matrix.rotation.y = a;
      this.matrix.updateMatrix();
      this.petals.setMatrixAt(i, this.matrix.matrix);
    }
    this.petals.count = low ? 48 : 96;
    this.petals.instanceMatrix.needsUpdate = true;

    this.ripples.forEach((ring, i) => {
      const p = reduced ? i / 3 : (t * 0.45 + i / 3) % 1;
      ring.visible = s.sim.actors.onam?.atStation === true;
      ring.scale.setScalar(1 + p * 2.15);
      ring.material.opacity = (1 - p) * 0.72;
    });

    // 2-second Harmony chakra ring
    const ratio = clamp(s.sim.heldWinTicks / 120);
    this.harmony.geometry.setDrawRange(0, Math.floor(ratio * 64) * 6);
    this.harmonyHalo.geometry.setDrawRange(0, Math.floor(ratio * 64) * 6);

    // Holi stencil & crossing glow
    this.stencil.children.forEach((child, i) => {
      child.visible = i < 4 ? s.sim.actors.holi?.atStation === true : s.sim.eastGateOpen;
    });
  }
}
