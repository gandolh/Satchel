import { CLAUDE_MEMBER } from "@satchel/shared";
import {
  InvalidUserIdError,
  UserIdTakenError,
  UsernamePolicyError,
  UsernameTakenError,
  WardSubjectTakenError,
  createWardIdentities,
  type Accounts,
} from "../../../vendor/ward/ward-auth.js";
import type { Db } from "../../db/open.js";
import { OWNER_ROLE } from "./guard.js";

export interface LinkedAccounts {
  created: string[];
  placeholders: string[];
  skipped: string[];
  failed: { subject: string; reason: string }[];
}

interface AccountRow {
  subject: string;
  display_name: string;
  is_owner: number;
}

export async function linkExistingAccounts(db: Db, accounts: Accounts): Promise<LinkedAccounts> {
  const identities = createWardIdentities({ accounts });
  const rows = db
    .prepare<[], AccountRow>(
      `SELECT a.subject, a.display_name,
              EXISTS (SELECT 1 FROM conversations c WHERE c.kind = 'inbox' AND c.created_by = a.subject) AS is_owner
       FROM accounts a ORDER BY a.created_at, a.subject`,
    )
    .all();
  const result: LinkedAccounts = { created: [], placeholders: [], skipped: [], failed: [] };

  for (const row of rows) {
    const { subject } = row;
    if (subject === CLAUDE_MEMBER || (await identities.findUserBySubject(subject)) !== undefined) {
      result.skipped.push(subject);
      continue;
    }
    if ((await accounts.findUserById(subject)) !== undefined) {
      result.skipped.push(subject);
      continue;
    }
    const role = row.is_owner === 1 ? OWNER_ROLE : "member";
    const names = [row.display_name, `user-${subject.slice(0, 8)}`, `user-${subject}`];
    let outcome: "created" | "skipped" | { reason: string } = { reason: "no free username" };
    for (const [index, username] of names.entries()) {
      try {
        await identities.createLinkedUser({ subject, id: subject, username, role });
        outcome = "created";
        if (index > 0) result.placeholders.push(subject);
        break;
      } catch (error) {
        if (error instanceof UsernamePolicyError || error instanceof UsernameTakenError) continue;
        if (error instanceof WardSubjectTakenError) {
          outcome = "skipped";
        } else if (error instanceof UserIdTakenError) {
          outcome = { reason: "a local user already has this id" };
        } else if (error instanceof InvalidUserIdError) {
          outcome = { reason: "the subject is not usable as a user id" };
        } else {
          throw error;
        }
        break;
      }
    }
    if (outcome === "created") result.created.push(subject);
    else if (outcome === "skipped") result.skipped.push(subject);
    else result.failed.push({ subject, ...outcome });
  }
  return result;
}
