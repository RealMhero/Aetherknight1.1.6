import type { SpriteIconSpec } from '../utils/iconProcessor';
import {
  getAssassinSkillIconSpec,
  getAssassinWolfSkillIconSpec,
  getDualSwordSkillIconSpec,
  getElfBowSkillIconSpec,
  getMageOrbSkillIconSpec,
  getMageSeraphSkillIconSpec,
} from '../utils/iconProcessor';
import { ASSASSIN_HUMAN_SKILLS, ASSASSIN_WOLF_SKILLS } from './assassinSkillConfig.js';
import type { CharacterClass } from './mapData';
import type { SkillKitId, SkillSlot } from './skills';
import { STORM_PHOENIX_ICON_URL } from './stormPhoenixVfx';

export type SkillVfxTheme = 'steel' | 'gold' | 'crimson' | 'azure' | 'violet';

export type DualSwordPosePreset =
  | 'ds_cross_cleave'
  | 'ds_cyclone_spin'
  | 'ds_twin_lunge'
  | 'ds_blossom_flurry'
  | 'ds_crimson_x_slam'
  | 'ds_tempest_vortex'
  | 'ds_ascension_upper'
  | 'ds_phantom_barrage'
  | 'ds_valkyrie_judgement';

export type BowPosePreset =
  | 'bow_emerald_quick'
  | 'bow_wind_volley'
  | 'bow_twin_pierce'
  | 'bow_gale_tornado'
  | 'bow_multi_rain'
  | 'bow_golden_lightning'
  | 'bow_starlight_burst'
  | 'bow_lv35_phoenix_rain'
  | 'bow_phoenix_strike'
  | 'bow_lv40_phoenix_rain'
  | 'bow_apocalypse_storm'
  | 'bow_storm_phoenix';

export type MageOrbPosePreset =
  | 'mage_arcane_bolt'
  | 'mage_chain_spark'
  | 'mage_abyssal_lance'
  | 'mage_tempest_ring'
  | 'mage_violet_nova'
  | 'mage_storm_vortex'
  | 'mage_thunder_cataclysm'
  | 'mage_sovereign_aegis'
  | 'mage_astral_apocalypse';

export type DaggerPosePreset =
  | 'ass_shadow_jab'
  | 'ass_crimson_step'
  | 'ass_fang_cross'
  | 'ass_phantom_feint'
  | 'ass_blood_crescent'
  | 'ass_wolf_blink'
  | 'ass_umbral_flurry'
  | 'ass_eclipse_exec'
  | 'ass_sovereign_shadows'
  | 'wolf_savage_rend'
  | 'wolf_dire_pounce'
  | 'wolf_claw_vortex'
  | 'wolf_fenrir_roar';

export const BUFF_RENEW_BLINK_THRESHOLD_SEC = 10;

export interface BuffEffectsSpec {
  atkFlat?: number;
  atkPct?: number; // e.g. 0.03 = +3% ATK
  defFlat?: number;
  defPct?: number; // e.g. -0.10 = -10% DEF
  maxHpFlat?: number;
  damageReductionPct?: number; // e.g. 0.10 = 10% damage absorb/reduction
  critRatePct?: number; // e.g. 0.10 = +10% crit rate
  critDmgFlat?: number; // e.g. 0.75 = +0.75x crit damage multiplier
  attackSpeedPct?: number; // e.g. 0.05 = +5% attack speed
  moveSpeedPct?: number; // e.g. 0.10 = +10% move speed
  skillDamagePct?: number; // e.g. 0.10 = +10% skill damage
  skillCooldownReductionPct?: number; // e.g. 20 = -20% skill cooldown
  hpRegenPctPerSec?: number; // e.g. 0.0025 = 0.25% Max HP/s
  hpCostFlatOnCast?: number; // e.g. 300 = -300 HP on cast (clamped min 1)
}

export interface SkillMetadata {
  id: string;
  slotIndex: number; // 0-based index for skill bar (0..8 for 9-skill normal, 0..3 for 4-slot seraph, 9..10 for buffs)
  level: number; // Required character level (1..50)
  name: string;
  nameTh: string;
  descTh: string;
  goldCost: number;
  castTime: number; // Animation duration in seconds
  cooldown: number; // Cooldown in seconds
  vfxPreset: string;
  vfxTheme: SkillVfxTheme;
  posePreset: DualSwordPosePreset | BowPosePreset | MageOrbPosePreset | DaggerPosePreset | 'legacy' | 'buff';
  legacyKit?: SkillKitId;
  legacySlot?: SkillSlot;
  icon: SpriteIconSpec | string;
  classId: CharacterClass;
  form: 'normal' | 'seraph';
  damageScale: number;
  range: number;
  aoeRadius: number;
  isBuff?: boolean;
  buffTier?: 'lv5' | 'lv45';
  buffDurationSec?: number;
  buffEffects?: BuffEffectsSpec;
}

