import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { request as httpRequest } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setImmediate as nextTurn } from "node:timers/promises";
import { routes } from "@satchel/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UserDisabledError } from "../../../vendor/ward/ward-auth.js";
import { databasePath, openDb } from "../../db/open.js";
import { TEST_PASSWORD, startTestApp, type TestApp } from "../../testing/testApp.js";
import { removeAccount } from "./remove.js";

const OWNER = { subject: "subject-erin", username: "erin", role: "admin" };
const FRIEND = { subject: "subject-ana", username: "ana", role: "member" };
const OTHER = { subject: "subject-dan", username: "dan", role: "member" };
const FRIEND_AT_WARD = "ward-subject-ana";
const REMOVED = { removed: true, line: "Removed ana. Their messages stay in the chats." };

const FRIEND_IS_LEAVING = "BEFORE UPDATE OF active ON accounts WHEN NEW.active = 0 AND OLD.subject = 'subject-ana'";

let t: TestApp;
let owner: string;
let phone: string;
let laptop: string;
let chat: string;
let notified: string[];

function get(url: string, cookie: string) {
  return t.app.inject({ method: "GET", url, headers: { cookie } });
}

function post(url: string, cookie: string, payload: object) {
  return t.app.inject({ method: "POST", url, headers: { cookie, origin: t.origin }, payload });
}

async function write(cookie: string, text: string): Promise<void> {
  const res = await post(`/api/conversations/${chat}/messages`, cookie, { clientId: randomUUID(), text });
  expect(res.statusCode).toBe(201);
}

function logIn(username: string) {
  return post("/auth/login", "", { username, password: TEST_PASSWORD });
}

async function people(): Promise<string[]> {
  return routes.listPeople.response.parse((await get("/api/people", owner)).json()).people.map((p) => p.displayName);
}

/** The whole database, row by row. */
function everyRow(): Record<string, unknown[]> {
  const tables = t.db.prepare<[], { name: string }>("SELECT name FROM sqlite_master WHERE type = 'table'").all();
  return Object.fromEntries(tables.map(({ name }) => [name, t.db.prepare(`SELECT * FROM "${name}"`).all()]));
}

const userCount = () => everyRow()["auth_users"]?.length;

const subscriptionOf = (device: string) => ({
  endpoint: `https://fcm.googleapis.com/fcm/send/${device}`,
  expirationTime: null,
  keys: { p256dh: `B${"B".repeat(86)}`, auth: "C".repeat(22) },
});

beforeEach(async () => {
  notified = [];
  t = await startTestApp({
    push: {
      vapid: { publicKey: `B${"A".repeat(86)}`, privateKey: "unused", subject: "mailto:johndoe@example.com" },
      send: (target) => {
        notified.push(target.endpoint);
        return Promise.resolve();
      },
    },
  });
  owner = await t.signIn(OWNER);
  await get("/api/me", await t.signIn(OTHER));
  phone = await t.signIn(FRIEND);
  ({ cookie: laptop } = await t.signInWithWard({ ...FRIEND, wardSubject: FRIEND_AT_WARD }));

  await get("/api/me", owner);
  const direct = await post("/api/conversations", phone, { kind: "direct", with: OWNER.subject });
  chat = routes.createConversation.response.parse(direct.json()).conversation.id;
  await write(phone, "See you on Saturday");
  await write(owner, "Bring the map");

  const subscribed = await post("/api/push/subscriptions", phone, subscriptionOf("phone"));
  expect(subscribed.statusCode).toBe(201);
});

afterEach(async () => {
  await t.close();
});

