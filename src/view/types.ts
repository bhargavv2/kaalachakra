import type { ArcadeSnapshot } from '../game/types.ts';

export interface ViewQualityOptions {
  readonly reducedMotion: boolean;
  readonly lowQuality: boolean;
}

export interface WorldPoint {
  readonly x: number;
  readonly z: number;
}

export interface ArcadeRenderer {
  readonly mode: 'webgl2' | 'canvas2d';
  update(snapshot: ArcadeSnapshot, dtSeconds: number): void;
  resize(width: number, height: number): void;
  setQuality(options: ViewQualityOptions): void;
  pickGroundPoint(clientX: number, clientY: number): WorldPoint | null;
  dispose(): void;
}
