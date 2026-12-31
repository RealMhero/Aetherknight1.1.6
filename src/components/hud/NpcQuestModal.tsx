import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Compass,
  Crown,
  Hammer,
  MessageCircle,
  Navigation,
  ScrollText,
  Shield,
  ShoppingBag,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import {
  getStoryQuestById,
  STORY_NPC_NAMES,
  STORY_NPC_ROLES,
  type StoryNpcId,
  type StoryQuestDef,
} from '../../game/questData';
import {
  computeQuestExpReward,
  getActiveStoryQuest,
  getAvailableQuestsForNpc,
  getLevelDiffExpMultiplier,
  getStoryNpcLabel,
  getTurnInQuestsForNpc,
  isActiveQuestReadyToTurnIn,
  type StoryQuestState,
} from '../../game/questEngine';
import { getXpRequiredForLevel } from '../../game/progression';
import { getStoryCutsceneById, getUnlockedCutsceneIds } from '../../game/storyCutscenes';
import { VILLAGE_MAP_ID } from '../../game/mapData';
import { OrnateModalFrame } from './OrnateModalFrame';

export type NpcDialogueView = 'menu' | 'quest' | 'story';

export interface NpcQuestModalProps {
  npcId: StoryNpcId;
  playerLevel: number;
  warpScrolls: number;
  currentMapId: string;
  playerNearNpc?: boolean;
  questState: StoryQuestState;
  onAcceptQuest: (questId: string) => void;
  onCompleteQuest: (questId: string) => void;
  onNavigateToTarget: (quest: StoryQuestDef) => void;
  onOpenWarpScroll: () => void;
  onOpenCutsceneReplay: (cutsceneId: string) => void;
  onOpenOriginalFunction: () => void;
  originalFunctionLabel: string;
  onClose: () => void;
}

const NPC_SERVICE_SUMMARIES: Record<StoryNpcId, { summary: string; bullets: string[] }> = {
  village_chief: {
    summary:
      'ข้าคือหัวหน้าหมู่บ้านสเตมิน่า ผู้ดูแลความสงบของเมืองและคอยชี้แนะเส้นทางแห่งอัศวินเทพให้แก่เจ้า',
    bullets: [
      'รับและส่งเควสเนื้อเรื่องหลักของหมู่บ้าน',
      'จัดการระบบกิลด์และรับภารกิจปลดล็อกการแปลงร่าง Lv.30',
    ],
  },
  guard: {
    summary:
      'ข้าคือทหารยามประจำประตูหมู่บ้านสเตมิน่า คอยตรวจตราเส้นทางสู่สนามรบและช่วยเหลือการเดินทางของนักรบ',
    bullets: [
      'แนะนำเส้นทางไปแมพเก็บเลเวลและพูดคุยเควสเนื้อเรื่อง',
      'เปิดใช้งานคำภีวาปเพื่อเดินทางไปยังเขตต่างๆ อย่างรวดเร็ว',
    ],
  },
  blacksmith: {
    summary:
      'ข้าคือช่างตีเหล็กประจำหมู่บ้านสเตมิน่า เชี่ยวชาญการหลอมและเสริมแกร่งศาสตราวุธกับชุดเกราะทุกระดับ',
    bullets: [
      'ตีบวกเพิ่มพลังอุปกรณ์และปลุกพลังอาวุธระดับสูง',
      'สกัดหินตีบวกจากอุปกรณ์ที่ไม่ใช้แล้ว',
    ],
  },
  shopkeeper: {
    summary:
      'ข้าคือเจ้าของร้านขายของจิปาถะ คอยเตรียมเสบียงสำคัญและไอเทมจำเป็นให้เจ้าพร้อมก่อนออกผจญภัยทุกครั้ง',
    bullets: [
      'ซื้อยาฟื้นฟูเลือด น้ำอมฤต คำภีวาป และชุดอุปกรณ์พื้นฐาน',
      'ขายไอเทมหรืออุปกรณ์ที่เก็บได้จากการต่อสู้เพื่อแลกเงิน Gold',
    ],
  },
  skill_master: {
    summary:
      'ข้าคือมาสเตอร์สกิลประจำหมู่บ้านสเตมิน่า ผู้ถ่ายทอดวิชาการต่อสู้และศาสตร์พลังออร่าให้แก่นักรบทุกสายอาชีพ',
    bullets: [
      'เรียนรู้และปลดล็อกสกิลใหม่ตามเลเวลของตัวละคร',
      'ให้คำแนะนำด้านวิชาต่อสู้และติดตามเควสเนื้อเรื่อง',
    ],
  },
};

