import type { MonsterKind } from './progression.ts';

export const DEMON_DUNGEON_MAP_ID = 'demon_dungeon_v1';
export const DEMON_DUNGEON_TIME_LIMIT_SEC = 600; // 10 minutes
export const DEMON_DUNGEON_VICTORY_RETURN_SEC = 4.5;
export const DEMON_DUNGEON_TIMEOUT_RETURN_SEC = 2.6;
export const DEMON_DUNGEON_CHEST_TIME_SEC = 60; // 1 minute to break boss treasure chest
export const DEMON_DUNGEON_LOOT_TIME_SEC = 10; // 10 seconds to collect scattered loot after breaking chest

/** Two sequential waves of 5 Lv.33 monsters per room (10 per room, zero respawn after wave 2). */
export const DEMON_DUNGEON_WAVES_PER_ROOM = 2;
export const DEMON_DUNGEON_MONSTERS_PER_WAVE = 5;

/** Exact coordinates in demon_cave_v1 where the Dungeon Entrance Portal stands (directly behind the boss at 0, -32) and where players return. */
export const DEMON_DUNGEON_ENTRANCE_IN_CAVE = {
  portalX: 0,
  portalZ: -62,
  portalRotY: 0,
  returnSpawnX: 0,
  returnSpawnZ: -55.5,
  returnSpawnYaw: 0,
} as const;

