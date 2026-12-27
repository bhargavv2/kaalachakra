import { SoundEngine } from '../audio/soundEngine.ts';
import { createDiwaliRuntime, stepDiwali, tapDiwaliAt, type DiwaliRuntime } from './engines/diwaliEngine.ts';
import { createHoliRuntime, stepHoli, throwHoliAt, type HoliRuntime } from './engines/holiEngine.ts';
import {
  createOnamRuntime,
  setOnamNormalizedX,
  stepOnam,
  steerOnamLane,
  type OnamRuntime,
} from './engines/onamEngine.ts';
import {
  createSankrantiRuntime,
  stepSankranti,
  type SankrantiRuntime,
} from './engines/sankrantiEngine.ts';
import { loadProgress, recordRoundOutcome, saveProgress } from './storage.ts';
import {
  FIXED_DT,
  GAME_IDS,
  MAX_FRAME_DT,
  ROUND_DURATION_SECONDS,
  computeArcadeStars,
  createSeededRng,
  getTodaySeedCode,
  type AchievementId,
  type ArcadeProgress,
  type ArcadeSnapshot,
  type CosmeticId,
  type FamilyPlayerScore,
  type GameEvent,
  type GameId,
  type PlayMode,
  type RoundResult,
  type ScreenPhase,
} from './types.ts';

export type SnapshotListener = (snapshot: ArcadeSnapshot) => void;

export interface ArcadeControllerOptions {
  readonly soundEngine?: SoundEngine;
  readonly storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
  readonly roundDuration?: number;
  readonly initialSeed?: string;
}

export class ArcadeController {
  private readonly sound: SoundEngine;
  private readonly storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
  private readonly roundDuration: number;
  private readonly listeners = new Set<SnapshotListener>();

  private save: ArcadeProgress;
  private activeGame: GameId = 'holi';
  private mode: PlayMode = 'quick';
  private phase: ScreenPhase = 'lobby';
  private seedCode: string;

  private championshipIndex = 0;
  private championshipResults: RoundResult[] = [];

  private familyPlayers: string[] = ['Player 1', 'Player 2'];
  private familyTurnIndex = 0;
  private familyBoard: FamilyPlayerScore[] = [];

  private holi: HoliRuntime | null = null;
  private diwali: DiwaliRuntime | null = null;
  private sankranti: SankrantiRuntime | null = null;
  private onam: OnamRuntime | null = null;

  private elapsed = 0;
  private lastResult: RoundResult | null = null;
  private newlyUnlocked: AchievementId[] = [];
  private latestEvents: GameEvent[] = [];

  private heldKeys = new Set<string>();
  private steerLatch = 0;
  private pointerDragActive = false;
  private pointerNormX = 0;
  private pointerNormY = 0;

  private accumulator = 0;
  private rafId: number | null = null;
  private loopGeneration = 0;
  private lastTimestampMs: number | null = null;
  private listenersAttached = false;

  constructor(options: ArcadeControllerOptions = {}) {
    this.storage = options.storage;
    this.roundDuration = options.roundDuration ?? ROUND_DURATION_SECONDS;
    this.save = loadProgress(this.storage);
    this.sound = options.soundEngine ?? new SoundEngine(this.save.muted);
    this.sound.setMuted(this.save.muted);
    this.seedCode = options.initialSeed || getTodaySeedCode();
  }

