import React, { useMemo, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import type { MinimapHudState } from '../../game/GameEngine';

interface MinimapWidgetProps {
  minimap: MinimapHudState;
  onOpenWorldMap?: () => void;
}

const ZOOM_STEPS = [26, 38, 54, 76]; // world meters visible as radius around player

export const MinimapWidget: React.FC<MinimapWidgetProps> = React.memo(({ minimap, onOpenWorldMap }) => {
  const [zoomIdx, setZoomIdx] = useState(1); // default 38m radius
  const viewRadius = ZOOM_STEPS[zoomIdx] ?? 38;

  const palette = useMemo(() => {
    switch (minimap.biome) {
      case 'village':
        return { bg: '#23281e', land: '#3b4530', ring: '#596643', grid: 'rgba(218,195,130,0.12)' };
      case 'desert':
      case 'pharaoh':
        return { bg: '#2b2016', land: '#543f26', ring: '#7b5c34', grid: 'rgba(245,205,135,0.12)' };
      case 'demon_dungeon':
      case 'dungeon':
        return { bg: '#181014', land: '#301b22', ring: '#5e2c35', grid: 'rgba(248,113,113,0.12)' };
      default:
        return { bg: '#1b1d19', land: '#373b2f', ring: '#4e5440', grid: 'rgba(214,200,150,0.11)' };
    }
  }, [minimap.biome]);

  const coordX = Math.round(minimap.playerX);
  const coordY = Math.round(minimap.playerZ);

  // Convert world (x, z) to normalized radar SVG coords (center = 50, 50; playable edge = 46)
  const toRadar = (wx: number, wz: number): { rx: number; ry: number; inside: boolean } => {
    const dx = wx - minimap.playerX;
    const dz = wz - minimap.playerZ;
    const nx = dx / viewRadius;
    const ny = dz / viewRadius;
    const dist = Math.hypot(nx, ny);
    const maxR = 0.9;
    const clamped = dist > maxR ? maxR / dist : 1;
    return {
      rx: 50 + nx * clamped * 44,
      ry: 50 + ny * clamped * 44,
      inside: dist <= 0.94,
    };
  };

  // Player facing arrow rotation (Three.js yaw=0 faces +Z = down on top-down North-up map)
  const arrowDeg = 180 - (minimap.playerYaw * 180) / Math.PI;

  // Map boundary circle relative to player
  const mapCenter = toRadar(0, 0);
  const mapCircleR = (minimap.playableRadius / viewRadius) * 44;

  return (
    <div
      className="pointer-events-auto relative flex shrink-0 flex-col items-center select-none"
      onPointerDown={(e) => e.stopPropagation()}
      aria-label="มินิแมพ"
    >
      {/* Ornate Dark Parchment Title Header Plate (Map Name + X, Y) */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onOpenWorldMap?.();
        }}
        title="แตะเพื่อเปิดแผนที่ภูมิประเทศ / วาร์ป"
        aria-label="เปิดแผนที่ภูมิประเทศ"
        className="relative z-20 -mb-[calc(2*var(--hud-u))] flex min-w-[calc(108*var(--hud-u))] max-w-[calc(132*var(--hud-u))] cursor-pointer flex-col items-center rounded-[calc(5*var(--hud-u))] border border-[#cfa15a]/85 bg-gradient-to-b from-[#201a13]/95 via-[#13100c]/95 to-[#1b150f]/95 px-[calc(8*var(--hud-u))] py-[calc(2.5*var(--hud-u))] shadow-[0_3px_10px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,228,166,0.28)] transition hover:brightness-120"
      >
        <span className="max-w-full truncate font-display text-[calc(8.5*var(--hud-u))] font-black leading-tight text-amber-100 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
          {minimap.mapName}
        </span>
        <span className="text-[calc(7.2*var(--hud-u))] font-bold leading-tight tabular-nums text-amber-200/85">
          X: {coordX}, Y: {coordY}
        </span>
        {/* Left/Right decorative diamond studs */}
        <span
          aria-hidden="true"
          className="absolute -left-[calc(3*var(--hud-u))] top-1/2 h-[calc(5.5*var(--hud-u))] w-[calc(5.5*var(--hud-u))] -translate-y-1/2 rotate-45 border border-[#e3b96c] bg-[#2a2015]"
        />
        <span
          aria-hidden="true"
          className="absolute -right-[calc(3*var(--hud-u))] top-1/2 h-[calc(5.5*var(--hud-u))] w-[calc(5.5*var(--hud-u))] -translate-y-1/2 rotate-45 border border-[#e3b96c] bg-[#2a2015]"
        />
      </button>

      {/* Circular Ornate Antique Gold/Bronze Bezel */}
      <div
        role="button"
        tabIndex={0}
        onClick={(e) => {
          e.stopPropagation();
          onOpenWorldMap?.();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpenWorldMap?.();
          }
        }}
        title="แตะเพื่อเปิดแผนที่ภูมิประเทศ / จุดวาป"
        aria-label="แตะเพื่อเปิดแผนที่ภูมิประเทศ"
        className="relative h-[calc(94*var(--hud-u))] w-[calc(94*var(--hud-u))] cursor-pointer rounded-full p-[calc(4*var(--hud-u))] shadow-[0_6px_18px_rgba(0,0,0,0.85)] transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-amber-300"
        style={{
          background: 'conic-gradient(from 0deg, #6e4f23, #d8ac5e, #4a3519, #b98c44, #6e4f23, #e6c27a, #4a3519, #b98c44, #6e4f23)',
        }}
      >
        {/* Inner dark metallic ring */}
        <div className="relative h-full w-full overflow-hidden rounded-full border border-[#2a1d0d] bg-[#14120e] shadow-[inset_0_2px_10px_rgba(0,0,0,0.95)]">
          <svg viewBox="0 0 100 100" className="h-full w-full block" aria-hidden="true">
            <defs>
              <clipPath id="ak-minimap-clip">
                <circle cx="50" cy="50" r="49" />
              </clipPath>
              <radialGradient id="ak-minimap-vignette" cx="50%" cy="50%" r="50%">
                <stop offset="55%" stopColor="rgba(0,0,0,0)" />
                <stop offset="100%" stopColor="rgba(0,0,0,0.62)" />
              </radialGradient>
            </defs>

            <g clipPath="url(#ak-minimap-clip)">
              {/* Base terrain background */}
              <rect x="0" y="0" width="100" height="100" fill={palette.bg} />

              {/* Playable arena floor */}
              <circle
                cx={mapCenter.rx}
                cy={mapCenter.ry}
                r={Math.max(4, Math.min(200, mapCircleR))}
                fill={palette.land}
                stroke={palette.ring}
                strokeWidth="1.3"
              />

              {/* Subtle organic radar grid & range rings */}
              <circle cx="50" cy="50" r="15" fill="none" stroke={palette.grid} strokeWidth="0.6" />
              <circle cx="50" cy="50" r="30" fill="none" stroke={palette.grid} strokeWidth="0.6" />
              <line x1="50" y1="0" x2="50" y2="100" stroke={palette.grid} strokeWidth="0.5" />
              <line x1="0" y1="50" x2="100" y2="50" stroke={palette.grid} strokeWidth="0.5" />

              {/* Entities */}
              {minimap.entities.map((e, i) => {
                const pt = toRadar(e.x, e.z);
                if (!pt.inside && e.kind !== 'portal' && e.kind !== 'boss') return null;
                if (e.kind === 'portal') {
                  return (
                    <rect
                      key={`p-${i}`}
                      x={pt.rx - 2.3}
                      y={pt.ry - 2.3}
                      width="4.6"
                      height="4.6"
                      transform={`rotate(45 ${pt.rx} ${pt.ry})`}
                      fill="#38bdf8"
                      stroke="#e0f2fe"
                      strokeWidth="0.6"
                    />
                  );
                }
                if (e.kind === 'npc') {
                  return (
                    <circle
                      key={`n-${i}`}
                      cx={pt.rx}
                      cy={pt.ry}
                      r="1.9"
                      fill="#fbbf24"
                      stroke="#451a03"
                      strokeWidth="0.5"
                    />
                  );
                }
                if (e.kind === 'player') {
                  return (
                    <circle
                      key={`pl-${i}`}
                      cx={pt.rx}
                      cy={pt.ry}
                      r="2.1"
                      fill="#34d399"
                      stroke="#064e3b"
                      strokeWidth="0.6"
                    />
                  );
                }
                if (e.kind === 'boss') {
                  return (
                    <circle
                      key={`b-${i}`}
                      cx={pt.rx}
                      cy={pt.ry}
                      r="3.1"
                      fill="#ef4444"
                      stroke="#fde047"
                      strokeWidth="1.0"
                    />
                  );
                }
                return (
                  <circle
                    key={`m-${i}`}
                    cx={pt.rx}
                    cy={pt.ry}
                    r="1.65"
                    fill="#f87171"
                    stroke="#450a0a"
                    strokeWidth="0.4"
                  />
                );
              })}

              {/* Center Player Directional Marker */}
              <g transform={`translate(50 50) rotate(${arrowDeg})`}>
                <circle cx="0" cy="0" r="3.4" fill="rgba(253,224,71,0.28)" />
                <path
                  d="M0 -4.8 L3.2 3.2 L0 1.4 L-3.2 3.2 Z"
                  fill="#fef08a"
                  stroke="#451a03"
                  strokeWidth="0.7"
                />
              </g>

              {/* Soft antique rim vignette */}
              <circle cx="50" cy="50" r="49" fill="url(#ak-minimap-vignette)" />
            </g>
          </svg>
        </div>

        {/* North Compass Badge ("N") */}
        <span
          aria-hidden="true"
          className="font-display pointer-events-none absolute top-[calc(1*var(--hud-u))] left-1/2 z-20 flex h-[calc(15*var(--hud-u))] w-[calc(15*var(--hud-u))] -translate-x-1/2 items-center justify-center rounded-full border border-[#e3b96c] bg-[#1a140d] text-[calc(7.8*var(--hud-u))] font-black leading-none text-amber-200 shadow"
        >
          N
        </span>

        {/* Decorative East/West/South diamond compass finials */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -left-[calc(2.5*var(--hud-u))] top-1/2 h-[calc(7*var(--hud-u))] w-[calc(7*var(--hud-u))] -translate-y-1/2 rotate-45 border border-[#e6c27a] bg-[#785525]"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -right-[calc(2.5*var(--hud-u))] top-1/2 h-[calc(7*var(--hud-u))] w-[calc(7*var(--hud-u))] -translate-y-1/2 rotate-45 border border-[#e6c27a] bg-[#785525]"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-[calc(2.5*var(--hud-u))] left-1/2 h-[calc(7*var(--hud-u))] w-[calc(7*var(--hud-u))] -translate-x-1/2 rotate-45 border border-[#e6c27a] bg-[#785525]"
        />

        {/* Zoom + Button (bottom-right rim) */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setZoomIdx((i) => Math.max(0, i - 1));
          }}
          disabled={zoomIdx === 0}
          aria-label="ซูมเข้ามินิแมพ"
          title="ซูมเข้า"
          className="tactile-hud-btn absolute bottom-[calc(11*var(--hud-u))] -right-[calc(3*var(--hud-u))] z-20 flex h-[calc(17*var(--hud-u))] w-[calc(17*var(--hud-u))] items-center justify-center rounded-full border border-[#e3b96c] bg-gradient-to-b from-[#3d2d18] to-[#1a130b] text-amber-200 shadow-md hover:brightness-125 disabled:opacity-45"
        >
          <Plus className="h-[calc(9.5*var(--hud-u))] w-[calc(9.5*var(--hud-u))]" />
        </button>

        {/* Zoom - Button (bottom rim beside +) */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setZoomIdx((i) => Math.min(ZOOM_STEPS.length - 1, i + 1));
          }}
          disabled={zoomIdx === ZOOM_STEPS.length - 1}
          aria-label="ซูมออกมินิแมพ"
          title="ซูมออก"
          className="tactile-hud-btn absolute -bottom-[calc(4*var(--hud-u))] right-[calc(15*var(--hud-u))] z-20 flex h-[calc(17*var(--hud-u))] w-[calc(17*var(--hud-u))] items-center justify-center rounded-full border border-[#e3b96c] bg-gradient-to-b from-[#3d2d18] to-[#1a130b] text-amber-200 shadow-md hover:brightness-125 disabled:opacity-45"
        >
          <Minus className="h-[calc(9.5*var(--hud-u))] w-[calc(9.5*var(--hud-u))]" />
        </button>
      </div>
    </div>
  );
});
