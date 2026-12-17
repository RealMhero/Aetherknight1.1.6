export const MAX_GUILD_MEMBERS = 50;
export const MAX_GUILD_LEVEL = 20;
export const GUILD_STATUS_UNLOCK_LEVEL = 10;

// Balanced point requirements for a guild of up to 50 members helping together (1 monster kill = 1 point)
export const GUILD_LEVEL_POINTS_TABLE: readonly number[] = [
  0,     // unused index 0
  100,   // Lv.1 -> Lv.2
  200,   // Lv.2 -> Lv.3
  350,   // Lv.3 -> Lv.4
  550,   // Lv.4 -> Lv.5
  800,   // Lv.5 -> Lv.6
  1100,  // Lv.6 -> Lv.7
  1500,  // Lv.7 -> Lv.8
  2000,  // Lv.8 -> Lv.9
  2600,  // Lv.9 -> Lv.10
  3300,  // Lv.10 -> Lv.11
  4100,  // Lv.11 -> Lv.12
  5000,  // Lv.12 -> Lv.13
  6000,  // Lv.13 -> Lv.14
  7200,  // Lv.14 -> Lv.15
  8500,  // Lv.15 -> Lv.16
  10000, // Lv.16 -> Lv.17
  11800, // Lv.17 -> Lv.18
  13800, // Lv.18 -> Lv.19
  16000, // Lv.19 -> Lv.20
];

export function clampGuildLevel(level?: number | null): number {
  if (typeof level !== 'number' || !Number.isFinite(level)) return 1;
  return Math.max(1, Math.min(MAX_GUILD_LEVEL, Math.floor(level)));
}

export function getGuildUpgradeCost(currentLevel?: number | null): number {
  const lv = clampGuildLevel(currentLevel);
  if (lv >= MAX_GUILD_LEVEL) return 0;
  return GUILD_LEVEL_POINTS_TABLE[lv] ?? 16000;
}

export interface GuildLevelBonuses {
  level: number;
  atkFlat: number;
  defFlat: number;
  hpPct: number;
  statusUnlocked: boolean;
  bonusAllStats: number;
  atkPct: number;
  defPct: number;
  critRateBonus: number;
}

export function getGuildLevelBonuses(guildLevel?: number | null): GuildLevelBonuses {
  if (typeof guildLevel !== 'number' || !Number.isFinite(guildLevel) || guildLevel < 1) {
    return {
      level: 0,
      atkFlat: 0,
      defFlat: 0,
      hpPct: 0,
      statusUnlocked: false,
      bonusAllStats: 0,
      atkPct: 0,
      defPct: 0,
      critRateBonus: 0,
    };
  }
  const lv = clampGuildLevel(guildLevel);
  const statusUnlocked = lv >= GUILD_STATUS_UNLOCK_LEVEL;
  const tierSteps = statusUnlocked ? lv - GUILD_STATUS_UNLOCK_LEVEL + 1 : 0;
  return {
    level: lv,
    atkFlat: lv * 6,
    defFlat: lv * 3,
    hpPct: lv * 0.01,
    statusUnlocked,
    bonusAllStats: tierSteps * 2,
    atkPct: tierSteps * 0.015,
    defPct: tierSteps * 0.015,
    critRateBonus: tierSteps * 0.005,
  };
}

export function normalizeGuildName(rawName: string): string {
  return rawName.replace(/\s+/g, ' ').trim().toLowerCase();
}

export function encodeGuildNameKey(rawName: string): string {
  const normalized = normalizeGuildName(rawName);
  const bytes = new TextEncoder().encode(normalized);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return `n_${hex}`;
}

