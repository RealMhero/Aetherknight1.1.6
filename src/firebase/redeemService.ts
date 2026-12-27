import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db } from './client';
import type { CharacterClass, CharacterSlotId } from '../game/mapData';
import type { GearPieceInstance, GearPieceSlot } from '../game/progression';

export type RedeemCodeId = 'ATKTEST01' | 'ATKTEST02';

export const REDEEM_CODE_MAX_USES = 300;
export const REDEEM_CODE_3DAYS_MS = 3 * 24 * 60 * 60 * 1000;

export interface RedeemCodeMeta {
  codeId: RedeemCodeId;
  titleTh: string;
  rewardSummaryTh: string;
  maxUses: number;
  gold: number;
  cash: number;
  gearTier: '' | 'lv10';
  gearUpgradeLevel: number;
  gearDurationDays: number;
}

export const REDEEM_CODE_CATALOG: Record<RedeemCodeId, RedeemCodeMeta> = {
  ATKTEST01: {
    codeId: 'ATKTEST01',
    titleTh: 'ของขวัญต้อนรับนักผจญภัย',
    rewardSummaryTh: 'เงิน 100,000 ทอง และ 5,000 Cash',
    maxUses: REDEEM_CODE_MAX_USES,
    gold: 100_000,
    cash: 5_000,
    gearTier: '',
    gearUpgradeLevel: 0,
    gearDurationDays: 0,
  },
  ATKTEST02: {
    codeId: 'ATKTEST02',
    titleTh: 'กล่องยุทโธปกรณ์ทดลอง +15',
    rewardSummaryTh: 'อาวุธ + ชุดเกราะ 4 ชิ้น + ประดับ 2 ชิ้น ของอาชีพตัวเอง Lv.10+15 (3 วัน แลกเปลี่ยนไม่ได้)',
    maxUses: REDEEM_CODE_MAX_USES,
    gold: 0,
    cash: 0,
    gearTier: 'lv10',
    gearUpgradeLevel: 15,
    gearDurationDays: 3,
  },
};

export interface PendingRewardRecord {
  rewardId: string;
  userId: string;
  codeId: RedeemCodeId;
  targetSlotId: CharacterSlotId;
  titleTh: string;
  rewardSummaryTh: string;
  gold: number;
  cash: number;
  gearTier: '' | 'lv10';
  gearUpgradeLevel: number;
  gearDurationDays: number;
  claimed: boolean;
  claimedSlotId?: CharacterSlotId;
  createdAtMs?: number;
  claimedAtMs?: number;
}

export interface RedeemCodeResult {
  ok: boolean;
  codeId: string;
  slotId?: CharacterSlotId;
  message: string;
  rewardSummaryTh?: string;
  remainingUses?: number;
  maxUses?: number;
  pendingReward?: PendingRewardRecord;
}

function getWeaponPieceForClass(characterClass: CharacterClass): GearPieceSlot {
  if (characterClass === 'elf') return 'bow';
  if (characterClass === 'mage') return 'orb';
  if (characterClass === 'assassin') return 'dagger';
  return 'sword';
}

export function buildAtkTest02GearSet(
  characterClass: CharacterClass,
  nowMs: number,
): GearPieceInstance[] {
  const weaponPiece = getWeaponPieceForClass(characterClass);
  const pieces: GearPieceSlot[] = [weaponPiece, 'helm', 'armor', 'arms', 'boots', 'ring', 'neck'];
  const expiresAt = nowMs + REDEEM_CODE_3DAYS_MS;
  return pieces.map((piece) => ({
    id: `reward_3d_lv10_${piece}_15_${Math.random().toString(36).slice(2, 7)}`,
    tier: 'lv10',
    piece,
    upgradeLevel: 15,
    count: 1,
    expiresAt,
  }));
}

