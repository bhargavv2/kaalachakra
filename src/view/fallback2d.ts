import type { ArcadeSnapshot } from '../game/types.ts';
import type { ArcadeRenderer, ViewQualityOptions, WorldPoint } from './types.ts';

const GULAL_INKS = ['#ff1e8a', '#ffa600', '#00d4ff', '#9b5de5'] as const;

export class Fallback2DRenderer implements ArcadeRenderer {
  readonly mode = 'canvas2d' as const;
  private readonly canvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  private options: ViewQualityOptions;
  private width = 360;
  private height = 640;
  private scale = 40;
  private time = 0;
  private disposed = false;

  constructor(container: HTMLElement, options: ViewQualityOptions) {
    this.options = options;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context is required.');
    this.ctx = ctx;
    this.canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;';
    this.canvas.setAttribute('aria-label', 'KAALACHAKRA 2D festival stage');
    this.resize(container.clientWidth || 360, container.clientHeight || 640);
    container.appendChild(this.canvas);
  }

  update(s: ArcadeSnapshot, dt: number): void {
    if (this.disposed) return;
    const reduced = this.options.reducedMotion || s.save.reducedMotion;
    if (!reduced && s.phase !== 'paused') {
      this.time += Math.min(0.1, Math.max(0, dt));
    }

    const ratio = Math.min(globalThis.devicePixelRatio || 1, this.options.lowQuality ? 1 : 1.5);
    const c = this.ctx;
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    c.clearRect(0, 0, this.width, this.height);

    if (s.phase === 'login' || s.phase === 'lobby' || s.phase === 'mp_summary') return;

    c.save();
    c.translate(this.width / 2, this.height / 2);
    c.scale(this.scale, this.scale);

    if (s.activeGame === 'holi' && s.holi) this.drawHoli(c, s.holi);
    else if (s.activeGame === 'diwali' && s.diwali) this.drawDiwali(c, s.diwali);
    else if (s.activeGame === 'sankranti' && s.sankranti) this.drawSankranti(c, s.sankranti);
    else if (s.activeGame === 'onam' && s.onam) this.drawOnam(c, s.onam);

    c.restore();
  }

  private drawHoli(c: CanvasRenderingContext2D, w: NonNullable<ArcadeSnapshot['holi']>): void {
    c.fillStyle = '#f7e6ca';
    c.fillRect(-5.2, -3.4, 10.4, 6.8);
    // City spectators top row
    for (let i = 0; i < 6; i++) {
      c.fillStyle = GULAL_INKS[i % 4];
      c.beginPath();
      c.arc(-3.5 + i * 1.4, -2.8 + Math.sin(this.time * 6 + i) * 0.08, 0.24, 0, Math.PI * 2);
      c.fill();
    }
    for (const t of w.targets) {
      c.fillStyle = '#181224';
      c.beginPath();
      c.arc(t.x, t.z, 0.52, 0, Math.PI * 2);
      c.fill();
      c.fillStyle =
        t.kind === 'decoy' ? '#334155' : t.kind === 'golden' ? '#ffd54f' : GULAL_INKS[t.colorIndex];
      c.beginPath();
      c.arc(t.x, t.z - 0.12, 0.4, 0, Math.PI * 2);
      c.fill();
    }
    for (const p of w.projectiles) {
      c.fillStyle = GULAL_INKS[p.colorIndex];
      c.beginPath();
      c.arc(
        p.startX + (p.targetX - p.startX) * p.progress,
        p.startZ + (p.targetZ - p.startZ) * p.progress,
        0.22,
        0,
        Math.PI * 2,
      );
      c.fill();
    }
  }