  public getSnapshot(): ArcadeSnapshot {
    const score = this.currentScore();
    const combo = this.currentCombo();
    const maxCombo = this.currentMaxCombo();
    const shields = this.currentShields();
    const timeLeft = Math.max(0, this.roundDuration - this.elapsed);

    return {
      activeGame: this.activeGame,
      mode: this.mode,
      phase: this.phase,
      seedCode: this.seedCode,
      elapsed: this.elapsed,
      timeLeft,
      duration: this.roundDuration,
      score,
      combo,
      maxCombo,
      shields,
      progressPct: Math.min(100, Math.round((this.elapsed / this.roundDuration) * 100)),
      championshipIndex: this.championshipIndex,
      championshipTotal: GAME_IDS.length,
      championshipResults: this.championshipResults.slice(),
      familyPlayers: this.familyPlayers.slice(),
      familyTurnIndex: this.familyTurnIndex,
      familyBoard: this.familyBoard.slice(),
      lastResult: this.lastResult,
      newlyUnlocked: this.newlyUnlocked.slice(),
      holi: this.holi?.world ?? null,
      diwali: this.diwali?.world ?? null,
      sankranti: this.sankranti?.world ?? null,
      onam: this.onam?.world ?? null,
      events: this.latestEvents.slice(),
      save: this.save,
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
    this.heldKeys.clear();
    this.sound.dispose();
  }

  public startLoop(): void {
    this.stopLoop();
    if (typeof requestAnimationFrame !== 'function') return;
    const generation = ++this.loopGeneration;
    this.lastTimestampMs = null;

    const frame = (ts: number): void => {
      if (generation !== this.loopGeneration) return;
      if (this.lastTimestampMs === null) this.lastTimestampMs = ts;
      const dt = (ts - this.lastTimestampMs) / 1000;
      this.lastTimestampMs = ts;
      this.advanceTime(dt);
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
    if (!Number.isFinite(dtSeconds) || dtSeconds <= 0 || this.phase !== 'playing') {
      return;
    }
    const clamped = Math.min(dtSeconds, MAX_FRAME_DT);
    this.accumulator += clamped;
    let stepped = false;

    while (this.accumulator + 1e-9 >= FIXED_DT) {
      this.accumulator = Math.max(0, this.accumulator - FIXED_DT);
      if (this.phase !== 'playing') {
        this.accumulator = 0;
        break;
      }
      this.stepOneTick();
      stepped = true;
    }

    if (stepped) {
      this.emit();
    }
  }

  // --- Mode & Game Launch ---

  public startQuickPlay(gameId: GameId): void {
    this.sound.unlock();
    this.mode = 'quick';
    this.championshipIndex = 0;
    this.championshipResults = [];
    this.startRound(gameId, `${gameId}-${Date.now()}`);
  }

  public startChampionship(): void {
    this.sound.unlock();
    this.mode = 'championship';
    this.championshipIndex = 0;
    this.championshipResults = [];
    this.seedCode = `CHAMP-${getTodaySeedCode()}`;
    this.startRound(GAME_IDS[0], `${this.seedCode}-0`);
  }

  public startDailyChallenge(seed = getTodaySeedCode()): void {
    this.sound.unlock();
    this.mode = 'daily';
    this.seedCode = seed.trim().toUpperCase() || getTodaySeedCode();
    this.championshipIndex = 0;
    this.championshipResults = [];
    this.startRound(GAME_IDS[0], `${this.seedCode}-0`);
  }

  public startFamilyMode(players: readonly string[], gameId: GameId): void {
    this.sound.unlock();
    const cleaned = players
      .map((p) => p.trim().slice(0, 16))
      .filter((p) => p.length > 0)
      .slice(0, 4);
    this.familyPlayers = cleaned.length >= 2 ? cleaned : ['Player 1', 'Player 2'];
    this.familyTurnIndex = 0;
    this.familyBoard = this.familyPlayers.map((name) => ({ name, scores: {}, total: 0 }));
    this.mode = 'family';
    this.seedCode = `FAM-${Date.now()}`;
    this.startRound(gameId, this.seedCode);
  }

  public nextTurnOrRound(): void {
    if (this.mode === 'championship' || this.mode === 'daily') {
      if (this.championshipIndex + 1 < GAME_IDS.length) {
        this.championshipIndex += 1;
        this.startRound(GAME_IDS[this.championshipIndex], `${this.seedCode}-${this.championshipIndex}`);
        return;
      }
      this.phase = 'summary';
      this.emit();
      return;
    }

    if (this.mode === 'family') {
      if (this.familyTurnIndex + 1 < this.familyPlayers.length) {
        this.familyTurnIndex += 1;
        this.startRound(this.activeGame, this.seedCode);
        return;
      }
      this.phase = 'summary';
      this.emit();
      return;
    }

    // Quick Play retry
    this.startRound(this.activeGame, `${this.activeGame}-${Date.now()}`);
  }

  public restartCurrentRound(): void {
    this.startRound(
      this.activeGame,
      this.mode === 'quick' ? `${this.activeGame}-${Date.now()}` : `${this.seedCode}-${this.championshipIndex}`,
    );
  }

  public returnToLobby(): void {
    this.phase = 'lobby';
    this.heldKeys.clear();
    this.accumulator = 0;
    this.sound.setPaused(true);
    this.emit();
  }

  public pause(): void {
    if (this.phase !== 'playing') return;
    this.phase = 'paused';
    this.heldKeys.clear();
    this.accumulator = 0;
    this.sound.setPaused(true);
    this.emit();
  }

  public resume(): void {
    if (this.phase !== 'paused') return;
    this.phase = 'playing';
    this.lastTimestampMs = null;
    this.sound.setPaused(false);
    this.emit();
  }

  public setMuted(muted: boolean): void {
    this.save = { ...this.save, muted };
    this.sound.setMuted(muted);
    saveProgress(this.save, this.storage);
    this.emit();
  }

  public toggleMute(): void {
    this.setMuted(!this.save.muted);
  }

  public setReducedMotion(reducedMotion: boolean): void {
    this.save = { ...this.save, reducedMotion };
    saveProgress(this.save, this.storage);
    this.emit();
  }

  public setPlayerName(name: string): void {
    const clean = name.trim().slice(0, 18) || 'Guest';
    this.save = { ...this.save, playerName: clean };
    saveProgress(this.save, this.storage);
    this.emit();
  }

  public setCosmetic(cosmetic: CosmeticId): void {
    this.save = { ...this.save, cosmetic };
    saveProgress(this.save, this.storage);
    this.emit();
  }

  // --- Gameplay Controls ---

  public handleWorldClick(worldX: number, worldZ: number): void {
    if (this.phase !== 'playing') return;
    this.sound.unlock();
    let events: GameEvent[] = [];
    if (this.activeGame === 'holi' && this.holi) {
      events = throwHoliAt(this.holi, worldX, worldZ);
    } else if (this.activeGame === 'diwali' && this.diwali) {
      events = tapDiwaliAt(this.diwali, worldX, worldZ);
    }
    if (events.length > 0) {
      this.latestEvents = events;
      this.sound.handleEvents(events);
    }
    this.emit();
  }

  public steerOnam(delta: -1 | 1): void {
    if (this.phase !== 'playing' || this.activeGame !== 'onam' || !this.onam) return;
    this.sound.unlock();
    steerOnamLane(this.onam, delta);
    this.emit();
  }

  public setPointerDrag(active: boolean, normX = 0, normY = 0): void {
    this.pointerDragActive = active;
    this.pointerNormX = Math.max(-1, Math.min(1, normX));
    this.pointerNormY = Math.max(-1, Math.min(1, normY));
    if (active && this.phase === 'playing' && this.activeGame === 'onam' && this.onam) {
      setOnamNormalizedX(this.onam, this.pointerNormX);
    }
  }

  public pressButtonSteer(dir: 'L' | 'R' | 'U' | 'D', down: boolean): void {
    const code =
      dir === 'L' ? 'ArrowLeft' : dir === 'R' ? 'ArrowRight' : dir === 'U' ? 'ArrowUp' : 'ArrowDown';
    if (down) {
      this.heldKeys.add(code);
      if (this.activeGame === 'onam' && (dir === 'L' || dir === 'R')) {
        this.steerOnam(dir === 'L' ? -1 : 1);
      }
    } else {
      this.heldKeys.delete(code);
    }
  }

  public readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (event.code === 'Escape') {
      if (this.phase === 'playing') this.pause();
      else if (this.phase === 'paused') this.resume();
      return;
    }
    if (event.code === 'KeyM' && !event.repeat && this.phase !== 'lobby') {
      this.toggleMute();
      return;
    }
    if (this.phase !== 'playing') return;

    if (
      ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyA', 'KeyD', 'KeyW', 'KeyS'].includes(
        event.code,
      )
    ) {
      event.preventDefault();
      this.heldKeys.add(event.code);

      if (this.activeGame === 'onam' && !event.repeat) {
        if (event.code === 'ArrowLeft' || event.code === 'KeyA') this.steerOnam(-1);
        if (event.code === 'ArrowRight' || event.code === 'KeyD') this.steerOnam(1);
      }
    }
  };

