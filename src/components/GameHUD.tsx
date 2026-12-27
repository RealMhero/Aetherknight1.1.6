import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, BookOpen, ChevronLeft, ChevronRight, Clock, Crown, Eye, EyeOff, Hammer, LayoutGrid, LogOut, Navigation, Pickaxe, ScrollText, ShoppingBag, Skull, Sparkles, Swords, TrendingUp, Trophy, X } from 'lucide-react';
import type { PendingRewardRecord } from '../firebase/redeemService';
import type { AtmosphereMode, CameraPreset, HudSnapshot, QuestAutoWalkTargetKind } from '../game/GameEngine';
import type { BagItemId, CashPotionId } from '../game/inventory';
import type { CharacterClass, MapBiome, PortalDef } from '../game/mapData';
import type { GameSettings, SkillHotbarsConfig } from '../game/settings';
import type { ArmorSetTier, GearPieceSlot, GearSlotTier, StatKey } from '../game/progression';
import type { SkillSlot } from '../game/skills';
import type { ChatChannel, ChatMessage, RemotePlayerSummary } from '../shared/multiplayer';
import type { TradeOfferDraft } from '../shared/trade';
import { resolveAssetUrl } from '../config/assetManifest';
import { AssetFailureBanner } from './AssetFailureBanner';
import { MapLoadingOverlay } from './MapLoadingOverlay';
import { CharacterInfoModal, type CharacterInfoTab } from './hud/CharacterInfoModal';
import { ChatRoomBox } from './hud/ChatRoomBox';
import { ComboBar } from './hud/ComboBar';
import { CombatControls } from './hud/CombatControls';
import { InventoryModal } from './hud/InventoryModal';
import { KnightMenuModal, type KnightMenuTab } from './hud/KnightMenuModal';
import { AutoHuntModal } from './hud/AutoHuntModal';
import { MinimapWidget } from './hud/MinimapWidget';
import { PartyPanel } from './hud/PartyPanel';
import { PerfProfilerOverlay } from './hud/PerfProfilerOverlay';
import { PingBadge } from './hud/PingBadge';
import { RewardModal } from './hud/RewardModal';
import { SettingsModal } from './hud/SettingsModal';
import { SkillMasterModal } from './hud/SkillMasterModal';
import {
  type FloatingChatWindowState,
  FloatingFriendChats,
  FriendsPlayersModal,
  GuildInfoModal,
} from './hud/SocialModals';
import {
  BossStatusFrame,
  DamagePopupsLayer,
  EntryFullscreenModal,
  LevelUpBanner,
  LootDropBanner,
  PlayerStatusFrame,
  RespawnModal,
} from './hud/StatusBars';
import { TargetPlayerStatus } from './hud/TargetPlayerStatus';
import { TerrainWorldMapModal } from './hud/TerrainWorldMapModal';
import { TradeModal } from './hud/TradeModal';
import { VillageChiefModal } from './hud/VillageChiefModal';
import { VirtualJoystick } from './hud/VirtualJoystick';
import { WarpScrollModal, type WarpDestinationOption } from './hud/WarpScrollModal';

export interface PortalTransitionState {
  active: boolean;
  targetMapId: string;
  targetMapName: string;
  targetBiome?: MapBiome;
  progressPct: number;
  statusLabel: string;
}

export interface GameHUDProps {
  hud: HudSnapshot;
  playerName?: string;
  chatMessages: ChatMessage[];
  cameraPreset: CameraPreset;
  atmosphere: AtmosphereMode;
  armorEquipped: boolean;
  muted: boolean;
  isFullscreen: boolean;
  entryPromptOpen: boolean;
  portalTransition: PortalTransitionState;
  settings: GameSettings;
  onSettingsChange: (next: GameSettings) => void;
  onEnterLandscapeFullscreen: () => void;
  onDismissEntryPrompt: () => void;
  onUsePortal: (portal: PortalDef) => void;
  onExitDungeon?: () => void;
  onJoystickMove: (x: number, y: number) => void;
  onPunch: () => void;
  onJump: () => void;
  onSlide: () => void;
  onToggleTransform: () => void;
  onSkillTrigger: (slot: SkillSlot) => void;
  onUseHpPotion: () => void;
  onUseDivineElixir: () => void;
  onSendChat: (channel: ChatChannel, text: string) => void;
  onCameraPresetChange: (preset: CameraPreset) => void;
  onZoomStep: (delta: number) => void;
  onSetZoom: (mult: number) => void;
  onToggleFullscreen: () => void;
  onAtmosphereChange: (mode: AtmosphereMode) => void;
  onToggleArmor: () => void;
  onUseItem: (itemId: BagItemId) => boolean;
  onEquipArmorSet: (tier: ArmorSetTier) => { ok: boolean; message: string };
  onEquipGearPiece: (piece: GearPieceSlot, tier: GearSlotTier, gearUid?: string) => { ok: boolean; message: string };
  onAllocateStat?: (stat: StatKey, amount?: number) => void;
  onResetStats?: () => void;
  onBuyShopItem: (
    itemId:
      | 'hp_potion'
      | 'divine_elixir'
      | 'warp_scroll'
      | 'magic_scroll'
      | 'mining_gloves'
      | 'transform_scroll'
      | 'dungeon_ticket',
  ) => boolean;
  onBuyShopGear: (tier: ArmorSetTier, target: GearPieceSlot | 'full_set') => { ok: boolean; message: string };
  onSellInventoryItem: (itemId: BagItemId, sellAll?: boolean, gearUid?: string, quantity?: number) => boolean;
  onBuyCashShopItem?: (potionId: CashPotionId, mode: 'single' | 'bundle') => { ok: boolean; message: string };
  onBuyCashWarpScrolls?: () => { ok: boolean; message: string };
  onWarpScrollSelect?: (dest: WarpDestinationOption) => void;
  openWorldMapCounter?: number;
  getMinimapObstacles?: () => Array<{ x: number; z: number; radius: number }>;
  currentMapId?: string;
  onAutoEquipBestGear?: () => { ok: boolean; equippedCount: number; message: string };
  onOpenBlacksmith: () => void;
  openShopCounter?: number;
  onOpenShop: () => void;
  openSkillMasterCounter?: number;
  onLearnSkill?: (skillId: string) => { ok: boolean; message?: string };
  openVillageChiefCounter?: number;
  onAcceptTransformQuest?: () => { ok: boolean; message: string };
  onCompleteTransformQuest?: () => { ok: boolean; message: string };
  onSkillTriggerById?: (skillId: string) => void;
  skillHotbars?: SkillHotbarsConfig;
  onSkillBarSlotTrigger?: (slotIndex: number) => void;
  onAssignHotbarSlot?: (
    characterClass: CharacterClass,
    form: 'normal' | 'seraph',
    slotIndex: number,
    skillId: string,
  ) => void;
  onSwapHotbarSlots?: (
    characterClass: CharacterClass,
    form: 'normal' | 'seraph',
    fromIndex: number,
    toIndex: number,
  ) => void;
  onResetSkillHotbars?: () => void;
  onDebugSkillTrigger?: (skillId: string) => void;
  onDebugAllSkillsCombo?: () => void;
  onStartMining: () => void;
  onToggleAutoMining: () => void;
  onToggleMute: () => void;
  onSwitchCharacter?: () => void;
  onSwitchAccount?: () => void;
  onRespawn: () => void;
  onDungeonRestart?: () => void;
  onDungeonRevive?: () => void;
  onSetGrassCullDistance: (meters: number) => void;
  onSetGrassLodDistance: (meters: number) => void;
  onSetGrassEnabled: (enabled: boolean) => void;
  isGmAccount?: boolean;
  onGmAddLevels?: (delta: number) => void;
  onGmSetLevel?: (level: number) => void;
  onGmAddGold?: (amount: number) => void;
  onGmAddCash?: (amount: number) => void;
  onGmSpawnAllItems?: () => void;
  onGmSpawnItem?: (itemId: BagItemId, qty: number) => void;
  onGmMaxUpgrades?: () => void;
  onSelectPlayerTarget?: (player: RemotePlayerSummary) => void;
  onSelectPlayerById?: (playerId: string) => void;
  onSelectPlayerByName?: (name: string, fallbackId?: string) => void;
  onClearPlayerTarget?: () => void;
  onInviteParty?: (targetId: string, targetName: string) => void;
  onLeaveParty?: () => void;
  onKickPartyMember?: (targetId: string) => void;
  onDisbandParty?: () => void;
  onCreateGuild?: (guildName: string) => Promise<{ ok: boolean; message: string }> | { ok: boolean; message: string };
  onInviteGuild?: (targetId: string, targetName: string) => void;
  onLeaveGuild?: () => void;
  onDisbandGuild?: () => void;
  onKickGuildMember?: (targetId: string, targetName?: string) => void;
  onSetGuildRole?: (targetId: string, targetName: string | undefined, role: 'vice_leader' | 'member') => void;
  onLevelUpGuild?: () => void;
  onAddFriend?: (player: RemotePlayerSummary) => void;
  onRemoveFriend?: (friendId: string) => void;
  onSendFriendChat?: (toId: string, toName: string, text: string) => void;
  onChallengePvp?: (targetId: string, targetName: string) => void;
  onRespondPendingInvite?: (inviteId: string, accept: boolean) => void;
  onForfeitPvp?: () => void;
  onRequestTrade?: (targetId: string, targetName: string) => void;
  onUpdateTradeOffer?: (offer: TradeOfferDraft) => void;
  onConfirmTrade?: (version: number, confirm: boolean) => void;
  onCancelTrade?: () => void;
  pendingRewards?: PendingRewardRecord[];
  claimingRewardId?: string | null;
  onClaimReward?: (reward: PendingRewardRecord) => Promise<{ ok: boolean; message: string }>;
  onToggleAutoHunt?: () => void;
  onSetAutoHuntConfig?: (cfg: {
    radius?: number;
    skills?: string[];
    buffs?: string[];
    enabled?: boolean;
    settingsOpen?: boolean;
    autoPickup?: boolean;
    autoHpPotion?: boolean;
    autoHpThreshold?: number;
    autoDivineElixir?: boolean;
    autoDivineThreshold?: number;
    autoTransform?: boolean;
  }) => void;
  onToggleCombo?: () => void;
  onRegisterComboCursorProvider?: (provider: (() => number) | null) => void;
  onComboEdgeExpired?: () => void;
  onStartQuestAutoWalk?: (kind: QuestAutoWalkTargetKind) => void;
  onStopQuestAutoWalk?: () => void;
}

type TopRightMenuItem = {
  key: 'reward' | 'bag' | 'friends' | 'skills' | 'quests' | 'shop' | 'rank' | 'settings';
  targetId: 'reward' | 'bag' | 'friends' | KnightMenuTab | 'settings';
  label: string;
  iconSrc: string;
};

