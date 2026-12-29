import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { errorResponseSchema, routes, type PushPayload } from "@satchel/shared";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import type { Store } from "../../db/store.js";
import { routeSchemas } from "../../testing/routeSchemas.js";
import { TEST_PASSWORD, startTestApp, type TestApp } from "../../testing/testApp.js";
import { pushOff } from "./notifier.js";
import { pushRoutes } from "./routes.js";
import type { PushTarget, SendPush } from "./sender.js";

const PUBLIC_KEY = `B${"A".repeat(86)}`;
const A = { subject: "subject-a", username: "ana" };
const B = { subject: "subject-b", username: "bob", role: "member" };
const C = { subject: "subject-c", username: "cora", role: "member" };

/** Under a test's own five seconds, so a push that never goes out fails with what it waited for. */
const SETTLE_LIMIT_MS = 3_000;

interface Sent {
  endpoint: string;
  payload: Partial<PushPayload> & { kind?: string };
}

interface PushApp extends TestApp {
  sent: Sent[];
  /** The seconds a push service was told to keep each push in `sent`, or undefined for the sender's own. */
  keptFor: (number | undefined)[];
  respond: (target: PushTarget) => Promise<void>;
  /** Lets every push on its way go out, then closes. */
  settle(): Promise<void>;
  /** Closes at once, as a stopped server does: a push that waits for Ward then waits no longer. */
  shutDown(): Promise<void>;
}

async function startPushApp(): Promise<PushApp> {
  const sent: Sent[] = [];
  const keptFor: PushApp["keptFor"] = [];
  const send = vi.fn<SendPush>((target, payload, ttlSeconds) => {
    sent.push({ endpoint: target.endpoint, payload: JSON.parse(payload) as Sent["payload"] });
    keptFor.push(ttlSeconds);
    return t.respond(target);
  });
  const base = await startTestApp({
    captureLogs: true,
    push: { vapid: { publicKey: PUBLIC_KEY, privateKey: "unused", subject: "mailto:johndoe@example.com" }, send },
  });
  if (base.ward === undefined) throw new Error("this app has no Ward");
  const question = vi.spyOn(base.ward, "checkSession");
  const unanswered = (calls: { type: string }[]) => calls.filter(({ type }) => type === "incomplete").length;
  const stillOpen = () => ({
    "questions to Ward": unanswered(question.mock.settledResults),
    sends: unanswered(send.mock.settledResults),
    "faked timers": vi.isFakeTimers() ? vi.getTimerCount() : 0,
  });
  let closed = false;
  const t: PushApp = Object.assign(base, {
    sent,
    keptFor,
    respond: () => Promise.resolve(),
    async settle() {
      const giveUpAt = performance.now() + SETTLE_LIMIT_MS;
      for (let quietTurns = 0; quietTurns < 5;) {
        await new Promise((resolve) => setImmediate(resolve));
        const open = stillOpen();
        quietTurns = Object.values(open).some((count) => count > 0) ? 0 : quietTurns + 1;
        if (performance.now() > giveUpAt)
          throw new Error(`the pushes never went out; still open: ${JSON.stringify(open)}`);
      }
      await t.shutDown();
    },
    async shutDown() {
      if (closed) return;
      closed = true;
      await base.app.close();
    },
    async close() {
      await t.shutDown();
      base.db.close();
    },
  });
  return t;
}

const endpointOf = (device: string) => `https://fcm.googleapis.com/fcm/send/${device}`;
const subscription = (device: string) => ({
  endpoint: endpointOf(device),
  expirationTime: null,
  keys: { p256dh: `B${"B".repeat(86)}`, auth: "C".repeat(22) },
});

function expectError(res: { statusCode: number; json(): unknown }, status: number, code: string) {
  expect(res.statusCode).toBe(status);
  const body = res.json() as { error: unknown };
  if (typeof body.error === "string") expect(body.error).toBe(code);
  else expect(errorResponseSchema.parse(body).error.code).toBe(code);
}

let t: PushApp;
let cookieA: string;
let cookieB: string;
let cookieC: string;

beforeEach(async () => {
  t = await startPushApp();
  cookieA = await t.signIn(A);
  cookieB = await t.signIn(B);
  cookieC = await t.signIn(C);
  for (const cookie of [cookieA, cookieB, cookieC]) {
    await t.app.inject({ method: "GET", url: "/api/me", headers: { cookie } });
  }
});

afterEach(async () => {
  await t.close();
});

function subscribe(cookie: string, body: unknown, origin: string | undefined = t.origin) {
  return t.app.inject({
    method: "POST",
    url: "/api/push/subscriptions",
    headers: { cookie, ...(origin ? { origin } : {}) },
    payload: body as object,
  });
}

function unsubscribe(cookie: string, endpoint: string, origin: string | undefined = t.origin) {
  return t.app.inject({
    method: "DELETE",
    url: "/api/push/subscriptions",
    headers: { cookie, ...(origin ? { origin } : {}) },
    payload: { endpoint },
  });
}

async function direct(cookie: string, withSubject: string): Promise<string> {
  const res = await t.app.inject({
    method: "POST",
    url: "/api/conversations",
    headers: { cookie },
    payload: { kind: "direct", with: withSubject },
  });
  return routes.createConversation.response.parse(res.json()).conversation.id;
}

async function group(cookie: string, title: string, members: string[]): Promise<string> {
  const res = await t.app.inject({
    method: "POST",
    url: "/api/conversations",
    headers: { cookie },
    payload: { kind: "group", title, members },
  });
  return routes.createConversation.response.parse(res.json()).conversation.id;
}

function send(cookie: string, id: string, text: string, clientId: string = randomUUID()) {
  return t.app.inject({
    method: "POST",
    url: `/api/conversations/${id}/messages`,
    headers: { cookie },
    payload: { clientId, text },
  });
}

const endpoints = (subject: string) => t.store.listPushSubscriptions(subject).map((s) => s.endpoint);

describe("GET /api/push/key", () => {
  it("hands a signed-in member the VAPID public key", async () => {
    const res = await t.app.inject({ method: "GET", url: "/api/push/key", headers: { cookie: cookieB } });
    expect(res.statusCode).toBe(200);
    expect(routes.pushKey.response.parse(res.json())).toEqual({ publicKey: PUBLIC_KEY });
  });

  it("needs a Ward session", async () => {
    expectError(await t.app.inject({ method: "GET", url: "/api/push/key" }), 401, "unauthorized");
  });
});

