/**
 * AetherKnight Package Shop Service (Cloudflare Worker Slip Verification)
 *
 * Security invariants:
 * - Client MUST NEVER credit Cash, Gold, or items before the Worker verifies the slip.
 * - Rewards are ONLY delivered from GET /rewards/:uid returned by the Worker.
 * - POST /rewards/:uid/ack (with claimId) MUST only be called AFTER the reward is
 *   applied to the player's character and persisted to Save API / localStorage.
 */

import { buildGameServerUrl } from '../config/gameServerConfig';
import type { CashPotionId } from '../game/inventory';

export const DEFAULT_TOPUP_WORKER_URL = 'https://aetherknight-topup.sova2519.workers.dev';

/** Temporarily disable top-up & package shop entry points while keeping all source code intact. */
export const PACKAGE_SHOP_ENABLED = false;

export type PackageId = 'pack_starter' | 'pack_support_1' | 'pack_support_2';

export interface PackageRewardLine {
  labelTh: string;
  qtyText: string;
  kind: 'cash' | 'gold' | 'potion' | 'stone';
}

export interface ShopPackageDef {
  id: PackageId;
  nameTh: string;
  subtitleTh: string;
  priceBaht: 59 | 129 | 229;
  cash: number;
  gold: number;
  cashPotions: Partial<Record<CashPotionId, number>>;
  upgradeStonesNormal: number;
  upgradeStonesHigh: number;
  upgradeStonesSuper: number;
  badgeTh?: string;
  highlight?: boolean;
  rewards: readonly PackageRewardLine[];
}

export const SHOP_PACKAGES: readonly ShopPackageDef[] = [
  {
    id: 'pack_starter',
    nameTh: 'แพ็คเริ่มต้น',
    subtitleTh: 'Starter Frost Pack',
    priceBaht: 59,
    cash: 70,
    gold: 0,
    cashPotions: {
      cash_exp_x2_1h: 5,
      cash_exp_x5_10m: 2,
      cash_atk_def_lv3_10m: 10,
    },
    upgradeStonesNormal: 10,
    upgradeStonesHigh: 0,
    upgradeStonesSuper: 0,
    badgeTh: 'คุ้มค่าสำหรับมือใหม่',
    rewards: [
      { labelTh: 'Cash', qtyText: '70 Cash', kind: 'cash' },
      { labelTh: 'ยา EXP ×2', qtyText: '5 ชิ้น', kind: 'potion' },
      { labelTh: 'ยา EXP ×5', qtyText: '2 ชิ้น', kind: 'potion' },
      { labelTh: 'ยาเพิ่มพลังโจมตี Lv.3', qtyText: '10 ชิ้น', kind: 'potion' },
      { labelTh: 'หินสกัด', qtyText: '10 ก้อน', kind: 'stone' },
    ],
  },
  {
    id: 'pack_support_1',
    nameTh: 'แพ็คช่วยเหลือ',
    subtitleTh: 'Guardian Support Pack',
    priceBaht: 129,
    cash: 150,
    gold: 0,
    cashPotions: {
      cash_exp_x2_1h: 10,
      cash_exp_x5_10m: 5,
      cash_atk_def_lv3_10m: 20,
    },
    upgradeStonesNormal: 20,
    upgradeStonesHigh: 2,
    upgradeStonesSuper: 0,
    badgeTh: 'ยอดนิยม',
    highlight: true,
    rewards: [
      { labelTh: 'Cash', qtyText: '150 Cash', kind: 'cash' },
      { labelTh: 'ยา EXP ×2', qtyText: '10 ชิ้น', kind: 'potion' },
      { labelTh: 'ยา EXP ×5', qtyText: '5 ชิ้น', kind: 'potion' },
      { labelTh: 'ยาเพิ่มพลังโจมตี Lv.3', qtyText: '20 ชิ้น', kind: 'potion' },
      { labelTh: 'หินสกัด', qtyText: '20 ก้อน', kind: 'stone' },
      { labelTh: 'หินสกัดระดับสูง', qtyText: '2 ก้อน', kind: 'stone' },
    ],
  },
  {
    id: 'pack_support_2',
    nameTh: 'แพ็คสนับสนุน',
    subtitleTh: 'Royal Light Patron Pack',
    priceBaht: 229,
    cash: 250,
    gold: 100_000,
    cashPotions: {
      cash_exp_x2_1h: 20,
      cash_exp_x5_10m: 10,
      cash_atk_def_lv3_10m: 30,
    },
    upgradeStonesNormal: 20,
    upgradeStonesHigh: 5,
    upgradeStonesSuper: 1,
    badgeTh: 'สุดคุ้มระดับตำนาน',
    rewards: [
      { labelTh: 'Cash', qtyText: '250 Cash', kind: 'cash' },
      { labelTh: 'Gold', qtyText: '100,000 Gold', kind: 'gold' },
      { labelTh: 'ยา EXP ×2', qtyText: '20 ชิ้น', kind: 'potion' },
      { labelTh: 'ยา EXP ×5', qtyText: '10 ชิ้น', kind: 'potion' },
      { labelTh: 'ยาเพิ่มพลังโจมตี Lv.3', qtyText: '30 ชิ้น', kind: 'potion' },
      { labelTh: 'หินสกัด', qtyText: '20 ก้อน', kind: 'stone' },
      { labelTh: 'หินสกัดระดับสูง', qtyText: '5 ก้อน', kind: 'stone' },
      { labelTh: 'หินซุปเปอร์', qtyText: '1 ก้อน', kind: 'stone' },
    ],
  },
];

