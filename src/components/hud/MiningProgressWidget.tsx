import React from 'react';
import { Pickaxe } from 'lucide-react';
import { pickText, useLanguage } from '../../config/i18n';
import { resolveAssetUrl } from '../../config/assetManifest';
import type { HudSnapshot } from '../../game/GameEngine';

export interface MiningProgressWidgetProps {
  mining: HudSnapshot['mining'];
  crystalSeals: number;
  onStartMining?: () => void;
  onToggleAutoMining?: () => void;
}

export const MiningProgressWidget: React.FC<MiningProgressWidgetProps> = ({
  mining,
  crystalSeals,
  onStartMining,
  onToggleAutoMining,
}) => {
  const [lang] = useLanguage();

  return (
    <div
      className="pointer-events-auto relative flex w-[min(92vw,340px)] flex-col gap-1.5 rounded-xl border border-sky-400/45 bg-stone-950/45 px-3.5 py-2 text-amber-50 shadow-[0_8px_22px_rgba(14,165,233,0.22)]"
      onPointerDown={(e) => e.stopPropagation()}
    >
      {mining.toast && (
        <div className="pointer-events-none absolute -top-9 left-1/2 z-10 max-w-[92vw] -translate-x-1/2 whitespace-nowrap rounded-md border border-emerald-400/55 bg-emerald-950/75 px-3 py-1 text-center text-[10.5px] font-bold text-emerald-200 shadow-lg">
          {mining.toast}
        </div>
      )}

      <div className="flex items-center justify-between gap-2 border-b border-sky-300/20 pb-1">
        <span className="flex min-w-0 items-center gap-1.5 text-xs font-extrabold text-sky-100 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
          <Pickaxe className="h-3.5 w-3.5 shrink-0 text-sky-300" aria-hidden="true" />
          <span className="truncate">
            {mining.nearbyOreName ?? pickText(lang, 'กองแร่ผนึกคริสตั้น', 'Crystal Seal Vein')}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-1.5 rounded border border-sky-400/35 bg-stone-900/55 px-1.5 py-0.5 text-[10px] font-bold text-amber-200 tabular-nums">
          <img
            src={resolveAssetUrl('/ui/drops/crystal-seal-ore.webp')}
            alt=""
            draggable={false}
            referrerPolicy="no-referrer"
            className="h-4 w-4 shrink-0 rounded-sm object-contain"
          />
          <span>
            {pickText(lang, 'ผนึกคริสตั้น:', 'Crystal Seals:')} {crystalSeals.toLocaleString()}
          </span>
        </span>
      </div>

      <div className="flex items-center justify-between gap-2 text-[10px] drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
        <span className="text-amber-100/90">
          {pickText(lang, 'เวลาขุด:', 'Time:')}{' '}
          <strong className="text-sky-200">
            {mining.durationSec.toFixed(0)} {pickText(lang, 'วิ / ชิ้น', 's / ore')}
          </strong>
        </span>
        {mining.gloveDurability > 0 ? (
          <span className="font-bold text-emerald-300 tabular-nums">
            {pickText(lang, `ถุงมือขุดแร่ (${mining.gloveDurability}/100)`, `Glove (${mining.gloveDurability}/100)`)}
          </span>
        ) : (
          <span className="text-amber-200/80">{pickText(lang, 'ไม่มีถุงมือขุดแร่', 'No Mining Glove')}</span>
        )}
      </div>

      {mining.active && (
        <div className="space-y-1">
          <div className="h-2.5 w-full overflow-hidden rounded-full border border-sky-400/45 bg-stone-900/55">
            <div
              className="h-full bg-gradient-to-r from-sky-400/90 via-cyan-300/90 to-amber-300/90 transition-[width] duration-100"
              style={{ width: `${Math.round(mining.progress * 100)}%` }}
            />
          </div>
          <div className="flex justify-between text-[10px] font-bold text-sky-100 tabular-nums drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
            <span>
              {mining.autoMode
                ? pickText(lang, 'กำลังขุดแร่อัตโนมัติ...', 'Auto-mining...')
                : pickText(lang, 'กำลังขุดแร่...', 'Mining...')}
            </span>
            <span>{Math.round(mining.progress * 100)}%</span>
          </div>
        </div>
      )}

      {mining.nearbyOreId && (
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          <button
            type="button"
            onClick={onStartMining}
            className="knight-ornate-btn min-w-fit flex-1 whitespace-nowrap rounded-lg bg-stone-900/60 px-4 py-1.5 text-[11px] font-extrabold text-sky-100 hover:brightness-110"
          >
            {pickText(lang, 'ขุดแร่ [E]', 'Mine [E]')}
          </button>
          <button
            type="button"
            onClick={onToggleAutoMining}
            className={`knight-ornate-btn min-w-fit flex-1 whitespace-nowrap rounded-lg bg-stone-900/60 px-4 py-1.5 text-[11px] font-extrabold hover:brightness-110 ${
              mining.autoMode ? 'knight-ornate-btn-active text-rose-200' : 'text-amber-100'
            }`}
          >
            {mining.autoMode
              ? pickText(lang, 'หยุดออโต้ขุด', 'Stop Auto')
              : pickText(lang, 'ออโต้ขุด', 'Auto Mine')}
          </button>
        </div>
      )}
    </div>
  );
};
