import { ArcadeScene3D } from './arcadeScene.ts';
import { Fallback2DRenderer } from './fallback2d.ts';
import type { ArcadeRenderer, ViewQualityOptions } from './types.ts';

export type { ArcadeRenderer, ViewQualityOptions, WorldPoint } from './types.ts';

export function createArcadeRenderer(
  container: HTMLElement,
  options: ViewQualityOptions,
): ArcadeRenderer {
  if (typeof WebGL2RenderingContext !== 'undefined') {
    const canvas = document.createElement('canvas');
    let context: WebGL2RenderingContext | null = null;
    try {
      context = canvas.getContext('webgl2', {
        antialias: !options.lowQuality,
        alpha: true,
        premultipliedAlpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      context = null;
    }
    if (context) {
      try {
        return new ArcadeScene3D(container, options, canvas, context);
      } catch {
        canvas.remove();
      }
    } else {
      canvas.remove();
    }
  }
  return new Fallback2DRenderer(container, options);
}
