import * as THREE from 'three';
import type { CourtyardRenderer, ViewQualityOptions } from './types.ts';
import type { RoleId, SimulationSnapshot } from '../game/state.ts';
import {
  ActorMotion,
  CELLS,
  COLORS,
  FestivalEffects,
  GATES,
  GULAL_PALETTE,
  ROLES,
  flatRing,
  frameDelta,
} from './effects.ts';

const SKIES = [0x4c1d57, 0x2a1b4e, 0x1c5d88, 0x17594a];
const GROUNDS = [0x6e3562, 0x4b2a58, 0x264c6b, 0x1e4d41];

/** Owns every GPU resource attached to this courtyard, including shared materials. */
export function disposeTree(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  root.traverse((object) => {
    const drawable = object as THREE.Mesh;
    if (drawable.geometry) geometries.add(drawable.geometry);
    if (drawable.material) {
      for (const material of Array.isArray(drawable.material) ? drawable.material : [drawable.material]) {
        materials.add(material);
      }
    }
  });
  for (const material of materials) {
    for (const value of Object.values(material)) {
      if (value instanceof THREE.Texture) textures.add(value);
    }
    material.dispose();
  }
  geometries.forEach((g) => g.dispose());
  textures.forEach((t) => t.dispose());
}

export class CourtyardScene implements CourtyardRenderer {
  readonly mode = 'webgl2' as const;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-6, 6, 6, -6, 0.1, 60);
  private readonly renderer: THREE.WebGLRenderer;
  private readonly effects = new FestivalEffects();
  private readonly motion = new ActorMotion();
  private readonly actors = new Map<RoleId, THREE.Group>();
  private readonly gateBars: THREE.Group[] = [];
  private readonly quadrants: THREE.Mesh<THREE.RingGeometry, THREE.MeshStandardMaterial>[] = [];
  private readonly flames: THREE.Mesh[] = [];
  private readonly firkis: THREE.Group[] = [];
  private readonly ambient = new THREE.HemisphereLight(0xfff1d6, 0x6e3562, 1.9);
  private readonly sun = new THREE.DirectionalLight(0xffe8c8, 1.85);
  private readonly rim = new THREE.DirectionalLight(0xff5ca8, 0.85);
  private readonly sky = new THREE.Color(SKIES[0]);
  private readonly skyFrom = new THREE.Color();
  private readonly lightFrom = new THREE.Color();
  private readonly groundFrom = new THREE.Color();
  private readonly skyTarget = new THREE.Color();
  private readonly lightTarget = new THREE.Color();
  private readonly groundTarget = new THREE.Color();
  private paletteKey = '';
  private transition = 1;
  private time = 0;
  private disposed = false;
  private options: ViewQualityOptions;

  constructor(
    container: HTMLElement,
    options: ViewQualityOptions,
    canvas: HTMLCanvasElement,
    context: WebGL2RenderingContext,
  ) {
    this.options = options;
    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas,
        context,
        antialias: !options.lowQuality,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch (error) {
      disposeTree(this.effects.root);
      throw error;
    }
    try {
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.22;
      this.renderer.shadowMap.enabled = !options.lowQuality;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      this.camera.position.set(0, 9, 7);
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(0, 0, 0);

      this.scene.background = this.sky;
      this.scene.fog = new THREE.Fog(this.sky, 17, 34);

      this.sun.position.set(5, 10, 4);
      this.sun.castShadow = !options.lowQuality;
      this.sun.shadow.mapSize.set(1024, 1024);
      this.sun.shadow.camera.left = -5.5;
      this.sun.shadow.camera.right = 5.5;
      this.sun.shadow.camera.top = 5.5;
      this.sun.shadow.camera.bottom = -5.5;
      this.sun.shadow.camera.near = 1;
      this.sun.shadow.camera.far = 24;
      this.sun.shadow.bias = -0.0008;

      this.rim.position.set(-4, 7, -3);
      this.scene.add(this.ambient, this.sun, this.rim, this.effects.root);

      this.build();
      canvas.style.cssText = 'display:block;width:100%;height:100%;';
      canvas.setAttribute('aria-label', 'KAALACHAKRA festival courtyard');
      this.setQuality(options);
      this.resize(container.clientWidth || 360, container.clientHeight || 800);
      container.appendChild(canvas);
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  private build(): void {
    const stone = new THREE.MeshStandardMaterial({ color: 0xf4e3c5, roughness: 0.86 });
    const trim = new THREE.MeshStandardMaterial({ color: 0xe6b865, roughness: 0.55 });
    const sandstone = new THREE.MeshStandardMaterial({ color: 0xd99b66, roughness: 0.9 });
    const mortar = new THREE.MeshStandardMaterial({ color: 0x875340, roughness: 0.92 });
    const brass = new THREE.MeshStandardMaterial({ color: 0xdfa23d, metalness: 0.55, roughness: 0.28 });
    const terra = new THREE.MeshStandardMaterial({ color: 0xc95f3c, roughness: 0.82 });
    const tealTrim = new THREE.MeshStandardMaterial({ color: 0x26b6d8, roughness: 0.5 });
    const lawn = new THREE.MeshStandardMaterial({ color: 0x2ba870, roughness: 0.88 });
    const leafA = new THREE.MeshStandardMaterial({ color: 0x2f9e62, roughness: 0.85 });
    const leafB = new THREE.MeshStandardMaterial({ color: 0x4cc47c, roughness: 0.8 });

    const box = (
      w: number,
      h: number,
      d: number,
      x: number,
      y: number,
      z: number,
      material: THREE.Material,
      parent: THREE.Object3D = this.scene,
      shadow = true,
    ) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
      m.position.set(x, y, z);
      m.castShadow = shadow;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    };

    // Warm sunlit terracotta courtyard floor
    box(8.8, 0.26, 8.8, 0, -0.22, 0, sandstone, this.scene, false);

    // Four vibrant seasonal corner gardens inside the courtyard quadrants
    // NW: Holi colorful rangoli & gulal pots
    const nwPad = box(2.4, 0.05, 2.4, -2.15, -0.07, -2.15, stone, this.scene, false);
    nwPad.receiveShadow = true;
    for (let i = 0; i < 4; i++) {
      const rangoli = new THREE.Mesh(
        new THREE.RingGeometry(0.18 + i * 0.16, 0.3 + i * 0.16, 18),
        new THREE.MeshStandardMaterial({
          color: GULAL_PALETTE[i],
          emissive: GULAL_PALETTE[i],
          emissiveIntensity: 0.18,
          roughness: 0.65,
        }),
      );
      rangoli.rotation.x = -Math.PI / 2;
      rangoli.position.set(-2.15, -0.035, -2.15);
      rangoli.receiveShadow = true;
      this.scene.add(rangoli);
    }
    for (const [idx, [px, pz]] of [
      [-1.4, -2.9],
      [-2.9, -1.4],
      [-1.55, -1.55],
    ].entries()) {
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.13, 0.18, 12), terra);
      bowl.position.set(px, 0.03, pz);
      bowl.castShadow = true;
      const heap = new THREE.Mesh(
        new THREE.SphereGeometry(0.17, 10, 8),
        new THREE.MeshStandardMaterial({ color: GULAL_PALETTE[idx], emissive: GULAL_PALETTE[idx], emissiveIntensity: 0.25 }),
      );
      heap.scale.y = 0.65;
      heap.position.set(px, 0.12, pz);
      this.scene.add(bowl, heap);
    }

    // NE: Diwali glowing diya terrace
    box(2.4, 0.05, 2.4, 2.15, -0.07, -2.15, mortar, this.scene, false);
    for (const [dx, dz] of [
      [1.45, -2.8],
      [2.8, -1.45],
      [2.25, -2.25],
      [1.6, -1.6],
    ]) {
      const diya = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.09, 0.09, 12), brass);
      diya.position.set(dx, 0.0, dz);
      diya.castShadow = true;
      const flame = new THREE.Mesh(
        new THREE.ConeGeometry(0.06, 0.16, 8),
        new THREE.MeshBasicMaterial({ color: 0xffe47a }),
      );
      flame.position.set(dx, 0.12, dz);
      this.flames.push(flame);
      this.scene.add(diya, flame);
    }

    // SE: Onam emerald garden & lotus blooms
    box(2.4, 0.06, 2.4, 2.15, -0.065, 2.15, lawn, this.scene, false);
    for (const [lx, lz, color] of [
      [1.55, 1.55, 0xf43f8e],
      [2.7, 1.75, 0xfbbf24],
      [1.8, 2.7, 0xff80b5],
    ] as const) {
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.03, 14), leafB);
      pad.position.set(lx, -0.02, lz);
      const lotus = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.12, 0),
        new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.2 }),
      );
      lotus.position.set(lx, 0.06, lz);
      this.scene.add(pad, lotus);
    }

    // SW: Sankranti bright terrace & colorful pinwheel / spool stands
    box(2.4, 0.05, 2.4, -2.15, -0.07, 2.15, stone, this.scene, false);
    for (const [idx, [sx, sz]] of [
      [-1.55, 1.65],
      [-2.7, 1.65],
      [-1.65, 2.7],
    ].entries()) {
      const spool = new THREE.Mesh(
        new THREE.CylinderGeometry(0.15, 0.15, 0.28, 12),
        new THREE.MeshStandardMaterial({ color: GULAL_PALETTE[(idx + 1) % 4], roughness: 0.5 }),
      );
      spool.position.set(sx, 0.1, sz);
      spool.castShadow = true;
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.04, 12), brass);
      cap.position.set(sx, 0.25, sz);
      this.scene.add(spool, cap);
    }

    // 13-Cell Carved Stone Cross
    for (const [x, z] of CELLS) {
      box(0.99, 0.18, 0.99, x, -0.05, z, mortar);
      const shape = new THREE.Shape();
      const a = 0.46;
      const b = 0.075;
      shape.moveTo(-a + b, -a);
      shape.lineTo(a - b, -a);
      shape.lineTo(a, -a + b);
      shape.lineTo(a, a - b);
      shape.lineTo(a - b, a);
      shape.lineTo(-a + b, a);
      shape.lineTo(-a, a - b);
      shape.lineTo(-a, -a + b);
      shape.closePath();
      const slab = new THREE.Mesh(
        new THREE.ExtrudeGeometry(shape, {
          depth: 0.075,
          bevelEnabled: true,
          bevelSegments: 1,
          steps: 1,
          bevelSize: 0.025,
          bevelThickness: 0.025,
        }),
        stone,
      );
      slab.rotation.x = -Math.PI / 2;
      slab.position.set(x, 0.04, z);
      slab.receiveShadow = true;
      slab.castShadow = true;
      this.scene.add(slab);

      const border = flatRing(0.41, 0xe2b15b, 0.014);
      border.position.set(x, 0.145, z);
      this.scene.add(border);
    }

    // Central Mandala Medallion
    const medallion = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.48, 0.07, 48), brass);
    medallion.position.y = 0.135;
    medallion.receiveShadow = true;
    this.scene.add(medallion);
    for (let i = 0; i < 4; i++) {
      const q = new THREE.Mesh(
        new THREE.RingGeometry(0.11, 0.41, 18, 1, (i * Math.PI) / 2 + 0.05, Math.PI / 2 - 0.1),
        new THREE.MeshStandardMaterial({
          color: COLORS[i],
          emissive: COLORS[i],
          emissiveIntensity: 0.12,
          roughness: 0.35,
          side: THREE.DoubleSide,
        }),
      );
      q.rotation.x = -Math.PI / 2;
      q.position.y = 0.175;
      this.quadrants.push(q);
      this.scene.add(q);
    }

    // Perimeter Sandstone Walls, Colorful Pavilions & Marigold Garlands
    for (const sign of [-1, 1]) {
      box(8.8, 0.42, 0.2, 0, 0.02, sign * 4.2, stone);
      box(0.2, 0.42, 8.8, sign * 4.2, 0.02, 0, stone);
      for (let i = -4; i <= 4; i++) {
        box(0.13, 0.54, 0.28, i, 0.08, sign * 4.2, trim);
        box(0.28, 0.54, 0.13, sign * 4.2, 0.08, i, trim);
      }
      for (const [idx, x] of [-3, 0, 3].entries()) {
        box(2.25, 0.58, 0.68, x, 0.16, sign * 4.66, idx === 1 ? tealTrim : terra);
        for (const slope of [-1, 1]) {
          const roof = box(2.4, 0.07, 0.52, x, 0.58, sign * 4.66 + slope * 0.2, terra);
          roof.rotation.x = slope * 0.5;
        }
      }
    }

    // Lush Corner Courtyard Trees with Blossoms + Brass Corner Lanterns
    for (const [tx, tz] of [
      [-3.55, -3.55],
      [3.55, -3.55],
      [-3.55, 3.55],
      [3.55, 3.55],
    ]) {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.25, 0.44, 12), terra);
      pot.position.set(tx, 0.1, tz);
      pot.castShadow = true;
      this.scene.add(pot);
      box(0.13, 0.9, 0.13, tx, 0.55, tz, mortar);
      for (let j = 0; j < 4; j++) {
        const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(0.46, 1), j % 2 ? leafA : leafB);
        crown.position.set(tx + Math.sin(j * 1.8) * 0.24, 1.05 + j * 0.14, tz + Math.cos(j * 1.8) * 0.22);
        crown.castShadow = true;
        this.scene.add(crown);
      }
      const blossom = new THREE.Mesh(
        new THREE.SphereGeometry(0.1, 8, 6),
        new THREE.MeshBasicMaterial({ color: tx < 0 ? 0xf472b6 : 0xfbbf24 }),
      );
      blossom.position.set(tx + 0.18, 1.48, tz - 0.12);
      this.scene.add(blossom);

      // Corner brass lanterns with warm flames
      const lx = tx * 0.74;
      box(0.24, 0.42, 0.24, lx, 0.22, tz, brass);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffe680 }));
      lamp.position.set(lx, 0.48, tz);
      this.flames.push(lamp);
      this.scene.add(lamp);
    }

    // Marigold & Saffron Garlands along North and South walls
    for (const wallZ of [-4.08, 4.08]) {
      for (let i = 0; i <= 40; i++) {
        const x = -3.9 + i * 0.195;
        const flower = new THREE.Mesh(
          new THREE.IcosahedronGeometry(0.085, 0),
          new THREE.MeshStandardMaterial({
            color: i % 3 === 0 ? 0xf43f8e : i % 2 === 0 ? 0xffb72b : 0xf97316,
            emissive: 0xff8c00,
            emissiveIntensity: 0.15,
          }),
        );
        flower.position.set(x, 0.96 - 0.36 * Math.sin((i / 40) * Math.PI), wallZ);
        this.scene.add(flower);
      }
    }

    // Four Iconic Festival Station Plinths
    const stations = [
      [-3, 0],
      [3, 0],
      [0, -3],
      [0, 3],
    ];
    stations.forEach(([x, z], i) => {
      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(0.4, 0.46, 0.16, i === 2 ? 6 : 24),
        i === 1 ? brass : stone,
      );
      base.position.set(x, 0.16, z);
      base.receiveShadow = true;
      base.castShadow = true;
      this.scene.add(base);

      const ring = flatRing(0.42, COLORS[i], 0.048);
      ring.position.set(x, 0.255, z);
      this.scene.add(ring);

      if (i === 0) {
        // Holi: Vibrant gulal powder bowl + tricolor powder mounds + dual brass pichkari cannons
        const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.15, 0.16, 16), terra);
        bowl.position.set(x, 0.3, z);
        const mound = new THREE.Mesh(
          new THREE.SphereGeometry(0.18, 12, 8),
          new THREE.MeshStandardMaterial({ color: COLORS[0], emissive: COLORS[0], emissiveIntensity: 0.45 }),
        );
        mound.position.set(x, 0.39, z);
        mound.scale.y = 0.5;
        this.scene.add(bowl, mound);
        for (const sz of [-0.55, 0.55]) {
          const cannon = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.08, 0.52, 10), brass);
          cannon.position.set(x - 0.55, 0.4, sz);
          cannon.rotation.z = -0.55;
          cannon.castShadow = true;
          const tip = new THREE.Mesh(
            new THREE.SphereGeometry(0.075, 8, 6),
            new THREE.MeshBasicMaterial({ color: sz < 0 ? 0xf43f8e : 0x22d3ee }),
          );
          tip.position.set(x - 0.38, 0.62, sz);
          this.scene.add(cannon, tip);
        }
      } else if (i === 1) {
        // Diwali: Tiered glowing brass diya lamp + flanking Deepstambha lamp towers
        const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.14, 0.18, 16), brass);
        bowl.position.set(x, 0.31, z);
        const flame = new THREE.Mesh(
          new THREE.ConeGeometry(0.11, 0.28, 10),
          new THREE.MeshBasicMaterial({ color: 0xffe885 }),
        );
        flame.position.set(x, 0.5, z);
        this.flames.push(flame);
        this.scene.add(bowl, flame);
        for (const sz of [-0.62, 0.62]) {
          box(0.16, 0.85, 0.16, x + 0.58, 0.45, sz, brass);
          for (const tierY of [0.55, 0.92]) {
            const tierBowl = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.08, 0.06, 12), brass);
            tierBowl.position.set(x + 0.58, tierY, sz);
            const tierFlame = new THREE.Mesh(
              new THREE.ConeGeometry(0.055, 0.14, 8),
              new THREE.MeshBasicMaterial({ color: 0xffe885 }),
            );
            tierFlame.position.set(x + 0.58, tierY + 0.1, sz);
            this.flames.push(tierFlame);
            this.scene.add(tierBowl, tierFlame);
          }
        }
      } else if (i === 2) {
        // Sankranti: Brass kite-post arches + spinning colorful Firki kite-spool towers
        box(0.075, 1.18, 0.075, -0.3, 0.68, z, brass);
        box(0.075, 1.18, 0.075, 0.3, 0.68, z, brass);
        box(0.68, 0.06, 0.06, 0, 1.24, z, tealTrim);
        for (const [idx, sx] of [-0.68, 0.68].entries()) {
          box(0.1, 0.62, 0.1, sx, 0.32, z - 0.35, brass);
          const firki = new THREE.Group();
          firki.position.set(sx, 0.72, z - 0.35);
          const drum = new THREE.Mesh(
            new THREE.CylinderGeometry(0.14, 0.14, 0.24, 12),
            new THREE.MeshStandardMaterial({ color: idx === 0 ? 0x2ec7f6 : 0xf43f8e, roughness: 0.45 }),
          );
          const flangeTop = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.035, 12), brass);
          flangeTop.position.y = 0.13;
          const flangeBot = flangeTop.clone();
          flangeBot.position.y = -0.13;
          firki.add(drum, flangeTop, flangeBot);
          this.firkis.push(firki);
          this.scene.add(firki);
        }
      } else {
        // Onam: Multi-ring Pookalam floral carpet + golden floral torana pillars
        for (let p = 0; p < 10; p++) {
          const petal = new THREE.Mesh(
            new THREE.SphereGeometry(0.13, 8, 6),
            new THREE.MeshStandardMaterial({
              color: p % 3 === 0 ? 0xfbbf24 : p % 2 === 0 ? 0xf43f8e : 0x34d399,
              emissive: 0xf59e0b,
              emissiveIntensity: 0.15,
            }),
          );
          petal.position.set(Math.cos((p * Math.PI) / 5) * 0.24, 0.26, z + Math.sin((p * Math.PI) / 5) * 0.24);
          petal.scale.set(1, 0.3, 1.6);
          petal.rotation.y = -(p * Math.PI) / 5;
          this.scene.add(petal);
        }
        for (const sx of [-0.62, 0.62]) {
          box(0.12, 0.8, 0.12, sx, 0.42, z + 0.55, brass);
          const crown = new THREE.Mesh(
            new THREE.SphereGeometry(0.14, 10, 8),
            new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xf59e0b, emissiveIntensity: 0.25 }),
          );
          crown.position.set(sx, 0.88, z + 0.55);
          this.scene.add(crown);
        }
      }
    });

    // Three Courtyard Crossing Gates
    GATES.forEach(([x, z], i) => {
      const gate = new THREE.Group();
      gate.position.set(x, 0.15, z);
      gate.rotation.y = i === 0 ? Math.PI / 2 : 0;
      this.scene.add(gate);
      for (const side of [-1, 1]) {
        box(0.12, 0.68, 0.14, side * 0.45, 0.34, 0, brass, gate);
        const finial = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), tealTrim);
        finial.position.set(side * 0.45, 0.72, 0);
        gate.add(finial);
      }
      const bars = new THREE.Group();
      gate.add(bars);
      this.gateBars.push(bars);
      const material = new THREE.MeshStandardMaterial({
        color: 0xf4a261,
        emissive: 0x7c2d12,
        transparent: true,
        opacity: 0.88,
      });
      for (let j = -2; j <= 2; j++) box(0.04, 0.46, 0.045, j * 0.15, 0.26, 0, material, bars);
      box(0.9, 0.055, 0.065, 0, 0.5, 0, material, bars);
    });

    // Expressive Festival Dancers & Role Accessories
    ROLES.forEach((role, i) => {
      const group = new THREE.Group();
      this.actors.set(role, group);
      this.scene.add(group);

      const tunicMat = new THREE.MeshStandardMaterial({
        color: COLORS[i],
        emissive: COLORS[i],
        emissiveIntensity: 0.22,
        roughness: 0.45,
        transparent: true,
      });
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.28, 6, 12), tunicMat);
      body.position.y = 0.52;
      body.castShadow = true;
      group.add(body);

      const head = new THREE.Mesh(
        new THREE.SphereGeometry(0.125, 14, 10),
        new THREE.MeshStandardMaterial({ color: 0xf3c393, roughness: 0.65, transparent: true }),
      );
      head.position.y = 0.84;
      head.castShadow = true;
      group.add(head);

      // Festive crown / turban accent
      const crown = new THREE.Mesh(
        new THREE.TorusGeometry(0.11, 0.032, 6, 16),
        new THREE.MeshStandardMaterial({ color: i === 3 ? 0xfbbf24 : COLORS[(i + 1) % 4], transparent: true }),
      );
      crown.rotation.x = Math.PI / 2;
      crown.position.y = 0.92;
      group.add(crown);

      const scarf = new THREE.Mesh(
        new THREE.PlaneGeometry(0.2, 0.5, 2, 6),
        new THREE.MeshStandardMaterial({
          color: i === 0 ? 0xfbbf24 : i === 1 ? 0xfff3b0 : i === 2 ? 0xf43f8e : 0xfef3c7,
          side: THREE.DoubleSide,
          transparent: true,
        }),
      );
      scarf.position.set(0.14, 0.56, 0.1);
      scarf.rotation.z = -0.35;
      scarf.name = 'scarf';
      group.add(scarf);

      if (role === 'onam') {
        // Stylized golden-prowed Vallam boat silhouette for Onam
        const boat = new THREE.Mesh(
          new THREE.BoxGeometry(0.36, 0.12, 0.72),
          new THREE.MeshStandardMaterial({ color: 0xd99b38, roughness: 0.35, transparent: true }),
        );
        boat.position.y = 0.25;
        boat.name = 'boat';
        boat.castShadow = true;
        group.add(boat);
      }

      const shadow = new THREE.Mesh(
        new THREE.CircleGeometry(0.24, 24),
        new THREE.MeshBasicMaterial({ color: 0x1a1324, transparent: true, opacity: 0.26, depthWrite: false }),
      );
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.y = 0.185;
      shadow.scale.y = 0.65;
      group.add(shadow);

      const halo = flatRing(0.29, COLORS[i], 0.036);
      halo.name = 'halo';
      halo.position.y = 0.195;
      group.add(halo);

      const badgeCanvas = document.createElement('canvas');
      badgeCanvas.width = 160;
      badgeCanvas.height = 72;
      const ctx = badgeCanvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = 'rgba(22, 16, 32, 0.72)';
        ctx.beginPath();
        ctx.roundRect(14, 8, 132, 56, 16);
        ctx.fill();
        ctx.fillStyle = '#fff6dc';
        ctx.font = 'bold 28px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(['✿', '☼', '◇', '❋'][i], 80, 36);
        ctx.font = 'bold 13px sans-serif';
        ctx.fillText(role.toUpperCase(), 80, 55);
      }
      const badge = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(badgeCanvas), transparent: true, depthWrite: false }),
      );
      badge.name = 'roleBadge';
      badge.position.y = 1.18;
      badge.scale.set(0.75, 0.34, 1);
      group.add(badge);

      const echoCanvas = document.createElement('canvas');
      echoCanvas.width = 128;
      echoCanvas.height = 36;
      const echoContext = echoCanvas.getContext('2d');
      if (echoContext) {
        echoContext.fillStyle = '#fff6dc';
        echoContext.font = 'bold 22px sans-serif';
        echoContext.textAlign = 'center';
        echoContext.fillText('ECHO', 64, 26);
      }
      const echo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          color: COLORS[i],
          map: new THREE.CanvasTexture(echoCanvas),
          transparent: true,
          opacity: 0.92,
        }),
      );
      echo.name = 'echo';
      echo.position.set(0.24, 1.38, 0);
      echo.scale.set(0.34, 0.16, 1);
      group.add(echo);
    });
  }

  update(s: SimulationSnapshot, dt: number): void {
    if (this.disposed) return;
    dt = frameDelta(dt);
    const reduced = this.options.reducedMotion || s.reducedMotion;
    if (!reduced && s.phase !== 'paused') this.time += dt;

    const key = s.phase === 'finale' ? 'finale' : s.sim.activeRole;
    if (key !== this.paletteKey) {
      this.paletteKey = key;
      this.transition = 0;
      this.skyFrom.copy(this.sky);
      this.lightFrom.copy(this.rim.color);
      this.groundFrom.copy(this.ambient.groundColor);
      const roleIdx = ROLES.indexOf(s.sim.activeRole);
      this.skyTarget.set(key === 'finale' ? 0x3a2459 : SKIES[roleIdx]);
      this.lightTarget.set(key === 'finale' ? 0xffe4a8 : COLORS[roleIdx]);
      this.groundTarget.set(key === 'finale' ? 0x5c3673 : GROUNDS[roleIdx]);
    }

    this.transition = Math.min(1, this.transition + dt / 0.35);
    const p = this.transition * this.transition * (3 - 2 * this.transition);
    this.sky.copy(this.skyFrom).lerp(this.skyTarget, p);
    this.rim.color.copy(this.lightFrom).lerp(this.lightTarget, p);
    this.ambient.groundColor.copy(this.groundFrom).lerp(this.groundTarget, p);
    this.ambient.color.copy(this.rim.color).lerp(new THREE.Color(0xfff4d8), 0.72);
    (this.scene.fog as THREE.Fog).color.copy(this.sky);

    if (!reduced) {
      this.flames.forEach((flame, i) => {
        const pulse = 1 + Math.sin(this.time * 7 + i * 1.7) * 0.14;
        flame.scale.set(pulse, 1 + Math.cos(this.time * 9 + i) * 0.18, pulse);
      });
      this.firkis.forEach((firki, i) => {
        firki.rotation.y = this.time * (i === 0 ? 2.2 : -2.2);
      });
    }

    this.effects.update(s, dt, reduced, this.options.lowQuality);
    const litCount = s.progress.completedChapters.includes(3) ? 4 : s.progress.completedChapters.length;
    this.quadrants.forEach((q, i) => {
      q.material.emissiveIntensity = s.phase === 'finale' ? 1.35 : i < litCount ? 0.95 : 0.12;
    });

    const open = [s.sim.eastGateOpen, s.sim.northGateOpen, s.sim.southGateOpen];
    this.gateBars.forEach((bars, i) => {
      bars.scale.y = open[i] ? 0.08 : 1;
      const material = (bars.children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial;
      material.color.set(open[i] ? 0x5eead4 : 0xf4a261).lerp(new THREE.Color(0xff4d30), this.effects.pulses[i]);
      material.emissiveIntensity = 0.28 + this.effects.pulses[i] * 2.2;
    });

    this.actors.forEach((group) => {
      group.visible = false;
    });
    for (const actor of s.sim.actorList) {
      const group = this.actors.get(actor.role)!;
      group.visible = true;
      const [x, z, hop] = this.motion.position(actor, s);
      group.position.set(x, hop, z);
      group.children.forEach((child) => {
        const m = (child as THREE.Mesh).material;
        if (m instanceof THREE.MeshStandardMaterial) {
          m.opacity = actor.isEcho ? 0.56 : actor.isActive ? 1 : 0.34;
          m.depthWrite = !actor.isEcho;
        }
      });
      group.getObjectByName('halo')!.visible = actor.isEcho || actor.isActive;
      group.getObjectByName('echo')!.visible = actor.isEcho;
      group.getObjectByName('roleBadge')!.visible = actor.isEcho || actor.isActive;
      group.getObjectByName('scarf')!.rotation.x = Math.sin(this.time * 4.5 + ROLES.indexOf(actor.role)) * 0.26;
      const boat = group.getObjectByName('boat');
      if (boat) boat.visible = z > 0.3;
    }

    this.renderer.render(this.scene, this.camera);
  }

  resize(width: number, height: number): void {
    if (this.disposed) return;
    width = Math.max(1, width);
    height = Math.max(1, height);
    const aspect = width / height;
    const halfHeight = Math.max(5.15, 4.8 / aspect);
    this.camera.left = -halfHeight * aspect;
    this.camera.right = halfHeight * aspect;
    this.camera.top = halfHeight;
    this.camera.bottom = -halfHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  setQuality(options: ViewQualityOptions): void {
    this.options = options;
    this.renderer.shadowMap.enabled = !options.lowQuality;
    this.sun.castShadow = !options.lowQuality;
    this.renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, options.lowQuality ? 1 : 1.5));
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    disposeTree(this.scene);
    this.scene.clear();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
