import {
  getStoryQuestById,
  MAX_TOTAL_EXP_LV100,
  STORY_NPC_NAMES,
  STORY_QUESTS,
  type StoryNpcId,
  type StoryQuestDef,
} from './questData';
import type { MonsterKind } from './progression';
import { markCutsceneSeen, STORY_CUTSCENE_BY_ID } from './storyCutscenes';

export type NpcQuestBadgeStatus = 'turn_in' | 'available' | 'active' | 'none';

export interface StoryQuestState {
  activeQuestId: string | null;
  activeProgress: number;
  completedQuestIds: string[];
  seenCutscenes: string[];
}

export interface QuestActionResult {
  ok: boolean;
  state: StoryQuestState;
  message: string;
  awardedExp?: number;
  goldReward?: number;
  triggeredCutsceneId?: string | null;
  questCompleted?: boolean;
  recommendedNextQuestId?: string | null;
}

export const STORY_QUEST_LOCAL_STORAGE_PREFIX = 'aetherknight_story_v1_';

export function clampTotalExp(totalExp: number): number {
  if (!Number.isFinite(totalExp) || totalExp <= 0) return 0;
  return Math.min(MAX_TOTAL_EXP_LV100, Math.floor(totalExp));
}

export function createDefaultStoryQuestState(): StoryQuestState {
  return {
    activeQuestId: null,
    activeProgress: 0,
    completedQuestIds: [],
    seenCutscenes: [],
  };
}

export function sanitizeStoryQuestState(raw: unknown): StoryQuestState {
  if (!raw || typeof raw !== 'object') {
    return createDefaultStoryQuestState();
  }
  const obj = raw as Record<string, unknown>;
  const completedSet = new Set<string>();
  if (Array.isArray(obj.completedQuestIds)) {
    for (const id of obj.completedQuestIds) {
      if (typeof id === 'string' && getStoryQuestById(id)) {
        completedSet.add(id);
      }
    }
  }
  const completedQuestIds = [...completedSet].slice(0, STORY_QUESTS.length);

  let activeQuestId: string | null = null;
  if (typeof obj.activeQuestId === 'string') {
    const def = getStoryQuestById(obj.activeQuestId);
    if (def && !completedSet.has(def.id)) {
      activeQuestId = def.id;
    }
  }

  let activeProgress = 0;
  if (activeQuestId) {
    const def = getStoryQuestById(activeQuestId);
    const maxCount = def?.targetCount ?? 1;
    const rawProg = Number(obj.activeProgress);
    if (Number.isFinite(rawProg) && rawProg >= 0) {
      activeProgress = Math.min(maxCount, Math.floor(rawProg));
    }
  }

  const seenSet = new Set<string>();
  if (Array.isArray(obj.seenCutscenes)) {
    for (const id of obj.seenCutscenes) {
      if (typeof id === 'string' && STORY_CUTSCENE_BY_ID[id]) {
        seenSet.add(id);
      }
    }
  }

  return {
    activeQuestId,
    activeProgress,
    completedQuestIds,
    seenCutscenes: [...seenSet].slice(0, 24),
  };
}

export function buildStoryQuestStorageKey(params: {
  userId?: string | null;
  slotId?: string | null;
  displayName?: string | null;
  characterClass?: string | null;
}): string {
  const uid = (params.userId ?? 'local').trim() || 'local';
  const slot = (params.slotId ?? 'slot_1').trim() || 'slot_1';
  const rawName = (params.displayName ?? '').trim().toLowerCase();
  const safeName = rawName.replace(/[^a-z0-9ก-๙_-]+/g, '_').slice(0, 48) || 'knight';
  const cls = (params.characterClass ?? 'knight').trim().toLowerCase() || 'knight';
  return `${uid}__${slot}__${safeName}__${cls}`;
}

export function loadLocalStoryQuestState(storageKeySuffix: string): StoryQuestState {
  if (typeof window === 'undefined') return createDefaultStoryQuestState();
  try {
    const raw = window.localStorage.getItem(`${STORY_QUEST_LOCAL_STORAGE_PREFIX}${storageKeySuffix}`);
    if (!raw) return createDefaultStoryQuestState();
    return sanitizeStoryQuestState(JSON.parse(raw));
  } catch {
    return createDefaultStoryQuestState();
  }
}

export function saveLocalStoryQuestState(storageKeySuffix: string, state: StoryQuestState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `${STORY_QUEST_LOCAL_STORAGE_PREFIX}${storageKeySuffix}`,
      JSON.stringify(sanitizeStoryQuestState(state)),
    );
  } catch {
    // Ignore storage quota errors silently
  }
}

