import type { SimulationSnapshot } from '../game/state.ts';

export interface ViewQualityOptions {
  readonly lowQuality: boolean;
  readonly reducedMotion: boolean;
}

export interface CourtyardRenderer {
  readonly mode: 'webgl2' | 'canvas2d';
  update(snapshot: SimulationSnapshot, dtSeconds: number): void;
  resize(width: number, height: number): void;
  setQuality(options: ViewQualityOptions): void;
  dispose(): void;
}
