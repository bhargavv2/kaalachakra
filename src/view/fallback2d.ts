import type { CourtyardRenderer, ViewQualityOptions } from './types.ts';
import { COURTYARD_PILLARS } from '../game/levels.ts';
import { sameGridPos, type SimulationSnapshot } from '../game/state.ts';
import {
  ActorMotion,
  CELLS_7X7,
  COLORS,
  GATES,
  GULAL_PALETTE,
  ROLES,
  clamp,
  frameDelta,
  nextMoveTarget,
} from './effects.ts';

const INKS = COLORS.map((n) => `#${n.toString(16).padStart(6, '0')}`);
const GULAL_INKS = GULAL_PALETTE.map((n) => `#${n.toString(16).padStart(6, '0')}`);

export class Fallback2DRenderer implements CourtyardRenderer {
  readonly mode = 'canvas2d' as const;
  private readonly canvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  private readonly motion = new ActorMotion();
  private options: ViewQualityOptions;
  private width = 360;
  private height = 800;
  private scale = 30;
  private time = 0;
  private disposed = false;
  private snapshot: SimulationSnapshot | null = null;
  private lastSim: SimulationSnapshot['sim'] | null = null;
  private pulses = [0, 0, 0];
  private powder = Array.from({ length: 120 }, () => ({ x: 0, z: 0, vx: 0, vz: 0, life: 0, color: 0 }));
  private cursor = 0;

  constructor(container: HTMLElement, options: ViewQualityOptions) {
    this.options = options;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('A Canvas 2D context is required to display the courtyard.');
    this.ctx = ctx;
    this.canvas.style.cssText = 'display:block;width:100%;height:100%;';
    this.canvas.setAttribute('aria-label', 'KAALACHAKRA festival courtyard, Canvas view');
    this.resize(container.clientWidth || 360, container.clientHeight || 800);
    container.appendChild(this.canvas);
  }

  private ellipse(x: number, z: number, rx: number, rz: number, color: string, stroke = false): void {
    const c = this.ctx;
    c.beginPath();
    c.ellipse(x, z, rx, rz, 0, 0, Math.PI * 2);
    if (stroke) {
      c.strokeStyle = color;
      c.stroke();
    } else {
      c.fillStyle = color;
      c.fill();
    }
  }

  private line(points: number[][], color: string, width: number): void {
    const c = this.ctx;
    c.beginPath();
    points.forEach(([x, z], i) => (i ? c.lineTo(x, z) : c.moveTo(x, z)));
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
  }

  update(s: SimulationSnapshot, dt: number): void {
    if (this.disposed) return;
    this.snapshot = s;
    dt = frameDelta(dt);
    const reduced = this.options.reducedMotion || s.reducedMotion;
    if (!reduced && s.phase !== 'paused') this.time += dt;

    if (s.sim !== this.lastSim) {
      if (this.lastSim && (s.sim.tick < this.lastSim.tick || s.sim.activeRole !== this.lastSim.activeRole)) {
        this.powder.forEach((particle) => {
          particle.life = 0;
        });
      }
      if (s.phase !== 'rewinding') {
        for (const event of s.sim.events) {
          if (event.type === 'gate_blocked') {
            const i = GATES.findIndex((g) => g[0] === event.cell[0] && g[1] === event.cell[1]);
            if (i >= 0) this.pulses[i] = 1;
          }
          if (
            (event.type === 'step' || event.type === 'station_entered' || event.type === 'relic_collected') &&
            !reduced
          ) {
            const pos = event.type === 'step' ? event.to : event.cell;
            const burstCount = event.type === 'relic_collected' ? 28 : 10;
            for (let j = 0; j < burstCount; j++) {
              const n = this.cursor++;
              const particle = this.powder[n % this.powder.length];
              const a = n * 2.4;
              Object.assign(particle, {
                x: pos[0],
                z: pos[1],
                vx: Math.cos(a) * 0.75,
                vz: Math.sin(a) * 0.75,
                life: 1.1,
                color: n % 4,
              });
            }
          }
        }
      }
      this.lastSim = s.sim;
    }

    this.pulses = this.pulses.map((v) => Math.max(0, v - dt * 2));
    this.powder.forEach((particle) => {
      particle.life -= dt;
      particle.x += particle.vx * dt;
      particle.z += particle.vz * dt;
    });
    this.draw(s, reduced);
  }

