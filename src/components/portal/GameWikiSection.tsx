import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Compass,
  Coins,
  Gem,
  Hammer,
  Package,
  ScrollText,
  Search,
  ShieldAlert,
  Skull,
  Sparkles,
  Swords,
  Users,
} from 'lucide-react';
import { pickText, useLanguage } from '../../config/i18n';
import {
  ARMOR_SET_DEFS,
  ARMOR_SET_ORDER,
  AWAKEN_GOLD_COST,
  AWAKEN_MIN_UPGRADE_LEVEL,
  AWAKEN_SLOT_TIER_RANGES,
  CLASS_STAT_RECOMMENDATIONS,
  getAwakenOptionMetaLabel,
  getMonsterCombatStats,
  MAX_UPGRADE_CHANCE_SCROLLS_PER_ATTEMPT,
  MONSTER_TIER_STATS,
  UPGRADE_SUCCESS_RATES,
  type ArmorSetTier,
  type AwakenSlotPoolKey,
  type MonsterKind,
  type StarterCharacterClass,
} from '../../game/progression';
import { STORY_NPC_NAMES, STORY_QUESTS, type StoryQuestBand } from '../../game/questData';
import {
  BAG_ITEM_DEFS,
  CASH_POTION_DEFS,
  CASH_POTION_IDS,
  MAX_SAVED_LOCATIONS,
  UTILITY_SCROLL_DEFS,
  UTILITY_SCROLL_IDS,
} from '../../game/inventory';
import { DEMON_DUNGEON_ROOMS } from '../../game/demonDungeonConfig';

export type WikiTabId = 'drops' | 'monsters' | 'quests' | 'upgrade' | 'items' | 'world';

type MonsterMapFilter =
  | 'all'
  | 'heaven_forest'
  | 'demon_cave'
  | 'ghost_wasteland'
  | 'pharaoh_temple'
  | 'demon_dungeon'
  | 'ice_valley';

interface MonsterWikiMeta {
  mapId: Exclude<MonsterMapFilter, 'all'>;
  mapLabelTh: string;
  mapLabelEn: string;
  roleTh: string;
  roleEn: string;
  abilityTh: string;
  abilityEn: string;
}

