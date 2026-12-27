import {
  DIRECTION_DELTAS,
  STATIONS,
  gridKey,
  isInCourtyardBounds,
  sameGridPos,
  type ChapterConfig,
  type ChapterId,
  type Command,
  type Direction,
  type GridPos,
  type RoleId,
  type RoleMetadata,
  type SimState,
} from './state.ts';

export const COURTYARD_PILLARS: readonly GridPos[] = [
  // Sanctum flanking walls ensuring crossings are true gate bottlenecks
  [3, -1],
  [3, 1],
  [-1, -3],
  [1, -3],
  [-1, 3],
  [1, 3],
  // Inner carved courtyard garden pillars
  [-2, -2],
  [2, -2],
  [-2, 2],
  [2, 2],
];

export const ROLE_METADATA: Readonly<Record<RoleId, RoleMetadata>> = {
  holi: {
    id: 'holi',
    name: 'Holi',
    festivalMotif: 'Spring Gulal & Colour',
    relicLabel: 'Gulal Bowl',
    stationLabel: 'West Brazier',
    contextualHint: 'Gather the Gulal bowls in the courtyard, then light the West Brazier (-3, 0).',
    station: STATIONS.holi,
    defaultFacing: 'L',
    palette: {
      primary: '#F43F8E',
      secondary: '#FF85B3',
      glow: '#FF5CA8',
      station: '#B82E6F',
    },
  },
  diwali: {
    id: 'diwali',
    name: 'Diwali',
    festivalMotif: 'Autumn Lamps & Prisms',
    relicLabel: 'Golden Diya',
    stationLabel: 'East Prism',
    contextualHint: 'Gather the Golden Diyas, cross the East Gate once Holi opens it, and aim the mirror north.',
    station: STATIONS.diwali,
    defaultFacing: 'R',
    palette: {
      primary: '#FFB72B',
      secondary: '#FFD275',
      glow: '#FFBE42',
      station: '#C98014',
    },
  },
  sankranti: {
    id: 'sankranti',
    name: 'Sankranti',
    festivalMotif: 'Winter Kites & Wind',
    relicLabel: 'Firki Spool',
    stationLabel: 'North Pavilion',
    contextualHint: 'Gather the Firki spools, cross the North Gate in Diwali’s beam, and extend the kite line.',
    station: STATIONS.sankranti,
    defaultFacing: 'U',
    palette: {
      primary: '#2EC7F6',
      secondary: '#88E0FF',
      glow: '#4FD0FA',
      station: '#1A8BB3',
    },
  },
  onam: {
    id: 'onam',
    name: 'Onam',
    festivalMotif: 'Harvest Blossoms & Boats',
    relicLabel: 'Lotus Blossom',
    stationLabel: 'South Landing',
    contextualHint: 'Gather the Lotus blossoms, cross the South Gate under the kite shadow, and hold harmony.',
    station: STATIONS.onam,
    defaultFacing: 'D',
    palette: {
      primary: '#2CD493',
      secondary: '#84E8BA',
      glow: '#4CE0A2',
      station: '#1D9462',
    },
  },
};

