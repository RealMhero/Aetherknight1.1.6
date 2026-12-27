import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Loader2,
  Minimize2,
  Maximize2,
  Pause,
  Play,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  type BackgroundPatchSnapshot,
  inspectRemainingPatchAssets,
  type RemainingPatchPlan,
  runBackgroundPatchDownload,
} from '../../game/backgroundPatcher';

interface BackgroundPatchWidgetProps {
  enabled: boolean;
  offsetForLivePatch?: boolean;
}

const INITIAL_SNAPSHOT: BackgroundPatchSnapshot = {
  status: 'idle',
  pct: 0,
  completedFiles: 0,
  totalFiles: 0,
  loadedMb: 0,
  totalMb: 0,
  speedMbps: 0,
  activeLabel: '',
  failedCount: 0,
  category: 'model',
};

export const BackgroundPatchWidget: React.FC<BackgroundPatchWidgetProps> = ({
  enabled,
  offsetForLivePatch = false,
}) => {
  const [plan, setPlan] = useState<RemainingPatchPlan | null>(null);
  const [snapshot, setSnapshot] = useState<BackgroundPatchSnapshot>(INITIAL_SNAPSHOT);
  const [dismissed, setDismissed] = useState(false);
  const [minimized, setMinimized] = useState(false);

  const cancelRef = useRef(false);
  const runningRef = useRef(false);
  const inspectedRef = useRef(false);

  // Stop any active transfer gracefully on unmount
  useEffect(() => {
    return () => {
      cancelRef.current = true;
    };
  }, []);

  // Inspect uncached game resources gently after the player enters live gameplay
  useEffect(() => {
    if (!enabled || dismissed || inspectedRef.current) return;
    let active = true;
    const timer = window.setTimeout(() => {
      void inspectRemainingPatchAssets().then((result) => {
        if (!active) return;
        inspectedRef.current = true;
        if (result.allCached || result.missingCount <= 0) {
          setPlan(null);
          return;
        }
        setPlan(result);
        setSnapshot({
          ...INITIAL_SNAPSHOT,
          status: 'idle',
          totalFiles: result.missingCount,
          totalMb: result.missingMb,
        });
      });
    }, 1200);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [enabled, dismissed]);

  // Auto-hide the translucent success pill shortly after reaching 100%
  useEffect(() => {
    if (snapshot.status !== 'done') return;
    const timer = window.setTimeout(() => {
      setDismissed(true);
    }, 4200);
    return () => window.clearTimeout(timer);
  }, [snapshot.status]);

  const startOrResume = useCallback(async () => {
    if (runningRef.current) return;
    cancelRef.current = false;
    runningRef.current = true;
    setMinimized(false);

    try {
      // Re-inspect right before starting/resuming so already cached files are skipped
      const freshPlan = await inspectRemainingPatchAssets();
      if (freshPlan.allCached || freshPlan.missingCount <= 0) {
        setPlan(freshPlan);
        setSnapshot({
          status: 'done',
          pct: 100,
          completedFiles: 0,
          totalFiles: 0,
          loadedMb: 0,
          totalMb: 0,
          speedMbps: 0,
          activeLabel: 'โหลดแพทครบแล้ว',
          failedCount: 0,
          category: 'done',
        });
        return;
      }
      setPlan(freshPlan);
      await runBackgroundPatchDownload({
        plan: freshPlan,
        shouldCancel: () => cancelRef.current,
        onProgress: (next) => setSnapshot(next),
      });
    } finally {
      runningRef.current = false;
    }
  }, []);

  const handlePause = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    cancelRef.current = true;
  }, []);

  const handleDismiss = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    cancelRef.current = true;
    setDismissed(true);
  }, []);

  const stopBubble = useCallback((e: React.SyntheticEvent) => {
    e.stopPropagation();
  }, []);

  if (!enabled || dismissed || !plan) return null;

  const topClass = offsetForLivePatch ? 'top-11' : 'top-2.5';

  // Minimized tiny translucent pill while downloading in the background
  if (minimized && snapshot.status === 'downloading') {
    return (
      <div
        role="status"
        aria-live="polite"
        onPointerDown={stopBubble}
        onClick={(e) => {
          e.stopPropagation();
          setMinimized(false);
        }}
        className={`fixed left-1/2 ${topClass} z-[75] flex -translate-x-1/2 cursor-pointer items-center gap-2 rounded-full border border-amber-300/55 bg-stone-950/50 px-3 py-1 text-[11px] font-bold text-amber-100 shadow-[0_6px_22px_rgba(0,0,0,0.45)] backdrop-blur-md transition hover:border-amber-200/80 hover:bg-stone-950/65`}
      >
        <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-300" aria-hidden="true" />
        <span className="whitespace-nowrap tabular-nums">
          โหลดแพท {snapshot.pct}%
        </span>
        <span className="hidden whitespace-nowrap text-[10px] font-semibold text-amber-100/70 sm:inline tabular-nums">
          {snapshot.loadedMb.toFixed(1)}/{snapshot.totalMb.toFixed(0)} MB
        </span>
        <Maximize2 className="h-3 w-3 text-amber-200/75" aria-hidden="true" />
      </div>
    );
  }

  // Done translucent pill
  if (snapshot.status === 'done') {
    return (
      <div
        role="status"
        aria-live="polite"
        onPointerDown={stopBubble}
        onClick={handleDismiss}
        className={`fixed left-1/2 ${topClass} z-[75] flex -translate-x-1/2 cursor-pointer items-center gap-2 rounded-full border border-emerald-300/65 bg-stone-950/55 px-3.5 py-1.5 text-[11px] font-bold text-emerald-100 shadow-[0_8px_24px_rgba(0,0,0,0.5)] backdrop-blur-md`}
      >
        <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
        <span className="whitespace-nowrap">โหลดแพทครบ 100% พร้อมเล่นลื่นทุกแผนที่</span>
        <X className="h-3.5 w-3.5 text-emerald-100/70 hover:text-white" aria-hidden="true" />
      </div>
    );
  }

  return (
    <div
      role="region"
      aria-label="ดาวน์โหลดแพททรัพยากรเกมเพิ่มเติม"
      onPointerDown={stopBubble}
      onClick={stopBubble}
      className={`fixed left-1/2 ${topClass} z-[75] w-[min(86vw,306px)] -translate-x-1/2 rounded-xl border border-amber-300/50 bg-stone-950/48 px-3 py-2.5 text-amber-50 shadow-[0_10px_30px_rgba(0,0,0,0.5)] backdrop-blur-md`}
    >
      {/* Header row */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          {snapshot.status === 'downloading' ? (
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-amber-300" aria-hidden="true" />
          ) : (
            <Download className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
          )}
          <span className="truncate text-[11.5px] font-extrabold tracking-wide text-amber-200 drop-shadow">
            {snapshot.status === 'idle' && 'พบทรัพยากรเกมเพิ่มเติม'}
            {snapshot.status === 'downloading' && 'กำลังโหลดแพทเบื้องหลัง'}
            {snapshot.status === 'paused' && `หยุดโหลดชั่วคราว (${snapshot.pct}%)`}
            {snapshot.status === 'error' && `โหลดไม่ครบ (${snapshot.failedCount} ไฟล์)`}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {snapshot.status === 'downloading' && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setMinimized(true);
              }}
              aria-label="ย่อหน้าต่างโหลดแพท"
              title="ย่อหน้าต่าง"
              className="flex h-5 w-5 items-center justify-center rounded-md border border-amber-200/25 bg-stone-900/50 text-amber-100/80 transition hover:border-amber-200/60 hover:text-white"
            >
              <Minimize2 className="h-3 w-3" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="ปิดหน้าต่างโหลดแพท"
            title="ปิด"
            className="flex h-5 w-5 items-center justify-center rounded-md border border-amber-200/25 bg-stone-900/50 text-amber-100/80 transition hover:border-amber-200/60 hover:text-white"
          >
            <X className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Idle Prompt */}
      {snapshot.status === 'idle' && (
        <>
          <p className="mt-1 text-[10.5px] leading-relaxed text-amber-50/85">
            โหลดแพทที่เหลือ{' '}
            <span className="font-bold text-amber-200 tabular-nums">
              {plan.missingCount} ไฟล์
            </span>{' '}
            (~{Math.max(1, Math.round(plan.missingMb))} MB) เพื่อให้เล่นลื่นทุกแผนที่
            สามารถเล่นไปพร้อมโหลดเบื้องหลังได้
          </p>
          <div className="mt-2 flex items-center gap-1.5">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void startOrResume();
              }}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-amber-300/70 bg-gradient-to-b from-amber-400/85 to-amber-600/85 px-2.5 py-1.5 text-[11px] font-extrabold text-stone-950 shadow-sm transition hover:from-amber-300 hover:to-amber-500 active:scale-[0.98]"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>โหลดแพททั้งหมด</span>
            </button>
            <button
              type="button"
              onClick={handleDismiss}
              className="rounded-lg border border-amber-200/35 bg-stone-900/45 px-2.5 py-1.5 text-[11px] font-bold text-amber-100/90 transition hover:border-amber-200/60 hover:bg-stone-800/60"
            >
              ภายหลัง
            </button>
          </div>
        </>
      )}

      {/* Active Downloading */}
      {snapshot.status === 'downloading' && (
        <>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-stone-900/75 ring-1 ring-amber-200/25">
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-500 via-yellow-300 to-sky-300 transition-all duration-150 ease-out"
              style={{ width: `${Math.max(3, snapshot.pct)}%` }}
            />
          </div>
          <div className="mt-1 flex items-center justify-between gap-2 text-[10px] font-semibold text-amber-100/90 tabular-nums">
            <span>
              {snapshot.pct}% · {snapshot.loadedMb.toFixed(1)}/{snapshot.totalMb.toFixed(0)} MB
            </span>
            <span>
              {snapshot.completedFiles}/{snapshot.totalFiles} ไฟล์
              {snapshot.speedMbps > 0.05 ? ` · ${snapshot.speedMbps.toFixed(1)} MB/s` : ''}
            </span>
          </div>
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <span className="min-w-0 flex-1 truncate text-[10px] text-amber-100/70">
              {snapshot.activeLabel || 'กำลังดาวน์โหลด...'}
            </span>
            <button
              type="button"
              onClick={handlePause}
              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-amber-200/35 bg-stone-900/50 px-2 py-0.5 text-[10px] font-bold text-amber-100 transition hover:border-amber-200/65 hover:bg-stone-800/70"
            >
              <Pause className="h-2.5 w-2.5" aria-hidden="true" />
              <span>พัก</span>
            </button>
          </div>
        </>
      )}

      {/* Paused / Error */}
      {(snapshot.status === 'paused' || snapshot.status === 'error') && (
        <>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-stone-900/75 ring-1 ring-amber-200/20">
            <div
              className={`h-full rounded-full ${
                snapshot.status === 'error' ? 'bg-rose-400/90' : 'bg-amber-400/80'
              }`}
              style={{ width: `${Math.max(2, snapshot.pct)}%` }}
            />
          </div>
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <span className="min-w-0 flex-1 truncate text-[10px] text-amber-100/80 tabular-nums">
              {snapshot.status === 'paused'
                ? `ค้างอยู่ ${snapshot.completedFiles}/${snapshot.totalFiles} ไฟล์`
                : 'เชื่อมต่อไม่สำเร็จ กดลองใหม่อีกครั้ง'}
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void startOrResume();
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-amber-300/65 bg-amber-400/85 px-2 py-0.5 text-[10.5px] font-extrabold text-stone-950 transition hover:bg-amber-300"
            >
              {snapshot.status === 'error' ? (
                <RefreshCw className="h-2.5 w-2.5" aria-hidden="true" />
              ) : (
                <Play className="h-2.5 w-2.5" aria-hidden="true" />
              )}
              <span>{snapshot.status === 'error' ? 'ลองใหม่' : 'โหลดต่อ'}</span>
            </button>
          </div>
        </>
      )}
    </div>
  );
};
