import type {
  ActiveEventSession,
  DialogueEntry,
  Direction,
  EventAppearCondition,
  FloatingEffect,
  GameRuntimeState,
  GridPos,
  NpcDef,
  StatusMessage,
  TowerProjectData,
  VariableChange,
} from '../types/schema';
import { formatFloorLabel } from './floorLabel';
import { applyAutoOpenIronGates, getVariableValue } from './gates';

let eventMsgSeq = 20000;
let eventEffectSeq = 20000;

function makeEventMsg(text: string, tone: StatusMessage['tone']): StatusMessage {
  return { id: eventMsgSeq++, text, tone };
}

function makeEventEffect(
  floor: number,
  pos: GridPos,
  text: string,
  color: string,
): FloatingEffect {
  return { id: eventEffectSeq++, floor, pos: { ...pos }, text, color, createdAt: Date.now() };
}

/** 評估 NPC / 空白事件的現身條件（無條件時回傳 true） */
export function evaluateAppearCondition(
  cond: EventAppearCondition | null | undefined,
  runtime: GameRuntimeState,
): boolean {
  if (!cond || !cond.variable.trim()) return true;
  const current = getVariableValue(runtime, cond.variable.trim());
  switch (cond.operator) {
    case 'gte':
      return current >= cond.value;
    case 'lte':
      return current <= cond.value;
    case 'eq':
      return current === cond.value;
    case 'gt':
      return current > cond.value;
    case 'lt':
      return current < cond.value;
    default:
      return current >= cond.value;
  }
}

/** 判斷該 NPC / 空白事件在目前遊戲狀態下是否已現身 */
export function isNpcVisible(npc: NpcDef, runtime: GameRuntimeState): boolean {
  return evaluateAppearCondition(npc.appearCondition, runtime);
}

export function formatAppearOperator(op: EventAppearCondition['operator']): string {
  switch (op) {
    case 'gte':
      return '≥';
    case 'lte':
      return '≤';
    case 'eq':
      return '=';
    case 'gt':
      return '>';
    case 'lt':
      return '<';
  }
}

export function formatAppearConditionLabel(cond: EventAppearCondition | null | undefined): string {
  if (!cond || !cond.variable.trim()) return '';
  return `${cond.variable} ${formatAppearOperator(cond.operator)} ${cond.value}`;
}

/** 取得 NPC / 空白事件的對話陣列（向下相容舊版單行 dialogue 欄位） */
export function getNpcDialogues(npc: NpcDef): DialogueEntry[] {
  if (Array.isArray(npc.dialogues) && npc.dialogues.length > 0) {
    return npc.dialogues;
  }
  const trimmed = npc.dialogue?.trim();
  if (trimmed) {
    return [
      {
        id: `${npc.id}_legacy_0`,
        speaker: npc.eventKind === 'blank_event' ? '' : npc.name,
        text: trimmed,
      },
    ];
  }
  return [];
}

/** 掃描所有樓層，回傳每個 npcId 在專案地圖上的放置位置 */
export function findNpcPlacements(
  project: Pick<TowerProjectData, 'floors'>,
): Record<string, Array<{ floorNumber: number; pos: GridPos }>> {
  const result: Record<string, Array<{ floorNumber: number; pos: GridPos }>> = {};
  for (const floor of project.floors) {
    for (let y = 0; y < floor.grid.length; y++) {
      for (let x = 0; x < floor.grid[y].length; x++) {
        const cell = floor.grid[y][x];
        if (cell.startsWith('npc:')) {
          const npcId = cell.slice(4);
          if (!result[npcId]) result[npcId] = [];
          result[npcId].push({ floorNumber: floor.floorNumber, pos: { x, y } });
        }
      }
    }
  }
  return result;
}

export interface VariableApplyResult {
  runtime: GameRuntimeState;
  changeLogs: string[];
  appearedNotices: string[];
}