export const KNIGHT_DUAL_SWORDS_SKILLS: readonly SkillMetadata[] = [
  {
    id: 'knight_ds_1',
    slotIndex: 0,
    level: 1,
    name: 'Twin Steel Cleave',
    nameTh: 'ดาบคู่ผ่าเวหา',
    descTh: 'พุ่งฟันดาบคู่ไขว้เป็นรูปกากบาท ปะทะศัตรูด้านหน้าด้วยประกายเหล็กกล้า',
    goldCost: 0,
    castTime: 0.72,
    cooldown: 3.0,
    vfxPreset: 'steel_cross_cleave',
    vfxTheme: 'steel',
    posePreset: 'ds_cross_cleave',
    icon: getDualSwordSkillIconSpec(0),
    classId: 'knight',
    form: 'normal',
    damageScale: 1.25,
    range: 4.0,
    aoeRadius: 2.6,
  },
  {
    id: 'knight_ds_2',
    slotIndex: 1,
    level: 10,
    name: 'Gilded Cyclone',
    nameTh: 'พายุหมุนดาบทอง',
    descTh: 'หมุนตัวควงดาบคู่ 360 องศารอบตัว สร้างคลื่นแสงสีทอง-เหล็กกล้าตัดเฉือนรอบทิศ',
    goldCost: 600,
    castTime: 0.86,
    cooldown: 4.5,
    vfxPreset: 'gold_cyclone_ring',
    vfxTheme: 'gold',
    posePreset: 'ds_cyclone_spin',
    icon: getDualSwordSkillIconSpec(1),
    classId: 'knight',
    form: 'normal',
    damageScale: 1.45,
    range: 3.5,
    aoeRadius: 3.6,
  },
  {
    id: 'knight_ds_3',
    slotIndex: 2,
    level: 15,
    name: 'Aegis Twin Lunge',
    nameTh: 'แทงทะลวงคู่ผสาน',
    descTh: 'พุ่งทะยานไปข้างหน้าพร้อมแทงดาบคู่ต่อเนื่อง 2 จังหวะเจาะเกราะศัตรู',
    goldCost: 1200,
    castTime: 0.82,
    cooldown: 5.0,
    vfxPreset: 'steel_gold_pierce',
    vfxTheme: 'steel',
    posePreset: 'ds_twin_lunge',
    icon: getDualSwordSkillIconSpec(2),
    classId: 'knight',
    form: 'normal',
    damageScale: 1.65,
    range: 6.2,
    aoeRadius: 2.5,
  },
  {
    id: 'knight_ds_4',
    slotIndex: 3,
    level: 20,
    name: 'Blossom Blade Flurry',
    nameTh: 'ระบำคมดาบสี่ทิศ',
    descTh: 'รัวฟันดาบคู่สลับซ้ายขวา 4 ครั้งซ้อนอย่างฉับไว ปิดท้ายด้วยคลื่นดาบทองคำ',
    goldCost: 2000,
    castTime: 1.04,
    cooldown: 6.0,
    vfxPreset: 'gold_crimson_flurry',
    vfxTheme: 'gold',
    posePreset: 'ds_blossom_flurry',
    icon: getDualSwordSkillIconSpec(3),
    classId: 'knight',
    form: 'normal',
    damageScale: 1.9,
    range: 4.8,
    aoeRadius: 3.2,
  },
  {
    id: 'knight_ds_5',
    slotIndex: 4,
    level: 25,
    name: 'Crimson X-Execution',
    nameTh: 'กากบาทโลหิตสยบปฐพี',
    descTh: 'กระโดดทุบดาบคู่ไขว้ลงสู่พื้นดิน ระเบิดรอยแยกสีแดงชาด-ทองสาดกระจาย',
    goldCost: 3200,
    castTime: 1.0,
    cooldown: 7.0,
    vfxPreset: 'crimson_x_fissure',
    vfxTheme: 'crimson',
    posePreset: 'ds_crimson_x_slam',
    icon: getDualSwordSkillIconSpec(4),
    classId: 'knight',
    form: 'normal',
    damageScale: 2.2,
    range: 4.5,
    aoeRadius: 4.2,
  },
  {
    id: 'knight_ds_6',
    slotIndex: 5,
    level: 30,
    name: 'Solar Tempest Vortex',
    nameTh: 'วังวนดาบสุริยันต์',
    descTh: 'ควงดาบคู่สองรอบต่อเนื่อง ดึงดูดแรงปะทะและฟาดวงแหวนทองคำ-โลหิต',
    goldCost: 5000,
    castTime: 1.12,
    cooldown: 8.5,
    vfxPreset: 'gold_tempest_vortex',
    vfxTheme: 'gold',
    posePreset: 'ds_tempest_vortex',
    icon: getDualSwordSkillIconSpec(5),
    classId: 'knight',
    form: 'normal',
    damageScale: 2.5,
    range: 4.6,
    aoeRadius: 4.6,
  },
  {
    id: 'knight_ds_7',
    slotIndex: 6,
    level: 35,
    name: 'Radiant Ascension',
    nameTh: 'เสยสวรรค์สะท้านฟ้า',
    descTh: 'เหวี่ยงดาบคู่เสยขึ้นกลางอากาศพร้อมกระโดดหมุนตัวฟันผ่าลงพื้น',
    goldCost: 7500,
    castTime: 2.65,
    cooldown: 9.5,
    vfxPreset: 'steel_gold_ascension',
    vfxTheme: 'steel',
    posePreset: 'ds_ascension_upper',
    icon: getDualSwordSkillIconSpec(6),
    classId: 'knight',
    form: 'normal',
    damageScale: 2.85,
    range: 5.5,
    aoeRadius: 4.4,
  },
  {
    id: 'knight_ds_8',
    slotIndex: 7,
    level: 40,
    name: 'Phantom Crimson Barrage',
    nameTh: 'มหายุทธ์ดาบเงาชาด',
    descTh: 'พุ่งรัวคมดาบเงา 5 จังหวะพร้อมปล่อยคลื่นพลังงานเหล็ก-แดงชาดพุ่งไปข้างหน้า',
    goldCost: 11000,
    castTime: 2.85,
    cooldown: 11.0,
    vfxPreset: 'crimson_phantom_barrage',
    vfxTheme: 'crimson',
    posePreset: 'ds_phantom_barrage',
    icon: getDualSwordSkillIconSpec(7),
    classId: 'knight',
    form: 'normal',
    damageScale: 3.3,
    range: 8.5,
    aoeRadius: 4.8,
  },
  {
    id: 'knight_ds_9',
    slotIndex: 8,
    level: 50,
    name: 'Royal Valkyrie Judgement',
    nameTh: 'พิพากษาราชันย์ดาบคู่',
    descTh: 'ท่าไม้ตายสูงสุด Lv.50 ปลดปล่อยคมดาบจักรพรรดิทอง-แดงชาดฟาดผ่ามิติและถล่มวงแหวนอัญมณี',
    goldCost: 18000,
    castTime: 3.20,
    cooldown: 14.0,
    vfxPreset: 'crimson_gold_judgement',
    vfxTheme: 'crimson',
    posePreset: 'ds_valkyrie_judgement',
    icon: getDualSwordSkillIconSpec(8),
    classId: 'knight',
    form: 'normal',
    damageScale: 4.2,
    range: 7.5,
    aoeRadius: 6.2,
  },
];

