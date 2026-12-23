import {
  LIVE_BEAT,
  LIVE_CLOSE_SESSION_EXPIRED,
  LIVE_CLOSE_TOO_MANY_SOCKETS,
  LIVE_PATH,
  liveEventSchema,
  type LiveEvent,
} from "@satchel/shared";
import { useEffect, useEffectEvent, useSyncExternalStore } from "react";
import { API_BASE, onAuthEvent } from "./api";
import { stillThisAccount } from "./auth/session";
import { sessionEnded } from "./ward";

export type { LiveEvent } from "@satchel/shared";

export const RECONNECT_MIN_MS = 1000;
export const RECONNECT_MAX_MS = 30_000;

export type LiveStatus = "off" | "connecting" | "syncing" | "live" | "waiting";

export type CatchUp = () => unknown;

export interface LiveSocketLike {
  onopen: ((event: Event) => void) | null;
  onmessage: ((event: MessageEvent) => void) | null;
  onclose: ((event: CloseEvent) => void) | null;
  onerror: ((event: Event) => void) | null;
  close(code?: number, reason?: string): void;
}

export interface LiveClientDeps {
  url(): string;
  openSocket(url: string): LiveSocketLike;
  sessionEnded(): void;
  /** Whether the cookie is still that of the account the page shows. Rejects when nobody can tell. */
  sameAccount(): Promise<boolean>;
  onWake(callback: (awayMs?: number) => void): () => void;
  isHidden(): boolean;
  random(): number;
  now(): number;
}

export interface LiveClient {
  start(): void;
  stop(): void;
  /**
   * The server refused a request. That may be for a moment, so an open connection starts over like one that broke: with
   * backoff, and catching up anew. When the session is over, the auth gate stops it.
   */
  refused(): void;
  status(): LiveStatus;
  connected(): boolean;
  subscribe(listener: () => void): () => void;
  onEvent(listener: (event: LiveEvent) => void): () => void;
  onConnect(task: CatchUp): () => void;
}

interface EventSchema {
  safeParse(data: unknown): { success: true; data: LiveEvent } | { success: false };
}
const eventSchema: EventSchema = liveEventSchema;

export function parseLiveFrame(data: unknown): LiveEvent | null {
  if (typeof data !== "string") return null;
  let json: unknown;
  try {
    json = JSON.parse(data);
  } catch {
    return null;
  }
  const parsed = eventSchema.safeParse(json);
  return parsed.success ? parsed.data : null;
}

export function reconnectDelay(attempt: number, random: number): number {
  const base = RECONNECT_MIN_MS * 2 ** Math.min(attempt, 10);
  const jittered = base * (0.8 + 0.4 * random);
  return Math.round(Math.min(RECONNECT_MAX_MS, Math.max(RECONNECT_MIN_MS, jittered)));
}

export const STALE_AFTER_AWAY_MS = 5000;

/** Two beats of the server missed, and some time to spare. */
export const LIVE_SILENCE_MS = 60_000;

export function shouldResync(status: LiveStatus, awayMs: number): boolean {
  return (status === "live" || status === "syncing") && awayMs > STALE_AFTER_AWAY_MS;
}

