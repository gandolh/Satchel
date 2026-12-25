import {
  LIVE_BEAT,
  LIVE_CLOSE_SESSION_EXPIRED,
  LIVE_CLOSE_TOO_MANY_SOCKETS,
  type ConversationSummary,
  type LiveEvent,
  type Message,
} from "@satchel/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  LIVE_SILENCE_MS,
  RECONNECT_MAX_MS,
  RECONNECT_MIN_MS,
  STALE_AFTER_AWAY_MS,
  createLiveClient,
  liveUrl,
  parseLiveFrame,
  reconnectDelay,
  shouldResync,
  type LiveClient,
  type LiveSocketLike,
} from "./live";
import { initialThreadState, threadReducer, type ThreadState } from "./thread/model";

class FakeSocket implements LiveSocketLike {
  onopen: LiveSocketLike["onopen"] = null;
  onmessage: LiveSocketLike["onmessage"] = null;
  onclose: LiveSocketLike["onclose"] = null;
  onerror: LiveSocketLike["onerror"] = null;
  closedWith: number | undefined;

  readonly url: string;

  constructor(url: string) {
    this.url = url;
  }

  open(): void {
    this.onopen?.(new Event("open"));
  }
  send(event: unknown): void {
    this.onmessage?.({ data: typeof event === "string" ? event : JSON.stringify(event) } as MessageEvent);
  }
  drop(code = 1006): void {
    this.onclose?.({ code } as CloseEvent);
  }
  close(code?: number): void {
    this.closedWith = code;
  }
}

const at = "2026-10-09T08:00:00.000Z";
const CONVERSATION: ConversationSummary = {
  id: "c1",
  kind: "direct",
  title: null,
  members: [
    { id: "me", displayName: "Me", seenUpTo: 0, seenAt: null },
    { id: "friend", displayName: "Friend", seenUpTo: 0, seenAt: null },
  ],
  lastMessage: null,
  unreadCount: 0,
};

function message(seq: number, sender = "friend"): Message {
  return {
    seq,
    conversationId: "c1",
    sender,
    clientId: `00000000-0000-4000-8000-${String(seq).padStart(12, "0")}`,
    text: `message ${seq}`,
    sentAt: at,
  };
}

function messageEvent(seq: number): LiveEvent {
  return { type: "message", conversationId: "c1", message: message(seq) };
}

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const settle = () => vi.advanceTimersByTimeAsync(0);

let sockets: FakeSocket[];
let sessionEnded: ReturnType<typeof vi.fn<() => void>>;
let hidden: boolean;
/** How long the page has been away by now. */
let away: number;
/** Answers whether the page still has the account it shows. */
let sameAccount: ReturnType<typeof vi.fn<() => Promise<boolean>>>;
let wake: ((awayMs?: number) => void) | undefined;
let client: LiveClient;

function latest(): FakeSocket {
  const socket = sockets.at(-1);
  if (!socket) throw new Error("no socket was opened");
  return socket;
}

beforeEach(() => {
  vi.useFakeTimers();
  sockets = [];
  hidden = false;
  away = 0;
  wake = undefined;
  sessionEnded = vi.fn<() => void>();
  sameAccount = vi.fn<() => Promise<boolean>>(async () => true);
  client = createLiveClient({
    url: () => "ws://satchel.test/satchel-api/api/live",
    openSocket: (url) => {
      const socket = new FakeSocket(url);
      sockets.push(socket);
      return socket;
    },
    sessionEnded,
    sameAccount,
    onWake: (callback) => {
      wake = callback;
    },
    awayMs: () => away,
    isHidden: () => hidden,
    random: () => 0.5,
  });
});

afterEach(() => {
  client.stop();
  vi.useRealTimers();
});

