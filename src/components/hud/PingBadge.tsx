import React, { useEffect, useState } from 'react';
import { buildGameServerUrl } from '../../config/gameServerConfig';
import { isConnected as isMultiplayerConnected } from '../../network/multiplayerClient';

export interface PingBadgeProps {
  wsConnected: boolean;
  wsPingMs: number | null;
  compact?: boolean;
}

/**
 * Displays real network latency (ms) beside the Hide UI toggle.
 * Prefers WebSocket RTT & connection state from MultiplayerClient; falls back to a lightweight
 * CORS GET https://ws.aetherknight.online/health probe (no credentials, no extra headers)
 * when disconnected. Paused when tab is hidden.
 */
export const PingBadge: React.FC<PingBadgeProps> = React.memo(({
  wsConnected,
  wsPingMs,
  compact = false,
}) => {
  const [httpPingMs, setHttpPingMs] = useState<number | null>(null);
  const effectiveWsConnected = wsConnected || isMultiplayerConnected();

  useEffect(() => {
    if (effectiveWsConnected && wsPingMs !== null) return;
    let cancelled = false;
    let timerId: number | null = null;
    let activeController: AbortController | null = null;

    const probe = async () => {
      if (cancelled) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      if (isMultiplayerConnected() && wsPingMs !== null) return;
      activeController?.abort();
      const ctrl = new AbortController();
      activeController = ctrl;
      const start = performance.now();
      try {
        const res = await fetch(buildGameServerUrl('/health'), {
          method: 'GET',
          mode: 'cors',
          credentials: 'omit',
          cache: 'no-store',
          signal: ctrl.signal,
        });
        if (!cancelled && res.ok) {
          const ms = Math.max(1, Math.min(9999, Math.round(performance.now() - start)));
          setHttpPingMs(ms);
        } else if (!cancelled) {
          console.error(
            `[PingBadge] /health check failed: HTTP ${res.status} ${res.statusText}`.trim(),
          );
          setHttpPingMs(null);
        }
      } catch (err) {
        if (!cancelled && !ctrl.signal.aborted) {
          console.error('[PingBadge] /health fetch error:', err);
          setHttpPingMs(null);
        }
      }
    };

    void probe();
    timerId = window.setInterval(() => {
      void probe();
    }, 8000);

    const onVisibility = () => {
      if (!document.hidden) void probe();
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      cancelled = true;
      activeController?.abort();
      if (timerId !== null) window.clearInterval(timerId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [effectiveWsConnected, wsPingMs]);

  const effectiveMs = effectiveWsConnected && wsPingMs !== null ? wsPingMs : httpPingMs;

  const tone =
    effectiveMs === null
      ? {
          dot: 'bg-stone-500',
          text: 'text-stone-300/80',
          border: 'border-amber-400/35',
          label: 'กำลังวัดค่า Ping',
        }
      : effectiveMs < 80
        ? {
            dot: 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.75)]',
            text: 'text-emerald-200',
            border: 'border-emerald-400/40',
            label: `Ping ดีมาก ${effectiveMs} ms`,
          }
        : effectiveMs <= 160
          ? {
              dot: 'bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.7)]',
              text: 'text-amber-200',
              border: 'border-amber-400/45',
              label: `Ping ปานกลาง ${effectiveMs} ms`,
            }
          : {
              dot: 'bg-rose-400 shadow-[0_0_6px_rgba(251,113,133,0.75)]',
              text: 'text-rose-200',
              border: 'border-rose-400/50',
              label: `Ping สูง ${effectiveMs} ms`,
            };

  return (
    <div
      role="status"
      aria-live="off"
      aria-label={tone.label}
      title={tone.label}
      className={`pointer-events-none inline-flex h-[calc(26*var(--hud-u))] select-none items-center gap-[calc(4*var(--hud-u))] whitespace-nowrap rounded-full border bg-stone-950/75 px-[calc(8*var(--hud-u))] shadow-[0_2px_10px_rgba(0,0,0,0.65)] ${tone.border} ${
        compact ? 'opacity-75' : 'opacity-95'
      }`}
    >
      <span
        className={`h-[calc(5.5*var(--hud-u))] w-[calc(5.5*var(--hud-u))] shrink-0 rounded-full ${tone.dot}`}
        aria-hidden="true"
      />
      <span
        className={`font-mono text-[calc(9.5*var(--hud-u))] font-bold leading-none tabular-nums ${tone.text}`}
      >
        {effectiveMs !== null ? `${effectiveMs} ms` : '-- ms'}
      </span>
    </div>
  );
});

PingBadge.displayName = 'PingBadge';
