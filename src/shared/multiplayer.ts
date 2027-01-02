import type { CharacterClass } from '../game/mapData.ts';
import type {
  ArmorSetTier,
  EquippedGearMap,
  GearPieceSlot,
  MonsterKind,
  UpgradeVisualTier,
} from '../game/progression.ts';
import type {
  InventorySyncPayload,
  TradeCompletePayload,
  TradeOfferDraft,
  TradeSessionView,
} from './trade.ts';

export type ChatChannel = 'all' | 'system' | 'world' | 'guild' | 'party';

export const VALID_CHAT_CHANNELS: ReadonlySet<ChatChannel> = new Set([
  'all',
  'system',
  'world',
  'guild',
  'party',
]);

export interface ChatMessage {
  id: string;
  channel: ChatChannel;
  senderId: string;
  senderName: string;
  senderLevel: number;
  isGm?: boolean;
  mapId?: string;
  text: string;
  createdAt: number;
}

export type GuildRole = 'leader' | 'vice_leader' | 'member';

export interface GuildMemberInfo {
  id: string;
  uid?: string;
  slotId?: string;
  name: string;
  level: number;
  characterClass?: CharacterClass;
  role: GuildRole;
  online: boolean;
  contributedPoints?: number;
}

export interface GuildState {
  id: string;
  name: string;
  leaderId: string;
  leaderUid?: string;
  leaderName: string;
  createdAt: number;
  level?: number;
  points?: number;
  totalPoints?: number;
  members: GuildMemberInfo[];
  pendingInviteUids?: string[];
  role?: GuildRole;
}

export const PARTY_MAX_MEMBERS = 5;
export const PARTY_DISCONNECT_GRACE_MS = 3 * 60 * 1000;

export interface DungeonTimerSyncPayload {
  mapId: string;
  startedAt: number;
  endsAt: number;
  durationSec: number;
  remainingSec: number;
}

export interface PartyMemberInfo {
  id: string;
  uid?: string;
  slotId?: string;
  name: string;
  level: number;
  characterClass?: CharacterClass;
  hp: number;
  maxHp: number;
  mapId: string;
  isLeader: boolean;
  online: boolean;
  offlineSince?: number;
  disconnectKickAt?: number;
}

export interface PartyState {
  id: string;
  leaderId: string;
  members: PartyMemberInfo[];
}

export type SocialRequestKind = 'party' | 'guild' | 'pvp' | 'trade';

export const SOCIAL_REQUEST_TIMEOUT_MS = 30_000;

export interface RemotePlayerSummary {
  id: string;
  uid?: string;
  name: string;
  level: number;
  characterClass?: CharacterClass;
  mapId: string;
  hp: number;
  maxHp: number;
  isGm?: boolean;
  guildId?: string;
  guildName?: string;
  guildRole?: GuildRole;
  partyId?: string;
  inPvp?: boolean;
  isSimulated?: boolean;
}

export interface FriendEntry {
  id: string;
  name: string;
  level: number;
  characterClass?: CharacterClass;
  addedAt: number;
  online: boolean;
  mapId?: string;
  lastSeenAt?: number;
}

export interface DirectChatMessage {
  id: string;
  friendId: string;
  senderId: string;
  senderName: string;
  text: string;
  createdAt: number;
  isSelf: boolean;
}

export interface PendingInvite {
  id: string;
  requestId?: string;
  kind: SocialRequestKind;
  fromId: string;
  fromUid?: string;
  targetUid?: string;
  fromName: string;
  fromLevel: number;
  guildId?: string;
  guildName?: string;
  createdAt: number;
  expiresAt?: number;
}

export interface PvpArenaAnchor {
  x: number;
  y: number;
  z: number;
}

export interface PvpState {
  active: boolean;
  matchId: string | null;
  opponentId: string | null;
  opponentUid?: string | null;
  opponentName: string;
  opponentLevel: number;
  opponentClass?: CharacterClass;
  opponentHp: number;
  opponentMaxHp: number;
  remainingSec: number;
  prepRemainingSec?: number;
  startedAt: number;
  arenaCenter?: PvpArenaAnchor;
  arenaRadius?: number;
  isSimulated?: boolean;
  winnerId?: string | null;
  healLocked?: boolean;
}

export interface NetworkPlayerState {
  id: string;
  accountUid?: string;
  slotId?: string;
  name: string;
  level: number;
  isGm?: boolean;
  mapId: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vy?: number;
  vz: number;
  hp: number;
  maxHp: number;
  characterClass?: CharacterClass;
  weaponMode: 'sword' | 'bow' | 'orb' | 'dagger';
  armorEquipped: boolean;
  equippedSet: ArmorSetTier;
  equippedGear: EquippedGearMap;
  weaponUpgradeTier?: UpgradeVisualTier;
  armorButterflyTier?: UpgradeVisualTier;
  armorUpgradeLevel?: number;
  armorPlus15Pieces?: { chest: boolean; arms: boolean; legs: boolean };
  isTransformed: boolean;
  isSliding: boolean;
  isMining?: boolean;
  isDead: boolean;
  actionName?: string;
  actionSeq?: number;
  guildId?: string;
  guildName?: string;
  guildRole?: GuildRole;
  partyId?: string;
  inPvp?: boolean;
}

