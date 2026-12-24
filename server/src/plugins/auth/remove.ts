import type { Db } from "../../db/open.js";
import { createStore } from "../../db/store.js";
import { createAccountsWithPush } from "../../features/push/index.js";
import { systemClock } from "../../lib/clock.js";
import { OWNER_ROLE } from "./guard.js";

export interface Removal {
  removed: boolean;
  /** What the command prints. */
  line: string;
}

/**
 * Switches a friend's account off for good. Their messages stay in the chats and nobody else can take the username.
 * Safe while the server runs, and safe to run twice.
 */
export async function removeAccount(db: Db, name: string): Promise<Removal> {
  const username = name.trim();
  if (username === "") return { removed: false, line: "Give the username of the account to remove." };

  const store = createStore(db, systemClock);
  const accounts = createAccountsWithPush(db, store);
  const user = await accounts.findUserByUsername(username);
  if (user === undefined) return { removed: false, line: `No account is called "${username}".` };
  if (user.role === OWNER_ROLE) {
    return {
      removed: false,
      line: `"${user.username}" is the owner's account. This command only removes friends.`,
    };
  }

  // The sessions first: any request of a signed-in person makes their account active again.
  await accounts.disableUser(user.id);
  store.lockOutAccount(user.id);
  return { removed: true, line: `Removed ${user.username}. Their messages stay in the chats.` };
}