export const ELF_BOW_SKILLS: readonly SkillMetadata[] = [
  {
    id: 'elf_bow_1',
    slotIndex: 0,
    level: 1,
    name: 'Emerald Quick Dash',
    nameTh: 'ศรมรกตความเร็วแสง',
    descTh: 'พุ่งตัวเร็วพร้อมเงาติดตาสีเขียวมรกต ยิงศร bowkill เสริมลมพุ่งทะลวงฉับไว',
    goldCost: 0,
    castTime: 0.68,
    cooldown: 2.8,
    vfxPreset: 'azure_triple_shot',
    vfxTheme: 'azure',
    posePreset: 'bow_emerald_quick',
    icon: getElfBowSkillIconSpec(0),
    classId: 'elf',
    form: 'normal',
    damageScale: 1.25,
    range: 19,
    aoeRadius: 2.4,
  },
  {
    id: 'elf_bow_2',
    slotIndex: 1,
    level: 10,
    name: 'Sonic Gale Volley',
    nameTh: 'คลื่นลมศรโซนิค',
    descTh: 'ก้าวพริบตาทิ้งเงาลมสีเขียว ปล่อยคลื่นกระแทกโซนิคและระดมยิงชุดศรความเร็วสูง',
    goldCost: 600,
    castTime: 0.82,
    cooldown: 4.2,
    vfxPreset: 'azure_sky_rain',
    vfxTheme: 'azure',
    posePreset: 'bow_wind_volley',
    icon: getElfBowSkillIconSpec(1),
    classId: 'elf',
    form: 'normal',
    damageScale: 1.55,
    range: 20,
    aoeRadius: 3.4,
  },
  {
    id: 'elf_bow_3',
    slotIndex: 2,
    level: 15,
    name: 'Sonic Drill Arrow',
    nameTh: 'ศรเกลียวลมโซนิคทะลวง',
    descTh: 'ยิงลูกศร bowkill พันเกลียวลมพายุทะลวงอากาศ พร้อมวงคลื่นโซนิคและเศษลมกระจาย',
    goldCost: 1200,
    castTime: 0.82,
    cooldown: 4.8,
    vfxPreset: 'steel_gold_pierce',
    vfxTheme: 'azure',
    posePreset: 'bow_twin_pierce',
    icon: getElfBowSkillIconSpec(2),
    classId: 'elf',
    form: 'normal',
    damageScale: 1.85,
    range: 22,
    aoeRadius: 3.0,
  },
  {
    id: 'elf_bow_4',
    slotIndex: 3,
    level: 20,
    name: 'Emerald Cyclone Shot',
    nameTh: 'พายุศรไซโคลนมรกต',
    descTh: 'ปลดปล่อยศรสายลมสร้างพายุหมุนสีเขียวมรกตดูดกลืนและกระแทกศัตรูเป็นวงกว้าง',
    goldCost: 2000,
    castTime: 0.96,
    cooldown: 5.8,
    vfxPreset: 'azure_ground_spears',
    vfxTheme: 'azure',
    posePreset: 'bow_gale_tornado',
    icon: getElfBowSkillIconSpec(3),
    classId: 'elf',
    form: 'normal',
    damageScale: 2.15,
    range: 19,
    aoeRadius: 4.5,
  },
  {
    id: 'elf_bow_5',
    slotIndex: 4,
    level: 25,
    name: 'Windburst Arrow Rain',
    nameTh: 'ฝนศรวายุมรกต',
    descTh: 'ยิงขึ้นเวหาเปิดวังวนลมสีเขียว โปรยห่าลูกศรแสง bowkill ลงทั่วพื้นที่เป้าหมาย',
    goldCost: 3200,
    castTime: 1.0,
    cooldown: 6.8,
    vfxPreset: 'azure_radial_spin',
    vfxTheme: 'azure',
    posePreset: 'bow_multi_rain',
    icon: getElfBowSkillIconSpec(4),
    classId: 'elf',
    form: 'normal',
    damageScale: 2.45,
    range: 20,
    aoeRadius: 5.0,
  },
  {
    id: 'elf_bow_6',
    slotIndex: 5,
    level: 30,
    name: 'Emerald Storm Lance',
    nameTh: 'หอกศรอัสนีมรกตทอง',
    descTh: 'อัดประจุวายุสีมรกตทองเต็มคันธนู ยิงศรพลังงานความเร็วเหนือเสียงทะลุแนวศัตรู',
    goldCost: 5000,
    castTime: 1.08,
    cooldown: 8.2,
    vfxPreset: 'azure_seraph_1',
    vfxTheme: 'gold',
    posePreset: 'bow_golden_lightning',
    icon: getElfBowSkillIconSpec(5),
    classId: 'elf',
    form: 'normal',
    damageScale: 2.85,
    range: 22,
    aoeRadius: 4.8,
  },
  {
    id: 'elf_bow_7',
    slotIndex: 6,
    level: 35,
    name: 'Phoenix Arrow Rain',
    nameTh: 'ฝนศรพายุฟีนิกซ์ 10 ดอก',
    descTh: 'ย่อยิงศรฟีนิกซ์มรกต 10 ดอกพุ่งทะยานขึ้นฟ้า 45-60 องศา กางแผ่เป็นม่านฝนศรอุกกาบาตกระหน่ำทะลุเป้า 400% ATK พร้อมสตั๊นลมและกระแทกล้มระเบิดวงแหวนรูน',
    goldCost: 7500,
    castTime: 2.25,
    cooldown: 9.0,
    vfxPreset: 'azure_seraph_2',
    vfxTheme: 'azure',
    posePreset: 'bow_lv35_phoenix_rain',
    icon: getElfBowSkillIconSpec(6),
    classId: 'elf',
    form: 'normal',
    damageScale: 4.0,
    range: 23,
    aoeRadius: 6.2,
  },
  {
    id: 'elf_bow_8',
    slotIndex: 7,
    level: 40,
    name: 'Emerald Phoenix Rain',
    nameTh: 'ฝนศรฟีนิกซ์มรกต',
    descTh: 'หมุนตัวถอยย่อชาร์จเกลียวลมมรกต ยิงศรปีกฟีนิกซ์พุ่งตรงใส่เป้าหมาย ตีลังกากลับหลังทะยานเวหา ระดมฝนศร 5 ระลอก แล้วดิ่งกระแทกเสาวายุวงแหวนรูน',
    goldCost: 11000,
    castTime: 2.6,
    cooldown: 10.5,
    vfxPreset: 'crimson_phantom_barrage',
    vfxTheme: 'azure',
    posePreset: 'bow_lv40_phoenix_rain',
    icon: getElfBowSkillIconSpec(7),
    classId: 'elf',
    form: 'normal',
    damageScale: 3.7,
    range: 24,
    aoeRadius: 6.8,
  },
  {
    id: 'elf_bow_9',
    slotIndex: 8,
    level: 50,
    name: 'Storm Phoenix Arrow',
    nameTh: 'ศรพายุฟีนิกซ์',
    descTh: 'ย่อตัวพุ่งหลบซ้ายแบบอมตะ ยิงศรวายุ 3 ดอก วาร์ปพายุโผล่ขวาซัดอีก 3 ดอก ตีลังกาวงลมลอยฟ้า แล้วดิ่งยิงศรฟีนิกซ์ยักษ์ปักพิภพ 450% ATK พร้อมเลือดลมไหล 3 วินาที (ร่ายไวสมดุล 2.8s)',
    goldCost: 18000,
    castTime: 2.8,
    cooldown: 11.5,
    vfxPreset: 'crimson_gold_judgement',
    vfxTheme: 'azure',
    posePreset: 'bow_storm_phoenix',
    icon: STORM_PHOENIX_ICON_URL,
    classId: 'elf',
    form: 'normal',
    damageScale: 4.5,
    range: 26,
    aoeRadius: 9.2,
  },
];

