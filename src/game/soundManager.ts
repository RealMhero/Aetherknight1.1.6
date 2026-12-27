import type { MonsterKind } from './progression';

export type SfxKey =
  // 1. Bow SFX
  | 'bow_draw_single'
  | 'bow_quick_release'
  | 'bow_volley_burst'
  | 'bow_wind_charge'
  | 'bow_lightning_charge'
  | 'bow_lightning_arrow'
  | 'bow_starlight_burst'
  | 'bow_phoenix_strike'
  | 'bow_apocalypse_storm'
  | 'bow_normal_shot'
  | 'bow_normal_hit'
  | 'bow_crit_shot'
  | 'bow_crit_hit'
  | 'bow_heavy_crit'
  // 2. Sword & Combat SFX
  | 'dual_sword_crit_slash'
  | 'dual_sword_crit_strike'
  | 'dual_sword_slash_fast'
  | 'slash_thud_short_1'
  | 'slash_combo_double'
  | 'thud_heavy_pulse'
  | 'impact_snap_hit'
  | 'slam_heavy_echo'
  | 'vfx_sprite_burst'
  // 3. Lightning, Mage & Boss SFX
  | 'lightning_strike_bolt'
  | 'lightning_storm_heavy'
  | 'mage_orb_basic_1'
  | 'mage_orb_basic_2'
  | 'mage_purple_aura'
  | 'mage_tempest_ring'
  | 'mage_violet_nova'
  | 'mage_chain_spark'
  | 'mage_lightning_storm'
  | 'transform_demonic'
  | 'knight_skill_burst'
  | 'elf_skill_burst'
  | 'boss_slam_impact'
  | 'boss_hit_heavy'
  // 4. Vocals & Monster SFX
  | 'skill_shout_fierce'
  | 'shout_rage_short'
  | 'female_vocal_short'
  | 'female_vocal_fierce'
  | 'monster_skill_roar'
  | 'monster_roar_deep'
  // 5. Monster & Boss Death SFX
  | 'death_monster_groan'
  | 'death_insect'
  | 'death_undead'
  | 'death_demon'
  | 'death_boss_beast'
  | 'death_boss_insect'
  | 'death_boss_demon'
  | 'death_boss_king'
  // 6. Movement & Slide SFX
  | 'run_stone_floor'
  | 'run_grass_soft'
  | 'slide_dash_scuff'
  // 7. Item & System SFX
  | 'pickup_item_general'
  | 'pickup_item_equip'
  | 'level_up_fanfare';

export type BgmKey =
  | 'bgm_tree_village'
  | 'bgm_knight_village'
  | 'bgm_forest_arena'
  | 'bgm_demon_cave'
  | 'bgm_graveyard'
  | 'bgm_pharaoh_temple'
  | 'bgm_dungeon_wave'
  | 'bgm_dungeon_miniboss'
  | 'bgm_dungeon_finalboss';

export type AudioKey = SfxKey | BgmKey;
export type AudioLinkLoadStatus = 'idle' | 'loading' | 'loaded' | 'failed';

export interface AudioLoadSummary {
  total: number;
  idle: number;
  loading: number;
  loaded: number;
  failed: number;
}

export interface SfxSlice {
  offset: number;
  duration: number;
}

export interface SfxDefinition {
  url: string;
  fallbackUrl: string;
  fileName: string;
  defaultVolume: number;
  pitchRange: readonly [number, number];
  minIntervalMs?: number;
  fadeInSec?: number;
  fadeOutSec?: number;
  offset?: number;
  duration?: number;
  slices?: ReadonlyArray<SfxSlice>;
  isVocal?: boolean;
}

export interface BgmDefinition {
  url: string;
  fallbackUrl: string;
  fileName: string;
  defaultVolume: number;
  bpm?: number;
  offsetSec?: number;
}

export interface PlaySfxOptions {
  volume?: number;
  playbackRate?: number;
  pan?: number;
  cooldownMs?: number;
  offset?: number;
  duration?: number;
  delayMs?: number;
  /** Allows synchronized multi-layer skill/impact SFX to play alongside a primary layer without tripping the 35ms category gate. */
  bypassCategoryCooldown?: boolean;
}

export type CombatSynthLayerKind =
  | 'sub_punch'
  | 'arcane_chime'
  | 'lightning_crack'
  | 'blade_ring'
  | 'steel_cross'
  | 'heavy_boom'
  | 'flame_roar'
  | 'bow_snap'
  | 'hurt_thud'
  | 'wind_whoosh'
  | 'divine_chord'
  | 'steel_rend'
  | 'thunder_slam'
  | 'void_detonate'
  | 'arrow_sonic_crack'
  | 'crimson_burst';

export interface PhaseSfxStep {
  key: SfxKey;
  delayMs?: number;
  options?: Omit<PlaySfxOptions, 'delayMs'>;
}

export interface AudioMixSettings {
  masterVolume: number;
  bgmVolume: number;
  sfxVolume: number;
  muted: boolean;
  sfxMuted: boolean;
  vocalMuted: boolean;
}

export const AUDIO_BASE_URL = 'https://raw.githubusercontent.com/RealMhero/atk-th-s1/main/';
export const AUDIO_CDN_BASE_URL = 'https://cdn.jsdelivr.net/gh/RealMhero/atk-th-s1@main/';
export const DUNGEON_AUDIO_BASE_URL = 'https://raw.githubusercontent.com/RealMhero/Aetherknight1.1.5/main/';
export const DUNGEON_AUDIO_CDN_BASE_URL = 'https://cdn.jsdelivr.net/gh/RealMhero/Aetherknight1.1.5@main/';
const AUDIO_PREFS_STORAGE_KEY = 'aetherknight_audio_mix_v1';
const MAX_CONCURRENT_SFX = 14;

export type SfxCategory =
  | 'movement'
  | 'attack'
  | 'skill'
  | 'hit'
  | 'monster'
  | 'vocal'
  | 'system';

const SFX_CATEGORY_MAP: Record<SfxKey, SfxCategory> = {
  bow_draw_single: 'attack',
  bow_quick_release: 'attack',
  bow_normal_shot: 'attack',
  bow_crit_shot: 'attack',
  dual_sword_crit_slash: 'attack',
  dual_sword_slash_fast: 'attack',
  slash_combo_double: 'attack',
  mage_orb_basic_1: 'attack',
  mage_orb_basic_2: 'attack',

  bow_volley_burst: 'skill',
  bow_wind_charge: 'skill',
  bow_lightning_charge: 'skill',
  bow_lightning_arrow: 'skill',
  bow_starlight_burst: 'skill',
  bow_phoenix_strike: 'skill',
  bow_apocalypse_storm: 'skill',
  bow_heavy_crit: 'skill',
  slam_heavy_echo: 'skill',
  vfx_sprite_burst: 'skill',
  lightning_strike_bolt: 'skill',
  lightning_storm_heavy: 'skill',
  mage_purple_aura: 'skill',
  mage_tempest_ring: 'skill',
  mage_violet_nova: 'skill',
  mage_chain_spark: 'skill',
  mage_lightning_storm: 'skill',
  transform_demonic: 'skill',
  knight_skill_burst: 'skill',
  elf_skill_burst: 'skill',

  bow_normal_hit: 'hit',
  bow_crit_hit: 'hit',
  dual_sword_crit_strike: 'hit',
  slash_thud_short_1: 'hit',
  thud_heavy_pulse: 'hit',
  impact_snap_hit: 'hit',
  boss_hit_heavy: 'hit',

  boss_slam_impact: 'monster',
  monster_skill_roar: 'monster',
  monster_roar_deep: 'monster',
  death_monster_groan: 'monster',
  death_insect: 'monster',
  death_undead: 'monster',
  death_demon: 'monster',
  death_boss_beast: 'monster',
  death_boss_insect: 'monster',
  death_boss_demon: 'monster',
  death_boss_king: 'monster',

  skill_shout_fierce: 'vocal',
  shout_rage_short: 'vocal',
  female_vocal_short: 'vocal',
  female_vocal_fierce: 'vocal',

  run_stone_floor: 'movement',
  run_grass_soft: 'movement',
  slide_dash_scuff: 'movement',

  pickup_item_general: 'system',
  pickup_item_equip: 'system',
  level_up_fanfare: 'system',
};

const CATEGORY_MAX_CONCURRENT: Record<SfxCategory, number> = {
  movement: 1,
  attack: 4,
  skill: 6,
  hit: 3,
  monster: 2,
  vocal: 1,
  system: 2,
};

const CATEGORY_MIN_INTERVAL_MS: Record<SfxCategory, number> = {
  movement: 110,
  attack: 30,
  skill: 20,
  hit: 45,
  monster: 100,
  vocal: 0,
  system: 50,
};

interface ActiveSfxVoice {
  src: AudioBufferSourceNode;
  gain: GainNode;
  category: SfxCategory;
  key: SfxKey;
  startedAt: number;
  stopping: boolean;
}

export const VOCAL_SFX_KEYS: ReadonlySet<SfxKey> = new Set<SfxKey>([
  'skill_shout_fierce',
  'shout_rage_short',
  'female_vocal_short',
  'female_vocal_fierce',
]);

export function encodeAudioFileUrl(baseUrl: string, fileName: string): string {
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return `${normalizedBase}${encodeURIComponent(fileName)}`;
}

