import { SoundEngine } from '../audio/soundEngine.ts';
import { getChapterConfig } from './levels.ts';
import {
  SLOTS_PER_TAKE,
  TICKS_PER_COMMAND,
  type ChapterConfig,
  type ChapterId,
  type Command,
  type Direction,
  type GamePhase,
  type ProgressSave,
  type SealedTape,
  type SimState,
  type SimulationSnapshot,
} from './state.ts';
import { createInitialSimState, stepSimulation } from './step.ts';
import {
  loadProgress,
  markChapterCompleted,
  padTape,
  saveProgress,
  sealTape,
  undoLastTape,
} from './tapes.ts';

export const FIXED_DT = 1 / 60;
export const MAX_FRAME_DT = 0.1;
const ACCUMULATOR_EPSILON = 1e-9;
const REWIND_TARGET_STEPS = 20;

export type SnapshotListener = (snapshot: SimulationSnapshot) => void;

export interface GameControllerOptions {
  readonly initialChapter?: ChapterId;
  readonly startImmediately?: boolean;
  readonly soundEngine?: SoundEngine;
  readonly storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
}

const KEY_TO_DIRECTION: Readonly<Record<string, Direction>> = {
  ArrowLeft: 'L',
  KeyA: 'L',
  ArrowRight: 'R',
  KeyD: 'R',
  ArrowUp: 'U',
  KeyW: 'U',
  ArrowDown: 'D',
  KeyS: 'D',
};

export class GameController {
  private readonly sound: SoundEngine;
  private readonly storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
  private readonly listeners = new Set<SnapshotListener>();

  private progress: ProgressSave;
  private chapter: ChapterConfig;
  private phase: GamePhase;
  private sealedTapes: SealedTape[] = [];
  private activeRoleIndex = 0;
  private activeCommands: Command[] = padTape([]);
  private sim: SimState;

  private history: SimState[] = [];
  private rewindCursor = 0;
  private rewindAccumulator = 0;
  private rewindStepSize = 1;
  private onRewindComplete: (() => void) | null = null;

  private accumulator = 0;
  private pendingCommands: Command[] = [];
  private heldDirections: Direction[] = [];

  private rafId: number | null = null;
  private loopGeneration = 0;
  private lastTimestampMs: number | null = null;
  private listenersAttached = false;

  constructor(options: GameControllerOptions = {}) {
    this.storage = options.storage;
    this.progress = loadProgress(this.storage);
    this.sound = options.soundEngine ?? new SoundEngine(this.progress.muted);
    this.sound.setMuted(this.progress.muted);

    const startChapterId = options.initialChapter ?? this.progress.highestUnlockedChapter;
    this.chapter = getChapterConfig(startChapterId);
    this.phase = options.startImmediately ? 'playing' : 'title';
    this.sim = createInitialSimState(this.chapter, this.sealedTapes, this.activeRoleIndex);
    this.history = [this.sim];
  }

  public getSnapshot(): SimulationSnapshot {
    return {
      chapter: this.chapter,
      phase: this.phase,
      sim: this.sim,
      activeCommands: this.activeCommands.slice(),
      sealedTapes: this.sealedTapes.slice(),
      progress: this.progress,
      muted: this.progress.muted,
      reducedMotion: this.progress.reducedMotion,
    };
  }

