import { GameController } from "../game/controller.ts";
import { CHAPTER_IDS, CHAPTERS, ROLE_METADATA } from "../game/levels.ts";
import {
  SLOTS_PER_TAKE,
  TOTAL_TICKS,
  WIN_HOLD_TICKS,
  type ChapterId,
  type Direction,
  type SimulationSnapshot,
} from "../game/state.ts";
import { festivalObject3D, icon } from "./icons.ts";

interface HUDOptions {
  onQualityChange?: (lowQuality: boolean) => void;
  onTitleChange?: (visible: boolean) => void;
}

interface MoveCoaching {
  readonly hint: string;
  readonly stepBadge: string;
  readonly recommendedControl: Direction | "wait" | "interact" | "seal" | null;
}

const button = (action: string, label: string, extra = ""): string =>
  `<button type="button" data-action="${action}" ${extra}>${label}</button>`;

export class GameHUD {
  readonly element = document.createElement("div");
  private snapshot: SimulationSnapshot;
  private selected: ChapterId;
  private titleVisible = false;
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
    return `<div class="settings" aria-label="Preferences">${button("mute", "Mute", `aria-label="Mute" aria-pressed="${s.muted}" title="Sound: ${s.muted ? "off" : "on"}"`)}${button("motion", "Reduced Motion", `aria-label="Reduced Motion" aria-pressed="${s.reducedMotion}"`)}${quality ? button("quality", "Low Quality", `aria-label="Low Quality" aria-pressed="${this.lowQuality}"`) : ""}</div>`;
  }

  private title(): string {
    return `<section class="sheet title-sheet" role="dialog" aria-modal="true" aria-labelledby="overlay-title"><div class="festival-showcase" aria-label="Festival 3D emblems">${(["holi", "diwali", "sankranti", "onam"] as const).map((r) => `<figure class="showcase-item" style="--role:${ROLE_METADATA[r].palette.primary}">${festivalObject3D(r)}<figcaption>${ROLE_METADATA[r].name}</figcaption></figure>`).join("")}</div><p class="eyebrow">A courtyard outside time</p><h1 id="overlay-title">KAALACHAKRA</h1><p class="subtitle">Four festival echoes. One courtyard of memory.</p><div class="chapters" aria-label="Choose a chapter">${CHAPTER_IDS.map(
      (id) => {
        const done = this.snapshot.progress.completedChapters.includes(id);
        const chapter = CHAPTERS[id];
        return button(
          `chapter-${id}`,
          `<span class="chapter-row"><strong>${chapter.title}</strong><span class="chapter-icons">${chapter.roles.map((r) => icon(r)).join("")}</span></span><small>${done ? "Complete · replay anytime" : `${chapter.roles.length} echoes · ready to play`}</small>`,
          `class="chapter-card" aria-pressed="${this.selected === id}"`,
        );
      },
    ).join("")}</div><details class="how"><summary>How Echoes Work</summary><ol><li>Follow the glowing tile coach to your festival station.</li><li>Press <strong>Space</strong> (Seal Echo) so your echo repeats your exact path next round.</li><li>Wait at locked gates until earlier echoes ignite them, then hold all stations for 2 seconds!</li></ol></details>${this.settings()}${button("begin", "Begin", 'class="primary begin"')}</section>`;
  }

  private play(): string {
    const { chapter, sim, sealedTapes } = this.snapshot;
    const role = ROLE_METADATA[sim.activeRole];
    const totalSeconds = Math.round(TOTAL_TICKS / 60);
    const interaction =
      sim.activeRole === "diwali" && chapter.hasMirror
        ? "Rotate Mirror (E)"
        : sim.activeRole === "sankranti" && chapter.hasKiteLine
          ? "Extend Kite (E)"
          : "";
    return `<div class="play-hud"><header class="top-bar glass"><div class="identity"><span class="chapter-badge">Chapter ${["", "I", "II", "III"][chapter.id]}</span><span class="role-pill" style="--role:${role.palette.primary}"><i></i>${icon(sim.activeRole)}<span>You • ${role.name}</span></span></div><div class="coach-box"><span class="step-badge"></span><p class="instruction" role="status" aria-live="polite"></p></div><div class="utilities"><span class="timer" aria-label="Time remaining">${totalSeconds.toFixed(1)}s</span>${button("mute", "Mute <kbd>M</kbd>", `aria-label="Mute" aria-pressed="${this.snapshot.muted}"`)}${button("pause", "Pause <kbd>Esc</kbd>", 'aria-label="Pause"')}</div></header><section class="timeline glass" aria-label="${totalSeconds}-second take timeline"><div class="timeline-label"><span>0s</span><span class="take-label">Echo Timeline · Step ${sim.activeRoleIndex + 1} of ${chapter.roles.length}</span><span>${totalSeconds}s</span></div><div class="time-track" role="progressbar" aria-label="Elapsed take time" aria-valuemin="0" aria-valuemax="${totalSeconds}"><div class="time-fill"></div></div><div class="echoes">${sealedTapes.map((tape) => `<div class="echo-row" style="--role:${ROLE_METADATA[tape.role].palette.primary}"><span>${ROLE_METADATA[tape.role].name}</span><div class="echo-track">${tape.arrivalSlot === null ? "" : `<i style="left:${(tape.arrivalSlot / SLOTS_PER_TAKE) * 100}%" title="Arrives at ${(tape.arrivalSlot / 6).toFixed(1)}s"></i>`}</div><span>Sealed</span></div>`).join("")}</div><div class="harmony" hidden><span>Hold harmony...</span><progress max="120" value="0" aria-label="Two-second harmony hold"></progress></div></section><footer class="control-dock"><div class="dpad glass" aria-label="Movement controls">${(["U", "L", "D", "R"] as Direction[]).map((d, i) => button(`move-${d}`, `<span>${["↑", "←", "↓", "→"][i]}</span><kbd>${["W", "A", "S", "D"][i]}</kbd>`, `class="direction dir-${d}" data-direction="${d}" aria-label="${["Up", "Left", "Down", "Right"][i]}"`)).join("")}${button("wait", "Wait <kbd>.</kbd>", 'class="wait"')}</div><div class="actions glass">${button("seal", "Seal Echo <kbd>Space</kbd>", 'class="seal primary" aria-label="Seal Echo (Space)"')}${interaction ? button("interact", interaction, 'class="interact"') : ""}<div class="secondary-actions">${button("undo", "Undo <kbd>Backspace</kbd>", `aria-label="Undo (Backspace)" ${sealedTapes.length ? "" : "disabled"}`)}${button("restart", "Restart <kbd>R</kbd>", 'aria-label="Restart (R)"')}</div></div></footer></div>`;
  }

  private modal(): string {
    const s = this.snapshot;
    let title = "";
    let content = "";
    let actions = "";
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
        "<p>Your sealed echoes are preserved. Take a breath, then follow the move guide again.</p>";
      actions =
        button("retry", "Retry Take", 'class="primary"') +
        (s.sealedTapes.length ? button("undo", "Undo Last Echo") : "") +
        button("restart-chapter", "Restart Chapter");
    } else if (s.phase === "chapter_won") {
      title = "A new layer of light";
      content = `<div class="mandala layer-${s.chapter.id}" role="img" aria-label="Mandala layer ${s.chapter.id} illuminated">${icon("crest")}${s.chapter.id > 1 ? icon("crest") : ""}</div><p>${s.chapter.title}</p><p>${s.chapter.id === 1 ? "Colour awakens flame. Two memories now share one courtyard." : "The mirror turns north. Three memories find their harmony."}</p>`;
      actions =
        button("next", "Next Chapter", 'class="primary"') +
        button("restart-chapter", "Replay Chapter");
    } else {
      title = "Every season, together";
      content = `<div class="festival-union">${(["holi", "diwali", "sankranti", "onam"] as const).map((role) => `<span style="color:${ROLE_METADATA[role].palette.primary}">${festivalObject3D(role)}</span>`).join("")}</div><p>Four festival echoes. One living memory.</p><p>Holi’s colour recalls spring; Diwali’s lamps carry light. Sankranti kites meet the winter sky; Onam blossoms welcome the harvest.</p><details class="how"><summary>Credits</summary><p>KAALACHAKRA · Courtyard of Four Seasons</p><p>A tribute to colour, lamps, kites, and floral carpets, inspired by Holi, Diwali, Sankranti, and Onam.</p></details>`;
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
    const actor = sim.actors[role];
    const [x, z] = actor?.pos ?? [0, 0];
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

    // Off-station move-by-move coaching
    if (role === "holi") {
      if (z < 0) return { hint: "Step DOWN (↓ / S) back to the middle row.", stepBadge: "Back to Center", recommendedControl: "D" };
      if (z > 0) return { hint: "Step UP (↑ / W) back to the middle row.", stepBadge: "Back to Center", recommendedControl: "U" };
      if (x === 0) return { hint: "Walk west to the powder circle. ← / A", stepBadge: "3 steps Left (←)", recommendedControl: "L" };
      const steps = x + 3;
      return {
        hint: `${steps} more step${steps > 1 ? "s" : ""} LEFT (← / A) onto the Holi bowl.`,
        stepBadge: `${steps} step${steps > 1 ? "s" : ""} Left (←)`,
        recommendedControl: "L",
      };
    }

    if (role === "diwali") {
      if (z < 0) return { hint: "Step DOWN (↓ / S) to the east-west row.", stepBadge: "Back to Row", recommendedControl: "D" };
      if (z > 0) return { hint: "Step UP (↑ / W) to the east-west row.", stepBadge: "Back to Row", recommendedControl: "U" };
      if (!sim.eastGateOpen && x >= 1) {
        return {
          hint: "Wait for Holi’s echo to hold west and open the east gate.",
          stepBadge: "Wait for Holi (.)",
          recommendedControl: "wait",
        };
      }
      if (!sim.eastGateOpen && x < 1) {
        return {
          hint: "Step RIGHT (→ / D) toward East, or Wait (.) for Holi.",
          stepBadge: "Step Right (→)",
          recommendedControl: "R",
        };
      }
      const steps = 3 - x;
      return {
        hint: `East Gate Open! Move ${steps} step${steps > 1 ? "s" : ""} RIGHT (→ / D) to the lamp.`,
        stepBadge: `${steps} step${steps > 1 ? "s" : ""} Right (→)`,
        recommendedControl: "R",
      };
    }

    if (role === "sankranti") {
      if (x < 0) return { hint: "Step RIGHT (→ / D) to the center column.", stepBadge: "Back to Center", recommendedControl: "R" };
      if (x > 0) return { hint: "Step LEFT (← / A) to the center column.", stepBadge: "Back to Center", recommendedControl: "L" };
      if (!sim.northGateOpen && z <= -1) {
        return {
          hint: "The north gate needs Diwali’s echo and a mirror facing north.",
          stepBadge: "Wait for Beam (.)",
          recommendedControl: "wait",
        };
      }
      if (!sim.northGateOpen) {
        return {
          hint: "Follow the wind north (↑ / W) and wait for Diwali’s beam.",
          stepBadge: "Move North (↑)",
          recommendedControl: "U",
        };
      }
      const steps = z + 3;
      return {
        hint: `North Gate Open! Move ${steps} step${steps > 1 ? "s" : ""} UP (↑ / W) to the kite post.`,
        stepBadge: `${steps} step${steps > 1 ? "s" : ""} Up (↑)`,
        recommendedControl: "U",
      };
    }

    // Onam
    if (x < 0) return { hint: "Step RIGHT (→ / D) to the water channel.", stepBadge: "Back to Canal", recommendedControl: "R" };
    if (x > 0) return { hint: "Step LEFT (← / A) to the water channel.", stepBadge: "Back to Canal", recommendedControl: "L" };
    if (!sim.southGateOpen && z >= 1) {
      return {
        hint: "The south gate needs Sankranti’s echo with its kite line extended.",
        stepBadge: "Wait for Kite (.)",
        recommendedControl: "wait",
      };
    }
    if (!sim.southGateOpen) {
      return {
        hint: "Follow the blossoms south (↓ / S) and wait for the kite.",
        stepBadge: "Move South (↓)",
        recommendedControl: "D",
      };
    }
    const steps = 3 - z;
    return {
      hint: `South Gate Open! Row ${steps} step${steps > 1 ? "s" : ""} DOWN (↓ / S) to the landing.`,
      stepBadge: `${steps} step${steps > 1 ? "s" : ""} Down (↓)`,
      recommendedControl: "D",
    };
  }

  private render(): void {
    const s = this.snapshot;
    const title = this.isTitleVisible;
    const playing = !title && (s.phase === "playing" || s.phase === "rewinding");
    this.container.dataset.overlay = String(!playing);
    const stage = this.container.querySelector<HTMLElement>(".canvas-stage");
    if (stage) stage.inert = !playing;
    this.container.dataset.reducedMotion = String(s.reducedMotion);
    const key = [
      title ? "title" : playing ? "play" : s.phase,
      s.chapter.id,
      s.sim.activeRole,
      s.sealedTapes.length,
      s.muted,
      s.reducedMotion,
      this.lowQuality,
      this.selected,
      s.progress.completedChapters.join(","),
    ].join(":");
    if (key !== this.renderKey) {
      const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const focusAction = this.element.contains(active) ? active?.dataset.action : undefined;
      const wasDialog = !!this.element.querySelector('[role="dialog"]');
      this.releaseAll();
      this.renderKey = key;
      this.element.innerHTML = playing
        ? this.play()
        : `<div class="overlay">${title ? this.title() : this.modal()}</div>`;
      if (!playing && !wasDialog) this.returnFocus = active;
      if (focusAction) {
        this.element.querySelector<HTMLElement>(`[data-action="${focusAction}"]`)?.focus({ preventScroll: true });
      }
      if (!playing && (!wasDialog || !this.element.contains(document.activeElement))) {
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
    seal.disabled = final || !s.sim.actors[s.sim.activeRole]?.atStation || s.phase !== "playing";
    seal.title = final
      ? "Hold your station to complete the harmony"
      : seal.disabled
        ? "Reach your festival station to seal this echo"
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
      const atStation = s.sim.actors[s.sim.activeRole]?.atStation === true;
      interactBtn.disabled = s.phase !== "playing" || !atStation;
      interactBtn.title = atStation ? "Toggle courtyard mechanism" : "Reach your festival station to activate";
    }

    // Highlight the recommended next control button
    this.element.querySelectorAll<HTMLElement>("[data-recommended]").forEach((el) => {
      delete el.dataset.recommended;
    });
    if (s.phase === "playing" && coach.recommendedControl) {
      const selector =
        coach.recommendedControl === "wait" ||
        coach.recommendedControl === "interact" ||
        coach.recommendedControl === "seal"
          ? `[data-action="${coach.recommendedControl}"]`
          : `[data-direction="${coach.recommendedControl}"]`;
      const target = this.element.querySelector<HTMLElement>(selector);
      if (target && !target.hasAttribute("disabled")) {
        target.dataset.recommended = "true";
      }
    }
  }

  private onClick = (event: MouseEvent): void => {
    const target = (event.target as Element).closest<HTMLButtonElement>("button[data-action]");
    if (!target || target.disabled) return;
    const action = target.dataset.action!;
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
        this.options.onTitleChange?.(false);
        this.controller.startChapter(action === "again" ? 1 : this.selected);
        break;
      case "title":
        this.controller.pause();
        this.titleVisible = true;
        this.options.onTitleChange?.(true);
        this.render();
        break;
      case "mute":
        this.controller.toggleMute();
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
