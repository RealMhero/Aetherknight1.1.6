import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db } from './client';
import { buildGameServerUrl } from '../config/gameServerConfig';
import {
  createIdempotencyKey,
  isXverActionLocked,
  setXverSyncOffline,
  setXverSyncOnline,
  XVER_DISCONNECTED_MESSAGE,
} from './xverCharacterApi';
import type { CharacterClass, CharacterSlotId } from '../game/mapData';
import type { GearPieceInstance, GearPieceSlot } from '../game/progression';
import {
  CASH_POTION_IDS,
  type CashPotionId,
  UTILITY_SCROLL_IDS,
  type UtilityScrollId,
} from '../game/inventory';

export type RedeemCodeId = 'ATK2027' | 'GB2026' | 'ATKLOVE2027' | 'CASHFREETEST';

export function isValidRedeemCodeId(value: unknown): value is RedeemCodeId {
  return (
    value === 'ATK2027' ||
    value === 'GB2026' ||
    value === 'ATKLOVE2027' ||
    value === 'CASHFREETEST'
  );
}

export const REDEEM_CODE_MAX_USES = 1_000_000;
export const REDEEM_CODE_3DAYS_MS = 3 * 24 * 60 * 60 * 1000;
export const REDEEM_CODE_EXPIRES_LABEL_TH = '14.01.2027';
export const REDEEM_CODE_EXPIRES_AT_MS = new Date('2027-01-14T23:59:59+07:00').getTime();

export function isRedeemCodeExpired(nowMs: number = Date.now()): boolean {
  return nowMs > REDEEM_CODE_EXPIRES_AT_MS;
}

export interface RedeemCodeMeta {
  codeId: RedeemCodeId;
  titleTh: string;
  rewardSummaryTh: string;
  maxUses: number;
  gold: number;
  cash: number;
  cashPotions?: Partial<Record<CashPotionId, number>>;
  utilityScrolls?: Partial<Record<UtilityScrollId, number>>;
  gearTier: '' | 'lv10';
  gearUpgradeLevel: number;
  gearDurationDays: number;
}