const MONSTER_WIKI_META: Record<MonsterKind, MonsterWikiMeta> = {
  lv3_deer: {
    mapId: 'heaven_forest',
    mapLabelTh: 'ป่าใต้ภูเขาสวรรค์',
    mapLabelEn: 'Heaven Forest',
    roleTh: 'มอนสเตอร์ทั่วไป',
    roleEn: 'Normal',
    abilityTh: 'โจมตีประชิดด้วยเขาเหล็ก เคลื่อนที่ปานกลาง เหมาะสำหรับมือใหม่ Lv.1–5',
    abilityEn: 'Melee charge attack with moderate speed, ideal for Lv.1–5 starters.',
  },
  lv5_fierce_deer: {
    mapId: 'heaven_forest',
    mapLabelTh: 'ป่าใต้ภูเขาสวรรค์',
    mapLabelEn: 'Heaven Forest',
    roleTh: 'มอนสเตอร์ทั่วไป',
    roleEn: 'Normal',
    abilityTh: 'กวางป่าสายดุ โจมตีแรงและระยะไล่ล่ากว้างขึ้น',
    abilityEn: 'Aggressive stag with higher ATK and wider aggro range.',
  },
  lv6_wolf: {
    mapId: 'heaven_forest',
    mapLabelTh: 'ป่าใต้ภูเขาสวรรค์',
    mapLabelEn: 'Heaven Forest',
    roleTh: 'มอนสเตอร์ทั่วไป',
    roleEn: 'Normal',
    abilityTh: 'โจมตีประชิดไว ชอบไล่กัดเป็นกลุ่มรอบลานป่า',
    abilityEn: 'Fast melee prowler roaming forest clearings.',
  },
  lv9_alpha_wolf: {
    mapId: 'heaven_forest',
    mapLabelTh: 'ป่าใต้ภูเขาสวรรค์',
    mapLabelEn: 'Heaven Forest',
    roleTh: 'มอนสเตอร์ทั่วไป',
    roleEn: 'Normal',
    abilityTh: 'จ่าฝูงหมาป่า พลังโจมตีและเลือดสูงกว่าหมาป่าปกติมาก',
    abilityEn: 'Alpha pack leader with heavier bites and higher HP.',
  },
  lv11_bear: {
    mapId: 'heaven_forest',
    mapLabelTh: 'ป่าใต้ภูเขาสวรรค์',
    mapLabelEn: 'Heaven Forest',
    roleTh: 'มอนสเตอร์ทั่วไป',
    roleEn: 'Normal',
    abilityTh: 'หมีเกราะน้ำเงิน พลังป้องกันสูง ตบประชิดหนัก',
    abilityEn: 'Armored bear with high DEF and heavy melee swipes.',
  },
  lv15_black_bear: {
    mapId: 'heaven_forest',
    mapLabelTh: 'ป่าใต้ภูเขาสวรรค์',
    mapLabelEn: 'Heaven Forest',
    roleTh: 'มอนสเตอร์ทั่วไป',
    roleEn: 'Normal',
    abilityTh: 'หมีดำขนาดใหญ่ โจมตีหนักหน่วงและทนทานก่อนเข้าเขตบอสป่า',
    abilityEn: 'Large black bear guarding approaches to the forest boss.',
  },
  lv18_panther_boss: {
    mapId: 'heaven_forest',
    mapLabelTh: 'ป่าใต้ภูเขาสวรรค์',
    mapLabelEn: 'Heaven Forest',
    roleTh: 'บอสประจำแมพ',
    roleEn: 'Map Boss',
    abilityTh:
      'บอสป่า: เคลื่อนที่ไว (5.35) โจมตีประชิด 1.55× + ท่ากระโดดตะปบวงกว้าง (AoE Slam) ระยะ 4.65m',
    abilityEn:
      'Forest Boss: Fast pursuit (5.35), 1.55× heavy claw strikes and AoE slam.',
  },
  lv20_bat: {
    mapId: 'demon_cave',
    mapLabelTh: 'ถ้ำปีศาจ',
    mapLabelEn: 'Demon Cave',
    roleTh: 'มอนสเตอร์บิน',
    roleEn: 'Flying',
    abilityTh: 'บินลอยตัวเหนือพื้น โจมตีประชิดระยะ 3.65m ด้วยปีกอเวจี',
    abilityEn: 'Hovering cavern flyer with swift melee dives.',
  },
  lv23_spider: {
    mapId: 'demon_cave',
    mapLabelTh: 'ถ้ำปีศาจ',
    mapLabelEn: 'Demon Cave',
    roleTh: 'มอนสเตอร์ทั่วไป',
    roleEn: 'Normal',
    abilityTh: 'แมงมุมพิษใต้พิภพ เคลื่อนที่เร็ว ไล่ล่าระยะ 13m',
    abilityEn: 'Subterranean spider with fast lunge speed and 13m aggro.',
  },
  lv26_serpent: {
    mapId: 'demon_cave',
    mapLabelTh: 'ถ้ำปีศาจ',
    mapLabelEn: 'Demon Cave',
    roleTh: 'มอนสเตอร์ทั่วไป',
    roleEn: 'Normal',
    abilityTh: 'อสรพิษศิลาพลังป้องกันสูง ระยะตี 3.95m',
    abilityEn: 'Stone serpent with tough DEF (64) and long melee reach.',
  },
  lv31_worm_boss: {
    mapId: 'demon_cave',
    mapLabelTh: 'ถ้ำปีศาจ',
    mapLabelEn: 'Demon Cave',
    roleTh: 'บอสยิงไกล',
    roleEn: 'Ranged Boss',
    abilityTh:
      'บอสยิงไกล (ระยะ 10.8–14.3m): พ่นลูกบอลพลังงานสายฟ้าความเร็วสูง (21.5) และฟาด AoE เมื่อเข้าใกล้',
    abilityEn:
      'Ranged Boss (10.8–14.3m): Fires high-speed lightning orbs (21.5) + AoE slam.',
  },
  lv33_skeleton: {
    mapId: 'ghost_wasteland',
    mapLabelTh: 'ป่าร้างวิญญาณ',
    mapLabelEn: 'Ghost Wasteland',
    roleTh: 'มอนสเตอร์ทั่วไป',
    roleEn: 'Normal',
    abilityTh: 'นักรบโครงกระดูก โจมตีประชิดต่อเนื่อง ไล่ล่าระยะ 13.5m',
    abilityEn: 'Cursed skeletal warrior with relentless melee pressure.',
  },
  lv37_shaman: {
    mapId: 'ghost_wasteland',
    mapLabelTh: 'ป่าร้างวิญญาณ',
    mapLabelEn: 'Ghost Wasteland',
    roleTh: 'มอนสเตอร์ยิงไกล',
    roleEn: 'Ranged',
    abilityTh:
      'โจมตีระยะไกล (9.6–13.1m): ร่ายลูกไฟอเวจีความเร็ว 19.0 ใส่ผู้เล่นจากระยะไกล',
    abilityEn:
      'Ranged caster (9.6–13.1m): Launches abyssal fire projectiles at speed 19.0.',
  },
  lv44_spirit: {
    mapId: 'ghost_wasteland',
    mapLabelTh: 'ป่าร้างวิญญาณ',
    mapLabelEn: 'Ghost Wasteland',
    roleTh: 'มอนสเตอร์บินยิงไกล',
    roleEn: 'Ranged Flyer',
    abilityTh:
      'วิญญาณบินลอยตัว โจมตีระยะไกล (10.2–13.7m): ยิงคลื่นคำสาปโลหิตความเร็ว 21.0',
    abilityEn:
      'Hovering spirit shooting crimson curse bolts (range 10.2–13.7m, speed 21.0).',
  },
  lv50_red_giant_boss: {
    mapId: 'ghost_wasteland',
    mapLabelTh: 'ป่าร้างวิญญาณ',
    mapLabelEn: 'Ghost Wasteland',
    roleTh: 'บอสประจำแมพ',
    roleEn: 'Map Boss',
    abilityTh:
      'บอสยักษ์แดง: พลังโจมตีกายภาพสูงมาก (ATK 825) + ท่าทุบแผ่นดิน AoE รัศมีกว้าง',
    abilityEn:
      'Colossus Boss: High physical burst (ATK 825) + wide ground-slam AoE.',
  },
  lv51_pharaoh_guard: {
    mapId: 'pharaoh_temple',
    mapLabelTh: 'สุสารแห่งอดูบิส',
    mapLabelEn: 'Pharaoh Temple',
    roleTh: 'มอนสเตอร์ทั่วไป',
    roleEn: 'Normal',
    abilityTh: 'ผู้พิทักษ์พีระมิดชั้น 1 เกราะหนา พลังโจมตีประชิดสม่ำเสมอ',
    abilityEn: 'Lower-floor temple guardian with balanced ATK & DEF.',
  },
  lv54_pharaoh_warden: {
    mapId: 'pharaoh_temple',
    mapLabelTh: 'สุสารแห่งอดูบิส',
    mapLabelEn: 'Pharaoh Temple',
    roleTh: 'มอนสเตอร์ทั่วไป',
    roleEn: 'Normal',
    abilityTh: 'องครักษ์ศิลาชั้นกลาง ตีแรงขึ้นและไล่ล่ารวดเร็วกว่าชั้น 1',
    abilityEn: 'Mid-tier stone warden with stronger strikes and chase speed.',
  },
  lv57_pharaoh_champion: {
    mapId: 'pharaoh_temple',
    mapLabelTh: 'สุสารแห่งอดูบิส',
    mapLabelEn: 'Pharaoh Temple',
    roleTh: 'มอนสเตอร์ระดับสูง',
    roleEn: 'Elite Mob',
    abilityTh: 'แชมเปี้ยนหน้าห้องบอส HP 66,500 ATK 630 เตรียมพร้อมก่อนปะทะฟาโร',
    abilityEn: 'Upper-floor elite (66.5k HP, 630 ATK) guarding the Pharaoh chamber.',
  },
  lv60_pharaoh_boss: {
    mapId: 'pharaoh_temple',
    mapLabelTh: 'สุสารแห่งอดูบิส',
    mapLabelEn: 'Pharaoh Temple',
    roleTh: 'บอสประจำแมพ',
    roleEn: 'Map Boss',
    abilityTh:
      'บอสสุสารชั้นบนสุด: ป้องกันสูงมาก (DEF 725) ระยะตี 5.4m + ท่าทุบพื้นคลื่นทรายทองและคลื่นพลัง',
    abilityEn:
      'Temple Apex Boss: High DEF (725), 5.4m reach + golden shockwave slams.',
  },
  lv55_dun_raider: {
    mapId: 'demon_dungeon',
    mapLabelTh: 'ดันเจี้ยนบัลลังก์จอมมาร (ห้อง 1)',
    mapLabelEn: 'Demon Dungeon (Room 1)',
    roleTh: 'มอนสเตอร์ดันเจี้ยน',
    roleEn: 'Dungeon Mob',
    abilityTh: 'เกิดในห้อง 1 จำนวน 2 เวฟ (5+6 ตัว) กำจัดครบเพื่อเปิดประตูสู่ห้อง 2',
    abilityEn: 'Spawns in Room 1 across 2 waves (5+6) to unlock Gate 1.',
  },
  lv58_dun_reaver: {
    mapId: 'demon_dungeon',
    mapLabelTh: 'ดันเจี้ยนบัลลังก์จอมมาร (ห้อง 2)',
    mapLabelEn: 'Demon Dungeon (Room 2)',
    roleTh: 'มอนสเตอร์ดันเจี้ยน',
    roleEn: 'Dungeon Mob',
    abilityTh: 'เกิดในห้อง 2 จำนวน 2 เวฟ (6+6 ตัว) โจมตีรุนแรงและไวกว่าห้องแรก',
    abilityEn: 'Spawns in Room 2 across 2 waves (6+6) with heavier strikes.',
  },
  lv61_dun_stalker: {
    mapId: 'demon_dungeon',
    mapLabelTh: 'ดันเจี้ยนบัลลังก์จอมมาร (ห้อง 3)',
    mapLabelEn: 'Demon Dungeon (Room 3)',
    roleTh: 'มอนสเตอร์ดันเจี้ยน',
    roleEn: 'Dungeon Mob',
    abilityTh: 'เกิดบนสะพานเหวลาวา 3 เวฟ (5+5+5 ตัว) เคลื่อนที่ไว (5.1) ก่อนเข้าห้องมินิบอส',
    abilityEn: 'Lava-chasm stalker spawning in 3 waves (5+5+5) before Room 4.',
  },
  lv63_dun_zealot: {
    mapId: 'demon_dungeon',
    mapLabelTh: 'ดันเจี้ยนบัลลังก์จอมมาร (ห้อง 5)',
    mapLabelEn: 'Demon Dungeon (Room 5)',
    roleTh: 'มอนสเตอร์ดันเจี้ยน',
    roleEn: 'Dungeon Mob',
    abilityTh: 'สาวกคลั่ง 3 เวฟ (6+6+6 ตัว) ด่านสุดท้ายก่อนเปิดประตูใหญ่สู่ห้องจอมมาร',
    abilityEn: 'Ritual altar zealots in 3 waves (6+6+6) guarding the Throne Door.',
  },
  lv65_dungeon_miniboss: {
    mapId: 'demon_dungeon',
    mapLabelTh: 'ดันเจี้ยนบัลลังก์จอมมาร (ห้อง 4)',
    mapLabelEn: 'Demon Dungeon (Room 4)',
    roleTh: 'มินิบอสดันเจี้ยน',
    roleEn: 'Dungeon Mini-Boss',
    abilityTh:
      'Quake Slam (ทุบรัศมี 7.2m แรง 1.55×) + Blood Wave (คลื่นโลหิต 17m แรง 1.45×) · เมื่อ HP ≤ 50% เรียกองครักษ์เสริม 3 ตัว!',
    abilityEn:
      'Quake Slam (7.2m, 1.55×) + Blood Wave (17m, 1.45×). Summons 3 escorts at 50% HP.',
  },
  lv60_demon_lord_boss: {
    mapId: 'demon_dungeon',
    mapLabelTh: 'ดันเจี้ยน (ตัวสำรองระบบ)',
    mapLabelEn: 'Dungeon (Legacy Tier)',
    roleTh: 'บอสสำรอง',
    roleEn: 'Legacy Boss',
    abilityTh: 'โพรไฟล์บอสสำรองของระบบดันเจี้ยน ระดับ 60 (HP 240,000)',
    abilityEn: 'Legacy Lv.60 boss template (240k HP).',
  },
  lv70_dungeon_finalboss: {
    mapId: 'demon_dungeon',
    mapLabelTh: 'ดันเจี้ยนบัลลังก์จอมมาร (ห้อง 6)',
    mapLabelEn: 'Demon Dungeon (Room 6)',
    roleTh: 'บอสใหญ่ดันเจี้ยน',
    roleEn: 'Dungeon Final Boss',
    abilityTh:
      'ร่างบินเคียวทมิฬ: ฟันคอมโบ 3 จังหวะ (1.2× / 1.45× / 2.25×) + Hellfire Slam (10.5m, 1.85×) + Crimson Wave (24m, 1.65×) + Cataclysm Cross (กากบาท 22m, 2.0×) · เฟสลูกน้องเพลิงนรกที่ HP 70% และ 35% · ปราบจบเกิดหีบสมบัติ 60 วิ',
    abilityEn:
      'Shadow Reaper: 3-hit scythe combo (1.2×/1.45×/2.25×), Hellfire Slam (10.5m, 1.85×), Crimson Wave (24m, 1.65×), Cataclysm Cross (22m, 2.0×), phase adds at 70% & 35% HP, spawns loot chest.',
  },
  lv72_frost_wolf: {
    mapId: 'ice_valley',
    mapLabelTh: 'หุบเขาน้ำแข็ง',
    mapLabelEn: 'Ice Valley',
    roleTh: 'มอนสเตอร์หุบเขาหิมะ',
    roleEn: 'Ice Mob',
    abilityTh: 'หมาป่าหิมะเคลื่อนที่เร็ว (5.4) มีโอกาสดร็อปชิ้นส่วนชุดเซ็ต Lv.75 (0.3%)',
    abilityEn: 'Swift snow wolf; can drop Lv.75 equipment pieces (0.3%).',
  },
  lv78_ice_bear: {
    mapId: 'ice_valley',
    mapLabelTh: 'หุบเขาน้ำแข็ง',
    mapLabelEn: 'Ice Valley',
    roleTh: 'มอนสเตอร์หุบเขาหิมะ',
    roleEn: 'Ice Mob',
    abilityTh: 'หมีขาวขนาดใหญ่ เลือด 200,000 ตบแรง 1,690 ดร็อปชุดเซ็ต Lv.75 (0.3%)',
    abilityEn: 'Heavy frost bear (200k HP, 1,690 ATK); drops Lv.75 gear (0.3%).',
  },
  lv84_frost_knight: {
    mapId: 'ice_valley',
    mapLabelTh: 'หุบเขาน้ำแข็ง',
    mapLabelEn: 'Ice Valley',
    roleTh: 'มอนสเตอร์ระดับสูง',
    roleEn: 'Ice Elite',
    abilityTh: 'อัศวินน้ำแข็งโบราณ HP 270,000 DEF 720 ดร็อปชุดเซ็ต Lv.75 (0.3%)',
    abilityEn: 'Ancient frost knight (270k HP, 720 DEF); drops Lv.75 gear (0.3%).',
  },
  lv90_ice_titan_boss: {
    mapId: 'ice_valley',
    mapLabelTh: 'หุบเขาน้ำแข็ง',
    mapLabelEn: 'Ice Valley',
    roleTh: 'บอสน้ำแข็ง (ยิงไกล)',
    roleEn: 'Ice Boss (Ranged)',
    abilityTh:
      'บอสยิงไกล (26–31m): 3 สกิลน้ำแข็ง — Ice Spike Barrage (4m, 1.55×), Ice Boulder Roll (ก้อนน้ำแข็งยักษ์ 36m, 1.85×), Ice Cross Beam (กากบาท 34m, 2.15×) · ดร็อปอุปกรณ์ 35%, หินสูง 25%, หินซุปเปอร์ 0.01%',
    abilityEn:
      'Ranged Ice Boss: Ice Spike Barrage (1.55×), Ice Boulder Roll (36m, 1.85×), Ice Cross Beam (34m, 2.15×). Drops gear 35%, high stone 25%, super stone 0.01%.',
  },
  lv100_summit_raid_boss: {
    mapId: 'ice_valley',
    mapLabelTh: 'หุบเขาน้ำแข็ง (ยอดเขา)',
    mapLabelEn: 'Ice Valley (Summit)',
    roleTh: 'มหาเทพบอสเรด Lv.105',
    roleEn: 'Summit Raid Boss Lv.105',
    abilityTh:
      'เรดบอสสูงสุดในเกม (HP 31,500,000 / ATK 48,500 / DEF 15,800): Jump Plunge (กระโดดทุบ 7.2m, 1.45×), Ice Wave Slash (คลื่นดาบ 30m, 1.35×), Divine Sword Rain (ฝนดาบศักดิ์สิทธิ์ 7 เล่ม, 1.55×) · ดร็อปอุปกรณ์ 35%, หินสูง 25%, หินซุปเปอร์ 0.01%',
    abilityEn:
      'Endgame Summit Raid Boss (31.5M HP, 48,500 ATK): Jump Plunge (1.45×), Ice Wave Slash (30m, 1.35×), 7 Divine Sword Rain (1.55×).',
  },
};