export const KNIGHT_SERAPH_SKILLS: readonly SkillMetadata[] = [
  {
    id: 'knight_seraph_1',
    slotIndex: 0,
    level: 1,
    name: 'Seraphic Wing Burst',
    nameTh: 'สยายปีกเทพระเบิดพลัง',
    descTh: 'ปลดปล่อยคลื่นปีกเทวทูตสาดสายฟ้าศักดิ์สิทธิ์รอบกาย',
    goldCost: 0,
    castTime: 1.08,
    cooldown: 3.5,
    vfxPreset: 'azure_seraph_1',
    vfxTheme: 'azure',
    posePreset: 'legacy',
    legacyKit: 'seraph_sword',
    legacySlot: 1,
    icon: '/ui/skills/seraph_sword_1.webp',
    classId: 'knight',
    form: 'seraph',
    damageScale: 1.8,
    range: 5.0,
    aoeRadius: 5.2,
  },
  {
    id: 'knight_seraph_2',
    slotIndex: 1,
    level: 1,
    name: 'Radiant Twin Cleave',
    nameTh: 'ดาบแสงเทวทูตผ่าคู่',
    descTh: 'ฟาดคมดาบแสงซ้าย-ขวาต่อเนื่องพร้อมคลื่นอัสนี',
    goldCost: 0,
    castTime: 0.9,
    cooldown: 5.2,
    vfxPreset: 'azure_seraph_2',
    vfxTheme: 'azure',
    posePreset: 'legacy',
    legacyKit: 'seraph_sword',
    legacySlot: 2,
    icon: '/ui/skills/seraph_sword_2.webp',
    classId: 'knight',
    form: 'seraph',
    damageScale: 2.1,
    range: 6.0,
    aoeRadius: 3.8,
  },
  {
    id: 'knight_seraph_3',
    slotIndex: 2,
    level: 1,
    name: 'Archangel Plunge',
    nameTh: 'เหินเวหาทุบปฐพี',
    descTh: 'ทะยานขึ้นฟ้าแล้วทุบดาบคู่เทวทูตลงกระแทกพื้น',
    goldCost: 0,
    castTime: 1.24,
    cooldown: 7.2,
    vfxPreset: 'azure_seraph_3',
    vfxTheme: 'azure',
    posePreset: 'legacy',
    legacyKit: 'seraph_sword',
    legacySlot: 3,
    icon: '/ui/skills/seraph_sword_3.webp',
    classId: 'knight',
    form: 'seraph',
    damageScale: 2.5,
    range: 6.0,
    aoeRadius: 5.4,
  },
  {
    id: 'knight_seraph_4',
    slotIndex: 3,
    level: 1,
    name: 'Divine God Sword Drop',
    nameTh: 'มหาวชิระเทพลงทัณฑ์',
    descTh: 'รัวฟัน 5 จังหวะแล้วอัญเชิญดาบเทพยักษ์ฟาดจากฟากฟ้า',
    goldCost: 0,
    castTime: 1.52,
    cooldown: 12.0,
    vfxPreset: 'azure_seraph_4',
    vfxTheme: 'gold',
    posePreset: 'legacy',
    legacyKit: 'seraph_sword',
    legacySlot: 4,
    icon: '/ui/skills/seraph_sword_4.webp',
    classId: 'knight',
    form: 'seraph',
    damageScale: 3.6,
    range: 8.0,
    aoeRadius: 7.2,
  },
];

export const ELF_SERAPH_SKILLS: readonly SkillMetadata[] = [
  {
    id: 'elf_seraph_1',
    slotIndex: 0,
    level: 1,
    name: 'Valkyrie Wing Arrow',
    nameTh: 'ศรปีกแสงสวรรค์',
    descTh: 'ยิงศรเทพขนาดยักษ์พร้อมคลื่นปีกแสงศักดิ์สิทธิ์',
    goldCost: 0,
    castTime: 0.92,
    cooldown: 3.5,
    vfxPreset: 'azure_seraph_bow_1',
    vfxTheme: 'azure',
    posePreset: 'legacy',
    legacyKit: 'seraph_bow',
    legacySlot: 1,
    icon: '/ui/skills/seraph_bow_1.webp',
    classId: 'elf',
    form: 'seraph',
    damageScale: 2.0,
    range: 20,
    aoeRadius: 3.5,
  },
  {
    id: 'elf_seraph_2',
    slotIndex: 1,
    level: 1,
    name: 'Celestial Lance Drop',
    nameTh: 'ศรยักษ์พิพากษา',
    descTh: 'อัญเชิญมหาศรเทพขนาดยักษ์พุ่งลงจากท้องฟ้า',
    goldCost: 0,
    castTime: 1.14,
    cooldown: 5.2,
    vfxPreset: 'azure_seraph_bow_2',
    vfxTheme: 'azure',
    posePreset: 'legacy',
    legacyKit: 'seraph_bow',
    legacySlot: 2,
    icon: '/ui/skills/seraph_bow_2.webp',
    classId: 'elf',
    form: 'seraph',
    damageScale: 2.5,
    range: 20,
    aoeRadius: 6.5,
  },
  {
    id: 'elf_seraph_3',
    slotIndex: 2,
    level: 1,
    name: 'Astral Step Volley',
    nameTh: 'ย่างก้าวดาราสังหาร',
    descTh: 'หมุนตัวถอยหลังยิงศรเวทสายฟ้า 3 นัดต่อเนื่อง',
    goldCost: 0,
    castTime: 1.38,
    cooldown: 7.2,
    vfxPreset: 'azure_seraph_bow_3',
    vfxTheme: 'azure',
    posePreset: 'legacy',
    legacyKit: 'seraph_bow',
    legacySlot: 3,
    icon: '/ui/skills/seraph_bow_3.webp',
    classId: 'elf',
    form: 'seraph',
    damageScale: 2.7,
    range: 20,
    aoeRadius: 3.2,
  },
  {
    id: 'elf_seraph_4',
    slotIndex: 3,
    level: 1,
    name: 'Lightning Prison Cage',
    nameTh: 'กรงขังอัสนีบาตเทพ',
    descTh: 'กางวงเวทขังศัตรูด้วยเสาสายฟ้าและบีบอัดระเบิดพลังสูงสุด',
    goldCost: 0,
    castTime: 2.12,
    cooldown: 12.0,
    vfxPreset: 'azure_seraph_bow_4',
    vfxTheme: 'azure',
    posePreset: 'legacy',
    legacyKit: 'seraph_bow',
    legacySlot: 4,
    icon: '/ui/skills/seraph_bow_4.webp',
    classId: 'elf',
    form: 'seraph',
    damageScale: 3.8,
    range: 18,
    aoeRadius: 6.8,
  },
];