  private drawDiwali(c: CanvasRenderingContext2D, w: NonNullable<ArcadeSnapshot['diwali']>): void {
    c.fillStyle = '#221633';
    c.fillRect(-4.8, -3.2, 9.6, 6.4);
    for (const wave of w.waves) {
      const fade = Math.max(0, 1 - wave.age / wave.life);
      c.save();
      c.globalAlpha = fade * 0.35;
      c.fillStyle = wave.depth === 1 ? '#ffe885' : GULAL_INKS[wave.colorIndex % 4];
      c.beginPath();
      c.arc(wave.x, wave.z, wave.radius, 0, Math.PI * 2);
      c.fill();
      c.globalAlpha = fade * 0.9;
      c.strokeStyle = '#ffffff';
      c.lineWidth = 0.06;
      c.stroke();
      c.restore();
    }
    for (const o of w.orbs) {
      c.fillStyle = o.kind === 'dud' ? '#334155' : o.kind === 'mega' ? '#ffea75' : GULAL_INKS[o.colorIndex];
      c.beginPath();
      c.arc(o.x, o.z, o.radius, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = o.kind === 'dud' ? '#ef4444' : '#ffe885';
      c.lineWidth = 0.05;
      c.stroke();
    }
  }

  private drawSankranti(c: CanvasRenderingContext2D, w: NonNullable<ArcadeSnapshot['sankranti']>): void {
    c.fillStyle = '#0ea5e9';
    c.globalAlpha = 0.16;
    c.fillRect(-4.8, -3.6, 9.6, 7.2);
    c.globalAlpha = 1;

    for (const e of w.entities) {
      c.fillStyle =
        e.kind === 'star'
          ? '#ffdf6b'
          : e.kind === 'power'
            ? '#38bdf8'
            : e.kind === 'rival'
              ? GULAL_INKS[e.colorIndex]
              : '#1e293b';
      c.beginPath();
      c.arc(e.x, e.z * 0.45, e.kind === 'power' ? 0.42 : 0.34, 0, Math.PI * 2);
      c.fill();
    }

    if (w.slashTimer > 0 || w.boostTimer > 0) {
      c.strokeStyle = w.slashTimer > 0 ? '#ff3b9a' : '#ffe885';
      c.lineWidth = 0.1;
      c.beginPath();
      c.arc(w.playerX, 1.05, 0.65, 0, Math.PI * 2);
      c.stroke();
    }
    c.fillStyle = '#2ec7f6';
    c.beginPath();
    c.moveTo(w.playerX, 0.65);
    c.lineTo(w.playerX + 0.42, 1.05);
    c.lineTo(w.playerX, 1.55);
    c.lineTo(w.playerX - 0.42, 1.05);
    c.closePath();
    c.fill();
  }

  private drawOnam(c: CanvasRenderingContext2D, w: NonNullable<ArcadeSnapshot['onam']>): void {
    c.fillStyle = '#0f766e';
    c.fillRect(-3.4, -3.6, 6.8, 7.2);
    c.strokeStyle = 'rgba(255, 224, 130, 0.55)';
    c.lineWidth = 0.05;
    c.beginPath();
    c.moveTo(-0.9, -3.6);
    c.lineTo(-0.9, 3.6);
    c.moveTo(0.9, -3.6);
    c.lineTo(0.9, 3.6);
    c.stroke();
    for (const item of w.items) {
      c.fillStyle = item.kind === 'flower' ? '#ff1e8a' : item.kind === 'boost' ? '#00d8ff' : '#78350f';
      c.beginPath();
      c.arc(item.x, item.z * 0.45, 0.28, 0, Math.PI * 2);
      c.fill();
    }
    for (const r of w.rivals) {
      const rz = 0.9 - (r.progress - w.distance) * 0.16;
      if (rz > -3.5 && rz < 3) {
        c.fillStyle = r.colorHex;
        c.fillRect(r.x - 0.22, rz - 0.7, 0.44, 1.4);
      }
    }
    c.fillStyle = '#8b4513';
    c.fillRect(w.playerX - 0.25, 0.2, 0.5, 1.6);
  }

  pickGroundPoint(clientX: number, clientY: number): WorldPoint | null {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = (clientX - rect.left - rect.width / 2) / this.scale;
    const z = (clientY - rect.top - rect.height / 2) / this.scale;
    return { x, z };
  }

  resize(width: number, height: number): void {
    if (this.disposed) return;
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.scale = Math.min(this.width / 11.2, this.height / 7.6);
    const ratio = Math.min(globalThis.devicePixelRatio || 1, this.options.lowQuality ? 1 : 1.5);
    this.canvas.width = Math.round(this.width * ratio);
    this.canvas.height = Math.round(this.height * ratio);
  }

  setQuality(options: ViewQualityOptions): void {
    this.options = options;
    this.resize(this.width, this.height);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.canvas.remove();
  }
}
