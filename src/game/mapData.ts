import { resolveAssetUrl } from '../config/assetManifest.ts';
import {
  DEMON_DUNGEON_BOSS_CONFIG,
  DEMON_DUNGEON_ENTRANCE_IN_CAVE,
  DEMON_DUNGEON_GUARDIANS,
  DEMON_DUNGEON_MAP_ID,
  DEMON_DUNGEON_PLAYER_SPAWN,
} from './demonDungeonConfig.ts';
import { getPharaohMonsterSpawnPlan, PHARAOH_BOSS_CONFIG } from './pharaohSpawnConfig.ts';
import {
  type AllocatedStats,
  type ArmorSetTier,
  type EquippedGearIdsMap,
  type EquippedGearMap,
  type GearPieceCounts,
  type GearPieceInstance,
  type GearPieceSlot,
  type GearSpecialOption,
  type GearSpecialOptionsMap,
  type GearUpgradeLevels,
  MAX_PLAYER_LEVEL,
  type MonsterKind,
} from './progression.ts';
import type { PlayerPreferences } from './settings.ts';
import type { SavedActiveBuffsState, SavedCashBuffSlot, SavedClassBuffSlot } from './inventory.ts';

export type { SavedActiveBuffsState, SavedCashBuffSlot, SavedClassBuffSlot };

export const PLAYABLE_RADIUS = 84;
export const TERRAIN_SIZE = 340;

export const VILLAGE_MAP_ID = 'village_stamina_v1';
export const VILLAGE_PLAZA_CENTER = { x: 0, z: -7.5 } as const;
export const VILLAGE_PLAZA_SPAWN_RADIUS = 3.8;
export const VILLAGE_PLAZA_SPAWN = { x: 0, z: -5.4, yaw: round2(Math.PI) } as const;
export const HEAVEN_FOREST_MAP_ID = 'heaven_forest_v1';
export const DEMON_CAVE_MAP_ID = 'demon_cave_v1';
export const GHOST_WASTELAND_MAP_ID = 'ghost_wasteland_v1';
export const PHARAOH_TEMPLE_MAP_ID = 'pharaoh_temple_v1';
export { DEMON_DUNGEON_MAP_ID };
export const ICE_VALLEY_MAP_ID = 'ice_valley_v1';

// Starting map: หมู่บ้านสเตมิน่า
export const ACTIVE_MAP_ID = VILLAGE_MAP_ID;
export const ADMIN_EMAIL = 'lifeslow34@gmail.com';
export const ADMIN_EMAILS: ReadonlySet<string> = new Set([
  'lifeslow34@gmail.com',
  'aomhaha502022@gmail.com',
  'ghostm.slowlife@gmail.com',
  'ghostm.slowlife2@gmail.com',
  'ghostm.slowlife3@gmail.com',
  'ghostm.slowlife4@gmail.com',
  'ghostm.slowlife5@gmail.com',
  'sova2519@gmail.com',
  'superit.ch1998@gmail.com',
]);
export function isAdminEmail(email: string | null | undefined): boolean {
  return Boolean(email && ADMIN_EMAILS.has(email.toLowerCase()));
}
export const MAP_ID_PATTERN = /^[a-zA-Z0-9_:-]+$/;

export type MapBiome =
  | 'village'
  | 'heaven_forest'
  | 'demon_cave'
  | 'ghost_wasteland'
  | 'pharaoh_temple'
  | 'demon_dungeon'
  | 'ice_valley';

export const MAP_SCENE_IMAGES: Record<string, string> = {
  [VILLAGE_MAP_ID]: resolveAssetUrl('/src/assets/images/map_scene_village_1796758157907.jpg'),
  [HEAVEN_FOREST_MAP_ID]: resolveAssetUrl('/src/assets/images/map_scene_heaven_forest_1796758157903.jpg'),
  [DEMON_CAVE_MAP_ID]: resolveAssetUrl('/src/assets/images/map_scene_demon_cave_1796758158653.jpg'),
  [GHOST_WASTELAND_MAP_ID]: resolveAssetUrl('/src/assets/images/map_scene_ghost_wasteland_1796758157629.jpg'),
  [PHARAOH_TEMPLE_MAP_ID]: '/assets/aistudio/1797088654496_6bb84b96.jpg',
  [DEMON_DUNGEON_MAP_ID]: '/assets/aistudio/1797672764593_654103b7.jpg',
  [ICE_VALLEY_MAP_ID]: '/assets/aistudio/1798296852699_920948b6.jpg',
  village: resolveAssetUrl('/src/assets/images/map_scene_village_1796758157907.jpg'),
  heaven_forest: resolveAssetUrl('/src/assets/images/map_scene_heaven_forest_1796758157903.jpg'),
  demon_cave: resolveAssetUrl('/src/assets/images/map_scene_demon_cave_1796758158653.jpg'),
  ghost_wasteland: resolveAssetUrl('/src/assets/images/map_scene_ghost_wasteland_1796758157629.jpg'),
  pharaoh_temple: '/assets/aistudio/1797088654496_6bb84b96.jpg',
  demon_dungeon: '/assets/aistudio/1797672764593_654103b7.jpg',
  ice_valley: '/assets/aistudio/1798296852699_920948b6.jpg',
};

export const MAP_BIOME_LABELS: Record<MapBiome, string> = {
  village: 'เขตปลอดภัย · ลานน้ำพุแห่งอัศวินและปราสาทลอยฟ้า',
  heaven_forest: 'ผืนป่าศักดิ์สิทธิ์ · มอนสเตอร์ Lv.3 - Lv.18',
  demon_cave: 'ถ้ำมืดใต้พิภพ · มอนสเตอร์ Lv.20 - Lv.31 · มีทางเข้าดันเจี้ยน',
  ghost_wasteland: 'แดนต้องคำสาป · มอนสเตอร์ Lv.33 - Lv.50',
  pharaoh_temple: 'สุสารแห่งอดูบิส · มอนสเตอร์ Lv.51 - บอส Lv.60',
  demon_dungeon: 'ดันเจี้ยน 6 ห้อง · เวลา 10 นาที · มินิบอส Lv.65 · บอส Lv.70',
  ice_valley: 'หุบเขาน้ำแข็ง · มอนสเตอร์ Lv.72 - มหาเทพบอสยอดเขา Lv.105',
};

export const MAP_LIMITS = {
  maxIdLength: 64,
  maxNameLength: 100,
  minVersion: 1,
  maxVersion: 10000,
  minPlayableRadius: 20,
  maxPlayableRadius: 500,
  minTerrainSize: 60,
  maxTerrainSize: 2000,
  maxMonsterSpawns: 96,
  maxCrystals: 24,
  maxTrees: 200,
  maxRocks: 80,
  maxPortals: 8,
  maxGuards: 16,
  maxLandmarks: 24,
} as const;

export interface TreeCoord {
  x: number;
  z: number;
  scale: number;
  rotY: number;
  isMagic: boolean;
}

export interface RockCoord {
  x: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  rx: number;
  ry: number;
  rz: number;
  hue: number;
  sat: number;
  light: number;
}

export interface CrystalCoord {
  x: number;
  z: number;
  isGolden: boolean;
}

export interface MonsterSpawnCoord {
  x: number;
  z: number;
  kind: MonsterKind;
  count?: number;
  y?: number;
  floorIdx?: number;
  respawnSec?: number;
}

export interface PortalDef {
  id: string;
  label: string;
  targetMapId: string;
  x: number;
  z: number;
  rotY?: number;
  colorHex: string;
  spawnX: number;
  spawnZ: number;
  spawnYaw: number;
}

export interface GuardSpawnDef {
  x: number;
  z: number;
  patrolRadius: number;
  name: string;
  yaw?: number;
}

export type LandmarkKind =
  | 'village_house'
  | 'village_fountain'
  | 'village_crystal_mine'
  | 'corner_cave'
  | 'corner_graveyard'
  | 'cave_pillar'
  | 'ghost_crypt'
  | 'pharaoh_entrance'
  | 'ice_valley_entrance';

export interface LandmarkDef {
  kind: LandmarkKind;
  x: number;
  z: number;
  rotY: number;
  label?: string;
}

