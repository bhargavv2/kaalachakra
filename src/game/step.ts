import { getChapterConfig, getRoleMetadata } from './levels.ts';
import {
  CENTER_CELL,
  DIRECTION_DELTAS,
  EAST_GATE,
  NORTH_GATE,
  SLOTS_PER_TAKE,
  SOUTH_GATE,
  STATIONS,
  TICKS_PER_COMMAND,
  TOTAL_TICKS,
  WIN_HOLD_TICKS,
  isWalkableCell,
  sameGridPos,
  type ActorState,
  type ChapterConfig,
  type ChapterId,
  type Command,
  type Direction,
  type GridPos,
  type KiteLineMode,
  type MirrorDirection,
  type RoleId,
  type SealedTape,
  type SimState,
  type VisualEvent,
} from './state.ts';

function isDirection(cmd: Command): cmd is Direction {
  return cmd === 'L' || cmd === 'R' || cmd === 'U' || cmd === 'D';
}

function isAtStation(role: RoleId, pos: GridPos): boolean {
  return sameGridPos(pos, STATIONS[role]);
}

function buildGateFlags(
  chapter: ChapterConfig,
  actors: Readonly<Partial<Record<RoleId, ActorState>>>,
  mirrorDirection: MirrorDirection | null,
  kiteLine: KiteLineMode | null,
): {
  eastGateOpen: boolean;
  northGateOpen: boolean;
  southGateOpen: boolean;
} {
  const holiAtStation = actors.holi?.atStation === true;
  const diwaliAtStation = actors.diwali?.atStation === true;
  const sankrantiAtStation = actors.sankranti?.atStation === true;

  return {
    eastGateOpen: holiAtStation,
    northGateOpen: diwaliAtStation && (!chapter.hasMirror || mirrorDirection === 'north'),
    southGateOpen: sankrantiAtStation && (!chapter.hasKiteLine || kiteLine === 'long'),
  };
}

export function createInitialSimState(
  chapter: ChapterConfig | ChapterId,
  tapes: readonly SealedTape[],
  activeRoleIndex: number,
): SimState {
  const config = getChapterConfig(chapter);
  const clampedRoleIndex = Math.max(0, Math.min(config.roles.length - 1, activeRoleIndex));
  const activeRole = config.roles[clampedRoleIndex];

  const mirrorDirection: MirrorDirection | null = config.hasMirror ? 'south' : null;
  const kiteLine: KiteLineMode | null = config.hasKiteLine ? 'short' : null;

  const actors: Partial<Record<RoleId, ActorState>> = {};
  const actorList: ActorState[] = [];

  for (let i = 0; i < config.roles.length; i++) {
    const role = config.roles[i];
    const meta = getRoleMetadata(role);
    const actor: ActorState = {
      role,
      pos: CENTER_CELL,
      prevPos: CENTER_CELL,
      facing: meta.defaultFacing,
      atStation: false,
      isEcho: i < clampedRoleIndex,
      isActive: i === clampedRoleIndex,
      lastCommand: '.',
    };
    actors[role] = actor;
    actorList.push(actor);
  }

  const gateFlags = buildGateFlags(config, actors, mirrorDirection, kiteLine);

  return {
    chapterId: config.id,
    tick: 0,
    slot: 0,
    activeRoleIndex: clampedRoleIndex,
    activeRole,
    actors,
    actorList,
    tapes: tapes.slice(),
    mirrorDirection,
    kiteLine,
    heldWinTicks: 0,
    allAtStations: false,
    ...gateFlags,
    won: false,
    timedOut: false,
    events: [],
  };
}

