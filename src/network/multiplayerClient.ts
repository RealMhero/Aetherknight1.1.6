import type {
  ChatChannel,
  ClientToServerMessage,
  NetworkPlayerState,
  ServerToClientMessage,
} from '../shared/multiplayer.ts';

export type ServerMessageListener = (msg: ServerToClientMessage) => void;
export type ConnectionStateListener = (connected: boolean, selfId: string | null) => void;
export type PingListener = (pingMs: number | null) => void;

export const MULTIPLAYER_WS_URL = 'wss://ws.aetherknight.online/ws';
export const WS_DISCONNECT_OFFLINE_MS = 5_000;

const connectedClients = new Set<MultiplayerClient>();
const globalConnListeners = new Set<(connected: boolean) => void>();
let lastDisconnectedAt: number | null = null;

function notifyGlobalConnectionState(): void {
  const online = isConnected();
  if (online) {
    lastDisconnectedAt = null;
  } else if (lastDisconnectedAt === null) {
    lastDisconnectedAt = Date.now();
  }
  for (const listener of globalConnListeners) {
    listener(online);
  }
}

export function isConnected(): boolean {
  for (const client of connectedClients) {
    if (client.isConnected()) return true;
  }
  return false;
}

export function getDisconnectedDurationMs(): number {
  if (isConnected() || lastDisconnectedAt === null) return 0;
  return Math.max(0, Date.now() - lastDisconnectedAt);
}