describe("POST /api/push/subscriptions", () => {
  it("saves the browser's subscription for the caller: 201, then 200 for the same endpoint", async () => {
    const first = await subscribe(cookieB, subscription("phone-b"));
    expect(first.statusCode).toBe(201);
    expect(routes.savePushSubscription.response.parse(first.json())).toEqual({ ok: true });
    expect((await subscribe(cookieB, subscription("phone-b"))).statusCode).toBe(200);
    expect(t.store.listPushSubscriptions(B.subject)).toMatchObject([
      { endpoint: endpointOf("phone-b"), p256dh: subscription("phone-b").keys.p256dh, auth: "C".repeat(22) },
    ]);
  });

  it("binds an endpoint to whoever saved it last", async () => {
    await subscribe(cookieA, subscription("shared-laptop"));
    await subscribe(cookieB, subscription("shared-laptop"));
    expect(endpoints(A.subject)).toEqual([]);
    expect(endpoints(B.subject)).toEqual([endpointOf("shared-laptop")]);
  });

  it.each([
    ["an http endpoint", { ...subscription("x"), endpoint: "http://fcm.googleapis.com/fcm/send/x" }],
    ["an endpoint on a private address", { ...subscription("x"), endpoint: "https://127.0.0.1:8795/api/health" }],
    ["no keys", { endpoint: endpointOf("x") }],
    ["no body", undefined],
  ])("rejects %s with 400 and stores nothing", async (_label, body) => {
    expectError(await subscribe(cookieB, body), 400, "invalid_request");
    expect(endpoints(B.subject)).toEqual([]);
  });

  it("refuses a write from another origin, and needs a session", async () => {
    expectError(await subscribe(cookieB, subscription("x"), "https://evil.example"), 403, "forbidden");
    expectError(await subscribe("", subscription("x")), 401, "unauthorized");
    expect(endpoints(B.subject)).toEqual([]);
  });
});

describe("DELETE /api/push/subscriptions", () => {
  it("deletes only the caller's own, and answers 200 either way", async () => {
    await subscribe(cookieA, subscription("phone-a"));
    const other = await unsubscribe(cookieB, endpointOf("phone-a"));
    expect(other.statusCode).toBe(200);
    expect(endpoints(A.subject)).toEqual([endpointOf("phone-a")]);

    const own = await unsubscribe(cookieA, endpointOf("phone-a"));
    expect(own.statusCode).toBe(200);
    expect(routes.deletePushSubscription.response.parse(own.json())).toEqual({ ok: true });
    expect(endpoints(A.subject)).toEqual([]);
    expect((await unsubscribe(cookieA, endpointOf("phone-a"))).statusCode).toBe(200);
  });

  it("refuses a delete from another origin", async () => {
    await subscribe(cookieA, subscription("phone-a"));
    expectError(await unsubscribe(cookieA, endpointOf("phone-a"), "https://evil.example"), 403, "forbidden");
    expect(endpoints(A.subject)).toEqual([endpointOf("phone-a")]);
  });
});