export interface WorkerRewardGrantPayload {
  claimId: string;
  packId?: PackageId | string;
  titleTh: string;
  summaryTh: string;
  cash: number;
  gold: number;
  cashPotions: Partial<Record<CashPotionId, number>>;
  upgradeStonesNormal: number;
  upgradeStonesHigh: number;
  upgradeStonesSuper: number;
  createdAt?: number | string;
  raw?: Record<string, unknown>;
}

export interface VerifyPackResult {
  ok: boolean;
  messageTh: string;
  code?: string;
  claimId?: string;
  raw?: Record<string, unknown>;
}

export interface FetchWorkerRewardsResult {
  ok: boolean;
  rewards: WorkerRewardGrantPayload[];
  messageTh?: string;
}

let runtimeShopEnv: Record<string, string> = {};
let runtimeHydratePromise: Promise<void> | null = null;
let runtimeHydrated = false;

/**
 * Central env helper: checks import.meta.env first, then runtime/global config
 * injected via /api/shop-config or window.__ENV__ / globalThis, then process.env.
 */
export function readShopConfigValue(...keys: string[]): string {
  const viteEnv =
    typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env as Record<string, unknown>)
      : undefined;

  const g = typeof globalThis !== 'undefined' ? (globalThis as Record<string, unknown>) : undefined;
  const gEnv = g?.__ENV__ && typeof g.__ENV__ === 'object' ? (g.__ENV__ as Record<string, unknown>) : undefined;
  const gAppConfig =
    g?.__APP_CONFIG__ && typeof g.__APP_CONFIG__ === 'object'
      ? (g.__APP_CONFIG__ as Record<string, unknown>)
      : undefined;
  const gRuntime =
    g?.__RUNTIME_CONFIG__ && typeof g.__RUNTIME_CONFIG__ === 'object'
      ? (g.__RUNTIME_CONFIG__ as Record<string, unknown>)
      : undefined;

  const nodeEnv =
    typeof process !== 'undefined' && process.env
      ? (process.env as Record<string, unknown>)
      : undefined;

  for (const key of keys) {
    const candidates = [
      viteEnv?.[key],
      runtimeShopEnv[key],
      gEnv?.[key],
      gAppConfig?.[key],
      gRuntime?.[key],
      g?.[key],
      nodeEnv?.[key],
    ];
    for (const val of candidates) {
      if (typeof val === 'string' && val.trim()) {
        return val.trim();
      }
    }
  }
  return '';
}

export async function hydratePackageShopRuntimeConfig(): Promise<boolean> {
  if (runtimeHydrated) return Object.keys(runtimeShopEnv).length > 0;
  if (runtimeHydratePromise) {
    await runtimeHydratePromise;
    return Object.keys(runtimeShopEnv).length > 0;
  }
  runtimeHydratePromise = (async () => {
    try {
      const res = await fetch(buildGameServerUrl('/api/shop-config'), {
        method: 'GET',
        mode: 'cors',
        credentials: 'omit',
        cache: 'no-store',
      });
      if (!res.ok) return;
      const json = (await res.json()) as Record<string, unknown>;
      const next: Record<string, string> = {};
      for (const [k, v] of Object.entries(json)) {
        if (typeof v === 'string' && v.trim()) {
          next[k] = v.trim();
        }
      }
      runtimeShopEnv = next;
    } catch {
      // Static hosting without Express proxy is fine — rely on import.meta.env/global fallbacks
    } finally {
      runtimeHydrated = true;
    }
  })();
  await runtimeHydratePromise;
  return Object.keys(runtimeShopEnv).length > 0;
}

