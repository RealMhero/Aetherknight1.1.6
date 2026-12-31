import * as THREE from 'three';
import {
  clearAssetFailure,
  NAMEPLATE_BANNER_ICON_URL,
  reportAssetFailure,
} from '../config/assetManifest';

export interface BannerNameplateOptions {
  text: string;
  subtitle?: string;
  guildName?: string;
  variant: 'player' | 'remote_player' | 'npc' | 'monster' | 'boss' | 'portal';
  isMaxLevel?: boolean;
  isGm?: boolean;
  accentHex?: string;
  /** Optional explicit text fill color (e.g. level-difference red/white/blue for monsters) */
  textColorHex?: string;
  hpRatio?: number;
}

const NAMEPLATE_SUPERSAMPLE = 2;

interface RedrawEntry {
  texture: THREE.CanvasTexture;
  options: BannerNameplateOptions;
}

interface BannerSpriteRegion {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  capFrac: number;
  textCenterOffsetRatio: number;
}

// Measured pixel regions inside the 2688x1512 3805.png banner sheet
const BANNER_SHEET_REGIONS: Record<'standard' | 'royal', BannerSpriteRegion> = {
  // Top-left dark ornate bronze-steel frame (1146x271)
  standard: {
    sx: 124,
    sy: 330,
    sw: 1146,
    sh: 271,
    capFrac: 0.255,
    textCenterOffsetRatio: 0.50,
  },
  // Top-right golden winged royal crest frame (1184x350)
  royal: {
    sx: 1396,
    sy: 259,
    sw: 1184,
    sh: 350,
    capFrac: 0.265,
    textCenterOffsetRatio: 0.55,
  },
};

let cachedBannerImg: HTMLImageElement | null = null;
let cachedBannerObjectUrl: string | null = null;
let bannerLoadStarted = false;
let bannerLoadSucceeded = false;
const activeTextures = new Set<RedrawEntry>();

function notifyAllBannerTextures(): void {
  for (const entry of activeTextures) {
    // Normal monsters and frameless players don't depend on 3805.png
    const isFramelessPlayer =
      (entry.options.variant === 'player' || entry.options.variant === 'remote_player') &&
      !entry.options.isGm;
    if (entry.options.variant === 'monster' || isFramelessPlayer) continue;
    try {
      const canvas = entry.texture.image as HTMLCanvasElement | undefined;
      if (canvas && canvas instanceof HTMLCanvasElement) {
        const nextDims = measureBannerDimensions(entry.options);
        const pxW = nextDims.width * NAMEPLATE_SUPERSAMPLE;
        const pxH = nextDims.height * NAMEPLATE_SUPERSAMPLE;
        if (canvas.width !== pxW || canvas.height !== pxH) {
          canvas.width = pxW;
          canvas.height = pxH;
        }
        paintBannerNameplateCanvas(canvas, entry.options);
        entry.texture.needsUpdate = true;
      }
    } catch {
      // Ignore disposed textures
    }
  }
}

async function fetchBannerViaBlobFallback(): Promise<boolean> {
  if (typeof fetch === 'undefined' || typeof URL === 'undefined') return false;
  try {
    const res = await fetch(NAMEPLATE_BANNER_ICON_URL, {
      mode: 'cors',
      cache: 'reload',
    });
    if (!res.ok) return false;
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    return await new Promise<boolean>((resolve) => {
      const blobImg = new Image();
      blobImg.onload = () => {
        if (cachedBannerObjectUrl) {
          URL.revokeObjectURL(cachedBannerObjectUrl);
        }
        cachedBannerObjectUrl = objUrl;
        cachedBannerImg = blobImg;
        bannerLoadSucceeded = true;
        clearAssetFailure(NAMEPLATE_BANNER_ICON_URL);
        notifyAllBannerTextures();
        resolve(true);
      };
      blobImg.onerror = () => {
        URL.revokeObjectURL(objUrl);
        resolve(false);
      };
      blobImg.src = objUrl;
    });
  } catch {
    return false;
  }
}