export interface WorldMapData {
  mapId: string;
  name: string;
  biome: MapBiome;
  version: number;
  playableRadius: number;
  terrainSize: number;
  playerSpawn: { x: number; z: number; yaw: number };
  bossSpawn: { x: number; z: number; name: string; level: number };
  shrineCenter: { x: number; z: number };
  castlePos: { x: number; y: number; z: number };
  portals: PortalDef[];
  guardSpawns: GuardSpawnDef[];
  landmarks: LandmarkDef[];
  monsterSpawns: MonsterSpawnCoord[];
  crystalCoords: CrystalCoord[];
  treeCoords: TreeCoord[];
  rockCoords: RockCoord[];
}

export type CharacterClass = 'knight' | 'elf' | 'mage' | 'assassin';
export type TransformQuestStatus = 'not_started' | 'active' | 'completed';
export type CharacterSlotId = 'slot_1' | 'slot_2' | 'slot_3' | 'slot_4';
export const CHARACTER_SLOT_IDS: ReadonlyArray<CharacterSlotId> = [
  'slot_1',
  'slot_2',
  'slot_3',
  'slot_4',
];

export interface PlayerSaveData {
  userId: string;
  slotId?: CharacterSlotId;
  characterClass: CharacterClass;
  classId?: string;
  class_id?: string;
  displayName: string;
  level: number;
  exp: number;
  monstersSlain: number;
  bossesSlain: number;
  manaHits: number;
  highestDamage: number;
  gold: number;
  cash?: number;
  cashPotions?: Record<string, number>;
  utilityScrolls?: Record<string, number>;
  savedLocations?: Array<{
    id: string;
    name: string;
    mapId: string;
    mapNameTh: string;
    x: number;
    y: number;
    z: number;
    savedAt: number;
  }>;
  sealedOptionScrolls?: Array<{
    id: string;
    sourceTier: ArmorSetTier;
    sourcePiece: GearPieceSlot;
    requiredLevel: number;
    sourceNameTh: string;
    options: GearSpecialOption[];
    sealedAt: number;
  }>;
  hpPotions: number;
  expPotions: number;
  divineElixirs: number;
  manaShards: number;
  ancientKeys: number;
  magicScrolls: number;
  beastTrophies: number;
  bossCores: number;
  crystalSeals?: number;
  upgradeStonesNormal?: number;
  upgradeStonesHigh?: number;
  upgradeStonesSuper?: number;
  miningGloves?: number;
  miningGloveDurability?: number;
  warpScrolls?: number;
  transformScrolls?: number;
  dungeonTickets?: number;
  setCounts?: Partial<Record<ArmorSetTier, number>>;
  starterSets?: number;
  kings1Sets?: number;
  kings2Sets?: number;
  pieceCounts?: GearPieceCounts;
  gearUpgradeLevels?: GearUpgradeLevels;
  gearSpecialOptions?: GearSpecialOptionsMap;
  gearItems?: GearPieceInstance[];
  equippedGearIds?: EquippedGearIdsMap;
  allocatedStats?: AllocatedStats;
  equippedSet: ArmorSetTier;
  equippedGear?: EquippedGearMap;
  armorEquipped: boolean;
  weaponMode: 'sword' | 'bow' | 'orb' | 'dagger';
  isTransformed?: boolean;
  transformRemainingSec?: number;
  transformCooldownSec?: number;
  activeBuffs?: SavedActiveBuffsState;
  transformUnlocked?: boolean;
  transformQuestStatus?: TransformQuestStatus;
  transformQuestKills?: number;
  characterNameLocked?: boolean;
  guildId?: string;
  guildName?: string;
  guildRole?: 'none' | 'leader' | 'vice_leader' | 'member';
  claimedLevelRewards?: number[];
  learnedSkills: string[];
  preferences?: PlayerPreferences;
  lastMapId: string;
  lastPosX: number;
  lastPosY?: number;
  lastPosZ: number;
  lastYaw: number;
  playerHp: number;
  saveRevision?: number;
  lastTradeId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

const VALID_MONSTER_KINDS: ReadonlySet<MonsterKind> = new Set([
  'lv3_deer',
  'lv5_fierce_deer',
  'lv6_wolf',
  'lv9_alpha_wolf',
  'lv11_bear',
  'lv15_black_bear',
  'lv18_panther_boss',
  'lv20_bat',
  'lv23_spider',
  'lv26_serpent',
  'lv31_worm_boss',
  'lv33_skeleton',
  'lv37_shaman',
  'lv44_spirit',
  'lv50_red_giant_boss',
  'lv51_pharaoh_guard',
  'lv54_pharaoh_warden',
  'lv57_pharaoh_champion',
  'lv60_pharaoh_boss',
  'lv60_demon_lord_boss',
  'lv55_dun_raider',
  'lv58_dun_reaver',
  'lv61_dun_stalker',
  'lv63_dun_zealot',
  'lv65_dungeon_miniboss',
  'lv70_dungeon_finalboss',
  'lv72_frost_wolf',
  'lv78_ice_bear',
  'lv84_frost_knight',
  'lv90_ice_titan_boss',
  'lv100_summit_raid_boss',
]);

const LEGACY_MONSTER_KIND_MAP: Record<string, MonsterKind> = {
  lv3_leopard: 'lv3_deer',
  lv5_bear: 'lv6_wolf',
  lv10_stag: 'lv11_bear',
  lv15_treant: 'lv18_panther_boss',
  lv18_bat: 'lv20_bat',
  lv23_spider: 'lv23_spider',
  lv27_worm: 'lv26_serpent',
  lv31_bone: 'lv31_worm_boss',
  lv36_skeleton: 'lv33_skeleton',
  lv39_shaman: 'lv37_shaman',
  lv44_spirit: 'lv44_spirit',
  lv50_giant: 'lv50_red_giant_boss',
};

const VALID_BIOMES: ReadonlySet<MapBiome> = new Set([
  'village',
  'heaven_forest',
  'demon_cave',
  'ghost_wasteland',
  'pharaoh_temple',
  'demon_dungeon',
  'ice_valley',
]);

const VALID_LANDMARK_KINDS: ReadonlySet<LandmarkKind> = new Set([
  'village_house',
  'village_fountain',
  'village_crystal_mine',
  'corner_cave',
  'corner_graveyard',
  'cave_pillar',
  'ghost_crypt',
  'pharaoh_entrance',
  'ice_valley_entrance',
]);

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// 1. Map 1: หมู่บ้านสเตมิน่า (Expanded 96m 6-Zone Medieval Valley — zero overlaps, lush pine valley backdrop)
export function buildVillageStaminaMapData(): WorldMapData {
  const rand = seededRand(10101);
  const treeCoords: TreeCoord[] = [
    // Skill Master (Zone 4 NW terrace x=-46, z=-18) pine grove frame
    { x: -64.0, z: -26.0, scale: 1.32, rotY: 0.4, isMagic: false },
    { x: -65.5, z: -15.0, scale: 1.18, rotY: 1.8, isMagic: false },
    { x: -62.0, z: -3.5, scale: 1.36, rotY: 2.9, isMagic: false },
    { x: -55.0, z: -36.0, scale: 1.24, rotY: 0.9, isMagic: false },
    { x: -42.0, z: -36.5, scale: 1.2, rotY: 4.1, isMagic: false },
    { x: -30.0, z: -33.0, scale: 1.08, rotY: 1.2, isMagic: false },
    { x: -24.5, z: -24.5, scale: 1.12, rotY: 2.3, isMagic: false },
    // Village Chief (Zone 3 N plateau x=0, z=-36) alpine pine backdrop
    { x: -24.0, z: -50.0, scale: 1.42, rotY: 0.7, isMagic: false },
    { x: -11.0, z: -54.5, scale: 1.48, rotY: 2.1, isMagic: false },
    { x: 11.0, z: -54.5, scale: 1.4, rotY: 3.4, isMagic: false },
    { x: 22.0, z: -50.5, scale: 1.3, rotY: 5.0, isMagic: false },
    { x: 31.0, z: -44.0, scale: 1.18, rotY: 1.5, isMagic: false },
    // Mining Zone (Zone 1 NE cliff x=49, z=-24) ridge pines
    { x: 58.0, z: -41.0, scale: 1.25, rotY: 2.4, isMagic: false },
    { x: 69.0, z: -28.0, scale: 1.34, rotY: 4.2, isMagic: false },
    { x: 68.0, z: -12.0, scale: 1.22, rotY: 0.6, isMagic: false },
    { x: 56.5, z: -2.0, scale: 1.12, rotY: 3.5, isMagic: false },
    // Blacksmith (Zone 2 SE x=42, z=16) riverside pine framing
    { x: 58.0, z: 9.0, scale: 1.28, rotY: 0.8, isMagic: false },
    { x: 59.5, z: 22.0, scale: 1.32, rotY: 3.1, isMagic: false },
    { x: 51.0, z: 34.0, scale: 1.2, rotY: 5.4, isMagic: false },
    { x: 40.0, z: 39.0, scale: 1.14, rotY: 1.9, isMagic: false },
    // Campsite & South Gate (Zone 5 S) pine framing
    { x: 20.5, z: 42.5, scale: 1.16, rotY: 2.8, isMagic: false },
    { x: 14.0, z: 54.0, scale: 1.28, rotY: 0.3, isMagic: false },
    { x: -13.5, z: 54.0, scale: 1.26, rotY: 4.5, isMagic: false },
    { x: -19.5, z: 12.5, scale: 1.04, rotY: 1.7, isMagic: false },
    // Residential (Zone 6 SW) cozy framing
    { x: -46.5, z: 7.5, scale: 1.28, rotY: 1.1, isMagic: false },
    { x: -49.5, z: 22.0, scale: 1.34, rotY: 3.7, isMagic: false },
    { x: -47.0, z: 38.0, scale: 1.2, rotY: 2.2, isMagic: false },
    { x: -34.0, z: 47.0, scale: 1.16, rotY: 5.1, isMagic: false },
    { x: -24.5, z: 49.5, scale: 1.12, rotY: 0.5, isMagic: false },
    // Distant valley ring pines for natural horizon depth
    { x: -72.0, z: 6.0, scale: 1.48, rotY: 1.3, isMagic: false },
    { x: -64.0, z: 42.0, scale: 1.52, rotY: 2.7, isMagic: false },
    { x: -44.0, z: 62.0, scale: 1.44, rotY: 4.0, isMagic: false },
    { x: 46.0, z: 58.0, scale: 1.46, rotY: 1.9, isMagic: false },
    { x: 70.0, z: 40.0, scale: 1.5, rotY: 3.3, isMagic: false },
    { x: 74.0, z: 6.0, scale: 1.42, rotY: 5.2, isMagic: false },
    { x: -4.0, z: -68.0, scale: 1.58, rotY: 0.8, isMagic: false },
    { x: 18.0, z: -66.0, scale: 1.54, rotY: 2.6, isMagic: false },
    { x: -36.0, z: -58.0, scale: 1.52, rotY: 4.4, isMagic: false },
  ];

  const rockCoords: RockCoord[] = [];
  for (let i = 0; i < 10; i++) {
    const r = 64 + rand() * 14;
    const ang = rand() * Math.PI * 2;
    const rx = Math.cos(ang) * r;
    const rz = Math.sin(ang) * r;
    if (Math.abs(rx) < 12 && rz > 44) continue;
    const s = 0.85 + rand() * 1.1;
    rockCoords.push({
      x: round2(rx),
      z: round2(rz),
      sx: round2(s * (0.95 + rand() * 0.35)),
      sy: round2(s * (0.58 + rand() * 0.28)),
      sz: round2(s * (0.9 + rand() * 0.35)),
      rx: round2((rand() - 0.5) * 0.25),
      ry: round2(rand() * Math.PI * 2),
      rz: round2((rand() - 0.5) * 0.25),
      hue: round2(0.08 + rand() * 0.06),
      sat: round2(0.06 + rand() * 0.08),
      light: round2(0.56 + rand() * 0.14),
    });
  }

  return {
    mapId: VILLAGE_MAP_ID,
    name: 'หมู่บ้านสเตมิน่า',
    biome: 'village',
    version: 13,
    playableRadius: 76,
    terrainSize: TERRAIN_SIZE,
    playerSpawn: { ...VILLAGE_PLAZA_SPAWN },
    bossSpawn: { x: 0, z: 0, name: 'เขตปลอดภัย', level: 0 },
    shrineCenter: { x: 0, z: -36 },
    castlePos: { x: 0, y: 48, z: -135 },
    portals: [
      {
        id: 'portal_village_to_forest',
        label: 'ป่าใต้ภูเขาสวรรค์',
        targetMapId: HEAVEN_FOREST_MAP_ID,
        x: 0,
        z: 71,
        rotY: round2(Math.PI),
        colorHex: '#38bdf8',
        spawnX: 0,
        spawnZ: 161.5,
        spawnYaw: round2(Math.PI),
      },
    ],
    // Single stationary guard standing watch in front of the empty SW cottage (-26, 3.5)
    guardSpawns: [
      { x: -22.13, z: 5.0, patrolRadius: 0, yaw: 1.2, name: 'ทหารยาม' },
    ],
    landmarks: [
      // Mining Zone crystal ores live on Zone 1 NE High Cliff (x:49, z:-24, y:4.2) built by staminaVillageLayout.ts
      { kind: 'village_crystal_mine', x: 49, z: -24, rotY: 0, label: 'เขตเหมืองแร่คริสตั้น' },
    ],
    monsterSpawns: [],
    crystalCoords: [],
    treeCoords,
    rockCoords,
  };
}

// 2. Map 2: ป่าใต้ภูเขาสวรรค์ (Expanded Valley + River & Waterfalls + Mountain Cave Portal -> ถ้ำปีศาจ + Graveyard Plateau Portal -> ป่าร้างวิญญาณ)
export function buildHeavenForestMapData(): WorldMapData {
  const treeRand = seededRand(202629);
  const treeCoords: TreeCoord[] = [];

  const isInRiver = (x: number, z: number, pad = 18.5): boolean => {
    const segs: ReadonlyArray<[number, number, number, number]> = [
      [-110, -116, -92, -76],
      [-92, -76, -76, -22],
      [-76, -22, -62, 64],
      [-62, 64, -44, 152],
    ];
    for (const [ax, az, bx, bz] of segs) {
      const vx = bx - ax;
      const vz = bz - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz)));
      if (Math.hypot(x - (ax + vx * t), z - (az + vz * t)) < pad) return true;
    }
    return false;
  };

  const onEastRoad = (px: number, pz: number, pad: number): boolean => {
    const roadSegs: ReadonlyArray<[number, number, number, number]> = [
      [0, 56, 34, 32],
      [34, 32, 68, 8],
      [68, 8, 102, -16],
      [102, -16, 132, -36],
      [132, -36, 155, -52],
      [0, 56, -20, 48],
      [-20, 48, -40, 42],
      [-22, 46, -36, 18],
      [-36, 18, -44, -12],
      [-44, -12, -56, -42],
    ];
    for (const [ax, az, bx, bz] of roadSegs) {
      const vx = bx - ax;
      const vz = bz - az;
      const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / (vx * vx + vz * vz)));
      if (Math.hypot(px - (ax + vx * t), pz - (az + vz * t)) < pad) return true;
    }
    return false;
  };

  for (let i = 0; i < 1200 && treeCoords.length < 140; i++) {
    const isOuter = i < 650;
    const minR = isOuter ? 80 : 28;
    const maxR = isOuter ? 170 : 88;
    const r = minR + Math.sqrt(treeRand()) * (maxR - minR);
    const angle = treeRand() * Math.PI * 2;
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;

    if (z > 158 && Math.abs(x) < 28) continue;
    if (Math.hypot(x, z - 161.5) < 16.0 || Math.hypot(x, z - 56) < 20.0) continue;
    if (Math.hypot(x - 18, z - 50) < 10.0 || Math.hypot(x + 18, z - 50) < 10.0) continue;
    if (Math.hypot(x + 34, z - 24) < 13.0) continue;
    if (Math.abs(x) < 13.5 && z > -158 && z < 172) continue;
    if (Math.hypot(x, z + 148) < 28.0 || Math.hypot(x, z + 184) < 34.0) continue;
    if (x > 102 && z > -86 && z < -8) continue;
    if (onEastRoad(x, z, 13.5)) continue;
    if (isInRiver(x, z)) continue;
    if (Math.hypot(x + 56, z + 42) < 20.0) continue;
    if (Math.hypot(x + 108, z - 14) < 15.0 || Math.hypot(x + 44, z + 18) < 14.0) continue;
    if (Math.abs(z - 42) < 11.0 && x < -20 && x > -106) continue;
    if (Math.abs(z + 2) < 11.0 && x < -42 && x > -108) continue;
    if (Math.hypot(x + 140, z + 82) < 22.0) continue;
    if (z < -158) continue;

    let tooClose = false;
    for (const t of treeCoords) {
      if (Math.hypot(t.x - x, t.z - z) < 15.0) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    treeCoords.push({
      x: round2(x),
      z: round2(z),
      scale: round2(0.95 + treeRand() * 0.9),
      rotY: round2(treeRand() * Math.PI * 2),
      isMagic: treeRand() < 0.28,
    });
  }

  const rockRand = seededRand(202630);
  const rockCoords: RockCoord[] = [];
  for (let i = 0; i < 220 && rockCoords.length < 28; i++) {
    const r = 28 + rockRand() * 140;
    const ang = rockRand() * Math.PI * 2;
    const x = Math.cos(ang) * r;
    const z = Math.sin(ang) * r;
    if (z > 158 && Math.abs(x) < 28) continue;
    if (Math.abs(x) < 14.0 && z > -158 && z < 172) continue;
    if (Math.hypot(x, z + 148) < 28 || Math.hypot(x, z - 56) < 20) continue;
    if (x > 102 && z > -86 && z < -8) continue;
    if (onEastRoad(x, z, 12.0)) continue;
    if (Math.hypot(x + 56, z + 42) < 20) continue;
    if (isInRiver(x, z)) continue;
    if (Math.abs(z - 42) < 13.0 && x < -20 && x > -108) continue;
    if (Math.abs(z + 2) < 13.0 && x < -42 && x > -110) continue;
    if (Math.hypot(x + 140, z + 82) < 22.0) continue;
    if (z < -158) continue;
    const s = 0.72 + rockRand() * 1.15;
    rockCoords.push({
      x: round2(x),
      z: round2(z),
      sx: round2(s * (0.95 + rockRand() * 0.35)),
      sy: round2(s * (0.58 + rockRand() * 0.25)),
      sz: round2(s * (0.95 + rockRand() * 0.3)),
      rx: round2(rockRand() * 0.22),
      ry: round2(rockRand() * Math.PI * 2),
      rz: round2(rockRand() * 0.22),
      hue: round2(0.32 + (rockRand() - 0.5) * 0.12),
      sat: round2(0.08 + rockRand() * 0.08),
      light: round2(0.76 + rockRand() * 0.2),
    });
  }

  return {
    mapId: HEAVEN_FOREST_MAP_ID,
    name: 'ป่าใต้ภูเขาสวรรค์',
    biome: 'heaven_forest',
    version: 23,
    playableRadius: 175,
    terrainSize: 720,
    playerSpawn: { x: 0, z: 161.5, yaw: round2(Math.PI) },
    bossSpawn: { x: -56, z: -42, name: 'เสือดำปีศาจ', level: 18 },
    shrineCenter: { x: -56, z: -42 },
    castlePos: { x: -44, y: 52, z: -184 },
    portals: [
      {
        id: 'portal_forest_to_village',
        label: 'หมู่บ้านสเตมิน่า',
        targetMapId: VILLAGE_MAP_ID,
        x: 0,
        z: 169,
        rotY: 0,
        colorHex: '#fbbf24',
        spawnX: 0,
        spawnZ: 64.5,
        spawnYaw: round2(Math.PI),
      },
      {
        id: 'portal_forest_to_cave',
        label: 'ถ้ำปีศาจ',
        targetMapId: DEMON_CAVE_MAP_ID,
        x: 0,
        z: -148,
        rotY: 0,
        colorHex: '#ef4444',
        spawnX: 0,
        spawnZ: 55.5,
        spawnYaw: round2(Math.PI),
      },
      {
        id: 'portal_forest_to_ghost',
        label: 'ป่าร้างวิญญาณ',
        targetMapId: GHOST_WASTELAND_MAP_ID,
        x: 155,
        z: -52,
        rotY: -0.87,
        colorHex: '#a855f7',
        spawnX: 0,
        spawnZ: 77.5,
        spawnYaw: round2(Math.PI),
      },
      {
        id: 'portal_forest_to_ice',
        label: 'หุบเขาน้ำแข็ง',
        targetMapId: ICE_VALLEY_MAP_ID,
        x: -140,
        z: -82,
        rotY: 1.05,
        colorHex: '#38bdf8',
        spawnX: 0,
        spawnZ: 152,
        spawnYaw: round2(Math.PI),
      },
    ],
    guardSpawns: [],
    landmarks: [
      { kind: 'corner_cave', x: 0, z: -156, rotY: 0, label: 'ปากถ้ำปีศาจ' },
      { kind: 'corner_graveyard', x: 156.5, z: -53.2, rotY: -0.87, label: 'สุสานป่าลึก' },
      { kind: 'ice_valley_entrance', x: -141.7, z: -83.0, rotY: 1.05, label: 'ทางเข้าหุบเขาน้ำแข็ง' },
    ],
    // 6 zones across the valley using existing local monster kinds so combat/models stay untouched
    monsterSpawns: (() => {
      const spawnRand = seededRand(202688);
      const isWalkableSpot = (x: number, z: number): boolean => {
        if (Math.hypot(x, z) > 156) return false;
        if (z > 154 && Math.abs(x) < 30) return false;
        if (Math.hypot(x, z - 161.5) < 18 || Math.hypot(x, z - 56) < 22) return false;
        if (Math.abs(x) < 16.5 && z > -158 && z < 172) return false;
        if (Math.hypot(x, z + 148) < 28 || Math.hypot(x, z + 184) < 34) return false;
        if (onEastRoad(x, z, 15.5)) return false;
        if (Math.hypot(x - 155, z + 52) < 24) return false;
        if (Math.hypot(x + 140, z + 82) < 24) return false;
        if (x > 102 && z > -86 && z < -8) return false;
        if (isInRiver(x, z, 21.5)) return false;
        if (Math.abs(z - 42) < 12.5 && x < -16 && x > -110) return false;
        if (Math.abs(z + 2) < 12.5 && x < -38 && x > -110) return false;
        if (Math.hypot(x + 56, z + 42) < 22) return false;
        if (Math.hypot(x + 108, z - 14) < 14 || Math.hypot(x + 44, z + 18) < 13) return false;
        if (Math.hypot(x + 113, z + 122) < 28) return false;
        return true;
      };
      const zones: ReadonlyArray<{
        kind: MonsterKind;
        zMin: number;
        zMax: number;
        clusters: number;
        count: number;
      }> = [
        // Balanced 2x: 6 zones x 12 clusters x 3 monsters = 216 monsters (72 clusters)
        { kind: 'lv3_deer', zMin: 100, zMax: 138, clusters: 12, count: 3 },
        { kind: 'lv5_fierce_deer', zMin: 60, zMax: 90, clusters: 12, count: 3 },
        { kind: 'lv6_wolf', zMin: 16, zMax: 46, clusters: 12, count: 3 },
        { kind: 'lv9_alpha_wolf', zMin: -22, zMax: 6, clusters: 12, count: 3 },
        { kind: 'lv11_bear', zMin: -72, zMax: -34, clusters: 12, count: 3 },
        { kind: 'lv15_black_bear', zMin: -136, zMax: -90, clusters: 12, count: 3 },
      ];
      const placed: MonsterSpawnCoord[] = [];
      for (const zone of zones) {
        const zonePlaced: MonsterSpawnCoord[] = [];
        const minDists = [26, 22, 18, 14, 11];
        for (const minDist of minDists) {
          let attempts = 0;
          while (zonePlaced.length < zone.clusters && attempts < 1400) {
            attempts++;
            const x = round2(-154 + spawnRand() * 308);
            const z = round2(zone.zMin + spawnRand() * (zone.zMax - zone.zMin));
            if (!isWalkableSpot(x, z)) continue;
            let tooClose = false;
            for (const other of zonePlaced) {
              if (Math.hypot(other.x - x, other.z - z) < minDist) {
                tooClose = true;
                break;
              }
            }
            if (tooClose) continue;
            const entry: MonsterSpawnCoord = { x, z, kind: zone.kind, count: zone.count };
            zonePlaced.push(entry);
          }
          if (zonePlaced.length >= zone.clusters) break;
        }
        placed.push(...zonePlaced);
      }
      return placed;
    })(),
    crystalCoords: [],
    treeCoords,
    rockCoords,
  };
}