const QUEST_BAND_LABELS: Record<StoryQuestBand, { th: string; en: string }> = {
  relay_1_5: { th: 'Lv.1–5 หมู่บ้านสเตมิน่า (5 เควส · EXP 100%/เลเวล)', en: 'Lv.1–5 Stamina Village (5 Quests · 100% EXP/Lv)' },
  band_6_30: { th: 'Lv.6–30 ป่าใต้ภูเขาสวรรค์ & ถ้ำปีศาจ (12 เควส)', en: 'Lv.6–30 Heaven Forest & Demon Cave (12 Quests)' },
  band_31_51: { th: 'Lv.31–51 ป่าร้างวิญญาณ & สุสารอดูบิส (10 เควส)', en: 'Lv.31–51 Ghost Wasteland & Pharaoh (10 Quests)' },
  band_52_75: { th: 'Lv.52–75 สุสารฟาโร & ดันเจี้ยนบัลลังก์จอมมาร (12 เควส)', en: 'Lv.52–75 Pharaoh & Demon Dungeon (12 Quests)' },
  band_76_100: { th: 'Lv.76–105 หุบเขาน้ำแข็ง & ยอดเขานิรันดร์ (12 เควส)', en: 'Lv.76–105 Ice Valley & Summit (12 Quests)' },
};

const AWAKEN_SLOT_LABELS: Record<AwakenSlotPoolKey, { th: string; en: string }> = {
  weapon: { th: 'อาวุธ (ดาบคู่ / ธนู / คฑา / กริช)', en: 'Weapon (Sword / Bow / Orb / Dagger)' },
  helm: { th: 'หมวกเกราะ', en: 'Helm' },
  armor: { th: 'เสื้อเกราะ', en: 'Body Armor' },
  arms: { th: 'ปลอกแขน / ถุงมือ', en: 'Gauntlets / Arms' },
  boots: { th: 'รองเท้า / สนับแข้ง', en: 'Greaves / Boots' },
  ring: { th: 'แหวน', en: 'Ring' },
  neck: { th: 'สร้อยคอ', en: 'Necklace' },
};

export interface GameWikiSectionProps {
  defaultTab?: WikiTabId;
}