/**
 * 套用一組變量增減，立即檢查：
 * 1. 是否有原先隱藏的 NPC / 事件因為變量達標而現身（例如 25/F 傑克）
 * 2. 是否有鐵門閘或隱藏樓梯因為變量達標而自動開啟
 */
export function applyVariableChanges(
  runtime: GameRuntimeState,
  project: TowerProjectData,
  changes: VariableChange[] | undefined,
): VariableApplyResult {
  if (!changes || changes.length === 0) {
    return { runtime, changeLogs: [], appearedNotices: [] };
  }

  // Record which conditional NPCs were hidden BEFORE variable change
  const hiddenBefore = new Set<string>();
  for (const npc of Object.values(project.npcs ?? {})) {
    if (npc.appearCondition && !isNpcVisible(npc, runtime)) {
      hiddenBefore.add(npc.id);
    }
  }

  const nextVars: Record<string, number> = { ...(runtime.variables ?? {}) };
  const changeLogs: string[] = [];

  for (const ch of changes) {
    const varName = ch.variable.trim();
    if (!varName) continue;
    const prevVal = typeof nextVars[varName] === 'number' ? nextVars[varName] : 0;
    const nextVal = ch.op === 'set' ? ch.amount : prevVal + ch.amount;
    nextVars[varName] = nextVal;

    if (ch.op === 'set') {
      changeLogs.push(`${varName} 設為 ${nextVal}`);
    } else {
      const sign = ch.amount >= 0 ? `+${ch.amount}` : `${ch.amount}`;
      changeLogs.push(`${varName} ${sign}（目前 ${nextVal}）`);
    }
  }

  let nextRuntime: GameRuntimeState = {
    ...runtime,
    variables: nextVars,
  };

  // Detect conditional NPCs that just transitioned from hidden -> visible!
  const appearedNotices: string[] = [];
  if (hiddenBefore.size > 0) {
    const placements = findNpcPlacements(project);
    for (const npcId of hiddenBefore) {
      const npc = project.npcs?.[npcId];
      if (!npc) continue;
      if (isNpcVisible(npc, nextRuntime)) {
        const locs = placements[npcId];
        const locHint =
          locs && locs.length > 0
            ? `（於 ${formatFloorLabel(locs[0].floorNumber)}）`
            : '';
        appearedNotices.push(`【${npc.name}】已現身${locHint}！`);
      }
    }
  }

  // Also check auto-open iron gates / hidden stairs
  const gateCheck = applyAutoOpenIronGates(nextRuntime, project);
  nextRuntime = gateCheck.runtime;

  return { runtime: nextRuntime, changeLogs, appearedNotices };
}

export interface EventStepResult {
  runtime: GameRuntimeState;
  activeEvent: ActiveEventSession | null;
  effect?: FloatingEffect;
}

/** 啟動一場獨立 NPC 或空白事件互動會話 */
export function startEventSession(
  runtime: GameRuntimeState,
  project: TowerProjectData,
  floor: number,
  pos: GridPos,
  facing: Direction,
  npc: NpcDef,
  heroSteppedOn: boolean,
): EventStepResult {
  const dialogues = getNpcDialogues(npc);
  const eventKind = npc.eventKind ?? 'npc';

  const baseSession: ActiveEventSession = {
    floor,
    pos: { ...pos },
    facing,
    npcId: npc.id,
    npcName: npc.name,
    spriteKey: eventKind === 'blank_event' ? 'event_blank' : npc.spriteKey || 'npc_prisoner',
    eventKind,
    dialogues,
    currentIndex: 0,
    choiceResponseText: null,
    pendingNextIndex: null,
    appliedEntryIds: [],
    varChangeLogs: [],
    appearedNotices: [],
    heroSteppedOn,
  };

  // If no dialogue lines exist, immediately finalize (e.g. silent flag/blank trigger)
  if (dialogues.length === 0) {
    return finalizeEventSession(runtime, project, baseSession);
  }

  // Apply variable changes attached to dialogue[0] when entering it
  const firstEntry = dialogues[0];
  let nextRuntime = runtime;
  const appliedEntryIds: string[] = [];
  let varChangeLogs: string[] = [];
  let appearedNotices: string[] = [];

  if (firstEntry.variableChanges && firstEntry.variableChanges.length > 0) {
    const applied = applyVariableChanges(nextRuntime, project, firstEntry.variableChanges);
    nextRuntime = applied.runtime;
    appliedEntryIds.push(firstEntry.id);
    varChangeLogs = applied.changeLogs;
    appearedNotices = applied.appearedNotices;
  }

  return {
    runtime: nextRuntime,
    activeEvent: {
      ...baseSession,
      appliedEntryIds,
      varChangeLogs,
      appearedNotices,
    },
  };
}

