import React, { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  Crown,
  FlaskConical,
  Gem,
  Image as ImageIcon,
  Loader2,
  LogIn,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {
  SHOP_PACKAGES,
  fetchWorkerRewards,
  hydratePackageShopRuntimeConfig,
  resolvePromptPayQrUrl,
  verifyPackSlip,
  type ShopPackageDef,
  type WorkerRewardGrantPayload,
} from '../../firebase/packageShopService';

export interface PackageShopSectionProps {
  user: User | null;
  pendingWorkerRewards: WorkerRewardGrantPayload[];
  onOpenLogin: () => void;
  onClaimWorkerRewards: (rewards: WorkerRewardGrantPayload[]) => Promise<{
    deliveredCount: number;
    queuedCount: number;
    messageTh: string;
  }>;
  onRefreshWorkerRewards: () => Promise<number>;
}

const MAX_SLIP_BYTES = 10 * 1024 * 1024;

function getRewardIcon(kind: 'cash' | 'gold' | 'potion' | 'stone') {
  switch (kind) {
    case 'cash':
      return <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#f6d98f]" aria-hidden="true" />;
    case 'gold':
      return <Coins className="h-3.5 w-3.5 shrink-0 text-[#fbbf24]" aria-hidden="true" />;
    case 'potion':
      return <FlaskConical className="h-3.5 w-3.5 shrink-0 text-[#7dd3fc]" aria-hidden="true" />;
    case 'stone':
      return <Gem className="h-3.5 w-3.5 shrink-0 text-[#a5f3fc]" aria-hidden="true" />;
  }
}

export const PackageShopSection: React.FC<PackageShopSectionProps> = ({
  user,
  pendingWorkerRewards,
  onOpenLogin,
  onClaimWorkerRewards,
  onRefreshWorkerRewards,
}) => {
  const [selectedPack, setSelectedPack] = useState<ShopPackageDef | null>(null);
  const [slipFile, setSlipFile] = useState<File | null>(null);
  const [slipPreviewUrl, setSlipPreviewUrl] = useState<string | null>(null);
  const [qrImageError, setQrImageError] = useState(false);
  const [runtimeConfigVersion, setRuntimeConfigVersion] = useState(0);
  const [copiedPromptPay, setCopiedPromptPay] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [refreshingRewards, setRefreshingRewards] = useState(false);
  const [statusNotice, setStatusNotice] = useState<{
    kind: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    void hydratePackageShopRuntimeConfig().then(() => {
      if (active) setRuntimeConfigVersion((v) => v + 1);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (slipPreviewUrl) {
        URL.revokeObjectURL(slipPreviewUrl);
      }
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, [slipPreviewUrl]);

  const handleCopyPromptPay = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
      } finally {
        document.body.removeChild(textarea);
      }
    }
    setCopiedPromptPay(true);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedPromptPay(false);
      copyTimerRef.current = null;
    }, 2000);
  };

  const handleOpenPack = (pkg: ShopPackageDef) => {
    setSelectedPack(pkg);
    setSlipFile(null);
    if (slipPreviewUrl) {
      URL.revokeObjectURL(slipPreviewUrl);
      setSlipPreviewUrl(null);
    }
    setQrImageError(false);
    setCopiedPromptPay(false);
    setStatusNotice(null);
    void hydratePackageShopRuntimeConfig().then(() => {
      setRuntimeConfigVersion((v) => v + 1);
    });
  };

  const handleCloseModal = () => {
    if (submitting) return;
    setSelectedPack(null);
    setSlipFile(null);
    if (slipPreviewUrl) {
      URL.revokeObjectURL(slipPreviewUrl);
      setSlipPreviewUrl(null);
    }
    setStatusNotice(null);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setStatusNotice(null);
    if (!file) {
      setSlipFile(null);
      if (slipPreviewUrl) {
        URL.revokeObjectURL(slipPreviewUrl);
        setSlipPreviewUrl(null);
      }
      return;
    }
    if (!file.type.startsWith('image/')) {
      setStatusNotice({
        kind: 'error',
        text: 'กรุณาเลือกไฟล์รูปภาพสลิปเท่านั้น (JPG, PNG, WEBP)',
      });
      e.target.value = '';
      return;
    }
    if (file.size > MAX_SLIP_BYTES) {
      setStatusNotice({
        kind: 'error',
        text: 'ไฟล์รูปภาพมีขนาดใหญ่เกินไป (รองรับไม่เกิน 10 MB)',
      });
      e.target.value = '';
      return;
    }
    if (slipPreviewUrl) {
      URL.revokeObjectURL(slipPreviewUrl);
    }
    setSlipFile(file);
    setSlipPreviewUrl(URL.createObjectURL(file));
  };

  const handleSubmitSlip = async () => {
    if (!selectedPack || submitting) return;
    if (!user) {
      handleCloseModal();
      onOpenLogin();
      return;
    }
    if (!slipFile) {
      setStatusNotice({
        kind: 'error',
        text: 'กรุณาอัปโหลดรูปภาพสลิปโอนเงินก่อนกดยืนยันตรวจสอบสลิป',
      });
      return;
    }

    setSubmitting(true);
    setStatusNotice({
      kind: 'info',
      text: 'กำลังส่งสลิปไปตรวจสอบกับระบบอัตโนมัติ กรุณารอสักครู่...',
    });

    try {
      const verifyRes = await verifyPackSlip({
        uid: user.uid,
        packId: selectedPack.id,
        slipFile,
      });

      if (!verifyRes.ok) {
        setStatusNotice({ kind: 'error', text: verifyRes.messageTh });
        return;
      }

      // Strictly fetch verified rewards from Worker before granting anything
      const rewardsRes = await fetchWorkerRewards(user.uid);
      if (!rewardsRes.ok) {
        setStatusNotice({
          kind: 'info',
          text:
            verifyRes.messageTh +
            ' (ระบบยังไม่สามารถดึงรายการของรางวัลได้ในขณะนี้ กรุณากด "เช็คของรางวัลค้างรับ" หรือเข้าเกมเพื่อรับของรางวัล)',
        });
        return;
      }

      if (rewardsRes.rewards.length === 0) {
        setStatusNotice({
          kind: 'info',
          text: 'ตรวจสอบสลิปสำเร็จแล้ว กำลังรอระบบออกของรางวัล กรุณากด "เช็คของรางวัลค้างรับ" ในอีกสักครู่',
        });
        return;
      }

      const claimOutcome = await onClaimWorkerRewards(rewardsRes.rewards);
      setStatusNotice({
        kind: 'success',
        text: claimOutcome.messageTh,
      });
      setSlipFile(null);
      if (slipPreviewUrl) {
        URL.revokeObjectURL(slipPreviewUrl);
        setSlipPreviewUrl(null);
      }
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleManualRefresh = async () => {
    if (!user) {
      onOpenLogin();
      return;
    }
    if (refreshingRewards) return;
    setRefreshingRewards(true);
    try {
      await onRefreshWorkerRewards();
    } finally {
      setRefreshingRewards(false);
    }
  };

  // Re-evaluate whenever runtime config finishes hydrating
  const qrInfo =
    selectedPack && runtimeConfigVersion >= 0 ? resolvePromptPayQrUrl(selectedPack) : null;

  return (
    <section
      id="portal-shop"
      aria-label="ร้านค้าแพ็คเกจสนับสนุนเซิร์ฟเวอร์"
      className="scroll-mt-24 relative mx-auto max-w-7xl px-4 pb-12 pt-2 sm:px-6 lg:px-8"
    >
      <div className="frost-ornate-card relative overflow-hidden p-5 sm:p-7">
        {/* Corner Filigree Accents */}
        <span className="pointer-events-none absolute left-2 top-2 h-4 w-4 border-l-2 border-t-2 border-[#f2d38a]/85" />
        <span className="pointer-events-none absolute right-2 top-2 h-4 w-4 border-r-2 border-t-2 border-[#f2d38a]/85" />
        <span className="pointer-events-none absolute bottom-2 left-2 h-4 w-4 border-b-2 border-l-2 border-[#f2d38a]/85" />
        <span className="pointer-events-none absolute bottom-2 right-2 h-4 w-4 border-b-2 border-r-2 border-[#f2d38a]/85" />

        {/* Section Header */}
        <div className="mb-6 flex flex-col gap-3 border-b border-[#d4af5f]/25 pb-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[#d4af5f]/55 bg-[#0f233b] text-[#f2d38a] shadow-[0_0_16px_rgba(125,211,252,0.18)]">
                <Crown className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-display text-lg font-extrabold tracking-wide text-[#f7ecd0] sm:text-xl">
                  ร้านค้าแพ็คเกจสนับสนุน (Package Shop)
                </h2>
                <p className="text-xs text-[#9ec5e6]">
                  ชำระผ่าน PromptPay QR และอัปโหลดสลิปเพื่อรับของรางวัลเข้าตัวละครหรือกล่องรางวัลอัตโนมัติ
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {pendingWorkerRewards.length > 0 && (
              <div className="inline-flex items-center gap-1.5 rounded border border-emerald-400/45 bg-emerald-950/55 px-3 py-1.5 text-xs font-bold text-emerald-200">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                <span>มีแพ็คเกจรอรับ {pendingWorkerRewards.length} รายการ (เข้าเกมเพื่อรับ)</span>
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleManualRefresh()}
              disabled={refreshingRewards}
              className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded border border-[#7dd3fc]/40 bg-[#0d2036]/90 px-3.5 py-1.5 text-xs font-bold text-[#bae6fd] transition hover:border-[#f2d38a]/70 hover:text-white disabled:opacity-60"
            >
              {refreshingRewards ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#7dd3fc]" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5 text-[#7dd3fc]" />
              )}
              <span>เช็คของรางวัลค้างรับ</span>
            </button>
          </div>
        </div>

        {/* Security Assurance Line */}
        <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded border border-[#7dd3fc]/25 bg-[#091526]/80 px-4 py-2.5 text-[11.5px] text-[#bfd9f0]">
          <span className="inline-flex items-center gap-1.5 font-bold text-[#f2d38a]">
            <ShieldCheck className="h-4 w-4 text-[#7dd3fc]" aria-hidden="true" />
            <span>ตรวจสอบสลิปจริงผ่านระบบอัตโนมัติ</span>
          </span>
          <span>• ของรางวัลทุกชิ้นถูกส่งหลังระบบยืนยันสลิปสำเร็จเท่านั้น</span>
          <span>• บันทึกข้อมูลขึ้นเซิร์ฟเวอร์ Save API ทันทีหลังรับของ</span>
        </div>

        {/* 3 Package Cards Grid */}
        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          {SHOP_PACKAGES.map((pkg) => {
            const isPopular = Boolean(pkg.highlight);
            return (
              <article
                key={pkg.id}
                className={`group relative flex flex-col justify-between overflow-hidden rounded-[6px] border p-5 transition duration-200 hover:-translate-y-0.5 ${
                  isPopular
                    ? 'border-[#f2d38a]/80 bg-gradient-to-b from-[#172f4d]/95 via-[#0f2036]/95 to-[#091524]/98 shadow-[0_14px_40px_rgba(0,0,0,0.65),0_0_28px_rgba(212,175,95,0.2)]'
                    : 'border-[#d4af5f]/45 bg-gradient-to-b from-[#11243c]/95 via-[#0c1a2d]/95 to-[#081220]/98 shadow-[0_12px_32px_rgba(0,0,0,0.58)] hover:border-[#f2d38a]/75'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-display text-[11px] font-bold uppercase tracking-widest text-[#7dd3fc]">
                        {pkg.subtitleTh}
                      </p>
                      <h3 className="mt-1 text-lg font-extrabold text-[#faf1d6]">
                        {pkg.nameTh}
                      </h3>
                    </div>
                    {pkg.badgeTh && (
                      <span
                        className={`shrink-0 rounded border px-2 py-0.5 text-[10.5px] font-bold whitespace-nowrap ${
                          isPopular
                            ? 'border-[#f2d38a]/75 bg-[#5a4114]/70 text-[#fff1c2]'
                            : 'border-[#7dd3fc]/35 bg-[#0a1d32] text-[#bae6fd]'
                        }`}
                      >
                        {pkg.badgeTh}
                      </span>
                    )}
                  </div>

                  {/* Price Banner */}
                  <div className="my-4 flex items-baseline justify-between rounded border border-[#d4af5f]/30 bg-[#081220]/85 px-3.5 py-2.5">
                    <span className="text-xs font-medium text-[#9ec5e6]">ราคาแพ็คเกจ</span>
                    <div className="flex items-baseline gap-1">
                      <span className="font-display text-2xl font-black text-[#f6d98f] tabular-nums">
                        {pkg.priceBaht}
                      </span>
                      <span className="text-xs font-bold text-[#d4af5f]">บาท</span>
                    </div>
                  </div>

                  {/* Rewards List */}
                  <ul className="space-y-2 border-t border-[#d4af5f]/15 pt-3.5 text-xs">
                    {pkg.rewards.map((item) => (
                      <li
                        key={`${pkg.id}-${item.labelTh}`}
                        className="flex items-center justify-between gap-2 text-[#d7e8f8]"
                      >
                        <span className="inline-flex min-w-0 items-center gap-2">
                          {getRewardIcon(item.kind)}
                          <span className="truncate">{item.labelTh}</span>
                        </span>
                        <span
                          className={`shrink-0 font-bold tabular-nums ${
                            item.kind === 'cash'
                              ? 'text-[#f6d98f]'
                              : item.kind === 'gold'
                                ? 'text-[#fbbf24]'
                                : 'text-[#e0f2fe]'
                          }`}
                        >
                          {item.qtyText}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Buy CTA */}
                <div className="mt-5 pt-3">
                  <button
                    type="button"
                    onClick={() => handleOpenPack(pkg)}
                    className={`frost-gold-btn flex min-h-[44px] w-full items-center justify-center gap-2 px-4 py-2.5 text-sm font-extrabold transition ${
                      isPopular
                        ? 'text-[#1c1304]'
                        : 'text-[#1f1505]'
                    }`}
                  >
                    <QrCode className="h-4 w-4" aria-hidden="true" />
                    <span>ซื้อแพ็คนี้ ({pkg.priceBaht} บาท)</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </div>

      {/* Purchase & PromptPay Slip Verification Modal */}
      {selectedPack && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`ชำระเงิน ${selectedPack.nameTh}`}
          className="fixed inset-0 z-[110] flex items-center justify-center bg-[#040a14]/86 p-3 backdrop-blur-md sm:p-5"
          onClick={(e) => {
            if (e.target === e.currentTarget) handleCloseModal();
          }}
        >
          <div className="frost-ornate-card relative flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden text-[#edf5ff]">
            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-[#d4af5f]/30 bg-gradient-to-r from-[#0c1d33] via-[#132944] to-[#0c1d33] px-5 py-4">
              <div className="min-w-0">
                <p className="font-display text-[11px] font-bold uppercase tracking-widest text-[#7dd3fc]">
                  PromptPay Slip Verification
                </p>
                <h3 className="mt-0.5 text-lg font-extrabold text-[#f7ecd0]">
                  {selectedPack.nameTh} · {selectedPack.priceBaht} บาท
                </h3>
              </div>
              <button
                type="button"
                onClick={handleCloseModal}
                disabled={submitting}
                aria-label="ปิดหน้าต่างชำระเงิน"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded border border-[#d4af5f]/40 bg-[#081321] text-[#e7cf98] transition hover:border-[#f2d38a] hover:text-white disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Body */}
            <div className="bag-scroll space-y-4 overflow-y-auto p-5">
              {!user ? (
                <div className="space-y-4 rounded border border-[#d4af5f]/35 bg-[#091526] p-5 text-center">
                  <AlertTriangle className="mx-auto h-10 w-10 text-[#f2d38a]" aria-hidden="true" />
                  <div className="space-y-1">
                    <p className="text-sm font-bold text-[#f7ecd0]">
                      กรุณาเข้าสู่ระบบก่อนซื้อแพ็คเกจ
                    </p>
                    <p className="text-xs leading-relaxed text-[#a8c4e0]">
                      ระบบต้องผูกคำสั่งซื้อกับไอดีของคุณเพื่อส่ง Cash, Gold และไอเทมให้ถูกต้อง
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      handleCloseModal();
                      onOpenLogin();
                    }}
                    className="frost-gold-btn inline-flex min-h-[44px] w-full items-center justify-center gap-2 px-5 py-2.5 text-sm font-extrabold text-[#1c1304]"
                  >
                    <LogIn className="h-4 w-4" aria-hidden="true" />
                    <span>เข้าสู่ระบบ / สมัครไอดี</span>
                  </button>
                </div>
              ) : (
                <>
                  {/* Step 1: Exact PromptPay QR */}
                  <div className="rounded border border-[#d4af5f]/35 bg-[#081424] p-4">
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-[#f2d38a]">
                        1. สแกน QR PromptPay ยอดตรงเท่านั้น
                      </span>
                      <span className="font-sans rounded border border-[#f2d38a]/60 bg-[#2d200a] px-2.5 py-0.5 text-sm font-extrabold text-[#ffe6a3] tabular-nums">
                        ฿{selectedPack.priceBaht}.00
                      </span>
                    </div>

                    {qrInfo?.url && !qrImageError ? (
                      <div className="flex flex-col items-center gap-2.5">
                        <div className="overflow-hidden rounded-md border-2 border-[#f2d38a]/80 bg-white p-2.5 shadow-[0_8px_24px_rgba(0,0,0,0.45)]">
                          <img
                            src={qrInfo.url}
                            alt={`PromptPay QR ฿${selectedPack.priceBaht}.00`}
                            referrerPolicy="no-referrer"
                            onError={() => setQrImageError(true)}
                            className="h-48 w-48 object-contain"
                          />
                        </div>
                        {qrInfo.promptPayIdRaw && (
                          <div className="flex flex-wrap items-center justify-center gap-2">
                            <span className="text-xs font-semibold text-[#cde3f8]">
                              เลขพร้อมเพย์:{' '}
                              <span className="font-mono font-bold text-[#ffe6a3]">
                                {qrInfo.promptPayIdDisplay ?? qrInfo.promptPayIdRaw}
                              </span>
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleCopyPromptPay(qrInfo.promptPayIdRaw!)}
                              className="inline-flex items-center gap-1 rounded border border-[#7dd3fc]/45 bg-[#0d2239] px-2 py-1 text-[11px] font-bold text-[#bae6fd] transition hover:border-[#f2d38a]/70 hover:text-white"
                            >
                              {copiedPromptPay ? (
                                <>
                                  <Check className="h-3 w-3 text-emerald-300" aria-hidden="true" />
                                  <span className="text-emerald-200">คัดลอกแล้ว</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" aria-hidden="true" />
                                  <span>คัดลอก</span>
                                </>
                              )}
                            </button>
                          </div>
                        )}
                      </div>
                    ) : qrInfo?.hasAnyConfig ? (
                      <div className="flex flex-col items-center gap-3 rounded border border-dashed border-[#f2d38a]/45 bg-[#0b1b30] px-4 py-5 text-center">
                        <QrCode className="h-9 w-9 text-[#f2d38a]" aria-hidden="true" />
                        <p className="text-xs font-bold text-[#e0f2fe]">
                          ไม่สามารถโหลดรูป QR ได้ชั่วคราว — กรุณาโอนผ่านพร้อมเพย์ยอดตรง{' '}
                          <span className="font-sans font-extrabold text-[#ffe6a3]">
                            ฿{selectedPack.priceBaht}.00
                          </span>
                        </p>
                        {qrInfo.promptPayIdRaw ? (
                          <div className="flex flex-wrap items-center justify-center gap-2 rounded border border-[#d4af5f]/40 bg-[#081424] px-3.5 py-2">
                            <span className="text-xs text-[#9ec5e6]">เลขพร้อมเพย์:</span>
                            <span className="font-mono text-base font-extrabold tracking-wider text-[#ffe6a3]">
                              {qrInfo.promptPayIdRaw}
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleCopyPromptPay(qrInfo.promptPayIdRaw!)}
                              className="inline-flex min-h-[30px] items-center gap-1 rounded border border-[#f2d38a]/60 bg-[#3a2a0e] px-2.5 py-1 text-[11px] font-bold text-[#fff1c2] transition hover:brightness-110"
                            >
                              {copiedPromptPay ? (
                                <>
                                  <Check className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                                  <span>คัดลอกแล้ว</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>คัดลอกเลข</span>
                                </>
                              )}
                            </button>
                          </div>
                        ) : (
                          <p className="text-[11px] leading-relaxed text-[#9ec5e6]">
                            กรุณาตรวจสอบเลขพร้อมเพย์หรือรูป QR จากประกาศร้านค้า แล้วโอนยอดตรงตามแพ็คเกจ{' '}
                            <span className="font-extrabold text-[#ffe6a3]">฿{selectedPack.priceBaht}.00</span>{' '}
                            จากนั้นอัปโหลดสลิปด้านล่างได้ทันที
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="flex flex-col items-center gap-2 rounded border border-dashed border-[#7dd3fc]/35 bg-[#0b1b30] px-4 py-5 text-center">
                        <QrCode className="h-10 w-10 text-[#7dd3fc]" aria-hidden="true" />
                        <p className="text-xs font-bold text-[#e0f2fe]">
                          ยอดโอนที่ต้องชำระ:{' '}
                          <span className="font-sans font-extrabold text-[#ffe6a3]">
                            ฿{selectedPack.priceBaht}.00
                          </span>
                        </p>
                        <p className="text-[11px] leading-relaxed text-[#9ec5e6]">
                          ยังไม่ได้ตั้งค่ารูป QR PromptPay ในระบบ (ตั้งค่า{' '}
                          <code className="text-[#f2d38a]">VITE_PROMPTPAY_QR_BASE_URL</code>,{' '}
                          <code className="text-[#f2d38a]">VITE_PROMPTPAY_QR_URL</code> หรือ{' '}
                          <code className="text-[#f2d38a]">VITE_PROMPTPAY_ID</code>)
                          หากคุณโอนตาม QR ของเซิร์ฟเวอร์แล้ว สามารถอัปโหลดสลิปด้านล่างเพื่อตรวจสอบได้ทันที
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Compact Reward Recap */}
                  <div className="rounded border border-[#7dd3fc]/25 bg-[#0a182b] px-3.5 py-2.5 text-[11.5px] text-[#cfe5fb]">
                    <span className="font-bold text-[#f2d38a]">ที่จะได้รับหลังยืนยันสลิป: </span>
                    <span>
                      {selectedPack.rewards.map((r) => `${r.labelTh} (${r.qtyText})`).join(', ')}
                    </span>
                  </div>

                  {/* Step 2: Upload Slip */}
                  <div className="space-y-2.5 rounded border border-[#d4af5f]/35 bg-[#081424] p-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-[#f2d38a]">
                        2. อัปโหลดรูปสลิปโอนเงิน
                      </span>
                      <span className="text-[11px] text-[#8db5da]">รองรับ JPG / PNG / WEBP</span>
                    </div>

                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleFileChange}
                      className="hidden"
                      id={`slip-upload-${selectedPack.id}`}
                    />

                    <label
                      htmlFor={`slip-upload-${selectedPack.id}`}
                      className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded border border-dashed border-[#7dd3fc]/45 bg-[#0c1d33]/75 px-4 py-4 text-center transition hover:border-[#f2d38a]/75 hover:bg-[#102642]"
                    >
                      {slipPreviewUrl ? (
                        <div className="flex w-full flex-col items-center gap-2">
                          <img
                            src={slipPreviewUrl}
                            alt="ตัวอย่างสลิปที่เลือก"
                            className="max-h-44 w-auto rounded border border-[#d4af5f]/50 object-contain"
                          />
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#7dd3fc]">
                            <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{slipFile?.name} (คลิกเพื่อเปลี่ยนรูป)</span>
                          </span>
                        </div>
                      ) : (
                        <>
                          <Upload className="h-7 w-7 text-[#7dd3fc]" aria-hidden="true" />
                          <span className="text-xs font-bold text-[#e0f2fe]">
                            คลิกเพื่อเลือกรูปสลิปโอนเงิน
                          </span>
                          <span className="text-[11px] text-[#8db5da]">
                            กรุณาใช้ภาพสลิปที่เห็นยอดเงินและ QR ชัดเจน
                          </span>
                        </>
                      )}
                    </label>
                  </div>

                  {/* Status / Error Banner */}
                  {statusNotice && (
                    <div
                      className={`flex items-start gap-2 rounded border px-3.5 py-2.5 text-xs font-semibold leading-relaxed ${
                        statusNotice.kind === 'success'
                          ? 'border-emerald-400/50 bg-emerald-950/60 text-emerald-100'
                          : statusNotice.kind === 'error'
                            ? 'border-rose-400/50 bg-rose-950/65 text-rose-100'
                            : 'border-[#7dd3fc]/45 bg-[#0c233c] text-[#d6eeff]'
                      }`}
                    >
                      {statusNotice.kind === 'success' ? (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
                      ) : statusNotice.kind === 'error' ? (
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
                      ) : (
                        <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-[#7dd3fc]" />
                      )}
                      <span>{statusNotice.text}</span>
                    </div>
                  )}

                  {/* Submit Button */}
                  <div className="flex flex-col gap-2 pt-1 sm:flex-row">
                    <button
                      type="button"
                      disabled={submitting || !slipFile}
                      onClick={() => void handleSubmitSlip()}
                      className="frost-gold-btn flex min-h-[46px] flex-1 items-center justify-center gap-2 px-5 py-2.5 text-sm font-extrabold text-[#1c1304] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {submitting ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>กำลังตรวจสอบสลิป...</span>
                        </>
                      ) : (
                        <>
                          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                          <span>ส่งสลิปเพื่อตรวจสอบ &amp; รับของ</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleCloseModal}
                      className="inline-flex min-h-[46px] items-center justify-center rounded border border-[#d4af5f]/40 bg-[#0b1a2d] px-4 py-2.5 text-xs font-bold text-[#c9def2] transition hover:border-[#f2d38a] hover:text-white disabled:opacity-50"
                    >
                      ปิดหน้าต่าง
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