export function getTopupWorkerBaseUrl(): string {
  const raw = readShopConfigValue('VITE_TOPUP_API_URL', 'TOPUP_API_URL', 'VITE_TOPUP_WORKER_URL');
  const cleaned = raw.replace(/\/+$/, '');
  return cleaned || DEFAULT_TOPUP_WORKER_URL;
}

function interpolateQrTemplate(template: string, pkg: ShopPackageDef): string {
  return template
    .replace(/\{packId\}|\{pack_id\}/gi, encodeURIComponent(pkg.id))
    .replace(/\{amount\}|\{price\}/gi, String(pkg.priceBaht));
}

function formatPromptPayIdDisplay(digits: string): string {
  if (digits.length === 10) {
    return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  if (digits.length === 13) {
    return `${digits.slice(0, 1)}-${digits.slice(1, 5)}-${digits.slice(5, 10)}-${digits.slice(10, 12)}-${digits.slice(12)}`;
  }
  return digits;
}

export interface PromptPayQrInfo {
  url: string | null;
  source: 'base_url' | 'qr_url' | 'per_price_url' | 'promptpay_id' | 'none';
  promptPayIdRaw: string | null;
  promptPayIdDisplay: string | null;
  promptPayIdMasked: string | null;
  hasAnyConfig: boolean;
}

/**
 * Resolves PromptPay QR image URL with exact priority order:
 * 1. VITE_PROMPTPAY_QR_BASE_URL
 * 2. VITE_PROMPTPAY_QR_URL
 * 3. VITE_PROMPTPAY_QR_59_URL / _129_URL / _229_URL (if set)
 * 4. VITE_PROMPTPAY_ID (auto-generates PromptPay QR for exact 59 / 129 / 229 amount)
 */
export function resolvePromptPayQrUrl(pkg: ShopPackageDef): PromptPayQrInfo {
  const rawPpId = readShopConfigValue('VITE_PROMPTPAY_ID', 'PROMPTPAY_ID');
  const ppDigits = rawPpId.replace(/[^\d]/g, '');
  const promptPayIdRaw = ppDigits.length >= 10 ? ppDigits : null;
  const promptPayIdDisplay = promptPayIdRaw ? formatPromptPayIdDisplay(promptPayIdRaw) : null;
  const promptPayIdMasked = promptPayIdRaw
    ? `${promptPayIdRaw.slice(0, 3)}-xxx-${promptPayIdRaw.slice(-4)}`
    : null;

  // 1. VITE_PROMPTPAY_QR_BASE_URL
  const baseQrUrl = readShopConfigValue('VITE_PROMPTPAY_QR_BASE_URL', 'PROMPTPAY_QR_BASE_URL').replace(/\/+$/, '');
  if (baseQrUrl) {
    const url = /\{packId\}|\{pack_id\}|\{amount\}|\{price\}/i.test(baseQrUrl)
      ? interpolateQrTemplate(baseQrUrl, pkg)
      : /\.(png|jpe?g|webp|svg)(\?.*)?$/i.test(baseQrUrl)
        ? baseQrUrl
        : `${baseQrUrl}/${pkg.id}.png`;
    return {
      url,
      source: 'base_url',
      promptPayIdRaw,
      promptPayIdDisplay,
      promptPayIdMasked,
      hasAnyConfig: true,
    };
  }

  // 2. VITE_PROMPTPAY_QR_URL
  const directQrUrl = readShopConfigValue('VITE_PROMPTPAY_QR_URL', 'PROMPTPAY_QR_URL');
  if (directQrUrl) {
    return {
      url: interpolateQrTemplate(directQrUrl, pkg),
      source: 'qr_url',
      promptPayIdRaw,
      promptPayIdDisplay,
      promptPayIdMasked,
      hasAnyConfig: true,
    };
  }

  // 3. Per-price URL overrides
  const perPriceUrl =
    pkg.priceBaht === 59
      ? readShopConfigValue('VITE_PROMPTPAY_QR_59_URL', 'PROMPTPAY_QR_59_URL')
      : pkg.priceBaht === 129
        ? readShopConfigValue('VITE_PROMPTPAY_QR_129_URL', 'PROMPTPAY_QR_129_URL')
        : readShopConfigValue('VITE_PROMPTPAY_QR_229_URL', 'PROMPTPAY_QR_229_URL');
  if (perPriceUrl) {
    return {
      url: perPriceUrl,
      source: 'per_price_url',
      promptPayIdRaw,
      promptPayIdDisplay,
      promptPayIdMasked,
      hasAnyConfig: true,
    };
  }

  // 4. VITE_PROMPTPAY_ID -> auto-generate QR with exact package amount
  if (promptPayIdRaw) {
    return {
      url: `https://promptpay.io/${encodeURIComponent(promptPayIdRaw)}/${pkg.priceBaht}.png`,
      source: 'promptpay_id',
      promptPayIdRaw,
      promptPayIdDisplay,
      promptPayIdMasked,
      hasAnyConfig: true,
    };
  }

  return {
    url: null,
    source: 'none',
    promptPayIdRaw: null,
    promptPayIdDisplay: null,
    promptPayIdMasked: null,
    hasAnyConfig: false,
  };
}

export function getPackageDef(packId: string | undefined): ShopPackageDef | undefined {
  return SHOP_PACKAGES.find((p) => p.id === packId);
}

function toSafeInt(v: unknown, max = 100_000_000): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(max, Math.round(n));
}