export function stepSimulation(state: SimState, activeCommandAtSlot?: Command): SimState {
  if (state.won || state.timedOut) {
    return state.events.length === 0 ? state : { ...state, events: [] };
  }

  const chapter = getChapterConfig(state.chapterId);
  const slot = Math.floor(state.tick / TICKS_PER_COMMAND);
  const isCommandTick = state.tick % TICKS_PER_COMMAND === TICKS_PER_COMMAND - 1;
  const nextTick = state.tick + 1;
  const nextSlot = Math.min(SLOTS_PER_TAKE - 1, Math.floor(nextTick / TICKS_PER_COMMAND));

  if (!isCommandTick) {
    const nextActors: Partial<Record<RoleId, ActorState>> = {};
    const nextActorList: ActorState[] = [];

    for (const actor of state.actorList) {
      const updated = sameGridPos(actor.prevPos, actor.pos)
        ? actor
        : { ...actor, prevPos: actor.pos };
      nextActors[actor.role] = updated;
      nextActorList.push(updated);
    }

    const nextHeldWinTicks = state.allAtStations ? state.heldWinTicks + 1 : 0;
    const isFinalRole = state.activeRoleIndex === chapter.roles.length - 1;
    const won = isFinalRole && nextHeldWinTicks >= WIN_HOLD_TICKS;
    const timedOut = !won && nextTick >= TOTAL_TICKS;

    const events: VisualEvent[] = [];
    if (won) {
      events.push({ type: 'won', chapterId: chapter.id });
    } else if (timedOut) {
      events.push({ type: 'timed_out', chapterId: chapter.id });
    }

    return {
      ...state,
      tick: nextTick,
      slot: nextSlot,
      actors: nextActors,
      actorList: nextActorList,
      heldWinTicks: nextHeldWinTicks,
      won,
      timedOut,
      events,
    };
  }

  const beforeGates = buildGateFlags(
    chapter,
    state.actors,
    state.mirrorDirection,
    state.kiteLine,
  );

  const tapesByRole = new Map<RoleId, SealedTape>();
  for (const tape of state.tapes) {
    tapesByRole.set(tape.role, tape);
  }

  let nextMirror = state.mirrorDirection;
  let nextKiteLine = state.kiteLine;
  const events: VisualEvent[] = [];
  const nextActors: Partial<Record<RoleId, ActorState>> = {};
  const nextActorList: ActorState[] = [];

  for (let i = 0; i < chapter.roles.length; i++) {
    const role = chapter.roles[i];
    const current = state.actors[role];
    if (!current) {
      continue;
    }

    let cmd: Command = '.';
    if (i < state.activeRoleIndex) {
      cmd = tapesByRole.get(role)?.commands[slot] ?? '.';
    } else if (i === state.activeRoleIndex) {
      cmd = activeCommandAtSlot ?? '.';
    }

    let nextPos = current.pos;
    let nextFacing = current.facing;

    if (isDirection(cmd)) {
      nextFacing = cmd;
      const [dx, dz] = DIRECTION_DELTAS[cmd];
      const target: GridPos = [current.pos[0] + dx, current.pos[1] + dz];

      if (isWalkableCell(target[0], target[1])) {
        const enteringEast = sameGridPos(target, EAST_GATE) && !sameGridPos(current.pos, EAST_GATE);
        const enteringNorth =
          sameGridPos(target, NORTH_GATE) && !sameGridPos(current.pos, NORTH_GATE);
        const enteringSouth =
          sameGridPos(target, SOUTH_GATE) && !sameGridPos(current.pos, SOUTH_GATE);

        if (enteringEast && !beforeGates.eastGateOpen) {
          events.push({ type: 'gate_blocked', role, cell: EAST_GATE });
        } else if (enteringNorth && !beforeGates.northGateOpen) {
          events.push({ type: 'gate_blocked', role, cell: NORTH_GATE });
        } else if (enteringSouth && !beforeGates.southGateOpen) {
          events.push({ type: 'gate_blocked', role, cell: SOUTH_GATE });
        } else {
          nextPos = target;
          events.push({ type: 'step', role, from: current.pos, to: target });
          const wasAtStation = current.atStation;
          const nowAtStation = isAtStation(role, target);
          if (!wasAtStation && nowAtStation) {
            events.push({ type: 'station_entered', role, cell: target });
          } else if (wasAtStation && !nowAtStation) {
            events.push({ type: 'station_left', role, cell: current.pos });
          }
        }
      }
    } else if (cmd === 'E') {
      if (role === 'diwali' && sameGridPos(current.pos, STATIONS.diwali) && chapter.hasMirror) {
        nextMirror = nextMirror === 'south' ? 'north' : 'south';
        events.push({ type: 'mirror_rotated', role, direction: nextMirror });
      } else if (
        role === 'sankranti' &&
        sameGridPos(current.pos, STATIONS.sankranti) &&
        chapter.hasKiteLine
      ) {
        nextKiteLine = nextKiteLine === 'short' ? 'long' : 'short';
        events.push({ type: 'kite_toggled', role, mode: nextKiteLine });
      }
    }

    const updated: ActorState = {
      ...current,
      pos: nextPos,
      prevPos: current.pos,
      facing: nextFacing,
      atStation: isAtStation(role, nextPos),
      lastCommand: cmd,
    };
    nextActors[role] = updated;
    nextActorList.push(updated);
  }

  const allAtStations = chapter.roles.every((role) => nextActors[role]?.atStation === true);
  const nextHeldWinTicks = allAtStations ? state.heldWinTicks + 1 : 0;
  const isFinalRole = state.activeRoleIndex === chapter.roles.length - 1;
  const won = isFinalRole && nextHeldWinTicks >= WIN_HOLD_TICKS;
  const timedOut = !won && nextTick >= TOTAL_TICKS;

  if (won) {
    events.push({ type: 'won', chapterId: chapter.id });
  } else if (timedOut) {
    events.push({ type: 'timed_out', chapterId: chapter.id });
  }

  const afterGates = buildGateFlags(chapter, nextActors, nextMirror, nextKiteLine);

  return {
    ...state,
    tick: nextTick,
    slot: nextSlot,
    actors: nextActors,
    actorList: nextActorList,
    mirrorDirection: nextMirror,
    kiteLine: nextKiteLine,
    heldWinTicks: nextHeldWinTicks,
    allAtStations,
    ...afterGates,
    won,
    timedOut,
    events,
  };
}
