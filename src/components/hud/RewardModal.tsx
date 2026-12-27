import React, { useEffect, useState } from 'react';
import { CheckCircle2, Clock, Coins, Gift, Loader2, Lock, Sparkles } from 'lucide-react';
import type { PendingRewardRecord } from '../../firebase/redeemService';
import type { InventoryState } from '../../game/inventory';
import { SET_PIECE_NAMES_TH, makeGearPieceItemId } from '../../game/inventory';
import type { CharacterClass } from '../../game/mapData';
import {
  formatRemainingDurationTh,
  getClassPrimaryWeaponSlot,
  isGearItemExpired,
  LEVEL_MILESTONE_REWARDS,
  STARTER_TIMED_WEAPON_REWARD_ID,
} from '../../game/progression';
import { BagItemIcon } from './BagItemIcon';
import { OrnateModalFrame } from './OrnateModalFrame';

export const REWARD_POSTER_URL =
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEhKYONbRTdh_j0oun3QZVt18gM7B7IZLpfoBvqfM61ICRwGQ5ATrsI-hYToeXN9Dfr1298QKa-kvtjuJ5hUrjyPe_M-0LHI0u8_X5SVdZjkR_DJtwYcrbweKttMpyBl79cWOl4FKW9lmAu9fg3qFkHcVBkFJNFpCagLOU6FS_DBib8kA1h0TT1FlivfE91N/s2304/4101.jpg';

const REWARD_MILESTONE_TEXT_TH: Record<number, string> = {
  10: 'เลเวล 10 = ได้รับหินสกัดธรรมดา 20 ชิ้น',
  20: 'เลเวล 20 = ได้รับหินสกัดธรรมดา 20 ชิ้น + ใบแปลงร่าง 3 ใบ',
  30: 'เลเวล 30 = ได้รับหินสกัดธรรมดา 10 ชิ้น หินสกัดระดับสูง 5 ชิ้น',
  40: 'เลเวล 40 = ได้รับหินสกัดระดับสูง 3 ชิ้น หินซุปเปอร์ 1 ชิ้น',
  50: 'เลเวล 50 = ได้รับหินสกัดระดับสูง 5 ชิ้น หินซุปเปอร์ 3 ชิ้น',
};

export interface RewardModalProps {
  characterClass: CharacterClass;
  playerLevel: number;
  inventory: InventoryState;
  claimedLevelRewards: number[];
  pendingRewards?: PendingRewardRecord[];
  claimingRewardId?: string | null;
  onClaimReward?: (reward: PendingRewardRecord) => Promise<{ ok: boolean; message: string }>;
  onClose: () => void;
  onOpenBag: () => void;
}