export const MAGE_ORB_SKILLS: readonly SkillMetadata[] = [
  {
    id: 'mage_orb_1',
    slotIndex: 0,
    level: 1,
    name: 'Arcane Bolt',
    nameTh: 'ศรเวทสายฟ้า',
    descTh: 'ยิงศรเวทมนตร์ประจุสายฟ้าสีม่วงเข้มพุ่งโจมตีเป้าหมายจากระยะไกลอย่างแม่นยำ',
    goldCost: 0,
    castTime: 0.62,
    cooldown: 2.0,
    vfxPreset: 'mage_arcane_bolt',
    vfxTheme: 'violet',
    posePreset: 'mage_arcane_bolt',
    legacyKit: 'normal_orb',
    legacySlot: 1,
    icon: getMageOrbSkillIconSpec(0),
    classId: 'mage',
    form: 'normal',
    damageScale: 1.4,
    range: 17,
    aoeRadius: 2.2,
  },
  {
    id: 'mage_orb_2',
    slotIndex: 1,
    level: 10,
    name: 'Chain Spark',
    nameTh: 'ประกายสายฟ้าชิ่ง',
    descTh: 'ปล่อยประกายสายฟ้าสีม่วงสว่างชิ่งต่อเนื่องระหว่างศัตรูที่อยู่ใกล้เคียง',
    goldCost: 500,
    castTime: 0.78,
    cooldown: 3.5,
    vfxPreset: 'mage_chain_spark',
    vfxTheme: 'violet',
    posePreset: 'mage_chain_spark',
    legacyKit: 'normal_orb',
    legacySlot: 1,
    icon: getMageOrbSkillIconSpec(1),
    classId: 'mage',
    form: 'normal',
    damageScale: 1.7,
    range: 17,
    aoeRadius: 4.5,
  },
  {
    id: 'mage_orb_3',
    slotIndex: 2,
    level: 15,
    name: 'Abyssal Lance',
    nameTh: 'หอกเวททมิฬทะลวง',
    descTh: 'รวบรวมพลังอเวจีจากคฑาเวทแล้วยิงหอกเวททมิฬสีม่วงเข้มทะลวงเป็นแนวเส้นตรง',
    goldCost: 1100,
    castTime: 0.84,
    cooldown: 4.5,
    vfxPreset: 'mage_abyssal_lance',
    vfxTheme: 'violet',
    posePreset: 'mage_abyssal_lance',
    legacyKit: 'normal_orb',
    legacySlot: 2,
    icon: getMageOrbSkillIconSpec(2),
    classId: 'mage',
    form: 'normal',
    damageScale: 1.95,
    range: 18,
    aoeRadius: 3.2,
  },
  {
    id: 'mage_orb_4',
    slotIndex: 3,
    level: 20,
    name: 'Tempest Ring',
    nameTh: 'วงแหวนพายุสายฟ้า',
    descTh: 'ปลดปล่อยวงแหวนสายฟ้าสีม่วงสว่างรอบตัว สาดประกายไฟฟ้าโจมตีศัตรูรอบทิศ',
    goldCost: 2200,
    castTime: 0.92,
    cooldown: 5.5,
    vfxPreset: 'mage_tempest_ring',
    vfxTheme: 'violet',
    posePreset: 'mage_tempest_ring',
    legacyKit: 'normal_orb',
    legacySlot: 3,
    icon: getMageOrbSkillIconSpec(3),
    classId: 'mage',
    form: 'normal',
    damageScale: 2.15,
    range: 10,
    aoeRadius: 6.2,
  },
  {
    id: 'mage_orb_5',
    slotIndex: 4,
    level: 25,
    name: 'Violet Nova',
    nameTh: 'ระเบิดซูเปอร์โนวาม่วง',
    descTh: 'อัดแน่นพลังงานคฑาเวทแล้วระเบิดคลื่นโนวาสีม่วงเจิดจ้าใส่จุดเป้าหมาย',
    goldCost: 3800,
    castTime: 1.0,
    cooldown: 6.5,
    vfxPreset: 'mage_violet_nova',
    vfxTheme: 'violet',
    posePreset: 'mage_violet_nova',
    legacyKit: 'normal_orb',
    legacySlot: 3,
    icon: getMageOrbSkillIconSpec(4),
    classId: 'mage',
    form: 'normal',
    damageScale: 2.35,
    range: 16,
    aoeRadius: 5.5,
  },
  {
    id: 'mage_orb_6',
    slotIndex: 5,
    level: 30,
    name: 'Storm Vortex',
    nameTh: 'พายุหมุนเวทอเวจี',
    descTh: 'อัญเชิญวังวนพายุสายฟ้าอเวจีหมุนฟาดฟันและช็อตศัตรูในพื้นที่อย่างต่อเนื่อง',
    goldCost: 6000,
    castTime: 1.12,
    cooldown: 7.5,
    vfxPreset: 'mage_storm_vortex',
    vfxTheme: 'violet',
    posePreset: 'mage_storm_vortex',
    legacyKit: 'normal_orb',
    legacySlot: 2,
    icon: getMageOrbSkillIconSpec(5),
    classId: 'mage',
    form: 'normal',
    damageScale: 2.6,
    range: 16,
    aoeRadius: 5.8,
  },
  {
    id: 'mage_orb_7',
    slotIndex: 6,
    level: 35,
    name: 'Abyssal Singularity',
    nameTh: 'หลุมดำดาราอเวจี',
    descTh: 'ลอยตัวกางวงแหวนเวทม่วงดำรัศมี 5 เมตร เรียก 6 หลุมดำดูดศัตรูเข้ามารวมกันแล้วระเบิดสายฟ้าม่วงรุนแรงพร้อมสถานะสตัน',
    goldCost: 9000,
    castTime: 4.0,
    cooldown: 8.5,
    vfxPreset: 'mage_thunder_cataclysm',
    vfxTheme: 'violet',
    posePreset: 'mage_thunder_cataclysm',
    legacyKit: 'normal_orb',
    legacySlot: 4,
    icon: getMageOrbSkillIconSpec(6),
    classId: 'mage',
    form: 'normal',
    damageScale: 3.2,
    range: 17,
    aoeRadius: 5.0,
  },
  {
    id: 'mage_orb_8',
    slotIndex: 7,
    level: 40,
    name: 'Spear of Satan',
    nameTh: 'หอกเพลิงซาตาน',
    descTh: 'ลอยตัวอัญเชิญตราผนึกปิศาจเหนือศีรษะ ก่อร่างหอกเพลิงโลหิตม่วงดำพุ่งทะลวงเป้าหมายและระเบิดหลุมเพลิงเผาไหม้รุนแรง',
    goldCost: 14000,
    castTime: 4.0,
    cooldown: 9.5,
    vfxPreset: 'mage_sovereign_aegis',
    vfxTheme: 'violet',
    posePreset: 'mage_sovereign_aegis',
    legacyKit: 'normal_orb',
    legacySlot: 3,
    icon: getMageOrbSkillIconSpec(7),
    classId: 'mage',
    form: 'normal',
    damageScale: 4.2,
    range: 16,
    aoeRadius: 6.4,
  },
  {
    id: 'mage_orb_9',
    slotIndex: 8,
    level: 50,
    name: 'Astral Frost Meteor',
    nameTh: 'มหาเวทอุกกาบาตเหมันต์ดารา',
    descTh: 'เปิดประตูมิติ 4 ทิศ วาร์ปฟาดฟันก่อนเทเลพอร์ตเหนือวงแหวนฟากฟ้า ปล่อยฝนอุกกาบาตน้ำแข็งม่วง 5 ระลอกและระเบิดผลึกแช่แข็ง',
    goldCost: 25000,
    castTime: 4.0,
    cooldown: 12.0,
    vfxPreset: 'mage_astral_apocalypse',
    vfxTheme: 'violet',
    posePreset: 'mage_astral_apocalypse',
    legacyKit: 'normal_orb',
    legacySlot: 4,
    icon: getMageOrbSkillIconSpec(8),
    classId: 'mage',
    form: 'normal',
    damageScale: 5.5,
    range: 18,
    aoeRadius: 7.5,
  },
];

