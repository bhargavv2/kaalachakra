import * as THREE from 'three';
import type { GamePhase, RoleId } from '../game/state.ts';
import { disposeTree } from './scene.ts';
import { COLORS, GULAL_PALETTE, ROLES, frameDelta } from './effects.ts';

interface PanelEntry {
  readonly role: RoleId;
  readonly group: THREE.Group;
  readonly frameMat: THREE.MeshStandardMaterial;
  readonly imageMat: THREE.MeshBasicMaterial;
  readonly targetPos: THREE.Vector3;
  readonly targetRot: THREE.Euler;
  readonly targetScale: THREE.Vector3;
}

function createCurvedPlane(width: number, height: number, curveDepth: number): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(width, height, 24, 1);
  const posAttr = geo.attributes.position;
  const halfW = width / 2;
  for (let v = 0; v < posAttr.count; v++) {
    const px = posAttr.getX(v);
    posAttr.setZ(v, -Math.pow(px / halfW, 2) * curveDepth);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Renders the four illustrated festival backdrops (Holi, Diwali, Sankranti, Onam)
 * on 3D perspective planes with depth parallax, flush brass frames, and floating particles.
 */
export class Backdrop3D {
  readonly active: boolean;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(48, 16 / 9, 0.1, 80);
  private readonly renderer: THREE.WebGLRenderer | null = null;
  private readonly panels: PanelEntry[] = [];
  private readonly particles: THREE.Points;
  private readonly particlePos: Float32Array;
  private readonly particleSpeeds: Float32Array;
  private readonly textures: THREE.Texture[] = [];
  private readonly pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  private time = 0;
  private disposed = false;
  private reducedMotion = false;
  private lowQuality = false;

  constructor(container: HTMLElement, options: { reducedMotion: boolean; lowQuality: boolean }) {
    this.reducedMotion = options.reducedMotion;
    this.lowQuality = options.lowQuality;

    const canvas = document.createElement('canvas');
    canvas.className = 'backdrop-3d-canvas';
    canvas.setAttribute('aria-hidden', 'true');

    let context: WebGL2RenderingContext | null = null;
    try {
      context = canvas.getContext('webgl2', {
        antialias: !options.lowQuality,
        alpha: true,
        premultipliedAlpha: true,
        powerPreference: 'low-power',
      });
    } catch {
      context = null;
    }

    if (!context) {
      this.active = false;
      this.particles = new THREE.Points();
      this.particlePos = new Float32Array(0);
      this.particleSpeeds = new Float32Array(0);
      canvas.remove();
      return;
    }

    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas,
        context,
        antialias: !options.lowQuality,
        alpha: true,
        powerPreference: 'low-power',
      });
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.setClearColor(0x000000, 0);
      this.camera.position.set(0, 0.2, 9.2);

      const hemi = new THREE.HemisphereLight(0xfff1d6, 0x2a1b4e, 1.6);
      const key = new THREE.DirectionalLight(0xffdfb0, 1.2);
      key.position.set(4, 5, 6);
      this.scene.add(hemi, key);

      const loader = new THREE.TextureLoader();

      ROLES.forEach((role, i) => {
        const group = new THREE.Group();
        const tex = loader.load(`./backgrounds/${role}.jpg`);
        tex.colorSpace = THREE.SRGBColorSpace;
        this.textures.push(tex);

        // Curved 3D image plane and flush curved brass border matching the exact curvature
        const imageGeo = createCurvedPlane(7.2, 4.05, 0.28);
        const imageMat = new THREE.MeshBasicMaterial({
          map: tex,
          transparent: true,
          opacity: 0.96,
        });
        const mesh = new THREE.Mesh(imageGeo, imageMat);

        const frameGeo = createCurvedPlane(7.38, 4.21, 0.28);
        const frameMat = new THREE.MeshStandardMaterial({
          color: 0xd99b38,
          emissive: COLORS[i],
          emissiveIntensity: 0.25,
          metalness: 0.55,
          roughness: 0.3,
          transparent: true,
          opacity: 0.96,
        });
        const frame = new THREE.Mesh(frameGeo, frameMat);
        frame.position.z = -0.025;

        group.add(frame, mesh);
        this.scene.add(group);

        this.panels.push({
          role,
          group,
          frameMat,
          imageMat,
          targetPos: new THREE.Vector3(),
          targetRot: new THREE.Euler(),
          targetScale: new THREE.Vector3(1, 1, 1),
        });
      });

      // Floating 3D festival dust & embers drifting in front of the 3D paintings
      const pCount = 140;
      this.particlePos = new Float32Array(pCount * 3);
      this.particleSpeeds = new Float32Array(pCount);
      const pColors = new Float32Array(pCount * 3);
      for (let i = 0; i < pCount; i++) {
        this.particlePos[i * 3] = (Math.random() - 0.5) * 18;
        this.particlePos[i * 3 + 1] = (Math.random() - 0.5) * 10;
        this.particlePos[i * 3 + 2] = 1.5 + Math.random() * 5.2;
        this.particleSpeeds[i] = 0.25 + Math.random() * 0.45;
        new THREE.Color(GULAL_PALETTE[i % 4]).toArray(pColors, i * 3);
      }
      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute('position', new THREE.BufferAttribute(this.particlePos, 3));
      pGeo.setAttribute('color', new THREE.BufferAttribute(pColors, 3));
      this.particles = new THREE.Points(
        pGeo,
        new THREE.PointsMaterial({
          size: 0.085,
          vertexColors: true,
          transparent: true,
          opacity: 0.72,
          depthWrite: false,
        }),
      );
      this.scene.add(this.particles);

      canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none;';
      container.prepend(canvas);
      this.setQuality(options);
      this.resize(container.clientWidth || 1366, container.clientHeight || 768);
      this.active = true;
    } catch {
      this.active = false;
      this.particles = new THREE.Points();
      this.particlePos = new Float32Array(0);
      this.particleSpeeds = new Float32Array(0);
      this.dispose();
      canvas.remove();
    }
  }

  onPointerMove(normX: number, normY: number): void {
    this.pointer.tx = Math.max(-1, Math.min(1, normX));
    this.pointer.ty = Math.max(-1, Math.min(1, normY));
  }

  setQuality(options: { reducedMotion: boolean; lowQuality: boolean }): void {
    this.reducedMotion = options.reducedMotion;
    this.lowQuality = options.lowQuality;
    if (this.renderer) {
      this.renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, options.lowQuality ? 1 : 1.5));
    }
  }

  resize(width: number, height: number): void {
    if (this.disposed || !this.renderer) return;
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  update(phase: GamePhase, activeRole: RoleId, isTitle: boolean, dt: number, spotlightRole: RoleId | null = null): void {
    if (this.disposed || !this.renderer || !this.active) return;
    dt = frameDelta(dt);
    if (!this.reducedMotion && phase !== 'paused') {
      this.time += dt;
    }
    const t = this.time;

    const lerpFactor = this.reducedMotion ? 1 : Math.min(1, dt * 4.5);
    this.pointer.x += (this.pointer.tx - this.pointer.x) * lerpFactor;
    this.pointer.y += (this.pointer.ty - this.pointer.y) * lerpFactor;

    // Gentle 3D camera parallax orbit
    const camX = this.reducedMotion ? 0 : this.pointer.x * 0.65 + Math.sin(t * 0.35) * 0.28;
    const camY = this.reducedMotion ? 0.15 : 0.15 - this.pointer.y * 0.4 + Math.cos(t * 0.3) * 0.16;
    this.camera.position.set(camX, camY, 9.2);
    this.camera.lookAt(0, 0, -1.5);

    const isGallery = isTitle || phase === 'finale';
    const activeIdx = ROLES.indexOf(activeRole);
    const spotlightIdx = spotlightRole ? ROLES.indexOf(spotlightRole) : -1;

    // Cover-scale computation so the active stage backdrop fills 100% of any viewport edge-to-edge
    const visHeight = 2 * 9.6 * Math.tan((48 * Math.PI) / 360);
    const visWidth = visHeight * this.camera.aspect;
    const coverScale = Math.max(visHeight / 4.05, visWidth / 7.2) * 1.12;

    this.panels.forEach((panel, i) => {
      if (isGallery) {
        // 3D Panorama Gallery keeping all 4 flush-framed paintings (including Sankranti) clearly visible beside the dialog
        const compact = this.camera.aspect < 1.1;
        const xOffsets = compact ? [-1.8, 1.8, -1.8, 1.8] : [-0.45, 5.1, -0.35, 5.1];
        const yOffsets = compact ? [2.5, 2.5, -2.5, -2.5] : [2.15, 2.1, -2.15, -2.1];
        const zOffsets = [-1.4, -1.0, -1.4, -1.1];
        const yawOffsets = compact ? [0.28, -0.28, 0.18, -0.3] : [0.22, -0.28, 0.22, -0.28];
        const pitchOffsets = [-0.08, -0.07, 0.08, 0.07];
        const sway = this.reducedMotion ? 0 : Math.sin(t * 0.7 + i * 1.4) * 0.1;
        const highlighted = i === spotlightIdx;

        panel.targetPos.set(
          xOffsets[i],
          yOffsets[i] + sway,
          zOffsets[i] + (highlighted ? 0.95 : 0),
        );
        panel.targetRot.set(pitchOffsets[i] * (highlighted ? 0.55 : 1), yawOffsets[i] * (highlighted ? 0.65 : 1), 0);
        const baseScale = compact ? 0.48 : 0.68;
        const s = highlighted ? baseScale * 1.16 : baseScale;
        panel.targetScale.set(s, s, s);
        panel.frameMat.emissiveIntensity += ((highlighted ? 0.7 : 0.25) - panel.frameMat.emissiveIntensity) * lerpFactor;
        panel.imageMat.opacity += ((highlighted ? 1 : 0.92) - panel.imageMat.opacity) * lerpFactor;
        panel.frameMat.opacity += ((highlighted ? 1 : 0.94) - panel.frameMat.opacity) * lerpFactor;
      } else if (i === activeIdx) {
        // Active festival curved 3D backdrop covers the full stage edge-to-edge with subtle 3D parallax
        const swayY = this.reducedMotion ? 0 : Math.sin(t * 0.45) * 0.04;
        const swayYaw = this.reducedMotion ? 0 : Math.sin(t * 0.3) * 0.025 + this.pointer.x * 0.03;
        panel.targetPos.set(0, swayY, -0.4);
        panel.targetRot.set(0.02, swayYaw, 0);
        panel.targetScale.set(coverScale, coverScale, coverScale);
        panel.frameMat.emissiveIntensity += (0.35 - panel.frameMat.emissiveIntensity) * lerpFactor;
        panel.imageMat.opacity += (0.96 - panel.imageMat.opacity) * lerpFactor;
        panel.frameMat.opacity += (0.96 - panel.frameMat.opacity) * lerpFactor;
      } else {
        // Keep inactive festival panels hidden during gameplay so no edge rectangles peek behind borders
        panel.targetPos.set(0, 0, -8);
        panel.targetRot.set(0, 0, 0);
        panel.targetScale.set(0.5, 0.5, 0.5);
        panel.imageMat.opacity += (0 - panel.imageMat.opacity) * lerpFactor;
        panel.frameMat.opacity += (0 - panel.frameMat.opacity) * lerpFactor;
      }

      panel.group.position.lerp(panel.targetPos, lerpFactor);
      panel.group.rotation.x += (panel.targetRot.x - panel.group.rotation.x) * lerpFactor;
      panel.group.rotation.y += (panel.targetRot.y - panel.group.rotation.y) * lerpFactor;
      panel.group.rotation.z += (panel.targetRot.z - panel.group.rotation.z) * lerpFactor;
      panel.group.scale.lerp(panel.targetScale, lerpFactor);
    });

    // Drift 3D sparkles across Z depth
    if (!this.reducedMotion && this.particlePos.length > 0 && phase !== 'paused') {
      const activeParticles = this.lowQuality ? 60 : 140;
      this.particles.geometry.setDrawRange(0, activeParticles);
      for (let i = 0; i < activeParticles; i++) {
        this.particlePos[i * 3 + 1] += this.particleSpeeds[i] * dt;
        this.particlePos[i * 3] += Math.sin(t + i) * 0.15 * dt;
        if (this.particlePos[i * 3 + 1] > 5.2) {
          this.particlePos[i * 3 + 1] = -5.2;
          this.particlePos[i * 3] = (Math.random() - 0.5) * 18;
        }
      }
      this.particles.geometry.attributes.position.needsUpdate = true;
    }

    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.textures.forEach((t) => t.dispose());
    disposeTree(this.scene);
    this.scene.clear();
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.forceContextLoss();
      this.renderer.domElement.remove();
    }
  }
}