const TOP_RIGHT_STRIP: ReadonlyArray<TopRightMenuItem> = [
  { key: 'reward', targetId: 'reward', label: 'รางวัล (Reward)', iconSrc: '/ui/hud_4390/menu_reward.png' },
  { key: 'bag', targetId: 'bag', label: 'กระเป๋าและอุปกรณ์', iconSrc: '/ui/hud_4390/menu_bag.png' },
  { key: 'friends', targetId: 'friends', label: 'รายชื่อเพื่อน', iconSrc: '/ui/hud_4390/menu_friends.png' },
  { key: 'skills', targetId: 'skills', label: 'สกิลประจำอาชีพ', iconSrc: '/ui/hud_4390/menu_skills.png' },
  { key: 'quests', targetId: 'quests', label: 'เควสต์และภารกิจ', iconSrc: '/ui/hud_4390/menu_quests.png' },
  { key: 'shop', targetId: 'shop', label: 'ร้านค้า', iconSrc: '/ui/hud_4390/menu_shop.png' },
  { key: 'rank', targetId: 'rank', label: 'กิลด์', iconSrc: '/ui/hud_4390/menu_guild.png' },
  { key: 'settings', targetId: 'settings', label: 'ตั้งค่าเกม', iconSrc: '/ui/hud_4390/menu_settings.png' },
];

