import { randomUUID } from "node:crypto";
import {
  createClaudeTokenResponseSchema,
  createConversationResponseSchema,
  errorResponseSchema,
  meResponseSchema,
} from "@satchel/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createWardIdentities } from "../../../vendor/ward/ward-auth.js";
import { SESSION_COOKIE } from "../../app.js";
import { FAKE_ISSUER } from "../../testing/fakeWard.js";
import { TEST_API_PREFIX, TEST_PASSWORD, TEST_WEB_BASE, startTestApp, type TestApp } from "../../testing/testApp.js";
import { OWNER_ROLE, signedIn, type SignedInAccount } from "./guard.js";

const A = { subject: "subject-a", username: "ana" };
const B = { subject: "subject-b", username: "bogdan", role: "member" };

let t: TestApp;

beforeEach(async () => {
  t = await startTestApp();
});

afterEach(async () => {
  await t.close();
});

function me(cookie?: string) {
  return t.app.inject({ method: "GET", url: "/api/me", headers: cookie ? { cookie } : {} });
}

function post(url: string, options: { cookie?: string; payload?: object; origin?: string } = {}) {
  return t.app.inject({
    method: "POST",
    url,
    headers: { origin: options.origin ?? t.origin, ...(options.cookie ? { cookie: options.cookie } : {}) },
    ...(options.payload ? { payload: options.payload } : {}),
  });
}

function displayName(subject: string): string | undefined {
  return t.db
    .prepare<[string], { display_name: string }>("SELECT display_name FROM accounts WHERE subject = ?")
    .get(subject)?.display_name;
}

function inboxCount(): number {
  return t.db.prepare<[], { n: number }>("SELECT COUNT(*) AS n FROM conversations WHERE kind = 'inbox'").get()?.n ?? -1;
}

function cookieFrom(res: { headers: Record<string, unknown> }): string {
  const raw = res.headers["set-cookie"];
  const header = (Array.isArray(raw) ? raw : [String(raw)]).find((line) => line.startsWith(`${SESSION_COOKIE}=`));
  if (header === undefined) throw new Error("no session cookie was set");
  const [pair = ""] = header.split(";");
  return pair;
}

describe("local login", () => {
  it("signs a seeded user in with the password, and the cookie opens /api/me", async () => {
    await t.accounts.createUser({ username: "ana", password: TEST_PASSWORD, role: OWNER_ROLE, id: A.subject });

    const login = await post("/auth/login", { payload: { username: "ana", password: TEST_PASSWORD } });
    expect(login.statusCode).toBe(200);
    expect(login.json()).toMatchObject({ user: { id: A.subject, username: "ana", role: "admin" } });

    const cookie = cookieFrom(login);
    const setCookie = String(login.headers["set-cookie"]);
    expect(setCookie).toContain(`Path=${TEST_API_PREFIX}`);
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Lax");

    const res = await me(cookie);
    expect(res.statusCode).toBe(200);
    expect(meResponseSchema.parse(res.json()).subject).toBe(A.subject);
  });

  it("works with Ward not configured at all", async () => {
    await t.close();
    t = await startTestApp({ ward: false });
    await t.accounts.createUser({ username: "ana", password: TEST_PASSWORD, role: "member", id: A.subject });

    const login = await post("/auth/login", { payload: { username: "ana", password: TEST_PASSWORD } });
    expect(login.statusCode).toBe(200);
    expect((await me(cookieFrom(login))).statusCode).toBe(200);
    expect((await t.app.inject({ method: "GET", url: "/auth/session" })).json()).toMatchObject({
      user: null,
      ward: { enabled: false },
    });
  });

  it("refuses a wrong password and an unknown user with the same answer, and signs out", async () => {
    await t.accounts.createUser({ username: "ana", password: TEST_PASSWORD, role: "member", id: A.subject });
    const wrong = await post("/auth/login", { payload: { username: "ana", password: "not the password" } });
    const unknown = await post("/auth/login", { payload: { username: "nobody", password: TEST_PASSWORD } });
    expect(wrong.statusCode).toBe(401);
    expect(wrong.json()).toEqual({ error: "invalid_credentials" });
    expect(unknown.json()).toEqual(wrong.json());

    const cookie = cookieFrom(await post("/auth/login", { payload: { username: "ana", password: TEST_PASSWORD } }));
    expect((await post("/auth/logout", { cookie })).statusCode).toBe(204);
    expect((await me(cookie)).statusCode).toBe(401);
  });

  it("answers GET /auth/session for the login page: signed out, with whether Ward is on", async () => {
    const res = await t.app.inject({ method: "GET", url: "/auth/session" });
    expect(res.json()).toMatchObject({ user: null, ward: { enabled: true } });
  });

  it("has no register route", async () => {
    const res = await post("/auth/register", { payload: { username: "mallory", password: TEST_PASSWORD } });
    expect(res.statusCode).toBe(401);
    expect(await t.accounts.findUserByUsername("mallory")).toBeUndefined();
  });
});

