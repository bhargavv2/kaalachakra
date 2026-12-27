import {
  GAME_IDS,
  type ArcadeProgress,
  type GameId,
} from './types.ts';

export const SAVE_STORAGE_KEY = 'kaalachakra:v3';

export const DEFAULT_ARCADE_PROGRESS: ArcadeProgress = {
  version: 3,
  playerName: '',
  hasLoggedIn: false,
  bestScores: {},
  bestStars: {},
  muted: false,
  reducedMotion: false,
};

function isGameId(v: string): v is GameId {
  return (GAME_IDS as readonly string[]).includes(v);
}

export function normalizeProgress(raw: unknown): ArcadeProgress {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return {
      ...DEFAULT_ARCADE_PROGRESS,
      bestScores: {},
      bestStars: {},
    };
  }
  const rec = raw as Record<string, unknown>;
  const playerName =
    typeof rec.playerName === 'string' && rec.playerName.trim().length > 0
      ? rec.playerName.trim().slice(0, 20)
      : '';
  const hasLoggedIn = Boolean(rec.hasLoggedIn) && playerName.length > 0;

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

  return {
    version: 3,
    playerName,
    hasLoggedIn,
    bestScores,
    bestStars,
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

export function recordRoundOutcome(
  progress: ArcadeProgress,
  params: {
    gameId: GameId;
    score: number;
    stars: 1 | 2 | 3;
  },
): ArcadeProgress {
  const prevScore = progress.bestScores[params.gameId] ?? 0;
  const prevStars = progress.bestStars[params.gameId] ?? 0;
  return {
    ...progress,
    bestScores: {
      ...progress.bestScores,
      [params.gameId]: Math.max(prevScore, Math.round(params.score)),
    },
    bestStars: {
      ...progress.bestStars,
      [params.gameId]: Math.max(prevStars, params.stars) as 1 | 2 | 3,
    },
  };
}