function moveToLineOrFinish(
  runtime: GameRuntimeState,
  project: TowerProjectData,
  session: ActiveEventSession,
  targetIndex: number | 'end',
): EventStepResult {
  if (targetIndex === 'end' || targetIndex < 0 || targetIndex >= session.dialogues.length) {
    return finalizeEventSession(runtime, project, session);
  }

  const nextEntry = session.dialogues[targetIndex];
  let nextRuntime = runtime;
  const appliedEntryIds = [...session.appliedEntryIds];
  const varChangeLogs = [...session.varChangeLogs];
  const appearedNotices = [...session.appearedNotices];

  if (
    nextEntry.variableChanges &&
    nextEntry.variableChanges.length > 0 &&
    !appliedEntryIds.includes(nextEntry.id)
  ) {
    const applied = applyVariableChanges(nextRuntime, project, nextEntry.variableChanges);
    nextRuntime = applied.runtime;
    appliedEntryIds.push(nextEntry.id);
    varChangeLogs.push(...applied.changeLogs);
    appearedNotices.push(...applied.appearedNotices);
  }

  return {
    runtime: nextRuntime,
    activeEvent: {
      ...session,
      currentIndex: targetIndex,
      choiceResponseText: null,
      pendingNextIndex: null,
      appliedEntryIds,
      varChangeLogs,
      appearedNotices,
    },
  };
}

/** 推進目前進行中的事件對話（點擊「繼續」或按 Enter/Space） */
export function advanceEventDialogue(
  runtime: GameRuntimeState,
  project: TowerProjectData,
  session: ActiveEventSession,
): EventStepResult {
  // If showing choice response text, proceed to pending destination
  if (session.choiceResponseText !== null) {
    const dest = session.pendingNextIndex ?? session.currentIndex + 1;
    return moveToLineOrFinish(runtime, project, session, dest);
  }

  const currentEntry = session.dialogues[session.currentIndex];
  // If current line has choices, user must pick a choice rather than generic advance
  if (currentEntry?.choices && currentEntry.choices.length > 0) {
    return { runtime, activeEvent: session };
  }

  return moveToLineOrFinish(runtime, project, session, session.currentIndex + 1);
}

/** 玩家點選某個對話選項 */
export function selectEventChoice(
  runtime: GameRuntimeState,
  project: TowerProjectData,
  session: ActiveEventSession,
  choiceId: string,
): EventStepResult {
  const currentEntry = session.dialogues[session.currentIndex];
  const choice = currentEntry?.choices?.find((c) => c.id === choiceId);
  if (!choice) {
    return { runtime, activeEvent: session };
  }

  const applied = applyVariableChanges(runtime, project, choice.variableChanges);
  const nextRuntime = applied.runtime;
  const varChangeLogs = [...session.varChangeLogs, ...applied.changeLogs];
  const appearedNotices = [...session.appearedNotices, ...applied.appearedNotices];

  const shouldForceDisappear = Boolean(choice.disappearOnEnd);
  const dest: number | 'end' =
    choice.endDialogue || shouldForceDisappear
      ? 'end'
      : typeof choice.nextLineIndex === 'number'
        ? choice.nextLineIndex
        : session.currentIndex + 1;

  const updatedSession: ActiveEventSession = {
    ...session,
    varChangeLogs,
    appearedNotices,
    forceDisappearOnEnd: Boolean(session.forceDisappearOnEnd || shouldForceDisappear),
  };

  if (choice.responseText && choice.responseText.trim()) {
    return {
      runtime: nextRuntime,
      activeEvent: {
        ...updatedSession,
        choiceResponseText: choice.responseText.trim(),
        pendingNextIndex: dest,
      },
    };
  }

  return moveToLineOrFinish(nextRuntime, project, updatedSession, dest);
}