describe("catching up", () => {
  it("after a reconnect, missed messages are applied once, then the events that arrived meanwhile", async () => {
    const server: Message[] = [message(1), message(2)];
    let state: ThreadState = initialThreadState;
    let gate: ReturnType<typeof deferred<void>> | null = null;
    client.onConnect(async () => {
      const cursor = state.cursor;
      if (gate) await gate.promise;
      state = threadReducer(state, {
        type: "loaded",
        conversation: CONVERSATION,
        messages: server.filter((m) => m.seq > cursor),
      });
    });
    client.onEvent((event) => {
      if (event.type === "message") state = threadReducer(state, { type: "received", message: event.message });
    });

    client.start();
    latest().open();
    await settle();
    expect(client.connected()).toBe(true);
    server.push(message(3));
    latest().send(messageEvent(3));
    expect(state.messages.map((m) => m.seq)).toEqual([1, 2, 3]);

    latest().drop();
    expect(client.connected()).toBe(false);
    server.push(message(4), message(5));
    await vi.advanceTimersByTimeAsync(RECONNECT_MIN_MS);
    expect(sockets).toHaveLength(2);

    gate = deferred();
    latest().open();
    await settle();
    expect(client.status()).toBe("syncing");
    server.push(message(6));
    latest().send(messageEvent(6));
    expect(state.messages.map((m) => m.seq)).toEqual([1, 2, 3]);
    gate.resolve();
    await settle();

    expect(client.connected()).toBe(true);
    expect(state.messages.map((m) => m.seq)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(state.cursor).toBe(6);
  });

  it("a catch-up added while live runs at once (a thread opened while connected)", async () => {
    client.start();
    latest().open();
    await settle();
    const task = vi.fn();
    client.onConnect(task);
    expect(task).toHaveBeenCalledOnce();
  });

  it("a catch-up that fails drops the socket, keeps polling on, and tries again", async () => {
    let fail = true;
    client.onConnect(async () => {
      if (fail) throw new Error("offline");
    });
    client.start();
    latest().open();
    await settle();
    expect(client.connected()).toBe(false);
    expect(client.status()).toBe("waiting");
    expect(latest().closedWith).toBe(1000);

    fail = false;
    await vi.advanceTimersByTimeAsync(RECONNECT_MIN_MS);
    latest().open();
    await settle();
    expect(client.connected()).toBe(true);
  });

  it("ignores frames that aren't events", async () => {
    const events: LiveEvent[] = [];
    client.onEvent((event) => events.push(event));
    client.start();
    latest().open();
    await settle();
    latest().send("not json");
    latest().send({ type: "typing", conversationId: "c1" });
    latest().send({ type: "message", conversationId: "c1", message: { seq: 0 } });
    latest().send(messageEvent(1));
    expect(events).toEqual([messageEvent(1)]);
  });
});

describe("polling turns off while live and back on when the socket is down", () => {
  it("connected() flips with the socket, and subscribers hear each change", async () => {
    const polling: boolean[] = [];
    client.subscribe(() => polling.push(!client.connected()));
    expect(client.connected()).toBe(false);

    client.start();
    latest().open();
    await settle();
    expect(client.connected()).toBe(true);

    latest().drop();
    expect(client.connected()).toBe(false);
    await vi.advanceTimersByTimeAsync(RECONNECT_MIN_MS);
    latest().open();
    await settle();

    expect(polling.filter((value, i) => i === 0 || value !== polling[i - 1])).toEqual([true, false, true, false]);
    expect(polling.at(-1)).toBe(false);
  });
});

describe("reconnecting", () => {
  it("backs off from 1 to 30 seconds, and starts over once live", async () => {
    client.start();
    const delays: number[] = [];
    for (let attempt = 0; attempt < 7; attempt += 1) {
      const count = sockets.length;
      latest().drop();
      let waited = 0;
      while (sockets.length === count) {
        await vi.advanceTimersByTimeAsync(500);
        waited += 500;
      }
      delays.push(waited);
    }
    expect(delays).toEqual([1000, 2000, 4000, 8000, 16000, 30000, 30000]);

    latest().open();
    await settle();
    latest().drop();
    await vi.advanceTimersByTimeAsync(RECONNECT_MIN_MS - 1);
    expect(sockets).toHaveLength(8);
    await vi.advanceTimersByTimeAsync(1);
    expect(sockets).toHaveLength(9);
  });

  it("the delay stays within 1 and 30 seconds whatever the jitter", () => {
    for (const random of [0, 0.5, 0.999]) {
      for (let attempt = 0; attempt < 20; attempt += 1) {
        const delay = reconnectDelay(attempt, random);
        expect(delay).toBeGreaterThanOrEqual(RECONNECT_MIN_MS);
        expect(delay).toBeLessThanOrEqual(RECONNECT_MAX_MS);
      }
    }
  });

  it("on 4001 it asks the auth gate to look at the session, then reconnects with backoff", async () => {
    client.start();
    latest().open();
    await settle();

    latest().drop(LIVE_CLOSE_SESSION_EXPIRED);
    expect(sessionEnded).toHaveBeenCalledOnce();
    expect(client.status()).toBe("waiting");
    expect(sockets).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(RECONNECT_MIN_MS);
    expect(sockets).toHaveLength(2);
  });

  it("on 4001 with the session over, the gate stops the client and the screens poll", async () => {
    client.start();
    latest().open();
    await settle();
    latest().drop(LIVE_CLOSE_SESSION_EXPIRED);
    client.stop();
    expect(client.status()).toBe("off");
    await vi.advanceTimersByTimeAsync(RECONNECT_MAX_MS * 2);
    expect(sockets).toHaveLength(1);
  });

  it("a 4001 on a socket that never opened is just a failed connect: the gate is not asked", () => {
    client.start();
    latest().drop(LIVE_CLOSE_SESSION_EXPIRED);
    expect(sessionEnded).not.toHaveBeenCalled();
  });

  it("waits while the page is hidden, and reconnects the moment it's shown", async () => {
    client.start();
    hidden = true;
    latest().drop();
    await vi.advanceTimersByTimeAsync(RECONNECT_MAX_MS * 2);
    expect(sockets).toHaveLength(1);

    hidden = false;
    wake?.();
    expect(sockets).toHaveLength(2);
  });

  it("replaces a live socket after a long time away, and catches up", async () => {
    let runs = 0;
    client.onConnect(() => {
      runs += 1;
    });
    client.start();
    latest().open();
    await settle();
    expect(client.status()).toBe("live");
    const first = latest();

    wake?.(STALE_AFTER_AWAY_MS + 1);
    expect(first.closedWith).toBe(1000);
    expect(sockets).toHaveLength(2);
    latest().open();
    await settle();
    expect(client.status()).toBe("live");
    expect(runs).toBe(2);
  });

  it("on 4002 (too many sockets) it polls and waits to be shown again instead of reconnecting", async () => {
    client.start();
    latest().open();
    await settle();
    latest().drop(LIVE_CLOSE_TOO_MANY_SOCKETS);
    await settle();
    expect(client.status()).toBe("waiting");
    expect(client.connected()).toBe(false);
    await vi.advanceTimersByTimeAsync(RECONNECT_MAX_MS * 2);
    expect(sockets).toHaveLength(1);

    wake?.();
    expect(sockets).toHaveLength(2);
  });

  it("keeps a live socket across a quick tab switch", async () => {
    client.start();
    latest().open();
    await settle();
    wake?.(1000);
    wake?.();
    expect(sockets).toHaveLength(1);
    expect(client.status()).toBe("live");
  });

  it("stop closes the socket and stops reconnecting; start is idempotent", async () => {
    client.start();
    client.start();
    expect(sockets).toHaveLength(1);
    latest().open();
    await settle();
    client.stop();
    expect(latest().closedWith).toBe(1000);
    expect(client.status()).toBe("off");
    await vi.advanceTimersByTimeAsync(RECONNECT_MAX_MS * 2);
    expect(sockets).toHaveLength(1);
  });
});

describe("a connection that opens again", () => {
  let caughtUp: number;
  let seen: LiveEvent[];

  beforeEach(() => {
    caughtUp = 0;
    seen = [];
    client.onConnect(() => void (caughtUp += 1));
    client.onEvent((event) => void seen.push(event));
  });

  async function openFirst(): Promise<void> {
    client.start();
    latest().open();
    await settle();
  }

  const reopen = {
    "after a break": async () => {
      latest().drop();
      await vi.advanceTimersByTimeAsync(RECONNECT_MIN_MS);
      latest().open();
    },
    "after a wake": async () => {
      wake?.(STALE_AFTER_AWAY_MS + 1);
      latest().open();
    },
  };

  it("isn't preceded by a question about the account: the first one, and as long as it holds", async () => {
    await openFirst();
    latest().send(messageEvent(1));
    wake?.(1000);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(client.status()).toBe("live");
    expect(sameAccount).not.toHaveBeenCalled();
  });

  it.each(Object.keys(reopen) as (keyof typeof reopen)[])(
    "%s, shows nothing it brings before the account is known to be the same",
    async (way) => {
      await openFirst();
      const answer = deferred<boolean>();
      sameAccount.mockReturnValueOnce(answer.promise);
      await reopen[way]();
      latest().send(messageEvent(3));
      await settle();
      expect(sameAccount).toHaveBeenCalledOnce();
      expect(caughtUp).toBe(1);
      expect(seen).toEqual([]);
      expect(client.connected()).toBe(false);

      answer.resolve(true);
      await settle();
      expect(caughtUp).toBe(2);
      expect(seen).toEqual([messageEvent(3)]);
      expect(client.connected()).toBe(true);
    },
  );

  it("asks too when the page was hidden at the start and is shown later", async () => {
    hidden = true;
    client.start();
    hidden = false;
    wake?.();
    latest().open();
    await settle();
    expect(sameAccount).toHaveBeenCalledOnce();
  });

  it.each([
    { what: "is another account's", ask: async () => false },
    { what: "can't be asked about", ask: () => Promise.reject(new Error("no network")) },
  ])("closes when it $what, and tries again ever more slowly", async ({ ask }) => {
    await openFirst();
    latest().drop();
    sameAccount.mockImplementation(ask);

    const delays: number[] = [];
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const count = sockets.length;
      let waited = 0;
      while (sockets.length === count) {
        await vi.advanceTimersByTimeAsync(500);
        waited += 500;
      }
      delays.push(waited);
      latest().open();
      latest().send(messageEvent(3));
      await settle();
      expect(latest().closedWith).toBe(1000);
    }

    expect(delays).toEqual([1000, 2000, 4000, 8000]);
    expect(sameAccount).toHaveBeenCalledTimes(4);
    expect(caughtUp).toBe(1);
    expect(seen).toEqual([]);
  });

  it("does nothing with the answer once the client was stopped", async () => {
    await openFirst();
    const answer = deferred<boolean>();
    sameAccount.mockReturnValueOnce(answer.promise);
    await reopen["after a break"]();
    client.stop();
    answer.resolve(true);
    await settle();
    expect(caughtUp).toBe(1);
    expect(client.status()).toBe("off");
  });
});

