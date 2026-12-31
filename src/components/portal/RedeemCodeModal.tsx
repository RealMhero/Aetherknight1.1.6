import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { User } from 'firebase/auth';
import { CheckCircle2, Gift, Loader2, LogIn, ShieldAlert, X } from 'lucide-react';
import type { CharacterSlotId, PlayerSaveData } from '../../game/mapData';
import { CLASS_DISPLAY_LABELS } from '../../firebase/portalService';
import {
  REDEEM_CODE_EXPIRES_LABEL_TH,
  redeemItemCode,
  type RedeemCodeResult,
} from '../../firebase/redeemService';

export interface RedeemCodeFormProps {
  user: User;
  playerSave: PlayerSaveData | null;
  characterSlots?: PlayerSaveData[];
  onRedeemed?: (result: RedeemCodeResult) => Promise<RedeemCodeResult | void> | RedeemCodeResult | void;
  resetToken?: number | string | boolean;
  compact?: boolean;
  idPrefix?: string;
}

export const RedeemCodeForm: React.FC<RedeemCodeFormProps> = ({
  user,
  playerSave,
  characterSlots = [],
  onRedeemed,
  resetToken,
  compact = false,
  idPrefix = 'redeem',
}) => {
  const [codeInput, setCodeInput] = useState('');
  const [selectedSlotId, setSelectedSlotId] = useState<CharacterSlotId>(
    playerSave?.slotId ?? 'slot_1',
  );
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<RedeemCodeResult | null>(null);
  const [centerPopup, setCenterPopup] = useState<RedeemCodeResult | null>(null);
  const popupTimerRef = useRef<number | null>(null);

  const availableSlots =
    characterSlots.length > 0 ? characterSlots : playerSave ? [playerSave] : [];

  const showTimedPopup = (popupResult: RedeemCodeResult) => {
    if (popupTimerRef.current !== null) {
      window.clearTimeout(popupTimerRef.current);
    }
    setCenterPopup(popupResult);
    popupTimerRef.current = window.setTimeout(() => {
      setCenterPopup(null);
      popupTimerRef.current = null;
    }, 3000);
  };

  useEffect(() => {
    return () => {
      if (popupTimerRef.current !== null) {
        window.clearTimeout(popupTimerRef.current);
        popupTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    setResult(null);
    if (playerSave?.slotId) {
      setSelectedSlotId(playerSave.slotId);
    } else if (characterSlots[0]?.slotId) {
      setSelectedSlotId(characterSlots[0].slotId);
    }
  }, [resetToken, playerSave, characterSlots]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || submitting) return;
    if (!codeInput.trim()) {
      const errRes: RedeemCodeResult = {
        ok: false,
        codeId: '',
        message: 'กรุณากรอกไอเทมโค้ดก่อนกดยืนยัน',
      };
      setResult(errRes);
      showTimedPopup(errRes);
      return;
    }
    const selectedSlot =
      availableSlots.find((s) => s.slotId === selectedSlotId) ?? availableSlots[0];
    const targetSlot = selectedSlot?.slotId;
    if (!targetSlot) {
      const errRes: RedeemCodeResult = {
        ok: false,
        codeId: '',
        message: 'ไม่พบตัวละครในไอดีของคุณ กรุณากดเริ่มเกมและสร้างตัวละครอย่างน้อย 1 ตัวก่อน',
      };
      setResult(errRes);
      showTimedPopup(errRes);
      return;
    }
    setSubmitting(true);
    setResult(null);
    try {
      const res = await redeemItemCode({
        user,
        slotId: targetSlot,
        characterName: selectedSlot?.displayName,
        codeRaw: codeInput,
      });
      let finalRes = res;
      if (res.ok) {
        setCodeInput('');
        const updated = await onRedeemed?.(res);
        if (updated) {
          finalRes = updated;
        }
      }
      setResult(finalRes);
      showTimedPopup(finalRes);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className={compact ? 'space-y-3' : 'space-y-4'}>
      {availableSlots.length > 0 ? (
        <div className="space-y-1.5">
          <label
            htmlFor={`${idPrefix}-slot-select`}
            className="block text-xs font-bold text-[#e5cfa0]"
          >
            เลือกตัวละครที่ต้องการรับของรางวัล
          </label>
          <select
            id={`${idPrefix}-slot-select`}
            value={selectedSlotId}
            onChange={(e) => setSelectedSlotId(e.target.value as CharacterSlotId)}
            className="w-full rounded-md border border-[#c59b4d]/40 bg-[#080d17] px-3 py-2.5 text-sm font-semibold text-[#f5efe0] outline-none focus:border-[#f2d084]"
          >
            {availableSlots.map((slot) => (
              <option key={slot.slotId ?? slot.displayName} value={slot.slotId ?? 'slot_1'}>
                {slot.displayName} · Lv.{slot.level} ({CLASS_DISPLAY_LABELS[slot.characterClass]})
              </option>
            ))}
          </select>
        </div>
      ) : (
        <div className="rounded-md border border-rose-400/35 bg-rose-950/35 px-3 py-2.5 text-xs text-rose-200">
          ไม่พบตัวละครในไอดีนี้ กรุณากดปุ่ม &ldquo;เริ่มเกม&rdquo; เพื่อสร้างตัวละครก่อนกรอกไอเทมโค้ด
        </div>
      )}

      <div className="space-y-1.5">
        <label
          htmlFor={`${idPrefix}-code-input`}
          className="block text-xs font-bold text-[#e5cfa0]"
        >
          รหัสไอเทมโค้ด
        </label>
        <input
          id={`${idPrefix}-code-input`}
          type="text"
          autoComplete="off"
          spellCheck={false}
          placeholder="กรอกไอเทมโค้ดที่นี่"
          value={codeInput}
          onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
          className="font-display w-full rounded-md border border-[#c59b4d]/45 bg-[#080d17] px-3.5 py-2.5 text-center text-base font-extrabold tracking-widest text-[#ffe7a3] placeholder:text-[#7c8599] placeholder:tracking-normal focus:border-[#f2d084] focus:outline-none"
        />
      </div>

      <div className="rounded-md border border-[#c59b4d]/20 bg-[#131a29]/80 px-3.5 py-2.5 text-[11px] leading-relaxed text-[#c9d0df]">
        <div className="font-bold text-[#f2d084]">เงื่อนไขการใช้งาน</div>
        <p>• ใช้ได้ 1 บัญชี / 1 ครั้ง ต่อโค้ดเท่านั้น</p>
        <p>• หมดอายุการใช้งานวันที่ {REDEEM_CODE_EXPIRES_LABEL_TH}</p>
      </div>

      {result && (
        <div
          className={`flex items-start gap-2 rounded-md border px-3.5 py-2.5 text-xs font-semibold ${
            result.ok
              ? 'border-emerald-400/50 bg-emerald-950/50 text-emerald-200'
              : 'border-rose-400/50 bg-rose-950/50 text-rose-200'
          }`}
        >
          {result.ok ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
          ) : (
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
          )}
          <div className="space-y-0.5">
            <div>{result.message}</div>
          </div>
        </div>
      )}

      <button
        type="submit"
        disabled={submitting || availableSlots.length === 0}
        className="frost-gold-btn inline-flex min-h-[44px] w-full items-center justify-center gap-2 px-4 py-2 text-sm font-extrabold text-[#1c1304] disabled:cursor-not-allowed disabled:opacity-45"
      >
        {submitting ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>กำลังตรวจสอบโค้ด...</span>
          </>
        ) : (
          <>
            <Gift className="h-4 w-4" />
            <span>ยืนยันรับโค้ด</span>
          </>
        )}
      </button>

      {centerPopup &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-none fixed inset-0 z-[320] flex items-center justify-center px-4"
          >
            <div
              className={`w-full max-w-sm rounded-2xl border px-6 py-5 text-center shadow-[0_18px_48px_rgba(0,0,0,0.65)] backdrop-blur-md transition-all duration-200 ${
                centerPopup.ok
                  ? 'border-emerald-400/60 bg-[#081f1a]/75 text-emerald-100'
                  : 'border-rose-400/60 bg-[#250b12]/75 text-rose-100'
              }`}
            >
              <div className="mx-auto mb-2.5 flex h-12 w-12 items-center justify-center rounded-full border border-white/20 bg-black/25">
                {centerPopup.ok ? (
                  <CheckCircle2 className="h-7 w-7 text-emerald-300" aria-hidden="true" />
                ) : (
                  <ShieldAlert className="h-7 w-7 text-rose-300" aria-hidden="true" />
                )}
              </div>
              <div className="font-display text-base font-extrabold tracking-wide text-white">
                {centerPopup.ok ? 'กรอกไอเทมโค้ดสำเร็จ!' : 'กรอกไอเทมโค้ดไม่สำเร็จ'}
              </div>
              {centerPopup.codeId && (
                <div className="mt-1 inline-block rounded border border-white/20 bg-black/30 px-2.5 py-0.5 text-[11px] font-bold tracking-widest text-[#ffe7a3]">
                  {centerPopup.codeId}
                </div>
              )}
              <p className="mt-2 text-xs font-semibold leading-relaxed text-white/90">
                {centerPopup.message}
              </p>
            </div>
          </div>,
          document.body,
        )}
    </form>
  );
};