// 3. Map 3: ถ้ำปีศาจ (Dark Underground Cavern + Lv.20 Bat, Lv.23 Spider, Lv.26 Serpent, Lv.31 Worm Boss)
export function buildDemonCaveMapData(): WorldMapData {
  const rand = seededRand(30303);
  const rockCoords: RockCoord[] = [];
  for (let i = 0; i < 22 && rockCoords.length < MAP_LIMITS.maxRocks; i++) {
    const isRing = i < 12;
    const r = isRing ? 54 + rand() * 16 : 16 + rand() * 34;
    const ang = isRing ? (i / 12) * Math.PI * 2 + rand() * 0.14 : rand() * Math.PI * 2;
    const x = Math.cos(ang) * r;
    const z = Math.sin(ang) * r;
    if (
      Math.hypot(x, z - 62) < 10 ||
      Math.hypot(x, z + 30) < 10 ||
      Math.hypot(x, z + 62) < 10 ||
      (Math.abs(x) < 10 && Math.abs(z) > 50)
    ) continue;
    const s = isRing ? 2.2 + rand() * 1.8 : 0.8 + rand() * 1.4;
    rockCoords.push({
      x: round2(x),
      z: round2(z),
      sx: round2(s * (0.85 + rand() * 0.4)),
      sy: round2(s * (isRing ? 2.2 : 1.05)),
      sz: round2(s * (0.85 + rand() * 0.4)),
      rx: round2((rand() - 0.5) * 0.25),
      ry: round2(rand() * Math.PI * 2),
      rz: round2((rand() - 0.5) * 0.25),
      hue: 0.96,
      sat: 0.28,
      light: 0.38,
    });
  }

  return {
    mapId: DEMON_CAVE_MAP_ID,
    name: 'ถ้ำปีศาจ',
    biome: 'demon_cave',
    version: 10,
    playableRadius: 68,
    terrainSize: TERRAIN_SIZE,
    playerSpawn: { x: 0, z: 55.5, yaw: round2(Math.PI) },
    bossSpawn: { x: 0, z: -32, name: 'หนอนยักษ์ปีศาจ', level: 31 },
    shrineCenter: { x: 0, z: -32 },
    castlePos: { x: 0, y: 65, z: -135 },
    portals: [
      {
        id: 'portal_cave_to_forest',
        label: 'ป่าใต้ภูเขาสวรรค์',
        targetMapId: HEAVEN_FOREST_MAP_ID,
        x: 0,
        z: 62,
        rotY: 0,
        colorHex: '#38bdf8',
        spawnX: 0,
        spawnZ: -139,
        spawnYaw: 0,
      },
      {
        id: 'portal_cave_to_dungeon',
        label: 'ดันเจี้ยนบัลลังก์จอมมาร (10 นาที · ใช้ใบดัน LV30+)',
        targetMapId: DEMON_DUNGEON_MAP_ID,
        x: DEMON_DUNGEON_ENTRANCE_IN_CAVE.portalX,
        z: DEMON_DUNGEON_ENTRANCE_IN_CAVE.portalZ,
        rotY: DEMON_DUNGEON_ENTRANCE_IN_CAVE.portalRotY,
        colorHex: '#ef4444',
        spawnX: DEMON_DUNGEON_PLAYER_SPAWN.x,
        spawnZ: DEMON_DUNGEON_PLAYER_SPAWN.z,
        spawnYaw: DEMON_DUNGEON_PLAYER_SPAWN.yaw,
      },
    ],
    guardSpawns: [],
    landmarks: [
      { kind: 'cave_pillar', x: -18, z: 12, rotY: 0.3 },
      { kind: 'cave_pillar', x: 18, z: 12, rotY: -0.3 },
      { kind: 'cave_pillar', x: -18, z: -26, rotY: 0.9 },
      { kind: 'cave_pillar', x: 18, z: -26, rotY: -0.9 },
    ],
    // Evenly distributed cavern zones across the entire map (clear of south portal & boss pit)
    monsterSpawns: [
      { x: -20, z: 22, kind: 'lv20_bat', count: 3 },
      { x: 20, z: 22, kind: 'lv20_bat', count: 3 },
      { x: -38, z: 22, kind: 'lv20_bat', count: 3 },
      { x: 38, z: 22, kind: 'lv20_bat', count: 3 },
      { x: -28, z: 42, kind: 'lv20_bat', count: 3 },
      { x: 28, z: 42, kind: 'lv20_bat', count: 3 },
      { x: -50, z: 8, kind: 'lv20_bat', count: 3 },
      { x: 50, z: 8, kind: 'lv20_bat', count: 3 },
      { x: -12, z: 2, kind: 'lv23_spider', count: 3 },
      { x: 12, z: 2, kind: 'lv23_spider', count: 3 },
      { x: -32, z: 0, kind: 'lv23_spider', count: 3 },
      { x: 32, z: 0, kind: 'lv23_spider', count: 3 },
      { x: -52, z: -12, kind: 'lv23_spider', count: 3 },
      { x: 52, z: -12, kind: 'lv23_spider', count: 3 },
      { x: -26, z: -16, kind: 'lv23_spider', count: 3 },
      { x: 26, z: -16, kind: 'lv23_spider', count: 3 },
      { x: -32, z: -30, kind: 'lv26_serpent', count: 3 },
      { x: 32, z: -30, kind: 'lv26_serpent', count: 3 },
      { x: -50, z: -30, kind: 'lv26_serpent', count: 3 },
      { x: 50, z: -30, kind: 'lv26_serpent', count: 3 },
      { x: -20, z: -48, kind: 'lv26_serpent', count: 3 },
      { x: 20, z: -48, kind: 'lv26_serpent', count: 3 },
      { x: -38, z: -44, kind: 'lv26_serpent', count: 3 },
      { x: 38, z: -44, kind: 'lv26_serpent', count: 3 },
      { x: -16, z: -54, kind: 'lv26_serpent', count: 3 },
    ],
    crystalCoords: [],
    treeCoords: [],
    rockCoords,
  };
}

