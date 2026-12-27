/// <reference types="vite/client" />
import "./ui/styles.css";
import { SoundEngine } from "./audio/soundEngine.ts";
import { GameController } from "./game/controller.ts";
import type { RoleId } from "./game/state.ts";
import { GameHUD } from "./ui/hud.ts";
import { Backdrop3D } from "./view/backdrop3d.ts";
import { createCourtyardRenderer } from "./view/index.ts";

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) throw new Error("KAALACHAKRA requires an #app mount point.");

const backdrop = document.createElement("div");
backdrop.className = "festival-backdrop";
backdrop.setAttribute("aria-hidden", "true");
backdrop.innerHTML =
  (["holi", "diwali", "sankranti", "onam"] as const)
    .map(
      (role) =>
        `<div class="bg-layer bg-${role}" style="background-image:url('./backgrounds/${role}.jpg')"></div>`,
    )
    .join("") + '<div class="bg-scrim"></div>';
app.append(backdrop);

const stage = document.createElement("div");
stage.className = "canvas-stage";
stage.tabIndex = 0;
stage.setAttribute("role", "region");
stage.setAttribute(
  "aria-label",
  "Festival courtyard. Use arrow keys or WASD to move.",
);
app.append(stage);

const sound = new SoundEngine();
const controller = new GameController({ soundEngine: sound });
const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
if (motionPreference.matches) controller.setReducedMotion(true);
let snapshot = controller.getSnapshot();
let lowQuality = false;
let titleVisible = snapshot.phase === "title";
let spotlightRole: RoleId = "holi";
let disposed = false;

const backdrop3d = new Backdrop3D(backdrop, {
  lowQuality,
  reducedMotion: snapshot.reducedMotion || motionPreference.matches,
});
if (backdrop3d.active) {
  backdrop.dataset.mode3d = "true";
}

const renderer = createCourtyardRenderer(stage, {
  lowQuality,
  reducedMotion: snapshot.reducedMotion || motionPreference.matches,
});

if (renderer.mode === "canvas2d") {
  const notice = document.createElement("p");
  notice.className = "fallback-notice";
  notice.textContent = "Simplified view · WebGL2 unavailable";
  app.append(notice);
}

const updateQuality = (): void => {
  const opts = {
    lowQuality,
    reducedMotion: snapshot.reducedMotion || motionPreference.matches,
  };
  renderer.setQuality(opts);
  backdrop3d.setQuality(opts);
};
const hud = new GameHUD(app, controller, {
  onQualityChange(value) {
    lowQuality = value;
    updateQuality();
  },
  onTitleChange(value) {
    titleVisible = value;
    if (value) sound.setPaused(true);
  },
  onSpotlightChange(role) {
    spotlightRole = role;
  },
});
const unsubscribe = controller.subscribe((next) => {
  const motionChanged = snapshot.reducedMotion !== next.reducedMotion;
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
window.addEventListener("resize", resize);
motionPreference.addEventListener("change", updateQuality);
resize();

const onPointerMove = (event: PointerEvent): void => {
  if (!backdrop3d.active || window.innerWidth === 0 || window.innerHeight === 0) return;
  const nx = (event.clientX / window.innerWidth) * 2 - 1;
  const ny = (event.clientY / window.innerHeight) * 2 - 1;
  backdrop3d.onPointerMove(nx, ny);
};
window.addEventListener("pointermove", onPointerMove, { passive: true });

// Route gameplay shortcuts only while the courtyard is active. Native controls
// retain Space, arrows, and Enter for keyboard navigation in every overlay.
const onKeyDown = (event: KeyboardEvent): void => {
  if (event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented)
    return;
  const playing =
    snapshot.phase === "playing" && !titleVisible && !hud.isTitleVisible;
  if (!playing) {
    if (
      event.code === "Escape" &&
      snapshot.phase === "paused" &&
      !hud.isTitleVisible
    )
      controller.resume();
    return;
  }
  const target = event.target instanceof Element ? event.target : null;
  if (target?.closest('input, textarea, select, [contenteditable="true"]'))
    return;
  if (
    event.code === "Space" &&
    target?.closest("button, summary") &&
    !target?.closest(".dpad, .wait, .interact")
  )
    return;
  if (event.code === "Space" || event.code.startsWith("Arrow"))
    event.preventDefault();
  if (
    event.code === "Space" &&
    (!snapshot.sim.actors[snapshot.sim.activeRole]?.atStation ||
      snapshot.sim.activeRoleIndex === snapshot.chapter.roles.length - 1 ||
      (snapshot.sim.activeRole === "diwali" &&
        snapshot.chapter.hasMirror &&
        snapshot.sim.mirrorDirection !== "north") ||
      (snapshot.sim.activeRole === "sankranti" &&
        snapshot.chapter.hasKiteLine &&
        snapshot.sim.kiteLine !== "long"))
  )
    return;
  if (event.code === "Period") {
    event.preventDefault();
    if (!event.repeat) {
      controller.clearInputs();
      controller.queueCommand(".");
    }
    return;
  }
  if (/^(Arrow(Up|Down|Left|Right)|Key[WASD])$/.test(event.code))
    stage.focus({ preventScroll: true });
  controller.handleKeyDown(event);
};
const unlockSound = (): void => {
  sound.unlock();
};
app.addEventListener("pointerdown", unlockSound);
app.addEventListener("keydown", unlockSound);
controller.mount();
// The controller owns its loop and lifecycle; the UI narrows its keydown scope.
window.removeEventListener("keydown", controller.handleKeyDown);
window.addEventListener("keydown", onKeyDown);

let lastTimestamp: number | null = null;
let frameId = 0;
const frame = (timestamp: number): void => {
  if (disposed) return;
  const dt =
    lastTimestamp === null
      ? 0
      : Math.min(0.1, Math.max(0, (timestamp - lastTimestamp) / 1000));
  lastTimestamp = timestamp;
  backdrop3d.update(
    snapshot.phase,
    snapshot.sim.activeRole,
    titleVisible || hud.isTitleVisible,
    dt,
    spotlightRole,
  );
  renderer.update(snapshot, dt);
  frameId = requestAnimationFrame(frame);
};
frameId = requestAnimationFrame(frame);

function destroy(): void {
  if (disposed) return;
  disposed = true;
  cancelAnimationFrame(frameId);
  observer.disconnect();
  window.removeEventListener("resize", resize);
  window.removeEventListener("pointermove", onPointerMove);
  window.removeEventListener("keydown", onKeyDown);
  window.removeEventListener("pagehide", onPageHide);
  motionPreference.removeEventListener("change", updateQuality);
  app?.removeEventListener("pointerdown", unlockSound);
  app?.removeEventListener("keydown", unlockSound);
  unsubscribe();
  hud.destroy();
  controller.destroy();
  backdrop3d.dispose();
  renderer.dispose();
  app?.replaceChildren();
}
function onPageHide(event: PageTransitionEvent): void {
  if (event.persisted) {
    controller.pause();
    return;
  }
  destroy();
}
window.addEventListener("pagehide", onPageHide);
if (import.meta.hot) import.meta.hot.dispose(destroy);