function renderNpcIcon(npcId: StoryNpcId) {
  switch (npcId) {
    case 'village_chief':
      return <Crown className="h-6 w-6 text-amber-300" aria-hidden="true" />;
    case 'guard':
      return <Shield className="h-6 w-6 text-sky-300" aria-hidden="true" />;
    case 'blacksmith':
      return <Hammer className="h-6 w-6 text-orange-300" aria-hidden="true" />;
    case 'shopkeeper':
      return <ShoppingBag className="h-6 w-6 text-emerald-300" aria-hidden="true" />;
    case 'skill_master':
      return <Sparkles className="h-6 w-6 text-cyan-300" aria-hidden="true" />;
  }
}

export const NpcQuestModal: React.FC<NpcQuestModalProps> = React.memo(
  ({
    npcId,
    playerLevel,
    warpScrolls,
    currentMapId,
    playerNearNpc = true,
    questState,
    onAcceptQuest,
    onCompleteQuest,
    onNavigateToTarget,
    onOpenWarpScroll,
    onOpenCutsceneReplay,
    onOpenOriginalFunction,
    originalFunctionLabel,
    onClose,
  }) => {
    const [view, setView] = useState<NpcDialogueView>('menu');
    // Tracks per-quest conversation step index for relay quests (Lv.1-5)
    const [dialogueStepMap, setDialogueStepMap] = useState<Record<string, number>>({});
    const [justFinishedNotice, setJustFinishedNotice] = useState<{
      nextNpcId: StoryNpcId;
      title: string;
    } | null>(null);

    const npcName = STORY_NPC_NAMES[npcId];
    const npcRole = STORY_NPC_ROLES[npcId];
    const npcInfo = NPC_SERVICE_SUMMARIES[npcId];

    const activeQuest = useMemo(() => getActiveStoryQuest(questState), [questState]);
    const turnInQuests = useMemo(
      () => getTurnInQuestsForNpc(questState, npcId),
      [questState, npcId],
    );
    const availableQuests = useMemo(
      () => getAvailableQuestsForNpc(questState, npcId, playerLevel),
      [questState, npcId, playerLevel],
    );
    const isReadyToTurnIn = isActiveQuestReadyToTurnIn(questState);

    const hasQuestTurnIn = turnInQuests.length > 0;
    const hasQuestAvailable = availableQuests.length > 0;
    const hasQuestBadge = hasQuestTurnIn || hasQuestAvailable;

    const npcLoreLine = useMemo(() => {
      switch (npcId) {
        case 'village_chief':
          return 'หมู่บ้านสเตมิน่าคือปราการสุดท้ายของสายเลือดอัศวินเทพ... ทุกก้าวของเจ้าจะปลุกแสงศักดิ์สิทธิ์ของเอเทอร์ให้ฟื้นคืน';
        case 'guard':
          return 'ข้าเฝ้าประตูรั้วหมู่บ้านแห่งนี้มานานหลายปี เมื่อไรที่เจ้าพร้อมก้าวสู่ป่าใต้ภูเขาสวรรค์ ข้าจะคอยชี้ทางให้เสมอ';
        case 'blacksmith':
          return 'เหล็กกล้าที่หลอมด้วยไฟแห่งความศรัทธาไม่เคยหักพัง นำหินตีบวกมาให้ข้าเมื่อไร ข้าจะเสริมคมดาบให้เจ้าเอง';
        case 'shopkeeper':
          return 'จะออกศึกไกลต้องไม่ลืมยาฟื้นเลือดและคำภีวาป! คำภีวาป 1 ใบสามารถพาเจ้ากลับหมู่บ้านหรือไปเขตเหมืองแร่คริสตัลได้ทันที';
        case 'skill_master':
          return 'ทักษะและออร่าของผู้พิทักษ์ไม่ได้เกิดจากกำลังอย่างเดียว หากแต่เกิดจากหัวใจที่ไม่ยอมก้มหัวให้ความมืด';
      }
    }, [npcId]);

    const relatedCutscene = useMemo(() => {
      const unlocked = new Set(getUnlockedCutsceneIds(questState.completedQuestIds));
      const candidate =
        turnInQuests[0]?.onCompleteCutsceneId ??
        availableQuests[0]?.onAcceptCutsceneId ??
        activeQuest?.onAcceptCutsceneId ??
        activeQuest?.onCompleteCutsceneId ??
        null;
      const scene = getStoryCutsceneById(candidate);
      return scene && unlocked.has(scene.id) ? scene : null;
    }, [turnInQuests, availableQuests, activeQuest, questState.completedQuestIds]);

    const renderQuestCard = (q: StoryQuestDef, mode: 'turn_in' | 'available' | 'active') => {
      const expReward = computeQuestExpReward(q, playerLevel, getXpRequiredForLevel);
      const diffMult = getLevelDiffExpMultiplier(playerLevel, q.recommendedLevel);
      const isCrossMap = q.targetMapId !== currentMapId;
      const isRelay = q.band === 'relay_1_5';
      const canTalkRelayTurnIn = isRelay && mode === 'turn_in' && q.turnInNpcId === npcId;
      const canTalkRelayIntro = isRelay && mode === 'available' && q.giverNpcId === npcId;
      const relayLines = canTalkRelayTurnIn
        ? (q.turnInDialogueSteps ?? [q.turnInDialogue])
        : canTalkRelayIntro
          ? (q.introDialogueSteps ?? [q.npcDialogue])
          : null;
      const stepKey = `${q.id}:${mode}`;
      const currentStep = Math.min(
        dialogueStepMap[stepKey] ?? 0,
        Math.max(0, (relayLines?.length ?? 1) - 1),
      );
      const totalSteps = relayLines?.length ?? 1;
      const isLastStep = currentStep >= totalSteps - 1;

      const pct =
        q.objectiveType === 'talk_npc'
          ? 100
          : Math.min(100, Math.round((questState.activeProgress / Math.max(1, q.targetCount)) * 100));

      return (
        <div
          key={q.id}
          className={`space-y-3 rounded-xl border p-3.5 ${
            mode === 'turn_in'
              ? isRelay
                ? 'border-emerald-400/75 bg-emerald-950/25 shadow-[0_0_18px_rgba(52,211,153,0.18)]'
                : 'border-emerald-500/45 bg-emerald-950/20'
              : mode === 'available'
                ? isRelay
                  ? 'border-amber-300/80 bg-stone-950/92 shadow-[0_0_18px_rgba(251,191,36,0.2)]'
                  : 'border-amber-500/45 bg-stone-950/90'
                : 'border-sky-500/35 bg-slate-950/75'
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="text-[10.5px] font-bold tracking-wide text-amber-300/90">
                เควสหลัก #{q.order} · แนะนำ Lv.{q.recommendedLevel}
              </div>
              <h3 className="mt-0.5 text-sm font-extrabold text-amber-50">{q.title}</h3>
            </div>
            <span
              className={`text-[11px] font-extrabold ${
                mode === 'turn_in'
                  ? 'text-emerald-300'
                  : mode === 'available'
                    ? 'text-amber-300'
                    : 'text-sky-300'
              }`}
            >
              {isRelay
                ? mode === 'turn_in'
                  ? 'พร้อมพูดคุยจบเควส'
                  : mode === 'available'
                    ? 'พูดคุยเริ่มเควส'
                    : `ไปคุยกับ ${getStoryNpcLabel(q.turnInNpcId)}`
                : mode === 'turn_in'
                  ? 'ส่งเควสได้'
                  : mode === 'available'
                    ? 'รับเควส'
                    : 'กำลังทำ'}
            </span>
          </div>

          <p className="text-xs leading-relaxed text-stone-200">{q.description}</p>

          {/* Relay Quests 1-5: Stepped conversation box introducing NPC & services */}
          {relayLines ? (
            playerNearNpc ? (
              <div className="space-y-2 rounded-lg border border-amber-400/45 bg-black/55 p-3">
                <div className="flex items-center justify-between gap-2 text-[10.5px] font-bold text-amber-300">
                  <span className="inline-flex items-center gap-1.5">
                    <MessageCircle className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                    <span>{npcName} กล่าว</span>
                  </span>
                  <span className="tabular-nums text-amber-200/80">
                    บทสนทนา {currentStep + 1} / {totalSteps}
                  </span>
                </div>
                <p className="min-h-[42px] text-[12px] leading-relaxed text-amber-50">
                  “{relayLines[currentStep]}”
                </p>
                <div className="flex items-center gap-1.5 pt-0.5">
                  {relayLines.map((_, idx) => (
                    <span
                      key={idx}
                      className={`h-1.5 rounded-full transition-all ${
                        idx <= currentStep ? 'w-5 bg-amber-300' : 'w-2 bg-stone-700'
                      }`}
                    />
                  ))}
                </div>
              </div>
            ) : (
              <div className="animate-pulse rounded-lg border border-amber-300/80 bg-amber-950/55 px-3 py-2.5 text-[11.5px] font-bold text-amber-100 shadow-[0_0_16px_rgba(251,191,36,0.22)]">
                กรุณาเดินไปหา {npcName} ด้วยตนเองเพื่อพูดคุยทำความรู้จักและดำเนินเควสนี้
              </div>
            )
          ) : (
            <div className="rounded-lg border border-white/10 bg-black/45 px-3 py-2 text-[11.5px] italic text-amber-100/90">
              “{mode === 'turn_in' ? q.turnInDialogue : q.npcDialogue}”
            </div>
          )}

          {/* Progress Bar for active quest */}
          {(mode === 'active' || mode === 'turn_in') && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] font-bold">
                <span className="text-stone-300">
                  {q.objectiveType === 'talk_npc'
                    ? `ไปพูดคุยกับ: ${getStoryNpcLabel(q.turnInNpcId)}`
                    : `เป้าหมาย: ${q.targetMonsterLabel ?? 'มอนสเตอร์'} (${q.targetMapLabel})`}
                </span>
                <span className="tabular-nums text-amber-200">
                  {q.objectiveType === 'talk_npc'
                    ? mode === 'turn_in'
                      ? 'คุยครบเพื่อรับรางวัล'
                      : 'กำลังเดินทาง'
                    : `${questState.activeProgress}/${q.targetCount}`}
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-stone-900">
                <div
                  className={`h-full transition-all duration-300 ${
                    mode === 'turn_in' ? 'bg-emerald-400' : 'bg-amber-400'
                  }`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          )}

          {/* Rewards Row */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-amber-200">
              <span className="font-bold tabular-nums">
                EXP: +{expReward.toLocaleString()}
              </span>
              <span className="font-bold tabular-nums text-yellow-300">
                Gold: +{q.goldReward.toLocaleString()}
              </span>
              {diffMult < 1 && (
                <span className="text-stone-400">
                  (ปรับตัวคูณตามเลเวล ×{diffMult.toFixed(2)})
                </span>
              )}
            </div>
            <span className="text-[10.5px] text-stone-400">{q.targetMapLabel}</span>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {relayLines ? (
              playerNearNpc ? (
                <button
                  type="button"
                  onClick={() => {
                    if (!isLastStep) {
                      setDialogueStepMap((prev) => ({ ...prev, [stepKey]: currentStep + 1 }));
                      return;
                    }
                    setDialogueStepMap((prev) => {
                      const next = { ...prev };
                      delete next[stepKey];
                      return next;
                    });
                    if (canTalkRelayIntro) {
                      onAcceptQuest(q.id);
                      setJustFinishedNotice({
                        nextNpcId: q.turnInNpcId,
                        title: q.title,
                      });
                    } else if (canTalkRelayTurnIn) {
                      onCompleteQuest(q.id);
                      const nextOrder = q.order + 1;
                      const nextRelayOrderNpc: Record<number, StoryNpcId> = {
                        2: 'blacksmith',
                        3: 'shopkeeper',
                        4: 'skill_master',
                        5: 'village_chief',
                        6: 'guard',
                      };
                      const nextNpc = nextRelayOrderNpc[nextOrder];
                      if (nextNpc) {
                        setJustFinishedNotice({
                          nextNpcId: nextNpc,
                          title: `สำเร็จเควส #${q.order} แล้ว!`,
                        });
                      }
                    }
                  }}
                  className={`inline-flex animate-pulse items-center gap-1.5 rounded-lg border px-4 py-2 text-xs font-extrabold shadow-lg transition hover:brightness-110 ${
                    canTalkRelayTurnIn
                      ? 'border-emerald-300 bg-emerald-800/85 text-emerald-50 shadow-emerald-500/30'
                      : 'border-amber-300 bg-amber-800/85 text-amber-50 shadow-amber-500/30'
                  }`}
                >
                  <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {!isLastStep
                      ? `พูดคุย (${currentStep + 1}/${totalSteps})`
                      : canTalkRelayTurnIn
                        ? 'พูดคุยจบ (รับรางวัลอัตโนมัติ)'
                        : 'พูดคุยจบ (เริ่มเดินทาง)'}
                  </span>
                </button>
              ) : (
                <span className="inline-flex animate-pulse items-center gap-1.5 rounded-lg border border-amber-300/75 bg-amber-950/75 px-3.5 py-2 text-[11px] font-extrabold text-amber-100">
                  <MessageCircle className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                  <span>เดินไปหา {npcName} เพื่อพูดคุย</span>
                </span>
              )
            ) : (
              <>
                {mode === 'available' && (
                  <button
                    type="button"
                    onClick={() => onAcceptQuest(q.id)}
                    className="knight-ornate-btn inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-extrabold text-amber-100 hover:brightness-110"
                  >
                    <ScrollText className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                    <span>รับเควส</span>
                  </button>
                )}

                {mode === 'turn_in' && (
                  <button
                    type="button"
                    onClick={() => onCompleteQuest(q.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/70 bg-emerald-900/75 px-4 py-2 text-xs font-extrabold text-emerald-50 shadow transition hover:bg-emerald-800/85"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                    <span>ส่งเควสและรับรางวัล</span>
                  </button>
                )}
              </>
            )}

            <button
              type="button"
              onClick={() => onNavigateToTarget(q)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/50 bg-sky-950/60 px-3.5 py-2 text-xs font-bold text-sky-100 transition hover:border-sky-300 hover:bg-sky-900/70"
            >
              <Navigation className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
              <span>วิ่งไปหาเป้าหมาย</span>
            </button>

            {isCrossMap && (
              <button
                type="button"
                onClick={onOpenWarpScroll}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/35 bg-stone-900/85 px-3 py-2 text-[11px] font-bold text-amber-200 transition hover:border-amber-300"
              >
                <Compass className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                <span>ใช้คำภีวาป (1 ใบ · มี {warpScrolls})</span>
              </button>
            )}
          </div>
        </div>
      );
    };

    const nextLockedHint = useMemo(() => {
      if (activeQuest || availableQuests.length > 0 || turnInQuests.length > 0) return null;
      const lastCompleted = questState.completedQuestIds[questState.completedQuestIds.length - 1];
      const next = getStoryQuestById(lastCompleted);
      return next ? `สำเร็จแล้ว ${questState.completedQuestIds.length} เควสหลัก` : null;
    }, [activeQuest, availableQuests.length, turnInQuests.length, questState.completedQuestIds]);

    return (
      <div
        className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-label={`บทสนทนากับ${npcName}`}
        onPointerDown={(e) => {
          e.stopPropagation();
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="w-[min(96vw,540px)]" onPointerDown={(e) => e.stopPropagation()}>
          <OrnateModalFrame
            title={`${npcName} · ${npcRole}`}
            onClose={onClose}
            bodyClassName="px-4 py-3.5 max-h-[84dvh] overflow-y-auto space-y-3.5"
          >
            {/* MAIN SIMPLE NPC MENU: Explanation + Stacked Action Buttons */}
            {view === 'menu' && (
              <div className="space-y-4">
                <div className="rounded-xl border border-amber-500/35 bg-gradient-to-b from-stone-900/95 to-stone-950/95 p-4 space-y-3 shadow-inner">
                  <div className="flex items-start gap-3">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-amber-400/45 bg-stone-950/90 shadow-md">
                      {renderNpcIcon(npcId)}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="text-sm font-extrabold text-amber-100">{npcName}</div>
                      <p className="text-xs leading-relaxed text-stone-200">{npcInfo.summary}</p>
                    </div>
                  </div>
                  <div className="border-t border-amber-500/20 pt-2.5 space-y-1.5">
                    <div className="text-[11px] font-bold text-amber-300/90">สิ่งที่ช่วยได้:</div>
                    <ul className="space-y-1 text-[11.5px] leading-snug text-stone-300">
                      {npcInfo.bullets.map((line, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400/80" />
                          <span>{line}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  {hasQuestBadge && (
                    <div
                      className={`rounded-lg border px-3 py-1.5 text-[11.5px] font-extrabold ${
                        hasQuestTurnIn
                          ? 'animate-pulse border-emerald-400/70 bg-emerald-950/55 text-emerald-200'
                          : 'animate-pulse border-amber-300/75 bg-amber-950/55 text-amber-100'
                      }`}
                    >
                      {hasQuestTurnIn
                        ? 'มีเควสที่พร้อมพูดคุยส่งหรือจบเควสที่นี่'
                        : 'มีเควสใหม่ให้พูดคุยรับได้ที่นี่'}
                    </div>
                  )}
                </div>

                {/* Stacked Vertical Menu Buttons */}
                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => setView('quest')}
                    className={`flex w-full items-center justify-between rounded-xl border px-4 py-3 text-left text-sm font-extrabold transition hover:brightness-110 ${
                      hasQuestTurnIn
                        ? 'border-emerald-300/80 bg-emerald-900/70 text-emerald-50 shadow-[0_0_16px_rgba(52,211,153,0.22)]'
                        : hasQuestAvailable
                          ? 'border-amber-300/85 bg-amber-900/70 text-amber-50 shadow-[0_0_16px_rgba(251,191,36,0.22)]'
                          : 'border-amber-500/45 bg-stone-900/90 text-amber-100 hover:border-amber-300'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <ScrollText className="h-4 w-4 text-amber-300" aria-hidden="true" />
                      <span>คุยเควส</span>
                    </span>
                    <span className="text-[11px] font-bold text-amber-200/90">
                      {hasQuestTurnIn
                        ? 'พร้อมส่ง / จบเควส'
                        : hasQuestAvailable
                          ? 'มีเควสใหม่'
                          : activeQuest
                            ? 'ดูความคืบหน้า'
                            : 'เปิดดู'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenOriginalFunction();
                    }}
                    className="knight-ornate-btn flex w-full items-center justify-between rounded-xl px-4 py-3 text-left text-sm font-extrabold text-amber-50 transition hover:brightness-110"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Wrench className="h-4 w-4 text-amber-300" aria-hidden="true" />
                      <span>{originalFunctionLabel}</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setView('story')}
                    className="flex w-full items-center justify-between rounded-xl border border-stone-700/80 bg-stone-900/85 px-4 py-2.5 text-left text-xs font-bold text-stone-200 transition hover:border-amber-400/50 hover:text-amber-100"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <BookOpen className="h-4 w-4 text-amber-300/80" aria-hidden="true" />
                      <span>คุยเนื้อเรื่องและประวัติ</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={onClose}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-stone-700/75 bg-stone-950/90 px-4 py-2.5 text-xs font-bold text-stone-300 transition hover:border-stone-500 hover:text-stone-100"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                    <span>ปิดหน้านี้</span>
                  </button>
                </div>
              </div>
            )}

            {/* QUEST SUB-VIEW */}
            {view === 'quest' && (
              <div className="space-y-3 text-xs text-amber-100">
                <div className="flex items-center justify-between gap-2 border-b border-amber-500/20 pb-2">
                  <button
                    type="button"
                    onClick={() => setView('menu')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-stone-700/80 bg-stone-900/90 px-3 py-1.5 text-[11px] font-bold text-amber-100 transition hover:border-amber-400/60"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>ย้อนกลับ</span>
                  </button>
                  <span className="text-[11px] font-extrabold text-amber-300">รายการเควสของ {npcName}</span>
                </div>

                {justFinishedNotice && (
                  <div className="animate-pulse rounded-xl border border-amber-300/90 bg-amber-950/50 px-3.5 py-2.5 text-center text-[11.5px] font-extrabold text-amber-100 shadow-[0_0_20px_rgba(251,191,36,0.3)]">
                    <Sparkles className="mr-1.5 inline h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                    แจ้งเตือน: เดินไปพูดคุยเควสถัดไปกับ “{getStoryNpcLabel(justFinishedNotice.nextNpcId)}”
                  </div>
                )}
                {turnInQuests.map((q) => renderQuestCard(q, 'turn_in'))}
                {availableQuests.map((q) => renderQuestCard(q, 'available'))}
                {activeQuest && turnInQuests.length === 0 && (
                  renderQuestCard(activeQuest, isReadyToTurnIn ? 'turn_in' : 'active')
                )}

                {turnInQuests.length === 0 && availableQuests.length === 0 && !activeQuest && (
                  <div className="rounded-xl border border-stone-700/70 bg-stone-950/80 p-4 text-center space-y-1.5">
                    <div className="text-xs font-bold text-amber-200">
                      ยังไม่มีเควสใหม่ที่ {npcName} ในตอนนี้
                    </div>
                    <div className="text-[11px] text-stone-400">
                      {nextLockedHint ?? 'ลองตรวจดูที่ NPC ท่านอื่นในหมู่บ้านสเตมิน่า หรือเก็บเลเวลเพิ่มเพื่อปลดล็อกบทถัดไป'}
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={onClose}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-stone-700/75 bg-stone-950/90 px-4 py-2 text-xs font-bold text-stone-300 transition hover:border-stone-500 hover:text-stone-100"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>ปิดหน้านี้</span>
                </button>
              </div>
            )}

            {/* STORY SUB-VIEW */}
            {view === 'story' && (
              <div className="space-y-3 text-xs text-amber-100">
                <div className="flex items-center justify-between gap-2 border-b border-amber-500/20 pb-2">
                  <button
                    type="button"
                    onClick={() => setView('menu')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-stone-700/80 bg-stone-900/90 px-3 py-1.5 text-[11px] font-bold text-amber-100 transition hover:border-amber-400/60"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>ย้อนกลับ</span>
                  </button>
                  <span className="text-[11px] font-extrabold text-amber-300">เรื่องเล่าจาก {npcName}</span>
                </div>

                <div className="rounded-xl border border-amber-500/30 bg-stone-950/90 p-4 leading-relaxed text-stone-200">
                  <div className="mb-1.5 text-[11px] font-extrabold text-amber-300">
                    {npcName} กล่าวว่า:
                  </div>
                  “{npcLoreLine}”
                </div>

                {relatedCutscene && (
                  <button
                    type="button"
                    onClick={() => onOpenCutsceneReplay(relatedCutscene.id)}
                    className="flex w-full items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-950/35 px-4 py-3 text-left transition hover:border-amber-300"
                  >
                    <div>
                      <div className="text-[10.5px] font-bold text-amber-300">
                        คัตซีนเนื้อเรื่องที่เกี่ยวข้อง · ฉาก {relatedCutscene.sceneNumber}
                      </div>
                      <div className="text-xs font-extrabold text-amber-50">
                        {relatedCutscene.title}
                      </div>
                    </div>
                    <Sparkles className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                  </button>
                )}

                <div className="text-[11px] text-stone-400">
                  พื้นที่ปลอดภัย: {currentMapId === VILLAGE_MAP_ID ? 'หมู่บ้านสเตมิน่า' : 'ออกมานอกหมู่บ้านแล้ว'} · ใช้คำภีวาป 1 ใบต่อครั้งเพื่อวาร์ปไปยังหมู่บ้านหรือเขตเหมืองแร่คริสตัล
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-stone-700/75 bg-stone-950/90 px-4 py-2 text-xs font-bold text-stone-300 transition hover:border-stone-500 hover:text-stone-100"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>ปิดหน้านี้</span>
                </button>
              </div>
            )}
          </OrnateModalFrame>
        </div>
      </div>
    );
  },
);
