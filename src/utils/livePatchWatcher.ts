/**
 * Real-time live-patch version watcher.
 * Polls the server's latest published buildId (/api/version -> /version.json fallback)
 * using cache: 'no-store' so clients always know when a newer build is live without
 * forcing a full cache clear of downloaded 3D assets.
 */

declare const __APP_BUILD_ID__: string | undefined;

export interface LiveVersionInfo {
  buildId: string;
  builtAt?: string;
}

export function getCurrentBuildId(): string {
  try {
    return typeof __APP_BUILD_ID__ === 'string' && __APP_BUILD_ID__.length > 0
      ? __APP_BUILD_ID__
      : 'dev';
  } catch {
    return 'dev';
  }
}

async function fetchLatestVersion(): Promise<LiveVersionInfo | null> {
  const endpoints = ['/api/version', '/version.json'];
  for (const baseUrl of endpoints) {
    try {
      const sep = baseUrl.includes('?') ? '&' : '?';
      const res = await fetch(`${baseUrl}${sep}_t=${Date.now()}`, {
        method: 'GET',
        cache: 'no-store',
        headers: {
          'Cache-Control': 'no-cache',
          Pragma: 'no-cache',
        },
      });
      if (!res.ok) continue;
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) continue;
      const data = (await res.json()) as Partial<LiveVersionInfo>;
      if (data && typeof data.buildId === 'string' && data.buildId.length > 0) {
        return { buildId: data.buildId, builtAt: data.builtAt };
      }
    } catch {
      // Ignore transient network errors and try next fallback
    }
  }
  return null;
}

/**
 * Reloads only the app HTML/JS shell to pick up the newest published patch.
 * Intentionally keeps Cache Storage intact so unchanged 3D models never re-download.
 */
export function applyLivePatchReload(): void {
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('_patch', String(Date.now()));
    window.location.replace(url.toString());
  } catch {
    window.location.reload();
  }
}

export function startLivePatchWatcher(
  onUpdateAvailable: (info: LiveVersionInfo) => void,
  intervalMs = 45_000,
): () => void {
  const currentBuild = getCurrentBuildId();
  if (typeof window === 'undefined' || currentBuild === 'dev') {
    return () => {};
  }

  let stopped = false;
  let notifiedBuildId: string | null = null;
  let checking = false;

  const checkNow = async () => {
    if (stopped || checking || !navigator.onLine) return;
    checking = true;
    try {
      const latest = await fetchLatestVersion();
      if (stopped || !latest) return;
      if (latest.buildId !== 'dev' && latest.buildId !== currentBuild && latest.buildId !== notifiedBuildId) {
        notifiedBuildId = latest.buildId;
        onUpdateAvailable(latest);
      }
    } finally {
      checking = false;
    }
  };

  void checkNow();
  const timer = window.setInterval(() => {
    void checkNow();
  }, intervalMs);

  const onVisible = () => {
    if (document.visibilityState === 'visible') {
      void checkNow();
    }
  };
  const onOnline = () => {
    void checkNow();
  };

  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('focus', onVisible);
  window.addEventListener('online', onOnline);

  return () => {
    stopped = true;
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('focus', onVisible);
    window.removeEventListener('online', onOnline);
  };
}