export const GameWikiSection: React.FC<GameWikiSectionProps> = ({ defaultTab = 'drops' }) => {
  const [lang] = useLanguage();
  const [activeTab, setActiveTab] = useState<WikiTabId>(defaultTab);
  useEffect(() => {
    setActiveTab(defaultTab);
  }, [defaultTab]);
  const [monsterMapFilter, setMonsterMapFilter] = useState<MonsterMapFilter>('all');
  const [monsterSearch, setMonsterSearch] = useState('');
  const [questBandFilter, setQuestBandFilter] = useState<'all' | StoryQuestBand>('all');
  const [awakenTier, setAwakenTier] = useState<ArmorSetTier>('lv50');

  const tabs: ReadonlyArray<{
    id: WikiTabId;
    th: string;
    en: string;
    icon: React.ReactNode;
  }> = [
    { id: 'drops', th: 'อัตราการดร็อป', en: 'Drop Rates', icon: <Coins className="h-3.5 w-3.5" aria-hidden="true" /> },
    { id: 'monsters', th: 'มอนสเตอร์ & บอส (31)', en: 'Monsters & Bosses (31)', icon: <Skull className="h-3.5 w-3.5" aria-hidden="true" /> },
    { id: 'quests', th: 'เนื้อเรื่อง 51 เควส', en: '51 Story Quests', icon: <ScrollText className="h-3.5 w-3.5" aria-hidden="true" /> },
    { id: 'upgrade', th: 'ตีบวก +15 & ตีออฟ', en: 'Upgrade +15 & Awaken', icon: <Hammer className="h-3.5 w-3.5" aria-hidden="true" /> },
    { id: 'items', th: 'ไอเทม, ใบใช้งาน & ขุดแร่', en: 'Items, Scrolls & Mining', icon: <Package className="h-3.5 w-3.5" aria-hidden="true" /> },
    { id: 'world', th: 'อาชีพ, แผนที่ & ระบบสังคม', en: 'Classes, Maps & Social', icon: <Compass className="h-3.5 w-3.5" aria-hidden="true" /> },
  ];

  const allMonsters = useMemo(() => {
    const entries = Object.values(MONSTER_TIER_STATS).filter(
      (m) => m.kind !== 'lv60_demon_lord_boss',
    );
    return entries.sort((a, b) => a.level - b.level || a.maxHp - b.maxHp);
  }, []);

  const filteredMonsters = useMemo(() => {
    const q = monsterSearch.trim().toLowerCase();
    return allMonsters.filter((m) => {
      const meta = MONSTER_WIKI_META[m.kind];
      if (monsterMapFilter !== 'all' && meta.mapId !== monsterMapFilter) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        meta.mapLabelTh.toLowerCase().includes(q) ||
        meta.mapLabelEn.toLowerCase().includes(q) ||
        meta.abilityTh.toLowerCase().includes(q) ||
        `lv.${m.level}`.includes(q) ||
        String(m.level) === q
      );
    });
  }, [allMonsters, monsterMapFilter, monsterSearch]);

  const filteredQuests = useMemo(
    () =>
      questBandFilter === 'all'
        ? STORY_QUESTS
        : STORY_QUESTS.filter((q) => q.band === questBandFilter),
    [questBandFilter],
  );

  return (
    <article
      id="portal-game-wiki"
      aria-label={pickText(lang, 'คู่มือการเล่นและฐานข้อมูลเกมฉบับสมบูรณ์', 'Complete Game Guide & Database')}
      className="frost-ornate-card scroll-mt-24 p-5 sm:p-6"
    >
      {/* Header */}
      <div className="mb-5 flex flex-col gap-3 border-b border-[#c59b4d]/25 pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-[#e2bd70]" aria-hidden="true" />
            <h2 className="text-lg font-extrabold text-[#f7eed7] sm:text-xl">
              {pickText(
                lang,
                'คู่มือการเล่น & ฐานข้อมูล AetherKnight ฉบับสมบูรณ์',
                'Complete AetherKnight Guide & Game Encyclopedia',
              )}
            </h2>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-[#a8c4e0]">
            {pickText(
              lang,
              'ข้อมูลดึงตรงจากระบบจริงของเกม: อัตราดร็อป, มอนสเตอร์และบอสทุกตัว (HP / สกิล), เนื้อเรื่อง 51 เควส, ตารางตีบวก +15, การไขพลังออฟชั่น และไอเทมทุกชนิด',
              'Synced directly with live game parameters: drop rates, all monster & boss stats/skills, 51 story quests, +15 upgrade & awaken tables, and full item specs.',
            )}
          </p>
        </div>
        <div className="text-xs font-semibold text-[#d9b468]">
          {pickText(lang, '7 แผนที่ · 31 มอนสเตอร์/บอส · 51 เควสหลัก', '7 Maps · 31 Monsters/Bosses · 51 Story Quests')}
        </div>
      </div>

      {/* Interactive Sub-Navigation Tabs */}
      <div
        role="tablist"
        aria-label={pickText(lang, 'หมวดหมู่คู่มือเกม', 'Game Guide Categories')}
        className="mb-6 flex flex-wrap gap-1.5 rounded-lg border border-[#c59b4d]/25 bg-[#091220] p-1.5"
      >
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-3.5 py-2 text-xs font-bold transition ${
                active
                  ? 'bg-gradient-to-b from-[#d4af5f] to-[#a97f32] text-[#140e04] shadow-sm'
                  : 'text-[#c2d6ec] hover:bg-[#14233b] hover:text-white'
              }`}
            >
              {tab.icon}
              <span>{lang === 'en' ? tab.en : tab.th}</span>
            </button>
          );
        })}
      </div>

      {/* ==================================================================== */}
      {/* TAB 1: DROP RATES & STRICT DROP POLICY                               */}
      {/* ==================================================================== */}
      {activeTab === 'drops' && (
        <div className="space-y-6">
          <div className="rounded-lg border border-amber-400/35 bg-[#121a2b] p-4 sm:p-5">
            <h3 className="flex items-center gap-2 text-sm font-extrabold text-[#f6dc99] sm:text-base">
              <ShieldAlert className="h-4 w-4 text-amber-300" aria-hidden="true" />
              <span>
                {pickText(
                  lang,
                  'กติกาการดร็อปไอเทมทั้งหมด (สำคัญมาก)',
                  'Strict Monster & Boss Drop Policy',
                )}
              </span>
            </h3>
            <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
              <div className="rounded border border-rose-400/25 bg-[#0b111d] p-3.5">
                <p className="text-xs font-extrabold text-rose-300">
                  {pickText(lang, '1. ไม่มีของร้าน Cash ดร็อป 100%', '1. Zero Cash Shop Drops (0%)')}
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-[#c6d4e6]">
                  {pickText(
                    lang,
                    'ใบรีออฟชั่น, ใบรีสเตตัส, ใบป้องกันการลดระดับ, ใบเพิ่มโอกาส +1%, ใบกักออฟชั่น และยาบัพ Cash ทั้งหมดไม่มีดร็อปจากมอนสเตอร์หรือบอสใดๆ',
                    'Option Reset, Stat Reset, Upgrade Protect/Chance, Option Seal Scrolls, and all Cash Potions never drop from monsters or bosses.',
                  )}
                </p>
              </div>
              <div className="rounded border border-sky-400/25 bg-[#0b111d] p-3.5">
                <p className="text-xs font-extrabold text-sky-300">
                  {pickText(lang, '2. ดร็อปเฉพาะอุปกรณ์ & หินตีบวก', '2. Equipment & Upgrade Stones Only')}
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-[#c6d4e6]">
                  {pickText(
                    lang,
                    'มอนสเตอร์ทุกตัวดร็อปเฉพาะชิ้นส่วนอุปกรณ์สวมใส่ (ตามระดับมอนสเตอร์) และหินตีบวก (ธรรมดา / ระดับสูง) พร้อมเหรียญทอง ไม่มียาหรือขยะอื่นดร็อป',
                    'Monsters drop exclusively equipment pieces (tier-matched), Normal/High upgrade stones, and Gold currency.',
                  )}
                </p>
              </div>
              <div className="rounded border border-amber-400/35 bg-[#0b111d] p-3.5">
                <p className="text-xs font-extrabold text-amber-300">
                  {pickText(lang, '3. หินซุปเปอร์: เฉพาะบอส 0.01%', '3. Super Stone: Boss-Only 0.01%')}
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-[#c6d4e6]">
                  {pickText(
                    lang,
                    'หินซุปเปอร์ (ตีบวกติด 100%) ดร็อปเฉพาะบอสประจำแมพ มินิบอส บอสดันเจี้ยน และกล่องสมบัติบอสเท่านั้น ด้วยโอกาส 0.01% ต่อตัว (มอนสเตอร์ทั่วไป 0%)',
                    'Super Upgrade Stone (100% upgrade success) drops strictly from Bosses & Boss Chests at 0.01% chance.',
                  )}
                </p>
              </div>
            </div>
          </div>

          {/* Exact Drop Rate Table */}
          <div>
            <h3 className="mb-3 text-sm font-extrabold text-[#f2d38a]">
              {pickText(lang, 'ตารางอัตราดร็อปตามประเภทมอนสเตอร์และบอส', 'Exact Drop Rates by Enemy Tier')}
            </h3>
            <div className="overflow-x-auto rounded-lg border border-[#c59b4d]/25 bg-[#0b1322]">
              <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#c59b4d]/25 bg-[#101c31] text-[#f2d38a]">
                    <th className="px-3.5 py-2.5 font-extrabold">{pickText(lang, 'กลุ่มมอนสเตอร์ / บอส', 'Enemy Tier')}</th>
                    <th className="px-3.5 py-2.5 font-extrabold tabular-nums">{pickText(lang, 'อุปกรณ์สวมใส่', 'Equipment')}</th>
                    <th className="px-3.5 py-2.5 font-extrabold tabular-nums">{pickText(lang, 'หินตีบวกธรรมดา', 'Normal Stone')}</th>
                    <th className="px-3.5 py-2.5 font-extrabold tabular-nums">{pickText(lang, 'หินสกัดระดับสูง', 'High Stone')}</th>
                    <th className="px-3.5 py-2.5 font-extrabold tabular-nums">{pickText(lang, 'หินซุปเปอร์ (100%)', 'Super Stone')}</th>
                    <th className="px-3.5 py-2.5 font-extrabold tabular-nums">{pickText(lang, 'ไอเทมร้าน Cash', 'Cash Items')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-[#d7e2f0]">
                  <tr className="hover:bg-white/[0.02]">
                    <td className="px-3.5 py-2.5 font-bold text-white">
                      {pickText(lang, 'มอนสเตอร์ทั่วไป (ป่า / ถ้ำ / ป่าร้าง / สุสาร / ดัน)', 'Normal Monsters (Forest to Dungeon)')}
                    </td>
                    <td className="px-3.5 py-2.5 tabular-nums text-sky-300">1.00% (+1 ถึง +3)</td>
                    <td className="px-3.5 py-2.5 tabular-nums">0.40%</td>
                    <td className="px-3.5 py-2.5 tabular-nums text-purple-300">0.10%</td>
                    <td className="px-3.5 py-2.5 tabular-nums text-slate-400">0% (ไม่ดร็อป)</td>
                    <td className="px-3.5 py-2.5 tabular-nums text-rose-300">0%</td>
                  </tr>
                  <tr className="hover:bg-white/[0.02]">
                    <td className="px-3.5 py-2.5 font-bold text-white">
                      {pickText(lang, 'มอนสเตอร์หุบเขาน้ำแข็ง (Lv.72–84)', 'Ice Valley Monsters (Lv.72–84)')}
                    </td>
                    <td className="px-3.5 py-2.5 tabular-nums text-amber-300">
                      {pickText(lang, 'Lv.75 = 0.30% · เซ็ตอื่น = 1.00%', 'Lv.75 = 0.30% · Others = 1.00%')}
                    </td>
                    <td className="px-3.5 py-2.5 tabular-nums">0.40%</td>
                    <td className="px-3.5 py-2.5 tabular-nums text-purple-300">0.10%</td>
                    <td className="px-3.5 py-2.5 tabular-nums text-slate-400">0% (ไม่ดร็อป)</td>
                    <td className="px-3.5 py-2.5 tabular-nums text-rose-300">0%</td>
                  </tr>
                  <tr className="hover:bg-white/[0.02]">
                    <td className="px-3.5 py-2.5 font-bold text-amber-200">
                      {pickText(lang, 'บอสแมพ & ดันเจี้ยน (Lv.18 / 31 / 50 / 60 / 65 / 70)', 'Map & Dungeon Bosses (Lv.18–70)')}
                    </td>
                    <td className="px-3.5 py-2.5 tabular-nums text-sky-300">12.00% (+2 ถึง +4)</td>
                    <td className="px-3.5 py-2.5 tabular-nums">10.00%</td>
                    <td className="px-3.5 py-2.5 tabular-nums text-purple-300">3.00%</td>
                    <td className="px-3.5 py-2.5 font-extrabold tabular-nums text-amber-300">0.01%</td>
                    <td className="px-3.5 py-2.5 tabular-nums text-rose-300">0%</td>
                  </tr>
                  <tr className="hover:bg-white/[0.02]">
                    <td className="px-3.5 py-2.5 font-bold text-cyan-200">
                      {pickText(lang, 'บอสหุบเขาน้ำแข็ง & ยอดเขา (Lv.100 / Lv.105)', 'Ice Titan Lv.100 & Summit Raid Lv.105')}
                    </td>
                    <td className="px-3.5 py-2.5 tabular-nums text-amber-300">
                      {pickText(lang, 'Lv.50 = 35% (+3..+5) · Lv.75 = 0.30%', 'Lv.50 = 35% (+3..+5) · Lv.75 = 0.30%')}
                    </td>
                    <td className="px-3.5 py-2.5 tabular-nums text-slate-400">0% (ข้ามไปหินสูง)</td>
                    <td className="px-3.5 py-2.5 tabular-nums text-purple-300">25.00%</td>
                    <td className="px-3.5 py-2.5 font-extrabold tabular-nums text-amber-300">0.01%</td>
                    <td className="px-3.5 py-2.5 tabular-nums text-rose-300">0%</td>
                  </tr>
                  <tr className="hover:bg-white/[0.02]">
                    <td className="px-3.5 py-2.5 font-bold text-emerald-200">
                      {pickText(lang, 'กล่องสมบัติบอส (ห้อง 6 ดันเจี้ยน)', 'Dungeon Boss Treasure Chest')}
                    </td>
                    <td className="px-3.5 py-2.5 tabular-nums text-sky-300">100% (Lv.40–50 · +1..+3)</td>
                    <td className="px-3.5 py-2.5 tabular-nums">100% (x3)</td>
                    <td className="px-3.5 py-2.5 tabular-nums text-purple-300">100% (x2)</td>
                    <td className="px-3.5 py-2.5 font-extrabold tabular-nums text-amber-300">0.01%</td>
                    <td className="px-3.5 py-2.5 tabular-nums text-rose-300">0%</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Armor Set Drop Guide */}
          <div>
            <h3 className="mb-3 text-sm font-extrabold text-[#f2d38a]">
              {pickText(lang, 'ระดับชุดอุปกรณ์ทั้งหมดและเงื่อนไขการดร็อป', 'Equipment Tiers & Required Monster Levels')}
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {ARMOR_SET_ORDER.map((tier) => {
                const def = ARMOR_SET_DEFS[tier];
                return (
                  <div
                    key={tier}
                    className="rounded-lg border border-[#c59b4d]/25 bg-[#0d1626] p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold" style={{ color: def.accentColor }}>
                        {def.nameTh}
                      </span>
                      <span className="text-[11px] font-bold tabular-nums text-[#a8c4e0]">
                        {pickText(lang, `สวมใส่ Lv.${def.requiredLevel}+`, `Req Lv.${def.requiredLevel}+`)}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-[#c6d4e6]">
                      {tier === 'lv75'
                        ? pickText(
                            lang,
                            'ดร็อปเฉพาะในแผนที่ "หุบเขาน้ำแข็ง" เท่านั้น (โอกาส 0.3%)',
                            'Drops exclusively inside Ice Valley map (0.3% chance).',
                          )
                        : pickText(
                            lang,
                            `ดร็อปจากมอนสเตอร์ Lv.${def.minDropMonsterLevel}+ · โบนัส HP +${def.hpBonus} / DEF +${def.defBonus} / ATK ×${def.atkMultiplier}`,
                            `Drops from Lv.${def.minDropMonsterLevel}+ enemies · Bonus HP +${def.hpBonus}, DEF +${def.defBonus}, ATK ×${def.atkMultiplier}`,
                          )}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 2: COMPLETE BESTIARY (ALL 31 MONSTERS & BOSSES)                  */}
      {/* ==================================================================== */}
      {activeTab === 'monsters' && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', th: 'ทั้งหมด', en: 'All Maps' },
                  { id: 'heaven_forest', th: 'ป่าสวรรค์ (3–18)', en: 'Forest (3–18)' },
                  { id: 'demon_cave', th: 'ถ้ำปีศาจ (20–31)', en: 'Cave (20–31)' },
                  { id: 'ghost_wasteland', th: 'ป่าร้าง (33–50)', en: 'Wasteland (33–50)' },
                  { id: 'pharaoh_temple', th: 'สุสารฟาโร (51–60)', en: 'Pharaoh (51–60)' },
                  { id: 'demon_dungeon', th: 'ดันเจี้ยน (55–70)', en: 'Dungeon (55–70)' },
                  { id: 'ice_valley', th: 'หุบเขาน้ำแข็ง (72–105)', en: 'Ice Valley (72–105)' },
                ] as const
              ).map((mFilter) => {
                const active = monsterMapFilter === mFilter.id;
                return (
                  <button
                    key={mFilter.id}
                    type="button"
                    onClick={() => setMonsterMapFilter(mFilter.id)}
                    className={`whitespace-nowrap rounded border px-2.5 py-1.5 text-[11px] font-bold transition ${
                      active
                        ? 'border-[#e0b868] bg-[#1d2d47] text-[#ffe8ad]'
                        : 'border-[#c59b4d]/25 bg-[#0b1322] text-[#b4c6dc] hover:border-[#c59b4d]/55 hover:text-white'
                    }`}
                  >
                    {lang === 'en' ? mFilter.en : mFilter.th}
                  </button>
                );
              })}
            </div>

            <div className="relative w-full sm:w-64">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#90a8c7]"
                aria-hidden="true"
              />
              <input
                type="text"
                value={monsterSearch}
                onChange={(e) => setMonsterSearch(e.target.value)}
                placeholder={pickText(lang, 'ค้นหาชื่อมอน / เลเวล / สกิล...', 'Search monster / level / skill...')}
                className="w-full rounded border border-[#c59b4d]/30 bg-[#091220] py-1.5 pl-8 pr-3 text-xs text-white placeholder:text-[#7f94b0] focus:border-[#e0b868] focus:outline-none"
              />
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-[#c59b4d]/25 bg-[#0b1322]">
            <table className="w-full min-w-[920px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#c59b4d]/25 bg-[#101c31] text-[#f2d38a]">
                  <th className="px-3 py-2.5 font-extrabold">{pickText(lang, 'มอนสเตอร์ / บอส', 'Monster / Boss')}</th>
                  <th className="px-3 py-2.5 font-extrabold">{pickText(lang, 'แผนที่', 'Map')}</th>
                  <th className="px-3 py-2.5 font-extrabold tabular-nums">Lv.</th>
                  <th className="px-3 py-2.5 font-extrabold tabular-nums">{pickText(lang, 'เลือด (HP)', 'Max HP')}</th>
                  <th className="px-3 py-2.5 font-extrabold tabular-nums">ATK / DEF</th>
                  <th className="px-3 py-2.5 font-extrabold tabular-nums">{pickText(lang, 'หลบหลีก', 'Evasion')}</th>
                  <th className="px-3 py-2.5 font-extrabold tabular-nums">{pickText(lang, 'EXP / เกิดใหม่', 'EXP / Respawn')}</th>
                  <th className="px-3 py-2.5 font-extrabold">{pickText(lang, 'ความสามารถ & สกิลเฉพาะตัว', 'Abilities & Skills')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 text-[#d7e2f0]">
                {filteredMonsters.map((m) => {
                  const meta = MONSTER_WIKI_META[m.kind];
                  const mCombat = getMonsterCombatStats(m.level, m.isBoss);
                  const respawnLabel =
                    m.respawnSec >= 9000
                      ? pickText(lang, 'ตามเวฟ/รอบดัน', 'Dungeon Wave')
                      : `${m.respawnSec}s`;
                  return (
                    <tr
                      key={m.kind}
                      className={
                        m.isBoss ? 'bg-amber-950/20 hover:bg-amber-950/35' : 'hover:bg-white/[0.02]'
                      }
                    >
                      <td className="px-3 py-2.5 align-top">
                        <div className={`font-extrabold ${m.isBoss ? 'text-[#fde047]' : 'text-white'}`}>
                          {m.name}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#9bb3cf]">
                          {lang === 'en' ? meta.roleEn : meta.roleTh} ·{' '}
                          {m.combatStyle === 'ranged'
                            ? pickText(lang, 'โจมตีระยะไกล', 'Ranged')
                            : pickText(lang, 'โจมตีประชิด', 'Melee')}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 align-top text-[11px] text-[#b9cce2]">
                        {lang === 'en' ? meta.mapLabelEn : meta.mapLabelTh}
                      </td>
                      <td className="px-3 py-2.5 align-top font-bold tabular-nums text-[#f2d38a]">
                        {m.level}
                      </td>
                      <td className="px-3 py-2.5 align-top font-extrabold tabular-nums text-emerald-300">
                        {m.maxHp.toLocaleString()}
                      </td>
                      <td className="px-3 py-2.5 align-top tabular-nums">
                        <span className="font-bold text-rose-300">{m.atk.toLocaleString()}</span>
                        <span className="mx-1 text-[#6e829d]">/</span>
                        <span className="font-bold text-sky-300">{m.def.toLocaleString()}</span>
                      </td>
                      <td className="px-3 py-2.5 align-top font-bold tabular-nums text-cyan-300">
                        {mCombat.dodge.toLocaleString()}
                      </td>
                      <td className="px-3 py-2.5 align-top tabular-nums text-[11px]">
                        <div className="font-bold text-amber-200">+{m.xpReward.toLocaleString()}</div>
                        <div className="text-[#8ea5c2]">{respawnLabel}</div>
                      </td>
                      <td className="max-w-xs px-3 py-2.5 align-top text-[11px] leading-relaxed text-[#d0dcf0]">
                        {lang === 'en' ? meta.abilityEn : meta.abilityTh}
                      </td>
                    </tr>
                  );
                })}
                {filteredMonsters.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-xs text-[#8ea5c2]">
                      {pickText(lang, 'ไม่พบมอนสเตอร์ที่ตรงกับคำค้นหา', 'No monsters matched your filter.')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 3: COMPLETE 51 STORY QUESTS                                      */}
      {/* ==================================================================== */}
      {activeTab === 'quests' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setQuestBandFilter('all')}
              className={`whitespace-nowrap rounded border px-3 py-1.5 text-[11px] font-bold transition ${
                questBandFilter === 'all'
                  ? 'border-[#e0b868] bg-[#1d2d47] text-[#ffe8ad]'
                  : 'border-[#c59b4d]/25 bg-[#0b1322] text-[#b4c6dc] hover:text-white'
              }`}
            >
              {pickText(lang, `ทั้งหมด (${STORY_QUESTS.length} เควส)`, `All (${STORY_QUESTS.length} Quests)`)}
            </button>
            {(['relay_1_5', 'band_6_30', 'band_31_51', 'band_52_75', 'band_76_100'] as const).map(
              (band) => {
                const active = questBandFilter === band;
                return (
                  <button
                    key={band}
                    type="button"
                    onClick={() => setQuestBandFilter(band)}
                    className={`whitespace-nowrap rounded border px-3 py-1.5 text-[11px] font-bold transition ${
                      active
                        ? 'border-[#e0b868] bg-[#1d2d47] text-[#ffe8ad]'
                        : 'border-[#c59b4d]/25 bg-[#0b1322] text-[#b4c6dc] hover:text-white'
                    }`}
                  >
                    {lang === 'en' ? QUEST_BAND_LABELS[band].en : QUEST_BAND_LABELS[band].th}
                  </button>
                );
              },
            )}
          </div>

          <div className="overflow-x-auto rounded-lg border border-[#c59b4d]/25 bg-[#0b1322]">
            <table className="w-full min-w-[780px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#c59b4d]/25 bg-[#101c31] text-[#f2d38a]">
                  <th className="px-3 py-2.5 font-extrabold tabular-nums">#</th>
                  <th className="px-3 py-2.5 font-extrabold">{pickText(lang, 'ชื่อเควส & เนื้อเรื่อง', 'Quest Title & Story')}</th>
                  <th className="px-3 py-2.5 font-extrabold">{pickText(lang, 'NPC รับ/ส่ง', 'NPC')}</th>
                  <th className="px-3 py-2.5 font-extrabold">{pickText(lang, 'แผนที่ & เป้าหมาย', 'Map & Objective')}</th>
                  <th className="px-3 py-2.5 font-extrabold tabular-nums">{pickText(lang, 'เลเวล', 'Min Lv.')}</th>
                  <th className="px-3 py-2.5 font-extrabold tabular-nums">{pickText(lang, 'รางวัล EXP / ทอง', 'EXP% / Gold')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 text-[#d7e2f0]">
                {filteredQuests.map((q) => (
                  <tr key={q.id} className="hover:bg-white/[0.02]">
                    <td className="px-3 py-2.5 align-top font-extrabold tabular-nums text-[#f2d38a]">
                      {q.order}
                    </td>
                    <td className="max-w-xs px-3 py-2.5 align-top">
                      <div className="font-extrabold text-white">{q.title}</div>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-[#a8bdd6]">
                        {q.description}
                      </p>
                    </td>
                    <td className="px-3 py-2.5 align-top text-[11px]">
                      <div>
                        <span className="text-[#8ea5c2]">{pickText(lang, 'รับ: ', 'From: ')}</span>
                        <span className="font-semibold text-[#f3dfb0]">{STORY_NPC_NAMES[q.giverNpcId]}</span>
                      </div>
                      <div>
                        <span className="text-[#8ea5c2]">{pickText(lang, 'ส่ง: ', 'To: ')}</span>
                        <span className="font-semibold text-emerald-200">{STORY_NPC_NAMES[q.turnInNpcId]}</span>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 align-top text-[11px]">
                      <div className="font-semibold text-sky-200">{q.targetMapLabel}</div>
                      <div className="text-[#b8c9de]">
                        {q.objectiveType === 'talk_npc'
                          ? pickText(lang, `พูดคุยกับ ${q.targetNpcId ? STORY_NPC_NAMES[q.targetNpcId] : 'NPC'}`, 'Talk to NPC')
                          : `${q.targetMonsterLabel ?? 'Monster'} x${q.targetCount}`}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 align-top font-bold tabular-nums text-white">
                      Lv.{q.minLevel}
                    </td>
                    <td className="px-3 py-2.5 align-top tabular-nums text-[11px]">
                      <div className="font-bold text-emerald-300">EXP {q.expPctOfLevel}%</div>
                      <div className="font-semibold text-amber-300">+{q.goldReward.toLocaleString()} G</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 4: UPGRADE +15 & AWAKENING SYSTEM                                */}
      {/* ==================================================================== */}
      {activeTab === 'upgrade' && (
        <div className="space-y-6">
          {/* Upgrade Table */}
          <div>
            <h3 className="mb-2.5 text-sm font-extrabold text-[#f2d38a]">
              {pickText(lang, 'ตารางอัตราสำเร็จการตีบวก +1 ถึง +15', 'Blacksmith Upgrade Success Rates (+1 to +15)')}
            </h3>
            <p className="mb-3 text-xs leading-relaxed text-[#a8c4e0]">
              {pickText(
                lang,
                `หินสกัดระดับสูงเพิ่มโอกาส ×1.3 จากฐาน · ใบเพิ่มโอกาส +1% ใส่ได้สูงสุด ${MAX_UPGRADE_CHANCE_SCROLLS_PER_ATTEMPT} ใบต่อครั้ง (+15%) · หินซุปเปอร์ติด 100% · หากตีพลาด (ไม่มีใบป้องกัน): 80% ระดับคงเดิม / 15% ลด -1 / 4% ลด -2 / 1% เสียหายกลับ +0`,
                `High Stone grants 1.3× base rate · Chance Scrolls add +1% each (max ${MAX_UPGRADE_CHANCE_SCROLLS_PER_ATTEMPT}) · Super Stone = 100% guaranteed · Unprotected fail outcomes: 80% Stay / 15% -1 / 4% -2 / 1% Reset +0.`,
              )}
            </p>
            <div className="overflow-x-auto rounded-lg border border-[#c59b4d]/25 bg-[#0b1322]">
              <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#c59b4d]/25 bg-[#101c31] text-[#f2d38a]">
                    <th className="px-3 py-2 font-extrabold">{pickText(lang, 'ระดับตีบวก', 'Upgrade Tier')}</th>
                    <th className="px-3 py-2 font-extrabold tabular-nums">{pickText(lang, 'หินธรรมดา', 'Normal Stone')}</th>
                    <th className="px-3 py-2 font-extrabold tabular-nums">{pickText(lang, 'หินระดับสูง (×1.3)', 'High Stone (×1.3)')}</th>
                    <th className="px-3 py-2 font-extrabold tabular-nums">{pickText(lang, 'หินซุปเปอร์', 'Super Stone')}</th>
                    <th className="px-3 py-2 font-extrabold">{pickText(lang, 'ออร่า / เอฟเฟกต์พิเศษ', 'Visual Aura Milestone')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-[#d7e2f0]">
                  {UPGRADE_SUCCESS_RATES.map((rate, idx) => {
                    const nextLv = idx + 1;
                    const highRate = Math.min(1, rate * 1.3);
                    const aura =
                      nextLv === 15
                        ? pickText(lang, 'ออร่าทองอร่าม + ปีกผีเสื้อเรืองแสงขั้นสูงสุด', 'Golden Glow + Ultimate Butterfly Wings')
                        : nextLv >= 13
                          ? pickText(lang, 'ออร่าม่วง + ปลดล็อกสิทธิ์ไขพลังออฟชั่น (+13+)', 'Violet Glow + Unlocks Awakening')
                          : nextLv >= 8
                            ? pickText(lang, 'ออร่าน้ำเงินเรืองแสง', 'Azure Weapon/Armor Glow')
                            : nextLv >= 6
                              ? pickText(lang, 'ออร่าฟ้าอ่อน', 'Ice-Blue Glow')
                              : '—';
                    return (
                      <tr key={nextLv} className={nextLv >= 13 ? 'bg-amber-950/15' : undefined}>
                        <td className="px-3 py-2 font-extrabold tabular-nums text-white">
                          +{idx} → +{nextLv}
                        </td>
                        <td className="px-3 py-2 tabular-nums text-sky-300">
                          {Number((rate * 100).toFixed(1))}%
                        </td>
                        <td className="px-3 py-2 tabular-nums text-purple-300">
                          {Number((highRate * 100).toFixed(1))}%
                        </td>
                        <td className="px-3 py-2 font-bold tabular-nums text-amber-300">100%</td>
                        <td className="px-3 py-2 text-[11px] text-[#c2d4e8]">{aura}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Awakening Guide */}
          <div className="space-y-4 rounded-lg border border-[#c59b4d]/30 bg-[#0d1626] p-4 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-extrabold text-[#f2d38a] sm:text-base">
                  <Sparkles className="h-4 w-4 text-amber-300" aria-hidden="true" />
                  <span>
                    {pickText(
                      lang,
                      `ระบบไขพลังออฟชั่น (Awaken) — อุปกรณ์ +${AWAKEN_MIN_UPGRADE_LEVEL} ขึ้นไป`,
                      `Equipment Awakening System (+${AWAKEN_MIN_UPGRADE_LEVEL}+ Required)`,
                    )}
                  </span>
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[#b9cce2]">
                  {pickText(
                    lang,
                    `ใช้กุญแจไขพลัง 1 ดอก + ${AWAKEN_GOLD_COST.toLocaleString()} ทอง (ไขได้ชิ้นละ 1 ครั้ง จนกว่าจะใช้ใบรีออฟชั่น) · โอกาสได้ 1 แถว (45%) / 2 แถว (35%) / 3 แถว (15%) / 4 แถว (5%) · โอกาสสุ่มได้ออฟชั่นเหมือนกันทุกแถว: 2 แถว 1% / 3 แถว 0.7% / 4 แถว 0.03% · สีค่าพลัง: ขาว (ต่ำ) / ฟ้า (กลาง) / แดง (สูงสุด)`,
                    `Costs 1 Ancient Key + ${AWAKEN_GOLD_COST.toLocaleString()} Gold · Row odds: 1 row (45%), 2 rows (35%), 3 rows (15%), 4 rows (5%) · Same-stat rare odds: 2 rows 1%, 3 rows 0.7%, 4 rows 0.03% · Value colors: White (Low) / Blue (Mid) / Red (Max).`,
                  )}
                </p>
              </div>
              <div className="flex flex-wrap gap-1">
                {ARMOR_SET_ORDER.map((tier) => (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => setAwakenTier(tier)}
                    className={`whitespace-nowrap rounded border px-2.5 py-1 text-[11px] font-bold transition ${
                      awakenTier === tier
                        ? 'border-[#e0b868] bg-[#1d2d47] text-[#ffe8ad]'
                        : 'border-[#c59b4d]/25 bg-[#091220] text-[#b4c6dc] hover:text-white'
                    }`}
                  >
                    {tier.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {(['weapon', 'helm', 'armor', 'arms', 'boots', 'ring', 'neck'] as const).map(
                (slotKey) => {
                  const ranges = AWAKEN_SLOT_TIER_RANGES[slotKey][awakenTier];
                  return (
                    <div
                      key={slotKey}
                      className="rounded border border-white/10 bg-[#08101c] p-3"
                    >
                      <h4 className="text-xs font-extrabold text-[#f5dfaa]">
                        {lang === 'en' ? AWAKEN_SLOT_LABELS[slotKey].en : AWAKEN_SLOT_LABELS[slotKey].th}{' '}
                        ({awakenTier.toUpperCase()})
                      </h4>
                      <ul className="mt-2 space-y-1 text-[11px] text-[#c7d6e8]">
                        {ranges.map((r) => (
                          <li key={r.stat} className="flex items-center justify-between gap-2">
                            <span>{getAwakenOptionMetaLabel(r.stat)}</span>
                            <span className="font-bold tabular-nums text-sky-300">
                              +{r.min} ~ +{r.max}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                },
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 5: ITEMS, UTILITY SCROLLS, CASH POTIONS & MINING                 */}
      {/* ==================================================================== */}
      {activeTab === 'items' && (
        <div className="space-y-6">
          {/* General NPC Shop Items */}
          <div>
            <h3 className="mb-3 text-sm font-extrabold text-[#f2d38a]">
              {pickText(
                lang,
                'ไอเทมหลัก, กุญแจไขพลัง, ถุงมือขุดแร่ & ระบบเหมืองคริสตั้น',
                'Core Items, Awakening Key, Mining Gloves & Crystal Mine',
              )}
            </h3>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {(
                [
                  'hp_potion',
                  'divine_elixir',
                  'warp_scroll',
                  'magic_scroll',
                  'transform_scroll',
                  'dungeon_ticket',
                  'ancient_key',
                  'mining_gloves',
                  'crystal_seal',
                ] as const
              ).map((id) => {
                const def = BAG_ITEM_DEFS[id];
                return (
                  <div
                    key={id}
                    className="rounded-lg border border-[#c59b4d]/25 bg-[#0b1322] p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-white">{def.nameTh}</span>
                      <span className="text-[11px] font-bold tabular-nums text-amber-300">
                        {def.buyGold
                          ? pickText(lang, `ร้าน NPC: ${def.buyGold.toLocaleString()} ทอง`, `NPC: ${def.buyGold.toLocaleString()} G`)
                          : pickText(lang, 'ขุดแร่ในหมู่บ้าน', 'Village Crystal Mine')}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-[#b9cce2]">
                      {def.shortEffect}
                    </p>
                  </div>
                );
              })}
            </div>
            <div className="mt-3 rounded-lg border border-sky-400/30 bg-[#0d182b] p-3.5 text-xs leading-relaxed text-[#cde0f5]">
              <strong className="text-sky-300">
                <Gem className="mr-1 inline h-3.5 w-3.5" aria-hidden="true" />
                {pickText(lang, 'วิธีขุดแร่คริสตั้น:', 'Crystal Mining Guide:')}
              </strong>{' '}
              {pickText(
                lang,
                'ไปที่ลานเหมืองแร่คริสตั้นทางตะวันออกเฉียงเหนือของหมู่บ้านสเตมิน่า กดขุดปกติใช้ 5 วินาที/ครั้ง (สวมถุงมือขุดแร่ลดเหลือ 3 วินาที/ครั้ง ใช้ได้ 100 ครั้ง) สะสมครบ 50 ผนึกคริสตั้น แลกหินตีบวกธรรมดา 1 เม็ดได้ที่ NPC ช่างตีเหล็ก',
                'Mine crystals at the NE cliff of Stamina Village (5s base, 3s with Mining Gloves for 100 digs). Exchange 50 Crystal Seals for 1 Normal Upgrade Stone at the Blacksmith.',
              )}
            </div>
          </div>

          {/* Utility Scrolls */}
          <div>
            <h3 className="mb-3 text-sm font-extrabold text-[#f2d38a]">
              {pickText(
                lang,
                'ใบใช้งานพิเศษทั้ง 7 ชนิด (ไม่ดร็อปจากมอนสเตอร์)',
                'All 7 Utility Scrolls (Never Dropped by Monsters)',
              )}
            </h3>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {UTILITY_SCROLL_IDS.map((scrollId) => {
                const def = UTILITY_SCROLL_DEFS[scrollId];
                return (
                  <div
                    key={scrollId}
                    className="rounded-lg border border-[#c59b4d]/25 bg-[#0b1322] p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-[#f6dc99]">{def.nameTh}</span>
                      <span className="text-[11px] font-bold tabular-nums text-sky-300">
                        {def.shop === 'general'
                          ? pickText(lang, `ร้าน NPC: ${def.buyGold?.toLocaleString()} ทอง`, `NPC: ${def.buyGold?.toLocaleString()} G`)
                          : pickText(lang, `ร้าน Cash: ${def.buyCash?.toLocaleString()} Cash (x${def.bundleQty})`, `Cash Shop: ${def.buyCash?.toLocaleString()} Cash (x${def.bundleQty})`)}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-[#b9cce2]">
                      {def.shortEffect}
                      {scrollId === 'location_save_scroll' &&
                        pickText(
                          lang,
                          ` · บันทึกได้สูงสุด ${MAX_SAVED_LOCATIONS} จุด (ลบหรือเซฟทับได้, ยกเว้นในดันเจี้ยน)`,
                          ` · Up to ${MAX_SAVED_LOCATIONS} slots (overwrite/delete, outside dungeon).`,
                        )}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Cash Buff Potions & Auto-Potion */}
          <div>
            <h3 className="mb-3 text-sm font-extrabold text-[#f2d38a]">
              {pickText(
                lang,
                'ยาบัพ Cash ทั้ง 9 ชนิด & ระบบติดตั้งยาบัพอัตโนมัติ (Auto-Potion)',
                'All 9 Cash Buff Potions & Auto-Potion Renewal System',
              )}
            </h3>
            <p className="mb-3 text-xs text-[#a8c4e0]">
              {pickText(
                lang,
                'ยาบัพทุกชนิดหาซื้อจากร้านค้า Cash เท่านั้น (ไม่ดร็อปจากมอนสเตอร์) สามารถติดตั้งลงในช่อง Auto-Potion ในหน้าตั้งค่าเพื่อให้ระบบกดใช้ต่อเวลาอัตโนมัติเมื่อบัพหมด',
                'Cash Potions are Cash-Shop exclusive (0% mob drop) and can be equipped into Auto-Potion slots inside HUD Settings for automatic renewal.',
              )}
            </p>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {CASH_POTION_IDS.map((pid) => {
                const def = CASH_POTION_DEFS[pid];
                return (
                  <div
                    key={pid}
                    className="rounded-lg border border-[#c59b4d]/25 bg-[#0b1322] p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-white">{def.nameTh}</span>
                      <span className="text-[11px] font-bold tabular-nums text-amber-300">
                        {def.unitCash} Cash
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-[#b9cce2]">{def.effectTh}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 6: CLASSES, MAPS, DUNGEON & SOCIAL SYSTEMS                       */}
      {/* ==================================================================== */}
      {activeTab === 'world' && (
        <div className="space-y-6">
          {/* 4 Classes */}
          <div>
            <h3 className="mb-3 flex items-center gap-2 text-sm font-extrabold text-[#f2d38a]">
              <Swords className="h-4 w-4 text-amber-300" aria-hidden="true" />
              <span>{pickText(lang, 'สายอาชีพทั้ง 4 และแนวทางอัพสเตตัส (5 แต้ม/เลเวล)', '4 Playable Classes & Stat Builds (5 pts/Lv)')}</span>
            </h3>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {(['knight', 'elf', 'mage', 'assassin'] as StarterCharacterClass[]).map((cls) => {
                const rec = CLASS_STAT_RECOMMENDATIONS[cls];
                return (
                  <div
                    key={cls}
                    className="rounded-lg border border-[#c59b4d]/25 bg-[#0b1322] p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-sm font-extrabold text-white">{rec.nameTh}</h4>
                      <span className="text-[11px] font-bold text-amber-300">
                        {rec.primaryStats}
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-semibold text-sky-300">{rec.roleSummaryTh}</p>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-[#b9cce2]">
                      {rec.allocationTipTh}
                    </p>
                    <div className="mt-2 text-[11px] text-[#9bb3cf]">
                      HP: {rec.traitHp} · DEF: {rec.traitDef} · DMG: {rec.traitDmg} · CRIT: {rec.traitCrit}
                    </div>
                  </div>
                );
              })}
            </div>
            <p className="mt-3 text-xs text-[#c7d6e8]">
              {pickText(
                lang,
                'ร่างเทพเซราฟิม (Lv.30+): รับเควสปลุกพลังจากหัวหน้าหมู่บ้านสเตมิน่า เมื่อสำเร็จจะแปลงร่างได้นาน 120 วินาที (คูลดาวน์ 45 วินาที) พร้อมสกิลร่างเทพ 6 สกิลเฉพาะอาชีพ',
                'Seraph Awakening (Lv.30+): Accept the Awakening Quest from the Village Chief to unlock a 120s Seraph transformation (45s cooldown) with 6 exclusive skills.',
              )}
            </p>
          </div>

          {/* 6-Room Demon Dungeon */}
          <div>
            <h3 className="mb-3 text-sm font-extrabold text-[#f2d38a]">
              {pickText(
                lang,
                'โครงสร้างดันเจี้ยนบัลลังก์จอมมาร 6 ห้อง (Lv.30+ · 10 นาที)',
                'Demon Throne Dungeon 6-Room Layout (Lv.30+ · 10 Min)',
              )}
            </h3>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {DEMON_DUNGEON_ROOMS.map((room) => (
                <div
                  key={room.id}
                  className="rounded-lg border border-rose-400/25 bg-[#0b1322] p-3.5"
                >
                  <div className="text-xs font-extrabold text-rose-200">
                    {pickText(lang, `ห้องที่ ${room.number}: ${room.name}`, `Room ${room.number}: ${room.name}`)}
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-[#b9cce2]">{room.hint}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Social, Guild, Party, Trade & PvP */}
          <div>
            <h3 className="mb-3 flex items-center gap-2 text-sm font-extrabold text-[#f2d38a]">
              <Users className="h-4 w-4 text-sky-300" aria-hidden="true" />
              <span>{pickText(lang, 'ระบบปาร์ตี้ กิลด์ เพื่อน ซื้อขายแลกเปลี่ยน และ PvP', 'Party, Guild, Trade & Real-Time PvP')}</span>
            </h3>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="rounded-lg border border-[#c59b4d]/25 bg-[#0b1322] p-3.5 text-xs leading-relaxed text-[#c6d4e6]">
                <strong className="text-white">{pickText(lang, 'ปาร์ตี้ (Party):', 'Party:')}</strong>{' '}
                {pickText(
                  lang,
                  'ชวนเพื่อนร่วมทีมล่าบอส รับโบนัส EXP รวม +20% หารให้สมาชิกที่อยู่ในแมพเดียวกัน และระบบสุ่มทอยของดร็อปแฟร์อัตโนมัติ (ทองหารแบ่งเท่ากัน)',
                  '+20% shared EXP across same-map members plus fair auto-roll on dropped items and equal Gold splits.',
                )}
              </div>
              <div className="rounded-lg border border-[#c59b4d]/25 bg-[#0b1322] p-3.5 text-xs leading-relaxed text-[#c6d4e6]">
                <strong className="text-white">{pickText(lang, 'กิลด์ (Guild Lv.1–20):', 'Guild (Lv.1–20):')}</strong>{' '}
                {pickText(
                  lang,
                  'สร้างหรือเข้าร่วมกิลด์ สะสมแต้มกิลด์จากการล่ามอนสเตอร์ เลื่อนระดับกิลด์รับโบนัสสเตตัส แชทกิลด์ และไต่อันดับตารางกิลด์บนเว็บไซต์',
                  'Create or join guilds, earn guild points from monster kills, unlock guild buffs, and climb the website guild rankings.',
                )}
              </div>
              <div className="rounded-lg border border-[#c59b4d]/25 bg-[#0b1322] p-3.5 text-xs leading-relaxed text-[#c6d4e6]">
                <strong className="text-white">{pickText(lang, 'เทรดไอเทม (Trade):', 'Player Trading:')}</strong>{' '}
                {pickText(
                  lang,
                  'แลกเปลี่ยนอุปกรณ์ที่ตีบวก/ไขพลังแล้ว หินตีบวก ใบใช้งาน และเหรียญทองแบบล็อกตรวจสอบทั้ง 2 ฝั่งก่อนกดยืนยัน',
                  'Secure two-step trade lock for upgraded/awakened gear, upgrade stones, utility scrolls, and Gold.',
                )}
              </div>
              <div className="rounded-lg border border-[#c59b4d]/25 bg-[#0b1322] p-3.5 text-xs leading-relaxed text-[#c6d4e6]">
                <strong className="text-white">{pickText(lang, 'ประลอง PvP เรียลไทม์:', 'Real-Time PvP:')}</strong>{' '}
                {pickText(
                  lang,
                  'เปิดโหมดประลองนอกเขตปลอดภัยหมู่บ้านสเตมิน่า ทดสอบคอมโบสกิล อุปกรณ์ +15 และออฟชั่นไขพลังกับผู้เล่นจริงได้ทันที',
                  'Engage other knights outside Village Safe Zone to test +15 gear, Awakening options, and Seraph skills.',
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </article>
  );
};