export const AUDIO_FILE_NAMES: Record<AudioKey, string> = {
  // Elf Bow
  bow_draw_single: 'audio-Dark-fantasy-MMORPG-bow-SFX-taut-string-pull-singl.mp3',
  bow_quick_release: 'audio-Taut-bowstring-release-with-fast-arrow-whistle-and.mp3',
  bow_volley_burst: 'audio-Dark-fantasy-MMORPG-bow-SFX-rapid-burst-of-three-c.mp3',
  bow_wind_charge: 'audio-Dark-fantasy-MMORPG-bow-SFX-swirling-gale-wind-bui.mp3',
  bow_lightning_charge: 'audio-High-voltage-electric-aura-charge-rising-into-shar.mp3',
  bow_lightning_arrow: 'audio-Dark-fantasy-MMORPG-bow-SFX-high-voltage-electric-.mp3',
  bow_starlight_burst: 'audio-Bright-magical-crystal-resonance-chime-with-shimme.mp3',
  bow_phoenix_strike: 'audio-Dark-fantasy-MMORPG-bow-SFX-fierce-fiery-whoosh-an.mp3',
  bow_apocalypse_storm: 'audio-Dark-fantasy-MMORPG-ultimate-bow-SFX-majestic-radi.mp3',
  bow_normal_shot: 'audio-Crisp-wooden-bowstring-snap-and-fast-clean-arrow-w.mp3',
  bow_normal_hit: 'audio-Sharp-arrow-thud-hitting-target-with-crisp-wood-an.mp3',
  bow_crit_shot: 'audio-High-velocity-bowstring-twang-with-razor-sharp-whi.mp3',
  bow_crit_hit: 'audio-Piercing-critical-arrow-impact-with-sharp-metallic.mp3',
  bow_heavy_crit: 'audio-Devastating-heavy-bow-release-with-sonic-air-burst.mp3',
  // Dual Sword & Combat
  dual_sword_crit_slash: 'audio-Devastating-critical-sword-slash-with-razor-sharp-.mp3',
  dual_sword_crit_strike: 'audio-Brutal-critical-blade-strike-with-piercing-steel-f.mp3',
  dual_sword_slash_fast: 'audio-Fast-dual-steel-sword-cross-slash-sharp-metallic-w.mp3',
  slash_thud_short_1: 'audio-Short-punchy-steel-sword-slash-paired-with-a-fierc.mp3',
  slash_combo_double: 'audio-Three-distinct-consecutive-heavy-thudding-sword-sl.mp3',
  thud_heavy_pulse: 'audio-Heavy-medieval-stone-and-iron-latch-sliding-open-w.mp3',
  impact_snap_hit: 'audio-Fast-short-blade-swing-and-raw-guttural-warrior-sh.mp3',
  slam_heavy_echo: 'audio-Three-hit-heavy-blunt-sword-slams-with-three-varie.mp3',
  vfx_sprite_burst: 'audio-Dark-fantasy-game-VFX-sprite-sheet-on-pure-solid-b (1).mp3',
  // Lightning, Mage, Transform & Boss (100% from RealMhero/atk-th-s1)
  lightning_strike_bolt: 'audio-Sharp-lightning-bolt-strike-with-high-voltage-crac.mp3',
  lightning_storm_heavy: 'audio-Fierce-lightning-storm-barrage-with-crackling-elec.mp3',
  mage_orb_basic_1: 'audio-Aggressive-dark-fantasy-MMORPG-magic-orb-basic-att.mp3',
  mage_orb_basic_2: 'audio-Aggressive-dark-fantasy-MMORPG-magic-orb-basic-att (1).mp3',
  mage_purple_aura: 'audio-Dark-fantasy-purple-lightning-aura-hum-and-crackle.mp3',
  mage_tempest_ring: 'audio-Expanding-lightning-shockwave-ring-around-caster-f.mp3',
  mage_violet_nova: 'audio-Explosive-dark-purple-energy-nova-burst-intense-ch.mp3',
  mage_chain_spark: 'audio-Fierce-chain-lightning-arc-sound-effect-rapid-snap.mp3',
  mage_lightning_storm: 'audio-Massive-multi-bolt-lightning-storm-crashing-around.mp3',
  transform_demonic: 'audio--Dark-fantasy-MMORPG-demonic-transformation-sound-.mp3',
  knight_skill_burst: 'audio-Square-dark-fantasy-MMORPG-UI-skill-icon-for-a-Kni.mp3',
  elf_skill_burst: 'audio-Square-dark-fantasy-MMORPG-UI-skill-icon-for-an-El.mp3',
  boss_slam_impact: 'audio-Three-hit-heavy-blunt-sword-slams-with-three-varie.mp3',
  boss_hit_heavy: 'audio-Brutal-critical-blade-strike-with-piercing-steel-f.mp3',
  // Vocals & Monster
  skill_shout_fierce: 'audio-Fierce-aggressive-male-warrior-battle-shout-when-u.mp3',
  shout_rage_short: 'audio-Short-sharp-aggressive-combat-shout-when-casting-a.mp3',
  female_vocal_short: 'audio-Female-dark-fantasy-ranger-powerful-battle-cry-bol.mp3',
  female_vocal_fierce: 'audio-Female-dark-fantasy-ranger-powerful-battle-cry-bol.mp3',
  monster_skill_roar: 'audio-Intense-guttural-combat-yell-and-fierce-war-cry-du.mp3',
  monster_roar_deep: 'audio-Pained-wild-beast-dying-growl-fading-into-heavy-bo.mp3',
  // Monster & Boss Death
  death_monster_groan: 'audio-Pained-monster-dying-groan-fading-into-heavy-body-.mp3',
  death_insect: 'audio-Grotesque-giant-insect-death-sound-with-chitin-cru.mp3',
  death_undead: 'audio-Hollow-undead-death-sound-with-dry-rattling-bones-.mp3',
  death_demon: 'audio-Fierce-demon-dying-roar-with-dark-energy-hiss-gutt.mp3',
  death_boss_beast: 'audio-Massive-ferocious-beast-boss-dying-roar-echoing-wi.mp3',
  death_boss_insect: 'audio-Colossal-insect-boss-death-sound-with-heavy-carapa.mp3',
  death_boss_demon: 'audio-Towering-demon-lord-boss-dying-bellow-with-dark-he.mp3',
  death_boss_king: 'audio-Royal-king-boss-final-defeat-sound-with-heavy-armo.mp3',
  // Movement
  run_stone_floor: 'audio-Fast-running-footsteps-on-hard-stone-dungeon-floor.mp3',
  run_grass_soft: 'audio-Fast-running-footsteps-on-lush-grass-and-soft-soil.mp3',
  slide_dash_scuff: 'audio-Dynamic-forward-combat-slide-on-stone-dungeon-floo.mp3',
  // System & Items
  pickup_item_general: 'audio-Crisp-light-pouch-grab-with-subtle-coin-clink-and-.mp3',
  pickup_item_equip: 'audio-Heavy-metallic-armor-and-steel-weapon-clatter-when.mp3',
  level_up_fanfare: 'audio-Heroic-brass-and-shimmering-bell-chime-with-warm-e.mp3',
  // BGM
  bgm_tree_village: 'audio-Light-inspiring-medieval-knight-village-BGM-warm-a.mp3',
  bgm_knight_village: 'audio-Light-inspiring-medieval-knight-village-BGM-warm-a.mp3',
  bgm_forest_arena: 'audio-Tense-dark-fantasy-forest-battleground-BGM-low-omi.mp3',
  bgm_demon_cave: 'audio-Dark-fantasy-demon-cavern-BGM-deep-resonant-sub-ba.mp3',
  bgm_graveyard: 'audio-Haunting-dark-fantasy-graveyard-BGM-eerie-pipe-org.mp3',
  bgm_pharaoh_temple: 'audio-Menacing-cursed-pharaoh-sanctuary-battle-BGM-drama.mp3',
  bgm_dungeon_wave: 'audio-Dark-fantasy-action-MMORPG-battle-music-fast-drivi.mp3',
  bgm_dungeon_miniboss: 'audio-Dark-fantasy-mini-boss-theme-heavy-anvil-impacts-l.mp3',
  bgm_dungeon_finalboss: 'audio-Epic-dark-fantasy-demon-lord-boss-music-thunderous.mp3',
};

const DUNGEON_BGM_KEYS: ReadonlySet<BgmKey> = new Set<BgmKey>([
  'bgm_dungeon_wave',
  'bgm_dungeon_miniboss',
  'bgm_dungeon_finalboss',
]);

/**
 * Single centralized audio URL table (uses encodeURIComponent only on file names after AUDIO_BASE_URL).
 */
export const AUDIO_LINKS: Record<AudioKey, string> = (
  Object.keys(AUDIO_FILE_NAMES) as AudioKey[]
).reduce(
  (acc, key) => {
    const base = DUNGEON_BGM_KEYS.has(key as BgmKey) ? DUNGEON_AUDIO_BASE_URL : AUDIO_BASE_URL;
    acc[key] = encodeAudioFileUrl(base, AUDIO_FILE_NAMES[key]);
    return acc;
  },
  {} as Record<AudioKey, string>,
);

interface DefineSfxConfig {
  minIntervalMs?: number;
  fadeInSec?: number;
  fadeOutSec?: number;
  offset?: number;
  duration?: number;
  slices?: ReadonlyArray<SfxSlice>;
  isVocal?: boolean;
}

function defineSfx(
  key: SfxKey,
  defaultVolume: number,
  pitchRange: readonly [number, number],
  config?: DefineSfxConfig,
): SfxDefinition {
  const fileName = AUDIO_FILE_NAMES[key];
  return {
    fileName,
    url: AUDIO_LINKS[key],
    fallbackUrl: encodeAudioFileUrl(AUDIO_CDN_BASE_URL, fileName),
    defaultVolume,
    pitchRange,
    minIntervalMs: config?.minIntervalMs,
    fadeInSec: config?.fadeInSec,
    fadeOutSec: config?.fadeOutSec,
    offset: config?.offset,
    duration: config?.duration,
    slices: config?.slices,
    isVocal: config?.isVocal ?? VOCAL_SFX_KEYS.has(key),
  };
}

function defineBgm(
  key: BgmKey,
  defaultVolume = 0.4,
  sync?: { bpm?: number; offsetSec?: number },
): BgmDefinition {
  const fileName = AUDIO_FILE_NAMES[key];
  const fallbackBase = DUNGEON_BGM_KEYS.has(key) ? DUNGEON_AUDIO_CDN_BASE_URL : AUDIO_CDN_BASE_URL;
  return {
    fileName,
    url: AUDIO_LINKS[key],
    fallbackUrl: encodeAudioFileUrl(fallbackBase, fileName),
    defaultVolume,
    bpm: sync?.bpm,
    offsetSec: sync?.offsetSec,
  };
}

const PITCH_VARIED: readonly [number, number] = [0.93, 1.07];
const PITCH_STEADY: readonly [number, number] = [0.97, 1.03];

