export type GameId = 'holi' | 'diwali' | 'sankranti' | 'onam';

export type PlayMode = 'solo' | 'multiplayer';

export type ScreenPhase =
  | 'login'
  | 'lobby'
  | 'trial'
  | 'playing'
  | 'paused'
  | 'round_over'
  | 'mp_summary';

export const GAME_IDS: readonly GameId[] = ['holi', 'diwali', 'sankranti', 'onam'];

// 120 Hz fixed physics step for smooth high-refresh-rate desktop & mobile play
export const FIXED_DT = 1 / 120;
export const MAX_FRAME_DT = 0.1;
export const ROUND_DURATION_SECONDS = 30;
export const TRIAL_STEPS_REQUIRED = 4;

export interface GameCatalogEntry {
  readonly id: GameId;
  readonly name: string;
  readonly subtitle: string;
  readonly tagline: string;
  readonly controlHint: string;
  readonly trialInstruction: string;
  readonly accentHex: string;
  readonly secondaryHex: string;
}

export const GAME_CATALOG: Readonly<Record<GameId, GameCatalogEntry>> = {
  holi: {
    id: 'holi',
    name: 'Holi',
    subtitle: 'Colour Blast',
    tagline: 'Pop moving colour balloons in the city plaza. Chain hits for big combos & dodge dark balloons!',
    controlHint: 'Click or Tap Balloons',
    trialInstruction: 'Click or tap any glowing colour balloon!',
    accentHex: '#F43F8E',
    secondaryHex: '#FBBF24',
  },
  diwali: {
    id: 'diwali',
    name: 'Diwali',
    subtitle: 'Sky Cascade',
    tagline: 'Tap intersections to launch expanding Golden Firework Rings—chain 10+ drifting Sky Orbs in one blast!',
    controlHint: 'Tap Clusters to Chain-Explode',
    trialInstruction: 'Tap near floating Sky Orbs to expand a Golden Chain Ring!',
    accentHex: '#FFB72B',
    secondaryHex: '#FFF3B0',
  },
  sankranti: {
    id: 'sankranti',
    name: 'Sankranti',
    subtitle: 'Kite Clash',
    tagline: 'Steer Left & Right to collect spinning Golden Stars and press SPACE to slash rival kites!',
    controlHint: '← / → + SPACE to Slash Rivals',
    trialInstruction: 'Move ← / → to catch Golden Stars — press SPACE to Slash!',
    accentHex: '#2EC7F6',
    secondaryHex: '#FFE484',
  },
  onam: {
    id: 'onam',
    name: 'Onam',
    subtitle: 'Boat Rush',
    tagline: 'Race in 3 river lanes like Subway Surfers — tap Left/Right to switch lanes, grab flowers & pass rivals!',
    controlHint: '← / → or Tap Left / Right (3 Lanes)',
    trialInstruction: 'Tap ← Left or Right → once per lane to gather pink Lotus flowers!',
    accentHex: '#2CD493',
    secondaryHex: '#FBBF24',
  },
};

export interface HoliTarget {
  readonly id: number;
  readonly kind: 'color' | 'golden' | 'decoy';
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly vx: number;
  readonly bobPhase: number;
  readonly radius: number;
  readonly colorIndex: number;
  readonly hit: boolean;
}

export interface HoliProjectile {
  readonly id: number;
  readonly startX: number;
  readonly startZ: number;
  readonly targetX: number;
  readonly targetZ: number;
  readonly progress: number;
  readonly colorIndex: number;
}

export interface HoliWorldState {
  readonly targets: readonly HoliTarget[];
  readonly projectiles: readonly HoliProjectile[];
  readonly slowMoTimer: number;
  readonly hits: number;
  readonly misses: number;
  readonly lastCallout: string;
}

export interface CascadeOrb {
  readonly id: number;
  readonly kind: 'orb' | 'mega' | 'dud';
  readonly x: number;
  readonly z: number;
  readonly vx: number;
  readonly vz: number;
  readonly radius: number;
  readonly colorIndex: number;
}

export interface BlastWave {
  readonly id: number;
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly maxRadius: number;
  readonly age: number;
  readonly life: number;
  readonly depth: number;
  readonly colorIndex: number;
}

export interface DiwaliWorldState {
  readonly orbs: readonly CascadeOrb[];
  readonly waves: readonly BlastWave[];
  readonly reloadCooldown: number;
  readonly terraceGlow: number;
  readonly totalCascade: number;
  readonly bestChain: number;
  readonly lastCallout: string;
}

export interface SkyEntity {
  readonly id: number;
  readonly kind: 'star' | 'power' | 'rival' | 'crow';
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly vx: number;
  readonly vz: number;
  readonly colorIndex: number;
  readonly collected: boolean;
  readonly nearMissed: boolean;
}

