import { SoundEngine } from '../audio/soundEngine.ts';
import { createDiwaliRuntime, stepDiwali, tapDiwaliAt, type DiwaliRuntime } from './engines/diwaliEngine.ts';
import { createHoliRuntime, stepHoli, throwHoliAt, type HoliRuntime } from './engines/holiEngine.ts';
import { createOnamRuntime, stepOnam, steerOnamLane, type OnamRuntime } from './engines/onamEngine.ts';
import {
  createSankrantiRuntime,
  stepSankranti,
  triggerSankrantiSlash,
  type SankrantiRuntime,
} from './engines/sankrantiEngine.ts';
import { loadProgress, recordRoundOutcome, saveProgress } from './storage.ts';
import {
  FIXED_DT,
  MAX_FRAME_DT,
  ROUND_DURATION_SECONDS,
  TRIAL_STEPS_REQUIRED,
  computeArcadeStars,
  createSeededRng,
  type ArcadeProgress,
  type ArcadeSnapshot,
  type GameEvent,
  type GameId,
  type MultiplayerStanding,
  type PlayMode,
  type RoundResult,
  type ScreenPhase,
} from './types.ts';

export type SnapshotListener = (snapshot: ArcadeSnapshot) => void;

export interface ArcadeControllerOptions {
  readonly soundEngine?: SoundEngine;
  readonly storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
  readonly roundDuration?: number;
  readonly skipTrialByDefault?: boolean;
}

export class ArcadeController {
  private readonly sound: SoundEngine;
  private readonly storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
  private readonly roundDuration: number;
  private readonly skipTrialByDefault: boolean;
  private readonly listeners = new Set<SnapshotListener>();

  private save: ArcadeProgress;
  private activeGame: GameId = 'holi';
  private mode: PlayMode = 'solo';
  private phase: ScreenPhase = 'login';
  private trialStep = 0;

  private multiplayerPlayers: string[] = [];
  private multiplayerTurnIndex = 0;
  private multiplayerStandings: MultiplayerStanding[] = [];
  private matchSeed = '';

  private holi: HoliRuntime | null = null;
  private diwali: DiwaliRuntime | null = null;
  private sankranti: SankrantiRuntime | null = null;
  private onam: OnamRuntime | null = null;

  private elapsed = 0;
  private feverBonus = 0;
  private lastRawScore = 0;
  private lastTickSecond = -1;
  private lastResult: RoundResult | null = null;
  private latestEvents: GameEvent[] = [];

  private heldKeys = new Set<string>();
  private pointerDragActive = false;
  private pointerNormX = 0;

  private accumulator = 0;
  private rafId: number | null = null;
  private loopGeneration = 0;
  private lastTimestampMs: number | null = null;
  private listenersAttached = false;

  constructor(options: ArcadeControllerOptions = {}) {
    this.storage = options.storage;
    this.roundDuration = options.roundDuration ?? ROUND_DURATION_SECONDS;
    this.skipTrialByDefault = Boolean(options.skipTrialByDefault);
    this.save = loadProgress(this.storage);
    this.sound = options.soundEngine ?? new SoundEngine(this.save.muted);
    this.sound.setMuted(this.save.muted);
  }