function mapVerifyErrorToThai(rawMsg: string, code: string, status: number): string {
  const combined = `${code} ${rawMsg}`.toLowerCase();

  if (
    combined.includes('duplicate') ||
    combined.includes('already') ||
    combined.includes('used') ||
    combined.includes('ซ้ำ') ||
    combined.includes('เคยใช้')
  ) {
    return 'สลิปนี้ถูกใช้งานไปแล้ว ไม่สามารถใช้ซ้ำได้';
  }
  if (
    combined.includes('amount') ||
    combined.includes('mismatch') ||
    combined.includes('invalid_amount') ||
    combined.includes('ยอด') ||
    combined.includes('จำนวนเงิน')
  ) {
    return 'ยอดเงินในสลิปไม่ตรงกับราคาแพ็คเกจ กรุณาตรวจสอบยอดโอนแล้วลองใหม่';
  }
  if (
    combined.includes('receiver') ||
    combined.includes('recipient') ||
    combined.includes('account') ||
    combined.includes('wrong_account') ||
    combined.includes('ปลายทาง') ||
    combined.includes('บัญชี') ||
    combined.includes('ผู้รับ')
  ) {
    return 'บัญชีผู้รับในสลิปไม่ตรงกับบัญชีร้านค้า กรุณาตรวจสอบสลิปอีกครั้ง';
  }
  if (
    combined.includes('invalid_slip') ||
    combined.includes('qr') ||
    combined.includes('slip not found') ||
    combined.includes('unreadable') ||
    combined.includes('ไม่พบ')
  ) {
    return 'ไม่สามารถอ่านข้อมูลสลิปได้ กรุณาอัปโหลดภาพสลิปที่ชัดเจนและเห็น QR ครบถ้วน';
  }
  if (combined.includes('pack') && combined.includes('invalid')) {
    return 'ไม่พบแพ็คเกจที่เลือก กรุณารีเฟรชหน้าเว็บแล้วลองใหม่อีกครั้ง';
  }
  if (combined.includes('rate') || status === 429) {
    return 'มีการส่งคำขอถี่เกินไป กรุณารอสักครู่แล้วลองใหม่อีกครั้ง';
  }
  if (status >= 500) {
    return 'ระบบตรวจสอบสลิปขัดข้องชั่วคราว กรุณาลองใหม่อีกครั้งในภายหลัง';
  }
  if (rawMsg && /[\u0E00-\u0E7F]/.test(rawMsg)) {
    return rawMsg;
  }
  return rawMsg
    ? `ตรวจสอบสลิปไม่สำเร็จ: ${rawMsg}`
    : `ตรวจสอบสลิปไม่สำเร็จ (HTTP ${status}) กรุณาลองใหม่อีกครั้ง`;
}

