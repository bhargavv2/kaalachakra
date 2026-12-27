import { GameController } from "../game/controller.ts";
import { CHAPTER_IDS, CHAPTERS, ROLE_METADATA, computeNextMovePlan } from "../game/levels.ts";
import {
  SLOTS_PER_TAKE,
  TOTAL_TICKS,
  WIN_HOLD_TICKS,
  type ChapterId,
  type Direction,
  type RoleId,
  type SimulationSnapshot,
} from "../game/state.ts";
import { festivalObject3D, icon } from "./icons.ts";

interface HUDOptions {
  onQualityChange?: (lowQuality: boolean) => void;
  onTitleChange?: (visible: boolean) => void;
  onSpotlightChange?: (role: RoleId) => void;
}

const FESTIVAL_LORE: Readonly<Record<RoleId, { season: string; power: string }>> = {
  holi: {
    season: "Spring · Rangwali Gulal",
    power: "Collects gulal bowls and opens the East Gate from the west circle.",
  },
  diwali: {
    season: "Autumn · Festival of Lamps",
    power: "Gathers golden diyas and rotates the brass mirror North (E).",
  },
  sankranti: {
    season: "Winter · Kite Harvest Sky",
    power: "Rewinds firki spools and extends the kite shadow South (E).",
  },
  onam: {
    season: "Monsoon · Pookalam Boat",
    power: "Rows lotus blossoms across the reflection channel to seal harmony.",
  },
};

interface MoveCoaching {
  readonly hint: string;
  readonly stepBadge: string;
  readonly recommendedControl: Direction | "wait" | "interact" | "seal" | null;
}

const DIR_LABELS: Readonly<Record<Direction, { name: string; key: string; arrow: string }>> = {
  L: { name: "LEFT", key: "A", arrow: "←" },
  R: { name: "RIGHT", key: "D", arrow: "→" },
  U: { name: "UP", key: "W", arrow: "↑" },
  D: { name: "DOWN", key: "S", arrow: "↓" },
};

const button = (action: string, label: string, extra = ""): string =>
  `<button type="button" data-action="${action}" ${extra}>${label}</button>`;

export class GameHUD {
  readonly element = document.createElement("div");
  private snapshot: SimulationSnapshot;
  private selected: ChapterId;
  private spotlight: RoleId = "holi";
  private titleVisible = false;
  private awaitingContinue = false;
  private lowQuality = false;
  private renderKey = "";
  private unsubscribe: () => void;
  private abort = new AbortController();
  private pointers = new Map<number, Direction>();
  private pointerClicks = new WeakSet<HTMLButtonElement>();
  private returnFocus: HTMLElement | null = null;

  constructor(
    private container: HTMLElement,
    private controller: GameController,
    private options: HUDOptions = {},
  ) {
    this.snapshot = controller.getSnapshot();
    this.selected = this.snapshot.chapter.id;
    this.element.className = "game-ui";
    container.append(this.element);
    const signal = this.abort.signal;
    this.element.addEventListener("click", this.onClick, { signal });
    this.element.addEventListener("pointerdown", this.onPointerDown, { signal });
    this.element.addEventListener("pointerup", this.releasePointer, { signal });
    this.element.addEventListener("pointercancel", this.releasePointer, { signal });
    this.element.addEventListener("lostpointercapture", this.releasePointer, { signal });
    window.addEventListener("blur", this.releaseAll, { signal });
    this.element.addEventListener("keydown", this.trapFocus, { signal });
    this.unsubscribe = controller.subscribe((snapshot) => {
      this.snapshot = snapshot;
      this.render();
    });
  }

  get isTitleVisible(): boolean {
    return this.titleVisible || this.snapshot.phase === "title";
  }

  destroy(): void {
    this.releaseAll();
    this.unsubscribe();
    this.abort.abort();
    this.element.remove();
  }

