import type { CourtyardRenderer, ViewQualityOptions } from './types.ts';
import type { SimulationSnapshot } from '../game/state.ts';
import { ActorMotion, CELLS, COLORS, GATES, GULAL_PALETTE, ROLES, clamp, frameDelta, nextMoveTarget } from './effects.ts';

const INKS = COLORS.map((n) => `#${n.toString(16).padStart(6, '0')}`);
const GULAL_INKS = GULAL_PALETTE.map((n) => `#${n.toString(16).padStart(6, '0')}`);
const BACKGROUNDS = [
  [76, 29, 87],
  [42, 27, 78],
  [28, 93, 136],
  [23, 89, 74],
];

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
  private palette = [...BACKGROUNDS[0]];
  private paletteFrom = [...this.palette];
  private paletteTarget = [...this.palette];
  private paletteKey = '';
  private transition = 1;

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

    const key = s.phase === 'finale' ? 'finale' : s.sim.activeRole;
    if (key !== this.paletteKey) {
      this.paletteKey = key;
      this.paletteFrom = [...this.palette];
      this.transition = 0;
      this.paletteTarget = key === 'finale' ? [58, 36, 89] : BACKGROUNDS[ROLES.indexOf(s.sim.activeRole)];
    }
    this.transition = Math.min(1, this.transition + dt / 0.35);
    const p = this.transition * this.transition * (3 - 2 * this.transition);
    this.palette = this.paletteFrom.map((v, i) => v + (this.paletteTarget[i] - v) * p);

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
          if ((event.type === 'step' || event.type === 'station_entered') && event.role === 'holi' && !reduced) {
            const pos = event.type === 'step' ? event.to : event.cell;
            for (let j = 0; j < (this.options.lowQuality ? 12 : 30); j++) {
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
    c.globalAlpha = 1;
    c.fillStyle = `rgb(${this.palette.map(Math.round).join(',')})`;
    c.fillRect(0, 0, this.width, this.height);
    c.translate(this.width / 2, this.height / 2);
    c.scale(this.scale, this.scale * 0.8);

    // Sunlit terracotta base & corner festival pads
    c.fillStyle = '#d99b66';
    c.fillRect(-4.35, -4.35, 8.7, 8.7);
    c.fillStyle = '#f4e3c5';
    c.fillRect(-3.35, -3.35, 2.4, 2.4);
    c.fillRect(-3.35, 0.95, 2.4, 2.4);
    c.fillStyle = '#875340';
    c.fillRect(0.95, -3.35, 2.4, 2.4);
    c.fillStyle = '#2ba870';
    c.fillRect(0.95, 0.95, 2.4, 2.4);

    for (let i = 0; i < 4; i++) {
      c.lineWidth = 0.08;
      this.ellipse(-2.15, -2.15, 0.25 + i * 0.17, 0.25 + i * 0.17, GULAL_INKS[i], true);
    }

    c.lineWidth = 0.15;
    c.strokeStyle = '#f4e3c5';
    c.strokeRect(-4.2, -4.2, 8.4, 8.4);

    for (const sign of [-1, 1]) {
      for (let i = -4; i <= 4; i++) {
        c.fillStyle = '#e6b865';
        c.fillRect(i - 0.06, sign * 4.2 - 0.15, 0.12, 0.3);
        c.fillRect(sign * 4.2 - 0.15, i - 0.06, 0.3, 0.12);
      }
      for (const [idx, x] of [-3, 0, 3].entries()) {
        c.fillStyle = idx === 1 ? '#26b6d8' : '#c95f3c';
        c.fillRect(x - 1.1, sign * 4.66 - 0.26, 2.2, 0.52);
        this.line(
          [
            [x - 1.1, sign * 4.66],
            [x, sign * 4.66 - 0.22],
            [x + 1.1, sign * 4.66],
          ],
          '#e97b4f',
          0.1,
        );
      }
    }

    for (const x of [-3.55, 3.55]) {
      for (const z of [-3.55, 3.55]) {
        this.ellipse(x, z, 0.36, 0.32, '#c95f3c');
        this.ellipse(x, z - 0.24, 0.48, 0.4, '#2f9e62');
        this.ellipse(x + 0.18, z - 0.44, 0.34, 0.32, '#4cc47c');
        this.ellipse(x * 0.74, z, 0.14, 0.17, '#dfa23d');
        this.ellipse(x * 0.74, z - 0.02, 0.08, 0.1, '#ffe680');
      }
    }

    for (const wallZ of [-4.08, 4.08]) {
      for (let i = 0; i <= 40; i++) {
        this.ellipse(
          -3.9 + i * 0.195,
          wallZ + Math.sin((i / 40) * Math.PI) * 0.34,
          0.075,
          0.08,
          i % 3 === 0 ? '#f43f8e' : i % 2 === 0 ? '#ffb72b' : '#f97316',
        );
      }
    }

    for (const [x, z] of CELLS) {
      c.fillStyle = '#875340';
      c.beginPath();
      c.roundRect(x - 0.48, z - 0.48, 0.96, 0.96, 0.08);
      c.fill();
      c.fillStyle = '#f4e3c5';
      c.beginPath();
      c.roundRect(x - 0.44, z - 0.43, 0.88, 0.86, 0.06);
      c.fill();
      c.lineWidth = 0.015;
      this.ellipse(x, z, 0.4, 0.4, '#e2b15b', true);
    }

    if (s.sim.eastGateOpen) {
      for (let x = -3; x <= 3; x++) {
        c.lineWidth = 0.045;
        this.ellipse(x, 0, 0.32, 0.32, x < 0 ? GULAL_INKS[(x + 3) % 4] : INKS[1], true);
      }
    }

    if (s.chapter.roles.includes('onam')) {
      c.globalAlpha = 0.36 + Math.sin(t * 2) * 0.06;
      c.fillStyle = '#2dd4bf';
      c.fillRect(-0.38, 0.2, 0.76, 2.85);
      c.globalAlpha = 1;
      for (let i = 0; i < 6; i++) {
        this.line(
          [
            [-0.26, 0.45 + i * 0.42],
            [0, 0.47 + i * 0.42 + Math.sin(t * 2 + i) * 0.03],
            [0.26, 0.45 + i * 0.42],
          ],
          '#a7f3d0',
          0.02,
        );
      }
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
      if (i === 0) {
        for (let j = 0; j < 12; j++) {
          this.ellipse(x + Math.cos(j * 2.4) * 0.15, z + Math.sin(j * 2.4) * 0.15, 0.08, 0.065, GULAL_INKS[j % 4]);
        }
      }
      if (i === 1) {
        this.ellipse(x, z, 0.22, 0.15, '#dfa23d');
        this.ellipse(x, z - 0.08, 0.08, 0.18, '#ffe885');
      }
      if (i === 2) {
        this.line(
          [
            [x, z + 0.12],
            [x, z - 0.68],
          ],
          '#26b6d8',
          0.07,
        );
      }
      if (i === 3) {
        for (let j = 0; j < 36; j++) {
          this.ellipse(
            x + Math.cos(j * 2.4) * (0.12 + (j % 4) * 0.055),
            z + Math.sin(j * 2.4) * (0.12 + (j % 4) * 0.055),
            0.06,
            0.05,
            j % 3 === 0 ? '#fbbf24' : j % 2 === 0 ? '#f43f8e' : '#34d399',
          );
        }
      }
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
      for (const north of [false, true]) {
        const z = north ? -2 : 3.85;
        c.setLineDash([0.04, 0.13]);
        this.line(
          [
            [3, 0],
            [0, z],
          ],
          '#ffe07d',
          0.03,
        );
        c.setLineDash([]);
      }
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
      this.line(
        [
          [2.78, s.sim.mirrorDirection === 'north' ? -0.22 : 0.22],
          [3.22, s.sim.mirrorDirection === 'north' ? 0.22 : -0.22],
        ],
        '#fff3b8',
        0.1,
      );
    }

    if (s.chapter.roles.includes('sankranti')) {
      const z = s.sim.kiteLine === 'long' ? 2 : 0.8;
      c.globalAlpha = 0.28;
      this.ellipse(0, z, 0.22, s.sim.kiteLine === 'long' ? 0.45 : 0.22, '#0f3b4a');
      c.globalAlpha = 1;
      const kx = 0.4 + Math.sin(t) * 0.14;
      const kz = -3.55;
      this.line(
        Array.from({ length: 20 }, (_, i) => [kx + Math.sin(t * 3 - i * 0.5) * i * 0.014, kz + i * 0.06]),
        '#ffc857',
        0.03,
      );
      c.fillStyle = INKS[2];
      c.beginPath();
      c.moveTo(kx, kz - 0.32);
      c.lineTo(kx + 0.26, kz);
      c.lineTo(kx, kz + 0.32);
      c.lineTo(kx - 0.26, kz);
      c.closePath();
      c.fill();
      if (s.chapter.hasKiteLine) {
        for (const [idx, x] of [-0.34, 0.34].entries()) {
          this.line(
            [
              [x, -3],
              [x, -3.6],
            ],
            '#e6b865',
            0.04,
          );
          c.fillStyle = idx === 0 ? '#2ec7f6' : '#ffb72b';
          c.beginPath();
          c.moveTo(x, -3.6);
          c.lineTo(x + 0.3, -3.52 + Math.sin(t * 4) * 0.05);
          c.lineTo(x, -3.4);
          c.fill();
        }
      }
    }

    GATES.forEach(([x, z], i) => {
      c.save();
      c.translate(x, z);
      if (i === 0) c.rotate(Math.PI / 2);
      const open = [s.sim.eastGateOpen, s.sim.northGateOpen, s.sim.southGateOpen][i];
      if (this.pulses[i] > 0) {
        c.globalAlpha = this.pulses[i] * 0.45;
        this.ellipse(0, 0, 0.58, 0.32, '#ff4d30');
        c.globalAlpha = 1;
      }
      const color = this.pulses[i] > 0 ? '#ff4d30' : open ? '#5eead4' : '#f4a261';
      for (const side of [-1, 1]) this.ellipse(side * 0.45, 0, 0.07, 0.1, color);
      if (!open) {
        this.line(
          [
            [-0.45, 0],
            [0.45, 0],
          ],
          color,
          0.08,
        );
        for (let j = -2; j <= 2; j++) {
          this.line(
            [
              [j * 0.15, -0.14],
              [j * 0.15, 0.14],
            ],
            color,
            0.04,
          );
        }
      } else {
        this.line(
          [
            [-0.45, 0],
            [-0.45, -0.32],
          ],
          color,
          0.055,
        );
        this.line(
          [
            [0.45, 0],
            [0.45, -0.32],
          ],
          color,
          0.055,
        );
      }
      c.restore();
    });

    if (s.sim.actors.onam?.atStation) {
      for (let i = 0; i < 3; i++) {
        const p = reduced ? i / 3 : (t * 0.45 + i / 3) % 1;
        c.globalAlpha = 1 - p;
        c.lineWidth = 0.032;
        this.ellipse(0, 3, 0.42 + p * 0.65, 0.42 + p * 0.65, '#ffc457', true);
      }
    }
    c.globalAlpha = 1;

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

    if (s.phase === 'playing' || s.phase === 'title') {
      const target = nextMoveTarget(s);
      c.lineWidth = 0.05;
      this.ellipse(target.x, target.z, 0.39, 0.39, '#ffd56b', true);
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
      if (actor.role === 'onam' && z > 0.3) {
        c.fillStyle = '#d99b38';
        c.fillRect(x - 0.18, zy - 0.14, 0.36, 0.32);
      }
      c.fillStyle = ink;
      c.beginPath();
      c.roundRect(x - 0.14, zy - 0.52, 0.28, 0.44, 0.13);
      c.fill();
      this.line(
        [
          [x + 0.1, zy - 0.42],
          [x + 0.24 + Math.sin(t * 4.5 + i) * 0.07, zy - 0.16],
        ],
        '#ffe6b3',
        0.085,
      );
      this.ellipse(x, zy - 0.62, 0.125, 0.14, '#f3c393');
      c.globalAlpha = 1;
      c.fillStyle = '#fff6dc';
      c.font = 'bold .18px sans-serif';
      c.textAlign = 'center';
      if (actor.isActive || actor.isEcho) c.fillText(`${['✿', '☼', '◇', '❋'][i]} ${actor.role.toUpperCase()}`, x, zy - 0.9);
      if (actor.isEcho) {
        c.font = '.13px sans-serif';
        c.fillStyle = ink;
        c.fillText('ECHO', x, zy - 1.1);
      }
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
