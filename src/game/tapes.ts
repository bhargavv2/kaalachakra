import { getChapterConfig } from './levels.ts';
import {
  SLOTS_PER_TAKE,
  TICKS_PER_COMMAND,
  type ChapterConfig,
  type ChapterId,
  type Command,
  type ProgressSave,
  type RoleId,
  type SealedTape,
} from './state.ts';
import { createInitialSimState, stepSimulation } from './step.ts';

export const PROGRESS_STORAGE_KEY = 'kaalachakra:v1';

export const DEFAULT_PROGRESS: ProgressSave = {
  version: 1,
  highestUnlockedChapter: 1,
  completedChapters: [],
  bestStars: {},
  bestScores: {},
  muted: false,
  reducedMotion: false,
  coachEnabled: true,
};

export function padTape(commands: readonly Command[]): Command[] {
  const padded: Command[] = new Array(SLOTS_PER_TAKE).fill('.');
  const limit = Math.min(commands.length, SLOTS_PER_TAKE);
  for (let i = 0; i < limit; i++) {
    padded[i] = commands[i];
  }
  return padded;
}

function buildPriorTapesForArrival(
  config: ChapterConfig,
  roleIndex: number,
  priorTapes?: readonly SealedTape[],
): SealedTape[] {
  if (priorTapes) {
    return priorTapes.slice();
  }

  const fallback: SealedTape[] = [];
  for (let i = 0; i < roleIndex; i++) {
    const priorRole = config.roles[i];
    const commands = padTape(config.solutionTapes[priorRole] ?? []);
    fallback.push({
      role: priorRole,
      commands,
      arrivalSlot: null,
    });
  }
  return fallback;
}

export function computeArrivalSlot(
  commands: readonly Command[],
  role: RoleId,
  chapter: ChapterConfig | ChapterId,
  priorTapes?: readonly SealedTape[],
): number | null {
  const config = getChapterConfig(chapter);
  const roleIndex = config.roles.indexOf(role);
  if (roleIndex === -1) {
    return null;
  }

  const padded = padTape(commands);
  const contextTapes = buildPriorTapesForArrival(config, roleIndex, priorTapes);
  let sim = createInitialSimState(config, contextTapes, roleIndex);

  for (let slot = 0; slot < SLOTS_PER_TAKE; slot++) {
    const cmd = padded[slot];
    for (let sub = 0; sub < TICKS_PER_COMMAND; sub++) {
      sim = stepSimulation(sim, cmd);
    }
    if (sim.actors[role]?.atStation) {
      return slot;
    }
  }

  return null;
}

export function sealTape(
  tapes: readonly SealedTape[],
  role: RoleId,
  commands: readonly Command[],
  chapter: ChapterConfig | ChapterId,
): SealedTape[] {
  const config = getChapterConfig(chapter);
  const padded = padTape(commands);
  const filtered = tapes.filter((tape) => tape.role !== role);
  const arrivalSlot = computeArrivalSlot(padded, role, config, filtered);

  return [
    ...filtered,
    {
      role,
      commands: padded,
      arrivalSlot,
    },
  ];
}

export function undoLastTape(tapes: readonly SealedTape[]): SealedTape[] {
  if (tapes.length === 0) {
    return [];
  }
  return tapes.slice(0, -1);
}

function isValidChapterId(value: unknown): value is ChapterId {
  return value === 1 || value === 2 || value === 3;
}

function normalizeBestStars(raw: unknown): Partial<Record<ChapterId, 1 | 2 | 3>> {
  const out: Partial<Record<ChapterId, 1 | 2 | 3>> = {};
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return out;
  const rec = raw as Record<string, unknown>;
  for (const id of [1, 2, 3] as const) {
    const v = rec[String(id)];
    if (v === 1 || v === 2 || v === 3) out[id] = v;
  }
  return out;
}

function normalizeBestScores(raw: unknown): Partial<Record<ChapterId, number>> {
  const out: Partial<Record<ChapterId, number>> = {};
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return out;
  const rec = raw as Record<string, unknown>;
  for (const id of [1, 2, 3] as const) {
    const v = rec[String(id)];
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) out[id] = Math.round(v);
  }
  return out;
}