  private settings(quality = false): string {
    const s = this.snapshot;
    return `<div class="settings" aria-label="Preferences">${button("mute", "Mute", `aria-label="Mute" aria-pressed="${s.muted}" title="Sound: ${s.muted ? "off" : "on"}"`)}${button("coach", "Guided", `aria-label="Guided" aria-pressed="${s.progress.coachEnabled}" title="Toggle move-by-move coach vs Pure Puzzle (+20% score)"`)}${button("motion", "Reduced Motion", `aria-label="Reduced Motion" aria-pressed="${s.reducedMotion}"`)}${quality ? button("quality", "Low Quality", `aria-label="Low Quality" aria-pressed="${this.lowQuality}"`) : ""}</div>`;
  }

  private title(): string {
    const lore = FESTIVAL_LORE[this.spotlight];
    const spotMeta = ROLE_METADATA[this.spotlight];
    return `<section class="sheet title-sheet" role="dialog" aria-modal="true" aria-labelledby="overlay-title"><div class="festival-showcase" aria-label="Festival 3D emblems">${(["holi", "diwali", "sankranti", "onam"] as const).map((r) => `<button type="button" data-action="preview-${r}" class="showcase-item" style="--role:${ROLE_METADATA[r].palette.primary}" aria-pressed="${this.spotlight === r}">${festivalObject3D(r)}<span>${ROLE_METADATA[r].name}</span></button>`).join("")}</div><p class="festival-lore" style="--role:${spotMeta.palette.primary}"><strong>${spotMeta.name} · ${lore.season}</strong> — ${lore.power}</p><p class="eyebrow">A courtyard outside time</p><h1 id="overlay-title">KAALACHAKRA</h1><p class="subtitle">Gather each festival’s offerings, weave echoes around the courtyard, and unite all four seasons.</p><div class="chapters" aria-label="Choose a chapter">${CHAPTER_IDS.map(
      (id) => {
        const done = this.snapshot.progress.completedChapters.includes(id);
        const stars = this.snapshot.progress.bestStars[id] ?? 0;
        const bestScore = this.snapshot.progress.bestScores[id] ?? 0;
        const chapter = CHAPTERS[id];
        const starText = stars > 0 ? ` · ${"★".repeat(stars)}${"☆".repeat(3 - stars)}` : "";
        const scoreText = bestScore > 0 ? ` · ${bestScore} pts` : "";
        return button(
          `chapter-${id}`,
          `<span class="chapter-row"><strong>${chapter.title}</strong><span class="chapter-icons">${chapter.roles.map((r) => icon(r)).join("")}</span></span><small>${done ? `Complete${starText}${scoreText}` : `${chapter.roles.length} echoes · 60s timer · offerings + gate puzzle`}</small>`,
          `class="chapter-card" aria-pressed="${this.selected === id}"`,
        );
      },
    ).join("")}</div>${this.settings()}${button("begin", "Begin", 'class="primary begin"')}<p class="byline">Developed by Bhargav Tanguturi</p></section>`;
  }