  public subscribe(listener: SnapshotListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  public mount(): void {
    this.attachDomListeners();
    this.startLoop();
  }

  public destroy(): void {
    this.stopLoop();
    this.detachDomListeners();
    this.clearInputs();
    this.sound.dispose();
  }

  public startLoop(): void {
    this.stopLoop();
    if (typeof requestAnimationFrame !== 'function') {
      return;
    }
    const generation = ++this.loopGeneration;
    this.lastTimestampMs = null;

    const frame = (timestampMs: number): void => {
      if (generation !== this.loopGeneration) {
        return;
      }
      if (this.lastTimestampMs === null) {
        this.lastTimestampMs = timestampMs;
      }
      const rawDt = (timestampMs - this.lastTimestampMs) / 1000;
      this.lastTimestampMs = timestampMs;
      this.advanceTime(rawDt);

      if (generation === this.loopGeneration) {
        this.rafId = requestAnimationFrame(frame);
      }
    };

    this.rafId = requestAnimationFrame(frame);
  }

  public stopLoop(): void {
    this.loopGeneration++;
    if (this.rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
    }
    this.rafId = null;
    this.lastTimestampMs = null;
  }

  public advanceTime(dtSeconds: number): void {
    if (!Number.isFinite(dtSeconds) || dtSeconds <= 0) {
      return;
    }
    const clampedDt = Math.min(dtSeconds, MAX_FRAME_DT);

    if (this.phase === 'rewinding') {
      this.advanceRewind(clampedDt);
      return;
    }

    if (this.phase !== 'playing') {
      return;
    }

    this.accumulator += clampedDt;
    let stepped = false;

    while (this.accumulator + ACCUMULATOR_EPSILON >= FIXED_DT) {
      this.accumulator = Math.max(0, this.accumulator - FIXED_DT);
      if (this.phase !== 'playing') {
        this.accumulator = 0;
        break;
      }
      this.stepOneTick();
      stepped = true;
    }

    if (stepped) {
      this.emitSnapshot();
    }
  }

  public startChapter(chapterId: ChapterId): void {
    this.cancelRewind();
    this.clearInputs();
    this.accumulator = 0;
    this.chapter = getChapterConfig(chapterId);
    this.sealedTapes = [];
    this.activeRoleIndex = 0;
    this.activeCommands = padTape([]);
    this.sim = createInitialSimState(this.chapter, this.sealedTapes, this.activeRoleIndex);
    this.history = [this.sim];
    this.phase = 'playing';
    this.sound.setPaused(false);
    this.sound.syncRoleVoices(this.sim.actorList);
    this.emitSnapshot();
  }

  public nextChapter(): void {
    if (this.chapter.id < 3) {
      this.startChapter((this.chapter.id + 1) as ChapterId);
      return;
    }
    this.phase = 'finale';
    this.emitSnapshot();
  }

  public pause(): void {
    if (this.phase !== 'playing') {
      return;
    }
    this.phase = 'paused';
    this.accumulator = 0;
    this.clearInputs();
    this.sound.setPaused(true);
    this.emitSnapshot();
  }

  public resume(): void {
    if (this.phase !== 'paused') {
      return;
    }
    this.phase = 'playing';
    this.accumulator = 0;
    this.lastTimestampMs = null;
    this.sound.setPaused(false);
    this.sound.syncRoleVoices(this.sim.actorList);
    this.emitSnapshot();
  }

  public togglePause(): void {
    if (this.phase === 'playing') {
      this.pause();
    } else if (this.phase === 'paused') {
      this.resume();
    }
  }

  public setMuted(muted: boolean): void {
    this.progress = { ...this.progress, muted };
    this.sound.setMuted(muted);
    saveProgress(this.progress, this.storage);
    this.emitSnapshot();
  }

  public toggleMute(): void {
    this.setMuted(!this.progress.muted);
  }

  public setReducedMotion(reducedMotion: boolean): void {
    this.progress = { ...this.progress, reducedMotion };
    saveProgress(this.progress, this.storage);
    if (reducedMotion && this.phase === 'rewinding') {
      this.finishRewindImmediately();
    } else {
      this.emitSnapshot();
    }
  }

  public setCoachEnabled(coachEnabled: boolean): void {
    this.progress = { ...this.progress, coachEnabled };
    saveProgress(this.progress, this.storage);
    this.emitSnapshot();
  }

  public toggleCoach(): void {
    this.setCoachEnabled(!this.progress.coachEnabled);
  }

  public pressDirection(direction: Direction): void {
    this.sound.unlock();
    if (this.phase !== 'playing') {
      return;
    }
    if (!this.heldDirections.includes(direction)) {
      this.heldDirections.push(direction);
    } else {
      this.heldDirections = this.heldDirections.filter((d) => d !== direction);
      this.heldDirections.push(direction);
    }
    if (this.pendingCommands.length < 2) {
      this.pendingCommands.push(direction);
    }
  }

  public releaseDirection(direction: Direction): void {
    this.heldDirections = this.heldDirections.filter((d) => d !== direction);
  }

  public queueCommand(command: Command): void {
    this.sound.unlock();
    if (this.phase !== 'playing') {
      return;
    }
    if (this.pendingCommands.length < 2) {
      this.pendingCommands.push(command);
    }
  }

  public triggerInteract(): void {
    this.queueCommand('E');
  }

  public sealTake(): boolean {
    this.sound.unlock();
    if (this.phase !== 'playing' && this.phase !== 'timed_out') {
      return false;
    }
    if (this.activeRoleIndex >= this.chapter.roles.length - 1) {
      return false;
    }

    const activeRole = this.chapter.roles[this.activeRoleIndex];
    this.sealedTapes = sealTape(this.sealedTapes, activeRole, this.activeCommands, this.chapter);
    this.activeRoleIndex += 1;
    this.sound.playSealEcho();

    this.beginRewind(() => {
      this.resetTakeState();
    });
    return true;
  }

  public undoTake(): boolean {
    this.sound.unlock();
    if (this.phase !== 'playing' && this.phase !== 'timed_out' && this.phase !== 'paused') {
      return false;
    }
    if (this.sealedTapes.length === 0 || this.activeRoleIndex === 0) {
      return false;
    }

    this.sealedTapes = undoLastTape(this.sealedTapes);
    this.activeRoleIndex = Math.max(0, this.activeRoleIndex - 1);

    this.beginRewind(() => {
      this.resetTakeState();
    });
    return true;
  }

  public restartTake(immediate = false): void {
    this.sound.unlock();
    if (this.phase === 'title') {
      return;
    }
    if (immediate || this.progress.reducedMotion || this.history.length <= 1) {
      this.cancelRewind();
      this.resetTakeState();
      this.emitSnapshot();
      return;
    }
    this.beginRewind(() => {
      this.resetTakeState();
    });
  }

  public restartChapter(): void {
    this.startChapter(this.chapter.id);
  }

  public clearInputs(): void {
    this.pendingCommands = [];
    this.heldDirections = [];
  }

  public handleKeyDown = (event: KeyboardEvent): void => {
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }

    this.sound.unlock();

    const dir = KEY_TO_DIRECTION[event.code];
    if (dir) {
      if (event.repeat) {
        return;
      }
      event.preventDefault();
      this.pressDirection(dir);
      return;
    }

    if (event.repeat) {
      return;
    }

    switch (event.code) {
      case 'KeyE':
        event.preventDefault();
        this.triggerInteract();
        break;
      case 'Space':
        event.preventDefault();
        this.sealTake();
        break;
      case 'Backspace':
        event.preventDefault();
        this.undoTake();
        break;
      case 'KeyR':
        event.preventDefault();
        this.restartTake();
        break;
      case 'Escape':
        event.preventDefault();
        this.togglePause();
        break;
      case 'KeyM':
        event.preventDefault();
        this.toggleMute();
        break;
      default:
        break;
    }
  };