export const RewardModal: React.FC<RewardModalProps> = React.memo(
  ({
    characterClass,
    playerLevel,
    inventory,
    claimedLevelRewards,
    pendingRewards = [],
    claimingRewardId = null,
    onClaimReward,
    onClose,
    onOpenBag,
  }) => {
    const [posterFailed, setPosterFailed] = useState(false);
    const [claimToast, setClaimToast] = useState<{ ok: boolean; text: string } | null>(null);

    useEffect(() => {
      const handleKey = (e: KeyboardEvent) => {
        if (e.code === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          onClose();
        }
      };
      window.addEventListener('keydown', handleKey, true);
      return () => window.removeEventListener('keydown', handleKey, true);
    }, [onClose]);

    const primaryWeapon = getClassPrimaryWeaponSlot(characterClass);
    const weaponItemId = makeGearPieceItemId('lv1', primaryWeapon);
    const weaponName = SET_PIECE_NAMES_TH.lv1[primaryWeapon];
    const now = Date.now();
    const activeTimedWeapon = (inventory.gearItems ?? []).find(
      (g) =>
        g.tier === 'lv1' &&
        g.piece === primaryWeapon &&
        g.upgradeLevel >= 15 &&
        typeof g.expiresAt === 'number' &&
        g.expiresAt > 0 &&
        !isGearItemExpired(g, now),
    );
    const hasClaimedStarterGift = claimedLevelRewards.includes(STARTER_TIMED_WEAPON_REWARD_ID);

    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="reward-modal-title"
        className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-2 backdrop-blur-[2px] sm:p-4"
        onPointerDown={(e) => {
          e.stopPropagation();
          if (e.target === e.currentTarget) onClose();
        }}
        onWheel={(e) => e.stopPropagation()}
      >
        <div
          className="relative flex w-full max-w-[660px] flex-col"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <OrnateModalFrame
            title="รางวัล (Reward)"
            headingId="reward-modal-title"
            onClose={onClose}
            bodyClassName="space-y-3"
          >
            {/* Item Code Reward Mailbox (Claimable in-game) */}
            {pendingRewards.length > 0 && (
              <div className="space-y-2 rounded-xl border border-emerald-400/50 bg-gradient-to-b from-emerald-950/60 via-stone-950/90 to-stone-950/95 p-3 shadow-inner">
                <div className="flex items-center justify-between gap-2 border-b border-emerald-400/25 pb-2">
                  <div className="flex items-center gap-1.5 text-xs font-black text-emerald-200">
                    <Gift className="h-4 w-4 shrink-0 text-emerald-300" aria-hidden="true" />
                    <span>กล่องของขวัญจากไอเทมโค้ด (กดรับเข้าตัวละคร)</span>
                  </div>
                  <span className="rounded border border-emerald-400/40 bg-stone-900 px-2 py-0.5 text-[10px] font-extrabold tabular-nums text-emerald-200">
                    รอรับ {pendingRewards.filter((r) => !r.claimed).length} รายการ
                  </span>
                </div>

                {claimToast && (
                  <div
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold ${
                      claimToast.ok
                        ? 'border-emerald-400/50 bg-emerald-950/70 text-emerald-200'
                        : 'border-rose-400/50 bg-rose-950/70 text-rose-200'
                    }`}
                  >
                    {claimToast.text}
                  </div>
                )}

                <div className="space-y-1.5">
                  {pendingRewards.map((reward) => {
                    const isClaiming = claimingRewardId === reward.rewardId;
                    const isCurrency = reward.gold > 0 || reward.cash > 0;
                    return (
                      <div
                        key={reward.rewardId}
                        className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 ${
                          reward.claimed
                            ? 'border-stone-600/40 bg-stone-900/60 text-stone-300'
                            : 'border-amber-400/55 bg-amber-950/35 text-amber-100'
                        }`}
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-2.5">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-amber-300/60 bg-stone-900/90">
                            {isCurrency ? (
                              <Coins className="h-5 w-5 text-amber-300" aria-hidden="true" />
                            ) : (
                              <Gift className="h-5 w-5 text-emerald-300" aria-hidden="true" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="truncate text-xs font-black text-amber-200">
                              {reward.titleTh}
                            </div>
                            <p className="mt-0.5 text-[11px] font-semibold leading-snug text-amber-100/85">
                              {reward.rewardSummaryTh}
                            </p>
                          </div>
                        </div>

                        {reward.claimed ? (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-950/60 px-2.5 py-1 text-[10.5px] font-extrabold text-emerald-300">
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>รับรางวัลแล้ว</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={isClaiming || !onClaimReward}
                            onClick={async () => {
                              if (!onClaimReward) return;
                              setClaimToast(null);
                              const res = await onClaimReward(reward);
                              setClaimToast({ ok: res.ok, text: res.message });
                            }}
                            className="knight-ornate-btn knight-ornate-btn-active inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-[11px] font-extrabold text-amber-50 hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {isClaiming ? (
                              <>
                                <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-300" aria-hidden="true" />
                                <span>กำลังรับ...</span>
                              </>
                            ) : (
                              <>
                                <Gift className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                                <span>รับรางวัล</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Poster Artwork from 4101.jpg */}
            {!posterFailed && (
              <div className="overflow-hidden rounded-xl border border-amber-400/50 bg-stone-950/90 shadow-[0_8px_24px_rgba(0,0,0,0.75)]">
                <img
                  src={REWARD_POSTER_URL}
                  alt="รางวัลระดับเลเวล Aether Knight"
                  referrerPolicy="no-referrer"
                  draggable={false}
                  onError={() => setPosterFailed(true)}
                  className="mx-auto block max-h-[340px] w-full select-none object-contain"
                />
              </div>
            )}

            {/* Starter Class Weapon Lv.1 +15 (1 Day) Gift Box */}
            <div className="rounded-xl border border-amber-400/50 bg-gradient-to-r from-amber-950/75 via-stone-950/90 to-amber-950/75 p-3 shadow-inner">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="relative h-12 w-12 shrink-0 rounded-lg border border-amber-300/75 bg-stone-900 p-1 shadow">
                    <BagItemIcon itemId={weaponItemId} equippedSet="lv1" characterClass={characterClass} />
                    <span className="absolute right-0 top-0 rounded-bl bg-amber-400 px-1 text-[9px] font-black text-stone-950">
                      +15
                    </span>
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-black text-amber-200">
                      <Gift className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
                      <span className="truncate">ของขวัญอาวุธ Lv.1 ประจำอาชีพ +15 (อายุ 1 วัน)</span>
                    </div>
                    <p className="mt-0.5 text-[11px] font-semibold text-amber-100/85">
                      {weaponName} +15 ·{' '}
                      {activeTimedWeapon?.expiresAt
                        ? `อยู่ในกระเป๋า (${formatRemainingDurationTh(activeTimedWeapon.expiresAt, now)})`
                        : hasClaimedStarterGift
                          ? 'ครบกำหนด 1 วันแล้ว (ไอเทมหมดอายุ)'
                          : 'ส่งเข้ากระเป๋าอัตโนมัติ 1 ชิ้น เมื่อครบ 1 วันไอเทมจะหายไป'}
                    </p>
                  </div>
                </div>

                {activeTimedWeapon ? (
                  <button
                    type="button"
                    onClick={onOpenBag}
                    className="knight-ornate-btn knight-ornate-btn-active inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-extrabold text-amber-50 hover:brightness-110"
                  >
                    <Clock className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                    <span>เปิดกระเป๋า</span>
                  </button>
                ) : (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-stone-500/50 bg-stone-900/90 px-2.5 py-1 text-[10.5px] font-bold text-stone-300">
                    <Clock className="h-3 w-3 text-stone-400" aria-hidden="true" />
                    <span>{hasClaimedStarterGift ? 'หมดอายุแล้ว' : 'รับสิทธิ์แล้ว'}</span>
                  </span>
                )}
              </div>
            </div>

            {/* Level Milestone Rewards Table (matching 4101.jpg) */}
            <div className="space-y-2 rounded-xl border border-amber-500/35 bg-stone-950/80 p-3">
              <div className="flex items-center justify-between gap-2 border-b border-amber-500/25 pb-2">
                <div className="flex items-center gap-1.5 text-xs font-black text-amber-200">
                  <Sparkles className="h-4 w-4 text-amber-300" aria-hidden="true" />
                  <span>รางวัลปลดล็อกตามระดับเลเวล (รับเข้ากระเป๋าอัตโนมัติ)</span>
                </div>
                <span className="rounded border border-amber-400/40 bg-stone-900 px-2 py-0.5 text-[10.5px] font-extrabold tabular-nums text-amber-200">
                  Lv.{playerLevel} / 50
                </span>
              </div>

              <div className="space-y-1.5">
                {LEVEL_MILESTONE_REWARDS.map((milestone) => {
                  const unlocked =
                    playerLevel >= milestone.level || claimedLevelRewards.includes(milestone.level);
                  const lineText =
                    REWARD_MILESTONE_TEXT_TH[milestone.level] ??
                    `เลเวล ${milestone.level} = ได้รับ ${milestone.summaryTh}`;

                  return (
                    <div
                      key={milestone.level}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 transition-colors ${
                        unlocked
                          ? 'border-emerald-400/45 bg-emerald-950/35 text-emerald-100'
                          : 'border-amber-500/25 bg-stone-900/75 text-amber-100/90'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className={`inline-flex shrink-0 items-center justify-center rounded-md border px-2 py-0.5 text-[10.5px] font-black tabular-nums ${
                            unlocked
                              ? 'border-emerald-300/60 bg-emerald-900/80 text-emerald-200'
                              : 'border-amber-400/40 bg-stone-950 text-amber-300'
                          }`}
                        >
                          Lv.{milestone.level}
                        </span>
                        <span className="text-[11.5px] font-bold leading-snug sm:text-xs">{lineText}</span>
                      </div>

                      <span
                        className={`inline-flex shrink-0 items-center gap-1 rounded px-2 py-0.5 text-[10px] font-extrabold ${
                          unlocked
                            ? 'bg-emerald-900/80 text-emerald-200'
                            : 'bg-stone-800/90 text-amber-200/75'
                        }`}
                      >
                        {unlocked ? (
                          <>
                            <CheckCircle2 className="h-3 w-3 text-emerald-300" aria-hidden="true" />
                            <span>ได้รับแล้ว</span>
                          </>
                        ) : (
                          <>
                            <Lock className="h-3 w-3 text-amber-300/70" aria-hidden="true" />
                            <span>รอ Lv.{milestone.level}</span>
                          </>
                        )}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </OrnateModalFrame>
        </div>
      </div>
    );
  },
);