// 4. Map 4: ป่าร้างวิญญาณ (Haunted Dead Forest + Lv.33 Skeleton, Lv.37 Shaman, Lv.44 Spirit, Lv.50 Giant Boss + NE Corner Entrance to วิหารแห่งฟาโร)
export function buildGhostWastelandMapData(): WorldMapData {
  const rand = seededRand(40404);
  const treeCoords: TreeCoord[] = [];
  for (let i = 0; i < 110 && treeCoords.length < 78; i++) {
    const r = 14 + Math.sqrt(rand()) * 68;
    const ang = rand() * Math.PI * 2;
    const x = Math.cos(ang) * r;
    const z = Math.sin(ang) * r;
    if (Math.hypot(x, z - 84) < 12 || Math.hypot(x, z + 34) < 12) continue;
    if (Math.abs(x) < 6 && z < 88 && z > -34) continue;
    // Keep NE corner Pharaoh Temple entrance (60, -60) and SW approach trail clear
    if (Math.hypot(x - 60, z + 60) < 17) continue;
    if (x > 22 && z < -22 && x < 64 && z > -64) {
      const diagPerp = Math.abs(x + z) * 0.7071;
      if (diagPerp < 5.5) continue;
    }
    treeCoords.push({
      x: round2(x),
      z: round2(z),
      scale: round2(0.88 + rand() * 0.65),
      rotY: round2(rand() * Math.PI * 2),
      isMagic: rand() < 0.6,
    });
  }

  const rockCoords: RockCoord[] = [];
  for (let i = 0; i < 14; i++) {
    const r = 18 + rand() * 54;
    const ang = rand() * Math.PI * 2;
    const rx = Math.cos(ang) * r;
    const rz = Math.sin(ang) * r;
    if (Math.hypot(rx, rz - 84) < 12 || (Math.abs(rx) < 6 && rz > 36 && rz < 88)) continue;
    if (Math.hypot(rx - 60, rz + 60) < 17) continue;
    if (rx > 22 && rz < -22 && rx < 64 && rz > -64 && Math.abs(rx + rz) * 0.7071 < 5.0) continue;
    const s = 0.75 + rand() * 1.4;
    rockCoords.push({
      x: round2(rx),
      z: round2(rz),
      sx: round2(s),
      sy: round2(s * 0.85),
      sz: round2(s),
      rx: round2((rand() - 0.5) * 0.3),
      ry: round2(rand() * Math.PI * 2),
      rz: round2((rand() - 0.5) * 0.3),
      hue: 0.74,
      sat: 0.16,
      light: 0.42,
    });
  }

  return {
    mapId: GHOST_WASTELAND_MAP_ID,
    name: 'ป่าร้างวิญญาณ',
    biome: 'ghost_wasteland',
    version: 12,
    playableRadius: 90,
    terrainSize: TERRAIN_SIZE,
    playerSpawn: { x: 0, z: 77.5, yaw: round2(Math.PI) },
    bossSpawn: { x: 0, z: -34, name: 'ปีศาจยักษ์แดง', level: 50 },
    shrineCenter: { x: 0, z: -34 },
    castlePos: { x: 0, y: 65, z: -135 },
    portals: [
      {
        id: 'portal_ghost_to_forest',
        label: 'ป่าใต้ภูเขาสวรรค์',
        targetMapId: HEAVEN_FOREST_MAP_ID,
        x: 0,
        z: 84,
        rotY: 0,
        colorHex: '#38bdf8',
        spawnX: 147.5,
        spawnZ: -47.0,
        spawnYaw: -0.87,
      },
      {
        id: 'portal_ghost_to_pharaoh',
        label: 'สุสารแห่งอดูบิส',
        targetMapId: PHARAOH_TEMPLE_MAP_ID,
        x: 60,
        z: -60,
        rotY: round2(-Math.PI * 0.25),
        colorHex: '#f59e0b',
        spawnX: 0,
        spawnZ: 34.5,
        spawnYaw: round2(Math.PI),
      },
    ],
    guardSpawns: [],
    landmarks: [
      { kind: 'ghost_crypt', x: -18, z: 14, rotY: 0.5 },
      { kind: 'ghost_crypt', x: 18, z: 14, rotY: -0.5 },
      { kind: 'ghost_crypt', x: -20, z: -24, rotY: 1.1 },
      { kind: 'ghost_crypt', x: 20, z: -24, rotY: -1.1 },
      {
        kind: 'pharaoh_entrance',
        x: 60,
        z: -60.2,
        rotY: round2(-Math.PI * 0.25),
        label: 'ทางเข้าสุสารแห่งอดูบิส',
      },
    ],
    // Evenly distributed haunted forest zones across all quadrants (clear of portals & boss arena)
    monsterSpawns: [
      { x: -22, z: 22, kind: 'lv33_skeleton', count: 3 },
      { x: 22, z: 22, kind: 'lv33_skeleton', count: 3 },
      { x: -44, z: 22, kind: 'lv33_skeleton', count: 3 },
      { x: 44, z: 22, kind: 'lv33_skeleton', count: 3 },
      { x: -62, z: 18, kind: 'lv33_skeleton', count: 3 },
      { x: 62, z: 18, kind: 'lv33_skeleton', count: 3 },
      { x: -26, z: 48, kind: 'lv33_skeleton', count: 3 },
      { x: 26, z: 48, kind: 'lv33_skeleton', count: 3 },
      { x: -46, z: 46, kind: 'lv33_skeleton', count: 3 },
      { x: 46, z: 46, kind: 'lv33_skeleton', count: 3 },
      { x: -14, z: -2, kind: 'lv37_shaman', count: 3 },
      { x: 14, z: -2, kind: 'lv37_shaman', count: 3 },
      { x: -40, z: -2, kind: 'lv37_shaman', count: 3 },
      { x: 40, z: -2, kind: 'lv37_shaman', count: 3 },
      { x: -64, z: -4, kind: 'lv37_shaman', count: 3 },
      { x: 64, z: -4, kind: 'lv37_shaman', count: 3 },
      { x: -56, z: -22, kind: 'lv37_shaman', count: 3 },
      { x: 56, z: -22, kind: 'lv37_shaman', count: 3 },
      { x: -34, z: -28, kind: 'lv44_spirit', count: 3 },
      { x: 34, z: -28, kind: 'lv44_spirit', count: 3 },
      { x: -64, z: -32, kind: 'lv44_spirit', count: 3 },
      { x: 66, z: -32, kind: 'lv44_spirit', count: 3 },
      { x: -22, z: -52, kind: 'lv44_spirit', count: 3 },
      { x: 22, z: -52, kind: 'lv44_spirit', count: 3 },
      { x: -44, z: -52, kind: 'lv44_spirit', count: 3 },
      { x: 32, z: -64, kind: 'lv44_spirit', count: 3 },
      { x: 0, z: -62, kind: 'lv44_spirit', count: 3 },
    ],
    crystalCoords: [],
    treeCoords,
    rockCoords,
  };
}