  public readonly handleKeyUp = (event: KeyboardEvent): void => {
    this.heldKeys.delete(event.code);
  };

  // --- Internal Lifecycle ---

  private startRound(gameId: GameId, roundSeed: string): void {
    const rng = createSeededRng(roundSeed);
    this.activeGame = gameId;
    this.elapsed = 0;
    this.accumulator = 0;
    this.lastResult = null;
    this.newlyUnlocked = [];
    this.latestEvents = [];
    this.heldKeys.clear();
    this.steerLatch = 0;
    this.holi = null;
    this.diwali = null;
    this.sankranti = null;
    this.onam = null;

    if (gameId === 'holi') this.holi = createHoliRuntime(rng, this.roundDuration);
    else if (gameId === 'diwali') this.diwali = createDiwaliRuntime(rng, this.roundDuration);
    else if (gameId === 'sankranti') this.sankranti = createSankrantiRuntime(rng, this.roundDuration);
    else this.onam = createOnamRuntime(rng, this.roundDuration);

    this.phase = 'playing';
    this.sound.setPaused(false);
    this.emit();
  }

  private stepOneTick(): void {
    this.elapsed += FIXED_DT;
    let events: GameEvent[] = [];

    if (this.activeGame === 'holi' && this.holi) {
      events = stepHoli(this.holi, FIXED_DT);
    } else if (this.activeGame === 'diwali' && this.diwali) {
      events = stepDiwali(this.diwali, FIXED_DT);
    } else if (this.activeGame === 'sankranti' && this.sankranti) {
      const moveX = this.computeMoveAxis('L', 'R');
      const moveY = this.computeMoveAxis('D', 'U');
      events = stepSankranti(this.sankranti, { moveX, moveY }, FIXED_DT);
    } else if (this.activeGame === 'onam' && this.onam) {
      const steerDir = this.computeMoveAxis('L', 'R');
      events = stepOnam(this.onam, steerDir, FIXED_DT);
    }

    this.latestEvents = events;
    if (events.length > 0) this.sound.handleEvents(events);

    const outOfTime = this.elapsed >= this.roundDuration;
    const outOfShields = this.activeGame === 'sankranti' && (this.sankranti?.shields ?? 1) <= 0;
    if (outOfTime || outOfShields) {
      this.finishRound();
    }
  }