/**
 * Uploads slip image to Worker for PromptPay verification.
 * Strictly sends FormData { uid, packId, slip }.
 */
export async function verifyPackSlip(params: {
  uid: string;
  packId: PackageId;
  slipFile: File;
}): Promise<VerifyPackResult> {
  const uid = params.uid.trim();
  if (!uid) {
    return { ok: false, messageTh: 'กรุณาเข้าสู่ระบบก่อนทำการซื้อแพ็คเกจ' };
  }
  if (!params.slipFile) {
    return { ok: false, messageTh: 'กรุณาแนบไฟล์รูปภาพสลิปโอนเงินก่อนกดยืนยัน' };
  }

  const baseUrl = getTopupWorkerBaseUrl();
  const formData = new FormData();
  formData.append('uid', uid);
  formData.append('packId', params.packId);
  formData.append('slip', params.slipFile);

  try {
    const res = await fetch(`${baseUrl}/verify-pack`, {
      method: 'POST',
      mode: 'cors',
      credentials: 'omit',
      body: formData,
    });

    const text = await res.text();
    let json: Record<string, unknown> = {};
    try {
      json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      json = { message: text };
    }

    const ok = res.ok && json.ok !== false && json.success !== false;
    if (!ok) {
      const code = String(json.code ?? json.errorCode ?? '');
      const rawMsg = String(json.error ?? json.message ?? '');
      return {
        ok: false,
        code,
        messageTh: mapVerifyErrorToThai(rawMsg, code, res.status),
        raw: json,
      };
    }

    const claimId =
      typeof json.claimId === 'string'
        ? json.claimId
        : typeof json.id === 'string'
          ? json.id
          : undefined;
    const messageTh =
      typeof json.message === 'string' && /[\u0E00-\u0E7F]/.test(json.message)
        ? json.message
        : 'ตรวจสอบสลิปสำเร็จ! กำลังดึงของรางวัลเข้าสู่ตัวละครของคุณ...';

    return { ok: true, messageTh, claimId, raw: json };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    return {
      ok: false,
      messageTh: msg
        ? `ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ตรวจสอบสลิปได้ (${msg})`
        : 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ตรวจสอบสลิปได้ กรุณาตรวจสอบอินเทอร์เน็ต',
    };
  }
}

function buildRewardSummary(payload: Omit<WorkerRewardGrantPayload, 'summaryTh' | 'titleTh' | 'claimId'>): string {
  const parts: string[] = [];
  if (payload.cash > 0) parts.push(`${payload.cash.toLocaleString()} Cash`);
  if (payload.gold > 0) parts.push(`${payload.gold.toLocaleString()} Gold`);
  if ((payload.cashPotions.cash_exp_x2_1h ?? 0) > 0) {
    parts.push(`ยา EXP×2 (${payload.cashPotions.cash_exp_x2_1h})`);
  }
  if ((payload.cashPotions.cash_exp_x5_10m ?? 0) > 0) {
    parts.push(`ยา EXP×5 (${payload.cashPotions.cash_exp_x5_10m})`);
  }
  if ((payload.cashPotions.cash_atk_def_lv3_10m ?? 0) > 0) {
    parts.push(`ยาเพิ่มพลังโจมตี Lv.3 (${payload.cashPotions.cash_atk_def_lv3_10m})`);
  }
  if (payload.upgradeStonesNormal > 0) parts.push(`หินสกัด (${payload.upgradeStonesNormal})`);
  if (payload.upgradeStonesHigh > 0) parts.push(`หินสกัดระดับสูง (${payload.upgradeStonesHigh})`);
  if (payload.upgradeStonesSuper > 0) parts.push(`หินซุปเปอร์ (${payload.upgradeStonesSuper})`);
  return parts.join(', ') || 'ของรางวัลแพ็คเกจ';
}

