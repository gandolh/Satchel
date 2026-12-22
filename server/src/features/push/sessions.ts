import {
  createWardIdentities,
  type Accounts,
  type SqliteAuthStore,
  type WardClient,
} from "../../../vendor/ward/ward-auth.js";
import type { Store } from "../../db/store.js";
import type { Clock } from "../../lib/clock.js";
import type { PushLog, SessionEnded } from "./notifier.js";

export interface SessionEndedDeps {
  accounts: Accounts;
  ward?: WardClient;
  clock: Clock;
  log: PushLog;
}

/**
 * A session ends when somebody ends it: a sign-out, a new password, a disabled account, Ward. One that ran out unused
 * hasn't ended, so its device still hears about a message, and neither has one that Ward can't be asked about.
 */
export function createSessionEnded({ accounts, ward, clock, log }: SessionEndedDeps): SessionEnded {
  const identities = createWardIdentities({ accounts });

  async function endedAtWard(client: WardClient, userId: string, wardSid: string): Promise<boolean> {
    const wardSubject = await identities.subjectOf(userId);
    if (wardSubject === undefined) return true;
    try {
      return !(await client.checkSession(wardSid, wardSubject)).active;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      log.warn({ subject: userId, reason }, "Ward could not be asked about a session; its device still gets the push");
      return false;
    }
  }

  return async (subject, session) => {
    const user = await accounts.findUserById(subject);
    if (user?.disabled === true) return true;
    if (session === null) return false;

    const now = clock().getTime();
    const row = await accounts.store.findSession(session.idHash);
    if (row === undefined) return session.expiresAt > now;
    if (row.expiresAt <= now || row.wardSid === null || ward === undefined) return false;
    return endedAtWard(ward, row.userId, row.wardSid);
  };
}

/**
 * The auth store, with the push subscriptions kept in step: a renewed session moves the end stored with its
 * subscription, and what ends every session of an account (a new password, disabling it) deletes the subscriptions too,
 * all but the one of the session that stays.
 */
export function withPushSubscriptions(auth: SqliteAuthStore, store: Store): SqliteAuthStore {
  return {
    ...auth,
    renewSession(idHash, renewedAt, expiresAt) {
      auth.renewSession(idHash, renewedAt, expiresAt);
      store.movePushSessionEnd(idHash, expiresAt);
    },
    deleteUserSessions(userId, exceptIdHash) {
      store.forgetOtherPushes(userId, exceptIdHash);
      return auth.deleteUserSessions(userId, exceptIdHash);
    },
  };
}