export const CHAPTERS: Readonly<Record<ChapterId, ChapterConfig>> = {
  1: {
    id: 1,
    title: 'I • Powder and Flame',
    subtitle: 'Two echoes across the courtyard',
    description:
      'Collect Holi’s vibrant Gulal bowls to ignite the eastern gate, while Diwali gathers Golden Diyas across the courtyard.',
    roles: ['holi', 'diwali'],
    hasMirror: false,
    hasKiteLine: false,
    pillars: COURTYARD_PILLARS,
    relics: {
      holi: [
        [-2, -1],
        [-2, 1],
      ],
      diwali: [
        [1, -2],
        [1, 2],
      ],
    },
    parTicks: 240,
    solutionTapes: {
      // (-2,-1) -> (-2,1) -> (-3,1) -> (-3,0) (7 steps = 70 ticks)
      holi: ['L', 'L', 'U', 'D', 'D', 'L', 'U'],
      // (1,-2) -> (1,2) -> (1,0) -> wait for Holi -> (2,0) -> (3,0)
      diwali: ['R', 'U', 'U', 'D', 'D', 'D', 'D', 'U', 'U', 'R', 'R'],
    },
  },
  2: {
    id: 2,
    title: 'II • Turn the Light',
    subtitle: 'Three echoes & the brass prism',
    description:
      'Awaken Holi and Diwali across the courtyard, rotate the brass mirror north with E, and guide Sankranti through the beam.',
    roles: ['holi', 'diwali', 'sankranti'],
    hasMirror: true,
    hasKiteLine: false,
    pillars: COURTYARD_PILLARS,
    relics: {
      holi: [
        [-2, -1],
        [-2, 1],
      ],
      diwali: [
        [1, -2],
        [1, 2],
      ],
      sankranti: [
        [-1, -2],
        [1, -1],
      ],
    },
    parTicks: 290,
    solutionTapes: {
      holi: ['L', 'L', 'U', 'D', 'D', 'L', 'U'],
      diwali: ['R', 'U', 'U', 'D', 'D', 'D', 'D', 'U', 'U', 'R', 'R', 'E'],
      // (0,-1) -> (-1,-1) -> (-1,-2) -> (-1,-1) -> (0,-1) -> (1,-1) -> (0,-1) -> wait for Diwali E (slot 11) -> U -> U
      sankranti: ['U', 'L', 'U', 'D', 'R', 'R', 'L', '.', '.', '.', '.', '.', 'U', 'U'],
    },
  },
  3: {
    id: 3,
    title: 'III • Four Seasons at Once',
    subtitle: 'Relics, prism, kite, and lotus waters',
    description:
      'Unite every festival tradition: gather all offerings, turn the prism north, extend the kite shadow south, and dock the boat.',
    roles: ['holi', 'diwali', 'sankranti', 'onam'],
    hasMirror: true,
    hasKiteLine: true,
    pillars: COURTYARD_PILLARS,
    relics: {
      holi: [
        [-2, -1],
        [-2, 1],
      ],
      diwali: [
        [1, -2],
        [1, 2],
      ],
      sankranti: [
        [-1, -2],
        [1, -1],
      ],
      onam: [
        [-1, 2],
        [1, 1],
      ],
    },
    parTicks: 340,
    solutionTapes: {
      holi: ['L', 'L', 'U', 'D', 'D', 'L', 'U'],
      diwali: ['R', 'U', 'U', 'D', 'D', 'D', 'D', 'U', 'U', 'R', 'R', 'E'],
      sankranti: ['U', 'L', 'U', 'D', 'R', 'R', 'L', '.', '.', '.', '.', '.', 'U', 'U', 'E'],
      // (0,1) -> (-1,1) -> (-1,2) -> (-1,1) -> (0,1) -> (1,1) -> (0,1) -> wait for Sankranti E (slot 14) -> D -> D
      onam: ['D', 'L', 'D', 'U', 'R', 'R', 'L', '.', '.', '.', '.', '.', '.', '.', '.', 'D', 'D'],
    },
  },
};

export const CHAPTER_IDS: readonly ChapterId[] = [1, 2, 3];

export function getChapterConfig(chapter: ChapterConfig | ChapterId): ChapterConfig {
  if (typeof chapter === 'number') {
    return CHAPTERS[chapter];
  }
  return chapter;
}

export function getRoleMetadata(role: RoleId): RoleMetadata {
  return ROLE_METADATA[role];
}

export function getSolutionCommands(chapterId: ChapterId, role: RoleId): readonly Command[] {
  return CHAPTERS[chapterId].solutionTapes[role] ?? [];
}

export function isPillarCell(chapter: ChapterConfig, pos: GridPos): boolean {
  return chapter.pillars.some((p) => sameGridPos(p, pos));
}

export function isWalkableForChapter(chapter: ChapterConfig, x: number, z: number): boolean {
  return isInCourtyardBounds(x, z) && !isPillarCell(chapter, [x, z]);
}

export interface BfsPathStep {
  readonly from: GridPos;
  readonly pos: GridPos;
  readonly dir: Direction;
}