function normalizeRewardItem(raw: unknown): WorkerRewardGrantPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const claimId = String(r.claimId ?? r.claim_id ?? r.id ?? r.rewardId ?? '').trim();
  if (!claimId) return null;

  const packId = typeof r.packId === 'string'
    ? r.packId
    : typeof r.pack_id === 'string'
      ? r.pack_id
      : undefined;
  const packDef = getPackageDef(packId);

  const nested =
    r.reward && typeof r.reward === 'object'
      ? (r.reward as Record<string, unknown>)
      : r.rewards && typeof r.rewards === 'object' && !Array.isArray(r.rewards)
        ? (r.rewards as Record<string, unknown>)
        : r;

  const itemsObj =
    nested.items && typeof nested.items === 'object' && !Array.isArray(nested.items)
      ? (nested.items as Record<string, unknown>)
      : {};
  const potionsObj =
    nested.cashPotions && typeof nested.cashPotions === 'object' && !Array.isArray(nested.cashPotions)
      ? (nested.cashPotions as Record<string, unknown>)
      : {};

  // Array form support: [{ id/itemId/key, qty/count/amount }]
  let arrExp2 = 0;
  let arrExp5 = 0;
  let arrAtk3 = 0;
  let arrStoneN = 0;
  let arrStoneH = 0;
  let arrStoneS = 0;
  const itemsArr = Array.isArray(r.items) ? r.items : Array.isArray(nested.items) ? nested.items : [];
  for (const entry of itemsArr) {
    if (!entry || typeof entry !== 'object') continue;
    const e = entry as Record<string, unknown>;
    const key = String(e.id ?? e.itemId ?? e.key ?? '').trim();
    const qty = toSafeInt(e.qty ?? e.quantity ?? e.count ?? e.amount, 99_999);
    if (qty <= 0) continue;
    if (key === 'cash_exp_x2_1h' || key === 'exp_x2') arrExp2 += qty;
    else if (key === 'cash_exp_x5_10m' || key === 'exp_x5') arrExp5 += qty;
    else if (key === 'cash_atk_def_lv3_10m' || key === 'atk_lv3') arrAtk3 += qty;
    else if (key === 'upgrade_stone_normal' || key === 'upgradeStonesNormal' || key === 'stone_normal') arrStoneN += qty;
    else if (key === 'upgrade_stone_high' || key === 'upgradeStonesHigh' || key === 'stone_high') arrStoneH += qty;
    else if (key === 'upgrade_stone_super' || key === 'upgradeStonesSuper' || key === 'stone_super') arrStoneS += qty;
  }

  let cash = toSafeInt(nested.cash ?? r.cash, 100_000_000);
  let gold = toSafeInt(nested.gold ?? r.gold, 2_000_000_000);

  let exp2 = toSafeInt(
    potionsObj.cash_exp_x2_1h ?? itemsObj.cash_exp_x2_1h ?? nested.cash_exp_x2_1h ?? nested.expX2 ?? arrExp2,
    999,
  );
  let exp5 = toSafeInt(
    potionsObj.cash_exp_x5_10m ?? itemsObj.cash_exp_x5_10m ?? nested.cash_exp_x5_10m ?? nested.expX5 ?? arrExp5,
    999,
  );
  let atk3 = toSafeInt(
    potionsObj.cash_atk_def_lv3_10m ?? itemsObj.cash_atk_def_lv3_10m ?? nested.cash_atk_def_lv3_10m ?? nested.atkLv3 ?? arrAtk3,
    999,
  );
  let stoneN = toSafeInt(
    nested.upgradeStonesNormal ??
      nested.upgrade_stone_normal ??
      itemsObj.upgrade_stone_normal ??
      itemsObj.upgradeStonesNormal ??
      nested.stonesNormal ??
      arrStoneN,
    99_999,
  );
  let stoneH = toSafeInt(
    nested.upgradeStonesHigh ??
      nested.upgrade_stone_high ??
      itemsObj.upgrade_stone_high ??
      itemsObj.upgradeStonesHigh ??
      nested.stonesHigh ??
      arrStoneH,
    99_999,
  );
  let stoneS = toSafeInt(
    nested.upgradeStonesSuper ??
      nested.upgrade_stone_super ??
      itemsObj.upgrade_stone_super ??
      itemsObj.upgradeStonesSuper ??
      nested.stonesSuper ??
      arrStoneS,
    99_999,
  );

  // If the Worker verified a known packId and only sent { claimId, packId } (no explicit counts),
  // derive the exact verified package definition strictly from the server-returned packId.
  const hasExplicitCounts =
    cash > 0 || gold > 0 || exp2 > 0 || exp5 > 0 || atk3 > 0 || stoneN > 0 || stoneH > 0 || stoneS > 0;
  if (!hasExplicitCounts && packDef) {
    cash = packDef.cash;
    gold = packDef.gold;
    exp2 = packDef.cashPotions.cash_exp_x2_1h ?? 0;
    exp5 = packDef.cashPotions.cash_exp_x5_10m ?? 0;
    atk3 = packDef.cashPotions.cash_atk_def_lv3_10m ?? 0;
    stoneN = packDef.upgradeStonesNormal;
    stoneH = packDef.upgradeStonesHigh;
    stoneS = packDef.upgradeStonesSuper;
  }

  const cashPotions: Partial<Record<CashPotionId, number>> = {};
  if (exp2 > 0) cashPotions.cash_exp_x2_1h = exp2;
  if (exp5 > 0) cashPotions.cash_exp_x5_10m = exp5;
  if (atk3 > 0) cashPotions.cash_atk_def_lv3_10m = atk3;

  const titleTh =
    typeof r.titleTh === 'string' && r.titleTh.trim()
      ? r.titleTh.trim()
      : packDef?.nameTh ?? 'ของรางวัลแพ็คเกจ';

  const summaryTh = buildRewardSummary({
    cash,
    gold,
    cashPotions,
    upgradeStonesNormal: stoneN,
    upgradeStonesHigh: stoneH,
    upgradeStonesSuper: stoneS,
  });

  return {
    claimId,
    packId,
    titleTh,
    summaryTh,
    cash,
    gold,
    cashPotions,
    upgradeStonesNormal: stoneN,
    upgradeStonesHigh: stoneH,
    upgradeStonesSuper: stoneS,
    createdAt:
      typeof r.createdAt === 'number' || typeof r.createdAt === 'string'
        ? r.createdAt
        : undefined,
    raw: r,
  };
}

