import React, { useEffect, useRef, useState } from 'react';
import { COMBO_HIT_RESTART_DELAY_MS, type ComboGrade, type ComboHudState } from '../../game/GameEngine';
import { getSkillById } from '../../game/skillConfig';

interface ComboBarProps {
  combo: ComboHudState;
  onRegisterCursorProvider: (provider: (() => number) | null) => void;
  onComboEdgeExpired?: () => void;
}

const SPARK_ANGLES = [0, 60, 120, 180, 240, 300] as const;

const GRADE_STYLE: Record<
  ComboGrade,
  {
    label: string;
    bonus: string;
    textClass: string;
    flashColor: string;
    ringBorder: string;
    sparkBg: string;
  }
> = {
  perfect: {
    label: 'PERFECT!',
    bonus: 'ดาเมจ +5% · แม่นยำ +10%',
    textClass: 'text-[#fde68a]',
    flashColor: 'bg-gradient-to-b from-white via-[#fde047] to-amber-500',
    ringBorder: 'border-[#fef08a] bg-amber-300/25',
    sparkBg: 'bg-[#fef9c3]',
  },
  great: {
    label: 'GREAT!',
    bonus: 'แม่นยำ +8%',
    textClass: 'text-emerald-200',
    flashColor: 'bg-gradient-to-b from-white via-emerald-300 to-emerald-500',
    ringBorder: 'border-emerald-200 bg-emerald-300/22',
    sparkBg: 'bg-emerald-200',
  },
  good: {
    label: 'GOOD!',
    bonus: 'แม่นยำ +5%',
    textClass: 'text-sky-200',
    flashColor: 'bg-gradient-to-b from-white via-sky-300 to-sky-500',
    ringBorder: 'border-sky-200 bg-sky-300/22',
    sparkBg: 'bg-sky-200',
  },
  miss: {
    label: 'MISS!',
    bonus: 'รีเซ็ตคอมโบ',
    textClass: 'text-rose-300',
    flashColor: 'bg-gradient-to-b from-rose-100 via-rose-400 to-rose-600',
    ringBorder: 'border-rose-300 bg-rose-500/22',
    sparkBg: 'bg-rose-300',
  },
};