export const SFX_MANIFEST: Record<SfxKey, SfxDefinition> = {
  // === 1. หมวดธนู (Bow SFX) — trimmed to zero leading lag ===
  bow_draw_single: defineSfx(
    'bow_draw_single',
    0.72,
    PITCH_VARIED,
    { minIntervalMs: 45, offset: 0.04, duration: 0.28, fadeInSec: 0.003, fadeOutSec: 0.025 },
  ),
  bow_quick_release: defineSfx(
    'bow_quick_release',
    0.78,
    PITCH_VARIED,
    { minIntervalMs: 45, offset: 0.03, duration: 0.34, fadeInSec: 0.003, fadeOutSec: 0.03 },
  ),
  bow_volley_burst: defineSfx(
    'bow_volley_burst',
    0.82,
    PITCH_VARIED,
    { minIntervalMs: 55, offset: 0.02, duration: 0.56, fadeInSec: 0.003, fadeOutSec: 0.038 },
  ),
  bow_wind_charge: defineSfx(
    'bow_wind_charge',
    0.78,
    PITCH_VARIED,
    { minIntervalMs: 90, offset: 0.04, duration: 0.72, fadeInSec: 0.006, fadeOutSec: 0.05 },
  ),
  bow_lightning_charge: defineSfx(
    'bow_lightning_charge',
    0.8,
    PITCH_VARIED,
    { minIntervalMs: 90, offset: 0.04, duration: 0.64, fadeInSec: 0.005, fadeOutSec: 0.045 },
  ),
  bow_lightning_arrow: defineSfx(
    'bow_lightning_arrow',
    0.86,
    PITCH_VARIED,
    { minIntervalMs: 65, offset: 0.03, duration: 0.68, fadeInSec: 0.003, fadeOutSec: 0.045 },
  ),
  bow_starlight_burst: defineSfx(
    'bow_starlight_burst',
    0.84,
    PITCH_VARIED,
    { minIntervalMs: 70, offset: 0.02, duration: 0.78, fadeInSec: 0.004, fadeOutSec: 0.055 },
  ),
  bow_phoenix_strike: defineSfx(
    'bow_phoenix_strike',
    0.9,
    PITCH_VARIED,
    { minIntervalMs: 110, offset: 0.04, duration: 0.92, fadeInSec: 0.005, fadeOutSec: 0.06 },
  ),
  bow_apocalypse_storm: defineSfx(
    'bow_apocalypse_storm',
    0.92,
    PITCH_STEADY,
    { minIntervalMs: 120, offset: 0.04, duration: 1.35, fadeInSec: 0.006, fadeOutSec: 0.08 },
  ),
  bow_normal_shot: defineSfx(
    'bow_normal_shot',
    0.74,
    PITCH_VARIED,
    { minIntervalMs: 45, offset: 0.22, duration: 0.24, fadeInSec: 0.003, fadeOutSec: 0.028 },
  ),
  bow_normal_hit: defineSfx(
    'bow_normal_hit',
    0.76,
    PITCH_VARIED,
    { minIntervalMs: 35, offset: 0.0, duration: 0.34, fadeInSec: 0.002, fadeOutSec: 0.035 },
  ),
  bow_crit_shot: defineSfx(
    'bow_crit_shot',
    0.8,
    PITCH_VARIED,
    { minIntervalMs: 45, offset: 0.34, duration: 0.34, fadeInSec: 0.003, fadeOutSec: 0.032 },
  ),
  bow_crit_hit: defineSfx(
    'bow_crit_hit',
    0.84,
    PITCH_VARIED,
    { minIntervalMs: 35, offset: 0.27, duration: 0.38, fadeInSec: 0.003, fadeOutSec: 0.035 },
  ),
  bow_heavy_crit: defineSfx(
    'bow_heavy_crit',
    0.88,
    PITCH_VARIED,
    { minIntervalMs: 60, offset: 0.58, duration: 0.54, fadeInSec: 0.004, fadeOutSec: 0.045 },
  ),

  // === 2. หมวดฟันดาบและการโจมตี (Sword & Combat SFX) — matched to 0.48–0.64s swing durations ===
  dual_sword_crit_slash: defineSfx(
    'dual_sword_crit_slash',
    0.84,
    PITCH_VARIED,
    { minIntervalMs: 55, offset: 0.31, duration: 0.58, fadeInSec: 0.004, fadeOutSec: 0.045 },
  ),
  dual_sword_crit_strike: defineSfx(
    'dual_sword_crit_strike',
    0.85,
    PITCH_VARIED,
    { minIntervalMs: 40, offset: 0.21, duration: 0.42, fadeInSec: 0.003, fadeOutSec: 0.035 },
  ),
  dual_sword_slash_fast: defineSfx(
    'dual_sword_slash_fast',
    0.74,
    PITCH_VARIED,
    { minIntervalMs: 50, offset: 0.12, duration: 0.44, fadeInSec: 0.003, fadeOutSec: 0.035 },
  ),
  slash_thud_short_1: defineSfx(
    'slash_thud_short_1',
    0.72,
    PITCH_VARIED,
    { minIntervalMs: 35, offset: 0.08, duration: 0.36, fadeInSec: 0.003, fadeOutSec: 0.035 },
  ),
  slash_combo_double: defineSfx(
    'slash_combo_double',
    0.78,
    PITCH_VARIED,
    {
      minIntervalMs: 60,
      fadeInSec: 0.004,
      fadeOutSec: 0.04,
      slices: [
        { offset: 0.02, duration: 0.43 },
        { offset: 1.0, duration: 0.38 },
        { offset: 1.94, duration: 0.44 },
      ],
    },
  ),
  thud_heavy_pulse: defineSfx(
    'thud_heavy_pulse',
    0.8,
    PITCH_VARIED,
    { minIntervalMs: 55, offset: 1.28, duration: 0.34, fadeInSec: 0.004, fadeOutSec: 0.04 },
  ),
  impact_snap_hit: defineSfx(
    'impact_snap_hit',
    0.75,
    PITCH_VARIED,
    {
      minIntervalMs: 40,
      fadeInSec: 0.003,
      fadeOutSec: 0.028,
      slices: [
        { offset: 0.02, duration: 0.24 },
        { offset: 0.32, duration: 0.2 },
      ],
    },
  ),
  slam_heavy_echo: defineSfx(
    'slam_heavy_echo',
    0.88,
    PITCH_VARIED,
    {
      minIntervalMs: 90,
      fadeInSec: 0.003,
      fadeOutSec: 0.048,
      slices: [
        { offset: 0.72, duration: 0.56 },
        { offset: 1.62, duration: 0.56 },
      ],
    },
  ),
  vfx_sprite_burst: defineSfx(
    'vfx_sprite_burst',
    0.8,
    PITCH_VARIED,
    { minIntervalMs: 75, offset: 0.02, duration: 0.65, fadeInSec: 0.004, fadeOutSec: 0.05 },
  ),

  // === 3. หมวดสกิลสายฟ้า เมจ แปลงร่าง และบอส (Lightning, Mage & Boss SFX) ===
  lightning_strike_bolt: defineSfx(
    'lightning_strike_bolt',
    0.82,
    PITCH_VARIED,
    { minIntervalMs: 55, offset: 0.10, duration: 0.78, fadeInSec: 0.004, fadeOutSec: 0.055 },
  ),
  lightning_storm_heavy: defineSfx(
    'lightning_storm_heavy',
    0.86,
    PITCH_VARIED,
    { minIntervalMs: 110, offset: 0.04, duration: 1.35, fadeInSec: 0.006, fadeOutSec: 0.08 },
  ),
  mage_orb_basic_1: defineSfx(
    'mage_orb_basic_1',
    0.80,
    PITCH_VARIED,
    { minIntervalMs: 65, offset: 0.02, duration: 0.42, fadeInSec: 0.004, fadeOutSec: 0.035 },
  ),
  mage_orb_basic_2: defineSfx(
    'mage_orb_basic_2',
    0.80,
    PITCH_VARIED,
    { minIntervalMs: 65, offset: 0.02, duration: 0.42, fadeInSec: 0.004, fadeOutSec: 0.035 },
  ),
  mage_purple_aura: defineSfx(
    'mage_purple_aura',
    0.76,
    PITCH_STEADY,
    { minIntervalMs: 100, offset: 0.03, duration: 0.72, fadeInSec: 0.006, fadeOutSec: 0.06 },
  ),
  mage_tempest_ring: defineSfx(
    'mage_tempest_ring',
    0.86,
    PITCH_VARIED,
    { minIntervalMs: 90, offset: 0.02, duration: 0.88, fadeInSec: 0.005, fadeOutSec: 0.065 },
  ),
  mage_violet_nova: defineSfx(
    'mage_violet_nova',
    0.90,
    PITCH_STEADY,
    { minIntervalMs: 110, offset: 0.02, duration: 1.15, fadeInSec: 0.005, fadeOutSec: 0.075 },
  ),
  mage_chain_spark: defineSfx(
    'mage_chain_spark',
    0.86,
    PITCH_VARIED,
    { minIntervalMs: 80, offset: 0.02, duration: 0.78, fadeInSec: 0.004, fadeOutSec: 0.055 },
  ),
  mage_lightning_storm: defineSfx(
    'mage_lightning_storm',
    0.92,
    PITCH_STEADY,
    { minIntervalMs: 130, offset: 0.02, duration: 1.45, fadeInSec: 0.006, fadeOutSec: 0.09 },
  ),
  transform_demonic: defineSfx(
    'transform_demonic',
    0.92,
    PITCH_STEADY,
    { minIntervalMs: 250, offset: 0.02, duration: 1.55, fadeInSec: 0.006, fadeOutSec: 0.1 },
  ),
  knight_skill_burst: defineSfx(
    'knight_skill_burst',
    0.84,
    PITCH_VARIED,
    { minIntervalMs: 80, offset: 0.02, duration: 0.68, fadeInSec: 0.004, fadeOutSec: 0.05 },
  ),
  elf_skill_burst: defineSfx(
    'elf_skill_burst',
    0.84,
    PITCH_VARIED,
    { minIntervalMs: 80, offset: 0.02, duration: 0.68, fadeInSec: 0.004, fadeOutSec: 0.05 },
  ),
  boss_slam_impact: defineSfx(
    'boss_slam_impact',
    0.9,
    PITCH_VARIED,
    {
      minIntervalMs: 120,
      fadeInSec: 0.003,
      fadeOutSec: 0.05,
      slices: [
        { offset: 0.72, duration: 0.62 },
        { offset: 1.62, duration: 0.6 },
      ],
    },
  ),
  boss_hit_heavy: defineSfx(
    'boss_hit_heavy',
    0.84,
    PITCH_VARIED,
    { minIntervalMs: 50, offset: 0.21, duration: 0.44, fadeInSec: 0.003, fadeOutSec: 0.035 },
  ),

  // === 4. หมวดเสียงตะโกนตัวละครและมอนสเตอร์ (Vocals & Monster SFX) ===
  skill_shout_fierce: defineSfx(
    'skill_shout_fierce',
    0.78,
    PITCH_VARIED,
    { minIntervalMs: 1800, offset: 0.02, duration: 0.88, fadeInSec: 0.006, fadeOutSec: 0.06, isVocal: true },
  ),
  shout_rage_short: defineSfx(
    'shout_rage_short',
    0.76,
    PITCH_VARIED,
    { minIntervalMs: 1300, offset: 0.0, duration: 0.34, fadeInSec: 0.003, fadeOutSec: 0.03, isVocal: true },
  ),
  female_vocal_short: defineSfx(
    'female_vocal_short',
    0.76,
    PITCH_VARIED,
    { minIntervalMs: 1300, offset: 0.06, duration: 0.36, fadeInSec: 0.004, fadeOutSec: 0.035, isVocal: true },
  ),
  female_vocal_fierce: defineSfx(
    'female_vocal_fierce',
    0.82,
    PITCH_VARIED,
    { minIntervalMs: 1900, offset: 0.02, duration: 1.05, fadeInSec: 0.006, fadeOutSec: 0.065, isVocal: true },
  ),
  monster_skill_roar: defineSfx(
    'monster_skill_roar',
    0.78,
    PITCH_VARIED,
    { minIntervalMs: 260, offset: 0.35, duration: 1.15, fadeInSec: 0.008, fadeOutSec: 0.07 },
  ),
  monster_roar_deep: defineSfx(
    'monster_roar_deep',
    0.8,
    PITCH_VARIED,
    { minIntervalMs: 320, offset: 0.11, duration: 1.05, fadeInSec: 0.006, fadeOutSec: 0.06 },
  ),

  // === 5. หมวดเสียงตายมอนสเตอร์และบอส (Monster & Boss Death SFX) ===
  death_monster_groan: defineSfx(
    'death_monster_groan',
    0.82,
    PITCH_VARIED,
    { minIntervalMs: 70, offset: 0.08, duration: 1.25, fadeInSec: 0.005, fadeOutSec: 0.065 },
  ),
  death_insect: defineSfx(
    'death_insect',
    0.82,
    PITCH_VARIED,
    { minIntervalMs: 70, offset: 0.79, duration: 1.18, fadeInSec: 0.005, fadeOutSec: 0.06 },
  ),
  death_undead: defineSfx(
    'death_undead',
    0.82,
    PITCH_VARIED,
    { minIntervalMs: 70, offset: 0.67, duration: 1.15, fadeInSec: 0.005, fadeOutSec: 0.06 },
  ),
  death_demon: defineSfx(
    'death_demon',
    0.82,
    PITCH_VARIED,
    { minIntervalMs: 70, offset: 0.49, duration: 1.55, fadeInSec: 0.005, fadeOutSec: 0.07 },
  ),
  death_boss_beast: defineSfx(
    'death_boss_beast',
    0.92,
    PITCH_STEADY,
    { minIntervalMs: 250, offset: 0.43, duration: 2.35, fadeInSec: 0.008, fadeOutSec: 0.12 },
  ),
  death_boss_insect: defineSfx(
    'death_boss_insect',
    0.92,
    PITCH_STEADY,
    { minIntervalMs: 250, offset: 0.04, duration: 2.25, fadeInSec: 0.006, fadeOutSec: 0.1 },
  ),
  death_boss_demon: defineSfx(
    'death_boss_demon',
    0.92,
    PITCH_STEADY,
    { minIntervalMs: 250, offset: 0.08, duration: 2.45, fadeInSec: 0.006, fadeOutSec: 0.12 },
  ),
  death_boss_king: defineSfx(
    'death_boss_king',
    0.94,
    PITCH_STEADY,
    { minIntervalMs: 250, offset: 0.28, duration: 2.05, fadeInSec: 0.006, fadeOutSec: 0.1 },
  ),

  // === 6. หมวดการเคลื่อนที่ (Movement & Slide SFX) — individual stride bursts & 0.48s slide ===
  run_stone_floor: defineSfx(
    'run_stone_floor',
    0.46,
    PITCH_VARIED,
    {
      minIntervalMs: 145,
      fadeInSec: 0.003,
      fadeOutSec: 0.035,
      slices: [
        { offset: 0.49, duration: 0.2 },
        { offset: 1.11, duration: 0.19 },
        { offset: 1.41, duration: 0.16 },
        { offset: 1.73, duration: 0.19 },
        { offset: 2.05, duration: 0.19 },
        { offset: 2.35, duration: 0.2 },
        { offset: 2.71, duration: 0.18 },
      ],
    },
  ),
  run_grass_soft: defineSfx(
    'run_grass_soft',
    0.44,
    PITCH_VARIED,
    {
      minIntervalMs: 145,
      fadeInSec: 0.004,
      fadeOutSec: 0.035,
      slices: [
        { offset: 1.47, duration: 0.19 },
        { offset: 1.81, duration: 0.2 },
        { offset: 2.19, duration: 0.18 },
        { offset: 2.55, duration: 0.16 },
        { offset: 2.91, duration: 0.16 },
        { offset: 3.27, duration: 0.14 },
      ],
    },
  ),
  slide_dash_scuff: defineSfx(
    'slide_dash_scuff',
    0.72,
    PITCH_VARIED,
    { minIntervalMs: 420, offset: 0.43, duration: 0.46, fadeInSec: 0.008, fadeOutSec: 0.055 },
  ),

  // === 7. หมวดไอเทมและอัปเลเวล (Item & System SFX) ===
  pickup_item_general: defineSfx(
    'pickup_item_general',
    0.72,
    PITCH_VARIED,
    { minIntervalMs: 55, offset: 0.0, duration: 0.48, fadeInSec: 0.002, fadeOutSec: 0.03 },
  ),
  pickup_item_equip: defineSfx(
    'pickup_item_equip',
    0.88,
    PITCH_STEADY,
    { minIntervalMs: 120, offset: 0.59, duration: 0.4, fadeInSec: 0.003, fadeOutSec: 0.035 },
  ),
  level_up_fanfare: defineSfx(
    'level_up_fanfare',
    0.92,
    PITCH_STEADY,
    { minIntervalMs: 350, offset: 0.0, duration: 1.65, fadeInSec: 0.004, fadeOutSec: 0.08 },
  ),
};

