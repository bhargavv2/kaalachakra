import {
  STATIONS,
  type ChapterConfig,
  type ChapterId,
  type Command,
  type RoleId,
  type RoleMetadata,
} from './state.ts';

export const ROLE_METADATA: Readonly<Record<RoleId, RoleMetadata>> = {
  holi: {
    id: 'holi',
    name: 'Holi',
    festivalMotif: 'Spring Powder & Rhythm',
    stationLabel: 'West Courtyard',
    contextualHint: 'Walk west to the powder brazier (-3, 0) to awaken the east crossing.',
    station: STATIONS.holi,
    defaultFacing: 'L',
    palette: {
      primary: '#E84393',
      secondary: '#FF85B3',
      glow: '#FF5CA8',
      station: '#B82E6F',
    },
  },
  diwali: {
    id: 'diwali',
    name: 'Diwali',
    festivalMotif: 'Autumn Lamps & Prisms',
    stationLabel: 'East Courtyard',
    contextualHint:
      'Cross east once Holi holds west, then press E at (3, 0) when a mirror must turn north.',
    station: STATIONS.diwali,
    defaultFacing: 'R',
    palette: {
      primary: '#F5A623',
      secondary: '#FFD275',
      glow: '#FFBE42',
      station: '#C98014',
    },
  },
  sankranti: {
    id: 'sankranti',
    name: 'Sankranti',
    festivalMotif: 'Winter Kites & Wind',
    stationLabel: 'North Courtyard',
    contextualHint:
      'Cross north while Diwali shines north, then press E at (0, -3) to lengthen the kite line.',
    station: STATIONS.sankranti,
    defaultFacing: 'U',
    palette: {
      primary: '#2BB8E8',
      secondary: '#88E0FF',
      glow: '#4FD0FA',
      station: '#1A8BB3',
    },
  },
  onam: {
    id: 'onam',
    name: 'Onam',
    festivalMotif: 'Monsoon Waters & Blossoms',
    stationLabel: 'South Courtyard',
    contextualHint: 'Cross south once Sankranti extends the kite line and hold all four stations.',
    station: STATIONS.onam,
    defaultFacing: 'D',
    palette: {
      primary: '#2EC486',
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
    subtitle: 'Two echoes, one crossing',
    description:
      'Step onto the western powder circle to ignite the eastern crossing, then harmonize both stations.',
    roles: ['holi', 'diwali'],
    hasMirror: false,
    hasKiteLine: false,
    solutionTapes: {
      holi: ['L', 'L', 'L'],
      diwali: ['.', '.', '.', 'R', 'R', 'R'],
    },
  },
  2: {
    id: 2,
    title: 'II • Turn the Light',
    subtitle: 'Prism of the northern gate',
    description:
      'The courtyard mirror begins angled south. Guide Diwali east and rotate the mirror north so Sankranti can pass.',
    roles: ['holi', 'diwali', 'sankranti'],
    hasMirror: true,
    hasKiteLine: false,
    solutionTapes: {
      holi: ['L', 'L', 'L'],
      diwali: ['.', '.', '.', 'R', 'R', 'R', 'E'],
      sankranti: ['.', '.', '.', '.', '.', '.', 'U', 'U', 'U'],
    },
  },
  3: {
    id: 3,
    title: 'III • Four Seasons at Once',
    subtitle: 'Color, flame, wind, and water',
    description:
      'Weave all four festival echoes together: awaken the east, turn the prism north, extend the kite line, and bridge the south.',
    roles: ['holi', 'diwali', 'sankranti', 'onam'],
    hasMirror: true,
    hasKiteLine: true,
    solutionTapes: {
      holi: ['L', 'L', 'L'],
      diwali: ['.', '.', '.', 'R', 'R', 'R', 'E'],
      sankranti: ['.', '.', '.', '.', '.', '.', 'U', 'U', 'U', 'E'],
      onam: ['.', '.', '.', '.', '.', '.', '.', '.', '.', 'D', 'D', 'D'],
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
