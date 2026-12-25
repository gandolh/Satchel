import { randomBytes, randomUUID } from "node:crypto";
import { request as httpRequest } from "node:http";
import { connect as netConnect, type AddressInfo, type Socket } from "node:net";
import {
  CLAUDE_MEMBER,
  LIVE_BEAT,
  LIVE_CLOSE_SESSION_EXPIRED,
  LIVE_PATH,
  createClaudeTokenResponseSchema,
  errorResponseSchema,
  liveEventSchema,
  meResponseSchema,
  routes,
  type LiveEvent,
} from "@satchel/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startTestApp, type TestApp } from "../../testing/testApp.js";
import { LIVE_CLOSE_GOING_AWAY, LIVE_CLOSE_TIMEOUT_MS, LIVE_PING_MS } from "./socket.js";

const A = { subject: "subject-a", username: "ana" };
const B = { subject: "subject-b", username: "bob", role: "member" };
const C = { subject: "subject-c", username: "cora", role: "member" };

let t: TestApp;
let port: number;
const clients: LiveClient[] = [];

beforeEach(async () => {
  t = await startTestApp({ liveRecheckMs: 50 });
  await t.app.listen({ port: 0, host: "127.0.0.1" });
  port = (t.app.server.address() as AddressInfo).port;
});

afterEach(async () => {
  for (const client of clients.splice(0)) client.socket.close();
  await t.close();
});

interface LiveClient {
  socket: WebSocket;
  events: LiveEvent[];
  beats: () => number;
  closed: Promise<{ code: number; reason: string }>;
}

async function connect(cookie: string, origin: string = t.origin): Promise<LiveClient> {
  const socket = new WebSocket(`ws://127.0.0.1:${port}${LIVE_PATH}`, { headers: { cookie, origin } });
  const events: LiveEvent[] = [];
  let beats = 0;
  socket.addEventListener("message", (event) => {
    if (event.data === LIVE_BEAT) {
      beats += 1;
      return;
    }
    events.push(liveEventSchema.parse(JSON.parse(String(event.data))));
  });
  const closed = new Promise<{ code: number; reason: string }>((resolve) => {
    socket.addEventListener("close", (event) => resolve({ code: event.code, reason: event.reason }));
  });
  await new Promise<void>((resolve, reject) => {
    socket.addEventListener("open", () => resolve(), { once: true });
    socket.addEventListener("error", () => reject(new Error("the socket did not open")), { once: true });
  });
  const client = { socket, events, beats: () => beats, closed };
  clients.push(client);
  return client;
}