// 5. Map 5: สุสารแห่งอดูบิส (4-Floor Temple: Lv.51 -> Lv.54 -> Lv.57 -> Boss Lv.60)
export function buildPharaohTempleMapData(): WorldMapData {
  const spawnPlan = getPharaohMonsterSpawnPlan();
  return {
    mapId: PHARAOH_TEMPLE_MAP_ID,
    name: 'สุสารแห่งอดูบิส',
    biome: 'pharaoh_temple',
    version: 7,
    playableRadius: 56,
    terrainSize: TERRAIN_SIZE,
    playerSpawn: { x: 0, z: 34.5, yaw: round2(Math.PI) },
    bossSpawn: {
      x: PHARAOH_BOSS_CONFIG.x,
      z: PHARAOH_BOSS_CONFIG.z,
      name: PHARAOH_BOSS_CONFIG.name,
      level: PHARAOH_BOSS_CONFIG.level,
    },
    shrineCenter: { x: PHARAOH_BOSS_CONFIG.x, z: PHARAOH_BOSS_CONFIG.z },
    castlePos: { x: 0, y: 65, z: -135 },
    portals: [
      {
        id: 'portal_pharaoh_to_ghost',
        label: 'ป่าร้างวิญญาณ',
        targetMapId: GHOST_WASTELAND_MAP_ID,
        x: 0,
        z: 40.2,
        rotY: 0,
        colorHex: '#c084fc',
        spawnX: 53.5,
        spawnZ: -53.5,
        spawnYaw: round2(-Math.PI * 0.25),
      },
    ],
    guardSpawns: [],
    landmarks: [],
    monsterSpawns: spawnPlan.map((sp) => ({
      x: sp.x,
      y: sp.y,
      z: sp.z,
      floorIdx: sp.floorIdx,
      kind: sp.kind,
      count: 1,
      respawnSec: sp.respawnSec,
    })),
    crystalCoords: [],
    treeCoords: [],
    rockCoords: [],
  };
}