export function ensureNameplateBannerLoaded(): void {
  if (bannerLoadStarted || typeof Image === 'undefined') return;
  bannerLoadStarted = true;
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    cachedBannerImg = img;
    bannerLoadSucceeded = true;
    clearAssetFailure(NAMEPLATE_BANNER_ICON_URL);
    notifyAllBannerTextures();
  };
  img.onerror = () => {
    void fetchBannerViaBlobFallback().then((recovered) => {
      if (recovered) return;
      bannerLoadSucceeded = false;
      reportAssetFailure({
        logicalPath: NAMEPLATE_BANNER_ICON_URL,
        fileName: '3805.png',
        url: NAMEPLATE_BANNER_ICON_URL,
        category: 'image',
        reason: 'โหลดป้ายชื่อ (3805.png) ไม่สำเร็จ — ใช้กรอบลายทองสำรอง',
      });
    });
  };
  img.src = NAMEPLATE_BANNER_ICON_URL;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawCrownIcon(ctx: CanvasRenderingContext2D, cx: number, cy: number, scale: number): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  const grad = ctx.createLinearGradient(0, -14, 0, 10);
  grad.addColorStop(0, '#fff7cc');
  grad.addColorStop(0.5, '#fbbf24');
  grad.addColorStop(1, '#b45309');
  ctx.fillStyle = grad;
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-16, 8);
  ctx.lineTo(-19, -8);
  ctx.lineTo(-8, -1);
  ctx.lineTo(0, -14);
  ctx.lineTo(8, -1);
  ctx.lineTo(19, -8);
  ctx.lineTo(16, 8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#fef08a';
  for (const px of [-18, 0, 18]) {
    const py = px === 0 ? -15 : -9;
    ctx.beginPath();
    ctx.arc(px, py, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function computeBannerMetrics(options: BannerNameplateOptions): {
  width: number;
  height: number;
  guildReserve: number;
  topOffset: number;
  bannerH: number;
  capDstW: number;
  region: BannerSpriteRegion;
} {
  const dummyCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  const ctx = dummyCanvas?.getContext('2d');
  const mainText = options.text.trim() || 'Knight';
  const hasSubtitle = Boolean(options.subtitle?.trim());
  const hasHp = typeof options.hpRatio === 'number';
  const isMax = Boolean(options.isMaxLevel);
  const isMonsterFrameless = options.variant === 'monster';
  const isPlayerBanner = options.variant === 'player' || options.variant === 'remote_player';
  const isFramelessPlayer = isPlayerBanner && !options.isGm;
  const guildText = isPlayerBanner ? (options.guildName?.trim() || '') : '';
  const hasGuild = guildText.length > 0;
  const useRoyalFrame = isMax || options.variant === 'boss';
  const region = useRoyalFrame ? BANNER_SHEET_REGIONS.royal : BANNER_SHEET_REGIONS.standard;

  if (isMonsterFrameless) {
    let measuredMain = mainText.length * 17;
    if (ctx) {
      ctx.font = '800 30px "Noto Sans Thai", "Cinzel", sans-serif';
      measuredMain = ctx.measureText(mainText).width;
    }
    const width = Math.min(820, Math.max(160, Math.ceil(measuredMain) + 38));
    const height = hasHp ? 76 : 56;
    return { width, height, guildReserve: 0, topOffset: 2, bannerH: height - 4, capDstW: 0, region };
  }

  if (isFramelessPlayer) {
    const displayText =
      hasSubtitle && options.subtitle && !mainText.includes(options.subtitle.trim())
        ? `${mainText} ${options.subtitle.trim()}`
        : mainText;
    let measuredMain = displayText.length * 15;
    let measuredGuild = guildText.length * 12;
    if (ctx) {
      ctx.font = '800 26px "Noto Sans Thai", "Cinzel", sans-serif';
      measuredMain = ctx.measureText(displayText).width;
      if (hasGuild) {
        ctx.font = '800 20px "Noto Sans Thai", "Cinzel", sans-serif';
        measuredGuild = ctx.measureText(`[${guildText}]`).width;
      }
    }
    const guildReserve = hasGuild ? 30 : 0;
    const hpReserve = hasHp ? 18 : 0;
    const textRowH = 44;
    const height = guildReserve + textRowH + hpReserve;
    const width = Math.min(1800, Math.max(100, Math.ceil(Math.max(measuredMain, measuredGuild)) + 28));
    return { width, height, guildReserve, topOffset: 0, bannerH: textRowH, capDstW: 0, region };
  }

  const guildReserve = hasGuild ? 36 : 0;
  const topOffset = isMax ? 16 : 2;
  const hpReserve = hasHp ? 20 : 0;
  let bannerH = hasSubtitle ? (isPlayerBanner ? 116 : 114) : 88;
  if (isMax) bannerH += 14;
  const height = guildReserve + topOffset + bannerH + hpReserve + 4;
  const capSrcW = Math.floor(region.sw * region.capFrac);
  const capDstW = Math.max(26, Math.round(bannerH * (capSrcW / region.sh)));

  let measuredMain = mainText.length * 16;
  let measuredSub = (options.subtitle?.trim().length ?? 0) * 11;
  let measuredGuild = guildText.length * 13;
  if (ctx) {
    ctx.font = `800 ${isMax ? 28 : 26}px "Noto Sans Thai", "Cinzel", sans-serif`;
    measuredMain = ctx.measureText(mainText).width;
    if (hasSubtitle && options.subtitle) {
      ctx.font = '700 18px "Noto Sans Thai", "Cinzel", sans-serif';
      measuredSub = ctx.measureText(options.subtitle.trim()).width;
    }
    if (hasGuild) {
      ctx.font = '800 22px "Noto Sans Thai", "Cinzel", sans-serif';
      measuredGuild = ctx.measureText(`[${guildText}]`).width;
    }
  }

  const contentW = Math.ceil(Math.max(measuredMain * 1.06, measuredSub * 1.06));
  const innerSlotPad = isPlayerBanner ? 64 : 44;
  const minSlotW = isPlayerBanner ? 76 : 108;
  const slotW = Math.max(minSlotW, contentW + innerSlotPad);
  const outerPadX = 14;
  const maxWidth = isPlayerBanner ? 2400 : 1120;
  const minGuildWidth = hasGuild ? Math.ceil(measuredGuild) + 40 : 0;
  const width = Math.min(maxWidth, Math.max(minGuildWidth, capDstW * 2 + slotW + outerPadX));

  return { width, height, guildReserve, topOffset, bannerH, capDstW, region };
}

function drawBannerBackdrop3Slice(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  region: BannerSpriteRegion,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  targetCapDstW: number,
): { ok: boolean; capDstW: number; midDstW: number } {
  try {
    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    if (natW <= 16 || natH <= 16) return { ok: false, capDstW: targetCapDstW, midDstW: Math.max(4, dw - targetCapDstW * 2) };

    const sx = Math.min(natW - 1, Math.max(0, region.sx));
    const sy = Math.min(natH - 1, Math.max(0, region.sy));
    const sw = Math.min(natW - sx, region.sw);
    const sh = Math.min(natH - sy, region.sh);
    if (sw <= 32 || sh <= 32) return { ok: false, capDstW: targetCapDstW, midDstW: Math.max(4, dw - targetCapDstW * 2) };

    const capSrcW = Math.floor(sw * region.capFrac);
    const midSrcW = sw - capSrcW * 2;
    const capDstW = Math.min(Math.floor(dw * 0.42), Math.max(24, targetCapDstW));
    const midDstW = Math.max(12, dw - capDstW * 2);

    ctx.drawImage(img, sx, sy, capSrcW, sh, dx, dy, capDstW, dh);
    ctx.drawImage(img, sx + capSrcW, sy, midSrcW, sh, dx + capDstW, dy, midDstW, dh);
    ctx.drawImage(img, sx + sw - capSrcW, sy, capSrcW, sh, dx + capDstW + midDstW, dy, capDstW, dh);
    return { ok: true, capDstW, midDstW };
  } catch {
    return { ok: false, capDstW: targetCapDstW, midDstW: Math.max(4, dw - targetCapDstW * 2) };
  }
}

export function measureBannerDimensions(options: BannerNameplateOptions): {
  width: number;
  height: number;
} {
  const metrics = computeBannerMetrics(options);
  return { width: metrics.width, height: metrics.height };
}

export function paintBannerNameplateCanvas(
  canvas: HTMLCanvasElement,
  options: BannerNameplateOptions,
): void {
  const isMonsterFrameless = options.variant === 'monster';
  const isPlayerBanner = options.variant === 'player' || options.variant === 'remote_player';
  const isFramelessPlayer = isPlayerBanner && !options.isGm;
  if (!isMonsterFrameless && !isFramelessPlayer) {
    ensureNameplateBannerLoaded();
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const metrics = computeBannerMetrics(options);
  const w = metrics.width;
  const h = metrics.height;
  const scaleX = canvas.width / Math.max(1, w);
  const scaleY = canvas.height / Math.max(1, h);

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.scale(scaleX, scaleY);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // Normal monsters: crisp frameless outlined text ONLY (no 3805.png box frame)
  if (isMonsterFrameless) {
    const centerX = w * 0.5;
    const textY = typeof options.hpRatio === 'number' ? 24 : h * 0.52;
    const maxTextW = Math.max(48, w - 20);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 30px "Noto Sans Thai", "Cinzel", sans-serif';
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;

    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.9)';
    ctx.shadowBlur = 1.5;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 1.5;
    ctx.lineWidth = 6.5;
    ctx.strokeStyle = 'rgba(4, 8, 18, 0.98)';
    ctx.strokeText(options.text, centerX, textY, maxTextW);
    ctx.shadowBlur = 0;
    ctx.fillStyle = options.textColorHex ?? '#ffffff';
    ctx.fillText(options.text, centerX, textY, maxTextW);
    ctx.restore();

    if (typeof options.hpRatio === 'number') {
      const ratio = Math.max(0, Math.min(1, options.hpRatio));
      const barW = Math.max(110, Math.min(w - 28, 220));
      const barH = 10;
      const barX = (w - barW) * 0.5;
      const barY = h - 18;
      drawRoundedRectPath(ctx, barX, barY, barW, barH, 5);
      ctx.fillStyle = 'rgba(10, 12, 18, 0.85)';
      ctx.fill();
      ctx.lineWidth = 1.25;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
      ctx.stroke();
      if (ratio > 0) {
        drawRoundedRectPath(ctx, barX + 1.5, barY + 1.5, Math.max(4, (barW - 3) * ratio), barH - 3, 3.5);
        const hpGrad = ctx.createLinearGradient(barX, barY, barX + barW, barY);
        hpGrad.addColorStop(0, '#dc2626');
        hpGrad.addColorStop(1, '#fb7185');
        ctx.fillStyle = hpGrad;
        ctx.fill();
      }
    }

    ctx.restore();
    return;
  }

  // Regular (non-GM) players: clean white text with level behind it, no background plate
  if (isFramelessPlayer) {
    const guildText = options.guildName?.trim() || '';
    const { guildReserve, bannerH } = metrics;
    const centerX = w * 0.5;

    if (guildText && guildReserve > 0) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '800 20px "Noto Sans Thai", "Cinzel", sans-serif';
      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;
      const guildLabel = `[${guildText}]`;
      const guildY = guildReserve * 0.48;
      const guildMaxW = Math.max(48, w - 16);
      ctx.shadowColor = 'rgba(0, 0, 0, 0.4)';
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 1;
      ctx.lineWidth = 4.5;
      ctx.strokeStyle = 'rgba(236, 253, 245, 0.98)';
      ctx.strokeText(guildLabel, centerX, guildY, guildMaxW);
      ctx.fillStyle = '#14532d';
      ctx.fillText(guildLabel, centerX, guildY, guildMaxW);
      ctx.restore();
    }

    const mainTrimmed = options.text.trim() || 'Knight';
    const subTrimmed = options.subtitle?.trim() || '';
    const displayText =
      subTrimmed && !mainTrimmed.includes(subTrimmed) ? `${mainTrimmed} ${subTrimmed}` : mainTrimmed;
    const textY = guildReserve + bannerH * 0.52;
    const maxTextW = Math.max(48, w - 16);

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 26px "Noto Sans Thai", "Cinzel", sans-serif';
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.92)';
    ctx.shadowBlur = 1.5;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 1.5;
    ctx.lineWidth = 5.5;
    ctx.strokeStyle = 'rgba(4, 8, 18, 0.98)';
    ctx.strokeText(displayText, centerX, textY, maxTextW);
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(displayText, centerX, textY, maxTextW);
    ctx.restore();

    if (typeof options.hpRatio === 'number') {
      const ratio = Math.max(0, Math.min(1, options.hpRatio));
      const barW = Math.max(104, Math.min(w - 24, 200));
      const barH = 10;
      const barX = (w - barW) * 0.5;
      const barY = guildReserve + bannerH + 2;
      drawRoundedRectPath(ctx, barX, barY, barW, barH, 5);
      ctx.fillStyle = 'rgba(10, 12, 18, 0.85)';
      ctx.fill();
      ctx.lineWidth = 1.25;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
      ctx.stroke();
      if (ratio > 0) {
        drawRoundedRectPath(ctx, barX + 1.5, barY + 1.5, Math.max(4, (barW - 3) * ratio), barH - 3, 3.5);
        const hpGrad = ctx.createLinearGradient(barX, barY, barX + barW, barY);
        hpGrad.addColorStop(0, '#16a34a');
        hpGrad.addColorStop(1, '#4ade80');
        ctx.fillStyle = hpGrad;
        ctx.fill();
      }
    }

    ctx.restore();
    return;
  }

  const isMax = Boolean(options.isMaxLevel);
  const isGm = Boolean(options.isGm);
  const hasSubtitle = Boolean(options.subtitle?.trim());
  const hasHp = typeof options.hpRatio === 'number';
  const guildText = isPlayerBanner ? (options.guildName?.trim() || '') : '';
  const { region, guildReserve, topOffset, bannerH, capDstW: idealCapDstW } = metrics;
  const bannerX = 7;
  const bannerY = guildReserve + topOffset;
  const bannerW = w - 14;

  // Draw Guild Name above the character nameplate in crisp high-contrast emerald
  if (guildText && guildReserve > 0) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 24px "Noto Sans Thai", "Cinzel", sans-serif';
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;
    const guildLabel = `[${guildText}]`;
    const guildY = guildReserve * 0.48;
    const guildMaxW = Math.max(48, w - 16);
    ctx.shadowColor = 'rgba(0, 0, 0, 0.6)';
    ctx.shadowBlur = 2;
    ctx.shadowOffsetY = 1;
    ctx.lineWidth = 5.5;
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.96)';
    ctx.strokeText(guildLabel, w * 0.5, guildY, guildMaxW);
    ctx.fillStyle = '#4ade80';
    ctx.fillText(guildLabel, w * 0.5, guildY, guildMaxW);
    ctx.restore();
  }

  let paintedBannerImg = false;
  let actualCapDstW = Math.min(Math.floor(bannerW * 0.42), idealCapDstW);
  let midDstW = Math.max(24, bannerW - actualCapDstW * 2);

  if (bannerLoadSucceeded && cachedBannerImg) {
    ctx.save();
    if (isGm) {
      ctx.shadowColor = 'rgba(239, 68, 68, 0.72)';
      ctx.shadowBlur = 4;
      ctx.filter = 'saturate(1.18) contrast(1.08)';
    } else if (options.variant === 'boss') {
      ctx.filter = 'hue-rotate(-18deg) saturate(1.28) brightness(1.04)';
    } else if (options.variant === 'portal') {
      ctx.filter = 'hue-rotate(155deg) saturate(1.18) brightness(1.06)';
    } else if (isMax) {
      ctx.filter = 'saturate(1.25) brightness(1.08)';
    }
    const sliceRes = drawBannerBackdrop3Slice(
      ctx,
      cachedBannerImg,
      region,
      bannerX,
      bannerY,
      bannerW,
      bannerH,
      idealCapDstW,
    );
    paintedBannerImg = sliceRes.ok;
    actualCapDstW = sliceRes.capDstW;
    midDstW = sliceRes.midDstW;
    ctx.restore();
  }

  if (!paintedBannerImg) {
    // Fallback vector banner only if 3805.png failed or is still downloading
    const bgGrad = ctx.createLinearGradient(0, bannerY, 0, bannerY + bannerH);
    if (isGm) {
      bgGrad.addColorStop(0, 'rgba(69, 10, 15, 0.95)');
      bgGrad.addColorStop(0.5, 'rgba(30, 8, 12, 0.96)');
      bgGrad.addColorStop(1, 'rgba(127, 29, 29, 0.95)');
    } else if (isMax) {
      bgGrad.addColorStop(0, 'rgba(69, 26, 3, 0.94)');
      bgGrad.addColorStop(0.5, 'rgba(30, 16, 8, 0.96)');
      bgGrad.addColorStop(1, 'rgba(92, 45, 10, 0.94)');
    } else if (options.variant === 'boss') {
      bgGrad.addColorStop(0, 'rgba(69, 10, 10, 0.92)');
      bgGrad.addColorStop(1, 'rgba(24, 6, 10, 0.95)');
    } else {
      bgGrad.addColorStop(0, 'rgba(15, 23, 42, 0.92)');
      bgGrad.addColorStop(1, 'rgba(9, 13, 24, 0.95)');
    }
    drawRoundedRectPath(ctx, bannerX, bannerY, bannerW, bannerH, 14);
    ctx.fillStyle = bgGrad;
    ctx.fill();
    ctx.lineWidth = isGm || isMax ? 3 : 2;
    ctx.strokeStyle = isGm
      ? '#ef4444'
      : isMax
        ? '#fde047'
        : options.accentHex ??
          (options.variant === 'boss'
            ? '#f87171'
            : options.variant === 'npc'
              ? '#fbbf24'
              : options.variant === 'portal'
                ? '#38bdf8'
                : '#cbd5e1');
    ctx.stroke();
    if (isMax) {
      drawCrownIcon(ctx, w / 2, bannerY + 2, 0.72);
    }
  } else if (isMax) {
    drawCrownIcon(ctx, w / 2, bannerY + 4, 0.74);
  }

  // Strictly constrain text inside the blank center slot of the banner art
  const slotCenterX = bannerX + actualCapDstW + midDstW / 2;
  const maxTextW = Math.max(28, midDstW - 18);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const bandMid = bannerY + bannerH * (paintedBannerImg ? region.textCenterOffsetRatio : 0.5);
  const mainCenterY = hasSubtitle ? bandMid - bannerH * 0.14 : bandMid;

  ctx.save();
  if (isGm) {
    ctx.shadowColor = 'rgba(69, 10, 10, 0.85)';
    ctx.shadowBlur = 2;
    ctx.shadowOffsetY = 1;
  } else {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.9)';
    ctx.shadowBlur = 1.5;
    ctx.shadowOffsetY = 1.5;
  }

  ctx.font = `800 ${isMax ? 28 : 26}px "Noto Sans Thai", "Cinzel", sans-serif`;
  ctx.lineJoin = 'round';
  ctx.lineWidth = 5;
  ctx.strokeStyle = isGm ? 'rgba(69, 10, 10, 0.96)' : 'rgba(0, 0, 0, 0.95)';
  ctx.strokeText(options.text, slotCenterX, mainCenterY, maxTextW);

  if (options.textColorHex && !isGm && !isMax) {
    ctx.fillStyle = options.textColorHex;
  } else if (isGm) {
    const gmGrad = ctx.createLinearGradient(0, mainCenterY - 14, 0, mainCenterY + 14);
    gmGrad.addColorStop(0, '#ffe4e6');
    gmGrad.addColorStop(0.45, '#f87171');
    gmGrad.addColorStop(1, '#dc2626');
    ctx.fillStyle = gmGrad;
  } else if (isMax) {
    const textGrad = ctx.createLinearGradient(0, mainCenterY - 14, 0, mainCenterY + 14);
    textGrad.addColorStop(0, '#fffbeb');
    textGrad.addColorStop(0.45, '#fde047');
    textGrad.addColorStop(1, '#f59e0b');
    ctx.fillStyle = textGrad;
  } else if (options.variant === 'boss') {
    ctx.fillStyle = '#fecaca';
  } else if (options.variant === 'npc') {
    ctx.fillStyle = '#fef08a';
  } else if (options.variant === 'portal') {
    ctx.fillStyle = '#bae6fd';
  } else if (options.variant === 'remote_player') {
    ctx.fillStyle = '#e0f2fe';
  } else {
    ctx.fillStyle = '#f8fafc';
  }
  ctx.fillText(options.text, slotCenterX, mainCenterY, maxTextW);

  if (hasSubtitle && options.subtitle) {
    const subY = bandMid + bannerH * 0.17;
    ctx.font = '700 18px "Noto Sans Thai", "Cinzel", sans-serif';
    ctx.lineWidth = 4;
    ctx.strokeStyle = isGm ? 'rgba(69, 10, 10, 0.94)' : 'rgba(0, 0, 0, 0.92)';
    ctx.strokeText(options.subtitle, slotCenterX, subY, maxTextW);
    ctx.fillStyle = isGm ? '#fda4af' : isMax ? '#fde68a' : options.accentHex ?? '#e2e8f0';
    ctx.fillText(options.subtitle, slotCenterX, subY, maxTextW);
  }
  ctx.restore();

  if (hasHp) {
    const ratio = Math.max(0, Math.min(1, options.hpRatio ?? 1));
    const barW = Math.max(120, bannerW - 56);
    const barH = 12;
    const barX = (w - barW) / 2;
    const barY = bannerY + bannerH + 4;
    drawRoundedRectPath(ctx, barX, barY, barW, barH, 6);
    ctx.fillStyle = 'rgba(10, 12, 18, 0.88)';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = isGm ? 'rgba(239, 68, 68, 0.8)' : isMax ? 'rgba(251, 191, 36, 0.7)' : 'rgba(255, 255, 255, 0.35)';
    ctx.stroke();

    if (ratio > 0) {
      drawRoundedRectPath(ctx, barX + 2, barY + 2, Math.max(4, (barW - 4) * ratio), barH - 4, 4);
      const hpGrad = ctx.createLinearGradient(barX, barY, barX + barW, barY);
      if (options.variant === 'boss') {
        hpGrad.addColorStop(0, '#b91c1c');
        hpGrad.addColorStop(1, '#f97316');
      } else {
        hpGrad.addColorStop(0, '#16a34a');
        hpGrad.addColorStop(1, '#4ade80');
      }
      ctx.fillStyle = hpGrad;
      ctx.fill();
    }
  }

  ctx.restore();
}