  private play(briefing = false): string {
    const { chapter, sim, sealedTapes } = this.snapshot;
    const role = ROLE_METADATA[sim.activeRole];
    const totalSeconds = Math.round(TOTAL_TICKS / 60);
    const totalRelics = chapter.relics[sim.activeRole]?.length ?? 0;
    const interaction =
      sim.activeRole === "diwali" && chapter.hasMirror
        ? "Rotate Mirror (E)"
        : sim.activeRole === "sankranti" && chapter.hasKiteLine
          ? "Extend Kite (E)"
          : "";
    const continueBanner = briefing
      ? `<section class="continue-bar glass" role="dialog" aria-modal="false" aria-label="Ready to play"><p><strong>Follow the glowing arrows</strong> toward each offering &amp; station column for every move.</p>${button("continue", "Continue", 'class="primary"')}</section>`
      : "";
    return `<div class="play-hud${briefing ? " briefing-active" : ""}"><header class="top-bar glass"><div class="identity"><span class="chapter-badge">Chapter ${["", "I", "II", "III"][chapter.id]}</span><span class="role-pill" style="--role:${role.palette.primary}"><i></i>${icon(sim.activeRole)}<span>You • ${role.name}</span></span></div><div class="coach-box"><span class="step-badge"></span><p class="instruction" role="status" aria-live="polite"></p></div><div class="utilities"><div class="stats-pills"><span class="relic-pill" aria-label="Offerings collected">Offerings <strong>0/${totalRelics}</strong></span><span class="score-pill" aria-label="Score">Score <strong>0</strong></span></div><span class="timer" aria-label="Time remaining">${totalSeconds.toFixed(1)}s</span>${button("mute", "Mute <kbd>M</kbd>", `aria-label="Mute" aria-pressed="${this.snapshot.muted}"`)}${button("pause", "Pause <kbd>Esc</kbd>", 'aria-label="Pause"')}</div></header><section class="timeline glass" aria-label="${totalSeconds}-second take timeline"><div class="timeline-label"><span>0s</span><span class="take-label">Echo Timeline · Role ${sim.activeRoleIndex + 1} of ${chapter.roles.length}</span><span>${totalSeconds}s</span></div><div class="time-track" role="progressbar" aria-label="Elapsed take time" aria-valuemin="0" aria-valuemax="${totalSeconds}"><div class="time-fill"></div></div><div class="echoes">${sealedTapes.map((tape) => `<div class="echo-row" style="--role:${ROLE_METADATA[tape.role].palette.primary}"><span>${ROLE_METADATA[tape.role].name}</span><div class="echo-track">${tape.arrivalSlot === null ? "" : `<i style="left:${(tape.arrivalSlot / SLOTS_PER_TAKE) * 100}%" title="Arrives at ${(tape.arrivalSlot / 6).toFixed(1)}s"></i>`}</div><span>Sealed</span></div>`).join("")}</div><div class="harmony" hidden><span>Hold harmony...</span><progress max="120" value="0" aria-label="Two-second harmony hold"></progress></div></section>${continueBanner}<footer class="control-dock"><div class="dpad glass" aria-label="Movement controls"><span class="dpad-hint">Move: WASD · Arrows · Tap</span>${(["U", "L", "D", "R"] as Direction[]).map((d, i) => button(`move-${d}`, `<span>${["↑", "←", "↓", "→"][i]}</span><kbd>${["W", "A", "S", "D"][i]}</kbd>`, `class="direction dir-${d}" data-direction="${d}" aria-label="${["Up", "Left", "Down", "Right"][i]}"`)).join("")}${button("wait", "Wait <kbd>.</kbd>", 'class="wait"')}</div><div class="actions glass">${button("seal", "Seal Echo <kbd>Space</kbd>", 'class="seal primary" aria-label="Seal Echo (Space)"')}${interaction ? button("interact", interaction, 'class="interact"') : ""}<div class="secondary-actions">${button("undo", "Undo <kbd>Backspace</kbd>", `aria-label="Undo (Backspace)" ${sealedTapes.length ? "" : "disabled"}`)}${button("restart", "Restart <kbd>R</kbd>", 'aria-label="Restart (R)"')}</div></div></footer></div>`;
  }