// 6. Map 6: ดันเจี้ยนบัลลังก์จอมมาร (6-Room Timed 5-Min Instance)
export function buildDemonDungeonMapData(): WorldMapData {
  return {
    mapId: DEMON_DUNGEON_MAP_ID,
    name: 'ดันเจี้ยนบัลลังก์จอมมาร',
    biome: 'demon_dungeon',
    version: 3,
    playableRadius: 220,
    terrainSize: TERRAIN_SIZE,
    playerSpawn: {
      x: DEMON_DUNGEON_PLAYER_SPAWN.x,
      z: DEMON_DUNGEON_PLAYER_SPAWN.z,
      yaw: DEMON_DUNGEON_PLAYER_SPAWN.yaw,
    },
    bossSpawn: {
      x: DEMON_DUNGEON_BOSS_CONFIG.x,
      z: DEMON_DUNGEON_BOSS_CONFIG.z,
      name: DEMON_DUNGEON_BOSS_CONFIG.name,
      level: DEMON_DUNGEON_BOSS_CONFIG.level,
    },
    shrineCenter: {
      x: DEMON_DUNGEON_BOSS_CONFIG.x,
      z: DEMON_DUNGEON_BOSS_CONFIG.z,
    },
    castlePos: { x: 0, y: 80, z: -160 },
    portals: [],
    guardSpawns: [],
    landmarks: [],
    monsterSpawns: DEMON_DUNGEON_GUARDIANS.map((g) => ({
      x: g.x,
      y: g.y,
      z: g.z,
      kind: g.kind,
      count: 1,
      respawnSec: 99999,
    })),
    crystalCoords: [],
    treeCoords: [],
    rockCoords: [],
  };
}