describe("removing a friend", () => {
  it("signs them out on every device and refuses their password and their Ward account", async () => {
    const usersBefore = userCount();
    expect((await get("/api/me", phone)).statusCode).toBe(200);
    expect((await get("/api/me", laptop)).statusCode).toBe(200);

    expect(await removeAccount(t.db, "ana")).toEqual(REMOVED);

    expect((await get("/api/me", phone)).statusCode).toBe(401);
    expect((await get("/api/me", laptop)).statusCode).toBe(401);
    const login = await logIn("ana");
    expect(login.statusCode).toBe(401);
    expect(login.json()).toEqual({ error: "invalid_credentials" });
    const atWard = {
      subject: FRIEND_AT_WARD,
      username: "ana",
      role: "member",
      wardSid: "family_new",
      idToken: "unused",
    };
    await expect(t.identities.userForSignIn(atWard)).rejects.toThrow(UserDisabledError);
    expect(userCount()).toBe(usersBefore);
  });

  it("takes them out of the list of people and forgets their notifications", async () => {
    expect(await people()).toEqual(["ana", "dan"]);
    expect(t.store.listPushSubscriptions(FRIEND.subject)).toHaveLength(1);

    expect(await removeAccount(t.db, "ana")).toEqual(REMOVED);

    expect(await people()).toEqual(["dan"]);
    expect(t.store.listPushSubscriptions(FRIEND.subject)).toEqual([]);
  });

  it("keeps the chat, with what they wrote under their name", async () => {
    expect(await removeAccount(t.db, "ana")).toEqual(REMOVED);

    const list = routes.listConversations.response.parse((await get("/api/conversations", owner)).json());
    const names = list.conversations.find((c) => c.id === chat)?.members.map((m) => [m.id, m.displayName]);
    expect(names).toContainEqual([FRIEND.subject, "ana"]);
    const page = routes.listMessages.response.parse((await get(`/api/conversations/${chat}/messages`, owner)).json());
    expect(page.messages.map((m) => [m.sender, m.text])).toEqual([
      [FRIEND.subject, "See you on Saturday"],
      [OWNER.subject, "Bring the map"],
    ]);
  });

  it("takes the name in any case, and says it as the account has it", async () => {
    expect(await removeAccount(t.db, " ANA ")).toEqual(REMOVED);
    expect((await get("/api/me", phone)).statusCode).toBe(401);
  });

  it("says the same a second time, and changes nothing", async () => {
    await removeAccount(t.db, "ana");
    const before = everyRow();

    expect(await removeAccount(t.db, "ana")).toEqual(REMOVED);

    expect(everyRow()).toEqual(before);
  });

  it("ends the sessions before the person leaves the list: a request in between would put them back", async () => {
    t.db.exec(
      `CREATE TRIGGER still_signed_in ${FRIEND_IS_LEAVING}
         AND EXISTS (SELECT 1 FROM auth_sessions WHERE user_id = OLD.subject)
       BEGIN SELECT RAISE(ABORT, 'still signed in'); END`,
    );

    expect(await removeAccount(t.db, "ana")).toEqual(REMOVED);

    expect(await people()).toEqual(["dan"]);
  });

  it("when it stops halfway, the devices are signed out without notifications, and a second run ends it", async () => {
    t.db.exec(`CREATE TRIGGER stops ${FRIEND_IS_LEAVING} BEGIN SELECT RAISE(ABORT, 'database trouble'); END`);

    await expect(removeAccount(t.db, "ana")).rejects.toThrow("database trouble");

    expect((await get("/api/me", phone)).statusCode).toBe(401);
    expect(t.store.listPushSubscriptions(FRIEND.subject)).toEqual([]);

    t.db.exec("DROP TRIGGER stops");
    expect(await removeAccount(t.db, "ana")).toEqual(REMOVED);
    expect(await people()).toEqual(["dan"]);
  });
});

describe("a request of theirs that waits for Ward during the removal", () => {
  it("is refused as one with an ended session is, and brings nothing back", async () => {
    let removal: unknown;
    let rowsAfterRemoval: unknown;
    t.fakeWard.beforeStatusAnswer = async () => {
      removal = await removeAccount(t.db, "ana");
      rowsAfterRemoval = everyRow();
    };

    const waited = await post(`/api/conversations/${chat}/messages`, laptop, {
      clientId: randomUUID(),
      text: "Am I still here?",
    });

    expect(removal).toEqual(REMOVED);
    expect(waited.statusCode).toBe(401);
    expect(waited.json()).toEqual({ error: "unauthorized" });
    expect(everyRow()).toEqual(rowsAfterRemoval);
    expect(await people()).toEqual(["dan"]);
    expect((await get("/api/me", laptop)).json()).toEqual(waited.json());
  });
});