  private modal(): string {
    const s = this.snapshot;
    let title = "";
    let content = "";
    let actions = "";
    const stars = s.sim.stars || 3;
    const starDisplay = `<div class="star-rating" aria-label="${stars} out of 3 stars">${"★".repeat(stars)}${"☆".repeat(3 - stars)}</div><p class="score-summary">Resonance Score: <strong>${s.sim.score}</strong></p>`;

    if (s.phase === "paused") {
      title = "A moment of stillness";
      content =
        '<p>Your echoes will wait for you.</p><p class="eyebrow">Sound & display</p>' +
        this.settings(true);
      actions =
        button("resume", "Resume", 'class="primary"') +
        button("restart", "Restart Take") +
        button("restart-chapter", "Restart Chapter") +
        button("title", "Title / Chapters");
    } else if (s.phase === "timed_out") {
      title = "Time circles back";
      content =
        "<p>Your sealed echoes are preserved. Follow the glowing beacon to gather offerings faster and reach your station.</p>";
      actions =
        button("retry", "Retry Take", 'class="primary"') +
        (s.sealedTapes.length ? button("undo", "Undo Last Echo") : "") +
        button("restart-chapter", "Restart Chapter");
    } else if (s.phase === "chapter_won") {
      title = "A new layer of light";
      content = `<div class="mandala layer-${s.chapter.id}" role="img" aria-label="Mandala layer ${s.chapter.id} illuminated">${icon("crest")}${s.chapter.id > 1 ? icon("crest") : ""}</div>${starDisplay}<p>${s.chapter.title}</p><p>${s.chapter.id === 1 ? "Colour awakens flame. Two memories now share one courtyard." : "The mirror turns north. Three memories find their harmony."}</p>`;
      actions =
        button("next", "Next Chapter", 'class="primary"') +
        button("restart-chapter", "Replay Chapter");
    } else {
      title = "Every season, together";
      content = `<div class="festival-union">${(["holi", "diwali", "sankranti", "onam"] as const).map((role) => `<span style="color:${ROLE_METADATA[role].palette.primary}">${festivalObject3D(role)}</span>`).join("")}</div>${starDisplay}<p>Four festival echoes. One living memory.</p><p>Holi’s colour recalls spring; Diwali’s lamps carry light. Sankranti kites meet the winter sky; Onam blossoms welcome the harvest.</p><details class="how"><summary>Credits</summary><p><strong>Developed by Bhargav Tanguturi</strong></p><p>KAALACHAKRA · Courtyard of Four Seasons</p><p>A tribute to colour, lamps, kites, and floral carpets, inspired by Holi, Diwali, Sankranti, and Onam.</p></details>`;
      actions =
        button("title", "Chapter Select") +
        button("again", "Play Again", 'class="primary"');
    }
    return `<section class="sheet modal-sheet" role="dialog" aria-modal="true" aria-labelledby="overlay-title"><p class="eyebrow">KAALACHAKRA</p><h1 id="overlay-title">${title}</h1>${content}<div class="modal-actions">${actions}</div></section>`;
  }

  private coaching(): MoveCoaching {
    const { sim, chapter, phase } = this.snapshot;
    if (phase === "rewinding") {
      return {
        hint: "Your echo is returning. A new memory begins.",
        stepBadge: "Rewinding Take",
        recommendedControl: null,
      };
    }
    if (sim.heldWinTicks > 0) {
      const remaining = Math.max(0, (WIN_HOLD_TICKS - sim.heldWinTicks) / 60);
      return {
        hint: "Hold harmony... let every season settle.",
        stepBadge: `Harmony ${remaining.toFixed(1)}s`,
        recommendedControl: null,
      };
    }

    const role = sim.activeRole;
    const meta = ROLE_METADATA[role];
    const actor = sim.actors[role];
    const isFinal = sim.activeRoleIndex === chapter.roles.length - 1;

    if (actor?.atStation) {
      if (role === "diwali" && chapter.hasMirror && sim.mirrorDirection !== "north") {
        return {
          hint: "Rotate the brass mirror north (E) before sealing.",
          stepBadge: "Press E · Aim North",
          recommendedControl: "interact",
        };
      }
      if (role === "sankranti" && chapter.hasKiteLine && sim.kiteLine !== "long") {
        return {
          hint: "Extend the kite line (E) to reach the south reflection.",
          stepBadge: "Press E · Extend Kite",
          recommendedControl: "interact",
        };
      }
      if (isFinal) {
        return {
          hint: "Stay here. Let every echo reach its station.",
          stepBadge: "Hold Station",
          recommendedControl: null,
        };
      }
      return {
        hint: role === "holi" ? "Leave your colour here. Press Space." : "Your station is ready. Seal your echo with Space.",
        stepBadge: "Press Space · Seal",
        recommendedControl: "seal",
      };
    }

    if (!this.snapshot.progress.coachEnabled) {
      return {
        hint: meta.contextualHint,
        stepBadge: "Pure Puzzle +20%",
        recommendedControl: null,
      };
    }

    const plan = computeNextMovePlan(chapter, sim);
    if (plan.blockedByGate) {
      const prereq =
        role === "diwali"
          ? "Wait for Holi’s echo to open the East Gate."
          : role === "sankranti"
            ? "Wait for Diwali’s north mirror beam to open the North Gate."
            : "Wait for Sankranti’s extended kite to open the South Gate.";
      return {
        hint: prereq,
        stepBadge: "Wait at Gate (.)",
        recommendedControl: "wait",
      };
    }

    if (plan.direction) {
      const d = DIR_LABELS[plan.direction];
      const goalText =
        plan.goalKind === "relic"
          ? `${meta.relicLabel} (${plan.distance} step${plan.distance > 1 ? "s" : ""})`
          : `${meta.stationLabel} (${plan.distance} step${plan.distance > 1 ? "s" : ""})`;
      return {
        hint: `Move ${d.name} (${d.arrow} / ${d.key}) toward ${goalText}.`,
        stepBadge: `${d.arrow} ${d.name} (${plan.distance})`,
        recommendedControl: plan.direction,
      };
    }

    return {
      hint: meta.contextualHint,
      stepBadge: meta.stationLabel,
      recommendedControl: null,
    };
  }

