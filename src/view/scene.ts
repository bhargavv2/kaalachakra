import * as THREE from 'three';
import type { CourtyardRenderer, ViewQualityOptions } from './types.ts';
import type { RoleId, SimulationSnapshot } from '../game/state.ts';
import { ActorMotion, CELLS, COLORS, FestivalEffects, GATES, ROLES, flatRing, frameDelta } from './effects.ts';

const SKIES = [0x332b42, 0x393040, 0x253b48, 0x263e39];

/** Owns every GPU resource attached to this courtyard, including shared materials. */
export function disposeTree(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>(), materials = new Set<THREE.Material>(), textures = new Set<THREE.Texture>();
  root.traverse(object => {
    const drawable = object as THREE.Mesh;
    if (drawable.geometry) geometries.add(drawable.geometry);
    if (drawable.material) for (const material of Array.isArray(drawable.material) ? drawable.material : [drawable.material]) materials.add(material);
  });
  for (const material of materials) {
    for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value);
    material.dispose();
  }
  geometries.forEach(g => g.dispose()); textures.forEach(t => t.dispose());
}

export class CourtyardScene implements CourtyardRenderer {
  readonly mode = 'webgl2' as const;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-6, 6, 6, -6, .1, 60);
  private readonly renderer: THREE.WebGLRenderer;
  private readonly effects = new FestivalEffects();
  private readonly motion = new ActorMotion();
  private readonly actors = new Map<RoleId, THREE.Group>();
  private readonly gateBars: THREE.Group[] = [];
  private readonly quadrants: THREE.Mesh<THREE.RingGeometry, THREE.MeshStandardMaterial>[] = [];
  private readonly ambient = new THREE.HemisphereLight(0xffdfb2, 0x43374e, 2.3);
  private readonly rim = new THREE.DirectionalLight(0xffb568, .9);
  private readonly sky = new THREE.Color(SKIES[0]);
  private readonly skyFrom = new THREE.Color();
  private readonly lightFrom = new THREE.Color();
  private readonly skyTarget = new THREE.Color();
  private readonly lightTarget = new THREE.Color();
  private paletteKey = '';
  private transition = 1;
  private time = 0;
  private disposed = false;
  private options: ViewQualityOptions;

  constructor(container: HTMLElement, options: ViewQualityOptions, canvas: HTMLCanvasElement, context: WebGL2RenderingContext) {
    this.options = options;
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas, context, antialias: !options.lowQuality, alpha: false, powerPreference: 'low-power' });
    } catch (error) { disposeTree(this.effects.root); throw error; }
    try {
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.25;
      this.camera.position.set(0, 9, 7); this.camera.up.set(0, 1, 0); this.camera.lookAt(0, 0, 0);
      this.scene.background = this.sky; this.scene.fog = new THREE.Fog(this.sky, 16, 32);
      this.rim.position.set(-3, 7, 3); this.scene.add(this.ambient, this.rim, this.effects.root);
      const sunlight = new THREE.DirectionalLight(0xffead0, 1.8); sunlight.position.set(4, 8, -4); this.scene.add(sunlight);
      this.build();
      canvas.style.cssText = 'display:block;width:100%;height:100%;';
      canvas.setAttribute('aria-label', 'KAALACHAKRA festival courtyard');
      this.setQuality(options); this.resize(container.clientWidth || 360, container.clientHeight || 800);
      container.appendChild(canvas);
    } catch (error) { this.dispose(); throw error; }
  }

  private build(): void {
    const stone = new THREE.MeshStandardMaterial({ color: 0xb19a7a, roughness: .94 });
    const trim = new THREE.MeshStandardMaterial({ color: 0xd4b98d, roughness: .8 });
    const mortar = new THREE.MeshStandardMaterial({ color: 0x72523e });
    const brass = new THREE.MeshStandardMaterial({ color: 0xc38c3d, metalness: .65, roughness: .38 });
    const terra = new THREE.MeshStandardMaterial({ color: 0xa95437 });
    const leaf = new THREE.MeshStandardMaterial({ color: 0x45664f, roughness: 1 });
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, material: THREE.Material, parent: THREE.Object3D = this.scene) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material); m.position.set(x, y, z); parent.add(m); return m;
    };
    box(8.7, .2, 8.7, 0, -.25, 0, mortar);
    for (const [x, z] of CELLS) {
      box(.99, .16, .99, x, -.06, z, mortar);
      const shape = new THREE.Shape(); const a = .455, b = .07;
      shape.moveTo(-a + b, -a); shape.lineTo(a - b, -a); shape.lineTo(a, -a + b); shape.lineTo(a, a - b);
      shape.lineTo(a - b, a); shape.lineTo(-a + b, a); shape.lineTo(-a, a - b); shape.lineTo(-a, -a + b); shape.closePath();
      const slab = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: .07, bevelEnabled: true, bevelSegments: 1, steps: 1, bevelSize: .025, bevelThickness: .025 }), stone);
      slab.rotation.x = -Math.PI / 2; slab.position.set(x, .035, z); this.scene.add(slab);
      const border = flatRing(.4, 0xd4b98d, .008); border.position.set(x, .14, z); this.scene.add(border);
    }
    const medallion = new THREE.Mesh(new THREE.CylinderGeometry(.42, .45, .065, 48), brass); medallion.position.y = .13; this.scene.add(medallion);
    for (let i = 0; i < 4; i++) {
      const q = new THREE.Mesh(new THREE.RingGeometry(.12, .4, 16, 1, i * Math.PI / 2 + .04, Math.PI / 2 - .08), new THREE.MeshStandardMaterial({ color: COLORS[i], emissive: COLORS[i], emissiveIntensity: 0, roughness: .5, side: THREE.DoubleSide }));
      q.rotation.x = -Math.PI / 2; q.position.y = .168; this.quadrants.push(q); this.scene.add(q);
    }
    for (const sign of [-1, 1]) {
      box(8.6, .36, .16, 0, -.02, sign * 4.15, stone);
      box(.16, .36, 8.6, sign * 4.15, -.02, 0, stone);
      for (let i = -4; i <= 4; i++) {
        box(.11, .45, .25, i, .02, sign * 4.15, trim);
        box(.25, .45, .11, sign * 4.15, .02, i, trim);
      }
      for (const x of [-3, 0, 3]) {
        box(2.2, .5, .65, x, .1, sign * 4.6, terra);
        for (const slope of [-1, 1]) {
          const roof = box(2.35, .06, .5, x, .5, sign * 4.6 + slope * .19, terra); roof.rotation.x = slope * .5;
          for (let tile = -5; tile <= 5; tile++) {
            const seam = box(.025, .025, .49, x + tile * .21, .54, sign * 4.6 + slope * .19, mortar); seam.rotation.x = slope * .5;
          }
        }
      }
    }
    for (const x of [-3.45, 3.45]) for (const z of [-3.45, 3.45]) {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(.32, .23, .42, 10), terra); pot.position.set(x, .06, z); this.scene.add(pot);
      box(.12, .85, .12, x, .5, z, mortar);
      for (let j = 0; j < 3; j++) {
        const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(.5, 1), leaf); crown.position.set(x + Math.sin(j * 2) * .22, 1 + j * .17, z + Math.cos(j * 2) * .2); this.scene.add(crown);
      }
      box(.22, .38, .22, x * .77, .2, z, brass);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(.09, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffd982 })); lamp.position.set(x * .77, .42, z); this.scene.add(lamp);
    }
    for (let i = 0; i <= 40; i++) {
      const x = -3.9 + i * .195;
      const flower = new THREE.Mesh(new THREE.IcosahedronGeometry(.075, 0), new THREE.MeshStandardMaterial({ color: i % 3 ? 0xf5a528 : 0xeb6d27 }));
      flower.position.set(x, .95 - .4 * Math.sin(i / 40 * Math.PI), -4.05); this.scene.add(flower);
    }
    const stations = [[-3, 0], [3, 0], [0, -3], [0, 3]];
    stations.forEach(([x, z], i) => {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(.37, .43, .14, i === 2 ? 6 : 24), i === 1 ? brass : trim);
      base.position.set(x, .15, z); this.scene.add(base);
      const ring = flatRing(.38, COLORS[i], .04); ring.position.set(x, .24, z); this.scene.add(ring);
      if (i < 2) {
        const bowl = new THREE.Mesh(new THREE.CylinderGeometry(.23, .12, .15, 16), i === 1 ? brass : terra); bowl.position.set(x, .29, z); this.scene.add(bowl);
        const fill = new THREE.Mesh(new THREE.IcosahedronGeometry(.14, 1), new THREE.MeshStandardMaterial({ color: COLORS[i], emissive: COLORS[i], emissiveIntensity: .7 })); fill.position.set(x, .4, z); fill.scale.y = i === 1 ? 1.8 : .4; this.scene.add(fill);
      }
      if (i === 2) { box(.065, 1.1, .065, -.28, .65, z, brass); box(.065, 1.1, .065, .28, .65, z, brass); }
      if (i === 3) for (let p = 0; p < 8; p++) {
        const petal = new THREE.Mesh(new THREE.SphereGeometry(.13, 8, 6), new THREE.MeshStandardMaterial({ color: p % 2 ? 0xffc857 : 0xec84a2 }));
        petal.position.set(Math.cos(p * Math.PI / 4) * .2, .26, z + Math.sin(p * Math.PI / 4) * .2); petal.scale.set(1, .3, 1.6); petal.rotation.y = -p * Math.PI / 4; this.scene.add(petal);
      }
    });
    GATES.forEach(([x, z], i) => {
      const gate = new THREE.Group(); gate.position.set(x, .15, z); gate.rotation.y = i === 0 ? Math.PI / 2 : 0; this.scene.add(gate);
      for (const side of [-1, 1]) box(.1, .6, .12, side * .45, .3, 0, brass, gate);
      const bars = new THREE.Group(); gate.add(bars); this.gateBars.push(bars);
      const material = new THREE.MeshStandardMaterial({ color: 0xdf9c51, emissive: 0x662d17, transparent: true, opacity: .85 });
      for (let j = -2; j <= 2; j++) box(.035, .43, .04, j * .15, .25, 0, material, bars);
      box(.88, .045, .06, 0, .48, 0, material, bars);
    });
    ROLES.forEach((role, i) => {
      const group = new THREE.Group(); this.actors.set(role, group); this.scene.add(group);
      const material = new THREE.MeshStandardMaterial({ color: COLORS[i], emissive: COLORS[i], emissiveIntensity: .16, transparent: true });
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(.115, .23, 4, 10), material); body.position.y = .47; group.add(body);
      const head = new THREE.Mesh(new THREE.SphereGeometry(.105, 12, 8), new THREE.MeshStandardMaterial({ color: 0xf0bd8b, transparent: true })); head.position.y = .76; group.add(head);
      const scarf = new THREE.Mesh(new THREE.PlaneGeometry(.16, .45, 2, 6), new THREE.MeshStandardMaterial({ color: 0xffe6b3, side: THREE.DoubleSide, transparent: true })); scarf.position.set(.1, .5, .1); scarf.rotation.z = -.35; scarf.name = 'scarf'; group.add(scarf);
      const shadow = new THREE.Mesh(new THREE.CircleGeometry(.2, 24), new THREE.MeshBasicMaterial({ color: 0x201b24, transparent: true, opacity: .24, depthWrite: false })); shadow.rotation.x = -Math.PI / 2; shadow.position.y = .18; shadow.scale.y = .65; group.add(shadow);
      const halo = flatRing(.24, COLORS[i]); halo.name = 'halo'; halo.position.y = .19; group.add(halo);
      const badgeCanvas = document.createElement('canvas'); badgeCanvas.width = 128; badgeCanvas.height = 64;
      const ctx = badgeCanvas.getContext('2d');
      if (ctx) { ctx.fillStyle = '#fff4d9'; ctx.font = 'bold 30px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(['✿', '☼', '◇', '❋'][i], 64, 34); ctx.font = '11px sans-serif'; ctx.fillText(role.toUpperCase(), 64, 53); }
      const badge = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(badgeCanvas), transparent: true, depthWrite: false })); badge.name = 'roleBadge'; badge.position.y = 1.03; badge.scale.set(.65, .325, 1); group.add(badge);
      const echoCanvas = document.createElement('canvas'); echoCanvas.width = 128; echoCanvas.height = 32;
      const echoContext = echoCanvas.getContext('2d');
      if (echoContext) { echoContext.fillStyle = '#fff4d9'; echoContext.font = 'bold 24px sans-serif'; echoContext.textAlign = 'center'; echoContext.fillText('ECHO', 64, 25); }
      const echo = new THREE.Sprite(new THREE.SpriteMaterial({ color: COLORS[i], map: new THREE.CanvasTexture(echoCanvas), transparent: true, opacity: .85 })); echo.name = 'echo'; echo.position.set(.2, 1.16, 0); echo.scale.set(.3, .15, 1); group.add(echo);
    });
  }

  update(s: SimulationSnapshot, dt: number): void {
    if (this.disposed) return;
    dt = frameDelta(dt); const reduced = this.options.reducedMotion || s.reducedMotion;
    if (!reduced && s.phase !== 'paused') this.time += dt;
    const key = s.phase === 'finale' ? 'finale' : s.sim.activeRole;
    if (key !== this.paletteKey) {
      this.paletteKey = key; this.transition = 0; this.skyFrom.copy(this.sky); this.lightFrom.copy(this.rim.color);
      this.skyTarget.set(key === 'finale' ? 0x41404e : SKIES[ROLES.indexOf(s.sim.activeRole)]);
      this.lightTarget.set(key === 'finale' ? 0xffe5bf : COLORS[ROLES.indexOf(s.sim.activeRole)]);
    }
    this.transition = Math.min(1, this.transition + dt / .35);
    const p = this.transition * this.transition * (3 - 2 * this.transition);
    this.sky.copy(this.skyFrom).lerp(this.skyTarget, p); this.rim.color.copy(this.lightFrom).lerp(this.lightTarget, p);
    this.ambient.color.copy(this.rim.color).lerp(new THREE.Color(0xfff0d5), .75);
    (this.scene.fog as THREE.Fog).color.copy(this.sky);
    this.effects.update(s, dt, reduced, this.options.lowQuality);
    const litCount = s.progress.completedChapters.includes(3) ? 4 : s.progress.completedChapters.length;
    this.quadrants.forEach((q, i) => { q.material.emissiveIntensity = s.phase === 'finale' ? 1.3 : i < litCount ? .9 : .02; });
    const open = [s.sim.eastGateOpen, s.sim.northGateOpen, s.sim.southGateOpen];
    this.gateBars.forEach((bars, i) => {
      bars.scale.y = open[i] ? .08 : 1;
      const material = (bars.children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial;
      material.color.set(open[i] ? 0x8ae3bb : 0xdf9c51).lerp(new THREE.Color(0xff5534), this.effects.pulses[i]);
      material.emissiveIntensity = .2 + this.effects.pulses[i] * 2;
    });
    this.actors.forEach(group => { group.visible = false; });
    for (const actor of s.sim.actorList) {
      const group = this.actors.get(actor.role)!; group.visible = true;
      const [x, z] = this.motion.position(actor, s); group.position.set(x, 0, z);
      group.children.forEach(child => {
        const m = (child as THREE.Mesh).material;
        if (m instanceof THREE.MeshStandardMaterial) { m.opacity = actor.isEcho ? .48 : actor.isActive ? 1 : .3; m.depthWrite = !actor.isEcho; }
      });
      group.getObjectByName('halo')!.visible = actor.isEcho || actor.isActive;
      group.getObjectByName('echo')!.visible = actor.isEcho;
      group.getObjectByName('roleBadge')!.visible = actor.isEcho || actor.isActive;
      group.getObjectByName('scarf')!.rotation.x = Math.sin(this.time * 4 + ROLES.indexOf(actor.role)) * .22;
    }
    this.renderer.render(this.scene, this.camera);
  }

  resize(width: number, height: number): void {
    if (this.disposed) return;
    width = Math.max(1, width); height = Math.max(1, height);
    const aspect = width / height;
    // Reserve 24% above and below the projected courtyard for interface overlays.
    const halfHeight = Math.max(6.7, 5.5 / aspect);
    this.camera.left = -halfHeight * aspect; this.camera.right = halfHeight * aspect;
    this.camera.top = halfHeight; this.camera.bottom = -halfHeight; this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }
  setQuality(options: ViewQualityOptions): void {
    this.options = options;
    this.renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, options.lowQuality ? 1 : 1.5));
  }
  dispose(): void {
    if (this.disposed) return; this.disposed = true;
    disposeTree(this.scene); this.scene.clear(); this.renderer.dispose(); this.renderer.forceContextLoss(); this.renderer.domElement.remove();
  }
}