  private computeMoveAxis(neg: 'L' | 'D', pos: 'R' | 'U'): number {
    if (this.pointerDragActive) {
      if (neg === 'L') return this.pointerNormX * 1.4;
      return -this.pointerNormY * 1.4;
    }
    const leftHeld = this.heldKeys.has('ArrowLeft') || this.heldKeys.has('KeyA');
    const rightHeld = this.heldKeys.has('ArrowRight') || this.heldKeys.has('KeyD');
    const downHeld = this.heldKeys.has('ArrowDown') || this.heldKeys.has('KeyS');
    const upHeld = this.heldKeys.has('ArrowUp') || this.heldKeys.has('KeyW');

    if (neg === 'L' && pos === 'R') {
      return (rightHeld ? 1 : 0) - (leftHeld ? 1 : 0) + this.steerLatch;
    }
    return (upHeld ? 1 : 0) - (downHeld ? 1 : 0);
  }

  private finishRound(): void {
    this.heldKeys.clear();
    let bonus = 0;
    let detailLabel = '';

    if (this.activeGame === 'holi' && this.holi) {
      detailLabel = `${this.holi.world.hits} hits · Max ${this.holi.maxCombo}× combo`;
    } else if (this.activeGame === 'diwali' && this.diwali) {
      detailLabel = `${this.diwali.world.totalIgnited} diyas lit`;
    } else if (this.activeGame === 'sankranti' && this.sankranti) {
      detailLabel = `${this.sankranti.world.starsCollected} stars · ${this.sankranti.world.kitesCut} kites cut`;
    } else if (this.activeGame === 'onam' && this.onam) {
      const rank = this.onam.world.rank;
      bonus = rank === 1 ? 400 : rank === 2 ? 220 : rank === 3 ? 100 : 0;
      this.onam.score += bonus;
      detailLabel = `Finished #${rank} of 4 · ${this.onam.world.flowersCollected} flowers`;
    }

    const score = this.currentScore();
    const stars = computeArcadeStars(score);
    const maxCombo = this.currentMaxCombo();
    const activePlayer =
      this.mode === 'family' ? this.familyPlayers[this.familyTurnIndex] : this.save.playerName;

    const result: RoundResult = {
      gameId: this.activeGame,
      playerName: activePlayer,
      score,
      stars,
      maxCombo,
      detailLabel,
    };
    this.lastResult = result;

    if (this.mode === 'championship' || this.mode === 'daily') {
      this.championshipResults = [...this.championshipResults, result];
    } else if (this.mode === 'family') {
      this.familyBoard = this.familyBoard.map((entry, idx) => {
        if (idx !== this.familyTurnIndex) return entry;
        const scores = { ...entry.scores, [this.activeGame]: score };
        return {
          ...entry,
          scores,
          total: Object.values(scores).reduce((a, b) => a + (b ?? 0), 0),
        };
      });
    }

    // Evaluate Achievements
    const unlocked: AchievementId[] = [];
    if (this.activeGame === 'holi' && maxCombo >= 5) unlocked.push('holi_combo5');
    if (this.activeGame === 'diwali' && (this.diwali?.world.totalIgnited ?? 0) >= 14) {
      unlocked.push('diwali_chain');
    }
    if (this.activeGame === 'sankranti' && (this.sankranti?.world.kitesCut ?? 0) >= 1) {
      unlocked.push('sankranti_cutter');
    }
    if (this.activeGame === 'onam' && (this.onam?.world.rank ?? 4) === 1) {
      unlocked.push('onam_first');
    }
    if (
      (this.mode === 'championship' || this.mode === 'daily') &&
      this.championshipIndex === GAME_IDS.length - 1
    ) {
      unlocked.push('grand_champion');
    }
    if (this.mode === 'daily') unlocked.push('daily_player');

    const outcome = recordRoundOutcome(this.save, {
      gameId: this.activeGame,
      score,
      stars,
      unlocked,
      dailyKey: this.mode === 'daily' ? `${this.seedCode}:${this.activeGame}` : undefined,
    });
    this.save = outcome.next;
    this.newlyUnlocked = outcome.newlyUnlocked;
    saveProgress(this.save, this.storage);

    const endEvent: GameEvent = { type: 'round_complete', gameId: this.activeGame, score, stars };
    this.latestEvents = [endEvent];
    this.sound.handleEvents(this.latestEvents);
    this.phase = 'round_over';
  }