export function normalizeRedeemCodeInput(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

function timestampToMs(val: unknown): number | undefined {
  if (!val || typeof val !== 'object') return undefined;
  const maybe = val as { toMillis?: () => number; seconds?: number };
  if (typeof maybe.toMillis === 'function') return maybe.toMillis();
  if (typeof maybe.seconds === 'number') return maybe.seconds * 1000;
  return undefined;
}

function normalizeSlotId(raw: unknown): CharacterSlotId {
  if (raw === 'slot_2' || raw === 'slot_3' || raw === 'slot_4') return raw;
  return 'slot_1';
}

export async function fetchRedeemCodeStatus(
  codeRaw: string,
  userId?: string | null,
): Promise<{ exists: boolean; redeemedCount: number; maxUses: number; alreadyUsedByUser: boolean }> {
  const codeId = normalizeRedeemCodeInput(codeRaw);
  if (codeId !== 'ATKTEST01' && codeId !== 'ATKTEST02') {
    return { exists: false, redeemedCount: 0, maxUses: REDEEM_CODE_MAX_USES, alreadyUsedByUser: false };
  }
  const codeSnap = await getDoc(doc(db, 'redeemCodes', codeId));
  const data = codeSnap.exists() ? (codeSnap.data() as Record<string, unknown>) : null;
  const redeemedCount =
    data && typeof data.redeemedCount === 'number' && Number.isFinite(data.redeemedCount)
      ? Math.max(0, Math.floor(data.redeemedCount))
      : 0;
  const maxUses =
    data && typeof data.maxUses === 'number' && Number.isFinite(data.maxUses)
      ? Math.max(1, Math.min(REDEEM_CODE_MAX_USES, Math.floor(data.maxUses)))
      : REDEEM_CODE_MAX_USES;
  let alreadyUsedByUser = false;
  if (userId) {
    const userRedeemSnap = await getDoc(doc(db, 'redeemCodes', codeId, 'redemptions', userId));
    alreadyUsedByUser = userRedeemSnap.exists();
  }
  return {
    exists: codeSnap.exists(),
    redeemedCount,
    maxUses,
    alreadyUsedByUser,
  };
}

export async function fetchPendingRewards(userId: string): Promise<PendingRewardRecord[]> {
  if (!userId) return [];
  const q = query(collection(db, 'users', userId, 'rewards'), limit(20));
  const snap = await getDocs(q);
  const rows: PendingRewardRecord[] = [];
  snap.forEach((docSnap) => {
    const d = docSnap.data() as Record<string, unknown>;
    const codeId = d.codeId;
    if (codeId !== 'ATKTEST01' && codeId !== 'ATKTEST02') return;
    rows.push({
      rewardId: typeof d.rewardId === 'string' ? d.rewardId : docSnap.id,
      userId: typeof d.userId === 'string' ? d.userId : userId,
      codeId,
      targetSlotId: normalizeSlotId(d.targetSlotId),
      titleTh: typeof d.titleTh === 'string' ? d.titleTh : REDEEM_CODE_CATALOG[codeId].titleTh,
      rewardSummaryTh:
        typeof d.rewardSummaryTh === 'string'
          ? d.rewardSummaryTh
          : REDEEM_CODE_CATALOG[codeId].rewardSummaryTh,
      gold: typeof d.gold === 'number' && Number.isFinite(d.gold) ? Math.max(0, Math.floor(d.gold)) : 0,
      cash: typeof d.cash === 'number' && Number.isFinite(d.cash) ? Math.max(0, Math.floor(d.cash)) : 0,
      gearTier: d.gearTier === 'lv10' ? 'lv10' : '',
      gearUpgradeLevel:
        typeof d.gearUpgradeLevel === 'number' && Number.isFinite(d.gearUpgradeLevel)
          ? Math.max(0, Math.floor(d.gearUpgradeLevel))
          : 0,
      gearDurationDays:
        typeof d.gearDurationDays === 'number' && Number.isFinite(d.gearDurationDays)
          ? Math.max(0, Math.floor(d.gearDurationDays))
          : 0,
      claimed: d.claimed === true,
      ...(d.claimedSlotId ? { claimedSlotId: normalizeSlotId(d.claimedSlotId) } : {}),
      createdAtMs: timestampToMs(d.createdAt),
      claimedAtMs: timestampToMs(d.claimedAt),
    });
  });
  rows.sort((a, b) => {
    if (a.claimed !== b.claimed) return a.claimed ? 1 : -1;
    return (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0);
  });
  return rows;
}

export async function claimPendingRewardDoc(params: {
  user: User;
  rewardId: string;
  slotId: CharacterSlotId;
}): Promise<{ ok: boolean; message: string }> {
  const { user, rewardId, slotId } = params;
  const rewardRef = doc(db, 'users', user.uid, 'rewards', rewardId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(rewardRef);
      if (!snap.exists()) {
        throw new Error('ไม่พบของรางวัลรายการนี้ในระบบ');
      }
      const data = snap.data() as Record<string, unknown>;
      if (data.claimed === true) {
        throw new Error('ของรางวัลรายการนี้ถูกกดรับไปแล้ว');
      }
      tx.update(rewardRef, {
        claimed: true,
        claimedSlotId: slotId,
        claimedAt: serverTimestamp(),
      });
    });
    return { ok: true, message: 'ยืนยันการรับของรางวัลสำเร็จ' };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : '';
    if (rawMsg.includes('permission') || rawMsg.includes('PERMISSION_DENIED')) {
      return { ok: false, message: 'ไม่สามารถรับของรางวัลได้ (อาจกดรับไปแล้ว)' };
    }
    return { ok: false, message: rawMsg || 'เกิดข้อผิดพลาดในการรับของรางวัล กรุณาลองใหม่' };
  }
}