  private render(): void {
    const s = this.snapshot;
    const title = this.isTitleVisible;
    if (title || s.phase === "title") this.awaitingContinue = false;
    if (s.phase === "playing" && this.renderKey.startsWith("briefing:")) this.awaitingContinue = false;
    const briefing = !title && this.awaitingContinue && s.phase === "paused";
    const playing = !title && (s.phase === "playing" || s.phase === "rewinding" || briefing);
    this.container.dataset.overlay = String(!playing);
    this.container.dataset.bgMode =
      title || s.phase === "finale" ? "quad" : s.sim.activeRole;

    const stage = this.container.querySelector<HTMLElement>(".canvas-stage");
    if (stage) stage.inert = !playing || briefing;
    this.container.dataset.reducedMotion = String(s.reducedMotion);
    const key = [
      title ? "title" : briefing ? "briefing" : playing ? "play" : s.phase,
      s.chapter.id,
      s.sim.activeRole,
      s.sealedTapes.length,
      s.muted,
      s.reducedMotion,
      s.progress.coachEnabled,
      this.lowQuality,
      this.selected,
      this.spotlight,
      s.progress.completedChapters.join(","),
    ].join(":");
    if (key !== this.renderKey) {
      const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const focusAction = this.element.contains(active) ? active?.dataset.action : undefined;
      const wasDialog = !!this.element.querySelector('[role="dialog"]');
      this.releaseAll();
      this.renderKey = key;
      this.element.innerHTML = playing
        ? this.play(briefing)
        : `<div class="overlay">${title ? this.title() : this.modal()}</div>`;
      if (!playing && !wasDialog) this.returnFocus = active;
      if (focusAction && !focusAction.startsWith("preview-")) {
        this.element.querySelector<HTMLElement>(`[data-action="${focusAction}"]`)?.focus({ preventScroll: true });
      } else if (focusAction?.startsWith("preview-")) {
        this.element.querySelector<HTMLElement>(`[data-action="${focusAction}"]`)?.focus({ preventScroll: true });
      }
      if (briefing) {
        this.element.querySelector<HTMLElement>('[data-action="continue"]')?.focus({ preventScroll: true });
      } else if (!playing && (!wasDialog || !this.element.contains(document.activeElement))) {
        (
          this.element.querySelector<HTMLElement>(".primary:not(:disabled)") ??
          this.element.querySelector<HTMLElement>("button:not(:disabled)")
        )?.focus({ preventScroll: true });
      } else if (playing && wasDialog) {
        const action = this.returnFocus?.dataset.action;
        const target = action ? this.element.querySelector<HTMLElement>(`[data-action="${action}"]`) : null;
        (target ?? this.container.querySelector<HTMLElement>(".canvas-stage"))?.focus({ preventScroll: true });
      }
    }
    if (!playing) return;

    const totalSeconds = TOTAL_TICKS / 60;
    const elapsed = Math.min(totalSeconds, s.sim.tick / 60);
    this.element.querySelector(".timer")!.textContent = `${(totalSeconds - elapsed).toFixed(1)}s`;

    const actor = s.sim.actors[s.sim.activeRole];
    const totalRelics = s.chapter.relics[s.sim.activeRole]?.length ?? 0;
    const collectedCount = actor?.collectedRelics.length ?? 0;
    const relicEl = this.element.querySelector(".relic-pill strong");
    if (relicEl) relicEl.textContent = `${collectedCount}/${totalRelics}`;
    const scoreEl = this.element.querySelector(".score-pill strong");
    if (scoreEl) scoreEl.textContent = String(s.sim.score);

    const coach = this.coaching();
    const instruction = this.element.querySelector(".instruction")!;
    if (instruction.textContent !== coach.hint) instruction.textContent = coach.hint;
    const badge = this.element.querySelector(".step-badge")!;
    if (badge.textContent !== coach.stepBadge) badge.textContent = coach.stepBadge;

    const track = this.element.querySelector<HTMLElement>(".time-track")!;
    track.setAttribute("aria-valuenow", elapsed.toFixed(1));
    this.element.querySelector<HTMLElement>(".time-fill")!.style.transform = `scaleX(${s.sim.tick / TOTAL_TICKS})`;

    const harmony = this.element.querySelector<HTMLElement>(".harmony")!;
    harmony.hidden = s.sim.heldWinTicks === 0;
    const progress = harmony.querySelector("progress")!;
    progress.value = Math.min(WIN_HOLD_TICKS, s.sim.heldWinTicks);

    const seal = this.element.querySelector<HTMLButtonElement>('[data-action="seal"]')!;
    const final = s.sim.activeRoleIndex === s.chapter.roles.length - 1;
    const needsMirror = s.sim.activeRole === "diwali" && s.chapter.hasMirror && s.sim.mirrorDirection !== "north";
    const needsKite = s.sim.activeRole === "sankranti" && s.chapter.hasKiteLine && s.sim.kiteLine !== "long";
    seal.disabled = final || !actor?.atStation || needsMirror || needsKite || s.phase !== "playing";
    seal.title = final
      ? "Hold your station to complete the harmony"
      : needsMirror
        ? "Press E to rotate the brass mirror north first"
        : needsKite
          ? "Press E to extend the kite line first"
          : seal.disabled
            ? "Gather all offerings and reach your station to seal"
            : "Preserve this path for the next take";

    this.element
      .querySelectorAll<HTMLButtonElement>(
        '[data-direction], [data-action="wait"], [data-action="restart"], [data-action="pause"]',
      )
      .forEach((el) => {
        el.disabled = s.phase !== "playing";
      });

    const interactBtn = this.element.querySelector<HTMLButtonElement>('[data-action="interact"]');
    if (interactBtn) {
      const atStation = actor?.atStation === true;
      interactBtn.disabled = s.phase !== "playing" || !atStation;
      interactBtn.title = atStation ? "Toggle courtyard mechanism" : "Reach your festival station to activate";
    }

    this.element.querySelectorAll<HTMLElement>("[data-recommended]").forEach((el) => {
      delete el.dataset.recommended;
    });
    if ((s.phase === "playing" || briefing) && coach.recommendedControl) {
      const selector =
        coach.recommendedControl === "wait" ||
        coach.recommendedControl === "interact" ||
        coach.recommendedControl === "seal"
          ? `[data-action="${coach.recommendedControl}"]`
          : `[data-direction="${coach.recommendedControl}"]`;
      const target = this.element.querySelector<HTMLElement>(selector);
      if (target && (!target.hasAttribute("disabled") || briefing)) {
        target.dataset.recommended = "true";
      }
    }
  }

