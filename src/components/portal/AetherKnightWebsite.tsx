import React, { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import { buildGameServerUrl } from '../../config/gameServerConfig';
import {
  AlertTriangle,
  Bell,
  BookOpen,
  Bug,
  CheckCircle2,
  ChevronRight,
  Coins,
  Compass,
  Cpu,
  Crown,
  Database,
  Download,
  Gift,
  Hammer,
  Lightbulb,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Mail,
  Menu,
  MessageSquareWarning,
  Monitor,
  Package,
  Play,
  ScrollText,
  Send,
  Server,
  Shield,
  Skull,
  Smartphone,
  Swords,
  User as UserIcon,
  UserPlus,
  Users,
  Wallet,
  Wifi,
  X,
} from 'lucide-react';
import { pickText, setActiveLanguage, useLanguage } from '../../config/i18n';
import { WEBSITE_THEME } from '../../config/websiteTheme';
import {
  CLASS_DISPLAY_LABELS,
  TOPUP_ENABLED,
  type GuildRankingRecord,
  type LibraryGuideId,
  type NewsRecord,
  type PaymentMethodId,
  type PortalOverviewData,
  type TopUpOrderRecord,
  type TopUpPackageId,
} from '../../firebase/portalService';
import { isAdminEmail, type CharacterClass, type PlayerSaveData } from '../../game/mapData';
import { isSuperGmEmail, validateCharacterName } from '../../shared/moderation';
import {
  FullLeaderboardModal,
  GuildDetailModal,
  LauncherModal,
  LibraryReaderModal,
  NewsReaderModal,
  PrivacyModal,
  RegisterAccountModal,
  ServerMaintenanceModal,
  TopUpClosedModal,
  TopUpModal,
} from './WebsiteModals';
import { RedeemCodeForm, RedeemCodeModal } from './RedeemCodeModal';
import { PackageShopSection } from './PackageShopSection';
import {
  PACKAGE_SHOP_ENABLED,
  type WorkerRewardGrantPayload,
} from '../../firebase/packageShopService';
import { LeaderboardDashboardSection } from './LeaderboardDashboardSection';
import { GameWikiSection, type WikiTabId } from './GameWikiSection';
import {
  clearLegacyLeaderboardCaches,
  createEmptyLeaderboardData,
  fetchDashboardSummary,
  fetchServerStatus,
  MAINTENANCE_NOTICE_MESSAGE,
  SERVER_STATUS_POLL_MS,
  SHARED_DASHBOARD_VIEW_KEY,
  subscribeDashboardUpdates,
  type DashboardServerOverview,
} from '../../firebase/aetherknightDashboardApi';
import type { RedeemCodeResult } from '../../firebase/redeemService';

export type WebsiteNavSection =
  | 'hero'
  | 'shop'
  | 'register'
  | 'rankings'
  | 'updates'
  | 'library'
  | 'support';

export interface AetherKnightWebsiteProps {
  user: User | null;
  authLoading: boolean;
  authBusy: boolean;
  authError: string | null;
  playerSave: PlayerSaveData | null;
  portalOverview: PortalOverviewData;
  topupOrders: TopUpOrderRecord[];
  aetherPoints: number;
  loadingTopups: boolean;
  serverStatusGate?: 'ONLINE' | 'OFFLINE' | null;
  maintenanceModalOpen?: boolean;
  onCloseMaintenanceModal?: () => void;
  onOpenMaintenanceModal?: () => void;
  onStartGame: () => void;
  onSignInGoogle: () => Promise<void>;
  onSignInEmail: (identifier: string, password: string) => Promise<boolean>;
  onRegisterEmail: (email: string, password: string, displayName: string) => Promise<boolean>;
  onResetPassword?: (email: string) => Promise<{ ok: boolean; message: string }>;
  onSignOut: () => Promise<void>;
  onConfirmTopUp: (params: {
    packageId: TopUpPackageId;
    paymentMethod: PaymentMethodId;
    characterName: string;
  }) => Promise<TopUpOrderRecord>;
  onSeedPortalAsAdmin: () => Promise<string>;
  onWipeAllCharactersAsAdmin?: () => Promise<string>;
  characterSlots?: PlayerSaveData[];
  onRedeemCodeSuccess?: (result: RedeemCodeResult) => Promise<RedeemCodeResult | void> | RedeemCodeResult | void;
  pendingWorkerRewards?: WorkerRewardGrantPayload[];
  onClaimWorkerRewards?: (rewards: WorkerRewardGrantPayload[]) => Promise<{
    deliveredCount: number;
    queuedCount: number;
    messageTh: string;
  }>;
  onRefreshWorkerRewards?: () => Promise<number>;
}

const ALL_NAV_ITEMS: readonly { id: WebsiteNavSection; en: string; th: string }[] = [
  { id: 'hero', en: 'HOME', th: 'หน้าแรก' },
  { id: 'shop', en: 'SHOP', th: 'ร้านค้าแพ็ค' },
  { id: 'rankings', en: 'DASHBOARD', th: 'แดชบอร์ด & อันดับ' },
  { id: 'updates', en: 'NEWS', th: 'อัปเดต' },
  { id: 'library', en: 'GUIDE', th: 'ห้องสมุด' },
  { id: 'support', en: 'SUPPORT', th: 'แจ้งปัญหา' },
  { id: 'register', en: 'ACCOUNT', th: 'สมัคร / บัญชี' },
];

const NAV_ITEMS = ALL_NAV_ITEMS.filter(
  (item) => item.id !== 'shop' || PACKAGE_SHOP_ENABLED,
);

function isDirectShopRoute(): boolean {
  if (typeof window === 'undefined') return false;
  const hash = window.location.hash.replace(/^#/, '').toLowerCase();
  if (hash === 'shop' || hash === 'topup' || hash === 'package-shop' || hash === 'packages') {
    return true;
  }
  const params = new URLSearchParams(window.location.search);
  const page = (params.get('page') || params.get('tab') || '').toLowerCase();
  if (page === 'shop' || page === 'topup' || page === 'package-shop' || page === 'packages') {
    return true;
  }
  const path = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  if (path.endsWith('/shop') || path.endsWith('/topup') || path.endsWith('/package-shop')) {
    return true;
  }
  return false;
}

const SNOW_PARTICLES: readonly { left: string; size: number; dur: string; delay: string; opacity: number }[] = [
  { left: '4%', size: 4, dur: '14s', delay: '-2s', opacity: 0.55 },
  { left: '11%', size: 3, dur: '18s', delay: '-9s', opacity: 0.42 },
  { left: '19%', size: 5, dur: '15s', delay: '-5s', opacity: 0.5 },
  { left: '28%', size: 3, dur: '20s', delay: '-11s', opacity: 0.38 },
  { left: '36%', size: 4, dur: '16s', delay: '-1s', opacity: 0.48 },
  { left: '45%', size: 2.5, dur: '19s', delay: '-13s', opacity: 0.4 },
  { left: '54%', size: 4.5, dur: '14s', delay: '-6s', opacity: 0.52 },
  { left: '63%', size: 3, dur: '17s', delay: '-4s', opacity: 0.4 },
  { left: '72%', size: 5, dur: '15s', delay: '-10s', opacity: 0.46 },
  { left: '81%', size: 3.5, dur: '21s', delay: '-7s', opacity: 0.42 },
  { left: '89%', size: 4, dur: '16s', delay: '-3s', opacity: 0.5 },
  { left: '95%', size: 3, dur: '18s', delay: '-12s', opacity: 0.36 },
];

const SHORT_CLASS_LABELS: Record<CharacterClass, string> = {
  knight: 'Knight',
  elf: 'Elf',
  mage: 'Mage',
  assassin: 'Assassin',
};

const LIBRARY_CENTER_ICONS: Record<LibraryGuideId, React.ReactNode> = {
  beginner: <BookOpen className="h-7 w-7 text-[#e0b868]" aria-hidden="true" />,
  classes: <Shield className="h-7 w-7 text-[#e0b868]" aria-hidden="true" />,
  dungeons: <Skull className="h-7 w-7 text-[#e0b868]" aria-hidden="true" />,
  items: <Swords className="h-7 w-7 text-[#e0b868]" aria-hidden="true" />,
};

const CLASS_SHOWCASE = [
  {
    id: 'knight' as const,
    title: 'Royal Knight',
    role: 'นักรบโล่ & ดาบคู่',
    icon: WEBSITE_THEME.classIcons.knight,
  },
  {
    id: 'elf' as const,
    title: 'Elf Archer',
    role: 'นักธนูวายุระยะไกล',
    icon: WEBSITE_THEME.classIcons.elf,
  },
  {
    id: 'mage' as const,
    title: 'Arcane Mage',
    role: 'จอมเวทเพลิงดารา',
    icon: WEBSITE_THEME.classIcons.mage,
  },
  {
    id: 'assassin' as const,
    title: 'Shadow Assassin',
    role: 'นักฆ่ามีดคู่คริติคอล',
    icon: WEBSITE_THEME.classIcons.assassin,
  },
] as const;

const HOME_LIBRARY_WEBBOARD_ROWS: ReadonlyArray<{
  no: string;
  tabId: WikiTabId;
  categoryTh: string;
  categoryEn: string;
  titleTh: string;
  titleEn: string;
  summaryTh: string;
  summaryEn: string;
  badgeTh: string;
  badgeEn: string;
  icon: React.ReactNode;
}> = [
  {
    no: '01',
    tabId: 'drops',
    categoryTh: 'ระบบดร็อป',
    categoryEn: 'Drop Policy',
    titleTh: 'อัตราการดร็อปของ & นโยบาย 0% Cash',
    titleEn: 'Drop Rates & 0% Cash Item Policy',
    summaryTh:
      'มอนสเตอร์ดร็อปเฉพาะอุปกรณ์ + หินตีบวก + ทอง (งดดร็อปของร้าน Cash) และหินซุปเปอร์ 100% ดร็อปเฉพาะบอส 0.01%',
    summaryEn:
      'Monsters drop exclusively gear, upgrade stones & gold (0% cash items). Super Stone drops strictly from Bosses at 0.01%.',
    badgeTh: 'อัปเดตล่าสุด',
    badgeEn: 'Updated',
    icon: <Coins className="h-4 w-4 text-amber-300" aria-hidden="true" />,
  },
  {
    no: '02',
    tabId: 'monsters',
    categoryTh: 'มอนสเตอร์',
    categoryEn: 'Bestiary',
    titleTh: 'ทำเนียบมอนสเตอร์ & บอสทุกแมพ (31 ชนิด)',
    titleEn: 'All 31 Monsters & Bosses (HP / ATK / DEF / Dodge)',
    summaryTh:
      'เช็กค่า HP, พลังโจมตี, พลังป้องกัน, ค่าหลบหลีก, EXP, เวลาเกิดใหม่ และสกิลบอสทุกตัวหลังปรับสมดุลใหม่',
    summaryEn:
      'Complete rebalanced stats: Max HP, ATK, DEF, Monster Evasion, EXP, respawn timers & boss skill phases.',
    badgeTh: 'สมดุลใหม่',
    badgeEn: 'Rebalanced',
    icon: <Skull className="h-4 w-4 text-rose-300" aria-hidden="true" />,
  },
  {
    no: '03',
    tabId: 'quests',
    categoryTh: 'เนื้อเรื่อง',
    categoryEn: 'Story Quests',
    titleTh: 'ภารกิจเนื้อเรื่องหลักทั้งหมด 51 เควส (Lv.1–105)',
    titleEn: 'All 51 Main Story Quests (Lv.1–105)',
    summaryTh:
      'ลำดับเควสและเรื่องราวตั้งแต่หมู่บ้านสเตมิน่า ป่าสวรรค์ ถ้ำปีศาจ ป่าร้าง สุสารฟาโร ดันเจี้ยน ถึงยอดเขาน้ำแข็ง',
    summaryEn:
      'Full storyline guide from Stamina Village through Demon Dungeon to Ice Valley Summit Raid Boss.',
    badgeTh: '51 เควส',
    badgeEn: '51 Quests',
    icon: <ScrollText className="h-4 w-4 text-sky-300" aria-hidden="true" />,
  },
  {
    no: '04',
    tabId: 'upgrade',
    categoryTh: 'ช่างตีเหล็ก',
    categoryEn: 'Blacksmith',
    titleTh: 'ระบบตีบวก +1 ถึง +15 และไขพลังออฟชั่น',
    titleEn: '+1 to +15 Upgrade Rates & Equipment Awakening',
    summaryTh:
      'ตารางอัตราสำเร็จตีบวกทุกขั้น ผลลัพธ์เมื่อพลาด ระบบ 3 ดาว และช่วงค่าออฟชั่นไขพลังแยกตามชิ้นและเซ็ต Lv.1–75',
    summaryEn:
      'Full +15 enhancement table, fail outcomes, 3-star awaken chance, and slot stat pools across Lv.1–75 tiers.',
    badgeTh: 'ครบทุกขั้น',
    badgeEn: 'Full Table',
    icon: <Hammer className="h-4 w-4 text-orange-300" aria-hidden="true" />,
  },
  {
    no: '05',
    tabId: 'items',
    categoryTh: 'ไอเทม & แร่',
    categoryEn: 'Items & Mining',
    titleTh: 'ไอเทมร้านค้า, ใบใช้งาน 7 ชนิด & ขุดแร่คริสตัล',
    titleEn: 'General Store, 7 Utility Scrolls, Cash Buffs & Mining',
    summaryTh:
      'วิธีใช้ใบรีออฟ/รีสเตตัส/เซฟจุด 10 ตำแหน่ง ถุงมือขุดแร่ กุญแจไขพลัง ยาบัพอัตโนมัติ และระบบหลอมแร่',
    summaryEn:
      'Guides for Option/Stat Reset Scrolls, Save-Location (10 slots), Mining Gloves, Awakening Keys & Auto-Potions.',
    badgeTh: 'คู่มือไอเทม',
    badgeEn: 'Item Specs',
    icon: <Package className="h-4 w-4 text-emerald-300" aria-hidden="true" />,
  },
  {
    no: '06',
    tabId: 'world',
    categoryTh: 'อาชีพ & ดันเจี้ยน',
    categoryEn: 'Classes & Social',
    titleTh: '4 สายอาชีพ, ร่างเซราฟิม, ดันเจี้ยน 6 ห้อง & สังคม',
    titleEn: '4 Classes, Seraph Mode, 6-Room Dungeon & Party/Guild',
    summaryTh:
      'แนวทางอัปสเตตัสทั้ง 4 อาชีพ เควสร่างเทพ Lv.30+ ห้องดันเจี้ยนบัลลังก์จอมมาร ปาร์ตี้ กิลด์ เทรด และ PvP',
    summaryEn:
      'Class stat builds, Seraph Awakening, Demon Dungeon room breakdown, Party +20% EXP, Guild & PvP guide.',
    badgeTh: 'แนวทางเล่น',
    badgeEn: 'Pro Guide',
    icon: <Compass className="h-4 w-4 text-indigo-300" aria-hidden="true" />,
  },
];

export const AetherKnightWebsite: React.FC<AetherKnightWebsiteProps> = ({
  user,
  authLoading,
  authBusy,
  authError,
  playerSave,
  portalOverview,
  topupOrders,
  aetherPoints,
  loadingTopups,
  serverStatusGate = null,
  maintenanceModalOpen = false,
  onCloseMaintenanceModal,
  onOpenMaintenanceModal,
  onStartGame,
  onSignInGoogle,
  onSignInEmail,
  onRegisterEmail,
  onResetPassword,
  onSignOut,
  onConfirmTopUp,
  onSeedPortalAsAdmin,
  onWipeAllCharactersAsAdmin,
  characterSlots = [],
  onRedeemCodeSuccess,
  pendingWorkerRewards = [],
  onClaimWorkerRewards,
  onRefreshWorkerRewards,
}) => {
  const [activeNav, setActiveNav] = useState<WebsiteNavSection>(() =>
    isDirectShopRoute() ? 'shop' : 'hero',
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [lang] = useLanguage();
  const [loginPromptNotice, setLoginPromptNotice] = useState<string | null>(null);
  const [newsCategoryFilter, setNewsCategoryFilter] = useState<'all' | NewsRecord['category']>('all');
  const [libraryDefaultTab, setLibraryDefaultTab] = useState<WikiTabId>('drops');

  useEffect(() => {
    const syncRoute = () => {
      if (isDirectShopRoute()) {
        setActiveNav('shop');
      }
    };
    window.addEventListener('hashchange', syncRoute);
    window.addEventListener('popstate', syncRoute);
    return () => {
      window.removeEventListener('hashchange', syncRoute);
      window.removeEventListener('popstate', syncRoute);
    };
  }, []);

  const handleReturnHome = () => {
    setMobileMenuOpen(false);
    setLoginPromptNotice(null);
    setActiveNav('hero');
    if (typeof window !== 'undefined' && isDirectShopRoute()) {
      const url = new URL(window.location.href);
      url.hash = '';
      url.searchParams.delete('page');
      url.searchParams.delete('tab');
      if (/\/(shop|topup|package-shop)\/?$/i.test(url.pathname)) {
        url.pathname = url.pathname.replace(/\/(shop|topup|package-shop)\/?$/i, '') || '/';
      }
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Image graceful fallbacks
  const [backdropFailed, setBackdropFailed] = useState(false);
  const [crestFailed, setCrestFailed] = useState(false);
  const [navCrestFailed, setNavCrestFailed] = useState(false);
  const [failedHeroFlanks, setFailedHeroFlanks] = useState<Record<string, boolean>>({});
  const [failedThumbIds, setFailedThumbIds] = useState<Record<string, boolean>>({});

  // Modals
  const [registerModalOpen, setRegisterModalOpen] = useState(false);
  const [registerModalMode, setRegisterModalMode] = useState<'register' | 'login'>('register');
  const [topUpModalOpen, setTopUpModalOpen] = useState(false);
  const [leaderboardModalOpen, setLeaderboardModalOpen] = useState(false);
  const [rankingTab, setRankingTab] = useState<'players' | 'guilds'>('players');
  const [selectedGuildDetail, setSelectedGuildDetail] = useState<{
    guild: GuildRankingRecord;
    rank: number;
  } | null>(null);
  const [selectedNews, setSelectedNews] = useState<NewsRecord | null>(null);
  const [libraryModalOpen, setLibraryModalOpen] = useState(false);
  const [activeGuideId, setActiveGuideId] = useState<LibraryGuideId>('beginner');
  const [launcherModalOpen, setLauncherModalOpen] = useState(false);
  const [privacyModalOpen, setPrivacyModalOpen] = useState(false);
  const [redeemModalOpen, setRedeemModalOpen] = useState(false);
  const [accountSectionTab, setAccountSectionTab] = useState<'overview' | 'redeem'>('overview');

  // Inline registration / login / forgot password form state
  const [inlineTab, setInlineTab] = useState<'register' | 'login'>('register');
  const [inlineForgotMode, setInlineForgotMode] = useState(false);
  const [inlineResetEmail, setInlineResetEmail] = useState('');
  const [inlineResetBusy, setInlineResetBusy] = useState(false);
  const [inlineUsername, setInlineUsername] = useState('');
  const [inlineLoginIdentifier, setInlineLoginIdentifier] = useState('');
  const [inlineEmail, setInlineEmail] = useState('');
  const [inlinePassword, setInlinePassword] = useState('');
  const [inlineConfirmPassword, setInlineConfirmPassword] = useState('');
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [inlineSuccess, setInlineSuccess] = useState<string | null>(null);

  // Support issue reporting state
  const [supportCategory, setSupportCategory] = useState<'bug' | 'topup' | 'feature'>('bug');
  const [supportDescription, setSupportDescription] = useState('');
  const [supportBusy, setSupportBusy] = useState(false);
  const [supportError, setSupportError] = useState<string | null>(null);
  const [supportResult, setSupportResult] = useState<{
    reportId: string;
    emailed: boolean;
    senderEmail: string;
    targetEmail: string;
    mailtoUrl: string;
  } | null>(null);

  // Admin portal seeding state
  const [seedingPortal, setSeedingPortal] = useState(false);
  const [seedNotice, setSeedNotice] = useState<string | null>(null);
  const [wipeConfirmOpen, setWipeConfirmOpen] = useState(false);
  const [wipingAllCharacters, setWipingAllCharacters] = useState(false);
  const [wipeNotice, setWipeNotice] = useState<string | null>(null);

  const [apiOverview, setApiOverview] = useState<DashboardServerOverview>(
    () => createEmptyLeaderboardData().overview,
  );
  const [realtimeOnline, setRealtimeOnline] = useState<number | null>(null);
  const [realtimeServerStatus, setRealtimeServerStatus] = useState<'ONLINE' | 'OFFLINE' | null>(
    null,
  );

  useEffect(() => {
    let active = true;
    clearLegacyLeaderboardCaches();

    void fetchDashboardSummary({ force: false, viewKey: SHARED_DASHBOARD_VIEW_KEY }).then((res) => {
      if (!active) return;
      setApiOverview(res.data.overview);
      if (res.data.overview.onlinePlayers !== null) {
        setRealtimeOnline(res.data.overview.onlinePlayers);
      }
      if (res.data.overview.serverStatus !== null) {
        setRealtimeServerStatus(res.data.overview.serverStatus);
      }
    });

    const unsubDashboard = subscribeDashboardUpdates((res) => {
      if (!active) return;
      setApiOverview(res.data.overview);
      if (res.data.overview.onlinePlayers !== null) {
        setRealtimeOnline(res.data.overview.onlinePlayers);
      }
      if (res.data.overview.serverStatus !== null) {
        setRealtimeServerStatus(res.data.overview.serverStatus);
      }
    });

    let pollInFlight = false;
    const pollRealtimeOnline = () => {
      if (pollInFlight || (typeof document !== 'undefined' && document.visibilityState !== 'visible')) {
        return;
      }
      pollInFlight = true;
      void fetchServerStatus()
        .then((res) => {
          if (!active) return;
          setRealtimeOnline(res.onlinePlayers);
          setRealtimeServerStatus(res.serverStatus);
        })
        .finally(() => {
          pollInFlight = false;
        });
    };

    pollRealtimeOnline();
    const pollId = window.setInterval(pollRealtimeOnline, SERVER_STATUS_POLL_MS);
    const onVisChange = () => {
      if (document.visibilityState === 'visible') {
        pollRealtimeOnline();
      }
    };
    document.addEventListener('visibilitychange', onVisChange);

    return () => {
      active = false;
      unsubDashboard();
      window.clearInterval(pollId);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, []);

  const filteredNews = useMemo(
    () =>
      newsCategoryFilter === 'all'
        ? portalOverview.news
        : portalOverview.news.filter((n) => n.category === newsCategoryFilter),
    [newsCategoryFilter, portalOverview.news],
  );
  const guidesGrid = useMemo(
    () => portalOverview.libraryGuides.slice(0, 4),
    [portalOverview.libraryGuides],
  );

  const isAdmin = isAdminEmail(user?.email);
  const isGmUser = isSuperGmEmail(user?.email);
  const resolvedHomeOnline = realtimeOnline ?? apiOverview.onlinePlayers ?? null;
  const resolvedHomeAccounts = apiOverview.totalAccounts ?? null;
  const resolvedHomeStatus = serverStatusGate ?? realtimeServerStatus ?? apiOverview.serverStatus ?? null;
  const isOnline = resolvedHomeStatus === 'ONLINE';
  const isMaintenance = resolvedHomeStatus === 'OFFLINE';

  const handleGuardedStartGame = () => {
    if (isMaintenance) {
      onOpenMaintenanceModal?.();
      return;
    }
    onStartGame();
  };

  const scrollToSection = (sectionId: WebsiteNavSection) => {
    setMobileMenuOpen(false);
    if (sectionId === 'shop' && !PACKAGE_SHOP_ENABLED) {
      setLoginPromptNotice(null);
      setActiveNav('shop');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (!user && sectionId !== 'hero' && sectionId !== 'register' && sectionId !== 'library' && sectionId !== 'support') {
      setLoginPromptNotice('กรุณาเข้าสู่ระบบก่อนเข้าชมเนื้อหาในส่วนนี้');
      setActiveNav('register');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setLoginPromptNotice(null);
    setActiveNav(sectionId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenLibraryTab = (tabId: WikiTabId) => {
    setLibraryDefaultTab(tabId);
    setMobileMenuOpen(false);
    setLoginPromptNotice(null);
    setActiveNav('library');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenRedeemGate = () => {
    setMobileMenuOpen(false);
    if (!user) {
      setLoginPromptNotice('กรุณาเข้าสู่ระบบก่อนใช้งานกรอกไอเทมโค้ด');
      setActiveNav('register');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setRedeemModalOpen(true);
  };

  const handleOpenRegisterModal = (mode: 'register' | 'login' = 'register') => {
    setRegisterModalMode(mode);
    setRegisterModalOpen(true);
    setMobileMenuOpen(false);
  };

  const handleInlineSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setInlineError(null);
    setInlineSuccess(null);

    if (inlineTab === 'login' && inlineForgotMode) {
      if (!onResetPassword || inlineResetBusy) return;
      const targetEmail = (inlineResetEmail || inlineLoginIdentifier).trim();
      if (!targetEmail || !targetEmail.includes('@')) {
        setInlineError('กรุณากรอกอีเมลที่ลงทะเบียนไว้');
        return;
      }
      setInlineResetBusy(true);
      try {
        const res = await onResetPassword(targetEmail);
        if (res.ok) {
          setInlineSuccess(res.message);
        } else {
          setInlineError(res.message);
        }
      } finally {
        setInlineResetBusy(false);
      }
      return;
    }

    if (authBusy) return;

    if (inlineTab === 'register') {
      const cleanName = inlineUsername.trim();
      if (cleanName) {
        if (cleanName.length < 2) {
          setInlineError('ชื่อบัญชีต้องมีความยาวอย่างน้อย 2 ตัวอักษร');
          return;
        }
        const check = validateCharacterName(cleanName, {
          minLength: 2,
          maxLength: 32,
          allowGm: isSuperGmEmail(inlineEmail),
        });
        if (!check.ok) {
          setInlineError(check.reason);
          return;
        }
      }
      if (!inlineEmail.trim() || !inlineEmail.includes('@')) {
        setInlineError('กรุณากรอกอีเมลที่ถูกต้อง');
        return;
      }
      if (inlinePassword.length < 6) {
        setInlineError('รหัสผ่านต้องมีความยาวอย่างน้อย 6 ตัวอักษร');
        return;
      }
      if (inlinePassword !== inlineConfirmPassword) {
        setInlineError('รหัสผ่านและยืนยันรหัสผ่านไม่ตรงกัน');
        return;
      }
      const ok = await onRegisterEmail(inlineEmail.trim(), inlinePassword, cleanName);
      if (ok) {
        setInlineSuccess('สมัครไอดีสำเร็จแล้ว สามารถใช้อีเมลและรหัสผ่านเข้าสู่เกมได้ทันที');
      }
    } else {
      const cleanId = inlineLoginIdentifier.trim();
      if (!cleanId || !cleanId.includes('@')) {
        setInlineError('กรุณากรอกอีเมลที่ถูกต้อง');
        return;
      }
      if (!inlinePassword) {
        setInlineError('กรุณากรอกรหัสผ่าน');
        return;
      }
      await onSignInEmail(cleanId, inlinePassword);
    }
  };

  const handleSubmitSupportReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (supportBusy) return;
    setSupportError(null);
    setSupportResult(null);

    if (!user) {
      setSupportError(
        pickText(
          lang,
          'กรุณาเข้าสู่ระบบสมาชิกก่อนส่งเรื่องแจ้งปัญหา เพื่อใช้อีเมลที่ลงทะเบียนเป็นผู้ส่ง',
          'Please sign in first so your registered email can be used as the sender.',
        ),
      );
      return;
    }

    const cleanDesc = supportDescription.trim();
    if (cleanDesc.length < 5) {
      setSupportError(
        pickText(
          lang,
          'กรุณากรอกคำอธิบายปัญหาอย่างน้อย 5 ตัวอักษร',
          'Please enter a description of at least 5 characters.',
        ),
      );
      return;
    }

    setSupportBusy(true);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch(buildGameServerUrl('/api/support-report'), {
        method: 'POST',
        mode: 'cors',
        credentials: 'omit',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          category: supportCategory,
          description: cleanDesc,
          characterName: playerSave?.displayName || user.displayName || '',
        }),
      });
      const payload = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        reportId?: string;
        emailed?: boolean;
        senderEmail?: string;
        targetEmail?: string;
        mailtoUrl?: string;
      } | null;

      if (!res.ok || !payload?.ok) {
        setSupportError(
          payload?.error ||
            pickText(
              lang,
              'ไม่สามารถส่งเรื่องแจ้งปัญหาได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง',
              'Unable to submit report right now. Please try again.',
            ),
        );
        return;
      }

      setSupportResult({
        reportId: payload.reportId || 'AKR-SENT',
        emailed: Boolean(payload.emailed),
        senderEmail: payload.senderEmail || user.email || '',
        targetEmail: payload.targetEmail || 'tkhipow@gmail.com',
        mailtoUrl: payload.mailtoUrl || '',
      });
      setSupportDescription('');
    } catch {
      setSupportError(
        pickText(
          lang,
          'เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์ กรุณาลองใหม่อีกครั้ง',
          'Network error while submitting report. Please try again.',
        ),
      );
    } finally {
      setSupportBusy(false);
    }
  };

  const handleAdminSeed = async () => {
    if (seedingPortal) return;
    setSeedingPortal(true);
    setSeedNotice(null);
    try {
      const msg = await onSeedPortalAsAdmin();
      setSeedNotice(msg);
    } catch (err) {
      setSeedNotice(err instanceof Error ? err.message : 'ไม่สามารถซิงค์ข้อมูลขึ้นฐานข้อมูลได้');
    } finally {
      setSeedingPortal(false);
    }
  };

  const handleAdminWipeAll = async () => {
    if (!onWipeAllCharactersAsAdmin || wipingAllCharacters) return;
    setWipingAllCharacters(true);
    setWipeNotice(null);
    try {
      const msg = await onWipeAllCharactersAsAdmin();
      setWipeNotice(msg);
      setWipeConfirmOpen(false);
    } catch (err) {
      setWipeNotice(err instanceof Error ? err.message : 'ไม่สามารถล้างข้อมูลตัวละครเก่าได้');
    } finally {
      setWipingAllCharacters(false);
    }
  };

  return (
    <div className="relative flex min-h-screen w-full flex-col bg-[#071321] text-[#f0f6fc] selection:bg-[#2563eb] selection:text-white">
      {/* ------------------------------------------------------------------ */}
      {/* 1. Top Navigation Bar (Frost & Light Ornate Translucent Navy)      */}
      {/* ------------------------------------------------------------------ */}
      <header className="sticky top-0 z-50 border-b border-[#d4af5f]/40 bg-[#091729]/94 shadow-[0_12px_36px_rgba(0,0,0,0.65)] md:bg-[#091729]/86 md:backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-2 px-3 sm:h-[74px] sm:px-5 lg:px-7">
          {/* Left: Frost & Light Brand Logo */}
          <a
            href="#portal-hero"
            onClick={(e) => {
              e.preventDefault();
              scrollToSection('hero');
            }}
            className="group flex shrink-0 items-center gap-2 whitespace-nowrap"
          >
            {!navCrestFailed ? (
              <img
                src={WEBSITE_THEME.brandCrestUrl}
                alt="AetherKnight Crest"
                referrerPolicy="no-referrer"
                onError={() => setNavCrestFailed(true)}
                className="h-9 w-auto object-contain drop-shadow-[0_2px_12px_rgba(242,211,138,0.45)]"
              />
            ) : (
              <div className="flex h-9 w-9 items-center justify-center rounded border border-[#d4af5f]/65 bg-gradient-to-b from-[#1a3454] to-[#0a192b]">
                <Swords className="h-4 w-4 text-[#f2d38a]" aria-hidden="true" />
              </div>
            )}
            <div className="flex flex-col leading-none">
              <span className="font-display bg-gradient-to-b from-[#fff7dc] via-[#e8c673] to-[#b0832f] bg-clip-text text-base font-extrabold tracking-wider text-transparent sm:text-lg">
                {WEBSITE_THEME.brandName}
              </span>
              <span className="mt-0.5 hidden text-[9.5px] font-semibold tracking-[0.22em] text-[#9ec5e6] sm:block">
                FROST &amp; LIGHT
              </span>
            </div>
          </a>

          {/* Center: Full Desktop Navigation Bar with Diamond Dividers */}
          <nav
            aria-label="เมนูหลักเว็บไซต์ AetherKnight"
            className="hidden items-center xl:flex"
          >
            {NAV_ITEMS.map((item, idx) => {
              const active = activeNav === item.id;
              const locked =
                !user &&
                item.id !== 'hero' &&
                item.id !== 'register' &&
                item.id !== 'library' &&
                item.id !== 'support';
              return (
                <React.Fragment key={item.id}>
                  <button
                    type="button"
                    onClick={() => scrollToSection(item.id)}
                    className={`relative flex shrink-0 flex-col items-center justify-center whitespace-nowrap px-3.5 py-2 transition ${
                      active
                        ? 'text-white'
                        : locked
                          ? 'text-[#8fb1d4]/70 hover:text-[#dbeafe]'
                          : 'text-[#dbeafe]/85 hover:text-white'
                    }`}
                  >
                    <span className="font-display inline-flex items-center gap-1 text-[12px] font-bold tracking-wider">
                      {locked && <Lock className="h-3 w-3 text-[#7dd3fc]/65" aria-hidden="true" />}
                      <span>{item.en}</span>
                    </span>
                    <span
                      className={`mt-0.5 text-[10.5px] font-semibold ${
                        active ? 'text-[#f2d38a]' : locked ? 'text-[#7fa3c7]/75' : 'text-[#9ec5e6]'
                      }`}
                    >
                      {item.th}
                    </span>
                    <span
                      className={`pointer-events-none absolute inset-x-2 -bottom-0.5 h-[2px] rounded-full transition-all duration-200 ${
                        active
                          ? 'bg-gradient-to-r from-[#d4af5f]/20 via-[#f8e29b] to-[#d4af5f]/20 opacity-100 shadow-[0_0_12px_rgba(242,211,138,0.9)]'
                          : 'opacity-0'
                      }`}
                    />
                  </button>
                  {idx < NAV_ITEMS.length - 1 && (
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 shrink-0 rotate-45 border border-[#7dd3fc]/45 bg-[#d4af5f]/35"
                    />
                  )}
                </React.Fragment>
              );
            })}
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 shrink-0 rotate-45 border border-[#7dd3fc]/45 bg-[#d4af5f]/35"
            />
            <button
              type="button"
              onClick={handleOpenRedeemGate}
              className={`relative flex shrink-0 flex-col items-center justify-center whitespace-nowrap px-3.5 py-2 transition ${
                user ? 'text-[#f7dc92] hover:text-[#fff6d6]' : 'text-[#f2d38a]/65 hover:text-[#f7dc92]'
              }`}
            >
              <span className="font-display inline-flex items-center gap-1 text-[12px] font-bold tracking-wider">
                {user ? (
                  <Gift className="h-3.5 w-3.5 text-[#f2d38a]" aria-hidden="true" />
                ) : (
                  <Lock className="h-3 w-3 text-[#f2d38a]/70" aria-hidden="true" />
                )}
                <span>CODE</span>
              </span>
              <span className="mt-0.5 text-[10.5px] font-semibold text-[#f2d38a]">
                กรอกโค้ด
              </span>
            </button>
          </nav>

          {/* Compact Tablet/Laptop Navigation (md to xl) */}
          <nav
            aria-label="เมนูหลักแบบย่อ"
            className="hidden items-center gap-1 lg:flex xl:hidden"
          >
            {NAV_ITEMS.map((item) => {
              const active = activeNav === item.id;
              const locked =
                !user &&
                item.id !== 'hero' &&
                item.id !== 'register' &&
                item.id !== 'library' &&
                item.id !== 'support';
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => scrollToSection(item.id)}
                  className={`relative inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-2.5 py-2 text-xs font-bold transition ${
                    active
                      ? 'bg-[#163050] text-[#f8e3a6] ring-1 ring-[#d4af5f]/50'
                      : locked
                        ? 'text-[#8fb1d4]/75 hover:bg-[#122640] hover:text-white'
                        : 'text-[#d7e8f8] hover:bg-[#122640] hover:text-white'
                  }`}
                >
                  {locked && <Lock className="h-3 w-3 text-[#7dd3fc]/65" aria-hidden="true" />}
                  <span>{lang === 'en' ? item.en : item.th}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={handleOpenRedeemGate}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-2.5 py-2 text-xs font-bold text-[#f2d38a] transition hover:bg-[#122640] hover:text-white"
            >
              {user ? (
                <Gift className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Lock className="h-3 w-3 text-[#f2d38a]/75" aria-hidden="true" />
              )}
              <span>{pickText(lang, 'กรอกโค้ด', 'Redeem')}</span>
            </button>
          </nav>

          {/* Right: Compact Language Toggle + Primary Action */}
          <div className="flex shrink-0 items-center gap-2">
            <div
              className="inline-flex shrink-0 overflow-hidden rounded border border-[#7dd3fc]/35 bg-[#0c1d33]/90 text-[11px] font-extrabold"
              role="group"
              aria-label="Language"
            >
              <button
                type="button"
                onClick={() => setActiveLanguage('th')}
                className={`px-2 py-1.5 transition ${
                  lang === 'th' ? 'bg-[#1d4ed8]/60 text-white' : 'text-[#9ec3e6] hover:text-white'
                }`}
              >
                TH
              </button>
              <button
                type="button"
                onClick={() => setActiveLanguage('en')}
                className={`px-2 py-1.5 transition ${
                  lang === 'en' ? 'bg-[#1d4ed8]/60 text-white' : 'text-[#9ec3e6] hover:text-white'
                }`}
              >
                EN
              </button>
            </div>
            {PACKAGE_SHOP_ENABLED && (
              <button
                type="button"
                onClick={() => scrollToSection('shop')}
                className="hidden min-h-[38px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded border border-[#7dd3fc]/55 bg-gradient-to-b from-[#173a5e] to-[#0b1f36] px-3.5 py-1.5 text-xs font-bold text-[#e0f2fe] shadow-[0_4px_14px_rgba(0,0,0,0.45)] transition hover:border-[#f2d38a]/80 hover:text-white sm:inline-flex"
              >
                <Crown className="h-3.5 w-3.5 text-[#f2d38a]" aria-hidden="true" />
                <span>{pickText(lang, 'ร้านค้าแพ็ค', 'Shop')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleGuardedStartGame}
              aria-disabled={isMaintenance}
              className={
                isMaintenance
                  ? 'inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded border border-[#d4af5f]/45 bg-[#122238] px-4 py-1.5 text-xs font-extrabold text-[#f2d38a] transition hover:border-[#f2d38a] sm:min-w-[114px] sm:px-5 sm:text-sm'
                  : 'frost-gold-btn inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap px-4 py-1.5 text-xs font-extrabold text-[#1c1304] sm:min-w-[114px] sm:px-5 sm:text-sm'
              }
            >
              {isMaintenance ? (
                <>
                  <Lock className="h-3.5 w-3.5 text-[#f2d38a]" aria-hidden="true" />
                  <span>{pickText(lang, 'ปิดปรับปรุง', 'Maintenance')}</span>
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  <span>{pickText(lang, 'เริ่มเกม', 'Play Now')}</span>
                </>
              )}
            </button>

            <button
              type="button"
              aria-label={mobileMenuOpen ? 'ปิดเมนูนำทาง' : 'เปิดเมนูนำทาง'}
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded border border-[#d4af5f]/45 bg-[#0f2238] text-[#f2d38a] transition hover:border-[#f2d38a] lg:hidden"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer — All Buttons Clearly Listed with Large Touch Targets */}
        {mobileMenuOpen && (
          <div className="border-t border-[#d4af5f]/30 bg-[#081526]/98 px-4 py-3 shadow-[0_20px_50px_rgba(0,0,0,0.8)] md:backdrop-blur-xl lg:hidden">
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {NAV_ITEMS.map((item) => {
                const active = activeNav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => scrollToSection(item.id)}
                    className={`flex min-h-[46px] items-center justify-between rounded border px-3.5 py-2 text-left transition ${
                      active
                        ? 'border-[#f2d38a]/70 bg-[#142c49] text-[#fff1c2]'
                        : 'border-[#7dd3fc]/20 bg-[#0d1f35]/80 text-[#dcebfa] hover:border-[#d4af5f]/50 hover:text-white'
                    }`}
                  >
                    <span className="flex flex-col leading-tight">
                      <span className="font-display text-[11px] font-bold tracking-wider text-[#7dd3fc]">
                        {item.en}
                      </span>
                      <span className="text-sm font-bold">{item.th}</span>
                    </span>
                    <ChevronRight className="h-4 w-4 text-[#d4af5f]/85" />
                  </button>
                );
              })}
              <button
                type="button"
                onClick={handleOpenRedeemGate}
                className="flex min-h-[46px] items-center justify-between rounded border border-[#d4af5f]/45 bg-[#231e12]/80 px-3.5 py-2 text-left text-[#f6d98f] transition hover:border-[#f2d38a]"
              >
                <span className="flex items-center gap-2.5">
                  {user ? (
                    <Gift className="h-4 w-4 text-[#f2d38a]" aria-hidden="true" />
                  ) : (
                    <Lock className="h-4 w-4 text-[#f2d38a]" aria-hidden="true" />
                  )}
                  <span className="text-sm font-bold">กรอกไอเทมโค้ด</span>
                </span>
                <ChevronRight className="h-4 w-4 text-[#f2d38a]/80" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  handleGuardedStartGame();
                }}
                aria-disabled={isMaintenance}
                className={
                  isMaintenance
                    ? 'flex min-h-[46px] items-center justify-center gap-2 rounded border border-[#d4af5f]/45 bg-[#122238] px-4 py-2 text-sm font-extrabold text-[#f2d38a] sm:col-span-2'
                    : 'frost-gold-btn flex min-h-[46px] items-center justify-center gap-2 px-4 py-2 text-sm font-extrabold text-[#1c1304] sm:col-span-2'
                }
              >
                {isMaintenance ? (
                  <>
                    <Lock className="h-4 w-4 text-[#f2d38a]" aria-hidden="true" />
                    <span>ปิดปรับปรุงเซิร์ฟเวอร์</span>
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                    <span>เริ่มเกมทันที</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </header>

      <div className="flex-1">
      {/* ------------------------------------------------------------------ */}
      {/* 2. Hero Section (Shown on Home Page Only)                          */}
      {/* ------------------------------------------------------------------ */}
      {activeNav === 'hero' && (
      <section
        id="portal-hero"
        className="scroll-mt-20 relative overflow-hidden border-b border-[#d4af5f]/30 pb-24 pt-14 sm:pb-28 sm:pt-18 lg:pb-32 lg:pt-22"
        style={{ backgroundImage: WEBSITE_THEME.fallbackBackdropGradient }}
      >
        {/* Atmospheric Glacial Navy vs Warm Golden Light Backdrop */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden bg-[#081626]">
          {!backdropFailed && (
            <img
              src={WEBSITE_THEME.themeBackdropUrl}
              alt="ฉากหลังสมรภูมิ AetherKnight"
              referrerPolicy="no-referrer"
              onError={() => setBackdropFailed(true)}
              className="h-full w-full object-cover object-center opacity-28 brightness-[0.82] saturate-[0.75] hue-rotate-[185deg]"
            />
          )}
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_22%_36%,rgba(234,191,92,0.28)_0%,transparent_52%),radial-gradient(circle_at_78%_34%,rgba(56,189,248,0.34)_0%,transparent_54%)]" />
          <div className="absolute inset-0 bg-gradient-to-b from-[#09182b]/65 via-transparent to-[#071321]" />
          {/* Gentle CSS Falling Frost / Snow */}
          {SNOW_PARTICLES.map((p, i) => (
            <span
              key={i}
              aria-hidden="true"
              className="frost-snow-particle"
              style={{
                left: p.left,
                width: `${p.size}px`,
                height: `${p.size}px`,
                opacity: p.opacity,
                animationDuration: p.dur,
                animationDelay: p.delay,
              }}
            />
          ))}
        </div>

        {/* 4-Character Ensemble Spread Matching Reference Mockup */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 top-2 mx-auto hidden max-w-[1440px] grid-cols-4 items-end px-2 md:grid lg:px-6">
          {[
            { key: 'knight', src: WEBSITE_THEME.heroFlankArtworks.knight, alt: 'Royal Knight', align: 'object-top' },
            { key: 'assassin', src: WEBSITE_THEME.heroFlankArtworks.assassin, alt: 'Shadow Assassin', align: 'object-top' },
            { key: 'mage', src: WEBSITE_THEME.heroFlankArtworks.mage, alt: 'Arcane Mage', align: 'object-top' },
            { key: 'elf', src: WEBSITE_THEME.heroFlankArtworks.elf, alt: 'Elf Archer', align: 'object-top' },
          ].map((hero, idx) => (
            <div
              key={hero.key}
              className={`relative h-[94%] overflow-hidden ${
                idx === 1 || idx === 2 ? 'opacity-70 lg:opacity-80' : 'opacity-85 lg:opacity-95'
              }`}
              style={{
                maskImage: 'linear-gradient(to bottom, rgba(0,0,0,0.95) 55%, transparent 99%)',
                WebkitMaskImage: 'linear-gradient(to bottom, rgba(0,0,0,0.95) 55%, transparent 99%)',
              }}
            >
              {!failedHeroFlanks[hero.key] && (
                <img
                  src={hero.src}
                  alt={hero.alt}
                  referrerPolicy="no-referrer"
                  onError={() =>
                    setFailedHeroFlanks((prev) => ({ ...prev, [hero.key]: true }))
                  }
                  className={`h-full w-full object-cover ${hero.align} mix-blend-lighten contrast-[1.06]`}
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-[#071321] via-transparent to-[#09182b]/45" />
            </div>
          ))}
        </div>

        {/* Central Glacial Radial Scrim Ensuring Crisp Title Readability */}
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_54%,rgba(7,19,33,0.88)_0%,rgba(7,19,33,0.48)_45%,transparent_74%)]" />

        {/* Centered Hero Branding & Bevelled Gold CTA */}
        <div className="relative z-10 mx-auto flex max-w-4xl flex-col items-center px-4 text-center sm:px-6">
          {!crestFailed ? (
            <img
              src={WEBSITE_THEME.brandCrestUrl}
              alt={WEBSITE_THEME.brandName}
              referrerPolicy="no-referrer"
              onError={() => setCrestFailed(true)}
              className="h-28 w-auto max-w-[380px] object-contain drop-shadow-[0_14px_34px_rgba(0,0,0,0.9)] sm:h-36 sm:max-w-[480px]"
            />
          ) : (
            <h1
              className="font-display bg-gradient-to-b from-[#fff7dc] via-[#e8c673] to-[#b0832f] bg-clip-text font-black tracking-wide text-transparent drop-shadow-[0_10px_28px_rgba(0,0,0,0.9)]"
              style={{ fontSize: 'clamp(2.75rem, 6.5vw, 5rem)', lineHeight: 1.05 }}
            >
              {WEBSITE_THEME.brandName}
            </h1>
          )}

          {!crestFailed && (
            <h1 className="sr-only">{WEBSITE_THEME.brandName}</h1>
          )}

          {/* Ornate Chamfered Gold CTA Buttons */}
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3.5 sm:mt-6">
            <button
              type="button"
              onClick={() =>
                user ? scrollToSection('register') : handleOpenRegisterModal('register')
              }
              className="frost-gold-btn relative inline-flex min-h-[50px] min-w-[200px] items-center justify-center gap-2 whitespace-nowrap px-9 py-3 text-base font-extrabold tracking-wide text-[#1c1304] sm:text-lg"
            >
              <span>{user ? 'ข้อมูลบัญชีสมาชิก' : 'สมัครไอดี'}</span>
            </button>

            {PACKAGE_SHOP_ENABLED && (
              <button
                type="button"
                onClick={() => scrollToSection('shop')}
                className="inline-flex min-h-[50px] items-center gap-2 whitespace-nowrap rounded-[4px] border border-[#7dd3fc]/55 bg-[#0c2138]/92 px-5 py-3 text-sm font-bold text-[#e0f2fe] shadow-[0_6px_22px_rgba(0,0,0,0.5)] transition hover:border-[#f2d38a]/80 hover:text-white md:backdrop-blur-md"
              >
                <Crown className="h-4 w-4 text-[#f2d38a]" aria-hidden="true" />
                <span>ร้านค้าแพ็คเกจ</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setLauncherModalOpen(true)}
              className="inline-flex min-h-[50px] items-center gap-2 whitespace-nowrap rounded-[4px] border border-[#d4af5f]/50 bg-[#0b1c30]/92 px-5 py-3 text-sm font-bold text-[#f2d38a] transition hover:border-[#f2d38a] hover:text-white md:backdrop-blur-md"
            >
              <Download className="h-4 w-4 text-[#f2d38a]" aria-hidden="true" />
              <span>ดาวน์โหลดแพทช์</span>
            </button>
          </div>
        </div>
      </section>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* 2.8 Auto-Playing Showcase Video (Above Server Status on Home)      */}
      {/* ------------------------------------------------------------------ */}
      {activeNav === 'hero' && (
        <section
          aria-label={pickText(lang, 'วิดีโอแนะนำเกม AetherKnight', 'AetherKnight Showcase Video')}
          className="relative z-20 mx-auto -mt-12 mb-5 max-w-4xl px-4 sm:px-6"
        >
          <div className="frost-ornate-card w-full overflow-hidden p-1.5 sm:p-2 md:backdrop-blur-xl">
            <div className="relative aspect-video w-full overflow-hidden rounded-[4px] bg-black select-none">
              <iframe
                src="https://www.youtube-nocookie.com/embed/V0j_znTJrRo?autoplay=1&mute=1&loop=1&playlist=V0j_znTJrRo&controls=0&disablekb=1&fs=0&iv_load_policy=3&rel=0&playsinline=1&modestbranding=1&showinfo=0"
                title="AetherKnight Showcase"
                tabIndex={-1}
                allow="autoplay; encrypted-media; picture-in-picture"
                referrerPolicy="strict-origin-when-cross-origin"
                className="pointer-events-none block h-full w-full scale-[1.15] border-0"
              />
              <div
                aria-hidden="true"
                onContextMenu={(e) => e.preventDefault()}
                className="absolute inset-0 z-10 cursor-default select-none bg-transparent"
              />
            </div>
          </div>
        </section>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* 3. Server Status Bar & 6-Row Library Webboard (Home Page)          */}
      {/* ------------------------------------------------------------------ */}
      {activeNav === 'hero' && (
      <section
        aria-label="สถานะเซิร์ฟเวอร์แบบเรียลไทม์"
        className="relative z-20 mx-auto mt-0 mb-10 max-w-4xl px-4 sm:px-6"
      >
        <div className="frost-ornate-card relative overflow-hidden md:backdrop-blur-xl">
          <div className="grid grid-cols-1 divide-y divide-[#d4af5f]/25 md:grid-cols-3 md:divide-x md:divide-y-0">
            {/* Box 1: Single-Source Realtime Online Players */}
            <div className="flex items-center justify-center gap-3.5 px-5 py-3.5 sm:py-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#d4af5f]/60 bg-gradient-to-b from-[#173354] to-[#0a192b] text-[#f2d38a]">
                <UserIcon className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#d4ccb8]">ผู้เล่นกำลังออนไลน์:</p>
                <p className="font-display text-2xl font-extrabold leading-tight text-white tabular-nums">
                  {resolvedHomeOnline !== null ? resolvedHomeOnline.toLocaleString('th-TH') : '-'}
                </p>
              </div>
            </div>

            {/* Box 2: Single-Source Total Accounts */}
            <div className="flex items-center justify-center gap-3.5 px-5 py-3.5 sm:py-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#c59b4d]/55 bg-gradient-to-b from-[#2e2414] to-[#17120c] text-[#e2bd70]">
                <Shield className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#d4ccb8]">บัญชีที่ลงทะเบียนทั้งหมด:</p>
                <p className="font-display text-2xl font-extrabold leading-tight text-white tabular-nums">
                  {resolvedHomeAccounts !== null ? resolvedHomeAccounts.toLocaleString('th-TH') : '-'}
                </p>
              </div>
            </div>

            {/* Box 3: Single-Source Server Status */}
            <div className="flex items-center justify-center gap-3.5 px-5 py-3.5 sm:py-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#c59b4d]/55 bg-gradient-to-b from-[#2e2414] to-[#17120c] text-[#e2bd70]">
                <Server className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#d4ccb8]">สถานะเซิฟเวอร์:</p>
                <div className="flex items-center gap-2">
                  <p
                    className={`font-display text-xl font-extrabold tracking-wide ${
                      resolvedHomeStatus
                        ? isOnline
                          ? 'text-emerald-400'
                          : 'text-amber-300'
                        : 'text-[#d4ccb8]'
                    }`}
                  >
                    {resolvedHomeStatus || '-'}
                  </p>
                  {resolvedHomeStatus && (
                    <span
                      className={`h-3 w-3 shrink-0 rounded-full ${
                        isOnline
                          ? 'animate-pulse bg-emerald-400 shadow-[0_0_12px_#34d399]'
                          : 'bg-amber-400'
                      }`}
                    />
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Inline Server Maintenance Notice Banner */}
        {isMaintenance && (
          <div
            role="alert"
            className="mt-4 flex flex-col items-center justify-between gap-3 rounded-[4px] border border-amber-400/55 bg-gradient-to-r from-[#2c1908]/95 via-[#221409]/95 to-[#2c1908]/95 px-5 py-4 text-center shadow-[0_12px_32px_rgba(0,0,0,0.5)] sm:flex-row sm:text-left"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-amber-400/55 bg-amber-500/15 text-amber-300">
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                  ประกาศสถานะเซิร์ฟเวอร์
                </p>
                <p className="text-sm font-bold text-[#fff4d6]">
                  {MAINTENANCE_NOTICE_MESSAGE}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* 6-Row Forum / Webboard Style Library Index Below Server Status */}
        <div
          aria-label={pickText(lang, 'ตารางกระดานคู่มือห้องสมุด', 'Library Guide Webboard')}
          className="frost-ornate-card mt-5 overflow-hidden"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#c59b4d]/30 bg-gradient-to-r from-[#132640] via-[#0e1c30] to-[#132640] px-4 py-3 sm:px-5">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-[#f2d38a]" aria-hidden="true" />
              <h2 className="text-sm font-extrabold text-[#fff4d4] sm:text-[15px]">
                {pickText(lang, 'กระดานคู่มือห้องสมุด (คลิกหัวข้อเพื่ออ่านเพิ่มในห้องสมุด)', 'Library Guide Board (Click Any Row to Read Full Guide)')}
              </h2>
            </div>
            <span className="text-[11px] font-bold text-[#9ec5e6]">
              {pickText(lang, 'ทั้งหมด 6 หมวดหมู่หลัก', '6 Core Categories')}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 bg-[#0a1322] text-[11px] font-bold text-[#d4b064]">
                  <th className="w-12 px-3.5 py-2.5 text-center">#</th>
                  <th className="px-3.5 py-2.5">{pickText(lang, 'หัวข้อคู่มือในห้องสมุด', 'Library Topic')}</th>
                  <th className="px-3.5 py-2.5">{pickText(lang, 'รายละเอียดสำคัญ', 'Key Details')}</th>
                  <th className="w-28 px-3.5 py-2.5 text-right">{pickText(lang, 'เข้าดู', 'Action')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {HOME_LIBRARY_WEBBOARD_ROWS.map((row) => (
                  <tr
                    key={row.tabId}
                    onClick={() => handleOpenLibraryTab(row.tabId)}
                    className="group cursor-pointer bg-[#0e1829]/80 transition hover:bg-[#172844]"
                  >
                    <td className="px-3.5 py-3 text-center font-display text-xs font-extrabold tabular-nums text-[#d9b468]">
                      {row.no}
                    </td>
                    <td className="px-3.5 py-3 align-middle">
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded border border-[#c59b4d]/35 bg-[#0a1220]">
                          {row.icon}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#7dd3fc]">
                              [{lang === 'en' ? row.categoryEn : row.categoryTh}]
                            </span>
                            <span className="rounded border border-[#d4af5f]/35 bg-[#1b1912] px-1.5 py-0.5 text-[10px] font-bold text-[#f2d38a]">
                              {lang === 'en' ? row.badgeEn : row.badgeTh}
                            </span>
                          </div>
                          <div className="mt-0.5 font-extrabold text-[#f7eed7] group-hover:text-white">
                            {lang === 'en' ? row.titleEn : row.titleTh}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-3.5 py-3 align-middle text-[11px] leading-relaxed text-[#b7c8de]">
                      {lang === 'en' ? row.summaryEn : row.summaryTh}
                    </td>
                    <td className="px-3.5 py-3 text-right align-middle">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenLibraryTab(row.tabId);
                        }}
                        className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-[#d4af5f]/50 bg-[#14233b] px-2.5 py-1.5 text-[11px] font-extrabold text-[#f5da93] transition group-hover:border-[#f2d38a] group-hover:bg-[#1e3354] group-hover:text-white"
                      >
                        <span>{pickText(lang, 'อ่านเพิ่ม', 'Read More')}</span>
                        <ChevronRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Logged-out prompt on Home page: ask user to sign in before unlocking other pages */}
        {!user && !authLoading && (
          <div className="frost-ornate-card mx-auto mt-6 flex max-w-2xl flex-col items-center gap-3 px-6 py-5 text-center sm:flex-row sm:justify-between sm:text-left">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#d4af5f]/55 bg-[#0f233b] text-[#f2d38a]">
                <Lock className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-extrabold text-[#f7ecd0]">
                  กรุณาเข้าสู่ระบบเพื่อดูหน้าอื่นๆ ของเว็บไซต์
                </p>
                <p className="text-xs text-[#9ec5e6]">
                  แดชบอร์ด, อันดับผู้เล่น/กิลด์ และข่าวสารอัปเดตจะเปิดให้หลังล็อกอิน
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => scrollToSection('register')}
              className="frost-gold-btn inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 whitespace-nowrap px-5 py-2 text-xs font-extrabold text-[#1c1304]"
            >
              <LogIn className="h-4 w-4" aria-hidden="true" />
              <span>เข้าสู่ระบบ / สมัคร</span>
            </button>
          </div>
        )}
      </section>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* 3.5 Top-Up / Package Shop Route (Temporarily Under Maintenance)    */}
      {/* ------------------------------------------------------------------ */}
      {activeNav === 'shop' && !PACKAGE_SHOP_ENABLED && (
        <section
          aria-label="ปิดปรับปรุงระบบเติมเงินชั่วคราว"
          className="mx-auto flex min-h-[60vh] max-w-2xl items-center justify-center px-4 py-16 sm:px-6"
        >
          <div className="frost-ornate-card relative w-full p-8 text-center sm:p-10">
            <span className="pointer-events-none absolute left-2 top-2 h-4 w-4 border-l-2 border-t-2 border-[#f2d38a]/85" />
            <span className="pointer-events-none absolute right-2 top-2 h-4 w-4 border-r-2 border-t-2 border-[#f2d38a]/85" />
            <span className="pointer-events-none absolute bottom-2 left-2 h-4 w-4 border-b-2 border-l-2 border-[#f2d38a]/85" />
            <span className="pointer-events-none absolute bottom-2 right-2 h-4 w-4 border-b-2 border-r-2 border-[#f2d38a]/85" />

            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-[#f2d38a]/55 bg-[#102640] text-[#f2d38a]">
              <AlertTriangle className="h-7 w-7" aria-hidden="true" />
            </div>
            <h1 className="text-xl font-extrabold text-[#f7eed7] sm:text-2xl">
              ปิดปรับปรุงระบบเติมเงินชั่วคราว
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-[#a8c4e0]">
              ขออภัยในความไม่สะดวก ระบบร้านค้าแพ็คเกจและเติมเงินปิดให้บริการชั่วคราวเพื่อปรับปรุงระบบ
              คุณยังสามารถเข้าเล่นเกมและใช้งานแดชบอร์ดอันดับได้ตามปกติ
            </p>
            <div className="mt-6 flex justify-center">
              <button
                type="button"
                onClick={handleReturnHome}
                className="frost-gold-btn inline-flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap px-7 py-2.5 text-sm font-extrabold text-[#1c1304]"
              >
                <span>กลับหน้าหลัก</span>
              </button>
            </div>
          </div>
        </section>
      )}
      {user && activeNav === 'shop' && PACKAGE_SHOP_ENABLED && (
        <div className="pt-8">
          <PackageShopSection
            user={user}
            pendingWorkerRewards={pendingWorkerRewards}
            onOpenLogin={() => scrollToSection('register')}
            onClaimWorkerRewards={
              onClaimWorkerRewards ??
              (async () => ({
                deliveredCount: 0,
                queuedCount: 0,
                messageTh: 'ระบบรับรางวัลแพ็คเกจยังไม่พร้อม กรุณารีเฟรชหน้าเว็บ',
              }))
            }
            onRefreshWorkerRewards={onRefreshWorkerRewards ?? (async () => 0)}
          />
        </div>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* 4. Single-Page Content Views (Rankings / Updates / Library)        */}
      {/* ------------------------------------------------------------------ */}
      {(activeNav === 'library' || (user && (activeNav === 'rankings' || activeNav === 'updates'))) && (
      <section className="mx-auto max-w-6xl px-4 pb-10 pt-8 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-6">
          {/* Column 1: แดชบอร์ด & อันดับเลเวล/กิลด์ (Single Source: aetherknight-save + 1h Cache) */}
          {activeNav === 'rankings' && (
            <LeaderboardDashboardSection viewKey={SHARED_DASHBOARD_VIEW_KEY} />
          )}

          {/* Column 2: การอัพเดท (Full Game Patch Notes & System Releases) */}
          {activeNav === 'updates' && (
          <article
            id="portal-updates"
            className="frost-ornate-card scroll-mt-24 flex flex-col p-5 sm:p-6"
          >
            <div className="mb-4 flex flex-col gap-3 border-b border-[#c59b4d]/20 pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <Bell className="h-5 w-5 text-[#e2bd70]" aria-hidden="true" />
                  <h2 className="text-lg font-extrabold text-[#f7eed7] sm:text-xl">
                    การอัพเดทและรายละเอียดแพทช์ทั้งหมดของเกม
                  </h2>
                </div>
                <p className="mt-1 text-xs text-[#a7b2c7]">
                  รวมรายละเอียดการปรับสมดุลดร็อปของ แผนที่ทั้งหมด ดันเจี้ยน อาชีพ เควสเนื้อเรื่อง ตีบวก +15 ตีออฟ และระบบสังคม
                </p>
              </div>
              <span className="w-fit rounded border border-[#c59b4d]/35 bg-[#0e1726] px-2.5 py-1 text-[11px] font-bold text-[#e2bd70]">
                {portalOverview.serverStats.patchVersion}
              </span>
            </div>

            <div className="mb-4 flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', label: `ทั้งหมด (${portalOverview.news.length})` },
                  { id: 'patch', label: 'อัปเดตแพทช์' },
                  { id: 'event', label: 'ระบบแผนที่ & ดันเจี้ยน' },
                  { id: 'notice', label: 'ข้อมูลระบบ & ประกาศ' },
                ] as const
              ).map((tab) => {
                const active = newsCategoryFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setNewsCategoryFilter(tab.id)}
                    className={`rounded border px-3 py-1.5 text-[11px] font-bold transition ${
                      active
                        ? 'border-[#e0b868] bg-[#e0b868]/15 text-[#ffe6a3]'
                        : 'border-[#c59b4d]/25 bg-[#0d1524] text-[#a7b2c7] hover:border-[#c59b4d]/60 hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {filteredNews.map((item) => {
                const thumbBroken = Boolean(failedThumbIds[item.id]);
                const categoryLabel =
                  item.category === 'patch'
                    ? 'อัปเดตแพทช์'
                    : item.category === 'event'
                      ? 'ระบบกิจกรรม'
                      : 'ประกาศล่าสุด';
                const previewLines = item.content
                  .split('\n')
                  .map((line) => line.trim())
                  .filter(Boolean)
                  .slice(0, 6);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedNews(item)}
                    className="group flex flex-col justify-between gap-3 rounded-[5px] border border-[#c59b4d]/30 bg-[#141b2a] p-4 text-left transition hover:border-[#e0b868] hover:bg-[#1a2336]"
                  >
                    <div className="flex items-start gap-3.5">
                      <div className="relative h-20 w-24 shrink-0 overflow-hidden rounded-[4px] border border-[#c59b4d]/30 bg-[#0b101b]">
                        {!thumbBroken && item.thumbnailUrl ? (
                          <img
                            src={item.thumbnailUrl}
                            alt={item.title}
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setFailedThumbIds((prev) => ({ ...prev, [item.id]: true }))
                            }
                            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-[#e0b868]">
                            <Swords className="h-5 w-5" aria-hidden="true" />
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-semibold text-[#d9b468]">
                          {categoryLabel} · {item.publishedAtLabel}
                        </p>
                        <h3 className="mt-1 text-sm font-bold leading-snug text-[#f5efe0] group-hover:text-white">
                          {item.title}
                        </h3>
                        <p className="mt-1.5 text-xs leading-relaxed text-[#b7c4d8]">
                          {item.summary}
                        </p>
                      </div>
                    </div>

                    {previewLines.length > 0 && (
                      <div className="rounded-[4px] border border-white/10 bg-[#0c1320] px-3 py-2.5 text-[11px] leading-relaxed text-[#c6d3e6]">
                        {previewLines.map((line, idx) => (
                          <div key={idx} className="line-clamp-1">
                            {line}
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="flex items-center justify-between border-t border-white/10 pt-2 text-[11px] font-bold text-[#e2bd70]">
                      <span>คลิกเพื่ออ่านรายละเอียดฉบับเต็ม</span>
                      <ChevronRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                    </div>
                  </button>
                );
              })}
            </div>
          </article>
          )}

          {/* Column 3: คู่มือการเล่น & ฐานข้อมูลเกมฉบับสมบูรณ์ */}
          {activeNav === 'library' && (
            <>
              <article
                id="portal-library"
                className="frost-ornate-card scroll-mt-24 flex flex-col p-5"
              >
                <div className="mb-3.5 flex items-center justify-between gap-2 border-b border-[#c59b4d]/20 pb-3">
                  <div className="flex items-center gap-2">
                    <BookOpen className="h-5 w-5 text-[#e2bd70]" aria-hidden="true" />
                    <h2 className="text-base font-extrabold text-[#f7eed7]">
                      คู่มือสรุปย่อสำหรับเริ่มต้น (Quick Guides)
                    </h2>
                  </div>
                  <span className="text-[11px] text-[#a7b2c7]">คลิกเพื่อเปิดอ่านฉบับป๊อปอัป</span>
                </div>

                <div className="grid flex-1 grid-cols-2 gap-3 lg:grid-cols-4">
                  {guidesGrid.map((guide) => (
                    <button
                      key={guide.id}
                      type="button"
                      onClick={() => {
                        setActiveGuideId(guide.id);
                        setLibraryModalOpen(true);
                      }}
                      className="group flex min-h-[104px] flex-col items-center justify-center gap-2 rounded-[5px] border border-[#c59b4d]/35 bg-[#141b2a] p-3 text-center transition hover:-translate-y-0.5 hover:border-[#e0b868] hover:bg-[#1a2336]"
                    >
                      <div className="flex h-11 w-11 items-center justify-center rounded-full border border-[#c59b4d]/30 bg-[#0d131f] transition group-hover:border-[#e0b868]/70">
                        {LIBRARY_CENTER_ICONS[guide.id]}
                      </div>
                      <h3 className="text-xs font-bold leading-snug text-[#f5efe0] group-hover:text-white sm:text-[13px]">
                        {guide.title}
                      </h3>
                    </button>
                  ))}
                </div>
              </article>

              <GameWikiSection defaultTab={libraryDefaultTab} />
            </>
          )}
        </div>
      </section>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* 4.5 Support / Issue Report Section (แจ้งปัญหา)                     */}
      {/* ------------------------------------------------------------------ */}
      {activeNav === 'support' && (
        <section
          id="portal-support"
          className="scroll-mt-24 mx-auto w-full max-w-4xl px-4 pb-12 pt-8 sm:px-6 lg:px-8"
        >
          <article className="frost-ornate-card relative p-5 sm:p-7">
            <span className="pointer-events-none absolute left-2 top-2 h-4 w-4 border-l-2 border-t-2 border-[#f2d38a]/85" />
            <span className="pointer-events-none absolute right-2 top-2 h-4 w-4 border-r-2 border-t-2 border-[#f2d38a]/85" />
            <span className="pointer-events-none absolute bottom-2 left-2 h-4 w-4 border-b-2 border-l-2 border-[#f2d38a]/85" />
            <span className="pointer-events-none absolute bottom-2 right-2 h-4 w-4 border-b-2 border-r-2 border-[#f2d38a]/85" />

            <div className="mb-5 border-b border-[#c59b4d]/25 pb-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[4px] border border-[#e0b868]/45 bg-[#122640] text-[#f2d38a]">
                  <MessageSquareWarning className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-lg font-extrabold text-[#f7eed7] sm:text-xl">
                    {pickText(lang, 'แจ้งปัญหา / ติดต่อทีมงาน', 'Report Issue / Contact Support')}
                  </h2>
                  <p className="mt-0.5 text-xs text-[#a7b2c7]">
                    {pickText(
                      lang,
                      'ส่งเรื่องโดยตรงถึงทีมงาน (tkhipow@gmail.com) โดยใช้อีเมลสมาชิกที่ลงทะเบียนเป็นผู้ส่ง',
                      'Submit your report directly to support (tkhipow@gmail.com) from your registered member email.',
                    )}
                  </p>
                </div>
              </div>
            </div>

            {!user ? (
              <div className="space-y-4 rounded-[5px] border border-[#c59b4d]/30 bg-[#101c2e]/85 p-5 text-center">
                <Lock className="mx-auto h-8 w-8 text-[#f2d38a]" aria-hidden="true" />
                <div>
                  <h3 className="text-base font-bold text-[#f7eed7]">
                    {pickText(lang, 'กรุณาเข้าสู่ระบบสมาชิกก่อนแจ้งปัญหา', 'Sign in to Report an Issue')}
                  </h3>
                  <p className="mt-1 text-xs text-[#b7c4d8]">
                    {pickText(
                      lang,
                      'ระบบจำเป็นต้องใช้อีเมลสมาชิกที่คุณลงทะเบียนไว้เป็นผู้ส่งเรื่องแจ้งปัญหาถึงทีมงาน',
                      'Your registered member email is used as the sender when submitting an issue report.',
                    )}
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => handleOpenRegisterModal('login')}
                    className="frost-gold-btn inline-flex min-h-[42px] items-center gap-2 px-5 py-2 text-xs font-extrabold text-[#1c1304]"
                  >
                    <LogIn className="h-4 w-4" aria-hidden="true" />
                    <span>{pickText(lang, 'เข้าสู่ระบบด้วยบัญชีสมาชิก', 'Sign In to Member Account')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollToSection('register')}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-[4px] border border-[#c59b4d]/45 bg-[#141b2a] px-4 py-2 text-xs font-bold text-[#f2d38a] transition hover:border-[#e0b868] hover:text-white"
                  >
                    <UserPlus className="h-4 w-4" aria-hidden="true" />
                    <span>{pickText(lang, 'สมัครสมาชิกใหม่', 'Register Account')}</span>
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={(e) => void handleSubmitSupportReport(e)} className="space-y-5">
                {/* Sender Info Bar */}
                <div className="grid grid-cols-1 gap-3 rounded-[5px] border border-[#c59b4d]/30 bg-[#0d1726]/90 p-3.5 sm:grid-cols-2">
                  <div>
                    <p className="text-[11px] font-semibold text-[#9ec5e6]">
                      {pickText(lang, 'ผู้ส่ง (อีเมลสมาชิกที่ลงทะเบียน)', 'Sender (Registered Email)')}
                    </p>
                    <p className="mt-1 flex items-center gap-1.5 truncate text-xs font-bold text-[#f7eed7]">
                      <Mail className="h-3.5 w-3.5 shrink-0 text-[#f2d38a]" aria-hidden="true" />
                      <span className="truncate">{user.email || '-'}</span>
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold text-[#9ec5e6]">
                      {pickText(lang, 'ส่งเรื่องถึงทีมงาน (ปลายทาง)', 'Recipient Support Email')}
                    </p>
                    <p className="mt-1 flex items-center gap-1.5 truncate text-xs font-bold text-[#e7cf98]">
                      <Send className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
                      <span>tkhipow@gmail.com</span>
                    </p>
                  </div>
                </div>

                {/* Topic Selection */}
                <div>
                  <label className="mb-2 block text-xs font-bold text-[#f2d38a]">
                    {pickText(lang, 'เลือกหัวข้อแจ้งปัญหา', 'Select Issue Topic')}
                  </label>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    {(
                      [
                        {
                          id: 'bug' as const,
                          no: '1.',
                          th: 'แจ้งเจอบัค',
                          en: 'Report Bug',
                          descTh: 'ปัญหาเกมค้าง สกิล ดันเจี้ยน หรือแสดงผลผิดพลาด',
                          descEn: 'Gameplay bugs, UI glitches, or dungeon issues',
                          icon: <Bug className="h-4 w-4 text-rose-300" aria-hidden="true" />,
                        },
                        {
                          id: 'topup' as const,
                          no: '2.',
                          th: 'เติมเงินไม่เข้า',
                          en: 'Top-up Issue',
                          descTh: 'โอนเงินแล้วพ้อยท์/แพ็คเกจยังไม่เข้าบัญชี',
                          descEn: 'Missing top-up points or package delivery',
                          icon: <Wallet className="h-4 w-4 text-amber-300" aria-hidden="true" />,
                        },
                        {
                          id: 'feature' as const,
                          no: '3.',
                          th: 'เสนอระบบ',
                          en: 'Feature Suggestion',
                          descTh: 'แนะนำไอเดีย ระบบใหม่ หรือปรับสมดุลเกม',
                          descEn: 'Share new system ideas or game improvements',
                          icon: <Lightbulb className="h-4 w-4 text-sky-300" aria-hidden="true" />,
                        },
                      ] as const
                    ).map((topic) => {
                      const active = supportCategory === topic.id;
                      return (
                        <button
                          key={topic.id}
                          type="button"
                          onClick={() => setSupportCategory(topic.id)}
                          className={`flex flex-col items-start gap-1.5 rounded-[5px] border p-3.5 text-left transition ${
                            active
                              ? 'border-[#f2d38a] bg-[#163050] shadow-[0_0_16px_rgba(242,211,138,0.22)]'
                              : 'border-[#c59b4d]/25 bg-[#111b2c] hover:border-[#e0b868]/65 hover:bg-[#152338]'
                          }`}
                        >
                          <div className="flex w-full items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-white">
                              {topic.icon}
                              <span>
                                {topic.no} {pickText(lang, topic.th, topic.en)}
                              </span>
                            </span>
                            <span
                              className={`h-3 w-3 rounded-full border ${
                                active
                                  ? 'border-[#f2d38a] bg-[#f2d38a]'
                                  : 'border-[#7fa3c7]/50 bg-transparent'
                              }`}
                            />
                          </div>
                          <span className="text-[11px] leading-snug text-[#b7c4d8]">
                            {pickText(lang, topic.descTh, topic.descEn)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Description Textarea */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label htmlFor="support-issue-desc" className="block text-xs font-bold text-[#f2d38a]">
                      {pickText(lang, 'คำอธิบายรายละเอียด', 'Issue Description')}
                    </label>
                    <span className="text-[11px] text-[#9ec5e6]">
                      {supportDescription.length} / 3000
                    </span>
                  </div>
                  <textarea
                    id="support-issue-desc"
                    rows={6}
                    required
                    minLength={5}
                    maxLength={3000}
                    value={supportDescription}
                    onChange={(e) => setSupportDescription(e.target.value)}
                    placeholder={pickText(
                      lang,
                      'กรุณาระบุรายละเอียด เช่น ชื่อตัวละคร วัน-เวลาที่พบปัญหา แมพ/ระบบที่เกี่ยวข้อง หรือเลขอ้างอิงการโอน (กรณีเติมเงินไม่เข้า)...',
                      'Please describe the issue in detail (character name, date/time, map/system, or payment reference)...',
                    )}
                    className="w-full rounded-[4px] border border-[#c59b4d]/35 bg-[#101929] px-3.5 py-2.5 text-sm text-white placeholder-[#7a8499] outline-none focus:border-[#e0b868]"
                  />
                </div>

                {supportError && (
                  <div className="flex items-start gap-2 rounded-[4px] border border-red-500/45 bg-red-950/55 px-3.5 py-2.5 text-xs text-red-200">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                    <span>{supportError}</span>
                  </div>
                )}

                {supportResult && (
                  <div className="space-y-2 rounded-[4px] border border-emerald-500/45 bg-emerald-950/55 px-4 py-3 text-xs text-emerald-100">
                    <div className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                      <div className="space-y-1">
                        <p className="font-bold text-emerald-200">
                          {supportResult.emailed
                            ? pickText(
                                lang,
                                `ส่งเรื่องแจ้งปัญหาไปยัง ${supportResult.targetEmail} เรียบร้อยแล้ว`,
                                `Report emailed to ${supportResult.targetEmail} successfully`,
                              )
                            : pickText(
                                lang,
                                `บันทึกคำร้องแจ้งปัญหา (${supportResult.reportId}) เรียบร้อยแล้ว`,
                                `Support ticket (${supportResult.reportId}) has been recorded`,
                              )}
                        </p>
                        <p className="text-[11px] text-emerald-100/85">
                          {pickText(lang, 'รหัสอ้างอิง:', 'Reference ID:')} <strong>{supportResult.reportId}</strong> ·{' '}
                          {pickText(lang, 'ผู้ส่ง:', 'Sender:')} <strong>{supportResult.senderEmail}</strong>
                        </p>
                        {!supportResult.emailed && supportResult.mailtoUrl && (
                          <div className="pt-1">
                            <a
                              href={supportResult.mailtoUrl}
                              className="inline-flex items-center gap-1.5 rounded border border-emerald-300/50 bg-emerald-900/60 px-3 py-1.5 text-[11px] font-bold text-white transition hover:bg-emerald-800"
                            >
                              <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>
                                {pickText(
                                  lang,
                                  'ส่งอีเมลถึง tkhipow@gmail.com ผ่านแอปอีเมลของคุณทันที',
                                  'Send via your email app to tkhipow@gmail.com',
                                )}
                              </span>
                            </a>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <p className="text-[11px] text-[#9ec5e6]">
                    {pickText(
                      lang,
                      '* ระบบจะแนบชื่อตัวละครและอีเมลสมาชิกที่ลงทะเบียนโดยอัตโนมัติ',
                      '* Your registered email and character name are included automatically.',
                    )}
                  </p>
                  <button
                    type="submit"
                    disabled={supportBusy}
                    className="frost-gold-btn inline-flex min-h-[44px] items-center justify-center gap-2 px-6 py-2.5 text-sm font-extrabold text-[#1c1304] disabled:opacity-60"
                  >
                    {supportBusy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span>{pickText(lang, 'ส่งเรื่องแจ้งปัญหา', 'Submit Report')}</span>
                  </button>
                </div>
              </form>
            )}
          </article>
        </section>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* 5. Account Registration / Login Gate & 4 Classes Showcase          */}
      {/* ------------------------------------------------------------------ */}
      {(activeNav === 'register' || (!user && activeNav !== 'hero' && activeNav !== 'library' && activeNav !== 'support' && (PACKAGE_SHOP_ENABLED || activeNav !== 'shop'))) && (
      <section
        id="portal-register"
        className="scroll-mt-24 border-t border-[#d4af5f]/25 bg-gradient-to-b from-[#081729] to-[#06111f] py-12"
      >
        {loginPromptNotice && !user && (
          <div className="mx-auto mb-5 flex max-w-7xl items-center gap-2.5 rounded border border-[#f2d38a]/45 bg-[#122640]/90 px-4 py-3 text-xs font-bold text-[#ffe6a3] sm:mx-6 lg:mx-8">
            <Lock className="h-4 w-4 shrink-0 text-[#f2d38a]" aria-hidden="true" />
            <span>{loginPromptNotice}</span>
          </div>
        )}
        <div className="mx-auto grid max-w-7xl grid-cols-1 gap-8 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
          {/* Left: Account Form or Signed-In Member Summary (Frost & Light Ornate Card) */}
          <div className={`frost-ornate-card relative p-6 ${user ? 'lg:col-span-6' : 'mx-auto w-full max-w-xl lg:col-span-12'}`}>
            <span className="pointer-events-none absolute left-2 top-2 h-4 w-4 border-l-2 border-t-2 border-[#f2d38a]/85" />
            <span className="pointer-events-none absolute right-2 top-2 h-4 w-4 border-r-2 border-t-2 border-[#f2d38a]/85" />
            <span className="pointer-events-none absolute bottom-2 left-2 h-4 w-4 border-b-2 border-l-2 border-[#f2d38a]/85" />
            <span className="pointer-events-none absolute bottom-2 right-2 h-4 w-4 border-b-2 border-r-2 border-[#f2d38a]/85" />
            {authLoading ? (
              <div className="flex min-h-[240px] flex-col items-center justify-center gap-3 text-sm text-[#c7d0e0]">
                <Loader2 className="h-7 w-7 animate-spin text-[#e2bd70]" />
                <span>กำลังตรวจสอบสถานะบัญชีสมาชิก...</span>
              </div>
            ) : user ? (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#c59b4d]/20 pb-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
                      <h2 className="text-lg font-extrabold text-[#f7eed7]">
                        บัญชีสมาชิกพร้อมเข้าสู่โลก 3D
                      </h2>
                    </div>
                    <p className="mt-1 truncate text-xs text-[#b7c0d1]">
                      {isGmUser ? '[GM] ' : ''}
                      {playerSave?.displayName || user.displayName || 'นักรบแห่งเอเธอร์'} · {user.email}
                    </p>
                  </div>

                  <div className="flex rounded-[4px] border border-[#c59b4d]/35 bg-[#141b2a] p-1">
                    <button
                      type="button"
                      onClick={() => setAccountSectionTab('overview')}
                      className={`whitespace-nowrap rounded-[3px] px-3 py-1.5 text-xs font-bold transition ${
                        accountSectionTab === 'overview'
                          ? 'bg-gradient-to-b from-[#1e4d7a] to-[#0e2a47] text-white'
                          : 'text-[#b7cde4] hover:text-white'
                      }`}
                    >
                      ข้อมูลบัญชี
                    </button>
                    <button
                      type="button"
                      onClick={() => setAccountSectionTab('redeem')}
                      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-[3px] px-3 py-1.5 text-xs font-bold transition ${
                        accountSectionTab === 'redeem'
                          ? 'bg-gradient-to-b from-[#c79948] to-[#7c5619] text-[#fff8e6]'
                          : 'text-[#f2d084] hover:text-white'
                      }`}
                    >
                      <Gift className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>กรอกไอเทมโค้ด</span>
                    </button>
                  </div>
                </div>

                {accountSectionTab === 'redeem' ? (
                  <div className="space-y-4">
                    <RedeemCodeForm
                      user={user}
                      playerSave={playerSave}
                      characterSlots={characterSlots}
                      onRedeemed={onRedeemCodeSuccess}
                      resetToken={accountSectionTab === 'redeem'}
                      compact
                      idPrefix="account-card-redeem"
                    />
                    <div className="flex flex-wrap items-center gap-3 border-t border-[#c59b4d]/20 pt-3">
                      <button
                        type="button"
                        onClick={() => setAccountSectionTab('overview')}
                        className="inline-flex min-h-[40px] items-center justify-center rounded-[4px] border border-[#c59b4d]/35 bg-[#141b2a] px-4 py-2 text-xs font-semibold text-[#d7dfed] transition hover:border-[#e0b868] hover:text-white"
                      >
                        กลับดูข้อมูลบัญชี
                      </button>
                      <button
                        type="button"
                        onClick={handleGuardedStartGame}
                        aria-disabled={isMaintenance}
                        className={
                          isMaintenance
                            ? 'inline-flex min-h-[40px] flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-[4px] border border-[#d4af5f]/45 bg-[#122238] px-4 py-2 text-xs font-extrabold text-[#f2d38a]'
                            : 'frost-gold-btn inline-flex min-h-[40px] flex-1 items-center justify-center gap-2 whitespace-nowrap px-4 py-2 text-xs font-extrabold text-[#1c1304]'
                        }
                      >
                        {isMaintenance ? (
                          <>
                            <Lock className="h-3.5 w-3.5 text-[#f2d38a]" />
                            <span>ปิดปรับปรุงเซิร์ฟเวอร์</span>
                          </>
                        ) : (
                          <>
                            <Play className="h-3.5 w-3.5 fill-current" />
                            <span>เริ่มเกมทันที</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
                      <div className="rounded-[5px] border border-[#c59b4d]/25 bg-[#141b2a] p-3">
                        <p className="text-[#a7b2c7]">ตัวละครหลัก</p>
                        <p className="mt-1 truncate font-bold text-white">
                          {playerSave?.displayName || 'พร้อมสร้างตัวละคร'}
                        </p>
                      </div>
                      <div className="rounded-[5px] border border-[#c59b4d]/25 bg-[#141b2a] p-3">
                        <p className="text-[#a7b2c7]">ระดับเลเวล</p>
                        <p className="font-display mt-1 font-bold text-[#e7cf98] tabular-nums">
                          {playerSave ? `Lv.${playerSave.level}` : '4 Slots Ready'}
                        </p>
                      </div>
                      <div className="col-span-2 rounded-[5px] border border-[#c59b4d]/25 bg-[#141b2a] p-3 sm:col-span-1">
                        <p className="text-[#a7b2c7]">สายอาชีพ</p>
                        <p className="mt-1 font-bold text-[#e2bd70]">
                          {playerSave ? CLASS_DISPLAY_LABELS[playerSave.characterClass] : 'เลือกได้ 4 อาชีพ'}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={handleGuardedStartGame}
                        aria-disabled={isMaintenance}
                        className={
                          isMaintenance
                            ? 'inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-[4px] border border-[#d4af5f]/45 bg-[#122238] px-5 py-2.5 text-sm font-extrabold text-[#f2d38a]'
                            : 'frost-gold-btn inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 whitespace-nowrap px-5 py-2.5 text-sm font-extrabold text-[#1c1304]'
                        }
                      >
                        {isMaintenance ? (
                          <>
                            <Lock className="h-4 w-4 text-[#f2d38a]" />
                            <span>ปิดปรับปรุงเซิร์ฟเวอร์</span>
                          </>
                        ) : (
                          <>
                            <Play className="h-4 w-4 fill-current" />
                            <span>เริ่มเกมเต็มจอทันที</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setAccountSectionTab('redeem')}
                        className="inline-flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-[4px] border border-[#e0b868]/65 bg-gradient-to-b from-[#5e4418] to-[#2e200a] px-4 py-2.5 text-xs font-extrabold text-[#fff2c6] transition hover:brightness-110"
                      >
                        <Gift className="h-4 w-4 text-[#f2d084]" />
                        <span>กรอกไอเทมโค้ด</span>
                      </button>
                      <button
                        type="button"
                        disabled={authBusy}
                        onClick={() => void onSignOut()}
                        className="inline-flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-[4px] border border-[#c59b4d]/35 bg-[#141b2a] px-4 py-2.5 text-xs font-semibold text-[#d7dfed] transition hover:border-[#e0b868] hover:text-white disabled:opacity-50"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        <span>ออกจากระบบ</span>
                      </button>
                    </div>
                  </>
                )}

                {isAdmin && (
                  <div className="space-y-2 border-t border-[#c59b4d]/20 pt-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        disabled={seedingPortal || wipingAllCharacters}
                        onClick={() => void handleAdminSeed()}
                        className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#c59b4d]/45 bg-[#1a1610] px-3 py-1.5 text-xs font-bold text-[#e7cf98] transition hover:border-[#e0b868] disabled:opacity-50"
                      >
                        {seedingPortal ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Database className="h-3.5 w-3.5" />
                        )}
                        <span>อัปเดตข้อมูลเว็บ &amp; ล้าง GM ออกจากอันดับ (Admin)</span>
                      </button>

                      {onWipeAllCharactersAsAdmin && !wipeConfirmOpen && (
                        <button
                          type="button"
                          disabled={wipingAllCharacters || seedingPortal}
                          onClick={() => {
                            setWipeNotice(null);
                            setWipeConfirmOpen(true);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-[4px] border border-rose-500/45 bg-rose-950/60 px-3 py-1.5 text-xs font-bold text-rose-200 transition hover:border-rose-400 hover:bg-rose-900/70 disabled:opacity-50"
                        >
                          <Skull className="h-3.5 w-3.5" />
                          <span>ล้างตัวละครเก่าทั้งหมด เริ่มต้นใหม่ (Admin)</span>
                        </button>
                      )}
                    </div>

                    {wipeConfirmOpen && onWipeAllCharactersAsAdmin && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[4px] border border-rose-500/50 bg-rose-950/70 px-3 py-2 text-xs text-rose-100">
                        <span>
                          ยืนยันลบตัวละครเก่า ชื่อตัวละคร อันดับ และกิลด์ทั้งหมดบนฐานข้อมูล? (ยอด Cash คงเดิม)
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={wipingAllCharacters}
                            onClick={() => setWipeConfirmOpen(false)}
                            className="rounded border border-white/20 bg-black/30 px-2.5 py-1 font-semibold text-white/85 hover:bg-black/50 disabled:opacity-50"
                          >
                            ยกเลิก
                          </button>
                          <button
                            type="button"
                            disabled={wipingAllCharacters}
                            onClick={() => void handleAdminWipeAll()}
                            className="inline-flex items-center gap-1 rounded border border-rose-400/70 bg-rose-600 px-3 py-1 font-bold text-white hover:bg-rose-500 disabled:opacity-50"
                          >
                            {wipingAllCharacters && <Loader2 className="h-3 w-3 animate-spin" />}
                            <span>ยืนยันล้างทั้งหมด</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {seedNotice && <p className="text-xs text-emerald-300">{seedNotice}</p>}
                    {wipeNotice && <p className="text-xs text-amber-300">{wipeNotice}</p>}
                  </div>
                )}
              </div>
            ) : (
              <div>
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-extrabold text-[#f7eed7]">สมัครไอดี AetherKnight</h2>
                    <p className="text-xs text-[#a7b2c7]">
                      สร้างบัญชีเดียวเล่นได้ทั้ง 4 สล็อตตัวละคร พร้อมบันทึกความคืบหน้าบนคลาวด์
                    </p>
                  </div>

                  <div className="flex rounded-[4px] border border-[#c59b4d]/35 bg-[#141b2a] p-1">
                    <button
                      type="button"
                      onClick={() => {
                        setInlineTab('register');
                        setInlineForgotMode(false);
                        setInlineError(null);
                        setInlineSuccess(null);
                      }}
                      className={`rounded-[3px] px-3 py-1.5 text-xs font-bold transition ${
                        inlineTab === 'register'
                          ? 'bg-gradient-to-b from-[#1e4d7a] to-[#0e2a47] text-white'
                          : 'text-[#b7cde4] hover:text-white'
                      }`}
                    >
                      สมัครใหม่
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setInlineTab('login');
                        setInlineForgotMode(false);
                        setInlineError(null);
                        setInlineSuccess(null);
                      }}
                      className={`rounded-[3px] px-3 py-1.5 text-xs font-bold transition ${
                        inlineTab === 'login'
                          ? 'bg-[#c59b4d]/25 text-[#f3dfb0]'
                          : 'text-[#b7c0d1] hover:text-white'
                      }`}
                    >
                      ล็อกอิน
                    </button>
                  </div>
                </div>

                <form onSubmit={(e) => void handleInlineSubmit(e)} className="space-y-3">
                  {inlineTab === 'login' && inlineForgotMode ? (
                    <>
                      <div className="rounded-[4px] border border-[#c59b4d]/30 bg-[#101929] p-3 text-xs text-[#d4ccb8]">
                        กรอกอีเมลสมาชิกที่ลงทะเบียนไว้ ระบบจะส่งลิงก์สำหรับตั้งรหัสผ่านใหม่ไปยังอีเมลของคุณ
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-[#d4ccb8]">
                          อีเมลที่ลงทะเบียน
                        </label>
                        <input
                          type="email"
                          required
                          value={inlineResetEmail}
                          onChange={(e) => setInlineResetEmail(e.target.value)}
                          autoComplete="email"
                          placeholder="name@example.com"
                          className="w-full rounded-[4px] border border-[#c59b4d]/35 bg-[#141b2a] px-3.5 py-2.5 text-sm text-white placeholder-[#7a8499] outline-none focus:border-[#e0b868]"
                        />
                      </div>
                    </>
                  ) : inlineTab === 'register' ? (
                    <>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-[#d4ccb8]">อีเมล</label>
                        <input
                          type="email"
                          required
                          value={inlineEmail}
                          onChange={(e) => setInlineEmail(e.target.value)}
                          autoComplete="email"
                          placeholder="name@example.com"
                          className="w-full rounded-[4px] border border-[#c59b4d]/35 bg-[#141b2a] px-3.5 py-2.5 text-sm text-white placeholder-[#7a8499] outline-none focus:border-[#e0b868]"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-medium text-[#d4ccb8]">
                          ชื่อบัญชี (ไม่บังคับ)
                        </label>
                        <input
                          type="text"
                          minLength={2}
                          maxLength={32}
                          value={inlineUsername}
                          onChange={(e) => setInlineUsername(e.target.value)}
                          autoComplete="nickname"
                          placeholder="เช่น AetherKnightTH (เว้นว่างได้)"
                          className="w-full rounded-[4px] border border-[#c59b4d]/35 bg-[#141b2a] px-3.5 py-2.5 text-sm text-white placeholder-[#7a8499] outline-none focus:border-[#e0b868]"
                        />
                      </div>
                    </>
                  ) : (
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#d4ccb8]">
                        อีเมล
                      </label>
                      <input
                        type="email"
                        required
                        value={inlineLoginIdentifier}
                        onChange={(e) => setInlineLoginIdentifier(e.target.value)}
                        autoComplete="email"
                        placeholder="name@example.com"
                        className="w-full rounded-[4px] border border-[#c59b4d]/35 bg-[#141b2a] px-3.5 py-2.5 text-sm text-white placeholder-[#7a8499] outline-none focus:border-[#e0b868]"
                      />
                    </div>
                  )}

                  {!(inlineTab === 'login' && inlineForgotMode) && (
                    <div className={inlineTab === 'register' ? 'grid grid-cols-1 gap-3 sm:grid-cols-2' : ''}>
                      <div>
                        <div className="mb-1 flex items-center justify-between gap-2">
                          <label className="block text-xs font-medium text-[#d4ccb8]">
                            รหัสผ่าน
                          </label>
                          {inlineTab === 'login' && onResetPassword && (
                            <button
                              type="button"
                              onClick={() => {
                                setInlineResetEmail(inlineLoginIdentifier.trim());
                                setInlineForgotMode(true);
                                setInlineError(null);
                                setInlineSuccess(null);
                              }}
                              className="text-xs font-semibold text-[#f2d38a] underline decoration-[#f2d38a]/50 underline-offset-2 transition hover:text-[#fff1c2]"
                            >
                              ลืมรหัสผ่าน?
                            </button>
                          )}
                        </div>
                        <input
                          type="password"
                          required
                          minLength={6}
                          value={inlinePassword}
                          onChange={(e) => setInlinePassword(e.target.value)}
                          autoComplete={inlineTab === 'register' ? 'new-password' : 'current-password'}
                          placeholder="อย่างน้อย 6 ตัวอักษร"
                          className="w-full rounded-[4px] border border-[#c59b4d]/35 bg-[#141b2a] px-3.5 py-2.5 text-sm text-white placeholder-[#7a8499] outline-none focus:border-[#e0b868]"
                        />
                      </div>
                      {inlineTab === 'register' && (
                        <div>
                          <label className="mb-1 block text-xs font-medium text-[#d4ccb8]">
                            ยืนยันรหัสผ่าน
                          </label>
                          <input
                            type="password"
                            required
                            minLength={6}
                            value={inlineConfirmPassword}
                            onChange={(e) => setInlineConfirmPassword(e.target.value)}
                            autoComplete="new-password"
                            placeholder="กรอกรหัสผ่านอีกครั้ง"
                            className="w-full rounded-[4px] border border-[#c59b4d]/35 bg-[#141b2a] px-3.5 py-2.5 text-sm text-white placeholder-[#7a8499] outline-none focus:border-[#e0b868]"
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {(inlineError || authError) && (
                    <div className="flex items-start gap-2 rounded-[4px] border border-red-500/45 bg-red-950/55 px-3 py-2 text-xs text-red-200">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                      <span>{inlineError || authError}</span>
                    </div>
                  )}

                  {inlineSuccess && (
                    <div className="flex items-start gap-2 rounded-[4px] border border-emerald-500/45 bg-emerald-950/55 px-3 py-2 text-xs text-emerald-200">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                      <span>{inlineSuccess}</span>
                    </div>
                  )}

                  {inlineTab === 'login' && inlineForgotMode ? (
                    <div className="flex flex-col gap-2.5 pt-1 sm:flex-row">
                      <button
                        type="submit"
                        disabled={inlineResetBusy}
                        className="frost-gold-btn inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 px-5 py-2.5 text-sm font-extrabold text-[#1c1304] disabled:opacity-60"
                      >
                        {inlineResetBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
                        <span>ส่งลิงก์รีเซ็ตรหัสผ่าน</span>
                      </button>
                      <button
                        type="button"
                        disabled={inlineResetBusy}
                        onClick={() => {
                          setInlineForgotMode(false);
                          setInlineError(null);
                          setInlineSuccess(null);
                        }}
                        className="inline-flex min-h-[44px] items-center justify-center rounded-[4px] border border-[#c59b4d]/45 bg-[#141b2a] px-4 py-2.5 text-xs font-bold text-[#e7cf98] transition hover:border-[#e0b868] hover:text-white"
                      >
                        กลับหน้าเข้าสู่ระบบ
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-2.5 pt-1 sm:flex-row">
                      <button
                        type="submit"
                        disabled={authBusy}
                        className="frost-gold-btn inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 px-5 py-2.5 text-sm font-extrabold text-[#1c1304] disabled:opacity-60"
                      >
                        {authBusy ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : inlineTab === 'register' ? (
                          <UserPlus className="h-4 w-4" />
                        ) : (
                          <LogIn className="h-4 w-4" />
                        )}
                        <span>{inlineTab === 'register' ? 'สมัครไอดีทันที' : 'เข้าสู่ระบบ'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={authBusy}
                        onClick={() => void onSignInGoogle()}
                        className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[4px] border border-[#c59b4d]/45 bg-[#141b2a] px-4 py-2.5 text-xs font-bold text-[#e7cf98] transition hover:border-[#e0b868] hover:text-white disabled:opacity-60"
                      >
                        <Shield className="h-4 w-4 text-[#e2bd70]" />
                        <span>เข้าสู่ระบบ Google</span>
                      </button>
                    </div>
                  )}
                </form>
              </div>
            )}
          </div>

          {/* Right: 4 Playable Classes Overview (shown only after login) */}
          {user && (
          <div className="frost-ornate-card flex flex-col justify-between p-6 lg:col-span-6">
            <div>
              <h2 className="text-lg font-extrabold text-[#f7eed7]">4 สายอาชีพหลักแห่งสมรภูมิ</h2>
              <p className="mt-1 text-xs leading-relaxed text-[#a7b2c7]">
                สร้างได้สูงสุด 4 ตัวละครในหนึ่งบัญชี พร้อมระบบสลับชุดเซ็ต อาวุธ และปลดล็อกร่างเซราฟิมครบทุกสาย
              </p>

              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {CLASS_SHOWCASE.map((cls) => (
                  <div
                    key={cls.id}
                    className="flex items-center gap-3 rounded-[5px] border border-[#c59b4d]/25 bg-[#141b2a] p-3"
                  >
                    <img
                      src={cls.icon}
                      alt={cls.title}
                      referrerPolicy="no-referrer"
                      className="h-12 w-12 shrink-0 rounded-[4px] border border-[#c59b4d]/35 bg-[#0b101b] object-contain p-1"
                    />
                    <div className="min-w-0">
                      <p className="font-display truncate text-sm font-bold text-[#e7cf98]">
                        {cls.title}
                      </p>
                      <p className="truncate text-xs text-[#b7c0d1]">{cls.role}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-[5px] border border-[#c59b4d]/35 bg-[#141b2a] px-4 py-3.5">
              <div>
                <p className="text-xs font-bold text-[#f7eed7]">
                  พร้อมดาวน์โหลดแพทช์และเข้าสู่โลก 3D เต็มจอหรือยัง?
                </p>
                <p className="text-[11px] text-[#a7b2c7]">
                  กด &quot;เริ่มเกม&quot; เพื่อเข้าหน้าดาวน์โหลดแพทช์และขยายเต็มจออัตโนมัติ
                </p>
              </div>
              <button
                type="button"
                onClick={handleGuardedStartGame}
                aria-disabled={isMaintenance}
                className={
                  isMaintenance
                    ? 'inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[4px] border border-[#d4af5f]/45 bg-[#122238] px-4 py-2 text-xs font-extrabold text-[#f2d38a]'
                    : 'frost-gold-btn inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap px-4 py-2 text-xs font-extrabold text-[#1c1304]'
                }
              >
                {isMaintenance ? (
                  <>
                    <Lock className="h-3.5 w-3.5 text-[#f2d38a]" />
                    <span>ปิดปรับปรุง</span>
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5 fill-current" />
                    <span>เริ่มเกมเลย</span>
                  </>
                )}
              </button>
            </div>
          </div>
          )}
        </div>
      </section>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* 5.5 Recommended Device Specs (Shown inside Library page after login) */}
      {/* ------------------------------------------------------------------ */}
      {activeNav === 'library' && (
      <section
        id="portal-specs"
        aria-label="สเปคอุปกรณ์ที่แนะนำ"
        className="scroll-mt-24 mx-auto max-w-6xl px-4 pb-12 sm:px-6 lg:px-8"
      >
        <div className="frost-ornate-card p-5 sm:p-6">
          <div className="mb-5 flex flex-col gap-2 border-b border-[#c59b4d]/20 pb-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <Cpu className="h-5 w-5 text-[#e2bd70]" aria-hidden="true" />
                <h2 className="text-lg font-extrabold text-[#f7eed7] sm:text-xl">
                  สเปคอุปกรณ์ที่แนะนำสำหรับเล่นแบบลื่นไหล
                </h2>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[#a7b2c7]">
                รองรับทั้งมือถือและคอมพิวเตอร์ผ่านเบราว์เซอร์ ระบบจะปรับความคมชัดและโหลดเอฟเฟคเฉพาะอาชีพอัตโนมัติตามกำลังเครื่อง
              </p>
            </div>
            <div className="inline-flex w-fit items-center gap-2 rounded-[4px] border border-emerald-400/35 bg-emerald-950/35 px-3 py-1.5 text-[11px] font-bold text-emerald-200">
              <Wifi className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              <span>แนะนำอินเทอร์เน็ต 10 Mbps+ (Ping &lt; 80 ms)</span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* Mobile Specs */}
            <article className="rounded-[5px] border border-[#c59b4d]/30 bg-[#141b2a] p-4 sm:p-5">
              <div className="mb-3.5 flex items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[4px] border border-[#c59b4d]/45 bg-[#0b101b] text-[#e2bd70]">
                  <Smartphone className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-[#f3dfb0]">
                    มือถือ / แท็บเล็ต (Android &amp; iOS)
                  </h3>
                  <p className="text-[11px] text-[#a7b2c7]">
                    แนะนำเล่นแนวนอนแบบเต็มจอ (Chrome / Safari เวอร์ชันล่าสุด)
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-[4px] border border-white/10 bg-[#0d1320] p-3">
                  <p className="mb-2 text-[11px] font-bold tracking-wide text-[#c7d0e0]">
                    ขั้นต่ำ (30–45 FPS / กราฟิกต่ำ–กลาง)
                  </p>
                  <ul className="space-y-1.5 text-[11px] leading-relaxed text-[#b7c0d1]">
                    <li><strong className="text-[#e7cf98]">ระบบ:</strong> Android 10+ / iOS 15+</li>
                    <li><strong className="text-[#e7cf98]">ชิป:</strong> Snapdragon 680 / Dimensity 700 / A13 ขึ้นไป</li>
                    <li><strong className="text-[#e7cf98]">RAM:</strong> 4 GB ขึ้นไป</li>
                    <li><strong className="text-[#e7cf98]">พื้นที่ว่าง:</strong> อย่างน้อย 1.5 GB (แคชแพทช์ &amp; โมเดล)</li>
                    <li><strong className="text-[#e7cf98]">เน็ต:</strong> 4G เสถียร 5 Mbps ขึ้นไป</li>
                  </ul>
                </div>

                <div className="rounded-[4px] border border-[#e0b868]/40 bg-[#1a160e]/55 p-3">
                  <p className="mb-2 text-[11px] font-bold tracking-wide text-[#f2d084]">
                    แนะนำ (ลื่น 60 FPS+ / กราฟิกกลาง–สูง)
                  </p>
                  <ul className="space-y-1.5 text-[11px] leading-relaxed text-[#d9d3c3]">
                    <li><strong className="text-[#f5dfaa]">ระบบ:</strong> Android 12+ / iOS 16+</li>
                    <li><strong className="text-[#f5dfaa]">ชิป:</strong> Snapdragon 7+ Gen 2 / Dimensity 8100 / A15 ขึ้นไป</li>
                    <li><strong className="text-[#f5dfaa]">RAM:</strong> 6–8 GB ขึ้นไป</li>
                    <li><strong className="text-[#f5dfaa]">พื้นที่ว่าง:</strong> 3 GB ขึ้นไป</li>
                    <li><strong className="text-[#f5dfaa]">เน็ต:</strong> Wi-Fi / 5G (20 Mbps+)</li>
                  </ul>
                </div>
              </div>
            </article>

            {/* PC / Mac Specs */}
            <article className="rounded-[5px] border border-[#c59b4d]/30 bg-[#141b2a] p-4 sm:p-5">
              <div className="mb-3.5 flex items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[4px] border border-[#c59b4d]/45 bg-[#0b101b] text-[#e2bd70]">
                  <Monitor className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-[#f3dfb0]">
                    คอมพิวเตอร์ (Windows / macOS)
                  </h3>
                  <p className="text-[11px] text-[#a7b2c7]">
                    Chrome, Edge, Safari หรือ Firefox ที่เปิด Hardware Acceleration
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-[4px] border border-white/10 bg-[#0d1320] p-3">
                  <p className="mb-2 text-[11px] font-bold tracking-wide text-[#c7d0e0]">
                    ขั้นต่ำ (60 FPS / กราฟิกต่ำ–กลาง)
                  </p>
                  <ul className="space-y-1.5 text-[11px] leading-relaxed text-[#b7c0d1]">
                    <li><strong className="text-[#e7cf98]">OS:</strong> Windows 10 / macOS 12 ขึ้นไป</li>
                    <li><strong className="text-[#e7cf98]">CPU:</strong> Intel i3 Gen 8 / Ryzen 3 3200G / Apple M1</li>
                    <li><strong className="text-[#e7cf98]">RAM:</strong> 8 GB</li>
                    <li><strong className="text-[#e7cf98]">GPU:</strong> Intel UHD 630 / GTX 750 Ti ขึ้นไป</li>
                    <li><strong className="text-[#e7cf98]">เน็ต:</strong> 10 Mbps ขึ้นไป</li>
                  </ul>
                </div>

                <div className="rounded-[4px] border border-[#e0b868]/40 bg-[#1a160e]/55 p-3">
                  <p className="mb-2 text-[11px] font-bold tracking-wide text-[#f2d084]">
                    แนะนำ (ลื่น 60–144 FPS / กราฟิกสูง + HDR)
                  </p>
                  <ul className="space-y-1.5 text-[11px] leading-relaxed text-[#d9d3c3]">
                    <li><strong className="text-[#f5dfaa]">OS:</strong> Windows 11 / macOS 13 ขึ้นไป</li>
                    <li><strong className="text-[#f5dfaa]">CPU:</strong> Intel i5 Gen 11 / Ryzen 5 5600 / Apple M2+</li>
                    <li><strong className="text-[#f5dfaa]">RAM:</strong> 16 GB</li>
                    <li><strong className="text-[#f5dfaa]">GPU:</strong> GTX 1650 / RTX 2060 / RX 6600 ขึ้นไป</li>
                    <li><strong className="text-[#f5dfaa]">เน็ต:</strong> LAN / Wi-Fi 5GHz (30 Mbps+)</li>
                  </ul>
                </div>
              </div>
            </article>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-[4px] border border-[#c59b4d]/20 bg-[#0b101b]/75 px-4 py-2.5 text-[11px] text-[#b7c0d1]">
            <span className="font-bold text-[#e7cf98]">เคล็ดลับเพิ่มความลื่น:</span>
            <span>• ปิดแท็บหรือแอปพื้นหลังก่อนเล่น</span>
            <span>• ปรับกราฟิกในเมนูตั้งค่าให้เหมาะกับเครื่อง (ต่ำ/กลาง/สูง)</span>
            <span>• สังเกตค่า Ping มุมซ้ายล่าง (สีเขียว &lt; 80 ms จะตอบสนองไวที่สุด)</span>
          </div>
        </div>
      </section>
      )}
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* 6. Footer (Clean Mockup Match)                                     */}
      {/* ------------------------------------------------------------------ */}
      <footer className="mt-auto border-t border-[#d4af5f]/25 bg-[#050e1a] py-5 text-xs text-[#9ec5e6]">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 px-4 sm:flex-row sm:px-6 lg:px-8">
          <p className="text-center sm:text-left">© AetherKnight. All rights reserved.</p>

          <div className="flex flex-wrap items-center justify-center gap-4">
            <button
              type="button"
              onClick={() => scrollToSection('updates')}
              className="inline-flex items-center gap-1.5 transition hover:text-[#f3dfb0]"
              title="ติดตามอัปเดตแพทช์"
            >
              <Compass className="h-3.5 w-3.5" aria-hidden="true" />
              <span>อัปเดตเกม</span>
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('library')}
              className="inline-flex items-center gap-1.5 transition hover:text-[#f3dfb0]"
              title="คลังข้อมูลและคู่มือ"
            >
              <Hammer className="h-3.5 w-3.5" aria-hidden="true" />
              <span>คู่มือการเล่น</span>
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('support')}
              className="inline-flex items-center gap-1.5 transition hover:text-[#f3dfb0]"
              title="แจ้งปัญหาหรือติดต่อทีมงาน"
            >
              <MessageSquareWarning className="h-3.5 w-3.5" aria-hidden="true" />
              <span>แจ้งปัญหา</span>
            </button>
            <span className="text-[#c59b4d]/35">|</span>
            <button
              type="button"
              onClick={() => setPrivacyModalOpen(true)}
              className="font-medium text-[#d4ccb8] transition hover:text-white"
            >
              Privacy Statement
            </button>
          </div>
        </div>
      </footer>

      {/* ------------------------------------------------------------------ */}
      {/* Account & Content Modals                                           */}
      {/* ------------------------------------------------------------------ */}
      <RegisterAccountModal
        open={registerModalOpen}
        onClose={() => setRegisterModalOpen(false)}
        initialMode={registerModalMode}
        user={user}
        playerSave={playerSave}
        characterSlots={characterSlots}
        authBusy={authBusy}
        authError={authError}
        onSignInGoogle={onSignInGoogle}
        onSignInEmail={onSignInEmail}
        onRegisterEmail={onRegisterEmail}
        onResetPassword={onResetPassword}
        onStartGame={handleGuardedStartGame}
        onSignOut={onSignOut}
        onRedeemCodeSuccess={onRedeemCodeSuccess}
        isMaintenance={isMaintenance}
      />

      {PACKAGE_SHOP_ENABLED && (
        TOPUP_ENABLED ? (
          <TopUpModal
            open={topUpModalOpen}
            onClose={() => setTopUpModalOpen(false)}
            user={user}
            playerSave={playerSave}
            aetherPoints={aetherPoints}
            orders={topupOrders}
            loadingHistory={loadingTopups}
            onOpenRegister={() => handleOpenRegisterModal('login')}
            onConfirmTopUp={onConfirmTopUp}
          />
        ) : (
          <TopUpClosedModal
            open={topUpModalOpen}
            onClose={() => setTopUpModalOpen(false)}
          />
        )
      )}

      <FullLeaderboardModal
        open={leaderboardModalOpen}
        onClose={() => setLeaderboardModalOpen(false)}
        entries={[]}
        guilds={[]}
        initialTab={rankingTab}
        onSelectGuild={(guild, rank) => setSelectedGuildDetail({ guild, rank })}
      />

      <GuildDetailModal
        guild={selectedGuildDetail?.guild ?? null}
        rank={selectedGuildDetail?.rank ?? null}
        onClose={() => setSelectedGuildDetail(null)}
      />

      <NewsReaderModal
        article={selectedNews}
        onClose={() => setSelectedNews(null)}
        onStartGame={handleGuardedStartGame}
        isMaintenance={isMaintenance}
      />

      <LibraryReaderModal
        open={libraryModalOpen}
        onClose={() => setLibraryModalOpen(false)}
        guides={portalOverview.libraryGuides}
        activeGuideId={activeGuideId}
        onSelectGuide={setActiveGuideId}
      />

      <LauncherModal
        open={launcherModalOpen}
        onClose={() => setLauncherModalOpen(false)}
        patchVersion={portalOverview.serverStats.patchVersion}
        onLaunchGameFullscreen={handleGuardedStartGame}
        isMaintenance={isMaintenance}
      />

      <ServerMaintenanceModal
        open={Boolean(maintenanceModalOpen && isMaintenance)}
        onClose={() => onCloseMaintenanceModal?.()}
      />

      <PrivacyModal open={privacyModalOpen} onClose={() => setPrivacyModalOpen(false)} />

      <RedeemCodeModal
        open={redeemModalOpen}
        onClose={() => setRedeemModalOpen(false)}
        user={user}
        playerSave={playerSave}
        characterSlots={characterSlots}
        onOpenLogin={() => handleOpenRegisterModal('login')}
        onRedeemed={onRedeemCodeSuccess}
      />
    </div>
  );
};
