"use client";

import { io, type Socket } from "socket.io-client";
import { WS_BASE_URL } from "@/lib/config";
import type { WsRunEventEnvelope } from "@/lib/realtime/event-store";

export type RunSocketCallbacks = {
  onEvent: (event: WsRunEventEnvelope) => void;
  onConnect?: () => void;
  onDisconnect?: () => void;
  onError?: (error: Error) => void;
};

let sharedSocket: Socket | null = null;

function getSocket(): Socket {
  if (!sharedSocket) {
    sharedSocket = io(WS_BASE_URL, {
      transports: ["websocket", "polling"],
      autoConnect: false,
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
    });
  }
  return sharedSocket;
}

export class RunSocketSubscription {
  private socket: Socket;
  private runId: string;
  private callbacks: RunSocketCallbacks;
  private handler: ((event: WsRunEventEnvelope) => void) | null = null;

  constructor(runId: string, callbacks: RunSocketCallbacks) {
    this.runId = runId;
    this.callbacks = callbacks;
    this.socket = getSocket();
  }

  connect() {
    this.handler = (event: WsRunEventEnvelope) => {
      if (event.runId === this.runId) {
        this.callbacks.onEvent(event);
      }
    };

    this.socket.on("connect", () => {
      this.socket.emit("subscribe", { runId: this.runId });
      this.callbacks.onConnect?.();
    });

    this.socket.on("disconnect", () => {
      this.callbacks.onDisconnect?.();
    });

    this.socket.on("connect_error", (err: Error) => {
      this.callbacks.onError?.(err);
    });

    if (this.handler) {
      this.socket.on("event", this.handler);
    }

    if (!this.socket.connected) {
      this.socket.connect();
    } else {
      this.socket.emit("subscribe", { runId: this.runId });
      this.callbacks.onConnect?.();
    }
  }

  disconnect() {
    this.socket.emit("unsubscribe", { runId: this.runId });
    if (this.handler) {
      this.socket.off("event", this.handler);
      this.handler = null;
    }
  }

  resubscribe() {
    if (this.socket.connected) {
      this.socket.emit("subscribe", { runId: this.runId });
    }
  }
}

export function disconnectSharedSocket() {
  if (sharedSocket?.connected) {
    sharedSocket.disconnect();
  }
}