  private onClick = (event: MouseEvent): void => {
    const target = (event.target as Element).closest<HTMLButtonElement>("button[data-action]");
    if (!target || target.disabled) return;
    const action = target.dataset.action!;
    if (action.startsWith("preview-")) {
      this.spotlight = action.slice(8) as RoleId;
      if (this.spotlight === "sankranti" && this.selected < 2) {
        this.selected = 2;
      } else if (this.spotlight === "onam") {
        this.selected = 3;
      }
      this.options.onSpotlightChange?.(this.spotlight);
      this.render();
      return;
    }
    if (action.startsWith("chapter-")) {
      this.selected = Number(action.slice(8)) as ChapterId;
      this.render();
      return;
    }
    if (action.startsWith("move-")) {
      if (event.detail !== 0 && this.pointerClicks.has(target)) this.pointerClicks.delete(target);
      else this.controller.queueCommand(action.slice(5) as Direction);
      return;
    }
    switch (action) {
      case "begin":
      case "again":
        this.titleVisible = false;
        this.awaitingContinue = true;
        this.options.onTitleChange?.(false);
        this.controller.startChapter(action === "again" ? 1 : this.selected);
        this.controller.pause();
        break;
      case "continue":
        this.awaitingContinue = false;
        this.controller.resume();
        break;
      case "title":
        this.awaitingContinue = false;
        this.controller.pause();
        this.titleVisible = true;
        this.options.onTitleChange?.(true);
        this.render();
        break;
      case "mute":
        this.controller.toggleMute();
        break;
      case "coach":
        this.controller.toggleCoach();
        break;
      case "motion":
        this.controller.setReducedMotion(!this.snapshot.reducedMotion);
        break;
      case "quality":
        this.lowQuality = !this.lowQuality;
        this.options.onQualityChange?.(this.lowQuality);
        this.render();
        break;
      case "pause":
        this.controller.pause();
        break;
      case "resume":
        this.controller.resume();
        break;
      case "wait":
        this.controller.clearInputs();
        this.controller.queueCommand(".");
        break;
      case "seal":
        this.controller.sealTake();
        break;
      case "interact":
        this.controller.triggerInteract();
        break;
      case "undo":
        this.controller.undoTake();
        break;
      case "retry":
        this.controller.restartTake(true);
        break;
      case "restart":
        this.controller.restartTake();
        break;
      case "restart-chapter":
        this.controller.restartChapter();
        break;
      case "next":
        this.controller.nextChapter();
        break;
    }
  };

