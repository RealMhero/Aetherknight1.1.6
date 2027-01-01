/**
 * Central Game Server & API Origin Configuration (`VITE_GAME_SERVER_URL`).
 *
 * Points to the XVer / VPS Express + WebSocket host (`https://ws.aetherknight.online`
 * by default) so static web origins (`https://aetherknight.online`) route all `/api/*`,
 * `/health`, and `/ws` traffic directly to the live host without hitting static-host 404s.
 */

export const DEFAULT_GAME_SERVER_URL = 'https://ws.aetherknight.online';

function readEnvVar(...names: string[]): string {
  const viteEnv =
    typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env as Record<string, unknown>)
      : undefined;
  const nodeEnv =
    typeof process !== 'undefined' && process.env
      ? (process.env as Record<string, unknown>)
      : undefined;

  for (const name of names) {
    const fromVite = viteEnv?.[name];
    if (typeof fromVite === 'string' && fromVite.trim()) {
      return fromVite.trim();
    }
    const fromNode = nodeEnv?.[name];
    if (typeof fromNode === 'string' && fromNode.trim()) {
      return fromNode.trim();
    }
  }
  return '';
}

const rawServerUrl = (
  readEnvVar('VITE_GAME_SERVER_URL', 'GAME_SERVER_URL', 'VITE_WS_SERVER_URL') ||
  DEFAULT_GAME_SERVER_URL
).replace(/\/+$/, '');

export const GAME_SERVER_URL: string = /^https?:\/\/[^/\s]+/i.test(rawServerUrl)
  ? rawServerUrl
  : DEFAULT_GAME_SERVER_URL;

function deriveWebSocketUrl(httpBaseUrl: string): string {
  const explicitWs = readEnvVar('VITE_GAME_WS_URL', 'GAME_WS_URL');
  if (/^wss?:\/\/[^/\s]+/i.test(explicitWs)) {
    return explicitWs.replace(/\/+$/, '');
  }
  if (httpBaseUrl.toLowerCase().startsWith('https://')) {
    return `wss://${httpBaseUrl.slice('https://'.length)}/ws`;
  }
  if (httpBaseUrl.toLowerCase().startsWith('http://')) {
    return `ws://${httpBaseUrl.slice('http://'.length)}/ws`;
  }
  return 'wss://ws.aetherknight.online/ws';
}

export const GAME_SERVER_WS_URL: string = deriveWebSocketUrl(GAME_SERVER_URL);

export function buildGameServerUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${GAME_SERVER_URL}${normalizedPath}`;
}