export type NetworkMonsterAIState = 'patrol' | 'chase' | 'windup' | 'attack' | 'hitstun' | 'dead';

export interface NetworkMonsterState {
  id: string;
  mobId: string;
  kind: MonsterKind;
  templateId: MonsterKind;
  name: string;
  level: number;
  isBoss: boolean;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
  state: NetworkMonsterAIState;
  targetPlayerId: string | null;
  targetUid: string | null;
  bossSlamMode: boolean;
}

export type CombatCastAction =
  | 'attack'
  | 'skill'
  | 'slide'
  | 'jump'
  | 'plunge'
  | 'air_volley'
  | 'transform';

export interface CombatCastTargetPos {
  x: number;
  y: number;
  z: number;
}

export interface CombatCastPayload {
  skillId: string;
  level: number;
  targetPos: CombatCastTargetPos;
  targetId?: string | null;
  dir?: { x: number; y: number; z: number };
  yaw: number;
  seed: number;
  castAt: number;
  action?: CombatCastAction;
  comboStep?: number;
  skillSlot?: number;
  isSlideCombo?: boolean;
  toSeraphic?: boolean;
}

export interface CombatEffectPayload extends CombatCastPayload {
  casterUid?: string;
  casterId: string;
}

export type WorldDropKind =
  | 'gold'
  | 'hp_potion'
  | 'exp_potion'
  | 'mana_shard'
  | 'ancient_key'
  | 'magic_scroll'
  | 'beast_trophy'
  | 'boss_core'
  | 'gear_piece'
  | 'upgrade_stone_normal'
  | 'upgrade_stone_high'
  | 'upgrade_stone_super';

export interface NetworkWorldDrop {
  id: string;
  mapId: string;
  kind: WorldDropKind;
  amount: number;
  gearTier?: ArmorSetTier;
  gearPiece?: GearPieceSlot;
  upgradePlus?: number;
  x: number;
  y: number;
  z: number;
  createdAt: number;
  ownerHintId?: string;
}