describe("a request", () => {
  /** What became of a request that asks now: "goes out", "waits", or the error it ends with. */
  function request(): { state: () => string } {
    let state = "goes out";
    const wait = client.accountKnown();
    if (wait !== undefined) {
      state = "waits";
      wait.then(
        () => (state = "goes out"),
        (error: Error) => (state = error.name),
      );
    }
    return { state: () => state };
  }

  function questions(): { resolve: (same: boolean) => void; reject: (error: unknown) => void }[] {
    const asked: ReturnType<typeof questions> = [];
    sameAccount.mockImplementation(() => {
      const answer = deferred<boolean>();
      asked.push(answer);
      return answer.promise;
    });
    return asked;
  }

  async function openFirst(): Promise<void> {
    client.start();
    latest().open();
    await settle();
  }

  it("goes out at once at the start and while the connection holds", async () => {
    client.start();
    expect(request().state()).toBe("goes out");
    latest().open();
    await settle();
    expect(request().state()).toBe("goes out");
    expect(sameAccount).not.toHaveBeenCalled();
  });

  const breaks: { what: string; happens: () => Promise<void> | void }[] = [
    { what: "the connection broke", happens: () => latest().drop() },
    { what: "the page was away", happens: () => wake?.(STALE_AFTER_AWAY_MS + 1) },
    { what: "catching up failed", happens: () => void client.onConnect(() => Promise.reject(new Error("offline"))) },
    {
      what: "the connection went silent",
      happens: () => {
        latest().send(LIVE_BEAT);
        vi.advanceTimersByTime(LIVE_SILENCE_MS);
      },
    },
    {
      what: "the server refused a request while no connection was up",
      happens: async () => {
        latest().drop();
        sameAccount.mockResolvedValueOnce(true);
        await client.accountKnown();
        client.refused();
      },
    },
  ];

  it.each(breaks)("waits once $what, and one question lets all of them go", async ({ happens }) => {
    await openFirst();
    const asked = questions();
    await happens();
    await settle();
    const waiting = [request(), request()];
    await settle();
    expect(waiting.map(({ state }) => state())).toEqual(["waits", "waits"]);
    expect(asked).toHaveLength(1);

    asked[0]?.resolve(true);
    await settle();
    expect(waiting.map(({ state }) => state())).toEqual(["goes out", "goes out"]);
    expect(request().state()).toBe("goes out");
  });

  it("needs no second question while no new connection can be had", async () => {
    await openFirst();
    latest().drop();
    request();
    await settle();
    for (let n = 0; n < 5; n += 1) {
      await vi.advanceTimersByTimeAsync(RECONNECT_MAX_MS);
      latest().drop();
      expect(request().state()).toBe("goes out");
    }
    expect(sameAccount).toHaveBeenCalledOnce();
  });

  it("doesn't go out for an account that isn't the page's, and the next one asks again", async () => {
    await openFirst();
    latest().drop();
    sameAccount.mockResolvedValueOnce(false);
    const other = request();
    await settle();
    expect(other.state()).toBe("SignedOut");

    const next = request();
    await settle();
    expect(next.state()).toBe("goes out");
    expect(sameAccount).toHaveBeenCalledTimes(2);
  });

  it("ends like its question when that fails, and the next one asks again", async () => {
    await openFirst();
    latest().drop();
    sameAccount.mockRejectedValueOnce(new RangeError("no network"));
    const lost = request();
    await settle();
    expect(lost.state()).toBe("RangeError");

    const next = request();
    await settle();
    expect(next.state()).toBe("goes out");
  });

  it("isn't let go by an answer from before a break", async () => {
    await openFirst();
    const asked = questions();
    latest().drop();
    const waiting = request();
    wake?.(STALE_AFTER_AWAY_MS + 1);
    asked[0]?.resolve(true);
    await settle();
    expect(waiting.state()).toBe("waits");
    expect(asked).toHaveLength(2);

    asked[1]?.resolve(true);
    await settle();
    expect(waiting.state()).toBe("goes out");
  });

  it("isn't let go by an answer that lay there while the browser had stopped the page", async () => {
    await openFirst();
    const asked = questions();
    latest().drop();
    const waiting = request();
    vi.setSystemTime(Date.now() + 10_001);
    asked[0]?.resolve(true);
    await settle();
    expect(waiting.state()).toBe("waits");
    expect(asked).toHaveLength(2);
  });

  it("waits when the page was away, also before the page hears that it is back", async () => {
    await openFirst();
    const asked = questions();
    away = STALE_AFTER_AWAY_MS;
    expect(request().state()).toBe("goes out");
    away = STALE_AFTER_AWAY_MS + 1;
    expect(request().state()).toBe("waits");
    expect(asked).toHaveLength(1);
  });

  it("waits for nothing while nobody is signed in, and for the account once somebody is", () => {
    away = STALE_AFTER_AWAY_MS + 1;
    wake?.(away);
    expect(request().state()).toBe("goes out");
    client.stop("ana");
    expect(request().state()).toBe("waits");
    client.stop(null);
    expect(request().state()).toBe("goes out");
  });

  it("waits after the page was away, also before the client has started", async () => {
    client.stop("ana");
    vi.advanceTimersByTime(10_001);
    expect(request().state()).toBe("goes out");
    wake?.(STALE_AFTER_AWAY_MS + 1);
    const settings = request();
    expect(settings.state()).toBe("waits");
    await settle();
    expect(settings.state()).toBe("goes out");
    expect(sockets).toEqual([]);

    client.start();
    expect(request().state()).toBe("goes out");
    expect(sameAccount).toHaveBeenCalledOnce();
  });

  it("goes out at once on a page whose client started right after the gate's look, and waits on one much later", () => {
    client.stop("ana");
    client.start();
    expect(request().state()).toBe("goes out");
    client.stop("ana");
    vi.advanceTimersByTime(10_001);
    client.start();
    expect(request().state()).toBe("waits");
  });

  it("waits when the page started hidden and is shown later", async () => {
    hidden = true;
    client.start();
    hidden = false;
    wake?.();
    expect(request().state()).toBe("waits");
  });

  it("ends when its account leaves the page while it waits, whoever comes next", async () => {
    await openFirst();
    const asked = questions();
    latest().drop();
    const waiting = request();
    client.stop();
    client.start();
    asked[0]?.resolve(true);
    await settle();
    expect(waiting.state()).toBe("SignedOut");
  });

  it("waits for a new question once a connection opens again, and that answer lets the connection go on too", async () => {
    await openFirst();
    const asked = questions();
    latest().drop();
    const waiting = request();
    await vi.advanceTimersByTimeAsync(RECONNECT_MIN_MS);
    latest().open();
    asked[0]?.resolve(true);
    await settle();
    expect(waiting.state()).toBe("waits");
    expect(asked).toHaveLength(2);

    asked[1]?.resolve(true);
    await settle();
    expect(waiting.state()).toBe("goes out");
    expect(client.status()).toBe("live");
  });

  it("goes out while the page is away and its own question is answered", async () => {
    await openFirst();
    away = STALE_AFTER_AWAY_MS + 1;
    const refresh = request();
    await settle();
    expect(refresh.state()).toBe("goes out");
    expect(client.status()).toBe("live");
  });
});