export const BGM_MANIFEST: Record<BgmKey, BgmDefinition> = {
  bgm_tree_village: defineBgm('bgm_tree_village', 0.4),
  bgm_knight_village: defineBgm('bgm_knight_village', 0.4),
  bgm_forest_arena: defineBgm('bgm_forest_arena', 0.4),
  bgm_demon_cave: defineBgm('bgm_demon_cave', 0.4),
  bgm_graveyard: defineBgm('bgm_graveyard', 0.4),
  bgm_pharaoh_temple: defineBgm('bgm_pharaoh_temple', 0.4),
  bgm_dungeon_wave: defineBgm('bgm_dungeon_wave', 0.42, { bpm: 138, offsetSec: 0.12 }),
  bgm_dungeon_miniboss: defineBgm('bgm_dungeon_miniboss', 0.46, { bpm: 124, offsetSec: 0.18 }),
  bgm_dungeon_finalboss: defineBgm('bgm_dungeon_finalboss', 0.5, { bpm: 146, offsetSec: 0.22 }),
};

export const ALL_SFX_KEYS = Object.keys(SFX_MANIFEST) as SfxKey[];
export const ALL_BGM_KEYS = Object.keys(BGM_MANIFEST) as BgmKey[];

export function getMonsterDeathSfxKey(kind: MonsterKind | undefined, isBoss: boolean): SfxKey {
  if (isBoss) {
    switch (kind) {
      case 'lv18_panther_boss':
        return 'death_boss_beast';
      case 'lv31_worm_boss':
        return 'death_boss_insect';
      case 'lv50_red_giant_boss':
        return 'death_boss_demon';
      case 'lv60_pharaoh_boss':
      case 'lv100_summit_raid_boss':
        return 'death_boss_king';
      case 'lv90_ice_titan_boss':
        return 'death_boss_demon';
      default:
        return 'death_boss_demon';
    }
  }
  switch (kind) {
    case 'lv3_deer':
    case 'lv5_fierce_deer':
    case 'lv6_wolf':
    case 'lv9_alpha_wolf':
    case 'lv11_bear':
    case 'lv15_black_bear':
    case 'lv72_frost_wolf':
    case 'lv78_ice_bear':
      return 'death_monster_groan';
    case 'lv23_spider':
    case 'lv26_serpent':
      return 'death_insect';
    case 'lv33_skeleton':
    case 'lv37_shaman':
    case 'lv44_spirit':
    case 'lv51_pharaoh_guard':
    case 'lv54_pharaoh_warden':
    case 'lv84_frost_knight':
      return 'death_undead';
    default:
      return 'death_demon';
  }
}

interface ActiveBgmTrack {
  key: BgmKey;
  audio: HTMLAudioElement;
  baseVolume: number;
  sourceNode: MediaElementAudioSourceNode | null;
  trackGain: GainNode | null;
  fadeTimer: number | null;
  stopped: boolean;
}

function clamp01(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(1, value));
}

export class SoundManager {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private sfxBusGain: GainNode | null = null;
  private vocalBusGain: GainNode | null = null;
  private bgmBusGain: GainNode | null = null;

  private buffers = new Map<SfxKey, AudioBuffer>();
  private rawBuffers = new Map<SfxKey, ArrayBuffer>();
  private loadingPromises = new Map<SfxKey, Promise<AudioBuffer | null>>();
  private failedKeys = new Set<SfxKey>();
  private linkStatuses = new Map<AudioKey, AudioLinkLoadStatus>();
  private lastPlayedAt = new Map<SfxKey, number>();
  private lastCategoryPlayedAt = new Map<SfxCategory, number>();
  private lastSliceIndex = new Map<SfxKey, number>();

  private activeSfxVoices = new Set<ActiveSfxVoice>();
  private activeVocalSource: AudioBufferSourceNode | null = null;
  private lastVocalAt: Record<'short' | 'fierce', number> = { short: 0, fierce: 0 };
  private scheduledTimers = new Set<number>();
  private vanishNoiseBuffer: AudioBuffer | null = null;
  private lastMageBlinkAt = 0;

  private activeBgm: ActiveBgmTrack | null = null;
  private pendingBgm: { key: BgmKey; volume: number } | null = null;

  private unlocked = false;
  private preloadStarted = false;
  private listenersBound = false;
  private wasPlayingBgmBeforeHide = false;
  private duckRestoreTimer: number | null = null;
  private bgmDuckFactor = 1.0;

  private _masterVolume = 0.9;
  private _bgmVolume = 0.4;
  private _sfxVolume = 0.9;
  private _muted = false;
  private _sfxMuted = false;
  private _vocalMuted = false;

  private subscribers = new Set<(settings: AudioMixSettings) => void>();

  constructor() {
    for (const k of ALL_SFX_KEYS) this.linkStatuses.set(k, 'idle');
    for (const k of ALL_BGM_KEYS) this.linkStatuses.set(k, 'idle');
    this.loadSavedMixSettings();
    this.bindFirstGestureUnlock();
    if (typeof window !== 'undefined') {
      // Pre-fetch raw MP3 bytes immediately so first in-game actions play with zero download lag
      window.setTimeout(() => {
        if (!this.preloadStarted) {
          void this.preloadAll();
        }
      }, 250);
    }
  }

  private loadSavedMixSettings(): void {
    if (typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(AUDIO_PREFS_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<AudioMixSettings>;
      this._masterVolume = clamp01(parsed.masterVolume, 0.9);
      this._bgmVolume = clamp01(parsed.bgmVolume, 0.4);
      this._sfxVolume = clamp01(parsed.sfxVolume, 0.9);
      this._muted = typeof parsed.muted === 'boolean' ? parsed.muted : false;
      this._sfxMuted = false;
      this._vocalMuted = false;
    } catch {
      // Ignore storage failures
    }
  }

  private persistMixSettings(): void {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(
        AUDIO_PREFS_STORAGE_KEY,
        JSON.stringify(this.getAudioSettings()),
      );
    } catch {
      // Ignore storage failures
    }
  }

  private emitAudioSettings(): void {
    const snap = this.getAudioSettings();
    for (const cb of this.subscribers) {
      try {
        cb(snap);
      } catch {
        // Ignore subscriber errors
      }
    }
  }

  public getAudioSettings(): AudioMixSettings {
    return {
      masterVolume: this._masterVolume,
      bgmVolume: this._bgmVolume,
      sfxVolume: this._sfxVolume,
      muted: this._muted,
      sfxMuted: this._sfxMuted,
      vocalMuted: this._vocalMuted,
    };
  }

  public subscribeAudioSettings(cb: (settings: AudioMixSettings) => void): () => void {
    this.subscribers.add(cb);
    cb(this.getAudioSettings());
    return () => {
      this.subscribers.delete(cb);
    };
  }

  public get masterVolume(): number {
    return this._masterVolume;
  }

  public set masterVolume(value: number) {
    this.setMasterVolume(value);
  }

  public get bgmVolume(): number {
    return this._bgmVolume;
  }

  public set bgmVolume(value: number) {
    this.setBgmVolume(value);
  }

  public get sfxVolume(): number {
    return this._sfxVolume;
  }

  public set sfxVolume(value: number) {
    this.setSfxVolume(value);
  }

  public get muted(): boolean {
    return this._muted;
  }

  public set muted(value: boolean) {
    this.setMuted(value);
  }

  public get sfxMuted(): boolean {
    return this._sfxMuted;
  }

  public set sfxMuted(value: boolean) {
    this.setSfxMuted(value);
  }

  public get vocalMuted(): boolean {
    return this._vocalMuted;
  }

  public set vocalMuted(value: boolean) {
    this.setVocalMuted(value);
  }

  public setMasterVolume(value: number): void {
    this._masterVolume = clamp01(value, this._masterVolume);
    this.syncMixerGains();
    this.persistMixSettings();
    this.emitAudioSettings();
  }

  public setBgmVolume(value: number): void {
    this._bgmVolume = clamp01(value, this._bgmVolume);
    this.syncMixerGains();
    this.persistMixSettings();
    this.emitAudioSettings();
  }

  public setSfxVolume(value: number): void {
    this._sfxVolume = clamp01(value, this._sfxVolume);
    this.syncMixerGains();
    this.persistMixSettings();
    this.emitAudioSettings();
  }

  public setMuted(value: boolean): void {
    this._muted = Boolean(value);
    this.syncMixerGains();
    this.persistMixSettings();
    this.emitAudioSettings();
  }

  public setSfxMuted(value: boolean): void {
    this._sfxMuted = Boolean(value);
    this.syncMixerGains();
    this.persistMixSettings();
    this.emitAudioSettings();
  }

  public setVocalMuted(value: boolean): void {
    this._vocalMuted = Boolean(value);
    if (this._vocalMuted && this.activeVocalSource) {
      try {
        this.activeVocalSource.stop();
      } catch {
        // Ignore already stopped source
      }
      this.activeVocalSource = null;
    }
    this.syncMixerGains();
    this.persistMixSettings();
    this.emitAudioSettings();
  }

  public toggleMute(): boolean {
    this.setMuted(!this._muted);
    return this._muted;
  }

  public toggleSfxMute(): boolean {
    this.setSfxMuted(!this._sfxMuted);
    return this._sfxMuted;
  }

  public toggleVocalMute(): boolean {
    this.setVocalMuted(!this._vocalMuted);
    return this._vocalMuted;
  }