async function waitFor(check: () => boolean, what: string, timeoutMs = 2000): Promise<void> {
  const until = performance.now() + timeoutMs;
  while (!check()) {
    if (performance.now() > until) throw new Error(`timed out waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

function within<T>(promise: Promise<T>, timeoutMs: number, what: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_resolve, reject) => setTimeout(() => reject(new Error(`timed out: ${what}`)), timeoutMs)),
  ]);
}

function upgrade(headers: Record<string, string>): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = httpRequest({
      host: "127.0.0.1",
      port,
      path: LIVE_PATH,
      headers: {
        connection: "Upgrade",
        upgrade: "websocket",
        "sec-websocket-version": "13",
        "sec-websocket-key": randomBytes(16).toString("base64"),
        ...headers,
      },
    });
    req.on("response", (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (chunk: string) => (body += chunk));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body }));
    });
    req.on("upgrade", (_res, socket) => {
      socket.destroy();
      resolve({ status: 101, body: "" });
    });
    req.on("error", reject);
    req.end();
  });
}

function errorCode(body: string): string {
  return errorResponseSchema.parse(JSON.parse(body)).error.code;
}

function guardError(body: string): string {
  return (JSON.parse(body) as { error: string }).error;
}

async function signIn(who: typeof A | typeof B): Promise<{ cookie: string; inboxId: string | null }> {
  const cookie = await t.signIn(who);
  const res = await t.app.inject({ method: "GET", url: "/api/me", headers: { cookie } });
  expect(res.statusCode).toBe(200);
  return { cookie, inboxId: meResponseSchema.parse(res.json()).inboxId };
}

function inboxOf(who: { inboxId: string | null }): string {
  if (who.inboxId === null) throw new Error("this account has no inbox");
  return who.inboxId;
}

async function send(cookie: string, conversationId: string, text: string, clientId: string = randomUUID()) {
  const res = await t.app.inject({
    method: "POST",
    url: `/api/conversations/${conversationId}/messages`,
    headers: { cookie },
    payload: { clientId, text },
  });
  expect([200, 201]).toContain(res.statusCode);
  return routes.sendMessage.response.parse(res.json()).message;
}

async function createDirect(cookie: string, withSubject: string) {
  const res = await t.app.inject({
    method: "POST",
    url: "/api/conversations",
    headers: { cookie },
    payload: { kind: "direct", with: withSubject },
  });
  expect([200, 201]).toContain(res.statusCode);
  return { status: res.statusCode, conversation: routes.createConversation.response.parse(res.json()).conversation };
}

const ofType = <T extends LiveEvent["type"]>(events: LiveEvent[], type: T) =>
  events.filter((event): event is Extract<LiveEvent, { type: T }> => event.type === type);

describe("the beat", () => {
  afterEach(() => vi.useRealTimers());

  it("reaches the page as the socket opens, and again with the ping", async () => {
    const a = await signIn(A);
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const a1 = await connect(a.cookie);
    await waitFor(() => a1.beats() === 1, "the first beat");
    vi.advanceTimersByTime(LIVE_PING_MS);
    await waitFor(() => a1.beats() === 2, "the beat with the ping");
    expect(a1.socket.readyState).toBe(WebSocket.OPEN);
  });
});

describe("events reach the members' sockets and nobody else's", () => {
  it("a message in A's inbox reaches both of A's sockets and none of B's", async () => {
    const a = await signIn(A);
    const b = await signIn(B);
    const [a1, a2, b1] = [await connect(a.cookie), await connect(a.cookie), await connect(b.cookie)];

    const message = await send(a.cookie, inboxOf(a), "an idea");
    await waitFor(() => a1.events.length === 1 && a2.events.length === 1, "A's two sockets");
    for (const client of [a1, a2]) {
      expect(client.events).toEqual([{ type: "message", conversationId: a.inboxId, message }]);
    }

    const { conversation } = await createDirect(a.cookie, B.subject);
    await waitFor(() => b1.events.length >= 1, "B's conversation event");
    expect(b1.events).toEqual([
      { type: "conversation", conversation: expect.objectContaining({ id: conversation.id }) },
    ]);
  });

  it("a message in an A–B chat reaches all three sockets, the sender's own included", async () => {
    const a = await signIn(A);
    const b = await signIn(B);
    const { conversation } = await createDirect(a.cookie, B.subject);
    const [a1, a2, b1] = [await connect(a.cookie), await connect(a.cookie), await connect(b.cookie)];

    const message = await send(b.cookie, conversation.id, "hi ana");
    await waitFor(() => [a1, a2, b1].every((c) => c.events.length === 1), "all three sockets");
    for (const client of [a1, a2, b1]) {
      expect(client.events).toEqual([{ type: "message", conversationId: conversation.id, message }]);
    }
  });

  it("a repeated client ID publishes nothing the second time", async () => {
    const a = await signIn(A);
    const a1 = await connect(a.cookie);
    const clientId = randomUUID();
    await send(a.cookie, inboxOf(a), "once", clientId);
    await send(a.cookie, inboxOf(a), "once", clientId);
    const next = await send(a.cookie, inboxOf(a), "next");
    await waitFor(() => a1.events.length >= 2, "the next message");
    expect(ofType(a1.events, "message").map((e) => e.message.text)).toEqual(["once", "next"]);
    expect(a1.events.at(-1)).toMatchObject({ message: { seq: next.seq } });
  });

  it("/claude/seen reaches A's sockets as Claude's marker, and nobody else's", async () => {
    const a = await signIn(A);
    const b = await signIn(B);
    const tokenRes = await t.app.inject({ method: "POST", url: "/api/claude-tokens", headers: { cookie: a.cookie } });
    const { token } = createClaudeTokenResponseSchema.parse(tokenRes.json());
    const message = await send(a.cookie, inboxOf(a), "for claude");
    const [a1, a2, b1] = [await connect(a.cookie), await connect(a.cookie), await connect(b.cookie)];

    const seen = await t.app.inject({
      method: "POST",
      url: "/claude/seen",
      headers: { authorization: `Bearer ${token}` },
      payload: { upTo: message.seq },
    });
    expect(seen.statusCode).toBe(200);
    await waitFor(() => a1.events.length === 1 && a2.events.length === 1, "A's sockets");
    for (const client of [a1, a2]) {
      expect(client.events).toEqual([
        {
          type: "seen",
          conversationId: a.inboxId,
          member: CLAUDE_MEMBER,
          seenUpTo: message.seq,
          seenAt: expect.any(String),
        },
      ]);
    }

    await t.app.inject({
      method: "POST",
      url: "/claude/seen",
      headers: { authorization: `Bearer ${token}` },
      payload: { upTo: message.seq },
    });
    await createDirect(a.cookie, B.subject);
    await waitFor(() => b1.events.length >= 1 && a1.events.length >= 2, "the conversation events");
    expect(ofType(a1.events, "seen")).toHaveLength(1);
    expect(b1.events.map((e) => e.type)).toEqual(["conversation"]);
  });

  it("Claude's reply reaches A's sockets as a message from Claude, and nobody else's", async () => {
    const a = await signIn(A);
    const b = await signIn(B);
    const tokenRes = await t.app.inject({ method: "POST", url: "/api/claude-tokens", headers: { cookie: a.cookie } });
    const { token } = createClaudeTokenResponseSchema.parse(tokenRes.json());
    const [a1, a2, b1] = [await connect(a.cookie), await connect(a.cookie), await connect(b.cookie)];

    const res = await t.app.inject({
      method: "POST",
      url: "/claude/messages",
      headers: { authorization: `Bearer ${token}` },
      payload: { clientId: randomUUID(), text: "Re #1: done" },
    });
    expect(res.statusCode).toBe(201);
    await waitFor(() => a1.events.length === 1 && a2.events.length === 1, "A's sockets");
    for (const client of [a1, a2]) {
      expect(client.events).toEqual([
        {
          type: "message",
          conversationId: a.inboxId,
          message: expect.objectContaining({ sender: CLAUDE_MEMBER, text: "Re #1: done" }),
        },
      ]);
    }
    await createDirect(a.cookie, B.subject);
    await waitFor(() => b1.events.length >= 1 && a1.events.length >= 2, "the conversation events");
    expect(ofType(a1.events, "seen")).toHaveLength(0);
    expect(b1.events.map((e) => e.type)).toEqual(["conversation"]);
  });

  it("seen from the web reaches every member of the chat", async () => {
    const a = await signIn(A);
    const b = await signIn(B);
    const { conversation } = await createDirect(a.cookie, B.subject);
    const message = await send(a.cookie, conversation.id, "read me");
    const [a1, b1] = [await connect(a.cookie), await connect(b.cookie)];

    const res = await t.app.inject({
      method: "POST",
      url: `/api/conversations/${conversation.id}/seen`,
      headers: { cookie: b.cookie },
      payload: { upTo: message.seq },
    });
    expect(res.statusCode).toBe(200);
    await waitFor(() => a1.events.length === 1 && b1.events.length === 1, "both sockets");
    for (const client of [a1, b1]) {
      expect(client.events).toEqual([
        {
          type: "seen",
          conversationId: conversation.id,
          member: B.subject,
          seenUpTo: message.seq,
          seenAt: expect.any(String),
        },
      ]);
    }
  });

  it("a new conversation goes to each member as they see it; an existing direct one goes nowhere", async () => {
    const a = await signIn(A);
    const b = await signIn(B);
    await signIn(C);
    const [a1, b1] = [await connect(a.cookie), await connect(b.cookie)];

    const group = await t.app.inject({
      method: "POST",
      url: "/api/conversations",
      headers: { cookie: a.cookie },
      payload: { kind: "group", title: "Hike", members: [B.subject, C.subject] },
    });
    expect(group.statusCode).toBe(201);
    const groupId = routes.createConversation.response.parse(group.json()).conversation.id;
    await waitFor(() => a1.events.length === 1 && b1.events.length === 1, "the group events");
    for (const client of [a1, b1]) {
      const [event] = ofType(client.events, "conversation");
      expect(event?.conversation).toMatchObject({ id: groupId, kind: "group", title: "Hike", unreadCount: 0 });
      expect(event?.conversation.members.map((m) => m.id)).toEqual([A.subject, B.subject, C.subject]);
    }

    const first = await createDirect(b.cookie, A.subject);
    expect(first.status).toBe(201);
    await waitFor(() => a1.events.length === 2 && b1.events.length === 2, "the direct events");
    const again = await createDirect(a.cookie, B.subject);
    expect(again.status).toBe(200);
    const message = await send(a.cookie, first.conversation.id, "barrier");
    await waitFor(() => b1.events.length === 3, "the barrier message");
    expect(b1.events.map((e) => e.type)).toEqual(["conversation", "conversation", "message"]);
    expect(b1.events[2]).toMatchObject({ message: { seq: message.seq } });
  });
});

describe("the socket and its session", () => {
  function revokeAtWard(wardSid: string): void {
    t.fakeWard.setSession(wardSid, false);
    t.advanceWard(31_000);
  }

  async function wardSignIn(who: typeof A | typeof B) {
    const { cookie, wardSid } = await t.signInWithWard(who);
    const res = await t.app.inject({ method: "GET", url: "/api/me", headers: { cookie } });
    expect(res.statusCode).toBe(200);
    return { cookie, wardSid };
  }

  it("a Ward revoke closes an open socket with 4001, though the tab makes no HTTP request", async () => {
    const { cookie, wardSid } = await wardSignIn(A);
    const a1 = await connect(cookie);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(a1.socket.readyState).toBe(WebSocket.OPEN);

    revokeAtWard(wardSid);

    const closed = await within(a1.closed, 3000, "the 4001 close");
    expect(closed.code).toBe(LIVE_CLOSE_SESSION_EXPIRED);
    const me = await t.app.inject({ method: "GET", url: "/api/me", headers: { cookie } });
    expect(me.statusCode).toBe(401);
  });

  it("Ward not answering closes a Ward-originated socket, and never a local one", async () => {
    const ward = await wardSignIn(A);
    const local = await signIn(B);
    const [wardSocket, localSocket] = [await connect(ward.cookie), await connect(local.cookie)];

    t.fakeWard.down = true;
    t.advanceWard(31_000);

    const closed = await within(wardSocket.closed, 3000, "the 4001 close");
    expect(closed.code).toBe(LIVE_CLOSE_SESSION_EXPIRED);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(localSocket.socket.readyState).toBe(WebSocket.OPEN);
  });

  it("a session still inside Ward's 30-second answer keeps its socket", async () => {
    const { cookie, wardSid } = await wardSignIn(A);
    const a1 = await connect(cookie);
    t.fakeWard.setSession(wardSid, false);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(a1.socket.readyState).toBe(WebSocket.OPEN);
  });

  it("signing out ends the socket", async () => {
    const { cookie } = await signIn(A);
    const a1 = await connect(cookie);
    const res = await t.app.inject({ method: "POST", url: "/auth/logout", headers: { cookie, origin: t.origin } });
    expect(res.statusCode).toBe(204);
    const closed = await within(a1.closed, 3000, "the 4001 close");
    expect(closed.code).toBe(LIVE_CLOSE_SESSION_EXPIRED);
  });

  it("stays open while its session is live", async () => {
    const { cookie } = await signIn(A);
    const a1 = await connect(cookie);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(a1.socket.readyState).toBe(WebSocket.OPEN);
  });

  it("no Claude token can open it", async () => {
    const a = await signIn(A);
    const tokenRes = await t.app.inject({ method: "POST", url: "/api/claude-tokens", headers: { cookie: a.cookie } });
    const { token } = createClaudeTokenResponseSchema.parse(tokenRes.json());

    const res = await upgrade({ origin: t.origin, authorization: `Bearer ${token}` });
    expect(res.status).toBe(401);
    expect(guardError(res.body)).toBe("unauthorized");
  });

  it("no cookie is 401, and so is a cookie for a session that does not exist", async () => {
    const none = await upgrade({ origin: t.origin });
    expect(none.status).toBe(401);
    expect(guardError(none.body)).toBe("unauthorized");

    const stale = await upgrade({ origin: t.origin, cookie: "satchel_session=not-a-session" });
    expect(stale.status).toBe(401);
  });

  it("upgrades with the cookie and the app's own Origin", async () => {
    const { cookie } = await signIn(A);
    expect((await upgrade({ origin: t.origin, cookie })).status).toBe(101);
  });

  it("refuses an upgrade from another origin, or with none, before Ward is asked", async () => {
    const { cookie } = await wardSignIn(A);
    t.advanceWard(31_000);
    const before = t.fakeWard.statusCalls;
    const refused: Record<string, string>[] = [
      { cookie, origin: "https://evil.example" },
      { cookie, origin: "null" },
      { cookie, origin: t.origin.replace("127.0.0.1", "localhost") },
      { cookie },
    ];
    for (const headers of refused) {
      const res = await upgrade(headers);
      expect(res.status).toBe(403);
      expect(errorCode(res.body)).toBe("forbidden");
    }
    expect(t.fakeWard.statusCalls).toBe(before);

    await expect(connect(cookie, "https://evil.example")).rejects.toThrow("did not open");
  });

  it("a refused upgrade gets its answer and then its connection is closed", async () => {
    for (const headers of [`Origin: https://evil.example`, `Origin: ${t.origin}`]) {
      const raw = await new Promise<string>((resolve, reject) => {
        const socket = netConnect(port, "127.0.0.1", () => {
          socket.write(
            `GET ${LIVE_PATH} HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n` +
              `Sec-WebSocket-Version: 13\r\nSec-WebSocket-Key: ${randomBytes(16).toString("base64")}\r\n${headers}\r\n\r\n`,
          );
        });
        let received = "";
        socket.setEncoding("utf8");
        socket.on("data", (chunk: string) => (received += chunk));
        socket.on("close", () => resolve(received));
        socket.on("error", reject);
      });
      expect(raw).toMatch(/^HTTP\/1\.1 40[13] /);
      expect(raw.toLowerCase()).toContain("connection: close");
    }
  });

  it("closing the app closes every open socket with 1001, not 4001", async () => {
    const { cookie } = await signIn(A);
    const sockets = [await connect(cookie), await connect(cookie)];
    const started = performance.now();
    await t.app.close();
    expect(performance.now() - started).toBeLessThan(1000);
    for (const socket of sockets) {
      const closed = await within(socket.closed, 1000, "the 1001 close");
      expect(closed.code).toBe(LIVE_CLOSE_GOING_AWAY);
    }
  });

  it("a client that never answers the close holds the app's close up for about a second, not 30", async () => {
    const { cookie } = await signIn(A);
    const silent = await new Promise<Socket>((resolve, reject) => {
      const socket = netConnect(port, "127.0.0.1", () => {
        socket.write(
          `GET ${LIVE_PATH} HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n` +
            `Sec-WebSocket-Version: 13\r\nSec-WebSocket-Key: ${randomBytes(16).toString("base64")}\r\n` +
            `Origin: ${t.origin}\r\nCookie: ${cookie}\r\n\r\n`,
        );
      });
      socket.once("data", (chunk: Buffer) => {
        socket.pause();
        if (chunk.toString("latin1").startsWith("HTTP/1.1 101 ")) resolve(socket);
        else reject(new Error(`not upgraded: ${chunk.toString("latin1").split("\r\n")[0]}`));
      });
      socket.on("error", reject);
    });
    try {
      const started = performance.now();
      await t.app.close();
      expect(performance.now() - started).toBeGreaterThanOrEqual(LIVE_CLOSE_TIMEOUT_MS - 100);
      expect(performance.now() - started).toBeLessThan(LIVE_CLOSE_TIMEOUT_MS + 2000);
    } finally {
      silent.destroy();
    }
  });

  it("a plain GET is a 400 behind the guard", async () => {
    const { cookie } = await signIn(A);
    const signedIn = await t.app.inject({ method: "GET", url: LIVE_PATH, headers: { cookie } });
    expect(signedIn.statusCode).toBe(400);
    expect(errorCode(signedIn.body)).toBe("invalid_request");
    const signedOut = await t.app.inject({ method: "GET", url: LIVE_PATH });
    expect(signedOut.statusCode).toBe(401);
  });
});