export function buildIceValleyMapData(): WorldMapData {
  return {
    mapId: ICE_VALLEY_MAP_ID,
    name: 'หุบเขาน้ำแข็ง',
    biome: 'ice_valley',
    version: 5,
    playableRadius: 238,
    terrainSize: 520,
    playerSpawn: { x: 0, z: 152, yaw: round2(Math.PI) },
    bossSpawn: { x: 0, z: -158, name: 'มหาเทพอสูรอัศวินน้ำแข็งนิรันดร์', level: 105 },
    shrineCenter: { x: 0, z: 0 },
    castlePos: { x: 0, y: 40.0, z: -182 },
    portals: [
      {
        id: 'portal_ice_to_forest',
        label: 'ป่าใต้ภูเขาสวรรค์',
        targetMapId: HEAVEN_FOREST_MAP_ID,
        x: 0,
        z: 180,
        rotY: 0,
        colorHex: '#38bdf8',
        spawnX: -133,
        spawnZ: -78,
        spawnYaw: round2(-2.09),
      },
    ],
    guardSpawns: [],
    landmarks: [],
    monsterSpawns: [
      { x: -12, z: 88, kind: 'lv72_frost_wolf', count: 2 },
      { x: 10, z: 112, kind: 'lv72_frost_wolf', count: 2 },
      { x: -98, z: 86, kind: 'lv72_frost_wolf', count: 3 },
      { x: -108, z: 78, kind: 'lv72_frost_wolf', count: 3 },
      { x: -88, z: 92, kind: 'lv72_frost_wolf', count: 2 },
      { x: -70, z: 106, kind: 'lv72_frost_wolf', count: 2 },
      { x: 52, z: 122, kind: 'lv72_frost_wolf', count: 2 },
      { x: 82, z: 98, kind: 'lv72_frost_wolf', count: 3 },
      { x: -102, z: 4, kind: 'lv78_ice_bear', count: 3 },
      { x: -112, z: -6, kind: 'lv78_ice_bear', count: 3 },
      { x: -94, z: 12, kind: 'lv78_ice_bear', count: 2 },
      { x: -162, z: -16, kind: 'lv78_ice_bear', count: 2 },
      { x: 0, z: 0, kind: 'lv90_ice_titan_boss', count: 1, respawnSec: 300 },
      { x: 114, z: -18, kind: 'lv84_frost_knight', count: 3 },
      { x: 128, z: -24, kind: 'lv84_frost_knight', count: 3 },
      { x: 102, z: -24, kind: 'lv84_frost_knight', count: 2 },
      { x: 122, z: -6, kind: 'lv84_frost_knight', count: 2 },
      { x: 152, z: -48, kind: 'lv84_frost_knight', count: 2 },
      { x: -34, z: -76, kind: 'lv84_frost_knight', count: 2 },
      { x: 34, z: -106, kind: 'lv84_frost_knight', count: 2 },
      { x: 4, z: -128, kind: 'lv84_frost_knight', count: 2 },
    ],
    crystalCoords: [],
    treeCoords: [],
    rockCoords: [],
  };
}

export const WORLD_MAPS_REGISTRY: Record<string, WorldMapData> = {
  [VILLAGE_MAP_ID]: buildVillageStaminaMapData(),
  [HEAVEN_FOREST_MAP_ID]: buildHeavenForestMapData(),
  [DEMON_CAVE_MAP_ID]: buildDemonCaveMapData(),
  [GHOST_WASTELAND_MAP_ID]: buildGhostWastelandMapData(),
  [PHARAOH_TEMPLE_MAP_ID]: buildPharaohTempleMapData(),
  [DEMON_DUNGEON_MAP_ID]: buildDemonDungeonMapData(),
  [ICE_VALLEY_MAP_ID]: buildIceValleyMapData(),
};

export const ALL_DEFAULT_MAPS: WorldMapData[] = [
  WORLD_MAPS_REGISTRY[VILLAGE_MAP_ID],
  WORLD_MAPS_REGISTRY[HEAVEN_FOREST_MAP_ID],
  WORLD_MAPS_REGISTRY[DEMON_CAVE_MAP_ID],
  WORLD_MAPS_REGISTRY[GHOST_WASTELAND_MAP_ID],
  WORLD_MAPS_REGISTRY[PHARAOH_TEMPLE_MAP_ID],
  WORLD_MAPS_REGISTRY[DEMON_DUNGEON_MAP_ID],
  WORLD_MAPS_REGISTRY[ICE_VALLEY_MAP_ID],
];

export const DEFAULT_WORLD_MAP: WorldMapData = WORLD_MAPS_REGISTRY[ACTIVE_MAP_ID];

export function getFallbackWorldMap(mapId: string): WorldMapData {
  return WORLD_MAPS_REGISTRY[mapId] ?? DEFAULT_WORLD_MAP;
}

function clampNum(val: unknown, fallback: number, min: number, max: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.min(max, Math.max(min, val));
}

