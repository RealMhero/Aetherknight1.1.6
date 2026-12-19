export interface ArcherVfxPalette {
  coreEmerald: number;
  brightEmerald: number;
  deepEmerald: number;
  windJade: number;
  forestGlow: number;
  emeraldGold: number;
  solarGold: number;
  dustEarth: number;
}

export interface ArcherSkillConfig {
  id: string;
  slotIndex: number;
  level: number;
  name: string;
  nameTh: string;
  descTh: string;
  cooldown: number;
  castTime: number;
  range: number;
  aoeRadius: number;
  aerialDuration: number;
  speedMultiplier: number;
  comboStage: number;
  damageMult: number;
  afterimageCount: number;
  arrowCount: number;
  bulletTimeScale: number;
  bulletTimeDuration: number;
  launchHeight: number;
  flipTurns: number;
  colossalArrowLength: number;
  shockwaveRadius: number;
  hasDrillVfx: boolean;
  hasRadial8Way: boolean;
  hasGroundCrater: boolean;
  vfxColorHex: number;
  glowColorHex: number;
  coreColorHex: number;
  accentColorHex: number;
  bowkillScale: number;
}

export interface ArcherVfxBudget {
  particleScale: number;
  afterimageScale: number;
  fissureCount: number;
  debrisCount: number;
}

export declare const ARCHER_VFX_PALETTE: ArcherVfxPalette;
export declare const ARCHER_SKILL_LIST: readonly ArcherSkillConfig[];
export declare const ARCHER_SKILL_CONFIG_BY_ID: Record<string, ArcherSkillConfig>;
export declare const ARCHER_SKILL_CONFIG_BY_LEVEL: Record<number, ArcherSkillConfig>;
export declare function getArcherSkillConfig(skillId: string): ArcherSkillConfig | null;
export declare function getArcherSkillConfigByLevel(level: number): ArcherSkillConfig | null;
export declare function getArcherVfxBudget(quality?: 'low' | 'medium' | 'high'): ArcherVfxBudget;
