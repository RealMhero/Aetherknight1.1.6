import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Clock,
  Crown,
  Loader2,
  RefreshCw,
  Server,
  Shield,
  Swords,
  Trophy,
  User as UserIcon,
  Users,
} from 'lucide-react';
import { WEBSITE_THEME } from '../../config/websiteTheme';
import { GAME_SERVER_URL } from '../../config/gameServerConfig';
import { pickText, useLanguage } from '../../config/i18n';
import {
  clearLegacyLeaderboardCaches,
  CORE_CLASS_ORDER,
  createEmptyLeaderboardData,
  fetchDashboardStats,
  fetchDashboardSummary,
  fetchServerStatus,
  formatThaiTimestamp,
  groupLevelsByClass,
  isExcludedCharacterName,
  isRawUidString,
  isTeamGuildName,
  SERVER_STATUS_POLL_MS,
  SHARED_DASHBOARD_VIEW_KEY,
  subscribeDashboardUpdates,
  type CoreClassKey,
  type LeaderboardDashboardData,
  type LeaderboardPlayerRow,
} from '../../firebase/aetherknightDashboardApi';

export interface LeaderboardDashboardSectionProps {
  viewKey?: string;
}

export const LeaderboardDashboardSection: React.FC<LeaderboardDashboardSectionProps> = ({
  viewKey = SHARED_DASHBOARD_VIEW_KEY,
}) => {
  const [lang] = useLanguage();
  const isEn = lang === 'en';
  const [data, setData] = useState<LeaderboardDashboardData>(() => createEmptyLeaderboardData());
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Realtime online count & server status (polled every 20s)
  const [realtimeOnline, setRealtimeOnline] = useState<number | null>(null);
  const [realtimeStatus, setRealtimeStatus] = useState<'ONLINE' | 'OFFLINE' | null>(null);

  // Selected tab strictly for the 4 core classes: Knight, Elf, Mage, Assassin
  const [selectedClassKey, setSelectedClassKey] = useState<CoreClassKey>(CORE_CLASS_ORDER[0]);
  const selectedClassKeyRef = useRef<CoreClassKey>(selectedClassKey);
  selectedClassKeyRef.current = selectedClassKey;
  const [classFilteredRankings, setClassFilteredRankings] = useState<LeaderboardPlayerRow[] | null>(
    null,
  );
  const [classFilterLoading, setClassFilterLoading] = useState<boolean>(false);

  const loadClassFilterStats = useCallback(async (classKey: CoreClassKey) => {
    setClassFilterLoading(true);
    try {
      const stats = await fetchDashboardStats(GAME_SERVER_URL, classKey.toLowerCase(), 20);
      if (stats.ok) {
        if (selectedClassKeyRef.current === classKey) {
          setClassFilteredRankings(stats.rankings);
        }
        setData((prev) => ({
          ...prev,
          byClassCounts: {
            Knight: stats.byClass.Knight.count,
            Elf: stats.byClass.Elf.count,
            Mage: stats.byClass.Mage.count,
            Assassin: stats.byClass.Assassin.count,
          },
          byClass: {
            ...prev.byClass,
            [classKey]: stats.rankings,
          },
        }));
      }
    } finally {
      setClassFilterLoading(false);
    }
  }, []);

  const handleSelectClassFilter = useCallback(
    (classKey: CoreClassKey) => {
      selectedClassKeyRef.current = classKey;
      setSelectedClassKey(classKey);
      void loadClassFilterStats(classKey);
    },
    [loadClassFilterStats],
  );

  const loadData = useCallback(
    async (force: boolean) => {
      if (force) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      clearLegacyLeaderboardCaches();
      const targetClassKey = selectedClassKeyRef.current;
      try {
        const [result, classStats] = await Promise.all([
          fetchDashboardSummary({ force, viewKey }),
          fetchDashboardStats(GAME_SERVER_URL, targetClassKey.toLowerCase(), 20),
        ]);
        setData(result.data);
        setUpdatedAt(result.updatedAt);
        setErrorMessage(result.errorMessage);
        if (classStats.ok && selectedClassKeyRef.current === targetClassKey) {
          setClassFilteredRankings(classStats.rankings);
        }
        if (result.data.overview.onlinePlayers !== null) {
          setRealtimeOnline(result.data.overview.onlinePlayers);
        }
        if (result.data.overview.serverStatus !== null) {
          setRealtimeStatus(result.data.overview.serverStatus);
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [viewKey],
  );

  useEffect(() => {
    void loadData(false);
    const unsub = subscribeDashboardUpdates((res) => {
      setData(res.data);
      setUpdatedAt(res.updatedAt);
      setClassFilteredRankings(res.data.byClass[selectedClassKeyRef.current] ?? null);
      if (res.data.overview.onlinePlayers !== null) {
        setRealtimeOnline(res.data.overview.onlinePlayers);
      }
      if (res.data.overview.serverStatus !== null) {
        setRealtimeStatus(res.data.overview.serverStatus);
      }
    });
    return () => unsub();
  }, [loadData]);

  // Poll realtime server status & online count every 20s
  useEffect(() => {
    let active = true;
    let inFlight = false;

    const pollStatus = () => {
      if (inFlight || (typeof document !== 'undefined' && document.visibilityState !== 'visible')) {
        return;
      }
      inFlight = true;
      void fetchServerStatus()
        .then((res) => {
          if (!active) return;
          setRealtimeOnline(res.onlinePlayers);
          setRealtimeStatus(res.serverStatus);
        })
        .finally(() => {
          inFlight = false;
        });
    };

    pollStatus();
    const intervalId = window.setInterval(pollStatus, SERVER_STATUS_POLL_MS);
    const onVisChange = () => {
      if (document.visibilityState === 'visible') {
        pollStatus();
      }
    };
    document.addEventListener('visibilitychange', onVisChange);

    return () => {
      active = false;
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, []);

  const resolvedLevelLeaderboard = useMemo(
    () =>
      data.levelLeaderboard
        .filter((row) => !isExcludedCharacterName(row.name) && !isTeamGuildName(row.guildName))
        .sort((a, b) => (b.level !== a.level ? b.level - a.level : (b.exp ?? 0) - (a.exp ?? 0)))
        .map((row, idx) => ({ ...row, rank: idx + 1 })),
    [data.levelLeaderboard],
  );

  const resolvedGuildLeaderboard = useMemo(
    () =>
      data.guildLeaderboard
        .filter(
          (g) =>
            !isTeamGuildName(g.name) &&
            !isExcludedCharacterName(g.leaderName) &&
            !isTeamGuildName(g.leaderName),
        )
        .sort((a, b) => {
          const lvA = a.level ?? -1;
          const lvB = b.level ?? -1;
          if (lvB !== lvA) return lvB - lvA;
          const memA = a.memberCount ?? -1;
          const memB = b.memberCount ?? -1;
          if (memB !== memA) return memB - memA;
          return (b.totalPower ?? 0) - (a.totalPower ?? 0);
        })
        .map((g, idx) => ({ ...g, rank: idx + 1 })),
    [data.guildLeaderboard],
  );

  const filteredByClass = useMemo(() => {
    const out: Record<CoreClassKey, typeof data.levelLeaderboard> = {
      Knight: [],
      Elf: [],
      Mage: [],
      Assassin: [],
    };
    for (const key of CORE_CLASS_ORDER) {
      out[key] = (data.byClass[key] ?? [])
        .filter((row) => !isExcludedCharacterName(row.name) && !isTeamGuildName(row.guildName))
        .map((row, idx) => ({ ...row, rank: idx + 1 }));
    }
    return out;
  }, [data.byClass]);

  const classGroups = useMemo(
    () => groupLevelsByClass(resolvedLevelLeaderboard, filteredByClass),
    [resolvedLevelLeaderboard, filteredByClass],
  );

  useEffect(() => {
    if (classGroups.length === 0) return;
    if (!classGroups.some((g) => g.classKey === selectedClassKey)) {
      setSelectedClassKey(classGroups[0].classKey);
    }
  }, [classGroups, selectedClassKey]);

  const activeClassGroup = useMemo(() => {
    const base = classGroups.find((g) => g.classKey === selectedClassKey) ?? classGroups[0] ?? null;
    if (!base) return null;
    if (classFilteredRankings !== null) {
      const filtered = classFilteredRankings
        .filter((row) => !isExcludedCharacterName(row.name) && !isTeamGuildName(row.guildName))
        .map((row, idx) => ({ ...row, rank: idx + 1 }));
      return { ...base, rows: filtered };
    }
    return base;
  }, [classFilteredRankings, classGroups, selectedClassKey]);

  const resolvedStatus = realtimeStatus ?? data.overview.serverStatus ?? 'OFFLINE';
  const resolvedOnline = realtimeOnline ?? data.overview.onlinePlayers ?? (loading ? null : 0);
  const resolvedAccounts = data.overview.totalAccounts ?? (loading ? null : 0);
  const resolvedCharacters = data.overview.totalCharacters ?? (loading ? null : 0);
  const resolvedGuilds = data.overview.totalGuilds ?? (loading ? null : 0);

  // Top Level from summary.maxLevel + topCharacterName/topCharacterClass (fallback to rankings[0])
  const topFilteredPlayer = resolvedLevelLeaderboard[0] ?? null;
  const resolvedTopLevel =
    data.overview.topLevel !== null
      ? data.overview.topLevel
      : topFilteredPlayer
        ? topFilteredPlayer.level
        : loading
          ? null
          : 0;
  const rawTopName = data.overview.topPlayerName ?? topFilteredPlayer?.name ?? null;
  const resolvedTopLevelName =
    rawTopName && rawTopName !== '-' && !isRawUidString(rawTopName) ? rawTopName : null;
  const resolvedTopLevelClass =
    data.overview.topCharacterClass ?? topFilteredPlayer?.className ?? null;

  const topFilteredGuild = resolvedGuildLeaderboard[0] ?? null;
  const resolvedTopGuildLevel =
    topFilteredGuild?.level ?? data.overview.topGuildLevel ?? (loading ? null : 0);
  const resolvedTopGuildName = topFilteredGuild?.name ?? data.overview.topGuildName ?? null;

  const resolvedPatch = data.overview.patchVersion ?? null;
  const isOnline = resolvedStatus === 'ONLINE';

  const formatMetric = (value: number | null): string => {
    if (value === null) return '-';
    return value.toLocaleString(isEn ? 'en-US' : 'th-TH');
  };

  return (
    <div id="portal-rankings" className="scroll-mt-24 space-y-6">
      {/* Header + Live Update Bar */}
      <div className="frost-ornate-card relative overflow-hidden p-5 sm:p-6">
        <span className="pointer-events-none absolute left-2 top-2 h-4 w-4 border-l-2 border-t-2 border-[#f2d38a]/80" />
        <span className="pointer-events-none absolute right-2 top-2 h-4 w-4 border-r-2 border-t-2 border-[#f2d38a]/80" />
        <span className="pointer-events-none absolute bottom-2 left-2 h-4 w-4 border-b-2 border-l-2 border-[#f2d38a]/80" />
        <span className="pointer-events-none absolute bottom-2 right-2 h-4 w-4 border-b-2 border-r-2 border-[#f2d38a]/80" />

        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#d4af5f]/60 bg-gradient-to-b from-[#173354] to-[#0a192b] text-[#f2d38a]">
              <Trophy className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-[#f7eed7] sm:text-xl">
                {pickText(lang, 'แดชบอร์ด & อันดับเซิร์ฟเวอร์', 'Server Dashboard & Rankings')}
              </h2>
              <p className="text-xs text-[#9ec5e6]">
                {pickText(
                  lang,
                  'ภาพรวมเซิร์ฟเวอร์ อันดับตัวละคร 4 อาชีพ และอันดับกิลด์แบบเรียลไทม์',
                  'Real-time server overview, 4-class rankings, and guild leaderboard',
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[4px] border border-[#7dd3fc]/25 bg-[#0a182b]/90 px-3.5 py-2 text-xs text-[#dcebfa]">
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <Clock className="h-3.5 w-3.5 text-[#f2d38a]" aria-hidden="true" />
                <span className="text-[#9ec5e6]">{pickText(lang, 'อัปเดตล่าสุด:', 'Updated:')}</span>
                <strong className="font-semibold text-white tabular-nums">
                  {formatThaiTimestamp(updatedAt)}
                </strong>
              </span>
            </div>

            <button
              type="button"
              onClick={() => void loadData(true)}
              disabled={loading || refreshing}
              className="inline-flex min-h-[34px] items-center justify-center gap-1.5 whitespace-nowrap rounded-[4px] border border-[#d4af5f]/50 bg-[#11263f] px-3 py-1 text-[11px] font-bold text-[#f2d38a] transition hover:border-[#f2d38a] hover:bg-[#193556] hover:text-white disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3 w-3 ${refreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>
                {refreshing
                  ? pickText(lang, 'กำลังรีเฟรช...', 'Refreshing...')
                  : pickText(lang, 'รีเฟรชทันที', 'Refresh')}
              </span>
            </button>
          </div>
        </div>

        {errorMessage && (
          <div className="mt-4 flex items-center gap-2.5 rounded-[4px] border border-amber-400/45 bg-amber-950/35 px-3.5 py-2.5 text-xs text-amber-100">
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
            <p className="font-medium">{errorMessage}</p>
          </div>
        )}
      </div>

      {/* 1. ภาพรวมเซิร์ฟเวอร์ / สมาชิก */}
      <section aria-label="ภาพรวมเซิร์ฟเวอร์และสมาชิก" className="frost-ornate-card p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[#c59b4d]/20 pb-3">
          <div className="flex items-center gap-2">
            <Server className="h-5 w-5 text-[#e2bd70]" aria-hidden="true" />
            <h3 className="text-base font-extrabold text-[#f7eed7]">
              {pickText(lang, 'ภาพรวมเซิร์ฟเวอร์ / สมาชิก', 'Server Overview & Members')}
            </h3>
          </div>
          {resolvedPatch && (
            <span className="text-[11px] font-semibold text-[#9ec5e6]">
              {pickText(lang, 'เวอร์ชัน:', 'Version:')} {resolvedPatch}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex items-center gap-3.5 rounded-[5px] border border-[#d4af5f]/30 bg-[#0b1c30]/85 px-4 py-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#d4af5f]/50 bg-[#122a47] text-[#f2d38a]">
              <Server className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-xs text-[#9ec5e6]">{pickText(lang, 'สถานะเซิร์ฟเวอร์', 'Server Status')}</p>
              <div className="mt-0.5 flex items-center gap-2">
                <p
                  className={`font-display text-lg font-extrabold tracking-wide ${
                    isOnline ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {resolvedStatus}
                </p>
                <span
                  className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                    isOnline
                      ? 'animate-pulse bg-emerald-400 shadow-[0_0_10px_#34d399]'
                      : 'bg-rose-400'
                  }`}
                />
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3.5 rounded-[5px] border border-[#7dd3fc]/25 bg-[#0b1c30]/85 px-4 py-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#7dd3fc]/45 bg-[#122a47] text-[#7dd3fc]">
              <UserIcon className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-xs text-[#9ec5e6]">
                {pickText(lang, 'ผู้เล่นที่กำลังออนไลน์ (เรียลไทม์)', 'Online Players (Live)')}
              </p>
              <p className="mt-0.5 font-display text-2xl font-extrabold leading-tight text-white tabular-nums">
                {formatMetric(resolvedOnline)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3.5 rounded-[5px] border border-[#d4af5f]/30 bg-[#0b1c30]/85 px-4 py-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#d4af5f]/45 bg-[#2a2113] text-[#e2bd70]">
              <Shield className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-xs text-[#9ec5e6]">
                {pickText(lang, 'จำนวนบัญชีที่ลงทะเบียน', 'Registered Accounts')}
              </p>
              <p className="mt-0.5 font-display text-2xl font-extrabold leading-tight text-white tabular-nums">
                {formatMetric(resolvedAccounts)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3.5 rounded-[5px] border border-[#7dd3fc]/25 bg-[#0b1c30]/85 px-4 py-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#7dd3fc]/45 bg-[#122a47] text-[#f2d38a]">
              <Users className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-xs text-[#9ec5e6]">
                {pickText(lang, 'จำนวนตัวละคร / กิลด์', 'Characters / Guilds')}
              </p>
              <p className="mt-0.5 font-display text-xl font-extrabold leading-tight text-white tabular-nums">
                {formatMetric(resolvedCharacters)}
                <span className="mx-1.5 text-sm font-normal text-[#7dd3fc]/70">/</span>
                {formatMetric(resolvedGuilds)}
              </p>
            </div>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex items-center gap-3.5 rounded-[5px] border border-[#d4af5f]/30 bg-[#0b1c30]/85 px-4 py-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#d4af5f]/45 bg-[#2a2113] text-[#ffd86b]">
              <Crown className="h-4.5 w-4.5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-xs text-[#9ec5e6]">{pickText(lang, 'เลเวลสูงสุด', 'Top Level')}</p>
              {resolvedTopLevel === null ? (
                <p className="mt-0.5 text-base font-extrabold text-[#d4ccb8]">-</p>
              ) : resolvedTopLevel === 0 && !resolvedTopLevelName ? (
                <p className="mt-0.5 text-base font-extrabold text-[#f3dfb0] tabular-nums">
                  0 <span className="mx-1 text-[#7dd3fc]/60">/</span> -
                </p>
              ) : (
                <p className="mt-0.5 truncate text-base font-extrabold text-[#f3dfb0] tabular-nums">
                  Lv. {resolvedTopLevel.toLocaleString('th-TH')}
                  <span className="ml-2 text-xs font-semibold text-white">
                    {resolvedTopLevelName
                      ? `${resolvedTopLevelName}${resolvedTopLevelClass ? ` (${resolvedTopLevelClass})` : ''}`
                      : '-'}
                  </span>
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3.5 rounded-[5px] border border-[#7dd3fc]/25 bg-[#0b1c30]/85 px-4 py-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#7dd3fc]/45 bg-[#122a47] text-[#7dd3fc]">
              <Trophy className="h-4.5 w-4.5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-xs text-[#9ec5e6]">{pickText(lang, 'เลเวลกิลด์สูงสุด', 'Top Guild Level')}</p>
              {resolvedTopGuildLevel === null ? (
                <p className="mt-0.5 text-base font-extrabold text-[#d4ccb8]">-</p>
              ) : resolvedTopGuildLevel === 0 && !resolvedTopGuildName ? (
                <p className="mt-0.5 text-base font-extrabold text-[#e0f2fe] tabular-nums">
                  0 <span className="mx-1 text-[#7dd3fc]/60">/</span> -
                </p>
              ) : (
                <p className="mt-0.5 truncate text-base font-extrabold text-[#e0f2fe] tabular-nums">
                  Lv. {resolvedTopGuildLevel.toLocaleString('th-TH')}
                  <span className="ml-2 text-xs font-semibold text-white">
                    {resolvedTopGuildName || '-'}
                  </span>
                </p>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 2 & 3. Overall Level Leaderboard + Guild Leaderboard */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* 2. อันดับเลเวลสูงสุด (ตารางรวม) */}
        <article className="frost-ornate-card flex flex-col p-5">
          <div className="mb-3 flex items-center justify-between gap-2 border-b border-[#c59b4d]/20 pb-3">
            <div className="flex items-center gap-2">
              <Crown className="h-5 w-5 text-[#e2bd70]" aria-hidden="true" />
              <h3 className="text-base font-extrabold text-[#f7eed7]">
                {pickText(lang, 'อันดับเลเวลสูงสุด (ตารางรวม)', 'Top Level Ranking (Overall)')}
              </h3>
            </div>
            <span className="text-[11px] font-medium text-[#9ec5e6] tabular-nums">
              {resolvedLevelLeaderboard.length.toLocaleString(isEn ? 'en-US' : 'th-TH')}{' '}
              {pickText(lang, 'อันดับ', 'entries')}
            </span>
          </div>

          {loading ? (
            <div className="flex min-h-[200px] items-center justify-center gap-2.5 text-xs text-[#9ec5e6]">
              <Loader2 className="h-5 w-5 animate-spin text-[#f2d38a]" aria-hidden="true" />
              <span>{pickText(lang, 'กำลังโหลดอันดับเลเวล...', 'Loading level rankings...')}</span>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs sm:text-[13px]">
                <thead>
                  <tr className="border-b border-[#c59b4d]/20 text-[#9ec5e6]">
                    <th className="py-2 pr-2 font-semibold">{pickText(lang, 'อันดับ', 'Rank')}</th>
                    <th className="py-2 pr-2 font-semibold">{pickText(lang, 'ชื่อตัวละคร', 'Character')}</th>
                    <th className="py-2 pr-2 font-semibold">{pickText(lang, 'อาชีพ', 'Class')}</th>
                    <th className="py-2 pr-2 font-semibold">{pickText(lang, 'กิลด์', 'Guild')}</th>
                    <th className="py-2 text-right font-semibold">{pickText(lang, 'เลเวล', 'Level')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#c59b4d]/12">
                  {resolvedLevelLeaderboard.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="py-12 text-center text-xs leading-relaxed text-[#b7c0d1]/80"
                      >
                        ไม่มีข้อมูลอันดับตัวละครในขณะนี้
                      </td>
                    </tr>
                  ) : (
                    resolvedLevelLeaderboard.map((row, idx) => (
                      <tr key={`${row.entryId}_${idx}`} className="transition hover:bg-[#142a45]/70">
                        <td className="py-2.5 pr-2 font-bold tabular-nums">
                          <span
                            className={
                              row.rank === 1
                                ? 'text-[#ffd86b]'
                                : row.rank === 2
                                  ? 'text-[#dce8f7]'
                                  : row.rank === 3
                                    ? 'text-[#e0a26b]'
                                    : 'text-[#e7cf98]'
                            }
                          >
                            #{row.rank}
                          </span>
                        </td>
                        <td className="max-w-[140px] truncate py-2.5 pr-2 font-semibold text-white">
                          {row.name}
                        </td>
                        <td className="whitespace-nowrap py-2.5 pr-2 text-[#d7dfed]">
                          <span className="inline-flex items-center gap-1.5">
                            {WEBSITE_THEME.classIcons[row.characterClass] && (
                              <img
                                src={WEBSITE_THEME.classIcons[row.characterClass]}
                                alt={row.className}
                                referrerPolicy="no-referrer"
                                className="h-4 w-4 shrink-0 rounded object-contain"
                              />
                            )}
                            <span>{row.className || row.classGroup}</span>
                          </span>
                        </td>
                        <td className="max-w-[110px] truncate py-2.5 pr-2 text-[#9ec5e6]">
                          {row.guildName || '-'}
                        </td>
                        <td className="whitespace-nowrap py-2.5 text-right font-bold text-[#f3dfb0] tabular-nums">
                          Lv. {row.level.toLocaleString('th-TH')}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </article>

        {/* 3. ตารางอันดับกิลด์ (แสดงเลเวลกิลด์จริง) */}
        <article className="frost-ornate-card flex flex-col p-5">
          <div className="mb-3 flex items-center justify-between gap-2 border-b border-[#c59b4d]/20 pb-3">
            <div className="flex items-center gap-2">
              <Users className="h-5 w-5 text-[#7dd3fc]" aria-hidden="true" />
              <h3 className="text-base font-extrabold text-[#f7eed7]">
                {pickText(lang, 'ตารางอันดับกิลด์', 'Guild Ranking')}
              </h3>
            </div>
            <span className="text-[11px] font-medium text-[#9ec5e6] tabular-nums">
              {resolvedGuildLeaderboard.length.toLocaleString(isEn ? 'en-US' : 'th-TH')}{' '}
              {pickText(lang, 'กิลด์', 'guilds')}
            </span>
          </div>

          {loading ? (
            <div className="flex min-h-[200px] items-center justify-center gap-2.5 text-xs text-[#9ec5e6]">
              <Loader2 className="h-5 w-5 animate-spin text-[#7dd3fc]" aria-hidden="true" />
              <span>{pickText(lang, 'กำลังโหลดอันดับกิลด์...', 'Loading guild rankings...')}</span>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs sm:text-[13px]">
                <thead>
                  <tr className="border-b border-[#c59b4d]/20 text-[#9ec5e6]">
                    <th className="py-2 pr-2 font-semibold">{pickText(lang, 'อันดับ', 'Rank')}</th>
                    <th className="py-2 pr-2 font-semibold">{pickText(lang, 'ชื่อกิลด์', 'Guild')}</th>
                    <th className="py-2 pr-2 font-semibold">{pickText(lang, 'หัวหน้ากิลด์', 'Leader')}</th>
                    <th className="py-2 pr-2 text-right font-semibold">{pickText(lang, 'สมาชิก', 'Members')}</th>
                    <th className="py-2 text-right font-semibold">{pickText(lang, 'เลเวลกิลด์', 'Guild Lv.')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#c59b4d]/12">
                  {resolvedGuildLeaderboard.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="py-12 text-center text-xs leading-relaxed text-[#b7c0d1]/80"
                      >
                        ไม่มีข้อมูลอันดับกิลด์ในขณะนี้
                      </td>
                    </tr>
                  ) : (
                    resolvedGuildLeaderboard.map((guild, idx) => (
                      <tr key={`${guild.guildId}_${idx}`} className="transition hover:bg-[#142a45]/70">
                        <td className="py-2.5 pr-2 font-bold tabular-nums">
                          <span
                            className={
                              guild.rank === 1
                                ? 'text-[#ffd86b]'
                                : guild.rank === 2
                                  ? 'text-[#dce8f7]'
                                  : guild.rank === 3
                                    ? 'text-[#e0a26b]'
                                    : 'text-[#e7cf98]'
                            }
                          >
                            #{guild.rank}
                          </span>
                        </td>
                        <td className="max-w-[140px] truncate py-2.5 pr-2 font-semibold text-white">
                          {guild.name}
                        </td>
                        <td className="max-w-[120px] truncate py-2.5 pr-2 text-[#d7dfed]">
                          {guild.leaderName || '-'}
                        </td>
                        <td className="whitespace-nowrap py-2.5 pr-2 text-right text-[#9ec5e6] tabular-nums">
                          {guild.memberCount !== null
                            ? guild.memberCount.toLocaleString('th-TH')
                            : '-'}
                        </td>
                        <td className="whitespace-nowrap py-2.5 text-right font-bold text-[#f3dfb0] tabular-nums">
                          {guild.level !== null
                            ? `Lv. ${guild.level.toLocaleString('th-TH')}`
                            : '-'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </article>
      </div>

      {/* 4. อันดับเลเวลแยกเฉพาะ 4 อาชีพ (Knight, Elf, Mage, Assassin) */}
      <article className="frost-ornate-card flex flex-col p-5">
        <div className="mb-4 flex flex-col gap-3 border-b border-[#c59b4d]/20 pb-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Swords className="h-5 w-5 text-[#f2d38a]" aria-hidden="true" />
            <div>
              <h3 className="text-base font-extrabold text-[#f7eed7]">
                อันดับเลเวลแยกแต่ละอาชีพ
              </h3>
              <p className="text-[11px] text-[#9ec5e6]">
                แยกเฉพาะ 4 สายอาชีพ Knight, Elf, Mage และ Assassin เรียงเลเวลจากมากไปน้อย
              </p>
            </div>
          </div>

          <div
            role="tablist"
            aria-label="เลือกสายอาชีพ"
            className="flex flex-wrap items-center gap-1.5"
          >
            {classGroups.map((group) => {
              const active = activeClassGroup?.classKey === group.classKey;
              return (
                <button
                  key={group.classKey}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleSelectClassFilter(group.classKey)}
                  className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-[4px] border px-3 py-1.5 text-xs font-bold transition ${
                    active
                      ? 'border-[#f2d38a] bg-gradient-to-b from-[#1a3c63] to-[#0e233c] text-[#fff3cf] shadow-[0_0_12px_rgba(242,211,138,0.2)]'
                      : 'border-[#7dd3fc]/25 bg-[#0a182b]/85 text-[#a9cce8] hover:border-[#d4af5f]/55 hover:text-white'
                  }`}
                >
                  {WEBSITE_THEME.classIcons[group.iconClass] && (
                    <img
                      src={WEBSITE_THEME.classIcons[group.iconClass]}
                      alt={group.classKey}
                      referrerPolicy="no-referrer"
                      className="h-4 w-4 shrink-0 rounded object-contain"
                    />
                  )}
                  <span>{group.classKey}</span>
                  <span
                    className={`rounded px-1.5 py-0.2 text-[10px] tabular-nums ${
                      active ? 'bg-[#f2d38a]/20 text-[#ffe8a6]' : 'bg-white/10 text-[#9ec5e6]'
                    }`}
                  >
                    {(data.byClassCounts?.[group.classKey] ?? group.rows.length).toLocaleString(
                      'th-TH',
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {loading || classFilterLoading ? (
          <div className="flex min-h-[160px] items-center justify-center gap-2.5 text-xs text-[#9ec5e6]">
            <Loader2 className="h-5 w-5 animate-spin text-[#f2d38a]" aria-hidden="true" />
            <span>กำลังจัดอันดับแยกตามอาชีพ...</span>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs sm:text-[13px]">
              <thead>
                <tr className="border-b border-[#c59b4d]/20 text-[#9ec5e6]">
                  <th className="py-2 pr-2 font-semibold">อันดับอาชีพ</th>
                  <th className="py-2 pr-2 font-semibold">ชื่อตัวละคร</th>
                  <th className="py-2 pr-2 font-semibold">อาชีพ</th>
                  <th className="py-2 pr-2 font-semibold">กิลด์</th>
                  <th className="py-2 text-right font-semibold">เลเวล</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#c59b4d]/12">
                {!activeClassGroup || activeClassGroup.rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-10 text-center text-xs leading-relaxed text-[#b7c0d1]/80"
                    >
                      ยังไม่มีข้อมูลตัวละครอาชีพ {activeClassGroup?.label ?? selectedClassKey}
                    </td>
                  </tr>
                ) : (
                  activeClassGroup.rows.map((row, idx) => (
                    <tr key={`${row.entryId}_cls_${idx}`} className="transition hover:bg-[#142a45]/70">
                      <td className="py-2.5 pr-2 font-bold tabular-nums">
                        <span
                          className={
                            row.rank === 1
                              ? 'text-[#ffd86b]'
                              : row.rank === 2
                                ? 'text-[#dce8f7]'
                                : row.rank === 3
                                  ? 'text-[#e0a26b]'
                                  : 'text-[#e7cf98]'
                          }
                        >
                          #{row.rank}
                        </span>
                      </td>
                      <td className="max-w-[160px] truncate py-2.5 pr-2 font-semibold text-white">
                        {row.name}
                      </td>
                      <td className="whitespace-nowrap py-2.5 pr-2 text-[#d7dfed]">
                        {row.className || activeClassGroup.classKey}
                      </td>
                      <td className="max-w-[120px] truncate py-2.5 pr-2 text-[#9ec5e6]">
                        {row.guildName || '-'}
                      </td>
                      <td className="whitespace-nowrap py-2.5 text-right font-bold text-[#f3dfb0] tabular-nums">
                        Lv. {row.level.toLocaleString('th-TH')}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </article>
    </div>
  );
};