describe("pushes for a stored message", () => {
  it("notifies the other member's devices, never the sender's", async () => {
    await subscribe(cookieA, subscription("phone-a"));
    await subscribe(cookieB, subscription("phone-b"));
    await subscribe(cookieB, subscription("laptop-b"));
    const chat = await direct(cookieA, B.subject);

    expect((await send(cookieA, chat, "Lunch at 1?")).statusCode).toBe(201);
    await t.settle();

    expect(t.sent.map((s) => s.endpoint).sort()).toEqual([endpointOf("laptop-b"), endpointOf("phone-b")]);
    for (const { payload } of t.sent)
      expect(payload).toEqual({ conversationId: chat, title: "ana", body: "Lunch at 1?" });
    expect(t.store.listPushSubscriptions(B.subject).every((s) => s.lastSuccessAt !== null)).toBe(true);
    expect(t.store.listPushSubscriptions(A.subject)[0]?.lastSuccessAt).toBeNull();
  });

  it('titles a group push "Sender in Group" and sends it to every other member', async () => {
    for (const [cookie, device] of [
      [cookieA, "a"],
      [cookieB, "b"],
      [cookieC, "c"],
    ] as const) {
      await subscribe(cookie, subscription(device));
    }
    const hike = await group(cookieB, "Hike", [A.subject, C.subject]);

    await send(cookieB, hike, "x".repeat(200));
    await t.settle();

    expect(t.sent.map((s) => s.endpoint).sort()).toEqual([endpointOf("a"), endpointOf("c")]);
    expect(t.sent[0]?.payload).toEqual({ conversationId: hike, title: "bob in Hike", body: "x".repeat(120) });
  });

  it("sends nothing for a repeated client ID", async () => {
    await subscribe(cookieB, subscription("phone-b"));
    const chat = await direct(cookieA, B.subject);
    const clientId = randomUUID();
    expect((await send(cookieA, chat, "once", clientId)).statusCode).toBe(201);
    expect((await send(cookieA, chat, "once", clientId)).statusCode).toBe(200);
    await t.settle();
    expect(t.sent).toHaveLength(1);
  });

  it("sends nothing for the Ideas inbox", async () => {
    await subscribe(cookieA, subscription("phone-a"));
    const me = await t.app.inject({ method: "GET", url: "/api/me", headers: { cookie: cookieA } });
    const inbox = routes.me.response.parse(me.json()).inboxId ?? "";
    expect((await send(cookieA, inbox, "an idea")).statusCode).toBe(201);
    await t.settle();
    expect(t.sent).toEqual([]);
  });

  it("pushes Claude's reply in the Ideas inbox to the owner", async () => {
    await subscribe(cookieA, subscription("phone-a"));
    await subscribe(cookieB, subscription("phone-b"));
    const me = await t.app.inject({ method: "GET", url: "/api/me", headers: { cookie: cookieA } });
    const inbox = routes.me.response.parse(me.json()).inboxId ?? "";
    const created = await t.app.inject({ method: "POST", url: "/api/claude-tokens", headers: { cookie: cookieA } });
    const { token } = routes.createClaudeToken.response.parse(created.json());

    const res = await t.app.inject({
      method: "POST",
      url: "/claude/messages",
      headers: { authorization: `Bearer ${token}` },
      payload: { clientId: randomUUID(), text: "Re #1: done" },
    });
    expect(res.statusCode).toBe(201);
    await t.settle();
    expect(t.sent).toEqual([
      { endpoint: endpointOf("phone-a"), payload: { conversationId: inbox, title: "Claude", body: "Re #1: done" } },
    ]);
  });

  it.each([404, 410])("deletes a subscription the push service answers %i for, and keeps the rest", async (status) => {
    await subscribe(cookieB, subscription("old-phone"));
    await subscribe(cookieB, subscription("new-phone"));
    t.respond = (target) =>
      target.endpoint === endpointOf("old-phone")
        ? Promise.reject(Object.assign(new Error("Received unexpected response code"), { statusCode: status }))
        : Promise.resolve();
    const chat = await direct(cookieA, B.subject);

    expect((await send(cookieA, chat, "hi")).statusCode).toBe(201);
    await t.settle();

    expect(endpoints(B.subject)).toEqual([endpointOf("new-phone")]);
  });

  it("keeps a subscription after any other failure, logs it without the endpoint, and never retries", async () => {
    await subscribe(cookieB, subscription("phone-b"));
    t.respond = () =>
      Promise.reject(Object.assign(new Error("Received unexpected response code"), { statusCode: 500 }));
    const chat = await direct(cookieA, B.subject);

    expect((await send(cookieA, chat, "hi")).statusCode).toBe(201);
    await t.settle();

    expect(t.sent).toHaveLength(1);
    expect(endpoints(B.subject)).toEqual([endpointOf("phone-b")]);
    const warning = t.logs.find((line) => line.includes("push not delivered"));
    expect(warning).toBeDefined();
    expect(JSON.parse(warning ?? "{}")).toMatchObject({
      statusCode: 500,
      pushService: "fcm.googleapis.com",
      subject: B.subject,
    });
    expect(t.logs.join("\n")).not.toContain("phone-b");
  });

  it("answers 201 before the push service does, and whatever it says", async () => {
    await subscribe(cookieB, subscription("phone-b"));
    let fail!: (error: Error) => void;
    t.respond = () =>
      new Promise<void>((_resolve, reject) => {
        fail = reject;
      });
    const chat = await direct(cookieA, B.subject);

    const res = await send(cookieA, chat, "hi");
    expect(res.statusCode).toBe(201);
    expect(routes.sendMessage.response.parse(res.json()).message.text).toBe("hi");

    await vi.waitFor(() => expect(t.sent).toHaveLength(1));
    fail(new Error("socket hang up"));
    await t.settle();
    expect(t.logs.some((line) => line.includes("push not delivered") && line.includes("socket hang up"))).toBe(true);
  });

  it("still answers 201 when sending throws or the store lookup fails", async () => {
    await subscribe(cookieB, subscription("phone-b"));
    const chat = await direct(cookieA, B.subject);

    t.respond = () => {
      throw new Error("encryption blew up");
    };
    expect((await send(cookieA, chat, "one")).statusCode).toBe(201);
    await vi.waitFor(() => expect(t.sent).toHaveLength(1));

    vi.spyOn(t.store, "listPushSubscriptions").mockImplementation(() => {
      throw new Error("database is locked");
    });
    expect((await send(cookieA, chat, "two")).statusCode).toBe(201);
    await t.settle();

    expect(t.logs.some((line) => line.includes("encryption blew up"))).toBe(true);
    expect(
      t.logs.some((line) => line.includes("push notifications not sent") && line.includes("database is locked")),
    ).toBe(true);
  });
});

describe("an inactive account", () => {
  const people = async (cookie: string) => {
    const res = await t.app.inject({ method: "GET", url: "/api/people", headers: { cookie } });
    return routes.listPeople.response.parse(res.json()).people.map((p) => p.subject);
  };
  const create = (cookie: string, payload: object) =>
    t.app.inject({ method: "POST", url: "/api/conversations", headers: { cookie }, payload });

  async function loseGrant(): Promise<void> {
    t.store.lockOutAccount(B.subject);
  }

  it("is hidden, not addable, its devices forgotten, its chats kept", async () => {
    await subscribe(cookieB, subscription("phone-b"));
    await subscribe(cookieC, subscription("phone-c"));
    const chat = await direct(cookieA, B.subject);
    const hike = await group(cookieA, "Hike", [B.subject, C.subject]);
    expect(await people(cookieA)).toEqual([B.subject, C.subject]);

    await loseGrant();

    expect(t.store.isAccountActive(B.subject)).toBe(false);
    expect(endpoints(B.subject)).toEqual([]);
    expect(await people(cookieA)).toEqual([C.subject]);
    expect(await people(cookieC)).toEqual([A.subject]);

    for (const payload of [
      { kind: "direct", with: B.subject },
      { kind: "group", title: "Picnic", members: [B.subject, C.subject] },
    ]) {
      const res = await create(cookieA, payload);
      expectError(res, 400, "invalid_request");
      expect(errorResponseSchema.parse(res.json()).error.message).toBe("That person no longer has access to Satchel.");
    }
    expectError(await create(cookieC, { kind: "direct", with: B.subject }), 400, "invalid_request");
    const friendChats = t.store.listConversations(A.subject).filter((c) => c.kind !== "inbox");
    expect(friendChats.map((c) => c.id).sort()).toEqual([chat, hike].sort());

    expect((await send(cookieA, chat, "you there?")).statusCode).toBe(201);
    expect((await send(cookieA, hike, "Saturday?")).statusCode).toBe(201);
    await t.settle();
    expect(t.sent.map((s) => s.endpoint)).toEqual([endpointOf("phone-c")]);
    expect(t.store.listMessages(chat).map((m) => m.text)).toEqual(["you there?"]);
  });

  it("gets no push even while its subscriptions are still stored", async () => {
    await subscribe(cookieB, subscription("phone-b"));
    await subscribe(cookieC, subscription("phone-c"));
    const hike = await group(cookieA, "Hike", [B.subject, C.subject]);
    t.db.prepare("UPDATE accounts SET active = 0 WHERE subject = ?").run(B.subject);

    expect((await send(cookieA, hike, "Saturday?")).statusCode).toBe(201);
    await t.settle();

    expect(t.sent.map((s) => s.endpoint)).toEqual([endpointOf("phone-c")]);
    expect(endpoints(B.subject)).toEqual([endpointOf("phone-b")]);
  });

  it("is active and listed again at its next request", async () => {
    await loseGrant();
    const regained = await t.signIn(B);
    expect((await t.app.inject({ method: "GET", url: "/api/me", headers: { cookie: regained } })).statusCode).toBe(200);

    expect(t.store.isAccountActive(B.subject)).toBe(true);
    expect(await people(cookieA)).toEqual([B.subject, C.subject]);
    const made = await create(cookieA, { kind: "direct", with: B.subject });
    expect(made.statusCode).toBe(201);
    expect((await subscribe(regained, subscription("phone-b"))).statusCode).toBe(201);
    await send(cookieA, routes.createConversation.response.parse(made.json()).conversation.id, "welcome back");
    await t.settle();
    expect(t.sent.map((s) => s.endpoint)).toEqual([endpointOf("phone-b")]);
  });
});