  public getSnapshot(): ArcadeSnapshot {
    return {
      activeGame: this.activeGame,
      mode: this.mode,
      phase: this.phase,
      trialStep: this.trialStep,
      trialTotal: TRIAL_STEPS_REQUIRED,
      elapsed: this.elapsed,
      timeLeft: Math.max(0, this.roundDuration - this.elapsed),
      duration: this.roundDuration,
      score: this.currentScore(),
      combo: this.currentCombo(),
      maxCombo: this.currentMaxCombo(),
      shields: this.currentShields(),
      feverActive: this.isFeverActive(),
      scoreMultiplier: this.isFeverActive() ? 2 : 1,
      bestToBeat: this.save.bestScores[this.activeGame] ?? 0,
      multiplayerPlayers: this.multiplayerPlayers.slice(),
      multiplayerTurnIndex: this.multiplayerTurnIndex,
      multiplayerStandings: this.multiplayerStandings.slice(),
      lastResult: this.lastResult,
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
    if (
      !Number.isFinite(dtSeconds) ||
      dtSeconds <= 0 ||
      (this.phase !== 'playing' && this.phase !== 'trial')
    ) {
      return;
    }
    const clamped = Math.min(dtSeconds, MAX_FRAME_DT);
    this.accumulator += clamped;
    let stepped = false;

    while (this.accumulator + 1e-9 >= FIXED_DT) {
      this.accumulator = Math.max(0, this.accumulator - FIXED_DT);
      if (this.phase !== 'playing' && this.phase !== 'trial') {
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

  // --- Login, Solo & Multiplayer Flow ---

  public loginPlayer(name: string): boolean {
    const clean = name.trim().slice(0, 20);
    if (!clean) return false;
    this.sound.unlock();
    this.save = { ...this.save, playerName: clean, hasLoggedIn: true };
    saveProgress(this.save, this.storage);
    this.phase = 'lobby';
    this.emit();
    return true;
  }

  public switchPlayer(): void {
    this.heldKeys.clear();
    this.phase = 'login';
    this.emit();
  }

  public startGame(gameId: GameId): void {
    this.sound.unlock();
    this.mode = 'solo';
    this.multiplayerPlayers = [];
    this.multiplayerStandings = [];
    this.multiplayerTurnIndex = 0;
    this.activeGame = gameId;
    this.matchSeed = `${gameId}-${Date.now()}`;
    if (this.skipTrialByDefault) {
      this.beginRealRound(gameId);
    } else {
      this.beginTrialRound(gameId);
    }
  }

  public startMultiplayer(gameId: GameId, players: readonly string[]): void {
    this.sound.unlock();
    const cleaned = players
      .map((p) => p.trim().slice(0, 18))
      .filter((p) => p.length > 0)
      .slice(0, 4);
    this.multiplayerPlayers = cleaned.length >= 2 ? cleaned : [this.save.playerName || 'Player 1', 'Player 2'];
    this.multiplayerTurnIndex = 0;
    this.multiplayerStandings = [];
    this.mode = 'multiplayer';
    this.activeGame = gameId;
    this.matchSeed = `mp-${gameId}-${Date.now()}`;

    if (this.skipTrialByDefault) {
      this.beginRealRound(gameId);
    } else {
      this.beginTrialRound(gameId);
    }
  }

  public nextMultiplayerTurn(): void {
    if (this.mode !== 'multiplayer') {
      this.restartCurrentRound();
      return;
    }
    if (this.multiplayerTurnIndex + 1 < this.multiplayerPlayers.length) {
      this.multiplayerTurnIndex += 1;
      this.beginRealRound(this.activeGame);
      return;
    }
    this.phase = 'mp_summary';
    this.emit();
  }

  public skipTrial(): void {
    if (this.phase !== 'trial') return;
    this.beginRealRound(this.activeGame);
  }

  public restartCurrentRound(): void {
    this.beginRealRound(this.activeGame);
  }

  public returnToLobby(): void {
    this.phase = 'lobby';
    this.mode = 'solo';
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

  // --- Gameplay Controls ---

  public handleWorldClick(worldX: number, worldZ: number): void {
    if (this.phase !== 'playing' && this.phase !== 'trial') return;
    this.sound.unlock();
    let events: GameEvent[] = [];
    if (this.activeGame === 'holi' && this.holi) {
      events = throwHoliAt(this.holi, worldX, worldZ);
    } else if (this.activeGame === 'diwali' && this.diwali) {
      events = tapDiwaliAt(this.diwali, worldX, worldZ);
    }
    const rawScore = this.rawEngineScore();
    if (this.phase === 'playing' && rawScore > this.lastRawScore && this.isFeverActive()) {
      this.feverBonus += rawScore - this.lastRawScore;
    }
    this.lastRawScore = rawScore;

    this.latestEvents = events;
    this.sound.handleEvents(events);
    this.evaluateTrialEvents(events);
    this.emit();
  }

  /** Moves exactly 1 lane Left (-1) or Right (+1) across the 3 Subway-Surfers-style Onam lanes. */
  public steerOnam(delta: -1 | 1): void {
    if ((this.phase !== 'playing' && this.phase !== 'trial') || this.activeGame !== 'onam' || !this.onam) {
      return;
    }
    this.sound.unlock();
    steerOnamLane(this.onam, delta);
    this.emit();
  }

  /** Triggers Sankranti Manja Slash Dash (Spacebar / Slash button). */
  public triggerSankrantiSlash(): void {
    if ((this.phase !== 'playing' && this.phase !== 'trial') || this.activeGame !== 'sankranti' || !this.sankranti) {
      return;
    }
    this.sound.unlock();
    const events = triggerSankrantiSlash(this.sankranti);
    if (events.length > 0) {
      this.latestEvents = events;
      this.sound.handleEvents(events);
      this.emit();
    }
  }

  public setPointerDrag(active: boolean, normX = 0, _normY = 0): void {
    this.pointerDragActive = active;
    this.pointerNormX = Math.max(-1, Math.min(1, normX));
  }

  public pressButtonSteer(dir: 'L' | 'R' | 'U' | 'D' | 'SLASH', down: boolean): void {
    if (this.activeGame === 'onam') {
      if (down && (dir === 'L' || dir === 'R')) {
        this.steerOnam(dir === 'L' ? -1 : 1);
      }
      return;
    }
    if (dir === 'SLASH') {
      if (down) this.triggerSankrantiSlash();
      return;
    }
    const code =
      dir === 'L' ? 'ArrowLeft' : dir === 'R' ? 'ArrowRight' : dir === 'U' ? 'ArrowUp' : 'ArrowDown';
    if (down) this.heldKeys.add(code);
    else this.heldKeys.delete(code);
  }

  public readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (event.code === 'Escape') {
      if (this.phase === 'playing') this.pause();
      else if (this.phase === 'paused') this.resume();
      return;
    }
    if (event.code === 'KeyM' && !event.repeat && this.phase !== 'login' && this.phase !== 'lobby') {
      this.toggleMute();
      return;
    }
    if (this.phase !== 'playing' && this.phase !== 'trial') return;

    if (event.code === 'Space' && this.activeGame === 'sankranti') {
      event.preventDefault();
      if (!event.repeat) this.triggerSankrantiSlash();
      return;
    }

    if (
      ['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD'].includes(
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

  // --- Internal Runtimes ---

  private beginTrialRound(gameId: GameId): void {
    const rng = createSeededRng(`${this.matchSeed}-trial`);
    this.activeGame = gameId;
    this.trialStep = 0;
    this.elapsed = 0;
    this.feverBonus = 0;
    this.lastRawScore = 0;
    this.lastTickSecond = -1;
    this.accumulator = 0;
    this.lastResult = null;
    this.latestEvents = [];
    this.heldKeys.clear();
    this.holi = null;
    this.diwali = null;
    this.sankranti = null;
    this.onam = null;

    if (gameId === 'holi') this.holi = createHoliRuntime(rng, this.roundDuration, true);
    else if (gameId === 'diwali') this.diwali = createDiwaliRuntime(rng, this.roundDuration, true);
    else if (gameId === 'sankranti') this.sankranti = createSankrantiRuntime(rng, this.roundDuration, true);
    else this.onam = createOnamRuntime(rng, this.roundDuration, true);

    this.phase = 'trial';
    this.sound.setPaused(false);
    this.emit();
  }

  private beginRealRound(gameId: GameId): void {
    const rng = createSeededRng(this.matchSeed || `${gameId}-${Date.now()}`);
    this.activeGame = gameId;
    this.trialStep = TRIAL_STEPS_REQUIRED;
    this.elapsed = 0;
    this.feverBonus = 0;
    this.lastRawScore = 0;
    this.lastTickSecond = -1;
    this.accumulator = 0;
    this.lastResult = null;
    this.latestEvents = [];
    this.heldKeys.clear();
    this.holi = null;
    this.diwali = null;
    this.sankranti = null;
    this.onam = null;

    if (gameId === 'holi') this.holi = createHoliRuntime(rng, this.roundDuration, false);
    else if (gameId === 'diwali') this.diwali = createDiwaliRuntime(rng, this.roundDuration, false);
    else if (gameId === 'sankranti') this.sankranti = createSankrantiRuntime(rng, this.roundDuration, false);
    else this.onam = createOnamRuntime(rng, this.roundDuration, false);

    this.phase = 'playing';
    this.sound.setPaused(false);
    this.emit();
  }

  private evaluateTrialEvents(events: readonly GameEvent[]): void {
    if (this.phase !== 'trial') return;
    let inc = 0;
    for (const ev of events) {
      if (
        (this.activeGame === 'holi' && ev.type === 'holi_hit') ||
        (this.activeGame === 'diwali' && ev.type === 'diwali_cascade' && ev.depth >= 2) ||
        (this.activeGame === 'sankranti' && (ev.type === 'kite_star' || ev.type === 'kite_cut')) ||
        (this.activeGame === 'onam' && ev.type === 'boat_pickup')
      ) {
        inc += 1;
      }
    }
    if (inc > 0) {
      this.trialStep = Math.min(TRIAL_STEPS_REQUIRED, this.trialStep + inc);
      if (this.trialStep >= TRIAL_STEPS_REQUIRED) {
        this.sound.playFanfare();
        this.beginRealRound(this.activeGame);
      }
    }
  }

  private stepOneTick(): void {
    if (this.phase === 'playing') {
      this.elapsed += FIXED_DT;
    }

    let events: GameEvent[] = [];
    if (this.activeGame === 'holi' && this.holi) {
      events = stepHoli(this.holi, FIXED_DT);
    } else if (this.activeGame === 'diwali' && this.diwali) {
      events = stepDiwali(this.diwali, FIXED_DT);
    } else if (this.activeGame === 'sankranti' && this.sankranti) {
      const moveX = this.computeMoveX();
      events = stepSankranti(this.sankranti, { moveX }, FIXED_DT);
    } else if (this.activeGame === 'onam' && this.onam) {
      events = stepOnam(this.onam, FIXED_DT);
    }

    this.latestEvents = events;
    if (events.length > 0) {
      this.sound.handleEvents(events);
      this.evaluateTrialEvents(events);
    }
    this.syncFeverAndCountdown();

    if (this.phase === 'playing') {
      const outOfTime = this.elapsed >= this.roundDuration;
      const outOfShields = this.activeGame === 'sankranti' && (this.sankranti?.shields ?? 1) <= 0;
      if (outOfTime || outOfShields) {
        this.finishRound();
      }
    }
  }

  private computeMoveX(): number {
    if (this.pointerDragActive) {
      return this.pointerNormX * 1.45;
    }
    const leftHeld = this.heldKeys.has('ArrowLeft') || this.heldKeys.has('KeyA');
    const rightHeld = this.heldKeys.has('ArrowRight') || this.heldKeys.has('KeyD');
    return (rightHeld ? 1 : 0) - (leftHeld ? 1 : 0);
  }

  private finishRound(): void {
    this.heldKeys.clear();
    let detailLabel = '';

    if (this.activeGame === 'holi' && this.holi) {
      detailLabel = `${this.holi.world.hits} targets popped · Max ${this.holi.maxCombo}× streak`;
    } else if (this.activeGame === 'diwali' && this.diwali) {
      detailLabel = `${this.diwali.world.totalCascade} orbs chained · Best ${this.diwali.world.bestChain}× cascade`;
    } else if (this.activeGame === 'sankranti' && this.sankranti) {
      detailLabel = `${this.sankranti.world.starsCollected} stars collected · ${this.sankranti.world.kitesCut} kites cut`;
    } else if (this.activeGame === 'onam' && this.onam) {
      const rank = this.onam.world.rank;
      const bonus = rank === 1 ? 400 : rank === 2 ? 220 : rank === 3 ? 100 : 0;
      this.onam.score += bonus;
      detailLabel = `Finished #${rank} of 4 · ${this.onam.world.flowersCollected} lotus flowers`;
    }

    const score = this.currentScore();
    const stars = computeArcadeStars(score);
    const maxCombo = this.currentMaxCombo();
    const playerName =
      this.mode === 'multiplayer'
        ? this.multiplayerPlayers[this.multiplayerTurnIndex] ?? 'Player'
        : this.save.playerName || 'Player';

    this.lastResult = {
      gameId: this.activeGame,
      playerName,
      score,
      stars,
      maxCombo,
      detailLabel,
    };

    if (this.mode === 'multiplayer') {
      this.multiplayerStandings = [
        ...this.multiplayerStandings,
        { name: playerName, score, stars, detailLabel },
      ];
    }

    this.save = recordRoundOutcome(this.save, {
      gameId: this.activeGame,
      score,
      stars,
    });
    saveProgress(this.save, this.storage);

    this.latestEvents = [{ type: 'round_complete', gameId: this.activeGame, score, stars }];
    this.sound.handleEvents(this.latestEvents);
    this.phase = 'round_over';
  }

  private rawEngineScore(): number {
    if (this.activeGame === 'holi') return this.holi?.score ?? 0;
    if (this.activeGame === 'diwali') return this.diwali?.score ?? 0;
    if (this.activeGame === 'sankranti') return this.sankranti?.score ?? 0;
    return this.onam?.score ?? 0;
  }

  private currentScore(): number {
    return this.rawEngineScore() + this.feverBonus;
  }

  private isFeverActive(): boolean {
    if (this.phase !== 'playing') return false;
    const timeLeft = Math.max(0, this.roundDuration - this.elapsed);
    return timeLeft <= 8.0 || this.currentCombo() >= 4;
  }

  private syncFeverAndCountdown(): void {
    const rawScore = this.rawEngineScore();
    if (this.phase === 'playing' && rawScore > this.lastRawScore && this.isFeverActive()) {
      this.feverBonus += rawScore - this.lastRawScore;
    }
    this.lastRawScore = rawScore;

    if (this.phase === 'playing') {
      const secs = Math.ceil(Math.max(0, this.roundDuration - this.elapsed));
      if (secs >= 1 && secs <= 5 && secs !== this.lastTickSecond) {
        this.lastTickSecond = secs;
        this.sound.playTick(secs <= 3);
      }
    }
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