export interface DungeonRoomDef {
  index: number; // 0..5
  number: number; // 1..6
  id: string;
  name: string;
  hint: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface DungeonGateDef {
  gateIdx: number; // 0..4
  label: string;
  x: number;
  z: number;
  width: number;
  y: number;
  axis: 'x' | 'z'; // 'z' spans along Z (blocks movement along X); 'x' spans along X (blocks Z)
  style: 'portcullis' | 'horned_doors';
  openDirX: number;
  openDirZ: number;
}

export interface DungeonWavePoint {
  x: number;
  y: number;
  z: number;
}

/**
 * 4x-area (2x linear X & Z) spatial blueprint mirroring the 6-room Demon Dungeon concept art:
 * 1. Cave Entrance (-128..-80, -76..-24)  -> East Gate 0 (-80, -40) ->
 *    Connector 1->2 (-80..-68, -47..-33)
 * 2. Guard Cavern  (-68..-8,   -76..-24)  -> East Gate 1 (-8, -40)  ->
 * 3. Lava Chasm    (-8..52,    -51..-29)  -> East Gate 2 (52, -40)  ->
 * 4. Torture Hall  (52..116,   -76..-24)  -> South Gate 3 (84, -24) ->
 *    Corridor 4->5 (76..92, -24..12) + (-8..92, -4..12)
 * 5. Ritual Altar  (-76..-8,   -4..72)    -> East Gate 4 (-8, 52)   ->
 *    Grand Bridge  (-8..48,    43..61)
 * 6. Throne Hall   (48..128,   16..88)    -> Lv.60 Demon Lord Boss!
 */
export const DEMON_DUNGEON_ROOMS: readonly DungeonRoomDef[] = [
  {
    index: 0,
    number: 1,
    id: 'cave_entrance',
    name: 'ปากทางเข้าถ้ำปีศาจ',
    hint: 'กำจัดนักรบถ้ำปีศาจ Lv.55 ให้ครบ 2 ระลอก เพื่อเปิดประตู',
    minX: -128,
    maxX: -80,
    minZ: -76,
    maxZ: -24,
  },
  {
    index: 1,
    number: 2,
    id: 'guard_cavern',
    name: 'โถงผู้คุมและบ่อโลหิต',
    hint: 'กำจัดเพชฌฆาตบ่อโลหิต Lv.58 ให้ครบ 2 ระลอก เพื่อเปิดประตู',
    minX: -68,
    maxX: -8,
    minZ: -76,
    maxZ: -24,
  },
  {
    index: 2,
    number: 3,
    id: 'lava_chasm_bridge',
    name: 'เหวลาวาและสะพานโซ่',
    hint: 'กำจัดผู้ไล่ล่าเหวลาวา Lv.61 ให้ครบ 3 ระลอก เพื่อเปิดประตูสู่ห้องทรมาน',
    minX: -8,
    maxX: 52,
    minZ: -51,
    maxZ: -29,
  },
  {
    index: 3,
    number: 4,
    id: 'torture_chamber',
    name: 'ห้องทรมานใต้พิภพ',
    hint: 'ปราบมินิบอสผู้คุมทรมาน Lv.65 พร้อมองครักษ์ เพื่อเปิดประตู',
    minX: 52,
    maxX: 116,
    minZ: -76,
    maxZ: -24,
  },
  {
    index: 4,
    number: 5,
    id: 'summoning_altar',
    name: 'แท่นพิธีกรรมอัญเชิญ',
    hint: 'ฝ่าคลื่นสาวกคลั่ง Lv.63 ทั้ง 3 ระลอก เพื่อเปิดประตูสู่บัลลังก์จอมมาร',
    minX: -76,
    maxX: -8,
    minZ: -4,
    maxZ: 72,
  },
  {
    index: 5,
    number: 6,
    id: 'throne_sanctum',
    name: 'บัลลังก์จอมมารแห่งเปลวเพลิง',
    hint: 'ปราบจอมมารแห่งบัลลังก์เพลิง Lv.70 ก่อนหมดเวลา!',
    minX: 48,
    maxX: 128,
    minZ: 16,
    maxZ: 88,
  },
];

export const DEMON_DUNGEON_GATES: readonly DungeonGateDef[] = [
  {
    gateIdx: 0,
    label: 'ประตูโถงผู้คุม',
    x: -80,
    z: -40,
    width: 10.4,
    y: 0,
    axis: 'z',
    style: 'portcullis',
    openDirX: 1,
    openDirZ: 0,
  },
  {
    gateIdx: 1,
    label: 'ประตูสะพานเหวลาวา',
    x: -8,
    z: -40,
    width: 10.4,
    y: 0,
    axis: 'z',
    style: 'portcullis',
    openDirX: 1,
    openDirZ: 0,
  },
  {
    gateIdx: 2,
    label: 'ประตูห้องทรมาน',
    x: 52,
    z: -40,
    width: 10.4,
    y: 0,
    axis: 'z',
    style: 'portcullis',
    openDirX: 1,
    openDirZ: 0,
  },
  {
    gateIdx: 3,
    label: 'ประตูแท่นพิธีอัญเชิญ',
    x: 84,
    z: -24,
    width: 10.4,
    y: 0,
    axis: 'x',
    style: 'portcullis',
    openDirX: 0,
    openDirZ: 1,
  },
  {
    gateIdx: 4,
    label: 'ประตูบัลลังก์จอมมาร',
    x: -8,
    z: 52,
    width: 11.2,
    y: 0,
    axis: 'z',
    style: 'horned_doors',
    openDirX: 1,
    openDirZ: 0,
  },
];

export interface DungeonRoomWaveDef {
  gateIdx: number;
  roomIndex: number;
  kind: MonsterKind;
  nameHint: string;
  /** Sequential wave arrays (supports 2–3 waves per room, or adds for mini-boss rooms). */
  waves: ReadonlyArray<readonly DungeonWavePoint[]>;
  /** Legacy aliases kept synced for existing callers. */
  wave1: readonly DungeonWavePoint[];
  wave2: readonly DungeonWavePoint[];
  /** Optional Room 4 Mini-Boss config (spawns alongside initial small escort pack). */
  miniBoss?: {
    kind: MonsterKind;
    name: string;
    level: number;
    x: number;
    y: number;
    z: number;
    phaseHpPct: number;
    phaseAdds: readonly DungeonWavePoint[];
    phaseAddKind: MonsterKind;
  };
}

/** Single-source list of all dungeon GLB files for preloading on enter & full disposal on exit. */
export const DEMON_DUNGEON_GLB_FILES: readonly string[] = [
  'dun55-v1.glb',
  'dun58-v1.glb',
  'dun61-v1.glb',
  'dun63-v1.glb',
  'bossdun1-v1.glb',
  'aurasy-v1.glb',
  'flysy-v1.glb',
  'bosssword.glb',
];

/**
 * 6-room Demon Dungeon progression (zero hardcoded duplicates):
 * - Room 1: Lv.55 | dun55-v1.glb | 2-wave swarm (5 + 6)
 * - Room 2: Lv.58 | dun58-v1.glb | 2-wave swarm (6 + 6)
 * - Room 3: Lv.61 | dun61-v1.glb | 3-wave swarm (5 + 5 + 5)
 * - Room 4: Lv.65 | bossdun1-v1.glb | Mini-Boss + small escort (3 adds) + 50% HP phase adds (3)
 * - Room 5: Lv.63 | dun63-v1.glb | 3-wave heavy swarm (6 + 6 + 6) before Final Boss
 * - Room 6: Lv.70 | aurasy-v1.glb + flysy-v1.glb + bosssword.glb | Final Boss + phase adds at 70% & 35% HP
 */
export const DEMON_DUNGEON_ROOM_WAVES: readonly DungeonRoomWaveDef[] = [
  {
    gateIdx: 0,
    roomIndex: 0,
    kind: 'lv55_dun_raider',
    nameHint: 'นักรบถ้ำปีศาจ (Lv.55)',
    wave1: [
      { x: -112, y: 0, z: -42 },
      { x: -102, y: 0, z: -44 },
      { x: -94, y: 0, z: -40 },
      { x: -106, y: 0, z: -32 },
      { x: -92, y: 0, z: -32 },
    ],
    wave2: [
      { x: -116, y: 0, z: -35 },
      { x: -104, y: 0, z: -46 },
      { x: -89, y: 0, z: -46 },
      { x: -100, y: 0, z: -30 },
      { x: -87, y: 0, z: -36 },
      { x: -110, y: 0, z: -46 },
    ],
    waves: [
      [
        { x: -112, y: 0, z: -42 },
        { x: -102, y: 0, z: -44 },
        { x: -94, y: 0, z: -40 },
        { x: -106, y: 0, z: -32 },
        { x: -92, y: 0, z: -32 },
      ],
      [
        { x: -116, y: 0, z: -35 },
        { x: -104, y: 0, z: -46 },
        { x: -89, y: 0, z: -46 },
        { x: -100, y: 0, z: -30 },
        { x: -87, y: 0, z: -36 },
        { x: -110, y: 0, z: -46 },
      ],
    ],
  },
  {
    gateIdx: 1,
    roomIndex: 1,
    kind: 'lv58_dun_reaver',
    nameHint: 'เพชฌฆาตบ่อโลหิต (Lv.58)',
    wave1: [
      { x: -56, y: 0, z: -44 },
      { x: -42, y: 0, z: -38 },
      { x: -32, y: 0, z: -44 },
      { x: -24, y: 0, z: -34 },
      { x: -16, y: 0, z: -40 },
      { x: -48, y: 0, z: -32 },
    ],
    wave2: [
      { x: -58, y: 0, z: -32 },
      { x: -44, y: 0, z: -46 },
      { x: -36, y: 0, z: -30 },
      { x: -26, y: 0, z: -46 },
      { x: -15, y: 0, z: -34 },
      { x: -50, y: 0, z: -42 },
    ],
    waves: [
      [
        { x: -56, y: 0, z: -44 },
        { x: -42, y: 0, z: -38 },
        { x: -32, y: 0, z: -44 },
        { x: -24, y: 0, z: -34 },
        { x: -16, y: 0, z: -40 },
        { x: -48, y: 0, z: -32 },
      ],
      [
        { x: -58, y: 0, z: -32 },
        { x: -44, y: 0, z: -46 },
        { x: -36, y: 0, z: -30 },
        { x: -26, y: 0, z: -46 },
        { x: -15, y: 0, z: -34 },
        { x: -50, y: 0, z: -42 },
      ],
    ],
  },
  {
    gateIdx: 2,
    roomIndex: 2,
    kind: 'lv61_dun_stalker',
    nameHint: 'ผู้ไล่ล่าเหวลาวา (Lv.61)',
    wave1: [
      { x: 6, y: 0, z: -43 },
      { x: 16, y: 0, z: -37 },
      { x: 24, y: 0, z: -40 },
      { x: 34, y: 0, z: -44 },
      { x: 42, y: 0, z: -36 },
    ],
    wave2: [
      { x: 4, y: 0, z: -36 },
      { x: 14, y: 0, z: -44 },
      { x: 22, y: 0, z: -36 },
      { x: 32, y: 0, z: -40 },
      { x: 44, y: 0, z: -44 },
    ],
    waves: [
      [
        { x: 6, y: 0, z: -43 },
        { x: 16, y: 0, z: -37 },
        { x: 24, y: 0, z: -40 },
        { x: 34, y: 0, z: -44 },
        { x: 42, y: 0, z: -36 },
      ],
      [
        { x: 4, y: 0, z: -36 },
        { x: 14, y: 0, z: -44 },
        { x: 22, y: 0, z: -36 },
        { x: 32, y: 0, z: -40 },
        { x: 44, y: 0, z: -44 },
      ],
      [
        { x: 8, y: 0, z: -40 },
        { x: 18, y: 0, z: -35 },
        { x: 26, y: 0, z: -45 },
        { x: 36, y: 0, z: -36 },
        { x: 45, y: 0, z: -41 },
      ],
    ],
  },
  {
    gateIdx: 3,
    roomIndex: 3,
    kind: 'lv61_dun_stalker',
    nameHint: 'ผู้คุมทรมานใต้พิภพ (Lv.65) + องครักษ์',
    wave1: [
      { x: 74, y: 0, z: -48 },
      { x: 96, y: 0, z: -48 },
      { x: 84, y: 0, z: -34 },
    ],
    wave2: [],
    waves: [
      [
        { x: 74, y: 0, z: -48 },
        { x: 96, y: 0, z: -48 },
        { x: 84, y: 0, z: -34 },
      ],
    ],
    miniBoss: {
      kind: 'lv65_dungeon_miniboss',
      name: 'ผู้คุมทรมานใต้พิภพ',
      level: 65,
      x: 84,
      y: 0,
      z: -42,
      phaseHpPct: 0.5,
      phaseAddKind: 'lv61_dun_stalker',
      phaseAdds: [
        { x: 68, y: 0, z: -36 },
        { x: 100, y: 0, z: -36 },
        { x: 84, y: 0, z: -56 },
      ],
    },
  },
  {
    gateIdx: 4,
    roomIndex: 4,
    kind: 'lv63_dun_zealot',
    nameHint: 'สาวกคลั่งแห่งแท่นพิธี (Lv.63)',
    wave1: [
      { x: -56, y: 0, z: 24 },
      { x: -42, y: 0, z: 18 },
      { x: -42, y: 0, z: 36 },
      { x: -26, y: 0, z: 26 },
      { x: -28, y: 0, z: 48 },
      { x: -54, y: 0, z: 46 },
    ],
    wave2: [
      { x: -60, y: 0, z: 42 },
      { x: -48, y: 0, z: 32 },
      { x: -38, y: 0, z: 50 },
      { x: -24, y: 0, z: 40 },
      { x: -18, y: 0, z: 52 },
      { x: -44, y: 0, z: 22 },
    ],
    waves: [
      [
        { x: -56, y: 0, z: 24 },
        { x: -42, y: 0, z: 18 },
        { x: -42, y: 0, z: 36 },
        { x: -26, y: 0, z: 26 },
        { x: -28, y: 0, z: 48 },
        { x: -54, y: 0, z: 46 },
      ],
      [
        { x: -60, y: 0, z: 42 },
        { x: -48, y: 0, z: 32 },
        { x: -38, y: 0, z: 50 },
        { x: -24, y: 0, z: 40 },
        { x: -18, y: 0, z: 52 },
        { x: -44, y: 0, z: 22 },
      ],
      [
        { x: -58, y: 0, z: 30 },
        { x: -46, y: 0, z: 48 },
        { x: -32, y: 0, z: 20 },
        { x: -22, y: 0, z: 36 },
        { x: -36, y: 0, z: 42 },
        { x: -18, y: 0, z: 46 },
      ],
    ],
  },
];

/** Backward-compatible summary list of room guardians (1 representative anchor per room for mapData). */
export const DEMON_DUNGEON_GUARDIANS = DEMON_DUNGEON_ROOM_WAVES.map((w) => ({
  gateIdx: w.gateIdx,
  roomIndex: w.roomIndex,
  x: w.wave1[0].x,
  y: w.wave1[0].y,
  z: w.wave1[0].z,
  kind: w.kind,
  nameHint: w.nameHint,
}));

export const DEMON_DUNGEON_BOSS_CONFIG = {
  kind: 'lv70_dungeon_finalboss' as MonsterKind,
  name: 'จอมมารแห่งบัลลังก์เพลิง',
  level: 70,
  x: 92,
  y: 0,
  z: 52,
  yaw: -Math.PI / 2, // faces West toward approaching hero
  /** HP-threshold summon phases & AoE triggers for Room 6 Final Boss. */
  phases: [
    {
      hpPct: 0.7,
      label: 'เฟส 2: กองทัพเพลิงนรก!',
      addKind: 'lv61_dun_stalker' as MonsterKind,
      adds: [
        { x: 76, y: 0, z: 42 },
        { x: 76, y: 0, z: 62 },
        { x: 86, y: 0, z: 52 },
      ],
    },
    {
      hpPct: 0.35,
      label: 'เฟส 3: คลั่งแห่งจอมมาร!',
      addKind: 'lv63_dun_zealot' as MonsterKind,
      adds: [
        { x: 74, y: 0, z: 44 },
        { x: 74, y: 0, z: 60 },
        { x: 96, y: 0, z: 40 },
        { x: 96, y: 0, z: 64 },
      ],
    },
  ],
} as const;

export const DEMON_DUNGEON_PLAYER_SPAWN = {
  x: -104,
  y: 2.4,
  z: -66.5,
  yaw: 0, // faces South down the grand carved skull entrance staircase
} as const;

export interface WalkableRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/**
 * Airtight union of every walkable room, staircase, corridor, and bridge slab
 * across the 4x-area (2x linear) Demon Dungeon.
 * Every adjacent seam overlaps by 4m-10m (far wider than 2 * playerRadius) so players
 * and monsters walk seamlessly from Room 1 down the stairs through Room 6 with ZERO snagging!
 */
export const DEMON_DUNGEON_WALKABLE_RECTS: readonly WalkableRect[] = [
  // Room 1 upper terrace (generous overlap into staircase top at z=-60)
  { minX: -126.2, maxX: -81.8, minZ: -74.2, maxZ: -58.5 },
  // Room 1 grand wide staircase (runs cleanly inside upper terrace and lower arena!)
  { minX: -113.5, maxX: -94.5, minZ: -64.0, maxZ: -48.0 },
  // Room 1 lower combat arena (overlaps stairs at z=-52 & Connector 1->2 at x=-80!)
  { minX: -126.2, maxX: -76.0, minZ: -54.0, maxZ: -25.8 },
  // Connector 1 -> 2 (runs from deep inside Room 1 to deep inside Room 2!)
  { minX: -86.0, maxX: -62.0, minZ: -45.6, maxZ: -34.4 },
  // Room 2 Guard Cavern & Blood Pools (overlaps Connector 1->2 & Bridge 3!)
  { minX: -71.0, maxX: -4.0, minZ: -74.2, maxZ: -25.8 },
  // Room 3 Lava Chasm Bridge (runs from deep inside Room 2 to deep inside Room 4!)
  { minX: -14.0, maxX: 58.0, minZ: -49.2, maxZ: -30.8 },
  // Room 4 Torture Chamber (overlaps Bridge 3 & Vertical Corridor 4->5!)
  { minX: 48.0, maxX: 114.2, minZ: -74.2, maxZ: -20.0 },
  // Corridor 4 -> 5 vertical segment (deep overlap into Room 4 and horizontal segment!)
  { minX: 77.2, maxX: 90.8, minZ: -30.0, maxZ: 10.6 },
  // Corridor 4 -> 5 horizontal segment (deep overlap into vertical segment & Room 5!)
  { minX: -16.0, maxX: 90.8, minZ: -2.6, maxZ: 10.6 },
  // Room 5 Summoning Ritual Altar (overlaps Corridor 4->5 & Grand Bridge 5->6!)
  { minX: -74.2, maxX: -4.0, minZ: -2.6, maxZ: 70.2 },
  // Grand Bridge 5 -> 6 (runs from deep inside Room 5 to deep inside Room 6!)
  { minX: -16.0, maxX: 56.0, minZ: 44.4, maxZ: 59.6 },
  // Room 6 Demon Lord's Throne Sanctum (overlaps Grand Bridge 5->6!)
  { minX: 44.0, maxX: 126.2, minZ: 17.8, maxZ: 86.2 },
];

export function clampPointToDemonDungeonWalkable(
  x: number,
  z: number,
  margin = 0.0,
): { x: number; z: number; clamped: boolean } {
  let bestX = x;
  let bestZ = z;
  let bestDistSq = Infinity;
  for (let i = 0; i < DEMON_DUNGEON_WALKABLE_RECTS.length; i++) {
    const r = DEMON_DUNGEON_WALKABLE_RECTS[i];
    const minX = r.minX + margin;
    const maxX = r.maxX - margin;
    const minZ = r.minZ + margin;
    const maxZ = r.maxZ - margin;
    const cx = x < minX ? minX : x > maxX ? maxX : x;
    const cz = z < minZ ? minZ : z > maxZ ? maxZ : z;
    const dx = x - cx;
    const dz = z - cz;
    const dSq = dx * dx + dz * dz;
    if (dSq <= 0.000001) {
      return { x, z, clamped: false };
    }
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestX = cx;
      bestZ = cz;
    }
  }
  return { x: bestX, z: bestZ, clamped: true };
}

export function getDemonDungeonRoomAt(x: number, z: number): DungeonRoomDef {
  for (let i = 0; i < DEMON_DUNGEON_ROOMS.length; i++) {
    const r = DEMON_DUNGEON_ROOMS[i];
    if (x >= r.minX - 2 && x <= r.maxX + 2 && z >= r.minZ - 2 && z <= r.maxZ + 2) {
      return r;
    }
  }
  if (x >= -82 && x <= -66 && z >= -50 && z <= -30) return DEMON_DUNGEON_ROOMS[0];
  if (z >= -26 && z <= 14 && x >= -10 && x <= 96) return DEMON_DUNGEON_ROOMS[3];
  if (x >= -10 && x <= 50 && z >= 40 && z <= 64) return DEMON_DUNGEON_ROOMS[4];
  return DEMON_DUNGEON_ROOMS[0];
}