describe("a device's pushes follow its session", () => {
  const DAY_MS = 24 * 60 * 60 * 1000;
  const NEW_PASSWORD = "another long password";
  const TEXT = { title: "ana", body: "are you there?" };
  const SIGN_IN_AGAIN = { kind: "sign-in-again" };
  let chat: string;

  beforeEach(async () => {
    chat = await direct(cookieA, B.subject);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  async function device(name: string, cookie: string): Promise<string> {
    expect((await subscribe(cookie, subscription(name))).json()).toEqual({ ok: true });
    return cookie;
  }

  const meStatus = async (cookie: string) =>
    (await t.app.inject({ method: "GET", url: "/api/me", headers: { cookie } })).statusCode;

  /** As the live connection asks every ten seconds: 401 for signed out, since the route itself always answers 200. */
  async function sessionStatus(cookie: string): Promise<number> {
    const res = await t.app.inject({ method: "GET", url: "/auth/session", headers: { cookie } });
    return res.json<{ user: unknown }>().user === null ? 401 : 200;
  }

  function auth(url: string, cookie: string, payload?: object) {
    const headers = { cookie, origin: t.origin };
    return t.app.inject({ method: "POST", url, headers, ...(payload ? { payload } : {}) });
  }

  async function changePassword(cookie: string): Promise<void> {
    const body = { currentPassword: TEST_PASSWORD, newPassword: NEW_PASSWORD };
    expect((await auth("/auth/password", cookie, body)).statusCode).toBe(204);
  }

  function endAtWard(wardSid: string): void {
    t.fakeWard.setSession(wardSid, false);
    t.advanceWard(31_000);
  }

  function holdWardsAnswer() {
    const { ward } = t;
    if (ward === undefined) throw new Error("this app has no Ward");
    let give: (status: { active: false }) => void = () => undefined;
    const asked = vi.spyOn(ward, "checkSession").mockReturnValueOnce(new Promise((resolve) => (give = resolve)));
    return { asked, give: (status: { active: false }) => give(status) };
  }

  function daysLater(days: number): void {
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + days * DAY_MS });
  }

  /** Anybody's sign-in with a password also clears the sessions that ran out. */
  async function somebodySignsIn(): Promise<string> {
    const login = await auth("/auth/login", "", { username: B.username, password: TEST_PASSWORD });
    expect(login.statusCode).toBe(200);
    return String(login.headers["set-cookie"]).split(";")[0] ?? "";
  }

  /** Who gets the next message, once every push has gone out. */
  async function devicesReached(): Promise<string[]> {
    // The second question to Ward comes after a pause, which no test waits out.
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"], now: Date.now() });
    vi.setTimerTickMode("nextTimerAsync");
    expect((await send(cookieA, chat, "are you there?")).statusCode).toBe(201);
    await t.settle();
    return t.sent.map((s) => s.endpoint.slice(endpointOf("").length));
  }

  /** What each device gets for the next message, and whatever is still on its way. */
  async function payloadsAfterMessage(): Promise<Record<string, Sent["payload"][]>> {
    await devicesReached();
    const byDevice: Record<string, Sent["payload"][]> = {};
    for (const { endpoint, payload } of t.sent) (byDevice[endpoint.slice(endpointOf("").length)] ??= []).push(payload);
    return byDevice;
  }

  it("a new password leaves only the device it was changed on", async () => {
    const phone = await device("phone", cookieB);
    const laptop = await device("laptop", await t.signIn(B));

    await changePassword(laptop);

    expect(await meStatus(phone)).toBe(401);
    expect(await devicesReached()).toEqual(["laptop"]);
    expect(endpoints(B.subject)).toEqual([endpointOf("laptop")]);
  });

  it("a disabled account gets nothing on any device", async () => {
    const phone = await device("phone", cookieB);
    await device("tablet", cookieC);
    chat = await group(cookieA, "Hike", [B.subject, C.subject]);

    await t.accounts.disableUser(B.subject);

    expect(await meStatus(phone)).toBe(401);
    expect(await devicesReached()).toEqual(["tablet"]);
    expect(endpoints(B.subject)).toEqual([]);
  });

  it.each([
    { who: "a request of the device", asks: (cookie: string) => meStatus(cookie) },
    { who: "the live connection's check", asks: (cookie: string) => sessionStatus(cookie) },
    { who: "the message itself", asks: () => Promise.resolve(401) },
  ])("a session Ward ended gets one last push that names no chat, when $who finds it", async ({ asks }) => {
    const { cookie, wardSid } = await t.signInWithWard(B);
    const phone = await device("phone", cookie);
    await device("laptop", cookieB);

    endAtWard(wardSid);
    expect(await asks(phone)).toBe(401);

    expect(await payloadsAfterMessage()).toEqual({ phone: [SIGN_IN_AGAIN], laptop: [expect.objectContaining(TEXT)] });
    expect(endpoints(B.subject)).toEqual([endpointOf("laptop")]);
  });

  it("the last push waits 14 days for a device that is off, and a text as long as the sender says", async () => {
    const { cookie, wardSid } = await t.signInWithWard(B);
    await device("phone", cookie);
    await send(cookieA, chat, "are you there?");
    await vi.waitFor(() => expect(t.sent).toHaveLength(1));
    endAtWard(wardSid);

    expect(await payloadsAfterMessage()).toEqual({ phone: [expect.objectContaining(TEXT), SIGN_IN_AGAIN] });
    expect(t.keptFor).toEqual([undefined, 1_209_600]);
  });

  it("two messages at once make one last push", async () => {
    const { cookie, wardSid } = await t.signInWithWard(B);
    await device("phone", cookie);
    endAtWard(wardSid);

    await send(cookieA, chat, "one");
    expect(await payloadsAfterMessage()).toEqual({ phone: [SIGN_IN_AGAIN] });
  });

  it.each([500, 410])("a last push the push service answers %i for isn't tried again", async (statusCode) => {
    const { cookie, wardSid } = await t.signInWithWard(B);
    await device("phone", cookie);
    endAtWard(wardSid);
    t.respond = () => Promise.reject(Object.assign(new Error("no"), { statusCode }));

    expect(await payloadsAfterMessage()).toEqual({ phone: [SIGN_IN_AGAIN] });
    expect(endpoints(B.subject)).toEqual([]);
  });

  it("a device that signs in again before the next message gets the message", async () => {
    const { cookie, wardSid } = await t.signInWithWard(B);
    const phone = await device("phone", cookie);
    endAtWard(wardSid);
    expect(await meStatus(phone)).toBe(401);

    await device("phone", (await t.signInWithWard(B)).cookie);

    expect(await payloadsAfterMessage()).toEqual({ phone: [expect.objectContaining(TEXT)] });
    expect(endpoints(B.subject)).toEqual([endpointOf("phone")]);
  });

  it.each([
    { what: "signs out", ends: (cookie: string) => auth("/auth/logout", cookie) },
    { what: "has a new password", ends: () => changePassword(cookieB) },
    { what: "is disabled", ends: () => t.accounts.disableUser(B.subject) },
  ])("a person who $what after Ward ended the session gets nothing", async ({ ends }) => {
    const { cookie, wardSid } = await t.signInWithWard(B);
    const phone = await device("phone", cookie);
    endAtWard(wardSid);
    expect(await sessionStatus(phone)).toBe(401);

    await ends(phone);

    expect(await payloadsAfterMessage()).toEqual({});
    expect(endpoints(B.subject)).toEqual([]);
  });

  it("a sign-out while Ward is asked leaves no last push", async () => {
    const { cookie, wardSid } = await t.signInWithWard(B);
    const phone = await device("phone", cookie);
    const answer = holdWardsAnswer();

    await send(cookieA, chat, "are you there?");
    await vi.waitFor(() => expect(answer.asked).toHaveBeenCalledWith(wardSid, `ward-${B.subject}`));
    expect((await auth("/auth/logout", phone)).statusCode).toBe(204);
    answer.give({ active: false });
    await t.settle();

    expect(t.sent).toEqual([]);
  });

  it("a live Ward session gets its pushes, and Ward is asked", async () => {
    await device("phone", (await t.signInWithWard(B)).cookie);
    t.advanceWard(31_000);
    const asked = t.fakeWard.statusCalls;

    expect(await devicesReached()).toEqual(["phone"]);
    expect(t.fakeWard.statusCalls).toBe(asked + 1);
  });

  it.each([
    { what: "can't be reached", breaks: () => (t.fakeWard.down = true) },
    { what: "refuses this app's key", breaks: () => (t.fakeWard.refuseClient = true) },
  ])("a session is refused, not ended, while Ward $what: the push goes out", async ({ breaks }) => {
    const phone = await device("phone", (await t.signInWithWard(B)).cookie);
    t.advanceWard(31_000);
    breaks();

    expect(await meStatus(phone)).toBe(401);
    expect(await devicesReached()).toEqual(["phone"]);
    expect(endpoints(B.subject)).toEqual([endpointOf("phone")]);
  });

  it.each([
    { what: "a sign-out", url: "/auth/logout", status: 204 },
    { what: "Sign out of Ward too", url: "/auth/ward/logout", status: 200 },
  ])("$what stops that device alone, without a word from its browser", async ({ url, status }) => {
    const phone = await device("phone", (await t.signInWithWard(B)).cookie);
    await device("tablet", (await t.signInWithWard(B)).cookie);
    await device("laptop", cookieB);

    expect((await auth(url, phone)).statusCode).toBe(status);

    expect((await devicesReached()).sort()).toEqual(["laptop", "tablet"]);
    expect(endpoints(B.subject)).toEqual([endpointOf("tablet"), endpointOf("laptop")]);
  });

  it("unlinking Ward stops every device that signed in with Ward, and no other", async () => {
    const phone = await device("phone", (await t.signInWithWard(B)).cookie);
    await device("tablet", (await t.signInWithWard(B)).cookie);
    await device("laptop", cookieB);

    const unlinked = await auth("/auth/ward/unlink", phone, { currentPassword: TEST_PASSWORD });
    expect(unlinked.json()).toEqual({ signedOut: true });

    expect(await devicesReached()).toEqual(["laptop"]);
    expect(endpoints(B.subject)).toEqual([endpointOf("laptop")]);
  });

  it.each([
    { what: "a sign-out", ends: (cookie: string) => auth("/auth/logout", cookie) },
    { what: "Sign out of Ward too", ends: (cookie: string) => auth("/auth/ward/logout", cookie) },
    {
      what: "unlinking Ward",
      ends: (cookie: string) => auth("/auth/ward/unlink", cookie, { currentPassword: TEST_PASSWORD }),
    },
  ])("$what still counts when no message came before the session's own end", async ({ ends }) => {
    const phone = await device("phone", (await t.signInWithWard(B)).cookie);
    expect((await ends(phone)).statusCode).toBeLessThan(300);
    expect(endpoints(B.subject)).toEqual([]);

    daysLater(15);
    cookieA = await t.signIn(A);
    await device("laptop", await somebodySignsIn());

    expect(await devicesReached()).toEqual(["laptop"]);
    expect(endpoints(B.subject)).toEqual([endpointOf("laptop")]);
  });

  describe("when a session that began at Ward ran out here", () => {
    async function ranOut(): Promise<string> {
      const { cookie, wardSid } = await t.signInWithWard(B);
      await device("phone", cookie);
      daysLater(15);
      cookieA = await t.signIn(A);
      await somebodySignsIn();
      return wardSid;
    }

    it("the texts go on while Ward says it lives", async () => {
      await ranOut();
      t.advanceWard(31_000);

      expect(await payloadsAfterMessage()).toEqual({ phone: [expect.objectContaining(TEXT)] });
    });

    it("the texts go on while Ward can't be asked", async () => {
      await ranOut();
      t.advanceWard(31_000);
      t.fakeWard.down = true;

      expect(await payloadsAfterMessage()).toEqual({ phone: [expect.objectContaining(TEXT)] });
      expect(endpoints(B.subject)).toEqual([endpointOf("phone")]);
    });

    it.each([
      { what: "a sign-out", ends: (phone: string) => auth("/auth/logout", phone) },
      { what: "a new password", ends: (_phone: string, laptop: string) => changePassword(laptop) },
      { what: "somebody else's sign-in on it", ends: () => device("phone", cookieC) },
      {
        what: "the person's own new sign-in on it",
        ends: (_phone: string, laptop: string) => device("phone", laptop),
        stays: true,
      },
    ])("after $what while Ward is asked, the old session brings no text", async ({ ends, stays }) => {
      const { cookie: phone } = await t.signInWithWard(B);
      await device("phone", phone);
      daysLater(15);
      cookieA = await t.signIn(A);
      cookieC = await t.signIn(C);
      const laptop = await somebodySignsIn();
      t.advanceWard(31_000);
      const ended = new Promise((resolve) => {
        t.fakeWard.beforeStatusAnswer = async () => resolve(await ends(phone, laptop));
      });

      await send(cookieA, chat, "are you there?");
      await ended;
      await t.settle();

      expect(t.sent).toEqual([]);
      expect(endpoints(B.subject)).toEqual(stays ? [endpointOf("phone")] : []);
    });

    it("Ward's end brings the one last push", async () => {
      endAtWard(await ranOut());

      expect(await payloadsAfterMessage()).toEqual({ phone: [SIGN_IN_AGAIN] });
      expect(endpoints(B.subject)).toEqual([]);
    });
  });

  describe("when a question to Ward fails", () => {
    /** The clock that the pause goes by, moved by the test. The rest of the app keeps its own. */
    const pauses = (ms: number) => vi.advanceTimersByTimeAsync(ms);

    /** The device's session is asked about for a message, and the first question fails after `meanwhile`. */
    async function firstQuestionFails(meanwhile: (wardSid: string) => unknown): Promise<string> {
      const { cookie, wardSid } = await t.signInWithWard(B);
      await device("phone", cookie);
      t.advanceWard(31_000);
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      const failed = new Promise<void>((resolve) => {
        t.fakeWard.beforeStatusAnswer = async () => {
          t.fakeWard.beforeStatusAnswer = undefined;
          await meanwhile(wardSid);
          resolve();
          throw new TypeError("fetch failed");
        };
      });
      await send(cookieA, chat, "are you there?");
      await failed;
      // Until the pause has begun, or the push is out already. `vi.waitFor` would move the clock.
      for (let turn = 0; turn < 1_000 && vi.getTimerCount() + t.sent.length === 0; turn += 1) {
        await new Promise((resolve) => setImmediate(resolve));
      }
      return cookie;
    }

    const payloads = () => t.sent.map(({ payload }) => payload);

    it("a session that ended at that moment gets the one last push and no text", async () => {
      await firstQuestionFails((wardSid) => t.fakeWard.setSession(wardSid, false));
      await pauses(1_000);
      await t.settle();
      expect(payloads()).toEqual([SIGN_IN_AGAIN]);
      expect(endpoints(B.subject)).toEqual([]);
    });

    it.each([
      { word: "it goes on", active: true, gets: expect.objectContaining(TEXT) as object },
      { word: "it is over", active: false, gets: SIGN_IN_AGAIN },
    ])("an answer counts at once, and there is no second question: $word", async ({ active, gets }) => {
      const { cookie, wardSid } = await t.signInWithWard(B);
      await device("phone", cookie);
      t.fakeWard.setSession(wardSid, active);
      t.advanceWard(31_000);
      const asked = t.fakeWard.statusCalls;
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      await send(cookieA, chat, "are you there?");
      await t.settle();
      expect(payloads()).toEqual([gets]);
      expect(t.fakeWard.statusCalls).toBe(asked + 1);
    });

    it("a session that goes on gets its text after a second", async () => {
      await firstQuestionFails(() => undefined);
      const asked = t.fakeWard.statusCalls;
      await pauses(999);
      expect(vi.getTimerCount()).toBe(1);
      expect(payloads()).toEqual([]);
      await pauses(1);
      expect(vi.getTimerCount()).toBe(0);
      await t.settle();
      expect(payloads()).toEqual([expect.objectContaining(TEXT)]);
      expect(t.fakeWard.statusCalls).toBe(asked + 1);
    });

    it("the text goes out once, a second later, while Ward stays away", async () => {
      await firstQuestionFails(() => (t.fakeWard.down = true));
      await pauses(999);
      expect(vi.getTimerCount()).toBe(1);
      expect(payloads()).toEqual([]);
      await pauses(1);
      expect(vi.getTimerCount()).toBe(0);
      await t.settle();
      expect(payloads()).toEqual([expect.objectContaining(TEXT)]);
      expect(endpoints(B.subject)).toEqual([endpointOf("phone")]);
    });

    it("an end that a request of the device heard meanwhile counts, also when the second one fails", async () => {
      const phone = await firstQuestionFails(() => undefined);
      const [{ session } = {}] = t.store.listPushSubscriptions(B.subject);
      t.fakeWard.setSession(String(session?.wardSid), false);
      expect(await sessionStatus(phone)).toBe(401);
      // Past the time for which that answer is remembered.
      t.advanceWard(31_000);
      t.fakeWard.down = true;
      await pauses(1_000);
      await t.settle();
      expect(payloads()).toEqual([SIGN_IN_AGAIN]);
    });

    describe("and Satchel closes", () => {
      /** Ward keeps its next answers back until `release` or `fail`. `asked` is the moment a question reaches it. */
      function holdWard() {
        let release!: () => void;
        let fail!: (error: Error) => void;
        const released = new Promise<void>((resolve, reject) => {
          release = resolve;
          fail = reject;
        });
        const asked = new Promise<void>((resolve) => {
          t.fakeWard.beforeStatusAnswer = () => {
            resolve();
            return released;
          };
        });
        return { asked, release, fail };
      }

      /** A text for a device whose question to Ward hangs. No test here moves the clock once the close has begun. */
      async function textWaitsForWard() {
        const { cookie, wardSid } = await t.signInWithWard(B);
        await device("phone", cookie);
        t.advanceWard(31_000);
        const question = holdWard();
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        expect((await send(cookieA, chat, "are you there?")).statusCode).toBe(201);
        await question.asked;
        return { wardSid, ...question };
      }

      /** Over a real connection: the close doesn't wait for an injected request. */
      async function overHttp(cookie: string, path: string, payload?: object) {
        const { port } = t.app.server.address() as AddressInfo;
        const headers = { cookie, origin: t.origin, "content-type": "application/json", connection: "close" };
        const body = payload && { method: "POST", body: JSON.stringify(payload) };
        return (await fetch(`http://127.0.0.1:${port}${path}`, { headers, ...body })).status;
      }

      const reasonsLogged = () =>
        t.logs
          .filter((line) => line.includes("Ward could not be asked about a session"))
          .map((line) => (JSON.parse(line) as { reason: string }).reason);

      it("a first question that hangs is not waited for", async () => {
        await textWaitsForWard();
        await t.shutDown();
        expect(payloads()).toEqual([expect.objectContaining(TEXT)]);
        expect(vi.getTimerCount()).toBe(0);
        expect(reasonsLogged()).toEqual(["the server is closing"]);
        expect(endpoints(B.subject)).toEqual([endpointOf("phone")]);
      });

      it("the pause ends at once, and no second question follows", async () => {
        await firstQuestionFails(() => undefined);
        const asked = t.fakeWard.statusCalls;
        expect(vi.getTimerCount()).toBe(1);
        await t.shutDown();
        expect(payloads()).toEqual([expect.objectContaining(TEXT)]);
        expect(vi.getTimerCount()).toBe(0);
        expect(t.fakeWard.statusCalls).toBe(asked);
        expect(reasonsLogged()).toEqual(["the server is closing"]);
      });

      it("a second question that hangs is not waited for", async () => {
        await firstQuestionFails(() => undefined);
        const { asked } = holdWard();
        await pauses(1_000);
        await asked;
        expect(payloads()).toEqual([]);
        await t.shutDown();
        expect(payloads()).toEqual([expect.objectContaining(TEXT)]);
        expect(vi.getTimerCount()).toBe(0);
        expect(reasonsLogged()).toEqual(["the server is closing"]);
      });

      it("an end that a request of the device heard during the pause still counts", async () => {
        const phone = await firstQuestionFails(() => undefined);
        const [{ session } = {}] = t.store.listPushSubscriptions(B.subject);
        t.fakeWard.setSession(String(session?.wardSid), false);
        expect(await sessionStatus(phone)).toBe(401);
        await t.shutDown();
        expect(payloads()).toEqual([SIGN_IN_AGAIN]);
        expect(vi.getTimerCount()).toBe(0);
      });

      it.each([
        { word: "the session is over", late: "release" as const, written: ["throw"] },
        { word: "a failure", late: "fail" as const, written: [] },
      ])("an answer that comes after the database is closed raises nothing: $word", async ({ late, written }) => {
        const unhandled = vi.fn();
        process.on("unhandledRejection", unhandled);
        onTestFinished(() => void process.off("unhandledRejection", unhandled));
        const { wardSid, ...ward } = await textWaitsForWard();
        const heard = vi.spyOn(t.store, "markPushesEndedAtWard");
        await t.shutDown();
        t.db.close();

        t.fakeWard.setSession(wardSid, false);
        ward[late](new TypeError("fetch failed"));
        for (let turn = 0; turn < 100; turn += 1) await new Promise((resolve) => setImmediate(resolve));

        expect(heard.mock.results.map(({ type }) => type)).toEqual(written);
        expect(unhandled).not.toHaveBeenCalled();
        expect(payloads()).toEqual([expect.objectContaining(TEXT)]);
      });

      it("a request that waits for Ward keeps its wait, and the text goes out before it ends", async () => {
        await t.app.listen({ port: 0, host: "127.0.0.1" });
        const { cookie } = await t.signInWithWard(C);
        await textWaitsForWard();
        vi.useRealTimers();
        const { asked, release } = holdWard();
        const answered = vi.fn();
        const request = overHttp(cookie, "/api/me").finally(answered);
        await asked;

        const closed = t.shutDown();
        await vi.waitFor(() => expect(payloads()).toEqual([expect.objectContaining(TEXT)]));
        expect(answered).not.toHaveBeenCalled();
        release();

        expect(await request).toBe(200);
        await closed;
      });

      it("a message stored during the close brings its text without a question to Ward", async () => {
        await t.app.listen({ port: 0, host: "127.0.0.1" });
        const { cookie: sender } = await t.signInWithWard(A);
        const { cookie } = await t.signInWithWard(B);
        await device("phone", cookie);
        t.advanceWard(31_000);
        const { asked, release } = holdWard();
        const before = t.fakeWard.statusCalls;
        const message = { clientId: randomUUID(), text: "are you there?" };
        const request = overHttp(sender, `/api/conversations/${chat}/messages`, message);
        await asked;

        const closed = t.shutDown();
        await vi.waitFor(() => expect(t.app.server.listening).toBe(false));
        release();

        expect(await request).toBe(201);
        await closed;
        expect(payloads()).toEqual([expect.objectContaining(TEXT)]);
        // The sender's own, asked before the close.
        expect(t.fakeWard.statusCalls).toBe(before + 1);
        expect(reasonsLogged()).toEqual(["the server is closing"]);
      });
    });
  });

  it("an end at Ward still counts weeks later, when Ward can't be asked any more", async () => {
    const { cookie, wardSid } = await t.signInWithWard(B);
    const phone = await device("phone", cookie);
    endAtWard(wardSid);
    expect(await sessionStatus(phone)).toBe(401);

    daysLater(15);
    cookieA = await t.signIn(A);
    t.advanceWard(31_000);
    t.fakeWard.down = true;

    expect(await payloadsAfterMessage()).toEqual({ phone: [SIGN_IN_AGAIN] });
  });

  it("a session that ran out keeps its notifications", async () => {
    const phone = await device("phone", cookieB);

    daysLater(15);
    cookieA = await t.signIn(A);
    await somebodySignsIn();

    expect(await meStatus(phone)).toBe(401);
    expect(await devicesReached()).toEqual(["phone"]);
    expect(endpoints(B.subject)).toEqual([endpointOf("phone")]);
  });

  it("a session that was used past its first two weeks counts as ended when it is ended", async () => {
    const { cookie: phone } = await t.signInWithWard(B);
    await device("phone", phone);
    daysLater(10);
    expect((await t.app.inject({ method: "GET", url: "/auth/session", headers: { cookie: phone } })).statusCode).toBe(
      200,
    );

    daysLater(6);
    cookieA = await t.signIn(A);
    expect((await auth("/auth/ward/logout", phone)).statusCode).toBe(200);

    expect(await devicesReached()).toEqual([]);
    expect(endpoints(B.subject)).toEqual([]);
  });

  it("a new password also stops a device whose session ran out before", async () => {
    await device("phone", cookieB);
    daysLater(15);
    cookieA = await t.signIn(A);
    const laptop = await device("laptop", await somebodySignsIn());

    await changePassword(laptop);

    expect(await devicesReached()).toEqual(["laptop"]);
    expect(endpoints(B.subject)).toEqual([endpointOf("laptop")]);
  });

  it("a device that signs in again while Ward is asked about its old session stays subscribed", async () => {
    const { cookie, wardSid } = await t.signInWithWard(B);
    await device("phone", cookie);
    const answer = holdWardsAnswer();

    await send(cookieA, chat, "are you there?");
    await vi.waitFor(() => expect(answer.asked).toHaveBeenCalledWith(wardSid, `ward-${B.subject}`));
    await device("phone", await t.signIn(B));
    answer.give({ active: false });
    await t.settle();

    expect(t.sent).toEqual([]);
    expect(endpoints(B.subject)).toEqual([endpointOf("phone")]);
  });

  describe("with a subscription stored without its session", () => {
    const forgetSessions = () =>
      t.db.prepare("UPDATE push_subs SET session_id_hash = NULL, session_expires_at = NULL").run();

    it("sends to it, until the device saves it again in a session that then ends", async () => {
      await device("phone", cookieB);
      await device("tablet", await t.signIn(B));
      forgetSessions();
      await device("tablet", cookieB);
      await auth("/auth/logout", cookieB);

      expect(await devicesReached()).toEqual(["phone"]);
    });

    it("a new password deletes it, and keeps the one of the device that changed it", async () => {
      await device("phone", cookieB);
      forgetSessions();
      const laptop = await device("laptop", await t.signIn(B));
      await device("tablet", cookieC);

      await changePassword(laptop);

      expect(endpoints(B.subject)).toEqual([endpointOf("laptop")]);
      expect(endpoints(C.subject)).toEqual([endpointOf("tablet")]);
    });

    it("a disabled account's gets nothing, also when it was disabled from outside this server", async () => {
      await device("phone", cookieB);
      forgetSessions();
      t.db.prepare("UPDATE auth_users SET disabled_at = 1 WHERE id = ?").run(B.subject);

      expect(await devicesReached()).toEqual([]);
      expect(endpoints(B.subject)).toEqual([]);
    });
  });
});