/** 結束事件會話：寫入旗標、處理消失與自動開門、組裝狀態列摘要訊息 */
export function finalizeEventSession(
  runtime: GameRuntimeState,
  project: TowerProjectData,
  session: ActiveEventSession,
): EventStepResult {
  const npc = project.npcs?.[session.npcId];
  const currentGrid = runtime.floorGrids[session.floor];

  let nextFloorGrids = runtime.floorGrids;
  const npcDefaultDisappear = npc ? npc.disappearAfterTalk !== false : false;
  const shouldDisappear = Boolean(session.forceDisappearOnEnd) || npcDefaultDisappear;

  if (currentGrid && shouldDisappear) {
    const cloned = currentGrid.map((row) => [...row]);
    if (
      session.pos.y >= 0 &&
      session.pos.y < cloned.length &&
      session.pos.x >= 0 &&
      session.pos.x < cloned[session.pos.y].length
    ) {
      cloned[session.pos.y][session.pos.x] = 'floor';
    }
    nextFloorGrids = {
      ...runtime.floorGrids,
      [session.floor]: cloned,
    };
  }

  const nextFlags =
    npc && npc.flagToSet && npc.flagToSet.trim()
      ? { ...(runtime.flags ?? {}), [npc.flagToSet.trim()]: true }
      : runtime.flags;

  const nextHeroPos =
    session.heroSteppedOn || (session.eventKind === 'npc' && npcDefaultDisappear)
      ? { ...session.pos }
      : runtime.hero.pos;

  const baseRt: GameRuntimeState = {
    ...runtime,
    floorGrids: nextFloorGrids,
    hero: {
      ...runtime.hero,
      pos: nextHeroPos,
      facing: session.facing,
    },
    flags: nextFlags,
  };

  const gateCheck = applyAutoOpenIronGates(baseRt, project);
  const gateNotice =
    gateCheck.opened.length > 0
      ? ` ${gateCheck.opened.map((o) => `【${o.gate.name}】`).join('、')}已自動開啟！`
      : '';

  const parts: string[] = [];
  if (session.eventKind === 'blank_event') {
    parts.push(`觸發事件【${session.npcName}】`);
  } else if (shouldDisappear) {
    parts.push(`與【${session.npcName}】交談完畢`);
  } else {
    parts.push(`與【${session.npcName}】結束對話`);
  }
  if (session.appearedNotices.length > 0) {
    parts.push(session.appearedNotices.join(' '));
  }
  if (gateNotice) {
    parts.push(gateNotice.trim());
  }

  const effectLabel =
    session.appearedNotices.length > 0
      ? '新角色現身!'
      : session.eventKind === 'blank_event'
        ? '觸發事件'
        : shouldDisappear
          ? '完成事件!'
          : `${session.npcName}`;

  return {
    runtime: {
      ...gateCheck.runtime,
      lastMessage: makeEventMsg(
        parts.join(' · '),
        session.appearedNotices.length > 0 || gateCheck.opened.length > 0 ? 'success' : 'info',
      ),
    },
    activeEvent: null,
    effect: makeEventEffect(
      session.floor,
      session.pos,
      effectLabel,
      session.appearedNotices.length > 0 ? '#7fe3ab' : '#f2ca74',
    ),
  };
}