describe("a connection that goes silent", () => {
  const TEN_MINUTES_MS = 600_000;

  async function openLive(): Promise<FakeSocket> {
    client.start();
    latest().open();
    await settle();
    expect(client.status()).toBe("live");
    return latest();
  }

  it("is closed 60 seconds after its last beat, and a new one catches up at once", async () => {
    let runs = 0;
    client.onConnect(() => {
      runs += 1;
    });
    const events: LiveEvent[] = [];
    client.onEvent((event) => events.push(event));
    const first = await openLive();
    first.send(LIVE_BEAT);
    await vi.advanceTimersByTimeAsync(25_000);
    first.send(LIVE_BEAT);

    await vi.advanceTimersByTimeAsync(59_999);
    expect(sockets).toHaveLength(1);
    expect(client.connected()).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(first.closedWith).toBe(1000);
    expect(client.connected()).toBe(false);
    expect(sockets).toHaveLength(2);

    latest().open();
    await settle();
    expect(client.status()).toBe("live");
    expect(runs).toBe(2);
    expect(events).toEqual([]);
  });

  it("is left alone when the server never sent a beat", async () => {
    const first = await openLive();
    first.send(messageEvent(1));
    await vi.advanceTimersByTimeAsync(TEN_MINUTES_MS);
    expect(sockets).toHaveLength(1);
    expect(client.status()).toBe("live");
  });

  it("isn't silent while anything comes, an event or something this page doesn't know", async () => {
    const first = await openLive();
    first.send(LIVE_BEAT);
    await vi.advanceTimersByTimeAsync(50_000);
    first.send(messageEvent(1));
    await vi.advanceTimersByTimeAsync(50_000);
    first.send({ type: "typing", conversationId: "c1" });
    await vi.advanceTimersByTimeAsync(50_000);
    expect(sockets).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(LIVE_SILENCE_MS - 50_000);
    expect(sockets).toHaveLength(2);
  });

  it("isn't replaced while the page is hidden, but as soon as it is shown", async () => {
    const first = await openLive();
    first.send(LIVE_BEAT);
    hidden = true;
    await vi.advanceTimersByTimeAsync(TEN_MINUTES_MS);
    expect(sockets).toHaveLength(1);
    expect(client.connected()).toBe(false);

    hidden = false;
    wake?.(TEN_MINUTES_MS);
    expect(sockets).toHaveLength(2);
  });

  it("leaves no count behind for the next connection", async () => {
    const first = await openLive();
    first.send(LIVE_BEAT);
    await vi.advanceTimersByTimeAsync(30_000);
    first.drop();
    await vi.advanceTimersByTimeAsync(RECONNECT_MIN_MS);
    latest().open();
    await vi.advanceTimersByTimeAsync(TEN_MINUTES_MS);
    expect(sockets).toHaveLength(2);
    expect(client.status()).toBe("live");
  });
});

