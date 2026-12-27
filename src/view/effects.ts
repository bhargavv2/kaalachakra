import * as THREE from 'three';
import type { ActorState, RoleId, SimulationSnapshot } from '../game/state.ts';

export const ROLES: RoleId[] = ['holi', 'diwali', 'sankranti', 'onam'];
export const COLORS = [0xe84393, 0xffbf50, 0x45c9ee, 0x47d49b];
export const CELLS: readonly (readonly [number, number])[] = [
  ...Array.from({ length: 7 }, (_, i) => [i - 3, 0] as const),
  ...[-3, -2, -1, 1, 2, 3].map(z => [0, z] as const),
];
export const GATES = [[2, 0], [0, -2], [0, 2]] as const;
export const clamp = (n: number) => Math.max(0, Math.min(1, n));
export const frameDelta = (dt: number) => Number.isFinite(dt) ? Math.max(0, Math.min(dt, .1)) : 0;

/** Keep command origins because intermediate simulation ticks collapse prevPos. */
export class ActorMotion {
  private origins = new Map<RoleId, { slot: number; x: number; z: number; tx: number; tz: number }>();
  position(actor: ActorState, snapshot: SimulationSnapshot): [number, number] {
    const slot = Math.floor(snapshot.sim.tick / 10);
    let cached = this.origins.get(actor.role);
    if (!cached || cached.slot !== slot || cached.tx !== actor.pos[0] || cached.tz !== actor.pos[1]) {
      const missedBoundary = cached && cached.slot < slot && actor.prevPos[0] === actor.pos[0] && actor.prevPos[1] === actor.pos[1];
      cached = { slot, x: missedBoundary ? cached!.tx : actor.prevPos[0], z: missedBoundary ? cached!.tz : actor.prevPos[1], tx: actor.pos[0], tz: actor.pos[1] };
      this.origins.set(actor.role, cached);
    }
    const t = snapshot.phase === 'rewinding' || snapshot.sim.won || snapshot.sim.timedOut
      ? 1 : clamp((snapshot.sim.tick % 10) / 10);
    return [cached.x + (cached.tx - cached.x) * t, cached.z + (cached.tz - cached.z) * t];
  }
}

export function flatRing(radius: number, color: number, width = .025): THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial> {
  const mesh = new THREE.Mesh(new THREE.RingGeometry(radius - width, radius, 64),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .85, side: THREE.DoubleSide, depthWrite: false }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = .15;
  return mesh;
}

export class FestivalEffects {
  readonly root = new THREE.Group();
  readonly pulses = [0, 0, 0];
  private lastSim: SimulationSnapshot['sim'] | null = null;
  private time = 0;
  private cursor = 0;
  private readonly count = 240;
  private readonly positions = new Float32Array(this.count * 3);
  private readonly velocities = new Float32Array(this.count * 3);
  private readonly life = new Float32Array(this.count);
  private readonly powder: THREE.Points;
  private readonly mirror = new THREE.Group();
  private readonly beam: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly previews = new THREE.Group();
  private readonly kite = new THREE.Group();
  private readonly ribbon: THREE.Line;
  private readonly shadow = new THREE.Mesh(new THREE.PlaneGeometry(.34, .34), new THREE.MeshBasicMaterial({ color: 0x26372f, transparent: true, opacity: .24, depthWrite: false }));
  private readonly flags: THREE.Mesh[] = [];
  private readonly water: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly petals: THREE.InstancedMesh;
  private readonly ripples = [flatRing(.35, 0xffc457), flatRing(.35, 0xff80b2), flatRing(.35, 0xffd77a)];
  private readonly harmony = flatRing(.67, 0xffedaa, .055);
  private readonly stencil = new THREE.Group();
  private readonly matrix = new THREE.Object3D();

