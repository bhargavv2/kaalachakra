export type RoleId = 'holi' | 'diwali' | 'sankranti' | 'onam';

export type Direction = 'L' | 'R' | 'U' | 'D';

export type Command = Direction | 'E' | '.';

export type MirrorDirection = 'south' | 'north';

export type KiteLineMode = 'short' | 'long';

export type ChapterId = 1 | 2 | 3;

export type GridPos = readonly [number, number];

export const GRID_MIN = -3;
export const GRID_MAX = 3;

export const TICKS_PER_COMMAND = 10;
export const SLOTS_PER_TAKE = 180;
export const TOTAL_TICKS = TICKS_PER_COMMAND * SLOTS_PER_TAKE; // 1800 (30s)
export const WIN_HOLD_TICKS = 120;

export const CENTER_CELL: GridPos = [0, 0];

export const STATIONS: Readonly<Record<RoleId, GridPos>> = {
  holi: [-3, 0],
  diwali: [3, 0],
  sankranti: [0, -3],
  onam: [0, 3],
};

export const EAST_GATE: GridPos = [2, 0];
export const NORTH_GATE: GridPos = [0, -2];
export const SOUTH_GATE: GridPos = [0, 2];

export const ROLE_GATES: Readonly<Partial<Record<RoleId, GridPos>>> = {
  diwali: EAST_GATE,
  sankranti: NORTH_GATE,
  onam: SOUTH_GATE,
};

export const DIRECTION_DELTAS: Readonly<Record<Direction, GridPos>> = {
  L: [-1, 0],
  R: [1, 0],
  U: [0, -1],
  D: [0, 1],
};

export function isInCourtyardBounds(x: number, z: number): boolean {
  return (
    Number.isInteger(x) &&
    Number.isInteger(z) &&
    x >= GRID_MIN &&
    x <= GRID_MAX &&
    z >= GRID_MIN &&
    z <= GRID_MAX
  );
}

export function sameGridPos(a: GridPos, b: GridPos): boolean {
  return a[0] === b[0] && a[1] === b[1];
}

export function gridKey(pos: GridPos): string {
  return `${pos[0]},${pos[1]}`;
}

export interface RolePalette {
  readonly primary: string;
  readonly secondary: string;
  readonly glow: string;
  readonly station: string;
}

export interface RoleMetadata {
  readonly id: RoleId;
  readonly name: string;
  readonly festivalMotif: string;
  readonly relicLabel: string;
  readonly stationLabel: string;
  readonly contextualHint: string;
  readonly station: GridPos;
  readonly defaultFacing: Direction;
  readonly palette: RolePalette;
}

export interface ChapterConfig {
  readonly id: ChapterId;
  readonly title: string;
  readonly subtitle: string;
  readonly description: string;
  readonly roles: readonly RoleId[];
  readonly hasMirror: boolean;
  readonly hasKiteLine: boolean;
  readonly pillars: readonly GridPos[];
  readonly relics: Readonly<Partial<Record<RoleId, readonly GridPos[]>>>;
  readonly parTicks: number;
  readonly solutionTapes: Readonly<Partial<Record<RoleId, readonly Command[]>>>;
}

export interface ActorState {
  readonly role: RoleId;
  readonly pos: GridPos;
  readonly prevPos: GridPos;
  readonly facing: Direction;
  readonly collectedRelics: readonly GridPos[];
  readonly allRelicsCollected: boolean;
  readonly onStationCell: boolean;
  readonly atStation: boolean;
  readonly isEcho: boolean;
  readonly isActive: boolean;
  readonly lastCommand: Command;
}

export interface SealedTape {
  readonly role: RoleId;
  readonly commands: readonly Command[];
  readonly arrivalSlot: number | null;
}

export type VisualEvent =
  | { readonly type: 'step'; readonly role: RoleId; readonly from: GridPos; readonly to: GridPos }
  | { readonly type: 'relic_collected'; readonly role: RoleId; readonly cell: GridPos; readonly remaining: number }
  | { readonly type: 'gate_blocked'; readonly role: RoleId; readonly cell: GridPos }
  | { readonly type: 'station_needs_relics'; readonly role: RoleId; readonly remaining: number }
  | { readonly type: 'station_entered'; readonly role: RoleId; readonly cell: GridPos }
  | { readonly type: 'station_left'; readonly role: RoleId; readonly cell: GridPos }
  | { readonly type: 'mirror_rotated'; readonly role: RoleId; readonly direction: MirrorDirection }
  | { readonly type: 'kite_toggled'; readonly role: RoleId; readonly mode: KiteLineMode }
  | { readonly type: 'won'; readonly chapterId: ChapterId; readonly stars: 1 | 2 | 3 }
  | { readonly type: 'timed_out'; readonly chapterId: ChapterId };

export interface SimState {
  readonly chapterId: ChapterId;
  readonly tick: number;
  readonly slot: number;
  readonly activeRoleIndex: number;
  readonly activeRole: RoleId;
  readonly actors: Readonly<Partial<Record<RoleId, ActorState>>>;
  readonly actorList: readonly ActorState[];
  readonly tapes: readonly SealedTape[];
  readonly mirrorDirection: MirrorDirection | null;
  readonly kiteLine: KiteLineMode | null;
  readonly heldWinTicks: number;
  readonly allAtStations: boolean;
  readonly eastGateOpen: boolean;
  readonly northGateOpen: boolean;
  readonly southGateOpen: boolean;
  readonly score: number;
  readonly stars: 0 | 1 | 2 | 3;
  readonly won: boolean;
  readonly timedOut: boolean;
  readonly events: readonly VisualEvent[];
}

export type GamePhase =
  | 'title'
  | 'playing'
  | 'paused'
  | 'rewinding'
  | 'chapter_won'
  | 'timed_out'
  | 'finale';

export interface ProgressSave {
  readonly version: 1;
  readonly highestUnlockedChapter: ChapterId;
  readonly completedChapters: readonly ChapterId[];
  readonly bestStars: Readonly<Partial<Record<ChapterId, 1 | 2 | 3>>>;
  readonly bestScores: Readonly<Partial<Record<ChapterId, number>>>;
  readonly muted: boolean;
  readonly reducedMotion: boolean;
  readonly coachEnabled: boolean;
}

export interface SimulationSnapshot {
  readonly chapter: ChapterConfig;
  readonly phase: GamePhase;
  readonly sim: SimState;
  readonly activeCommands: readonly Command[];
  readonly sealedTapes: readonly SealedTape[];
  readonly progress: ProgressSave;
  readonly muted: boolean;
  readonly reducedMotion: boolean;
}