/**
 * Fetches verified unclaimed rewards from the Worker for the given user ID.
 */
export async function fetchWorkerRewards(uid: string): Promise<FetchWorkerRewardsResult> {
  const cleanUid = uid.trim();
  if (!cleanUid) return { ok: false, rewards: [], messageTh: 'ไม่พบรหัสผู้ใช้' };

  const baseUrl = getTopupWorkerBaseUrl();
  try {
    const res = await fetch(`${baseUrl}/rewards/${encodeURIComponent(cleanUid)}`, {
      method: 'GET',
      mode: 'cors',
      credentials: 'omit',
      cache: 'no-store',
    });

    if (!res.ok) {
      return {
        ok: false,
        rewards: [],
        messageTh: `ไม่สามารถดึงรายการรางวัลได้ (HTTP ${res.status})`,
      };
    }

    const json = (await res.json()) as Record<string, unknown>;
    const list = Array.isArray(json.rewards)
      ? json.rewards
      : Array.isArray(json.data)
        ? json.data
        : [];

    const rewards: WorkerRewardGrantPayload[] = [];
    for (const item of list) {
      const normalized = normalizeRewardItem(item);
      if (normalized) rewards.push(normalized);
    }
    return { ok: true, rewards };
  } catch (err) {
    return {
      ok: false,
      rewards: [],
      messageTh: err instanceof Error ? err.message : 'เชื่อมต่อระบบของรางวัลไม่สำเร็จ',
    };
  }
}

/**
 * Acknowledges a reward as claimed on the Worker AFTER granting & saving to character.
 */
export async function ackWorkerReward(
  uid: string,
  claimId: string,
): Promise<{ ok: boolean; messageTh?: string }> {
  const cleanUid = uid.trim();
  const cleanClaimId = claimId.trim();
  if (!cleanUid || !cleanClaimId) {
    return { ok: false, messageTh: 'ข้อมูล claimId ไม่ครบถ้วน' };
  }

  const baseUrl = getTopupWorkerBaseUrl();
  try {
    const res = await fetch(`${baseUrl}/rewards/${encodeURIComponent(cleanUid)}/ack`, {
      method: 'POST',
      mode: 'cors',
      credentials: 'omit',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ claimId: cleanClaimId }),
    });
    if (!res.ok) {
      return {
        ok: false,
        messageTh: `ยืนยันการรับรางวัลไม่สำเร็จ (HTTP ${res.status})`,
      };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      messageTh: err instanceof Error ? err.message : 'เชื่อมต่อระบบยืนยันรางวัลไม่สำเร็จ',
    };
  }
}