export function sanitizeWorldMapData(raw: unknown): WorldMapData | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  const rawMapId = typeof obj.mapId === 'string' ? obj.mapId.trim() : '';
  if (
    !rawMapId ||
    rawMapId.length > MAP_LIMITS.maxIdLength ||
    !MAP_ID_PATTERN.test(rawMapId)
  ) {
    return null;
  }

  const fallback = getFallbackWorldMap(rawMapId);
  const rawName = typeof obj.name === 'string' ? obj.name.trim() : '';
  const name = rawName ? rawName.slice(0, MAP_LIMITS.maxNameLength) : fallback.name;

  const rawBiome = typeof obj.biome === 'string' ? obj.biome.trim() : '';
  const biome: MapBiome = VALID_BIOMES.has(rawBiome as MapBiome)
    ? (rawBiome as MapBiome)
    : fallback.biome;

  const pSpawn = (obj.playerSpawn ?? {}) as Record<string, unknown>;
  const bSpawn = (obj.bossSpawn ?? {}) as Record<string, unknown>;
  const shrine = (obj.shrineCenter ?? {}) as Record<string, unknown>;
  const castle = (obj.castlePos ?? {}) as Record<string, unknown>;

  const rawTrees = Array.isArray(obj.treeCoords) ? obj.treeCoords.slice(0, MAP_LIMITS.maxTrees) : fallback.treeCoords;
  const treeCoords: TreeCoord[] = rawTrees
    .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'))
    .map((t) => ({
      x: round2(clampNum(t.x, 0, -400, 400)),
      z: round2(clampNum(t.z, 0, -400, 400)),
      scale: round2(clampNum(t.scale, 1, 0.3, 3.5)),
      rotY: round2(clampNum(t.rotY, 0, -Math.PI * 4, Math.PI * 4)),
      isMagic: Boolean(t.isMagic),
    }));

  const rawRocks = Array.isArray(obj.rockCoords) ? obj.rockCoords.slice(0, MAP_LIMITS.maxRocks) : fallback.rockCoords;
  const rockCoords: RockCoord[] = rawRocks
    .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
    .map((r) => ({
      x: round2(clampNum(r.x, 0, -400, 400)),
      z: round2(clampNum(r.z, 0, -400, 400)),
      sx: round2(clampNum(r.sx, 1, 0.2, 6)),
      sy: round2(clampNum(r.sy, 1, 0.2, 6)),
      sz: round2(clampNum(r.sz, 1, 0.2, 6)),
      rx: round2(clampNum(r.rx, 0, -Math.PI * 2, Math.PI * 2)),
      ry: round2(clampNum(r.ry, 0, -Math.PI * 4, Math.PI * 4)),
      rz: round2(clampNum(r.rz, 0, -Math.PI * 2, Math.PI * 2)),
      hue: round2(clampNum(r.hue, 0.32, 0, 1)),
      sat: round2(clampNum(r.sat, 0.1, 0, 1)),
      light: round2(clampNum(r.light, 0.85, 0.1, 1.5)),
    }));

  const crystalCoords: CrystalCoord[] = [];

  const rawSpawns = Array.isArray(obj.monsterSpawns)
    ? obj.monsterSpawns.slice(0, MAP_LIMITS.maxMonsterSpawns)
    : fallback.monsterSpawns;
  const monsterSpawns: MonsterSpawnCoord[] = rawSpawns
    .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === 'object'))
    .map((m) => {
      const rawKind = typeof m.kind === 'string' ? m.kind.trim() : '';
      const resolvedKind = VALID_MONSTER_KINDS.has(rawKind as MonsterKind)
        ? (rawKind as MonsterKind)
        : LEGACY_MONSTER_KIND_MAP[rawKind] ?? fallback.monsterSpawns[0]?.kind ?? 'lv3_deer';
      const coord: MonsterSpawnCoord = {
        x: round2(clampNum(m.x, 15, -400, 400)),
        z: round2(clampNum(m.z, 0, -400, 400)),
        kind: resolvedKind,
        count: typeof m.count === 'number' ? Math.max(1, Math.min(obj.biome === 'heaven_forest' ? 10 : 4, Math.round(m.count))) : 3,
      };
      if (typeof m.y === 'number' && Number.isFinite(m.y)) {
        coord.y = round2(clampNum(m.y, 0, -120, 120));
      }
      if (typeof m.floorIdx === 'number' && Number.isFinite(m.floorIdx)) {
        coord.floorIdx = Math.max(0, Math.min(8, Math.round(m.floorIdx)));
      }
      if (typeof m.respawnSec === 'number' && Number.isFinite(m.respawnSec)) {
        coord.respawnSec = round2(clampNum(m.respawnSec, 12, 3, 600));
      }
      return coord;
    });

  const rawPortals = Array.isArray(obj.portals) ? obj.portals.slice(0, MAP_LIMITS.maxPortals) : fallback.portals;
  const portals: PortalDef[] = rawPortals
    .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
    .map((p, idx) => ({
      id: typeof p.id === 'string' && p.id.trim() ? p.id.trim().slice(0, 64) : `portal_${idx}`,
      label: typeof p.label === 'string' && p.label.trim() ? p.label.trim().slice(0, 80) : 'ประตูวาร์ป',
      targetMapId:
        typeof p.targetMapId === 'string' && MAP_ID_PATTERN.test(p.targetMapId)
          ? p.targetMapId.slice(0, MAP_LIMITS.maxIdLength)
          : HEAVEN_FOREST_MAP_ID,
      x: round2(clampNum(p.x, 0, -400, 400)),
      z: round2(clampNum(p.z, 0, -400, 400)),
      rotY: round2(clampNum(p.rotY, 0, -Math.PI * 4, Math.PI * 4)),
      colorHex: typeof p.colorHex === 'string' && /^#[0-9a-fA-F]{6}$/.test(p.colorHex) ? p.colorHex : '#38bdf8',
      spawnX: round2(clampNum(p.spawnX, 0, -400, 400)),
      spawnZ: round2(clampNum(p.spawnZ, 12, -400, 400)),
      spawnYaw: round2(clampNum(p.spawnYaw, Math.PI, -Math.PI * 4, Math.PI * 4)),
    }));

  const rawGuards = Array.isArray(obj.guardSpawns)
    ? obj.guardSpawns.slice(0, MAP_LIMITS.maxGuards)
    : fallback.guardSpawns;
  const guardSpawns: GuardSpawnDef[] = rawGuards
    .filter((g): g is Record<string, unknown> => Boolean(g && typeof g === 'object'))
    .map((g) => ({
      x: round2(clampNum(g.x, 0, -400, 400)),
      z: round2(clampNum(g.z, 0, -400, 400)),
      patrolRadius: round2(clampNum(g.patrolRadius, 0, 0, 24)),
      name: typeof g.name === 'string' && g.name.trim() ? g.name.trim().slice(0, 48) : 'ทหารยาม',
      ...(typeof g.yaw === 'number' && Number.isFinite(g.yaw)
        ? { yaw: round2(clampNum(g.yaw, 0, -Math.PI * 4, Math.PI * 4)) }
        : {}),
    }));

  const rawLandmarks = Array.isArray(obj.landmarks)
    ? obj.landmarks.slice(0, MAP_LIMITS.maxLandmarks)
    : fallback.landmarks;
  const landmarks: LandmarkDef[] = rawLandmarks
    .filter((l): l is Record<string, unknown> => Boolean(l && typeof l === 'object'))
    .map((l) => ({
      kind: VALID_LANDMARK_KINDS.has(l.kind as LandmarkKind)
        ? (l.kind as LandmarkKind)
        : 'village_house',
      x: round2(clampNum(l.x, 0, -400, 400)),
      z: round2(clampNum(l.z, 0, -400, 400)),
      rotY: round2(clampNum(l.rotY, 0, -Math.PI * 4, Math.PI * 4)),
      label: typeof l.label === 'string' ? l.label.trim().slice(0, 64) : undefined,
    }));

  return {
    mapId: rawMapId,
    name,
    biome,
    version: Math.round(clampNum(obj.version, fallback.version, MAP_LIMITS.minVersion, MAP_LIMITS.maxVersion)),
    playableRadius: round2(
      clampNum(
        obj.playableRadius,
        fallback.playableRadius,
        MAP_LIMITS.minPlayableRadius,
        MAP_LIMITS.maxPlayableRadius,
      ),
    ),
    terrainSize: round2(
      clampNum(
        obj.terrainSize,
        fallback.terrainSize,
        MAP_LIMITS.minTerrainSize,
        MAP_LIMITS.maxTerrainSize,
      ),
    ),
    playerSpawn: {
      x: round2(clampNum(pSpawn.x, fallback.playerSpawn.x, -400, 400)),
      z: round2(clampNum(pSpawn.z, fallback.playerSpawn.z, -400, 400)),
      yaw: round2(clampNum(pSpawn.yaw, fallback.playerSpawn.yaw, -Math.PI * 4, Math.PI * 4)),
    },
    bossSpawn: {
      x: round2(clampNum(bSpawn.x, fallback.bossSpawn.x, -400, 400)),
      z: round2(clampNum(bSpawn.z, fallback.bossSpawn.z, -400, 400)),
      name:
        typeof bSpawn.name === 'string' && bSpawn.name.trim()
          ? bSpawn.name.trim().slice(0, 64)
          : fallback.bossSpawn.name,
      level: Math.round(clampNum(bSpawn.level, fallback.bossSpawn.level, 0, Math.max(120, MAX_PLAYER_LEVEL))),
    },
    shrineCenter: {
      x: round2(clampNum(shrine.x, fallback.shrineCenter.x, -400, 400)),
      z: round2(clampNum(shrine.z, fallback.shrineCenter.z, -400, 400)),
    },
    castlePos: {
      x: round2(clampNum(castle.x, fallback.castlePos.x, -400, 400)),
      y: round2(clampNum(castle.y, fallback.castlePos.y, 10, 200)),
      z: round2(clampNum(castle.z, fallback.castlePos.z, -400, 400)),
    },
    portals,
    guardSpawns,
    landmarks,
    monsterSpawns,
    crystalCoords,
    treeCoords,
    rockCoords,
  };
}