describe("a request whose body arrives after the guard let its headers in", () => {
  /** Sends the headers, runs `meanwhile` once the guard has let them in and waits for the body, then sends the body. */
  async function postSlowly(url: string, payload: object, meanwhile: () => Promise<void>) {
    await t.app.listen({ port: 0, host: "127.0.0.1" });
    const { port } = t.app.server.address() as AddressInfo;
    const { upsertAccountIfEnabled } = t.store;
    const letIn = new Promise<void>((resolve) => {
      vi.spyOn(t.store, "upsertAccountIfEnabled").mockImplementationOnce((readUser) => {
        const user = upsertAccountIfEnabled(readUser);
        resolve();
        return user;
      });
    });
    const body = JSON.stringify(payload);
    const request = httpRequest({
      host: "127.0.0.1",
      port,
      path: url,
      method: "POST",
      headers: {
        cookie: phone,
        origin: t.origin,
        "content-type": "application/json",
        "content-length": Buffer.byteLength(body),
      },
    });
    const answer = new Promise<{ statusCode: number | undefined; json: unknown }>((resolve, reject) => {
      request.on("error", reject);
      request.on("response", (res) => {
        let text = "";
        res.setEncoding("utf8");
        res.on("data", (chunk: string) => (text += chunk));
        res.on("end", () => resolve({ statusCode: res.statusCode, json: JSON.parse(text) }));
      });
    });
    request.flushHeaders();
    await letIn;
    await nextTurn();
    await meanwhile();
    request.end(body);
    return await answer;
  }

  const message = () => ({ clientId: randomUUID(), text: "The train is late" });
  const texts = () => t.store.listMessages(chat).map((m) => m.text);

  beforeEach(async () => {
    expect((await post("/api/push/subscriptions", owner, subscriptionOf("desk"))).statusCode).toBe(201);
  });

  it("stores the message of a person who is still signed in, and tells the other member", async () => {
    const res = await postSlowly(`/api/conversations/${chat}/messages`, message(), () => Promise.resolve());

    expect(res.statusCode).toBe(201);
    expect(texts()).toEqual(["See you on Saturday", "Bring the map", "The train is late"]);
    await t.app.close();
    expect(notified).toEqual([subscriptionOf("desk").endpoint]);
  });

  it("stores the message of a person whose account was only locked out", async () => {
    const res = await postSlowly(`/api/conversations/${chat}/messages`, message(), async () => {
      t.store.lockOutAccount(FRIEND.subject);
    });

    expect(res.statusCode).toBe(201);
    expect(texts()).toContain("The train is late");
  });

  it.each([
    { what: "a message", url: () => `/api/conversations/${chat}/messages`, payload: message },
    { what: "a push subscription", url: () => "/api/push/subscriptions", payload: () => subscriptionOf("tablet") },
  ])("refuses $what of a person who was removed by then, and writes nothing", async ({ url, payload }) => {
    let rowsAfterRemoval: unknown;

    const res = await postSlowly(url(), payload(), async () => {
      expect(await removeAccount(t.db, "ana")).toEqual(REMOVED);
      rowsAfterRemoval = everyRow();
    });

    expect(res).toEqual({ statusCode: 401, json: { error: "unauthorized" } });
    expect(everyRow()).toEqual(rowsAfterRemoval);
    await t.app.close();
    expect(notified).toEqual([]);
  });

  it("refuses the message of a person who is gone by then", async () => {
    const res = await postSlowly(`/api/conversations/${chat}/messages`, message(), async () => {
      t.db.pragma("foreign_keys = OFF");
      t.db.prepare("DELETE FROM auth_users WHERE id = ?").run(FRIEND.subject);
    });

    expect(res).toEqual({ statusCode: 401, json: { error: "unauthorized" } });
    expect(texts()).toEqual(["See you on Saturday", "Bring the map"]);
  });
});

describe("the account guard, with the command on a connection of its own", () => {
  it("lets no write in between its read of the user and its write of the account", async () => {
    const dir = mkdtempSync(join(tmpdir(), "satchel-guard-"));
    const onDisk = await startTestApp({ dbPath: databasePath(dir) });
    const command = openDb(databasePath(dir));
    try {
      const cookie = await onDisk.signIn(FRIEND);
      command.pragma("busy_timeout = 0");
      const { findUserById } = onDisk.accounts.store;
      const writesDuringARead: unknown[] = [];
      vi.spyOn(onDisk.accounts.store, "findUserById").mockImplementation((id) => {
        const user = findUserById(id);
        try {
          writesDuringARead.push(command.prepare("UPDATE accounts SET active = active").run());
        } catch (error) {
          writesDuringARead.push(error);
        }
        return user;
      });

      const res = await onDisk.app.inject({ method: "GET", url: "/api/me", headers: { cookie } });

      expect(res.statusCode).toBe(200);
      expect(writesDuringARead.at(-1)).toMatchObject({ code: "SQLITE_BUSY" });
    } finally {
      command.close();
      await onDisk.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("a name it does not remove", () => {
  it.each([
    { what: "the owner", name: "erin", line: `"erin" is the owner's account. This command only removes friends.` },
    {
      what: "the owner, typed in another case",
      name: "Erin",
      line: `"erin" is the owner's account. This command only removes friends.`,
    },
    { what: "nobody", name: "boris", line: `No account is called "boris".` },
    { what: "Claude", name: "claude", line: `No account is called "claude".` },
    { what: "no name", name: "", line: "Give the username of the account to remove." },
    { what: "a blank name", name: "  ", line: "Give the username of the account to remove." },
  ])("$what: says so and changes nothing", async ({ name, line }) => {
    const before = everyRow();

    expect(await removeAccount(t.db, name)).toEqual({ removed: false, line });

    expect(everyRow()).toEqual(before);
    expect((await get("/api/me", owner)).statusCode).toBe(200);
    expect((await get("/api/me", phone)).statusCode).toBe(200);
  });
});