export function subscribeConnectionState(listener: (connected: boolean) => void): () => void {
  globalConnListeners.add(listener);
  return () => {
    globalConnListeners.delete(listener);
  };
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private listeners = new Set<ServerMessageListener>();
  private connListeners = new Set<ConnectionStateListener>();
  private pingListeners = new Set<PingListener>();
  private reconnectTimer: number | null = null;
  private heartbeatTimer: number | null = null;
  private disposed = false;
  private selfId: string | null = null;
  private connected = false;
  private lastJoinPayload: NetworkPlayerState | null = null;
  private pingMs: number | null = null;
  private pendingPingSentAt: number | null = null;
  private visibilityHandler: (() => void) | null = null;

  public connect(initialPlayer: NetworkPlayerState): void {
    this.lastJoinPayload = initialPlayer;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      if (this.ws.readyState === WebSocket.OPEN) {
        this.send({ type: 'join_world', player: initialPlayer });
      }
      return;
    }
    this.openSocket();
  }

  private openSocket(): void {
    if (this.disposed) return;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    let ws: WebSocket;
    try {
      ws = new WebSocket(MULTIPLAYER_WS_URL);
    } catch {
      if (!isConnected() && lastDisconnectedAt === null) {
        lastDisconnectedAt = Date.now();
      }
      this.scheduleReconnect();
      return;
    }
    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws || this.disposed) {
        ws.close();
        return;
      }
      this.connected = true;
      connectedClients.add(this);
      notifyGlobalConnectionState();
      this.startHeartbeat();
      if (this.lastJoinPayload) {
        this.send({ type: 'join_world', player: this.lastJoinPayload });
      }
      this.sendPingNow();
      this.emitConnectionState();
    };

    ws.onmessage = (ev) => {
      if (this.ws !== ws || this.disposed) return;
      let parsed: ServerToClientMessage;
      try {
        parsed = JSON.parse(String(ev.data)) as ServerToClientMessage;
      } catch {
        return;
      }
      if (parsed.type === 'pong') {
        const sentAt = typeof parsed.t === 'number' ? parsed.t : this.pendingPingSentAt;
        if (typeof sentAt === 'number' && Number.isFinite(sentAt)) {
          const rtt = Math.max(1, Math.min(9999, Math.round(Date.now() - sentAt)));
          this.pendingPingSentAt = null;
          if (this.pingMs !== rtt) {
            this.pingMs = rtt;
            this.emitPing();
          }
        }
        return;
      }
      if (parsed.type === 'world_init') {
        this.selfId = parsed.selfId;
        this.emitConnectionState();
      }
      for (const listener of this.listeners) {
        listener(parsed);
      }
    };

    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.stopHeartbeat();
      this.ws = null;
      this.connected = false;
      connectedClients.delete(this);
      notifyGlobalConnectionState();
      this.pendingPingSentAt = null;
      if (this.pingMs !== null) {
        this.pingMs = null;
        this.emitPing();
      }
      this.emitConnectionState();
      this.scheduleReconnect();
    };

    ws.onerror = () => {
      if (this.ws !== ws) return;
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        try {
          ws.close();
        } catch {
          // onclose handles reconnect cleanly
        }
      }
    };
  }

  private sendPingNow(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    const now = Date.now();
    this.pendingPingSentAt = now;
    this.send({ type: 'ping', t: now });
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.heartbeatTimer = window.setInterval(() => {
      this.sendPingNow();
    }, 6000);
    if (typeof document !== 'undefined' && !this.visibilityHandler) {
      this.visibilityHandler = () => {
        if (!document.hidden) this.sendPingNow();
      };
      document.addEventListener('visibilitychange', this.visibilityHandler);
    }
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (typeof document !== 'undefined' && this.visibilityHandler) {
      document.removeEventListener('visibilitychange', this.visibilityHandler);
      this.visibilityHandler = null;
    }
  }

  private scheduleReconnect(): void {
    if (this.disposed || this.reconnectTimer !== null) return;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.openSocket();
    }, 3000);
  }

  private emitConnectionState(): void {
    for (const cb of this.connListeners) {
      cb(this.connected, this.selfId);
    }
  }

  private emitPing(): void {
    for (const cb of this.pingListeners) {
      cb(this.pingMs);
    }
  }

  public isConnected(): boolean {
    return this.connected && this.ws?.readyState === WebSocket.OPEN;
  }

  public getSelfId(): string | null {
    return this.selfId;
  }

  public getPingMs(): number | null {
    return this.pingMs;
  }

  public onMessage(listener: ServerMessageListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public onConnectionChange(listener: ConnectionStateListener): () => void {
    this.connListeners.add(listener);
    listener(this.connected, this.selfId);
    return () => {
      this.connListeners.delete(listener);
    };
  }

  public onPingChange(listener: PingListener): () => void {
    this.pingListeners.add(listener);
    listener(this.pingMs);
    return () => {
      this.pingListeners.delete(listener);
    };
  }

  public send(msg: ClientToServerMessage): void {
    if (msg.type === 'join_world' || msg.type === 'player_state') {
      this.lastJoinPayload = msg.player;
    }
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify(msg));
  }

  public sendSwitchMap(mapId: string, x: number, y: number, z: number, yaw: number): void {
    if (this.lastJoinPayload) {
      this.lastJoinPayload = { ...this.lastJoinPayload, mapId, x, y, z, yaw };
    }
    this.send({ type: 'switch_map', mapId, x, y, z, yaw });
  }

  public sendChat(channel: ChatChannel, text: string, isGm?: boolean): void {
    const trimmed = text.trim();
    if (!trimmed) return;
    this.send({ type: 'chat_send', channel, text: trimmed, ...(isGm ? { isGm: true } : {}) });
  }

  public disconnect(): void {
    this.stopHeartbeat();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.lastJoinPayload = null;
    this.selfId = null;
    this.connected = false;
    connectedClients.delete(this);
    if (!isConnected()) {
      lastDisconnectedAt = null;
    }
    this.pendingPingSentAt = null;
    if (this.pingMs !== null) {
      this.pingMs = null;
      this.emitPing();
    }
    if (this.ws) {
      const sock = this.ws;
      this.ws = null;
      sock.onopen = null;
      sock.onmessage = null;
      sock.onerror = null;
      sock.onclose = null;
      try {
        sock.close();
      } catch {
        // Ignore close errors during sign-out
      }
    }
    this.emitConnectionState();
  }

  public dispose(): void {
    this.disposed = true;
    this.disconnect();
    this.listeners.clear();
    this.connListeners.clear();
    this.pingListeners.clear();
  }
}
