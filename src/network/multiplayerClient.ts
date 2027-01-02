import { GAME_SERVER_WS_URL } from '../config/gameServerConfig.ts';
import {
  resolveFirstCharacterClassId,
  toPlayableCharacterClass,
} from '../firebase/xverCharacterApi.ts';
import type { CharacterClass } from '../game/mapData.ts';
import type { ArmorSetTier, EquippedGearMap } from '../game/progression.ts';
import type {
  ChatChannel,
  ChatMessage,
  ClientToServerMessage,
  CombatCastAction,
  CombatEffectPayload,
  GuildRole,
  NetworkMonsterAIState,
  NetworkMonsterState,
  NetworkPlayerState,
  NetworkWorldDrop,
  RemotePlayerSummary,
  ServerToClientMessage,
  WorldDropKind,
} from '../shared/multiplayer.ts';

export type ServerMessageListener = (msg: ServerToClientMessage) => void;
export type ConnectionStateListener = (connected: boolean, selfId: string | null) => void;
export type PingListener = (pingMs: number | null) => void;

export const MULTIPLAYER_WS_URL = GAME_SERVER_WS_URL;
export const WS_DISCONNECT_OFFLINE_MS = 5_000;

const VALID_ARMOR_SETS: ReadonlySet<ArmorSetTier> = new Set([
  'lv1',
  'lv10',
  'lv20',
  'lv30',
  'lv40',
  'lv50',
  'lv75',
]);
const VALID_WEAPON_MODES: ReadonlySet<NetworkPlayerState['weaponMode']> = new Set([
  'sword',
  'bow',
  'orb',
  'dagger',
]);
const VALID_CLASSES: ReadonlySet<CharacterClass> = new Set(['knight', 'mage', 'elf', 'assassin']);
const VALID_GUILD_ROLES: ReadonlySet<GuildRole> = new Set(['leader', 'vice_leader', 'member']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function parseOptionalFiniteNumber(value: unknown): number | null {
  if (typeof value === 'boolean' || value === null || value === undefined) return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

export function toSafeFiniteNumber(value: unknown, fallback = 0): number {
  const parsed = parseOptionalFiniteNumber(value);
  return parsed !== null ? parsed : fallback;
}

function readNonEmptyString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function resolveOnlineCount(
  raw: Record<string, unknown>,
  playersLength: number,
  fallbackMin = 0,
): number {
  const candidates: unknown[] = [
    raw.onlineTotal,
    raw.online,
    Array.isArray(raw.onlinePlayers) ? raw.onlinePlayers.length : raw.onlinePlayers,
    raw.count,
    playersLength,
  ];
  for (const c of candidates) {
    const num = parseOptionalFiniteNumber(c);
    if (num !== null && num >= 0) {
      return Math.max(fallbackMin, Math.round(num));
    }
  }
  return fallbackMin;
}

function normalizeMapId(inner: Record<string, unknown> | null, outer: Record<string, unknown>): string {
  const innerMap = readNonEmptyString(inner?.mapId) || readNonEmptyString(inner?.map);
  if (innerMap && innerMap !== 'default') return innerMap;
  const outerMap = readNonEmptyString(outer.mapId) || readNonEmptyString(outer.map);
  if (outerMap && outerMap !== 'default') return outerMap;
  return innerMap || outerMap || '';
}

function normalizeRemotePlayer(raw: unknown): NetworkPlayerState | null {
  if (!isRecord(raw)) return null;
  const inner = isRecord(raw.player) ? raw.player : null;
  // Ignore uninitialized placeholder shells emitted by the VPS before a client sends join_world.
  if (
    !inner &&
    !readNonEmptyString(raw.name) &&
    !readNonEmptyString(raw.displayName) &&
    !readNonEmptyString(raw.username) &&
    !readNonEmptyString(raw.characterClass) &&
    !readNonEmptyString(raw.classId) &&
    !readNonEmptyString(raw.class_id) &&
    !readNonEmptyString(raw.accountUid) &&
    !readNonEmptyString(raw.uid) &&
    parseOptionalFiniteNumber(raw.level) === null
  ) {
    return null;
  }
  const src: Record<string, unknown> = inner ? { ...raw, ...inner } : raw;

  const outerId = readNonEmptyString(raw.id);
  const innerId = readNonEmptyString(inner?.id);
  const fallbackUid =
    readNonEmptyString(src.uid) || readNonEmptyString(src.accountUid) || readNonEmptyString(raw.playerId);
  const id =
    outerId && outerId !== 'local'
      ? outerId
      : innerId && innerId !== 'local'
        ? innerId
        : outerId || innerId || fallbackUid;
  if (!id) return null;

  // Prefer inner player coordinates/stats when wrapped by VPS so stale outer defaults (0,0,0) don't overwrite real positions.
  const coordSrc = inner ?? raw;
  const rawClassId = resolveFirstCharacterClassId(
    typeof src.classId === 'string' ? src.classId : undefined,
    typeof src.class_id === 'string' ? src.class_id : undefined,
    typeof src.characterClass === 'string' ? src.characterClass : undefined,
    typeof raw.classId === 'string' ? raw.classId : undefined,
    typeof raw.class_id === 'string' ? raw.class_id : undefined,
    typeof raw.characterClass === 'string' ? raw.characterClass : undefined,
  );
  let characterClass: CharacterClass | undefined;
  if (rawClassId) {
    try {
      characterClass = toPlayableCharacterClass(rawClassId);
    } catch {
      characterClass = undefined;
    }
  }
  const rawWeapon = readNonEmptyString(src.weaponMode);
  const weaponMode: NetworkPlayerState['weaponMode'] = VALID_WEAPON_MODES.has(
    rawWeapon as NetworkPlayerState['weaponMode'],
  )
    ? (rawWeapon as NetworkPlayerState['weaponMode'])
    : characterClass === 'mage'
      ? 'orb'
      : characterClass === 'elf'
        ? 'bow'
        : characterClass === 'assassin'
          ? 'dagger'
          : 'sword';
  const rawSet = readNonEmptyString(src.equippedSet);
  const equippedSet: ArmorSetTier = VALID_ARMOR_SETS.has(rawSet as ArmorSetTier)
    ? (rawSet as ArmorSetTier)
    : 'lv1';
  const equippedGear: EquippedGearMap = {
    helm: 'lv1',
    armor: 'lv1',
    arms: 'lv1',
    boots: 'lv1',
    ring: 'lv1',
    neck: 'lv1',
    sword: characterClass === 'knight' ? 'lv1' : 'none',
    bow: characterClass === 'elf' ? 'lv1' : 'none',
    orb: characterClass === 'mage' ? 'lv1' : 'none',
    dagger: characterClass === 'assassin' ? 'lv1' : 'none',
    ...(isRecord(src.equippedGear) ? (src.equippedGear as Partial<EquippedGearMap>) : {}),
  };

  const maxHp = Math.max(1, Math.round(toSafeFiniteNumber(src.maxHp, 100)));
  const hp = Math.max(0, Math.min(maxHp, Math.round(toSafeFiniteNumber(src.hp, maxHp))));
  const level = Math.max(1, Math.round(toSafeFiniteNumber(src.level, 1)));
  const name =
    readNonEmptyString(src.name) ||
    readNonEmptyString(src.displayName) ||
    readNonEmptyString(src.username) ||
    '';
  const rawRole = readNonEmptyString(src.guildRole);
  const guildRole = VALID_GUILD_ROLES.has(rawRole as GuildRole) ? (rawRole as GuildRole) : undefined;
  const plus15 = isRecord(src.armorPlus15Pieces)
    ? {
        chest: Boolean(src.armorPlus15Pieces.chest),
        arms: Boolean(src.armorPlus15Pieces.arms),
        legs: Boolean(src.armorPlus15Pieces.legs),
      }
    : undefined;
  const resolvedAccountUid =
    readNonEmptyString(src.accountUid) || readNonEmptyString(src.uid) || undefined;
  const rawAnimState = readNonEmptyString(src.animState) || readNonEmptyString(src.actionName);

  return {
    id,
    ...(resolvedAccountUid ? { accountUid: resolvedAccountUid } : {}),
    ...(readNonEmptyString(src.slotId) ? { slotId: readNonEmptyString(src.slotId) } : {}),
    name,
    level,
    ...(src.isGm ? { isGm: true } : {}),
    mapId: normalizeMapId(inner, raw),
    x: toSafeFiniteNumber(coordSrc.x, toSafeFiniteNumber(raw.x, 0)),
    y: toSafeFiniteNumber(coordSrc.y, toSafeFiniteNumber(raw.y, 0)),
    z: toSafeFiniteNumber(coordSrc.z, toSafeFiniteNumber(raw.z, 0)),
    yaw: toSafeFiniteNumber(src.yaw, toSafeFiniteNumber(src.rotation, 0)),
    vx: toSafeFiniteNumber(src.vx, 0),
    vy: toSafeFiniteNumber(src.vy, 0),
    vz: toSafeFiniteNumber(src.vz, 0),
    hp,
    maxHp,
    ...(characterClass ? { characterClass } : {}),
    weaponMode,
    armorEquipped: typeof src.armorEquipped === 'boolean' ? src.armorEquipped : true,
    equippedSet,
    equippedGear,
    ...(parseOptionalFiniteNumber(src.weaponUpgradeTier) !== null
      ? { weaponUpgradeTier: toSafeFiniteNumber(src.weaponUpgradeTier, 0) as NetworkPlayerState['weaponUpgradeTier'] }
      : {}),
    ...(parseOptionalFiniteNumber(src.armorButterflyTier) !== null
      ? {
          armorButterflyTier: toSafeFiniteNumber(
            src.armorButterflyTier,
            0,
          ) as NetworkPlayerState['armorButterflyTier'],
        }
      : {}),
    ...(parseOptionalFiniteNumber(src.armorUpgradeLevel) !== null
      ? { armorUpgradeLevel: Math.max(0, Math.round(toSafeFiniteNumber(src.armorUpgradeLevel, 0))) }
      : {}),
    ...(plus15 ? { armorPlus15Pieces: plus15 } : {}),
    isTransformed: Boolean(src.isTransformed),
    isSliding: Boolean(src.isSliding) || rawAnimState === 'slide',
    ...(src.isMining || rawAnimState === 'mining' ? { isMining: true } : {}),
    isDead: Boolean(src.isDead) || rawAnimState === 'dead',
    ...(rawAnimState ? { actionName: rawAnimState } : {}),
    ...(parseOptionalFiniteNumber(src.actionSeq) !== null
      ? { actionSeq: toSafeFiniteNumber(src.actionSeq, 0) }
      : {}),
    ...(readNonEmptyString(src.guildId) ? { guildId: readNonEmptyString(src.guildId) } : {}),
    ...(readNonEmptyString(src.guildName) ? { guildName: readNonEmptyString(src.guildName) } : {}),
    ...(guildRole ? { guildRole } : {}),
    ...(readNonEmptyString(src.partyId) ? { partyId: readNonEmptyString(src.partyId) } : {}),
    ...(src.inPvp ? { inPvp: true } : {}),
  };
}

function isSelfPlayer(
  p: { id?: string; accountUid?: string; uid?: string },
  selfId: string | null,
  selfUid: string | null,
): boolean {
  if (selfId && p.id && p.id === selfId) return true;
  if (selfUid) {
    if (p.id && p.id === selfUid) return true;
    if (p.accountUid && p.accountUid === selfUid) return true;
    if (p.uid && p.uid === selfUid) return true;
  }
  return false;
}

function playersToSummaries(
  players: NetworkPlayerState[],
  selfId: string | null,
  selfUid: string | null = null,
): RemotePlayerSummary[] {
  const seenKeys = new Set<string>();
  const summaries: RemotePlayerSummary[] = [];
  for (const p of players) {
    if (!p.id || isSelfPlayer(p, selfId, selfUid)) continue;
    const dedupeKey = p.accountUid || p.id;
    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);
    summaries.push({
      id: p.id,
      ...(p.accountUid ? { uid: p.accountUid } : {}),
      name: p.name,
      level: p.level,
      characterClass: p.characterClass,
      mapId: p.mapId,
      hp: Math.max(0, Math.round(p.hp)),
      maxHp: Math.max(1, Math.round(p.maxHp)),
      ...(p.isGm ? { isGm: true } : {}),
      ...(p.guildId ? { guildId: p.guildId, guildName: p.guildName, guildRole: p.guildRole } : {}),
      ...(p.partyId ? { partyId: p.partyId } : {}),
      ...(p.inPvp ? { inPvp: true } : {}),
    });
  }
  return summaries;
}

function dedupeOnlineSummaries(
  rawSummaries: RemotePlayerSummary[],
  selfId: string | null,
  selfUid: string | null,
): RemotePlayerSummary[] {
  const seen = new Set<string>();
  const result: RemotePlayerSummary[] = [];
  for (const p of rawSummaries) {
    if (!isRecord(p)) continue;
    const id = readNonEmptyString(p.id);
    const uid = readNonEmptyString(p.uid);
    if (!id && !uid) continue;
    if (isSelfPlayer({ id, uid }, selfId, selfUid)) continue;
    const key = uid || id;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ ...p, id: id || uid, ...(uid ? { uid } : {}) });
  }
  return result;
}