export const ComboBar: React.FC<ComboBarProps> = React.memo(
  ({ combo, onRegisterCursorProvider, onComboEdgeExpired }) => {
    const cursorRef = useRef<HTMLDivElement | null>(null);
    const holdProgressRef = useRef<HTMLDivElement | null>(null);
    const pctRef = useRef<number>(0);
    const speedRef = useRef<number>(combo.speedPerSec);
    const countRef = useRef<number>(combo.count);
    const lastHitPctRef = useRef<number | null>(combo.lastHitPct);
    const restartDelayMsRef = useRef<number>(combo.restartDelayMs || COMBO_HIT_RESTART_DELAY_MS);
    const firedEdgeRef = useRef<boolean>(false);
    const edgeCallbackRef = useRef<(() => void) | undefined>(onComboEdgeExpired);
    const [holdingCast, setHoldingCast] = useState<boolean>(false);
    const [visibleGrade, setVisibleGrade] = useState<{
      grade: ComboGrade;
      key: number;
    } | null>(null);
    const [hitBurst, setHitBurst] = useState<{
      pct: number;
      grade: ComboGrade;
      key: number;
    } | null>(null);
    const [brokenBannerKey, setBrokenBannerKey] = useState<number | null>(null);

    speedRef.current = combo.speedPerSec;
    countRef.current = combo.count;
    lastHitPctRef.current = combo.lastHitPct;
    restartDelayMsRef.current = Number.isFinite(combo.restartDelayMs)
      ? Math.max(COMBO_HIT_RESTART_DELAY_MS, combo.restartDelayMs)
      : COMBO_HIT_RESTART_DELAY_MS;
    edgeCallbackRef.current = onComboEdgeExpired;

    // Register live 60 FPS cursor position reader so Attack/Combo button always evaluates exact visible position
    useEffect(() => {
      if (!combo.active) {
        onRegisterCursorProvider(null);
        return;
      }
      onRegisterCursorProvider(() => pctRef.current);
      return () => {
        onRegisterCursorProvider(null);
      };
    }, [combo.active, onRegisterCursorProvider]);

    // GPU-composited cursor sweep (translate3d = zero layout reflow during skill VFX):
    // - After a valid hit (count > 0), holds cursor at the exact hit spot for restartDelayMs
    //   (scaled to the fired skill's castTime so skills flow cleanly without overlapping),
    //   then cleanly restarts sweeping from 0%.
    // - Breaks combo immediately if cursor reaches the right edge (100%).
    useEffect(() => {
      const resetHoldBar = () => {
        const bar = holdProgressRef.current;
        if (bar) {
          bar.style.transition = 'none';
          bar.style.opacity = '0';
          bar.style.transform = 'scaleX(0)';
        }
      };

      if (!combo.active) {
        pctRef.current = 0;
        firedEdgeRef.current = false;
        setHoldingCast(false);
        resetHoldBar();
        return;
      }

      let rafId = 0;
      let delayTimer = 0;
      let lastTs = performance.now();
      firedEdgeRef.current = false;

      const setCursorX = (pct: number) => {
        const el = cursorRef.current;
        if (el) {
          el.style.transform = `translate3d(${pct}%, 0, 0)`;
        }
      };

      const startSweep = () => {
        setHoldingCast(false);
        resetHoldBar();
        pctRef.current = 0;
        setCursorX(0);
        lastTs = performance.now();

        const tick = (ts: number) => {
          const dt = Math.min(0.05, Math.max(0, (ts - lastTs) * 0.001));
          lastTs = ts;
          const next = pctRef.current + speedRef.current * dt;
          if (next >= 100) {
            pctRef.current = 100;
            setCursorX(100);
            if (!firedEdgeRef.current) {
              firedEdgeRef.current = true;
              edgeCallbackRef.current?.();
            }
            return;
          }
          pctRef.current = next;
          setCursorX(next);
          rafId = window.requestAnimationFrame(tick);
        };

        rafId = window.requestAnimationFrame(tick);
      };

      const hasRecentHit = countRef.current > 0 && lastHitPctRef.current !== null;
      if (hasRecentHit) {
        const hitX = Math.max(0, Math.min(100, lastHitPctRef.current ?? 50));
        const delayMs = restartDelayMsRef.current;
        pctRef.current = hitX;
        setCursorX(hitX);
        if (delayMs > 450) {
          setHoldingCast(true);
          const bar = holdProgressRef.current;
          if (bar) {
            bar.style.transition = 'none';
            bar.style.opacity = '1';
            bar.style.transform = 'scaleX(1)';
            rafId = window.requestAnimationFrame(() => {
              rafId = window.requestAnimationFrame(() => {
                const b = holdProgressRef.current;
                if (b) {
                  b.style.transition = `transform ${delayMs}ms linear`;
                  b.style.transform = 'scaleX(0)';
                }
              });
            });
          }
        } else {
          setHoldingCast(false);
          resetHoldBar();
        }
        delayTimer = window.setTimeout(startSweep, delayMs);
      } else {
        setHoldingCast(false);
        resetHoldBar();
        startSweep();
      }

      return () => {
        if (delayTimer) window.clearTimeout(delayTimer);
        if (rafId) window.cancelAnimationFrame(rafId);
        resetHoldBar();
      };
    }, [combo.active, combo.cycleId]);

    // Trigger lightweight hit light burst right at the exact pressed spot + grade popup
    useEffect(() => {
      if (!combo.active && combo.lastGradeAt > 0 && combo.breakReason === 'no_target') {
        setVisibleGrade(null);
        setHitBurst(null);
        setBrokenBannerKey(combo.lastGradeAt);
        const timer = window.setTimeout(() => {
          setBrokenBannerKey((prev) => (prev === combo.lastGradeAt ? null : prev));
        }, 1250);
        return () => window.clearTimeout(timer);
      }
      if (!combo.lastGrade || combo.lastGradeAt <= 0) {
        setVisibleGrade(null);
        setHitBurst(null);
        return;
      }
      if (!combo.active && combo.lastGrade === 'miss') {
        setVisibleGrade(null);
        setHitBurst(null);
        setBrokenBannerKey(combo.lastGradeAt);
        const timer = window.setTimeout(() => {
          setBrokenBannerKey((prev) => (prev === combo.lastGradeAt ? null : prev));
        }, 1150);
        return () => window.clearTimeout(timer);
      }
      if (!combo.active) {
        setVisibleGrade(null);
        setHitBurst(null);
        return;
      }

      setBrokenBannerKey(null);
      setVisibleGrade({ grade: combo.lastGrade, key: combo.lastGradeAt });
      const hitPos = combo.lastHitPct;
      if (typeof hitPos === 'number' && Number.isFinite(hitPos)) {
        setHitBurst({ pct: hitPos, grade: combo.lastGrade, key: combo.lastGradeAt });
      }
      const burstTimer = window.setTimeout(() => {
        setHitBurst((prev) => (prev && prev.key === combo.lastGradeAt ? null : prev));
      }, 390);
      const gradeTimer = window.setTimeout(() => {
        setVisibleGrade((prev) => (prev && prev.key === combo.lastGradeAt ? null : prev));
      }, 900);
      return () => {
        window.clearTimeout(burstTimer);
        window.clearTimeout(gradeTimer);
      };
    }, [combo.active, combo.breakReason, combo.lastGrade, combo.lastGradeAt, combo.lastHitPct]);

    if (!combo.active) {
      if (!brokenBannerKey) return null;
      const stoppedNoTarget = combo.breakReason === 'no_target';
      return (
        <div
          key={brokenBannerKey}
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed left-1/2 top-[clamp(56px,10dvh,96px)] z-20 flex -translate-x-1/2 flex-col items-center select-none"
        >
          <span
            className={`combo-grade-pop font-display text-[clamp(15px,2vw,21px)] font-black tracking-wider ${
              stoppedNoTarget ? 'text-amber-200' : 'text-rose-300'
            }`}
            style={{ textShadow: '0 2px 6px rgba(0,0,0,0.95)' }}
          >
            {stoppedNoTarget ? 'หยุดคอมโบ' : 'MISS!'}
          </span>
          <span
            className="text-[clamp(9px,1vw,10.5px)] font-extrabold text-amber-100/95"
            style={{ textShadow: '0 1px 4px rgba(0,0,0,0.95)' }}
          >
            {stoppedNoTarget
              ? `ไม่พบมอนสเตอร์ในระยะ ${combo.searchRadius} ม.`
              : `คอมโบหลุด · คูลดาวน์ ${Math.max(1, Math.ceil(combo.cooldownSec || combo.maxCooldownSec))} วิ`}
          </span>
        </div>
      );
    }

    const gradeInfo = visibleGrade ? GRADE_STYLE[visibleGrade.grade] : null;
    const burstStyle = hitBurst ? GRADE_STYLE[hitBurst.grade] : null;
    const shakeClass =
      hitBurst?.grade === 'perfect'
        ? 'combo-shake-perfect'
        : hitBurst?.grade === 'great'
          ? 'combo-shake-great'
          : hitBurst?.grade === 'good'
            ? 'combo-shake-good'
            : '';
    const isAccelerating = combo.count >= 20;
    const nextSkill = combo.nextSkillId ? getSkillById(combo.nextSkillId) : undefined;

    return (
      <div
        role="region"
        aria-label="แถบจังหวะคอมโบ"
        style={{ contain: 'layout style' }}
        className="pointer-events-none fixed left-1/2 top-[clamp(48px,8.8dvh,84px)] z-20 flex w-[clamp(216px,32vw,374px)] -translate-x-1/2 flex-col items-center select-none"
      >
        {/* Top Judgment Header */}
        <div className="relative mb-[2px] flex h-[clamp(20px,2.9vw,26px)] w-full flex-col items-center justify-end">
          {gradeInfo ? (
            <div key={visibleGrade?.key} className="combo-grade-pop flex flex-col items-center leading-none">
              <span
                className={`font-display text-[clamp(13px,1.75vw,19px)] font-black tracking-wider ${gradeInfo.textClass}`}
                style={{ textShadow: '0 2px 6px rgba(0,0,0,0.98)' }}
              >
                {gradeInfo.label}
              </span>
            </div>
          ) : (
            <span
              className={`font-display text-[clamp(8.8px,1.05vw,10.5px)] font-extrabold tracking-wide ${
                holdingCast ? 'text-violet-200/95' : 'text-amber-200/90'
              }`}
              style={{ textShadow: '0 1px 4px rgba(0,0,0,0.95)' }}
            >
              {holdingCast ? 'กำลังร่ายสกิล...' : 'กดโจมตีหรือคอมโบให้ตรงแถบกลาง'}
            </span>
          )}
        </div>

        {/* Ornate Bronze/Gold Timing Bar Frame (20% narrower for sleek combat view) */}
        <div
          key={hitBurst && hitBurst.grade !== 'miss' ? `shake-${hitBurst.key}` : 'bar-idle'}
          className={`relative flex w-full items-center will-change-transform ${shakeClass}`}
        >
          {/* Left Spear-Tip Finial */}
          <svg
            aria-hidden="true"
            viewBox="0 0 28 38"
            className="relative z-10 -mr-[4px] h-[clamp(24px,3.2vw,32px)] w-auto shrink-0"
          >
            <defs>
              <linearGradient id="comboGoldL" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#fde68a" />
                <stop offset="45%" stopColor="#b45309" />
                <stop offset="100%" stopColor="#451a03" />
              </linearGradient>
            </defs>
            <path
              d="M27 8 L17 19 L27 30 L17 30 L1 19 L17 8 Z"
              fill="url(#comboGoldL)"
              stroke="#fcd34d"
              strokeWidth="1.2"
            />
            <polygon points="10,19 16,13.5 22,19 16,24.5" fill="#291408" stroke="#f59e0b" strokeWidth="1" />
          </svg>

          {/* Main Horizontal Zone Track */}
          <div className="relative h-[clamp(21px,2.7vw,27px)] flex-1 rounded-[2px] border-[2px] border-[#d4a44d] bg-[#1a0d08] p-[2px] shadow-[0_4px_14px_rgba(0,0,0,0.88)]">
            {/* Inner Zone Segments: MISS 30% | GOOD 12.5% | GREAT 5% | PERFECT 5% | GREAT 5% | GOOD 12.5% | MISS 30% */}
            <div className="relative flex h-full w-full overflow-hidden rounded-[1px] border border-[#5c1616]">
              {/* MISS 30% */}
              <div
                style={{ width: '30%' }}
                className="flex h-full flex-col items-center justify-center border-r border-[#f5d07a]/55 bg-gradient-to-b from-[#5d111a] via-[#400910] to-[#2e050a] leading-none"
              >
                <span className="font-display text-[clamp(6.8px,0.86vw,9.2px)] font-extrabold tracking-wide text-rose-100/95">
                  MISS
                </span>
                <span className="hidden text-[clamp(5.8px,0.68vw,7.5px)] font-bold text-rose-200/80 tabular-nums sm:block">
                  30%
                </span>
              </div>

              {/* GOOD 12.5% */}
              <div
                style={{ width: '12.5%' }}
                className="flex h-full flex-col items-center justify-center border-r border-[#f5d07a]/65 bg-gradient-to-b from-[#0369a1] via-[#0284c7] to-[#0c4a6e] leading-none"
              >
                <span className="font-display text-[clamp(6px,0.75vw,8.2px)] font-extrabold text-sky-50">
                  GOOD
                </span>
              </div>

              {/* GREAT 5% */}
              <div
                style={{ width: '5%' }}
                className="flex h-full items-center justify-center border-r border-[#fde68a]/80 bg-gradient-to-b from-[#059669] via-[#047857] to-[#064e3b] leading-none"
              >
                <span className="text-[clamp(5.2px,0.6vw,6.8px)] font-bold text-emerald-100 tabular-nums">
                  5
                </span>
              </div>

              {/* PERFECT 5% */}
              <div
                style={{ width: '5%' }}
                className="flex h-full items-center justify-center border-r border-[#fde68a]/80 bg-gradient-to-b from-[#fef08a] via-[#f59e0b] to-[#b45309] leading-none"
              >
                <span className="font-display text-[clamp(5.6px,0.66vw,7.2px)] font-black text-[#261102]">
                  P
                </span>
              </div>

              {/* GREAT 5% */}
              <div
                style={{ width: '5%' }}
                className="flex h-full items-center justify-center border-r border-[#f5d07a]/65 bg-gradient-to-b from-[#059669] via-[#047857] to-[#064e3b] leading-none"
              >
                <span className="text-[clamp(5.2px,0.6vw,6.8px)] font-bold text-emerald-100 tabular-nums">
                  5
                </span>
              </div>

              {/* GOOD 12.5% */}
              <div
                style={{ width: '12.5%' }}
                className="flex h-full flex-col items-center justify-center border-r border-[#f5d07a]/55 bg-gradient-to-b from-[#0369a1] via-[#0284c7] to-[#0c4a6e] leading-none"
              >
                <span className="font-display text-[clamp(6px,0.75vw,8.2px)] font-extrabold text-sky-50">
                  GOOD
                </span>
              </div>

              {/* MISS 30% */}
              <div
                style={{ width: '30%' }}
                className="flex h-full flex-col items-center justify-center bg-gradient-to-b from-[#5d111a] via-[#400910] to-[#2e050a] leading-none"
              >
                <span className="font-display text-[clamp(6.8px,0.86vw,9.2px)] font-extrabold tracking-wide text-rose-100/95">
                  MISS
                </span>
                <span className="hidden text-[clamp(5.8px,0.68vw,7.5px)] font-bold text-rose-200/80 tabular-nums sm:block">
                  30%
                </span>
              </div>

              {/* Top glass sheen */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-[36%] bg-gradient-to-b from-white/18 to-transparent"
              />
              {/* GPU-composited cast-hold drain bar during longer skill animations */}
              <div
                ref={holdProgressRef}
                aria-hidden="true"
                style={{ opacity: 0, transform: 'scaleX(0)', transformOrigin: 'left center' }}
                className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] bg-gradient-to-r from-amber-300 via-yellow-200 to-violet-300 shadow-[0_0_6px_rgba(253,224,71,0.85)] will-change-transform"
              />
            </div>

            {/* Ornate Center Golden Diamond Marker around PERFECT zone */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-1/2 z-10 flex h-[clamp(28px,3.7vw,38px)] w-[clamp(28px,3.7vw,38px)] -translate-x-1/2 -translate-y-1/2 items-center justify-center"
            >
              <span className="absolute inset-[14%] rotate-45 rounded-[2px] border-[2px] border-[#fef08a] bg-amber-400/12 shadow-[0_0_10px_rgba(251,191,36,0.75)]" />
              <span className="absolute inset-x-0 top-1/2 h-[1.5px] -translate-y-1/2 bg-gradient-to-r from-transparent via-amber-200 to-transparent opacity-80" />
            </div>

            {/* Hit Light Burst / Spark Effect right at the exact pressed spot */}
            {hitBurst && burstStyle && (
              <div
                key={hitBurst.key}
                aria-hidden="true"
                style={{ left: `${hitBurst.pct}%` }}
                className="pointer-events-none absolute inset-y-0 z-30 w-0"
              >
                {/* Vertical flash flare */}
                <span
                  className={`combo-hit-flash absolute -bottom-[10px] -top-[10px] left-0 w-[10px] rounded-full will-change-transform ${burstStyle.flashColor}`}
                />
                {/* Expanding diamond shockwave */}
                <span
                  className={`combo-hit-ring absolute left-0 top-1/2 h-[22px] w-[22px] rounded-[3px] border-2 will-change-transform ${burstStyle.ringBorder}`}
                />
                {/* Crisp radiating light sparks */}
                {SPARK_ANGLES.map((ang) => (
                  <span
                    key={ang}
                    style={{ ['--ang' as string]: `${ang}deg` }}
                    className={`combo-spark absolute left-0 top-1/2 h-[7px] w-[2.5px] rounded-full will-change-transform ${burstStyle.sparkBg}`}
                  />
                ))}
              </div>
            )}

            {/* GPU-Composited Sweeping Golden Cursor Indicator (zero layout reflow) */}
            <div
              ref={cursorRef}
              aria-hidden="true"
              style={{ transform: 'translate3d(0%, 0, 0)' }}
              className="pointer-events-none absolute inset-x-0 -bottom-[6px] -top-[6px] z-20 will-change-transform"
            >
              <div className="relative h-full w-[4px] -translate-x-1/2">
                <span className="absolute inset-0 rounded-full bg-gradient-to-b from-white via-[#fde047] to-amber-500 shadow-[0_0_8px_rgba(254,240,138,0.95)]" />
                <span className="absolute -top-[3.5px] left-1/2 h-[8px] w-[8px] -translate-x-1/2 rotate-45 border border-white bg-amber-300" />
                <span className="absolute -bottom-[3.5px] left-1/2 h-[8px] w-[8px] -translate-x-1/2 rotate-45 border border-white bg-amber-300" />
              </div>
            </div>
          </div>

          {/* Right Spear-Tip Finial */}
          <svg
            aria-hidden="true"
            viewBox="0 0 28 38"
            className="relative z-10 -ml-[4px] h-[clamp(24px,3.2vw,32px)] w-auto shrink-0"
          >
            <defs>
              <linearGradient id="comboGoldR" x1="1" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#fde68a" />
                <stop offset="45%" stopColor="#b45309" />
                <stop offset="100%" stopColor="#451a03" />
              </linearGradient>
            </defs>
            <path
              d="M1 8 L11 19 L1 30 L11 30 L27 19 L11 8 Z"
              fill="url(#comboGoldR)"
              stroke="#fcd34d"
              strokeWidth="1.2"
            />
            <polygon points="18,19 12,13.5 6,19 12,24.5" fill="#291408" stroke="#f59e0b" strokeWidth="1" />
          </svg>
        </div>

        {/* Prominent Hit Combo Display Below Bar (Turns Fiery Crimson Red at 20+ Combo!) */}
        <div className="mt-[4px] flex flex-col items-center justify-center leading-none">
          {combo.count > 0 && (
            <div
              key={combo.count}
              className="combo-count-pop flex items-baseline gap-1.5 will-change-transform"
              style={{
                textShadow: isAccelerating
                  ? '0 2px 6px rgba(0,0,0,0.98), 0 0 14px rgba(220,38,38,0.95), 0 0 24px rgba(239,68,68,0.7)'
                  : '0 2px 6px rgba(0,0,0,0.98), 0 0 12px rgba(245,158,11,0.85)',
              }}
            >
              <span
                className={`font-display font-black italic tabular-nums tracking-tight ${
                  isAccelerating
                    ? 'text-[clamp(24px,3.2vw,36px)] text-red-500'
                    : 'text-[clamp(19px,2.6vw,29px)] text-amber-300'
                }`}
              >
                {combo.count}
              </span>
              <span
                className={`font-display font-black italic tracking-wider ${
                  isAccelerating
                    ? 'text-[clamp(13px,1.7vw,18px)] text-red-400'
                    : 'text-[clamp(11px,1.45vw,15px)] text-amber-100'
                }`}
              >
                HIT COMBO{isAccelerating ? '!' : ''}
              </span>
            </div>
          )}

          <div
            className="mt-[2px] flex flex-wrap items-center justify-center gap-1.5 text-[clamp(8.5px,1vw,10.5px)] font-extrabold leading-none"
            style={{ textShadow: '0 1px 4px rgba(0,0,0,0.95)' }}
          >
            {(combo.accuracyBonusPct > 0 || combo.damageBonusPct > 0) && (
              <span className="text-emerald-200">
                {combo.damageBonusPct > 0 ? `DMG +${combo.damageBonusPct}% · ` : ''}
                ACC +{combo.accuracyBonusPct}%
              </span>
            )}
            {nextSkill && (
              <span className="max-w-[155px] truncate text-amber-100/90">
                ถัดไป: {nextSkill.nameTh}
              </span>
            )}
          </div>
        </div>
      </div>
    );
  },
);
