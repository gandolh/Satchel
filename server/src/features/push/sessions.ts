import {
  createAccounts,
  createSqliteStore,
  createWardIdentities,
  hashSessionToken,
  type Accounts,
  type SqliteAuthStore,
  type WardClient,
} from "../../../vendor/ward/ward-auth.js";
import type { Db } from "../../db/open.js";
import type { Store } from "../../db/store.js";
import type { Clock } from "../../lib/clock.js";
import type { LocalAccounts } from "../../plugins/auth/guard.js";
import type { PushLog, SessionCheck } from "./notifier.js";

export interface SessionCheckDeps {
  store: Store;
  accounts: Accounts;
  ward?: WardClient;
  clock: Clock;
  log: PushLog;
  /** Aborted when the server begins to close. From then on nothing waits for Ward, and Ward isn't asked. */
  closing: AbortSignal;
}

/** How long after a question to Ward that failed the second one goes out. A push waits for it, and nobody else. */
const ASK_AGAIN_MS = 1000;

/** What Ward answers, or the signal's reason thrown at once when it aborts first. The question itself goes on. */
function answerUnlessClosing<T>(answer: Promise<T>, closing: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const stopWaiting = () => reject(closing.reason as Error);
    closing.addEventListener("abort", stopWaiting);
    // An answer that comes after the abort ends here too, so a late failure is handled.
    void answer.then(resolve, reject).finally(() => closing.removeEventListener("abort", stopWaiting));
  });
}

function pauseUnlessClosing(ms: number, closing: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const end = () => {
      clearTimeout(timer);
      closing.removeEventListener("abort", end);
      resolve();
    };
    const timer = setTimeout(end, ms);
    closing.addEventListener("abort", end);
  });
}

/**
 * A session is over when somebody ended it: a sign-out, a new password, a disabled account, Ward. One that ran out
 * unused goes on, so its device still hears about a message, and so does one that Ward can't be asked about, as when
 * the server closes. Ward is asked also after the session ran out here, since its own may have ended.
 */
export function createSessionCheck({ store, accounts, ward, clock, log, closing }: SessionCheckDeps): SessionCheck {
  const identities = createWardIdentities({ accounts });

  const hasEndedAtWard = (userId: string, wardSid: string) =>
    store.listPushSubscriptions(userId).some((sub) => sub.session?.wardSid === wardSid && sub.endedAtWard);

  async function askWard(client: WardClient, userId: string, wardSid: string): ReturnType<SessionCheck> {
    const wardSubject = await identities.subjectOf(userId);
    if (wardSubject === undefined) return "over";
    const ask = async () => {
      closing.throwIfAborted();
      const { active } = await answerUnlessClosing(client.checkSession(wardSid, wardSubject), closing);
      return active ? "goes-on" : "over-at-ward";
    };
    try {
      return await ask();
    } catch {
      if (!closing.aborted) await pauseUnlessClosing(ASK_AGAIN_MS, closing);
    }
    try {
      return await ask();
    } catch (error) {
      // Somebody else's question may have brought the answer meanwhile.
      if (hasEndedAtWard(userId, wardSid)) return "over-at-ward";
      const reason = error instanceof Error ? error.message : String(error);
      log.warn({ subject: userId, reason }, "Ward could not be asked about a session; its device still gets the push");
      return "goes-on";
    }
  }

  return async (subject, { session, endedAtWard }) => {
    const user = await accounts.findUserById(subject);
    if (user?.disabled === true) return "over";
    if (session === null) return "goes-on";
    if (endedAtWard) return "over-at-ward";

    // Ward first: the session may be ended here while it answers.
    if (session.wardSid !== null && ward !== undefined) {
      const answer = await askWard(ward, subject, session.wardSid);
      if (answer !== "goes-on") return answer;
    }
    const row = await accounts.store.findSession(session.idHash);
    return row === undefined && session.expiresAt > clock().getTime() ? "over" : "goes-on";
  };
}

/**
 * The accounts, with the push subscriptions kept in step with the sessions they were saved in. A renewed session moves
 * the end stored with its subscription. What ends a session takes its subscription with it, except when the session ran
 * out, or when Ward ended it: that device still gets a last push.
 */
export function createAccountsWithPush(db: Db, store: Store): LocalAccounts {
  const auth = createSqliteStore(db);
  const authStore: SqliteAuthStore = {
    ...auth,
    renewSession(idHash, renewedAt, expiresAt) {
      auth.renewSession(idHash, renewedAt, expiresAt);
      store.movePushSessionEnd(idHash, expiresAt);
    },
    deleteSession(idHash) {
      store.forgetPushesOfEndedSession(idHash);
      auth.deleteSession(idHash);
    },
    deleteUserSessions(userId, exceptIdHash) {
      store.forgetOtherPushes(userId, exceptIdHash);
      return auth.deleteUserSessions(userId, exceptIdHash);
    },
    deleteUserWardSessions(userId) {
      store.forgetWardPushes(userId);
      return auth.deleteUserWardSessions(userId);
    },
  };
  const accounts = createAccounts({ store: authStore });
  return {
    ...accounts,
    store: authStore,
    /** With the token in hand it is the person who signs out, so there is no last push either. */
    async endSession(token) {
      store.forgetPushesOfSession(hashSessionToken(token));
      await accounts.endSession(token);
    },
  };
}

/** Ward's client, which writes down at each "that session is over" which devices were signed in with it. */
export function withPushesEndedAtWard(ward: WardClient, store: Store): WardClient {
  return {
    ...ward,
    async checkSession(wardSid, subject) {
      const status = await ward.checkSession(wardSid, subject);
      if (!status.active) store.markPushesEndedAtWard(wardSid);
      return status;
    },
  };
}