export const MAGE_SERAPH_SKILLS: readonly SkillMetadata[] = [
  {
    id: 'mage_seraph_1',
    slotIndex: 0,
    level: 1,
    name: 'Seraphic Void Tempest',
    nameTh: 'พายุวงแหวนอเวจีคู่',
    descTh: 'ประสานลูกแก้วคู่สร้างวงแหวนสายฟ้าสีม่วงเข้มสว่างระเบิดรอบกายและเป้าหมาย',
    goldCost: 0,
    castTime: 0.9,
    cooldown: 3.5,
    vfxPreset: 'mage_seraph_1',
    vfxTheme: 'violet',
    posePreset: 'legacy',
    legacyKit: 'seraph_orb',
    legacySlot: 1,
    icon: getMageSeraphSkillIconSpec(0),
    classId: 'mage',
    form: 'seraph',
    damageScale: 2.15,
    range: 18,
    aoeRadius: 5.5,
  },
  {
    id: 'mage_seraph_2',
    slotIndex: 1,
    level: 1,
    name: 'Twin Abyssal Vortex',
    nameTh: 'วังวนอัสนีลูกแก้วคู่',
    descTh: 'เรียกพายุหมุนเวทอเวจีประสานสายฟ้าม่วงดูดซับและบดขยี้ศัตรูต่อเนื่อง',
    goldCost: 0,
    castTime: 1.12,
    cooldown: 5.2,
    vfxPreset: 'mage_seraph_2',
    vfxTheme: 'violet',
    posePreset: 'legacy',
    legacyKit: 'seraph_orb',
    legacySlot: 2,
    icon: getMageSeraphSkillIconSpec(1),
    classId: 'mage',
    form: 'seraph',
    damageScale: 2.6,
    range: 18,
    aoeRadius: 6.4,
  },
  {
    id: 'mage_seraph_3',
    slotIndex: 2,
    level: 1,
    name: 'Celestial Thunder Drop',
    nameTh: 'อัสนีบาตพิพากษาสวรรค์',
    descTh: 'สยายปีกเทพแห่งอเวจีปล่อยเสาสายฟ้าสีม่วงกระหน่ำถล่มพื้นปฐพี',
    goldCost: 0,
    castTime: 1.28,
    cooldown: 7.2,
    vfxPreset: 'mage_seraph_3',
    vfxTheme: 'violet',
    posePreset: 'legacy',
    legacyKit: 'seraph_orb',
    legacySlot: 3,
    icon: getMageSeraphSkillIconSpec(2),
    classId: 'mage',
    form: 'seraph',
    damageScale: 2.95,
    range: 18,
    aoeRadius: 7.0,
  },
  {
    id: 'mage_seraph_4',
    slotIndex: 3,
    level: 1,
    name: 'Eternal Astral Cataclysm',
    nameTh: 'อวสานดาราจักรพรรดิม่วง',
    descTh: 'รวมพลังลูกแก้วเวทคู่และปีกร่างแปลง ระเบิดอัสนีบาตมิติดาราทำลายล้างสูงสุด',
    goldCost: 0,
    castTime: 1.64,
    cooldown: 12.0,
    vfxPreset: 'mage_seraph_4',
    vfxTheme: 'violet',
    posePreset: 'legacy',
    legacyKit: 'seraph_orb',
    legacySlot: 4,
    icon: getMageSeraphSkillIconSpec(3),
    classId: 'mage',
    form: 'seraph',
    damageScale: 3.9,
    range: 19,
    aoeRadius: 8.2,
  },
];

export const ASSASSIN_DAGGER_SKILLS: readonly SkillMetadata[] = ASSASSIN_HUMAN_SKILLS.map((sk) => ({
  id: sk.id,
  slotIndex: sk.slotIndex,
  level: sk.level,
  name: sk.name,
  nameTh: sk.nameTh,
  descTh: sk.descTh,
  goldCost: sk.goldCost,
  castTime: sk.castTime,
  cooldown: sk.cooldown,
  vfxPreset: sk.vfxPreset,
  vfxTheme: 'crimson' as const,
  posePreset: sk.vfxPreset as DaggerPosePreset,
  legacyKit: 'normal_dagger' as SkillKitId,
  legacySlot: ((sk.slotIndex % 4) + 1) as SkillSlot,
  icon: getAssassinSkillIconSpec(sk.sheetIndex),
  classId: 'assassin' as const,
  form: 'normal' as const,
  damageScale: sk.damageScale,
  range: sk.range,
  aoeRadius: sk.aoeRadius,
}));

export const ASSASSIN_WOLF_FORM_SKILLS: readonly SkillMetadata[] = ASSASSIN_WOLF_SKILLS.map((sk) => ({
  id: sk.id,
  slotIndex: sk.slotIndex,
  level: sk.level,
  name: sk.name,
  nameTh: sk.nameTh,
  descTh: sk.descTh,
  goldCost: sk.goldCost,
  castTime: sk.castTime,
  cooldown: sk.cooldown,
  vfxPreset: sk.vfxPreset,
  vfxTheme: 'crimson' as const,
  posePreset: sk.vfxPreset as DaggerPosePreset,
  legacyKit: 'seraph_dagger' as SkillKitId,
  legacySlot: (sk.slotIndex + 1) as SkillSlot,
  icon: getAssassinWolfSkillIconSpec(sk.sheetIndex),
  classId: 'assassin' as const,
  form: 'seraph' as const,
  damageScale: sk.damageScale,
  range: sk.range,
  aoeRadius: sk.aoeRadius,
}));

