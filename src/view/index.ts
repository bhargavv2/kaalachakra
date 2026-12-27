import type { CourtyardRenderer, ViewQualityOptions } from './types.ts';
import { CourtyardScene } from './scene.ts';
import { Fallback2DRenderer } from './fallback2d.ts';

export function createCourtyardRenderer(container: HTMLElement, options: ViewQualityOptions): CourtyardRenderer {
  const canvas = document.createElement('canvas');
  let context: WebGL2RenderingContext | null = null;
  try {
    context = canvas.getContext('webgl2', { antialias: !options.lowQuality, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
    if (context) return new CourtyardScene(container, options, canvas, context);
  } catch {
    // A separate canvas is required after an unsuccessful WebGL initialization.
  }
  try { context?.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* Context may already be lost. */ }
  canvas.remove();
  return new Fallback2DRenderer(container, options);
}
export type { CourtyardRenderer, ViewQualityOptions } from './types.ts';