describe("the guard over HTTP", () => {
  it("every /api route but the health check is 401 without a session; the health check and /claude are open to the plugin", async () => {
    for (const [method, url] of [
      ["GET", "/api/me"],
      ["GET", "/api/conversations"],
      ["GET", "/api/people"],
      ["POST", "/api/conversations"],
      ["GET", "/api/claude-tokens"],
      ["GET", "/api/push/key"],
      ["GET", "/api/live"],
    ] as const) {
      const res = await t.app.inject({ method, url });
      expect(res.statusCode, `${method} ${url}`).toBe(401);
      expect(res.json()).toMatchObject({ error: "unauthorized" });
    }
    expect((await t.app.inject({ method: "GET", url: "/api/health" })).statusCode).toBe(200);
    const claude = await t.app.inject({ method: "GET", url: "/claude/unread" });
    expect(claude.statusCode).toBe(401);
    expect(errorResponseSchema.parse(claude.json()).error.code).toBe("unauthorized");
  });

  it("a cookie that names no session is 401", async () => {
    expect((await me(`${SESSION_COOKIE}=not-a-session`)).statusCode).toBe(401);
  });

  it("answers /api/me with the subject, display name and inbox, and creates both", async () => {
    const res = await me(await t.signIn(A));

    expect(res.statusCode).toBe(200);
    const body = meResponseSchema.parse(res.json());
    expect(body.subject).toBe(A.subject);
    expect(body.displayName).toBe(A.username);

    expect(displayName(A.subject)).toBe(A.username);
    const conversations = t.store.listConversations(A.subject);
    expect(conversations).toHaveLength(1);
    expect(conversations[0]).toMatchObject({ id: body.inboxId, kind: "inbox" });
  });

  it("keeps one inbox across sessions", async () => {
    const first = meResponseSchema.parse((await me(await t.signIn(A))).json());
    const second = meResponseSchema.parse((await me(await t.signIn(A))).json());
    expect(second.inboxId).toBe(first.inboxId);
    expect(t.store.listConversations(A.subject)).toHaveLength(1);
  });

  it("a write a browser sent from another origin is 403 forbidden before any handler", async () => {
    const cookie = await t.signIn(A);
    for (const headers of [{ origin: "https://evil.example" }, { origin: "null" }, { "sec-fetch-site": "same-site" }]) {
      const res = await t.app.inject({ method: "POST", url: "/api/claude-tokens", headers: { cookie, ...headers } });
      expect(res.statusCode).toBe(403);
      expect(errorResponseSchema.parse(res.json()).error.code).toBe("forbidden");
    }
    const own = await t.app.inject({
      method: "POST",
      url: "/api/claude-tokens",
      headers: { cookie, origin: t.origin },
    });
    expect(own.statusCode).toBe(201);
    const none = await t.app.inject({ method: "POST", url: "/api/claude-tokens", headers: { cookie } });
    expect(none.statusCode).toBe(201);
  });

  it("the CLI's agent token is untouched: it reads the inbox with no session", async () => {
    const cookie = await t.signIn(A);
    const made = await t.app.inject({ method: "POST", url: "/api/claude-tokens", headers: { cookie } });
    const { token } = createClaudeTokenResponseSchema.parse(made.json());
    const res = await t.app.inject({
      method: "GET",
      url: "/claude/unread",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
  });
});

describe("a request that names the account of its page", () => {
  const send = (cookie: string, chat: string, clientId: string, named?: string) =>
    t.app.inject({
      method: "POST",
      url: `/api/conversations/${chat}/messages`,
      headers: { origin: t.origin, cookie, ...(named === undefined ? {} : { "x-satchel-account": named }) },
      payload: { clientId, text: "see you at six" },
    });

  /** The chat the two are in, and the cookie of each. */
  async function inOneChat() {
    const [ana, bogdan] = [await t.signIn(A), await t.signIn(B)];
    await me(bogdan);
    const made = await post("/api/conversations", { cookie: ana, payload: { kind: "direct", with: B.subject } });
    const chat = createConversationResponseSchema.parse(made.json()).conversation.id;
    return { ana, bogdan, chat };
  }

  const senders = () => t.db.prepare<[], string>("SELECT sender FROM messages").pluck().all();

  it("is refused with another account's session, and its text is stored once it comes with its own", async () => {
    const { ana, bogdan, chat } = await inOneChat();
    const clientId = randomUUID();

    const refused = await send(bogdan, chat, clientId, A.subject);
    expect(refused.statusCode).toBe(409);
    expect(errorResponseSchema.parse(refused.json()).error.code).toBe("other_account");
    expect(senders()).toEqual([]);

    expect((await send(ana, chat, clientId, A.subject)).statusCode).toBe(201);
    expect(senders()).toEqual([A.subject]);
  });

  it("goes by the session alone when it names nobody", async () => {
    const { bogdan, chat } = await inOneChat();
    expect((await send(bogdan, chat, randomUUID())).statusCode).toBe(201);
    expect(senders()).toEqual([B.subject]);
  });

  it.each(["GET", "POST"] as const)("is refused before anything is written: %s", async (method) => {
    const cookie = await t.signIn(A);
    const headers = { origin: t.origin, cookie, "x-satchel-account": B.subject };
    const url = method === "GET" ? "/api/conversations" : "/api/claude-tokens";

    expect((await t.app.inject({ method, url, headers })).statusCode).toBe(409);

    expect(displayName(A.subject)).toBeUndefined();
    expect(inboxCount()).toBe(0);
  });

  it("can still ask who is signed in", async () => {
    const headers = { cookie: await t.signIn(B), "x-satchel-account": A.subject };
    const res = await t.app.inject({ method: "GET", url: "/auth/session", headers });
    expect(res.json()).toMatchObject({ user: { id: B.subject } });
  });
});

describe("a request that changes the account and names the account of its page", () => {
  const NEW_PASSWORD = "a different passphrase";
  const changes = [
    { path: "username", payload: { username: "bogdana" }, ok: 200 },
    { path: "password", payload: { currentPassword: TEST_PASSWORD, newPassword: NEW_PASSWORD }, ok: 204 },
    { path: "logout", payload: {}, ok: 204 },
    { path: "ward/link", payload: { currentPassword: TEST_PASSWORD }, ok: 200, linked: false },
    { path: "ward/unlink", payload: { currentPassword: TEST_PASSWORD }, ok: 200 },
    { path: "ward/set-password", payload: { currentPassword: TEST_PASSWORD, newPassword: NEW_PASSWORD }, ok: 204 },
    { path: "ward/reauthenticate", payload: {}, ok: 200 },
    { path: "ward/logout", payload: {}, ok: 200 },
  ];

  function change(path: string, options: { cookie: string; payload: object; named?: string; origin?: string }) {
    const { cookie, payload, named, origin = t.origin } = options;
    const headers = { origin, cookie, ...(named === undefined ? {} : { "x-satchel-account": named }) };
    return t.app.inject({ method: "POST", url: `/auth/${path}`, headers, payload });
  }

  /** Both are signed in, Bogdan with the cookie that comes back. */
  async function bogdansCookie(linked = true): Promise<string> {
    await t.signIn(A);
    return linked ? (await t.signInWithWard(B)).cookie : t.signIn(B);
  }

  const stored = () =>
    ["auth_users", "auth_sessions", "auth_ward_links", "accounts"].map((table) =>
      t.db.prepare(`SELECT * FROM ${table}`).all(),
    );

  it.each(changes)("/auth/$path is refused with another account's session, which stays as it is", async (route) => {
    const cookie = await bogdansCookie(route.linked);
    await me(cookie);
    const before = stored();

    const refused = await change(route.path, { cookie, payload: route.payload, named: A.subject });

    expect(refused.statusCode).toBe(409);
    expect(errorResponseSchema.parse(refused.json()).error.code).toBe("other_account");
    expect(refused.headers["set-cookie"]).toBeUndefined();
    expect(stored()).toEqual(before);
    expect((await me(cookie)).json()).toMatchObject({ subject: B.subject, displayName: B.username });
  });

  it.each(changes)(
    "/auth/$path does its work for its own account, and for a request that names none",
    async (route) => {
      for (const named of [B.subject, undefined]) {
        const cookie = await bogdansCookie(route.linked);
        const before = stored();
        expect((await change(route.path, { cookie, payload: route.payload, named })).statusCode).toBe(route.ok);
        if (route.path !== "ward/link" && route.path !== "ward/reauthenticate") expect(stored()).not.toEqual(before);
        await t.close();
        t = await startTestApp();
      }
    },
  );

  it.each(["password", "ward/link", "ward/unlink", "ward/set-password"])(
    "/auth/%s counts no wrong password against the account that is signed in",
    async (path) => {
      const cookie = await bogdansCookie(path !== "ward/link");
      const wrong = { currentPassword: "not the password", newPassword: NEW_PASSWORD };
      for (let tries = 0; tries < 10; tries += 1) {
        const refused = await change(path, { cookie, payload: wrong, named: A.subject });
        expect(errorResponseSchema.parse(refused.json()).error.code).toBe("other_account");
      }
      const right = { currentPassword: TEST_PASSWORD, newPassword: NEW_PASSWORD };
      expect((await change("password", { cookie, payload: right, named: B.subject })).statusCode).toBe(204);
    },
  );

  it("a sign-out ends its own session while Ward doesn't answer, and leaves another account's", async () => {
    const cookie = await bogdansCookie();
    expect((await me(cookie)).statusCode).toBe(200);
    t.fakeWard.down = true;
    t.advanceWard(31_000);
    const asked = t.fakeWard.requests.length;

    expect((await change("logout", { cookie, payload: {}, named: A.subject })).statusCode).toBe(409);
    expect((await change("logout", { cookie, payload: {}, named: B.subject })).statusCode).toBe(204);

    expect(t.fakeWard.requests).toHaveLength(asked);
    t.fakeWard.down = false;
    expect((await me(cookie)).statusCode).toBe(401);
  });

  it("a sign-out with the cookie of a session that is over is still a 204", async () => {
    const cookie = await t.signIn(B);
    for (let times = 0; times < 2; times += 1) {
      expect((await change("logout", { cookie, payload: {}, named: B.subject })).statusCode).toBe(204);
    }
    expect((await change("logout", { cookie, payload: {}, named: A.subject })).statusCode).toBe(204);
  });

  it.each(["logout", "username"])("/auth/%s from another origin gets the route's own refusal", async (path) => {
    const cookie = await bogdansCookie();
    const payload = { username: "bogdana" };
    const refused = await change(path, { cookie, payload, named: A.subject, origin: "https://evil.example" });
    expect(refused.statusCode).toBe(403);
    expect(errorResponseSchema.safeParse(refused.json()).success).toBe(false);
  });

  it("a sign-in replaces the session, whomever it names", async () => {
    const cookie = await bogdansCookie();
    const payload = { username: A.username, password: TEST_PASSWORD };
    const signedInAgain = await change("login", { cookie, payload, named: A.subject });
    expect(signedInAgain.json()).toMatchObject({ user: { id: A.subject } });
  });
});

describe("roles and the owner-only inbox", () => {
  function probe() {
    t.app.get("/api/test-account", (request) => signedIn(request));
  }

  async function account(cookie: string): Promise<SignedInAccount> {
    const res = await t.app.inject({ method: "GET", url: "/api/test-account", headers: { cookie } });
    expect(res.statusCode).toBe(200);
    return res.json<SignedInAccount>();
  }

  it("puts the user's role on the request", async () => {
    probe();
    const owner = await account(await t.signIn(A));
    const friend = await account(await t.signIn(B));

    expect(owner).toMatchObject({ subject: A.subject, username: A.username, roles: ["admin"] });
    expect(owner.inboxId).toEqual(expect.any(String));
    expect(friend).toEqual({ subject: B.subject, username: B.username, roles: ["member"], inboxId: null });
  });

  it("a friend gets no inbox: /api/me answers inboxId null and nothing is made", async () => {
    const res = await me(await t.signIn(B));

    expect(meResponseSchema.parse(res.json())).toEqual({ subject: B.subject, displayName: B.username, inboxId: null });
    expect(displayName(B.subject)).toBe(B.username);
    expect(t.store.listConversations(B.subject)).toEqual([]);
    expect(inboxCount()).toBe(0);
  });

  it("the role is the app's row: changing it changes what the next request sees", async () => {
    probe();
    const cookie = await t.signIn(A);
    expect((await account(cookie)).roles).toEqual(["admin"]);
    await t.accounts.setRole(A.subject, "member");
    expect((await account(cookie)).roles).toEqual(["member"]);
  });

  it("a rename while the request waits for Ward: the request and the account carry the new name", async () => {
    probe();
    const { cookie } = await t.signInWithWard(A);
    t.fakeWard.beforeStatusAnswer = async () => {
      await t.accounts.renameUser(A.subject, "anamaria");
    };

    expect((await account(cookie)).username).toBe("anamaria");
    expect(displayName(A.subject)).toBe("anamaria");
  });

  it("a role taken away while the request waits for Ward: it has no inbox, and the Claude token is revoked", async () => {
    probe();
    const { cookie } = await t.signInWithWard(A);
    expect((await account(cookie)).inboxId).toEqual(expect.any(String));
    const { token } = t.store.createClaudeToken(A.subject);
    expect(t.store.resolveClaudeToken(token)).not.toBeNull();
    t.advanceWard(31_000);
    t.fakeWard.beforeStatusAnswer = () => t.accounts.setRole(A.subject, "member");

    const waited = await account(cookie);

    expect(waited).toEqual({ subject: A.subject, username: A.username, roles: ["member"], inboxId: null });
    expect(t.store.resolveClaudeToken(token)).toBeNull();
  });

  it("an account that is not an admin has its Claude tokens revoked, and the owner's survive", async () => {
    const owner = await t.signIn(A);
    await me(owner);
    const token = t.store.createClaudeToken(A.subject);
    await me(owner);
    expect(t.store.resolveClaudeToken(token.token)).not.toBeNull();

    await t.accounts.setRole(A.subject, "member");
    await me(owner);
    expect(t.store.resolveClaudeToken(token.token)).toBeNull();
  });

  it("only the owner may manage Claude tokens", async () => {
    const friend = await t.signIn(B);
    const res = await t.app.inject({ method: "GET", url: "/api/claude-tokens", headers: { cookie: friend } });
    expect(res.statusCode).toBe(403);
  });
});

describe("a user who is switched off or gone once the session was read", () => {
  /** The next request finds its session as it is now, and `change` has run by the time the guard is reached. */
  function afterTheSessionIsRead(change: () => Promise<unknown>): void {
    const { resolveSession } = t.accounts;
    vi.spyOn(t.accounts, "resolveSession").mockImplementationOnce(async (token) => {
      const session = await resolveSession(token);
      await change();
      return session;
    });
  }

  it.each([
    { what: "switched off", change: () => t.accounts.disableUser(A.subject) },
    {
      what: "gone",
      change: () => Promise.resolve(t.db.exec("DELETE FROM auth_sessions; DELETE FROM auth_users;")),
    },
  ])("$what: a password session is refused as an ended one is, and no account or inbox is made", async ({ change }) => {
    const cookie = await t.signIn(A);
    afterTheSessionIsRead(change);

    const refused = await me(cookie);

    expect(refused.statusCode).toBe(401);
    expect(refused.json()).toEqual({ error: "unauthorized" });
    expect(displayName(A.subject)).toBeUndefined();
    expect(inboxCount()).toBe(0);
    expect((await me(cookie)).json()).toEqual(refused.json());
  });
});

describe("a session that began with Ward", () => {
  it("is asked about at Ward at most every 30 seconds, and signs the user in", async () => {
    const { cookie } = await t.signInWithWard(A);
    expect((await me(cookie)).statusCode).toBe(200);
    expect((await me(cookie)).statusCode).toBe(200);
    expect(t.fakeWard.statusCalls).toBe(1);

    t.advanceWard(31_000);
    expect((await me(cookie)).statusCode).toBe(200);
    expect(t.fakeWard.statusCalls).toBe(2);
  });

  it("ends within 30 seconds of a Ward revoke, with the reason the login page shows", async () => {
    const { cookie, wardSid } = await t.signInWithWard(A);
    expect((await me(cookie)).statusCode).toBe(200);

    t.fakeWard.setSession(wardSid, false);
    expect((await me(cookie)).statusCode).toBe(200);

    t.advanceWard(31_000);
    const ended = await me(cookie);
    expect(ended.statusCode).toBe(401);
    expect(ended.json()).toMatchObject({ error: "unauthorized", reason: "ward_session_ended" });
    t.fakeWard.setSession(wardSid, true);
    t.advanceWard(31_000);
    expect((await me(cookie)).statusCode).toBe(401);
  });

  it("is refused with ward_unavailable while Ward is down, and a local session keeps working", async () => {
    const ward = await t.signInWithWard(A);
    const local = await t.signIn(B);
    expect((await me(ward.cookie)).statusCode).toBe(200);

    t.fakeWard.down = true;
    t.advanceWard(31_000);

    const refused = await me(ward.cookie);
    expect(refused.statusCode).toBe(401);
    expect(refused.json()).toMatchObject({ reason: "ward_unavailable" });
    expect((await me(local)).statusCode).toBe(200);

    t.fakeWard.down = false;
    expect((await me(ward.cookie)).statusCode).toBe(200);
  });

  it("is refused with ward_unavailable when this app has no Ward configured", async () => {
    await t.close();
    t = await startTestApp({ ward: false });
    const user = await t.accounts.createUser({
      username: "ana",
      password: TEST_PASSWORD,
      role: "admin",
      id: A.subject,
    });
    const { token } = await t.accounts.startSession(user.id, { origin: "ward", wardSid: "family_x" });

    const res = await me(`${SESSION_COOKIE}=${token}`);
    expect(res.statusCode).toBe(401);
    expect(res.json()).toMatchObject({ reason: "ward_unavailable" });
  });
});

describe("the Ward routes are wired", () => {
  it("POST /auth/ward/start answers a URL on Ward's authorization endpoint, under the redirect URI the app registered", async () => {
    const res = await post("/auth/ward/start", { payload: {} });
    expect(res.statusCode).toBe(200);
    const { url } = res.json<{ url: string }>();
    expect(url.startsWith(`${FAKE_ISSUER}/auth?`)).toBe(true);
    const params = new URL(url).searchParams;
    expect(params.get("client_id")).toBe("satchel");
    expect(params.get("redirect_uri")).toBe(`${t.origin}${TEST_API_PREFIX}/auth/ward/callback`);
    expect(params.get("code_challenge_method")).toBe("S256");
    const flow = String(res.headers["set-cookie"]);
    expect(flow).toContain(`${SESSION_COOKIE}_ward=`);
    expect(flow).toContain(`Path=${TEST_API_PREFIX}/auth/ward/callback`);
  });

  it("the callback without a flow sends the browser to the login page with ward_error", async () => {
    const res = await t.app.inject({ method: "GET", url: "/auth/ward/callback?code=x&state=y" });
    expect(res.statusCode).toBe(303);
    expect(res.headers.location).toBe(`${t.origin}${TEST_WEB_BASE}?ward_error=invalid_callback`);
  });

  it("Ward off: no Ward routes", async () => {
    await t.close();
    t = await startTestApp({ ward: false });
    expect((await post("/auth/ward/start", { payload: {} })).statusCode).toBe(401);
    expect((await t.app.inject({ method: "GET", url: "/auth/ward/callback" })).statusCode).toBe(401);
  });

  it("settings can link and unlink Ward; unlinking is refused without a local password", async () => {
    const identities = createWardIdentities({ accounts: t.accounts });
    await identities.createLinkedUser({ subject: "ward-subject-1", username: "wanda", role: "member" });
    const user = await t.accounts.findUserByUsername("wanda");
    if (user === undefined) throw new Error("the Ward-created user is missing");
    const startSession = async () => `${SESSION_COOKIE}=${(await t.accounts.startSession(user.id)).token}`;
    let cookie = await startSession();

    const session = await t.app.inject({ method: "GET", url: "/auth/session", headers: { cookie } });
    expect(session.json()).toMatchObject({ user: { hasPassword: false }, ward: { enabled: true, linked: true } });

    const refused = await post("/auth/ward/unlink", { cookie, payload: { currentPassword: "anything" } });
    expect(refused.statusCode).toBe(409);
    expect(refused.json()).toMatchObject({ error: "no_local_password" });

    await t.accounts.setPassword(user.id, TEST_PASSWORD);
    cookie = await startSession();
    expect((await post("/auth/ward/unlink", { cookie })).statusCode).toBe(400);
    const wrong = await post("/auth/ward/unlink", { cookie, payload: { currentPassword: "not the password" } });
    expect(wrong.statusCode).toBe(401);
    expect(wrong.json()).toMatchObject({ error: "invalid_credentials" });
    expect(await identities.findUserBySubject("ward-subject-1")).toBeDefined();
    const unlinked = await post("/auth/ward/unlink", { cookie, payload: { currentPassword: TEST_PASSWORD } });
    expect(unlinked.statusCode).toBe(200);
    expect(await identities.findUserBySubject("ward-subject-1")).toBeUndefined();

    expect((await post("/auth/ward/link", { cookie })).statusCode).toBe(400);
    const refusedLink = await post("/auth/ward/link", { cookie, payload: { currentPassword: "not the password" } });
    expect(refusedLink.statusCode).toBe(401);
    expect(refusedLink.json()).toMatchObject({ error: "invalid_credentials" });
    const start = await post("/auth/ward/link", { cookie, payload: { currentPassword: TEST_PASSWORD } });
    expect(start.statusCode).toBe(200);
    expect(start.json<{ url: string }>().url.startsWith(`${FAKE_ISSUER}/auth?`)).toBe(true);
  });

  it("a local user sets and changes a password from settings", async () => {
    const cookie = await t.signIn(A);
    const changed = await post("/auth/password", {
      cookie,
      payload: { currentPassword: TEST_PASSWORD, newPassword: "a different passphrase" },
    });
    expect(changed.statusCode).toBe(204);
    const login = await post("/auth/login", { payload: { username: A.username, password: "a different passphrase" } });
    expect(login.statusCode).toBe(200);
  });

  it("a user renames themselves; the account keeps its messages and signs in under the new name", async () => {
    const cookie = await t.signIn(A);
    expect((await me(cookie)).statusCode).toBe(200);
    const renamed = await post("/auth/username", { cookie, payload: { username: "anamaria" } });
    expect(renamed.statusCode).toBe(200);
    const after = await me(cookie);
    expect(after.json()).toMatchObject({ subject: A.subject, displayName: "anamaria" });
    expect(displayName(A.subject)).toBe("anamaria");
    const login = await post("/auth/login", { payload: { username: "anamaria", password: TEST_PASSWORD } });
    expect(login.statusCode).toBe(200);
    const old = await post("/auth/login", { payload: { username: A.username, password: TEST_PASSWORD } });
    expect(old.statusCode).toBe(401);
  });

  it("a taken name and a look-alike are refused as username_taken", async () => {
    await t.signIn(B);
    const cookie = await t.signIn(A);
    const taken = await post("/auth/username", { cookie, payload: { username: "Bogdan" } });
    expect(taken.statusCode).toBe(409);
    expect(taken.json()).toMatchObject({ error: "username_taken" });
    await t.signIn({ subject: "subject-c", username: "alice", role: "member" });
    const lookAlike = await post("/auth/username", { cookie, payload: { username: "AIice" } });
    expect(lookAlike.statusCode).toBe(409);
    expect(lookAlike.json()).toMatchObject({ error: "username_taken" });
    expect((await t.accounts.findUserByUsername("ana"))?.id).toBe(A.subject);
  });
});