export function createBannerNameplateTexture(
  options: BannerNameplateOptions,
): {
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  worldWidth: number;
  worldHeight: number;
  update: (next: Partial<BannerNameplateOptions>) => void;
  dispose: () => void;
} {
  const dims = measureBannerDimensions(options);
  const canvas = document.createElement('canvas');
  canvas.width = dims.width * NAMEPLATE_SUPERSAMPLE;
  canvas.height = dims.height * NAMEPLATE_SUPERSAMPLE;

  const currentOptions: BannerNameplateOptions = { ...options };
  paintBannerNameplateCanvas(canvas, currentOptions);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = 1;

  const entry: RedrawEntry = { texture, options: currentOptions };
  activeTextures.add(entry);

  const pixelsPerMeter = 128;
  const handle = {
    canvas,
    texture,
    worldWidth: dims.width / pixelsPerMeter,
    worldHeight: dims.height / pixelsPerMeter,
    update: (next: Partial<BannerNameplateOptions>) => {
      Object.assign(currentOptions, next);
      const nextDims = measureBannerDimensions(currentOptions);
      const pxW = nextDims.width * NAMEPLATE_SUPERSAMPLE;
      const pxH = nextDims.height * NAMEPLATE_SUPERSAMPLE;
      if (canvas.width !== pxW || canvas.height !== pxH) {
        canvas.width = pxW;
        canvas.height = pxH;
        handle.worldWidth = nextDims.width / pixelsPerMeter;
        handle.worldHeight = nextDims.height / pixelsPerMeter;
      }
      paintBannerNameplateCanvas(canvas, currentOptions);
      texture.needsUpdate = true;
    },
    dispose: () => {
      activeTextures.delete(entry);
      texture.dispose();
    },
  };
  return handle;
}
