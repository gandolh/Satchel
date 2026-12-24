import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import {
  createWardClient,
  createWardIdentities,
  type WardClient,
  type WardIdentities,
} from "../../vendor/ward/ward-auth.js";
import { SESSION_COOKIE, buildApp, type LogOptions, type PushOptions } from "../app.js";
import type { Clock } from "../lib/clock.js";
import { openDb, type Db } from "../db/open.js";
import { createStore, type Store } from "../db/store.js";
import { createAccountsWithPush } from "../features/push/index.js";
import type { LocalAccounts } from "../plugins/auth/guard.js";
import { FAKE_ISSUER, createFakeWard, newClientKey, type FakeWard } from "./fakeWard.js";

export const TEST_ORIGIN = "http://127.0.0.1:5175";
export const TEST_API_PREFIX = "/satchel-api";
export const TEST_WEB_BASE = "/satchel/";
export const TEST_PASSWORD = "correct horse battery";

export interface SignInOptions {
  subject: string;
  username: string;
  role?: string;
}

export interface TestApp {
  app: FastifyInstance;
  origin: string;
  store: Store;
  db: Db;
  accounts: LocalAccounts;
  identities: WardIdentities;
  fakeWard: FakeWard;
  ward: WardClient | undefined;
  advanceWard(ms: number): void;
  logs: string[];
  signIn(options: SignInOptions): Promise<string>;
  signInWithWard(options: SignInOptions & { wardSubject?: string }): Promise<{ cookie: string; wardSid: string }>;
  close(): Promise<void>;
}

export interface TestAppOptions {
  clock?: Clock;
  captureLogs?: boolean;
  ward?: boolean;
  liveRecheckMs?: number;
  push?: PushOptions;
  /** A database file, for a test with a second connection. In memory otherwise. */
  dbPath?: string;
}

export function sessionCookie(token: string): string {
  return `${SESSION_COOKIE}=${token}`;
}

export async function startTestApp(options: TestAppOptions = {}): Promise<TestApp> {
  const clock = options.clock ?? (() => new Date());
  const db = openDb(options.dbPath ?? ":memory:");
  const store = createStore(db, clock);
  const accounts = createAccountsWithPush(db, store);
  const identities = createWardIdentities({ accounts });

  const fakeWard = createFakeWard();
  let wardNow = Date.now();
  const ward =
    options.ward === false
      ? undefined
      : await createWardClient({
          issuer: FAKE_ISSUER,
          clientId: "satchel",
          clientKey: newClientKey(),
          redirectUri: `${TEST_ORIGIN}${TEST_API_PREFIX}/auth/ward/callback`,
          postLogoutRedirectUri: `${TEST_ORIGIN}${TEST_WEB_BASE}`,
          fetch: fakeWard.fetch,
          now: () => wardNow,
        });

  const logs: string[] = [];
  const logger: LogOptions | false = options.captureLogs
    ? { level: "info", stream: { write: (line) => void logs.push(line) } }
    : false;
  const app = await buildApp({
    store,
    accounts,
    ...(ward ? { ward } : {}),
    publicOrigin: TEST_ORIGIN,
    apiPrefix: TEST_API_PREFIX,
    webBase: TEST_WEB_BASE,
    clock,
    logger,
    ...(options.push ? { push: options.push } : {}),
    ...(options.liveRecheckMs ? { liveRecheckMs: options.liveRecheckMs } : {}),
  });

  async function userFor({ subject, username, role = "admin" }: SignInOptions) {
    const existing = await accounts.findUserById(subject);
    if (existing === undefined) return accounts.createUser({ id: subject, username, password: TEST_PASSWORD, role });
    if (existing.role !== role) await accounts.setRole(subject, role);
    return existing;
  }

  return {
    app,
    origin: TEST_ORIGIN,
    store,
    db,
    accounts,
    identities,
    fakeWard,
    ward,
    advanceWard(ms) {
      wardNow += ms;
    },
    logs,
    async signIn(who) {
      const user = await userFor(who);
      return sessionCookie((await accounts.startSession(user.id)).token);
    },
    async signInWithWard({ wardSubject, ...who }) {
      const user = await userFor(who);
      const subject = wardSubject ?? `ward-${user.id}`;
      if ((await identities.subjectOf(user.id)) === undefined) await identities.link(user.id, subject);
      const wardSid = `family_${randomUUID()}`;
      fakeWard.setSession(wardSid, true);
      const { token } = await accounts.startSession(user.id, { origin: "ward", wardSid });
      return { cookie: sessionCookie(token), wardSid };
    },
    async close() {
      await app.close();
      db.close();
    },
  };
}