export function createLiveClient(deps: LiveClientDeps): LiveClient {
  let status: LiveStatus = "off";
  let socket: LiveSocketLike | null = null;
  let attempt = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let silence: ReturnType<typeof setTimeout> | undefined;
  let buffered: LiveEvent[] = [];
  let stopWaking: (() => void) | undefined;

  const statusListeners = new Set<() => void>();
  const eventListeners = new Set<(event: LiveEvent) => void>();
  const catchUps = new Set<CatchUp>();

  function setStatus(next: LiveStatus): void {
    if (status === next) return;
    status = next;
    for (const listener of statusListeners) listener();
  }

  function deliver(event: LiveEvent): void {
    for (const listener of eventListeners) {
      try {
        listener(event);
      } catch (error) {
        // eslint-disable-next-line no-console
        console.error("A live event handler failed", error);
      }
    }
  }

  async function run(task: CatchUp): Promise<void> {
    await task();
  }

  function drop(ws: LiveSocketLike, reason: string): void {
    if (socket !== ws) return;
    socket = null;
    buffered = [];
    ws.close(1000, reason);
    scheduleReconnect();
  }

  /** A connection that can't be trusted any more: closed, and a new one at once unless the page is hidden. */
  function replace(reason: string): void {
    const ws = socket;
    socket = null;
    buffered = [];
    clearTimeout(timer);
    timer = undefined;
    setStatus("waiting");
    ws?.close(1000, reason);
    connect();
  }

  function scheduleReconnect(): void {
    clearTimeout(timer);
    setStatus("waiting");
    const delay = reconnectDelay(attempt, deps.random());
    attempt += 1;
    timer = setTimeout(() => connect(), delay);
  }

  async function sameAccount(): Promise<boolean> {
    try {
      return await deps.sameAccount();
    } catch {
      return false;
    }
  }

  /** `again`: time has passed since the auth gate looked, and another tab may have signed somebody else in. */
  async function sync(ws: LiveSocketLike, again: boolean): Promise<void> {
    if (again) {
      const same = await sameAccount();
      if (socket !== ws) return;
      if (!same) {
        drop(ws, "not known to be the same account");
        return;
      }
    }
    setStatus("syncing");
    const results = await Promise.allSettled([...catchUps].map(run));
    if (socket !== ws) return;
    if (results.some((result) => result.status === "rejected")) {
      drop(ws, "catching up failed");
      return;
    }
    attempt = 0;
    const waiting = buffered;
    buffered = [];
    for (const event of waiting) deliver(event);
    setStatus("live");
  }

  function connect(again = true): void {
    clearTimeout(timer);
    timer = undefined;
    if (status === "off" || socket !== null) return;
    if (deps.isHidden()) {
      setStatus("waiting");
      return;
    }

    let ws: LiveSocketLike;
    try {
      ws = deps.openSocket(deps.url());
    } catch {
      scheduleReconnect();
      return;
    }
    socket = ws;
    buffered = [];
    let openedAt: number | null = null;
    let beats = false;
    setStatus("connecting");

    ws.onopen = () => {
      if (socket !== ws) return;
      openedAt = deps.now();
      void sync(ws, again);
    };
    ws.onmessage = ({ data }) => {
      if (socket !== ws) return;
      beats ||= data === LIVE_BEAT;
      if (beats) {
        clearTimeout(silence);
        silence = setTimeout(() => {
          if (socket === ws) replace("silent for too long");
        }, LIVE_SILENCE_MS);
      }
      const event = parseLiveFrame(data);
      if (event === null) return;
      if (status === "live") deliver(event);
      else buffered.push(event);
    };
    ws.onerror = () => {};
    ws.onclose = ({ code }) => {
      if (socket !== ws) return;
      socket = null;
      buffered = [];
      if (status === "off") return;
      if (openedAt !== null && code === LIVE_CLOSE_SESSION_EXPIRED) {
        deps.sessionEnded();
        scheduleReconnect();
        return;
      }
      if (code === LIVE_CLOSE_TOO_MANY_SOCKETS) {
        clearTimeout(timer);
        timer = undefined;
        setStatus("waiting");
        return;
      }
      scheduleReconnect();
    };
  }

  function stop(): void {
    clearTimeout(timer);
    timer = undefined;
    clearTimeout(silence);
    stopWaking?.();
    stopWaking = undefined;
    buffered = [];
    setStatus("off");
    const ws = socket;
    socket = null;
    ws?.close(1000, "signed out");
  }

  return {
    start() {
      if (status !== "off") return;
      setStatus("waiting");
      stopWaking = deps.onWake((awayMs = 0) => {
        if (status === "waiting") {
          connect();
        } else if (shouldResync(status, awayMs)) {
          replace("woke after a while away");
        }
      });
      connect(false);
    },
    stop,
    refused() {
      if (socket !== null) drop(socket, "a request was refused");
    },
    status: () => status,
    connected: () => status === "live",
    subscribe(listener) {
      statusListeners.add(listener);
      return () => {
        statusListeners.delete(listener);
      };
    },
    onEvent(listener) {
      eventListeners.add(listener);
      return () => {
        eventListeners.delete(listener);
      };
    },
    onConnect(task) {
      catchUps.add(task);
      if (status === "syncing" || status === "live") {
        const ws = socket;
        run(task).catch(() => {
          if (ws !== null) drop(ws, "catching up failed");
        });
      }
      return () => {
        catchUps.delete(task);
      };
    },
  };
}

export function liveUrl(location: Pick<Location, "href"> = window.location): string {
  const url = new URL(`${API_BASE}${LIVE_PATH}`, location.href);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  return url.toString();
}

export const live: LiveClient = createLiveClient({
  url: () => liveUrl(),
  openSocket: (url) => new WebSocket(url),
  sessionEnded,
  sameAccount: stillThisAccount,
  onWake(callback) {
    let awaySince: number | null = null;
    const leave = () => {
      awaySince ??= Date.now();
    };
    const wake = () => {
      const away = awaySince === null ? 0 : Date.now() - awaySince;
      if (document.visibilityState === "visible") awaySince = null;
      callback(away);
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") wake();
      else leave();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("offline", leave);
    window.addEventListener("online", wake);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("offline", leave);
      window.removeEventListener("online", wake);
    };
  },
  isHidden: () => document.visibilityState === "hidden",
  random: Math.random,
  now: Date.now,
});

onAuthEvent(() => live.refused());

export function isLiveConnected(): boolean {
  return live.connected();
}

export function useLiveConnection(): void {
  useEffect(() => {
    live.start();
  }, []);
}

export function useLiveConnected(): boolean {
  return useSyncExternalStore(live.subscribe, live.connected, () => false);
}

export function useLiveEvents(listener: (event: LiveEvent) => void): void {
  const onEvent = useEffectEvent(listener);
  useEffect(() => live.onEvent((event) => onEvent(event)), []);
}

export function useLiveCatchUp(task: CatchUp, resetKey?: string | number): void {
  const runTask = useEffectEvent(task);
  useEffect(() => live.onConnect(() => runTask()), [resetKey]);
}