  private draw(s: SimulationSnapshot, reduced: boolean): void {
    const c = this.ctx;
    const t = this.time;
    const ratio = Math.min(globalThis.devicePixelRatio || 1, this.options.lowQuality ? 1 : 1.5);
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    c.clearRect(0, 0, this.width, this.height);
    c.translate(this.width / 2, this.height / 2);
    c.scale(this.scale, this.scale * 0.8);

    // Sunlit terracotta base
    c.fillStyle = '#d99b66';
    c.fillRect(-4.35, -4.35, 8.7, 8.7);
    c.lineWidth = 0.15;
    c.strokeStyle = '#f4e3c5';
    c.strokeRect(-4.2, -4.2, 8.4, 8.4);

    // 7x7 Walkable cells + Pillars
    for (const [x, z] of CELLS_7X7) {
      const isPillar = COURTYARD_PILLARS.some((p) => sameGridPos(p, [x, z]));
      const onCross = x * z === 0;
      c.fillStyle = '#875340';
      c.beginPath();
      c.roundRect(x - 0.48, z - 0.48, 0.96, 0.96, 0.08);
      c.fill();
      if (isPillar) {
        c.fillStyle = '#c95f3c';
        c.beginPath();
        c.roundRect(x - 0.42, z - 0.42, 0.84, 0.84, 0.12);
        c.fill();
        this.ellipse(x, z, 0.24, 0.24, Math.abs(x) === 2 ? '#2f9e62' : '#ffe680');
        continue;
      }
      c.fillStyle = onCross ? '#f6e6cb' : '#eed5ae';
      c.beginPath();
      c.roundRect(x - 0.44, z - 0.43, 0.88, 0.86, 0.06);
      c.fill();
      c.lineWidth = 0.015;
      if (onCross) this.ellipse(x, z, 0.4, 0.4, '#e2b15b', true);
    }

    // Active role uncollected festival offerings (high-contrast tokens)
    const activeRole = s.sim.activeRole;
    const activeRelics = s.chapter.relics[activeRole] ?? [];
    const collected = s.sim.actors[activeRole]?.collectedRelics ?? [];
    const tokenInks = ['#ff1e8a', '#ffa600', '#00d4ff', '#00e68a'];
    const activeInk = tokenInks[ROLES.indexOf(activeRole)];
    for (const relic of activeRelics) {
      if (!collected.some((r) => sameGridPos(r, relic))) {
        this.ellipse(relic[0], relic[1], 0.34, 0.34, '#181224');
        c.lineWidth = 0.05;
        this.ellipse(relic[0], relic[1], 0.34, 0.34, '#ffe885', true);
        this.ellipse(relic[0], relic[1] - 0.08, 0.22, 0.22, activeInk);
        this.ellipse(relic[0] - 0.05, relic[1] - 0.13, 0.07, 0.07, '#fff9db');
      }
    }

    if (s.chapter.roles.includes('onam')) {
      c.globalAlpha = 0.36 + Math.sin(t * 2) * 0.06;
      c.fillStyle = '#2dd4bf';
      c.fillRect(-0.38, 0.2, 0.76, 2.85);
      c.globalAlpha = 1;
    }

    const stations = [
      [-3, 0],
      [3, 0],
      [0, -3],
      [0, 3],
    ];
    stations.forEach(([x, z], i) => {
      this.ellipse(x, z, 0.42, 0.42, '#e6b865');
      this.ellipse(x, z, 0.35, 0.35, INKS[i]);
      this.ellipse(x, z, 0.27, 0.27, '#875340');
    });

    c.lineWidth = 0.035;
    this.ellipse(0, 0, 0.45, 0.45, '#dfa23d');
    const litCount = s.progress.completedChapters.includes(3) ? 4 : s.progress.completedChapters.length;
    for (let i = 0; i < 4; i++) {
      c.beginPath();
      c.moveTo(0, 0);
      c.arc(0, 0, 0.4, (i * Math.PI) / 2 + 0.05, ((i + 1) * Math.PI) / 2 - 0.05);
      c.closePath();
      c.globalAlpha = s.phase === 'finale' || i < litCount ? 1 : 0.28;
      c.fillStyle = INKS[i];
      c.fill();
    }
    c.globalAlpha = 1;

    if (s.chapter.hasMirror) {
      const z = s.sim.mirrorDirection === 'north' ? -2 : 3.85;
      c.globalAlpha = s.sim.actors.diwali?.atStation ? 0.36 : 0.14;
      c.fillStyle = '#ffbe3d';
      c.beginPath();
      c.moveTo(3, 0);
      c.lineTo(-0.48, z);
      c.lineTo(0.48, z);
      c.closePath();
      c.fill();
      c.globalAlpha = 1;
    }

    if (s.chapter.roles.includes('sankranti')) {
      const z = s.sim.kiteLine === 'long' ? 2 : 0.8;
      c.globalAlpha = 0.28;
      this.ellipse(0, z, 0.22, s.sim.kiteLine === 'long' ? 0.45 : 0.22, '#0f3b4a');
      c.globalAlpha = 1;
    }

    GATES.forEach(([x, z], i) => {
      c.save();
      c.translate(x, z);
      if (i === 0) c.rotate(Math.PI / 2);
      const open = [s.sim.eastGateOpen, s.sim.northGateOpen, s.sim.southGateOpen][i];
      const color = this.pulses[i] > 0 ? '#ff4d30' : open ? '#5eead4' : '#f4a261';
      if (!open) {
        this.line(
          [
            [-0.45, 0],
            [0.45, 0],
          ],
          color,
          0.08,
        );
      }
      c.restore();
    });

    if (!reduced) {
      for (const particle of this.powder) {
        if (particle.life > 0) {
          c.globalAlpha = particle.life * 0.82;
          this.ellipse(particle.x, particle.z, 0.075, 0.075, GULAL_INKS[particle.color]);
        }
      }
    }
    c.globalAlpha = 1;

    c.beginPath();
    c.arc(0, 0, 0.72, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(s.sim.heldWinTicks / 120));
    c.lineWidth = 0.07;
    c.strokeStyle = '#ffe484';
    c.stroke();

    if (s.progress.coachEnabled && (s.phase === 'playing' || s.phase === 'paused' || s.phase === 'title')) {
      const target = nextMoveTarget(s);
      c.lineWidth = 0.05;
      this.ellipse(target.goalX, target.goalZ, 0.39, 0.39, '#ffd56b', true);
      for (const step of target.path.slice(0, 6)) {
        const mx = (step.from[0] + step.pos[0]) * 0.5;
        const mz = (step.from[1] + step.pos[1]) * 0.5;
        const ang = Math.atan2(step.pos[1] - step.from[1], step.pos[0] - step.from[0]);
        c.save();
        c.translate(mx, mz);
        c.rotate(ang);
        c.fillStyle = '#ffe484';
        c.beginPath();
        c.moveTo(0.18, 0);
        c.lineTo(-0.1, -0.12);
        c.lineTo(-0.1, 0.12);
        c.closePath();
        c.fill();
        c.restore();
      }
    }

    const actors = s.sim.actorList
      .map((actor) => ({ actor, pos: this.motion.position(actor, s) }))
      .sort((a, b) => a.pos[1] - b.pos[1]);

    for (const {
      actor,
      pos: [x, z, hop],
    } of actors) {
      const i = ROLES.indexOf(actor.role);
      const ink = INKS[i];
      c.globalAlpha = 0.28;
      this.ellipse(x, z, 0.25, 0.14, '#1a1324');
      const zy = z - hop * 0.7;
      c.globalAlpha = actor.isEcho ? 0.56 : actor.isActive ? 1 : 0.34;
      c.lineWidth = 0.032;
      if (actor.isActive || actor.isEcho) this.ellipse(x, z, 0.29, 0.22, ink, true);
      c.fillStyle = ink;
      c.beginPath();
      c.roundRect(x - 0.14, zy - 0.52, 0.28, 0.44, 0.13);
      c.fill();
      this.ellipse(x, zy - 0.62, 0.125, 0.14, '#f3c393');
      c.globalAlpha = 1;
      c.fillStyle = '#fff6dc';
      c.font = 'bold .18px sans-serif';
      c.textAlign = 'center';
      if (actor.isActive || actor.isEcho) c.fillText(`${['✿', '☼', '◇', '❋'][i]} ${actor.role.toUpperCase()}`, x, zy - 0.9);
    }
  }

  resize(width: number, height: number): void {
    if (this.disposed) return;
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    const ratio = Math.min(globalThis.devicePixelRatio || 1, this.options.lowQuality ? 1 : 1.5);
    this.canvas.width = Math.round(this.width * ratio);
    this.canvas.height = Math.round(this.height * ratio);
    this.scale = Math.min(this.width / 9.8, this.height / 10.6);
    if (this.snapshot) this.draw(this.snapshot, this.options.reducedMotion || this.snapshot.reducedMotion);
  }

  setQuality(options: ViewQualityOptions): void {
    this.options = options;
    this.resize(this.width, this.height);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.canvas.remove();
    this.canvas.width = this.canvas.height = 1;
    this.snapshot = null;
    this.lastSim = null;
  }
}