  private onPointerDown = (event: PointerEvent): void => {
    const target = (event.target as Element).closest<HTMLButtonElement>("[data-direction]");
    if (!target || target.disabled || event.button !== 0) return;
    const direction = target.dataset.direction as Direction;
    this.pointerClicks.add(target);
    this.pointers.set(event.pointerId, direction);
    target.setPointerCapture(event.pointerId);
    this.controller.pressDirection(direction);
  };

  private releasePointer = (event: PointerEvent): void => {
    const direction = this.pointers.get(event.pointerId);
    this.pointers.delete(event.pointerId);
    if (event.type === "pointercancel" || (event.type === "lostpointercapture" && direction)) {
      const target = (event.target as Element).closest<HTMLButtonElement>("[data-direction]");
      if (target) this.pointerClicks.delete(target);
    }
    if (direction && ![...this.pointers.values()].includes(direction)) {
      this.controller.releaseDirection(direction);
    }
  };

  private releaseAll = (): void => {
    for (const direction of this.pointers.values()) this.controller.releaseDirection(direction);
    this.pointers.clear();
    this.pointerClicks = new WeakSet<HTMLButtonElement>();
  };

  private trapFocus = (event: KeyboardEvent): void => {
    const dialog = this.element.querySelector('[role="dialog"]');
    if (!dialog || event.key !== "Tab") return;
    const items = [...dialog.querySelectorAll<HTMLElement>('button:not(:disabled), summary, [tabindex="0"]')];
    const first = items[0];
    const last = items.at(-1);
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  };
}
