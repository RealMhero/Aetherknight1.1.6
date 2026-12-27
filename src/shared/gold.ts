/**
 * Shared gold economy constants and display color helpers.
 * Single source of truth for client UI, game engine, saves, and server validation.
 */

export const MAX_GOLD = 1_000_000_000;

export const GOLD_TIER_THRESHOLDS = {
  hundredThousand: 100_000,
  oneMillion: 1_000_000,
  tenMillion: 10_000_000,
  hundredMillion: 100_000_000,
  oneBillion: 1_000_000_000,
} as const;

export function clampGold(value: unknown, fallback = 0): number {
  const num = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.max(0, Math.min(MAX_GOLD, Math.round(num)));
}

/**
 * Returns Tailwind text color class for a gold balance based on tier:
 * - < 100,000: default warm gold (amber-200)
 * - 100,000 – 999,999 (หลักแสน): เหลืองอ่อน (yellow-200)
 * - 1,000,000 – 9,999,999 (1M): สีฟ้า (sky-400)
 * - 10,000,000 – 99,999,999 (10M): สีเขียว (green-400)
 * - 100,000,000 – 999,999,999 (100M): สีส้ม (orange-400)
 * - >= 1,000,000,000 (1000M): สีน้ำเงินเข้ม (blue-700 with crisp light halo for dark UI legibility)
 */
export function getGoldTextColorClass(amount: number, defaultClass = 'text-amber-200'): string {
  const val = Number.isFinite(amount) ? Math.max(0, Math.floor(amount)) : 0;
  if (val >= GOLD_TIER_THRESHOLDS.oneBillion) {
    return 'text-blue-700 [text-shadow:0_0_2px_#e0f2fe,0_0_6px_rgba(147,197,253,0.9)]';
  }
  if (val >= GOLD_TIER_THRESHOLDS.hundredMillion) {
    return 'text-orange-400';
  }
  if (val >= GOLD_TIER_THRESHOLDS.tenMillion) {
    return 'text-green-400';
  }
  if (val >= GOLD_TIER_THRESHOLDS.oneMillion) {
    return 'text-sky-400';
  }
  if (val >= GOLD_TIER_THRESHOLDS.hundredThousand) {
    return 'text-yellow-200';
  }
  return defaultClass;
}