export const KNIGHT_BUFF_SKILLS: readonly SkillMetadata[] = [
  {
    id: 'knight_buff_5',
    slotIndex: 9,
    level: 5,
    name: 'FORTIFY',
    nameTh: 'เสริมแกร่งอัศวิน',
    descTh: 'เพิ่มป้องกัน +75, โจมตี +75, เลือดสูงสุด +200 · แสดงผล 10 นาที · คูลดาวน์ 0 วินาที (ใช้ต่อเนื่องได้เมื่อบัพใกล้หมดกระพริบเตือน ≤10 วิ หรือหมดอายุแล้ว)',
    goldCost: 300,
    castTime: 0.58,
    cooldown: 0,
    vfxPreset: 'buff_gold_fortify',
    vfxTheme: 'gold',
    posePreset: 'buff',
    icon: '/assets/buffs/knight_buff_5.png',
    classId: 'knight',
    form: 'normal',
    damageScale: 0,
    range: 0,
    aoeRadius: 0,
    isBuff: true,
    buffTier: 'lv5',
    buffDurationSec: 600,
    buffEffects: { defFlat: 75, atkFlat: 75, maxHpFlat: 200 },
  },
  {
    id: 'knight_buff_45',
    slotIndex: 10,
    level: 45,
    name: 'BASTION',
    nameTh: 'ป้อมปราการศักดิ์สิทธิ์',
    descTh: 'ดูดซับ/ลดดาเมจ 10%, เพิ่มโจมตี +3% · แสดงผล 2 นาที · คูลดาวน์ 3 นาที (มีช่วงว่าง 1 นาทีก่อนใช้ซ้ำได้)',
    goldCost: 14000,
    castTime: 0.68,
    cooldown: 180,
    vfxPreset: 'buff_gold_bastion',
    vfxTheme: 'gold',
    posePreset: 'buff',
    icon: '/assets/buffs/knight_buff_45.png',
    classId: 'knight',
    form: 'normal',
    damageScale: 0,
    range: 0,
    aoeRadius: 0,
    isBuff: true,
    buffTier: 'lv45',
    buffDurationSec: 120,
    buffEffects: { damageReductionPct: 0.10, atkPct: 0.03 },
  },
];

export const ELF_BUFF_SKILLS: readonly SkillMetadata[] = [
  {
    id: 'elf_buff_5',
    slotIndex: 9,
    level: 5,
    name: 'SWIFT EYE',
    nameTh: 'เนตรวายุเฉียบคม',
    descTh: 'เพิ่มคริติคอล +10%, ความเร็วโจมตี +5% · แสดงผล 10 นาที · คูลดาวน์ 0 วินาที (ใช้ต่อเนื่องได้เมื่อบัพใกล้หมดกระพริบเตือน ≤10 วิ หรือหมดอายุแล้ว)',
    goldCost: 300,
    castTime: 0.58,
    cooldown: 0,
    vfxPreset: 'buff_emerald_swift',
    vfxTheme: 'azure',
    posePreset: 'buff',
    icon: '/assets/buffs/elf_buff_5.png',
    classId: 'elf',
    form: 'normal',
    damageScale: 0,
    range: 0,
    aoeRadius: 0,
    isBuff: true,
    buffTier: 'lv5',
    buffDurationSec: 600,
    buffEffects: { critRatePct: 0.10, attackSpeedPct: 0.05 },
  },
  {
    id: 'elf_buff_45',
    slotIndex: 10,
    level: 45,
    name: 'WIND GRACE',
    nameTh: 'พรแห่งสายลม',
    descTh: 'เพิ่มโจมตี +200, ป้องกัน +50, ฟื้นเลือด 0.25% Max HP/วิ · แสดงผล 2 นาที · คูลดาวน์ 3 นาที (มีช่วงว่าง 1 นาทีก่อนใช้ซ้ำได้)',
    goldCost: 14000,
    castTime: 0.68,
    cooldown: 180,
    vfxPreset: 'buff_emerald_grace',
    vfxTheme: 'azure',
    posePreset: 'buff',
    icon: '/assets/buffs/elf_buff_45.png',
    classId: 'elf',
    form: 'normal',
    damageScale: 0,
    range: 0,
    aoeRadius: 0,
    isBuff: true,
    buffTier: 'lv45',
    buffDurationSec: 120,
    buffEffects: { atkFlat: 200, defFlat: 50, hpRegenPctPerSec: 0.0025 },
  },
];

export const MAGE_BUFF_SKILLS: readonly SkillMetadata[] = [
  {
    id: 'mage_buff_5',
    slotIndex: 9,
    level: 5,
    name: 'ARCANE FORCE',
    nameTh: 'พลังอาคมผสาน',
    descTh: 'เพิ่มโจมตี +200, ดาเมจสกิล +10% · แสดงผล 10 นาที · คูลดาวน์ 0 วินาที (ใช้ต่อเนื่องได้เมื่อบัพใกล้หมดกระพริบเตือน ≤10 วิ หรือหมดอายุแล้ว)',
    goldCost: 300,
    castTime: 0.58,
    cooldown: 0,
    vfxPreset: 'buff_violet_force',
    vfxTheme: 'violet',
    posePreset: 'buff',
    icon: '/assets/buffs/mage_buff_5.png',
    classId: 'mage',
    form: 'normal',
    damageScale: 0,
    range: 0,
    aoeRadius: 0,
    isBuff: true,
    buffTier: 'lv5',
    buffDurationSec: 600,
    buffEffects: { atkFlat: 200, skillDamagePct: 0.10 },
  },
  {
    id: 'mage_buff_45',
    slotIndex: 10,
    level: 45,
    name: 'OVERCLOCK',
    nameTh: 'เร่งพลังเวทเกินขีด',
    descTh: 'ลดคูลดาวน์สกิล 20%, โจมตี +100, ลดป้องกัน 10%, เสียเลือด 300 (ไม่ตาย/คงเหลือขั้นต่ำ 1 HP) · แสดงผล 2 นาที · คูลดาวน์ 3 นาที (มีช่วงว่าง 1 นาที)',
    goldCost: 14000,
    castTime: 0.68,
    cooldown: 180,
    vfxPreset: 'buff_violet_overclock',
    vfxTheme: 'violet',
    posePreset: 'buff',
    icon: '/assets/buffs/mage_buff_45.png',
    classId: 'mage',
    form: 'normal',
    damageScale: 0,
    range: 0,
    aoeRadius: 0,
    isBuff: true,
    buffTier: 'lv45',
    buffDurationSec: 120,
    buffEffects: { skillCooldownReductionPct: 20, atkFlat: 100, defPct: -0.10, hpCostFlatOnCast: 300 },
  },
];