export function deleteLocalStoryQuestState(storageKeySuffix: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(`${STORY_QUEST_LOCAL_STORAGE_PREFIX}${storageKeySuffix}`);
  } catch {
    // Ignore storage quota errors silently
  }
}

/**
 * ตัวคูณ EXP ตามส่วนต่างเลเวล (level_diff = playerLevel - recommendedLevel)
 * - สูงกว่าเควสไม่เกิน 5 เลเวล: 100%
 * - สูงกว่า 6-10 เลเวล: ลดลงเหลือ 80%
 * - สูงกว่า 11-20 เลเวล: ลดลงเหลือ 55%
 * - สูงกว่า 20+ เลเวล: เหลือ 35%
 * - ต่ำกว่าเควส: โบนัสเล็กน้อยสูงสุด 115%
 */
export function getLevelDiffExpMultiplier(playerLevel: number, recommendedLevel: number): number {
  const diff = playerLevel - recommendedLevel;
  if (diff <= -5) return 1.15;
  if (diff <= 5) return 1.0;
  if (diff <= 10) return 0.8;
  if (diff <= 20) return 0.55;
  return 0.35;
}

export function computeQuestExpReward(
  quest: StoryQuestDef,
  playerLevel: number,
  getXpRequiredForLevel: (level: number) => number,
): number {
  if (playerLevel >= 100) return 0;
  if (quest.band === 'relay_1_5') {
    // Lv.1-5: 100% EXP per level until Lv.6
    if (playerLevel >= 6) return Math.max(100, Math.round(getXpRequiredForLevel(playerLevel) * 0.2));
    return clampTotalExp(getXpRequiredForLevel(playerLevel));
  }
  const refLevel = Math.max(1, Math.min(99, Math.max(playerLevel, quest.recommendedLevel)));
  const baseRequired = getXpRequiredForLevel(refLevel);
  const diffMult = getLevelDiffExpMultiplier(playerLevel, quest.recommendedLevel);
  const rawXp = baseRequired * (quest.expPctOfLevel / 100) * diffMult;
  return clampTotalExp(Math.max(1, Math.round(rawXp)));
}

export function isQuestUnlocked(state: StoryQuestState, quest: StoryQuestDef, playerLevel: number): boolean {
  if (state.completedQuestIds.includes(quest.id)) return false;
  if (state.activeQuestId === quest.id) return false;
  if (quest.prerequisiteQuestId && !state.completedQuestIds.includes(quest.prerequisiteQuestId)) {
    return false;
  }
  return playerLevel >= quest.minLevel;
}

export function getActiveStoryQuest(state: StoryQuestState): StoryQuestDef | null {
  if (!state.activeQuestId) return null;
  return getStoryQuestById(state.activeQuestId);
}

export function isActiveQuestReadyToTurnIn(state: StoryQuestState): boolean {
  const active = getActiveStoryQuest(state);
  if (!active) return false;
  if (active.objectiveType === 'talk_npc') return true;
  return state.activeProgress >= active.targetCount;
}

export function getNextAvailableQuest(state: StoryQuestState, playerLevel: number): StoryQuestDef | null {
  if (state.activeQuestId) return null;
  for (const quest of STORY_QUESTS) {
    if (state.completedQuestIds.includes(quest.id)) continue;
    // Strict sequential order: inspect only the very first uncompleted quest
    if (isQuestUnlocked(state, quest, playerLevel)) {
      return quest;
    }
    return null;
  }
  return null;
}

export interface VisibleSequentialQuests {
  completedQuests: StoryQuestDef[];
  activeQuest: StoryQuestDef | null;
  nextAvailableQuest: StoryQuestDef | null;
  nextSequentialQuest: StoryQuestDef | null;
  hasLockedHigherLevelQuest: boolean;
  nextLockedMinLevel: number | null;
  allCompleted: boolean;
}

