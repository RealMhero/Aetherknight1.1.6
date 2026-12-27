import React, { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  Bell,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Compass,
  Cpu,
  Crown,
  Database,
  Download,
  Gift,
  Hammer,
  Loader2,
  LogIn,
  LogOut,
  Menu,
  Monitor,
  Play,
  Server,
  Shield,
  Skull,
  Smartphone,
  Swords,
  User as UserIcon,
  UserPlus,
  Users,
  Wifi,
  X,
} from 'lucide-react';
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
  TopUpClosedModal,
  TopUpModal,
} from './WebsiteModals';
import { RedeemCodeForm, RedeemCodeModal } from './RedeemCodeModal';
import type { RedeemCodeResult } from '../../firebase/redeemService';

export type WebsiteNavSection = 'hero' | 'register' | 'rankings' | 'updates' | 'library';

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
  onStartGame: () => void;
  onSignInGoogle: () => Promise<void>;
  onSignInEmail: (identifier: string, password: string) => Promise<boolean>;
  onRegisterEmail: (email: string, password: string, displayName: string) => Promise<boolean>;
  onSignOut: () => Promise<void>;
  onConfirmTopUp: (params: {
    packageId: TopUpPackageId;
    paymentMethod: PaymentMethodId;
    characterName: string;
  }) => Promise<TopUpOrderRecord>;
  onSeedPortalAsAdmin: () => Promise<string>;
  characterSlots?: PlayerSaveData[];
  onRedeemCodeSuccess?: (result: RedeemCodeResult) => void;
}