describe("helpers", () => {
  it("the socket is on the page's own origin, wss on https", () => {
    expect(liveUrl({ href: "https://gandolh.ro/satchel/c/1" })).toBe("wss://gandolh.ro/satchel-api/api/live");
    expect(liveUrl({ href: "http://localhost:5175/satchel/" })).toBe("ws://localhost:5175/satchel-api/api/live");
  });

  it("parseLiveFrame reads only events in the contract", () => {
    expect(parseLiveFrame(JSON.stringify(messageEvent(4)))).toEqual(messageEvent(4));
    expect(parseLiveFrame("{")).toBeNull();
    expect(parseLiveFrame(new ArrayBuffer(4))).toBeNull();
    expect(parseLiveFrame(JSON.stringify({ type: "seen", conversationId: "c1" }))).toBeNull();
  });
});

describe("shouldResync", () => {
  it("only for a live or syncing socket that was away past the threshold", () => {
    expect(shouldResync("live", STALE_AFTER_AWAY_MS + 1)).toBe(true);
    expect(shouldResync("syncing", STALE_AFTER_AWAY_MS + 1)).toBe(true);
    expect(shouldResync("live", STALE_AFTER_AWAY_MS)).toBe(false);
    expect(shouldResync("live", 0)).toBe(false);
    expect(shouldResync("waiting", 60_000)).toBe(false);
    expect(shouldResync("connecting", 60_000)).toBe(false);
    expect(shouldResync("off", 60_000)).toBe(false);
  });
});
