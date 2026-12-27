import {
  ACHIEVEMENTS,
  GAME_IDS,
  type AchievementId,
  type ArcadeProgress,
  type CosmeticId,
  type GameId,
} from './types.ts';

export const SAVE_STORAGE_KEY = 'kaalachakra:v2';

export const DEFAULT_ARCADE_PROGRESS: ArcadeProgress = {
  version: 2,
  playerName: 'Guest',
  bestScores: {},
  bestStars: {},
  dailyBest: {},
  achievements: [],
  cosmetic: 'classic',
  muted: false,
  reducedMotion: false,
};

function isGameId(v: string): v is GameId {
  return (GAME_IDS as readonly string[]).includes(v);
}

const VALID_ACHIEVEMENTS = new Set<string>(ACHIEVEMENTS.map((a) => a.id));

function isCosmeticId(v: unknown): v is CosmeticId {
  return v === 'classic' || v === 'royal_gold' || v === 'prism_aura';
}

export function normalizeProgress(raw: unknown): ArcadeProgress {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return {
      ...DEFAULT_ARCADE_PROGRESS,
      bestScores: {},
      bestStars: {},
      dailyBest: {},
      achievements: [],
    };
  }
  const rec = raw as Record<string, unknown>;
  const playerName =
    typeof rec.playerName === 'string' && rec.playerName.trim().length > 0
      ? rec.playerName.trim().slice(0, 18)
      : 'Guest';

  const bestScores: Partial<Record<GameId, number>> = {};
  if (typeof rec.bestScores === 'object' && rec.bestScores !== null && !Array.isArray(rec.bestScores)) {
    for (const [k, v] of Object.entries(rec.bestScores as Record<string, unknown>)) {
      if (isGameId(k) && typeof v === 'number' && Number.isFinite(v) && v >= 0) {
        bestScores[k] = Math.round(v);
      }
    }
  }

  const bestStars: Partial<Record<GameId, 1 | 2 | 3>> = {};
  if (typeof rec.bestStars === 'object' && rec.bestStars !== null && !Array.isArray(rec.bestStars)) {
    for (const [k, v] of Object.entries(rec.bestStars as Record<string, unknown>)) {
      if (isGameId(k) && (v === 1 || v === 2 || v === 3)) {
        bestStars[k] = v;
      }
    }
  }

  const dailyBest: Record<string, number> = {};
  if (typeof rec.dailyBest === 'object' && rec.dailyBest !== null && !Array.isArray(rec.dailyBest)) {
    for (const [k, v] of Object.entries(rec.dailyBest as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isFinite(v) && v >= 0 && k.length <= 32) {
        dailyBest[k] = Math.round(v);
      }
    }
  }

  const achievements: AchievementId[] = [];
  if (Array.isArray(rec.achievements)) {
    for (const item of rec.achievements) {
      if (typeof item === 'string' && VALID_ACHIEVEMENTS.has(item) && !achievements.includes(item as AchievementId)) {
        achievements.push(item as AchievementId);
      }
    }
  }

  return {
    version: 2,
    playerName,
    bestScores,
    bestStars,
    dailyBest,
    achievements,
    cosmetic: isCosmeticId(rec.cosmetic) ? rec.cosmetic : 'classic',
    muted: typeof rec.muted === 'boolean' ? rec.muted : false,
    reducedMotion: typeof rec.reducedMotion === 'boolean' ? rec.reducedMotion : false,
  };
}

function resolveStorage(
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null,
): Pick<Storage, 'getItem' | 'setItem'> | null {
  if (storage !== undefined) return storage;
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
      return globalThis.localStorage ?? null;
    }
  } catch {
    return null;
  }
  return null;
}

export function loadProgress(storage?: Pick<Storage, 'getItem'> | null): ArcadeProgress {
  try {
    const target =
      storage !== undefined
        ? storage
        : typeof globalThis !== 'undefined' && 'localStorage' in globalThis
          ? globalThis.localStorage
          : null;
    if (!target) return normalizeProgress(null);
    const raw = target.getItem(SAVE_STORAGE_KEY);
    if (!raw) return normalizeProgress(null);
    return normalizeProgress(JSON.parse(raw));
  } catch {
    return normalizeProgress(null);
  }
}

export function saveProgress(
  progress: ArcadeProgress,
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null,
): boolean {
  try {
    const target = resolveStorage(storage);
    if (!target) return false;
    target.setItem(SAVE_STORAGE_KEY, JSON.stringify(normalizeProgress(progress)));
    return true;
  } catch {
    return false;
  }
}

export function isCosmeticUnlocked(progress: ArcadeProgress, cosmetic: CosmeticId): boolean {
  if (cosmetic === 'classic') return true;
  const def = ACHIEVEMENTS.find((a) => a.cosmeticUnlock === cosmetic);
  return def ? progress.achievements.includes(def.id) : false;
}

export function recordRoundOutcome(
  progress: ArcadeProgress,
  params: {
    gameId: GameId;
    score: number;
    stars: 1 | 2 | 3;
    unlocked: readonly AchievementId[];
    dailyKey?: string;
  },
): { next: ArcadeProgress; newlyUnlocked: AchievementId[] } {
  const prevScore = progress.bestScores[params.gameId] ?? 0;
  const prevStars = progress.bestStars[params.gameId] ?? 0;
  const newlyUnlocked = params.unlocked.filter((id) => !progress.achievements.includes(id));
  const mergedAchievements = [...progress.achievements, ...newlyUnlocked];
  const dailyBest = { ...progress.dailyBest };
  if (params.dailyKey) {
    dailyBest[params.dailyKey] = Math.max(dailyBest[params.dailyKey] ?? 0, Math.round(params.score));
  }

  return {
    next: {
      ...progress,
      bestScores: {
        ...progress.bestScores,
        [params.gameId]: Math.max(prevScore, Math.round(params.score)),
      },
      bestStars: {
        ...progress.bestStars,
        [params.gameId]: Math.max(prevStars, params.stars) as 1 | 2 | 3,
      },
      dailyBest,
      achievements: mergedAchievements,
    },
    newlyUnlocked,
  };
}
