/// <reference types="vite/client" />
import './ui/styles.css';
import { SoundEngine } from './audio/soundEngine.ts';
import { ArcadeController } from './game/arcadeController.ts';
import type { GameId } from './game/types.ts';
import { ArcadeHUD } from './ui/hud.ts';
import { Backdrop3D } from './view/backdrop3d.ts';
import { createArcadeRenderer } from './view/index.ts';

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) throw new Error('KAALACHAKRA requires #app root.');

const backdrop = document.createElement('div');
backdrop.className = 'festival-backdrop';
backdrop.setAttribute('aria-hidden', 'true');
backdrop.innerHTML =
  (['holi', 'diwali', 'sankranti', 'onam'] as const)
    .map(
      (game) =>
        `<div class="bg-layer bg-${game}" style="background-image:url('./backgrounds/${game}.jpg')"></div>`,
    )
    .join('') + '<div class="bg-scrim"></div>';
app.append(backdrop);

const stage = document.createElement('div');
stage.className = 'canvas-stage';
stage.setAttribute('role', 'region');
stage.setAttribute('aria-label', 'KAALACHAKRA interactive festival 3D arena');
app.append(stage);

const sound = new SoundEngine();
const controller = new ArcadeController({ soundEngine: sound });

const motionPref = window.matchMedia('(prefers-reduced-motion: reduce)');
if (motionPref.matches) controller.setReducedMotion(true);

let snapshot = controller.getSnapshot();
let lowQuality = false;
let spotlightGame: GameId = 'holi';
let disposed = false;

const backdrop3d = new Backdrop3D(backdrop, {
  lowQuality,
  reducedMotion: snapshot.save.reducedMotion || motionPref.matches,
});
if (backdrop3d.active) {
  backdrop.dataset.mode3d = 'true';
}

const renderer = createArcadeRenderer(stage, {
  lowQuality,
  reducedMotion: snapshot.save.reducedMotion || motionPref.matches,
});

if (renderer.mode === 'canvas2d') {
  const notice = document.createElement('p');
  notice.className = 'fallback-notice';
  notice.textContent = 'Simplified view · WebGL2 unavailable';
  app.append(notice);
}

const updateQuality = (): void => {
  const opts = {
    lowQuality,
    reducedMotion: snapshot.save.reducedMotion || motionPref.matches,
  };
  renderer.setQuality(opts);
  backdrop3d.setQuality(opts);
};

const hud = new ArcadeHUD(app, controller, {
  onQualityChange(val) {
    lowQuality = val;
    updateQuality();
  },
  onSpotlightChange(game) {
    spotlightGame = game;
  },
});

const unsubscribe = controller.subscribe((next) => {
  const motionChanged = snapshot.save.reducedMotion !== next.save.reducedMotion;
  snapshot = next;
  if (motionChanged) updateQuality();
});

const resize = (): void => {
  const { width, height } = stage.getBoundingClientRect();
  if (width > 0 && height > 0) renderer.resize(width, height);
  backdrop3d.resize(window.innerWidth, window.innerHeight);
};
const observer = new ResizeObserver(resize);
observer.observe(stage);
window.addEventListener('resize', resize);
motionPref.addEventListener('change', updateQuality);
resize();

// Interactive Canvas Pointer / Swipe / Drag
let pointerDownOnStage = false;
let swipeStartX = 0;
let swipedThisGesture = false;

stage.addEventListener('pointerdown', (ev) => {
  sound.unlock();
  pointerDownOnStage = true;
  swipeStartX = ev.clientX;
  swipedThisGesture = false;

  if (snapshot.activeGame === 'holi' || snapshot.activeGame === 'diwali') {
    const pt = renderer.pickGroundPoint(ev.clientX, ev.clientY);
    if (pt) controller.handleWorldClick(pt.x, pt.z);
  } else if (snapshot.activeGame === 'sankranti') {
    const rect = stage.getBoundingClientRect();
    const nx = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const ny = ((ev.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1;
    controller.setPointerDrag(true, nx, ny);
  }
});

window.addEventListener('pointermove', (ev) => {
  if (backdrop3d.active && window.innerWidth > 0 && window.innerHeight > 0) {
    backdrop3d.onPointerMove(
      (ev.clientX / window.innerWidth) * 2 - 1,
      (ev.clientY / window.innerHeight) * 2 - 1,
    );
  }
  if (!pointerDownOnStage) return;
  if (snapshot.activeGame === 'sankranti') {
    const rect = stage.getBoundingClientRect();
    const nx = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const ny = ((ev.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1;
    controller.setPointerDrag(true, nx, ny);
  } else if (snapshot.activeGame === 'onam' && !swipedThisGesture) {
    const dx = ev.clientX - swipeStartX;
    if (Math.abs(dx) >= 28) {
      swipedThisGesture = true;
      controller.steerOnam(dx > 0 ? 1 : -1);
    }
  }
});

const stopDrag = (): void => {
  if (!pointerDownOnStage) return;
  pointerDownOnStage = false;
  swipedThisGesture = false;
  controller.setPointerDrag(false);
};
window.addEventListener('pointerup', stopDrag);
window.addEventListener('pointercancel', stopDrag);

app.addEventListener('pointerdown', () => sound.unlock());
app.addEventListener('keydown', () => sound.unlock());
controller.mount();

let lastTs: number | null = null;
let rafId = 0;
const renderLoop = (ts: number): void => {
  if (disposed) return;
  const dt = lastTs === null ? 0 : Math.min(0.1, Math.max(0, (ts - lastTs) / 1000));
  lastTs = ts;
  backdrop3d.update(snapshot.phase, snapshot.activeGame, dt, spotlightGame);
  renderer.update(snapshot, dt);
  rafId = requestAnimationFrame(renderLoop);
};
rafId = requestAnimationFrame(renderLoop);

function destroy(): void {
  if (disposed) return;
  disposed = true;
  cancelAnimationFrame(rafId);
  observer.disconnect();
  window.removeEventListener('resize', resize);
  unsubscribe();
  hud.destroy();
  controller.destroy();
  backdrop3d.dispose();
  renderer.dispose();
}
if (import.meta.hot) import.meta.hot.dispose(destroy);
