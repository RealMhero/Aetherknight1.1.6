export const MAX_GUILD_MEMBERS = 50;
export const MAX_GUILD_LEVEL = 20;
export const GUILD_STATUS_UNLOCK_LEVEL = 10;

// Guild level-up point requirements scale 2.5x each level from Lv.1 (100 pts) up to MAX_GUILD_LEVEL (Lv.20)
export const GUILD_LEVEL_POINTS_TABLE: readonly number[] = (() => {
  const table: number[] = [0]; // unused index 0
  let cost = 100;
  for (let lv = 1; lv < MAX_GUILD_LEVEL; lv++) {
    table.push(cost);
    cost = Math.round(cost * 2.5);
  }
  return table;
})();

export function clampGuildLevel(level?: number | null): number {
  if (typeof level !== 'number' || !Number.isFinite(level)) return 1;
  return Math.max(1, Math.min(MAX_GUILD_LEVEL, Math.floor(level)));
}

export function getGuildUpgradeCost(currentLevel?: number | null): number {
  const lv = clampGuildLevel(currentLevel);
  if (lv >= MAX_GUILD_LEVEL) return 0;
  return GUILD_LEVEL_POINTS_TABLE[lv] ?? Math.round(100 * Math.pow(2.5, lv - 1));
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

