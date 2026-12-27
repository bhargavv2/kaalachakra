import type { CourtyardRenderer, ViewQualityOptions } from './types.ts';
import type { SimulationSnapshot } from '../game/state.ts';
import { ActorMotion, CELLS, COLORS, GATES, ROLES, clamp, frameDelta } from './effects.ts';

const INKS = COLORS.map(n => `#${n.toString(16).padStart(6, '0')}`);
const BACKGROUNDS = [[51, 43, 66], [57, 48, 64], [37, 59, 72], [38, 62, 57]];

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
  private powder = Array.from({ length: 100 }, () => ({ x: 0, z: 0, vx: 0, vz: 0, life: 0, color: 0 }));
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
    const c = this.ctx; c.beginPath(); c.ellipse(x, z, rx, rz, 0, 0, Math.PI * 2);
    if (stroke) { c.strokeStyle = color; c.stroke(); } else { c.fillStyle = color; c.fill(); }
  }
  private line(points: number[][], color: string, width: number): void {
    const c = this.ctx; c.beginPath(); points.forEach(([x, z], i) => i ? c.lineTo(x, z) : c.moveTo(x, z));
    c.strokeStyle = color; c.lineWidth = width; c.stroke();
  }

  update(s: SimulationSnapshot, dt: number): void {
    if (this.disposed) return;
    this.snapshot = s; dt = frameDelta(dt);
    const reduced = this.options.reducedMotion || s.reducedMotion;
    if (!reduced && s.phase !== 'paused') this.time += dt;
    const key = s.phase === 'finale' ? 'finale' : s.sim.activeRole;
    if (key !== this.paletteKey) {
      this.paletteKey = key; this.paletteFrom = [...this.palette]; this.transition = 0;
      this.paletteTarget = key === 'finale' ? [65, 64, 78] : BACKGROUNDS[ROLES.indexOf(s.sim.activeRole)];
    }
    this.transition = Math.min(1, this.transition + dt / .35);
    const p = this.transition * this.transition * (3 - 2 * this.transition);
    this.palette = this.paletteFrom.map((v, i) => v + (this.paletteTarget[i] - v) * p);
    if (s.sim !== this.lastSim) {
      if (this.lastSim && (s.sim.tick < this.lastSim.tick || s.sim.activeRole !== this.lastSim.activeRole)) this.powder.forEach(particle => { particle.life = 0; });
      if (s.phase !== 'rewinding') for (const event of s.sim.events) {
        if (event.type === 'gate_blocked') {
          const i = GATES.findIndex(g => g[0] === event.cell[0] && g[1] === event.cell[1]); if (i >= 0) this.pulses[i] = 1;
        }
        if ((event.type === 'step' || event.type === 'station_entered') && event.role === 'holi' && !reduced) {
          const pos = event.type === 'step' ? event.to : event.cell;
          for (let j = 0; j < (this.options.lowQuality ? 10 : 24); j++) {
            const n = this.cursor++, particle = this.powder[n % this.powder.length], a = n * 2.4;
            Object.assign(particle, { x: pos[0], z: pos[1], vx: Math.cos(a) * .7, vz: Math.sin(a) * .7, life: 1, color: n % 4 });
          }
        }
      }
      this.lastSim = s.sim;
    }
    this.pulses = this.pulses.map(v => Math.max(0, v - dt * 2));
    this.powder.forEach(particle => { particle.life -= dt; particle.x += particle.vx * dt; particle.z += particle.vz * dt; });
    this.draw(s, reduced);
  }

  private draw(s: SimulationSnapshot, reduced: boolean): void {
    const c = this.ctx, t = this.time;
    const ratio = Math.min(globalThis.devicePixelRatio || 1, this.options.lowQuality ? 1 : 1.5);
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    c.globalAlpha = 1; c.fillStyle = `rgb(${this.palette.map(Math.round).join(',')})`; c.fillRect(0, 0, this.width, this.height);
    c.translate(this.width / 2, this.height / 2); c.scale(this.scale, this.scale * .79);
    c.fillStyle = '#755642'; c.fillRect(-4.3, -4.3, 8.6, 8.6);
    c.lineWidth = .13; c.strokeStyle = '#b79c76'; c.strokeRect(-4.15, -4.15, 8.3, 8.3);
    for (const sign of [-1, 1]) {
      for (let i = -4; i <= 4; i++) {
        c.fillStyle = '#cbb18a'; c.fillRect(i - .06, sign * 4.15 - .15, .12, .3); c.fillRect(sign * 4.15 - .15, i - .06, .3, .12);
      }
      for (const x of [-3, 0, 3]) {
        c.fillStyle = '#a4563d'; c.fillRect(x - 1.1, sign * 4.65 - .25, 2.2, .5);
        this.line([[x - 1.1, sign * 4.65], [x, sign * 4.65 - .2], [x + 1.1, sign * 4.65]], '#cf7950', .09);
      }
    }
    for (const x of [-3.45, 3.45]) for (const z of [-3.45, 3.45]) {
      this.ellipse(x, z, .34, .3, '#ba6848');
      this.ellipse(x, z - .23, .48, .38, '#355940'); this.ellipse(x + .18, z - .42, .32, .3, '#527951');
      this.ellipse(x * .77, z, .13, .16, '#d39c46'); this.ellipse(x * .77, z - .02, .07, .09, '#ffe2a0');
    }
    for (let i = 0; i <= 40; i++) this.ellipse(-3.9 + i * .195, -4.05 + Math.sin(i / 40 * Math.PI) * .35, .07, .075, i % 3 ? '#f5a528' : '#eb6d27');
    for (const [x, z] of CELLS) {
      c.fillStyle = '#dfc7a0'; c.beginPath();
      c.roundRect(x - .475, z - .475, .95, .95, .075); c.fill();
      c.fillStyle = '#b9a180'; c.beginPath(); c.roundRect(x - .435, z - .415, .87, .85, .055); c.fill();
      c.lineWidth = .009; this.ellipse(x, z, .4, .4, '#d5bd94', true);
    }
    if (s.sim.eastGateOpen) for (let x = -3; x <= 3; x++) {
      c.lineWidth = .035; this.ellipse(x, 0, .3, .3, x < 0 ? INKS[0] : INKS[1], true);
    }
    if (s.chapter.roles.includes('onam')) {
      c.globalAlpha = .25 + Math.sin(t * 2) * .05; c.fillStyle = '#58d5bb'; c.fillRect(-.34, .2, .68, 2.9); c.globalAlpha = 1;
      for (let i = 0; i < 8; i++) this.line([[-.24, .4 + i * .33], [0, .42 + i * .33 + Math.sin(t * 2 + i) * .025], [.24, .4 + i * .33]], '#87d8bf', .014);
    }
    const stations = [[-3, 0], [3, 0], [0, -3], [0, 3]];
    stations.forEach(([x, z], i) => {
      this.ellipse(x, z, .4, .4, '#e2c18b'); this.ellipse(x, z, .33, .33, INKS[i]); this.ellipse(x, z, .26, .26, '#735144');
      if (i === 0) for (let j = 0; j < 12; j++) this.ellipse(x + Math.cos(j * 2.4) * .15, z + Math.sin(j * 2.4) * .15, .075, .06, INKS[j % 4]);
      if (i === 1) { this.ellipse(x, z, .2, .14, '#d6a34d'); this.ellipse(x, z - .08, .07, .16, '#ffe7a1'); }
      if (i === 2) this.line([[x, z + .12], [x, z - .65]], '#c99a4b', .06);
      if (i === 3) for (let j = 0; j < 32; j++) this.ellipse(x + Math.cos(j * 2.4) * (.12 + j % 4 * .055), z + Math.sin(j * 2.4) * (.12 + j % 4 * .055), .055, .045, j % 2 ? '#ffc457' : '#ec84a2');
    });
    c.lineWidth = .03; this.ellipse(0, 0, .44, .44, '#dcb77b');
    const litCount = s.progress.completedChapters.includes(3) ? 4 : s.progress.completedChapters.length;
    for (let i = 0; i < 4; i++) {
      c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, .38, i * Math.PI / 2 + .05, (i + 1) * Math.PI / 2 - .05); c.closePath();
      c.globalAlpha = s.phase === 'finale' || i < litCount ? 1 : .25; c.fillStyle = INKS[i]; c.fill();
    }
    c.globalAlpha = 1;
    if (s.chapter.hasMirror) {
      for (const north of [false, true]) {
        const z = north ? -2 : 3.9;
        c.setLineDash([.035, .13]); this.line([[3, 0], [0, z]], '#e7c779', .025); c.setLineDash([]);
      }
      const z = s.sim.mirrorDirection === 'north' ? -2 : 3.9;
      c.globalAlpha = s.sim.actors.diwali?.atStation ? .28 : .12;
      c.fillStyle = '#ffdb7e'; c.beginPath(); c.moveTo(3, 0); c.lineTo(-.4, z); c.lineTo(.4, z); c.closePath(); c.fill(); c.globalAlpha = 1;
      this.line([[2.8, s.sim.mirrorDirection === 'north' ? -.2 : .2], [3.2, s.sim.mirrorDirection === 'north' ? .2 : -.2]], '#fff0b3', .09);
    }
    if (s.chapter.roles.includes('sankranti')) {
      const z = s.sim.kiteLine === 'long' ? 2 : .8;
      c.globalAlpha = .25; this.ellipse(0, z, .18, s.sim.kiteLine === 'long' ? .4 : .2, '#18392f'); c.globalAlpha = 1;
      const kx = .4 + Math.sin(t) * .12, kz = -3.55;
      this.line(Array.from({ length: 20 }, (_, i) => [kx + Math.sin(t * 3 - i * .5) * i * .012, kz + i * .06]), '#f4c773', .025);
      c.fillStyle = INKS[2]; c.beginPath(); c.moveTo(kx, kz - .3); c.lineTo(kx + .24, kz); c.lineTo(kx, kz + .3); c.lineTo(kx - .24, kz); c.closePath(); c.fill();
      if (s.chapter.hasKiteLine) for (const x of [-.32, .32]) {
        this.line([[x, -3], [x, -3.6]], '#dec18a', .035);
        c.fillStyle = '#65d3f2'; c.beginPath(); c.moveTo(x, -3.6); c.lineTo(x + .27, -3.52 + Math.sin(t * 4) * .05); c.lineTo(x, -3.4); c.fill();
      }
    }
    GATES.forEach(([x, z], i) => {
      c.save(); c.translate(x, z); if (i === 0) c.rotate(Math.PI / 2);
      const open = [s.sim.eastGateOpen, s.sim.northGateOpen, s.sim.southGateOpen][i];
      if (this.pulses[i] > 0) { c.globalAlpha = this.pulses[i] * .4; this.ellipse(0, 0, .55, .3, '#ff6438'); c.globalAlpha = 1; }
      const color = this.pulses[i] > 0 ? '#ff6438' : open ? '#8ae3bb' : '#df9c51';
      for (const side of [-1, 1]) this.ellipse(side * .44, 0, .06, .09, color);
      if (!open) { this.line([[-.44, 0], [.44, 0]], color, .075); for (let j = -2; j <= 2; j++) this.line([[j * .15, -.13], [j * .15, .13]], color, .035); }
      else { this.line([[-.44, 0], [-.44, -.3]], color, .05); this.line([[.44, 0], [.44, -.3]], color, .05); }
      c.restore();
    });
    if (s.sim.actors.onam?.atStation) for (let i = 0; i < 3; i++) {
      const p = reduced ? i / 3 : (t * .4 + i / 3) % 1;
      c.globalAlpha = 1 - p; c.lineWidth = .025; this.ellipse(0, 3, .4 + p * .6, .4 + p * .6, '#ffce6c', true);
    }
    c.globalAlpha = 1;
    if (!reduced) for (const particle of this.powder) if (particle.life > 0) { c.globalAlpha = particle.life * .7; this.ellipse(particle.x, particle.z, .06, .06, INKS[particle.color]); }
    c.globalAlpha = 1;
    c.beginPath(); c.arc(0, 0, .66, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(s.sim.heldWinTicks / 120)); c.lineWidth = .055; c.strokeStyle = '#ffedaa'; c.stroke();
    const actors = s.sim.actorList.map(actor => ({ actor, pos: this.motion.position(actor, s) })).sort((a, b) => a.pos[1] - b.pos[1]);
    for (const { actor, pos: [x, z] } of actors) {
      const i = ROLES.indexOf(actor.role), ink = INKS[i];
      c.globalAlpha = .25; this.ellipse(x, z, .22, .13, '#201b24');
      c.globalAlpha = actor.isEcho ? .5 : actor.isActive ? 1 : .3;
      c.lineWidth = .025; if (actor.isActive || actor.isEcho) this.ellipse(x, z, .25, .2, ink, true);
      c.fillStyle = ink; c.beginPath(); c.roundRect(x - .12, z - .48, .24, .4, .12); c.fill();
      this.line([[x + .08, z - .4], [x + .2 + Math.sin(t * 4 + i) * .06, z - .15]], '#ffe6b3', .075);
      this.ellipse(x, z - .57, .11, .13, '#f0bd8b');
      c.globalAlpha = 1; c.fillStyle = '#fff0d5'; c.font = 'bold .16px sans-serif'; c.textAlign = 'center';
      if (actor.isActive || actor.isEcho) c.fillText(`${['✿', '☼', '◇', '❋'][i]} ${actor.role.toUpperCase()}`, x, z - .84);
      if (actor.isEcho) { c.font = '.12px sans-serif'; c.fillStyle = ink; c.fillText('ECHO', x, z - 1.02); }
    }
  }

  resize(width: number, height: number): void {
    if (this.disposed) return;
    this.width = Math.max(1, width); this.height = Math.max(1, height);
    const ratio = Math.min(globalThis.devicePixelRatio || 1, this.options.lowQuality ? 1 : 1.5);
    this.canvas.width = Math.round(this.width * ratio); this.canvas.height = Math.round(this.height * ratio);
    this.scale = Math.min(this.width / 11, this.height / 13.4);
    if (this.snapshot) this.draw(this.snapshot, this.options.reducedMotion || this.snapshot.reducedMotion);
  }
  setQuality(options: ViewQualityOptions): void { this.options = options; this.resize(this.width, this.height); }
  dispose(): void {
    if (this.disposed) return; this.disposed = true; this.canvas.remove(); this.canvas.width = this.canvas.height = 1; this.snapshot = null; this.lastSim = null;
  }
}