export async function redeemItemCode(params: {
  user: User;
  slotId: CharacterSlotId;
  codeRaw: string;
}): Promise<RedeemCodeResult> {
  const { user, slotId, codeRaw } = params;
  const codeId = normalizeRedeemCodeInput(codeRaw);

  if (codeId !== 'ATKTEST01' && codeId !== 'ATKTEST02') {
    return {
      ok: false,
      codeId,
      message: 'ไม่พบไอเทมโค้ดนี้ กรุณาตรวจสอบตัวสะกดอีกครั้ง',
    };
  }

  const meta = REDEEM_CODE_CATALOG[codeId];
  const codeRef = doc(db, 'redeemCodes', codeId);
  const redemptionRef = doc(db, 'redeemCodes', codeId, 'redemptions', user.uid);
  const rewardRef = doc(db, 'users', user.uid, 'rewards', codeId);
  const charRef = doc(db, 'users', user.uid, 'characters', slotId);

  try {
    const result = await runTransaction(db, async (tx) => {
      const [codeSnap, redemptionSnap, rewardSnap, charSnap] = await Promise.all([
        tx.get(codeRef),
        tx.get(redemptionRef),
        tx.get(rewardRef),
        tx.get(charRef),
      ]);

      if (!charSnap.exists()) {
        throw new Error('ไม่พบตัวละครในช่องที่เลือก กรุณาสร้างตัวละครก่อนกรอกโค้ด');
      }
      if (redemptionSnap.exists() || rewardSnap.exists()) {
        throw new Error('ไอดีของคุณใช้โค้ดนี้ไปแล้ว (จำกัด 1 ไอดี / 1 ครั้ง ต่อโค้ด)');
      }

      const codeData = codeSnap.exists() ? (codeSnap.data() as Record<string, unknown>) : null;
      const curCount =
        codeData && typeof codeData.redeemedCount === 'number' && Number.isFinite(codeData.redeemedCount)
          ? Math.max(0, Math.floor(codeData.redeemedCount))
          : 0;
      const maxUses =
        codeData && typeof codeData.maxUses === 'number' && Number.isFinite(codeData.maxUses) && codeData.maxUses >= 1
          ? Math.floor(codeData.maxUses)
          : REDEEM_CODE_MAX_USES;
      const isActive = codeData ? codeData.active !== false : true;

      if (!isActive) {
        throw new Error('ไอเทมโค้ดนี้ปิดการใช้งานแล้ว');
      }
      if (curCount >= maxUses) {
        throw new Error(`ไอเทมโค้ดนี้ถูกใช้งานครบจำนวน ${maxUses} ไอดีแล้ว`);
      }

      const charData = charSnap.data() as Record<string, unknown>;
      const characterName =
        typeof charData.displayName === 'string' && charData.displayName.trim().length > 0
          ? charData.displayName.trim().slice(0, 48)
          : 'Hero';

      if (!codeSnap.exists()) {
        tx.set(codeRef, {
          codeId,
          redeemedCount: 1,
          maxUses: REDEEM_CODE_MAX_USES,
          active: true,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.update(codeRef, {
          redeemedCount: curCount + 1,
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(redemptionRef, {
        userId: user.uid,
        codeId,
        slotId,
        characterName,
        redeemedAt: serverTimestamp(),
      });

      tx.set(rewardRef, {
        rewardId: codeId,
        userId: user.uid,
        codeId,
        targetSlotId: slotId,
        titleTh: meta.titleTh,
        rewardSummaryTh: meta.rewardSummaryTh,
        gold: meta.gold,
        cash: meta.cash,
        gearTier: meta.gearTier,
        gearUpgradeLevel: meta.gearUpgradeLevel,
        gearDurationDays: meta.gearDurationDays,
        claimed: false,
        createdAt: serverTimestamp(),
      });

      const pendingReward: PendingRewardRecord = {
        rewardId: codeId,
        userId: user.uid,
        codeId,
        targetSlotId: slotId,
        titleTh: meta.titleTh,
        rewardSummaryTh: meta.rewardSummaryTh,
        gold: meta.gold,
        cash: meta.cash,
        gearTier: meta.gearTier,
        gearUpgradeLevel: meta.gearUpgradeLevel,
        gearDurationDays: meta.gearDurationDays,
        claimed: false,
        createdAtMs: Date.now(),
      };

      return {
        remainingUses: Math.max(0, maxUses - (curCount + 1)),
        maxUses,
        characterName,
        pendingReward,
      };
    });

    return {
      ok: true,
      codeId,
      slotId,
      rewardSummaryTh: meta.rewardSummaryTh,
      remainingUses: result.remainingUses,
      maxUses: result.maxUses,
      pendingReward: result.pendingReward,
      message: `ส่งของรางวัลเข้าสู่เมนู รางวัล (Reward) ในเกมเรียบร้อยแล้ว! (${meta.rewardSummaryTh}) กรุณาเข้าเกมและกดรับรางวัล`,
    };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : '';
    if (rawMsg.includes('permission') || rawMsg.includes('PERMISSION_DENIED')) {
      return {
        ok: false,
        codeId,
        message: 'ไม่สามารถรับโค้ดได้ (อาจใช้โค้ดนี้ไปแล้ว หรือสิทธิ์ใช้งานครบ 300 ไอดีแล้ว)',
      };
    }
    return {
      ok: false,
      codeId,
      message: rawMsg || 'เกิดข้อผิดพลาดในการแลกไอเทมโค้ด กรุณาลองใหม่อีกครั้ง',
    };
  }
}
