import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, FastForward, Lock, Play, Sparkles, X } from 'lucide-react';
import {
  STORY_CUTSCENES,
  type StoryCutsceneScene,
} from '../../game/storyCutscenes';

export interface StoryCutsceneModalProps {
  /** ฉากที่ต้องการเปิดเล่นอัตโนมัติ (ถ้าเป็น null และเปิด mode='codex' จะแสดงคลังคัตซีน) */
  scene: StoryCutsceneScene | null;
  /** 'play' = เล่นฉากเดี่ยวทันที, 'codex' = คลังย้อนดูคัตซีนทั้งหมด 9 ฉาก */
  mode?: 'play' | 'codex';
  seenCutscenes: readonly string[];
  /** รหัสฉากที่ปลดล็อกในคลังเนื้อเรื่องแล้ว (ต้องทำเควสเนื้อเรื่องสำเร็จเท่านั้น) */
  unlockedCutsceneIds?: readonly string[];
  onClose: () => void;
  onSelectCodexScene?: (scene: StoryCutsceneScene) => void;
  onFinished?: (sceneId: string) => void;
}

const TYPEWRITER_MS_PER_CHAR = 35;

export const StoryCutsceneModal: React.FC<StoryCutsceneModalProps> = React.memo(
  ({
    scene,
    mode = 'play',
    seenCutscenes,
    unlockedCutsceneIds,
    onClose,
    onSelectCodexScene,
    onFinished,
  }) => {
    const [activeScene, setActiveScene] = useState<StoryCutsceneScene | null>(
      mode === 'codex' ? null : scene,
    );
    const [step, setStep] = useState<'dialogue' | 'narration'>('dialogue');
    const [typedCount, setTypedCount] = useState(0);
    const [imageState, setImageState] = useState<'loading' | 'loaded' | 'error'>('loading');
    const timerRef = useRef<number | null>(null);

    useEffect(() => {
      if (mode === 'play') {
        setActiveScene(scene);
        setStep('dialogue');
        setTypedCount(0);
        setImageState('loading');
      } else if (scene) {
        setActiveScene(scene);
        setStep('dialogue');
        setTypedCount(0);
        setImageState('loading');
      } else {
        setActiveScene(null);
      }
    }, [scene, mode]);

    const currentText = useMemo(() => {
      if (!activeScene) return '';
      return step === 'dialogue' ? activeScene.dialogue : activeScene.narration;
    }, [activeScene, step]);

    const isLineComplete = typedCount >= currentText.length;

    useEffect(() => {
      if (!activeScene) return;
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      if (typedCount >= currentText.length) return;

      timerRef.current = window.setInterval(() => {
        setTypedCount((prev) => {
          if (prev + 1 >= currentText.length) {
            if (timerRef.current !== null) {
              window.clearInterval(timerRef.current);
              timerRef.current = null;
            }
            return currentText.length;
          }
          return prev + 1;
        });
      }, TYPEWRITER_MS_PER_CHAR);

      return () => {
        if (timerRef.current !== null) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
      };
    }, [activeScene, currentText, step, typedCount >= currentText.length]);

    const handleFinishScene = useCallback(() => {
      if (activeScene) {
        onFinished?.(activeScene.id);
      }
      if (mode === 'codex') {
        setActiveScene(null);
        setStep('dialogue');
        setTypedCount(0);
      } else {
        onClose();
      }
    }, [activeScene, mode, onClose, onFinished]);

    const handleAdvance = useCallback(() => {
      if (!activeScene) return;
      if (!isLineComplete) {
        setTypedCount(currentText.length);
        return;
      }
      if (step === 'dialogue') {
        setStep('narration');
        setTypedCount(0);
        return;
      }
      handleFinishScene();
    }, [activeScene, isLineComplete, currentText.length, step, handleFinishScene]);

    const handleSkip = useCallback(() => {
      handleFinishScene();
    }, [handleFinishScene]);

    useEffect(() => {
      const onKeyDown = (e: KeyboardEvent) => {
        if (!activeScene) {
          if (e.code === 'Escape') onClose();
          return;
        }
        if (e.code === 'Space' || e.code === 'Enter') {
          e.preventDefault();
          e.stopPropagation();
          handleAdvance();
        } else if (e.code === 'Escape') {
          e.preventDefault();
          handleSkip();
        }
      };
      window.addEventListener('keydown', onKeyDown, true);
      return () => window.removeEventListener('keydown', onKeyDown, true);
    }, [activeScene, handleAdvance, handleSkip, onClose]);

    // Codex Browser Mode (select only unlocked scenes to replay)
    if (!activeScene && mode === 'codex') {
      const unlockedSet = new Set(unlockedCutsceneIds ?? []);
      const unlockedCount = STORY_CUTSCENES.filter((s) => unlockedSet.has(s.id)).length;
      return (
        <div
          className="pointer-events-auto fixed inset-0 z-[70] flex items-center justify-center bg-black/85 p-3 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="คลังเนื้อเรื่องหลัก Aether Knight"
          onPointerDown={(e) => {
            e.stopPropagation();
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <div
            className="flex max-h-[88dvh] w-[min(96vw,880px)] flex-col overflow-hidden rounded-2xl border border-amber-500/40 bg-[#0c0a09]/95 shadow-[0_24px_80px_rgba(0,0,0,0.85)]"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-amber-500/25 bg-gradient-to-r from-amber-950/50 via-stone-950 to-stone-950 px-4 py-3">
              <div className="flex items-center gap-2.5">
                <BookOpen className="h-5 w-5 text-amber-300" aria-hidden="true" />
                <div>
                  <h2 className="text-sm font-extrabold tracking-wide text-amber-100 sm:text-base">
                    บันทึกตำนานเอเทอร์ · คลังคัตซีนเนื้อเรื่องหลัก
                  </h2>
                  <p className="text-[11px] text-amber-200/70">
                    ปลดล็อกเมื่อทำเควสเนื้อเรื่องสำเร็จ ({unlockedCount}/{STORY_CUTSCENES.length} ฉากที่ปลดล็อกแล้ว)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-amber-500/35 bg-stone-900/90 text-amber-200 transition hover:border-amber-300 hover:bg-stone-800"
                aria-label="ปิดคลังเนื้อเรื่อง"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 overflow-y-auto p-4 sm:grid-cols-2 lg:grid-cols-3">
              {STORY_CUTSCENES.map((s) => {
                const unlocked = unlockedSet.has(s.id);
                const seen = seenCutscenes.includes(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    disabled={!unlocked}
                    onClick={() => {
                      if (!unlocked) return;
                      onSelectCodexScene?.(s);
                      setActiveScene(s);
                      setStep('dialogue');
                      setTypedCount(0);
                      setImageState('loading');
                    }}
                    className={`group relative flex flex-col overflow-hidden rounded-xl border text-left transition ${
                      unlocked
                        ? 'border-amber-500/35 bg-stone-950/90 hover:border-amber-300/80 hover:bg-stone-900/90'
                        : 'cursor-not-allowed border-stone-800 bg-stone-950/60 opacity-75'
                    }`}
                  >
                    <div className={`relative h-32 w-full overflow-hidden bg-gradient-to-br ${s.fallbackGradient}`}>
                      {unlocked ? (
                        <img
                          src={s.imageUrl}
                          alt={s.title}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-black/75 text-stone-400">
                          <Lock className="h-7 w-7 text-stone-500" aria-hidden="true" />
                          <span className="text-[10.5px] font-bold tracking-wide text-stone-400">
                            ยังไม่ปลดล็อก
                          </span>
                        </div>
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent" />
                      <div className="absolute bottom-2 left-2.5 right-2.5 flex items-end justify-between gap-2">
                        <span className={`text-[11px] font-extrabold tracking-wide ${unlocked ? 'text-amber-300' : 'text-stone-400'}`}>
                          ฉาก {s.sceneNumber} · {s.levelRangeLabel}
                        </span>
                        {unlocked ? (
                          <span className="flex items-center gap-1 text-[10px] font-bold text-amber-100/90">
                            <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                            {seen ? 'รับชมซ้ำ' : 'เปิดชม'}
                          </span>
                        ) : (
                          <span className="flex items-center gap-1 text-[10px] font-bold text-stone-500">
                            <Lock className="h-3 w-3" aria-hidden="true" />
                            ล็อก
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-1 flex-col gap-1 p-3">
                      <div className={`text-xs font-extrabold ${unlocked ? 'text-amber-100' : 'text-stone-400'}`}>
                        {unlocked ? s.title : `ฉากเนื้อเรื่องที่ ${s.sceneNumber}`}
                      </div>
                      <div className="text-[10.5px] text-stone-400">
                        {unlocked ? s.mapLabel : 'ล็อก — ต้องทำเควสเนื้อเรื่องสำเร็จก่อน'}
                      </div>
                      {unlocked && s.unlockNote && (
                        <div className="mt-1 text-[10px] font-semibold text-sky-300/90">
                          {s.unlockNote}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      );
    }

    if (!activeScene) return null;

    const displayedText = currentText.slice(0, typedCount);

    return (
      <div
        className="pointer-events-auto fixed inset-0 z-[80] flex flex-col justify-between overflow-hidden bg-[#050404] select-none"
        role="dialog"
        aria-modal="true"
        aria-label={`คัตซีนฉากที่ ${activeScene.sceneNumber}: ${activeScene.title}`}
        onClick={handleAdvance}
      >
        {/* Background Illustration with resilient dark-fantasy fallback */}
        <div className={`absolute inset-0 bg-gradient-to-br ${activeScene.fallbackGradient}`}>
          <img
            key={activeScene.imageUrl}
            src={activeScene.imageUrl}
            alt={activeScene.title}
            referrerPolicy="no-referrer"
            onLoad={() => setImageState('loaded')}
            onError={() => setImageState('error')}
            className={`h-full w-full object-cover transition-opacity duration-500 ${
              imageState === 'loaded' ? 'opacity-90' : 'opacity-0'
            }`}
          />
          {imageState !== 'loaded' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-full border border-amber-400/40 bg-black/45">
                <Sparkles className="h-8 w-8 text-amber-300/80" aria-hidden="true" />
              </div>
              <div className="text-sm font-bold text-amber-100/85">
                {imageState === 'error'
                  ? 'ภาพประกอบกำลังเชื่อมต่อช้ากว่าปกติ — กำลังดำเนินเนื้อเรื่องต่อ'
                  : 'กำลังอัญเชิญภาพประกอบเนื้อเรื่อง...'}
              </div>
              <div className="text-xs text-amber-200/60">{activeScene.questTitle}</div>
            </div>
          )}
          {/* Cinematic vignette & low-glare dark gradient for readability */}
          <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/35 to-black/75" />
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_40%,rgba(0,0,0,0.75)_100%)]" />
        </div>

        {/* Top Bar: Chapter Header + Persistent SKIP button */}
        <div className="relative z-10 flex items-start justify-between gap-3 px-4 pt-4 sm:px-8 sm:pt-6">
          <div className="space-y-1">
            <div
              className="text-[11px] font-extrabold tracking-[0.18em] uppercase"
              style={{ color: activeScene.accentHex }}
            >
              ACT {activeScene.actNumber} · ฉากที่ {activeScene.sceneNumber} / {STORY_CUTSCENES.length} · {activeScene.levelRangeLabel}
            </div>
            <h1 className="text-lg font-extrabold text-amber-50 drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)] sm:text-2xl">
              {activeScene.title}
            </h1>
            <div className="text-xs font-medium text-amber-200/80">
              {activeScene.mapLabel} · {activeScene.questTitle}
            </div>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleSkip();
            }}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-amber-400/50 bg-black/75 px-3.5 py-2 text-xs font-extrabold tracking-wide text-amber-100 shadow-lg transition hover:border-amber-200 hover:bg-amber-950/70"
          >
            <span>กดข้าม / SKIP &gt;&gt;</span>
            <FastForward className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
          </button>
        </div>

        {/* Bottom Cinematic Dialogue Box */}
        <div className="relative z-10 mx-auto w-full max-w-4xl px-4 pb-5 sm:px-8 sm:pb-8">
          <div
            className="overflow-hidden rounded-xl border border-amber-500/35 bg-[#0a0807]/90 shadow-[0_-12px_48px_rgba(0,0,0,0.8)] backdrop-blur-md"
            style={{ borderColor: `${activeScene.accentHex}55` }}
          >
            {/* Speaker Header Line */}
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5 sm:px-6">
              <div className="flex items-center gap-2">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: activeScene.accentHex }}
                />
                <span className="text-xs font-extrabold tracking-wide text-amber-100 sm:text-sm">
                  {step === 'dialogue' ? activeScene.speaker : 'คำบรรยาย'}
                </span>
              </div>
              {activeScene.unlockNote && (
                <span className="text-[11px] font-bold text-sky-300">
                  {activeScene.unlockNote}
                </span>
              )}
            </div>

            {/* Typewriter Body */}
            <div className="min-h-[96px] px-4 py-4 sm:min-h-[112px] sm:px-6 sm:py-5">
              <p
                className={`text-sm leading-relaxed sm:text-base ${
                  step === 'dialogue'
                    ? 'font-semibold text-amber-50'
                    : 'italic text-stone-200/90'
                }`}
              >
                {step === 'dialogue' ? `“${displayedText}${isLineComplete ? '”' : ''}` : displayedText}
                {!isLineComplete && (
                  <span className="ml-0.5 inline-block h-4 w-0.5 animate-pulse bg-amber-300 align-middle" />
                )}
              </p>
            </div>

            {/* Footer Controls */}
            <div className="flex items-center justify-between border-t border-white/10 bg-black/40 px-4 py-2 text-[11px] text-amber-200/75 sm:px-6">
              <span>แตะหน้าจอหรือกด Space เพื่อ{isLineComplete ? (step === 'dialogue' ? 'อ่านต่อ' : 'จบฉาก') : 'แสดงข้อความทั้งหมด'}</span>
              <span className="font-bold text-amber-300">
                {step === 'dialogue' ? 'บทสนทนา 1/2' : 'คำบรรยาย 2/2'}
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  },
);