  public handleKeyUp = (event: KeyboardEvent): void => {
    const dir = KEY_TO_DIRECTION[event.code];
    if (dir) {
      this.releaseDirection(dir);
    }
  };

  public handleBlur = (): void => {
    this.clearInputs();
  };

  public handlePointerCancel = (): void => {
    this.clearInputs();
  };

  public handleVisibilityChange = (): void => {
    if (typeof document !== 'undefined' && document.hidden) {
      this.accumulator = 0;
      this.clearInputs();
      if (this.phase === 'playing') {
        this.pause();
      }
    }
  };

  private stepOneTick(): void {
    const isCommandTick = this.sim.tick % TICKS_PER_COMMAND === TICKS_PER_COMMAND - 1;
    let commandForTick: Command | undefined;

    if (isCommandTick) {
      const slot = Math.floor(this.sim.tick / TICKS_PER_COMMAND);
      commandForTick = this.consumeCommandForBoundary();
      if (slot < SLOTS_PER_TAKE) {
        this.activeCommands[slot] = commandForTick;
      }
    }

    const nextSim = stepSimulation(this.sim, commandForTick);
    this.sim = nextSim;
    this.history.push(nextSim);

    this.sound.handleEvents(nextSim.events);
    this.sound.syncRoleVoices(nextSim.actorList);

    if (nextSim.won) {
      this.clearInputs();
      this.accumulator = 0;
      const finalScore = this.progress.coachEnabled ? nextSim.score : Math.round(nextSim.score * 1.2);
      if (finalScore !== nextSim.score) {
        this.sim = { ...nextSim, score: finalScore };
      }
      this.progress = markChapterCompleted(
        this.progress,
        this.chapter.id,
        nextSim.stars || 3,
        finalScore,
      );
      saveProgress(this.progress, this.storage);
      this.phase = this.chapter.id === 3 ? 'finale' : 'chapter_won';
    } else if (nextSim.timedOut) {
      this.clearInputs();
      this.accumulator = 0;
      this.phase = 'timed_out';
    }
  }