const VALID_MONSTER_STATES: ReadonlySet<NetworkMonsterAIState> = new Set([
  'patrol',
  'chase',
  'windup',
  'attack',
  'hitstun',
  'dead',
]);

function normalizeNetworkMonster(raw: unknown): NetworkMonsterState | null {
  if (!isRecord(raw)) return null;
  const mobId = readNonEmptyString(raw.mobId) || readNonEmptyString(raw.id);
  if (!mobId) return null;
  const templateId = (readNonEmptyString(raw.templateId) ||
    readNonEmptyString(raw.kind) ||
    'lv1_slime') as NetworkMonsterState['templateId'];
  const rawState = readNonEmptyString(raw.state);
  const state: NetworkMonsterAIState = VALID_MONSTER_STATES.has(rawState as NetworkMonsterAIState)
    ? (rawState as NetworkMonsterAIState)
    : 'patrol';
  const maxHp = Math.max(1, Math.round(toSafeFiniteNumber(raw.maxHp, 100)));
  const hp = Math.max(0, Math.min(maxHp, Math.round(toSafeFiniteNumber(raw.hp, maxHp))));
  const targetPlayerId = readNonEmptyString(raw.targetPlayerId) || null;
  const targetUid = readNonEmptyString(raw.targetUid) || null;
  return {
    id: mobId,
    mobId,
    kind: templateId,
    templateId,
    name: readNonEmptyString(raw.name) || 'Monster',
    level: Math.max(1, Math.round(toSafeFiniteNumber(raw.level, 1))),
    isBoss: Boolean(raw.isBoss),
    x: toSafeFiniteNumber(raw.x, 0),
    y: toSafeFiniteNumber(raw.y, 0),
    z: toSafeFiniteNumber(raw.z, 0),
    yaw: toSafeFiniteNumber(raw.yaw, 0),
    hp,
    maxHp,
    state,
    targetPlayerId,
    targetUid,
    bossSlamMode: Boolean(raw.bossSlamMode),
  };
}

function normalizeMonstersArray(raw: unknown): NetworkMonsterState[] {
  if (!Array.isArray(raw)) return [];
  const list: NetworkMonsterState[] = [];
  for (const item of raw) {
    const mob = normalizeNetworkMonster(item);
    if (mob) list.push(mob);
  }
  return list;
}

const VALID_COMBAT_ACTIONS: ReadonlySet<CombatCastAction> = new Set([
  'attack',
  'skill',
  'slide',
  'jump',
  'plunge',
  'air_volley',
  'transform',
]);

function normalizeCombatEffect(raw: Record<string, unknown>): ({ type: 'combat:effect' } & CombatEffectPayload) | null {
  const rawUid = readNonEmptyString(raw.uid) || undefined;
  const casterUid = readNonEmptyString(raw.casterUid) || rawUid || undefined;
  const casterId =
    readNonEmptyString(raw.casterId) ||
    readNonEmptyString(raw.playerId) ||
    readNonEmptyString(raw.id) ||
    casterUid ||
    '';
  if (!casterId && !casterUid) return null;
  const tp = isRecord(raw.targetPos) ? raw.targetPos : raw;
  const dirObj =
    isRecord(raw.dir) &&
    parseOptionalFiniteNumber(raw.dir.x) !== null &&
    parseOptionalFiniteNumber(raw.dir.z) !== null
      ? {
          x: toSafeFiniteNumber(raw.dir.x, 0),
          y: toSafeFiniteNumber(raw.dir.y, 0),
          z: toSafeFiniteNumber(raw.dir.z, 0),
        }
      : undefined;
  const explicitYaw = parseOptionalFiniteNumber(raw.yaw ?? raw.aimYaw);
  const derivedYaw =
    explicitYaw !== null
      ? explicitYaw
      : dirObj && (Math.abs(dirObj.x) > 1e-4 || Math.abs(dirObj.z) > 1e-4)
        ? Math.atan2(dirObj.x, dirObj.z)
        : 0;
  const rawAction = readNonEmptyString(raw.action);
  const action = VALID_COMBAT_ACTIONS.has(rawAction as CombatCastAction)
    ? (rawAction as CombatCastAction)
    : undefined;
  const targetId = readNonEmptyString(raw.targetId) || undefined;
  return {
    type: 'combat:effect',
    ...(casterUid ? { casterUid } : {}),
    casterId: casterId || casterUid || '',
    skillId: readNonEmptyString(raw.skillId) || 'basic_attack',
    level: Math.max(1, Math.round(toSafeFiniteNumber(raw.level, 1))),
    targetPos: {
      x: toSafeFiniteNumber(tp.x ?? raw.targetX, 0),
      y: toSafeFiniteNumber(tp.y ?? raw.targetY, 0),
      z: toSafeFiniteNumber(tp.z ?? raw.targetZ, 0),
    },
    ...(targetId ? { targetId } : {}),
    ...(dirObj ? { dir: dirObj } : {}),
    yaw: derivedYaw,
    seed: Math.max(0, Math.floor(toSafeFiniteNumber(raw.seed ?? raw.seq, 0))),
    castAt: toSafeFiniteNumber(raw.castAt ?? raw.serverTime, Date.now()),
    ...(action ? { action } : {}),
    ...(parseOptionalFiniteNumber(raw.comboStep) !== null
      ? { comboStep: Math.round(toSafeFiniteNumber(raw.comboStep, 1)) }
      : {}),
    ...(parseOptionalFiniteNumber(raw.skillSlot) !== null
      ? { skillSlot: Math.round(toSafeFiniteNumber(raw.skillSlot, 1)) }
      : {}),
    ...(typeof raw.isSlideCombo === 'boolean' ? { isSlideCombo: raw.isSlideCombo } : {}),
    ...(typeof raw.toSeraphic === 'boolean' ? { toSeraphic: raw.toSeraphic } : {}),
  };
}