export const REDEEM_CODE_CATALOG: Record<RedeemCodeId, RedeemCodeMeta> = {
  ATK2027: {
    codeId: 'ATK2027',
    titleTh: 'แพ็คยาบัพเพิ่มพลังโจมตี 2027',
    rewardSummaryTh: 'ยาบัพเพิ่มพลังโจมตีและป้องกัน Lv.1, Lv.2, Lv.3 อย่างละ 5 ชิ้น',
    maxUses: REDEEM_CODE_MAX_USES,
    gold: 0,
    cash: 0,
    cashPotions: {
      cash_atk_def_lv1_10m: 5,
      cash_atk_def_lv2_10m: 5,
      cash_atk_def_lv3_10m: 5,
    },
    gearTier: '',
    gearUpgradeLevel: 0,
    gearDurationDays: 0,
  },
  GB2026: {
    codeId: 'GB2026',
    titleTh: 'แพ็คยาคูณ EXP พิเศษ 2026',
    rewardSummaryTh: 'ยาบัพ EXP ×2 จำนวน 5 ขวด',
    maxUses: REDEEM_CODE_MAX_USES,
    gold: 0,
    cash: 0,
    cashPotions: {
      cash_exp_x2_1h: 5,
    },
    gearTier: '',
    gearUpgradeLevel: 0,
    gearDurationDays: 0,
  },
  ATKLOVE2027: {
    codeId: 'ATKLOVE2027',
    titleTh: 'ของขวัญพิเศษ ATKLOVE 2027',
    rewardSummaryTh: 'ใบรีสเตตัส 1 ใบ และใบเพิ่มโอกาสตีบวก 1% จำนวน 30 ใบ',
    maxUses: REDEEM_CODE_MAX_USES,
    gold: 0,
    cash: 0,
    utilityScrolls: {
      stat_reset_scroll: 1,
      upgrade_chance_scroll: 30,
    },
    gearTier: '',
    gearUpgradeLevel: 0,
    gearDurationDays: 0,
  },
  CASHFREETEST: {
    codeId: 'CASHFREETEST',
    titleTh: 'แพ็คเกจทดสอบ CASH & GOLD 2027',
    rewardSummaryTh: 'ได้รับ Cash 3,000 และเงินในเกม 200,000 Gold',
    maxUses: REDEEM_CODE_MAX_USES,
    gold: 200000,
    cash: 3000,
    gearTier: '',
    gearUpgradeLevel: 0,
    gearDurationDays: 0,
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
  cashPotions?: Partial<Record<CashPotionId, number>>;
  utilityScrolls?: Partial<Record<UtilityScrollId, number>>;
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
  if (!isValidRedeemCodeId(codeId)) {
    return { exists: false, redeemedCount: 0, maxUses: REDEEM_CODE_MAX_USES, alreadyUsedByUser: false };
  }

  // Read-only Firestore status check (never send POST /api/redeem just to inspect status).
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
    if (!isValidRedeemCodeId(codeId)) return;
    let parsedPotions: Partial<Record<CashPotionId, number>> | undefined;
    if (d.cashPotions && typeof d.cashPotions === 'object' && !Array.isArray(d.cashPotions)) {
      const rawPotions = d.cashPotions as Record<string, unknown>;
      const clean: Partial<Record<CashPotionId, number>> = {};
      for (const pid of CASH_POTION_IDS) {
        const v = rawPotions[pid];
        if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
          clean[pid] = Math.min(999, Math.floor(v));
        }
      }
      if (Object.keys(clean).length > 0) {
        parsedPotions = clean;
      }
    } else if (REDEEM_CODE_CATALOG[codeId].cashPotions) {
      parsedPotions = { ...REDEEM_CODE_CATALOG[codeId].cashPotions };
    }
    let parsedScrolls: Partial<Record<UtilityScrollId, number>> | undefined;
    if (d.utilityScrolls && typeof d.utilityScrolls === 'object' && !Array.isArray(d.utilityScrolls)) {
      const rawScrolls = d.utilityScrolls as Record<string, unknown>;
      const cleanScrolls: Partial<Record<UtilityScrollId, number>> = {};
      for (const sid of UTILITY_SCROLL_IDS) {
        const v = rawScrolls[sid];
        if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
          cleanScrolls[sid] = Math.min(999, Math.floor(v));
        }
      }
      if (Object.keys(cleanScrolls).length > 0) {
        parsedScrolls = cleanScrolls;
      }
    } else if (REDEEM_CODE_CATALOG[codeId].utilityScrolls) {
      parsedScrolls = { ...REDEEM_CODE_CATALOG[codeId].utilityScrolls };
    }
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
      ...(parsedPotions ? { cashPotions: parsedPotions } : {}),
      ...(parsedScrolls ? { utilityScrolls: parsedScrolls } : {}),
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

  if (isXverActionLocked()) {
    return {
      ok: false,
      message: XVER_DISCONNECTED_MESSAGE,
    };
  }

  // Strictly VPS REST API POST /api/redeem on https://ws.aetherknight.online (no Firestore fallback)
  const requestId = createIdempotencyKey('redeem_claim');
  try {
    const idToken = await user.getIdToken().catch(() => '');
    const vpsUrl = buildGameServerUrl('/api/redeem');
    const vpsRes = await fetch(vpsUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Idempotency-Key': requestId,
        ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
      },
      body: JSON.stringify({
        action: 'claim',
        rewardId,
        slotId,
        requestId,
        idempotencyKey: requestId,
      }),
    });
    if (vpsRes.ok) {
      setXverSyncOnline();
      return { ok: true, message: 'ยืนยันการรับของรางวัลสำเร็จ' };
    }
    if (vpsRes.status === 400 || vpsRes.status === 401 || vpsRes.status === 403 || vpsRes.status === 409) {
      setXverSyncOnline();
      const errJson = (await vpsRes.json().catch(() => null)) as { message?: string; error?: string } | null;
      return {
        ok: false,
        message: errJson?.message || errJson?.error || 'ไม่สามารถรับของรางวัลรายการนี้ได้',
      };
    }
    if (vpsRes.status === 404 || vpsRes.status === 405 || vpsRes.status === 501) {
      setXverSyncOnline();
      return {
        ok: false,
        message: `เซิร์ฟเวอร์ยังไม่รองรับฟังก์ชันนี้ (HTTP ${vpsRes.status})`,
      };
    }
    setXverSyncOffline(`redeem HTTP ${vpsRes.status}`);
    return {
      ok: false,
      message: XVER_DISCONNECTED_MESSAGE,
    };
  } catch (err) {
    setXverSyncOffline(err instanceof Error ? err.message : 'redeem/claim network error');
    return {
      ok: false,
      message: XVER_DISCONNECTED_MESSAGE,
    };
  }
}