export function getVisibleSequentialQuests(
  state: StoryQuestState,
  playerLevel: number,
): VisibleSequentialQuests {
  const completedSet = new Set(state.completedQuestIds);
  const completedQuests = STORY_QUESTS.filter((q) => completedSet.has(q.id));
  const activeQuest = getActiveStoryQuest(state);
  let nextAvailableQuest: StoryQuestDef | null = null;
  let nextSequentialQuest: StoryQuestDef | null = null;
  let hasLockedHigherLevelQuest = false;
  let nextLockedMinLevel: number | null = null;

  if (!activeQuest) {
    for (const quest of STORY_QUESTS) {
      if (completedSet.has(quest.id)) continue;
      nextSequentialQuest = quest;
      if (isQuestUnlocked(state, quest, playerLevel)) {
        nextAvailableQuest = quest;
      } else if (playerLevel < quest.minLevel) {
        hasLockedHigherLevelQuest = true;
        nextLockedMinLevel = quest.minLevel;
      }
      break;
    }
  }

  const allCompleted = completedQuests.length >= STORY_QUESTS.length;
  return {
    completedQuests,
    activeQuest,
    nextAvailableQuest,
    nextSequentialQuest,
    hasLockedHigherLevelQuest,
    nextLockedMinLevel,
    allCompleted,
  };
}

export function getAvailableQuestsForNpc(
  state: StoryQuestState,
  npcId: StoryNpcId,
  playerLevel: number,
): StoryQuestDef[] {
  if (state.activeQuestId) return [];
  return STORY_QUESTS.filter(
    (q) => q.giverNpcId === npcId && isQuestUnlocked(state, q, playerLevel),
  );
}

export function getTurnInQuestsForNpc(state: StoryQuestState, npcId: StoryNpcId): StoryQuestDef[] {
  const active = getActiveStoryQuest(state);
  if (!active) return [];
  if (active.turnInNpcId !== npcId) return [];
  if (!isActiveQuestReadyToTurnIn(state)) return [];
  return [active];
}

export function getQuestStatusForNpc(
  state: StoryQuestState,
  npcId: StoryNpcId,
  playerLevel: number,
): NpcQuestBadgeStatus {
  if (getTurnInQuestsForNpc(state, npcId).length > 0) {
    return 'turn_in';
  }
  if (getAvailableQuestsForNpc(state, npcId, playerLevel).length > 0) {
    return 'available';
  }
  const active = getActiveStoryQuest(state);
  if (active && (active.giverNpcId === npcId || active.turnInNpcId === npcId || active.targetNpcId === npcId)) {
    return 'active';
  }
  return 'none';
}

export function getNpcBadgeLabel(status: NpcQuestBadgeStatus): string | null {
  if (status === 'turn_in') return 'ส่งเควสได้';
  if (status === 'available') return 'รับเควส';
  if (status === 'active') return 'กำลังทำ';
  return null;
}

export function getStoryNpcLabel(npcId: StoryNpcId): string {
  return STORY_NPC_NAMES[npcId] ?? npcId;
}

export function acceptStoryQuest(
  state: StoryQuestState,
  questId: string,
  playerLevel: number,
): QuestActionResult {
  const quest = getStoryQuestById(questId);
  if (!quest) {
    return { ok: false, state, message: 'ไม่พบเควสที่เลือก' };
  }
  if (state.completedQuestIds.includes(quest.id)) {
    return { ok: false, state, message: 'คุณได้ทำเควสนี้สำเร็จไปแล้ว' };
  }
  if (state.activeQuestId) {
    const active = getActiveStoryQuest(state);
    return {
      ok: false,
      state,
      message: `กรุณาส่งเควส "${active?.title ?? state.activeQuestId}" ให้เรียบร้อยก่อน`,
    };
  }
  if (quest.prerequisiteQuestId && !state.completedQuestIds.includes(quest.prerequisiteQuestId)) {
    return { ok: false, state, message: 'กรุณาทำเควสก่อนหน้าให้สำเร็จก่อน' };
  }
  if (playerLevel < quest.minLevel) {
    return {
      ok: false,
      state,
      message: `ต้องการ Lv.${quest.minLevel} เพื่อรับเควสนี้ (ปัจจุบัน Lv.${playerLevel})`,
    };
  }

  let triggeredCutsceneId: string | null = null;
  let nextSeen = state.seenCutscenes;
  if (quest.onAcceptCutsceneId && !nextSeen.includes(quest.onAcceptCutsceneId)) {
    triggeredCutsceneId = quest.onAcceptCutsceneId;
    nextSeen = markCutsceneSeen(nextSeen, quest.onAcceptCutsceneId);
  }

  const nextState: StoryQuestState = {
    ...state,
    activeQuestId: quest.id,
    activeProgress: quest.objectiveType === 'talk_npc' ? 1 : 0,
    seenCutscenes: nextSeen,
  };

  return {
    ok: true,
    state: nextState,
    message: `รับเควส: ${quest.title}`,
    triggeredCutsceneId,
  };
}

