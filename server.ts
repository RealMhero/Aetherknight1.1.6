import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import nodemailer from 'nodemailer';
import path from 'path';
import readline from 'readline';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import {
  ACTIVE_MAP_ID,
  type MapBiome,
  WORLD_MAPS_REGISTRY,
  type WorldMapData,
} from './src/game/mapData.ts';
import { DEMON_DUNGEON_TIME_LIMIT_SEC } from './src/game/demonDungeonConfig.ts';
import { PHARAOH_BOSS_CONFIG } from './src/game/pharaohSpawnConfig.ts';
import {
  ARMOR_SET_DEFS,
  DEFAULT_EQUIPPED_GEAR,
  MONSTER_TIER_STATS,
  normalizeArmorSetTier,
  normalizeGearSlotTier,
  rollGearPieceDropForMonsterLevel,
  rollUpgradeStoneDrops,
  type ArmorSetTier,
  type EquippedGearMap,
  type MonsterKind,
  type MonsterTierStats,
} from './src/game/progression.ts';
import { groundHeightAt } from './src/game/terrainHeight.ts';
import {
  PARTY_DISCONNECT_GRACE_MS,
  PARTY_MAX_MEMBERS,
  SOCIAL_REQUEST_TIMEOUT_MS,
  VALID_CHAT_CHANNELS,
  type ChatChannel,
  type ChatMessage,
  type ClientToServerMessage,
  type CombatCastAction,
  type DungeonTimerSyncPayload,
  type GuildRole,
  type GuildState,
  type NetworkMonsterAIState,
  type NetworkMonsterState,
  type NetworkPlayerState,
  type NetworkWorldDrop,
  type PartyMemberInfo,
  type PartyState,
  type PendingInvite,
  type PvpArenaAnchor,
  type RemotePlayerSummary,
  type ServerToClientMessage,
  type SocialRequestKind,
} from './src/shared/multiplayer.ts';
import {
  censorChatMessage,
  containsForbiddenGmName,
  isSuperGmEmail,
  sanitizeSafeCharacterName,
  validateCharacterName,
} from './src/shared/moderation.ts';
import {
  MAX_GUILD_MEMBERS,
  MAX_GUILD_LEVEL,
  GUILD_STATUS_UNLOCK_LEVEL,
  clampGuildLevel,
  getGuildUpgradeCost,
  normalizeGuildName,
} from './src/shared/guildConfig.ts';
import {
  createEmptyTradeOfferPayload,
  getTradableGearQty,
  isGearInstanceTimedOrBound,
  MAX_TRADE_GEAR_ITEMS,
  MAX_TRADE_ITEM_LINES,
  sanitizeInventorySyncPayload,
  TRADABLE_CONSUMABLE_MAP,
  TRADABLE_CONSUMABLES,
  TRADE_GOLD_CAP,
  type InventorySyncPayload,
  type TradeConsumableOfferLine,
  type TradeGearOfferLine,
  type TradeOfferDraft,
  type TradeOfferPayload,
  type TradeSessionView,
} from './src/shared/trade.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || process.env.WS_PORT || 3000);
const SIM_DT_MS = 50; // 20Hz authoritative simulation & world sync
const BOSS_RESPAWN_SEC = 300;
const DROP_TTL_MS = 90000;
const MAX_CHAT_HISTORY = 80;

interface ServerMonster {
  id: string;
  kind: MonsterKind;
  stats: MonsterTierStats;
  biome: MapBiome;
  playableRadius: number;
  homeX: number;
  homeY: number;
  homeZ: number;
  respawnSec: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
  state: NetworkMonsterAIState;
  targetPlayerId: string | null;
  bossSlamMode: boolean;
  stateTimer: number;
  attackCooldown: number;
  attackCount: number;
  attackHitFired: boolean;
  patrolAngle: number;
  patrolTimer: number;
  patrolTargetX: number;
  patrolTargetZ: number;
  patrolPauseTimer: number;
  patrolWalkTimer: number;
  patrolBlockedTime: number;
  holdingRange: boolean;
  knockX: number;
  knockZ: number;
}

interface ServerMapInstance {
  mapData: WorldMapData;
  monsters: ServerMonster[];
  bossMonster: ServerMonster | null;
  bossRespawnTimer: number;
  drops: Map<string, NetworkWorldDrop>;
  dropInstances: Map<string, string>;
}

interface ClientConn {
  id: string;
  accountUid?: string;
  slotId?: string;
  ws: WebSocket;
  player: NetworkPlayerState | null;
  inventory?: InventorySyncPayload;
  lastChatAt: number;
  lastSeenAt: number;
  isAlive: boolean;
  partyId?: string;
  guildId?: string;
  pvpMatchId?: string;
  tradeId?: string;
  soloDungeonRuns?: Record<string, { startedAt: number; endsAt: number; durationSec: number }>;
}

function extractClientIdentity(raw: Partial<NetworkPlayerState>): {
  accountUid?: string;
  slotId?: string;
} {
  const accountUid =
    typeof raw.accountUid === 'string' && /^[-a-zA-Z0-9_]{1,128}$/.test(raw.accountUid)
      ? raw.accountUid
      : undefined;
  const slotId =
    typeof raw.slotId === 'string' && /^slot_[1-4]$/.test(raw.slotId)
      ? raw.slotId
      : undefined;
  return { accountUid, slotId };
}

interface ServerDungeonRun {
  startedAt: number;
  endsAt: number;
  durationSec: number;
}

interface ServerPartyMember {
  id: string;
  uid?: string;
  slotId?: string;
  name: string;
  level: number;
  characterClass?: NetworkPlayerState['characterClass'];
  hp: number;
  maxHp: number;
  mapId: string;
  online: boolean;
  offlineSince?: number;
  disconnectKickAt?: number;
}

interface ServerParty {
  id: string;
  leaderId: string;
  members: ServerPartyMember[];
  memberIds: string[];
  lootFairQueue: string[];
  dungeonRuns: Record<string, ServerDungeonRun>;
}

interface ServerPvpMatch {
  id: string;
  playerA: string;
  playerB: string;
  hpA: number;
  maxHpA: number;
  hpB: number;
  maxHpB: number;
  startedAt: number;
  combatStartsAt: number;
  expiresAt: number;
  lastPrepSec: number;
  lastTickSec: number;
  arenaCenter: PvpArenaAnchor;
  arenaRadius: number;
}

function shortestAngleDiff(from: number, to: number): number {
  let diff = (to - from + Math.PI) % (Math.PI * 2);
  if (diff < 0) diff += Math.PI * 2;
  return diff - Math.PI;
}

function clampFinite(val: unknown, fallback: number, min: number, max: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.min(max, Math.max(min, val));
}

function sanitizeGearMap(raw: unknown): EquippedGearMap {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    helm: normalizeGearSlotTier(src.helm, DEFAULT_EQUIPPED_GEAR.helm),
    armor: normalizeGearSlotTier(src.armor, DEFAULT_EQUIPPED_GEAR.armor),
    arms: normalizeGearSlotTier(src.arms, DEFAULT_EQUIPPED_GEAR.arms),
    boots: normalizeGearSlotTier(src.boots, DEFAULT_EQUIPPED_GEAR.boots),
    ring: normalizeGearSlotTier(src.ring, DEFAULT_EQUIPPED_GEAR.ring),
    neck: normalizeGearSlotTier(src.neck, DEFAULT_EQUIPPED_GEAR.neck),
    sword: normalizeGearSlotTier(src.sword, DEFAULT_EQUIPPED_GEAR.sword),
    bow: normalizeGearSlotTier(src.bow, DEFAULT_EQUIPPED_GEAR.bow),
    orb: normalizeGearSlotTier(src.orb, DEFAULT_EQUIPPED_GEAR.orb),
    dagger: normalizeGearSlotTier(src.dagger, DEFAULT_EQUIPPED_GEAR.dagger),
  };
}

function sanitizePlayerState(id: string, raw: Partial<NetworkPlayerState>, prevMapId?: string): NetworkPlayerState {
  const mapId = typeof raw.mapId === 'string' && WORLD_MAPS_REGISTRY[raw.mapId] ? raw.mapId : prevMapId ?? ACTIVE_MAP_ID;
  const maxHp = Math.max(100, Math.min(500000, Math.round(clampFinite(raw.maxHp, 160, 100, 500000))));
  const hp = Math.max(0, Math.min(maxHp, Math.round(clampFinite(raw.hp, maxHp, 0, maxHp))));
  const equippedSet: ArmorSetTier = normalizeArmorSetTier(raw.equippedSet, 'lv1');
  const isGm = Boolean(raw.isGm);
  return {
    id,
    name: sanitizeSafeCharacterName(
      typeof raw.name === 'string' ? raw.name : undefined,
      `Knight-${id.slice(-4)}`,
      48,
      { allowGm: isGm },
    ),
    level: Math.max(1, Math.min(100, Math.round(clampFinite(raw.level, 1, 1, 100)))),
    ...(isGm ? { isGm: true } : {}),
    mapId,
    x: clampFinite(raw.x, 0, -400, 400),
    y: clampFinite(raw.y, 0, -40, 200),
    z: clampFinite(raw.z, 12, -400, 400),
    yaw: clampFinite(raw.yaw, Math.PI, -Math.PI * 4, Math.PI * 4),
    vx: clampFinite(raw.vx, 0, -40, 40),
    vy: clampFinite(raw.vy, 0, -45, 45),
    vz: clampFinite(raw.vz, 0, -40, 40),
    hp,
    maxHp,
    characterClass:
      raw.characterClass === 'elf'
        ? 'elf'
        : raw.characterClass === 'mage'
          ? 'mage'
          : raw.characterClass === 'assassin'
            ? 'assassin'
            : 'knight',
    weaponMode:
      raw.weaponMode === 'bow'
        ? 'bow'
        : raw.weaponMode === 'orb'
          ? 'orb'
          : raw.weaponMode === 'dagger'
            ? 'dagger'
            : 'sword',
    armorEquipped: typeof raw.armorEquipped === 'boolean' ? raw.armorEquipped : true,
    equippedSet,
    equippedGear: sanitizeGearMap(raw.equippedGear),
    weaponUpgradeTier:
      raw.weaponUpgradeTier === 6 ||
      raw.weaponUpgradeTier === 8 ||
      raw.weaponUpgradeTier === 13 ||
      raw.weaponUpgradeTier === 15
        ? raw.weaponUpgradeTier
        : 0,
    armorButterflyTier:
      raw.armorButterflyTier === 6 ||
      raw.armorButterflyTier === 8 ||
      raw.armorButterflyTier === 13 ||
      raw.armorButterflyTier === 15
        ? raw.armorButterflyTier
        : 0,
    isTransformed: Boolean(raw.isTransformed),
    isSliding: Boolean(raw.isSliding),
    isMining: Boolean(raw.isMining),
    isDead: Boolean(raw.isDead),
    actionName: typeof raw.actionName === 'string' ? raw.actionName.slice(0, 24) : undefined,
    actionSeq: typeof raw.actionSeq === 'number' && Number.isFinite(raw.actionSeq) ? raw.actionSeq : undefined,
    guildId: typeof raw.guildId === 'string' ? raw.guildId.slice(0, 48) : undefined,
    guildName: typeof raw.guildName === 'string' ? raw.guildName.slice(0, 32) : undefined,
    guildRole:
      raw.guildRole === 'leader' || raw.guildRole === 'vice_leader' || raw.guildRole === 'member'
        ? raw.guildRole
        : undefined,
    partyId: typeof raw.partyId === 'string' ? raw.partyId.slice(0, 48) : undefined,
    inPvp: Boolean(raw.inPvp),
  };
}

function getBossKindForMap(mapData: WorldMapData): MonsterKind | null {
  if (mapData.bossSpawn.level <= 0) return null;
  if (mapData.biome === 'ice_valley' || mapData.bossSpawn.level >= 100) return 'lv100_summit_raid_boss';
  if (mapData.biome === 'demon_dungeon') return 'lv60_demon_lord_boss';
  if (mapData.biome === 'pharaoh_temple' || mapData.bossSpawn.level === 60) return 'lv60_pharaoh_boss';
  if (mapData.biome === 'demon_cave' || mapData.bossSpawn.level === 31) return 'lv31_worm_boss';
  if (mapData.biome === 'ghost_wasteland' || mapData.bossSpawn.level === 50) return 'lv50_red_giant_boss';
  return 'lv18_panther_boss';
}

function createServerMonster(
  id: string,
  kind: MonsterKind,
  x: number,
  z: number,
  mapData: WorldMapData,
  spawnY?: number,
  respawnSec = 12.0,
): ServerMonster {
  const stats = MONSTER_TIER_STATS[kind];
  const gy = spawnY ?? groundHeightAt(x, z, mapData.biome);
  return {
    id,
    kind,
    stats,
    biome: mapData.biome,
    playableRadius: mapData.playableRadius,
    homeX: x,
    homeY: gy,
    homeZ: z,
    respawnSec,
    x,
    y: gy,
    z,
    yaw: stats.isBoss ? 0 : Math.random() * Math.PI * 2,
    hp: stats.maxHp,
    maxHp: stats.maxHp,
    state: 'patrol',
    targetPlayerId: null,
    bossSlamMode: false,
    stateTimer: 0,
    attackCooldown: 0.4,
    attackCount: 0,
    attackHitFired: false,
    patrolAngle: Math.random() * Math.PI * 2,
    patrolTimer: 2.2 + Math.random() * 2.5,
    patrolTargetX: x,
    patrolTargetZ: z,
    patrolPauseTimer: 0.8 + Math.random() * 1.6,
    patrolWalkTimer: 0,
    patrolBlockedTime: 0,
    holdingRange: false,
    knockX: 0,
    knockZ: 0,
  };
}

function toNetworkMonster(m: ServerMonster): NetworkMonsterState {
  const targetClient = m.targetPlayerId ? clients.get(m.targetPlayerId) : undefined;
  return {
    id: m.id,
    mobId: m.id,
    templateId: m.kind,
    kind: m.kind,
    name: m.stats.name,
    level: m.stats.level,
    isBoss: m.stats.isBoss,
    x: Math.round(m.x * 1000) / 1000,
    y: Math.round(m.y * 1000) / 1000,
    z: Math.round(m.z * 1000) / 1000,
    yaw: Math.round(m.yaw * 10000) / 10000,
    hp: Math.max(0, Math.round(m.hp)),
    maxHp: m.maxHp,
    state: m.state,
    targetPlayerId: m.targetPlayerId,
    targetUid: targetClient?.accountUid ?? null,
    bossSlamMode: m.bossSlamMode,
  };
}

const mapInstances = new Map<string, ServerMapInstance>();
const PORTAL_SAFE_ZONE_RADIUS = 11.0;
const MONSTER_PORTAL_KEEP_OUT_RADIUS = 12.0;
const CLUSTER_OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [-2.6, 1.8],
  [2.6, 1.8],
  [0, -2.6],
  [2.8, -2.2],
];

function isPlayerInsidePortalZone(
  x: number,
  z: number,
  portals: ReadonlyArray<{ x: number; z: number }>,
): boolean {
  const rSq = PORTAL_SAFE_ZONE_RADIUS * PORTAL_SAFE_ZONE_RADIUS;
  for (let i = 0; i < portals.length; i++) {
    const dx = x - portals[i].x;
    const dz = z - portals[i].z;
    if (dx * dx + dz * dz <= rSq) return true;
  }
  return false;
}

interface ServerObstacleCollider {
  x: number;
  z: number;
  radius: number;
}

const PHARAOH_SHARED_COLLIDERS: ServerObstacleCollider[] = (() => {
  const list: ServerObstacleCollider[] = [];
  for (const px of [-14.0, -7.2, 7.2, 14.0]) {
    for (const pz of [-20, -10, 0, 10, 20, 30]) {
      list.push({ x: px, z: pz, radius: 1.02 });
    }
  }
  for (const side of [-1, 1] as const) {
    for (const pz of [-30, -20, -10, 0, 10, 20, 30]) {
      list.push({ x: side * 20.8, z: pz, radius: 1.1 });
    }
    for (const bz of [-18.0, -14.2, -10.4, -6.6, 8.0, 11.8, 15.6, 19.4]) {
      list.push({ x: side * 4.55 - 0.55, z: bz, radius: 0.55 });
      list.push({ x: side * 4.55 + 0.55, z: bz, radius: 0.55 });
    }
    list.push({ x: side * 4.65, z: -21.8, radius: 0.95 });
    list.push({ x: side * 4.65, z: 4.0, radius: 0.95 });
    for (const bz of [-22, -12, -2, 8, 18, 28]) {
      list.push({ x: side * 10.6, z: bz, radius: 0.65 });
    }
    for (const bz of [-16, 4, 24]) {
      list.push({ x: side * 17.6, z: bz, radius: 0.65 });
    }
    list.push({ x: side * 5.6, z: -29.2, radius: 0.72 });
    list.push({ x: side * 5.6, z: -34.2, radius: 0.72 });
    // Dais side curbs (x = ±7.2, z = -29 .. -38.4)
    for (let z = -29.0; z >= -38.4; z -= 1.4) {
      list.push({ x: side * 7.2, z, radius: 0.7 });
    }
  }
  // Dais altar & Pharaoh statue plinth
  list.push({ x: -0.9, z: -31.5, radius: 1.0 });
  list.push({ x: 0.9, z: -31.5, radius: 1.0 });
  list.push({ x: 0, z: -36.5, radius: 2.35 });
  return list;
})();

function buildServerMapColliders(mapData: WorldMapData): ServerObstacleCollider[] {
  if (mapData.biome === 'pharaoh_temple') {
    return PHARAOH_SHARED_COLLIDERS;
  }
  const list: ServerObstacleCollider[] = [];
  for (const t of mapData.treeCoords) {
    list.push({ x: t.x, z: t.z, radius: 0.45 * t.scale + 0.28 });
  }
  for (const r of mapData.rockCoords) {
    list.push({ x: r.x, z: r.z, radius: Math.max(r.sx, r.sz) * 0.78 });
  }
  for (const c of mapData.crystalCoords) {
    list.push({ x: c.x, z: c.z, radius: c.isGolden ? 1.4 : 1.05 });
  }
  for (const lm of mapData.landmarks) {
    if (lm.kind === 'village_fountain') {
      list.push({ x: lm.x, z: lm.z, radius: 5.55 });
    } else if (lm.kind === 'village_house') {
      const cos = Math.cos(lm.rotY);
      const sin = Math.sin(lm.rotY);
      for (const lx of [-2.25, 0, 2.25]) {
        for (const lz of [-1.75, 0, 1.75]) {
          list.push({
            x: lm.x + lx * cos + lz * sin,
            z: lm.z - lx * sin + lz * cos,
            radius: 1.45,
          });
        }
      }
      for (const [lx, lz, radius] of [
        [0, 3.35, 1.15],
        [0, 3.95, 0.85],
      ] as const) {
        list.push({
          x: lm.x + lx * cos + lz * sin,
          z: lm.z - lx * sin + lz * cos,
          radius,
        });
      }
    } else if (lm.kind === 'cave_pillar') {
      list.push({ x: lm.x, z: lm.z, radius: 1.35 });
    } else if (lm.kind === 'ghost_crypt') {
      list.push({ x: lm.x, z: lm.z, radius: 2.35 });
    } else if (lm.kind === 'corner_cave' || lm.kind === 'corner_graveyard') {
      list.push({ x: lm.x, z: lm.z, radius: 3.1 });
    } else if (lm.kind === 'village_crystal_mine') {
      list.push({ x: lm.x, z: lm.z, radius: 3.2 });
    }
  }
  return list;
}

const serverMapColliders = new Map<string, ServerObstacleCollider[]>();

function computeServerPharaohY(m: ServerMonster): number {
  const x = m.x;
  const z = m.z;
  let y = m.homeY;
  if (Math.abs(x) <= 4.3 && z >= -27.48 && z <= -26.12) {
    y = Math.max(y, m.homeY + 0.32);
  }
  if (Math.abs(x) <= 3.9 && z >= -28.68 && z <= -27.32) {
    y = Math.max(y, m.homeY + 0.56);
  }
  if (Math.abs(x) <= 7.55 && z >= -39.0 && z <= -28.4) {
    y = Math.max(y, m.homeY + 0.68);
  }
  return y;
}

function computeServerAvoidanceYaw(
  m: ServerMonster,
  desiredYaw: number,
  colliders: ReadonlyArray<ServerObstacleCollider>,
  lookAheadDist: number,
): number {
  const fwdX = Math.sin(desiredYaw);
  const fwdZ = Math.cos(desiredYaw);
  const mRadius = m.stats.bodyRadius;
  let steerYaw = desiredYaw;
  let closestBlock = Infinity;
  for (let i = 0; i < colliders.length; i++) {
    const col = colliders[i];
    const toColX = col.x - m.x;
    const toColZ = col.z - m.z;
    const forwardProj = toColX * fwdX + toColZ * fwdZ;
    const clearance = col.radius + mRadius + 0.6;
    if (forwardProj <= -0.25 || forwardProj > lookAheadDist + clearance) continue;
    const perpSigned = toColX * fwdZ - toColZ * fwdX;
    if (Math.abs(perpSigned) < clearance && forwardProj < closestBlock) {
      closestBlock = forwardProj;
      const dodgeSign = perpSigned >= 0 ? -1 : 1;
      const urgency = 1 - Math.max(0, Math.min(1, forwardProj / (lookAheadDist + clearance)));
      steerYaw = desiredYaw + dodgeSign * (0.62 + urgency * 0.85);
    }
  }
  return steerYaw;
}

function resolveServerColliders(
  m: ServerMonster,
  colliders: ReadonlyArray<ServerObstacleCollider>,
  passes = 3,
): boolean {
  let hit = false;
  const mRadius = m.stats.bodyRadius;
  for (let pass = 0; pass < passes; pass++) {
    let moved = false;
    for (let i = 0; i < colliders.length; i++) {
      const col = colliders[i];
      const dx = m.x - col.x;
      const dz = m.z - col.z;
      const dSq = dx * dx + dz * dz;
      const minD = col.radius + mRadius;
      if (dSq < minD * minD) {
        const d = Math.sqrt(dSq);
        if (d > 0.0005) {
          const push = minD - d;
          m.x += (dx / d) * push;
          m.z += (dz / d) * push;
        } else {
          m.x += minD * 0.5;
          m.z += minD * 0.5;
        }
        moved = true;
        hit = true;
      }
    }
    if (!moved) break;
  }
  return hit;
}

function isServerPatrolPointValid(
  m: ServerMonster,
  cx: number,
  cz: number,
  portals: ReadonlyArray<{ x: number; z: number }>,
  colliders: ReadonlyArray<ServerObstacleCollider>,
): boolean {
  if (m.biome === 'pharaoh_temple') {
    const minZ = -35.8;
    if (cx < -22.6 || cx > 22.6 || cz < minZ || cz > 37.2) return false;
    if (cz < -26.5 && Math.abs(cx) < 8.4 && Math.abs(cx) > 6.2) return false;
  } else {
    const maxR = Math.max(16, m.playableRadius - 4.2);
    if (Math.hypot(cx, cz) > maxR) return false;
  }
  const minPortalDist = MONSTER_PORTAL_KEEP_OUT_RADIUS + m.stats.bodyRadius + 0.65;
  for (let i = 0; i < portals.length; i++) {
    const pr = portals[i];
    if (Math.hypot(cx - pr.x, cz - pr.z) < minPortalDist) return false;
  }
  for (let i = 0; i < colliders.length; i++) {
    const col = colliders[i];
    if (Math.hypot(cx - col.x, cz - col.z) < col.radius + m.stats.bodyRadius + 0.65) return false;
  }
  return true;
}

function pickServerPatrolTarget(
  m: ServerMonster,
  portals: ReadonlyArray<{ x: number; z: number }>,
  colliders: ReadonlyArray<ServerObstacleCollider>,
  avoidYaw?: number,
): void {
  const minR = m.stats.isBoss ? (m.kind === 'lv60_pharaoh_boss' ? 1.5 : 2.4) : 1.7;
  const maxR = m.stats.isBoss ? (m.kind === 'lv60_pharaoh_boss' ? 4.8 : 7.4) : 4.6;
  const baseAng =
    avoidYaw !== undefined
      ? avoidYaw + Math.PI + (Math.random() - 0.5) * 1.4
      : Math.random() * Math.PI * 2;
  for (let attempt = 0; attempt < 12; attempt++) {
    const ang = baseAng + (attempt === 0 ? 0 : (attempt * 0.62 + Math.random() * 0.4) * (attempt % 2 === 0 ? 1 : -1));
    const r = minR + Math.random() * (maxR - minR);
    const cx = m.homeX + Math.sin(ang) * r;
    const cz = m.homeZ + Math.cos(ang) * r;
    if (isServerPatrolPointValid(m, cx, cz, portals, colliders)) {
      m.patrolTargetX = cx;
      m.patrolTargetZ = cz;
      m.patrolAngle = Math.atan2(cx - m.x, cz - m.z);
      m.patrolWalkTimer = 4.0 + Math.random() * 2.8;
      return;
    }
  }
  m.patrolTargetX = m.homeX;
  m.patrolTargetZ = m.homeZ;
  m.patrolAngle = Math.atan2(m.homeX - m.x, m.homeZ - m.z);
  m.patrolWalkTimer = 4.0;
}

for (const mapData of Object.values(WORLD_MAPS_REGISTRY)) {
  const monsters: ServerMonster[] = [];
  let monIdx = 0;
  const isSoloDungeon = mapData.biome === 'demon_dungeon';
  if (!isSoloDungeon) {
    for (const sp of mapData.monsterSpawns) {
      const count = Math.max(1, Math.min(4, sp.count ?? 3));
      for (let i = 0; i < count; i++) {
        const [ox, oz] = CLUSTER_OFFSETS[i % CLUSTER_OFFSETS.length];
        const mx = count === 1 ? sp.x : sp.x + ox;
        const mz = count === 1 ? sp.z : sp.z + oz;
        monsters.push(createServerMonster(`mon_${monIdx++}`, sp.kind, mx, mz, mapData, sp.y, sp.respawnSec ?? 12.0));
      }
    }
  }

  let bossMonster: ServerMonster | null = null;
  const bossKind = isSoloDungeon ? null : getBossKindForMap(mapData);
  if (bossKind) {
    bossMonster = createServerMonster(
      'boss_main',
      bossKind,
      mapData.bossSpawn.x,
      mapData.bossSpawn.z,
      mapData,
      mapData.biome === 'pharaoh_temple' ? PHARAOH_BOSS_CONFIG.y : undefined,
      BOSS_RESPAWN_SEC,
    );
    monsters.push(bossMonster);
  }

  serverMapColliders.set(mapData.mapId, buildServerMapColliders(mapData));
  mapInstances.set(mapData.mapId, {
    mapData,
    monsters,
    bossMonster,
    bossRespawnTimer: BOSS_RESPAWN_SEC,
    drops: new Map(),
    dropInstances: new Map(),
  });
}

interface ServerTradeSession {
  id: string;
  partyA: string;
  partyB: string;
  offerA: TradeOfferPayload;
  offerB: TradeOfferPayload;
  confirmedA: boolean;
  confirmedB: boolean;
  version: number;
  executing: boolean;
  createdAt: number;
}

const clients = new Map<string, ClientConn>();
const parties = new Map<string, ServerParty>();
const guilds = new Map<string, GuildState>();
const pvpMatches = new Map<string, ServerPvpMatch>();
const activeTrades = new Map<string, ServerTradeSession>();
const pendingInvites = new Map<string, PendingInvite>();
const soloDungeonRunsStore = new Map<
  string,
  { runs: Record<string, ServerDungeonRun>; updatedAt: number }
>();
interface ScopedChatHistoryEntry {
  msg: ChatMessage;
  partyId?: string;
  guildId?: string;
}
const chatHistory: ScopedChatHistoryEntry[] = [];
let nextPlayerSeq = 1;
let nextDropSeq = 1;
let nextChatSeq = 1;
let nextSocialSeq = 1;
let nextTradeSeq = 1;
let serverMaintenanceMode = false;