export interface RedeemCodeModalProps {
  open: boolean;
  onClose: () => void;
  user: User | null;
  playerSave: PlayerSaveData | null;
  characterSlots?: PlayerSaveData[];
  onOpenLogin: () => void;
  onRedeemed?: (result: RedeemCodeResult) => Promise<RedeemCodeResult | void> | RedeemCodeResult | void;
}

export const RedeemCodeModal: React.FC<RedeemCodeModalProps> = ({
  open,
  onClose,
  user,
  playerSave,
  characterSlots = [],
  onOpenLogin,
  onRedeemed,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="redeem-code-modal-title"
      onClick={onClose}
    >
      <div
        className="frost-ornate-card relative max-h-[calc(100dvh-1.5rem)] w-full max-w-md overflow-y-auto text-[#f0f6fc]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#d4af5f]/25 bg-gradient-to-r from-[#0b1c31] via-[#132944] to-[#0b1c31] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#e0b868]/50 bg-[#2a1f10]">
              <Gift className="h-5 w-5 text-[#f2d084]" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="redeem-code-modal-title"
                className="font-display text-base font-extrabold text-[#f7e7bf]"
              >
                กรอกไอเทมโค้ด
              </h2>
              <p className="text-[11px] text-[#c2c8d6]/75">
                ส่งของรางวัลเข้าเมนู รางวัล (Reward) ในเกมให้กดรับ
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่างกรอกไอเทมโค้ด"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#c59b4d]/25 bg-black/30 text-[#d8c79b] transition hover:border-[#e0b868] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {!user ? (
            <div className="space-y-4 rounded-lg border border-amber-400/30 bg-[#151b29] p-5 text-center">
              <ShieldAlert className="mx-auto h-10 w-10 text-[#f2d084]" aria-hidden="true" />
              <div className="space-y-1">
                <p className="text-sm font-bold text-[#f7e7bf]">กรุณาเข้าสู่ระบบก่อนใช้งาน</p>
                <p className="text-xs leading-relaxed text-[#c2c8d6]/80">
                  ระบบจะส่งของรางวัลจากไอเทมโค้ดเข้าสู่เมนู รางวัล (Reward) ในเกมเพื่อให้กดรับ
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenLogin();
                }}
                className="frost-gold-btn inline-flex min-h-[42px] w-full items-center justify-center gap-2 px-4 py-2 text-sm font-extrabold text-[#1c1304]"
              >
                <LogIn className="h-4 w-4" aria-hidden="true" />
                <span>เข้าสู่ระบบ / สมัครไอดี</span>
              </button>
            </div>
          ) : (
            <RedeemCodeForm
              user={user}
              playerSave={playerSave}
              characterSlots={characterSlots}
              onRedeemed={onRedeemed}
              resetToken={open}
              idPrefix="modal-redeem"
            />
          )}
        </div>
      </div>
    </div>
  );
};