export interface SankrantiWorldState {
  readonly playerX: number;
  readonly playerY: number;
  readonly playerTilt: number;
  readonly slashTimer: number;
  readonly slashCooldown: number;
  readonly boostTimer: number;
  readonly invulnTimer: number;
  readonly windGustX: number;
  readonly distance: number;
  readonly entities: readonly SkyEntity[];
  readonly starsCollected: number;
  readonly kitesCut: number;
  readonly lastCallout: string;
}

export interface BoatOpponent {
  readonly id: number;
  readonly name: string;
  readonly lane: number;
  readonly x: number;
  readonly progress: number;
  readonly baseSpeed: number;
  readonly colorHex: string;
}

export interface RiverItem {
  readonly id: number;
  readonly kind: 'flower' | 'boost' | 'log';
  readonly x: number;
  readonly z: number;
  readonly collected: boolean;
}

export interface OnamWorldState {
  readonly playerX: number;
  readonly targetLane: number; // 0 = Left, 1 = Middle, 2 = Right
  readonly playerSpeed: number;
  readonly boostTimer: number;
  readonly stunTimer: number;
  readonly distance: number;
  readonly rowPhase: number;
  readonly rank: number;
  readonly rivals: readonly BoatOpponent[];
  readonly items: readonly RiverItem[];
  readonly flowersCollected: number;
  readonly overtakes: number;
  readonly lastCallout: string;
}

export type GameEvent =
  | { readonly type: 'holi_hit'; readonly x: number; readonly y: number; readonly z: number; readonly golden: boolean; readonly combo: number }
  | { readonly type: 'holi_decoy'; readonly x: number; readonly y: number; readonly z: number }
  | { readonly type: 'diwali_cascade'; readonly x: number; readonly z: number; readonly depth: number; readonly mega: boolean; readonly colorIndex: number }
  | { readonly type: 'diwali_dud'; readonly x: number; readonly z: number }
  | { readonly type: 'kite_star'; readonly x: number; readonly y: number; readonly z: number; readonly power: boolean }
  | { readonly type: 'kite_cut'; readonly x: number; readonly y: number; readonly z: number }
  | { readonly type: 'kite_slash'; readonly x: number }
  | { readonly type: 'boat_pickup'; readonly x: number; readonly z: number; readonly boost: boolean }
  | { readonly type: 'overtake'; readonly rank: number }
  | { readonly type: 'hit_hazard'; readonly x: number; readonly y: number; readonly z: number }
  | { readonly type: 'round_complete'; readonly gameId: GameId; readonly score: number; readonly stars: 1 | 2 | 3 };

export interface RoundResult {
  readonly gameId: GameId;
  readonly playerName: string;
  readonly score: number;
  readonly stars: 1 | 2 | 3;
  readonly maxCombo: number;
  readonly detailLabel: string;
}

export interface MultiplayerStanding {
  readonly name: string;
  readonly score: number;
  readonly stars: 1 | 2 | 3;
  readonly detailLabel: string;
}

export interface ArcadeProgress {
  readonly version: 3;
  readonly playerName: string;
  readonly hasLoggedIn: boolean;
  readonly bestScores: Readonly<Partial<Record<GameId, number>>>;
  readonly bestStars: Readonly<Partial<Record<GameId, 1 | 2 | 3>>>;
  readonly muted: boolean;
  readonly reducedMotion: boolean;
}

export interface ArcadeSnapshot {
  readonly activeGame: GameId;
  readonly mode: PlayMode;
  readonly phase: ScreenPhase;
  readonly trialStep: number;
  readonly trialTotal: number;
  readonly elapsed: number;
  readonly timeLeft: number;
  readonly duration: number;
  readonly score: number;
  readonly combo: number;
  readonly maxCombo: number;
  readonly shields: number;
  readonly feverActive: boolean;
  readonly scoreMultiplier: number;
  readonly bestToBeat: number;
  readonly multiplayerPlayers: readonly string[];
  readonly multiplayerTurnIndex: number;
  readonly multiplayerStandings: readonly MultiplayerStanding[];
  readonly lastResult: RoundResult | null;
  readonly holi: HoliWorldState | null;
  readonly diwali: DiwaliWorldState | null;
  readonly sankranti: SankrantiWorldState | null;
  readonly onam: OnamWorldState | null;
  readonly events: readonly GameEvent[];
  readonly save: ArcadeProgress;
}

export interface RngStream {
  next(): number;
  range(min: number, max: number): number;
  int(min: number, maxInclusive: number): number;
}

export function hashSeedString(seed: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0 || 1;
}

export function createSeededRng(seed: string | number): RngStream {
  let state = typeof seed === 'number' ? (seed >>> 0 || 1) : hashSeedString(seed);
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (min: number, max: number) => min + next() * (max - min),
    int: (min: number, maxInclusive: number) => Math.floor(min + next() * (maxInclusive - min + 1)),
  };
}

export function computeArcadeStars(score: number): 1 | 2 | 3 {
  if (score >= 1200) return 3;
  if (score >= 550) return 2;
  return 1;
}
