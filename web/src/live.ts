import {
  LIVE_BEAT,
  LIVE_CLOSE_SESSION_EXPIRED,
  LIVE_CLOSE_TOO_MANY_SOCKETS,
  LIVE_PATH,
  liveEventSchema,
  type LiveEvent,
} from "@satchel/shared";
import { useEffect, useEffectEvent, useSyncExternalStore } from "react";
import { holdRequests } from "./account-known";
import { API_BASE, onAuthEvent, SignedOut } from "./api";
import { stillThisAccount } from "./auth/session";
import { REQUEST_TIMEOUT_MS } from "./base";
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
  /** Tells of every return for as long as the page lives, also while the client is stopped. */
  onWake(callback: (awayMs?: number) => void): void;
  /** How long the page has been hidden or offline by now, 0 while it is neither. */
  awayMs(): number;
  isHidden(): boolean;
  random(): number;
}

/** The larger of the two counts: a device can set its clock back, and the other one can stand still with the page. */
interface Moment {
  clock: number;
  running: number;
}
const moment = (): Moment => ({ clock: Date.now(), running: performance.now() });
const msSince = ({ clock, running }: Moment) => Math.max(Date.now() - clock, performance.now() - running);

export interface LiveClient {
  start(): void;
  /** `next` is who the gate has just let in on this page, null for nobody: then no request waits. */
  stop(next?: string | null): void;
  /**
   * The server refused a request. That may be for a moment, so an open connection starts over like one that broke: with
   * backoff, and catching up anew. When the session is over, the auth gate stops it.
   */
  refused(): void;
  /**
   * What a request waits for: nothing while the cookie is known to be that of the account the page shows, else the
   * server's word on it, asked for once for everybody who waits. Rejects when that word doesn't come, and with
   * `SignedOut` when it is another account's.
   */
  accountKnown(): Promise<void> | undefined;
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
  let account: string | null = null;
  /** The gate or the server has said since the last break that the cookie is that of the account the page shows. */
  let known = true;
  let knownSince = moment();
  /** The question under way. After a break it is no longer this one, and its answer doesn't count. */
  let question: Promise<boolean> | null = null;
  /** Counts the stops: whoever waits over one waited for an account that has left the page. */
  let stops = 0;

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

  /** Another tab may sign somebody else in while this page can't tell. */
  function forgetAccount(): void {
    known = false;
    question = null;
  }

  function isKnown(): boolean {
    if (status === "off" && account === null) return true;
    return known && deps.awayMs() <= STALE_AFTER_AWAY_MS;
  }

  /** Whether the answer counts. It doesn't after a break, or when the browser had stopped the page meanwhile. */
  function ask(): Promise<boolean> {
    const askedAt = moment();
    const asked: Promise<boolean> = deps.sameAccount().then(
      (same) => {
        if (question !== asked) return false;
        question = null;
        if (msSince(askedAt) > REQUEST_TIMEOUT_MS) return false;
        if (!same) throw new SignedOut();
        known = true;
        knownSince = askedAt;
        return true;
      },
      (error: unknown) => {
        if (question === asked) question = null;
        throw error;
      },
    );
    return asked;
  }

  async function untilKnown(): Promise<void> {
    const before = stops;
    let answered = false;
    while (!answered) {
      question ??= ask();
      answered = await question;
      if (stops !== before) throw new SignedOut();
    }
  }

  function drop(ws: LiveSocketLike, reason: string): void {
    if (socket !== ws) return;
    socket = null;
    buffered = [];
    forgetAccount();
    ws.close(1000, reason);
    scheduleReconnect();
  }

  /** A connection that can't be trusted any more: closed, and a new one at once unless the page is hidden. */
  function replace(reason: string): void {
    const ws = socket;
    socket = null;
    buffered = [];
    forgetAccount();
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

  /** Always a new question: the socket may be younger than the last answer. */
  async function askAnew(): Promise<boolean> {
    forgetAccount();
    question = ask();
    try {
      return await question;
    } catch {
      return false;
    }
  }

  /** `again`: time has passed since the auth gate looked, and another tab may have signed somebody else in. */
  async function sync(ws: LiveSocketLike, again: boolean): Promise<void> {
    if (again || !isKnown()) {
      const same = await askAnew();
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
    let opened = false;
    let beats = false;
    setStatus("connecting");

    ws.onopen = () => {
      if (socket !== ws) return;
      opened = true;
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
      if (opened) forgetAccount();
      if (opened && code === LIVE_CLOSE_SESSION_EXPIRED) {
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

  function stop(next: string | null = null): void {
    clearTimeout(timer);
    timer = undefined;
    clearTimeout(silence);
    buffered = [];
    forgetAccount();
    stops += 1;
    account = next;
    known = true;
    knownSince = moment();
    setStatus("off");
    const ws = socket;
    socket = null;
    ws?.close(1000, "signed out");
  }

  deps.onWake((awayMs = 0) => {
    if (awayMs > STALE_AFTER_AWAY_MS) forgetAccount();
    if (status === "waiting") {
      connect();
    } else if (shouldResync(status, awayMs)) {
      replace("woke after a while away");
    }
  });

  return {
    start() {
      if (status !== "off") return;
      // Mostly the gate has just looked. A page can also open its first chat an hour later, or start hidden.
      if (deps.isHidden() || msSince(knownSince) > REQUEST_TIMEOUT_MS) forgetAccount();
      setStatus("waiting");
      connect(false);
    },
    stop,
    refused() {
      forgetAccount();
      if (socket !== null) drop(socket, "a request was refused");
    },
    accountKnown: () => (isKnown() ? undefined : untilKnown()),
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

const isHidden = () => typeof document !== "undefined" && document.visibilityState === "hidden";
/** When the page was hidden or went offline, until it is back. It may have loaded in the background. */
let awaySince: Moment | null = isHidden() ? moment() : null;
const awayMs = () => (awaySince === null ? 0 : msSince(awaySince));

export const live: LiveClient = createLiveClient({
  url: () => liveUrl(),
  openSocket: (url) => new WebSocket(url),
  sessionEnded,
  sameAccount: stillThisAccount,
  onWake(callback) {
    if (typeof document === "undefined") return;
    const leave = () => {
      awaySince ??= moment();
    };
    const wake = () => {
      const away = awayMs();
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
  },
  awayMs,
  isHidden,
  random: Math.random,
});

onAuthEvent(() => live.refused());
holdRequests(() => live.accountKnown());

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