  private consumeCommandForBoundary(): Command {
    if (this.pendingCommands.length > 0) {
      return this.pendingCommands.shift() ?? '.';
    }
    if (this.heldDirections.length > 0) {
      return this.heldDirections[this.heldDirections.length - 1];
    }
    return '.';
  }

  private beginRewind(onComplete: () => void): void {
    this.clearInputs();
    this.accumulator = 0;
    this.sound.setPaused(false);

    if (this.progress.reducedMotion || this.history.length <= 1) {
      this.onRewindComplete = null;
      onComplete();
      this.emitSnapshot();
      return;
    }

    this.phase = 'rewinding';
    this.rewindCursor = this.history.length - 1;
    this.rewindAccumulator = 0;
    this.rewindStepSize = Math.max(1, Math.ceil(this.history.length / REWIND_TARGET_STEPS));
    this.onRewindComplete = onComplete;
    this.emitSnapshot();
  }

  private advanceRewind(dtSeconds: number): void {
    this.rewindAccumulator += dtSeconds;
    let changed = false;

    while (this.rewindAccumulator + ACCUMULATOR_EPSILON >= FIXED_DT) {
      this.rewindAccumulator = Math.max(0, this.rewindAccumulator - FIXED_DT);
      this.rewindCursor = Math.max(0, this.rewindCursor - this.rewindStepSize);
      this.sim = this.history[this.rewindCursor];
      changed = true;

      if (this.rewindCursor === 0) {
        this.finishRewindImmediately();
        return;
      }
    }

    if (changed) {
      this.emitSnapshot();
    }
  }

  private finishRewindImmediately(): void {
    const callback = this.onRewindComplete;
    this.cancelRewind();
    if (callback) {
      callback();
    }
    this.emitSnapshot();
  }

  private cancelRewind(): void {
    this.rewindCursor = 0;
    this.rewindAccumulator = 0;
    this.onRewindComplete = null;
  }

  private resetTakeState(): void {
    this.clearInputs();
    this.accumulator = 0;
    this.activeCommands = padTape([]);
    this.sim = createInitialSimState(this.chapter, this.sealedTapes, this.activeRoleIndex);
    this.history = [this.sim];
    this.phase = 'playing';
    this.sound.setPaused(false);
    this.sound.syncRoleVoices(this.sim.actorList);
  }

  private attachDomListeners(): void {
    if (this.listenersAttached) {
      return;
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this.handleKeyDown);
      window.addEventListener('keyup', this.handleKeyUp);
      window.addEventListener('blur', this.handleBlur);
      window.addEventListener('pointercancel', this.handlePointerCancel);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }
    this.listenersAttached = true;
  }

  private detachDomListeners(): void {
    if (!this.listenersAttached) {
      return;
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.handleKeyDown);
      window.removeEventListener('keyup', this.handleKeyUp);
      window.removeEventListener('blur', this.handleBlur);
      window.removeEventListener('pointercancel', this.handlePointerCancel);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }
    this.listenersAttached = false;
  }

  private emitSnapshot(): void {
    const snapshot = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}