export interface BfsNextStep {
  readonly nextCell: GridPos;
  readonly direction: Direction | null;
  readonly distance: number;
  readonly goalKind: 'relic' | 'station';
  readonly goalCell: GridPos;
  readonly blockedByGate: boolean;
  readonly path: readonly BfsPathStep[];
}

const ORDERED_DIRS: readonly Direction[] = ['L', 'R', 'U', 'D'];

/**
 * Computes the shortest walkable path on the 7x7 courtyard from the active actor's
 * current cell to their next uncollected festival offering or final station.
 */
export function computeNextMovePlan(chapter: ChapterConfig, sim: SimState): BfsNextStep {
  const role = sim.activeRole;
  const actor = sim.actors[role];
  const start: GridPos = actor?.pos ?? [0, 0];
  const allRelics = chapter.relics[role] ?? [];
  const remainingRelics = allRelics.filter(
    (relic) => !(actor?.collectedRelics ?? []).some((c) => sameGridPos(c, relic)),
  );

  // Pick nearest remaining relic, otherwise the role's station
  let goalCell: GridPos = STATIONS[role];
  let goalKind: 'relic' | 'station' = 'station';

  if (remainingRelics.length > 0) {
    goalKind = 'relic';
    let bestDist = Infinity;
    for (const relic of remainingRelics) {
      const dist = Math.abs(relic[0] - start[0]) + Math.abs(relic[1] - start[1]);
      if (dist < bestDist) {
        bestDist = dist;
        goalCell = relic;
      }
    }
  }

  if (sameGridPos(start, goalCell)) {
    return {
      nextCell: start,
      direction: null,
      distance: 0,
      goalKind,
      goalCell,
      blockedByGate: false,
      path: [],
    };
  }

  const canEnterCell = (from: GridPos, to: GridPos, ignoreClosedGates: boolean): boolean => {
    if (!isWalkableForChapter(chapter, to[0], to[1])) return false;
    if (ignoreClosedGates) return true;
    if (sameGridPos(to, [2, 0]) && !sameGridPos(from, [2, 0]) && !sim.eastGateOpen) return false;
    if (sameGridPos(to, [0, -2]) && !sameGridPos(from, [0, -2]) && !sim.northGateOpen) return false;
    if (sameGridPos(to, [0, 2]) && !sameGridPos(from, [0, 2]) && !sim.southGateOpen) return false;
    return true;
  };

  const bfs = (
    ignoreClosedGates: boolean,
  ): { dir: Direction; next: GridPos; dist: number; steps: BfsPathStep[] } | null => {
    const queue: Array<{ pos: GridPos; steps: BfsPathStep[] }> = [{ pos: start, steps: [] }];
    const visited = new Set<string>([gridKey(start)]);

    while (queue.length > 0) {
      const current = queue.shift()!;
      for (const dir of ORDERED_DIRS) {
        const [dx, dz] = DIRECTION_DELTAS[dir];
        const next: GridPos = [current.pos[0] + dx, current.pos[1] + dz];
        const key = gridKey(next);
        if (visited.has(key) || !canEnterCell(current.pos, next, ignoreClosedGates)) {
          continue;
        }
        visited.add(key);
        const steps = [...current.steps, { from: current.pos, pos: next, dir }];
        if (sameGridPos(next, goalCell)) {
          return { dir: steps[0].dir, next: steps[0].pos, dist: steps.length, steps };
        }
        queue.push({ pos: next, steps });
      }
    }
    return null;
  };

  const openPath = bfs(false);
  if (openPath) {
    return {
      nextCell: openPath.next,
      direction: openPath.dir,
      distance: openPath.dist,
      goalKind,
      goalCell,
      blockedByGate: false,
      path: openPath.steps,
    };
  }

  const gatedPath = bfs(true);
  if (gatedPath) {
    return {
      nextCell: gatedPath.next,
      direction: gatedPath.dir,
      distance: gatedPath.dist,
      goalKind,
      goalCell,
      blockedByGate: gatedPath.dist === 2 || gatedPath.dist === 1,
      path: [],
    };
  }

  return {
    nextCell: start,
    direction: null,
    distance: 0,
    goalKind,
    goalCell,
    blockedByGate: false,
    path: [],
  };
}
