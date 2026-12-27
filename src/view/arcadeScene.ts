import * as THREE from 'three';
import type { ArcadeSnapshot, GameId } from '../game/types.ts';
import { disposeThreeTree } from './backdrop3d.ts';
import type { ArcadeRenderer, ViewQualityOptions, WorldPoint } from './types.ts';

const GULAL_COLORS = [0xff1e8a, 0xffa600, 0x00d4ff, 0x9b5de5] as const;

interface CityPerson {
  readonly group: THREE.Group;
  readonly armL: THREE.Mesh;
  readonly armR: THREE.Mesh;
  readonly phase: number;
  readonly baseY: number;
}

function makeSpectator(tunicHex: number, skinHex = 0xf0be8e, hasFlag = false): CityPerson {
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.15, 0.36, 10),
    new THREE.MeshStandardMaterial({ color: tunicHex, roughness: 0.55 }),
  );
  body.position.y = 0.22;
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 10, 8),
    new THREE.MeshStandardMaterial({ color: skinHex, roughness: 0.6 }),
  );
  head.position.y = 0.48;

  const armGeo = new THREE.BoxGeometry(0.06, 0.22, 0.06);
  const armMat = new THREE.MeshStandardMaterial({ color: tunicHex, roughness: 0.55 });
  const armL = new THREE.Mesh(armGeo, armMat);
  armL.position.set(-0.14, 0.34, 0);
  const armR = new THREE.Mesh(armGeo, armMat);
  armR.position.set(0.14, 0.34, 0);

  if (hasFlag) {
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.014, 0.014, 0.42, 6),
      new THREE.MeshBasicMaterial({ color: 0xffe08a }),
    );
    pole.position.set(0, 0.2, 0);
    const flag = new THREE.Mesh(
      new THREE.PlaneGeometry(0.18, 0.12),
      new THREE.MeshBasicMaterial({ color: tunicHex, side: THREE.DoubleSide }),
    );
    flag.position.set(0.09, 0.34, 0);
    armR.add(pole, flag);
  }

  group.add(body, head, armL, armR);
  return { group, armL, armR, phase: Math.random() * Math.PI * 2, baseY: 0 };
}

function makeDiamondKite(bodyHex: number, trimHex: number, scale = 1): THREE.Group {
  const g = new THREE.Group();
  const diamond = new THREE.Mesh(
    new THREE.PlaneGeometry(0.75 * scale, 0.75 * scale),
    new THREE.MeshStandardMaterial({
      color: bodyHex,
      emissive: bodyHex,
      emissiveIntensity: 0.25,
      side: THREE.DoubleSide,
    }),
  );
  diamond.rotation.x = -Math.PI / 2;
  diamond.rotation.z = Math.PI / 4;

  const core = new THREE.Mesh(
    new THREE.PlaneGeometry(0.32 * scale, 0.32 * scale),
    new THREE.MeshBasicMaterial({ color: trimHex, side: THREE.DoubleSide }),
  );
  core.rotation.x = -Math.PI / 2;
  core.rotation.z = Math.PI / 4;
  core.position.y = 0.01;

  const tail = new THREE.Mesh(
    new THREE.ConeGeometry(0.12 * scale, 0.55 * scale, 6),
    new THREE.MeshBasicMaterial({ color: trimHex }),
  );
  tail.rotation.x = Math.PI / 2;
  tail.position.z = 0.58 * scale;

  g.add(diamond, core, tail);
  return g;
}

function makeSnakeBoat(hullHex: number, accentHex: number, rowerCount: number): {
  group: THREE.Group;
  oars: THREE.Mesh[];
} {
  const group = new THREE.Group();
  const oars: THREE.Mesh[] = [];

  const hull = new THREE.Mesh(
    new THREE.BoxGeometry(0.54, 0.24, 2.35),
    new THREE.MeshStandardMaterial({ color: hullHex, roughness: 0.5 }),
  );
  hull.position.y = 0.14;
  hull.castShadow = true;

  const prow = new THREE.Mesh(
    new THREE.ConeGeometry(0.22, 0.72, 6),
    new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.4 }),
  );
  prow.rotation.x = -Math.PI / 2.6;
  prow.position.set(0, 0.42, -1.22);

  const stern = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.18, 0.95, 8),
    new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.35 }),
  );
  stern.rotation.x = Math.PI / 6;
  stern.position.set(0, 0.55, 1.15);

  const parasolPole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.025, 0.72, 6),
    new THREE.MeshBasicMaterial({ color: 0xffd56b }),
  );
  parasolPole.position.set(0, 0.58, 0.35);
  const parasolTop = new THREE.Mesh(
    new THREE.ConeGeometry(0.32, 0.18, 12),
    new THREE.MeshStandardMaterial({ color: 0xffb72b, emissive: 0xd97706, emissiveIntensity: 0.25 }),
  );
  parasolTop.position.set(0, 0.96, 0.35);

  group.add(hull, prow, stern, parasolPole, parasolTop);

  for (let i = 0; i < rowerCount; i++) {
    const zPos = -0.65 + (i / Math.max(1, rowerCount - 1)) * 1.2;
    const side = i % 2 === 0 ? -1 : 1;
    const rower = new THREE.Mesh(
      new THREE.CylinderGeometry(0.075, 0.09, 0.26, 8),
      new THREE.MeshStandardMaterial({ color: 0xfff5e0 }),
    );
    rower.position.set(side * 0.11, 0.34, zPos);

    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.065, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0xf1c292 }),
    );
    head.position.set(side * 0.11, 0.52, zPos);

    const oar = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.42, 0.07),
      new THREE.MeshBasicMaterial({ color: accentHex }),
    );
    oar.position.set(side * 0.28, 0.2, zPos);
    oar.rotation.z = side * 0.45;
    oars.push(oar);
    group.add(rower, head, oar);
  }

  return { group, oars };
}