export type ClientToServerMessage =
  | { type: 'join_world'; player: NetworkPlayerState }
  | { type: 'switch_map'; mapId: string; x: number; y: number; z: number; yaw: number }
  | { type: 'player_state'; player: NetworkPlayerState }
  | {
      type: 'player_action';
      action: string;
      comboStep?: number;
      skillSlot?: number;
      skillId?: string;
      aimYaw?: number;
      targetX?: number;
      targetY?: number;
      targetZ?: number;
      isSlideCombo?: boolean;
      toSeraphic?: boolean;
    }
  | {
      type: 'crystal_hit';
      mapId: string;
      crystalIdx: number;
      dirX: number;
      dirZ: number;
      tintHex?: number;
    }
  | {
      type: 'monster_hit';
      mapId: string;
      monsterId: string;
      damage: number;
      isCrit: boolean;
      knockX: number;
      knockZ: number;
    }
  | { type: 'pickup_drop'; mapId: string; dropId: string }
  | { type: 'chat_send'; channel: ChatChannel; text: string; isGm?: boolean }
  | { type: 'party_invite'; targetId: string }
  | { type: 'party_invite_response'; inviteId: string; fromId: string; accept: boolean }
  | { type: 'party_leave' }
  | { type: 'party_kick'; targetId: string }
  | { type: 'party_disband' }
  | { type: 'guild_create'; guildName: string; guildId?: string }
  | { type: 'guild_sync_self'; guild: GuildState | null }
  | { type: 'guild_invite'; targetId: string }
  | { type: 'guild_invite_response'; inviteId: string; fromId: string; guildId: string; accept: boolean }
  | { type: 'guild_kick'; targetId: string; targetName?: string }
  | { type: 'guild_set_role'; targetId: string; targetName?: string; role: 'vice_leader' | 'member' }
  | { type: 'guild_level_up' }
  | { type: 'guild_leave' }
  | { type: 'guild_disband' }
  | { type: 'friend_chat_send'; targetId: string; text: string }
  | { type: 'pvp_challenge'; targetId: string }
  | { type: 'pvp_challenge_response'; inviteId: string; fromId: string; accept: boolean }
  | { type: 'pvp_hit'; matchId: string; targetId: string; damage: number; isCrit: boolean }
  | { type: 'pvp_forfeit'; matchId: string }
  | { type: 'trade_sync_inventory'; inventory: InventorySyncPayload }
  | { type: 'trade_request'; targetId: string }
  | { type: 'trade_request_response'; inviteId: string; fromId: string; accept: boolean }
  | { type: 'trade_update_offer'; tradeSessionId: string; offer: TradeOfferDraft }
  | { type: 'trade_confirm'; tradeSessionId: string; version: number; confirm: boolean }
  | { type: 'trade_cancel'; tradeSessionId: string }
  | { type: 'social:request'; kind: SocialRequestKind; targetUid?: string; targetId?: string; guildId?: string }
  | { type: 'social:respond'; requestId: string; fromUid?: string; fromId?: string; kind?: SocialRequestKind; guildId?: string; accept: boolean }
  | { type: 'social:cancel'; requestId: string; kind?: SocialRequestKind }
  | ({ type: 'combat:cast'; roomId?: string; mapId?: string; uid?: string; casterUid?: string; classId?: CharacterClass; targetId?: string | null; pos?: CombatCastTargetPos } & CombatCastPayload)
  | {
      type: 'room:join';
      mapId: string;
      uid: string;
      name: string;
      classId: CharacterClass;
      x: number;
      y: number;
      z: number;
      yaw: number;
      animState: string;
      hp: number;
      maxHp: number;
    }
  | {
      type: 'player:move';
      mapId: string;
      uid: string;
      name?: string;
      classId?: string;
      x: number;
      y: number;
      z: number;
      yaw: number;
      vx?: number;
      vy?: number;
      vz?: number;
      animState: string;
      hp: number;
      maxHp: number;
    }
  | {
      type: 'combat:hit';
      mapId: string;
      targetId: string;
      targetKind?: 'monster' | 'player';
      attackerUid: string;
      skillId?: string;
      damage: number;
      isCrit: boolean;
      knockX?: number;
      knockZ?: number;
    }
  | { type: 'loot:pickup'; mapId: string; dropId: string; uid: string }
  | { type: 'upgrade_announce'; itemName?: string; isWeapon?: boolean; level: number }
  | { type: 'auth'; token?: string; uid?: string; roomId?: string; characterName?: string }
  | { type: 'ping'; t: number };