export function completeStoryQuest(
  state: StoryQuestState,
  questId: string,
  playerLevel: number,
  getXpRequiredForLevel: (level: number) => number,
): QuestActionResult {
  const quest = getStoryQuestById(questId);
  if (!quest) {
    return { ok: false, state, message: 'ไม่พบเควสที่ต้องการส่ง' };
  }
  // Duplicate turn-in protection
  if (state.completedQuestIds.includes(quest.id)) {
    return { ok: false, state, message: 'เควสนี้ส่งรับรางวัลไปแล้ว ไม่สามารถส่งซ้ำได้' };
  }
  if (state.activeQuestId !== quest.id) {
    return { ok: false, state, message: 'คุณยังไม่ได้รับเควสนี้' };
  }
  if (quest.objectiveType !== 'talk_npc' && state.activeProgress < quest.targetCount) {
    return {
      ok: false,
      state,
      message: `ความคืบหน้ายังไม่ครบ (${state.activeProgress}/${quest.targetCount})`,
    };
  }

  const awardedExp = computeQuestExpReward(quest, playerLevel, getXpRequiredForLevel);
  let triggeredCutsceneId: string | null = null;
  let nextSeen = state.seenCutscenes;
  if (quest.onCompleteCutsceneId && !nextSeen.includes(quest.onCompleteCutsceneId)) {
    triggeredCutsceneId = quest.onCompleteCutsceneId;
    nextSeen = markCutsceneSeen(nextSeen, quest.onCompleteCutsceneId);
  }

  const nextState: StoryQuestState = {
    activeQuestId: null,
    activeProgress: 0,
    completedQuestIds: [...state.completedQuestIds, quest.id],
    seenCutscenes: nextSeen,
  };
  const recommendedNextQuest = getNextAvailableQuest(nextState, playerLevel);

  return {
    ok: true,
    state: nextState,
    awardedExp,
    goldReward: quest.goldReward,
    triggeredCutsceneId,
    questCompleted: true,
    recommendedNextQuestId: recommendedNextQuest?.id ?? null,
    message: `ส่งเควสสำเร็จ: ${quest.title} (+${awardedExp.toLocaleString()} EXP, +${quest.goldReward.toLocaleString()} Gold)`,
  };
}

export function recordKillForStoryQuest(
  state: StoryQuestState,
  monsterKind: MonsterKind,
  mapId: string,
  isBoss: boolean,
): {
  state: StoryQuestState;
  progressed: boolean;
  readyToTurnIn: boolean;
  quest: StoryQuestDef | null;
  triggeredCutsceneId: string | null;
} {
  const active = getActiveStoryQuest(state);
  if (!active || active.objectiveType === 'talk_npc') {
    return { state, progressed: false, readyToTurnIn: false, quest: null, triggeredCutsceneId: null };
  }
  if (state.activeProgress >= active.targetCount) {
    return { state, progressed: false, readyToTurnIn: true, quest: active, triggeredCutsceneId: null };
  }
  if (active.targetMapId !== mapId) {
    return { state, progressed: false, readyToTurnIn: false, quest: active, triggeredCutsceneId: null };
  }
  if (active.objectiveType === 'kill_boss' && !isBoss) {
    return { state, progressed: false, readyToTurnIn: false, quest: active, triggeredCutsceneId: null };
  }
  if (
    active.targetMonsterKinds &&
    active.targetMonsterKinds.length > 0 &&
    !active.targetMonsterKinds.includes(monsterKind)
  ) {
    return { state, progressed: false, readyToTurnIn: false, quest: active, triggeredCutsceneId: null };
  }

  const nextProgress = Math.min(active.targetCount, state.activeProgress + 1);
  const ready = nextProgress >= active.targetCount;
  let triggeredCutsceneId: string | null = null;
  let nextSeen = state.seenCutscenes;

  if (ready && active.onCompleteCutsceneId && !nextSeen.includes(active.onCompleteCutsceneId)) {
    triggeredCutsceneId = active.onCompleteCutsceneId;
    nextSeen = markCutsceneSeen(nextSeen, active.onCompleteCutsceneId);
  }

  return {
    state: {
      ...state,
      activeProgress: nextProgress,
      seenCutscenes: nextSeen,
    },
    progressed: true,
    readyToTurnIn: ready,
    quest: active,
    triggeredCutsceneId,
  };
}