export class ArcadeScene3D implements ArcadeRenderer {
  readonly mode = 'webgl2' as const;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(46, 16 / 9, 0.1, 80);
  private readonly renderer: THREE.WebGLRenderer;
  private readonly raycaster = new THREE.Raycaster();
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.4);
  private readonly canvas: HTMLCanvasElement;

  private readonly ambient = new THREE.HemisphereLight(0xfff5e0, 0x3b2458, 1.85);
  private readonly sun = new THREE.DirectionalLight(0xffe7c2, 1.75);

  private readonly worldRoots = new Map<GameId, THREE.Group>();
  private readonly spectators = new Map<GameId, CityPerson[]>();

  // Holi dynamic pools
  private readonly holiTargetPool: THREE.Group[] = [];
  private readonly holiProjPool: THREE.Mesh[] = [];

  // Diwali dynamic pools (palace diyas + Sky Cascade orbs & expanding firework blast rings)
  private readonly diyaFlames: THREE.Mesh[] = [];
  private readonly diwaliOrbPool: THREE.Group[] = [];
  private readonly diwaliWavePool: Array<{
    group: THREE.Group;
    discMat: THREE.MeshBasicMaterial;
    ringMat: THREE.MeshBasicMaterial;
  }> = [];

  // Sankranti dynamic pools (rooftops, stars, cyan rings, rival kites, flapping crows)
  private readonly rooftopRows: THREE.Group[] = [];
  private readonly skyEntityPool: Array<{
    group: THREE.Group;
    star: THREE.Mesh;
    powerRing: THREE.Mesh;
    rival: THREE.Group;
    crow: THREE.Group;
    wingL: THREE.Mesh;
    wingR: THREE.Mesh;
  }> = [];
  private playerKite = new THREE.Group();
  private kiteAura = new THREE.Mesh();

  // Onam dynamic pools
  private readonly waterStripes: THREE.Mesh[] = [];
  private readonly bankProps: THREE.Group[] = [];
  private playerBoat!: { group: THREE.Group; oars: THREE.Mesh[] };
  private readonly rivalBoats: Array<{ group: THREE.Group; oars: THREE.Mesh[] }> = [];
  private readonly riverItemPool: THREE.Group[] = [];

  // Shared 3D particle burst pool
  private readonly pCount = 240;
  private readonly pPos = new Float32Array(240 * 3);
  private readonly pVel = new Float32Array(240 * 3);
  private readonly pLife = new Float32Array(240);
  private readonly pColors: THREE.BufferAttribute;
  private readonly particles: THREE.Points;
  private pCursor = 0;

  private options: ViewQualityOptions;
  private time = 0;
  private shakeTimer = 0;
  private disposed = false;

  constructor(
    container: HTMLElement,
    options: ViewQualityOptions,
    canvas: HTMLCanvasElement,
    context: WebGL2RenderingContext,
  ) {
    this.options = options;
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      context,
      antialias: !options.lowQuality,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.shadowMap.enabled = !options.lowQuality;

    this.camera.position.set(0, 7.6, 6.9);
    this.camera.lookAt(0, 0.2, 0);
    this.sun.position.set(4, 10, 5);
    this.scene.add(this.ambient, this.sun);

    // Particle pool
    for (let i = 0; i < this.pCount; i++) this.pPos[i * 3 + 1] = -999;
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3));
    const colArr = new Float32Array(this.pCount * 3);
    this.pColors = new THREE.BufferAttribute(colArr, 3);
    pGeo.setAttribute('color', this.pColors);
    this.particles = new THREE.Points(
      pGeo,
      new THREE.PointsMaterial({ size: 0.2, vertexColors: true, transparent: true, opacity: 0.92, depthWrite: false }),
    );
    this.scene.add(this.particles);

    this.buildHoliWorld();
    this.buildDiwaliWorld();
    this.buildSankrantiWorld();
    this.buildOnamWorld();

    canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;';
    canvas.setAttribute('aria-label', 'KAALACHAKRA 3D festival stage');
    this.setQuality(options);
    this.resize(container.clientWidth || 1000, container.clientHeight || 600);
    container.appendChild(canvas);
  }

  private buildHoliWorld(): void {
    const root = new THREE.Group();
    this.worldRoots.set('holi', root);
    this.scene.add(root);

    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(10.6, 0.3, 6.8),
      new THREE.MeshStandardMaterial({ color: 0xf7e6ca, roughness: 0.85 }),
    );
    floor.position.y = -0.15;
    floor.receiveShadow = true;
    root.add(floor);

    // Festive market stalls & city parapet buildings along north & side plaza edges
    for (let i = -2; i <= 2; i++) {
      const house = new THREE.Mesh(
        new THREE.BoxGeometry(1.75, 1.35 + (Math.abs(i) % 2) * 0.4, 0.9),
        new THREE.MeshStandardMaterial({ color: i % 2 === 0 ? 0xf29f6d : 0xe97b58, roughness: 0.8 }),
      );
      house.position.set(i * 2.0, 0.68, -3.55);
      const awning = new THREE.Mesh(
        new THREE.BoxGeometry(1.9, 0.12, 0.65),
        new THREE.MeshStandardMaterial({ color: GULAL_COLORS[Math.abs(i) % 4] }),
      );
      awning.position.set(i * 2.0, 0.95, -2.95);
      awning.rotation.x = 0.25;
      root.add(house, awning);
    }

    // 3 Moving Lanes Markers
    for (const lz of [-1.85, 0, 1.85]) {
      const lane = new THREE.Mesh(
        new THREE.PlaneGeometry(9.6, 0.95),
        new THREE.MeshBasicMaterial({ color: 0xffe4c4, transparent: true, opacity: 0.28 }),
      );
      lane.rotation.x = -Math.PI / 2;
      lane.position.set(0, 0.02, lz);
      root.add(lane);
    }

    // Cheering city people around the plaza
    const crowd: CityPerson[] = [];
    for (let i = 0; i < 10; i++) {
      const p = makeSpectator(GULAL_COLORS[i % 4]);
      const side = i < 6 ? 'north' : i < 8 ? 'west' : 'east';
      if (side === 'north') p.group.position.set(-3.8 + i * 1.45, 0, -2.8);
      else if (side === 'west') p.group.position.set(-4.7, 0, i === 6 ? -1 : 1);
      else p.group.position.set(4.7, 0, i === 8 ? -1 : 1);
      crowd.push(p);
      root.add(p.group);
    }
    this.spectators.set('holi', crowd);

    // Pre-allocated target meshes (up to 10)
    for (let i = 0; i < 10; i++) {
      const tg = new THREE.Group();
      const pad = new THREE.Mesh(
        new THREE.CircleGeometry(0.56, 20),
        new THREE.MeshBasicMaterial({ color: 0x181224, transparent: true, opacity: 0.72 }),
      );
      pad.rotation.x = -Math.PI / 2;
      pad.position.y = 0.04;
      pad.name = 'pad';

      const ball = new THREE.Mesh(
        new THREE.SphereGeometry(0.42, 16, 12),
        new THREE.MeshStandardMaterial({ color: 0xff1e8a, emissive: 0xff1e8a, emissiveIntensity: 0.45 }),
      );
      ball.position.y = 0.55;
      ball.name = 'ball';

      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.5, 0.055, 8, 24),
        new THREE.MeshBasicMaterial({ color: 0xffe885 }),
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.55;
      ring.name = 'ring';

      tg.add(pad, ball, ring);
      tg.visible = false;
      this.holiTargetPool.push(tg);
      root.add(tg);
    }

    // Projectile balloons
    for (let i = 0; i < 8; i++) {
      const pm = new THREE.Mesh(
        new THREE.SphereGeometry(0.24, 12, 10),
        new THREE.MeshStandardMaterial({ color: 0xff1e8a, emissive: 0xff1e8a, emissiveIntensity: 0.5 }),
      );
      pm.visible = false;
      this.holiProjPool.push(pm);
      root.add(pm);
    }
  }

  private buildDiwaliWorld(): void {
    const root = new THREE.Group();
    this.worldRoots.set('diwali', root);
    this.scene.add(root);

    // Night Sky Palace Courtyard
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(10.6, 8.2),
      new THREE.MeshStandardMaterial({ color: 0x221633, roughness: 0.9 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, -0.04, 0.1);
    root.add(floor);

    // Illuminated Sandstone Palace Step & Pillars along the back
    const ledge = new THREE.Mesh(
      new THREE.BoxGeometry(10.2, 0.45, 1.3),
      new THREE.MeshStandardMaterial({ color: 0x5c334e, roughness: 0.8 }),
    );
    ledge.position.set(0, 0.15, 2.85);
    root.add(ledge);

    for (let i = -2; i <= 2; i++) {
      const col = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.26, 2.2, 10),
        new THREE.MeshStandardMaterial({ color: 0xd99b38, roughness: 0.45 }),
      );
      col.position.set(i * 2.2, 1.05, -3.55);
      root.add(col);
    }

    // Warm Glowing Brass Diyas lining the palace steps
    for (let i = 0; i < 7; i++) {
      const x = -3.3 + i * 1.1;
      const bowl = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.12, 0.16, 12),
        new THREE.MeshStandardMaterial({ color: 0xd99b38, metalness: 0.5, roughness: 0.3 }),
      );
      bowl.position.set(x, 0.46, 2.75);
      const flame = new THREE.Mesh(
        new THREE.ConeGeometry(0.11, 0.32, 8),
        new THREE.MeshBasicMaterial({ color: 0xffea75 }),
      );
      flame.position.set(x, 0.68, 2.75);
      root.add(bowl, flame);
      this.diyaFlames.push(flame);
    }

    // City people holding festival lanterns
    const crowd: CityPerson[] = [];
    for (let i = 0; i < 8; i++) {
      const p = makeSpectator(i % 2 === 0 ? 0xffb72b : 0xf97316, 0xf0be8e, true);
      p.group.position.set(-3.7 + i * 1.05, 0.0, -3.15);
      crowd.push(p);
      root.add(p.group);
    }
    this.spectators.set('diwali', crowd);

    // Pre-allocated Pool of 20 Drifting Firework Orbs
    for (let i = 0; i < 20; i++) {
      const og = new THREE.Group();
      const sphere = new THREE.Mesh(
        new THREE.SphereGeometry(0.34, 16, 12),
        new THREE.MeshStandardMaterial({ color: 0xffb72b, emissive: 0xff9800, emissiveIntensity: 0.9 }),
      );
      sphere.position.y = 0.48;
      sphere.name = 'orb';

      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(0.45, 0.045, 8, 22),
        new THREE.MeshBasicMaterial({ color: 0xffe885 }),
      );
      halo.rotation.x = Math.PI / 2;
      halo.position.y = 0.48;
      halo.name = 'halo';

      og.add(sphere, halo);
      og.visible = false;
      this.diwaliOrbPool.push(og);
      root.add(og);
    }

    // Pre-allocated Pool of 20 Expanding Golden Shockwave Rings
    for (let i = 0; i < 20; i++) {
      const wg = new THREE.Group();
      const discMat = new THREE.MeshBasicMaterial({
        color: 0xffb72b,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const disc = new THREE.Mesh(new THREE.CircleGeometry(1, 32), discMat);
      disc.rotation.x = -Math.PI / 2;

      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xffe885,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.0, 32), ringMat);
      ring.rotation.x = -Math.PI / 2;

      wg.position.y = 0.45;
      wg.add(disc, ring);
      wg.visible = false;
      this.diwaliWavePool.push({ group: wg, discMat, ringMat });
      root.add(wg);
    }
  }

  private buildSankrantiWorld(): void {
    const root = new THREE.Group();
    this.worldRoots.set('sankranti', root);
    this.scene.add(root);

    // Scenic Twilight City Rooftops well below the kite flight plane
    const roofColors = [0x3b4266, 0x5c425e, 0x3b5863, 0x4b3c52];
    for (let r = 0; r < 6; r++) {
      const row = new THREE.Group();
      row.position.set(0, -2.55, -9 + r * 3);
      for (let c = -3; c <= 3; c++) {
        const w = 1.45;
        const h = 0.55 + ((Math.abs(c) + r) % 3) * 0.22;
        const b = new THREE.Mesh(
          new THREE.BoxGeometry(w, h, 2.3),
          new THREE.MeshStandardMaterial({ color: roofColors[(Math.abs(c) + r) % 4], roughness: 0.9 }),
        );
        b.position.set(c * 1.75, h * 0.5, 0);
        row.add(b);
      }
      this.rooftopRows.push(row);
      root.add(row);
    }

    // Player Sky-Blue & Gold Kite with Slash Aura Halo
    this.playerKite = makeDiamondKite(0x2ec7f6, 0xffe484, 1.25);
    this.playerKite.position.set(0, 0.7, 2.1);
    this.kiteAura = new THREE.Mesh(
      new THREE.TorusGeometry(0.85, 0.08, 8, 24),
      new THREE.MeshBasicMaterial({ color: 0xffe885, transparent: true, opacity: 0 }),
    );
    this.kiteAura.rotation.x = Math.PI / 2;
    this.playerKite.add(this.kiteAura);
    root.add(this.playerKite);

    // Pool of 18 Distinct Sky Objects (Stars, Turbo Rings, Rival Kites, Flapping Crows)
    for (let i = 0; i < 18; i++) {
      const group = new THREE.Group();

      const star = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.42, 0),
        new THREE.MeshStandardMaterial({ color: 0xffe066, emissive: 0xf59e0b, emissiveIntensity: 1.0 }),
      );

      const powerRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.58, 0.09, 10, 24),
        new THREE.MeshStandardMaterial({ color: 0x00e5ff, emissive: 0x0ea5e9, emissiveIntensity: 0.95 }),
      );

      const rival = makeDiamondKite(0xf43f8e, 0xffffff, 1.0);

      const crow = new THREE.Group();
      const crowMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 });
      const body = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.58, 6), crowMat);
      body.rotation.x = Math.PI / 2;
      const wingL = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.06, 0.24), crowMat);
      wingL.position.set(-0.28, 0.04, 0);
      const wingR = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.06, 0.24), crowMat);
      wingR.position.set(0.28, 0.04, 0);
      crow.add(body, wingL, wingR);

      group.add(star, powerRing, rival, crow);
      group.visible = false;
      this.skyEntityPool.push({ group, star, powerRing, rival, crow, wingL, wingR });
      root.add(group);
    }
  }

  private buildOnamWorld(): void {
    const root = new THREE.Group();
    this.worldRoots.set('onam', root);
    this.scene.add(root);

    // Emerald river surface with 3 clearly marked Subway-Surfers-style lanes
    const river = new THREE.Mesh(
      new THREE.PlaneGeometry(6.8, 18),
      new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.35 }),
    );
    river.rotation.x = -Math.PI / 2;
    river.position.y = -0.05;
    root.add(river);

    // 2 luminous golden-aqua lane dividers separating Left (-1.8), Middle (0), Right (+1.8)
    for (const divX of [-0.9, 0.9]) {
      const divider = new THREE.Mesh(
        new THREE.PlaneGeometry(0.11, 18),
        new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.55 }),
      );
      divider.rotation.x = -Math.PI / 2;
      divider.position.set(divX, -0.015, 0);
      root.add(divider);
    }

    // Scrolling water crest stripes
    for (let i = 0; i < 8; i++) {
      const s = new THREE.Mesh(
        new THREE.PlaneGeometry(5.6, 0.14),
        new THREE.MeshBasicMaterial({ color: 0x5eead4, transparent: true, opacity: 0.3 }),
      );
      s.rotation.x = -Math.PI / 2;
      s.position.set(0, -0.02, -9 + i * 2.25);
      this.waterStripes.push(s);
      root.add(s);
    }

    // Lush Palm Riverbanks + Village Boat-Race Crowd
    const crowd: CityPerson[] = [];
    for (let row = 0; row < 6; row++) {
      const bg = new THREE.Group();
      bg.position.set(0, 0, -9 + row * 3);
      for (const side of [-1, 1]) {
        const bank = new THREE.Mesh(
          new THREE.BoxGeometry(2.6, 0.45, 3.1),
          new THREE.MeshStandardMaterial({ color: 0x2f855a, roughness: 0.9 }),
        );
        bank.position.set(side * 4.5, 0.15, 0);
        const trunk = new THREE.Mesh(
          new THREE.CylinderGeometry(0.08, 0.12, 1.35, 7),
          new THREE.MeshStandardMaterial({ color: 0x7c4a2d }),
        );
        trunk.position.set(side * 4.6, 0.9, 0.5);
        const crown = new THREE.Mesh(
          new THREE.IcosahedronGeometry(0.48, 1),
          new THREE.MeshStandardMaterial({ color: 0x38a169 }),
        );
        crown.position.set(side * 4.6, 1.6, 0.5);
        bg.add(bank, trunk, crown);

        const spec = makeSpectator(GULAL_COLORS[(row + (side > 0 ? 1 : 0)) % 4], 0xf0be8e, true);
        spec.group.position.set(side * 3.6, 0.38, -0.4);
        bg.add(spec.group);
        crowd.push(spec);
      }
      this.bankProps.push(bg);
      root.add(bg);
    }
    this.spectators.set('onam', crowd);

    this.playerBoat = makeSnakeBoat(0x8b4513, 0xffd56b, 6);
    this.playerBoat.group.position.set(0, 0.05, 2.0);
    root.add(this.playerBoat.group);

    const rivalHexes = [0xef4444, 0xf59e0b, 0x3b82f6];
    for (let i = 0; i < 3; i++) {
      const rb = makeSnakeBoat(rivalHexes[i], 0xfff3b0, 4);
      this.rivalBoats.push(rb);
      root.add(rb.group);
    }

    // River items pool (flowers, boosts, logs)
    for (let i = 0; i < 16; i++) {
      const ig = new THREE.Group();
      const base = new THREE.Mesh(
        new THREE.CircleGeometry(0.44, 16),
        new THREE.MeshBasicMaterial({ color: 0x132a27, transparent: true, opacity: 0.75 }),
      );
      base.rotation.x = -Math.PI / 2;
      base.position.y = 0.02;
      base.name = 'base';

      const icon = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.32, 0),
        new THREE.MeshStandardMaterial({ color: 0xf43f8e, emissive: 0xf43f8e, emissiveIntensity: 0.9 }),
      );
      icon.position.y = 0.35;
      icon.name = 'icon';

      ig.add(base, icon);
      ig.visible = false;
      this.riverItemPool.push(ig);
      root.add(ig);
    }
  }

  private burst(x: number, y: number, z: number, amount: number, hex: number): void {
    const col = new THREE.Color(hex);
    for (let i = 0; i < amount; i++) {
      const idx = this.pCursor++ % this.pCount;
      const ang = idx * 2.39996;
      const sp = 1.2 + (idx % 5) * 0.45;
      this.pPos.set([x, y, z], idx * 3);
      this.pVel.set([Math.cos(ang) * sp, 1.8 + (idx % 6) * 0.4, Math.sin(ang) * sp], idx * 3);
      this.pLife[idx] = 0.75;
      this.pColors.setXYZ(idx, col.r, col.g, col.b);
    }
    this.pColors.needsUpdate = true;
  }

  update(s: ArcadeSnapshot, dt: number): void {
    if (this.disposed) return;
    dt = Number.isFinite(dt) ? Math.max(0, Math.min(dt, 0.1)) : 0;
    const reduced = this.options.reducedMotion || s.save.reducedMotion;
    if (!reduced && s.phase !== 'paused') this.time += dt;
    const t = this.time;

    // Show only active game's 3D world when in trial/gameplay/paused/round_over; hide in login/lobby
    const showWorld = s.phase !== 'login' && s.phase !== 'lobby' && s.phase !== 'mp_summary';
    for (const [id, root] of this.worldRoots.entries()) {
      root.visible = showWorld && id === s.activeGame;
    }

    // Handle visual event particle bursts + juicy micro camera shake on special hits
    for (const ev of s.events) {
      if (reduced) break;
      if (ev.type === 'holi_hit') {
        this.burst(ev.x, ev.y, ev.z, ev.golden ? 54 : 28, ev.golden ? 0xffe885 : GULAL_COLORS[ev.combo % 4]);
        if (ev.golden) this.shakeTimer = 0.22;
      } else if (ev.type === 'holi_decoy' || ev.type === 'diwali_dud' || ev.type === 'hit_hazard') {
        this.burst(ev.x, 0.48, ev.z, 22, 0x64748b);
        this.shakeTimer = 0.2;
      } else if (ev.type === 'diwali_cascade') {
        const col = GULAL_COLORS[ev.colorIndex % 4];
        this.burst(ev.x, 0.52, ev.z, ev.mega ? 62 : ev.depth >= 2 ? 36 : 20, ev.mega ? 0xffe885 : col);
        if (ev.mega || ev.depth >= 3) this.shakeTimer = 0.2;
      } else if (ev.type === 'kite_star') {
        this.burst(ev.x, 0.7, 2.1, 26, ev.power ? 0x38bdf8 : 0xffdf6b);
        if (ev.power) this.shakeTimer = 0.18;
      } else if (ev.type === 'kite_slash') {
        this.burst(ev.x, 0.7, 2.1, 22, 0xffe885);
      } else if (ev.type === 'kite_cut') {
        this.burst(ev.x, 0.7, 2.1, 46, 0xf43f8e);
        this.shakeTimer = 0.24;
      } else if (ev.type === 'boat_pickup') {
        this.burst(ev.x, 0.25, 2.0, 22, ev.boost ? 0x38bdf8 : 0xf43f8e);
        if (ev.boost) this.shakeTimer = 0.16;
      } else if (ev.type === 'overtake') {
        this.burst(0, 0.9, 1.5, 42, 0xffd54f);
        this.shakeTimer = 0.2;
      }
    }

    // Advance particles
    for (let i = 0; i < this.pCount; i++) {
      this.pLife[i] -= dt;
      if (this.pLife[i] <= 0 || reduced) {
        this.pPos[i * 3 + 1] = -999;
      } else {
        this.pPos[i * 3] += this.pVel[i * 3] * dt;
        this.pPos[i * 3 + 1] += this.pVel[i * 3 + 1] * dt;
        this.pPos[i * 3 + 2] += this.pVel[i * 3 + 2] * dt;
        this.pVel[i * 3 + 1] -= 4.5 * dt;
      }
    }
    this.particles.geometry.attributes.position.needsUpdate = true;

    // Animate spectators
    const activeCrowd = this.spectators.get(s.activeGame) ?? [];
    for (const p of activeCrowd) {
      if (!reduced && (s.phase === 'playing' || s.phase === 'trial')) {
        const wave = Math.sin(t * 7 + p.phase);
        p.armL.rotation.z = 0.6 + wave * 0.5;
        p.armR.rotation.z = -0.6 - wave * 0.5;
      }
    }

    if (showWorld) {
      if (s.activeGame === 'holi' && s.holi) this.syncHoli(s.holi, t, reduced);
      else if (s.activeGame === 'diwali' && s.diwali) this.syncDiwali(s.diwali, t, reduced);
      else if (s.activeGame === 'sankranti' && s.sankranti) this.syncSankranti(s.sankranti, t, reduced);
      else if (s.activeGame === 'onam' && s.onam) this.syncOnam(s.onam, t, reduced);

      if (!reduced && this.shakeTimer > 0) {
        this.shakeTimer = Math.max(0, this.shakeTimer - dt);
        const amp = this.shakeTimer * 0.55;
        this.camera.position.x += Math.sin(t * 68) * amp;
        this.camera.position.y += Math.cos(t * 82) * amp * 0.6;
      }
    }

    this.renderer.render(this.scene, this.camera);
  }

  private syncHoli(w: NonNullable<ArcadeSnapshot['holi']>, t: number, reduced: boolean): void {
    this.camera.position.set(0, 7.2, 6.8);
    this.camera.lookAt(0, 0.25, 0);

    this.holiTargetPool.forEach((mesh, idx) => {
      const target = w.targets[idx];
      if (!target) {
        mesh.visible = false;
        return;
      }
      mesh.visible = true;
      mesh.position.set(target.x, 0, target.z);
      const ball = mesh.getObjectByName('ball') as THREE.Mesh;
      const ring = mesh.getObjectByName('ring') as THREE.Mesh;
      const mat = ball.material as THREE.MeshStandardMaterial;
      const colHex =
        target.kind === 'decoy'
          ? 0x334155
          : target.kind === 'golden'
            ? 0xffd54f
            : GULAL_COLORS[target.colorIndex];
      mat.color.setHex(colHex);
      mat.emissive.setHex(target.kind === 'decoy' ? 0x0f172a : colHex);
      mat.emissiveIntensity = target.kind === 'golden' ? 1.1 : target.kind === 'decoy' ? 0.25 : 0.6;
      ball.position.y = target.y;
      ring.position.y = target.y;
      (ring.material as THREE.MeshBasicMaterial).color.setHex(
        target.kind === 'decoy' ? 0xef4444 : 0xffe885,
      );
      if (!reduced) {
        ring.rotation.y = t * 3;
      }
    });

    this.holiProjPool.forEach((pm, idx) => {
      const proj = w.projectiles[idx];
      if (!proj) {
        pm.visible = false;
        return;
      }
      pm.visible = true;
      const p = proj.progress;
      const x = proj.startX + (proj.targetX - proj.startX) * p;
      const z = proj.startZ + (proj.targetZ - proj.startZ) * p;
      const y = 0.5 + Math.sin(p * Math.PI) * 1.9;
      pm.position.set(x, y, z);
      (pm.material as THREE.MeshStandardMaterial).color.setHex(GULAL_COLORS[proj.colorIndex]);
    });
  }

  private syncDiwali(w: NonNullable<ArcadeSnapshot['diwali']>, t: number, reduced: boolean): void {
    this.camera.position.set(0, 6.8, 6.9);
    this.camera.lookAt(0, 0.35, -0.35);

    this.diyaFlames.forEach((flame, idx) => {
      if (!reduced) {
        const pulse = w.terraceGlow + Math.sin(t * 11 + idx) * 0.18;
        flame.scale.set(1, Math.max(0.65, pulse), 1);
      }
    });

    this.diwaliOrbPool.forEach((og, idx) => {
      const orb = w.orbs[idx];
      if (!orb) {
        og.visible = false;
        return;
      }
      og.visible = true;
      og.position.set(orb.x, 0, orb.z);
      const sphere = og.getObjectByName('orb') as THREE.Mesh;
      const halo = og.getObjectByName('halo') as THREE.Mesh;
      const mat = sphere.material as THREE.MeshStandardMaterial;
      const haloMat = halo.material as THREE.MeshBasicMaterial;
      const col =
        orb.kind === 'dud'
          ? 0x334155
          : orb.kind === 'mega'
            ? 0xffea75
            : GULAL_COLORS[orb.colorIndex];
      mat.color.setHex(col);
      mat.emissive.setHex(orb.kind === 'dud' ? 0x0f172a : col);
      mat.emissiveIntensity = orb.kind === 'mega' ? 1.2 : orb.kind === 'dud' ? 0.15 : 0.85;
      haloMat.color.setHex(orb.kind === 'dud' ? 0xef4444 : 0xffe885);
      og.scale.setScalar(orb.kind === 'mega' ? 1.28 : 1);
      if (!reduced) {
        halo.rotation.y = t * 3.5 + idx;
      }
    });

    this.diwaliWavePool.forEach((entry, idx) => {
      const wave = w.waves[idx];
      if (!wave) {
        entry.group.visible = false;
        return;
      }
      entry.group.visible = true;
      entry.group.position.set(wave.x, 0.45, wave.z);
      entry.group.scale.setScalar(Math.max(0.1, wave.radius));
      const fade = Math.max(0, 1 - wave.age / wave.life);
      const col = wave.depth === 1 ? 0xffe885 : GULAL_COLORS[wave.colorIndex % 4];
      entry.discMat.color.setHex(col);
      entry.ringMat.color.setHex(0xffffff);
      entry.discMat.opacity = fade * 0.26;
      entry.ringMat.opacity = fade * 0.92;
    });
  }

  private syncSankranti(w: NonNullable<ArcadeSnapshot['sankranti']>, t: number, reduced: boolean): void {
    // Angled Chase Camera looking ahead over twilight rooftops into clean open sky
    this.camera.position.set(0, 4.7, 6.8);
    this.camera.lookAt(0, 0.55, -1.3);

    this.rooftopRows.forEach((row, idx) => {
      const z = ((w.distance * 0.28 + idx * 3) % 18) - 10;
      row.position.z = z;
    });

    this.playerKite.position.set(w.playerX, 0.7, 2.1);
    this.playerKite.rotation.z = w.playerTilt;
    this.playerKite.visible = w.invulnTimer <= 0 || Math.floor(t * 16) % 2 === 0;
    const auraActive = w.slashTimer > 0 || w.boostTimer > 0;
    (this.kiteAura.material as THREE.MeshBasicMaterial).opacity = auraActive ? 0.92 : 0;
    (this.kiteAura.material as THREE.MeshBasicMaterial).color.setHex(
      w.slashTimer > 0 ? 0xff3b9a : 0xffe885,
    );
    if (!reduced && auraActive) {
      this.kiteAura.scale.setScalar(1 + Math.sin(t * 18) * 0.12);
    }

    this.skyEntityPool.forEach((entry, idx) => {
      const e = w.entities[idx];
      if (!e) {
        entry.group.visible = false;
        return;
      }
      entry.group.visible = true;
      entry.group.position.set(e.x, 0.7, e.z);

      entry.star.visible = e.kind === 'star';
      entry.powerRing.visible = e.kind === 'power';
      entry.rival.visible = e.kind === 'rival';
      entry.crow.visible = e.kind === 'crow';

      if (e.kind === 'star' && !reduced) {
        entry.star.rotation.y = t * 4.5 + idx;
        entry.star.rotation.z = t * 2.2;
      } else if (e.kind === 'power' && !reduced) {
        entry.powerRing.rotation.z = t * 3;
      } else if (e.kind === 'rival') {
        entry.rival.rotation.y = Math.PI;
        entry.rival.rotation.z = Math.sin(t * 4 + idx) * 0.18;
      } else if (e.kind === 'crow' && !reduced) {
        const flap = Math.sin(t * 15 + idx) * 0.55;
        entry.wingL.rotation.z = flap;
        entry.wingR.rotation.z = -flap;
      }
    });
  }

  private syncOnam(w: NonNullable<ArcadeSnapshot['onam']>, t: number, reduced: boolean): void {
    this.camera.position.set(0, 6.9, 6.4);
    this.camera.lookAt(0, 0.1, -0.5);

    this.waterStripes.forEach((s, idx) => {
      s.position.z = ((w.distance * 0.48 + idx * 2.25) % 18) - 9;
    });
    this.bankProps.forEach((b, idx) => {
      b.position.z = ((w.distance * 0.48 + idx * 3) % 18) - 9;
    });

    this.playerBoat.group.position.set(w.playerX, 0.06, 2.0);
    this.playerBoat.group.rotation.z = (w.playerX - this.playerBoat.group.position.x) * 0.1;
    this.playerBoat.group.visible = w.stunTimer <= 0 || Math.floor(t * 16) % 2 === 0;
    if (!reduced) {
      this.playerBoat.oars.forEach((oar, i) => {
        oar.rotation.x = Math.sin(w.rowPhase + i) * 0.55;
      });
    }

    this.rivalBoats.forEach((rb, idx) => {
      const rival = w.rivals[idx];
      if (!rival) {
        rb.group.visible = false;
        return;
      }
      rb.group.visible = true;
      const relZ = 2.0 - (rival.progress - w.distance) * 0.32;
      rb.group.position.set(rival.x, 0.06, relZ);
      rb.group.visible = relZ > -11 && relZ < 6;
      if (!reduced) {
        rb.oars.forEach((oar, i) => {
          oar.rotation.x = Math.sin(t * 7 + idx + i) * 0.5;
        });
      }
    });

    this.riverItemPool.forEach((ig, idx) => {
      const item = w.items[idx];
      if (!item) {
        ig.visible = false;
        return;
      }
      ig.visible = true;
      ig.position.set(item.x, 0.04, item.z);
      const icon = ig.getObjectByName('icon') as THREE.Mesh;
      const mat = icon.material as THREE.MeshStandardMaterial;
      if (item.kind === 'flower') {
        mat.color.setHex(0xff1e8a);
        mat.emissive.setHex(0xff1e8a);
        icon.scale.setScalar(1);
      } else if (item.kind === 'boost') {
        mat.color.setHex(0x00d8ff);
        mat.emissive.setHex(0x00d8ff);
        icon.scale.set(1.25, 0.7, 1.25);
      } else {
        mat.color.setHex(0x78350f);
        mat.emissive.setHex(0x1c1917);
        icon.scale.set(1.3, 0.6, 0.9);
      }
      if (!reduced && item.kind !== 'log') {
        icon.rotation.y = t * 3 + idx;
      }
    });
  }

  pickGroundPoint(clientX: number, clientY: number): WorldPoint | null {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const out = new THREE.Vector3();
    const hit = this.raycaster.ray.intersectPlane(this.groundPlane, out);
    if (!hit) return null;
    return { x: out.x, z: out.z };
  }

  resize(width: number, height: number): void {
    if (this.disposed) return;
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  setQuality(options: ViewQualityOptions): void {
    this.options = options;
    this.renderer.shadowMap.enabled = !options.lowQuality;
    this.renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, options.lowQuality ? 1 : 1.5));
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    disposeThreeTree(this.scene);
    this.scene.clear();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