  private currentScore(): number {
    if (this.activeGame === 'holi') return this.holi?.score ?? 0;
    if (this.activeGame === 'diwali') return this.diwali?.score ?? 0;
    if (this.activeGame === 'sankranti') return this.sankranti?.score ?? 0;
    return this.onam?.score ?? 0;
  }

  private currentCombo(): number {
    if (this.activeGame === 'holi') return this.holi?.combo ?? 0;
    if (this.activeGame === 'diwali') return this.diwali?.combo ?? 0;
    if (this.activeGame === 'sankranti') return this.sankranti?.combo ?? 0;
    return this.onam?.combo ?? 0;
  }

  private currentMaxCombo(): number {
    if (this.activeGame === 'holi') return this.holi?.maxCombo ?? 0;
    if (this.activeGame === 'diwali') return this.diwali?.maxCombo ?? 0;
    if (this.activeGame === 'sankranti') return this.sankranti?.maxCombo ?? 0;
    return this.onam?.maxCombo ?? 0;
  }

  private currentShields(): number {
    if (this.activeGame === 'sankranti') return this.sankranti?.shields ?? 3;
    if (this.activeGame === 'onam') return this.onam?.shields ?? 3;
    return 3;
  }

  private attachDomListeners(): void {
    if (this.listenersAttached || typeof window === 'undefined') return;
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    this.listenersAttached = true;
  }

  private detachDomListeners(): void {
    if (!this.listenersAttached || typeof window === 'undefined') return;
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    this.listenersAttached = false;
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const l of this.listeners) l(snap);
  }
}