const VALID_DROP_KINDS: ReadonlySet<WorldDropKind> = new Set([
  'gold',
  'hp_potion',
  'exp_potion',
  'mana_shard',
  'ancient_key',
  'magic_scroll',
  'beast_trophy',
  'boss_core',
  'gear_piece',
  'upgrade_stone_normal',
  'upgrade_stone_high',
  'upgrade_stone_super',
]);

function normalizeRoomDrop(raw: unknown, fallbackMapId = ''): NetworkWorldDrop | null {
  if (!isRecord(raw)) return null;
  const src = isRecord(raw.drop) ? raw.drop : raw;
  const id = readNonEmptyString(src.dropId) || readNonEmptyString(src.id);
  if (!id) return null;
  const rawKind = readNonEmptyString(src.kind) || readNonEmptyString(src.itemId) || 'gold';
  const kind: WorldDropKind = VALID_DROP_KINDS.has(rawKind as WorldDropKind)
    ? (rawKind as WorldDropKind)
    : 'gold';
  const rawTier = readNonEmptyString(src.gearTier);
  const gearTier = VALID_ARMOR_SETS.has(rawTier as ArmorSetTier)
    ? (rawTier as ArmorSetTier)
    : undefined;
  const gearPiece = readNonEmptyString(src.gearPiece) as NetworkWorldDrop['gearPiece'] | '';
  return {
    id,
    mapId: readNonEmptyString(src.mapId) || readNonEmptyString(raw.mapId) || fallbackMapId,
    kind,
    amount: Math.max(1, Math.round(toSafeFiniteNumber(src.amount ?? src.qty, 1))),
    ...(gearTier ? { gearTier } : {}),
    ...(gearPiece ? { gearPiece } : {}),
    ...(parseOptionalFiniteNumber(src.upgradePlus) !== null
      ? { upgradePlus: Math.max(0, Math.round(toSafeFiniteNumber(src.upgradePlus, 0))) }
      : {}),
    x: toSafeFiniteNumber(src.x, 0),
    y: toSafeFiniteNumber(src.y, 0),
    z: toSafeFiniteNumber(src.z, 0),
    createdAt: toSafeFiniteNumber(src.createdAt ?? src.ts, Date.now()),
    ...(readNonEmptyString(src.ownerHintId ?? src.ownerUid)
      ? { ownerHintId: readNonEmptyString(src.ownerHintId ?? src.ownerUid) }
      : {}),
  };
}

function resolveAnimStateFromPlayer(player: NetworkPlayerState): string {
  if (player.isDead) return 'dead';
  if (player.isSliding) return 'slide';
  if (player.isMining) return 'mining';
  if (player.actionName) return player.actionName;
  const speedSq = (player.vx ?? 0) * (player.vx ?? 0) + (player.vz ?? 0) * (player.vz ?? 0);
  if (speedSq > 0.08) return 'run';
  return 'idle';
}

const VALID_CHAT_CHANNELS: ReadonlySet<ChatChannel> = new Set([
  'all',
  'system',
  'world',
  'guild',
  'party',
]);

function normalizeChatMessage(raw: unknown): ChatMessage | null {
  if (!isRecord(raw)) return null;
  const src = isRecord(raw.message) ? raw.message : raw;
  const text = readNonEmptyString(src.text) || readNonEmptyString(src.content);
  if (!text) return null;
  const rawChannel = readNonEmptyString(src.channel);
  const channel: ChatChannel = VALID_CHAT_CHANNELS.has(rawChannel as ChatChannel)
    ? (rawChannel as ChatChannel)
    : 'world';
  const senderId =
    readNonEmptyString(src.senderId) ||
    readNonEmptyString(src.playerId) ||
    readNonEmptyString(src.id) ||
    'unknown';
  const createdAt = toSafeFiniteNumber(src.createdAt ?? src.ts ?? src.timestamp, Date.now());
  const msgId =
    readNonEmptyString(src.id) ||
    `${senderId}_${createdAt}_${Math.random().toString(36).slice(2, 7)}`;
  return {
    id: msgId,
    channel,
    senderId,
    senderName: readNonEmptyString(src.senderName) || readNonEmptyString(src.name),
    senderLevel: Math.max(1, Math.round(toSafeFiniteNumber(src.senderLevel ?? src.level, 1))),
    ...(src.isGm ? { isGm: true } : {}),
    ...(readNonEmptyString(src.mapId) ? { mapId: readNonEmptyString(src.mapId) } : {}),
    text,
    createdAt,
  };
}

const connectedClients = new Set<MultiplayerClient>();
const globalConnListeners = new Set<(connected: boolean) => void>();
const globalServerMessageListeners = new Set<ServerMessageListener>();
let lastDisconnectedAt: number | null = null;
let authTokenProvider: (() => Promise<string | null> | string | null) | null = null;
let lobbyAuthToken: string | null = null;
let lobbyAuthUid: string | null = null;
let lobbySocketClient: MultiplayerClient | null = null;
const recentGlobalEventKeys = new Map<string, number>();

function notifyGlobalConnectionState(): void {
  const online = isConnected();
  if (online) {
    lastDisconnectedAt = null;
  } else if (lastDisconnectedAt === null) {
    lastDisconnectedAt = Date.now();
  }
  for (const listener of globalConnListeners) {
    listener(online);
  }
}

export function isConnected(): boolean {
  for (const client of connectedClients) {
    if (client.isConnected()) return true;
  }
  return false;
}

export function getDisconnectedDurationMs(): number {
  if (isConnected() || lastDisconnectedAt === null) return 0;
  return Math.max(0, Date.now() - lastDisconnectedAt);
}

const globalForceSaveListeners = new Set<(reason?: string) => void>();

export function subscribeConnectionState(listener: (connected: boolean) => void): () => void {
  globalConnListeners.add(listener);
  return () => {
    globalConnListeners.delete(listener);
  };
}

export function subscribeForceSave(listener: (reason?: string) => void): () => void {
  globalForceSaveListeners.add(listener);
  return () => {
    globalForceSaveListeners.delete(listener);
  };
}

export function subscribeGlobalServerMessages(listener: ServerMessageListener): () => void {
  globalServerMessageListeners.add(listener);
  return () => {
    globalServerMessageListeners.delete(listener);
  };
}

function getGlobalEventDedupeKey(msg: ServerToClientMessage): string | null {
  switch (msg.type) {
    case 'friend:request':
      return `friend:request:${msg.requestId || msg.id || msg.fromUid || msg.fromId || ''}`;
    case 'friend:accepted':
      return `friend:accepted:${msg.friendUid || msg.friendId || msg.name || ''}`;
    case 'friend:removed':
      return `friend:removed:${msg.friendUid || msg.friendId || ''}`;
    case 'social:request':
      return `social:request:${msg.invite.kind}:${msg.invite.requestId || msg.invite.id}`;
    case 'party_invite_received':
      return `party_invite:${msg.invite.requestId || msg.invite.id}`;
    case 'trade_request_received':
      return `trade_invite:${msg.invite.requestId || msg.invite.id}`;
    case 'pvp_challenge_received':
      return `pvp_invite:${msg.invite.requestId || msg.invite.id}`;
    case 'pvp_end':
      return `pvp_end:${msg.matchId}`;
    case 'trade_complete':
      return `trade_complete:${msg.result.tradeId}`;
    case 'social_notice':
      return `social_notice:${msg.text}`;
    default:
      return null;
  }
}

