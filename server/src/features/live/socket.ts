import { LIVE_BEAT, LIVE_CLOSE_SESSION_EXPIRED } from "@satchel/shared";
import { SOCKET_OPEN, type Hub, type LiveSocket } from "./hub.js";

export const LIVE_PING_MS = 25_000;

export const LIVE_MAX_PAYLOAD_BYTES = 1024;

export const LIVE_RECHECK_MS = 10_000;

/**
 * The close code every open socket gets when the server shuts down: RFC 6455's
 * 1001, "going away". The web client treats it like any close but 4001 and
 * 4002: it reconnects with backoff, and polls until the server is back.
 */
export const LIVE_CLOSE_GOING_AWAY = 1001;

export const LIVE_CLOSE_TIMEOUT_MS = 1_000;

export interface LiveSocketServer {
  readonly clients: Iterable<{ close(code?: number, reason?: string): void }>;
  close(): void;
}

export function closeLiveSockets(server: LiveSocketServer): void {
  for (const client of server.clients) client.close(LIVE_CLOSE_GOING_AWAY, "server shutting down");
  server.close();
}

export interface LiveConnection extends LiveSocket {
  ping(): void;
  close(code?: number, reason?: string): void;
  terminate(): void;
  on(event: "pong" | "close", listener: () => void): unknown;
}

export interface ServeLiveSocketOptions {
  subject: string;
  hub: Hub;
  stillSignedIn(): Promise<boolean>;
  pingIntervalMs?: number;
  recheckMs?: number;
  log?: { warn(details: object, message: string): void };
}

export function serveLiveSocket(socket: LiveConnection, options: ServeLiveSocketOptions): void {
  const { subject, hub, stillSignedIn, pingIntervalMs = LIVE_PING_MS, recheckMs = LIVE_RECHECK_MS, log } = options;
  const untrack = hub.add(subject, socket);

  const safely = (what: string, action: () => void) => {
    try {
      action();
    } catch (err) {
      log?.warn({ err, subject }, `live socket ${what} failed`);
    }
  };

  // A browser answers a ping without telling the page, so the page gets a beat of its own. It counts the silence from
  // the first one: that comes at once, or a connection that dies before the first ping would never be noticed.
  const beat = () => safely("beat", () => socket.send(LIVE_BEAT));
  beat();

  let answered = true;
  socket.on("pong", () => {
    answered = true;
  });
  const pinger = setInterval(() => {
    if (socket.readyState !== SOCKET_OPEN) return;
    if (!answered) {
      safely("terminate", () => socket.terminate());
      return;
    }
    answered = false;
    safely("ping", () => socket.ping());
    beat();
  }, pingIntervalMs);

  let checking = false;
  const rechecker = setInterval(() => {
    if (checking || socket.readyState !== SOCKET_OPEN) return;
    checking = true;
    void stillSignedIn()
      .catch((err: unknown) => {
        log?.warn({ err, subject }, "live socket session check failed; closing");
        return false;
      })
      .then((live) => {
        if (!live) safely("close", () => socket.close(LIVE_CLOSE_SESSION_EXPIRED, "session ended"));
      })
      .finally(() => {
        checking = false;
      });
  }, recheckMs);

  socket.on("close", () => {
    clearInterval(pinger);
    clearInterval(rechecker);
    untrack();
  });
}