  constructor() {
    this.positions.fill(0);
    for (let i = 0; i < this.count; i++) this.positions[i * 3 + 1] = -999;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    const colors = new Float32Array(this.count * 3);
    for (let i = 0; i < this.count; i++) new THREE.Color(COLORS[i % 4]).toArray(colors, i * 3);
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.powder = new THREE.Points(geometry, new THREE.PointsMaterial({ size: .085, vertexColors: true, transparent: true, opacity: .7, depthWrite: false }));
    this.powder.frustumCulled = false;
    this.root.add(this.powder);
    const brass = new THREE.MeshStandardMaterial({ color: 0xc99138, metalness: .65, roughness: .3 });
    const mirrorFace = new THREE.Mesh(new THREE.CylinderGeometry(.28, .28, .055, 24), brass);
    mirrorFace.rotation.x = Math.PI / 2;
    this.mirror.add(mirrorFace);
    this.mirror.position.set(3, .66, 0);
    this.root.add(this.mirror);
    this.beam = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0xffd16c, transparent: true, opacity: .18, side: THREE.DoubleSide, depthWrite: false }));
    this.beam.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
    this.beam.frustumCulled = false;
    this.root.add(this.beam, this.previews);
    for (const sign of [-1, 1]) for (let j = 1; j <= 18; j++) {
      const dot = new THREE.Mesh(new THREE.SphereGeometry(.026, 6, 4), new THREE.MeshBasicMaterial({ color: 0xeac777, transparent: true, opacity: .4 }));
      dot.position.set(3 * (1 - j / 18), .19, sign * (sign === 1 ? 3.9 : 2) * j / 18);
      this.previews.add(dot);
    }
    const diamond = new THREE.Mesh(new THREE.PlaneGeometry(.48, .48), new THREE.MeshBasicMaterial({ color: COLORS[2], side: THREE.DoubleSide }));
    diamond.rotation.z = Math.PI / 4;
    this.kite.add(diamond);
    this.shadow.rotation.set(-Math.PI / 2, 0, Math.PI / 4); this.shadow.position.y = .16;
    this.root.add(this.kite, this.shadow);
    this.ribbon = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(60), 3)), new THREE.LineBasicMaterial({ color: 0xffc36b }));
    this.ribbon.frustumCulled = false;
    this.root.add(this.ribbon);
    for (const x of [-.32, .32]) {
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(.28, .19, 5, 1), new THREE.MeshBasicMaterial({ color: COLORS[2], side: THREE.DoubleSide }));
      flag.position.set(x, .9, -3);
      this.flags.push(flag); this.root.add(flag);
    }
    this.water = new THREE.Mesh(new THREE.PlaneGeometry(.7, 2.9), new THREE.MeshBasicMaterial({ color: 0x53bca6, transparent: true, opacity: .3, depthWrite: false }));
    this.water.rotation.x = -Math.PI / 2; this.water.position.set(0, .135, 1.6); this.root.add(this.water);
    this.petals = new THREE.InstancedMesh(new THREE.SphereGeometry(.055, 5, 3), new THREE.MeshBasicMaterial({ color: 0xffb329 }), 64);
    this.petals.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.petals.frustumCulled = false;
    this.root.add(this.petals, this.harmony);
    for (const ripple of this.ripples) { ripple.position.z = 3; this.root.add(ripple); }
    for (let j = -3; j <= 3; j++) {
      const ring = flatRing(.31, j <= 0 ? COLORS[0] : COLORS[1], .018);
      ring.position.x = j; this.stencil.add(ring);
    }
    this.root.add(this.stencil);
  }

  private burst(x: number, z: number, amount: number): void {
    for (let j = 0; j < amount; j++) {
      const i = this.cursor++ % this.count, a = i * 2.39996;
      this.positions.set([x, .2, z], i * 3);
      this.velocities.set([Math.cos(a) * .65, .4 + (i % 7) * .1, Math.sin(a) * .65], i * 3);
      this.life[i] = 1;
    }
  }

  update(s: SimulationSnapshot, dt: number, reduced: boolean, low: boolean): void {
    dt = frameDelta(dt); if (!reduced && s.phase !== 'paused') this.time += dt;
    const t = this.time;
    if (s.sim !== this.lastSim) {
      if (this.lastSim && (s.sim.tick < this.lastSim.tick || s.sim.activeRole !== this.lastSim.activeRole)) this.life.fill(0);
      if (s.phase !== 'rewinding') for (const event of s.sim.events) {
        if (event.type === 'gate_blocked') {
          const i = GATES.findIndex(p => p[0] === event.cell[0] && p[1] === event.cell[1]);
          if (i >= 0) this.pulses[i] = 1;
        }
        if (!reduced && (event.type === 'step' || event.type === 'station_entered') && event.role === 'holi') {
          const p = event.type === 'step' ? event.to : event.cell;
          this.burst(p[0], p[1], low ? 12 : 32);
        }
      }
      if (s.phase === 'finale' && this.lastSim?.won !== true && !reduced) this.burst(0, 0, this.count);
      this.lastSim = s.sim;
    }
    this.pulses.forEach((v, i) => { this.pulses[i] = Math.max(0, v - dt * 2); });
    for (let i = 0; i < this.count; i++) {
      this.life[i] -= dt;
      if (this.life[i] <= 0 || reduced) this.positions[i * 3 + 1] = -999;
      else for (let k = 0; k < 3; k++) this.positions[i * 3 + k] += this.velocities[i * 3 + k] * dt;
    }
    this.powder.geometry.attributes.position.needsUpdate = true;
    this.mirror.visible = this.beam.visible = this.previews.visible = s.chapter.hasMirror;
    const north = s.sim.mirrorDirection === 'north';
    this.mirror.rotation.y += ((north ? -.8 : .8) - this.mirror.rotation.y) * (reduced ? 1 : Math.min(1, dt * 10));
    const z = north ? -2 : 3.9;
    (this.beam.geometry.attributes.position.array as Float32Array).set([3, .57, 0, -.4, .17, z, .4, .17, z]);
    this.beam.geometry.attributes.position.needsUpdate = true;
    this.beam.material.opacity = s.sim.actors.diwali?.atStation ? .28 : .1;
    this.kite.visible = this.ribbon.visible = this.shadow.visible = s.chapter.roles.includes('sankranti');
    this.kite.position.set(.35 + Math.sin(t) * .14, 1.8 + Math.sin(t * 1.7) * .08, -2.4);
    const ribbon = this.ribbon.geometry.attributes.position;
    for (let i = 0; i < 20; i++) ribbon.setXYZ(i, this.kite.position.x + Math.sin(t * 3 - i * .5) * i * .012, 1.8 - i * .035, -2.4 + i * .04);
    ribbon.needsUpdate = true;
    this.shadow.position.z = s.sim.kiteLine === 'long' ? 2 : .8;
    this.shadow.scale.set(.7, s.sim.kiteLine === 'long' ? 2 : 1, 1);
    this.flags.forEach((flag, i) => { flag.visible = s.chapter.hasKiteLine; flag.rotation.y = Math.sin(t * 4 + i) * .5; });
    this.water.visible = this.petals.visible = s.chapter.roles.includes('onam');
    this.water.material.opacity = .24 + Math.sin(t * 2) * .06;
    for (let i = 0; i < 64; i++) {
      const a = i * 2.39996, r = .13 + (i % 8) * .045;
      this.matrix.position.set(Math.cos(a + t * .08) * r, .17, 3 + Math.sin(a + t * .08) * r);
      this.matrix.scale.set(1, .25, 1.6); this.matrix.rotation.y = a; this.matrix.updateMatrix(); this.petals.setMatrixAt(i, this.matrix.matrix);
    }
    this.petals.count = low ? 32 : 64; this.petals.instanceMatrix.needsUpdate = true;
    this.ripples.forEach((ring, i) => {
      const p = reduced ? i / 3 : (t * .4 + i / 3) % 1;
      ring.visible = s.sim.actors.onam?.atStation === true;
      ring.scale.setScalar(1 + p * 2); ring.material.opacity = (1 - p) * .65;
    });
    this.harmony.geometry.setDrawRange(0, Math.floor(clamp(s.sim.heldWinTicks / 120) * 64) * 6);
    this.stencil.children.forEach((child, i) => { child.visible = i < 4 ? s.sim.actors.holi?.atStation === true : s.sim.eastGateOpen; });
  }
}