function emitGlobalServerMessage(msg: ServerToClientMessage): void {
  if (globalServerMessageListeners.size === 0) return;
  const dedupeKey = getGlobalEventDedupeKey(msg);
  if (dedupeKey) {
    const now = Date.now();
    for (const [k, ts] of recentGlobalEventKeys.entries()) {
      if (now - ts > 1500) recentGlobalEventKeys.delete(k);
    }
    const prevTs = recentGlobalEventKeys.get(dedupeKey);
    if (prevTs !== undefined && now - prevTs < 1200) {
      return;
    }
    recentGlobalEventKeys.set(dedupeKey, now);
  }
  for (const listener of globalServerMessageListeners) {
    try {
      listener(msg);
    } catch {
      // Ignore subscriber errors
    }
  }
}

export function setMultiplayerAuthTokenProvider(
  provider: (() => Promise<string | null> | string | null) | null,
): void {
  authTokenProvider = provider;
}

export function ensureLobbySocketAuthenticated(token: string, uid: string): void {
  const cleanToken = token.trim();
  const cleanUid = uid.trim();
  if (!cleanToken || !cleanUid) return;
  lobbyAuthToken = cleanToken;
  lobbyAuthUid = cleanUid;

  if (!lobbySocketClient) {
    lobbySocketClient = new MultiplayerClient();
  }
  lobbySocketClient.connectLobby(cleanUid, cleanToken);

  for (const client of connectedClients) {
    client.sendAuthPacket(cleanToken, cleanUid);
  }
}

