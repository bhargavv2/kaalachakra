export type GameId = 'holi' | 'diwali' | 'sankranti' | 'onam';

export type PlayMode = 'quick' | 'championship' | 'family' | 'daily';

export type ScreenPhase =
  | 'lobby'
  | 'playing'
  | 'paused'
  | 'round_over'
  | 'summary';

export type CosmeticId = 'classic' | 'royal_gold' | 'prism_aura';

export type AchievementId =
  | 'holi_combo5'
  | 'diwali_chain'
  | 'sankranti_cutter'
  | 'onam_first'
  | 'grand_champion'
  | 'daily_player';

export const GAME_IDS: readonly GameId[] = ['holi', 'diwali', 'sankranti', 'onam'];

export const FIXED_DT = 1 / 60;
export const MAX_FRAME_DT = 0.1;
export const ROUND_DURATION_SECONDS = 45;

export interface GameCatalogEntry {
  readonly id: GameId;
  readonly name: string;
  readonly subtitle: string;
  readonly tagline: string;
  readonly controlHint: string;
  readonly touchHint: string;
  readonly accentHex: string;
  readonly secondaryHex: string;
  readonly badgeEmoji: string;
}

export const GAME_CATALOG: Readonly<Record<GameId, GameCatalogEntry>> = {
  holi: {
    id: 'holi',
    name: 'Holi',
    subtitle: 'Colour Blast',
    tagline: 'Pop moving colour balloons in the city plaza. Build streaks and dodge dark rain decoys!',
    controlHint: 'Click or Tap moving targets',
    touchHint: 'Tap Targets',
    accentHex: '#F43F8E',
    secondaryHex: '#FBBF24',
    badgeEmoji: '🎨',
  },
  diwali: {
    id: 'diwali',
    name: 'Diwali',
    subtitle: 'Light the Night',
    tagline: 'Re-ignite palace diyas before night gusts extinguish them. Golden diyas spark chain waves!',
    controlHint: 'Click or Tap dark unlit diyas',
    touchHint: 'Tap Unlit Diyas',
    accentHex: '#FFB72B',
    secondaryHex: '#FFF3B0',
    badgeEmoji: '🪔',
  },
  sankranti: {
    id: 'sankranti',
    name: 'Sankranti',
    subtitle: 'Kite Clash',
    tagline: 'Soar above city rooftops, scoop golden stars, ride wind boosts & cut rival kites from behind!',
    controlHint: 'Arrow Keys, WASD, or Drag to fly',
    touchHint: 'Drag / Arrows',
    accentHex: '#2EC7F6',
    secondaryHex: '#FFE484',
    badgeEmoji: '🪁',
  },
  onam: {
    id: 'onam',
    name: 'Onam',
    subtitle: 'Boat Rush',
    tagline: 'Steer your Kerala snake boat, gather lotus flowers, hit current boosts & overtake rival boats!',
    controlHint: '← / →, A / D, or Drag Left & Right',
    touchHint: '← / → or Swipe',
    accentHex: '#2CD493',
    secondaryHex: '#FBBF24',
    badgeEmoji: '🚣',
  },
};

export interface AchievementDef {
  readonly id: AchievementId;
  readonly title: string;
  readonly description: string;
  readonly cosmeticUnlock?: CosmeticId;
}

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  {
    id: 'holi_combo5',
    title: 'Splash Maestro',
    description: 'Reach a 5× hit streak in Holi — Colour Blast.',
    cosmeticUnlock: 'prism_aura',
  },
  {
    id: 'diwali_chain',
    title: 'Lamp Keeper',
    description: 'Ignite 14 or more diyas in one Diwali round.',
  },
  {
    id: 'sankranti_cutter',
    title: 'Sky Sovereign',
    description: 'Cut a rival kite in Sankranti — Kite Clash.',
    cosmeticUnlock: 'royal_gold',
  },
  {
    id: 'onam_first',
    title: 'Vallam Champion',
    description: 'Finish 1st place in Onam — Boat Rush.',
  },
  {
    id: 'grand_champion',
    title: 'Four Seasons Trophy',
    description: 'Complete a full 4-game Festival Championship.',
  },
  {
    id: 'daily_player',
    title: 'Daily Celebrant',
    description: 'Score in a seeded Daily Challenge.',
  },
];

// --- World entities per game ---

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

export interface DiyaSlot {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly lit: boolean;
  readonly golden: boolean;
  readonly flameLife: number;
}

export interface DiwaliWorldState {
  readonly diyas: readonly DiyaSlot[];
  readonly windActive: number;
  readonly windDirection: -1 | 1;
  readonly litCount: number;
  readonly totalIgnited: number;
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
  readonly targetLane: number;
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
  | { readonly type: 'diya_lit'; readonly x: number; readonly y: number; readonly z: number; readonly chain: boolean }
  | { readonly type: 'diya_out'; readonly x: number; readonly y: number; readonly z: number }
  | { readonly type: 'kite_star'; readonly x: number; readonly y: number; readonly z: number; readonly power: boolean }
  | { readonly type: 'kite_cut'; readonly x: number; readonly y: number; readonly z: number }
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

export interface FamilyPlayerScore {
  readonly name: string;
  readonly scores: Partial<Record<GameId, number>>;
  readonly total: number;
}

export interface ArcadeProgress {
  readonly version: 2;
  readonly playerName: string;
  readonly bestScores: Readonly<Partial<Record<GameId, number>>>;
  readonly bestStars: Readonly<Partial<Record<GameId, 1 | 2 | 3>>>;
  readonly dailyBest: Readonly<Record<string, number>>;
  readonly achievements: readonly AchievementId[];
  readonly cosmetic: CosmeticId;
  readonly muted: boolean;
  readonly reducedMotion: boolean;
}

export interface ArcadeSnapshot {
  readonly activeGame: GameId;
  readonly mode: PlayMode;
  readonly phase: ScreenPhase;
  readonly seedCode: string;
  readonly elapsed: number;
  readonly timeLeft: number;
  readonly duration: number;
  readonly score: number;
  readonly combo: number;
  readonly maxCombo: number;
  readonly shields: number;
  readonly progressPct: number;
  readonly championshipIndex: number;
  readonly championshipTotal: number;
  readonly championshipResults: readonly RoundResult[];
  readonly familyPlayers: readonly string[];
  readonly familyTurnIndex: number;
  readonly familyBoard: readonly FamilyPlayerScore[];
  readonly lastResult: RoundResult | null;
  readonly newlyUnlocked: readonly AchievementId[];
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

export function getTodaySeedCode(date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `FEST-${y}${m}${d}`;
}

export function computeArcadeStars(score: number): 1 | 2 | 3 {
  if (score >= 1600) return 3;
  if (score >= 800) return 2;
  return 1;
}