function sendToClient(ws: WebSocket, msg: ServerToClientMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function isDungeonMap(mapId: string): boolean {
  return WORLD_MAPS_REGISTRY[mapId]?.biome === 'demon_dungeon';
}

function getClientInstanceKey(conn: ClientConn, mapId: string): string {
  if (!isDungeonMap(mapId)) return 'public';
  if (conn.partyId && parties.has(conn.partyId)) {
    return `party:${conn.partyId}`;
  }
  return `solo:${conn.id}`;
}

function canClientsSeeEachOther(a: ClientConn, b: ClientConn, mapId: string): boolean {
  if (!a.player || !b.player) return false;
  if (a.player.mapId !== mapId || b.player.mapId !== mapId) return false;
  if (!isDungeonMap(mapId)) return true;
  return getClientInstanceKey(a, mapId) === getClientInstanceKey(b, mapId);
}

function broadcastToMap(mapId: string, msg: ServerToClientMessage, exceptId?: string): void {
  const payload = JSON.stringify(msg);
  for (const c of clients.values()) {
    if (c.player && c.player.mapId === mapId && c.id !== exceptId && c.ws.readyState === WebSocket.OPEN) {
      c.ws.send(payload);
    }
  }
}

function broadcastToInstance(
  mapId: string,
  instanceKey: string,
  msg: ServerToClientMessage,
  exceptId?: string,
): void {
  if (!isDungeonMap(mapId) || instanceKey === 'public') {
    broadcastToMap(mapId, msg, exceptId);
    return;
  }
  const payload = JSON.stringify(msg);
  for (const c of clients.values()) {
    if (
      c.player &&
      c.player.mapId === mapId &&
      c.id !== exceptId &&
      c.ws.readyState === WebSocket.OPEN &&
      getClientInstanceKey(c, mapId) === instanceKey
    ) {
      c.ws.send(payload);
    }
  }
}

function getSoloRunOwnerKey(conn: ClientConn): string | null {
  if (conn.accountUid) {
    return `${conn.accountUid}:${conn.slotId ?? 'default'}`;
  }
  return null;
}

function hydrateSoloDungeonRunsForClient(conn: ClientConn, now = Date.now()): void {
  const key = getSoloRunOwnerKey(conn);
  if (!key) return;
  const stored = soloDungeonRunsStore.get(key);
  if (!stored) return;
  if (!conn.soloDungeonRuns) conn.soloDungeonRuns = {};
  for (const [mId, run] of Object.entries(stored.runs)) {
    if (now < run.endsAt) {
      const existing = conn.soloDungeonRuns[mId];
      if (!existing || now >= existing.endsAt || run.endsAt < existing.endsAt) {
        conn.soloDungeonRuns[mId] = { ...run };
      }
    }
  }
}

function saveSoloDungeonRunForClient(
  conn: ClientConn,
  mapId: string,
  run: ServerDungeonRun | null,
  now = Date.now(),
): void {
  if (!conn.soloDungeonRuns) conn.soloDungeonRuns = {};
  if (run) {
    conn.soloDungeonRuns[mapId] = { ...run };
  } else {
    delete conn.soloDungeonRuns[mapId];
  }
  const key = getSoloRunOwnerKey(conn);
  if (!key) return;
  let entry = soloDungeonRunsStore.get(key);
  if (!entry) {
    if (!run) return;
    entry = { runs: {}, updatedAt: now };
    soloDungeonRunsStore.set(key, entry);
  }
  if (run) {
    entry.runs[mapId] = { ...run };
  } else {
    delete entry.runs[mapId];
  }
  entry.updatedAt = now;
  if (Object.keys(entry.runs).length === 0) {
    soloDungeonRunsStore.delete(key);
  }
}

function clearSoloDungeonRunForClient(conn: ClientConn, mapId: string): void {
  saveSoloDungeonRunForClient(conn, mapId, null);
}

function sweepExpiredSoloDungeonRuns(now: number): void {
  for (const [key, entry] of soloDungeonRunsStore.entries()) {
    let remaining = 0;
    for (const [mId, run] of Object.entries(entry.runs)) {
      if (now >= run.endsAt) {
        delete entry.runs[mId];
      } else {
        remaining++;
      }
    }
    if (remaining === 0) {
      soloDungeonRunsStore.delete(key);
    }
  }
}

function toTimerPayload(mapId: string, run: ServerDungeonRun, now = Date.now()): DungeonTimerSyncPayload {
  return {
    mapId,
    startedAt: run.startedAt,
    endsAt: run.endsAt,
    durationSec: run.durationSec,
    remainingSec: Math.max(0, (run.endsAt - now) / 1000),
  };
}

function ensureDungeonTimerForClient(
  conn: ClientConn,
  mapId: string,
  now = Date.now(),
  opts?: { resetSoloOnMapEnter?: boolean },
): { timer?: DungeonTimerSyncPayload; joinedMidRun: boolean } {
  if (!isDungeonMap(mapId)) return { joinedMidRun: false };
  const durationSec = DEMON_DUNGEON_TIME_LIMIT_SEC;
  const party = conn.partyId ? parties.get(conn.partyId) : undefined;
  if (party) {
    let run = party.dungeonRuns[mapId];
    let joinedMidRun = false;
    if (!run || now >= run.endsAt) {
      run = {
        startedAt: now,
        endsAt: now + durationSec * 1000,
        durationSec,
      };
      party.dungeonRuns[mapId] = run;
      const startNotice = `[ปาร์ตี้] ${conn.player?.name ?? 'สมาชิก'} เริ่มลงดันเจี้ยนแล้ว — เวลาปาร์ตี้เริ่มนับ 10 นาที!`;
      for (const m of party.members) {
        if (!m.online) continue;
        const mc = clients.get(m.id);
        if (mc) {
          sendToClient(mc.ws, {
            type: 'social_notice',
            ok: true,
            text: startNotice,
          });
        }
      }
    } else {
      joinedMidRun = now - run.startedAt > 1500;
    }
    return { timer: toTimerPayload(mapId, run, now), joinedMidRun };
  }

  // Solo player run timer: preserve existing active run across WS reconnects unless explicitly entering via switch_map
  hydrateSoloDungeonRunsForClient(conn, now);
  const existing = conn.soloDungeonRuns?.[mapId];
  if (!opts?.resetSoloOnMapEnter && existing && now < existing.endsAt) {
    return { timer: toTimerPayload(mapId, existing, now), joinedMidRun: false };
  }
  const run: ServerDungeonRun = {
    startedAt: now,
    endsAt: now + durationSec * 1000,
    durationSec,
  };
  saveSoloDungeonRunForClient(conn, mapId, run, now);
  return { timer: toTimerPayload(mapId, run, now), joinedMidRun: false };
}

function getActiveDungeonTimerPayload(
  conn: ClientConn,
  mapId: string,
  now = Date.now(),
): DungeonTimerSyncPayload | undefined {
  if (!isDungeonMap(mapId)) return undefined;
  const party = conn.partyId ? parties.get(conn.partyId) : undefined;
  if (party) {
    const run = party.dungeonRuns[mapId];
    if (run && now < run.endsAt) return toTimerPayload(mapId, run, now);
    return undefined;
  }
  hydrateSoloDungeonRunsForClient(conn, now);
  const soloRun = conn.soloDungeonRuns?.[mapId];
  if (soloRun && now < soloRun.endsAt) return toTimerPayload(mapId, soloRun, now);
  return undefined;
}

function cleanupPartyDungeonRunsIfEmpty(
  party: ServerParty | undefined,
  mapId: string,
  now = Date.now(),
): void {
  if (!party || !isDungeonMap(mapId)) return;
  const run = party.dungeonRuns[mapId];
  if (run && now >= run.endsAt) {
    delete party.dungeonRuns[mapId];
    return;
  }
  // Keep active party dungeon run alive while any online OR offline-within-3-min-grace member is still in that dungeon!
  const stillInside = party.members.some((m) => {
    if (m.online) {
      const mc = clients.get(m.id);
      return Boolean(mc?.player && mc.player.mapId === mapId);
    }
    const withinGrace = !m.disconnectKickAt || now < m.disconnectKickAt;
    return withinGrace && m.mapId === mapId;
  });
  if (!stillInside) {
    delete party.dungeonRuns[mapId];
  }
}

function sendPartyDungeonTimerBroadcast(party: ServerParty, mapId: string, exceptId?: string): void {
  const run = party.dungeonRuns[mapId];
  if (!run) return;
  const timer = toTimerPayload(mapId, run);
  for (const m of party.members) {
    if (!m.online || m.id === exceptId) continue;
    const mc = clients.get(m.id);
    if (mc?.player && mc.player.mapId === mapId) {
      sendToClient(mc.ws, { type: 'dungeon_timer_sync', timer, joinedMidRun: false });
    }
  }
}

function shuffleIds(ids: string[]): string[] {
  const arr = [...ids];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function pickFairPartyLootWinner(party: ServerParty, eligibleIds: string[]): string {
  const eligibleSet = new Set(eligibleIds);
  party.lootFairQueue = party.lootFairQueue.filter((id) => eligibleSet.has(id));
  if (party.lootFairQueue.length === 0) {
    party.lootFairQueue = shuffleIds(eligibleIds);
  }
  const winnerId = party.lootFairQueue.shift()!;
  return winnerId;
}

function broadcastToAll(msg: ServerToClientMessage): void {
  const payload = JSON.stringify(msg);
  for (const c of clients.values()) {
    if (c.ws.readyState === WebSocket.OPEN) {
      c.ws.send(payload);
    }
  }
}

function findClientByUidOrId(uidOrConnId: string | undefined): ClientConn | undefined {
  if (!uidOrConnId) return undefined;
  for (const c of clients.values()) {
    if (c.accountUid && c.accountUid === uidOrConnId && c.player) {
      return c;
    }
  }
  const byConn = clients.get(uidOrConnId);
  return byConn?.player ? byConn : undefined;
}

function resolveClientBySocialRef(uid?: string, connId?: string): ClientConn | undefined {
  if (uid) {
    for (const c of clients.values()) {
      if (c.accountUid && c.accountUid === uid && c.player) {
        return c;
      }
    }
  }
  if (connId) {
    const byConn = clients.get(connId);
    if (byConn?.player) return byConn;
  }
  return undefined;
}

function buildOnlinePlayersList(): RemotePlayerSummary[] {
  const list: RemotePlayerSummary[] = [];
  for (const c of clients.values()) {
    if (!c.player) continue;
    const g = c.guildId ? guilds.get(c.guildId) : undefined;
    const memberRole: GuildRole | undefined = g
      ? g.members.find((m) => m.id === c.id)?.role ?? (g.leaderId === c.id ? 'leader' : 'member')
      : c.player.guildRole;
    list.push({
      id: c.id,
      ...(c.accountUid ? { uid: c.accountUid } : {}),
      name: c.player.name,
      level: c.player.level,
      characterClass: c.player.characterClass,
      mapId: c.player.mapId,
      hp: Math.round(c.player.hp),
      maxHp: Math.round(c.player.maxHp),
      ...(c.player.isGm ? { isGm: true } : {}),
      ...(g ? { guildId: g.id, guildName: g.name, guildRole: memberRole } : c.player.guildName ? { guildId: c.player.guildId, guildName: c.player.guildName, guildRole: memberRole } : {}),
      ...(c.partyId ? { partyId: c.partyId } : {}),
      ...(c.pvpMatchId ? { inPvp: true } : {}),
    });
  }
  return list;
}

function buildPartyMemberSnapshot(c: ClientConn): ServerPartyMember {
  return {
    id: c.id,
    ...(c.accountUid ? { uid: c.accountUid } : {}),
    ...(c.slotId ? { slotId: c.slotId } : {}),
    name: c.player?.name ?? 'ผู้เล่น',
    level: c.player?.level ?? 1,
    characterClass: c.player?.characterClass,
    hp: Math.round(c.player?.hp ?? 100),
    maxHp: Math.round(c.player?.maxHp ?? 100),
    mapId: c.player?.mapId ?? ACTIVE_MAP_ID,
    online: true,
  };
}

function refreshPartyMemberIds(party: ServerParty): void {
  party.memberIds = party.members.map((m) => m.id);
}

function syncPartyToMembers(partyId: string): void {
  const party = parties.get(partyId);
  if (!party) return;
  for (const m of party.members) {
    if (!m.online) continue;
    const mc = clients.get(m.id);
    if (mc && mc.player) {
      m.name = mc.player.name;
      m.level = mc.player.level;
      m.characterClass = mc.player.characterClass;
      m.hp = Math.round(mc.player.hp);
      m.maxHp = Math.round(mc.player.maxHp);
      m.mapId = mc.player.mapId;
      if (mc.accountUid) m.uid = mc.accountUid;
      if (mc.slotId) m.slotId = mc.slotId;
    }
  }
  refreshPartyMemberIds(party);
  const members: PartyMemberInfo[] = party.members.map((m) => ({
    id: m.id,
    ...(m.uid ? { uid: m.uid } : {}),
    ...(m.slotId ? { slotId: m.slotId } : {}),
    name: m.name,
    level: m.level,
    characterClass: m.characterClass,
    hp: m.hp,
    maxHp: m.maxHp,
    mapId: m.mapId,
    isLeader: m.id === party.leaderId,
    online: m.online,
    ...(m.offlineSince ? { offlineSince: m.offlineSince } : {}),
    ...(m.disconnectKickAt ? { disconnectKickAt: m.disconnectKickAt } : {}),
  }));
  const payload: PartyState = {
    id: party.id,
    leaderId: party.leaderId,
    members,
  };
  for (const m of party.members) {
    if (!m.online) continue;
    const mc = clients.get(m.id);
    if (mc) {
      if (mc.player) mc.player.partyId = party.id;
      sendToClient(mc.ws, { type: 'party_sync', party: payload });
    }
  }
}

function notifyPartyMembers(party: ServerParty, text: string, ok = true): void {
  for (const m of party.members) {
    if (!m.online) continue;
    const mc = clients.get(m.id);
    if (mc) {
      sendToClient(mc.ws, { type: 'social_notice', ok, text });
    }
  }
}

function markPlayerOfflineInParty(conn: ClientConn): void {
  const partyId = conn.partyId;
  if (!partyId) return;
  const party = parties.get(partyId);
  conn.partyId = undefined;
  if (conn.player) conn.player.partyId = undefined;
  if (!party) return;

  const member = party.members.find((m) => m.id === conn.id);
  if (!member) return;
  const now = Date.now();
  if (conn.player) {
    member.name = conn.player.name;
    member.level = conn.player.level;
    member.characterClass = conn.player.characterClass;
    member.hp = Math.round(conn.player.hp);
    member.maxHp = Math.round(conn.player.maxHp);
    member.mapId = conn.player.mapId;
  }
  member.online = false;
  member.offlineSince = now;
  member.disconnectKickAt = now + PARTY_DISCONNECT_GRACE_MS;

  if (conn.player && isDungeonMap(conn.player.mapId)) {
    cleanupPartyDungeonRunsIfEmpty(party, conn.player.mapId);
  }
  syncPartyToMembers(party.id);
  notifyPartyMembers(
    party,
    `${member.name} ออฟไลน์ — คงตำแหน่งในปาร์ตี้ไว้ 3 นาที หากไม่เชื่อมต่อกลับจะถูกเตะอัตโนมัติ`,
    false,
  );
  emitSystemChat(
    `[ปาร์ตี้] ${member.name} ออกจากเกม — คงค้างในปาร์ตี้ไว้ 3 นาที (หากไม่เชื่อมต่อกลับจะถูกเตะอัตโนมัติ)`,
  );
}

function tryReattachPlayerToParty(conn: ClientConn): boolean {
  if (!conn.player) return false;
  for (const party of parties.values()) {
    const matched = party.members.find((m) => {
      if (conn.accountUid && m.uid === conn.accountUid) {
        return !conn.slotId || !m.slotId || m.slotId === conn.slotId;
      }
      return !m.online && m.name === conn.player?.name;
    });
    if (!matched) continue;
    const now = Date.now();
    if (!matched.online && matched.disconnectKickAt && now >= matched.disconnectKickAt) {
      continue;
    }
    const oldId = matched.id;
    matched.id = conn.id;
    matched.uid = conn.accountUid ?? matched.uid;
    matched.slotId = conn.slotId ?? matched.slotId;
    matched.name = conn.player.name;
    matched.level = conn.player.level;
    matched.characterClass = conn.player.characterClass;
    matched.hp = Math.round(conn.player.hp);
    matched.maxHp = Math.round(conn.player.maxHp);
    matched.mapId = conn.player.mapId;
    matched.online = true;
    matched.offlineSince = undefined;
    matched.disconnectKickAt = undefined;
    if (party.leaderId === oldId) {
      party.leaderId = conn.id;
    }
    party.lootFairQueue = party.lootFairQueue.map((id) => (id === oldId ? conn.id : id));
    conn.partyId = party.id;
    conn.player.partyId = party.id;
    refreshPartyMemberIds(party);
    syncPartyToMembers(party.id);
    notifyPartyMembers(party, `${conn.player.name} เชื่อมต่อกลับเข้าสู่ปาร์ตี้แล้ว!`, true);
    emitSystemChat(`[ปาร์ตี้] ${conn.player.name} เชื่อมต่อกลับเข้าสู่ปาร์ตี้แล้ว!`);
    return true;
  }
  return false;
}

function removePartyMemberById(
  partyId: string,
  targetId: string,
  reason: 'leave' | 'kick' | 'timeout',
): void {
  const party = parties.get(partyId);
  if (!party) return;
  const now = Date.now();
  const targetMember = party.members.find((m) => m.id === targetId);
  const leavingName = targetMember?.name ?? 'ผู้เล่น';
  const targetConn = clients.get(targetId);
  const prevMapId = targetConn?.player?.mapId ?? targetMember?.mapId;
  if (targetConn) {
    if (prevMapId && isDungeonMap(prevMapId)) {
      const activeRun = party.dungeonRuns[prevMapId];
      if (activeRun && now < activeRun.endsAt) {
        saveSoloDungeonRunForClient(targetConn, prevMapId, activeRun, now);
      }
    }
    targetConn.partyId = undefined;
    if (targetConn.player) targetConn.player.partyId = undefined;
    sendToClient(targetConn.ws, { type: 'party_sync', party: null });
    if (prevMapId && isDungeonMap(prevMapId)) {
      broadcastToInstance(prevMapId, `party:${partyId}`, { type: 'player_left', playerId: targetId }, targetId);
      sendWorldInit(targetConn, prevMapId);
    }
  }

  party.members = party.members.filter((m) => m.id !== targetId);
  party.lootFairQueue = party.lootFairQueue.filter((id) => id !== targetId);
  refreshPartyMemberIds(party);
  if (prevMapId && isDungeonMap(prevMapId)) {
    cleanupPartyDungeonRunsIfEmpty(party, prevMapId, now);
  }

  const onlineRemaining = party.members.filter((m) => m.online && clients.has(m.id));
  if (party.members.length <= 1) {
    for (const rem of party.members) {
      const rc = clients.get(rem.id);
      if (rc) {
        const remMapId = rc.player?.mapId ?? rem.mapId;
        if (remMapId && isDungeonMap(remMapId)) {
          const activeRun = party.dungeonRuns[remMapId];
          if (activeRun && now < activeRun.endsAt) {
            saveSoloDungeonRunForClient(rc, remMapId, activeRun, now);
          }
        }
        rc.partyId = undefined;
        if (rc.player) rc.player.partyId = undefined;
        sendToClient(rc.ws, { type: 'party_sync', party: null });
        if (rc.player && isDungeonMap(rc.player.mapId)) {
          sendWorldInit(rc, rc.player.mapId);
        }
      }
    }
    parties.delete(partyId);
    emitSystemChat(
      reason === 'timeout'
        ? `[ปาร์ตี้] ${leavingName} ไม่เชื่อมต่อกลับภายใน 3 นาที ถูกเตะออก และปาร์ตี้ถูกยุบลงแล้ว`
        : reason === 'kick'
          ? `[ปาร์ตี้] ${leavingName} ถูกเชิญออกจากปาร์ตี้ และปาร์ตี้ถูกยุบลงแล้ว`
          : `[ปาร์ตี้] ${leavingName} ออกจากปาร์ตี้ ปาร์ตี้จึงถูกยุบลงแล้ว`,
    );
    return;
  }

  if (party.leaderId === targetId) {
    const nextLeader = onlineRemaining[0] ?? party.members[0];
    party.leaderId = nextLeader.id;
    emitSystemChat(
      reason === 'timeout'
        ? `[ปาร์ตี้] ${leavingName} ออฟไลน์เกิน 3 นาที ถูกเตะออก · ${nextLeader.name} ขึ้นเป็นหัวหน้าปาร์ตี้แทน`
        : `[ปาร์ตี้] ${leavingName} ออกจากปาร์ตี้ · ${nextLeader.name} ขึ้นเป็นหัวหน้าปาร์ตี้แทน`,
    );
  } else if (reason === 'timeout') {
    emitSystemChat(`[ปาร์ตี้] ${leavingName} ไม่ได้เชื่อมต่อกลับภายใน 3 นาที จึงถูกเตะออกจากปาร์ตี้อัตโนมัติ`);
  } else if (reason === 'kick') {
    emitSystemChat(`[ปาร์ตี้] ${leavingName} ถูกนำออกจากปาร์ตี้แล้ว`);
  } else {
    emitSystemChat(`[ปาร์ตี้] ${leavingName} ออกจากปาร์ตี้แล้ว`);
  }
  syncPartyToMembers(partyId);
}

function removePlayerFromParty(conn: ClientConn, reason: 'leave' | 'kick' | 'disconnect'): void {
  if (!conn.partyId) return;
  if (reason === 'disconnect') {
    markPlayerOfflineInParty(conn);
    return;
  }
  removePartyMemberById(conn.partyId, conn.id, reason);
}

function sweepExpiredOfflinePartyMembers(now: number): void {
  for (const party of Array.from(parties.values())) {
    const expired = party.members.filter(
      (m) => !m.online && m.disconnectKickAt && now >= m.disconnectKickAt,
    );
    for (const m of expired) {
      if (!parties.has(party.id)) break;
      removePartyMemberById(party.id, m.id, 'timeout');
    }
  }
}

function findGuildByNormalizedName(name: string): GuildState | undefined {
  const norm = normalizeGuildName(name);
  if (!norm) return undefined;
  for (const g of guilds.values()) {
    if (normalizeGuildName(g.name) === norm) {
      return g;
    }
  }
  return undefined;
}

function isGuildNameInUseOnServer(name: string): boolean {
  const norm = normalizeGuildName(name);
  if (!norm) return false;
  if (findGuildByNormalizedName(norm)) return true;
  for (const c of clients.values()) {
    if (c.player?.guildName && normalizeGuildName(c.player.guildName) === norm) {
      return true;
    }
  }
  return false;
}

function syncGuildToMembers(guildId: string): void {
  const guild = guilds.get(guildId);
  if (!guild) return;
  guild.level = clampGuildLevel(guild.level);
  guild.points = Math.max(0, Math.floor(guild.points ?? 0));
  guild.totalPoints = Math.max(guild.points, Math.floor(guild.totalPoints ?? guild.points));
  if (Array.isArray(guild.pendingInviteUids)) {
    guild.pendingInviteUids = Array.from(
      new Set(guild.pendingInviteUids.filter((u) => typeof u === 'string' && /^[-a-zA-Z0-9_]{1,128}$/.test(u))),
    ).slice(0, MAX_GUILD_MEMBERS);
  }
  for (const member of guild.members) {
    let mc = clients.get(member.id);
    if (!mc || !mc.player) {
      mc = undefined;
      for (const candidate of clients.values()) {
        if (!candidate.player) continue;
        const uidMatch =
          Boolean(member.uid && candidate.accountUid === member.uid) &&
          (!member.slotId || !candidate.slotId || candidate.slotId === member.slotId);
        const nameMatch = candidate.player.name === member.name;
        if (uidMatch || nameMatch) {
          mc = candidate;
          member.id = candidate.id;
          break;
        }
      }
    }
    if (mc && mc.player) {
      member.online = true;
      member.level = mc.player.level;
      member.name = mc.player.name;
      member.characterClass = mc.player.characterClass;
      if (mc.accountUid) member.uid = mc.accountUid;
      if (mc.slotId) member.slotId = mc.slotId;
      mc.guildId = guild.id;
      mc.player.guildId = guild.id;
      mc.player.guildName = guild.name;
      mc.player.guildRole = member.role;
      if (member.role === 'leader' || (guild.leaderUid && member.uid === guild.leaderUid)) {
        guild.leaderId = mc.id;
        guild.leaderName = member.name;
        if (mc.accountUid && !guild.leaderUid) guild.leaderUid = mc.accountUid;
      }
    } else {
      member.online = false;
    }
  }
  for (const member of guild.members) {
    const mc = clients.get(member.id);
    if (mc) {
      sendToClient(mc.ws, { type: 'guild_sync', guild });
    }
  }
}

function sendPvpSync(
  match: ServerPvpMatch,
  opts?: { damageTakenForId?: string; damageTaken?: number; isCrit?: boolean; attackerId?: string },
): void {
  const ca = clients.get(match.playerA);
  const cb = clients.get(match.playerB);
  const now = Date.now();
  const prepRemainingSec = Math.max(0, Math.ceil((match.combatStartsAt - now) / 1000));
  const remainingSec =
    prepRemainingSec > 0
      ? 180
      : Math.max(0, Math.ceil((match.expiresAt - now) / 1000));
  if (ca && cb?.player) {
    sendToClient(ca.ws, {
      type: 'pvp_sync',
      pvp: {
        active: true,
        matchId: match.id,
        opponentId: cb.id,
        ...(cb.accountUid ? { opponentUid: cb.accountUid } : {}),
        opponentName: cb.player.name,
        opponentLevel: cb.player.level,
        opponentClass: cb.player.characterClass,
        opponentHp: Math.max(0, Math.round(match.hpB)),
        opponentMaxHp: Math.max(1, Math.round(match.maxHpB)),
        remainingSec,
        prepRemainingSec,
        startedAt: match.startedAt,
        arenaCenter: match.arenaCenter,
        arenaRadius: match.arenaRadius,
      },
      ...(opts?.damageTakenForId === ca.id
        ? { damageTaken: opts.damageTaken, isCrit: opts.isCrit, attackerId: opts.attackerId }
        : {}),
    });
  }
  if (cb && ca?.player) {
    sendToClient(cb.ws, {
      type: 'pvp_sync',
      pvp: {
        active: true,
        matchId: match.id,
        opponentId: ca.id,
        ...(ca.accountUid ? { opponentUid: ca.accountUid } : {}),
        opponentName: ca.player.name,
        opponentLevel: ca.player.level,
        opponentClass: ca.player.characterClass,
        opponentHp: Math.max(0, Math.round(match.hpA)),
        opponentMaxHp: Math.max(1, Math.round(match.maxHpA)),
        remainingSec,
        prepRemainingSec,
        startedAt: match.startedAt,
        arenaCenter: match.arenaCenter,
        arenaRadius: match.arenaRadius,
      },
      ...(opts?.damageTakenForId === cb.id
        ? { damageTaken: opts.damageTaken, isCrit: opts.isCrit, attackerId: opts.attackerId }
        : {}),
    });
  }
}

function endPvpMatch(
  matchId: string,
  winnerId: string | null,
  reason: 'ko' | 'timeout' | 'forfeit' | 'disconnect',
): void {
  const match = pvpMatches.get(matchId);
  if (!match) return;
  pvpMatches.delete(matchId);
  const ca = clients.get(match.playerA);
  const cb = clients.get(match.playerB);
  if (ca) {
    ca.pvpMatchId = undefined;
    if (ca.player) ca.player.inPvp = false;
  }
  if (cb) {
    cb.pvpMatchId = undefined;
    if (cb.player) cb.player.inPvp = false;
  }
  const nameA = ca?.player?.name ?? 'ผู้ท้าชิง';
  const nameB = cb?.player?.name ?? 'คู่ต่อสู้';
  const winnerConn = winnerId ? clients.get(winnerId) : undefined;
  const winnerName = winnerConn?.player?.name ?? null;
  const summaryText = winnerName
    ? reason === 'timeout'
      ? `[PVP] หมดเวลาดวล 3 นาที! ${winnerName} ชนะ ${nameA} vs ${nameB} ด้วยสัดส่วน HP คงเหลือมากกว่า!`
      : reason === 'forfeit' || reason === 'disconnect'
        ? `[PVP] ${winnerName} ชนะการประลอง (${nameA} vs ${nameB}) เนื่องจากคู่ต่อสู้ยอมแพ้/ออกจากเกม`
        : `[PVP] ${winnerName} เอาชนะในการประลอง PVP (${nameA} vs ${nameB}) อย่างสมศักดิ์ศรี!`
    : `[PVP] การประลองระหว่าง ${nameA} และ ${nameB} จบลงด้วยผลเสมอ!`;

  if (ca) {
    sendToClient(ca.ws, { type: 'pvp_end', matchId, winnerId, winnerName, reason, summaryText });
  }
  if (cb) {
    sendToClient(cb.ws, { type: 'pvp_end', matchId, winnerId, winnerName, reason, summaryText });
  }
  emitSystemChat(summaryText, ca?.player?.mapId ?? cb?.player?.mapId);
}

function isSameAccountSlot(ca: ClientConn, cb: ClientConn): boolean {
  if (!ca.accountUid || !cb.accountUid || ca.accountUid !== cb.accountUid) {
    return false;
  }
  return !ca.slotId || !cb.slotId || ca.slotId === cb.slotId;
}

function checkTradeEligibility(
  ca: ClientConn | undefined,
  cb: ClientConn | undefined,
): { ok: true; ca: ClientConn; cb: ClientConn; reason?: never } | { ok: false; reason: string } {
  if (!ca || !ca.player || !cb || !cb.player) {
    return { ok: false, reason: 'ไม่พบผู้เล่นเป้าหมายออนไลน์' };
  }
  if (ca.id === cb.id) {
    return { ok: false, reason: 'ไม่สามารถแลกเปลี่ยนกับตัวเองได้' };
  }
  if (isSameAccountSlot(ca, cb)) {
    return { ok: false, reason: 'ไม่สามารถแลกเปลี่ยนระหว่างตัวละครสล็อตเดียวกันได้' };
  }
  if (ca.player.isDead || cb.player.isDead) {
    return { ok: false, reason: 'ไม่สามารถแลกเปลี่ยนในขณะที่ผู้เล่นเสียชีวิตได้' };
  }
  if (ca.pvpMatchId || cb.pvpMatchId) {
    return { ok: false, reason: 'ไม่สามารถแลกเปลี่ยนระหว่างการประลอง PVP ได้' };
  }
  if (ca.tradeId) {
    return { ok: false, reason: 'คุณกำลังแลกเปลี่ยนกับผู้เล่นอื่นอยู่แล้ว' };
  }
  if (cb.tradeId) {
    return { ok: false, reason: `${cb.player.name} กำลังแลกเปลี่ยนกับผู้เล่นอื่นอยู่` };
  }
  if (ca.player.mapId !== cb.player.mapId) {
    return { ok: false, reason: 'ผู้เล่นทั้งสองฝ่ายต้องอยู่ในแผนที่เดียวกันเพื่อแลกเปลี่ยน' };
  }
  if (!ca.inventory || !cb.inventory) {
    return { ok: false, reason: 'ข้อมูลกระเป๋าของผู้เล่นยังไม่พร้อม กรุณารอสักครู่' };
  }
  return { ok: true, ca, cb };
}

function buildTradeViewForSide(session: ServerTradeSession, side: 'A' | 'B'): TradeSessionView | null {
  const ca = clients.get(session.partyA);
  const cb = clients.get(session.partyB);
  if (!ca?.player || !cb?.player) return null;
  const selfConn = side === 'A' ? ca : cb;
  const partnerConn = side === 'A' ? cb : ca;
  const selfOffer = side === 'A' ? session.offerA : session.offerB;
  const partnerOffer = side === 'A' ? session.offerB : session.offerA;
  const selfConfirmed = side === 'A' ? session.confirmedA : session.confirmedB;
  const partnerConfirmed = side === 'A' ? session.confirmedB : session.confirmedA;
  return {
    tradeSessionId: session.id,
    version: session.version,
    status: 'open',
    self: {
      id: selfConn.id,
      ...(selfConn.accountUid ? { uid: selfConn.accountUid } : {}),
      name: selfConn.player!.name,
      level: selfConn.player!.level,
      characterClass: selfConn.player!.characterClass,
      confirmed: selfConfirmed,
      offer: selfOffer,
    },
    partner: {
      id: partnerConn.id,
      ...(partnerConn.accountUid ? { uid: partnerConn.accountUid } : {}),
      name: partnerConn.player!.name,
      level: partnerConn.player!.level,
      characterClass: partnerConn.player!.characterClass,
      confirmed: partnerConfirmed,
      offer: partnerOffer,
    },
  };
}

function syncTradeSession(session: ServerTradeSession): void {
  const ca = clients.get(session.partyA);
  const cb = clients.get(session.partyB);
  const viewA = buildTradeViewForSide(session, 'A');
  const viewB = buildTradeViewForSide(session, 'B');
  if (ca && viewA) sendToClient(ca.ws, { type: 'trade_state', trade: viewA });
  if (cb && viewB) sendToClient(cb.ws, { type: 'trade_state', trade: viewB });
}

function sendSocialCancelNotice(
  inv: PendingInvite,
  reason: 'declined' | 'cancelled' | 'expired' | 'offline',
  message?: string,
): void {
  const requestId = inv.requestId ?? inv.id;
  const sender = resolveClientBySocialRef(inv.fromUid, inv.fromId);
  const target = resolveClientBySocialRef(inv.targetUid, undefined);
  const payload: ServerToClientMessage = {
    type: 'social:cancel',
    requestId,
    kind: inv.kind,
    reason,
    ...(message ? { message } : {}),
  };
  if (sender) sendToClient(sender.ws, payload);
  if (target) sendToClient(target.ws, payload);
}

function purgePendingTradeInvitesForClient(connId: string): void {
  for (const [invId, inv] of pendingInvites.entries()) {
    if (inv.kind === 'trade' && inv.fromId === connId) {
      pendingInvites.delete(invId);
      sendSocialCancelNotice(inv, 'cancelled');
    }
  }
}

function purgeSocialInvitesForClient(conn: ClientConn): void {
  for (const [invId, inv] of pendingInvites.entries()) {
    const isFrom =
      inv.fromId === conn.id || (Boolean(conn.accountUid) && inv.fromUid === conn.accountUid);
    const isTarget = Boolean(conn.accountUid) && inv.targetUid === conn.accountUid;
    if (isFrom || isTarget) {
      pendingInvites.delete(invId);
      sendSocialCancelNotice(
        inv,
        'offline',
        `${conn.player?.name ?? 'ผู้เล่น'} ออฟไลน์ คำขอ${inv.kind === 'trade' ? 'แลกเปลี่ยน' : inv.kind === 'pvp' ? 'ท้าดวล PVP' : inv.kind === 'guild' ? 'เข้ากิลด์' : 'เข้าปาร์ตี้'}ถูกยกเลิกแล้ว`,
      );
    }
  }
}

function sweepExpiredSocialRequests(now: number): void {
  for (const [invId, inv] of pendingInvites.entries()) {
    const expiresAt = inv.expiresAt ?? inv.createdAt + SOCIAL_REQUEST_TIMEOUT_MS;
    if (now >= expiresAt) {
      pendingInvites.delete(invId);
      sendSocialCancelNotice(inv, 'expired', 'คำขอหมดเวลา 30 วินาทีแล้ว');
    }
  }
}

function handleSocialRequest(
  conn: ClientConn,
  kind: SocialRequestKind,
  targetUidOrId: string,
  targetIdFallback?: string,
): void {
  if (!conn.player) return;
  const now = Date.now();
  sweepExpiredSocialRequests(now);
  const target =
    resolveClientBySocialRef(targetUidOrId, targetIdFallback ?? targetUidOrId) ??
    findClientByUidOrId(targetIdFallback ?? targetUidOrId);

  if (kind === 'trade') {
    const eligible = checkTradeEligibility(conn, target);
    if (!eligible.ok) {
      sendToClient(conn.ws, { type: 'social_notice', ok: false, text: eligible.reason });
      return;
    }
    const targetUid = eligible.cb.accountUid;
    for (const existingInv of pendingInvites.values()) {
      const sameSender =
        existingInv.fromId === conn.id || (Boolean(conn.accountUid) && existingInv.fromUid === conn.accountUid);
      if (existingInv.kind === 'trade' && sameSender) {
        if (now < (existingInv.expiresAt ?? existingInv.createdAt + SOCIAL_REQUEST_TIMEOUT_MS)) {
          sendToClient(conn.ws, {
            type: 'social_notice',
            ok: false,
            text: 'คุณได้ส่งคำขอแลกเปลี่ยนไปแล้ว กรุณารอการตอบรับ',
          });
          return;
        }
        pendingInvites.delete(existingInv.id);
      }
    }
    const reqId = `tinv_${now}_${nextSocialSeq++}`;
    const invite: PendingInvite = {
      id: reqId,
      requestId: reqId,
      kind: 'trade',
      fromId: conn.id,
      ...(conn.accountUid ? { fromUid: conn.accountUid } : {}),
      ...(targetUid ? { targetUid } : {}),
      fromName: conn.player.name,
      fromLevel: conn.player.level,
      createdAt: now,
      expiresAt: now + SOCIAL_REQUEST_TIMEOUT_MS,
    };
    pendingInvites.set(reqId, invite);
    sendToClient(eligible.cb.ws, { type: 'social:request', invite });
    sendToClient(conn.ws, {
      type: 'social_notice',
      ok: true,
      text: `ส่งคำขอแลกเปลี่ยนไอเทมไปยัง ${eligible.cb.player!.name} แล้ว`,
    });
    return;
  }

  if (kind === 'party') {
    if (!target || !target.player || target.id === conn.id || isSameAccountSlot(conn, target)) {
      sendToClient(conn.ws, { type: 'social_notice', ok: false, text: 'ไม่พบผู้เล่นเป้าหมายออนไลน์' });
      return;
    }
    if (target.partyId && parties.has(target.partyId)) {
      sendToClient(conn.ws, { type: 'social_notice', ok: false, text: `${target.player.name} อยู่ในปาร์ตี้อื่นแล้ว` });
      return;
    }
    const senderParty = conn.partyId ? parties.get(conn.partyId) : undefined;
    if (senderParty && senderParty.members.length >= PARTY_MAX_MEMBERS) {
      sendToClient(conn.ws, { type: 'social_notice', ok: false, text: `ปาร์ตี้เต็มแล้ว (สูงสุด ${PARTY_MAX_MEMBERS} คน)` });
      return;
    }
    const reqId = `pinv_${now}_${nextSocialSeq++}`;
    const invite: PendingInvite = {
      id: reqId,
      requestId: reqId,
      kind: 'party',
      fromId: conn.id,
      ...(conn.accountUid ? { fromUid: conn.accountUid } : {}),
      ...(target.accountUid ? { targetUid: target.accountUid } : {}),
      fromName: conn.player.name,
      fromLevel: conn.player.level,
      createdAt: now,
      expiresAt: now + SOCIAL_REQUEST_TIMEOUT_MS,
    };
    pendingInvites.set(reqId, invite);
    sendToClient(target.ws, { type: 'social:request', invite });
    sendToClient(conn.ws, { type: 'social_notice', ok: true, text: `ส่งคำเชิญปาร์ตี้ไปยัง ${target.player.name} แล้ว` });
    return;
  }

  if (kind === 'pvp') {
    if (conn.pvpMatchId) {
      sendToClient(conn.ws, { type: 'social_notice', ok: false, text: 'คุณกำลังอยู่ในการประลอง PVP อยู่แล้ว' });
      return;
    }
    if (!target || !target.player || target.id === conn.id || isSameAccountSlot(conn, target)) {
      sendToClient(conn.ws, { type: 'social_notice', ok: false, text: 'ไม่พบคู่ต่อสู้เป้าหมายออนไลน์' });
      return;
    }
    if (target.pvpMatchId) {
      sendToClient(conn.ws, { type: 'social_notice', ok: false, text: `${target.player.name} กำลังอยู่ในการต่อสู้ PVP อื่น` });
      return;
    }
    if (target.player.mapId !== conn.player.mapId) {
      sendToClient(conn.ws, { type: 'social_notice', ok: false, text: 'ผู้เล่นเป้าหมายต้องอยู่ในแผนที่เดียวกันเพื่อท้า PVP' });
      return;
    }
    const reqId = `pvp_${now}_${nextSocialSeq++}`;
    const invite: PendingInvite = {
      id: reqId,
      requestId: reqId,
      kind: 'pvp',
      fromId: conn.id,
      ...(conn.accountUid ? { fromUid: conn.accountUid } : {}),
      ...(target.accountUid ? { targetUid: target.accountUid } : {}),
      fromName: conn.player.name,
      fromLevel: conn.player.level,
      createdAt: now,
      expiresAt: now + SOCIAL_REQUEST_TIMEOUT_MS,
    };
    pendingInvites.set(reqId, invite);
    sendToClient(target.ws, { type: 'social:request', invite });
    sendToClient(conn.ws, { type: 'social_notice', ok: true, text: `ส่งคำท้าประลอง PVP ไปยัง ${target.player.name} แล้ว!` });
    return;
  }

  if (kind === 'guild') {
    const guild = conn.guildId ? guilds.get(conn.guildId) : undefined;
    const actor = guild?.members.find((m) => m.id === conn.id);
    const canInvite = Boolean(
      guild && (guild.leaderId === conn.id || actor?.role === 'leader' || actor?.role === 'vice_leader'),
    );
    if (!guild || !canInvite) {
      sendToClient(conn.ws, {
        type: 'social_notice',
        ok: false,
        text: 'เฉพาะหัวหน้ากิลหรือรองหัวหน้ากิลเท่านั้นที่เชิญสมาชิกเข้ากิลได้',
      });
      return;
    }
    if (guild.members.length >= MAX_GUILD_MEMBERS) {
      sendToClient(conn.ws, {
        type: 'social_notice',
        ok: false,
        text: `กิลด์มีสมาชิกครบ ${MAX_GUILD_MEMBERS} คนแล้ว ไม่สามารถรับสมาชิกเพิ่มได้`,
      });
      return;
    }
    if (!target || !target.player || target.id === conn.id || isSameAccountSlot(conn, target)) {
      sendToClient(conn.ws, { type: 'social_notice', ok: false, text: 'ไม่พบผู้เล่นเป้าหมายออนไลน์' });
      return;
    }
    if ((target.guildId && guilds.has(target.guildId)) || Boolean(target.player.guildName)) {
      sendToClient(conn.ws, { type: 'social_notice', ok: false, text: `${target.player.name} มีกิลด์สังกัดอยู่แล้ว` });
      return;
    }
    if (target.accountUid) {
      const prevPending = guild.pendingInviteUids ?? [];
      if (!prevPending.includes(target.accountUid)) {
        guild.pendingInviteUids = [...prevPending, target.accountUid].slice(-MAX_GUILD_MEMBERS);
        syncGuildToMembers(guild.id);
      }
    }
    const reqId = `ginv_${now}_${nextSocialSeq++}`;
    const invite: PendingInvite = {
      id: reqId,
      requestId: reqId,
      kind: 'guild',
      fromId: conn.id,
      ...(conn.accountUid ? { fromUid: conn.accountUid } : {}),
      ...(target.accountUid ? { targetUid: target.accountUid } : {}),
      fromName: conn.player.name,
      fromLevel: conn.player.level,
      guildId: guild.id,
      guildName: guild.name,
      createdAt: now,
      expiresAt: now + SOCIAL_REQUEST_TIMEOUT_MS,
    };
    pendingInvites.set(reqId, invite);
    sendToClient(target.ws, { type: 'social:request', invite });
    sendToClient(conn.ws, { type: 'social_notice', ok: true, text: `ส่งคำเชิญเข้ากิล "${guild.name}" ไปยัง ${target.player.name} แล้ว` });
  }
}

function handleSocialRespond(
  conn: ClientConn,
  requestId: string,
  accept: boolean,
  fallbackFromId?: string,
  fallbackGuildId?: string,
): void {
  if (!conn.player) return;
  const inv = pendingInvites.get(requestId);
  if (!inv) {
    sendToClient(conn.ws, { type: 'social_notice', ok: false, text: 'คำขอนี้หมดเวลาหรือถูกยกเลิกไปแล้ว' });
    return;
  }
  if (inv.targetUid && conn.accountUid && inv.targetUid !== conn.accountUid) {
    return;
  }
  const now = Date.now();
  if (now >= (inv.expiresAt ?? inv.createdAt + SOCIAL_REQUEST_TIMEOUT_MS)) {
    pendingInvites.delete(requestId);
    sendSocialCancelNotice(inv, 'expired', 'คำขอหมดเวลา 30 วินาทีแล้ว');
    sendToClient(conn.ws, { type: 'social_notice', ok: false, text: 'คำขอหมดเวลา 30 วินาทีแล้ว' });
    return;
  }
  pendingInvites.delete(requestId);
  const requester = resolveClientBySocialRef(inv.fromUid, fallbackFromId ?? inv.fromId);

  if (inv.kind === 'trade') {
    if (!accept) {
      sendSocialCancelNotice(inv, 'declined', `${conn.player.name} ปฏิเสธคำขอแลกเปลี่ยน`);
      if (requester) {
        sendToClient(requester.ws, { type: 'social_notice', ok: false, text: `${conn.player.name} ปฏิเสธคำขอแลกเปลี่ยน` });
      }
      return;
    }
    const eligible = checkTradeEligibility(requester, conn);
    if (!eligible.ok) {
      sendToClient(conn.ws, { type: 'social_notice', ok: false, text: eligible.reason });
      if (requester) {
        sendToClient(requester.ws, { type: 'social_notice', ok: false, text: eligible.reason });
      }
      return;
    }
    const sessionId = `tsess_${now}_${nextTradeSeq++}`;
    const session: ServerTradeSession = {
      id: sessionId,
      partyA: eligible.ca.id,
      partyB: eligible.cb.id,
      offerA: createEmptyTradeOfferPayload(),
      offerB: createEmptyTradeOfferPayload(),
      confirmedA: false,
      confirmedB: false,
      version: 1,
      executing: false,
      createdAt: now,
    };
    activeTrades.set(sessionId, session);
    eligible.ca.tradeId = sessionId;
    eligible.cb.tradeId = sessionId;
    if (requester) {
      sendToClient(requester.ws, {
        type: 'social:respond',
        requestId,
        kind: 'trade',
        accept: true,
        responderId: conn.id,
        responderUid: conn.accountUid,
      });
    }
    syncTradeSession(session);
    return;
  }

  if (inv.kind === 'party') {
    if (!accept) {
      sendSocialCancelNotice(inv, 'declined', `${conn.player.name} ปฏิเสธคำเชิญเข้าปาร์ตี้`);
      if (requester) {
        sendToClient(requester.ws, { type: 'social_notice', ok: false, text: `${conn.player.name} ปฏิเสธคำเชิญเข้าปาร์ตี้` });
      }
      return;
    }
    if (!requester || !requester.player) {
      sendToClient(conn.ws, { type: 'social_notice', ok: false, text: 'หัวหน้าปาร์ตี้ออฟไลน์แล้ว' });
      return;
    }
    if (conn.partyId) removePlayerFromParty(conn, 'leave');
    let party = requester.partyId ? parties.get(requester.partyId) : undefined;
    if (party && party.members.length >= PARTY_MAX_MEMBERS && !party.members.some((m) => m.id === conn.id)) {
      sendToClient(conn.ws, { type: 'social_notice', ok: false, text: `ปาร์ตี้เต็มแล้ว (สูงสุด ${PARTY_MAX_MEMBERS} คน)` });
      sendToClient(requester.ws, { type: 'social_notice', ok: false, text: `${conn.player.name} ไม่สามารถเข้าร่วมได้ เพราะปาร์ตี้เต็ม ${PARTY_MAX_MEMBERS} คนแล้ว` });
      return;
    }
    if (!party) {
      const partyId = `party_${now}_${nextSocialSeq++}`;
      hydrateSoloDungeonRunsForClient(requester, now);
      hydrateSoloDungeonRunsForClient(conn, now);
      const carriedRuns: Record<string, ServerDungeonRun> = {};
      const mergeActiveRun = (runs?: Record<string, ServerDungeonRun>) => {
        if (!runs) return;
        for (const [mId, run] of Object.entries(runs)) {
          if (now >= run.endsAt) continue;
          const cur = carriedRuns[mId];
          if (!cur || run.endsAt < cur.endsAt) {
            carriedRuns[mId] = { ...run };
          }
        }
      };
      mergeActiveRun(requester.soloDungeonRuns);
      mergeActiveRun(conn.soloDungeonRuns);
      party = {
        id: partyId,
        leaderId: requester.id,
        members: [buildPartyMemberSnapshot(requester)],
        memberIds: [requester.id],
        lootFairQueue: [],
        dungeonRuns: carriedRuns,
      };
      parties.set(partyId, party);
      requester.partyId = partyId;
      if (requester.player) requester.player.partyId = partyId;
    }
    if (!party.members.some((m) => m.id === conn.id)) {
      party.members.push(buildPartyMemberSnapshot(conn));
    }
    conn.partyId = party.id;
    conn.player.partyId = party.id;
    refreshPartyMemberIds(party);
    syncPartyToMembers(party.id);
    if (isDungeonMap(conn.player.mapId)) {
      const runInfo = ensureDungeonTimerForClient(conn, conn.player.mapId, now, { resetSoloOnMapEnter: false });
      sendWorldInit(conn, conn.player.mapId);
      if (runInfo.timer) {
        sendToClient(conn.ws, {
          type: 'dungeon_timer_sync',
          timer: runInfo.timer,
          joinedMidRun: runInfo.joinedMidRun,
        });
      }
      if (requester.player.mapId === conn.player.mapId) {
        sendWorldInit(requester, requester.player.mapId);
      }
    }
    sendToClient(requester.ws, {
      type: 'social:respond',
      requestId,
      kind: 'party',
      accept: true,
      responderId: conn.id,
      responderUid: conn.accountUid,
    });
    emitSystemChat(`[ปาร์ตี้] ${conn.player.name} เข้าร่วมปาร์ตี้กับ ${requester.player.name} แล้ว! (${party.members.length}/${PARTY_MAX_MEMBERS})`);
    return;
  }

  if (inv.kind === 'pvp') {
    if (!accept) {
      sendSocialCancelNotice(inv, 'declined', `${conn.player.name} ปฏิเสธคำท้า PVP`);
      if (requester) {
        sendToClient(requester.ws, { type: 'social_notice', ok: false, text: `${conn.player.name} ปฏิเสธคำท้า PVP` });
      }
      return;
    }
    if (!requester || !requester.player || requester.pvpMatchId || conn.pvpMatchId) {
      sendToClient(conn.ws, { type: 'social_notice', ok: false, text: 'ไม่สามารถเริ่ม PVP ได้ในขณะนี้' });
      return;
    }
    if (requester.player.mapId !== conn.player.mapId) {
      sendToClient(conn.ws, { type: 'social_notice', ok: false, text: 'ทั้งสองฝ่ายต้องอยู่ในแผนที่เดียวกันเพื่อเริ่ม PVP' });
      return;
    }
    if (requester.tradeId) {
      cancelActiveTradeForClient(requester, 'pvp', 'มีการเริ่มประลอง PVP ระบบยกเลิกการเทรดอัตโนมัติแล้ว');
    }
    if (conn.tradeId) {
      cancelActiveTradeForClient(conn, 'pvp', 'มีการเริ่มประลอง PVP ระบบยกเลิกการเทรดอัตโนมัติแล้ว');
    }
    const inst = mapInstances.get(conn.player.mapId);
    const maxR = Math.max(16, (inst?.mapData.playableRadius ?? 60) - 24);
    const rawMidX = (requester.player.x + conn.player.x) * 0.5;
    const rawMidZ = (requester.player.z + conn.player.z) * 0.5;
    const midDist = Math.hypot(rawMidX, rawMidZ);
    const centerX = midDist > maxR && midDist > 0.001 ? (rawMidX / midDist) * maxR : rawMidX;
    const centerZ = midDist > maxR && midDist > 0.001 ? (rawMidZ / midDist) * maxR : rawMidZ;
    const centerY = groundHeightAt(centerX, centerZ, inst?.mapData.biome ?? 'heaven_forest');
    const matchId = `pvpm_${now}_${nextSocialSeq++}`;
    const match: ServerPvpMatch = {
      id: matchId,
      playerA: requester.id,
      playerB: conn.id,
      hpA: Math.max(1, requester.player.maxHp),
      maxHpA: Math.max(1, requester.player.maxHp),
      hpB: Math.max(1, conn.player.maxHp),
      maxHpB: Math.max(1, conn.player.maxHp),
      startedAt: now,
      combatStartsAt: now + 3_000,
      expiresAt: now + 183_000,
      lastPrepSec: 3,
      lastTickSec: 180,
      arenaCenter: {
        x: Math.round(centerX * 100) / 100,
        y: Math.round(centerY * 100) / 100,
        z: Math.round(centerZ * 100) / 100,
      },
      arenaRadius: 22,
    };
    pvpMatches.set(matchId, match);
    requester.pvpMatchId = matchId;
    conn.pvpMatchId = matchId;
    requester.player.inPvp = true;
    conn.player.inPvp = true;
    sendToClient(requester.ws, {
      type: 'social:respond',
      requestId,
      kind: 'pvp',
      accept: true,
      responderId: conn.id,
      responderUid: conn.accountUid,
    });
    sendPvpSync(match);
    emitSystemChat(
      `⚔️ [PVP] ${conn.player.name} (Lv.${conn.player.level}) ตอบรับคำท้าจาก ${requester.player.name} (Lv.${requester.player.level}) แล้ว! นับถอยหลังเตรียมตัว 3 วินาที...`,
      conn.player.mapId,
    );
    return;
  }

  if (inv.kind === 'guild') {
    const guild = guilds.get(inv.guildId ?? fallbackGuildId ?? '');
    if (!accept) {
      if (guild && conn.accountUid && guild.pendingInviteUids?.includes(conn.accountUid)) {
        guild.pendingInviteUids = guild.pendingInviteUids.filter((u) => u !== conn.accountUid);
        syncGuildToMembers(guild.id);
      }
      sendSocialCancelNotice(inv, 'declined', `${conn.player.name} ปฏิเสธคำเชิญเข้ากิล`);
      if (requester) {
        sendToClient(requester.ws, { type: 'social_notice', ok: false, text: `${conn.player.name} ปฏิเสธคำเชิญเข้ากิล` });
      }
      return;
    }
    if (!guild) {
      sendToClient(conn.ws, { type: 'social_notice', ok: false, text: 'กิลด์นี้ถูกยุบไปแล้ว' });
      return;
    }
    if (
      !guild.members.some(
        (m) =>
          m.id === conn.id ||
          (conn.accountUid && m.uid === conn.accountUid && (!conn.slotId || !m.slotId || m.slotId === conn.slotId)),
      )
    ) {
      if (guild.members.length >= MAX_GUILD_MEMBERS) {
        sendToClient(conn.ws, {
          type: 'social_notice',
          ok: false,
          text: `กิลด์ "${guild.name}" มีสมาชิกเต็ม ${MAX_GUILD_MEMBERS} คนแล้ว`,
        });
        if (requester) {
          sendToClient(requester.ws, {
            type: 'social_notice',
            ok: false,
            text: `กิลด์ "${guild.name}" เต็ม ${MAX_GUILD_MEMBERS} คนแล้ว`,
          });
        }
        return;
      }
      guild.members.push({
        id: conn.id,
        ...(conn.accountUid ? { uid: conn.accountUid } : {}),
        ...(conn.slotId ? { slotId: conn.slotId } : {}),
        name: conn.player.name,
        level: conn.player.level,
        characterClass: conn.player.characterClass,
        role: 'member',
        online: true,
        contributedPoints: 0,
      });
    }
    if (conn.accountUid && guild.pendingInviteUids?.includes(conn.accountUid)) {
      guild.pendingInviteUids = guild.pendingInviteUids.filter((u) => u !== conn.accountUid);
    }
    conn.guildId = guild.id;
    conn.player.guildId = guild.id;
    conn.player.guildName = guild.name;
    conn.player.guildRole = 'member';
    syncGuildToMembers(guild.id);
    if (requester) {
      sendToClient(requester.ws, {
        type: 'social:respond',
        requestId,
        kind: 'guild',
        accept: true,
        responderId: conn.id,
        responderUid: conn.accountUid,
      });
    }
    emitSystemChat(`[กิลด์] ${conn.player.name} เข้าร่วมกิลด์ "${guild.name}" แล้ว!`);
  }
}

function handleSocialCancel(conn: ClientConn, requestId: string): void {
  const inv = pendingInvites.get(requestId);
  if (!inv) return;
  const isSender = inv.fromId === conn.id || (Boolean(conn.accountUid) && inv.fromUid === conn.accountUid);
  const isTarget = Boolean(conn.accountUid) && inv.targetUid === conn.accountUid;
  if (!isSender && !isTarget) return;
  pendingInvites.delete(requestId);
  sendSocialCancelNotice(inv, isSender ? 'cancelled' : 'declined', `${conn.player?.name ?? 'ผู้เล่น'} ยกเลิกคำขอแล้ว`);
}

function cancelActiveTradeForClient(
  conn: ClientConn,
  reason: 'cancelled' | 'disconnected' | 'aborted' | 'pvp' | 'map_changed' | 'dead',
  message: string,
): void {
  purgePendingTradeInvitesForClient(conn.id);
  const tradeId = conn.tradeId;
  if (!tradeId) return;
  const session = activeTrades.get(tradeId);
  activeTrades.delete(tradeId);
  conn.tradeId = undefined;
  if (!session) return;
  const ca = clients.get(session.partyA);
  const cb = clients.get(session.partyB);
  if (ca) {
    ca.tradeId = undefined;
    sendToClient(ca.ws, { type: 'trade_closed', tradeSessionId: tradeId, reason, message });
  }
  if (cb) {
    cb.tradeId = undefined;
    sendToClient(cb.ws, { type: 'trade_closed', tradeSessionId: tradeId, reason, message });
  }
}

function validateTradeOfferAgainstInventories(
  senderInv: InventorySyncPayload,
  receiverInv: InventorySyncPayload,
  draft: TradeOfferDraft | undefined,
): { ok: true; offer: TradeOfferPayload; reason?: never } | { ok: false; reason: string } {
  if (!draft || typeof draft !== 'object') {
    return { ok: false, reason: 'ข้อมูลรายการแลกเปลี่ยนไม่ถูกต้อง' };
  }
  const rawGold = draft.gold;
  if (typeof rawGold !== 'number' || !Number.isFinite(rawGold) || rawGold < 0 || !Number.isInteger(rawGold)) {
    return { ok: false, reason: 'จำนวนเงินต้องเป็นจำนวนเต็มที่ไม่ติดลบ' };
  }
  if (rawGold > TRADE_GOLD_CAP || rawGold > senderInv.gold) {
    return { ok: false, reason: 'จำนวนเงินที่เสนอเกินกว่ายอดทองในกระเป๋า' };
  }
  if (receiverInv.gold + rawGold > TRADE_GOLD_CAP) {
    return { ok: false, reason: 'จำนวนทองของอีกฝ่ายจะเกินขีดจำกัดสูงสุดของระบบ' };
  }

  const rawConsumables = Array.isArray(draft.consumables) ? draft.consumables : [];
  const rawGear = Array.isArray(draft.gearItems) ? draft.gearItems : [];
  if (rawConsumables.length + rawGear.length > MAX_TRADE_ITEM_LINES) {
    return { ok: false, reason: `สามารถเสนอไอเทมได้สูงสุด ${MAX_TRADE_ITEM_LINES} รายการต่อครั้ง` };
  }

  const cleanConsumables: TradeConsumableOfferLine[] = [];
  const seenConsumableKeys = new Set<string>();
  for (const line of rawConsumables) {
    if (!line || typeof line !== 'object') {
      return { ok: false, reason: 'รายการไอเทมไม่ถูกต้อง' };
    }
    const meta = TRADABLE_CONSUMABLE_MAP.get(line.key);
    if (!meta) {
      return { ok: false, reason: 'มีไอเทมที่ไม่สามารถแลกเปลี่ยนได้' };
    }
    if (seenConsumableKeys.has(meta.key)) {
      return { ok: false, reason: 'รายการไอเทมซ้ำกัน' };
    }
    if (
      typeof line.qty !== 'number' ||
      !Number.isFinite(line.qty) ||
      !Number.isInteger(line.qty) ||
      line.qty < 1
    ) {
      return { ok: false, reason: `จำนวน ${meta.nameTh} ต้องเป็นจำนวนเต็มตั้งแต่ 1 ขึ้นไป` };
    }
    const owned = senderInv.consumables[meta.key] ?? 0;
    if (line.qty > owned) {
      return { ok: false, reason: `${meta.nameTh} ในกระเป๋าไม่เพียงพอ` };
    }
    const partnerOwned = receiverInv.consumables[meta.key] ?? 0;
    if (partnerOwned + line.qty > meta.maxStack) {
      return { ok: false, reason: `ช่องเก็บ ${meta.nameTh} ของอีกฝ่ายเต็มแล้ว` };
    }
    seenConsumableKeys.add(meta.key);
    cleanConsumables.push({ key: meta.key, qty: line.qty });
  }

  const cleanGear: TradeGearOfferLine[] = [];
  const seenGearUids = new Set<string>();
  for (const line of rawGear) {
    if (!line || typeof line !== 'object' || typeof line.gearUid !== 'string') {
      return { ok: false, reason: 'ข้อมูลอุปกรณ์ที่เสนอไม่ถูกต้อง' };
    }
    if (seenGearUids.has(line.gearUid)) {
      return { ok: false, reason: 'ไม่สามารถเลือกอุปกรณ์ซ้ำชิ้นเดียวกันได้' };
    }
    const invItem = senderInv.gearItems.find((g) => g.id === line.gearUid);
    if (!invItem) {
      return { ok: false, reason: 'ไม่พบอุปกรณ์ชิ้นนี้ในกระเป๋า' };
    }
    if (isGearInstanceTimedOrBound(invItem)) {
      return { ok: false, reason: 'ไอเทมผูกมัดตัวละครหรือมีอายุจำกัดไม่สามารถแลกเปลี่ยนได้' };
    }
    const maxTradableQty = getTradableGearQty(invItem, senderInv.equippedGearIds);
    if (maxTradableQty <= 0) {
      return { ok: false, reason: 'ไม่สามารถแลกเปลี่ยนอุปกรณ์ที่กำลังสวมใส่อยู่ได้ กรุณาถอดก่อน' };
    }
    if (
      typeof line.qty !== 'number' ||
      !Number.isFinite(line.qty) ||
      !Number.isInteger(line.qty) ||
      line.qty < 1 ||
      line.qty > maxTradableQty
    ) {
      return { ok: false, reason: 'จำนวนอุปกรณ์ที่เสนอไม่ถูกต้องหรือเกินจำนวนที่แลกเปลี่ยนได้' };
    }
    seenGearUids.add(invItem.id);
    cleanGear.push({
      gearUid: invItem.id,
      qty: line.qty,
      tier: invItem.tier,
      piece: invItem.piece,
      upgradeLevel: invItem.upgradeLevel,
      ...(invItem.specialOptions && invItem.specialOptions.length > 0
        ? { specialOptions: invItem.specialOptions }
        : {}),
    });
  }

  if (receiverInv.gearItems.length + cleanGear.length > MAX_TRADE_GEAR_ITEMS) {
    return { ok: false, reason: 'คลังอุปกรณ์ของอีกฝ่ายใกล้เต็ม ไม่สามารถรับอุปกรณ์เพิ่มได้' };
  }

  return {
    ok: true,
    offer: {
      gold: rawGold,
      consumables: cleanConsumables,
      gearItems: cleanGear,
    },
  };
}

function applyTradeTransferToInventory(
  ownerInv: InventorySyncPayload,
  outgoing: TradeOfferPayload,
  incoming: TradeOfferPayload,
  tradeId: string,
): InventorySyncPayload {
  const nextConsumables = { ...ownerInv.consumables };
  for (const outLine of outgoing.consumables) {
    const meta = TRADABLE_CONSUMABLE_MAP.get(outLine.key);
    if (!meta) continue;
    nextConsumables[outLine.key] = Math.max(0, (nextConsumables[outLine.key] ?? 0) - outLine.qty);
  }
  for (const inLine of incoming.consumables) {
    const meta = TRADABLE_CONSUMABLE_MAP.get(inLine.key);
    if (!meta) continue;
    nextConsumables[inLine.key] = Math.min(
      meta.maxStack,
      (nextConsumables[inLine.key] ?? 0) + inLine.qty,
    );
  }

  const outMap = new Map<string, number>();
  for (const line of outgoing.gearItems) {
    outMap.set(line.gearUid, line.qty);
  }

  const nextGearItems = [];
  for (const item of ownerInv.gearItems) {
    const deductQty = outMap.get(item.id) ?? 0;
    if (deductQty <= 0) {
      nextGearItems.push(item);
      continue;
    }
    const remaining = item.count - deductQty;
    if (remaining > 0) {
      nextGearItems.push({ ...item, count: remaining });
    }
  }

  const nextEquippedGearIds = { ...ownerInv.equippedGearIds };
  for (const [piece, eqId] of Object.entries(nextEquippedGearIds)) {
    if (eqId && !nextGearItems.some((g) => g.id === eqId && g.count > 0)) {
      delete nextEquippedGearIds[piece as keyof typeof nextEquippedGearIds];
    }
  }

  let recvIdx = 0;
  for (const inLine of incoming.gearItems) {
    if (nextGearItems.length >= MAX_TRADE_GEAR_ITEMS) break;
    nextGearItems.push({
      id: `tr_${tradeId}_${++recvIdx}_${Math.random().toString(36).slice(2, 6)}`,
      tier: inLine.tier,
      piece: inLine.piece,
      upgradeLevel: inLine.upgradeLevel,
      ...(inLine.specialOptions && inLine.specialOptions.length > 0
        ? { specialOptions: inLine.specialOptions.map((o) => ({ ...o })) }
        : {}),
      count: inLine.qty,
    });
  }

  const nextGold = Math.max(
    0,
    Math.min(TRADE_GOLD_CAP, ownerInv.gold - outgoing.gold + incoming.gold),
  );

  return {
    gold: nextGold,
    consumables: nextConsumables,
    gearItems: nextGearItems,
    equippedGearIds: nextEquippedGearIds,
  };
}

function executeAtomicTrade(session: ServerTradeSession): void {
  if (session.executing) return;
  session.executing = true;
  activeTrades.delete(session.id);

  const ca = clients.get(session.partyA);
  const cb = clients.get(session.partyB);
  if (ca) ca.tradeId = undefined;
  if (cb) cb.tradeId = undefined;

  if (
    !ca?.player ||
    !cb?.player ||
    !ca.inventory ||
    !cb.inventory ||
    ca.player.isDead ||
    cb.player.isDead ||
    ca.pvpMatchId ||
    cb.pvpMatchId ||
    ca.player.mapId !== cb.player.mapId ||
    isSameAccountSlot(ca, cb)
  ) {
    const abortMsg = 'สถานะผู้เล่นเปลี่ยนไประหว่างยืนยัน ระบบยกเลิกการเทรดเพื่อความปลอดภัยแล้ว';
    if (ca) sendToClient(ca.ws, { type: 'trade_closed', tradeSessionId: session.id, reason: 'aborted', message: abortMsg });
    if (cb) sendToClient(cb.ws, { type: 'trade_closed', tradeSessionId: session.id, reason: 'aborted', message: abortMsg });
    return;
  }

  const checkA = validateTradeOfferAgainstInventories(ca.inventory, cb.inventory, session.offerA);
  const checkB = validateTradeOfferAgainstInventories(cb.inventory, ca.inventory, session.offerB);
  if (!checkA.ok || !checkB.ok) {
    const reason = !checkA.ok ? checkA.reason : !checkB.ok ? checkB.reason : 'ไม่สามารถตรวจสอบไอเทมได้';
    const abortMsg = `ยกเลิกการเทรด: ${reason}`;
    sendToClient(ca.ws, { type: 'trade_closed', tradeSessionId: session.id, reason: 'aborted', message: abortMsg });
    sendToClient(cb.ws, { type: 'trade_closed', tradeSessionId: session.id, reason: 'aborted', message: abortMsg });
    return;
  }

  const now = Date.now();
  const tradeId = `trade_${now}_${nextTradeSeq++}`;
  const finalOfferA = checkA.offer;
  const finalOfferB = checkB.offer;

  const nextInvA = applyTradeTransferToInventory(ca.inventory, finalOfferA, finalOfferB, `${tradeId}A`);
  const nextInvB = applyTradeTransferToInventory(cb.inventory, finalOfferB, finalOfferA, `${tradeId}B`);
  ca.inventory = nextInvA;
  cb.inventory = nextInvB;

  sendToClient(ca.ws, {
    type: 'trade_complete',
    result: {
      tradeId,
      isInitiator: true,
      partnerId: cb.id,
      partnerName: cb.player.name,
      partnerUid: cb.accountUid || cb.id,
      removed: finalOfferA,
      received: finalOfferB,
      inventorySnapshot: nextInvA,
      completedAt: now,
    },
  });
  sendToClient(cb.ws, {
    type: 'trade_complete',
    result: {
      tradeId,
      isInitiator: false,
      partnerId: ca.id,
      partnerName: ca.player.name,
      partnerUid: ca.accountUid || ca.id,
      removed: finalOfferB,
      received: finalOfferA,
      inventorySnapshot: nextInvB,
      completedAt: now,
    },
  });
}

function pushChatMessage(
  msg: ChatMessage,
  _scopedMapId?: string,
  scope?: { partyId?: string; guildId?: string },
): void {
  if (msg.channel === 'party') {
    const sender = clients.get(msg.senderId);
    const activePartyId = scope?.partyId ?? sender?.partyId;
    const party = activePartyId ? parties.get(activePartyId) : undefined;
    if (!party) {
      if (sender) {
        sendToClient(sender.ws, {
          type: 'chat_message',
          message: {
            id: `chat_${Date.now()}_${nextChatSeq++}`,
            channel: 'system',
            senderId: 'system',
            senderName: 'ระบบ',
            senderLevel: 0,
            text: 'คุณยังไม่ได้อยู่ในปาร์ตี้ จึงไม่สามารถส่งข้อความในห้องปาร์ตี้ได้',
            createdAt: Date.now(),
          },
        });
      }
      return;
    }
    chatHistory.push({ msg, partyId: party.id });
    if (chatHistory.length > MAX_CHAT_HISTORY) {
      chatHistory.shift();
    }
    for (const mid of party.memberIds) {
      const mc = clients.get(mid);
      if (mc) sendToClient(mc.ws, { type: 'chat_message', message: msg });
    }
    return;
  }
  if (msg.channel === 'guild') {
    const sender = clients.get(msg.senderId);
    const activeGuildId = scope?.guildId ?? sender?.guildId;
    const guild = activeGuildId ? guilds.get(activeGuildId) : undefined;
    if (!guild) {
      if (sender) {
        sendToClient(sender.ws, {
          type: 'chat_message',
          message: {
            id: `chat_${Date.now()}_${nextChatSeq++}`,
            channel: 'system',
            senderId: 'system',
            senderName: 'ระบบ',
            senderLevel: 0,
            text: 'คุณยังไม่ได้อยู่ในกิลด์ จึงไม่สามารถส่งข้อความในห้องกิลด์ได้',
            createdAt: Date.now(),
          },
        });
      }
      return;
    }
    chatHistory.push({ msg, guildId: guild.id });
    if (chatHistory.length > MAX_CHAT_HISTORY) {
      chatHistory.shift();
    }
    for (const m of guild.members) {
      const mc = clients.get(m.id);
      if (mc) sendToClient(mc.ws, { type: 'chat_message', message: msg });
    }
    return;
  }

  chatHistory.push({ msg, partyId: scope?.partyId, guildId: scope?.guildId });
  if (chatHistory.length > MAX_CHAT_HISTORY) {
    chatHistory.shift();
  }
  if (scope?.partyId) {
    const party = parties.get(scope.partyId);
    if (party) {
      for (const mid of party.memberIds) {
        const mc = clients.get(mid);
        if (mc) sendToClient(mc.ws, { type: 'chat_message', message: msg });
      }
    }
    return;
  }
  if (scope?.guildId) {
    const guild = guilds.get(scope.guildId);
    if (guild) {
      for (const m of guild.members) {
        const mc = clients.get(m.id);
        if (mc) sendToClient(mc.ws, { type: 'chat_message', message: msg });
      }
    }
    return;
  }
  broadcastToAll({ type: 'chat_message', message: msg });
}

function emitSystemChat(
  text: string,
  mapId?: string,
  scope?: { partyId?: string; guildId?: string },
): void {
  pushChatMessage(
    {
      id: `chat_${Date.now()}_${nextChatSeq++}`,
      channel: 'system',
      senderId: 'system',
      senderName: 'ระบบ',
      senderLevel: 0,
      mapId,
      text,
      createdAt: Date.now(),
    },
    mapId,
    scope,
  );
}

function emitPersonalSystemChat(
  conn: ClientConn,
  text: string,
  mapId?: string,
): void {
  sendToClient(conn.ws, {
    type: 'chat_message',
    message: {
      id: `chat_${Date.now()}_${nextChatSeq++}`,
      channel: 'system',
      senderId: 'system',
      senderName: 'ระบบ',
      senderLevel: 0,
      mapId,
      text,
      createdAt: Date.now(),
    },
  });
}

const lastUpgradeAnnounceByConn = new Map<string, number>();

function spawnDropOnMap(
  inst: ServerMapInstance,
  kind: NetworkWorldDrop['kind'],
  amount: number,
  x: number,
  z: number,
  opts?: {
    y?: number;
    gearTier?: ArmorSetTier;
    gearPiece?: NetworkWorldDrop['gearPiece'];
    upgradePlus?: number;
    ownerHintId?: string;
    instanceKey?: string;
  },
): void {
  const angle = Math.random() * Math.PI * 2;
  const jitter = kind === 'gold' ? 0.55 : 0.95;
  const dx = x + Math.cos(angle) * jitter;
  const dz = z + Math.sin(angle) * jitter;
  const dropY =
    typeof opts?.y === 'number' && Number.isFinite(opts.y)
      ? opts.y + 0.15
      : groundHeightAt(dx, dz, inst.mapData.biome) + 0.15;
  const drop: NetworkWorldDrop = {
    id: `drop_${Date.now()}_${nextDropSeq++}`,
    mapId: inst.mapData.mapId,
    kind,
    amount,
    gearTier: opts?.gearTier,
    gearPiece: opts?.gearPiece,
    upgradePlus: opts?.upgradePlus,
    x: Math.round(dx * 100) / 100,
    y: Math.round(dropY * 100) / 100,
    z: Math.round(dz * 100) / 100,
    createdAt: Date.now(),
    ownerHintId: opts?.ownerHintId,
  };
  const instanceKey = opts?.instanceKey ?? 'public';
  inst.drops.set(drop.id, drop);
  inst.dropInstances.set(drop.id, instanceKey);
  broadcastToInstance(inst.mapData.mapId, instanceKey, {
    type: 'drop_spawn',
    mapId: inst.mapData.mapId,
    drop,
  });
}

function sendWorldInit(conn: ClientConn, mapId: string): void {
  const inst = mapInstances.get(mapId) ?? mapInstances.get(ACTIVE_MAP_ID)!;
  const myInstanceKey = getClientInstanceKey(conn, inst.mapData.mapId);
  const playersInMap: NetworkPlayerState[] = [];
  let onlineTotal = 0;
  for (const c of clients.values()) {
    if (!c.player) continue;
    onlineTotal++;
    if (c.player.mapId === inst.mapData.mapId && c.id !== conn.id && canClientsSeeEachOther(conn, c, inst.mapData.mapId)) {
      playersInMap.push(c.player);
    }
  }
  const visibleDrops = Array.from(inst.drops.values()).filter((d) => {
    if (!isDungeonMap(inst.mapData.mapId)) return true;
    return (inst.dropInstances.get(d.id) ?? 'public') === myInstanceKey;
  });
  const onlinePlayers = buildOnlinePlayersList();
  const dungeonTimer = getActiveDungeonTimerPayload(conn, inst.mapData.mapId);
  sendToClient(conn.ws, {
    type: 'world_init',
    selfId: conn.id,
    mapId: inst.mapData.mapId,
    serverTime: Date.now(),
    onlineTotal: Math.max(1, onlineTotal),
    players: playersInMap,
    onlinePlayers,
    monsters: inst.monsters.map(toNetworkMonster),
    drops: visibleDrops,
    bossNextSpawnSec: Math.max(0, Math.ceil(inst.bossRespawnTimer)),
    ...(dungeonTimer ? { dungeonTimer } : {}),
    chatHistory: chatHistory
      .filter((entry) => {
        if (entry.partyId) return Boolean(conn.partyId && entry.partyId === conn.partyId);
        if (entry.guildId) return Boolean(conn.guildId && entry.guildId === conn.guildId);
        return entry.msg.channel === 'world' || entry.msg.channel === 'system';
      })
      .slice(-40)
      .map((entry) => entry.msg),
  });
}

function stepServerWorld(): void {
  const dt = SIM_DT_MS / 1000;
  const now = Date.now();
  const onlineTotal = Array.from(clients.values()).filter((c) => Boolean(c.player)).length;
  const onlinePlayers = buildOnlinePlayersList();

  // Auto-kick party members who have been offline longer than 3 minutes, prune solo dungeon runs & expire 30s social requests
  sweepExpiredOfflinePartyMembers(now);
  sweepExpiredSoloDungeonRuns(now);
  sweepExpiredSocialRequests(now);

  // Step active PVP duels (3-minute countdown + timeout resolution)
  for (const match of Array.from(pvpMatches.values())) {
    const ca = clients.get(match.playerA);
    const cb = clients.get(match.playerB);
    if (!ca?.player || !cb?.player) {
      const survivorId = ca?.player ? ca.id : cb?.player ? cb.id : null;
      endPvpMatch(match.id, survivorId, 'disconnect');
      continue;
    }
    const prepRemSec = Math.max(0, Math.ceil((match.combatStartsAt - now) / 1000));
    if (prepRemSec > 0) {
      if (prepRemSec !== match.lastPrepSec) {
        match.lastPrepSec = prepRemSec;
        sendPvpSync(match);
      }
      continue;
    }
    if (match.lastPrepSec > 0) {
      match.lastPrepSec = 0;
      sendPvpSync(match);
      emitSystemChat(
        `⚔️ [PVP] เริ่มการประลองระหว่าง ${ca.player.name} และ ${cb.player.name} ได้! (เวลา 3:00 · ห้ามใช้ยาฟื้นพลัง)`,
        ca.player.mapId,
      );
    }
    const remSec = Math.max(0, Math.ceil((match.expiresAt - now) / 1000));
    if (now >= match.expiresAt || remSec <= 0) {
      const pctA = match.hpA / Math.max(1, match.maxHpA);
      const pctB = match.hpB / Math.max(1, match.maxHpB);
      const winnerId = Math.abs(pctA - pctB) < 0.0001 ? null : pctA > pctB ? match.playerA : match.playerB;
      endPvpMatch(match.id, winnerId, 'timeout');
      continue;
    }
    if (remSec !== match.lastTickSec) {
      match.lastTickSec = remSec;
      sendPvpSync(match);
    }
  }

  for (const inst of mapInstances.values()) {
    const mapColliders = serverMapColliders.get(inst.mapData.mapId) ?? [];
    const playersInMap: NetworkPlayerState[] = [];
    for (const c of clients.values()) {
      if (c.player && c.player.mapId === inst.mapData.mapId) {
        playersInMap.push(c.player);
      }
    }

    // Expire old world drops
    for (const [dropId, drop] of inst.drops.entries()) {
      if (now - drop.createdAt > DROP_TTL_MS) {
        inst.drops.delete(dropId);
        if (playersInMap.length > 0) {
          broadcastToMap(inst.mapData.mapId, {
            type: 'drop_removed',
            mapId: inst.mapData.mapId,
            dropId,
          });
        }
      }
    }

    // Boss respawn timer
    if (inst.bossMonster && inst.bossMonster.state === 'dead') {
      inst.bossRespawnTimer -= dt;
      if (inst.bossRespawnTimer <= 0) {
        inst.bossRespawnTimer = BOSS_RESPAWN_SEC;
        const b = inst.bossMonster;
        b.x = b.homeX;
        b.z = b.homeZ;
        b.y = b.biome === 'pharaoh_temple' ? b.homeY : groundHeightAt(b.x, b.z, b.biome);
        b.hp = b.maxHp;
        b.state = 'patrol';
        b.stateTimer = 0;
        b.targetPlayerId = null;
        b.attackCooldown = 0.6;
        b.knockX = 0;
        b.knockZ = 0;
        b.patrolTargetX = b.homeX;
        b.patrolTargetZ = b.homeZ;
        b.patrolPauseTimer = 0.9 + Math.random() * 1.2;
        b.patrolWalkTimer = 0;
        b.patrolBlockedTime = 0;
        if (playersInMap.length > 0) {
          broadcastToMap(inst.mapData.mapId, {
            type: 'monster_respawn',
            mapId: inst.mapData.mapId,
            monster: toNetworkMonster(b),
          });
        }
        emitSystemChat(`บอส ${b.stats.name} (Lv.${b.stats.level}) ปรากฏตัวใน "${inst.mapData.name}" แล้ว!`, inst.mapData.mapId);
      }
    } else if (inst.bossMonster) {
      inst.bossRespawnTimer = BOSS_RESPAWN_SEC;
    }

    // Only run active monster AI if at least one player is in this map (still track dead respawn timers)
    for (const m of inst.monsters) {
      if (m.attackCooldown > 0) {
        m.attackCooldown = Math.max(0, m.attackCooldown - dt);
      }

      if (m.knockX !== 0 || m.knockZ !== 0) {
        m.knockX = 0;
        m.knockZ = 0;
      }

      if (m.state === 'dead') {
        m.stateTimer += dt;
        if (!m.stats.isBoss && m.stateTimer >= m.respawnSec) {
          m.x = m.homeX;
          m.z = m.homeZ;
          m.y = m.biome === 'pharaoh_temple' ? m.homeY : groundHeightAt(m.x, m.z, m.biome);
          m.hp = m.maxHp;
          m.state = 'patrol';
          m.stateTimer = 0;
          m.targetPlayerId = null;
          m.attackCooldown = 0.5;
          m.knockX = 0;
          m.knockZ = 0;
          m.patrolTargetX = m.homeX;
          m.patrolTargetZ = m.homeZ;
          m.patrolPauseTimer = 0.8 + Math.random() * 1.3;
          m.patrolWalkTimer = 0;
          m.patrolBlockedTime = 0;
          if (playersInMap.length > 0) {
            broadcastToMap(inst.mapData.mapId, {
              type: 'monster_respawn',
              mapId: inst.mapData.mapId,
              monster: toNetworkMonster(m),
            });
          }
        }
        continue;
      }

      if (playersInMap.length === 0) continue;

      // Locate nearest living player in map outside warp portal safe zones (and on same floor for Pharaoh Temple)
      let nearestPlayer: NetworkPlayerState | null = null;
      let nearestDist = Infinity;
      for (const p of playersInMap) {
        if (p.isDead) continue;
        if (m.biome === 'pharaoh_temple' && Math.abs(p.y - m.y) > 5.8) continue;
        if (
          !(m.biome === 'pharaoh_temple' && p.y < -4.5) &&
          isPlayerInsidePortalZone(p.x, p.z, inst.mapData.portals)
        ) {
          continue;
        }
        const d = Math.hypot(p.x - m.x, p.z - m.z);
        if (d < nearestDist) {
          nearestDist = d;
          nearestPlayer = p;
        }
      }

      const distFromHome = Math.hypot(m.x - m.homeX, m.z - m.homeZ);
      const windupDur = m.stats.isBoss ? (m.bossSlamMode ? 0.72 : 0.55) : 0.45;
      const attackDur = m.stats.isBoss ? 0.62 : 0.5;

      if (!nearestPlayer && (m.state === 'chase' || m.state === 'windup' || m.state === 'attack')) {
        m.state = 'patrol';
        m.stateTimer = 0;
        m.targetPlayerId = null;
        m.attackHitFired = true;
      }

      let moveSpeed = 0;
      let desiredYaw = m.yaw;

      if (m.state === 'hitstun') {
        m.stateTimer -= dt;
        if (m.stateTimer <= 0) {
          m.state =
            nearestPlayer && nearestDist < m.stats.aggroRange + 2 && distFromHome < m.stats.leashRange
              ? 'chase'
              : 'patrol';
        }
      } else if (m.state === 'windup') {
        m.stateTimer += dt;
        if (nearestPlayer) {
          desiredYaw = Math.atan2(nearestPlayer.x - m.x, nearestPlayer.z - m.z);
          m.targetPlayerId = nearestPlayer.id;
        }
        if (m.stateTimer >= windupDur) {
          m.state = 'attack';
          m.stateTimer = 0;
          m.attackHitFired = false;
          m.attackCount++;
        }
      } else if (m.state === 'attack') {
        m.stateTimer += dt;
        const isRanged = m.stats.combatStyle === 'ranged';
        if (nearestPlayer) {
          desiredYaw = Math.atan2(nearestPlayer.x - m.x, nearestPlayer.z - m.z);
          m.targetPlayerId = nearestPlayer.id;
          if (!isRanged && m.stateTimer < 0.24 && nearestDist > m.stats.bodyRadius + 0.85) {
            moveSpeed = m.stats.isBoss ? 4.4 : 3.0;
          }
          if (m.stateTimer >= 0.2 && !m.attackHitFired) {
            m.attackHitFired = true;
            const reach = m.bossSlamMode ? m.stats.hitReach + 1.3 : m.stats.hitReach;
            if (nearestDist <= reach) {
              broadcastToMap(inst.mapData.mapId, {
                type: 'monster_attack',
                mapId: inst.mapData.mapId,
                monsterId: m.id,
                targetPlayerId: nearestPlayer.id,
                x: m.x,
                y: m.y,
                z: m.z,
                atk: m.stats.atk,
                level: m.stats.level,
                attackMult: m.bossSlamMode ? 1.45 : 1.0,
                isBossSlam: m.bossSlamMode,
                isRanged,
                vfxColorHex: m.stats.attackLightHex,
              });
            }
          }
        }
        if (m.stateTimer >= attackDur) {
          m.state = nearestPlayer && distFromHome < m.stats.leashRange ? 'chase' : 'patrol';
          m.stateTimer = 0;
          m.attackCooldown = m.stats.isBoss ? 1.25 : 1.05;
        }
      } else if (nearestPlayer && nearestDist < m.stats.aggroRange && distFromHome < m.stats.leashRange) {
        m.state = 'chase';
        m.targetPlayerId = nearestPlayer.id;
        let chaseDx = nearestPlayer.x - m.x;
        let chaseDz = nearestPlayer.z - m.z;
        if (m.biome === 'pharaoh_temple') {
          const playerOnDais = nearestPlayer.z < -28.0 && Math.abs(nearestPlayer.x) < 7.6;
          const monsterOnDais = m.z < -28.0 && Math.abs(m.x) < 7.6;
          const monsterAtDaisStairsX = Math.abs(m.x) <= 3.55;
          if (playerOnDais && !monsterOnDais && !monsterAtDaisStairsX) {
            const stairEntryX = Math.max(-2.7, Math.min(2.7, nearestPlayer.x));
            chaseDx = stairEntryX - m.x;
            chaseDz = -26.8 - m.z;
          } else if (!playerOnDais && monsterOnDais && !monsterAtDaisStairsX && nearestPlayer.z > -26.8) {
            const stairExitX = Math.max(-2.7, Math.min(2.7, nearestPlayer.x));
            chaseDx = stairExitX - m.x;
            chaseDz = -27.2 - m.z;
          }
        }
        desiredYaw = computeServerAvoidanceYaw(
          m,
          Math.atan2(chaseDx, chaseDz),
          mapColliders,
          m.stats.bodyRadius + 1.65,
        );
        const isRanged = m.stats.combatStyle === 'ranged';
        const stopChaseDist = isRanged
          ? m.stats.attackRange * 0.85
          : m.stats.isBoss
            ? 3.1
            : 1.75;
        if (m.holdingRange && nearestDist > stopChaseDist + 0.45) {
          m.holdingRange = false;
        } else if (!m.holdingRange && nearestDist <= stopChaseDist) {
          m.holdingRange = true;
        }
        if (nearestDist <= m.stats.attackRange && m.attackCooldown <= 0) {
          m.state = 'windup';
          m.stateTimer = 0;
          m.holdingRange = true;
          m.bossSlamMode = m.stats.isBoss && m.attackCount % 3 === 2;
        } else if (!m.holdingRange) {
          moveSpeed = m.stats.moveSpeed;
        }
      } else {
        m.state = 'patrol';
        m.holdingRange = false;
        m.targetPlayerId = null;
        if (m.patrolPauseTimer > 0) {
          m.patrolPauseTimer = Math.max(0, m.patrolPauseTimer - dt);
          desiredYaw = m.patrolAngle;
          moveSpeed = 0;
        } else {
          if (m.patrolWalkTimer <= 0) {
            pickServerPatrolTarget(m, inst.mapData.portals, mapColliders);
          }
          m.patrolWalkTimer -= dt;
          const wx = m.patrolTargetX - m.x;
          const wz = m.patrolTargetZ - m.z;
          const wpDist = Math.hypot(wx, wz);
          if (wpDist < 0.58 || m.patrolWalkTimer <= 0) {
            m.patrolPauseTimer = 1.6 + Math.random() * 2.2;
            m.patrolWalkTimer = 0;
            m.patrolAngle = m.yaw + (Math.random() - 0.5) * 0.55;
            desiredYaw = m.patrolAngle;
            moveSpeed = 0;
          } else {
            desiredYaw = computeServerAvoidanceYaw(
              m,
              Math.atan2(wx, wz),
              mapColliders,
              m.stats.bodyRadius + 1.45,
            );
            const yawErr = Math.abs(shortestAngleDiff(m.yaw, desiredYaw));
            const alignScale = Math.min(1, Math.max(0.18, Math.cos(yawErr * 0.85)));
            moveSpeed = (m.stats.isBoss ? 1.55 : 1.32) * alignScale;
          }
        }
      }

      const prevX = m.x;
      const prevZ = m.z;
      const yawRate = m.state === 'patrol' ? 4.2 : 8.5;
      m.yaw += shortestAngleDiff(m.yaw, desiredYaw) * Math.min(1, dt * yawRate);
      if (moveSpeed > 0.05) {
        m.x += Math.sin(m.yaw) * moveSpeed * dt;
        m.z += Math.cos(m.yaw) * moveSpeed * dt;
      }

      let patrolDeflected = resolveServerColliders(m, mapColliders, 3);

      // Soft separation with living players (kept inside stopChaseDist to prevent back-and-forth bouncing)
      for (const p of playersInMap) {
        if (p.isDead) continue;
        if (m.biome === 'pharaoh_temple' && Math.abs(p.y - m.y) > 4.5) continue;
        const pdx = m.x - p.x;
        const pdz = m.z - p.z;
        const pDist = Math.hypot(pdx, pdz);
        const minDist = m.stats.bodyRadius + 0.52;
        if (pDist < minDist && pDist > 0.001) {
          const push = minDist - pDist;
          m.x += (pdx / pDist) * push * 0.3;
          m.z += (pdz / pDist) * push * 0.3;
        }
      }

      // Gentle separation between patrolling monsters on the same floor so they don't overlap
      if (m.state === 'patrol') {
        for (const other of inst.monsters) {
          if (other === m || other.state === 'dead') continue;
          if (m.biome === 'pharaoh_temple' && Math.abs(other.y - m.y) > 4.5) continue;
          const odx = m.x - other.x;
          const odz = m.z - other.z;
          const oDist = Math.hypot(odx, odz);
          const minSep = (m.stats.bodyRadius + other.stats.bodyRadius) * 1.1;
          if (oDist < minSep && oDist > 0.001) {
            const push = (minSep - oDist) * 0.35;
            m.x += (odx / oDist) * push;
            m.z += (odz / oDist) * push;
          }
        }
      }

      // Keep monsters safely outside every warp portal perimeter
      for (const portal of inst.mapData.portals) {
        const kx = m.x - portal.x;
        const kz = m.z - portal.z;
        const kDist = Math.hypot(kx, kz);
        const minPortalDist = MONSTER_PORTAL_KEEP_OUT_RADIUS + m.stats.bodyRadius;
        if (kDist < minPortalDist) {
          if (kDist > 0.001) {
            m.x = portal.x + (kx / kDist) * minPortalDist;
            m.z = portal.z + (kz / kDist) * minPortalDist;
          } else {
            m.x = m.homeX;
            m.z = m.homeZ;
          }
          patrolDeflected = true;
        }
      }

      if (m.biome === 'pharaoh_temple') {
        if (m.x < -23.8) {
          m.x = -23.8;
          patrolDeflected = true;
        } else if (m.x > 23.8) {
          m.x = 23.8;
          patrolDeflected = true;
        }
        const minZ = -37.2;
        if (m.z < minZ) {
          m.z = minZ;
          patrolDeflected = true;
        } else if (m.z > 38.4) {
          m.z = 38.4;
          patrolDeflected = true;
        }
        if (m.y < m.homeY + 0.24 && m.z <= -28.05 && m.z >= -29.8 && Math.abs(m.x) > 3.75 && Math.abs(m.x) < 7.75) {
          m.z = -28.0;
          patrolDeflected = true;
        }
        if (resolveServerColliders(m, mapColliders, 2)) {
          patrolDeflected = true;
        }
        m.y = computeServerPharaohY(m);
      } else {
        const rDist = Math.hypot(m.x, m.z);
        const maxR = Math.max(18, m.playableRadius - 3.5);
        if (rDist > maxR) {
          const s = maxR / rDist;
          m.x *= s;
          m.z *= s;
          patrolDeflected = true;
        }
        if (resolveServerColliders(m, mapColliders, 2)) {
          patrolDeflected = true;
        }
        m.y = groundHeightAt(m.x, m.z, m.biome);
      }

      if (m.state === 'patrol') {
        const moved = Math.hypot(m.x - prevX, m.z - prevZ);
        if (moveSpeed > 0.35 && moved < moveSpeed * dt * 0.25) {
          m.patrolBlockedTime += dt;
        } else {
          m.patrolBlockedTime = Math.max(0, m.patrolBlockedTime - dt * 2.5);
        }
        if (patrolDeflected || m.patrolBlockedTime > 0.4) {
          m.patrolBlockedTime = 0;
          m.patrolPauseTimer = 0.75 + Math.random() * 0.65;
          pickServerPatrolTarget(m, inst.mapData.portals, mapColliders, m.yaw);
        }
      } else {
        m.patrolBlockedTime = 0;
      }
    }

    if (playersInMap.length > 0) {
      if (isDungeonMap(inst.mapData.mapId)) {
        const grouped = new Map<string, ClientConn[]>();
        for (const c of clients.values()) {
          if (!c.player || c.player.mapId !== inst.mapData.mapId) continue;
          const key = getClientInstanceKey(c, inst.mapData.mapId);
          const list = grouped.get(key) ?? [];
          list.push(c);
          grouped.set(key, list);
        }
        const netMonsters = inst.monsters.map(toNetworkMonster);
        const bossNextSpawnSec = Math.max(0, Math.ceil(inst.bossRespawnTimer));
        for (const group of grouped.values()) {
          const groupPlayers = group.map((c) => c.player!).filter(Boolean);
          for (const memberConn of group) {
            const dungeonTimer = getActiveDungeonTimerPayload(memberConn, inst.mapData.mapId, now);
            sendToClient(memberConn.ws, {
              type: 'world_tick',
              mapId: inst.mapData.mapId,
              serverTime: now,
              onlineTotal,
              players: groupPlayers,
              onlinePlayers,
              monsters: netMonsters,
              bossNextSpawnSec,
              ...(dungeonTimer ? { dungeonTimer } : {}),
            });
          }
        }
      } else {
        broadcastToMap(inst.mapData.mapId, {
          type: 'world_tick',
          mapId: inst.mapData.mapId,
          serverTime: now,
          onlineTotal,
          players: playersInMap,
          onlinePlayers,
          monsters: inst.monsters.map(toNetworkMonster),
          bossNextSpawnSec: Math.max(0, Math.ceil(inst.bossRespawnTimer)),
        });
      }
    }
  }
}

async function startServer(): Promise<void> {
  const app = express();

  const ALLOWED_ORIGINS = new Set<string>([
    'https://aetherknight.online',
    'https://www.aetherknight.online',
    'https://ws.aetherknight.online',
    'https://ais-pre-4qpyw6u7up77pwp3nirykb-526050767281.asia-northeast1.run.app',
    'https://ais-dev-4qpyw6u7up77pwp3nirykb-526050767281.asia-northeast1.run.app',
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://localhost:3001',
    'http://127.0.0.1:3001',
  ]);
  const envAppUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (envAppUrl) {
    try {
      ALLOWED_ORIGINS.add(new URL(envAppUrl).origin);
    } catch {
      // Ignore invalid APP_URL
    }
  }
  const extraOrigins = (process.env.CORS_ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  for (const orig of extraOrigins) {
    ALLOWED_ORIGINS.add(orig);
  }

  const isOriginAllowed = (
    rawOrigin: string | undefined,
    reqHost?: string | string[],
    forwardedHost?: string | string[],
  ): boolean => {
    if (!rawOrigin) return false;
    const normalized = rawOrigin.trim().replace(/\/+$/, '');
    if (ALLOWED_ORIGINS.has(normalized)) return true;
    const candidates = [reqHost, forwardedHost]
      .flatMap((h) => (Array.isArray(h) ? h : h ? [h] : []))
      .map((h) => h.split(',')[0].trim())
      .filter(Boolean);
    for (const host of candidates) {
      if (normalized === `https://${host}` || normalized === `http://${host}`) {
        return true;
      }
    }
    if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(normalized)) {
      return true;
    }
    return false;
  };

  app.use((req, res, next) => {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
    if (origin && isOriginAllowed(origin, req.headers.host, req.headers['x-forwarded-host'])) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS, HEAD');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, X-Requested-With, x-api-key',
      );
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: '2mb' }));

  const DEFAULT_WORKER_SAVE_URL = 'https://aetherknight-save.sova2519.workers.dev';
  const rawSaveApiUrl = (
    process.env.SAVE_API_URL ||
    process.env.VITE_SAVE_API_URL ||
    DEFAULT_WORKER_SAVE_URL
  )
    .trim()
    .replace(/\/+$/, '');
  const isValidHttpUrl = (value: string): boolean => {
    try {
      const parsed = new URL(value);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      return false;
    }
  };
  const saveApiUrlEnvValid = isValidHttpUrl(rawSaveApiUrl);
  if (!saveApiUrlEnvValid) {
    console.warn(
      '[Aetherknight Server] SAVE_API_URL env var is not a valid http(s) URL; falling back to default Save Worker URL.',
    );
  }
  const SAVE_API_URL = saveApiUrlEnvValid ? rawSaveApiUrl : DEFAULT_WORKER_SAVE_URL;
  const SAVE_API_KEY = (
    process.env.SAVE_API_KEY ||
    process.env.AK_API_KEY ||
    process.env.VITE_SAVE_API_KEY ||
    ''
  ).trim();

  app.get('/api/save-proxy/config', (_req, res) => {
    res.json({
      configured: Boolean(SAVE_API_URL),
      urlValid: saveApiUrlEnvValid,
      hasKey: Boolean(SAVE_API_KEY),
    });
  });

  app.get('/api/shop-config', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      VITE_TOPUP_API_URL: (
        process.env.VITE_TOPUP_API_URL ||
        process.env.TOPUP_API_URL ||
        process.env.VITE_TOPUP_WORKER_URL ||
        ''
      ).trim(),
      VITE_PROMPTPAY_QR_BASE_URL: (
        process.env.VITE_PROMPTPAY_QR_BASE_URL ||
        process.env.PROMPTPAY_QR_BASE_URL ||
        ''
      ).trim(),
      VITE_PROMPTPAY_QR_URL: (
        process.env.VITE_PROMPTPAY_QR_URL ||
        process.env.PROMPTPAY_QR_URL ||
        ''
      ).trim(),
      VITE_PROMPTPAY_ID: (
        process.env.VITE_PROMPTPAY_ID ||
        process.env.PROMPTPAY_ID ||
        ''
      ).trim(),
      VITE_PROMPTPAY_QR_59_URL: (
        process.env.VITE_PROMPTPAY_QR_59_URL ||
        process.env.PROMPTPAY_QR_59_URL ||
        ''
      ).trim(),
      VITE_PROMPTPAY_QR_129_URL: (
        process.env.VITE_PROMPTPAY_QR_129_URL ||
        process.env.PROMPTPAY_QR_129_URL ||
        ''
      ).trim(),
      VITE_PROMPTPAY_QR_229_URL: (
        process.env.VITE_PROMPTPAY_QR_229_URL ||
        process.env.PROMPTPAY_QR_229_URL ||
        ''
      ).trim(),
    });
  });

  app.get('/api/save-proxy/load/:uid', async (req, res) => {
    if (!SAVE_API_URL) {
      res.status(503).json({ ok: false, unconfigured: true, error: 'SAVE_API_URL is not configured' });
      return;
    }
    const uid = String(req.params.uid || '').trim();
    if (!/^[-a-zA-Z0-9_]{1,128}$/.test(uid)) {
      res.status(400).json({ ok: false, error: 'Invalid uid' });
      return;
    }
    try {
      const upstream = await fetch(`${SAVE_API_URL}/load/${encodeURIComponent(uid)}`, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          ...(SAVE_API_KEY ? { 'x-api-key': SAVE_API_KEY } : {}),
        },
        signal: AbortSignal.timeout(10_000),
      });
      const text = await upstream.text();
      res.status(upstream.status);
      const contentType = upstream.headers.get('content-type');
      if (contentType) res.setHeader('Content-Type', contentType);
      res.send(text);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Save API load proxy failed';
      res.status(502).json({ ok: false, error: message });
    }
  });

  app.post('/api/save-proxy/save', async (req, res) => {
    if (!SAVE_API_URL) {
      res.status(503).json({ ok: false, unconfigured: true, error: 'SAVE_API_URL is not configured' });
      return;
    }
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : null;
    const uid = typeof body?.uid === 'string' ? body.uid.trim() : '';
    if (!/^[-a-zA-Z0-9_]{1,128}$/.test(uid) || body?.data === undefined) {
      res.status(400).json({ ok: false, error: 'Invalid save payload (expected { uid, data, updatedAt })' });
      return;
    }
    const updatedAt =
      typeof body.updatedAt === 'number' && Number.isFinite(body.updatedAt) && body.updatedAt > 0
        ? Math.round(body.updatedAt)
        : Date.now();
    try {
      const upstream = await fetch(`${SAVE_API_URL}/save`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...(SAVE_API_KEY ? { 'x-api-key': SAVE_API_KEY } : {}),
        },
        body: JSON.stringify({
          uid,
          data: body.data,
          updatedAt,
        }),
        signal: AbortSignal.timeout(12_000),
      });
      const text = await upstream.text();
      res.status(upstream.status);
      const contentType = upstream.headers.get('content-type');
      if (contentType) res.setHeader('Content-Type', contentType);
      res.send(text);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Save API save proxy failed';
      res.status(502).json({ ok: false, error: message });
    }
  });

  app.get(['/health', '/api/health'], (_req, res) => {
    const onlinePlayers = Array.from(clients.values()).filter(
      (c) => Boolean(c.player) && c.ws.readyState === WebSocket.OPEN,
    ).length;
    if (serverMaintenanceMode) {
      res.status(503).json({
        ok: false,
        status: 'maintenance',
        maintenance: true,
        online: 0,
        onlinePlayers: 0,
        maps: mapInstances.size,
        serverTime: Date.now(),
      });
      return;
    }
    res.json({
      ok: true,
      status: 'ok',
      maintenance: false,
      online: onlinePlayers,
      onlinePlayers,
      maps: mapInstances.size,
      serverTime: Date.now(),
    });
  });

  const SUPPORT_TARGET_EMAIL = 'tkhipow@gmail.com';
  const SUPPORT_CATEGORIES: Record<'bug' | 'topup' | 'feature', { th: string; en: string }> = {
    bug: { th: 'แจ้งเจอบัค', en: 'Report Bug' },
    topup: { th: 'เติมเงินไม่เข้า', en: 'Top-up Issue' },
    feature: { th: 'เสนอระบบ', en: 'Feature Suggestion' },
  };
  const supportRateLimit = new Map<string, { lastAt: number; dayKey: string; dayCount: number }>();
  let cachedFirebaseApiKey: string | null = null;
  const getFirebaseWebApiKey = (): string => {
    if (cachedFirebaseApiKey !== null) return cachedFirebaseApiKey;
    const fromEnv = (process.env.FIREBASE_API_KEY || process.env.VITE_FIREBASE_API_KEY || '').trim();
    if (fromEnv) {
      cachedFirebaseApiKey = fromEnv;
      return cachedFirebaseApiKey;
    }
    try {
      const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
      if (fs.existsSync(cfgPath)) {
        const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { apiKey?: unknown };
        if (typeof raw?.apiKey === 'string' && raw.apiKey.trim()) {
          cachedFirebaseApiKey = raw.apiKey.trim();
          return cachedFirebaseApiKey;
        }
      }
    } catch {
      // Ignore config read failure
    }
    cachedFirebaseApiKey = '';
    return '';
  };

  const stripHeaderInjection = (val: string, maxLen: number): string =>
    val.replace(/[\r\n\x00-\x1F\x7F]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLen);

  const sanitizeBodyText = (val: string, maxLen: number): string =>
    val.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '').trim().slice(0, maxLen);

  app.post('/api/support-report', async (req, res) => {
    const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
    const tokenMatch = /^Bearer\s+([^\s]+)$/i.exec(authHeader.trim());
    const idToken = tokenMatch?.[1] || '';
    if (!idToken || idToken.length > 8192) {
      res.status(401).json({ ok: false, error: 'กรุณาเข้าสู่ระบบสมาชิกก่อนส่งเรื่องแจ้งปัญหา' });
      return;
    }

    const apiKey = getFirebaseWebApiKey();
    if (!apiKey) {
      res.status(503).json({ ok: false, error: 'ไม่พบการตั้งค่ายืนยันตัวตนของระบบ' });
      return;
    }

    let verifiedUid = '';
    let verifiedEmail = '';
    let verifiedName = '';
    try {
      const lookupRes = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken }),
          signal: AbortSignal.timeout(8_000),
        },
      );
      if (!lookupRes.ok) {
        res.status(401).json({ ok: false, error: 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่อีกครั้ง' });
        return;
      }
      const lookupJson = (await lookupRes.json()) as {
        users?: Array<{ localId?: unknown; email?: unknown; displayName?: unknown }>;
      };
      const firstUser = Array.isArray(lookupJson.users) ? lookupJson.users[0] : undefined;
      verifiedUid = typeof firstUser?.localId === 'string' ? firstUser.localId.trim() : '';
      verifiedEmail = typeof firstUser?.email === 'string' ? stripHeaderInjection(firstUser.email, 254) : '';
      verifiedName =
        typeof firstUser?.displayName === 'string' ? stripHeaderInjection(firstUser.displayName, 64) : '';
    } catch {
      res.status(502).json({ ok: false, error: 'ไม่สามารถตรวจสอบสิทธิ์สมาชิกได้ชั่วคราว กรุณาลองใหม่' });
      return;
    }

    if (!verifiedUid || !verifiedEmail || !verifiedEmail.includes('@')) {
      res.status(401).json({
        ok: false,
        error: 'บัญชีนี้ยังไม่มีอีเมลที่ลงทะเบียน ไม่สามารถระบุผู้ส่งได้',
      });
      return;
    }

    const now = Date.now();
    const dayKey = new Date(now).toISOString().slice(0, 10);
    const prevRate = supportRateLimit.get(verifiedUid);
    if (prevRate && now - prevRate.lastAt < 15_000) {
      res.status(429).json({ ok: false, error: 'กรุณารอ 15 วินาทีก่อนส่งเรื่องใหม่อีกครั้ง' });
      return;
    }
    const currentDayCount = prevRate && prevRate.dayKey === dayKey ? prevRate.dayCount : 0;
    if (currentDayCount >= 15) {
      res.status(429).json({ ok: false, error: 'คุณส่งเรื่องแจ้งปัญหาครบโควตาของวันนี้แล้ว' });
      return;
    }

    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : null;
    const rawCategory = typeof body?.category === 'string' ? body.category.trim() : '';
    if (rawCategory !== 'bug' && rawCategory !== 'topup' && rawCategory !== 'feature') {
      res.status(400).json({ ok: false, error: 'กรุณาเลือกหัวข้อแจ้งปัญหาที่ถูกต้อง' });
      return;
    }
    const category = rawCategory as 'bug' | 'topup' | 'feature';
    const rawDescription = typeof body?.description === 'string' ? body.description : '';
    const description = sanitizeBodyText(rawDescription, 3000);
    if (description.length < 5) {
      res.status(400).json({ ok: false, error: 'กรุณากรอกคำอธิบายอย่างน้อย 5 ตัวอักษร' });
      return;
    }

    const characterName =
      typeof body?.characterName === 'string'
        ? stripHeaderInjection(body.characterName, 48)
        : '';

    supportRateLimit.set(verifiedUid, {
      lastAt: now,
      dayKey,
      dayCount: currentDayCount + 1,
    });

    const reportId = `AKR-${now.toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const topicMeta = SUPPORT_CATEGORIES[category];
    const safeSenderLabel = stripHeaderInjection(characterName || verifiedName || 'AetherKnight Member', 48)
      .replace(/["<>\\]/g, '') || 'AetherKnight Member';
    const emailSubject = stripHeaderInjection(
      `[AetherKnight แจ้งปัญหา][${topicMeta.th}] จาก ${verifiedEmail} (${reportId})`,
      180,
    );
    const createdAtIso = new Date(now).toISOString();
    const emailText = [
      `รหัสอ้างอิง: ${reportId}`,
      `หัวข้อ: ${topicMeta.th} (${topicMeta.en})`,
      `ผู้ส่ง (อีเมลสมาชิกที่ลงทะเบียน): ${verifiedEmail}`,
      `ชื่อตัวละคร / บัญชี: ${characterName || verifiedName || '-'}`,
      `UID สมาชิก: ${verifiedUid}`,
      `เวลาที่ส่ง (UTC): ${createdAtIso}`,
      '',
      '--- รายละเอียดคำอธิบาย ---',
      description,
    ].join('\n');

    try {
      const dataDir = path.resolve(__dirname, 'data');
      fs.mkdirSync(dataDir, { recursive: true });
      const logPath = path.join(dataDir, 'support-reports.jsonl');
      fs.appendFileSync(
        logPath,
        `${JSON.stringify({
          reportId,
          category,
          topicTh: topicMeta.th,
          senderEmail: verifiedEmail,
          uid: verifiedUid,
          characterName: characterName || verifiedName || null,
          description,
          createdAt: createdAtIso,
        })}\n`,
        'utf8',
      );
    } catch (fsErr) {
      console.error('Failed to persist support report locally:', fsErr);
    }

    let emailed = false;
    let deliveryChannel: 'resend' | 'smtp' | 'saved_only' = 'saved_only';

    const resendApiKey = (process.env.RESEND_API_KEY || '').trim();
    const smtpUser = (process.env.SMTP_USER || '').trim();
    const smtpPass = (process.env.SMTP_PASS || '').trim();
    const smtpHost =
      (process.env.SMTP_HOST || '').trim() ||
      (smtpUser.toLowerCase().endsWith('@gmail.com') ? 'smtp.gmail.com' : '');
    const smtpPort = Number(process.env.SMTP_PORT || 465);
    const smtpFrom = (process.env.SMTP_FROM || '').trim();

    if (resendApiKey) {
      try {
        const resendFrom = smtpFrom || 'AetherKnight Support <onboarding@resend.dev>';
        const resendRes = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${resendApiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: resendFrom,
            to: [SUPPORT_TARGET_EMAIL],
            reply_to: verifiedEmail,
            subject: emailSubject,
            text: emailText,
          }),
          signal: AbortSignal.timeout(10_000),
        });
        if (resendRes.ok) {
          emailed = true;
          deliveryChannel = 'resend';
        } else {
          console.error('Resend support email failed with status:', resendRes.status);
        }
      } catch (err) {
        console.error('Resend support email error:', err instanceof Error ? err.message : err);
      }
    }

    if (!emailed && smtpHost && smtpUser && smtpPass) {
      try {
        const transporter = nodemailer.createTransport({
          host: smtpHost,
          port: Number.isFinite(smtpPort) && smtpPort > 0 ? smtpPort : 465,
          secure: (Number.isFinite(smtpPort) ? smtpPort : 465) === 465,
          auth: {
            user: smtpUser,
            pass: smtpPass,
          },
        });
        const fromAddress = smtpFrom || smtpUser;
        await transporter.sendMail({
          from: `"${safeSenderLabel} (${verifiedEmail})" <${fromAddress}>`,
          sender: verifiedEmail,
          replyTo: verifiedEmail,
          to: SUPPORT_TARGET_EMAIL,
          subject: emailSubject,
          text: emailText,
        });
        emailed = true;
        deliveryChannel = 'smtp';
      } catch (err) {
        console.error('SMTP support email error:', err instanceof Error ? err.message : err);
      }
    }

    const mailtoUrl = `mailto:${SUPPORT_TARGET_EMAIL}?subject=${encodeURIComponent(emailSubject)}&body=${encodeURIComponent(emailText)}`;

    res.json({
      ok: true,
      reportId,
      emailed,
      deliveryChannel,
      targetEmail: SUPPORT_TARGET_EMAIL,
      senderEmail: verifiedEmail,
      mailtoUrl,
    });
  });

  app.get('/api/guilds/check', (req, res) => {
    const rawName = typeof req.query.name === 'string' ? req.query.name : '';
    const collapsed = rawName.replace(/\s+/g, ' ').trim();
    if (collapsed.length < 2) {
      res.json({ available: false, reason: 'ชื่อกิลด์ต้องมีอย่างน้อย 2 ตัวอักษร' });
      return;
    }
    if (collapsed.length > 24) {
      res.json({ available: false, reason: 'ชื่อกิลด์ต้องไม่เกิน 24 ตัวอักษร' });
      return;
    }
    const cleanName = sanitizeSafeCharacterName(collapsed, '', 24, { allowGm: false });
    if (!cleanName || cleanName !== collapsed) {
      res.json({ available: false, reason: 'ชื่อกิลด์มีคำต้องห้ามหรือคำไม่เหมาะสม กรุณาตั้งชื่ออื่น' });
      return;
    }
    if (isGuildNameInUseOnServer(cleanName)) {
      res.json({
        available: false,
        reason: `ชื่อกิลด์ "${cleanName}" ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น`,
      });
      return;
    }
    res.json({ available: true, cleanName });
  });

  const publicDir = path.resolve(__dirname, 'public');
  const distDir = path.resolve(__dirname, 'dist');
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(distDir);
  const serverBootBuildId = `srv-${Date.now().toString(36)}`;

  const readPublishedVersion = (): { buildId: string; builtAt: string } => {
    try {
      const versionPath = path.join(distDir, 'version.json');
      if (fs.existsSync(versionPath)) {
        const parsed = JSON.parse(fs.readFileSync(versionPath, 'utf8')) as {
          buildId?: string;
          builtAt?: string;
        };
        if (parsed && typeof parsed.buildId === 'string' && parsed.buildId.length > 0) {
          return {
            buildId: parsed.buildId,
            builtAt: typeof parsed.builtAt === 'string' ? parsed.builtAt : new Date().toISOString(),
          };
        }
      }
    } catch {
      // Fall back to server boot ID if version.json is missing/unreadable
    }
    return { buildId: serverBootBuildId, builtAt: new Date().toISOString() };
  };

  const applyNoStoreHeaders = (res: express.Response) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
  };

  // --- Clean XVer SQLite Character Database (./data/aetherknight.db) ---
  const VALID_SLOT_IDS = new Set(['slot_1', 'slot_2', 'slot_3', 'slot_4']);
  const VALID_CHARACTER_CLASSES = new Set(['knight', 'elf', 'mage', 'assassin']);
  const FIREBASE_CERTS_URL =
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

  const readFirebaseProjectId = (): string => {
    const envPid = (process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || '').trim();
    if (envPid) return envPid;
    try {
      const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
      if (fs.existsSync(cfgPath)) {
        const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { projectId?: unknown };
        if (typeof parsed.projectId === 'string' && parsed.projectId.trim()) {
          return parsed.projectId.trim();
        }
      }
    } catch {
      // Ignore config read error
    }
    return '';
  };
  const FIREBASE_PROJECT_ID = readFirebaseProjectId();
  if (!FIREBASE_PROJECT_ID) {
    console.warn(
      '[SQLite Auth] FIREBASE_PROJECT_ID is not set and firebase-applet-config.json was not found; /api/characters will reject requests until configured.',
    );
  }

  let cachedFirebaseCerts: { certs: Record<string, string>; expiresAt: number } | null = null;
  let certsFetchPromise: Promise<Record<string, string>> | null = null;

  const fetchFirebasePublicCerts = async (forceRefresh = false): Promise<Record<string, string>> => {
    const now = Date.now();
    if (!forceRefresh && cachedFirebaseCerts && cachedFirebaseCerts.expiresAt > now) {
      return cachedFirebaseCerts.certs;
    }
    if (certsFetchPromise) return certsFetchPromise;
    certsFetchPromise = (async () => {
      try {
        const res = await fetch(FIREBASE_CERTS_URL, {
          headers: { Accept: 'application/json' },
        });
        if (!res.ok) {
          throw new Error(`Failed to fetch Firebase public certs (HTTP ${res.status})`);
        }
        const certs = (await res.json()) as Record<string, string>;
        const cacheControl = res.headers.get('cache-control') || '';
        const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
        const ttlSec = maxAgeMatch ? Math.min(21600, Math.max(60, Number(maxAgeMatch[1]))) : 3600;
        cachedFirebaseCerts = { certs, expiresAt: Date.now() + ttlSec * 1000 };
        return certs;
      } finally {
        certsFetchPromise = null;
      }
    })();
    return certsFetchPromise;
  };

  interface VerifiedFirebaseUser {
    uid: string;
    email: string;
    emailVerified: boolean;
    name: string;
  }

  const decodeBase64UrlJson = <T,>(segment: string): T => {
    const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (padded.length % 4)) % 4;
    const raw = Buffer.from(padded + '='.repeat(padLen), 'base64').toString('utf8');
    return JSON.parse(raw) as T;
  };

  const verifyFirebaseIdToken = async (token: string): Promise<VerifiedFirebaseUser> => {
    if (!FIREBASE_PROJECT_ID) {
      throw new Error('Server Firebase project ID is not configured');
    }
    const parts = token.split('.');
    if (parts.length !== 3) {
      throw new Error('Malformed JWT');
    }
    const [headerB64, payloadB64, signatureB64] = parts;
    const header = decodeBase64UrlJson<{ alg?: unknown; kid?: unknown }>(headerB64);
    if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
      throw new Error('Invalid JWT header');
    }
    let certs = await fetchFirebasePublicCerts(false);
    let certPem = certs[header.kid];
    if (!certPem) {
      certs = await fetchFirebasePublicCerts(true);
      certPem = certs[header.kid];
    }
    if (!certPem) {
      throw new Error('Unknown JWT signing key');
    }
    const signatureBytes = Buffer.from(
      signatureB64.replace(/-/g, '+').replace(/_/g, '/'),
      'base64',
    );
    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    if (!verifier.verify(certPem, signatureBytes)) {
      throw new Error('Invalid JWT signature');
    }

    const payload = decodeBase64UrlJson<Record<string, unknown>>(payloadB64);
    const nowSec = Math.floor(Date.now() / 1000);
    const expectedIss = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;
    if (payload.aud !== FIREBASE_PROJECT_ID) {
      throw new Error('Invalid JWT audience');
    }
    if (payload.iss !== expectedIss) {
      throw new Error('Invalid JWT issuer');
    }
    if (typeof payload.sub !== 'string' || !payload.sub || payload.sub.length > 128) {
      throw new Error('Invalid JWT subject');
    }
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec - 5) {
      throw new Error('JWT expired');
    }
    if (typeof payload.iat !== 'number' || payload.iat > nowSec + 60) {
      throw new Error('Invalid JWT issued-at');
    }
    if (
      payload.auth_time !== undefined &&
      (typeof payload.auth_time !== 'number' || payload.auth_time > nowSec + 60)
    ) {
      throw new Error('Invalid JWT auth_time');
    }

    return {
      uid: payload.sub,
      email: typeof payload.email === 'string' ? payload.email.slice(0, 320) : '',
      emailVerified: payload.email_verified === true,
      name: typeof payload.name === 'string' ? payload.name.slice(0, 64) : '',
    };
  };

  type AuthedRequest = express.Request & { authUser?: VerifiedFirebaseUser };

  const requireFirebaseAuth: express.RequestHandler = async (req, res, next) => {
    const rawAuth = typeof req.headers.authorization === 'string' ? req.headers.authorization.trim() : '';
    const match = rawAuth.match(/^Bearer\s+(.+)$/i);
    if (!match || !match[1]) {
      res.status(401).json({ ok: false, code: 'missing_token', error: 'กรุณาเข้าสู่ระบบก่อนดำเนินการ (missing Bearer token)' });
      return;
    }
    try {
      (req as AuthedRequest).authUser = await verifyFirebaseIdToken(match[1].trim());
      next();
    } catch {
      res.status(401).json({ ok: false, code: 'invalid_token', error: 'โทเค็นการเข้าสู่ระบบไม่ถูกต้องหรือหมดอายุ กรุณาลองเข้าสู่ระบบใหม่' });
    }
  };

  const defaultSqlitePath = path.resolve(process.cwd(), 'data', 'aetherknight.db');
  const envSqlitePath = (process.env.SQLITE_DB_PATH || '').trim();
  const SQLITE_DB_PATH = envSqlitePath ? path.resolve(envSqlitePath) : defaultSqlitePath;
  const SQLITE_BACKUP_DIR = path.resolve(path.dirname(SQLITE_DB_PATH), 'backups');
  fs.mkdirSync(path.dirname(SQLITE_DB_PATH), { recursive: true });
  fs.mkdirSync(SQLITE_BACKUP_DIR, { recursive: true });

  const sqliteDb = new DatabaseSync(SQLITE_DB_PATH);
  sqliteDb.exec('PRAGMA journal_mode = WAL;');
  sqliteDb.exec('PRAGMA foreign_keys = ON;');
  sqliteDb.exec('PRAGMA busy_timeout = 5000;');
  sqliteDb.exec(`
    CREATE TABLE IF NOT EXISTS users (
      uid TEXT PRIMARY KEY,
      email TEXT NOT NULL DEFAULT '',
      display_name TEXT NOT NULL DEFAULT '',
      active_slot_id TEXT,
      cash INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS characters (
      uid TEXT NOT NULL,
      slot_id TEXT NOT NULL CHECK(slot_id IN ('slot_1', 'slot_2', 'slot_3', 'slot_4')),
      character_class TEXT NOT NULL CHECK(character_class IN ('knight', 'elf', 'mage', 'assassin')),
      display_name TEXT NOT NULL,
      character_name_locked INTEGER NOT NULL DEFAULT 1,
      level INTEGER NOT NULL DEFAULT 1,
      save_revision INTEGER NOT NULL DEFAULT 0,
      data_json TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (uid, slot_id),
      FOREIGN KEY (uid) REFERENCES users(uid) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS character_names (
      normalized_name TEXT PRIMARY KEY,
      name_key TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      owner_uid TEXT NOT NULL,
      slot_id TEXT NOT NULL CHECK(slot_id IN ('slot_1', 'slot_2', 'slot_3', 'slot_4')),
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY (owner_uid) REFERENCES users(uid) ON DELETE CASCADE
    );
  `);

  const normalizeDbCharName = (raw: string): string =>
    raw.replace(/\s+/g, ' ').trim().toLowerCase();

  const encodeDbNameKey = (raw: string): string => {
    const normalized = normalizeDbCharName(raw);
    const buf = Buffer.from(normalized, 'utf8');
    return `n_${buf.toString('hex')}`;
  };

  const clampDbInt = (val: unknown, fallback: number, min: number, max: number): number => {
    const n = typeof val === 'number' ? val : Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, Math.round(n)));
  };

  const runSqliteTx = <T,>(fn: () => T): T => {
    sqliteDb.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      sqliteDb.exec('COMMIT');
      return result;
    } catch (err) {
      try {
        sqliteDb.exec('ROLLBACK');
      } catch {
        // Ignore rollback failure
      }
      throw err;
    }
  };

  interface DbUserRow {
    uid: string;
    email: string;
    display_name: string;
    active_slot_id: string | null;
    cash: number;
    created_at: number;
    updated_at: number;
  }

  interface DbCharacterRow {
    uid: string;
    slot_id: string;
    character_class: string;
    display_name: string;
    character_name_locked: number;
    level: number;
    save_revision: number;
    data_json: string;
    created_at: number;
    updated_at: number;
  }

  interface DbNameRow {
    normalized_name: string;
    name_key: string;
    display_name: string;
    owner_uid: string;
    slot_id: string;
    created_at: number;
    updated_at: number;
  }

  const stmtGetUser = sqliteDb.prepare('SELECT * FROM users WHERE uid = ?');
  const stmtUpsertUser = sqliteDb.prepare(`
    INSERT INTO users (uid, email, display_name, active_slot_id, cash, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(uid) DO UPDATE SET
      email = CASE WHEN excluded.email <> '' THEN excluded.email ELSE users.email END,
      display_name = CASE WHEN excluded.display_name <> '' THEN excluded.display_name ELSE users.display_name END,
      updated_at = excluded.updated_at
  `);
  const stmtUpdateUserActiveSlot = sqliteDb.prepare(
    'UPDATE users SET active_slot_id = ?, updated_at = ? WHERE uid = ?',
  );
  const stmtUpdateUserCash = sqliteDb.prepare(
    'UPDATE users SET cash = ?, updated_at = ? WHERE uid = ?',
  );
  const stmtListUserCharacters = sqliteDb.prepare(
    'SELECT * FROM characters WHERE uid = ? ORDER BY slot_id ASC',
  );
  const stmtGetCharacter = sqliteDb.prepare(
    'SELECT * FROM characters WHERE uid = ? AND slot_id = ?',
  );
  const stmtInsertCharacter = sqliteDb.prepare(`
    INSERT INTO characters (
      uid, slot_id, character_class, display_name, character_name_locked,
      level, save_revision, data_json, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const stmtUpdateCharacter = sqliteDb.prepare(`
    UPDATE characters SET
      display_name = ?,
      character_name_locked = ?,
      level = ?,
      save_revision = ?,
      data_json = ?,
      updated_at = ?
    WHERE uid = ? AND slot_id = ?
  `);
  const stmtDeleteCharacter = sqliteDb.prepare(
    'DELETE FROM characters WHERE uid = ? AND slot_id = ?',
  );
  const stmtDeleteAllUserCharacters = sqliteDb.prepare(
    'DELETE FROM characters WHERE uid = ?',
  );
  const stmtGetNameByNormalized = sqliteDb.prepare(
    'SELECT * FROM character_names WHERE normalized_name = ?',
  );
  const stmtUpsertName = sqliteDb.prepare(`
    INSERT INTO character_names (normalized_name, name_key, display_name, owner_uid, slot_id, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(normalized_name) DO UPDATE SET
      name_key = excluded.name_key,
      display_name = excluded.display_name,
      owner_uid = excluded.owner_uid,
      slot_id = excluded.slot_id,
      updated_at = excluded.updated_at
  `);
  const stmtDeleteNamesByOwnerSlot = sqliteDb.prepare(
    'DELETE FROM character_names WHERE owner_uid = ? AND slot_id = ?',
  );
  const stmtDeleteAllNamesByOwner = sqliteDb.prepare(
    'DELETE FROM character_names WHERE owner_uid = ?',
  );
  const stmtDeleteNameByNormalized = sqliteDb.prepare(
    'DELETE FROM character_names WHERE normalized_name = ?',
  );
  const stmtCountUsers = sqliteDb.prepare('SELECT COUNT(*) AS cnt FROM users');
  const stmtCountCharacters = sqliteDb.prepare('SELECT COUNT(*) AS cnt FROM characters');
  const stmtCountNames = sqliteDb.prepare('SELECT COUNT(*) AS cnt FROM character_names');

  const ensureDbUser = (authUser: VerifiedFirebaseUser, nowMs: number): DbUserRow => {
    const safeName = sanitizeSafeCharacterName(
      authUser.name || authUser.email.split('@')[0] || 'Knight',
      'Knight',
      48,
      { allowGm: isSuperGmEmail(authUser.email) },
    );
    stmtUpsertUser.run(authUser.uid, authUser.email, safeName, null, 0, nowMs, nowMs);
    return stmtGetUser.get(authUser.uid) as unknown as DbUserRow;
  };

  const parseCharacterRow = (row: DbCharacterRow, cashFallback: number): Record<string, unknown> => {
    let parsed: Record<string, unknown> = {};
    try {
      const raw = JSON.parse(row.data_json);
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        parsed = raw as Record<string, unknown>;
      }
    } catch {
      parsed = {};
    }
    return {
      ...parsed,
      userId: row.uid,
      slotId: row.slot_id,
      characterClass: row.character_class,
      displayName: row.display_name,
      characterNameLocked: Boolean(row.character_name_locked),
      level: row.level,
      cash: cashFallback,
      saveRevision: row.save_revision,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  };

  const getSqliteCounts = () => {
    const users = Number((stmtCountUsers.get() as { cnt?: number } | undefined)?.cnt ?? 0);
    const characters = Number((stmtCountCharacters.get() as { cnt?: number } | undefined)?.cnt ?? 0);
    const names = Number((stmtCountNames.get() as { cnt?: number } | undefined)?.cnt ?? 0);
    return { users, characters, names };
  };

  const backupSqliteDatabase = (requestedName?: string): { backupPath: string; sizeBytes: number; counts: ReturnType<typeof getSqliteCounts> } => {
    fs.mkdirSync(SQLITE_BACKUP_DIR, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const cleanInput = (requestedName || '').trim();
    const safeFileName = cleanInput
      ? `${cleanInput.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.db$/i, '')}.db`
      : `aetherknight-${stamp}.db`;
    const resolvedTarget = path.resolve(SQLITE_BACKUP_DIR, safeFileName);
    if (!resolvedTarget.startsWith(SQLITE_BACKUP_DIR + path.sep)) {
      throw new Error('Invalid backup file path');
    }
    if (fs.existsSync(resolvedTarget)) {
      fs.unlinkSync(resolvedTarget);
    }
    const escapedTarget = resolvedTarget.replace(/'/g, "''");
    try {
      sqliteDb.exec(`VACUUM INTO '${escapedTarget}'`);
    } catch {
      sqliteDb.exec('PRAGMA wal_checkpoint(FULL);');
      fs.copyFileSync(SQLITE_DB_PATH, resolvedTarget);
    }
    const stat = fs.statSync(resolvedTarget);
    return { backupPath: resolvedTarget, sizeBytes: stat.size, counts: getSqliteCounts() };
  };

  class HttpApiError extends Error {
    readonly status: number;
    readonly code: string;
    constructor(status: number, code: string, message: string) {
      super(message);
      this.status = status;
      this.code = code;
    }
  }

  console.log(`[SQLite] Initialized clean database at ${SQLITE_DB_PATH}`);

  // GET /api/account — Load account cash and bonusCash
  app.get('/api/account', requireFirebaseAuth, (req, res) => {
    applyNoStoreHeaders(res);
    const authUser = (req as AuthedRequest).authUser!;
    const nowMs = Date.now();
    try {
      const userRow = ensureDbUser(authUser, nowMs);
      res.json({
        ok: true,
        user: {
          uid: userRow.uid,
          email: userRow.email,
          displayName: userRow.display_name,
          activeSlotId: userRow.active_slot_id,
          cash: userRow.cash,
          bonusCash: 0,
        },
        serverTime: nowMs,
      });
    } catch (err) {
      console.error('[SQLite] GET /api/account error:', err);
      res.status(500).json({ ok: false, code: 'db_error', error: 'ไม่สามารถอ่านข้อมูลบัญชีได้' });
    }
  });

  // POST /api/account/cash-delta — Apply delta to account cash / bonusCash
  app.post('/api/account/cash-delta', requireFirebaseAuth, (req, res) => {
    applyNoStoreHeaders(res);
    const authUser = (req as AuthedRequest).authUser!;
    const nowMs = Date.now();
    const rawDelta = Number(req.body?.delta ?? 0);
    const delta = Number.isFinite(rawDelta) ? Math.round(rawDelta) : 0;
    try {
      const updatedCash = runSqliteTx(() => {
        const userRow = ensureDbUser(authUser, nowMs);
        const nextCash = Math.max(0, userRow.cash + delta);
        stmtUpdateUserCash.run(nextCash, nowMs, authUser.uid);
        return nextCash;
      });
      res.json({
        ok: true,
        cash: updatedCash,
        bonusCash: 0,
        delta,
        bonusDelta: 0,
        serverTime: nowMs,
      });
    } catch (err) {
      console.error('[SQLite] POST /api/account/cash-delta error:', err);
      res.status(500).json({ ok: false, code: 'db_error', error: 'ไม่สามารถปรับยอดเงินแคชได้' });
    }
  });

  // GET /api/characters — Load all slots (1-4) and account metadata for signed-in user
  app.get('/api/characters', requireFirebaseAuth, (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const authUser = (req as AuthedRequest).authUser!;
    const nowMs = Date.now();
    try {
      const userRow = ensureDbUser(authUser, nowMs);
      const charRows = stmtListUserCharacters.all(authUser.uid) as unknown as DbCharacterRow[];
      const slots: Record<string, Record<string, unknown>> = {};
      for (const row of charRows) {
        if (VALID_SLOT_IDS.has(row.slot_id)) {
          slots[row.slot_id] = parseCharacterRow(row, userRow.cash);
        }
      }
      const activeSlotId =
        userRow.active_slot_id && slots[userRow.active_slot_id]
          ? userRow.active_slot_id
          : (Object.keys(slots)[0] ?? null);
      res.json({
        ok: true,
        user: {
          uid: userRow.uid,
          email: userRow.email,
          displayName: userRow.display_name,
          activeSlotId,
          cash: userRow.cash,
        },
        slots,
        activeSlotId,
        serverTime: nowMs,
      });
    } catch (err) {
      console.error('[SQLite] GET /api/characters error:', err);
      res.status(500).json({ ok: false, code: 'db_error', error: 'ไม่สามารถอ่านข้อมูลตัวละครจากฐานข้อมูลได้' });
    }
  });

  // GET /api/characters/check-name?name=...
  app.get('/api/characters/check-name', requireFirebaseAuth, (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const authUser = (req as AuthedRequest).authUser!;
    const rawName = typeof req.query.name === 'string' ? req.query.name : '';
    const check = validateCharacterName(rawName, {
      minLength: 2,
      maxLength: 24,
      allowGm: isSuperGmEmail(authUser.email),
    });
    if (!check.ok) {
      res.json({ ok: true, available: false, reason: check.reason });
      return;
    }
    const normalized = normalizeDbCharName(check.cleanName);
    const existing = stmtGetNameByNormalized.get(normalized) as unknown as DbNameRow | undefined;
    if (existing) {
      if (existing.owner_uid === authUser.uid) {
        const ownChar = stmtGetCharacter.get(authUser.uid, existing.slot_id) as unknown as DbCharacterRow | undefined;
        if (!ownChar) {
          res.json({ ok: true, available: true, cleanName: check.cleanName });
          return;
        }
      }
      res.json({
        ok: true,
        available: false,
        cleanName: check.cleanName,
        reason: `ชื่อตัวละคร "${check.cleanName}" ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น`,
      });
      return;
    }
    res.json({ ok: true, available: true, cleanName: check.cleanName });
  });

  // PUT /api/characters/meta/active-slot
  app.put('/api/characters/meta/active-slot', requireFirebaseAuth, (req, res) => {
    const authUser = (req as AuthedRequest).authUser!;
    const slotId = typeof req.body?.slotId === 'string' ? req.body.slotId : '';
    if (!VALID_SLOT_IDS.has(slotId)) {
      res.status(400).json({ ok: false, code: 'invalid_slot', error: 'สล็อตตัวละครไม่ถูกต้อง' });
      return;
    }
    const nowMs = Date.now();
    try {
      ensureDbUser(authUser, nowMs);
      stmtUpdateUserActiveSlot.run(slotId, nowMs, authUser.uid);
      res.json({ ok: true, activeSlotId: slotId, serverTime: nowMs });
    } catch (err) {
      console.error('[SQLite] PUT /api/characters/meta/active-slot error:', err);
      res.status(500).json({ ok: false, code: 'db_error', error: 'ไม่สามารถอัปเดตสล็อตที่เลือกได้' });
    }
  });

  // PUT /api/characters/meta/cash
  app.put('/api/characters/meta/cash', requireFirebaseAuth, (req, res) => {
    const authUser = (req as AuthedRequest).authUser!;
    const rawCash = req.body?.cash;
    if (typeof rawCash !== 'number' || !Number.isFinite(rawCash)) {
      res.status(400).json({ ok: false, code: 'invalid_cash', error: 'จำนวน Cash ไม่ถูกต้อง' });
      return;
    }
    const clampedCash = clampDbInt(rawCash, 0, 0, 100_000_000);
    const nowMs = Date.now();
    try {
      runSqliteTx(() => {
        ensureDbUser(authUser, nowMs);
        stmtUpdateUserCash.run(clampedCash, nowMs, authUser.uid);
      });
      res.json({ ok: true, cash: clampedCash, serverTime: nowMs });
    } catch (err) {
      console.error('[SQLite] PUT /api/characters/meta/cash error:', err);
      res.status(500).json({ ok: false, code: 'db_error', error: 'ไม่สามารถบันทึกยอด Cash ได้' });
    }
  });

  // POST /api/characters/wipe — Clear all characters & reserved names for signed-in account (preserving cash)
  app.post('/api/characters/wipe', requireFirebaseAuth, (req, res) => {
    const authUser = (req as AuthedRequest).authUser!;
    const nowMs = Date.now();
    try {
      const result = runSqliteTx(() => {
        const userRow = ensureDbUser(authUser, nowMs);
        const info = stmtDeleteAllUserCharacters.run(authUser.uid);
        stmtDeleteAllNamesByOwner.run(authUser.uid);
        stmtUpdateUserActiveSlot.run(null, nowMs, authUser.uid);
        return { cash: userRow.cash, deletedCount: Number(info.changes ?? 0) };
      });
      res.json({ ok: true, ...result, serverTime: nowMs });
    } catch (err) {
      console.error('[SQLite] POST /api/characters/wipe error:', err);
      res.status(500).json({ ok: false, code: 'db_error', error: 'ไม่สามารถล้างข้อมูลตัวละครได้' });
    }
  });

  // GET /api/characters/:slotId
  app.get('/api/characters/:slotId', requireFirebaseAuth, (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const authUser = (req as AuthedRequest).authUser!;
    const slotId = req.params.slotId;
    if (!VALID_SLOT_IDS.has(slotId)) {
      res.status(400).json({ ok: false, code: 'invalid_slot', error: 'สล็อตตัวละครไม่ถูกต้อง (รองรับ slot_1 ถึง slot_4)' });
      return;
    }
    const nowMs = Date.now();
    try {
      const userRow = ensureDbUser(authUser, nowMs);
      const row = stmtGetCharacter.get(authUser.uid, slotId) as unknown as DbCharacterRow | undefined;
      res.json({
        ok: true,
        slotId,
        character: row ? parseCharacterRow(row, userRow.cash) : null,
        cash: userRow.cash,
        serverTime: nowMs,
      });
    } catch (err) {
      console.error('[SQLite] GET /api/characters/:slotId error:', err);
      res.status(500).json({ ok: false, code: 'db_error', error: 'ไม่สามารถโหลดข้อมูลตัวละครได้' });
    }
  });

  // POST /api/characters — Create character + reserve unique name atomically in one transaction
  app.post('/api/characters', requireFirebaseAuth, (req, res) => {
    const authUser = (req as AuthedRequest).authUser!;
    const slotId = typeof req.body?.slotId === 'string' ? req.body.slotId : '';
    const characterClass = typeof req.body?.characterClass === 'string' ? req.body.characterClass : '';
    const rawDisplayName = typeof req.body?.displayName === 'string' ? req.body.displayName : '';
    const rawData =
      req.body?.data && typeof req.body.data === 'object' && !Array.isArray(req.body.data)
        ? (req.body.data as Record<string, unknown>)
        : {};

    if (!VALID_SLOT_IDS.has(slotId)) {
      res.status(400).json({ ok: false, code: 'invalid_slot', error: 'สล็อตตัวละครไม่ถูกต้อง (รองรับ slot_1 ถึง slot_4)' });
      return;
    }
    if (!VALID_CHARACTER_CLASSES.has(characterClass)) {
      res.status(400).json({ ok: false, code: 'invalid_class', error: 'อาชีพตัวละครไม่ถูกต้อง' });
      return;
    }
    const nameCheck = validateCharacterName(rawDisplayName, {
      minLength: 2,
      maxLength: 24,
      allowGm: isSuperGmEmail(authUser.email),
    });
    if (!nameCheck.ok) {
      res.status(400).json({ ok: false, code: 'invalid_name', error: nameCheck.reason });
      return;
    }

    const cleanName = nameCheck.cleanName;
    const normalizedName = normalizeDbCharName(cleanName);
    const nameKey = encodeDbNameKey(cleanName);
    const nowMs = Date.now();

    try {
      const created = runSqliteTx(() => {
        const userRow = ensureDbUser(authUser, nowMs);

        const existingSlot = stmtGetCharacter.get(authUser.uid, slotId) as unknown as DbCharacterRow | undefined;
        if (existingSlot) {
          throw new HttpApiError(409, 'slot_occupied', 'สล็อตตัวละครนี้ถูกใช้งานแล้ว');
        }

        const existingName = stmtGetNameByNormalized.get(normalizedName) as unknown as DbNameRow | undefined;
        if (existingName) {
          if (existingName.owner_uid !== authUser.uid) {
            throw new HttpApiError(
              409,
              'name_taken',
              `ชื่อตัวละคร "${cleanName}" ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น`,
            );
          }
          if (existingName.slot_id !== slotId) {
            const otherSlot = stmtGetCharacter.get(authUser.uid, existingName.slot_id) as unknown as DbCharacterRow | undefined;
            if (otherSlot) {
              throw new HttpApiError(
                409,
                'name_taken_own_slot',
                `ชื่อตัวละคร "${cleanName}" ถูกใช้งานในสล็อตอื่นของคุณแล้ว กรุณาตั้งชื่ออื่น`,
              );
            }
          }
          stmtDeleteNameByNormalized.run(normalizedName);
        }

        // Remove any orphaned name lock previously pointing at this empty slot for this user
        stmtDeleteNamesByOwnerSlot.run(authUser.uid, slotId);

        const level = clampDbInt(rawData.level, 1, 1, 100);
        const saveRevision = clampDbInt(rawData.saveRevision, 1, 0, 1_000_000_000);
        const payloadObj: Record<string, unknown> = {
          ...rawData,
          userId: authUser.uid,
          slotId,
          characterClass,
          displayName: cleanName,
          characterNameLocked: true,
          level,
          cash: userRow.cash,
          saveRevision,
          createdAt: nowMs,
          updatedAt: nowMs,
        };
        const dataJson = JSON.stringify(payloadObj);
        if (Buffer.byteLength(dataJson, 'utf8') > 1_000_000) {
          throw new HttpApiError(413, 'payload_too_large', 'ขนาดข้อมูลตัวละครใหญ่เกินกำหนด');
        }

        stmtUpsertName.run(normalizedName, nameKey, cleanName, authUser.uid, slotId, nowMs, nowMs);
        stmtInsertCharacter.run(
          authUser.uid,
          slotId,
          characterClass,
          cleanName,
          1,
          level,
          saveRevision,
          dataJson,
          nowMs,
          nowMs,
        );
        stmtUpdateUserActiveSlot.run(slotId, nowMs, authUser.uid);

        return { character: payloadObj, cash: userRow.cash, revision: saveRevision };
      });

      res.status(201).json({
        ok: true,
        slotId,
        character: created.character,
        cash: created.cash,
        revision: created.revision,
        serverTime: nowMs,
      });
    } catch (err) {
      if (err instanceof HttpApiError) {
        res.status(err.status).json({ ok: false, code: err.code, error: err.message });
        return;
      }
      const msg = err instanceof Error ? err.message : String(err ?? '');
      if (msg.toLowerCase().includes('unique')) {
        res.status(409).json({
          ok: false,
          code: 'name_taken',
          error: `ชื่อตัวละคร "${cleanName}" ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น`,
        });
        return;
      }
      console.error('[SQLite] POST /api/characters error:', err);
      res.status(500).json({ ok: false, code: 'db_error', error: 'ไม่สามารถสร้างตัวละครบนฐานข้อมูล XVer ได้' });
    }
  });

  // PUT /api/characters/:slotId — Save/update character (and optionally lock/update name)
  app.put('/api/characters/:slotId', requireFirebaseAuth, (req, res) => {
    const authUser = (req as AuthedRequest).authUser!;
    const slotId = req.params.slotId;
    if (!VALID_SLOT_IDS.has(slotId)) {
      res.status(400).json({ ok: false, code: 'invalid_slot', error: 'สล็อตตัวละครไม่ถูกต้อง (รองรับ slot_1 ถึง slot_4)' });
      return;
    }
    const rawData =
      req.body?.data && typeof req.body.data === 'object' && !Array.isArray(req.body.data)
        ? (req.body.data as Record<string, unknown>)
        : null;
    if (!rawData) {
      res.status(400).json({ ok: false, code: 'invalid_payload', error: 'ข้อมูลตัวละครไม่ถูกต้อง' });
      return;
    }
    const preserveServerCash = req.body?.preserveServerCash === true;
    const lockNameRequested = req.body?.lockName === true;
    const setActive = req.body?.setActive === true;
    const requestedDisplayName =
      typeof req.body?.displayName === 'string'
        ? req.body.displayName
        : typeof rawData.displayName === 'string'
          ? rawData.displayName
          : '';
    const nowMs = Date.now();

    try {
      const updated = runSqliteTx(() => {
        const userRow = ensureDbUser(authUser, nowMs);
        const existing = stmtGetCharacter.get(authUser.uid, slotId) as unknown as DbCharacterRow | undefined;
        if (!existing) {
          throw new HttpApiError(404, 'slot_not_found', 'ไม่พบข้อมูลตัวละครในสล็อตนี้');
        }

        let nextDisplayName = existing.display_name;
        let nextNameLocked = existing.character_name_locked;

        if (lockNameRequested) {
          const nameCheck = validateCharacterName(requestedDisplayName, {
            minLength: 2,
            maxLength: 24,
            allowGm: isSuperGmEmail(authUser.email),
          });
          if (!nameCheck.ok) {
            throw new HttpApiError(400, 'invalid_name', nameCheck.reason);
          }
          const cleanName = nameCheck.cleanName;
          const normalizedName = normalizeDbCharName(cleanName);
          const nameKey = encodeDbNameKey(cleanName);
          const existingName = stmtGetNameByNormalized.get(normalizedName) as unknown as DbNameRow | undefined;
          if (existingName) {
            if (existingName.owner_uid !== authUser.uid) {
              throw new HttpApiError(
                409,
                'name_taken',
                `ชื่อตัวละคร "${cleanName}" ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น`,
              );
            }
            if (existingName.slot_id !== slotId) {
              const otherSlot = stmtGetCharacter.get(authUser.uid, existingName.slot_id) as unknown as DbCharacterRow | undefined;
              if (otherSlot) {
                throw new HttpApiError(
                  409,
                  'name_taken_own_slot',
                  `ชื่อตัวละคร "${cleanName}" ถูกใช้งานในสล็อตอื่นของคุณแล้ว กรุณาตั้งชื่ออื่น`,
                );
              }
            }
          }
          const oldNormalized = normalizeDbCharName(existing.display_name);
          if (oldNormalized !== normalizedName) {
            stmtDeleteNamesByOwnerSlot.run(authUser.uid, slotId);
          }
          stmtUpsertName.run(normalizedName, nameKey, cleanName, authUser.uid, slotId, nowMs, nowMs);
          nextDisplayName = cleanName;
          nextNameLocked = 1;
        }

        let nextCash = userRow.cash;
        if (!preserveServerCash && typeof rawData.cash === 'number' && Number.isFinite(rawData.cash)) {
          nextCash = clampDbInt(rawData.cash, userRow.cash, 0, 100_000_000);
          if (nextCash !== userRow.cash) {
            stmtUpdateUserCash.run(nextCash, nowMs, authUser.uid);
          }
        }

        let prevObj: Record<string, unknown> = {};
        try {
          const parsedPrev = JSON.parse(existing.data_json);
          if (parsedPrev && typeof parsedPrev === 'object' && !Array.isArray(parsedPrev)) {
            prevObj = parsedPrev as Record<string, unknown>;
          }
        } catch {
          prevObj = {};
        }

        const nextLevel = clampDbInt(rawData.level ?? existing.level, existing.level, 1, 100);
        const rawRev = clampDbInt(rawData.saveRevision ?? existing.save_revision, existing.save_revision, 0, 1_000_000_000);
        const nextRevision = Math.max(existing.save_revision, rawRev);

        const mergedObj: Record<string, unknown> = {
          ...prevObj,
          ...rawData,
          userId: authUser.uid,
          slotId,
          characterClass: existing.character_class,
          displayName: nextDisplayName,
          characterNameLocked: Boolean(nextNameLocked),
          level: nextLevel,
          cash: nextCash,
          saveRevision: nextRevision,
          createdAt: existing.created_at,
          updatedAt: nowMs,
        };
        const dataJson = JSON.stringify(mergedObj);
        if (Buffer.byteLength(dataJson, 'utf8') > 1_000_000) {
          throw new HttpApiError(413, 'payload_too_large', 'ขนาดข้อมูลตัวละครใหญ่เกินกำหนด');
        }

        stmtUpdateCharacter.run(
          nextDisplayName,
          nextNameLocked,
          nextLevel,
          nextRevision,
          dataJson,
          nowMs,
          authUser.uid,
          slotId,
        );
        if (setActive) {
          stmtUpdateUserActiveSlot.run(slotId, nowMs, authUser.uid);
        }

        return { character: mergedObj, cash: nextCash, revision: nextRevision };
      });

      res.json({
        ok: true,
        slotId,
        character: updated.character,
        cash: updated.cash,
        revision: updated.revision,
        serverTime: nowMs,
      });
    } catch (err) {
      if (err instanceof HttpApiError) {
        res.status(err.status).json({ ok: false, code: err.code, error: err.message });
        return;
      }
      const msg = err instanceof Error ? err.message : String(err ?? '');
      if (msg.toLowerCase().includes('unique')) {
        res.status(409).json({
          ok: false,
          code: 'name_taken',
          error: `ชื่อตัวละคร "${requestedDisplayName}" ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น`,
        });
        return;
      }
      console.error('[SQLite] PUT /api/characters/:slotId error:', err);
      res.status(500).json({ ok: false, code: 'db_error', error: 'ไม่สามารถบันทึกข้อมูลตัวละครบนฐานข้อมูล XVer ได้' });
    }
  });

  // PATCH /api/characters/:slotId — Partial patch update for character progress
  app.patch('/api/characters/:slotId', requireFirebaseAuth, (req, res) => {
    const authUser = (req as AuthedRequest).authUser!;
    const slotId = req.params.slotId;
    if (!VALID_SLOT_IDS.has(slotId)) {
      res.status(400).json({ ok: false, code: 'invalid_slot', error: 'สล็อตตัวละครไม่ถูกต้อง (รองรับ slot_1 ถึง slot_4)' });
      return;
    }
    const rawPatch = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const nowMs = Date.now();
    try {
      const updated = runSqliteTx(() => {
        const userRow = ensureDbUser(authUser, nowMs);
        const existing = stmtGetCharacter.get(authUser.uid, slotId) as unknown as DbCharacterRow | undefined;
        if (!existing) {
          throw new HttpApiError(404, 'character_not_found', 'ไม่พบตัวละครในสล็อตนี้');
        }

        let prevObj: Record<string, unknown> = {};
        try {
          const parsedPrev = JSON.parse(existing.data_json);
          if (parsedPrev && typeof parsedPrev === 'object' && !Array.isArray(parsedPrev)) {
            prevObj = parsedPrev as Record<string, unknown>;
          }
        } catch {
          prevObj = {};
        }

        const nextLevel = clampDbInt(rawPatch.level ?? existing.level, existing.level, 1, 100);
        const incomingPayload =
          rawPatch.payload && typeof rawPatch.payload === 'object' && !Array.isArray(rawPatch.payload)
            ? (rawPatch.payload as Record<string, unknown>)
            : rawPatch;

        const rawRev = clampDbInt(incomingPayload.saveRevision ?? existing.save_revision, existing.save_revision, 0, 1_000_000_000);
        const nextRevision = Math.max(existing.save_revision, rawRev);

        const mergedObj: Record<string, unknown> = {
          ...prevObj,
          ...incomingPayload,
          level: nextLevel,
          saveRevision: nextRevision,
          userId: authUser.uid,
          slotId,
          characterClass: existing.character_class,
          displayName: existing.display_name,
          updatedAt: nowMs,
        };
        const dataJson = JSON.stringify(mergedObj);
        if (Buffer.byteLength(dataJson, 'utf8') > 1_000_000) {
          throw new HttpApiError(413, 'payload_too_large', 'ขนาดข้อมูลตัวละครใหญ่เกินกำหนด');
        }

        stmtUpdateCharacter.run(
          existing.display_name,
          existing.character_name_locked,
          nextLevel,
          nextRevision,
          dataJson,
          nowMs,
          authUser.uid,
          slotId,
        );

        return { character: mergedObj, cash: userRow.cash, revision: nextRevision };
      });

      res.json({
        ok: true,
        slotId,
        character: updated.character,
        cash: updated.cash,
        revision: updated.revision,
        serverTime: nowMs,
      });
    } catch (err) {
      if (err instanceof HttpApiError) {
        res.status(err.status).json({ ok: false, code: err.code, error: err.message });
        return;
      }
      console.error('[SQLite] PATCH /api/characters/:slotId error:', err);
      res.status(500).json({ ok: false, code: 'db_error', error: 'ไม่สามารถอัปเดตความก้าวหน้าตัวละครได้' });
    }
  });

  // DELETE /api/characters/:slotId — Delete character and free its reserved name atomically
  app.delete('/api/characters/:slotId', requireFirebaseAuth, (req, res) => {
    const authUser = (req as AuthedRequest).authUser!;
    const slotId = req.params.slotId;
    if (!VALID_SLOT_IDS.has(slotId)) {
      res.status(400).json({ ok: false, code: 'invalid_slot', error: 'สล็อตตัวละครไม่ถูกต้อง (รองรับ slot_1 ถึง slot_4)' });
      return;
    }
    const nowMs = Date.now();
    try {
      const deleted = runSqliteTx(() => {
        const userRow = ensureDbUser(authUser, nowMs);
        const info = stmtDeleteCharacter.run(authUser.uid, slotId);
        stmtDeleteNamesByOwnerSlot.run(authUser.uid, slotId);
        if (userRow.active_slot_id === slotId) {
          const remaining = stmtListUserCharacters.all(authUser.uid) as unknown as DbCharacterRow[];
          const fallbackSlot = remaining[0]?.slot_id ?? null;
          stmtUpdateUserActiveSlot.run(fallbackSlot, nowMs, authUser.uid);
        }
        return Number(info.changes ?? 0) > 0;
      });
      res.json({ ok: true, slotId, deleted, serverTime: nowMs });
    } catch (err) {
      console.error('[SQLite] DELETE /api/characters/:slotId error:', err);
      res.status(500).json({ ok: false, code: 'db_error', error: 'ไม่สามารถลบตัวละครบนฐานข้อมูล XVer ได้' });
    }
  });

  // GET /api/dashboard — SQLite character & ranking stats for Website Dashboard / Leaderboard
  app.get('/api/dashboard', (req, res) => {
    applyNoStoreHeaders(res);
    const nowMs = Date.now();
    const rawClassParam =
      typeof req.query.class === 'string' ? req.query.class.trim().toLowerCase() : 'all';
    const classFilter =
      rawClassParam === 'knight' ||
      rawClassParam === 'elf' ||
      rawClassParam === 'mage' ||
      rawClassParam === 'assassin'
        ? rawClassParam
        : 'all';
    const parsedLimit = Number(req.query.limit ?? 20);
    const limit = Number.isFinite(parsedLimit)
      ? Math.max(1, Math.min(200, Math.round(parsedLimit)))
      : 20;

    try {
      const rows = sqliteDb
        .prepare(
          `SELECT c.uid, c.slot_id, c.character_class, c.display_name, c.level, c.data_json, c.updated_at, u.email
           FROM characters c
           LEFT JOIN users u ON u.uid = c.uid
           ORDER BY c.level DESC, c.updated_at ASC`,
        )
        .all() as Array<{
        uid: string;
        slot_id: string;
        character_class: string;
        display_name: string;
        level: number;
        data_json: string;
        updated_at: number;
        email?: string | null;
      }>;

      const excludedNames = new Set(['test', 'gm', 'admin', 'aomsin 1998', 'ออม']);
      const isExcludedChar = (
        name: string,
        email: string,
        guildName: string | null,
      ): boolean => {
        if (email && isSuperGmEmail(email)) return true;
        const lowerName = name.trim().toLowerCase();
        if (
          !lowerName ||
          excludedNames.has(lowerName) ||
          lowerName.includes('gm') ||
          lowerName.includes('test')
        ) {
          return true;
        }
        if (name.includes('ทีมงาน') || containsForbiddenGmName(name)) return true;
        if (guildName) {
          const gNorm = guildName.replace(/\s+/g, '').trim().toLowerCase();
          if (
            gNorm.includes('ทีมงาน') ||
            gNorm === 'gm' ||
            gNorm === 'staff' ||
            gNorm === 'admin' ||
            gNorm.includes('test')
          ) {
            return true;
          }
        }
        return false;
      };

      const classLabelMap: Record<
        'knight' | 'elf' | 'mage' | 'assassin',
        'Knight' | 'Elf' | 'Mage' | 'Assassin'
      > = {
        knight: 'Knight',
        elf: 'Elf',
        mage: 'Mage',
        assassin: 'Assassin',
      };

      const byClassBuckets: Record<
        'Knight' | 'Elf' | 'Mage' | 'Assassin',
        Array<Record<string, unknown>>
      > = {
        Knight: [],
        Elf: [],
        Mage: [],
        Assassin: [],
      };

      const allCharacters: Array<{
        entryId: string;
        uid: string;
        slotId: string;
        name: string;
        displayName: string;
        characterClass: 'knight' | 'elf' | 'mage' | 'assassin';
        className: 'Knight' | 'Elf' | 'Mage' | 'Assassin';
        level: number;
        exp: number;
        guildName: string | null;
      }> = [];

      for (const r of rows) {
        let payload: Record<string, unknown> = {};
        try {
          const parsed = JSON.parse(r.data_json) as unknown;
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            payload = parsed as Record<string, unknown>;
          }
        } catch {
          payload = {};
        }
        const clsLower = (r.character_class || '').trim().toLowerCase();
        if (
          clsLower !== 'knight' &&
          clsLower !== 'elf' &&
          clsLower !== 'mage' &&
          clsLower !== 'assassin'
        ) {
          continue;
        }
        const email = typeof r.email === 'string' ? r.email : '';
        const name = (r.display_name || '').trim();
        const rawGuildName = typeof payload.guildName === 'string' ? payload.guildName.trim() : '';
        const guildName = rawGuildName && rawGuildName !== '-' ? rawGuildName : null;
        if (isExcludedChar(name, email, guildName) || payload.isGm === true) {
          continue;
        }
        const expNum = Number(payload.exp ?? payload.totalExp ?? 0);
        const levelNum = Math.max(1, Math.round(Number(r.level) || 1));
        const validClass = clsLower as 'knight' | 'elf' | 'mage' | 'assassin';
        const classLabel = classLabelMap[validClass];
        const entry = {
          entryId: `${r.uid}_${r.slot_id}`,
          uid: r.uid,
          slotId: r.slot_id,
          name,
          displayName: name,
          characterClass: validClass,
          className: classLabel,
          level: levelNum,
          exp: Number.isFinite(expNum) ? Math.max(0, Math.round(expNum)) : 0,
          guildName,
        };
        allCharacters.push(entry);
        byClassBuckets[classLabel].push(entry);
      }

      allCharacters.sort((a, b) => (b.level !== a.level ? b.level - a.level : b.exp - a.exp));

      const filteredSource =
        classFilter === 'all'
          ? allCharacters
          : allCharacters.filter((c) => c.characterClass === classFilter);

      const rankings = filteredSource.slice(0, limit).map((c, idx) => ({
        ...c,
        rank: idx + 1,
      }));

      const byClass = {
        Knight: {
          count: byClassBuckets.Knight.length,
          rows: byClassBuckets.Knight.slice(0, limit).map((c, idx) => ({ ...c, rank: idx + 1 })),
        },
        Elf: {
          count: byClassBuckets.Elf.length,
          rows: byClassBuckets.Elf.slice(0, limit).map((c, idx) => ({ ...c, rank: idx + 1 })),
        },
        Mage: {
          count: byClassBuckets.Mage.length,
          rows: byClassBuckets.Mage.slice(0, limit).map((c, idx) => ({ ...c, rank: idx + 1 })),
        },
        Assassin: {
          count: byClassBuckets.Assassin.length,
          rows: byClassBuckets.Assassin.slice(0, limit).map((c, idx) => ({ ...c, rank: idx + 1 })),
        },
      };

      const guildRows = Array.from(guilds.values())
        .filter((g) => !isExcludedChar(g.name, '', g.name) && !isExcludedChar(g.leaderName, '', null))
        .map((g) => ({
          guildId: g.id,
          name: g.name,
          leaderName: g.leaderName,
          level: Math.max(1, Math.round(Number(g.level ?? 1))),
          memberCount: Array.isArray(g.members) ? g.members.length : 0,
          totalPower: Math.max(0, Math.round(Number(g.totalPoints ?? g.points ?? 0))),
        }))
        .sort((a, b) => {
          if (b.level !== a.level) return b.level - a.level;
          if (b.memberCount !== a.memberCount) return b.memberCount - a.memberCount;
          return b.totalPower - a.totalPower;
        })
        .map((g, idx) => ({ ...g, rank: idx + 1 }));

      const topChar = allCharacters[0] ?? null;
      const topGuild = guildRows[0] ?? null;

      res.json({
        ok: true,
        summary: {
          totalCharacters: allCharacters.length,
          guildCount: guildRows.length,
          maxLevel: topChar ? topChar.level : 0,
          topCharacterName: topChar ? topChar.name : null,
          topCharacterClass: topChar ? topChar.className : null,
          topGuildLevel: topGuild ? topGuild.level : 0,
          topGuildName: topGuild ? topGuild.name : null,
        },
        byClass,
        rankings,
        guilds: guildRows,
        serverTime: nowMs,
      });
    } catch (err) {
      console.error('[SQLite] GET /api/dashboard error:', err);
      res.status(500).json({ ok: false, code: 'db_error', error: 'ไม่สามารถโหลดข้อมูลแดชบอร์ดจาก SQLite ได้' });
    }
  });

  app.get('/api/version', (_req, res) => {
    applyNoStoreHeaders(res);
    res.json(readPublishedVersion());
  });

  app.use('/models', (req, res, next) => {
    if (req.path.endsWith('.glb')) {
      res.setHeader('Content-Type', 'model/gltf-binary');
      res.setHeader(
        'Cache-Control',
        isProd
          ? 'public, max-age=86400, stale-while-revalidate=604800'
          : 'public, max-age=3600, stale-while-revalidate=86400',
      );
    }
    next();
  });

  if (isProd) {
    app.use(
      express.static(distDir, {
        etag: true,
        lastModified: true,
        setHeaders(res, filePath) {
          const normalized = filePath.replace(/\\/g, '/');
          if (
            normalized.endsWith('/index.html') ||
            normalized.endsWith('/version.json') ||
            normalized.endsWith('/manifest.webmanifest')
          ) {
            applyNoStoreHeaders(res);
          } else if (normalized.includes('/assets/')) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (
            normalized.endsWith('.glb') ||
            normalized.endsWith('.webp') ||
            normalized.endsWith('.jpg') ||
            normalized.endsWith('.png') ||
            normalized.endsWith('.ico') ||
            normalized.endsWith('.mp3') ||
            normalized.endsWith('.ogg') ||
            normalized.endsWith('.woff2')
          ) {
            res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
          } else {
            res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
          }
        },
      }),
    );
    app.get('*', (_req, res) => {
      applyNoStoreHeaders(res);
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    if (fs.existsSync(publicDir)) {
      app.use(
        express.static(publicDir, {
          etag: true,
          lastModified: true,
          fallthrough: true,
          setHeaders(res, filePath) {
            const normalized = filePath.replace(/\\/g, '/');
            if (normalized.endsWith('/manifest.webmanifest')) {
              applyNoStoreHeaders(res);
            } else if (normalized.endsWith('.glb')) {
              res.setHeader('Content-Type', 'model/gltf-binary');
              res.setHeader('Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400');
            } else if (
              normalized.endsWith('.webp') ||
              normalized.endsWith('.jpg') ||
              normalized.endsWith('.png') ||
              normalized.endsWith('.mp3') ||
              normalized.endsWith('.ogg') ||
              normalized.endsWith('.woff2')
            ) {
              res.setHeader('Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400');
            }
          },
        }),
      );
    }
    const { createServer: createViteServer } = await import('vite');
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: !disableHmr,
      },
      appType: 'spa',
    });
    if (disableHmr) {
      app.use((req, res, next) => {
        const cleanPath = (req.url || '').split('?')[0];
        if (cleanPath.startsWith('/src/assets/')) {
          const origSetHeader = res.setHeader.bind(res);
          res.setHeader = ((name: string, value: number | string | ReadonlyArray<string>) => {
            if (name.toLowerCase() === 'cache-control') {
              return origSetHeader(name, 'public, max-age=3600');
            }
            return origSetHeader(name, value);
          }) as typeof res.setHeader;
        } else if (cleanPath.startsWith('/src/')) {
          const origSetHeader = res.setHeader.bind(res);
          res.setHeader = ((name: string, value: number | string | ReadonlyArray<string>) => {
            if (name.toLowerCase() === 'cache-control') {
              return origSetHeader(name, 'private, max-age=5');
            }
            return origSetHeader(name, value);
          }) as typeof res.setHeader;
        }
        next();
      });
    }
    app.use(vite.middlewares);
  }

  const server = http.createServer(app);
  // Keep HTTP sockets open past upstream Cloud Run/GCP LB idle timeouts to avoid mid-stream resets
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
  server.requestTimeout = 300_000;
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    verifyClient: (info, done) => {
      const origin = info.origin || (typeof info.req.headers.origin === 'string' ? info.req.headers.origin : '');
      if (!origin || isOriginAllowed(origin, info.req.headers.host, info.req.headers['x-forwarded-host'])) {
        done(true);
        return;
      }
      done(false, 403, 'Origin not allowed');
    },
  });

  wss.on('connection', (ws) => {
    const connId = `p_${Date.now().toString(36)}_${nextPlayerSeq++}`;
    const conn: ClientConn = {
      id: connId,
      ws,
      player: null,
      lastChatAt: 0,
      lastSeenAt: Date.now(),
      isAlive: true,
    };
    clients.set(connId, conn);

    ws.on('pong', () => {
      conn.isAlive = true;
      conn.lastSeenAt = Date.now();
    });

    ws.on('message', (rawBuf) => {
      conn.isAlive = true;
      conn.lastSeenAt = Date.now();
      let msg: ClientToServerMessage;
      try {
        msg = JSON.parse(rawBuf.toString()) as ClientToServerMessage;
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object') return;

      if (msg.type === 'ping') {
        sendToClient(ws, { type: 'pong', t: msg.t, serverTime: Date.now() });
        return;
      }

      if (msg.type === 'join_world') {
        if (serverMaintenanceMode) {
          sendToClient(ws, {
            type: 'social_notice',
            ok: false,
            text: 'เซิร์ฟเวอร์กำลังปิดปรับปรุงชั่วคราว กรุณาลองใหม่ภายหลัง',
          });
          try {
            ws.close(4001, 'Server maintenance');
          } catch {
            // ignore close error
          }
          return;
        }
        const identity = extractClientIdentity(msg.player ?? {});
        if (identity.accountUid) conn.accountUid = identity.accountUid;
        if (identity.slotId) conn.slotId = identity.slotId;

        // Clean up any stale lingering socket for the same account+slot and migrate party/solo dungeon state smoothly
        if (conn.accountUid) {
          for (const [otherId, other] of clients.entries()) {
            if (otherId === conn.id) continue;
            if (
              other.accountUid === conn.accountUid &&
              (!conn.slotId || !other.slotId || other.slotId === conn.slotId)
            ) {
              const otherPrevPlayer = other.player;
              const otherPrevInstanceKey = otherPrevPlayer
                ? getClientInstanceKey(other, otherPrevPlayer.mapId)
                : 'public';
              if (other.soloDungeonRuns) {
                for (const [mId, run] of Object.entries(other.soloDungeonRuns)) {
                  if (Date.now() < run.endsAt) {
                    saveSoloDungeonRunForClient(conn, mId, run);
                  }
                }
              }
              if (other.tradeId) {
                cancelActiveTradeForClient(
                  other,
                  'disconnected',
                  'คู่ค้าเข้าสู่ระบบซ้อน ระบบยกเลิกการเทรดอัตโนมัติแล้ว',
                );
              }
              if (other.pvpMatchId) {
                const match = pvpMatches.get(other.pvpMatchId);
                if (match) {
                  const winnerId = match.playerA === other.id ? match.playerB : match.playerA;
                  endPvpMatch(match.id, winnerId, 'disconnect');
                }
              }
              if (other.partyId) {
                const existingParty = parties.get(other.partyId);
                if (existingParty) {
                  const matchedMember = existingParty.members.find((m) => m.id === other.id);
                  if (matchedMember) {
                    matchedMember.id = conn.id;
                    matchedMember.online = true;
                    matchedMember.offlineSince = undefined;
                    matchedMember.disconnectKickAt = undefined;
                  }
                  if (existingParty.leaderId === other.id) {
                    existingParty.leaderId = conn.id;
                  }
                  existingParty.lootFairQueue = existingParty.lootFairQueue.map((id) =>
                    id === other.id ? conn.id : id,
                  );
                  conn.partyId = existingParty.id;
                  refreshPartyMemberIds(existingParty);
                }
                other.partyId = undefined;
                if (other.player) other.player.partyId = undefined;
              }
              if (other.guildId) {
                const gId = other.guildId;
                other.guildId = undefined;
                clients.delete(otherId);
                syncGuildToMembers(gId);
              } else {
                clients.delete(otherId);
              }
              if (otherPrevPlayer) {
                broadcastToInstance(
                  otherPrevPlayer.mapId,
                  otherPrevInstanceKey,
                  { type: 'player_left', playerId: otherId },
                  conn.id,
                );
              }
              try {
                other.ws.terminate();
              } catch {
                // ignore socket teardown error
              }
            }
          }
        }

        const cleanPlayer = sanitizePlayerState(connId, msg.player ?? {});
        const firstJoin = !conn.player;
        conn.player = cleanPlayer;
        if (conn.partyId) {
          conn.player.partyId = conn.partyId;
        }
        hydrateSoloDungeonRunsForClient(conn);
        if (cleanPlayer.guildId && guilds.has(cleanPlayer.guildId)) {
          const existingGuild = guilds.get(cleanPlayer.guildId)!;
          const matchedMember = existingGuild.members.find(
            (m) =>
              (conn.accountUid &&
                m.uid === conn.accountUid &&
                (!conn.slotId || !m.slotId || m.slotId === conn.slotId)) ||
              m.name === cleanPlayer.name,
          );
          if (matchedMember) {
            matchedMember.id = conn.id;
            if (conn.accountUid) matchedMember.uid = conn.accountUid;
            if (conn.slotId) matchedMember.slotId = conn.slotId;
            conn.guildId = existingGuild.id;
            conn.player.guildId = existingGuild.id;
            conn.player.guildName = existingGuild.name;
            conn.player.guildRole = matchedMember.role;
          }
        }
        if (conn.guildId) {
          syncGuildToMembers(conn.guildId);
        }
        if (conn.partyId && parties.has(conn.partyId)) {
          syncPartyToMembers(conn.partyId);
        } else {
          tryReattachPlayerToParty(conn);
        }
        const joinTimer = ensureDungeonTimerForClient(conn, cleanPlayer.mapId, Date.now(), {
          resetSoloOnMapEnter: false,
        });
        sendWorldInit(conn, cleanPlayer.mapId);
        if (joinTimer.timer) {
          sendToClient(conn.ws, {
            type: 'dungeon_timer_sync',
            timer: joinTimer.timer,
            joinedMidRun: joinTimer.joinedMidRun,
          });
        }
        if (firstJoin) {
          emitSystemChat(
            `อัศวิน ${cleanPlayer.name} (Lv.${cleanPlayer.level}) เข้าสู่โลกแห่งเอเธอร์แล้ว`,
            cleanPlayer.mapId,
          );
        }
        return;
      }

      if (!conn.player) return;

      if (msg.type === 'switch_map') {
        if (conn.tradeId) {
          cancelActiveTradeForClient(conn, 'map_changed', 'มีการเปลี่ยนแผนที่ ระบบยกเลิกการเทรดอัตโนมัติแล้ว');
        }
        const prevMapId = conn.player.mapId;
        const prevInstanceKey = getClientInstanceKey(conn, prevMapId);
        const nextMapId = WORLD_MAPS_REGISTRY[msg.mapId] ? msg.mapId : ACTIVE_MAP_ID;
        if (prevMapId !== nextMapId) {
          broadcastToInstance(prevMapId, prevInstanceKey, { type: 'player_left', playerId: conn.id }, conn.id);
        }
        conn.player.mapId = nextMapId;
        conn.player.x = clampFinite(msg.x, 0, -400, 400);
        conn.player.y = clampFinite(msg.y, 0, -40, 200);
        conn.player.z = clampFinite(msg.z, 12, -400, 400);
        conn.player.yaw = clampFinite(msg.yaw, Math.PI, -Math.PI * 4, Math.PI * 4);
        if (prevMapId !== nextMapId && isDungeonMap(prevMapId)) {
          clearSoloDungeonRunForClient(conn, prevMapId);
          if (conn.partyId) {
            cleanupPartyDungeonRunsIfEmpty(parties.get(conn.partyId), prevMapId);
          }
        }
        const timerInfo = ensureDungeonTimerForClient(conn, nextMapId, Date.now(), {
          resetSoloOnMapEnter: prevMapId !== nextMapId,
        });
        sendWorldInit(conn, nextMapId);
        if (timerInfo.timer) {
          sendToClient(conn.ws, {
            type: 'dungeon_timer_sync',
            timer: timerInfo.timer,
            joinedMidRun: timerInfo.joinedMidRun,
          });
        }
        if (conn.partyId && parties.has(conn.partyId)) {
          syncPartyToMembers(conn.partyId);
        }
        return;
      }

      if (msg.type === 'player_state') {
        const identity = extractClientIdentity(msg.player ?? {});
        if (identity.accountUid) conn.accountUid = identity.accountUid;
        if (identity.slotId) conn.slotId = identity.slotId;
        const prevMapId = conn.player.mapId;
        const prevInstanceKey = getClientInstanceKey(conn, prevMapId);
        const nextPlayer = sanitizePlayerState(conn.id, msg.player ?? {}, prevMapId);
        nextPlayer.partyId = conn.partyId;
        if (conn.guildId && guilds.has(conn.guildId)) {
          const g = guilds.get(conn.guildId)!;
          nextPlayer.guildId = g.id;
          nextPlayer.guildName = g.name;
          nextPlayer.guildRole =
            g.members.find((m) => m.id === conn.id)?.role ??
            (g.leaderId === conn.id ? 'leader' : 'member');
        }
        nextPlayer.inPvp = Boolean(conn.pvpMatchId);
        conn.player = nextPlayer;
        if (prevMapId !== nextPlayer.mapId) {
          broadcastToInstance(prevMapId, prevInstanceKey, { type: 'player_left', playerId: conn.id }, conn.id);
          if (isDungeonMap(prevMapId)) {
            clearSoloDungeonRunForClient(conn, prevMapId);
            if (conn.partyId) {
              cleanupPartyDungeonRunsIfEmpty(parties.get(conn.partyId), prevMapId);
            }
          }
          if (isDungeonMap(nextPlayer.mapId)) {
            const timerInfo = ensureDungeonTimerForClient(conn, nextPlayer.mapId, Date.now(), {
              resetSoloOnMapEnter: true,
            });
            sendWorldInit(conn, nextPlayer.mapId);
            if (timerInfo.timer) {
              sendToClient(conn.ws, {
                type: 'dungeon_timer_sync',
                timer: timerInfo.timer,
                joinedMidRun: timerInfo.joinedMidRun,
              });
            }
          }
        }
        if (nextPlayer.isDead && conn.tradeId) {
          cancelActiveTradeForClient(conn, 'dead', 'ตัวละครเสียชีวิต ระบบยกเลิกการเทรดอัตโนมัติแล้ว');
        }
        if (conn.partyId && parties.has(conn.partyId)) {
          syncPartyToMembers(conn.partyId);
        }
        return;
      }

      if (msg.type === 'trade_sync_inventory') {
        // Freeze server-held inventory snapshot while an active trade escrow is open
        if (conn.tradeId) return;
        conn.inventory = sanitizeInventorySyncPayload(msg.inventory);
        return;
      }

      if (msg.type === 'social:request') {
        const ref = typeof msg.targetUid === 'string' && msg.targetUid ? msg.targetUid : msg.targetId ?? '';
        handleSocialRequest(conn, msg.kind, ref, msg.targetId);
        return;
      }

      if (msg.type === 'social:respond') {
        handleSocialRespond(conn, msg.requestId, Boolean(msg.accept), msg.fromId, msg.guildId);
        return;
      }

      if (msg.type === 'social:cancel') {
        handleSocialCancel(conn, msg.requestId);
        return;
      }

      if (msg.type === 'trade_request') {
        handleSocialRequest(conn, 'trade', msg.targetId, msg.targetId);
        return;
      }

      if (msg.type === 'trade_request_response') {
        handleSocialRespond(conn, msg.inviteId, Boolean(msg.accept), msg.fromId);
        return;
      }

      if (msg.type === 'trade_update_offer') {
        if (!conn.tradeId || conn.tradeId !== msg.tradeSessionId) return;
        const session = activeTrades.get(msg.tradeSessionId);
        if (!session || session.executing) return;
        const isA = session.partyA === conn.id;
        const isB = session.partyB === conn.id;
        if (!isA && !isB) return;
        const partner = clients.get(isA ? session.partyB : session.partyA);
        if (!conn.inventory || !partner?.inventory || !partner.player) {
          cancelActiveTradeForClient(conn, 'disconnected', 'คู่ค้าขาดการเชื่อมต่อ ระบบยกเลิกการเทรดแล้ว');
          return;
        }
        const check = validateTradeOfferAgainstInventories(conn.inventory, partner.inventory, msg.offer);
        if (!check.ok) {
          sendToClient(conn.ws, { type: 'social_notice', ok: false, text: check.reason });
          syncTradeSession(session);
          return;
        }
        if (isA) {
          session.offerA = check.offer;
        } else {
          session.offerB = check.offer;
        }
        // Anti-scam: any offer modification resets BOTH confirmations & bumps version
        session.confirmedA = false;
        session.confirmedB = false;
        session.version += 1;
        syncTradeSession(session);
        return;
      }

      if (msg.type === 'trade_confirm') {
        if (!conn.tradeId || conn.tradeId !== msg.tradeSessionId) return;
        const session = activeTrades.get(msg.tradeSessionId);
        if (!session || session.executing) return;
        const isA = session.partyA === conn.id;
        const isB = session.partyB === conn.id;
        if (!isA && !isB) return;
        if (msg.version !== session.version) {
          sendToClient(conn.ws, {
            type: 'social_notice',
            ok: false,
            text: 'รายการแลกเปลี่ยนมีการเปลี่ยนแปลง กรุณาตรวจสอบและกดยืนยันใหม่อีกครั้ง',
          });
          syncTradeSession(session);
          return;
        }
        if (isA) {
          session.confirmedA = Boolean(msg.confirm);
        } else {
          session.confirmedB = Boolean(msg.confirm);
        }
        syncTradeSession(session);
        if (session.confirmedA && session.confirmedB) {
          executeAtomicTrade(session);
        }
        return;
      }

      if (msg.type === 'trade_cancel') {
        if (!conn.tradeId || conn.tradeId !== msg.tradeSessionId) return;
        cancelActiveTradeForClient(
          conn,
          'cancelled',
          `${conn.player.name} ยกเลิกการแลกเปลี่ยนแล้ว`,
        );
        return;
      }

      if (msg.type === 'party_invite') {
        handleSocialRequest(conn, 'party', msg.targetId, msg.targetId);
        return;
      }

      if (msg.type === 'party_invite_response') {
        handleSocialRespond(conn, msg.inviteId, Boolean(msg.accept), msg.fromId);
        return;
      }

      if (msg.type === 'party_leave') {
        removePlayerFromParty(conn, 'leave');
        return;
      }

      if (msg.type === 'party_kick') {
        const party = conn.partyId ? parties.get(conn.partyId) : undefined;
        if (!party || party.leaderId !== conn.id) return;
        const targetMember = party.members.find((m) => m.id === msg.targetId);
        if (targetMember && targetMember.id !== conn.id) {
          removePartyMemberById(party.id, targetMember.id, 'kick');
        }
        return;
      }

      if (msg.type === 'party_disband') {
        const party = conn.partyId ? parties.get(conn.partyId) : undefined;
        if (!party || party.leaderId !== conn.id) return;
        const now = Date.now();
        for (const m of [...party.members]) {
          const mc = clients.get(m.id);
          if (mc) {
            const mcMapId = mc.player?.mapId ?? m.mapId;
            if (mcMapId && isDungeonMap(mcMapId)) {
              const activeRun = party.dungeonRuns[mcMapId];
              if (activeRun && now < activeRun.endsAt) {
                saveSoloDungeonRunForClient(mc, mcMapId, activeRun, now);
              }
            }
            mc.partyId = undefined;
            if (mc.player) mc.player.partyId = undefined;
            sendToClient(mc.ws, { type: 'party_sync', party: null });
            if (mc.player && isDungeonMap(mc.player.mapId)) {
              sendWorldInit(mc, mc.player.mapId);
            }
          }
        }
        parties.delete(party.id);
        emitSystemChat(`[ปาร์ตี้] หัวหน้าปาร์ตี้ ${conn.player.name} ยุบปาร์ตี้แล้ว`);
        return;
      }

      if (msg.type === 'guild_create') {
        const collapsed = (typeof msg.guildName === 'string' ? msg.guildName : '').replace(/\s+/g, ' ').trim();
        const cleanGuildName = sanitizeSafeCharacterName(collapsed, '', 24, { allowGm: false });
        if (!collapsed || collapsed.length < 2) {
          const reason = 'ชื่อกิลด์ต้องมีอย่างน้อย 2 ตัวอักษร';
          sendToClient(conn.ws, { type: 'social_notice', ok: false, text: reason });
          sendToClient(conn.ws, { type: 'guild_create_result', ok: false, guildName: collapsed, message: reason });
          return;
        }
        if (collapsed.length > 24) {
          const reason = 'ชื่อกิลด์ต้องไม่เกิน 24 ตัวอักษร';
          sendToClient(conn.ws, { type: 'social_notice', ok: false, text: reason });
          sendToClient(conn.ws, { type: 'guild_create_result', ok: false, guildName: collapsed.slice(0, 24), message: reason });
          return;
        }
        if (!cleanGuildName || cleanGuildName !== collapsed) {
          const reason = 'ชื่อกิลด์มีคำต้องห้ามหรือคำไม่เหมาะสม กรุณาตั้งชื่ออื่น';
          sendToClient(conn.ws, { type: 'social_notice', ok: false, text: reason });
          sendToClient(conn.ws, { type: 'guild_create_result', ok: false, guildName: collapsed, message: reason });
          return;
        }
        if (conn.guildId && guilds.has(conn.guildId)) {
          const reason = 'คุณสังกัดกิลด์อยู่แล้ว';
          sendToClient(conn.ws, { type: 'social_notice', ok: false, text: reason });
          sendToClient(conn.ws, { type: 'guild_create_result', ok: false, guildName: cleanGuildName, message: reason });
          return;
        }
        if (isGuildNameInUseOnServer(cleanGuildName)) {
          const reason = `ชื่อกิลด์ "${cleanGuildName}" ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น`;
          sendToClient(conn.ws, { type: 'social_notice', ok: false, text: reason });
          sendToClient(conn.ws, { type: 'guild_create_result', ok: false, guildName: cleanGuildName, message: reason });
          return;
        }
        const requestedId =
          typeof msg.guildId === 'string' && /^[-a-zA-Z0-9_]{4,128}$/.test(msg.guildId) && !guilds.has(msg.guildId)
            ? msg.guildId
            : '';
        const guildId = requestedId || `guild_${Date.now()}_${nextSocialSeq++}`;
        const guild: GuildState = {
          id: guildId,
          name: cleanGuildName,
          leaderId: conn.id,
          ...(conn.accountUid ? { leaderUid: conn.accountUid } : {}),
          leaderName: conn.player.name,
          createdAt: Date.now(),
          level: 1,
          points: 0,
          totalPoints: 0,
          pendingInviteUids: [],
          members: [
            {
              id: conn.id,
              ...(conn.accountUid ? { uid: conn.accountUid } : {}),
              ...(conn.slotId ? { slotId: conn.slotId } : {}),
              name: conn.player.name,
              level: conn.player.level,
              characterClass: conn.player.characterClass,
              role: 'leader',
              online: true,
              contributedPoints: 0,
            },
          ],
        };
        guilds.set(guildId, guild);
        conn.guildId = guildId;
        conn.player.guildId = guildId;
        conn.player.guildName = guild.name;
        conn.player.guildRole = 'leader';
        syncGuildToMembers(guildId);
        sendToClient(conn.ws, {
          type: 'guild_create_result',
          ok: true,
          guildName: guild.name,
          guild,
          message: `ก่อตั้งกิลด์ "${guild.name}" สำเร็จ!`,
        });
        emitSystemChat(`[กิลด์] อัศวิน ${conn.player.name} ก่อตั้งกิลด์ "${guild.name}" สำเร็จ! (หัวหน้ากิล)`);
        return;
      }

      if (msg.type === 'guild_sync_self') {
        if (!msg.guild) return;
        const cleanGuildName = sanitizeSafeCharacterName(msg.guild.name, '', 24, { allowGm: false });
        if (!cleanGuildName) return;
        let existing = guilds.get(msg.guild.id) || findGuildByNormalizedName(cleanGuildName);
        if (!existing) {
          const isSelfLeader =
            (Boolean(conn.accountUid) && msg.guild.leaderUid === conn.accountUid) ||
            msg.guild.leaderId === 'local' ||
            msg.guild.leaderId === conn.id ||
            msg.guild.leaderName === conn.player.name;
          const sanitizedMembers = (Array.isArray(msg.guild.members) ? msg.guild.members : [])
            .slice(0, MAX_GUILD_MEMBERS)
            .map((m) => {
              const isSelf =
                (Boolean(conn.accountUid) &&
                  m.uid === conn.accountUid &&
                  (!conn.slotId || !m.slotId || m.slotId === conn.slotId)) ||
                m.id === 'local' ||
                m.id === conn.id ||
                m.name === conn.player!.name;
              const safeRole: GuildRole =
                m.role === 'leader' || m.role === 'vice_leader' ? m.role : 'member';
              return {
                ...m,
                id: isSelf ? conn.id : m.id,
                ...(isSelf && conn.accountUid ? { uid: conn.accountUid } : m.uid ? { uid: m.uid } : {}),
                ...(isSelf && conn.slotId ? { slotId: conn.slotId } : m.slotId ? { slotId: m.slotId } : {}),
                role: isSelf && isSelfLeader ? ('leader' as GuildRole) : safeRole,
                contributedPoints: Math.max(0, Math.floor(m.contributedPoints ?? 0)),
              };
            });
          const initPts = Math.max(0, Math.floor(msg.guild.points ?? 0));
          const resolvedLeaderUid =
            (typeof msg.guild.leaderUid === 'string' && msg.guild.leaderUid) ||
            sanitizedMembers.find((m) => m.role === 'leader')?.uid ||
            (isSelfLeader ? conn.accountUid : undefined);
          const pendingInviteUids = Array.isArray(msg.guild.pendingInviteUids)
            ? Array.from(
                new Set(
                  msg.guild.pendingInviteUids.filter(
                    (u) => typeof u === 'string' && /^[-a-zA-Z0-9_]{1,128}$/.test(u),
                  ),
                ),
              ).slice(0, MAX_GUILD_MEMBERS)
            : [];
          existing = {
            id: msg.guild.id || `guild_${Date.now()}_${nextSocialSeq++}`,
            name: cleanGuildName,
            leaderId: isSelfLeader ? conn.id : msg.guild.leaderId,
            ...(resolvedLeaderUid ? { leaderUid: resolvedLeaderUid } : {}),
            leaderName: msg.guild.leaderName || conn.player.name,
            createdAt: msg.guild.createdAt || Date.now(),
            level: clampGuildLevel(msg.guild.level),
            points: initPts,
            totalPoints: Math.max(initPts, Math.floor(msg.guild.totalPoints ?? initPts)),
            pendingInviteUids,
            members: sanitizedMembers,
          };
          if (
            !existing.members.some(
              (m) =>
                m.id === conn.id ||
                (conn.accountUid && m.uid === conn.accountUid && (!conn.slotId || !m.slotId || m.slotId === conn.slotId)),
            ) &&
            existing.members.length < MAX_GUILD_MEMBERS
          ) {
            existing.members.push({
              id: conn.id,
              ...(conn.accountUid ? { uid: conn.accountUid } : {}),
              ...(conn.slotId ? { slotId: conn.slotId } : {}),
              name: conn.player.name,
              level: conn.player.level,
              characterClass: conn.player.characterClass,
              role: existing.leaderId === conn.id ? 'leader' : 'member',
              online: true,
              contributedPoints: 0,
            });
          }
          guilds.set(existing.id, existing);
          conn.guildId = existing.id;
          syncGuildToMembers(existing.id);
          return;
        }

        const matched = existing.members.find(
          (m) =>
            (conn.accountUid &&
              m.uid === conn.accountUid &&
              (!conn.slotId || !m.slotId || m.slotId === conn.slotId)) ||
            m.id === conn.id ||
            m.name === conn.player!.name,
        );
        if (!matched) {
          conn.guildId = undefined;
          conn.player.guildId = undefined;
          conn.player.guildName = undefined;
          conn.player.guildRole = undefined;
          sendToClient(conn.ws, { type: 'guild_sync', guild: null });
          sendToClient(conn.ws, {
            type: 'social_notice',
            ok: false,
            text: `คุณไม่ได้เป็นสมาชิกของกิลด์ "${existing.name}" แล้ว`,
          });
          return;
        }
        matched.id = conn.id;
        if (conn.accountUid) matched.uid = conn.accountUid;
        if (conn.slotId) matched.slotId = conn.slotId;
        if (
          matched.role === 'leader' ||
          (conn.accountUid && existing.leaderUid === conn.accountUid) ||
          existing.leaderName === conn.player.name
        ) {
          existing.leaderId = conn.id;
          if (conn.accountUid) existing.leaderUid = conn.accountUid;
          matched.role = 'leader';
        }
        if (
          existing.members.length <= 1 &&
          (existing.level ?? 1) <= 1 &&
          (existing.points ?? 0) === 0
        ) {
          existing.level = clampGuildLevel(msg.guild.level);
          existing.points = Math.max(0, Math.floor(msg.guild.points ?? 0));
          existing.totalPoints = Math.max(
            existing.points,
            Math.floor(msg.guild.totalPoints ?? existing.points),
          );
        }
        conn.guildId = existing.id;
        syncGuildToMembers(existing.id);
        return;
      }

      if (msg.type === 'guild_invite') {
        handleSocialRequest(conn, 'guild', msg.targetId, msg.targetId);
        return;
      }

      if (msg.type === 'guild_invite_response') {
        handleSocialRespond(conn, msg.inviteId, Boolean(msg.accept), msg.fromId, msg.guildId);
        return;
      }

      if (msg.type === 'guild_kick') {
        const guild = conn.guildId ? guilds.get(conn.guildId) : undefined;
        if (!guild || guild.leaderId !== conn.id) {
          sendToClient(conn.ws, { type: 'social_notice', ok: false, text: 'เฉพาะหัวหน้ากิลเท่านั้นที่เตะสมาชิกได้' });
          return;
        }
        const targetMember = guild.members.find(
          (m) =>
            m.id !== conn.id &&
            m.role !== 'leader' &&
            (m.id === msg.targetId || (msg.targetName && m.name === msg.targetName)),
        );
        if (!targetMember) {
          sendToClient(conn.ws, { type: 'social_notice', ok: false, text: 'ไม่พบสมาชิกที่ต้องการเตะออกจากกิลด์' });
          return;
        }
        guild.members = guild.members.filter((m) => m.id !== targetMember.id);
        const tc = clients.get(targetMember.id);
        if (tc) {
          tc.guildId = undefined;
          if (tc.player) {
            tc.player.guildId = undefined;
            tc.player.guildName = undefined;
            tc.player.guildRole = undefined;
          }
          sendToClient(tc.ws, { type: 'guild_sync', guild: null });
          sendToClient(tc.ws, {
            type: 'social_notice',
            ok: false,
            text: `คุณถูกเตะออกจากกิลด์ "${guild.name}" โดยหัวหน้ากิล`,
          });
        }
        syncGuildToMembers(guild.id);
        sendToClient(conn.ws, {
          type: 'social_notice',
          ok: true,
          text: `เตะ ${targetMember.name} ออกจากกิลด์แล้ว`,
        });
        emitSystemChat(`[กิลด์] ${targetMember.name} ถูกเชิญออกจากกิลด์ "${guild.name}"`);
        return;
      }

      if (msg.type === 'guild_set_role') {
        const guild = conn.guildId ? guilds.get(conn.guildId) : undefined;
        if (!guild || guild.leaderId !== conn.id) {
          sendToClient(conn.ws, { type: 'social_notice', ok: false, text: 'เฉพาะหัวหน้ากิลเท่านั้นที่แต่งตั้งตำแหน่งได้' });
          return;
        }
        if (msg.role !== 'vice_leader' && msg.role !== 'member') return;
        const targetMember = guild.members.find(
          (m) =>
            m.id !== conn.id &&
            m.role !== 'leader' &&
            (m.id === msg.targetId || (msg.targetName && m.name === msg.targetName)),
        );
        if (!targetMember) {
          sendToClient(conn.ws, { type: 'social_notice', ok: false, text: 'ไม่พบสมาชิกในกิลด์' });
          return;
        }
        targetMember.role = msg.role;
        const roleLabel = msg.role === 'vice_leader' ? 'รองหัวหน้ากิล' : 'สมาชิก';
        syncGuildToMembers(guild.id);
        sendToClient(conn.ws, {
          type: 'social_notice',
          ok: true,
          text: `ปรับตำแหน่ง ${targetMember.name} เป็น "${roleLabel}" แล้ว`,
        });
        emitSystemChat(`[กิลด์] หัวหน้ากิล ${conn.player.name} แต่งตั้ง ${targetMember.name} เป็น "${roleLabel}" แห่งกิลด์ "${guild.name}"`);
        return;
      }

      if (msg.type === 'guild_level_up') {
        const guild = conn.guildId ? guilds.get(conn.guildId) : undefined;
        const actor = guild?.members.find((m) => m.id === conn.id);
        const canLevelUp = Boolean(
          guild &&
            (guild.leaderId === conn.id || actor?.role === 'leader' || actor?.role === 'vice_leader'),
        );
        if (!guild || !canLevelUp) {
          sendToClient(conn.ws, {
            type: 'social_notice',
            ok: false,
            text: 'เฉพาะหัวหน้ากิลหรือรองหัวหน้ากิลเท่านั้นที่อัพเลเวลกิลได้',
          });
          return;
        }
        const curLevel = clampGuildLevel(guild.level);
        if (curLevel >= MAX_GUILD_LEVEL) {
          sendToClient(conn.ws, {
            type: 'social_notice',
            ok: false,
            text: `กิลด์ "${guild.name}" อยู่ที่เลเวลสูงสุด Lv.${MAX_GUILD_LEVEL} แล้ว`,
          });
          return;
        }
        const cost = getGuildUpgradeCost(curLevel);
        const pts = Math.max(0, Math.floor(guild.points ?? 0));
        if (pts < cost) {
          sendToClient(conn.ws, {
            type: 'social_notice',
            ok: false,
            text: `แต้มกิลด์ไม่เพียงพอ (มี ${pts.toLocaleString()} / ต้องการ ${cost.toLocaleString()} แต้ม)`,
          });
          return;
        }
        guild.points = pts - cost;
        guild.level = curLevel + 1;
        syncGuildToMembers(guild.id);
        const unlockNote =
          guild.level === GUILD_STATUS_UNLOCK_LEVEL
            ? ' ปลดล็อคค่าสเตตัสเสริมกิลด์ (Lv.10+) แล้ว!'
            : guild.level > GUILD_STATUS_UNLOCK_LEVEL
              ? ' อัพเกรดค่าสเตตัสเสริมกิลด์เพิ่มขึ้นแล้ว!'
              : '';
        emitSystemChat(`[กิลด์] กิลด์ "${guild.name}" อัพเลเวลเป็น Lv.${guild.level} สำเร็จ!${unlockNote}`);
        return;
      }

      if (msg.type === 'guild_leave') {
        const guild = conn.guildId ? guilds.get(conn.guildId) : undefined;
        conn.guildId = undefined;
        conn.player.guildId = undefined;
        conn.player.guildName = undefined;
        conn.player.guildRole = undefined;
        sendToClient(conn.ws, { type: 'guild_sync', guild: null });
        if (!guild) return;
        if (guild.leaderId === conn.id) {
          for (const m of guild.members) {
            const mc = clients.get(m.id);
            if (mc) {
              mc.guildId = undefined;
              if (mc.player) {
                mc.player.guildId = undefined;
                mc.player.guildName = undefined;
                mc.player.guildRole = undefined;
              }
              sendToClient(mc.ws, { type: 'guild_sync', guild: null });
            }
          }
          guilds.delete(guild.id);
          emitSystemChat(`[กิลด์] หัวหน้ากิล ${conn.player.name} ยุบกิลด์ "${guild.name}" แล้ว`);
        } else {
          guild.members = guild.members.filter((m) => m.id !== conn.id);
          syncGuildToMembers(guild.id);
          emitSystemChat(`[กิลด์] ${conn.player.name} ออกจากกิลด์ "${guild.name}" แล้ว`);
        }
        return;
      }

      if (msg.type === 'guild_disband') {
        const guild = conn.guildId ? guilds.get(conn.guildId) : undefined;
        if (!guild || guild.leaderId !== conn.id) return;
        for (const m of guild.members) {
          const mc = clients.get(m.id);
          if (mc) {
            mc.guildId = undefined;
            if (mc.player) {
              mc.player.guildId = undefined;
              mc.player.guildName = undefined;
              mc.player.guildRole = undefined;
            }
            sendToClient(mc.ws, { type: 'guild_sync', guild: null });
          }
        }
        guilds.delete(guild.id);
        emitSystemChat(`[กิลด์] หัวหน้ากิล ${conn.player.name} ยุบกิลด์ "${guild.name}" แล้ว`);
        return;
      }

      if (msg.type === 'friend_chat_send') {
        const target = clients.get(msg.targetId);
        const text = censorChatMessage(typeof msg.text === 'string' ? msg.text.trim().slice(0, 200) : '');
        if (!text) return;
        if (!target || !target.player) {
          sendToClient(conn.ws, { type: 'social_notice', ok: false, text: 'ผู้เล่นไม่ได้ออนไลน์อยู่ในขณะนี้' });
          return;
        }
        const now = Date.now();
        sendToClient(target.ws, {
          type: 'friend_chat_receive',
          message: {
            id: `dm_${now}_${nextChatSeq++}`,
            friendId: conn.id,
            senderId: conn.id,
            senderName: conn.player.name,
            text,
            createdAt: now,
            isSelf: false,
          },
        });
        return;
      }

      if (msg.type === 'pvp_challenge') {
        handleSocialRequest(conn, 'pvp', msg.targetId, msg.targetId);
        return;
      }

      if (msg.type === 'pvp_challenge_response') {
        handleSocialRespond(conn, msg.inviteId, Boolean(msg.accept), msg.fromId);
        return;
      }

      if (msg.type === 'pvp_hit') {
        const match = pvpMatches.get(msg.matchId);
        if (!match || conn.pvpMatchId !== match.id) return;
        if (Date.now() < match.combatStartsAt) return;
        const dmg = Math.max(1, Math.min(250000, Math.round(clampFinite(msg.damage, 1, 1, 250000))));
        const isCrit = Boolean(msg.isCrit);
        if (conn.id === match.playerA && msg.targetId === match.playerB) {
          match.hpB = Math.max(0, match.hpB - dmg);
          sendPvpSync(match, { damageTakenForId: match.playerB, damageTaken: dmg, isCrit, attackerId: conn.id });
          if (match.hpB <= 0) {
            endPvpMatch(match.id, match.playerA, 'ko');
          }
        } else if (conn.id === match.playerB && msg.targetId === match.playerA) {
          match.hpA = Math.max(0, match.hpA - dmg);
          sendPvpSync(match, { damageTakenForId: match.playerA, damageTaken: dmg, isCrit, attackerId: conn.id });
          if (match.hpA <= 0) {
            endPvpMatch(match.id, match.playerB, 'ko');
          }
        }
        return;
      }

      if (msg.type === 'pvp_forfeit') {
        const match = pvpMatches.get(msg.matchId);
        if (!match || conn.pvpMatchId !== match.id) return;
        const winnerId = match.playerA === conn.id ? match.playerB : match.playerA;
        endPvpMatch(match.id, winnerId, 'forfeit');
        return;
      }

      if (msg.type === 'combat:cast') {
        const rawSkillId = typeof msg.skillId === 'string' ? msg.skillId.trim().slice(0, 48) : '';
        if (!rawSkillId) return;
        const level = Math.max(
          1,
          Math.min(100, Math.round(clampFinite(msg.level, conn.player.level, 1, 100))),
        );
        const yaw = clampFinite(msg.yaw, conn.player.yaw, -Math.PI * 4, Math.PI * 4);
        const seed = Math.floor(clampFinite(msg.seed, 1, 0, 0x7fffffff));
        const castAt = clampFinite(msg.castAt, Date.now(), 0, Date.now() + 60_000);
        const tp = msg.targetPos && typeof msg.targetPos === 'object' ? msg.targetPos : undefined;
        const targetPos = {
          x: clampFinite(tp?.x, conn.player.x, -400, 400),
          y: clampFinite(tp?.y, conn.player.y, -40, 200),
          z: clampFinite(tp?.z, conn.player.z, -400, 400),
        };
        const rawAction = typeof msg.action === 'string' ? msg.action.slice(0, 24) : '';
        const action: CombatCastAction | undefined =
          rawAction === 'attack' ||
          rawAction === 'slide' ||
          rawAction === 'jump' ||
          rawAction === 'plunge' ||
          rawAction === 'air_volley' ||
          rawAction === 'transform' ||
          rawAction === 'skill'
            ? rawAction
            : undefined;
        broadcastToInstance(
          conn.player.mapId,
          getClientInstanceKey(conn, conn.player.mapId),
          {
            type: 'combat:effect',
            casterUid: conn.accountUid || conn.id,
            casterId: conn.id,
            skillId: rawSkillId,
            level,
            targetPos,
            yaw,
            seed,
            castAt,
            ...(action ? { action } : {}),
            ...(typeof msg.comboStep === 'number' && Number.isFinite(msg.comboStep)
              ? { comboStep: msg.comboStep }
              : {}),
            ...(typeof msg.skillSlot === 'number' && Number.isFinite(msg.skillSlot)
              ? { skillSlot: msg.skillSlot }
              : {}),
            ...(typeof msg.isSlideCombo === 'boolean' ? { isSlideCombo: msg.isSlideCombo } : {}),
            ...(typeof msg.toSeraphic === 'boolean' ? { toSeraphic: msg.toSeraphic } : {}),
          },
          conn.id,
        );
        return;
      }

      if (msg.type === 'player_action') {
        const action = typeof msg.action === 'string' ? msg.action.slice(0, 24) : '';
        if (!action) return;
        broadcastToInstance(
          conn.player.mapId,
          getClientInstanceKey(conn, conn.player.mapId),
          {
            type: 'player_event',
            playerId: conn.id,
            action,
            comboStep: typeof msg.comboStep === 'number' && Number.isFinite(msg.comboStep) ? msg.comboStep : undefined,
            skillSlot: typeof msg.skillSlot === 'number' && Number.isFinite(msg.skillSlot) ? msg.skillSlot : undefined,
            skillId: typeof msg.skillId === 'string' ? msg.skillId.slice(0, 32) : undefined,
            aimYaw:
              typeof msg.aimYaw === 'number' && Number.isFinite(msg.aimYaw)
                ? clampFinite(msg.aimYaw, conn.player.yaw, -Math.PI * 4, Math.PI * 4)
                : undefined,
            targetX:
              typeof msg.targetX === 'number' && Number.isFinite(msg.targetX)
                ? clampFinite(msg.targetX, conn.player.x, -400, 400)
                : undefined,
            targetY:
              typeof msg.targetY === 'number' && Number.isFinite(msg.targetY)
                ? clampFinite(msg.targetY, conn.player.y, -40, 200)
                : undefined,
            targetZ:
              typeof msg.targetZ === 'number' && Number.isFinite(msg.targetZ)
                ? clampFinite(msg.targetZ, conn.player.z, -400, 400)
                : undefined,
            isSlideCombo: typeof msg.isSlideCombo === 'boolean' ? msg.isSlideCombo : undefined,
            toSeraphic: typeof msg.toSeraphic === 'boolean' ? msg.toSeraphic : undefined,
          },
          conn.id,
        );
        return;
      }

      if (msg.type === 'crystal_hit') {
        const inst = mapInstances.get(msg.mapId || conn.player.mapId);
        if (!inst) return;
        const idx = typeof msg.crystalIdx === 'number' ? Math.floor(msg.crystalIdx) : -1;
        if (idx < 0 || idx >= Math.max(24, inst.mapData.crystalCoords.length)) return;
        const dirX = clampFinite(msg.dirX, 0, -1, 1);
        const dirZ = clampFinite(msg.dirZ, 1, -1, 1);
        const tintHex =
          typeof msg.tintHex === 'number' && Number.isFinite(msg.tintHex)
            ? Math.max(0, Math.min(0xffffff, Math.floor(msg.tintHex)))
            : 0x7ef9ff;
        broadcastToInstance(
          inst.mapData.mapId,
          getClientInstanceKey(conn, inst.mapData.mapId),
          {
            type: 'crystal_hit',
            mapId: inst.mapData.mapId,
            playerId: conn.id,
            crystalIdx: idx,
            dirX,
            dirZ,
            tintHex,
          },
          conn.id,
        );
        return;
      }

      if (msg.type === 'monster_hit') {
        const inst = mapInstances.get(msg.mapId || conn.player.mapId);
        if (!inst) return;
        const m = inst.monsters.find((mob) => mob.id === msg.monsterId);
        if (!m || m.state === 'dead') return;

        const dmg = Math.max(1, Math.min(250000, Math.round(clampFinite(msg.damage, 1, 1, 250000))));
        m.hp = Math.max(0, m.hp - dmg);
        m.knockX = 0;
        m.knockZ = 0;
        m.targetPlayerId = conn.id;

        const killed = m.hp <= 0;
        if (killed) {
          m.state = 'dead';
          m.stateTimer = 0;
          m.targetPlayerId = null;

          // Spawn authoritative shared world drops on kill at the exact floor height (m.y)!
          // Policy: Zero Cash Shop drops; monsters drop strictly equipment & upgrade stones (Super Stone boss-only 0.01%) + gold currency.
          const goldAmount = m.stats.isBoss ? 110 + m.stats.level * 5 : 14 + m.stats.level * 2;
          spawnDropOnMap(inst, 'gold', goldAmount, m.x, m.z, { y: m.y, ownerHintId: conn.id });

          const stoneDrops = rollUpgradeStoneDrops(m.stats.isBoss, m.stats.kind);
          for (const stoneKind of stoneDrops) {
            spawnDropOnMap(inst, stoneKind, 1, m.x, m.z, { y: m.y, ownerHintId: conn.id });
            if (stoneKind === 'upgrade_stone_super') {
              emitSystemChat(
                `[ประกาศดรอปแรร์!] ${conn.player.name} พิชิต ${m.stats.name} Lv.${m.stats.level} ได้รับ หินซุปเปอร์ (0.01%)!`,
              );
            } else if (stoneKind === 'upgrade_stone_high') {
              emitPersonalSystemChat(
                conn,
                `[แรร์ดรอป] คุณพิชิต ${m.stats.name} Lv.${m.stats.level} ดรอป หินสกัดระดับสูง!`,
                inst.mapData.mapId,
              );
            }
          }

          const pieceDrop = rollGearPieceDropForMonsterLevel(
            m.stats.level,
            m.stats.isBoss,
            m.stats.kind,
            inst.mapData.mapId,
          );
          if (pieceDrop) {
            spawnDropOnMap(inst, 'gear_piece', 1, m.x, m.z, {
              y: m.y,
              gearTier: pieceDrop.tier,
              gearPiece: pieceDrop.piece,
              upgradePlus: pieceDrop.upgradePlus,
              ownerHintId: conn.id,
            });
            const def = ARMOR_SET_DEFS[pieceDrop.tier];
            emitPersonalSystemChat(
              conn,
              `[แรร์ดรอป] คุณพิชิต ${m.stats.name} Lv.${m.stats.level} ดรอปชิ้นส่วน ${def.shortName} +${pieceDrop.upgradePlus} (Lv.${def.requiredLevel}+) ลงบนพื้น!`,
              inst.mapData.mapId,
            );
          } else if (m.stats.isBoss) {
            emitPersonalSystemChat(
              conn,
              `[ปราบบอส] คุณพิชิตบอส ${m.stats.name} Lv.${m.stats.level} สำเร็จ!`,
              inst.mapData.mapId,
            );
          }

          if (conn.guildId) {
            const killerGuild = guilds.get(conn.guildId);
            if (killerGuild) {
              killerGuild.level = clampGuildLevel(killerGuild.level);
              killerGuild.points = (killerGuild.points ?? 0) + 1;
              killerGuild.totalPoints = (killerGuild.totalPoints ?? 0) + 1;
              const killerMember = killerGuild.members.find(
                (gm) => gm.id === conn.id || gm.name === conn.player?.name,
              );
              if (killerMember) {
                killerMember.contributedPoints = (killerMember.contributedPoints ?? 0) + 1;
              }
              syncGuildToMembers(killerGuild.id);
            }
          }
        } else if (m.state !== 'attack' && (!m.stats.isBoss || Math.random() < 0.32)) {
          m.state = 'hitstun';
          m.stateTimer = m.stats.isBoss ? 0.14 : 0.24;
        }

        let partyShared = false;
        if (killed && conn.partyId) {
          const party = parties.get(conn.partyId);
          if (party) {
            const sameMapMembers = party.memberIds
              .map((mid) => clients.get(mid))
              .filter(
                (mc): mc is ClientConn =>
                  Boolean(mc && mc.player && mc.player.mapId === inst.mapData.mapId),
              );
            if (sameMapMembers.length > 0) {
              partyShared = true;
              const baseXp = Math.max(1, m.stats.xpReward);
              const totalPartyXp = Math.round(baseXp * 1.2);
              const sharedXp = Math.max(1, Math.round(totalPartyXp / sameMapMembers.length));
              for (const memberConn of sameMapMembers) {
                sendToClient(memberConn.ws, {
                  type: 'party_exp_gain',
                  mapId: inst.mapData.mapId,
                  monsterId: m.id,
                  monsterName: m.stats.name,
                  monsterLevel: m.stats.level,
                  isBoss: Boolean(m.stats.isBoss),
                  killerId: conn.id,
                  killerName: conn.player.name,
                  baseXp,
                  bonusPct: 20,
                  sharedXp,
                  partySize: sameMapMembers.length,
                });
              }
            }
          }
        }

        broadcastToMap(inst.mapData.mapId, {
          type: 'monster_hit_ack',
          mapId: inst.mapData.mapId,
          monsterId: m.id,
          attackerId: conn.id,
          damage: dmg,
          isCrit: Boolean(msg.isCrit),
          hp: m.hp,
          maxHp: m.maxHp,
          killed,
          xpReward: killed ? m.stats.xpReward : undefined,
          ...(partyShared ? { partyShared: true } : {}),
        });
        return;
      }

      if (msg.type === 'pickup_drop') {
        const inst = mapInstances.get(msg.mapId || conn.player.mapId);
        if (!inst) return;
        const drop = inst.drops.get(msg.dropId);
        if (!drop) return;
        const dropInstanceKey = inst.dropInstances.get(drop.id) ?? 'public';
        const myInstanceKey = getClientInstanceKey(conn, inst.mapData.mapId);
        if (isDungeonMap(inst.mapData.mapId) && dropInstanceKey !== myInstanceKey) return;
        const dist = Math.hypot(drop.x - conn.player.x, drop.z - conn.player.z);
        if (dist > 6.5) return;
        inst.drops.delete(msg.dropId);
        inst.dropInstances.delete(msg.dropId);

        const party = conn.partyId ? parties.get(conn.partyId) : undefined;
        const eligiblePartyMembers = party
          ? party.members
              .filter((m) => m.online)
              .map((m) => clients.get(m.id))
              .filter(
                (mc): mc is ClientConn =>
                  Boolean(
                    mc &&
                      mc.player &&
                      mc.player.mapId === inst.mapData.mapId &&
                      (!isDungeonMap(inst.mapData.mapId) ||
                        getClientInstanceKey(mc, inst.mapData.mapId) === myInstanceKey),
                  ),
              )
          : [];

        if (party && eligiblePartyMembers.length >= 2) {
          const eligibleIds = eligiblePartyMembers.map((mc) => mc.id);
          if (drop.kind === 'gold' && drop.amount >= eligiblePartyMembers.length) {
            const baseShare = Math.floor(drop.amount / eligiblePartyMembers.length);
            const remainder = drop.amount % eligiblePartyMembers.length;
            const bonusWinnerId =
              remainder > 0 ? pickFairPartyLootWinner(party, eligibleIds) : null;
            broadcastToInstance(inst.mapData.mapId, dropInstanceKey, {
              type: 'drop_removed',
              mapId: inst.mapData.mapId,
              dropId: drop.id,
              partyShared: true,
              goldSplit: true,
              pickerName: conn.player.name,
            });
            for (const mc of eligiblePartyMembers) {
              const amount = baseShare + (mc.id === bonusWinnerId ? remainder : 0);
              sendToClient(mc.ws, {
                type: 'party_gold_share',
                mapId: inst.mapData.mapId,
                dropId: drop.id,
                pickerName: conn.player.name,
                amount,
                totalAmount: drop.amount,
                partySize: eligiblePartyMembers.length,
              });
            }
            return;
          }

          const winnerId = pickFairPartyLootWinner(party, eligibleIds);
          const winnerConn = clients.get(winnerId);
          broadcastToInstance(inst.mapData.mapId, dropInstanceKey, {
            type: 'drop_removed',
            mapId: inst.mapData.mapId,
            dropId: drop.id,
            claimedById: winnerId,
            partyShared: true,
            winnerName: winnerConn?.player?.name ?? conn.player.name,
            pickerName: conn.player.name,
          });
          return;
        }

        broadcastToInstance(inst.mapData.mapId, dropInstanceKey, {
          type: 'drop_removed',
          mapId: inst.mapData.mapId,
          dropId: drop.id,
          claimedById: conn.id,
        });
        return;
      }

      if (msg.type === 'chat_send') {
        if (!conn.player) return;
        const now = Date.now();
        if (now - conn.lastChatAt < 350) return;
        const rawText = typeof msg.text === 'string' ? msg.text.trim().slice(0, 160) : '';
        const text = censorChatMessage(rawText);
        if (!text) return;
        const channel: ChatChannel =
          VALID_CHAT_CHANNELS.has(msg.channel) && msg.channel !== 'system'
            ? msg.channel
            : 'world';
        const isGm = Boolean(conn.player.isGm);
        conn.lastChatAt = now;
        pushChatMessage(
          {
            id: `chat_${now}_${nextChatSeq++}`,
            channel,
            senderId: conn.id,
            senderName: conn.player.name,
            senderLevel: conn.player.level,
            ...(isGm ? { isGm: true } : {}),
            mapId: conn.player.mapId,
            text,
            createdAt: now,
          },
          conn.player.mapId,
        );
        return;
      }

      if (msg.type === 'upgrade_announce') {
        if (!conn.player) return;
        const lv = Math.round(clampFinite(msg.level, 0, 0, 15));
        if (lv !== 15) return;
        const now = Date.now();
        const prevAt = lastUpgradeAnnounceByConn.get(conn.id) ?? 0;
        if (now - prevAt < 2000) return;
        lastUpgradeAnnounceByConn.set(conn.id, now);
        emitSystemChat(`${conn.player.name} ตีอาวุธ สำเร็จ+15`);
        return;
      }
    });

    const cleanupConnection = () => {
      if (!clients.has(connId)) return;
      lastUpgradeAnnounceByConn.delete(connId);
      const prevPlayer = conn.player;
      if (conn.tradeId) {
        cancelActiveTradeForClient(conn, 'disconnected', 'คู่ค้าออกจากเกม ระบบยกเลิกการเทรดอัตโนมัติแล้ว');
      }
      purgeSocialInvitesForClient(conn);
      if (conn.pvpMatchId) {
        const match = pvpMatches.get(conn.pvpMatchId);
        if (match) {
          const winnerId = match.playerA === conn.id ? match.playerB : match.playerA;
          endPvpMatch(match.id, winnerId, 'disconnect');
        }
      }
      const prevInstanceKey = prevPlayer ? getClientInstanceKey(conn, prevPlayer.mapId) : 'public';
      if (conn.partyId) {
        markPlayerOfflineInParty(conn);
      }
      if (conn.guildId) {
        const gId = conn.guildId;
        conn.guildId = undefined;
        clients.delete(connId);
        syncGuildToMembers(gId);
      } else {
        clients.delete(connId);
      }
      if (prevPlayer) {
        broadcastToInstance(prevPlayer.mapId, prevInstanceKey, { type: 'player_left', playerId: connId });
      }
    };

    ws.on('close', cleanupConnection);
    ws.on('error', cleanupConnection);
  });

  // Heartbeat sweep: terminate dead/abruptly closed sockets so party members auto-leave promptly
  const heartbeatInterval = setInterval(() => {
    const now = Date.now();
    for (const c of Array.from(clients.values())) {
      if (!c.isAlive || now - c.lastSeenAt > 20_000 || c.ws.readyState >= WebSocket.CLOSING) {
        const prevPlayer = c.player;
        if (c.tradeId) {
          cancelActiveTradeForClient(c, 'disconnected', 'คู่ค้าขาดการเชื่อมต่อ ระบบยกเลิกการเทรดอัตโนมัติแล้ว');
        }
        purgeSocialInvitesForClient(c);
        if (c.pvpMatchId) {
          const match = pvpMatches.get(c.pvpMatchId);
          if (match) {
            const winnerId = match.playerA === c.id ? match.playerB : match.playerA;
            endPvpMatch(match.id, winnerId, 'disconnect');
          }
        }
        const prevInstanceKey = prevPlayer ? getClientInstanceKey(c, prevPlayer.mapId) : 'public';
        if (c.partyId) {
          markPlayerOfflineInParty(c);
        }
        if (c.guildId) {
          const gId = c.guildId;
          c.guildId = undefined;
          clients.delete(c.id);
          syncGuildToMembers(gId);
        } else {
          clients.delete(c.id);
        }
        if (prevPlayer) {
          broadcastToInstance(prevPlayer.mapId, prevInstanceKey, { type: 'player_left', playerId: c.id });
        }
        try {
          c.ws.terminate();
        } catch {
          // ignore termination error
        }
        continue;
      }
      c.isAlive = false;
      try {
        c.ws.ping();
      } catch {
        // will be swept on next tick
      }
    }
  }, 8_000);
  server.on('close', () => {
    clearInterval(heartbeatInterval);
  });

  setInterval(stepServerWorld, SIM_DT_MS);

  const disconnectClientFromConsole = (target: ClientConn, reasonText: string, closeCode = 4000) => {
    const targetId = target.id;
    const prevPlayer = target.player;
    if (target.tradeId) {
      cancelActiveTradeForClient(target, 'disconnected', 'คู่ค้าถูกตัดการเชื่อมต่อ ระบบยกเลิกการเทรดอัตโนมัติแล้ว');
    }
    purgeSocialInvitesForClient(target);
    if (target.pvpMatchId) {
      const match = pvpMatches.get(target.pvpMatchId);
      if (match) {
        const winnerId = match.playerA === targetId ? match.playerB : match.playerA;
        endPvpMatch(match.id, winnerId, 'disconnect');
      }
    }
    const prevInstanceKey = prevPlayer ? getClientInstanceKey(target, prevPlayer.mapId) : 'public';
    if (target.partyId) {
      markPlayerOfflineInParty(target);
    }
    if (target.guildId) {
      const gId = target.guildId;
      target.guildId = undefined;
      clients.delete(targetId);
      syncGuildToMembers(gId);
    } else {
      clients.delete(targetId);
    }
    if (prevPlayer) {
      broadcastToInstance(prevPlayer.mapId, prevInstanceKey, { type: 'player_left', playerId: targetId });
    }
    try {
      sendToClient(target.ws, { type: 'social_notice', ok: false, text: reasonText });
    } catch {
      // ignore send error
    }
    try {
      target.ws.close(closeCode, reasonText.slice(0, 100));
    } catch {
      try {
        target.ws.terminate();
      } catch {
        // ignore terminate error
      }
    }
  };

  const forceSpawnBossInInstance = (inst: ServerMapInstance): boolean => {
    const b = inst.bossMonster;
    if (!b) return false;
    inst.bossRespawnTimer = BOSS_RESPAWN_SEC;
    b.x = b.homeX;
    b.z = b.homeZ;
    b.y = b.biome === 'pharaoh_temple' ? b.homeY : groundHeightAt(b.x, b.z, b.biome);
    b.hp = b.maxHp;
    b.state = 'patrol';
    b.stateTimer = 0;
    b.targetPlayerId = null;
    b.attackCooldown = 0.6;
    b.knockX = 0;
    b.knockZ = 0;
    b.patrolTargetX = b.homeX;
    b.patrolTargetZ = b.homeZ;
    b.patrolPauseTimer = 0.9;
    b.patrolWalkTimer = 0;
    b.patrolBlockedTime = 0;
    broadcastToMap(inst.mapData.mapId, {
      type: 'monster_respawn',
      mapId: inst.mapData.mapId,
      monster: toNetworkMonster(b),
    });
    emitSystemChat(
      `[Console] บอส ${b.stats.name} (Lv.${b.stats.level}) ปรากฏตัวใน "${inst.mapData.name}" แล้ว!`,
      inst.mapData.mapId,
    );
    return true;
  };

  const printConsoleHelp = () => {
    console.log(
      [
        '=== AetherKnight XVer Server Console Commands ===',
        '  help                      - แสดงรายการคำสั่งทั้งหมด',
        '  status                    - ดูสถานะเซิร์ฟเวอร์ ออนไลน์ แมพ ปาร์ตี้ กิลด์ และ RAM',
        '  players                   - ดูรายชื่อผู้เล่นออนไลน์ทั้งหมด (ID, ชื่อ, เลเวล, แมพ, UID)',
        '  maps                      - ดูรายชื่อ mapId ทั้งหมดและสถานะบอส',
        '  say <ข้อความ>             - ประกาศข้อความระบบเข้าแชทเกมถึงทุกคน',
        '  kick <ชื่อ|id|uid> [เหตุผล] - เตะผู้เล่นออกจากเซิร์ฟเวอร์ทันที',
        '  spawnboss [mapId|all]     - เรียก/รีเซ็ตบอสทันทีในแมพที่ระบุ (หรือ all)',
        '  maintenance <on|off|status> - เปิด/ปิดโหมดปิดปรับปรุงเซิร์ฟเวอร์',
        '  saveall                   - สั่งให้ผู้เล่นออนไลน์ทุกคนซิงก์เซฟทันที (XVer SQLite)',
        '  backup [filename]         - สำรองฐานข้อมูล SQLite (./data/backups/)',
        '  stop                      - บันทึกและปิดเซิร์ฟเวอร์อย่างปลอดภัย',
        '=================================================',
      ].join('\n'),
    );
  };

  let shuttingDown = false;
  const runConsoleCommand = (rawLine: string) => {
    const line = rawLine.trim();
    if (!line) return;
    const normalizedLine = line.startsWith('/') ? line.slice(1).trim() : line;
    if (!normalizedLine) return;

    const firstSpace = normalizedLine.search(/\s/);
    const cmd = (firstSpace === -1 ? normalizedLine : normalizedLine.slice(0, firstSpace)).toLowerCase();
    const rest = firstSpace === -1 ? '' : normalizedLine.slice(firstSpace + 1).trim();

    if (cmd === 'help' || cmd === '?') {
      printConsoleHelp();
      return;
    }

    if (cmd === 'status') {
      const joined = Array.from(clients.values()).filter(
        (c) => Boolean(c.player) && c.ws.readyState === WebSocket.OPEN,
      );
      const rssMb = Math.round(process.memoryUsage().rss / (1024 * 1024));
      const upSec = Math.floor(process.uptime());
      const dbCounts = getSqliteCounts();
      console.log(
        `[Console] Status=${serverMaintenanceMode ? 'MAINTENANCE' : 'ONLINE'} | Online=${joined.length} (Sockets=${clients.size}) | Maps=${mapInstances.size} | Parties=${parties.size} | Guilds=${guilds.size} | DB(users=${dbCounts.users}, chars=${dbCounts.characters}, names=${dbCounts.names}) | Uptime=${upSec}s | RAM=${rssMb}MB`,
      );
      return;
    }

    if (cmd === 'players' || cmd === 'list') {
      const joined = Array.from(clients.values()).filter((c) => Boolean(c.player));
      if (joined.length === 0) {
        console.log('[Console] ไม่มีผู้เล่นออนไลน์อยู่ในขณะนี้');
        return;
      }
      console.log(`[Console] ผู้เล่นออนไลน์ (${joined.length} คน):`);
      for (const c of joined) {
        const p = c.player!;
        console.log(
          `  - [${c.id}] ${p.name} (Lv.${p.level} ${p.characterClass ?? 'knight'}) | map=${p.mapId} | uid=${c.accountUid ?? '-'} | guild=${p.guildName ?? '-'}`,
        );
      }
      return;
    }

    if (cmd === 'maps') {
      console.log(`[Console] รายชื่อแมพ (${mapInstances.size} แมพ):`);
      for (const [mId, inst] of mapInstances.entries()) {
        const bossStatus = inst.bossMonster
          ? `${inst.bossMonster.stats.name} (${inst.bossMonster.state === 'dead' ? `ตาย เหลือ ${Math.ceil(inst.bossRespawnTimer)}s` : `HP ${Math.round(inst.bossMonster.hp)}/${inst.bossMonster.maxHp}`})`
          : 'ไม่มีบอส';
        console.log(`  - ${mId} (${inst.mapData.name}) | ${bossStatus}`);
      }
      return;
    }

    if (cmd === 'say' || cmd === 'announce' || cmd === 'bc') {
      if (!rest) {
        console.log('[Console] วิธีใช้: say <ข้อความที่ต้องการประกาศ>');
        return;
      }
      emitSystemChat(`[ประกาศจากระบบ] ${rest}`);
      console.log(`[Console] ประกาศเข้าแชทเกมแล้ว: "${rest}"`);
      return;
    }

    if (cmd === 'kick') {
      if (!rest) {
        console.log('[Console] วิธีใช้: kick <ชื่อตัวละคร|connId|uid> [เหตุผล]');
        return;
      }
      const spIdx = rest.search(/\s/);
      const targetQuery = (spIdx === -1 ? rest : rest.slice(0, spIdx)).trim();
      const reason =
        (spIdx === -1 ? '' : rest.slice(spIdx + 1).trim()) ||
        'ถูกผู้ดูแลระบบตัดการเชื่อมต่อออกจากเซิร์ฟเวอร์';
      const queryLower = targetQuery.toLowerCase();

      const allConns = Array.from(clients.values());
      const exactMatches = allConns.filter(
        (c) =>
          c.id.toLowerCase() === queryLower ||
          (c.accountUid && c.accountUid.toLowerCase() === queryLower) ||
          (c.player?.name && c.player.name.toLowerCase() === queryLower),
      );
      const matches =
        exactMatches.length > 0
          ? exactMatches
          : allConns.filter(
              (c) => c.player?.name && c.player.name.toLowerCase().includes(queryLower),
            );

      if (matches.length === 0) {
        console.log(`[Console] ไม่พบผู้เล่น "${targetQuery}" ที่ออนไลน์อยู่`);
        return;
      }
      if (matches.length > 1 && exactMatches.length === 0) {
        console.log(
          `[Console] พบชื่อใกล้เคียงหลายรายการ: ${matches.map((m) => `${m.player?.name ?? m.id}(${m.id})`).join(', ')} — กรุณาระบุชื่อให้ชัดเจนหรือใช้ connId`,
        );
        return;
      }
      for (const target of matches) {
        const label = target.player ? `${target.player.name} (${target.id})` : target.id;
        disconnectClientFromConsole(target, reason, 4002);
        console.log(`[Console] เตะผู้เล่น ${label} สำเร็จ (${reason})`);
      }
      return;
    }

    if (cmd === 'spawnboss') {
      if (!rest) {
        console.log('[Console] วิธีใช้: spawnboss <mapId|all> (พิมพ์ "maps" เพื่อดู mapId ทั้งหมด)');
        return;
      }
      if (rest.toLowerCase() === 'all') {
        let count = 0;
        for (const inst of mapInstances.values()) {
          if (forceSpawnBossInInstance(inst)) count++;
        }
        console.log(`[Console] รีสปอนบอสสำเร็จทั้งหมด ${count} แมพ`);
        return;
      }
      const inst =
        mapInstances.get(rest) ??
        Array.from(mapInstances.values()).find(
          (v) => v.mapData.mapId.toLowerCase() === rest.toLowerCase(),
        );
      if (!inst) {
        console.log(`[Console] ไม่พบแมพ "${rest}" — พิมพ์ "maps" เพื่อดูรายชื่อ mapId`);
        return;
      }
      if (!inst.bossMonster) {
        console.log(`[Console] แมพ "${inst.mapData.mapId}" ไม่มีบอสให้สปอน`);
        return;
      }
      forceSpawnBossInInstance(inst);
      console.log(
        `[Console] เสกบอส ${inst.bossMonster.stats.name} ในแมพ ${inst.mapData.mapId} สำเร็จ`,
      );
      return;
    }

    if (cmd === 'maintenance' || cmd === 'maint') {
      const arg = rest.toLowerCase();
      if (!arg || arg === 'status') {
        console.log(
          `[Console] โหมดปิดปรับปรุง (Maintenance): ${serverMaintenanceMode ? 'ON (เปิดอยู่)' : 'OFF (ปิดอยู่)'}`,
        );
        return;
      }
      if (arg === 'on' || arg === 'true' || arg === '1') {
        serverMaintenanceMode = true;
        emitSystemChat('เซิร์ฟเวอร์กำลังเข้าสู่โหมดปิดปรับปรุง กรุณาออกจากเกมชั่วคราว');
        broadcastToAll({ type: 'force_save', reason: 'maintenance' });
        const count = clients.size;
        setTimeout(() => {
          for (const c of Array.from(clients.values())) {
            disconnectClientFromConsole(c, 'เซิร์ฟเวอร์ปิดปรับปรุงชั่วคราว', 4001);
          }
          console.log(`[Console] เปิดโหมด Maintenance แล้ว (ตัดการเชื่อมต่อ ${count} ซ็อกเก็ต)`);
        }, 400);
        return;
      }
      if (arg === 'off' || arg === 'false' || arg === '0') {
        serverMaintenanceMode = false;
        console.log('[Console] ปิดโหมด Maintenance แล้ว — เซิร์ฟเวอร์กลับมา ONLINE พร้อมรับผู้เล่น');
        return;
      }
      console.log('[Console] วิธีใช้: maintenance <on|off|status>');
      return;
    }

    if (cmd === 'saveall') {
      const activeSockets = Array.from(clients.values()).filter(
        (c) => Boolean(c.player) && c.ws.readyState === WebSocket.OPEN,
      ).length;
      broadcastToAll({ type: 'force_save', reason: 'console_saveall' });
      emitSystemChat('ระบบกำลังบันทึกข้อมูลตัวละครทั้งหมด...');
      console.log(
        `[Console] ส่งคำสั่ง saveall ไปยังผู้เล่นออนไลน์ ${activeSockets} คน (บันทึกลง XVer SQLite) แล้ว`,
      );
      return;
    }

    if (cmd === 'backup') {
      try {
        const result = backupSqliteDatabase(rest);
        console.log(
          `[Console] สำรองฐานข้อมูล SQLite สำเร็จ: ${result.backupPath} (${(result.sizeBytes / 1024).toFixed(1)} KB | users=${result.counts.users}, chars=${result.counts.characters}, names=${result.counts.names})`,
        );
      } catch (err) {
        console.error('[Console] สำรองฐานข้อมูล SQLite ไม่สำเร็จ:', err);
      }
      return;
    }

    if (cmd === 'stop' || cmd === 'quit' || cmd === 'exit') {
      if (shuttingDown) return;
      shuttingDown = true;
      console.log('[Console] กำลังสั่งบันทึกข้อมูลผู้เล่นและปิดเซิร์ฟเวอร์อย่างปลอดภัย...');
      emitSystemChat('เซิร์ฟเวอร์กำลังปิดทำการชั่วคราว กำลังบันทึกข้อมูล...');
      broadcastToAll({ type: 'force_save', reason: 'server_shutdown' });
      setTimeout(() => {
        clearInterval(heartbeatInterval);
        for (const c of Array.from(clients.values())) {
          try {
            c.ws.close(1001, 'Server shutting down');
          } catch {
            // ignore close error
          }
        }
        wss.close(() => {
          server.close(() => {
            try {
              sqliteDb.close();
            } catch {
              // ignore sqlite close error
            }
            console.log('[Console] ปิดเซิร์ฟเวอร์เรียบร้อยแล้ว');
            process.exit(0);
          });
        });
        setTimeout(() => {
          try {
            sqliteDb.close();
          } catch {
            // ignore sqlite close error
          }
          process.exit(0);
        }, 2500).unref();
      }, 600);
      return;
    }

    console.log(`[Console] ไม่รู้จักคำสั่ง "${cmd}" — พิมพ์ "help" เพื่อดูคำสั่งทั้งหมด`);
  };

  if (process.stdin && !process.stdin.destroyed) {
    try {
      const rl = readline.createInterface({
        input: process.stdin,
        terminal: Boolean(process.stdin.isTTY),
      });
      rl.on('line', (line) => {
        try {
          runConsoleCommand(line);
        } catch (cmdErr) {
          console.error('[Console] Command error:', cmdErr);
        }
      });
      rl.on('close', () => {
        // Keep server running even when stdin closes (e.g., background/nohup)
      });
      rl.on('error', () => {
        // Ignore stdin stream errors in restricted environments
      });
    } catch {
      // Ignore stdin attach errors in restricted environments
    }
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(
      `[Aetherknight Server] Running on http://0.0.0.0:${PORT} (ws path /ws) — Type "help" for XVer console commands`,
    );
  });
}

startServer().catch((err) => {
  console.error('[Aetherknight Server] Fatal startup error:', err);
  process.exit(1);
});