export async function redeemItemCode(params: {
  user: User;
  slotId: CharacterSlotId;
  characterName?: string;
  codeRaw: string;
}): Promise<RedeemCodeResult> {
  const { user, codeRaw } = params;
  const slotId = normalizeSlotId(params.slotId);
  const codeId = normalizeRedeemCodeInput(codeRaw);
  const resolvedCharName =
    typeof params.characterName === 'string' && params.characterName.trim().length > 0
      ? params.characterName.trim().slice(0, 48)
      : 'Hero';

  if (!isValidRedeemCodeId(codeId)) {
    return {
      ok: false,
      codeId,
      message: 'ไม่พบไอเทมโค้ดนี้ กรุณาตรวจสอบตัวสะกดอีกครั้ง',
    };
  }

  if (isRedeemCodeExpired()) {
    return {
      ok: false,
      codeId,
      message: `ไอเทมโค้ดนี้หมดอายุตั้งแต่วันที่ ${REDEEM_CODE_EXPIRES_LABEL_TH} แล้ว ไม่สามารถใช้งานได้`,
    };
  }

  if (isXverActionLocked()) {
    return {
      ok: false,
      codeId,
      message: XVER_DISCONNECTED_MESSAGE,
    };
  }

  // Strictly VPS REST API on https://ws.aetherknight.online (no Firestore fallback)
  const requestId = createIdempotencyKey('redeem_code');
  try {
    const idToken = await user.getIdToken().catch(() => '');
    const vpsUrl = buildGameServerUrl('/api/redeem');
    const vpsRes = await fetch(vpsUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Idempotency-Key': requestId,
        ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
      },
      body: JSON.stringify({
        code: codeId,
        slotId,
        characterName: resolvedCharName,
        requestId,
        idempotencyKey: requestId,
      }),
    });
    if (vpsRes.ok) {
      setXverSyncOnline();
      const vpsResult = (await vpsRes.json()) as RedeemCodeResult;
      if (vpsResult && typeof vpsResult.ok === 'boolean') {
        return vpsResult;
      }
      return {
        ok: false,
        codeId,
        message: 'ข้อมูลตอบกลับจากเซิร์ฟเวอร์ไม่ถูกต้อง',
      };
    }
    if (vpsRes.status === 400 || vpsRes.status === 401 || vpsRes.status === 403 || vpsRes.status === 409) {
      setXverSyncOnline();
      const errJson = (await vpsRes.json().catch(() => null)) as { message?: string; error?: string } | null;
      return {
        ok: false,
        codeId,
        message: errJson?.message || errJson?.error || 'ไม่สามารถใช้ไอเทมโค้ดนี้ได้',
      };
    }
    if (vpsRes.status === 404 || vpsRes.status === 405 || vpsRes.status === 501) {
      setXverSyncOnline();
      return {
        ok: false,
        codeId,
        message: `เซิร์ฟเวอร์ยังไม่รองรับฟังก์ชันนี้ (HTTP ${vpsRes.status})`,
      };
    }
    setXverSyncOffline(`redeem HTTP ${vpsRes.status}`);
    return {
      ok: false,
      codeId,
      message: XVER_DISCONNECTED_MESSAGE,
    };
  } catch (err) {
    setXverSyncOffline(err instanceof Error ? err.message : 'redeem network error');
    return {
      ok: false,
      codeId,
      message: XVER_DISCONNECTED_MESSAGE,
    };
  }
}