describe("the schemas", () => {
  it("are the contract's", async () => {
    expect(await routeSchemas(pushRoutes, { store: {} as Store, push: pushOff })).toEqual({
      [`GET ${routes.pushKey.path}`]: { response: { 200: routes.pushKey.response } },
      [`POST ${routes.savePushSubscription.path}`]: {
        body: routes.savePushSubscription.body,
        response: { 200: routes.savePushSubscription.response, 201: routes.savePushSubscription.response },
      },
      [`DELETE ${routes.deletePushSubscription.path}`]: {
        body: routes.deletePushSubscription.body,
        response: { 200: routes.deletePushSubscription.response },
      },
    });
  });
});

describe("with push off", () => {
  let off: TestApp;

  beforeEach(async () => {
    off = await startTestApp();
  });

  afterEach(async () => {
    await off.close();
  });

  it("answers 404 for the key and for subscribing, but still lets a browser delete", async () => {
    const cookie = await off.signIn(A);
    expectError(await off.app.inject({ method: "GET", url: "/api/push/key", headers: { cookie } }), 404, "not_found");
    expectError(
      await off.app.inject({
        method: "POST",
        url: "/api/push/subscriptions",
        headers: { cookie },
        payload: subscription("x"),
      }),
      404,
      "not_found",
    );
    const res = await off.app.inject({
      method: "DELETE",
      url: "/api/push/subscriptions",
      headers: { cookie },
      payload: { endpoint: endpointOf("x") },
    });
    expect(res.statusCode).toBe(200);
  });

  it("answers a malformed subscription with 400: the route's schema runs before the push-off check", async () => {
    const cookie = await off.signIn(A);
    for (const payload of [{ endpoint: "not a push service" }, { ...subscription("x"), keys: {} }]) {
      expectError(
        await off.app.inject({ method: "POST", url: "/api/push/subscriptions", headers: { cookie }, payload }),
        400,
        "invalid_request",
      );
    }
  });

  it("stores and answers a message as usual", async () => {
    const cookie = await off.signIn(A);
    const me = await off.app.inject({ method: "GET", url: "/api/me", headers: { cookie } });
    const inbox = routes.me.response.parse(me.json()).inboxId ?? "";
    const res = await off.app.inject({
      method: "POST",
      url: `/api/conversations/${inbox}/messages`,
      headers: { cookie },
      payload: { clientId: randomUUID(), text: "idea" },
    });
    expect(res.statusCode).toBe(201);
  });
});