export function normalizeProgress(raw: unknown): ProgressSave {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ...DEFAULT_PROGRESS, completedChapters: [], bestStars: {}, bestScores: {} };
  }

  const record = raw as Record<string, unknown>;

  const completedSet = new Set<ChapterId>();
  if (Array.isArray(record.completedChapters)) {
    for (const item of record.completedChapters) {
      if (isValidChapterId(item)) {
        completedSet.add(item);
      }
    }
  }
  const completedChapters = Array.from(completedSet).sort((a, b) => a - b);

  let highestUnlockedChapter: ChapterId = isValidChapterId(record.highestUnlockedChapter)
    ? record.highestUnlockedChapter
    : 1;

  for (const done of completedChapters) {
    const nextChapter = Math.min(3, done + 1) as ChapterId;
    if (nextChapter > highestUnlockedChapter) {
      highestUnlockedChapter = nextChapter;
    }
  }

  const muted = typeof record.muted === 'boolean' ? record.muted : false;
  const reducedMotion = typeof record.reducedMotion === 'boolean' ? record.reducedMotion : false;
  const coachEnabled = typeof record.coachEnabled === 'boolean' ? record.coachEnabled : true;

  return {
    version: 1,
    highestUnlockedChapter,
    completedChapters,
    bestStars: normalizeBestStars(record.bestStars),
    bestScores: normalizeBestScores(record.bestScores),
    muted,
    reducedMotion,
    coachEnabled,
  };
}

function resolveStorage(
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null,
): Pick<Storage, 'getItem' | 'setItem'> | null {
  if (storage !== undefined) {
    return storage;
  }
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
      return globalThis.localStorage ?? null;
    }
  } catch {
    return null;
  }
  return null;
}

export function loadProgress(storage?: Pick<Storage, 'getItem'> | null): ProgressSave {
  try {
    const target =
      storage !== undefined
        ? storage
        : typeof globalThis !== 'undefined' && 'localStorage' in globalThis
          ? globalThis.localStorage
          : null;
    if (!target) {
      return { ...DEFAULT_PROGRESS, completedChapters: [], bestStars: {}, bestScores: {} };
    }
    const raw = target.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) {
      return { ...DEFAULT_PROGRESS, completedChapters: [], bestStars: {}, bestScores: {} };
    }
    const parsed: unknown = JSON.parse(raw);
    return normalizeProgress(parsed);
  } catch {
    return { ...DEFAULT_PROGRESS, completedChapters: [], bestStars: {}, bestScores: {} };
  }
}

export function saveProgress(
  progress: ProgressSave,
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null,
): boolean {
  try {
    const target = resolveStorage(storage);
    if (!target) {
      return false;
    }
    const normalized = normalizeProgress(progress);
    target.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(normalized));
    return true;
  } catch {
    return false;
  }
}

export function markChapterCompleted(
  progress: ProgressSave,
  chapterId: ChapterId,
  stars: 1 | 2 | 3 = 3,
  score = 0,
): ProgressSave {
  const completedSet = new Set<ChapterId>(progress.completedChapters);
  completedSet.add(chapterId);
  const completedChapters = Array.from(completedSet).sort((a, b) => a - b);
  const nextChapter = Math.min(3, chapterId + 1) as ChapterId;
  const highestUnlockedChapter = Math.max(progress.highestUnlockedChapter, nextChapter) as ChapterId;

  const prevStars = progress.bestStars[chapterId] ?? 0;
  const prevScore = progress.bestScores[chapterId] ?? 0;

  return {
    version: 1,
    highestUnlockedChapter,
    completedChapters,
    bestStars: {
      ...progress.bestStars,
      [chapterId]: (Math.max(prevStars, stars) as 1 | 2 | 3),
    },
    bestScores: {
      ...progress.bestScores,
      [chapterId]: Math.max(prevScore, Math.round(score)),
    },
    muted: progress.muted,
    reducedMotion: progress.reducedMotion,
    coachEnabled: progress.coachEnabled,
  };
}