  public applyMixSettings(next: Partial<AudioMixSettings>): void {
    let changed = false;
    if (next.masterVolume !== undefined) {
      const v = clamp01(next.masterVolume, this._masterVolume);
      if (v !== this._masterVolume) {
        this._masterVolume = v;
        changed = true;
      }
    }
    if (next.bgmVolume !== undefined) {
      const v = clamp01(next.bgmVolume, this._bgmVolume);
      if (v !== this._bgmVolume) {
        this._bgmVolume = v;
        changed = true;
      }
    }
    if (next.sfxVolume !== undefined) {
      const v = clamp01(next.sfxVolume, this._sfxVolume);
      if (v !== this._sfxVolume) {
        this._sfxVolume = v;
        changed = true;
      }
    }
    if (next.muted !== undefined) {
      const m = Boolean(next.muted);
      if (m !== this._muted) {
        this._muted = m;
        changed = true;
      }
    }
    if (next.sfxMuted !== undefined) {
      const sm = Boolean(next.sfxMuted);
      if (sm !== this._sfxMuted) {
        this._sfxMuted = sm;
        changed = true;
      }
    }
    if (next.vocalMuted !== undefined) {
      const vm = Boolean(next.vocalMuted);
      if (vm !== this._vocalMuted) {
        this._vocalMuted = vm;
        changed = true;
      }
    }
    if (!changed) return;
    this.syncMixerGains();
    this.persistMixSettings();
    this.emitAudioSettings();
  }

  private syncMixerGains(): void {
    if (this.ctx && this.masterGain && this.sfxBusGain && this.vocalBusGain && this.bgmBusGain) {
      try {
        const now = this.ctx.currentTime;
        this.masterGain.gain.setTargetAtTime(this._muted ? 0 : this._masterVolume, now, 0.02);
        this.sfxBusGain.gain.setTargetAtTime(this._sfxMuted ? 0 : this._sfxVolume, now, 0.02);
        this.vocalBusGain.gain.setTargetAtTime(this._vocalMuted ? 0 : this._sfxVolume, now, 0.02);
        this.bgmBusGain.gain.setTargetAtTime(this._bgmVolume * this.bgmDuckFactor, now, 0.03);
      } catch {
        // Ignore AudioContext state error
      }
    }

    const track = this.activeBgm;
    if (track && !track.stopped && !track.trackGain) {
      try {
        track.audio.volume = this._muted
          ? 0
          : Math.max(0, Math.min(1, track.baseVolume * this._bgmVolume * this.bgmDuckFactor * this._masterVolume));
      } catch {
        // Ignore HTMLAudioElement errors
      }
    }
  }

  public isUnlocked(): boolean {
    return this.unlocked;
  }

  public isLoaded(key: SfxKey): boolean {
    return this.buffers.has(key);
  }

  public getAudioLinkStatus(key: AudioKey): AudioLinkLoadStatus {
    return this.linkStatuses.get(key) ?? 'idle';
  }

  public getAllAudioLinkStatuses(): Record<AudioKey, { url: string; status: AudioLinkLoadStatus }> {
    const out = {} as Record<AudioKey, { url: string; status: AudioLinkLoadStatus }>;
    for (const key of Object.keys(AUDIO_LINKS) as AudioKey[]) {
      out[key] = {
        url: AUDIO_LINKS[key],
        status: this.linkStatuses.get(key) ?? 'idle',
      };
    }
    return out;
  }

  public getAudioLoadSummary(): AudioLoadSummary {
    let idle = 0;
    let loading = 0;
    let loaded = 0;
    let failed = 0;
    for (const status of this.linkStatuses.values()) {
      if (status === 'loaded') loaded++;
      else if (status === 'loading') loading++;
      else if (status === 'failed') failed++;
      else idle++;
    }
    return {
      total: this.linkStatuses.size,
      idle,
      loading,
      loaded,
      failed,
    };
  }

  public getCurrentBgmKey(): BgmKey | null {
    return this.activeBgm && !this.activeBgm.stopped
      ? this.activeBgm.key
      : (this.pendingBgm?.key ?? null);
  }

  private getOrCreateContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        this.ctx = new AudioCtx();
        // Transparent clean master limiter (zero distortion / zero WaveShaper coloring)
        const compressor = this.ctx.createDynamicsCompressor();
        compressor.threshold.value = -6;
        compressor.knee.value = 10;
        compressor.ratio.value = 3.0;
        compressor.attack.value = 0.004;
        compressor.release.value = 0.14;

        const masterGain = this.ctx.createGain();
        masterGain.gain.value = this._muted ? 0 : this._masterVolume;

        const sfxBusGain = this.ctx.createGain();
        sfxBusGain.gain.value = this._sfxMuted ? 0 : this._sfxVolume;

        const vocalBusGain = this.ctx.createGain();
        vocalBusGain.gain.value = this._vocalMuted ? 0 : this._sfxVolume;

        const bgmBusGain = this.ctx.createGain();
        bgmBusGain.gain.value = this._bgmVolume;

        sfxBusGain.connect(masterGain);
        vocalBusGain.connect(masterGain);
        bgmBusGain.connect(masterGain);
        masterGain.connect(compressor);
        compressor.connect(this.ctx.destination);