const NAV_ITEMS: readonly { id: WebsiteNavSection; label: string }[] = [
  { id: 'hero', label: 'หน้าแรก' },
  { id: 'register', label: 'สมัครไอดี' },
  { id: 'rankings', label: 'อันดับเลเวลสูงสุด' },
  { id: 'updates', label: 'การอัพเดท' },
  { id: 'library', label: 'ห้องสมุด' },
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
  onStartGame,
  onSignInGoogle,
  onSignInEmail,
  onRegisterEmail,
  onSignOut,
  onConfirmTopUp,
  onSeedPortalAsAdmin,
  characterSlots = [],
  onRedeemCodeSuccess,
}) => {
  const [activeNav, setActiveNav] = useState<WebsiteNavSection>('hero');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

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

  // Inline registration / login form state
  const [inlineTab, setInlineTab] = useState<'register' | 'login'>('register');
  const [inlineUsername, setInlineUsername] = useState('');
  const [inlineLoginIdentifier, setInlineLoginIdentifier] = useState('');
  const [inlineEmail, setInlineEmail] = useState('');
  const [inlinePassword, setInlinePassword] = useState('');
  const [inlineConfirmPassword, setInlineConfirmPassword] = useState('');
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [inlineSuccess, setInlineSuccess] = useState<string | null>(null);

  // Admin portal seeding state
  const [seedingPortal, setSeedingPortal] = useState(false);
  const [seedNotice, setSeedNotice] = useState<string | null>(null);

  const topFiveLeaderboard = useMemo(
    () => portalOverview.leaderboard.slice(0, 5),
    [portalOverview.leaderboard],
  );
  const topFiveGuilds = useMemo(
    () => (portalOverview.guildRankings ?? []).slice(0, 5),
    [portalOverview.guildRankings],
  );
  const latestNews = useMemo(() => portalOverview.news.slice(0, 2), [portalOverview.news]);
  const guidesGrid = useMemo(
    () => portalOverview.libraryGuides.slice(0, 4),
    [portalOverview.libraryGuides],
  );

  const isAdmin = isAdminEmail(user?.email);
  const isGmUser = isSuperGmEmail(user?.email);
  const isOnline = portalOverview.serverStats.serverStatus === 'ONLINE';

  const scrollToSection = (sectionId: WebsiteNavSection) => {
    setActiveNav(sectionId);
    setMobileMenuOpen(false);
    const el = document.getElementById(`portal-${sectionId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleOpenRegisterModal = (mode: 'register' | 'login' = 'register') => {
    setRegisterModalMode(mode);
    setRegisterModalOpen(true);
    setMobileMenuOpen(false);
  };

  const handleInlineSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authBusy) return;
    setInlineError(null);
    setInlineSuccess(null);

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

  return (
    <div className="relative min-h-screen w-full bg-[#0a0e17] text-[#f5efe0] selection:bg-[#9b1b1b] selection:text-white">
      {/* ------------------------------------------------------------------ */}
      {/* 1. Top Navigation Bar (Sticky Dark Obsidian + Gold Trim)           */}
      {/* ------------------------------------------------------------------ */}
      <header className="sticky top-0 z-50 border-b border-[#c59b4d]/25 bg-[#090d16]/94 md:bg-[#090d16]/88 md:backdrop-blur-xl shadow-[0_10px_35px_rgba(0,0,0,0.78)]">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:h-[72px] sm:px-6 lg:px-8">
          {/* Left: Brand Logo */}
          <a
            href="#portal-hero"
            onClick={(e) => {
              e.preventDefault();
              scrollToSection('hero');
            }}
            className="flex shrink-0 items-center gap-2.5 whitespace-nowrap group"
          >
            {!navCrestFailed ? (
              <img
                src={WEBSITE_THEME.brandCrestUrl}
                alt="AetherKnight Crest"
                referrerPolicy="no-referrer"
                onError={() => setNavCrestFailed(true)}
                className="h-9 w-auto object-contain drop-shadow-[0_2px_10px_rgba(212,169,87,0.45)]"
              />
            ) : (
              <div className="flex h-8 w-8 items-center justify-center rounded-md border border-[#c59b4d]/60 bg-gradient-to-b from-[#231910] to-[#0e0b08]">
                <Swords className="h-4 w-4 text-[#e2bd70]" aria-hidden="true" />
              </div>
            )}
            <span className="font-display bg-gradient-to-b from-[#fff2cc] via-[#e2bd70] to-[#a6792a] bg-clip-text text-lg font-extrabold tracking-wider text-transparent sm:text-xl">
              {WEBSITE_THEME.brandName}
            </span>
          </a>

          {/* Center: Horizontal Thai Navigation Links */}
          <nav
            aria-label="เมนูหลักเว็บไซต์ AetherKnight"
            className="hidden items-center gap-7 lg:flex"
          >
            {NAV_ITEMS.map((item) => {
              const active = activeNav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => scrollToSection(item.id)}
                  className={`relative py-2 text-sm font-semibold whitespace-nowrap shrink-0 transition ${
                    active ? 'text-[#f8edd1]' : 'text-[#c2c8d6]/80 hover:text-[#f8edd1]'
                  }`}
                >
                  <span>{item.label}</span>
                  <span
                    className={`pointer-events-none absolute inset-x-0 -bottom-0.5 h-[2px] rounded-full transition-all duration-200 ${
                      active
                        ? 'bg-gradient-to-r from-[#c59b4d]/40 via-[#f2d084] to-[#c59b4d]/40 opacity-100 shadow-[0_0_10px_rgba(229,185,94,0.85)]'
                        : 'opacity-0'
                    }`}
                  />
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setRedeemModalOpen(true)}
              className="relative inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap py-2 text-sm font-semibold text-[#f2d084] transition hover:text-[#fff2c6]"
            >
              <Gift className="h-4 w-4 text-[#f2d084]" aria-hidden="true" />
              <span>กรอกไอเทมโค้ด</span>
            </button>
          </nav>

          {/* Right: 2 Ornate Metallic Buttons ("เริ่มเกม" Crimson-Gold + "เติมเงิน" Burnished Gold) */}
          <div className="flex shrink-0 items-center gap-2.5">
            <button
              type="button"
              onClick={onStartGame}
              className="relative inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-[4px] border border-[#e3be72]/85 bg-gradient-to-b from-[#a81a1a] via-[#7c0c0c] to-[#470404] px-4 py-1.5 text-xs font-extrabold text-white shadow-[0_0_22px_rgba(185,28,28,0.58),inset_0_1px_0_rgba(255,215,150,0.35)] ring-1 ring-inset ring-[#f0ce82]/30 transition hover:-translate-y-0.5 hover:brightness-110 sm:min-w-[116px] sm:px-5 sm:text-sm"
            >
              <Play className="h-3.5 w-3.5 fill-current text-[#f8d78b]" aria-hidden="true" />
              <span>เริ่มเกม</span>
            </button>

            <button
              type="button"
              onClick={() => setTopUpModalOpen(true)}
              className="relative inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-[4px] border border-[#c59b4d]/80 bg-gradient-to-b from-[#6e5222] via-[#4a3614] to-[#281c09] px-4 py-1.5 text-xs font-bold text-[#f3dfb0] shadow-[0_4px_16px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,230,175,0.28)] ring-1 ring-inset ring-[#e5c176]/25 transition hover:-translate-y-0.5 hover:brightness-110 sm:min-w-[110px] sm:px-5 sm:text-sm"
            >
              <span>เติมเงิน</span>
            </button>

            <button
              type="button"
              aria-label={mobileMenuOpen ? 'ปิดเมนูนำทาง' : 'เปิดเมนูนำทาง'}
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded border border-[#c59b4d]/35 bg-[#101624] text-[#e5c176] transition hover:border-[#e5c176] lg:hidden"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="border-t border-[#c59b4d]/20 bg-[#0b101b]/98 px-4 py-3 md:backdrop-blur-xl lg:hidden">
            <div className="flex flex-col gap-1">
              {NAV_ITEMS.map((item) => {
                const active = activeNav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => scrollToSection(item.id)}
                    className={`flex min-h-[44px] items-center justify-between rounded px-3.5 py-2 text-left text-sm font-semibold transition ${
                      active
                        ? 'border-l-2 border-[#e0b868] bg-[#161f33] text-[#f5dfaa]'
                        : 'text-[#c2c8d6]/85 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    <span>{item.label}</span>
                    <ChevronRight className="h-4 w-4 text-[#c59b4d]/70" />
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setRedeemModalOpen(true);
                }}
                className="flex min-h-[44px] items-center justify-between rounded px-3.5 py-2 text-left text-sm font-bold text-[#f2d084] transition hover:bg-white/5 hover:text-[#fff2c6]"
              >
                <span className="flex items-center gap-2">
                  <Gift className="h-4 w-4" aria-hidden="true" />
                  <span>กรอกไอเทมโค้ด</span>
                </span>
                <ChevronRight className="h-4 w-4 text-[#f2d084]/70" />
              </button>
            </div>
          </div>
        )}
      </header>

      {/* ------------------------------------------------------------------ */}
      {/* 2. Hero Section (4-Hero Split Battlefield + Golden Crest + CTA)   */}
      {/* ------------------------------------------------------------------ */}
      <section
        id="portal-hero"
        className="scroll-mt-20 relative overflow-hidden border-b border-[#c59b4d]/20 pb-24 pt-16 sm:pb-28 sm:pt-20 lg:pb-32 lg:pt-24"
        style={{ backgroundImage: WEBSITE_THEME.fallbackBackdropGradient }}
      >
        {/* Atmospheric Crimson vs Arcane Violet Sky & Castle Backdrop */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden bg-[#090d16]">
          {!backdropFailed && (
            <img
              src={WEBSITE_THEME.themeBackdropUrl}
              alt="ฉากหลังสมรภูมิ AetherKnight"
              referrerPolicy="no-referrer"
              onError={() => setBackdropFailed(true)}
              className="h-full w-full object-cover object-center opacity-35 brightness-[0.72] contrast-[1.12]"
            />
          )}
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_24%_38%,rgba(165,24,24,0.42)_0%,transparent_54%),radial-gradient(circle_at_76%_38%,rgba(126,34,206,0.38)_0%,transparent_54%)]" />
          <div className="absolute inset-0 bg-gradient-to-b from-[#090d16]/70 via-transparent to-[#0a0e17]" />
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
              <div className="absolute inset-0 bg-gradient-to-t from-[#0a0e17] via-transparent to-[#090d16]/45" />
            </div>
          ))}
        </div>

        {/* Central Dark Radial Scrim Ensuring Crisp Title Readability */}
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_54%,rgba(8,12,20,0.88)_0%,rgba(8,12,20,0.52)_42%,transparent_72%)]" />

        {/* Centered Hero Branding & Bevelled Gold CTA */}
        <div className="relative z-10 mx-auto flex max-w-4xl flex-col items-center px-4 text-center sm:px-6">
          {!crestFailed ? (
            <img
              src={WEBSITE_THEME.brandCrestUrl}
              alt={WEBSITE_THEME.brandName}
              referrerPolicy="no-referrer"
              onError={() => setCrestFailed(true)}
              className="h-28 w-auto max-w-[380px] object-contain drop-shadow-[0_14px_34px_rgba(0,0,0,0.95)] sm:h-36 sm:max-w-[480px]"
            />
          ) : (
            <h1
              className="font-display bg-gradient-to-b from-[#fff3d2] via-[#e2bc6b] to-[#9b6e24] bg-clip-text font-black tracking-wide text-transparent drop-shadow-[0_10px_28px_rgba(0,0,0,0.95)]"
              style={{ fontSize: 'clamp(2.75rem, 6.5vw, 5rem)', lineHeight: 1.05 }}
            >
              {WEBSITE_THEME.brandName}
            </h1>
          )}

          {!crestFailed && (
            <h1 className="sr-only">{WEBSITE_THEME.brandName}</h1>
          )}

          {/* Ornate Burnished-Gold CTA Button ("สมัครไอดี") */}
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3.5 sm:mt-6">
            <button
              type="button"
              onClick={() =>
                user ? scrollToSection('register') : handleOpenRegisterModal('register')
              }
              className="relative inline-flex min-h-[50px] min-w-[204px] items-center justify-center gap-2 whitespace-nowrap rounded-[4px] border border-[#f2d68d]/85 bg-gradient-to-b from-[#c79948] via-[#8f6622] to-[#54390f] px-9 py-3 text-base font-extrabold tracking-wide text-[#fff7e2] shadow-[0_12px_36px_rgba(0,0,0,0.9),0_0_26px_rgba(205,157,68,0.34),inset_0_1px_0_rgba(255,244,205,0.45)] ring-1 ring-inset ring-[#fff1bf]/30 transition hover:-translate-y-0.5 hover:brightness-110 sm:text-lg"
            >
              <span>{user ? 'ข้อมูลบัญชีสมาชิก' : 'สมัครไอดี'}</span>
            </button>

            <button
              type="button"
              onClick={() => setLauncherModalOpen(true)}
              className="inline-flex min-h-[50px] items-center gap-2 whitespace-nowrap rounded-[4px] border border-[#c59b4d]/55 bg-[#0e1422]/94 md:bg-[#0e1422]/88 px-5 py-3 text-sm font-bold text-[#e7cf98] md:backdrop-blur-md transition hover:border-[#e6c278] hover:text-white"
            >
              <Download className="h-4 w-4 text-[#e0b868]" aria-hidden="true" />
              <span>ดาวน์โหลดแพทช์</span>
            </button>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------ */}
      {/* 3. Server Status Bar (Overlapping Hero Bottom Edge - Real Data)    */}
      {/* ------------------------------------------------------------------ */}
      <section
        aria-label="สถานะเซิร์ฟเวอร์แบบเรียลไทม์"
        className="relative z-20 mx-auto -mt-12 max-w-4xl px-4 sm:px-6"
      >
        <div className="relative overflow-hidden rounded-[6px] border border-[#c59b4d]/65 bg-[#111725]/96 shadow-[0_20px_50px_rgba(0,0,0,0.9),inset_0_0_0_1px_rgba(229,191,115,0.18)] md:backdrop-blur-xl">
          <div className="grid grid-cols-1 divide-y divide-[#c59b4d]/25 md:grid-cols-3 md:divide-x md:divide-y-0">
            {/* Box 1: Real Online Players */}
            <div className="flex items-center justify-center gap-3.5 px-5 py-3.5 sm:py-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#c59b4d]/55 bg-gradient-to-b from-[#2e2414] to-[#17120c] text-[#e2bd70]">
                <UserIcon className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#d4ccb8]">ผู้เล่นกำลังออนไลน์:</p>
                <p className="font-display text-2xl font-extrabold leading-tight text-white tabular-nums">
                  {portalOverview.serverStats.onlinePlayers.toLocaleString()}
                </p>
              </div>
            </div>

            {/* Box 2: Real Total Accounts */}
            <div className="flex items-center justify-center gap-3.5 px-5 py-3.5 sm:py-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#c59b4d]/55 bg-gradient-to-b from-[#2e2414] to-[#17120c] text-[#e2bd70]">
                <Shield className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#d4ccb8]">บัญชีที่ลงทะเบียนทั้งหมด:</p>
                <p className="font-display text-2xl font-extrabold leading-tight text-white tabular-nums">
                  {portalOverview.serverStats.totalAccounts.toLocaleString()}
                </p>
              </div>
            </div>

            {/* Box 3: Live Server Status */}
            <div className="flex items-center justify-center gap-3.5 px-5 py-3.5 sm:py-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#c59b4d]/55 bg-gradient-to-b from-[#2e2414] to-[#17120c] text-[#e2bd70]">
                <Server className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#d4ccb8]">สถานะเซิฟเวอร์:</p>
                <div className="flex items-center gap-2">
                  <p
                    className={`font-display text-xl font-extrabold tracking-wide ${
                      isOnline ? 'text-emerald-400' : 'text-amber-300'
                    }`}
                  >
                    {portalOverview.serverStats.serverStatus}
                  </p>
                  <span
                    className={`h-3 w-3 shrink-0 rounded-full ${
                      isOnline
                        ? 'animate-pulse bg-emerald-400 shadow-[0_0_12px_#34d399]'
                        : 'bg-amber-400'
                    }`}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------ */}
      {/* 4. 3-Column Main Dashboard Grid                                    */}
      {/* ------------------------------------------------------------------ */}
      <section className="mx-auto max-w-7xl px-4 pb-12 pt-10 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Column 1: อันดับเลเวลสูงสุด & อันดับกิลด์ */}
          <article
            id="portal-rankings"
            className="scroll-mt-20 flex flex-col justify-between rounded-[6px] border border-[#c59b4d]/50 bg-[#0e1421] p-5 shadow-[0_16px_42px_rgba(0,0,0,0.75)] ring-1 ring-inset ring-[#c59b4d]/15"
          >
            <div>
              <div className="mb-3 flex items-center justify-between gap-2 border-b border-[#c59b4d]/20 pb-3">
                <div className="flex items-center gap-2">
                  {rankingTab === 'players' ? (
                    <Crown className="h-5 w-5 text-[#e2bd70]" aria-hidden="true" />
                  ) : (
                    <Users className="h-5 w-5 text-[#e2bd70]" aria-hidden="true" />
                  )}
                  <h2 className="text-base font-extrabold text-[#f7eed7]">
                    {rankingTab === 'players' ? 'อันดับเลเวลสูงสุด' : 'อันดับกิลด์สูงสุด'}
                  </h2>
                </div>
                <span className="text-[11px] font-medium text-[#c59b4d]/80">
                  {rankingTab === 'players' ? 'ไม่รวมบัญชี GM' : 'คลิกดูสมาชิก'}
                </span>
              </div>

              {/* Players / Guilds Tab Switcher */}
              <div className="mb-3 grid grid-cols-2 gap-1 rounded-[4px] border border-[#c59b4d]/30 bg-[#141b2a] p-1">
                <button
                  type="button"
                  onClick={() => setRankingTab('players')}
                  className={`flex items-center justify-center gap-1.5 rounded-[3px] py-1.5 text-xs font-bold transition ${
                    rankingTab === 'players'
                      ? 'bg-[#c59b4d]/25 text-[#f3dfb0] ring-1 ring-[#e0b868]/45'
                      : 'text-[#b7c0d1] hover:text-white'
                  }`}
                >
                  <Crown className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>ผู้เล่น</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRankingTab('guilds')}
                  className={`flex items-center justify-center gap-1.5 rounded-[3px] py-1.5 text-xs font-bold transition ${
                    rankingTab === 'guilds'
                      ? 'bg-[#8f1818] text-white ring-1 ring-[#e0b868]/40'
                      : 'text-[#b7c0d1] hover:text-white'
                  }`}
                >
                  <Users className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>กิลด์</span>
                </button>
              </div>

              {rankingTab === 'players' ? (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs sm:text-[13px]">
                    <thead>
                      <tr className="border-b border-[#c59b4d]/20 text-[#b7c0d1]">
                        <th className="py-2 pr-2 font-semibold">อันดับ</th>
                        <th className="py-2 pr-2 font-semibold">ผู้เล่น</th>
                        <th className="py-2 pr-2 font-semibold">Class</th>
                        <th className="py-2 text-right font-semibold">Level</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#c59b4d]/12">
                      {topFiveLeaderboard.length === 0 ? (
                        <tr>
                          <td
                            colSpan={4}
                            className="py-10 text-center text-xs leading-relaxed text-[#b7c0d1]/75"
                          >
                            ยังไม่มีข้อมูลตัวละครผู้เล่นในอันดับ
                            <br />
                            (ระบบคัดกรองบัญชี GM ออกอัตโนมัติ)
                          </td>
                        </tr>
                      ) : (
                        topFiveLeaderboard.map((row, index) => (
                          <tr key={row.entryId} className="transition hover:bg-[#161f33]/75">
                            <td className="py-2.5 pr-2 font-bold tabular-nums text-[#e7cf98]">
                              {index + 1}
                            </td>
                            <td className="max-w-[125px] truncate py-2.5 pr-2 font-semibold text-white">
                              {row.displayName}
                            </td>
                            <td className="py-2.5 pr-2 text-[#d7dfed] whitespace-nowrap">
                              <span className="inline-flex items-center gap-1.5">
                                <img
                                  src={WEBSITE_THEME.classIcons[row.characterClass]}
                                  alt={SHORT_CLASS_LABELS[row.characterClass]}
                                  referrerPolicy="no-referrer"
                                  className="h-4 w-4 shrink-0 rounded object-contain"
                                />
                                <span>{SHORT_CLASS_LABELS[row.characterClass]}</span>
                              </span>
                            </td>
                            <td className="py-2.5 text-right font-bold text-[#f3dfb0] tabular-nums">
                              Lv. {row.level}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs sm:text-[13px]">
                    <thead>
                      <tr className="border-b border-[#c59b4d]/20 text-[#b7c0d1]">
                        <th className="py-2 pr-2 font-semibold">อันดับ</th>
                        <th className="py-2 pr-2 font-semibold">กิลด์</th>
                        <th className="py-2 pr-2 font-semibold">หัวหน้ากิลด์</th>
                        <th className="py-2 text-right font-semibold">เลเวล</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#c59b4d]/12">
                      {topFiveGuilds.length === 0 ? (
                        <tr>
                          <td
                            colSpan={4}
                            className="py-10 text-center text-xs leading-relaxed text-[#b7c0d1]/75"
                          >
                            ยังไม่มีข้อมูลกิลด์ในอันดับขณะนี้
                          </td>
                        </tr>
                      ) : (
                        topFiveGuilds.map((guild, index) => (
                          <tr
                            key={guild.guildId}
                            role="button"
                            tabIndex={0}
                            onClick={() => setSelectedGuildDetail({ guild, rank: index + 1 })}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setSelectedGuildDetail({ guild, rank: index + 1 });
                              }
                            }}
                            className="cursor-pointer transition hover:bg-[#1c263d]/90 focus:bg-[#1c263d]/90 focus:outline-none"
                          >
                            <td className="py-2.5 pr-2 font-bold tabular-nums text-[#e7cf98]">
                              {index + 1}
                            </td>
                            <td className="max-w-[115px] truncate py-2.5 pr-2 font-semibold text-white">
                              {guild.name}
                            </td>
                            <td className="max-w-[110px] truncate py-2.5 pr-2 text-[#d7dfed]">
                              {guild.leaderName}
                            </td>
                            <td className="py-2.5 text-right font-bold text-[#f3dfb0] tabular-nums whitespace-nowrap">
                              Lv. {guild.level}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setLeaderboardModalOpen(true)}
              className="mt-4 flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-[4px] border border-[#c59b4d]/40 bg-[#141c2d] px-4 py-2 text-xs font-bold text-[#e7cf98] transition hover:border-[#e0b868] hover:bg-[#1c263d] hover:text-white"
            >
              <span>
                {rankingTab === 'players'
                  ? `ดูอันดับทั้งหมด (${portalOverview.leaderboard.length.toLocaleString()} ตัวละคร)`
                  : `ดูอันดับกิลด์ทั้งหมด (${(portalOverview.guildRankings ?? []).length.toLocaleString()} กิลด์)`}
              </span>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </article>

          {/* Column 2: การอัพเดท */}
          <article
            id="portal-updates"
            className="scroll-mt-20 flex flex-col rounded-[6px] border border-[#c59b4d]/50 bg-[#0e1421] p-5 shadow-[0_16px_42px_rgba(0,0,0,0.75)] ring-1 ring-inset ring-[#c59b4d]/15"
          >
            <div className="mb-3.5 flex items-center justify-between gap-2 border-b border-[#c59b4d]/20 pb-3">
              <div className="flex items-center gap-2">
                <Bell className="h-5 w-5 text-[#e2bd70]" aria-hidden="true" />
                <h2 className="text-base font-extrabold text-[#f7eed7]">การอัพเดท</h2>
              </div>
              <span className="text-[11px] font-medium text-[#c59b4d]/80">
                {portalOverview.serverStats.patchVersion}
              </span>
            </div>

            <div className="flex flex-1 flex-col gap-3">
              {latestNews.map((item) => {
                const thumbBroken = Boolean(failedThumbIds[item.id]);
                const categoryLabel =
                  item.category === 'patch'
                    ? 'อัปเดตแพทช์'
                    : item.category === 'event'
                      ? 'ระบบกิจกรรม'
                      : 'ประกาศล่าสุด';
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedNews(item)}
                    className="group flex items-center gap-3.5 rounded-[5px] border border-[#c59b4d]/30 bg-[#141b2a] p-2.5 text-left transition hover:border-[#e0b868] hover:bg-[#1a2336]"
                  >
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
                      <h3 className="mt-1 line-clamp-2 text-xs font-bold leading-snug text-[#f5efe0] group-hover:text-white sm:text-[13px]">
                        {item.title}
                      </h3>
                      <p className="mt-1 line-clamp-1 text-[11px] text-[#a7b2c7]">
                        {item.summary}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </article>

          {/* Column 3: ห้องสมุด (2x2 Centered Icon Cards Matching Mockup) */}
          <article
            id="portal-library"
            className="scroll-mt-20 flex flex-col rounded-[6px] border border-[#c59b4d]/50 bg-[#0e1421] p-5 shadow-[0_16px_42px_rgba(0,0,0,0.75)] ring-1 ring-inset ring-[#c59b4d]/15"
          >
            <div className="mb-3.5 flex items-center gap-2 border-b border-[#c59b4d]/20 pb-3">
              <BookOpen className="h-5 w-5 text-[#e2bd70]" aria-hidden="true" />
              <h2 className="text-base font-extrabold text-[#f7eed7]">ห้องสมุด</h2>
            </div>

            <div className="grid flex-1 grid-cols-2 gap-3">
              {guidesGrid.map((guide) => (
                <button
                  key={guide.id}
                  type="button"
                  onClick={() => {
                    setActiveGuideId(guide.id);
                    setLibraryModalOpen(true);
                  }}
                  className="group flex min-h-[108px] flex-col items-center justify-center gap-2 rounded-[5px] border border-[#c59b4d]/35 bg-[#141b2a] p-3 text-center transition hover:-translate-y-0.5 hover:border-[#e0b868] hover:bg-[#1a2336]"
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
        </div>
      </section>

      {/* ------------------------------------------------------------------ */}
      {/* 5. Account Registration / Member Vault & 4 Classes Showcase        */}
      {/* ------------------------------------------------------------------ */}
      <section
        id="portal-register"
        className="scroll-mt-20 border-t border-[#c59b4d]/20 bg-gradient-to-b from-[#0b101b] to-[#080b13] py-12"
      >
        <div className="mx-auto grid max-w-7xl grid-cols-1 gap-8 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
          {/* Left: Account Form or Signed-In Member Summary */}
          <div className="rounded-[6px] border border-[#c59b4d]/45 bg-[#0e1421] p-6 shadow-[0_18px_46px_rgba(0,0,0,0.75)] ring-1 ring-inset ring-[#c59b4d]/12 lg:col-span-6">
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
                          ? 'bg-gradient-to-b from-[#a81a1a] to-[#5e0808] text-white'
                          : 'text-[#b7c0d1] hover:text-white'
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
                        onClick={onStartGame}
                        className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-[4px] border border-[#e3be72]/80 bg-gradient-to-b from-[#a81a1a] via-[#7c0c0c] to-[#470404] px-4 py-2 text-xs font-extrabold text-white transition hover:brightness-110"
                      >
                        <Play className="h-3.5 w-3.5 fill-current text-[#f8d78b]" />
                        <span>เริ่มเกมทันที</span>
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
                        onClick={onStartGame}
                        className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-[4px] border border-[#e3be72]/80 bg-gradient-to-b from-[#a81a1a] via-[#7c0c0c] to-[#470404] px-5 py-2.5 text-sm font-extrabold text-white shadow-[0_0_22px_rgba(185,28,28,0.5)] transition hover:brightness-110"
                      >
                        <Play className="h-4 w-4 fill-current text-[#f8d78b]" />
                        <span>เริ่มเกมเต็มจอทันที</span>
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
                  <div className="border-t border-[#c59b4d]/20 pt-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        disabled={seedingPortal}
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
                      {seedNotice && <span className="text-xs text-emerald-300">{seedNotice}</span>}
                    </div>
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
                        setInlineError(null);
                        setInlineSuccess(null);
                      }}
                      className={`rounded-[3px] px-3 py-1.5 text-xs font-bold transition ${
                        inlineTab === 'register'
                          ? 'bg-[#8f1818] text-white'
                          : 'text-[#b7c0d1] hover:text-white'
                      }`}
                    >
                      สมัครใหม่
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setInlineTab('login');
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
                  {inlineTab === 'register' ? (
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

                  <div className={inlineTab === 'register' ? 'grid grid-cols-1 gap-3 sm:grid-cols-2' : ''}>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#d4ccb8]">
                        รหัสผ่าน
                      </label>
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

                  <div className="flex flex-col gap-2.5 pt-1 sm:flex-row">
                    <button
                      type="submit"
                      disabled={authBusy}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-[4px] border border-[#e3be72]/80 bg-gradient-to-b from-[#a81a1a] via-[#7c0c0c] to-[#470404] px-5 py-2.5 text-sm font-extrabold text-white shadow-[0_0_20px_rgba(185,28,28,0.45)] transition hover:brightness-110 disabled:opacity-60"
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
                </form>
              </div>
            )}
          </div>

          {/* Right: 4 Playable Classes Overview */}
          <div className="flex flex-col justify-between rounded-[6px] border border-[#c59b4d]/45 bg-[#0e1421] p-6 ring-1 ring-inset ring-[#c59b4d]/12 lg:col-span-6">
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
                onClick={onStartGame}
                className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[4px] border border-[#e3be72]/80 bg-gradient-to-b from-[#a81a1a] via-[#7c0c0c] to-[#470404] px-4 py-2 text-xs font-extrabold text-white shadow-[0_0_20px_rgba(185,28,28,0.5)] transition hover:brightness-110"
              >
                <Play className="h-3.5 w-3.5 fill-current text-[#f8d78b]" />
                <span>เริ่มเกมเลย</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------ */}
      {/* 5.5 Recommended Device Specs (Mobile & PC/Mac)                     */}
      {/* ------------------------------------------------------------------ */}
      <section
        id="portal-specs"
        aria-label="สเปคอุปกรณ์ที่แนะนำ"
        className="scroll-mt-20 mx-auto max-w-7xl px-4 pb-12 sm:px-6 lg:px-8"
      >
        <div className="rounded-[6px] border border-[#c59b4d]/45 bg-[#0e1421] p-5 shadow-[0_16px_42px_rgba(0,0,0,0.72)] ring-1 ring-inset ring-[#c59b4d]/12 sm:p-6">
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

      {/* ------------------------------------------------------------------ */}
      {/* 6. Footer (Clean Mockup Match)                                     */}
      {/* ------------------------------------------------------------------ */}
      <footer className="border-t border-[#c59b4d]/20 bg-[#070a12] py-5 text-xs text-[#9ca7ba]">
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
        onStartGame={onStartGame}
        onSignOut={onSignOut}
        onRedeemCodeSuccess={onRedeemCodeSuccess}
      />

      {TOPUP_ENABLED ? (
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
      )}

      <FullLeaderboardModal
        open={leaderboardModalOpen}
        onClose={() => setLeaderboardModalOpen(false)}
        entries={portalOverview.leaderboard}
        guilds={portalOverview.guildRankings ?? []}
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
        onStartGame={onStartGame}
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
        onLaunchGameFullscreen={onStartGame}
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