export function disconnectLobbySocket(): void {
  lobbyAuthToken = null;
  lobbyAuthUid = null;
  recentGlobalEventKeys.clear();
  if (lobbySocketClient) {
    lobbySocketClient.dispose();
    lobbySocketClient = null;
  }
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private listeners = new Set<ServerMessageListener>();
  private connListeners = new Set<ConnectionStateListener>();
  private pingListeners = new Set<PingListener>();
  private reconnectTimer: number | null = null;
  private heartbeatTimer: number | null = null;
  private disposed = false;
  private selfId: string | null = null;
  private connected = false;
  private knownPlayers = new Map<string, NetworkPlayerState>();
  private lastJoinPayload: NetworkPlayerState | null = null;
  private lastRoomAnimState = 'idle';
  private lastPlayerMoveSentAt = 0;
  private lastSeenByKey = new Map<string, number>();
  private lastSeqByKey = new Map<string, number>();
  private pingMs: number | null = null;
  private pendingPingSentAt: number | null = null;
  private visibilityHandler: (() => void) | null = null;

  private getSelfUid(): string | null {
    const uid = this.lastJoinPayload?.accountUid;
    return typeof uid === 'string' && uid.trim() ? uid.trim() : null;
  }

  private getCanonicalKey(p: NetworkPlayerState): string {
    return p.accountUid && p.accountUid.trim() ? p.accountUid.trim() : p.id;
  }

  private pruneStalePlayers(nowMs = Date.now()): void {
    const MAX_STALE_MS = 22_000;
    for (const [key, seenAt] of this.lastSeenByKey.entries()) {
      if (nowMs - seenAt > MAX_STALE_MS) {
        this.lastSeenByKey.delete(key);
        this.lastSeqByKey.delete(key);
        this.knownPlayers.delete(key);
      }
    }
  }

  private mergeIntoKnownPlayers(
    incoming: NetworkPlayerState,
    rawPlayerSrc: Record<string, unknown> | null,
    isRoomSyncPartial: boolean,
    seq: number | null = null,
    nowMs = Date.now(),
  ): NetworkPlayerState | null {
    const selfUid = this.getSelfUid();
    if (isSelfPlayer(incoming, this.selfId, selfUid)) {
      return null;
    }
    const key = this.getCanonicalKey(incoming);
    if (!key) return null;

    if (seq !== null) {
      const prevSeq = this.lastSeqByKey.get(key);
      if (prevSeq !== undefined && seq > 0 && prevSeq > 0 && seq < prevSeq) {
        return this.knownPlayers.get(key) ?? null;
      }
      if (seq > 0) this.lastSeqByKey.set(key, seq);
    }

    // Check existing by canonical key OR matching id/accountUid (unify legacy socket-ID + room-sync UID entries!)
    let prev = this.knownPlayers.get(key);
    let legacyKeyToDelete: string | null = null;
    if (!prev) {
      for (const [k, existing] of this.knownPlayers.entries()) {
        if (
          existing.id === incoming.id ||
          (incoming.accountUid && existing.accountUid === incoming.accountUid) ||
          (incoming.accountUid && existing.id === incoming.accountUid) ||
          (existing.accountUid && existing.accountUid === incoming.id)
        ) {
          prev = existing;
          if (k !== key) legacyKeyToDelete = k;
          break;
        }
      }
    }
    if (legacyKeyToDelete) {
      this.knownPlayers.delete(legacyKeyToDelete);
      this.lastSeenByKey.delete(legacyKeyToDelete);
      this.lastSeqByKey.delete(legacyKeyToDelete);
    }

    const srcInner = rawPlayerSrc && isRecord(rawPlayerSrc.player) ? rawPlayerSrc.player : rawPlayerSrc;
    const hasExplicitClass = Boolean(
      srcInner &&
        (readNonEmptyString(srcInner.classId) ||
          readNonEmptyString(srcInner.class_id) ||
          readNonEmptyString(srcInner.characterClass)),
    );
    const hasExplicitGear = Boolean(srcInner && isRecord(srcInner.equippedGear));
    const hasExplicitWeapon = Boolean(srcInner && readNonEmptyString(srcInner.weaponMode));
    const hasExplicitGm = Boolean(srcInner && typeof srcInner.isGm === 'boolean');
    const hasExplicitGuild = Boolean(
      srcInner && (readNonEmptyString(srcInner.guildName) || readNonEmptyString(srcInner.guildId)),
    );
    const animState = srcInner
      ? readNonEmptyString(srcInner.animState) || readNonEmptyString(srcInner.actionName)
      : '';

    if (!prev && (!incoming.name || !incoming.characterClass)) {
      return null;
    }

    const merged: NetworkPlayerState = prev
      ? {
          ...prev,
          ...incoming,
          id: incoming.accountUid || prev.accountUid || incoming.id || prev.id,
          ...(incoming.accountUid || prev.accountUid
            ? { accountUid: incoming.accountUid || prev.accountUid }
            : {}),
          name: incoming.name || prev.name,
          level: isRoomSyncPartial
            ? Math.max(prev.level, incoming.level)
            : incoming.level >= 1
              ? incoming.level
              : prev.level,
          isGm: hasExplicitGm ? Boolean(incoming.isGm) : prev.isGm || Boolean(incoming.isGm),
          characterClass: hasExplicitClass && incoming.characterClass ? incoming.characterClass : prev.characterClass,
          weaponMode: hasExplicitWeapon
            ? incoming.weaponMode
            : hasExplicitClass && incoming.characterClass && incoming.characterClass !== prev.characterClass
              ? incoming.weaponMode
              : prev.weaponMode,
          equippedGear: hasExplicitGear ? incoming.equippedGear : prev.equippedGear,
          equippedSet: srcInner && readNonEmptyString(srcInner.equippedSet) ? incoming.equippedSet : prev.equippedSet,
          armorEquipped:
            srcInner && typeof srcInner.armorEquipped === 'boolean'
              ? incoming.armorEquipped
              : prev.armorEquipped,
          weaponUpgradeTier:
            srcInner && parseOptionalFiniteNumber(srcInner.weaponUpgradeTier) !== null
              ? incoming.weaponUpgradeTier
              : prev.weaponUpgradeTier,
          armorButterflyTier:
            srcInner && parseOptionalFiniteNumber(srcInner.armorButterflyTier) !== null
              ? incoming.armorButterflyTier
              : prev.armorButterflyTier,
          armorUpgradeLevel:
            srcInner && parseOptionalFiniteNumber(srcInner.armorUpgradeLevel) !== null
              ? incoming.armorUpgradeLevel
              : prev.armorUpgradeLevel,
          armorPlus15Pieces:
            srcInner && isRecord(srcInner.armorPlus15Pieces)
              ? incoming.armorPlus15Pieces
              : prev.armorPlus15Pieces,
          isTransformed:
            srcInner && typeof srcInner.isTransformed === 'boolean'
              ? incoming.isTransformed
              : prev.isTransformed,
          guildId: hasExplicitGuild ? incoming.guildId : prev.guildId,
          guildName: hasExplicitGuild ? incoming.guildName : prev.guildName,
          guildRole: hasExplicitGuild ? incoming.guildRole : prev.guildRole,
          actionName: animState || prev.actionName,
          isSliding: animState ? animState === 'slide' : incoming.isSliding,
          isDead: animState ? animState === 'dead' || incoming.isDead : incoming.isDead,
          isMining: animState ? animState === 'mining' || incoming.isMining : incoming.isMining,
        }
      : {
          ...incoming,
          id: incoming.accountUid || incoming.id,
        };

    if (!merged.mapId && prev?.mapId) merged.mapId = prev.mapId;
    this.knownPlayers.set(key, merged);
    this.lastSeenByKey.set(key, nowMs);
    return merged;
  }

  public connectLobby(uid: string, token: string): void {
    this.disposed = false;
    this.selfId = uid;
    lobbyAuthToken = token;
    lobbyAuthUid = uid;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.sendAuthPacket(token, uid);
      return;
    }
    if (this.ws && this.ws.readyState === WebSocket.CONNECTING) {
      return;
    }
    this.openSocket();
  }

  public sendAuthPacket(token?: string | null, uid?: string | null): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const resolvedToken = (token ?? lobbyAuthToken ?? '').trim();
    const resolvedUid =
      (uid ?? this.lastJoinPayload?.accountUid ?? lobbyAuthUid ?? this.selfId ?? '').trim();
    const roomId = this.lastJoinPayload?.mapId;
    const characterName = this.lastJoinPayload?.name;
    if (!resolvedToken && !resolvedUid) return;
    this.send({
      type: 'auth',
      ...(resolvedToken ? { token: resolvedToken } : {}),
      ...(resolvedUid ? { uid: resolvedUid } : {}),
      ...(roomId ? { roomId } : {}),
      ...(characterName ? { characterName } : {}),
    });
  }

  public connect(initialPlayer: NetworkPlayerState): void {
    this.lastJoinPayload = initialPlayer;
    this.lastRoomAnimState = resolveAnimStateFromPlayer(initialPlayer);
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      if (this.ws.readyState === WebSocket.OPEN) {
        this.sendAuthPacket(lobbyAuthToken, initialPlayer.accountUid ?? this.selfId);
        this.send({ type: 'join_world', player: initialPlayer });
        this.sendRoomJoin(initialPlayer, this.lastRoomAnimState);
      }
      return;
    }
    this.openSocket();
  }

  private openSocket(): void {
    if (this.disposed) return;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    let ws: WebSocket;
    try {
      ws = new WebSocket(MULTIPLAYER_WS_URL);
    } catch {
      if (!isConnected() && lastDisconnectedAt === null) {
        lastDisconnectedAt = Date.now();
      }
      this.scheduleReconnect();
      return;
    }
    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws || this.disposed) {
        ws.close();
        return;
      }
      this.connected = true;
      connectedClients.add(this);
      notifyGlobalConnectionState();
      this.startHeartbeat();
      if (lobbyAuthToken) {
        this.sendAuthPacket(lobbyAuthToken, this.lastJoinPayload?.accountUid ?? lobbyAuthUid ?? this.selfId);
      } else if (authTokenProvider) {
        Promise.resolve(authTokenProvider())
          .then((freshToken) => {
            if (freshToken && this.ws === ws && ws.readyState === WebSocket.OPEN) {
              lobbyAuthToken = freshToken;
              this.sendAuthPacket(freshToken, this.lastJoinPayload?.accountUid ?? lobbyAuthUid ?? this.selfId);
            }
          })
          .catch(() => {
            // Ignore transient token lookup errors during reconnect
          });
      }
      if (this.lastJoinPayload) {
        this.send({ type: 'join_world', player: this.lastJoinPayload });
        this.sendRoomJoin(this.lastJoinPayload, this.lastRoomAnimState);
      }
      this.sendPingNow();
      this.emitConnectionState();
    };

    ws.onmessage = (ev) => {
      if (this.ws !== ws || this.disposed) return;
      let raw: unknown;
      try {
        raw = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      if (!isRecord(raw) || typeof raw.type !== 'string') return;

      if (raw.type === 'pong') {
        const sentAt =
          parseOptionalFiniteNumber(raw.t) ??
          parseOptionalFiniteNumber(raw.ts) ??
          this.pendingPingSentAt;
        if (sentAt !== null && Number.isFinite(sentAt)) {
          const rtt = Math.max(1, Math.min(9999, Math.round(Date.now() - sentAt)));
          this.pendingPingSentAt = null;
          if (this.pingMs !== rtt) {
            this.pingMs = rtt;
            this.emitPing();
          }
        }
        return;
      }

      let normalized: ServerToClientMessage;
      if (raw.type === 'world_init') {
        const nextSelfId = readNonEmptyString(raw.selfId) || readNonEmptyString(raw.id) || this.selfId || '';
        if (nextSelfId) {
          this.selfId = nextSelfId;
          this.emitConnectionState();
        }
        const nowMs = Date.now();
        this.pruneStalePlayers(nowMs);
        const selfUid = this.getSelfUid();
        const rawPlayers = Array.isArray(raw.players) ? raw.players : [];
        for (const rawP of rawPlayers) {
          const norm = normalizeRemotePlayer(rawP);
          if (!norm) continue;
          this.mergeIntoKnownPlayers(norm, isRecord(rawP) ? rawP : null, false, null, nowMs);
        }
        const players = Array.from(this.knownPlayers.values());
        const onlinePlayers = Array.isArray(raw.onlinePlayers)
          ? dedupeOnlineSummaries(raw.onlinePlayers as RemotePlayerSummary[], this.selfId, selfUid)
          : playersToSummaries(players, this.selfId, selfUid);
        const rawMapId = readNonEmptyString(raw.mapId);
        const onlineTotal = Math.max(1, onlinePlayers.length + 1);
        const bossSec = parseOptionalFiniteNumber(raw.bossNextSpawnSec);
        normalized = {
          ...(raw as unknown as Extract<ServerToClientMessage, { type: 'world_init' }>),
          type: 'world_init',
          selfId: nextSelfId,
          mapId: rawMapId && rawMapId !== 'default' ? rawMapId : '',
          serverTime: toSafeFiniteNumber(raw.serverTime ?? raw.ts, nowMs),
          onlineTotal,
          players,
          onlinePlayers,
          monsters: normalizeMonstersArray(raw.monsters),
          drops: Array.isArray(raw.drops)
            ? raw.drops
                .map((d) => normalizeRoomDrop(d, rawMapId && rawMapId !== 'default' ? rawMapId : ''))
                .filter((d): d is NetworkWorldDrop => d !== null)
            : [],
          chatHistory: Array.isArray(raw.chatHistory) ? raw.chatHistory : [],
          bossNextSpawnSec: bossSec !== null && bossSec >= 0 ? bossSec : -1,
        };
      } else if (raw.type === 'world_tick') {
        // NOTE: Do NOT update this.selfId from world_tick.id — the VPS sets world_tick.id to the sender who triggered the tick.
        const nowMs = Date.now();
        this.pruneStalePlayers(nowMs);
        const selfUid = this.getSelfUid();
        const rawPlayers = Array.isArray(raw.players) ? raw.players : [];
        for (const rawP of rawPlayers) {
          const norm = normalizeRemotePlayer(rawP);
          if (!norm) continue;
          this.mergeIntoKnownPlayers(norm, isRecord(rawP) ? rawP : null, false, null, nowMs);
        }
        const players = Array.from(this.knownPlayers.values());
        const isAuthoritativeSnapshot = Array.isArray(raw.onlinePlayers);
        const onlinePlayers = isAuthoritativeSnapshot
          ? dedupeOnlineSummaries(raw.onlinePlayers as RemotePlayerSummary[], this.selfId, selfUid)
          : playersToSummaries(players, this.selfId, selfUid);
        const rawMapId = readNonEmptyString(raw.mapId);
        const onlineTotal = Math.max(1, onlinePlayers.length + 1);
        const bossSec = parseOptionalFiniteNumber(raw.bossNextSpawnSec);
        normalized = {
          ...(raw as unknown as Extract<ServerToClientMessage, { type: 'world_tick' }>),
          type: 'world_tick',
          mapId: rawMapId && rawMapId !== 'default' ? rawMapId : '',
          serverTime: toSafeFiniteNumber(raw.serverTime ?? raw.ts, nowMs),
          onlineTotal,
          players,
          onlinePlayers,
          monsters: normalizeMonstersArray(raw.monsters),
          bossNextSpawnSec: bossSec !== null && bossSec >= 0 ? bossSec : -1,
        };
      } else if (raw.type === 'monster_respawn') {
        const monster = normalizeNetworkMonster(raw.monster);
        if (!monster) return;
        normalized = {
          type: 'monster_respawn',
          mapId: readNonEmptyString(raw.mapId),
          monster,
        };
      } else if (raw.type === 'auth_ok') {
        const authedUid = readNonEmptyString(raw.uid) || readNonEmptyString(raw.id);
        if (authedUid && !this.selfId) {
          this.selfId = authedUid;
          this.emitConnectionState();
        }
        normalized = {
          type: 'auth_ok',
          ...(authedUid ? { uid: authedUid } : {}),
          ...(parseOptionalFiniteNumber(raw.onlineTotal) !== null
            ? { onlineTotal: Math.max(0, Math.round(toSafeFiniteNumber(raw.onlineTotal, 0))) }
            : {}),
        };
      } else if (raw.type === 'room:snapshot' || raw.type === 'remote:snapshot') {
        const nextSelfId = readNonEmptyString(raw.selfId) || readNonEmptyString(raw.id) || this.selfId || '';
        if (nextSelfId) {
          this.selfId = nextSelfId;
          this.emitConnectionState();
        }
        const nowMs = Date.now();
        this.pruneStalePlayers(nowMs);
        const selfUid = this.getSelfUid();
        const rawMapId = readNonEmptyString(raw.mapId) || readNonEmptyString(raw.roomId);
        const roomMapId = rawMapId && rawMapId !== 'default' ? rawMapId : '';
        const rawPlayers = Array.isArray(raw.players) ? raw.players : [];
        for (const rawP of rawPlayers) {
          const norm = normalizeRemotePlayer(rawP);
          if (!norm) continue;
          if (!norm.mapId && roomMapId) norm.mapId = roomMapId;
          this.mergeIntoKnownPlayers(norm, isRecord(rawP) ? rawP : null, true, null, nowMs);
        }
        const players = Array.from(this.knownPlayers.values());
        const onlinePlayers = Array.isArray(raw.onlinePlayers)
          ? dedupeOnlineSummaries(raw.onlinePlayers as RemotePlayerSummary[], this.selfId, selfUid)
          : playersToSummaries(players, this.selfId, selfUid);
        const rawDrops = Array.isArray(raw.drops)
          ? raw.drops
          : Array.isArray(raw.loot)
            ? raw.loot
            : [];
        const drops = rawDrops
          .map((d) => normalizeRoomDrop(d, roomMapId))
          .filter((d): d is NetworkWorldDrop => d !== null);
        normalized = {
          type: 'room:snapshot',
          mapId: roomMapId,
          ...(nextSelfId ? { selfId: nextSelfId } : {}),
          serverTime: toSafeFiniteNumber(raw.serverTime ?? raw.ts, nowMs),
          onlineTotal: Math.max(1, onlinePlayers.length + 1),
          players,
          onlinePlayers,
          monsters: normalizeMonstersArray(raw.monsters),
          drops,
        };
      } else if (
        raw.type === 'player:join' ||
        raw.type === 'player:move' ||
        raw.type === 'remote:player_join' ||
        raw.type === 'remote:player_update'
      ) {
        const roomMapId = readNonEmptyString(raw.mapId) || readNonEmptyString(raw.roomId);
        const playerSrc = isRecord(raw.player) ? raw.player : raw;
        const incoming = normalizeRemotePlayer(playerSrc);
        if (!incoming) return;
        if (!incoming.mapId && roomMapId) incoming.mapId = roomMapId;
        const seq = parseOptionalFiniteNumber(raw.seq ?? playerSrc.seq);
        const merged = this.mergeIntoKnownPlayers(
          incoming,
          playerSrc,
          true,
          seq !== null ? Math.round(seq) : null,
          Date.now(),
        );
        if (!merged) return;
        const mappedType =
          raw.type === 'remote:player_join' || raw.type === 'player:join'
            ? 'player:join'
            : 'player:move';
        normalized = {
          type: mappedType,
          mapId: merged.mapId || roomMapId,
          player: merged,
        };
      } else if (raw.type === 'player:leave' || raw.type === 'remote:player_leave') {
        const playerId =
          readNonEmptyString(raw.playerId) ||
          readNonEmptyString(raw.id) ||
          readNonEmptyString(raw.uid);
        const uid = readNonEmptyString(raw.uid) || undefined;
        if (!playerId && !uid) return;
        for (const [k, p] of this.knownPlayers.entries()) {
          if (
            k === playerId ||
            p.id === playerId ||
            (uid && (k === uid || p.id === uid || p.accountUid === uid))
          ) {
            this.knownPlayers.delete(k);
            this.lastSeenByKey.delete(k);
            this.lastSeqByKey.delete(k);
          }
        }
        normalized = {
          type: 'player:leave',
          ...(readNonEmptyString(raw.mapId) ? { mapId: readNonEmptyString(raw.mapId) } : {}),
          playerId: playerId || uid || '',
          ...(uid ? { uid } : {}),
        };
      } else if (raw.type === 'player_event') {
        const playerId =
          readNonEmptyString(raw.playerId) ||
          readNonEmptyString(raw.id) ||
          readNonEmptyString(raw.uid);
        const uid = readNonEmptyString(raw.uid) || undefined;
        const action = readNonEmptyString(raw.action);
        if ((!playerId && !uid) || !action) return;
        normalized = {
          type: 'player_event',
          playerId: playerId || uid || '',
          ...(readNonEmptyString(raw.id) ? { id: readNonEmptyString(raw.id) } : {}),
          ...(uid ? { uid } : {}),
          action,
          ...(parseOptionalFiniteNumber(raw.comboStep) !== null
            ? { comboStep: Math.round(toSafeFiniteNumber(raw.comboStep, 1)) }
            : {}),
          ...(parseOptionalFiniteNumber(raw.skillSlot) !== null
            ? { skillSlot: Math.round(toSafeFiniteNumber(raw.skillSlot, 1)) }
            : {}),
          ...(readNonEmptyString(raw.skillId) ? { skillId: readNonEmptyString(raw.skillId) } : {}),
          ...(parseOptionalFiniteNumber(raw.aimYaw) !== null
            ? { aimYaw: toSafeFiniteNumber(raw.aimYaw, 0) }
            : {}),
          ...(parseOptionalFiniteNumber(raw.targetX) !== null
            ? { targetX: toSafeFiniteNumber(raw.targetX, 0) }
            : {}),
          ...(parseOptionalFiniteNumber(raw.targetY) !== null
            ? { targetY: toSafeFiniteNumber(raw.targetY, 0) }
            : {}),
          ...(parseOptionalFiniteNumber(raw.targetZ) !== null
            ? { targetZ: toSafeFiniteNumber(raw.targetZ, 0) }
            : {}),
          ...(typeof raw.isSlideCombo === 'boolean' ? { isSlideCombo: raw.isSlideCombo } : {}),
          ...(typeof raw.toSeraphic === 'boolean' ? { toSeraphic: raw.toSeraphic } : {}),
        };
      } else if (raw.type === 'combat:effect' || raw.type === 'combat:cast') {
        const eff = normalizeCombatEffect(raw);
        if (!eff) return;
        normalized =
          raw.type === 'combat:cast'
            ? { ...eff, type: 'combat:cast' }
            : eff;
      } else if (raw.type === 'combat:hit') {
        const targetId =
          readNonEmptyString(raw.targetId) ||
          readNonEmptyString(raw.monsterId) ||
          readNonEmptyString(raw.targetUid);
        if (!targetId) return;
        const attackerUid = readNonEmptyString(raw.attackerUid ?? raw.uid) || undefined;
        const attackerId =
          readNonEmptyString(raw.attackerId) ||
          readNonEmptyString(raw.playerId) ||
          attackerUid ||
          '';
        const hpNum = parseOptionalFiniteNumber(raw.hp);
        const maxHpNum = parseOptionalFiniteNumber(raw.maxHp);
        const targetKind =
          raw.targetKind === 'player' || raw.targetKind === 'monster'
            ? raw.targetKind
            : undefined;
        normalized = {
          type: 'combat:hit',
          mapId: readNonEmptyString(raw.mapId) || readNonEmptyString(raw.roomId),
          targetId,
          ...(targetKind ? { targetKind } : {}),
          attackerId: attackerId || attackerUid || '',
          ...(attackerUid ? { attackerUid } : {}),
          ...(readNonEmptyString(raw.skillId) ? { skillId: readNonEmptyString(raw.skillId) } : {}),
          damage: Math.max(0, Math.round(toSafeFiniteNumber(raw.damage, 0))),
          isCrit: Boolean(raw.isCrit),
          ...(hpNum !== null ? { hp: Math.max(0, Math.round(hpNum)) } : {}),
          ...(maxHpNum !== null ? { maxHp: Math.max(1, Math.round(maxHpNum)) } : {}),
          ...(typeof raw.killed === 'boolean' ? { killed: raw.killed } : {}),
          ...(parseOptionalFiniteNumber(raw.xpReward) !== null
            ? { xpReward: Math.max(0, Math.round(toSafeFiniteNumber(raw.xpReward, 0))) }
            : {}),
          ...(typeof raw.partyShared === 'boolean' ? { partyShared: raw.partyShared } : {}),
        };
      } else if (raw.type === 'loot:spawn') {
        const roomMapId = readNonEmptyString(raw.mapId) || readNonEmptyString(raw.roomId);
        const drop = normalizeRoomDrop(raw, roomMapId);
        if (!drop) return;
        normalized = {
          type: 'loot:spawn',
          mapId: drop.mapId || roomMapId,
          drop,
        };
      } else if (raw.type === 'loot:pickup_result') {
        const dropId = readNonEmptyString(raw.dropId) || readNonEmptyString(raw.id);
        if (!dropId) return;
        const claimedById = readNonEmptyString(raw.claimedById) || undefined;
        const claimedByUid =
          readNonEmptyString(raw.claimedByUid ?? raw.pickedByUid ?? raw.uid) || undefined;
        const reason = readNonEmptyString(raw.reason ?? raw.error) || undefined;
        normalized = {
          type: 'loot:pickup_result',
          mapId: readNonEmptyString(raw.mapId) || readNonEmptyString(raw.roomId),
          dropId,
          ok: raw.ok !== false && raw.accepted !== false,
          ...(claimedById ? { claimedById } : {}),
          ...(claimedByUid ? { claimedByUid } : {}),
          ...(reason ? { reason } : {}),
        };
      } else if (raw.type === 'loot:despawn') {
        const dropId = readNonEmptyString(raw.dropId) || readNonEmptyString(raw.id);
        if (!dropId) return;
        const claimedById = readNonEmptyString(raw.claimedById) || undefined;
        const claimedByUid =
          readNonEmptyString(raw.claimedByUid ?? raw.pickedByUid ?? raw.uid) || undefined;
        normalized = {
          type: 'loot:despawn',
          mapId: readNonEmptyString(raw.mapId) || readNonEmptyString(raw.roomId),
          dropId,
          ...(claimedById ? { claimedById } : {}),
          ...(claimedByUid ? { claimedByUid } : {}),
          ...(typeof raw.partyShared === 'boolean' ? { partyShared: raw.partyShared } : {}),
          ...(readNonEmptyString(raw.winnerName) ? { winnerName: readNonEmptyString(raw.winnerName) } : {}),
          ...(readNonEmptyString(raw.pickerName) ? { pickerName: readNonEmptyString(raw.pickerName) } : {}),
          ...(typeof raw.goldSplit === 'boolean' ? { goldSplit: raw.goldSplit } : {}),
        };
      } else if (raw.type === 'player_left') {
        const playerId = readNonEmptyString(raw.playerId) || readNonEmptyString(raw.id);
        if (!playerId) return;
        for (const [k, p] of this.knownPlayers.entries()) {
          if (k === playerId || p.id === playerId) {
            this.knownPlayers.delete(k);
            this.lastSeenByKey.delete(k);
            this.lastSeqByKey.delete(k);
          }
        }
        normalized = { type: 'player_left', playerId };
      } else if (raw.type === 'chat_message') {
        const message = normalizeChatMessage(raw);
        if (!message) return;
        const senderState =
          message.senderId && this.selfId && message.senderId === this.selfId
            ? this.lastJoinPayload
            : this.knownPlayers.get(message.senderId) ?? null;
        if (senderState) {
          if (!message.senderName && senderState.name) {
            message.senderName = senderState.name;
          }
          if (message.senderLevel <= 1 && Number.isFinite(senderState.level) && senderState.level > 1) {
            message.senderLevel = Math.max(1, Math.round(senderState.level));
          }
          if (!message.mapId && senderState.mapId && senderState.mapId !== 'default') {
            message.mapId = senderState.mapId;
          }
          if (!message.isGm && senderState.isGm) {
            message.isGm = true;
          }
        }
        if (!message.senderName) {
          message.senderName = message.senderId;
        }
        normalized = { type: 'chat_message', message };
      } else if (raw.type === 'party:invite') {
        const src = isRecord(raw.invite) ? raw.invite : raw;
        const fromId = readNonEmptyString(src.fromId) || readNonEmptyString(src.fromUid);
        const id = readNonEmptyString(src.requestId) || readNonEmptyString(src.id) || `party_${Date.now()}`;
        if (!fromId) return;
        normalized = {
          type: 'party_invite_received',
          invite: {
            id,
            requestId: id,
            kind: 'party',
            fromId,
            ...(readNonEmptyString(src.fromUid) ? { fromUid: readNonEmptyString(src.fromUid) } : {}),
            ...(readNonEmptyString(src.targetUid) ? { targetUid: readNonEmptyString(src.targetUid) } : {}),
            fromName: readNonEmptyString(src.fromName) || fromId,
            fromLevel: Math.max(1, Math.round(toSafeFiniteNumber(src.fromLevel, 1))),
            createdAt: toSafeFiniteNumber(src.createdAt, Date.now()),
            ...(parseOptionalFiniteNumber(src.expiresAt) !== null
              ? { expiresAt: toSafeFiniteNumber(src.expiresAt, Date.now() + 30_000) }
              : {}),
          },
        };
      } else if (raw.type === 'party:update') {
        normalized = {
          type: 'party_sync',
          party: isRecord(raw.party) ? (raw.party as unknown as Extract<ServerToClientMessage, { type: 'party_sync' }>['party']) : null,
        };
      } else if (raw.type === 'trade:request') {
        const src = isRecord(raw.invite) ? raw.invite : raw;
        const fromId = readNonEmptyString(src.fromId) || readNonEmptyString(src.fromUid);
        const id = readNonEmptyString(src.requestId) || readNonEmptyString(src.id) || `trade_${Date.now()}`;
        if (!fromId) return;
        normalized = {
          type: 'trade_request_received',
          invite: {
            id,
            requestId: id,
            kind: 'trade',
            fromId,
            ...(readNonEmptyString(src.fromUid) ? { fromUid: readNonEmptyString(src.fromUid) } : {}),
            ...(readNonEmptyString(src.targetUid) ? { targetUid: readNonEmptyString(src.targetUid) } : {}),
            fromName: readNonEmptyString(src.fromName) || fromId,
            fromLevel: Math.max(1, Math.round(toSafeFiniteNumber(src.fromLevel, 1))),
            createdAt: toSafeFiniteNumber(src.createdAt, Date.now()),
            ...(parseOptionalFiniteNumber(src.expiresAt) !== null
              ? { expiresAt: toSafeFiniteNumber(src.expiresAt, Date.now() + 30_000) }
              : {}),
          },
        };
      } else if (raw.type === 'trade:update' && isRecord(raw.trade)) {
        normalized = {
          type: 'trade_state',
          trade: raw.trade as unknown as Extract<ServerToClientMessage, { type: 'trade_state' }>['trade'],
        };
      } else if (raw.type === 'trade:complete' && isRecord(raw.result ?? raw)) {
        const resObj = isRecord(raw.result) ? raw.result : raw;
        normalized = {
          type: 'trade_complete',
          result: resObj as unknown as Extract<ServerToClientMessage, { type: 'trade_complete' }>['result'],
        };
      } else if (raw.type === 'pvp:intent' || raw.type === 'pvp:challenge') {
        const src = isRecord(raw.invite) ? raw.invite : raw;
        const fromId = readNonEmptyString(src.fromId) || readNonEmptyString(src.fromUid);
        const id = readNonEmptyString(src.requestId) || readNonEmptyString(src.id) || `pvp_${Date.now()}`;
        if (!fromId) return;
        normalized = {
          type: 'pvp_challenge_received',
          invite: {
            id,
            requestId: id,
            kind: 'pvp',
            fromId,
            ...(readNonEmptyString(src.fromUid) ? { fromUid: readNonEmptyString(src.fromUid) } : {}),
            ...(readNonEmptyString(src.targetUid) ? { targetUid: readNonEmptyString(src.targetUid) } : {}),
            fromName: readNonEmptyString(src.fromName) || fromId,
            fromLevel: Math.max(1, Math.round(toSafeFiniteNumber(src.fromLevel, 1))),
            createdAt: toSafeFiniteNumber(src.createdAt, Date.now()),
            ...(parseOptionalFiniteNumber(src.expiresAt) !== null
              ? { expiresAt: toSafeFiniteNumber(src.expiresAt, Date.now() + 30_000) }
              : {}),
          },
        };
      } else if (raw.type === 'pvp:update' && isRecord(raw.pvp)) {
        normalized = {
          type: 'pvp_sync',
          pvp: raw.pvp as unknown as Extract<ServerToClientMessage, { type: 'pvp_sync' }>['pvp'],
          ...(parseOptionalFiniteNumber(raw.damageTaken) !== null
            ? { damageTaken: toSafeFiniteNumber(raw.damageTaken, 0) }
            : {}),
          ...(typeof raw.isCrit === 'boolean' ? { isCrit: raw.isCrit } : {}),
          ...(readNonEmptyString(raw.attackerId) ? { attackerId: readNonEmptyString(raw.attackerId) } : {}),
        };
      } else if (raw.type === 'pvp:end') {
        normalized = {
          type: 'pvp_end',
          matchId: readNonEmptyString(raw.matchId),
          winnerId: readNonEmptyString(raw.winnerId) || null,
          winnerName: readNonEmptyString(raw.winnerName) || null,
          reason: (readNonEmptyString(raw.reason) || 'ko') as Extract<ServerToClientMessage, { type: 'pvp_end' }>['reason'],
          summaryText: readNonEmptyString(raw.summaryText),
        };
      } else if (raw.type === 'force_save') {
        const reason = readNonEmptyString(raw.reason) || undefined;
        normalized = { type: 'force_save', ...(reason ? { reason } : {}) };
        for (const listener of globalForceSaveListeners) {
          try {
            listener(reason);
          } catch {
            // Ignore subscriber errors
          }
        }
      } else {
        normalized = raw as unknown as ServerToClientMessage;
      }

      emitGlobalServerMessage(normalized);
      for (const listener of this.listeners) {
        listener(normalized);
      }
    };

    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.stopHeartbeat();
      this.ws = null;
      this.connected = false;
      this.knownPlayers.clear();
      connectedClients.delete(this);
      notifyGlobalConnectionState();
      this.pendingPingSentAt = null;
      if (this.pingMs !== null) {
        this.pingMs = null;
        this.emitPing();
      }
      this.emitConnectionState();
      this.scheduleReconnect();
    };

    ws.onerror = () => {
      if (this.ws !== ws) return;
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        try {
          ws.close();
        } catch {
          // onclose handles reconnect cleanly
        }
      }
    };
  }

  private sendPingNow(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    const now = Date.now();
    this.pendingPingSentAt = now;
    this.send({ type: 'ping', t: now });
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.heartbeatTimer = window.setInterval(() => {
      this.sendPingNow();
    }, 6000);
    if (typeof document !== 'undefined' && !this.visibilityHandler) {
      this.visibilityHandler = () => {
        if (!document.hidden) this.sendPingNow();
      };
      document.addEventListener('visibilitychange', this.visibilityHandler);
    }
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (typeof document !== 'undefined' && this.visibilityHandler) {
      document.removeEventListener('visibilitychange', this.visibilityHandler);
      this.visibilityHandler = null;
    }
  }

  private scheduleReconnect(): void {
    if (this.disposed || this.reconnectTimer !== null) return;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.openSocket();
    }, 3000);
  }

  private emitConnectionState(): void {
    for (const cb of this.connListeners) {
      cb(this.connected, this.selfId);
    }
  }

  private emitPing(): void {
    for (const cb of this.pingListeners) {
      cb(this.pingMs);
    }
  }

  public isConnected(): boolean {
    return this.connected && this.ws?.readyState === WebSocket.OPEN;
  }

  public getSelfId(): string | null {
    return this.selfId;
  }

  public getPingMs(): number | null {
    return this.pingMs;
  }

  public onMessage(listener: ServerMessageListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public onConnectionChange(listener: ConnectionStateListener): () => void {
    this.connListeners.add(listener);
    listener(this.connected, this.selfId);
    return () => {
      this.connListeners.delete(listener);
    };
  }

  public onPingChange(listener: PingListener): () => void {
    this.pingListeners.add(listener);
    listener(this.pingMs);
    return () => {
      this.pingListeners.delete(listener);
    };
  }

  public send(msg: ClientToServerMessage): void {
    if (msg.type === 'join_world' || msg.type === 'player_state') {
      this.lastJoinPayload = msg.player;
    }
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify(msg));
  }

  public getKnownPlayersForMap(mapId: string): NetworkPlayerState[] {
    this.pruneStalePlayers();
    const selfUid = this.getSelfUid();
    const list: NetworkPlayerState[] = [];
    for (const p of this.knownPlayers.values()) {
      if (isSelfPlayer(p, this.selfId, selfUid)) continue;
      if (!p.mapId || p.mapId === 'default' || p.mapId === mapId) {
        list.push(p);
      }
    }
    return list;
  }

  public sendLootSpawn(drop: {
    mapId: string;
    kind: WorldDropKind;
    amount: number;
    x: number;
    y: number;
    z: number;
    ownerUid?: string;
    gearTier?: ArmorSetTier;
    gearPiece?: NetworkWorldDrop['gearPiece'];
    upgradePlus?: number;
  }): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    // Live XVer VPS sync-room.js strips nested `drop` fields; send FLAT fields so itemId/qty/x/y/z are preserved.
    this.send({
      type: 'loot:spawn',
      mapId: drop.mapId,
      itemId: drop.kind,
      kind: drop.kind,
      qty: Math.max(1, Math.round(drop.amount)),
      amount: Math.max(1, Math.round(drop.amount)),
      x: Math.round(drop.x * 100) / 100,
      y: Math.round(drop.y * 100) / 100,
      z: Math.round(drop.z * 100) / 100,
      ...(drop.ownerUid ? { ownerUid: drop.ownerUid } : {}),
      ...(drop.gearTier ? { gearTier: drop.gearTier } : {}),
      ...(drop.gearPiece ? { gearPiece: drop.gearPiece } : {}),
      ...(typeof drop.upgradePlus === 'number' ? { upgradePlus: drop.upgradePlus } : {}),
    } as unknown as ClientToServerMessage);
  }

  public sendRoomJoin(player: NetworkPlayerState, animState?: string): void {
    this.lastJoinPayload = player;
    const resolvedAnim = animState || resolveAnimStateFromPlayer(player);
    this.lastRoomAnimState = resolvedAnim;
    const uid = player.accountUid || player.id || this.selfId || '';
    if (!player.mapId || !uid || !player.name?.trim() || !player.characterClass) return;
    this.send({
      type: 'room:join',
      mapId: player.mapId,
      uid,
      name: player.name,
      classId: player.characterClass,
      x: player.x,
      y: player.y,
      z: player.z,
      yaw: player.yaw,
      animState: resolvedAnim,
      hp: player.hp,
      maxHp: player.maxHp,
    });
  }

  public sendPlayerMove(
    player: NetworkPlayerState,
    animState?: string,
    minIntervalMs = 66,
  ): boolean {
    const now = performance.now();
    const resolvedAnim = animState || resolveAnimStateFromPlayer(player);
    const animChanged = resolvedAnim !== this.lastRoomAnimState;
    if (!animChanged && now - this.lastPlayerMoveSentAt < minIntervalMs) {
      return false;
    }
    const uid = player.accountUid || player.id || this.selfId || '';
    if (!uid || !player.mapId || !player.characterClass) return false;
    this.lastPlayerMoveSentAt = now;
    this.lastRoomAnimState = resolvedAnim;
    this.lastJoinPayload = player;
    this.send({
      type: 'player:move',
      mapId: player.mapId,
      uid,
      name: player.name,
      classId: player.characterClass,
      x: player.x,
      y: player.y,
      z: player.z,
      yaw: player.yaw,
      vx: player.vx,
      vy: player.vy ?? 0,
      vz: player.vz,
      animState: resolvedAnim,
      hp: player.hp,
      maxHp: player.maxHp,
    });
    return true;
  }

  public sendSwitchMap(mapId: string, x: number, y: number, z: number, yaw: number): void {
    this.knownPlayers.clear();
    this.lastSeenByKey.clear();
    this.lastSeqByKey.clear();
    if (this.lastJoinPayload) {
      this.lastJoinPayload = { ...this.lastJoinPayload, mapId, x, y, z, yaw };
    }
    this.send({ type: 'switch_map', mapId, x, y, z, yaw });
    if (this.lastJoinPayload) {
      this.sendRoomJoin(this.lastJoinPayload, this.lastRoomAnimState);
    }
  }

  public sendChat(channel: ChatChannel, text: string, isGm?: boolean): void {
    const trimmed = text.trim();
    if (!trimmed) return;
    this.send({ type: 'chat_send', channel, text: trimmed, ...(isGm ? { isGm: true } : {}) });
  }

  public disconnect(): void {
    this.stopHeartbeat();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.lastJoinPayload = null;
    this.selfId = null;
    this.connected = false;
    this.knownPlayers.clear();
    this.lastSeenByKey.clear();
    this.lastSeqByKey.clear();
    connectedClients.delete(this);
    if (!isConnected()) {
      lastDisconnectedAt = null;
    }
    this.pendingPingSentAt = null;
    if (this.pingMs !== null) {
      this.pingMs = null;
      this.emitPing();
    }
    if (this.ws) {
      const sock = this.ws;
      this.ws = null;
      sock.onopen = null;
      sock.onmessage = null;
      sock.onerror = null;
      sock.onclose = null;
      try {
        sock.close();
      } catch {
        // Ignore close errors during sign-out
      }
    }
    this.emitConnectionState();
  }

  public dispose(): void {
    this.disposed = true;
    this.disconnect();
    this.listeners.clear();
    this.connListeners.clear();
    this.pingListeners.clear();
  }
}