export type ServerToClientMessage =
  | {
      type: 'world_init';
      selfId: string;
      mapId: string;
      serverTime: number;
      onlineTotal: number;
      players: NetworkPlayerState[];
      onlinePlayers: RemotePlayerSummary[];
      monsters: NetworkMonsterState[];
      drops: NetworkWorldDrop[];
      bossNextSpawnSec: number;
      dungeonTimer?: DungeonTimerSyncPayload;
      chatHistory: ChatMessage[];
    }
  | {
      type: 'world_tick';
      mapId: string;
      serverTime: number;
      onlineTotal: number;
      players: NetworkPlayerState[];
      onlinePlayers: RemotePlayerSummary[];
      monsters: NetworkMonsterState[];
      bossNextSpawnSec: number;
      dungeonTimer?: DungeonTimerSyncPayload;
    }
  | { type: 'player_left'; playerId: string }
  | {
      type: 'player_event';
      playerId: string;
      id?: string;
      uid?: string;
      action: string;
      comboStep?: number;
      skillSlot?: number;
      skillId?: string;
      aimYaw?: number;
      targetX?: number;
      targetY?: number;
      targetZ?: number;
      isSlideCombo?: boolean;
      toSeraphic?: boolean;
    }
  | {
      type: 'crystal_hit';
      mapId: string;
      playerId: string;
      crystalIdx: number;
      dirX: number;
      dirZ: number;
      tintHex: number;
    }
  | {
      type: 'monster_hit_ack';
      mapId: string;
      monsterId: string;
      attackerId: string;
      damage: number;
      isCrit: boolean;
      hp: number;
      maxHp: number;
      killed: boolean;
      xpReward?: number;
      partyShared?: boolean;
    }
  | {
      type: 'party_exp_gain';
      mapId: string;
      monsterId: string;
      monsterName: string;
      monsterLevel: number;
      isBoss: boolean;
      killerId: string;
      killerName: string;
      baseXp: number;
      bonusPct: number;
      sharedXp: number;
      partySize: number;
    }
  | {
      type: 'monster_attack';
      mapId: string;
      monsterId: string;
      targetPlayerId: string;
      x: number;
      y: number;
      z: number;
      atk: number;
      level: number;
      attackMult: number;
      isBossSlam: boolean;
      isRanged?: boolean;
      vfxColorHex?: number;
    }
  | { type: 'monster_respawn'; mapId: string; monster: NetworkMonsterState }
  | { type: 'drop_spawn'; mapId: string; drop: NetworkWorldDrop }
  | {
      type: 'drop_removed';
      mapId: string;
      dropId: string;
      claimedById?: string;
      partyShared?: boolean;
      winnerName?: string;
      pickerName?: string;
      goldSplit?: boolean;
    }
  | {
      type: 'party_gold_share';
      mapId: string;
      dropId: string;
      pickerName: string;
      amount: number;
      totalAmount: number;
      partySize: number;
    }
  | {
      type: 'dungeon_timer_sync';
      timer: DungeonTimerSyncPayload;
      joinedMidRun?: boolean;
    }
  | { type: 'chat_message'; message: ChatMessage }
  | { type: 'party_invite_received'; invite: PendingInvite }
  | { type: 'party_sync'; party: PartyState | null }
  | { type: 'guild_invite_received'; invite: PendingInvite }
  | { type: 'guild_sync'; guild: GuildState | null }
  | { type: 'guild_create_result'; ok: boolean; guildName: string; guild?: GuildState; message: string }
  | { type: 'friend_chat_receive'; message: DirectChatMessage }
  | { type: 'pvp_challenge_received'; invite: PendingInvite }
  | { type: 'pvp_sync'; pvp: PvpState; damageTaken?: number; isCrit?: boolean; attackerId?: string }
  | { type: 'pvp_end'; matchId: string; winnerId: string | null; winnerName: string | null; reason: 'ko' | 'timeout' | 'forfeit' | 'disconnect'; summaryText: string }
  | { type: 'trade_request_received'; invite: PendingInvite }
  | { type: 'trade_state'; trade: TradeSessionView }
  | { type: 'trade_complete'; result: TradeCompletePayload }
  | { type: 'trade_closed'; tradeSessionId: string; reason: 'cancelled' | 'disconnected' | 'aborted' | 'pvp' | 'map_changed' | 'dead'; message: string }
  | { type: 'social:request'; invite: PendingInvite }
  | { type: 'social:respond'; requestId: string; kind: SocialRequestKind; accept: boolean; responderUid?: string; responderId: string; reason?: string }
  | { type: 'social:cancel'; requestId: string; kind?: SocialRequestKind; reason: 'cancelled' | 'declined' | 'expired' | 'timeout' | 'busy' | 'offline'; message?: string }
  | ({ type: 'combat:effect' } & CombatEffectPayload)
  | {
      type: 'room:snapshot';
      mapId: string;
      selfId?: string;
      serverTime: number;
      onlineTotal: number;
      players: NetworkPlayerState[];
      onlinePlayers: RemotePlayerSummary[];
      monsters: NetworkMonsterState[];
      drops: NetworkWorldDrop[];
    }
  | { type: 'player:join'; mapId: string; player: NetworkPlayerState }
  | { type: 'player:move'; mapId: string; player: NetworkPlayerState }
  | { type: 'player:leave'; mapId?: string; playerId: string; uid?: string }
  | ({ type: 'combat:cast' } & CombatEffectPayload)
  | {
      type: 'combat:hit';
      mapId: string;
      targetId: string;
      targetKind?: 'monster' | 'player';
      attackerId: string;
      attackerUid?: string;
      skillId?: string;
      damage: number;
      isCrit: boolean;
      hp?: number;
      maxHp?: number;
      killed?: boolean;
      xpReward?: number;
      partyShared?: boolean;
    }
  | { type: 'loot:spawn'; mapId: string; drop: NetworkWorldDrop }
  | {
      type: 'loot:pickup_result';
      mapId: string;
      dropId: string;
      ok: boolean;
      claimedById?: string;
      claimedByUid?: string;
      reason?: string;
    }
  | {
      type: 'loot:despawn';
      mapId: string;
      dropId: string;
      claimedById?: string;
      claimedByUid?: string;
      partyShared?: boolean;
      winnerName?: string;
      pickerName?: string;
      goldSplit?: boolean;
    }
  | { type: 'social_notice'; ok: boolean; text: string }
  | { type: 'auth_ok'; uid?: string; onlineTotal?: number }
  | {
      type: 'friend:request';
      requestId?: string;
      id?: string;
      fromUid?: string;
      fromId?: string;
      fromName?: string;
      fromLevel?: number;
      characterClass?: CharacterClass;
      createdAt?: number;
    }
  | {
      type: 'friend:accepted';
      friendUid?: string;
      friendId?: string;
      name?: string;
      level?: number;
      characterClass?: CharacterClass;
      message?: string;
    }
  | { type: 'friend:removed'; friendUid?: string; friendId?: string; message?: string }
  | { type: 'friend:list'; friends?: Array<Record<string, unknown>> }
  | { type: 'force_save'; reason?: string }
  | { type: 'pong'; t: number; serverTime: number };