export const ASSASSIN_BUFF_SKILLS: readonly SkillMetadata[] = [
  {
    id: 'assassin_buff_5',
    slotIndex: 9,
    level: 5,
    name: 'SHADOW HASTE',
    nameTh: 'ก้าวเงาว่องไว',
    descTh: 'เพิ่มความเร็วโจมตี +10%, ความเร็วเคลื่อนที่ +10% · แสดงผล 10 นาที · คูลดาวน์ 0 วินาที (ใช้ต่อเนื่องได้เมื่อบัพใกล้หมดกระพริบเตือน ≤10 วิ หรือหมดอายุแล้ว)',
    goldCost: 300,
    castTime: 0.58,
    cooldown: 0,
    vfxPreset: 'buff_crimson_haste',
    vfxTheme: 'crimson',
    posePreset: 'buff',
    icon: '/assets/buffs/assassin_buff_5.png',
    classId: 'assassin',
    form: 'normal',
    damageScale: 0,
    range: 0,
    aoeRadius: 0,
    isBuff: true,
    buffTier: 'lv5',
    buffDurationSec: 600,
    buffEffects: { attackSpeedPct: 0.10, moveSpeedPct: 0.10 },
  },
  {
    id: 'assassin_buff_45',
    slotIndex: 10,
    level: 45,
    name: 'FATAL STRIKE',
    nameTh: 'สังหารเฉียบขาด',
    descTh: 'เพิ่มคริติคอล +5%, แรงคริติคอล +0.75× · แสดงผล 2 นาที · คูลดาวน์ 3 นาที (มีช่วงว่าง 1 นาทีก่อนใช้ซ้ำได้)',
    goldCost: 14000,
    castTime: 0.68,
    cooldown: 180,
    vfxPreset: 'buff_crimson_fatal',
    vfxTheme: 'crimson',
    posePreset: 'buff',
    icon: '/assets/buffs/assassin_buff_45.png',
    classId: 'assassin',
    form: 'normal',
    damageScale: 0,
    range: 0,
    aoeRadius: 0,
    isBuff: true,
    buffTier: 'lv45',
    buffDurationSec: 120,
    buffEffects: { critRatePct: 0.05, critDmgFlat: 0.75 },
  },
];

export const ALL_BUFF_SKILLS: readonly SkillMetadata[] = [
  ...KNIGHT_BUFF_SKILLS,
  ...ELF_BUFF_SKILLS,
  ...MAGE_BUFF_SKILLS,
  ...ASSASSIN_BUFF_SKILLS,
];

export const ALL_SKILLS: readonly SkillMetadata[] = [
  ...KNIGHT_DUAL_SWORDS_SKILLS,
  ...KNIGHT_BUFF_SKILLS,
  ...ELF_BOW_SKILLS,
  ...ELF_BUFF_SKILLS,
  ...MAGE_ORB_SKILLS,
  ...MAGE_BUFF_SKILLS,
  ...ASSASSIN_DAGGER_SKILLS,
  ...ASSASSIN_BUFF_SKILLS,
  ...KNIGHT_SERAPH_SKILLS,
  ...ELF_SERAPH_SKILLS,
  ...MAGE_SERAPH_SKILLS,
  ...ASSASSIN_WOLF_FORM_SKILLS,
];

const SKILL_BY_ID = new Map<string, SkillMetadata>(ALL_SKILLS.map((s) => [s.id, s]));

export function getSkillById(id: string | null | undefined): SkillMetadata | null {
  if (!id) return null;
  return SKILL_BY_ID.get(id) ?? null;
}

export function getBuffSkillsForClass(characterClass: CharacterClass): readonly SkillMetadata[] {
  if (characterClass === 'elf') return ELF_BUFF_SKILLS;
  if (characterClass === 'mage') return MAGE_BUFF_SKILLS;
  if (characterClass === 'assassin') return ASSASSIN_BUFF_SKILLS;
  return KNIGHT_BUFF_SKILLS;
}

export function getDefaultLearnedSkills(characterClass: CharacterClass): string[] {
  if (characterClass === 'elf') return ['elf_bow_1'];
  if (characterClass === 'mage') return ['mage_orb_1'];
  if (characterClass === 'assassin') return ['assassin_dagger_1'];
  return ['knight_ds_1'];
}

export function getLearnableSkillsForClass(characterClass: CharacterClass): readonly SkillMetadata[] {
  if (characterClass === 'elf') return [...ELF_BOW_SKILLS, ...ELF_BUFF_SKILLS];
  if (characterClass === 'mage') return [...MAGE_ORB_SKILLS, ...MAGE_BUFF_SKILLS];
  if (characterClass === 'assassin') return [...ASSASSIN_DAGGER_SKILLS, ...ASSASSIN_BUFF_SKILLS];
  return [...KNIGHT_DUAL_SWORDS_SKILLS, ...KNIGHT_BUFF_SKILLS];
}

export function getSkillsForClassAndForm(
  characterClass: CharacterClass,
  form: 'normal' | 'seraph',
): readonly SkillMetadata[] {
  if (form === 'seraph') {
    if (characterClass === 'elf') return ELF_SERAPH_SKILLS;
    if (characterClass === 'mage') return MAGE_SERAPH_SKILLS;
    if (characterClass === 'assassin') return ASSASSIN_WOLF_FORM_SKILLS;
    return KNIGHT_SERAPH_SKILLS;
  }
  if (characterClass === 'elf') return [...ELF_BOW_SKILLS, ...ELF_BUFF_SKILLS];
  if (characterClass === 'mage') return [...MAGE_ORB_SKILLS, ...MAGE_BUFF_SKILLS];
  if (characterClass === 'assassin') return [...ASSASSIN_DAGGER_SKILLS, ...ASSASSIN_BUFF_SKILLS];
  return [...KNIGHT_DUAL_SWORDS_SKILLS, ...KNIGHT_BUFF_SKILLS];
}

export function getActiveBarSkillsForState(
  characterClass: CharacterClass,
  weaponMode: 'sword' | 'bow' | 'orb' | 'dagger',
  transformed: boolean,
): readonly SkillMetadata[] {
  if (transformed) {
    if (characterClass === 'elf' || weaponMode === 'bow') {
      return ELF_SERAPH_SKILLS;
    }
    if (characterClass === 'mage' || weaponMode === 'orb') {
      return MAGE_SERAPH_SKILLS;
    }
    if (characterClass === 'assassin' || weaponMode === 'dagger') {
      return ASSASSIN_WOLF_FORM_SKILLS;
    }
    return KNIGHT_SERAPH_SKILLS;
  }
  if (characterClass === 'elf' || weaponMode === 'bow') {
    return ELF_BOW_SKILLS;
  }
  if (characterClass === 'mage' || weaponMode === 'orb') {
    return MAGE_ORB_SKILLS;
  }
  if (characterClass === 'assassin' || weaponMode === 'dagger') {
    return ASSASSIN_DAGGER_SKILLS;
  }
  return KNIGHT_DUAL_SWORDS_SKILLS;
}