export const GameHUD: React.FC<GameHUDProps> = React.memo(({
  hud,
  playerName,
  chatMessages,
  armorEquipped,
  muted,
  isFullscreen,
  entryPromptOpen,
  portalTransition,
  settings,
  onSettingsChange,
  onEnterLandscapeFullscreen,
  onDismissEntryPrompt,
  onUsePortal,
  onExitDungeon,
  onJoystickMove,
  onPunch,
  onJump,
  onSlide,
  onToggleTransform,
  onSkillTrigger,
  onUseHpPotion,
  onUseDivineElixir,
  onSendChat,
  onZoomStep,
  onSetZoom,
  onToggleFullscreen,
  onToggleArmor,
  onUseItem,
  onEquipArmorSet,
  onEquipGearPiece,
  onAllocateStat,
  onResetStats,
  onBuyShopItem,
  onBuyShopGear,
  onSellInventoryItem,
  onBuyCashShopItem,
  onBuyCashWarpScrolls,
  onWarpScrollSelect,
  openWorldMapCounter = 0,
  getMinimapObstacles,
  currentMapId,
  onAutoEquipBestGear,
  onOpenBlacksmith,
  openShopCounter = 0,
  onOpenShop,
  openSkillMasterCounter = 0,
  onLearnSkill,
  openVillageChiefCounter = 0,
  onAcceptTransformQuest,
  onCompleteTransformQuest,
  onSkillTriggerById,
  skillHotbars,
  onSkillBarSlotTrigger,
  onAssignHotbarSlot,
  onSwapHotbarSlots,
  onResetSkillHotbars,
  onDebugSkillTrigger,
  onDebugAllSkillsCombo,
  onStartMining,
  onToggleAutoMining,
  onToggleMute,
  onSwitchCharacter,
  onSwitchAccount,
  onRespawn,
  onDungeonRestart,
  onDungeonRevive,
  onSetGrassCullDistance,
  onSetGrassLodDistance,
  onSetGrassEnabled,
  isGmAccount = false,
  onGmAddLevels,
  onGmSetLevel,
  onGmAddGold,
  onGmAddCash,
  onGmSpawnAllItems,
  onGmSpawnItem,
  onGmMaxUpgrades,
  onSelectPlayerTarget,
  onSelectPlayerById,
  onSelectPlayerByName,
  onClearPlayerTarget,
  onInviteParty,
  onLeaveParty,
  onKickPartyMember,
  onDisbandParty,
  onCreateGuild,
  onInviteGuild,
  onLeaveGuild,
  onDisbandGuild,
  onKickGuildMember,
  onSetGuildRole,
  onLevelUpGuild,
  onAddFriend,
  onRemoveFriend,
  onSendFriendChat,
  onChallengePvp,
  onRespondPendingInvite,
  onForfeitPvp,
  onRequestTrade,
  onUpdateTradeOffer,
  onConfirmTrade,
  onCancelTrade,
  pendingRewards = [],
  claimingRewardId = null,
  onClaimReward,
  onToggleAutoHunt,
  onSetAutoHuntConfig,
  onToggleCombo,
  onRegisterComboCursorProvider,
  onComboEdgeExpired,
  onStartQuestAutoWalk,
  onStopQuestAutoWalk,
}) => {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [rewardOpen, setRewardOpen] = useState(false);
  const [bagOpen, setBagOpen] = useState(false);
  const [warpScrollOpen, setWarpScrollOpen] = useState(false);
  const [terrainMapOpen, setTerrainMapOpen] = useState(false);
  const [characterOpen, setCharacterOpen] = useState(false);

  useEffect(() => {
    if (openWorldMapCounter > 0) {
      setTerrainMapOpen(true);
    }
  }, [openWorldMapCounter]);
  const [uiHidden, setUiHidden] = useState(false);
  const [topMenuCollapsed, setTopMenuCollapsed] = useState(false);
  const [characterInitialTab, setCharacterInitialTab] = useState<CharacterInfoTab>('overview');
  const [statAlertDismissed, setStatAlertDismissed] = useState(false);
  const [justLeveledUpAlert, setJustLeveledUpAlert] = useState(false);
  const prevPlayerLevelRef = useRef<number>(hud.playerLevel);
  const [knightModalTab, setKnightModalTab] = useState<KnightMenuTab | null>(null);
  const [skillMasterOpen, setSkillMasterOpen] = useState(false);
  const [villageChiefOpen, setVillageChiefOpen] = useState(false);
  const [guildModalOpen, setGuildModalOpen] = useState(false);
  const [friendsModalOpen, setFriendsModalOpen] = useState(false);
  const [autoSettingsOpen, setAutoSettingsOpen] = useState(false);
  const [floatingChats, setFloatingChats] = useState<FloatingChatWindowState[]>([]);
  const [floorAnnouncement, setFloorAnnouncement] = useState<{
    key: number;
    floor: number;
    title: string;
    subtitle: string;
    direction: 'down' | 'up' | 'enter';
  } | null>(null);
  const prevTempleFloorRef = useRef<number | null>(null);
  const floorBannerIdRef = useRef(0);

  useEffect(() => {
    if (hud.playerLevel > prevPlayerLevelRef.current) {
      setStatAlertDismissed(false);
      setJustLeveledUpAlert(true);
    } else if (hud.availableStatPoints <= 0) {
      setJustLeveledUpAlert(false);
    }
    prevPlayerLevelRef.current = hud.playerLevel;
  }, [hud.playerLevel, hud.availableStatPoints]);

  const activeTempleFloor = hud.templeFloor?.floor ?? null;
  useEffect(() => {
    if (activeTempleFloor === null) {
      prevTempleFloorRef.current = null;
      setFloorAnnouncement(null);
      return;
    }
    if (portalTransition.active) return;

    const prev = prevTempleFloorRef.current;
    if (prev === activeTempleFloor) return;

    prevTempleFloorRef.current = activeTempleFloor;
    const direction: 'down' | 'up' | 'enter' =
      prev === null ? 'enter' : activeTempleFloor > prev ? 'down' : 'up';
    const subtitle =
      direction === 'down'
        ? `ลงสู่ชั้น ${activeTempleFloor} · วิหารแห่งฟาโร`
        : direction === 'up'
          ? `กลับขึ้นมาชั้น ${activeTempleFloor} · วิหารแห่งฟาโร`
          : `เข้าสู่ชั้น ${activeTempleFloor} · วิหารแห่งฟาโร`;

    const id = ++floorBannerIdRef.current;
    setFloorAnnouncement({
      key: id,
      floor: activeTempleFloor,
      title: `ชั้น ${activeTempleFloor}`,
      subtitle,
      direction,
    });
  }, [activeTempleFloor, portalTransition.active]);

  useEffect(() => {
    if (!floorAnnouncement) return;
    const timer = window.setTimeout(() => {
      setFloorAnnouncement((curr) => (curr && curr.key === floorAnnouncement.key ? null : curr));
    }, 2800);
    return () => window.clearTimeout(timer);
  }, [floorAnnouncement]);

  useEffect(() => {
    if (openShopCounter > 0) {
      setSettingsOpen(false);
      setRewardOpen(false);
      setBagOpen(false);
      setCharacterOpen(false);
      setSkillMasterOpen(false);
      setVillageChiefOpen(false);
      setKnightModalTab('npc_shop');
    }
  }, [openShopCounter]);

  useEffect(() => {
    if (openSkillMasterCounter > 0) {
      setSettingsOpen(false);
      setRewardOpen(false);
      setBagOpen(false);
      setCharacterOpen(false);
      setVillageChiefOpen(false);
      setKnightModalTab(null);
      setSkillMasterOpen(true);
    }
  }, [openSkillMasterCounter]);

  useEffect(() => {
    if (openVillageChiefCounter > 0) {
      setSettingsOpen(false);
      setRewardOpen(false);
      setBagOpen(false);
      setCharacterOpen(false);
      setSkillMasterOpen(false);
      setKnightModalTab(null);
      setVillageChiefOpen(true);
    }
  }, [openVillageChiefCounter]);

  const closeSettings = useCallback(() => setSettingsOpen(false), []);
  const closeReward = useCallback(() => setRewardOpen(false), []);
  const closeBag = useCallback(() => setBagOpen(false), []);
  const closeCharacter = useCallback(() => setCharacterOpen(false), []);
  const closeKnightModal = useCallback(() => setKnightModalTab(null), []);
  const closeSkillMaster = useCallback(() => setSkillMasterOpen(false), []);
  const closeVillageChief = useCallback(() => setVillageChiefOpen(false), []);
  const closeGuildModal = useCallback(() => setGuildModalOpen(false), []);
  const closeFriendsModal = useCallback(() => setFriendsModalOpen(false), []);

  const openFloatingChat = useCallback((friend: { id: string; name: string }) => {
    setFloatingChats((prev) => {
      const existing = prev.find((w) => w.friendId === friend.id);
      if (existing) {
        return prev.map((w) =>
          w.friendId === friend.id ? { ...w, minimized: false, friendName: friend.name } : w,
        );
      }
      const idx = prev.length;
      const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
      const vh = typeof window !== 'undefined' ? window.innerHeight : 768;
      const x = Math.max(16, Math.min(vw - 320, vw - 336 - (idx % 4) * 28));
      const y = Math.max(56, Math.min(vh - 310, 120 + (idx % 4) * 28));
      return [
        ...prev,
        {
          friendId: friend.id,
          friendName: friend.name,
          x,
          y,
          minimized: false,
        },
      ];
    });
  }, []);

  const moveFloatingChat = useCallback((friendId: string, x: number, y: number) => {
    setFloatingChats((prev) =>
      prev.map((w) => (w.friendId === friendId ? { ...w, x, y } : w)),
    );
  }, []);

  const toggleMinimizeFloatingChat = useCallback((friendId: string) => {
    setFloatingChats((prev) =>
      prev.map((w) => (w.friendId === friendId ? { ...w, minimized: !w.minimized } : w)),
    );
  }, []);

  const closeFloatingChat = useCallback((friendId: string) => {
    setFloatingChats((prev) => prev.filter((w) => w.friendId !== friendId));
  }, []);

  // Keyboard shortcut: B / I = Bag & 8-Slot Equipment Window
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      if (e.code === 'Escape' && uiHidden) {
        e.preventDefault();
        setUiHidden(false);
        return;
      }

      if (e.code === 'KeyB' || e.code === 'KeyI') {
        if (uiHidden) return;
        e.preventDefault();
        setSettingsOpen(false);
        setRewardOpen(false);
        setCharacterOpen(false);
        setKnightModalTab(null);
        setGuildModalOpen(false);
        setFriendsModalOpen(false);
        setBagOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [uiHidden]);

  const openCharacterStatsTab = useCallback(() => {
    setSettingsOpen(false);
    setRewardOpen(false);
    setBagOpen(false);
    setKnightModalTab(null);
    setSkillMasterOpen(false);
    setGuildModalOpen(false);
    setFriendsModalOpen(false);
    setCharacterInitialTab('stats');
    setCharacterOpen(true);
  }, []);

  const handleStripPick = useCallback((id: 'reward' | 'bag' | 'friends' | KnightMenuTab | 'settings') => {
    setSkillMasterOpen(false);
    setVillageChiefOpen(false);
    setGuildModalOpen(false);
    if (id === 'friends') {
      setSettingsOpen(false);
      setRewardOpen(false);
      setBagOpen(false);
      setCharacterOpen(false);
      setKnightModalTab(null);
      setFriendsModalOpen((prev) => !prev);
      return;
    }
    setFriendsModalOpen(false);
    if (id === 'settings') {
      setRewardOpen(false);
      setBagOpen(false);
      setCharacterOpen(false);
      setKnightModalTab(null);
      setSettingsOpen((prev) => !prev);
      return;
    }
    setSettingsOpen(false);
    if (id === 'reward') {
      setBagOpen(false);
      setCharacterOpen(false);
      setKnightModalTab(null);
      setRewardOpen((prev) => !prev);
      return;
    }
    setRewardOpen(false);
    if (id === 'bag') {
      setCharacterOpen(false);
      setKnightModalTab(null);
      setBagOpen((prev) => !prev);
      return;
    }
    if (id === 'rank') {
      setRewardOpen(false);
      setBagOpen(false);
      setCharacterOpen(false);
      setKnightModalTab(null);
      setGuildModalOpen((prev) => !prev);
      return;
    }
    setGuildModalOpen(false);
    setBagOpen(false);
    setCharacterOpen(false);
    setKnightModalTab((prev) => (prev === id ? null : id));
  }, []);

  const isDivine = hud.isTransformed || hud.isTransforming;
  const totalConsumables = hud.inventory.hpPotions + hud.inventory.divineElixirs;
  const unclaimedRewardsCount = pendingRewards.filter((r) => !r.claimed).length;

  return (
    <div
      className="pointer-events-none fixed inset-0 z-10"
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Floating Combat Damage Numbers */}
      {!uiHidden && <DamagePopupsLayer popups={hud.damagePopups} />}

      {/* All Gameplay HUD Chrome & Overlays (Hidden when Eye toggle is active) */}
      {!uiHidden && (
        <>
      {/* Level Up Banner Overlay (Fixed, never pushes HUD) */}
      <LevelUpBanner
        visible={hud.levelUpFlash}
        playerLevel={hud.playerLevel}
        playerAtk={hud.playerAtk}
        playerDef={hud.playerDef}
        playerMaxHp={hud.playerMaxHp}
        availableStatPoints={hud.availableStatPoints}
        onOpenStats={openCharacterStatsTab}
      />

      {/* Rare Gear Piece Drop Notification */}
      <LootDropBanner popup={hud.recentLootPopup} characterClass={hud.characterClass} />

      {/* Top-Center Ornate Combo Timing Bar (visible when Combo Mode is active) */}
      <ComboBar
        combo={hud.combo}
        onRegisterCursorProvider={onRegisterComboCursorProvider ?? (() => {})}
        onComboEdgeExpired={onComboEdgeExpired}
      />

      {/* 3-Second PVP Preparation Countdown Overlay */}
      {hud.pvp.active && (hud.pvp.prepRemainingSec ?? 0) > 0 && (
        <div
          role="status"
          aria-live="assertive"
          className="pointer-events-none fixed left-1/2 top-[clamp(110px,22dvh,180px)] z-40 -translate-x-1/2"
        >
          <div className="flex flex-col items-center gap-0.5 px-3 py-1 text-center">
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-rose-200 drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)] sm:text-sm">
              <Swords className="h-4 w-4 text-rose-400 drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]" aria-hidden="true" />
              <span>เตรียมตัวประลอง PVP!</span>
            </div>
            <div className="font-display text-4xl font-black text-amber-300 tabular-nums drop-shadow-[0_3px_10px_rgba(0,0,0,0.95)] sm:text-5xl">
              {hud.pvp.prepRemainingSec}
            </div>
            <div className="text-[11px] font-bold text-amber-100 drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
              คู่ต่อสู้: {hud.pvp.opponentName} · เริ่มสู้เมื่อครบ 3 วินาที
            </div>
          </div>
        </div>
      )}

      {/* Pharaoh Temple Floor Transition Announcement (Frameless text below Combo bar) */}
      {floorAnnouncement && !portalTransition.active && (
        <div
          key={floorAnnouncement.key}
          role="status"
          aria-live="polite"
          style={{
            textShadow:
              '0 2px 8px rgba(0,0,0,0.98), 0 0 14px rgba(0,0,0,0.92), 0 1px 0 rgba(0,0,0,0.95)',
          }}
          className="pointer-events-none fixed left-1/2 top-[clamp(122px,23dvh,172px)] z-30 -translate-x-1/2 transition-all duration-200"
        >
          <div className="flex items-center gap-2 text-center">
            {floorAnnouncement.direction === 'down' ? (
              <ArrowDown className="h-5 w-5 shrink-0 text-amber-300 drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]" aria-hidden="true" />
            ) : floorAnnouncement.direction === 'up' ? (
              <ArrowUp className="h-5 w-5 shrink-0 text-emerald-300 drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]" aria-hidden="true" />
            ) : (
              <Sparkles className="h-5 w-5 shrink-0 text-amber-300 drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]" aria-hidden="true" />
            )}
            <div className="flex flex-col items-center">
              <span className="font-display text-lg font-black tracking-wide text-amber-200 sm:text-xl">
                {floorAnnouncement.title}
              </span>
              <span className="text-[11px] font-bold tracking-wide text-amber-100 sm:text-xs">
                {floorAnnouncement.subtitle}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Compact Asset Failure Alert (Fixed overlay, never pushes top/center HUD) */}
      <div className="pointer-events-none fixed left-2 top-[clamp(96px,17dvh,138px)] z-30">
        <AssetFailureBanner compact />
      </div>

      {/* Subtle Crimson Damage Vignette */}
      {(hud.hurtFlash > 0.02 || hud.isDead) && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 transition-opacity duration-300"
          style={{
            opacity: hud.isDead ? 0.62 : hud.hurtFlash * 0.45,
            boxShadow: 'inset 0 0 110px 32px rgba(153, 27, 27, 0.92)',
          }}
        />
      )}
        </>
      )}

      {/* Map Transition Overlay showing Map Scene, Map Name & Steady Bottom Loading Line */}
      {portalTransition.active && (
        <MapLoadingOverlay
          mapId={portalTransition.targetMapId}
          mapName={portalTransition.targetMapName}
          biome={portalTransition.targetBiome}
          progressPct={portalTransition.progressPct}
          statusLabel={portalTransition.statusLabel}
        />
      )}

      {/* Immediate Landscape Fullscreen Entry Prompt */}
      {entryPromptOpen && !isFullscreen && !hud.isDead && (
        <EntryFullscreenModal
          isDivine={isDivine}
          onEnterLandscapeFullscreen={onEnterLandscapeFullscreen}
          onDismiss={onDismissEntryPrompt}
        />
      )}

      {/* Fallen Knight Respawn Overlay */}
      {hud.isDead && (
        <RespawnModal
          canRespawn={hud.canRespawn}
          isDivine={isDivine}
          inDungeon={hud.inDungeon}
          dungeonReviveCost={hud.dungeonReviveCost}
          dungeonRevivesUsed={hud.dungeonRevivesUsed}
          dungeonMaxRevives={hud.dungeonMaxRevives}
          playerGold={hud.inventory.gold}
          onRespawn={onRespawn}
          onDungeonRestart={onDungeonRestart}
          onDungeonRevive={onDungeonRevive}
        />
      )}

      {/* Bag & Independent 8-Slot Equipment Window */}
      {!uiHidden && bagOpen && (
        <InventoryModal
          inventory={hud.inventory}
          characterClass={hud.characterClass}
          weaponMode={hud.weaponMode}
          armorEquipped={armorEquipped}
          equippedSet={hud.equippedSet}
          equippedGear={hud.equippedGear}
          isDivine={isDivine}
          playerLevel={hud.playerLevel}
          playerHp={hud.playerHp}
          playerMaxHp={hud.playerMaxHp}
          playerAtk={hud.playerAtk}
          playerDef={hud.playerDef}
          pvpActive={hud.pvp.active}
          onClose={closeBag}
          onUseItem={onUseItem}
          onEquipArmorSet={onEquipArmorSet}
          onEquipGearPiece={onEquipGearPiece}
          onAutoEquip={onAutoEquipBestGear}
          onToggleArmor={onToggleArmor}
          onOpenShop={() => {
            setBagOpen(false);
            setKnightModalTab('npc_shop');
          }}
          onOpenWarpScroll={() => {
            setBagOpen(false);
            setWarpScrollOpen(true);
          }}
        />
      )}

      {/* Warp Scroll Destination Modal (คำภีวาป) */}
      {!uiHidden && warpScrollOpen && (
        <WarpScrollModal
          scrollCount={hud.inventory.magicScrolls ?? 0}
          dungeonTickets={hud.inventory.dungeonTickets ?? 0}
          playerLevel={hud.playerLevel}
          currentMapId={currentMapId ?? ''}
          onSelectDestination={(dest) => {
            setWarpScrollOpen(false);
            onWarpScrollSelect?.(dest);
          }}
          onClose={() => setWarpScrollOpen(false)}
          onOpenShop={() => {
            setWarpScrollOpen(false);
            setKnightModalTab('npc_shop');
          }}
        />
      )}

      {/* Transparent Interactive Terrain & World Map Modal (Click/Tap Minimap) */}
      {!uiHidden && terrainMapOpen && (
        <TerrainWorldMapModal
          minimap={hud.minimap}
          currentMapId={currentMapId ?? hud.currentMapId ?? ''}
          scrollCount={hud.inventory.magicScrolls ?? 0}
          dungeonTickets={hud.inventory.dungeonTickets ?? 0}
          playerLevel={hud.playerLevel}
          getObstacles={getMinimapObstacles}
          onSelectWarpDestination={(dest) => {
            setTerrainMapOpen(false);
            onWarpScrollSelect?.(dest);
          }}
          onOpenShop={() => {
            setTerrainMapOpen(false);
            setKnightModalTab('npc_shop');
          }}
          onClose={() => setTerrainMapOpen(false)}
        />
      )}

      {/* Detailed Character Info / Capabilities / EXP Modal */}
      {!uiHidden && characterOpen && (
        <CharacterInfoModal
          playerName={playerName}
          characterClass={hud.characterClass}
          learnedSkills={hud.learnedSkills}
          playerLevel={hud.playerLevel}
          playerHp={hud.playerHp}
          playerMaxHp={hud.playerMaxHp}
          playerExp={hud.playerExp}
          playerExpToNext={hud.playerExpToNext}
          playerAtk={hud.playerAtk}
          playerDef={hud.playerDef}
          allocatedStats={hud.allocatedStats}
          availableStatPoints={hud.availableStatPoints}
          onAllocateStat={onAllocateStat}
          onResetStats={onResetStats}
          weaponMode={hud.weaponMode}
          armorEquipped={armorEquipped}
          equippedSet={hud.equippedSet}
          equippedGear={hud.equippedGear}
          isDivine={isDivine}
          skillKit={hud.skillKit}
          monstersSlain={hud.monstersSlain}
          bossesSlain={hud.bossesSlain}
          manaHits={hud.manaHits}
          highestDamage={hud.highestDamage}
          currentMapName={hud.currentMapName}
          coords={hud.coords}
          inventory={hud.inventory}
          isGmAccount={isGmAccount}
          initialTab={characterInitialTab}
          onClose={closeCharacter}
          onOpenBag={() => {
            setCharacterOpen(false);
            setBagOpen(true);
          }}
        />
      )}

      {/* Reward Modal (Mailbox + Poster + 1-Day Class Weapon + Level Milestones) */}
      {!uiHidden && rewardOpen && (
        <RewardModal
          characterClass={hud.characterClass}
          playerLevel={hud.playerLevel}
          inventory={hud.inventory}
          claimedLevelRewards={hud.claimedLevelRewards}
          pendingRewards={pendingRewards}
          claimingRewardId={claimingRewardId}
          onClaimReward={onClaimReward}
          onClose={closeReward}
          onOpenBag={() => {
            setRewardOpen(false);
            setBagOpen(true);
          }}
        />
      )}

      {/* Knight Menu Codex / Quests / Merchant Shop / Honor Rank Modal */}
      {!uiHidden && knightModalTab && (
        <KnightMenuModal
          initialTab={knightModalTab}
          characterClass={hud.characterClass}
          learnedSkills={hud.learnedSkills}
          skillHotbars={skillHotbars ?? hud.skillHotbars}
          onAssignHotbarSlot={onAssignHotbarSlot}
          onSwapHotbarSlots={onSwapHotbarSlots}
          onResetSkillHotbars={onResetSkillHotbars}
          inventory={hud.inventory}
          equippedSet={hud.equippedSet}
          playerLevel={hud.playerLevel}
          playerAtk={hud.playerAtk}
          playerDef={hud.playerDef}
          playerMaxHp={hud.playerMaxHp}
          monstersSlain={hud.monstersSlain}
          bossesSlain={hud.bossesSlain}
          manaHits={hud.manaHits}
          highestDamage={hud.highestDamage}
          skillKit={hud.skillKit}
          weaponMode={hud.weaponMode}
          isDivine={isDivine}
          onClose={closeKnightModal}
          onOpenBag={() => {
            setKnightModalTab(null);
            setBagOpen(true);
          }}
          onOpenCharacter={() => {
            setKnightModalTab(null);
            setCharacterInitialTab('overview');
            setCharacterOpen(true);
          }}
          onCastSkillById={onSkillTriggerById}
          activeBuffs={hud.activeBuffs}
          onBuyItem={onBuyShopItem}
          onBuyCashItem={onBuyCashShopItem}
          onBuyCashWarpScrolls={onBuyCashWarpScrolls}
          onBuyGear={onBuyShopGear}
          onSellItem={onSellInventoryItem}
          transformUnlocked={hud.transformUnlocked}
          transformQuestStatus={hud.transformQuestStatus}
          transformQuestKills={hud.transformQuestKills}
          questAutoWalk={hud.questAutoWalk}
          onStartQuestAutoWalk={onStartQuestAutoWalk}
          onStopQuestAutoWalk={onStopQuestAutoWalk}
        />
      )}

      {/* Skill Master NPC Modal */}
      {!uiHidden && skillMasterOpen && onLearnSkill && (
        <SkillMasterModal
          characterClass={hud.characterClass}
          playerLevel={hud.playerLevel}
          playerGold={hud.inventory.gold}
          learnedSkills={hud.learnedSkills}
          skillHotbars={skillHotbars ?? hud.skillHotbars}
          onAssignHotbarSlot={onAssignHotbarSlot}
          onSwapHotbarSlots={onSwapHotbarSlots}
          onResetSkillHotbars={onResetSkillHotbars}
          onClose={closeSkillMaster}
          onLearnSkill={onLearnSkill}
          onCastSkillById={onSkillTriggerById}
          activeBuffs={hud.activeBuffs}
        />
      )}

      {/* Auto-Hunt Settings Modal (shows live 5-15m 3D ground radius ring strictly while open) */}
      {!uiHidden && autoSettingsOpen && (
        <AutoHuntModal
          characterClass={hud.characterClass}
          learnedSkills={hud.learnedSkills}
          enabled={hud.autoHunt.enabled}
          radius={hud.autoHunt.radius}
          autoSkills={hud.autoHunt.skills}
          autoBuffs={hud.autoHunt.buffs}
          autoPickup={hud.autoHunt.autoPickup}
          autoHpPotion={hud.autoHunt.autoHpPotion}
          autoHpThreshold={hud.autoHunt.autoHpThreshold}
          autoDivineElixir={hud.autoHunt.autoDivineElixir}
          autoDivineThreshold={hud.autoHunt.autoDivineThreshold}
          autoTransform={hud.autoHunt.autoTransform}
          transformScrolls={hud.inventory.transformScrolls}
          transformUnlocked={hud.transformUnlocked}
          isTransformed={hud.isTransformed}
          hpPotions={hud.inventory.hpPotions}
          divineElixirs={hud.inventory.divineElixirs}
          onToggleEnabled={() => onToggleAutoHunt?.()}
          onChangeRadius={(r) => onSetAutoHuntConfig?.({ radius: r })}
          onChangeSkills={(skills) => onSetAutoHuntConfig?.({ skills })}
          onChangeBuffs={(buffs) => onSetAutoHuntConfig?.({ buffs })}
          onChangeConfig={(patch) => onSetAutoHuntConfig?.(patch)}
          onClose={() => {
            setAutoSettingsOpen(false);
            onSetAutoHuntConfig?.({ settingsOpen: false });
          }}
        />
      )}

      {/* Village Chief NPC Modal (Guild Creation + Lv.30 Transform Unlock Quest) */}
      {!uiHidden && villageChiefOpen && onAcceptTransformQuest && onCompleteTransformQuest && (
        <VillageChiefModal
          characterClass={hud.characterClass}
          playerLevel={hud.playerLevel}
          playerGold={hud.inventory.gold}
          guild={hud.guild}
          transformUnlocked={hud.transformUnlocked}
          questStatus={hud.transformQuestStatus}
          questKills={hud.transformQuestKills}
          onClose={closeVillageChief}
          onAcceptQuest={onAcceptTransformQuest}
          onCompleteQuest={onCompleteTransformQuest}
          questAutoWalk={hud.questAutoWalk}
          onStartQuestAutoWalk={onStartQuestAutoWalk}
          onStopQuestAutoWalk={onStopQuestAutoWalk}
          onCreateGuild={(name) =>
            onCreateGuild ? onCreateGuild(name) : { ok: false, message: 'ไม่พร้อมใช้งานระบบกิลด์' }
          }
          onOpenGuildModal={() => {
            setVillageChiefOpen(false);
            setGuildModalOpen(true);
          }}
        />
      )}

      {/* Guild Info Modal */}
      {!uiHidden && guildModalOpen && (
        <GuildInfoModal
          guild={hud.guild}
          selfName={playerName || 'Knight'}
          playerGold={hud.inventory.gold}
          onlinePlayers={hud.onlinePlayers}
          onClose={closeGuildModal}
          onLeaveGuild={() => onLeaveGuild?.()}
          onDisbandGuild={() => onDisbandGuild?.()}
          onKickMember={(tid, tname) => onKickGuildMember?.(tid, tname)}
          onSetMemberRole={(tid, tname, role) => onSetGuildRole?.(tid, tname, role)}
          onLevelUpGuild={() => onLevelUpGuild?.()}
          onSelectPlayer={(pid) => {
            onSelectPlayerById?.(pid);
            closeGuildModal();
          }}
        />
      )}

      {/* Friends & Online Players Modal */}
      {!uiHidden && friendsModalOpen && (
        <FriendsPlayersModal
          friends={hud.friends}
          onlinePlayers={hud.onlinePlayers}
          guild={hud.guild}
          pvpActive={hud.pvp.active}
          onClose={closeFriendsModal}
          onOpenChat={(friend) => {
            openFloatingChat(friend);
          }}
          onSelectPlayer={(player) => {
            onSelectPlayerTarget?.(player);
          }}
          onAddFriend={(player) => {
            onAddFriend?.(player);
          }}
          onRemoveFriend={(fid) => {
            onRemoveFriend?.(fid);
          }}
          onInviteParty={(tid, tname) => {
            onInviteParty?.(tid, tname);
          }}
          onChallengePvp={(tid, tname) => {
            onChallengePvp?.(tid, tname);
          }}
          onInviteGuild={(tid, tname) => {
            onInviteGuild?.(tid, tname);
          }}
          onRequestTrade={(tid, tname) => {
            onRequestTrade?.(tid, tname);
          }}
        />
      )}

      {/* Player-to-Player Two-Sided Trade Modal */}
      {!uiHidden && hud.activeTrade && (
        <TradeModal
          trade={hud.activeTrade}
          inventory={hud.inventory}
          onUpdateOffer={(offer) => onUpdateTradeOffer?.(offer)}
          onConfirm={(version, confirm) => onConfirmTrade?.(version, confirm)}
          onCancel={() => onCancelTrade?.()}
        />
      )}

      {/* Multi-Window Draggable Floating Friend Chats */}
      {!uiHidden && (
        <FloatingFriendChats
          windows={floatingChats}
          directChats={hud.directChats}
          onlinePlayers={hud.onlinePlayers}
          selfName={playerName || 'Knight'}
          onMove={moveFloatingChat}
          onToggleMinimize={toggleMinimizeFloatingChat}
          onClose={closeFloatingChat}
          onSend={(toId, toName, text) => onSendFriendChat?.(toId, toName, text)}
        />
      )}

      {/* Settings Backdrop & Centered Ornate Modal */}
      {!uiHidden && settingsOpen && (
        <SettingsModal
          zoomMultiplier={hud.zoomMultiplier}
          muted={muted}
          isFullscreen={isFullscreen}
          settings={settings}
          onClose={closeSettings}
          onSettingsChange={onSettingsChange}
          onZoomStep={onZoomStep}
          onSetZoom={onSetZoom}
          onToggleMute={onToggleMute}
          onToggleFullscreen={onToggleFullscreen}
          onSwitchCharacter={onSwitchCharacter}
          onSwitchAccount={onSwitchAccount}
          isGmAccount={isGmAccount}
          playerLevel={hud.playerLevel}
          playerGold={hud.inventory.gold}
          playerCash={hud.inventory.cash ?? 0}
          onGmAddLevels={onGmAddLevels}
          onGmSetLevel={onGmSetLevel}
          onGmAddGold={onGmAddGold}
          onGmAddCash={onGmAddCash}
          onGmSpawnAllItems={onGmSpawnAllItems}
          onGmSpawnItem={onGmSpawnItem}
          onGmMaxUpgrades={onGmMaxUpgrades}
        />
      )}

      {/* 3D Frame Debugger & Performance Profiler Overlay */}
      {!uiHidden && settings.showProfiler && (
        <PerfProfilerOverlay
          perf={hud.perf}
          settings={settings}
          onSettingsChange={onSettingsChange}
          onSetGrassCullDistance={onSetGrassCullDistance}
          onSetGrassLodDistance={onSetGrassLodDistance}
          onSetGrassEnabled={onSetGrassEnabled}
          onClose={() => onSettingsChange({ ...settings, showProfiler: false })}
        />
      )}

      {/* TOP BAR (Locked single-row proportional layout across all devices & browsers) */}
      <div className={`hud-safe-pad pointer-events-none fixed inset-x-0 top-0 z-30 flex flex-nowrap items-start justify-between gap-[calc(4*var(--hud-u))] !pb-0 ${uiHidden ? 'hidden' : ''}`}>
        <div className="flex min-w-0 shrink flex-col items-start gap-[calc(2*var(--hud-u))]">
          <div
            className="pointer-events-auto flex max-w-full flex-nowrap items-center gap-[calc(5*var(--hud-u))] px-[calc(5*var(--hud-u))] text-[calc(9.5*var(--hud-u))] font-bold tracking-wide text-amber-200/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <span className="truncate">{hud.currentMapName}</span>
            {hud.templeFloor && (
              <span
                title={hud.templeFloor.hint}
                className="inline-flex shrink-0 items-center gap-[calc(3*var(--hud-u))] rounded border border-amber-400/45 bg-stone-950/80 px-[calc(5*var(--hud-u))] py-[calc(1*var(--hud-u))] text-[calc(8.5*var(--hud-u))] font-extrabold text-amber-200"
              >
                <span>{hud.templeFloor.label}</span>
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                setGuildModalOpen(false);
                setFriendsModalOpen((v) => !v);
              }}
              title="ดูผู้เล่นออนไลน์"
              className="inline-flex shrink-0 items-center gap-[calc(4*var(--hud-u))] rounded border border-emerald-400/45 bg-stone-950/85 px-[calc(6*var(--hud-u))] py-[calc(1*var(--hud-u))] text-[calc(8.5*var(--hud-u))] font-extrabold text-emerald-200 tabular-nums hover:border-emerald-300 hover:bg-emerald-950/75"
            >
              <span className="h-[calc(5.5*var(--hud-u))] w-[calc(5.5*var(--hud-u))] rounded-full bg-emerald-400" />
              <span>ออนไลน์ {hud.onlinePlayers.length > 0 ? hud.onlinePlayers.length + 1 : hud.onlineCount}</span>
            </button>
          </div>
          {hud.templeFloor && (
            <div className="max-w-full truncate px-[calc(5*var(--hud-u))] text-[calc(8.5*var(--hud-u))] font-semibold text-amber-200/75 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
              {hud.templeFloor.hint}
            </div>
          )}
          <PlayerStatusFrame
            playerName={playerName}
            characterClass={hud.characterClass}
            playerLevel={hud.playerLevel}
            playerHp={hud.playerHp}
            playerMaxHp={hud.playerMaxHp}
            playerExp={hud.playerExp}
            playerExpToNext={hud.playerExpToNext}
            playerAtk={hud.playerAtk}
            playerDef={hud.playerDef}
            monstersSlain={hud.monstersSlain}
            bossesSlain={hud.bossesSlain}
            highestDamage={hud.highestDamage}
            isDivine={isDivine}
            isGmAccount={isGmAccount}
            activeBuffs={hud.activeBuffs}
            availableStatPoints={hud.availableStatPoints}
            onOpenCharacter={() => {
              setSettingsOpen(false);
              setRewardOpen(false);
              setBagOpen(false);
              setKnightModalTab(null);
              setSkillMasterOpen(false);
              setGuildModalOpen(false);
              setFriendsModalOpen(false);
              setCharacterInitialTab('overview');
              setCharacterOpen((prev) => !prev);
            }}
          />
          {hud.availableStatPoints > 0 && !statAlertDismissed && (
            <div
              className="pointer-events-auto mt-0.5 flex max-w-full items-center gap-1 px-0.5 sm:px-1"
              onPointerDown={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={openCharacterStatsTab}
                className="inline-flex min-w-0 max-w-full items-center gap-1 rounded-lg border border-amber-300/85 bg-gradient-to-r from-amber-950/95 via-stone-950/95 to-amber-900/90 px-2 py-0.5 text-[9px] font-extrabold text-amber-100 shadow-[0_0_14px_rgba(251,191,36,0.45)] transition-transform hover:scale-[1.03] hover:brightness-110 sm:gap-1.5 sm:px-2.5 sm:py-1 sm:text-[10px]"
              >
                <TrendingUp className="h-3 w-3 shrink-0 animate-bounce text-amber-300" aria-hidden="true" />
                <span className="truncate">
                  {justLeveledUpAlert
                    ? `เลเวลอัพ! กดอัพสเตตัส (+${hud.availableStatPoints} แต้ม)`
                    : `มีแต้มสเตตัสรออัพ (+${hud.availableStatPoints} แต้ม)`}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setStatAlertDismissed(true)}
                aria-label="ซ่อนการแจ้งเตือนอัพสเตตัส"
                title="ซ่อนชั่วคราว"
                className="flex h-5 w-5 items-center justify-center rounded-md border border-amber-400/40 bg-stone-950/90 text-amber-200/80 hover:text-amber-100"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            </div>
          )}
          {(hud.playerLevel >= 30 || hud.transformQuestStatus === 'active') &&
            !hud.transformUnlocked &&
            !portalTransition.active && (() => {
              const isActive = hud.transformQuestStatus === 'active';
              const kills = Math.min(50, hud.transformQuestKills);
              const isReadyToTurnIn = isActive && kills >= 50;
              const progressPct = Math.round((kills / 50) * 100);
              const isAutoWalkingThis =
                hud.questAutoWalk?.active && hud.questAutoWalk.targetKind === 'transform_quest';
              return (
                <div
                  className={`mt-1 flex w-full flex-col gap-1 rounded-lg border px-2 py-1.5 shadow-[0_2px_10px_rgba(0,0,0,0.45)] portrait:max-w-[248px] landscape:max-w-[348px] ${
                    isReadyToTurnIn
                      ? 'border-emerald-300/50 bg-emerald-950/25 text-emerald-100'
                      : isActive
                        ? 'border-amber-300/40 bg-black/20 text-amber-50'
                        : 'border-amber-200/35 bg-black/20 text-amber-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[9.5px] font-extrabold leading-tight drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)] sm:text-[10px]">
                    <span className="inline-flex min-w-0 items-center gap-1.5">
                      <ScrollText
                        className={`h-3 w-3 shrink-0 ${
                          isReadyToTurnIn ? 'text-emerald-300' : 'text-amber-300'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="truncate">เควส Lv.30 · ปลดล็อคแปลงร่าง</span>
                    </span>
                    <span
                      className={`shrink-0 tabular-nums ${
                        isReadyToTurnIn ? 'text-emerald-200' : 'text-amber-200'
                      }`}
                    >
                      {isActive ? `${kills}/50` : 'ยังไม่รับ'}
                    </span>
                  </div>

                  <p className="text-[9px] font-semibold leading-snug text-amber-100/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)] sm:text-[9.5px]">
                    {isReadyToTurnIn
                      ? 'ครบ 50 ตัวแล้ว! กลับไปส่งเควสที่ "หัวหน้าหมู่บ้าน" รับชุด Lv.30 +8'
                      : isActive
                        ? 'กำจัดมอนสเตอร์ Lv.33 (ป่าร้างวิญญาณ) แล้วส่งที่หัวหน้าหมู่บ้าน'
                        : 'ไปคุยกับ "หัวหน้าหมู่บ้าน" เพื่อรับภารกิจกำจัดมอน Lv.33 (50 ตัว)'}
                  </p>

                  {isActive && (
                    <div className="h-1 w-full overflow-hidden rounded-full bg-black/45">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          isReadyToTurnIn
                            ? 'bg-gradient-to-r from-emerald-400 to-teal-300'
                            : 'bg-gradient-to-r from-amber-400 to-yellow-300'
                        }`}
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  )}

                  {onStartQuestAutoWalk && (
                    <div
                      className="pointer-events-auto flex items-center justify-between gap-1.5 pt-0.5"
                      onPointerDown={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (isAutoWalkingThis) {
                            onStopQuestAutoWalk?.();
                          } else {
                            onStartQuestAutoWalk('transform_quest');
                          }
                        }}
                        className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[9px] font-extrabold transition hover:brightness-110 active:scale-95 ${
                          isAutoWalkingThis
                            ? 'border-rose-300/65 bg-rose-950/75 text-rose-100'
                            : 'border-amber-300/60 bg-amber-950/70 text-amber-100'
                        }`}
                      >
                        <Navigation className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                        <span>
                          {isAutoWalkingThis
                            ? `หยุดวิ่ง (${hud.questAutoWalk.distanceM}m)`
                            : 'วิ่งไปหาเป้าหมาย'}
                        </span>
                      </button>
                      {isAutoWalkingThis && (
                        <span className="truncate text-[8.5px] font-bold text-emerald-200">
                          กำลังวิ่งไปยังเป้าหมาย...
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}
          {hud.questAutoWalk?.active &&
            !(
              (hud.playerLevel >= 30 || hud.transformQuestStatus === 'active') &&
              !hud.transformUnlocked &&
              hud.questAutoWalk.targetKind === 'transform_quest'
            ) &&
            !portalTransition.active && (
              <div
                className="pointer-events-auto mt-1 flex w-full items-center justify-between gap-2 rounded-lg border border-amber-300/55 bg-stone-950/85 px-2.5 py-1.5 text-[9.5px] text-amber-100 shadow-[0_2px_10px_rgba(0,0,0,0.6)] portrait:max-w-[248px] landscape:max-w-[348px]"
                onPointerDown={(e) => e.stopPropagation()}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1 font-extrabold text-amber-200">
                    <Navigation className="h-3 w-3 shrink-0 animate-pulse text-emerald-300" aria-hidden="true" />
                    <span className="truncate">กำลังวิ่งไปยังเป้าหมาย...</span>
                  </div>
                  <div className="truncate text-[8.5px] font-semibold text-emerald-200/90 tabular-nums">
                    {hud.questAutoWalk.targetLabel} ({hud.questAutoWalk.distanceM}m)
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onStopQuestAutoWalk?.()}
                  className="shrink-0 rounded border border-rose-400/60 bg-rose-950/80 px-2 py-0.5 text-[9px] font-extrabold text-rose-100 transition hover:brightness-110"
                >
                  หยุดวิ่ง
                </button>
              </div>
            )}
          <PartyPanel
            party={hud.party}
            selfId={hud.selfNetId}
            selfName={playerName || 'Knight'}
            pendingInvites={hud.pendingInvites}
            socialToast={hud.socialToast}
            onlinePlayers={hud.onlinePlayers}
            onSelectMember={(pid) => onSelectPlayerById?.(pid)}
            onLeaveParty={() => onLeaveParty?.()}
            onKickMember={(tid) => onKickPartyMember?.(tid)}
            onDisbandParty={() => onDisbandParty?.()}
            onRespondInvite={(inviteId, accept) => onRespondPendingInvite?.(inviteId, accept)}
          />
        </div>

        {hud.selectedPlayerTarget ? (
          <TargetPlayerStatus
            target={hud.selectedPlayerTarget}
            guild={hud.guild}
            pvp={hud.pvp}
            onClearTarget={() => onClearPlayerTarget?.()}
            onInviteParty={(tid, tname) => onInviteParty?.(tid, tname)}
            onChallengePvp={(tid, tname) => onChallengePvp?.(tid, tname)}
            onAddFriend={(player) => onAddFriend?.(player)}
            onInviteGuild={(tid, tname) => onInviteGuild?.(tid, tname)}
            onRequestTrade={(tid, tname) => onRequestTrade?.(tid, tname)}
            onForfeitPvp={() => onForfeitPvp?.()}
          />
        ) : (
          <BossStatusFrame lockedTarget={hud.lockedTarget} />
        )}

        {/* Top-Right 2x4 Ornate Golden Medallion Grid + Collapse Toggle + Circular Minimap */}
        <div className="pointer-events-none relative order-3 flex shrink-0 items-start gap-[calc(6*var(--hud-u))]">
          <div className="pointer-events-none flex shrink-0 items-center gap-[calc(4*var(--hud-u))]">
            {!topMenuCollapsed && (
              <div
                className="pointer-events-none grid shrink-0 grid-cols-4 gap-x-[calc(4*var(--hud-u))] gap-y-[calc(3*var(--hud-u))]"
                aria-label="เมนูหลักมุมขวาบน"
              >
                {TOP_RIGHT_STRIP.map((item) => {
                  const isActive =
                    (item.key === 'reward' && rewardOpen) ||
                    (item.key === 'bag' && bagOpen) ||
                    (item.key === 'friends' && friendsModalOpen) ||
                    (item.key === 'rank' && guildModalOpen) ||
                    (item.key === 'settings' && settingsOpen) ||
                    (item.key !== 'rank' && item.key === item.targetId && knightModalTab === item.targetId);

                  return (
                    <button
                      key={item.key}
                      type="button"
                      onPointerDown={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        handleStripPick(item.targetId);
                      }}
                      title={item.label}
                      aria-label={item.label}
                      aria-pressed={isActive}
                      className={`tactile-hud-btn pointer-events-auto relative flex h-[calc(30*var(--hud-u))] w-[calc(32*var(--hud-u))] shrink-0 items-center justify-center rounded-[calc(8*var(--hud-u))] transition-all focus-visible:outline-2 focus-visible:outline-amber-300 ${
                        isActive
                          ? 'scale-105 brightness-120 drop-shadow-[0_0_12px_rgba(251,191,36,0.92)]'
                          : 'hover:scale-105 hover:brightness-112 drop-shadow-[0_3px_8px_rgba(0,0,0,0.8)]'
                      }`}
                    >
                      <img
                        src={item.iconSrc}
                        alt=""
                        draggable={false}
                        className={`h-full w-full select-none object-contain ${
                          item.key === 'settings' && settingsOpen ? 'scale-105' : ''
                        }`}
                      />
                      {item.key === 'reward' && unclaimedRewardsCount > 0 && (
                        <span className="font-display pointer-events-none absolute right-[calc(2*var(--hud-u))] top-0 rounded border border-emerald-300/90 bg-rose-600 px-[calc(3.5*var(--hud-u))] text-[calc(7.5*var(--hud-u))] font-black leading-tight tabular-nums text-white shadow-[0_0_8px_rgba(244,63,94,0.85)]">
                          {unclaimedRewardsCount}
                        </span>
                      )}
                      {item.key === 'bag' && totalConsumables > 0 && (
                        <span className="font-display pointer-events-none absolute right-[calc(2*var(--hud-u))] top-0 rounded border border-amber-300/85 bg-stone-950/95 px-[calc(3.5*var(--hud-u))] text-[calc(7.5*var(--hud-u))] font-extrabold leading-tight tabular-nums text-amber-200">
                          {totalConsumables}
                        </span>
                      )}
                      {item.key === 'friends' && hud.friends.length > 0 && (
                        <span className="font-display pointer-events-none absolute right-[calc(2*var(--hud-u))] top-0 rounded border border-amber-300/85 bg-stone-950/95 px-[calc(3.5*var(--hud-u))] text-[calc(7.5*var(--hud-u))] font-extrabold leading-tight tabular-nums text-amber-200">
                          {hud.friends.length}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Collapse / Expand toggle for all top-right menus */}
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setTopMenuCollapsed((prev) => !prev);
              }}
              title={topMenuCollapsed ? 'ขยายเมนูทั้งหมด' : 'ย่อเมนูทั้งหมด'}
              aria-label={topMenuCollapsed ? 'ขยายเมนูทั้งหมด' : 'ย่อเมนูทั้งหมด'}
              aria-expanded={!topMenuCollapsed}
              className={`tactile-hud-btn pointer-events-auto relative flex shrink-0 items-center justify-center rounded-[calc(8*var(--hud-u))] border border-[#cfa15a]/75 bg-gradient-to-b from-[#2b1f15]/90 to-[#140e09]/92 text-amber-200 shadow-[0_3px_10px_rgba(0,0,0,0.72),inset_0_1px_0_rgba(254,243,199,0.22)] backdrop-blur-sm transition hover:border-amber-300 hover:brightness-115 focus-visible:outline-2 focus-visible:outline-amber-300 ${
                topMenuCollapsed
                  ? 'h-[calc(30*var(--hud-u))] gap-[calc(2.5*var(--hud-u))] px-[calc(7*var(--hud-u))]'
                  : 'h-[calc(44*var(--hud-u))] w-[calc(18*var(--hud-u))]'
              }`}
            >
              {topMenuCollapsed ? (
                <>
                  <ChevronLeft className="h-[calc(12*var(--hud-u))] w-[calc(12*var(--hud-u))] text-amber-300" aria-hidden="true" />
                  <LayoutGrid className="h-[calc(12*var(--hud-u))] w-[calc(12*var(--hud-u))] text-amber-200" aria-hidden="true" />
                  <span className="font-display text-[calc(9*var(--hud-u))] font-extrabold tracking-wide text-amber-100">
                    เมนู
                  </span>
                  {unclaimedRewardsCount > 0 && (
                    <span className="font-display pointer-events-none absolute -right-[calc(3*var(--hud-u))] -top-[calc(3*var(--hud-u))] rounded border border-emerald-300/90 bg-rose-600 px-[calc(3*var(--hud-u))] text-[calc(7.5*var(--hud-u))] font-black leading-tight tabular-nums text-white shadow-[0_0_8px_rgba(244,63,94,0.85)]">
                      {unclaimedRewardsCount}
                    </span>
                  )}
                </>
              ) : (
                <ChevronRight className="h-[calc(13*var(--hud-u))] w-[calc(13*var(--hud-u))] text-amber-300" aria-hidden="true" />
              )}
            </button>
          </div>

          {/* Ornate Circular Minimap beside top-right 2x4 icon strip (tap to open terrain world map) */}
          <MinimapWidget
            minimap={hud.minimap}
            onOpenWorldMap={() => {
              setWarpScrollOpen(false);
              setTerrainMapOpen(true);
            }}
          />

          {/* DEMON DUNGEON ORNATE TIMER (Anchored directly under top-right menu) */}
          {hud.demonDungeonHud?.active && !portalTransition.active && (() => {
            const dd = hud.demonDungeonHud;
            const totalSec = Math.max(0, Math.ceil(dd.remainingSec));
            const hh = String(Math.floor(totalSec / 3600)).padStart(2, '0');
            const mm = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
            const ss = String(totalSec % 60).padStart(2, '0');
            const isChest = dd.status === 'chest';
            const isLoot = dd.status === 'loot';
            const isCritical =
              (dd.status === 'running' && totalSec <= 30) || (isChest && totalSec <= 15);
            const isWarn =
              (dd.status === 'running' && totalSec > 30 && totalSec <= 60) ||
              (isChest && totalSec > 15 && totalSec <= 25);
            const digitGradient = isLoot
              ? 'from-emerald-100 via-emerald-300 to-teal-500'
              : isCritical
                ? 'from-red-200 via-red-400 to-rose-700'
                : isWarn
                  ? 'from-amber-100 via-amber-400 to-orange-600'
                  : 'from-amber-100 via-yellow-300 to-amber-600';
            const filigreeColor = isLoot
              ? '#6ee7b7'
              : isCritical
                ? '#f87171'
                : isWarn
                  ? '#fbbf24'
                  : '#e5b869';
            const roomTextShadow =
              'drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)] drop-shadow-[0_0_8px_rgba(0,0,0,0.85)]';
            return (
              <div className="pointer-events-none absolute right-0 top-[calc(100%+4*var(--hud-u))] z-20 flex flex-col items-end gap-[calc(1*var(--hud-u))] text-right select-none">
                <svg
                  viewBox="0 0 184 10"
                  className="h-[calc(8*var(--hud-u))] w-[calc(146*var(--hud-u))] overflow-visible opacity-90 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]"
                  aria-hidden="true"
                >
                  <line x1="0" y1="5" x2="72" y2="5" stroke={filigreeColor} strokeWidth="1" strokeOpacity="0.65" />
                  <path d="M72 5 L80 2 L84 5 L80 8 Z" fill="none" stroke={filigreeColor} strokeWidth="1" />
                  <path d="M92 0.5 L98 5 L92 9.5 L86 5 Z" fill={filigreeColor} fillOpacity="0.92" />
                  <path d="M112 5 L104 2 L100 5 L104 8 Z" fill="none" stroke={filigreeColor} strokeWidth="1" />
                  <line x1="112" y1="5" x2="184" y2="5" stroke={filigreeColor} strokeWidth="1" strokeOpacity="0.65" />
                  <circle cx="4" cy="5" r="1.4" fill={filigreeColor} fillOpacity="0.7" />
                  <circle cx="180" cy="5" r="1.4" fill={filigreeColor} fillOpacity="0.7" />
                </svg>
                <div
                  className={`font-display text-[calc(22*var(--hud-u))] font-black leading-none tracking-[0.07em] tabular-nums bg-gradient-to-b ${digitGradient} bg-clip-text text-transparent drop-shadow-[0_2px_2px_rgba(0,0,0,0.98)] drop-shadow-[0_4px_10px_rgba(0,0,0,0.9)]`}
                >
                  {hh}:{mm}:{ss}
                </div>
                <svg
                  viewBox="0 0 184 8"
                  className="h-[calc(6*var(--hud-u))] w-[calc(146*var(--hud-u))] overflow-visible opacity-85 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]"
                  aria-hidden="true"
                >
                  <line x1="14" y1="4" x2="82" y2="4" stroke={filigreeColor} strokeWidth="1" strokeOpacity="0.6" />
                  <path d="M92 1 L97 4 L92 7 L87 4 Z" fill={filigreeColor} fillOpacity="0.88" />
                  <line x1="102" y1="4" x2="170" y2="4" stroke={filigreeColor} strokeWidth="1" strokeOpacity="0.6" />
                </svg>
                <div className={`flex items-center justify-end gap-[calc(3*var(--hud-u))] whitespace-nowrap text-[calc(9.5*var(--hud-u))] font-extrabold leading-tight ${isLoot ? 'text-emerald-200' : 'text-amber-100'} ${roomTextShadow}`}>
                  {isChest || isLoot ? (
                    <Trophy className={`h-[calc(11*var(--hud-u))] w-[calc(11*var(--hud-u))] shrink-0 ${isLoot ? 'text-emerald-300' : 'text-amber-300'}`} aria-hidden="true" />
                  ) : (
                    <Skull className="h-[calc(11*var(--hud-u))] w-[calc(11*var(--hud-u))] shrink-0 text-red-400" aria-hidden="true" />
                  )}
                  <span>
                    {isChest
                      ? 'กล่องสมบัติจอมมาร'
                      : isLoot
                        ? 'ช่วงเก็บสมบัติ!'
                        : `ห้อง ${dd.roomNumber}/${dd.totalRooms} · ${dd.roomName}`}
                  </span>
                </div>
                <div className={`flex items-center justify-end gap-[calc(5*var(--hud-u))] whitespace-nowrap text-[calc(8.5*var(--hud-u))] font-bold leading-tight ${roomTextShadow}`}>
                  <span className={isLoot ? 'text-emerald-200' : 'text-amber-200'}>{dd.objective}</span>
                  {isChest && dd.chestHp !== undefined && dd.chestMaxHp ? (
                    <span className="tabular-nums text-yellow-200">
                      HP {dd.chestHp.toLocaleString()}/{dd.chestMaxHp.toLocaleString()}
                    </span>
                  ) : !isLoot ? (
                    <span className="tabular-nums text-emerald-300">
                      ประตู {dd.clearedGuardians}/{dd.totalGuardians}
                    </span>
                  ) : null}
                </div>
                {(dd.status === 'running' || isChest || isLoot) && onExitDungeon && (
                  <button
                    type="button"
                    onClick={onExitDungeon}
                    onPointerDown={(e) => e.stopPropagation()}
                    className="pointer-events-auto mt-[calc(3*var(--hud-u))] inline-flex items-center gap-[calc(3.5*var(--hud-u))] rounded-full border border-amber-400/60 bg-gradient-to-b from-red-900/90 to-stone-950/95 px-[calc(8*var(--hud-u))] py-[calc(2.5*var(--hud-u))] text-[calc(8.5*var(--hud-u))] font-extrabold tracking-wide text-amber-100 shadow-[0_3px_10px_rgba(0,0,0,0.75)] transition hover:border-amber-300 hover:from-red-800/95 hover:text-white active:scale-95"
                  >
                    <LogOut className="h-[calc(9.5*var(--hud-u))] w-[calc(9.5*var(--hud-u))] shrink-0 text-amber-300" aria-hidden="true" />
                    <span>ออกดันเจี้ยน</span>
                  </button>
                )}
              </div>
            );
          })()}
        </div>
      </div>

      {/* DEMON DUNGEON BRIEF WAVE / PHASE BANNER (Frameless text cleanly below Combo bar) */}
      {!uiHidden && hud.demonDungeonHud?.active && hud.dungeonWaveBanner && !portalTransition.active && (() => {
        const wb = hud.dungeonWaveBanner;
        const titleColor =
          wb.tone === 'clear'
            ? 'text-emerald-200'
            : wb.tone === 'boss' || wb.tone === 'phase'
              ? 'text-red-300'
              : 'text-amber-200';
        return (
          <div
            key={wb.id}
            style={{
              textShadow:
                '0 2px 8px rgba(0,0,0,0.98), 0 0 14px rgba(0,0,0,0.92), 0 1px 0 rgba(0,0,0,0.95)',
            }}
            className="pointer-events-none fixed left-1/2 top-[clamp(122px,23dvh,172px)] z-30 flex max-w-[90vw] -translate-x-1/2 flex-col items-center text-center"
          >
            <div className={`text-[clamp(15px,2.1vw,21px)] font-black tracking-wide ${titleColor}`}>
              {wb.title}
            </div>
            {wb.subtitle && (
              <div className="mt-0.5 text-[clamp(11px,1.25vw,13px)] font-extrabold text-amber-50">
                {wb.subtitle}
              </div>
            )}
          </div>
        );
      })()}

      {/* CENTER OVERLAY PROMPTS (Fixed center, never shifts top/bottom HUD) */}
      <div className={`pointer-events-none fixed left-1/2 top-1/2 z-30 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-2 ${uiHidden ? 'hidden' : ''}`}>
        {/* Demon Dungeon Victory / Timeout Auto-Return Banner */}
        {hud.demonDungeonHud?.active && (hud.demonDungeonHud.status === 'victory' || hud.demonDungeonHud.status === 'timeout') && !portalTransition.active && (() => {
          const dd = hud.demonDungeonHud;
          const isVictory = dd.status === 'victory';
          const clearSec = Math.max(0, Math.round(dd.clearTimeSec));
          const cm = Math.floor(clearSec / 60);
          const cs = String(clearSec % 60).padStart(2, '0');
          const returnIn = Math.max(0, Math.ceil(dd.returnCountdownSec));
          return (
            <div
              className={`flex min-w-[260px] max-w-[90vw] flex-col items-center gap-1.5 rounded-2xl border px-5 py-4 text-center shadow-[0_14px_40px_rgba(0,0,0,0.85)] ${
                isVictory
                  ? 'border-amber-300/80 bg-stone-950/94 text-amber-100'
                  : 'border-red-400/80 bg-stone-950/94 text-red-100'
              }`}
            >
              {isVictory ? (
                <Trophy className="h-7 w-7 text-amber-300" aria-hidden="true" />
              ) : (
                <Clock className="h-7 w-7 text-red-400" aria-hidden="true" />
              )}
              <div className="text-base font-black tracking-wide">
                {isVictory ? 'พิชิตดันเจี้ยนบัลลังก์ปีศาจสำเร็จ!' : 'หมดเวลาท้าทายดันเจี้ยน!'}
              </div>
              {isVictory ? (
                <div className="text-xs font-bold text-amber-200/90 tabular-nums">
                  เวลาเคลียร์ {cm}:{cs} · รับโบนัส +2,500 ทอง · หินตีบวกสูง ×1 · ยา EXP ×2
                </div>
              ) : (
                <div className="text-xs font-bold text-red-200/90">
                  คุณไม่สามารถโค่นจอมมาร Lv.70 ได้ทันภายใน 10 นาที
                </div>
              )}
              <div className="mt-1 rounded-lg border border-white/15 bg-black/40 px-3 py-1 text-[11px] font-extrabold tabular-nums text-stone-200">
                กำลังกลับสู่หน้าทางเข้าดันเจี้ยนใน {returnIn} วินาที...
              </div>
            </div>
          );
        })()}

        {/* Nearby Warp Portal Tap Button */}
        {hud.nearbyPortal && !portalTransition.active && (
          <div
            className="pointer-events-auto flex justify-center"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => onUsePortal(hud.nearbyPortal!)}
              className="knight-ornate-btn inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-extrabold text-sky-100 shadow-[0_8px_24px_rgba(14,165,233,0.4)] hover:brightness-110 sm:text-sm"
            >
              <Sparkles className="h-4 w-4 text-sky-300" aria-hidden="true" />
              <span>เข้าประตูวาป: {hud.nearbyPortal.label}</span>
            </button>
          </div>
        )}

        {/* Nearby Blacksmith NPC Prompt */}
        {hud.nearbyBlacksmith && !portalTransition.active && (
          <div
            className="pointer-events-auto flex justify-center"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={onOpenBlacksmith}
              className="knight-ornate-btn inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-extrabold text-amber-100 shadow-[0_8px_24px_rgba(245,158,11,0.35)] hover:brightness-110 sm:text-sm"
            >
              <Hammer className="h-4 w-4 text-amber-300" aria-hidden="true" />
              <span>คุยกับช่างตีเหล็ก [E]</span>
            </button>
          </div>
        )}

        {/* Nearby Shopkeeper NPC Prompt */}
        {hud.nearbyShopNpc && !portalTransition.active && (
          <div
            className="pointer-events-auto flex justify-center"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={onOpenShop}
              className="knight-ornate-btn inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-extrabold text-sky-100 shadow-[0_8px_24px_rgba(56,189,248,0.35)] hover:brightness-110 sm:text-sm"
            >
              <ShoppingBag className="h-4 w-4 text-sky-300" aria-hidden="true" />
              <span>คุยกับร้านค้าจิปาถะ [E]</span>
            </button>
          </div>
        )}

        {/* Nearby Skill Master NPC Prompt */}
        {hud.nearbySkillMaster && !portalTransition.active && (
          <div
            className="pointer-events-auto flex justify-center"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => {
                setSettingsOpen(false);
                setRewardOpen(false);
                setBagOpen(false);
                setCharacterOpen(false);
                setKnightModalTab(null);
                setVillageChiefOpen(false);
                setSkillMasterOpen(true);
              }}
              className="knight-ornate-btn inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-extrabold text-purple-100 shadow-[0_8px_24px_rgba(168,85,247,0.4)] hover:brightness-110 sm:text-sm"
            >
              <BookOpen className="h-4 w-4 text-purple-300" aria-hidden="true" />
              <span>คุยกับอาจารย์สกิล [E]</span>
            </button>
          </div>
        )}

        {/* Nearby Village Chief NPC Prompt */}
        {hud.nearbyVillageChief && !portalTransition.active && (
          <div
            className="pointer-events-auto flex justify-center"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => {
                setSettingsOpen(false);
                setRewardOpen(false);
                setBagOpen(false);
                setCharacterOpen(false);
                setKnightModalTab(null);
                setSkillMasterOpen(false);
                setVillageChiefOpen(true);
              }}
              className="knight-ornate-btn inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-extrabold text-amber-100 shadow-[0_8px_24px_rgba(245,158,11,0.42)] hover:brightness-110 sm:text-sm"
            >
              <Crown className="h-4 w-4 text-amber-300" aria-hidden="true" />
              <span>คุยกับหัวหน้าหมู่บ้าน [E]</span>
            </button>
          </div>
        )}



        {/* Crystal Mine Interactive Prompt & Auto-Mining Progress */}
        {(hud.mining.nearbyOreId || hud.mining.active || hud.mining.toast) && !portalTransition.active && (
          <div
            className="pointer-events-auto relative flex w-[min(92vw,360px)] flex-col gap-1.5 rounded-xl border border-sky-400/65 bg-stone-950/92 px-3.5 py-2.5 text-amber-100 shadow-[0_10px_28px_rgba(14,165,233,0.35)]"
            onPointerDown={(e) => e.stopPropagation()}
          >
            {hud.mining.toast && (
              <div className="pointer-events-none absolute -top-9 left-1/2 z-10 max-w-[92vw] -translate-x-1/2 whitespace-nowrap rounded-md border border-emerald-400/60 bg-emerald-950/95 px-3 py-1 text-center text-[10.5px] font-bold text-emerald-200 shadow-lg">
                {hud.mining.toast}
              </div>
            )}

            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-extrabold text-sky-200">
                <Pickaxe className="h-4 w-4 text-sky-300" aria-hidden="true" />
                <span>{hud.mining.nearbyOreName ?? 'กองแร่ผนึกคริสตั้น'}</span>
              </span>
              <span className="flex items-center gap-1.5 rounded border border-sky-400/35 bg-stone-900 px-1.5 py-0.5 text-[10px] font-bold text-amber-200 tabular-nums">
                <img
                  src={resolveAssetUrl('/ui/drops/crystal-seal-ore.webp')}
                  alt=""
                  draggable={false}
                  referrerPolicy="no-referrer"
                  className="h-4 w-4 shrink-0 rounded-sm object-contain"
                />
                <span>ผนึกคริสตั้น: {hud.inventory.crystalSeals.toLocaleString()}</span>
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 text-[10.5px]">
              <span className="text-amber-100/80">
                เวลาขุด: <strong className="text-sky-300">{hud.mining.durationSec.toFixed(0)} วิ / ชิ้น</strong>
              </span>
              {hud.mining.gloveDurability > 0 ? (
                <span className="font-bold text-emerald-300 tabular-nums">
                  ถุงมือขุดแร่ ({hud.mining.gloveDurability}/100)
                </span>
              ) : (
                <span className="text-amber-200/70">ไม่มีถุงมือขุดแร่</span>
              )}
            </div>

            {hud.mining.active && (
              <div className="space-y-1">
                <div className="h-2.5 w-full overflow-hidden rounded-full border border-sky-400/45 bg-stone-900">
                  <div
                    className="h-full bg-gradient-to-r from-sky-500 via-cyan-300 to-amber-300 transition-[width] duration-100"
                    style={{ width: `${Math.round(hud.mining.progress * 100)}%` }}
                  />
                </div>
                <div className="flex justify-between text-[10px] font-bold text-sky-200 tabular-nums">
                  <span>{hud.mining.autoMode ? 'กำลังขุดแร่อัตโนมัติ...' : 'กำลังขุดแร่...'}</span>
                  <span>{Math.round(hud.mining.progress * 100)}%</span>
                </div>
              </div>
            )}

            {hud.mining.nearbyOreId && (
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={onStartMining}
                  className="knight-ornate-btn min-w-fit flex-1 whitespace-nowrap rounded-lg px-4 py-2 text-[11px] font-extrabold text-sky-100 hover:brightness-110"
                >
                  ขุดแร่ [E]
                </button>
                <button
                  type="button"
                  onClick={onToggleAutoMining}
                  className={`knight-ornate-btn min-w-fit flex-1 whitespace-nowrap rounded-lg px-4 py-2 text-[11px] font-extrabold hover:brightness-110 ${
                    hud.mining.autoMode
                      ? 'knight-ornate-btn-active text-rose-200'
                      : 'text-amber-100'
                  }`}
                >
                  {hud.mining.autoMode ? 'หยุดออโต้ขุด' : 'ออโต้ขุด'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* BOTTOM HUD (Locked at bottom, uniform --hud-u proportions across all devices & browsers) */}
      <div className="hud-safe-pad pointer-events-none fixed inset-x-0 bottom-0 z-20 flex max-w-full flex-nowrap items-end justify-between gap-[calc(4*var(--hud-u))] !pt-0">
        <div className="pointer-events-none flex flex-col items-start gap-[calc(4*var(--hud-u))]">
          {!uiHidden && <VirtualJoystick isDivine={isDivine} onJoystickMove={onJoystickMove} />}
          <div className="pointer-events-none flex items-center gap-[calc(4*var(--hud-u))]">
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setUiHidden((prev) => !prev);
              }}
              title={uiHidden ? 'แสดง UI' : 'ซ่อน UI'}
              aria-label={uiHidden ? 'แสดง UI' : 'ซ่อน UI'}
              aria-pressed={uiHidden}
              className={`pointer-events-auto flex h-[calc(26*var(--hud-u))] w-[calc(26*var(--hud-u))] items-center justify-center rounded-full border shadow-[0_2px_10px_rgba(0,0,0,0.7)] transition-all active:scale-95 ${
                uiHidden
                  ? 'border-amber-300/70 bg-stone-950/65 text-amber-200 opacity-85 hover:opacity-100'
                  : 'border-amber-400/55 bg-stone-950/75 text-amber-200/90 hover:border-amber-300 hover:text-white'
              }`}
            >
              {uiHidden ? (
                <EyeOff className="h-[calc(13*var(--hud-u))] w-[calc(13*var(--hud-u))]" aria-hidden="true" />
              ) : (
                <Eye className="h-[calc(13*var(--hud-u))] w-[calc(13*var(--hud-u))]" aria-hidden="true" />
              )}
            </button>
            <PingBadge
              wsConnected={hud.wsConnected}
              wsPingMs={hud.pingMs}
              compact={uiHidden}
            />
          </div>
        </div>

        {!uiHidden && (
        <CombatControls
          chatSlot={
            <ChatRoomBox
              messages={chatMessages}
              wsConnected={hud.wsConnected}
              onlineCount={hud.onlineCount}
              hasParty={Boolean(hud.party)}
              hasGuild={Boolean(hud.guild)}
              onSendChat={onSendChat}
              onSelectSender={(name, senderId) => onSelectPlayerByName?.(name, senderId)}
            />
          }
          characterClass={hud.characterClass}
          learnedSkills={hud.learnedSkills}
          skillHotbars={skillHotbars ?? hud.skillHotbars}
          skillCooldownsById={hud.skillCooldownsById}
          inventory={hud.inventory}
          vfxQuality={hud.vfxQuality}
          weaponMode={hud.weaponMode}
          isTransformed={hud.isTransformed}
          isDivine={isDivine}
          transformUnlocked={hud.transformUnlocked}
          transformScrolls={hud.inventory.transformScrolls}
          transformRemainingSec={hud.transformRemainingSec}
          transformCooldownSec={hud.transformCooldownSec}
          transformMaxCooldownSec={hud.transformMaxCooldownSec}
          isSliding={hud.isSliding}
          slideCooldownSec={hud.slideCooldownSec}
          slideMaxCooldownSec={hud.slideMaxCooldownSec}
          isAirborne={hud.isAirborne}
          isPlunging={hud.isPlunging}
          armorEquipped={armorEquipped}
          comboStep={hud.comboStep}
          hasLockedTarget={hud.hasLockedTarget}
          autoAttackActive={hud.autoAttackActive}
          autoHuntEnabled={hud.autoHunt.enabled}
          autoHpPotionEnabled={hud.autoHunt.autoHpPotion}
          autoDivineElixirEnabled={hud.autoHunt.autoDivineElixir}
          activeBuffs={hud.activeBuffs}
          hpPotions={hud.inventory.hpPotions}
          divineElixirs={hud.inventory.divineElixirs}
          hpPotionCooldown={hud.hpPotionCooldown}
          hpPotionMaxCooldown={hud.hpPotionMaxCooldown}
          hpPotionHotRemaining={hud.hpPotionHotRemaining}
          divineElixirCooldown={hud.divineElixirCooldown}
          divineElixirMaxCooldown={hud.divineElixirMaxCooldown}
          divineElixirHotRemaining={hud.divineElixirHotRemaining}
          playerHp={hud.playerHp}
          playerMaxHp={hud.playerMaxHp}
          pvpActive={hud.pvp.active}
          skillKit={hud.skillKit}
          skillCooldowns={hud.skillCooldowns}
          skillMaxCooldowns={hud.skillMaxCooldowns}
          onToggleTransform={onToggleTransform}
          onSkillTrigger={onSkillTrigger}
          onSkillTriggerById={onSkillTriggerById}
          onSkillBarSlotTrigger={onSkillBarSlotTrigger}
          onAssignHotbarSlot={onAssignHotbarSlot}
          onSwapHotbarSlots={onSwapHotbarSlots}
          onOpenWarpScroll={() => setTerrainMapOpen(true)}
          onDebugSkillTrigger={onDebugSkillTrigger}
          onDebugAllSkillsCombo={onDebugAllSkillsCombo}
          onVfxQualityChange={(q) => onSettingsChange({ ...settings, quality: q })}
          onUseHpPotion={onUseHpPotion}
          onUseDivineElixir={onUseDivineElixir}
          onSlide={onSlide}
          onJump={onJump}
          onPunch={onPunch}
          onToggleAutoHunt={onToggleAutoHunt}
          onOpenAutoSettings={() => {
            setSettingsOpen(false);
            setRewardOpen(false);
            setBagOpen(false);
            setCharacterOpen(false);
            setKnightModalTab(null);
            setSkillMasterOpen(false);
            setVillageChiefOpen(false);
            setGuildModalOpen(false);
            setFriendsModalOpen(false);
            setAutoSettingsOpen(true);
            onSetAutoHuntConfig?.({ settingsOpen: true });
          }}
          comboActive={hud.combo.active}
          comboCount={hud.combo.count}
          comboCooldownSec={hud.combo.cooldownSec}
          comboMaxCooldownSec={hud.combo.maxCooldownSec}
          onToggleCombo={onToggleCombo}
        />
        )}

        {uiHidden && (
          <img
            src={resolveAssetUrl('/ui/home-logo.webp')}
            alt="Aetherknight"
            draggable={false}
            className="pointer-events-none h-auto w-[min(28vw,190px)] select-none object-contain drop-shadow-[0_4px_18px_rgba(0,0,0,0.88)]"
          />
        )}
      </div>
    </div>
  );
});

export default GameHUD;