        this.compressor = compressor;
        this.masterGain = masterGain;
        this.sfxBusGain = sfxBusGain;
        this.vocalBusGain = vocalBusGain;
        this.bgmBusGain = bgmBusGain;
      } catch {
        this.ctx = null;
        return null;
      }
    }
    return this.ctx;
  }

  public getSynthBus(): { ctx: AudioContext; out: AudioNode; driveOut: AudioNode } | null {
    if (this._muted || this._sfxMuted || this._masterVolume <= 0.001 || this._sfxVolume <= 0.001) {
      return null;
    }
    const ctx = this.getOrCreateContext();
    if (!ctx) return null;
    if (ctx.state === 'suspended') {
      void this.unlock();
    }
    const cleanOut = this.sfxBusGain ?? this.masterGain ?? ctx.destination;
    return {
      ctx,
      out: cleanOut,
      driveOut: cleanOut,
    };
  }

  private bindFirstGestureUnlock(): void {
    if (this.listenersBound || typeof window === 'undefined') return;
    this.listenersBound = true;

    const events = ['pointerdown', 'touchstart', 'mousedown', 'click', 'keydown'] as const;
    const onGesture = () => {
      const stillNeedsAudio =
        !this.unlocked ||
        this.pendingBgm !== null ||
        Boolean(this.activeBgm && !this.activeBgm.stopped && this.activeBgm.audio.paused && !this._muted);
      if (!stillNeedsAudio) {
        for (const ev of events) {
          window.removeEventListener(ev, onGesture, true);
        }
        return;
      }
      void this.unlock().then((ok) => {
        if (
          ok &&
          this.pendingBgm === null &&
          (!this.activeBgm || this.activeBgm.stopped || !this.activeBgm.audio.paused)
        ) {
          for (const ev of events) {
            window.removeEventListener(ev, onGesture, true);
          }
        }
      });
    };

    for (const ev of events) {
      window.addEventListener(ev, onGesture, { capture: true, passive: true });
    }

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        this.handleVisibilityChange(document.hidden);
      });
    }
  }

  public handleVisibilityChange(hidden: boolean): void {
    if (hidden) {
      this.wasPlayingBgmBeforeHide = Boolean(
        this.activeBgm && !this.activeBgm.stopped && !this.activeBgm.audio.paused,
      );
      if (this.activeBgm && !this.activeBgm.stopped) {
        try {
          this.activeBgm.audio.pause();
        } catch {
          // Ignore pause errors
        }
      }
      if (this.ctx && this.ctx.state === 'running') {
        void this.ctx.suspend().catch(() => {});
      }
    } else {
      if (this.unlocked && this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      if (
        this.wasPlayingBgmBeforeHide &&
        this.activeBgm &&
        !this.activeBgm.stopped &&
        !this._muted
      ) {
        void this.activeBgm.audio.play().catch(() => {});
      }
      this.wasPlayingBgmBeforeHide = false;
    }
  }

  /**
   * Temporarily lowers BGM volume during big boss impacts/skills, then restores smoothly.
   */
  public duckBgm(duckRatio = 0.32, durationMs = 1100): void {
    if (typeof window === 'undefined') return;
    this.bgmDuckFactor = Math.max(0.1, Math.min(1, duckRatio));
    this.syncMixerGains();
    if (this.duckRestoreTimer !== null) {
      window.clearTimeout(this.duckRestoreTimer);
    }
    this.duckRestoreTimer = window.setTimeout(() => {
      this.duckRestoreTimer = null;
      this.bgmDuckFactor = 1.0;
      this.syncMixerGains();
    }, Math.max(200, Math.round(durationMs)));
  }

  public getBgmSyncInfo(key?: BgmKey): { bpm: number; offsetSec: number; currentTimeSec: number; beatIndex: number; timeToNextBeatSec: number } | null {
    const activeKey = key ?? this.getCurrentBgmKey();
    if (!activeKey) return null;
    const def = BGM_MANIFEST[activeKey];
    if (!def?.bpm || def.bpm <= 0) return null;
    const offsetSec = def.offsetSec ?? 0;
    const beatSec = 60 / def.bpm;
    const currentTimeSec =
      this.activeBgm && !this.activeBgm.stopped && this.activeBgm.key === activeKey
        ? this.activeBgm.audio.currentTime || 0
        : 0;
    const rel = Math.max(0, currentTimeSec - offsetSec);
    const beatIndex = Math.floor(rel / beatSec);
    const phase = (rel % beatSec) / beatSec;
    return {
      bpm: def.bpm,
      offsetSec,
      currentTimeSec,
      beatIndex,
      timeToNextBeatSec: Math.max(0, (1 - phase) * beatSec),
    };
  }

  public scheduleOnNextBeat(cb: () => void, maxWaitMs = 280): () => void {
    const sync = this.getBgmSyncInfo();
    const waitMs = sync
      ? Math.min(maxWaitMs, Math.max(0, Math.round(sync.timeToNextBeatSec * 1000)))
      : 0;
    if (waitMs <= 16 || typeof window === 'undefined') {
      cb();
      return () => {};
    }
    const id = window.setTimeout(() => {
      this.scheduledTimers.delete(id);
      cb();
    }, waitMs);
    this.scheduledTimers.add(id);
    return () => {
      if (this.scheduledTimers.delete(id)) {
        window.clearTimeout(id);
      }
    };
  }

  public getDiagnostics(): {
    unlocked: boolean;
    contextState: string;
    activeBgmKey: BgmKey | null;
    loadedSfx: number;
    totalSfx: number;
    failedSfx: number;
    activeVoices: number;
  } {
    return {
      unlocked: this.unlocked,
      contextState: this.ctx?.state ?? 'uninitialized',
      activeBgmKey: this.getCurrentBgmKey(),
      loadedSfx: this.buffers.size,
      totalSfx: ALL_SFX_KEYS.length,
      failedSfx: this.failedKeys.size,
      activeVoices: this.activeSfxVoices.size,
    };
  }

  /**
   * Unlocks Web Audio on the first user click/tap/keypress and starts non-blocking SFX preload
   * as well as any pending BGM queued prior to unlock.
   */
  public async unlock(): Promise<boolean> {
    const ctx = this.getOrCreateContext();
    if (!ctx) return false;

    let resumePromise: Promise<void> | null = null;
    try {
      if (ctx.state === 'suspended') {
        // Call resume() synchronously inside the user gesture before awaiting anything
        resumePromise = ctx.resume();
      }
      if (!this.unlocked) {
        const silent = ctx.createBuffer(1, 1, ctx.sampleRate);
        const src = ctx.createBufferSource();
        src.buffer = silent;
        src.connect(ctx.destination);
        src.start(0);
      }
    } catch {
      return false;
    }

    // Trigger pending BGM synchronously inside the user gesture so browser autoplay never blocks it
    if (this.pendingBgm) {
      const queued = this.pendingBgm;
      this.pendingBgm = null;
      this.playBgm(queued.key, queued.volume, true);
    } else if (this.activeBgm && !this.activeBgm.stopped && this.activeBgm.audio.paused && !this._muted) {
      void this.activeBgm.audio.play().catch(() => {});
    }

    if (resumePromise) {
      try {
        await resumePromise;
      } catch {
        return false;
      }
    }

    if (ctx.state === 'running') {
      this.unlocked = true;
      // Decode any raw MP3 buffers that were pre-fetched before AudioContext unlocked
      if (this.rawBuffers.size > 0) {
        for (const [k, raw] of Array.from(this.rawBuffers.entries())) {
          if (!this.buffers.has(k)) {
            void ctx
              .decodeAudioData(raw.slice(0))
              .then((decoded) => {
                this.buffers.set(k, decoded);
                this.rawBuffers.delete(k);
                this.linkStatuses.set(k, 'loaded');
              })
              .catch(() => {});
          } else {
            this.rawBuffers.delete(k);
          }
        }
      }
      if (!this.preloadStarted) {
        this.preloadStarted = true;
        void this.preloadAll();
      } else if (this.failedKeys.size > 0) {
        const retryKeys = Array.from(this.failedKeys);
        this.failedKeys.clear();
        for (const k of retryKeys) {
          void this.loadSound(k);
        }
      }
      const retryQueued = this.pendingBgm as { key: BgmKey; volume: number } | null;
      if (retryQueued) {
        this.pendingBgm = null;
        this.playBgm(retryQueued.key, retryQueued.volume, true);
      } else if (this.activeBgm && !this.activeBgm.stopped && this.activeBgm.audio.paused && !this._muted) {
        void this.activeBgm.audio.play().catch(() => {});
      }
      return true;
    }
    return false;
  }

  public async preloadAll(): Promise<void> {
    if (typeof window === 'undefined' || typeof fetch === 'undefined') return;
    this.preloadStarted = true;
    await Promise.allSettled(ALL_SFX_KEYS.map((key) => this.loadSound(key)));
  }

  public async loadSound(key: SfxKey): Promise<AudioBuffer | null> {
    const cached = this.buffers.get(key);
    if (cached) {
      this.linkStatuses.set(key, 'loaded');
      return cached;
    }

    const inFlight = this.loadingPromises.get(key);
    if (inFlight) return inFlight;

    this.linkStatuses.set(key, 'loading');

    const promise = (async (): Promise<AudioBuffer | null> => {
      if (typeof fetch === 'undefined') {
        this.linkStatuses.set(key, 'failed');
        return null;
      }

      const ctx = this.getOrCreateContext();
      const cachedRaw = this.rawBuffers.get(key);
      if (cachedRaw && ctx) {
        try {
          const decoded = await ctx.decodeAudioData(cachedRaw.slice(0));
          this.buffers.set(key, decoded);
          this.rawBuffers.delete(key);
          this.failedKeys.delete(key);
          this.linkStatuses.set(key, 'loaded');
          return decoded;
        } catch {
          // Will re-decode once AudioContext is running
        }
      }

      const def = SFX_MANIFEST[key];
      if (!def) {
        this.linkStatuses.set(key, 'failed');
        return null;
      }
      const candidates =
        def.url === def.fallbackUrl ? [def.url] : [def.url, def.fallbackUrl];

      for (const candidateUrl of candidates) {
        const controller =
          typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer =
          controller !== null
            ? window.setTimeout(() => controller.abort(), 14000)
            : null;
        try {
          const res = await fetch(candidateUrl, {
            mode: 'cors',
            cache: 'default',
            signal: controller?.signal,
          });
          if (!res.ok) continue;
          const arrayBuf = await res.arrayBuffer();
          if (ctx) {
            try {
              const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
              this.buffers.set(key, decoded);
              this.rawBuffers.delete(key);
              this.failedKeys.delete(key);
              this.linkStatuses.set(key, 'loaded');
              return decoded;
            } catch {
              this.rawBuffers.set(key, arrayBuf);
              return null;
            }
          } else {
            this.rawBuffers.set(key, arrayBuf);
            return null;
          }
        } catch {
          // Ignore single source failure and try fallback gracefully
        } finally {
          if (timer !== null) {
            window.clearTimeout(timer);
          }
        }
      }

      this.failedKeys.add(key);
      this.linkStatuses.set(key, 'failed');
      return null;
    })();

    this.loadingPromises.set(key, promise);
    try {
      return await promise;
    } finally {
      this.loadingPromises.delete(key);
    }
  }

  private resolveSfxSegment(
    key: SfxKey,
    def: SfxDefinition,
    bufferDuration: number,
    options?: PlaySfxOptions,
  ): { offset: number; duration: number } {
    let rawOffset = options?.offset;
    let rawDuration = options?.duration;

    if (rawOffset === undefined && rawDuration === undefined && def.slices && def.slices.length > 0) {
      const count = def.slices.length;
      const prevIdx = this.lastSliceIndex.get(key) ?? -1;
      let idx = Math.floor(Math.random() * count);
      if (count > 1 && idx === prevIdx) {
        idx = (prevIdx + 1 + Math.floor(Math.random() * (count - 1))) % count;
      }
      this.lastSliceIndex.set(key, idx);
      const chosen = def.slices[idx];
      rawOffset = chosen.offset;
      rawDuration = chosen.duration;
    }

    const offset = Math.max(
      0,
      Math.min(Math.max(0, bufferDuration - 0.02), rawOffset ?? def.offset ?? 0),
    );
    const maxAvail = Math.max(0.02, bufferDuration - offset);
    const duration = Math.max(
      0.02,
      Math.min(maxAvail, rawDuration ?? def.duration ?? maxAvail),
    );
    return { offset, duration };
  }

  /**
   * Schedules an SFX after `delayMs` with safe timer cleanup & mute checks.
   */
  public scheduleSfx(key: SfxKey, delayMs: number, options?: Omit<PlaySfxOptions, 'delayMs'>): () => void {
    const safeDelay = Math.max(0, Math.round(delayMs));
    if (safeDelay === 0) {
      this.playSfx(key, options);
      return () => {};
    }
    if (typeof window === 'undefined') return () => {};
    const timerId = window.setTimeout(() => {
      this.scheduledTimers.delete(timerId);
      this.playSfx(key, options);
    }, safeDelay);
    this.scheduledTimers.add(timerId);
    return () => {
      if (this.scheduledTimers.delete(timerId)) {
        window.clearTimeout(timerId);
      }
    };
  }

  /**
   * Plays synchronized combat phases (`windup`, `release`, `impact`) using each step's `delayMs`.
   */
  public playPhaseSfx(phases: {
    windup?: PhaseSfxStep;
    release?: PhaseSfxStep;
    impact?: PhaseSfxStep;
  }): () => void {
    const cancels: Array<() => void> = [];
    const steps = [phases.windup, phases.release, phases.impact];
    for (const step of steps) {
      if (!step) continue;
      cancels.push(this.scheduleSfx(step.key, step.delayMs ?? 0, step.options));
    }
    return () => {
      for (const cancel of cancels) cancel();
    };
  }

  /**
   * Plays a character vocal with independent short/fierce cooldowns so rapid skills never overlap.
   */
  public playVocalSfx(
    key: SfxKey,
    intensity: 'short' | 'fierce',
    options?: Omit<PlaySfxOptions, 'delayMs'>,
  ): boolean {
    if (this._muted || this._vocalMuted || this._masterVolume <= 0.001 || this._sfxVolume <= 0.001) {
      return false;
    }
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const minCooldown = intensity === 'fierce' ? 2400 : 1400;
    if (nowMs - this.lastVocalAt[intensity] < minCooldown) {
      return false;
    }
    if (intensity === 'short' && nowMs - this.lastVocalAt.fierce < 1200) {
      return false;
    }
    if (this.activeVocalSource) {
      if (intensity === 'short') {
        return false;
      }
      try {
        this.activeVocalSource.stop();
      } catch {
        // Ignore already stopped source
      }
      this.activeVocalSource = null;
    }
    const played = this.playSfx(key, {
      ...options,
      cooldownMs: options?.cooldownMs ?? minCooldown,
    });
    if (played) {
      this.lastVocalAt[intensity] = nowMs;
    }
    return played;
  }

  /**
   * Plays an SFX polyphonically with trimmed segment offset/duration,
   * non-repeating slice rotation, micro anti-click fades, pitch variation,
   * polyphony limit, anti-spam cooldown guards, and stereo panning.
   */
  public playSfx(key: SfxKey, options?: PlaySfxOptions): boolean {
    const delayMs = options?.delayMs ?? 0;
    if (delayMs > 0) {
      this.scheduleSfx(key, delayMs, options);
      return true;
    }

    const def = SFX_MANIFEST[key];
    if (!def) return false;
    const isVocal = Boolean(def.isVocal || VOCAL_SFX_KEYS.has(key));
    if (
      this._muted ||
      (isVocal ? this._vocalMuted : this._sfxMuted) ||
      this._masterVolume <= 0.001 ||
      this._sfxVolume <= 0.001
    ) {
      return false;
    }

    const ctx = this.getOrCreateContext();
    if (!ctx) return false;

    if (ctx.state === 'suspended') {
      void this.unlock();
    }

    const category: SfxCategory = SFX_CATEGORY_MAP[key] ?? 'skill';
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();

    const minInterval = options?.cooldownMs ?? def.minIntervalMs ?? 0;
    if (minInterval > 0) {
      const prev = this.lastPlayedAt.get(key) ?? 0;
      if (nowMs - prev < minInterval) return false;
    }

    // Per-category anti-stacking gate (skip cooldown for intentional layered skill accents, slide overrides, or boss deaths)
    const isSlideOverride = key === 'slide_dash_scuff';
    const isBossDeath =
      key === 'death_boss_beast' ||
      key === 'death_boss_insect' ||
      key === 'death_boss_demon' ||
      key === 'death_boss_king' ||
      key === 'level_up_fanfare';
    const bypassCat = Boolean(options?.bypassCategoryCooldown);
    const catCooldown = options?.cooldownMs !== undefined ? Math.min(options.cooldownMs, CATEGORY_MIN_INTERVAL_MS[category]) : CATEGORY_MIN_INTERVAL_MS[category];
    if (!isVocal && !isSlideOverride && !isBossDeath && !bypassCat && catCooldown > 0) {
      const prevCat = this.lastCategoryPlayedAt.get(category) ?? 0;
      if (nowMs - prevCat < catCooldown) return false;
    }

    const buffer = this.buffers.get(key);
    if (!buffer) {
      if (!this.failedKeys.has(key)) {
        void this.loadSound(key);
      }
      // Subtle synthesized fallback so combat stays responsive if an MP3 fails or is still downloading
      this.playQuietSynthFallback(category, key, options?.volume ?? def.defaultVolume);
      return false;
    }

    this.lastPlayedAt.set(key, nowMs);
    if (!isVocal && !bypassCat) {
      this.lastCategoryPlayedAt.set(category, nowMs);
    }

    const fadeOutVoiceSmoothly = (voice: ActiveSfxVoice) => {
      if (voice.stopping) return;
      voice.stopping = true;
      this.activeSfxVoices.delete(voice);
      try {
        const nowT = ctx.currentTime;
        voice.gain.gain.cancelScheduledValues(nowT);
        voice.gain.gain.setValueAtTime(Math.max(0.0001, voice.gain.gain.value), nowT);
        voice.gain.gain.linearRampToValueAtTime(0.0001, nowT + 0.02);
        voice.src.stop(nowT + 0.024);
      } catch {
        try {
          voice.src.stop();
        } catch {
          // Ignore already stopped voice
        }
      }
    };

    // Enforce per-category voice limit first to keep overlapping channels clean
    if (!isVocal) {
      const catCap = CATEGORY_MAX_CONCURRENT[category] ?? 2;
      const sameCatVoices: ActiveSfxVoice[] = [];
      for (const v of this.activeSfxVoices) {
        if (!v.stopping && v.category === category) sameCatVoices.push(v);
      }
      while (sameCatVoices.length >= catCap) {
        const oldestCat = sameCatVoices.shift();
        if (oldestCat) fadeOutVoiceSmoothly(oldestCat);
      }

      // Global polyphony cap across all SFX
      while (this.activeSfxVoices.size >= MAX_CONCURRENT_SFX) {
        let victim: ActiveSfxVoice | undefined;
        // Prefer stealing footsteps/hits before major skills or boss deaths
        for (const v of this.activeSfxVoices) {
          if (!v.stopping && (v.category === 'movement' || v.category === 'hit')) {
            victim = v;
            break;
          }
        }
        if (!victim) {
          victim = this.activeSfxVoices.values().next().value;
        }
        if (!victim) break;
        fadeOutVoiceSmoothly(victim);
      }
    }

    try {
      const src = ctx.createBufferSource();
      src.buffer = buffer;

      let rate = options?.playbackRate;
      if (typeof rate !== 'number' || !Number.isFinite(rate)) {
        const [minRate, maxRate] = def.pitchRange;
        rate =
          minRate === maxRate
            ? minRate
            : minRate + Math.random() * (maxRate - minRate);
      }
      // Keep playbackRate within clean natural bounds [0.88, 1.15] so MP3 timbre never warps or distorts
      const clampedRate = Math.max(0.88, Math.min(1.15, rate));
      src.playbackRate.value = clampedRate;

      const { offset: startOffset, duration: bufferDur } = this.resolveSfxSegment(
        key,
        def,
        buffer.duration,
        options,
      );

      const targetVol = Math.max(0, Math.min(1.35, options?.volume ?? def.defaultVolume));
      const gain = ctx.createGain();
      const startTime = ctx.currentTime;
      const wallDuration = Math.max(0.025, bufferDur / clampedRate);
      const fadeIn = Math.min(def.fadeInSec ?? 0.004, wallDuration * 0.2);
      const fadeOut = Math.min(def.fadeOutSec ?? 0.03, wallDuration * 0.35);

      if (fadeIn > 0.001) {
        gain.gain.setValueAtTime(0.0001, startTime);
        gain.gain.linearRampToValueAtTime(targetVol, startTime + fadeIn);
      } else {
        gain.gain.setValueAtTime(targetVol, startTime);
      }

      if (fadeOut > 0.002) {
        const fadeOutStart = startTime + Math.max(fadeIn, wallDuration - fadeOut);
        gain.gain.setValueAtTime(targetVol, fadeOutStart);
        gain.gain.linearRampToValueAtTime(0.0001, startTime + wallDuration);
      }

      src.connect(gain);

      const pan = options?.pan ?? 0;
      let tail: AudioNode = gain;
      if (Math.abs(pan) > 0.02 && typeof ctx.createStereoPanner === 'function') {
        const panner = ctx.createStereoPanner();
        panner.pan.value = Math.max(-1, Math.min(1, pan));
        tail.connect(panner);
        tail = panner;
      }

      const bus = isVocal ? this.vocalBusGain : this.sfxBusGain;
      tail.connect(bus ?? this.masterGain ?? ctx.destination);

      const voice: ActiveSfxVoice = {
        src,
        gain,
        category,
        key,
        startedAt: nowMs,
        stopping: false,
      };

      if (isVocal) {
        this.activeVocalSource = src;
      } else {
        this.activeSfxVoices.add(voice);
      }

      src.onended = () => {
        if (isVocal) {
          if (this.activeVocalSource === src) {
            this.activeVocalSource = null;
          }
        } else {
          this.activeSfxVoices.delete(voice);
        }
        try {
          src.disconnect();
          gain.disconnect();
          if (tail !== gain) tail.disconnect();
        } catch {
          // Ignore cleanup errors
        }
      };

      src.start(startTime, startOffset, bufferDur);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Plays surface-matched footsteps (`run_stone_floor` vs `run_grass_soft`).
   */
  public playFootstep(surface: 'stone' | 'grass', options?: PlaySfxOptions): boolean {
    const key: SfxKey = surface === 'stone' ? 'run_stone_floor' : 'run_grass_soft';
    return this.playSfx(key, options);
  }

  private disposeBgmTrack(track: ActiveBgmTrack, fadeOutSec = 0.85): void {
    if (track.stopped) return;
    track.stopped = true;
    if (track.fadeTimer !== null) {
      window.clearTimeout(track.fadeTimer);
      track.fadeTimer = null;
    }

    const cleanupNow = () => {
      try {
        track.audio.pause();
        track.audio.removeAttribute('src');
        track.audio.load();
      } catch {
        // Ignore media teardown errors
      }
      try {
        track.sourceNode?.disconnect();
        track.trackGain?.disconnect();
      } catch {
        // Ignore Web Audio teardown errors
      }
    };

    if (fadeOutSec <= 0.02 || typeof window === 'undefined') {
      cleanupNow();
      return;
    }

    if (track.trackGain && this.ctx) {
      try {
        const now = this.ctx.currentTime;
        track.trackGain.gain.cancelScheduledValues(now);
        track.trackGain.gain.setValueAtTime(track.trackGain.gain.value, now);
        track.trackGain.gain.linearRampToValueAtTime(0.0001, now + fadeOutSec);
      } catch {
        // Ignore ramp error
      }
      track.fadeTimer = window.setTimeout(cleanupNow, Math.ceil(fadeOutSec * 1000) + 40);
      return;
    }

    const startVol = track.audio.volume;
    const steps = 10;
    let step = 0;
    const stepMs = Math.max(25, Math.floor((fadeOutSec * 1000) / steps));
    const tickFade = () => {
      step++;
      const t = Math.min(1, step / steps);
      try {
        track.audio.volume = Math.max(0, startVol * (1 - t));
      } catch {
        cleanupNow();
        return;
      }
      if (t >= 1) {
        cleanupNow();
      } else {
        track.fadeTimer = window.setTimeout(tickFade, stepMs);
      }
    };
    track.fadeTimer = window.setTimeout(tickFade, stepMs);
  }

  /**
   * Loops scene BGM with automatic crossfade when switching maps/zones.
   */
  public playBgm(key: BgmKey, volume = 0.4, bypassUnlockCheck = false): void {
    const def = BGM_MANIFEST[key];
    if (!def || typeof window === 'undefined' || typeof Audio === 'undefined') return;

    const targetVol = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : def.defaultVolume));

    if (this.activeBgm && !this.activeBgm.stopped && this.activeBgm.key === key) {
      this.activeBgm.baseVolume = targetVol;
      if (this.activeBgm.trackGain && this.ctx) {
        try {
          this.activeBgm.trackGain.gain.setTargetAtTime(targetVol, this.ctx.currentTime, 0.15);
        } catch {
          // Ignore gain error
        }
      } else {
        try {
          this.activeBgm.audio.volume = this._muted
            ? 0
            : Math.max(0, Math.min(1, targetVol * this._bgmVolume * this._masterVolume));
        } catch {
          // Ignore volume error
        }
      }
      if ((this.unlocked || bypassUnlockCheck) && this.activeBgm.audio.paused) {
        void this.activeBgm.audio.play().catch(() => {
          this.pendingBgm = { key, volume: targetVol };
        });
      }
      return;
    }

    const ctx = this.getOrCreateContext();
    if (!bypassUnlockCheck && !this.unlocked && (!ctx || ctx.state !== 'running')) {
      this.pendingBgm = { key, volume: targetVol };
      return;
    }
    this.pendingBgm = null;

    if (this.activeBgm) {
      this.disposeBgmTrack(this.activeBgm, 0.9);
      this.activeBgm = null;
    }

    try {
      const audio = new Audio();
      audio.crossOrigin = 'anonymous';
      audio.loop = true;
      audio.preload = 'auto';

      let sourceNode: MediaElementAudioSourceNode | null = null;
      let trackGain: GainNode | null = null;
      if (ctx && this.bgmBusGain) {
        try {
          sourceNode = ctx.createMediaElementSource(audio);
          trackGain = ctx.createGain();
          const now = ctx.currentTime;
          trackGain.gain.setValueAtTime(0.0001, now);
          trackGain.gain.linearRampToValueAtTime(targetVol, now + 0.85);
          sourceNode.connect(trackGain);
          trackGain.connect(this.bgmBusGain);
          audio.volume = 1;
        } catch {
          sourceNode = null;
          trackGain = null;
        }
      }

      if (!trackGain) {
        audio.volume = this._muted
          ? 0
          : Math.max(0, Math.min(1, targetVol * this._bgmVolume * this._masterVolume));
      }

      const track: ActiveBgmTrack = {
        key,
        audio,
        baseVolume: targetVol,
        sourceNode,
        trackGain,
        fadeTimer: null,
        stopped: false,
      };
      this.activeBgm = track;
      this.linkStatuses.set(key, 'loading');

      audio.addEventListener('canplaythrough', () => {
        if (!track.stopped) {
          this.linkStatuses.set(key, 'loaded');
        }
      });

      let triedFallback = false;
      audio.addEventListener('error', () => {
        if (track.stopped) return;
        if (!triedFallback && def.fallbackUrl !== def.url) {
          triedFallback = true;
          try {
            audio.src = def.fallbackUrl;
            audio.load();
            void audio.play().catch(() => {});
          } catch {
            this.linkStatuses.set(key, 'failed');
          }
        } else {
          this.linkStatuses.set(key, 'failed');
        }
      });

      audio.src = def.url;
      void audio.play().catch(() => {
        if (!track.stopped && this.activeBgm === track) {
          this.pendingBgm = { key, volume: targetVol };
        }
      });
    } catch {
      this.linkStatuses.set(key, 'failed');
      // Never block or crash gameplay if audio setup fails
    }
  }

  /**
   * Subtle, low-volume Web Audio fallback played only when an MP3 SFX fails to load or is still buffering.
   */
  public playQuietSynthFallback(category: SfxCategory, key: SfxKey, volume = 0.3): void {
    if (this._muted || this._sfxMuted || category === 'vocal') return;
    const bus = this.getSynthBus();
    if (!bus) return;
    const { ctx, out } = bus;
    if (ctx.state !== 'running') return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const peak = Math.min(0.06, Math.max(0.012, volume * 0.055));
      if (category === 'monster' || key === 'boss_slam_impact') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(115, now);
        osc.frequency.exponentialRampToValueAtTime(42, now + 0.16);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(peak, now + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
        osc.connect(gain);
        gain.connect(out);
        osc.start(now);
        osc.stop(now + 0.19);
      } else if (category === 'system') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(680, now);
        osc.frequency.exponentialRampToValueAtTime(1020, now + 0.09);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(peak, now + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
        osc.connect(gain);
        gain.connect(out);
        osc.start(now);
        osc.stop(now + 0.13);
      } else if (category === 'attack' || category === 'hit') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(key.includes('bow') ? 420 : 210, now);
        osc.frequency.exponentialRampToValueAtTime(key.includes('bow') ? 160 : 85, now + 0.07);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(peak * 0.8, now + 0.004);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
        osc.connect(gain);
        gain.connect(out);
        osc.start(now);
        osc.stop(now + 0.09);
      } else if (category === 'skill') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(320, now);
        osc.frequency.exponentialRampToValueAtTime(110, now + 0.14);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(peak, now + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
        osc.connect(gain);
        gain.connect(out);
        osc.start(now);
        osc.stop(now + 0.17);
      } else {
        return;
      }
      osc.onended = () => {
        try {
          osc.disconnect();
          gain.disconnect();
        } catch {
          // Ignore cleanup errors
        }
      };
    } catch {
      // Ignore fallback synth errors
    }
  }

  public playCombatSynthLayer(
    _kind: CombatSynthLayerKind,
    _options?: { volume?: number; pan?: number; delayMs?: number; pitch?: number },
  ): void {
    // Pure GitHub MP3 audio when loaded; quiet fallback handled automatically in playSfx.
  }

  public playQuestMilestoneSfx(): boolean {
    const bus = this.getSynthBus();
    if (!bus) return false;
    const { ctx, out } = bus;
    const now = ctx.currentTime + 0.01;
    try {
      const notes = [1046.5, 1567.98]; // C6 -> G6 crisp milestone chime
      notes.forEach((freq, idx) => {
        const start = now + idx * 0.085;
        const dur = 0.42;
        const osc = ctx.createOscillator();
        const overtone = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        overtone.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        overtone.frequency.setValueAtTime(freq * 2, start);

        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(0.16, start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

        const overGain = ctx.createGain();
        overGain.gain.setValueAtTime(0.28, start);

        osc.connect(gain);
        overtone.connect(overGain);
        overGain.connect(gain);
        gain.connect(out);

        osc.start(start);
        overtone.start(start);
        osc.stop(start + dur + 0.02);
        overtone.stop(start + dur + 0.02);
        osc.onended = () => {
          try {
            osc.disconnect();
            overtone.disconnect();
            overGain.disconnect();
            gain.disconnect();
          } catch {
            // Ignore cleanup errors
          }
        };
      });
      return true;
    } catch {
      return false;
    }
  }

  public playQuestCompleteSfx(): boolean {
    const bus = this.getSynthBus();
    if (!bus) return false;
    const { ctx, out } = bus;
    const now = ctx.currentTime + 0.01;
    try {
      // Celebratory ascending RPG quest-complete bell arpeggio + warm fifth shimmer
      const arpeggio: ReadonlyArray<{ freq: number; delay: number; dur: number; peak: number }> = [
        { freq: 523.25, delay: 0.0, dur: 0.34, peak: 0.16 }, // C5
        { freq: 659.25, delay: 0.075, dur: 0.36, peak: 0.17 }, // E5
        { freq: 783.99, delay: 0.15, dur: 0.4, peak: 0.18 }, // G5
        { freq: 987.77, delay: 0.225, dur: 0.48, peak: 0.19 }, // B5
        { freq: 1046.5, delay: 0.31, dur: 0.95, peak: 0.24 }, // C6 final ring
        { freq: 1567.98, delay: 0.36, dur: 0.85, peak: 0.12 }, // G6 sparkle shimmer
      ];

      for (const note of arpeggio) {
        const start = now + note.delay;
        const primary = ctx.createOscillator();
        const harmonic = ctx.createOscillator();
        const harmonicGain = ctx.createGain();
        const env = ctx.createGain();

        primary.type = 'triangle';
        harmonic.type = 'sine';
        primary.frequency.setValueAtTime(note.freq, start);
        harmonic.frequency.setValueAtTime(note.freq * 2, start);

        harmonicGain.gain.setValueAtTime(0.32, start);
        env.gain.setValueAtTime(0.0001, start);
        env.gain.linearRampToValueAtTime(note.peak, start + 0.014);
        env.gain.exponentialRampToValueAtTime(note.peak * 0.42, start + note.dur * 0.32);
        env.gain.exponentialRampToValueAtTime(0.0001, start + note.dur);

        primary.connect(env);
        harmonic.connect(harmonicGain);
        harmonicGain.connect(env);
        env.connect(out);

        primary.start(start);
        harmonic.start(start);
        primary.stop(start + note.dur + 0.03);
        harmonic.stop(start + note.dur + 0.03);
        primary.onended = () => {
          try {
            primary.disconnect();
            harmonic.disconnect();
            harmonicGain.disconnect();
            env.disconnect();
          } catch {
            // Ignore cleanup errors
          }
        };
      }

      // Warm sustaining chord pad underneath finale (C5 + G5)
      [523.25, 783.99].forEach((freq) => {
        const padStart = now + 0.31;
        const padDur = 1.05;
        const padOsc = ctx.createOscillator();
        const padGain = ctx.createGain();
        padOsc.type = 'sine';
        padOsc.frequency.setValueAtTime(freq, padStart);
        padGain.gain.setValueAtTime(0.0001, padStart);
        padGain.gain.linearRampToValueAtTime(0.085, padStart + 0.06);
        padGain.gain.exponentialRampToValueAtTime(0.0001, padStart + padDur);
        padOsc.connect(padGain);
        padGain.connect(out);
        padOsc.start(padStart);
        padOsc.stop(padStart + padDur + 0.03);
        padOsc.onended = () => {
          try {
            padOsc.disconnect();
            padGain.disconnect();
          } catch {
            // Ignore cleanup errors
          }
        };
      });

      return true;
    } catch {
      return false;
    }
  }

  public playMageBlinkVanishSfx(pan = 0, atten = 1): boolean {
    if (this._muted || this._sfxMuted || this._masterVolume <= 0.001 || this._sfxVolume <= 0.001) {
      return false;
    }
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - this.lastMageBlinkAt < 180) return false;
    this.lastMageBlinkAt = nowMs;

    const bus = this.getSynthBus();
    if (!bus) return false;
    const { ctx, out } = bus;
    if (ctx.state === 'suspended') {
      void this.unlock();
    }
    if (ctx.state !== 'running') return false;

    const cleanAtten = Math.max(0.02, Math.min(1.15, atten));
    const cleanPan = Math.max(-0.92, Math.min(0.92, pan));
    const now = ctx.currentTime + 0.006;

    try {
      const masterBus = ctx.createGain();
      masterBus.gain.setValueAtTime(cleanAtten, now);
      let panner: StereoPannerNode | null = null;
      if (typeof ctx.createStereoPanner === 'function' && Math.abs(cleanPan) > 0.01) {
        panner = ctx.createStereoPanner();
        panner.pan.setValueAtTime(cleanPan, now);
        masterBus.connect(panner);
        panner.connect(out);
      } else {
        masterBus.connect(out);
      }

      if (!this.vanishNoiseBuffer || this.vanishNoiseBuffer.sampleRate !== ctx.sampleRate) {
        const len = Math.max(1024, Math.floor(ctx.sampleRate * 0.42));
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const ch = buf.getChannelData(0);
        for (let i = 0; i < len; i++) {
          ch[i] = Math.random() * 2 - 1;
        }
        this.vanishNoiseBuffer = buf;
      }

      // 1. Airy vacuum vanish intake (0 -> 0.13s) + subtle spatial tail (0.13 -> 0.34s)
      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = this.vanishNoiseBuffer;
      const noiseFilter = ctx.createBiquadFilter();
      noiseFilter.type = 'bandpass';
      noiseFilter.Q.setValueAtTime(2.3, now);
      noiseFilter.frequency.setValueAtTime(2700, now);
      noiseFilter.frequency.exponentialRampToValueAtTime(420, now + 0.12);
      noiseFilter.frequency.setValueAtTime(1700, now + 0.135);
      noiseFilter.frequency.exponentialRampToValueAtTime(760, now + 0.34);

      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(0.0001, now);
      noiseGain.gain.linearRampToValueAtTime(0.22, now + 0.016);
      noiseGain.gain.exponentialRampToValueAtTime(0.008, now + 0.125);
      noiseGain.gain.linearRampToValueAtTime(0.11, now + 0.155);
      noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);

      noiseSrc.connect(noiseFilter);
      noiseFilter.connect(noiseGain);
      noiseGain.connect(masterBus);
      noiseSrc.start(now);
      noiseSrc.stop(now + 0.38);

      // 2. Quick upward phase-out shimmer as the Mage vanishes
      const phaseSpecs: ReadonlyArray<{ type: OscillatorType; f0: number; f1: number; peak: number }> = [
        { type: 'sine', f0: 520, f1: 1480, peak: 0.14 },
        { type: 'triangle', f0: 780, f1: 2220, peak: 0.075 },
      ];
      for (const spec of phaseSpecs) {
        const osc = ctx.createOscillator();
        const env = ctx.createGain();
        osc.type = spec.type;
        osc.frequency.setValueAtTime(spec.f0, now);
        osc.frequency.exponentialRampToValueAtTime(spec.f1, now + 0.115);

        env.gain.setValueAtTime(0.0001, now);
        env.gain.linearRampToValueAtTime(spec.peak, now + 0.012);
        env.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);

        osc.connect(env);
        env.connect(masterBus);
        osc.start(now);
        osc.stop(now + 0.14);
        osc.onended = () => {
          try {
            osc.disconnect();
            env.disconnect();
          } catch {
            // Ignore cleanup errors
          }
        };
      }

      // 3. Soft dimensional portal pop + mystical violet arrival chime (0.125 -> 0.40s)
      const popStart = now + 0.125;
      const popOsc = ctx.createOscillator();
      const popGain = ctx.createGain();
      popOsc.type = 'sine';
      popOsc.frequency.setValueAtTime(185, popStart);
      popOsc.frequency.exponentialRampToValueAtTime(54, popStart + 0.12);
      popGain.gain.setValueAtTime(0.0001, popStart);
      popGain.gain.linearRampToValueAtTime(0.18, popStart + 0.01);
      popGain.gain.exponentialRampToValueAtTime(0.0001, popStart + 0.14);
      popOsc.connect(popGain);
      popGain.connect(masterBus);
      popOsc.start(popStart);
      popOsc.stop(popStart + 0.16);

      const chimeSpecs: ReadonlyArray<{ type: OscillatorType; f0: number; f1: number; peak: number; dur: number }> = [
        { type: 'sine', f0: 1046.5, f1: 783.99, peak: 0.095, dur: 0.25 },
        { type: 'triangle', f0: 1567.98, f1: 1174.66, peak: 0.048, dur: 0.22 },
      ];
      for (const spec of chimeSpecs) {
        const osc = ctx.createOscillator();
        const env = ctx.createGain();
        osc.type = spec.type;
        osc.frequency.setValueAtTime(spec.f0, popStart + 0.01);
        osc.frequency.exponentialRampToValueAtTime(spec.f1, popStart + spec.dur);
        env.gain.setValueAtTime(0.0001, popStart);
        env.gain.linearRampToValueAtTime(spec.peak, popStart + 0.022);
        env.gain.exponentialRampToValueAtTime(0.0001, popStart + spec.dur);
        osc.connect(env);
        env.connect(masterBus);
        osc.start(popStart);
        osc.stop(popStart + spec.dur + 0.02);
        osc.onended = () => {
          try {
            osc.disconnect();
            env.disconnect();
          } catch {
            // Ignore cleanup errors
          }
        };
      }

      noiseSrc.onended = () => {
        try {
          noiseSrc.disconnect();
          noiseFilter.disconnect();
          noiseGain.disconnect();
          popOsc.disconnect();
          popGain.disconnect();
          masterBus.disconnect();
          panner?.disconnect();
        } catch {
          // Ignore cleanup errors
        }
      };

      return true;
    } catch {
      return false;
    }
  }

  public stopBgm(fadeOutSec = 0.6): void {
    this.pendingBgm = null;
    if (!this.activeBgm) return;
    this.disposeBgmTrack(this.activeBgm, fadeOutSec);
    this.activeBgm = null;
  }
}

export const soundManager = new SoundManager();

export function playSfx(key: SfxKey, options?: PlaySfxOptions): boolean {
  return soundManager.playSfx(key, options);
}

export function playCombatSynthLayer(
  kind: CombatSynthLayerKind,
  options?: { volume?: number; pan?: number; delayMs?: number; pitch?: number },
): void {
  soundManager.playCombatSynthLayer(kind, options);
}

export function playPhaseSfx(phases: {
  windup?: PhaseSfxStep;
  release?: PhaseSfxStep;
  impact?: PhaseSfxStep;
}): () => void {
  return soundManager.playPhaseSfx(phases);
}

export function playQuestMilestoneSfx(): boolean {
  return soundManager.playQuestMilestoneSfx();
}

export function playQuestCompleteSfx(): boolean {
  return soundManager.playQuestCompleteSfx();
}

export function playBgm(key: BgmKey, volume = 0.4): void {
  soundManager.playBgm(key, volume);
}

export function stopBgm(fadeOutSec = 0.6): void {
  soundManager.stopBgm(fadeOutSec);
}
