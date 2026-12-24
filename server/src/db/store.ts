import { createHash, randomBytes, randomUUID } from "node:crypto";
import {
  CLAUDE_DISPLAY_NAME,
  CLAUDE_MEMBER,
  PAGE_LIMIT_DEFAULT,
  nextSeenUpTo,
  unreadCount,
  type ClaudeTokenSummary,
  type ConversationKind,
  type ConversationSummary,
  type Member,
  type Message,
  type Person,
  type RevokeClaudeTokenResponse,
} from "@satchel/shared";
import type { Clock } from "../lib/clock.js";
import type { Db } from "./open.js";

export class ClientIdConflict extends Error {
  readonly clientId: string;

  constructor(clientId: string) {
    super(`Client ID ${clientId} is already used by a different message.`);
    this.clientId = clientId;
    this.name = "ClientIdConflict";
  }
}

export class NotAMember extends Error {
  readonly conversationId: string;
  readonly member: string;

  constructor(conversationId: string, member: string) {
    super(`${member} is not a member of conversation ${conversationId}.`);
    this.conversationId = conversationId;
    this.member = member;
    this.name = "NotAMember";
  }
}

export class UnknownAccount extends Error {
  readonly subjects: readonly string[];

  constructor(subjects: readonly string[]) {
    super(`No Satchel account for ${subjects.join(", ")}.`);
    this.subjects = subjects;
    this.name = "UnknownAccount";
  }
}

export class InactiveAccount extends Error {
  readonly subjects: readonly string[];

  constructor(subjects: readonly string[]) {
    super(`The Satchel account of ${subjects.join(", ")} no longer has a grant.`);
    this.subjects = subjects;
    this.name = "InactiveAccount";
  }
}

/** A person who signs in, as far as an account needs one. `disabledAt` is null unless they are switched off. */
export interface AccountUser {
  id: string;
  username: string;
  disabledAt: number | null;
}

export interface LockedOut {
  revokedTokens: number;
  deletedPushSubscriptions: number;
}

export function directKey(a: string, b: string): string {
  return [a, b].sort().join(" ");
}

export interface CreatedDirect {
  conversation: ConversationSummary;
  created: boolean;
}

export interface AppendMessageInput {
  conversationId: string;
  sender: string;
  clientId: string;
  text: string;
  markSenderSeen?: boolean;
}

export interface ListMessagesOptions {
  after?: number;
  limit?: number;
  since?: string;
}

export const PUSH_SUBSCRIPTIONS_PER_ACCOUNT = 10;

/** The session a device saved its subscription in. It ends at `expiresAt` (epoch milliseconds) unless it is renewed. */
export interface PushSession {
  idHash: string;
  expiresAt: number;
  /** Ward's own ID of the session, for one that began there. */
  wardSid: string | null;
}

export interface PushSubscriptionInput {
  endpoint: string;
  p256dh: string;
  auth: string;
  /** Null for a subscription stored without one, until its device saves it again. */
  session: PushSession | null;
}

export interface StoredPushSubscription extends PushSubscriptionInput {
  /** Ward has said that its session is over. */
  endedAtWard: boolean;
  createdAt: string;
  lastSuccessAt: string | null;
}

export interface CreatedClaudeToken {
  id: string;
  token: string;
  createdAt: string;
}

export interface ResolvedClaudeToken {
  tokenId: string;
  ownerSubject: string;
  conversationId: string;
}

interface ConversationRow {
  id: string;
  kind: ConversationKind;
  title: string | null;
  rowid: number;
}

interface MemberRow {
  member: string;
  seen_up_to: number;
  seen_at: string | null;
  display_name: string | null;
}

interface MessageRow {
  seq: number;
  conversation_id: string;
  sender: string;
  client_id: string;
  text: string;
  sent_at: string;
}

interface TokenRow {
  id: string;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
}

interface PushSubRow {
  endpoint: string;
  p256dh: string;
  auth: string;
  session_id_hash: string | null;
  session_expires_at: number | null;
  session_ward_sid: string | null;
  session_ended_at_ward: number;
  created_at: string;
  last_success_at: string | null;
}

const MESSAGE_COLUMNS = "seq, conversation_id, sender, client_id, text, sent_at";
const TOKEN_PREFIX = "stl_";

function toMessage(row: MessageRow): Message {
  return {
    seq: row.seq,
    conversationId: row.conversation_id,
    sender: row.sender,
    clientId: row.client_id,
    text: row.text,
    sentAt: row.sent_at,
  };
}

function toMember(row: MemberRow): Member {
  return {
    id: row.member,
    displayName: row.member === CLAUDE_MEMBER ? CLAUDE_DISPLAY_NAME : (row.display_name ?? row.member),
    seenUpTo: row.seen_up_to,
    seenAt: row.seen_at,
  };
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function createStore(db: Db, clock: Clock) {
  const now = () => clock().toISOString();

  const upsertAccountStmt = db.prepare<{ subject: string; displayName: string; now: string }>(
    `INSERT INTO accounts (subject, display_name, created_at, last_seen_at)
     VALUES (@subject, @displayName, @now, @now)
     ON CONFLICT (subject) DO UPDATE SET
       display_name = excluded.display_name, last_seen_at = excluded.last_seen_at, active = 1`,
  );
  const findInboxStmt = db.prepare<[string], { id: string }>(
    "SELECT id FROM conversations WHERE kind = 'inbox' AND created_by = ?",
  );
  const insertConversationStmt = db.prepare<{
    id: string;
    kind: ConversationKind;
    title: string | null;
    createdBy: string;
    createdAt: string;
    directKey: string | null;
  }>(
    `INSERT INTO conversations (id, kind, title, created_by, created_at, direct_key)
     VALUES (@id, @kind, @title, @createdBy, @createdAt, @directKey)`,
  );
  const accountStmt = db.prepare<[string], { active: number }>("SELECT active FROM accounts WHERE subject = ?");
  const deactivateAccountStmt = db.prepare<[string]>("UPDATE accounts SET active = 0 WHERE subject = ?");
  const peopleStmt = db.prepare<[string, string], { subject: string; display_name: string }>(
    `SELECT subject, display_name FROM accounts
     WHERE active = 1 AND subject <> ? AND subject <> ?
     ORDER BY display_name COLLATE NOCASE, display_name, subject`,
  );
  const directByKeyStmt = db.prepare<[string], { id: string }>("SELECT id FROM conversations WHERE direct_key = ?");
  const insertMemberStmt = db.prepare<[string, string, string]>(
    "INSERT INTO members (conversation_id, member, joined_at) VALUES (?, ?, ?)",
  );
  const conversationsOfStmt = db.prepare<[string], ConversationRow>(
    `SELECT c.id, c.kind, c.title, c.rowid AS rowid
     FROM conversations c JOIN members m ON m.conversation_id = c.id
     WHERE m.member = ?`,
  );
  const conversationOfStmt = db.prepare<[string, string], ConversationRow>(
    `SELECT c.id, c.kind, c.title, c.rowid AS rowid
     FROM conversations c JOIN members m ON m.conversation_id = c.id
     WHERE c.id = ? AND m.member = ?`,
  );
  const membersStmt = db.prepare<[string], MemberRow>(
    `SELECT m.member, m.seen_up_to, m.seen_at, a.display_name
     FROM members m LEFT JOIN accounts a ON a.subject = m.member
     WHERE m.conversation_id = ?
     ORDER BY m.joined_at, m.rowid`,
  );
  const markerStmt = db.prepare<[string, string], { seen_up_to: number }>(
    "SELECT seen_up_to FROM members WHERE conversation_id = ? AND member = ?",
  );
  const setMarkerStmt = db.prepare<[number, string, string, string]>(
    "UPDATE members SET seen_up_to = ?, seen_at = ? WHERE conversation_id = ? AND member = ?",
  );
  const lastMessageStmt = db.prepare<[string], MessageRow>(
    `SELECT ${MESSAGE_COLUMNS} FROM messages WHERE conversation_id = ? ORDER BY seq DESC LIMIT 1`,
  );
  const latestSeqStmt = db.prepare<[string], { seq: number }>(
    "SELECT COALESCE(MAX(seq), 0) AS seq FROM messages WHERE conversation_id = ?",
  );
  const aboveMarkerStmt = db.prepare<[string, number], Pick<Message, "seq" | "sender">>(
    "SELECT seq, sender FROM messages WHERE conversation_id = ? AND seq > ?",
  );
  const listMessagesStmt = db.prepare<
    { conversationId: string; after: number; limit: number; since: string | null },
    MessageRow
  >(
    `SELECT ${MESSAGE_COLUMNS} FROM messages
     WHERE conversation_id = @conversationId AND seq > @after AND (@since IS NULL OR sent_at >= @since)
     ORDER BY seq LIMIT @limit`,
  );
  const newestMessagesStmt = db.prepare<[string, number, number], MessageRow>(
    `SELECT ${MESSAGE_COLUMNS} FROM messages WHERE conversation_id = ? AND seq < ? ORDER BY seq DESC LIMIT ?`,
  );
  const unreadStmt = db.prepare<[string, number, string], MessageRow>(
    `SELECT ${MESSAGE_COLUMNS} FROM messages
     WHERE conversation_id = ? AND seq > ? AND sender <> ?
     ORDER BY seq`,
  );
  const messageByClientIdStmt = db.prepare<[string], MessageRow>(
    `SELECT ${MESSAGE_COLUMNS} FROM messages WHERE client_id = ?`,
  );
  const insertMessageStmt = db.prepare<
    { conversationId: string; sender: string; clientId: string; text: string; sentAt: string },
    MessageRow
  >(
    `INSERT INTO messages (conversation_id, sender, client_id, text, sent_at)
     VALUES (@conversationId, @sender, @clientId, @text, @sentAt)
     RETURNING ${MESSAGE_COLUMNS}`,
  );
  const insertTokenStmt = db.prepare<{
    id: string;
    ownerSubject: string;
    conversationId: string;
    tokenHash: string;
    createdAt: string;
  }>(
    `INSERT INTO agent_tokens (id, owner_subject, conversation_id, token_hash, created_at)
     VALUES (@id, @ownerSubject, @conversationId, @tokenHash, @createdAt)`,
  );
  const resolveTokenStmt = db.prepare<[string, string], { id: string; owner_subject: string; conversation_id: string }>(
    `UPDATE agent_tokens SET last_used_at = ?
     WHERE token_hash = ? AND revoked_at IS NULL
     RETURNING id, owner_subject, conversation_id`,
  );
  const listTokensStmt = db.prepare<[string], TokenRow>(
    `SELECT id, created_at, last_used_at, revoked_at FROM agent_tokens
     WHERE owner_subject = ? ORDER BY rowid DESC`,
  );
  const revokeTokenStmt = db.prepare<[string, string, string], { id: string; revoked_at: string }>(
    `UPDATE agent_tokens SET revoked_at = COALESCE(revoked_at, ?)
     WHERE id = ? AND owner_subject = ?
     RETURNING id, revoked_at`,
  );
  const revokeAllTokensStmt = db.prepare<[string, string]>(
    "UPDATE agent_tokens SET revoked_at = ? WHERE owner_subject = ? AND revoked_at IS NULL",
  );

  const pushSubOwnerStmt = db.prepare<[string], { subject: string }>(
    "SELECT subject FROM push_subs WHERE endpoint = ?",
  );
  const insertPushSubStmt = db.prepare<{
    endpoint: string;
    subject: string;
    p256dh: string;
    auth: string;
    sessionIdHash: string | null;
    sessionExpiresAt: number | null;
    sessionWardSid: string | null;
    now: string;
  }>(
    `INSERT INTO push_subs
       (endpoint, subject, p256dh, auth, session_id_hash, session_expires_at, session_ward_sid, created_at)
     VALUES (@endpoint, @subject, @p256dh, @auth, @sessionIdHash, @sessionExpiresAt, @sessionWardSid, @now)`,
  );
  const rebindPushSubStmt = db.prepare<{
    endpoint: string;
    subject: string;
    p256dh: string;
    auth: string;
    sessionIdHash: string | null;
    sessionExpiresAt: number | null;
    sessionWardSid: string | null;
  }>(
    `UPDATE push_subs SET subject = @subject, p256dh = @p256dh, auth = @auth,
       session_id_hash = @sessionIdHash, session_expires_at = @sessionExpiresAt, session_ward_sid = @sessionWardSid,
       session_ended_at_ward = 0
     WHERE endpoint = @endpoint`,
  );
  const trimPushSubsStmt = db.prepare<[string, string, number]>(
    `DELETE FROM push_subs WHERE subject = ? AND rowid NOT IN (
       SELECT rowid FROM push_subs WHERE subject = ? ORDER BY rowid DESC LIMIT ?
     )`,
  );
  const listPushSubsStmt = db.prepare<[string], PushSubRow>(
    `SELECT endpoint, p256dh, auth, session_id_hash, session_expires_at, session_ward_sid, session_ended_at_ward,
       created_at, last_success_at
     FROM push_subs WHERE subject = ? ORDER BY rowid`,
  );
  const deleteAllPushSubsStmt = db.prepare<[string]>("DELETE FROM push_subs WHERE subject = ?");
  const deleteOwnPushSubStmt = db.prepare<[string, string]>("DELETE FROM push_subs WHERE endpoint = ? AND subject = ?");
  const deletePushSubStmt = db.prepare<[string]>("DELETE FROM push_subs WHERE endpoint = ?");
  const deletePushSubOfSessionStmt = db.prepare<[string, string | null]>(
    "DELETE FROM push_subs WHERE endpoint = ? AND session_id_hash IS ?",
  );
  const deletePushSubsOfSessionStmt = db.prepare<[string]>("DELETE FROM push_subs WHERE session_id_hash = ?");
  const deletePushSubsOfEndedSessionStmt = db.prepare<[string, number]>(
    "DELETE FROM push_subs WHERE session_id_hash = ? AND session_expires_at > ? AND session_ended_at_ward = 0",
  );
  const deleteWardPushSubsStmt = db.prepare<[string]>(
    "DELETE FROM push_subs WHERE subject = ? AND session_ward_sid IS NOT NULL",
  );
  const markPushSubsEndedAtWardStmt = db.prepare<[string]>(
    "UPDATE push_subs SET session_ended_at_ward = 1 WHERE session_ward_sid = ?",
  );
  const deleteOtherPushSubsStmt = db.prepare<[string, string]>(
    "DELETE FROM push_subs WHERE subject = ? AND session_id_hash IS NOT ?",
  );
  const movePushSessionEndStmt = db.prepare<[number, string]>(
    "UPDATE push_subs SET session_expires_at = ? WHERE session_id_hash = ?",
  );
  const pushDeliveredStmt = db.prepare<[string, string]>("UPDATE push_subs SET last_success_at = ? WHERE endpoint = ?");

  function markerOf(conversationId: string, member: string): number {
    const row = markerStmt.get(conversationId, member);
    if (row === undefined) throw new NotAMember(conversationId, member);
    return row.seen_up_to;
  }

  function latestSeq(conversationId: string): number {
    return latestSeqStmt.get(conversationId)?.seq ?? 0;
  }

  function moveMarker(conversationId: string, member: string, upTo: number): number {
    const current = markerOf(conversationId, member);
    const next = nextSeenUpTo(current, upTo, latestSeq(conversationId));
    if (next !== current) setMarkerStmt.run(next, now(), conversationId, member);
    return next;
  }

  function requireActiveAccounts(subjects: readonly string[]): void {
    const missing: string[] = [];
    const inactive: string[] = [];
    for (const subject of subjects) {
      const row = subject === CLAUDE_MEMBER ? undefined : accountStmt.get(subject);
      if (row === undefined) missing.push(subject);
      else if (row.active !== 1) inactive.push(subject);
    }
    if (missing.length > 0) throw new UnknownAccount(missing);
    if (inactive.length > 0) throw new InactiveAccount(inactive);
  }

  function insertConversation(
    kind: ConversationKind,
    title: string | null,
    createdBy: string,
    key: string | null,
    members: readonly string[],
  ): string {
    const id = randomUUID();
    const createdAt = now();
    insertConversationStmt.run({ id, kind, title, createdBy, createdAt, directKey: key });
    for (const member of members) insertMemberStmt.run(id, member, createdAt);
    return id;
  }

  function summaryFor(id: string, subject: string): ConversationSummary {
    const row = conversationOfStmt.get(id, subject);
    if (row === undefined) throw new NotAMember(id, subject);
    return summarize(row, subject);
  }

  function summarize(row: ConversationRow, subject: string): ConversationSummary {
    const members = membersStmt.all(row.id).map(toMember);
    const last = lastMessageStmt.get(row.id);
    const seenUpTo = markerOf(row.id, subject);
    return {
      id: row.id,
      kind: row.kind,
      title: row.title,
      members,
      lastMessage: last === undefined ? null : toMessage(last),
      unreadCount: unreadCount(aboveMarkerStmt.all(row.id, seenUpTo), { id: subject, seenUpTo }),
    };
  }

  const ensureInboxTx = db.transaction((subject: string): string => {
    const existing = findInboxStmt.get(subject);
    if (existing !== undefined) return existing.id;
    return insertConversation("inbox", null, subject, null, [subject, CLAUDE_MEMBER]);
  });

  const createDirectTx = db.transaction((a: string, b: string): CreatedDirect => {
    if (a === b) throw new Error("A direct conversation needs two different accounts.");
    requireActiveAccounts([b]);
    const key = directKey(a, b);
    const existing = directByKeyStmt.get(key);
    if (existing !== undefined) return { conversation: summaryFor(existing.id, a), created: false };
    const id = insertConversation("direct", null, a, key, [a, b]);
    return { conversation: summaryFor(id, a), created: true };
  });

  const createGroupTx = db.transaction(
    (creator: string, title: string, members: readonly string[]): ConversationSummary => {
      if (members.includes(creator) || new Set(members).size !== members.length) {
        throw new Error("A group's members must be distinct and must not list its creator.");
      }
      requireActiveAccounts(members);
      const id = insertConversation("group", title, creator, null, [creator, ...members]);
      return summaryFor(id, creator);
    },
  );

  const listConversationsTx = db.transaction((subject: string): ConversationSummary[] => {
    const rows = conversationsOfStmt.all(subject);
    return rows
      .map((row) => ({ row, summary: summarize(row, subject) }))
      .sort(
        (a, b) =>
          Number(b.row.kind === "inbox") - Number(a.row.kind === "inbox") ||
          (b.summary.lastMessage?.seq ?? 0) - (a.summary.lastMessage?.seq ?? 0) ||
          b.row.rowid - a.row.rowid,
      )
      .map(({ summary }) => summary);
  });

  const getConversationTx = db.transaction((id: string, subject: string): ConversationSummary | null => {
    const row = conversationOfStmt.get(id, subject);
    return row === undefined ? null : summarize(row, subject);
  });

  const appendMessageTx = db.transaction((input: AppendMessageInput): { message: Message; created: boolean } => {
    const existing = messageByClientIdStmt.get(input.clientId);
    if (existing !== undefined) {
      const sameMessage =
        existing.conversation_id === input.conversationId &&
        existing.sender === input.sender &&
        existing.text === input.text;
      if (!sameMessage) throw new ClientIdConflict(input.clientId);
      return { message: toMessage(existing), created: false };
    }
    const { conversationId, sender, clientId, text } = input;
    const row = insertMessageStmt.get({ conversationId, sender, clientId, text, sentAt: now() });
    if (row === undefined) throw new Error("INSERT … RETURNING returned no row.");
    if (input.markSenderSeen === false) markerOf(conversationId, sender);
    else moveMarker(conversationId, sender, row.seq);
    return { message: toMessage(row), created: true };
  });

  const markSeenTx = db.transaction(moveMarker);

  const unreadForTx = db.transaction((conversationId: string, member: string): Message[] =>
    unreadStmt.all(conversationId, markerOf(conversationId, member), member).map(toMessage),
  );

  const createClaudeTokenTx = db.transaction((ownerSubject: string): CreatedClaudeToken => {
    const conversationId = ensureInboxTx(ownerSubject);
    const id = randomUUID();
    const token = `${TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;
    const createdAt = now();
    insertTokenStmt.run({ id, ownerSubject, conversationId, tokenHash: hashToken(token), createdAt });
    return { id, token, createdAt };
  });

  const savePushSubscriptionTx = db.transaction((subject: string, sub: PushSubscriptionInput): { created: boolean } => {
    const params = {
      subject,
      endpoint: sub.endpoint,
      p256dh: sub.p256dh,
      auth: sub.auth,
      sessionIdHash: sub.session?.idHash ?? null,
      sessionExpiresAt: sub.session?.expiresAt ?? null,
      sessionWardSid: sub.session?.wardSid ?? null,
    };
    const holder = pushSubOwnerStmt.get(sub.endpoint)?.subject;
    if (holder === subject) {
      rebindPushSubStmt.run(params);
    } else {
      if (holder !== undefined) deletePushSubStmt.run(sub.endpoint);
      insertPushSubStmt.run({ ...params, now: now() });
    }
    trimPushSubsStmt.run(subject, subject, PUSH_SUBSCRIPTIONS_PER_ACCOUNT);
    return { created: holder === undefined };
  });

  const lockOutAccountTx = db.transaction((subject: string): LockedOut => {
    deactivateAccountStmt.run(subject);
    return {
      revokedTokens: revokeAllTokensStmt.run(now(), subject).changes,
      deletedPushSubscriptions: deleteAllPushSubsStmt.run(subject).changes,
    };
  });

  return {
    upsertAccount(subject: string, displayName: string): void {
      upsertAccountStmt.run({ subject, displayName, now: now() });
    },

    /**
     * Reads the user and makes their account active under the name read, as one step: a write of another process comes
     * before the read or after the upsert. For a user who is gone or switched off it writes nothing and answers
     * undefined.
     */
    upsertAccountIfEnabled<User extends AccountUser>(readUser: () => User | undefined): User | undefined {
      const readAndUpsert = db.transaction((): User | undefined => {
        const user = readUser();
        if (user === undefined || user.disabledAt !== null) return undefined;
        upsertAccountStmt.run({ subject: user.id, displayName: user.username, now: now() });
        return user;
      });
      // Immediate: the write lock is taken before the read, not at the upsert.
      return readAndUpsert.immediate();
    },

    ensureInbox(subject: string): string {
      return ensureInboxTx(subject);
    },

    listPeople(subject: string): Person[] {
      return peopleStmt
        .all(subject, CLAUDE_MEMBER)
        .map((row) => ({ subject: row.subject, displayName: row.display_name }));
    },

    createDirect(a: string, b: string): CreatedDirect {
      return createDirectTx(a, b);
    },

    createGroup(creator: string, title: string, members: readonly string[]): ConversationSummary {
      return createGroupTx(creator, title, members);
    },

    listConversations(subject: string): ConversationSummary[] {
      return listConversationsTx(subject);
    },

    getConversation(id: string, subject: string): ConversationSummary | null {
      return getConversationTx(id, subject);
    },

    listMessages(conversationId: string, options: ListMessagesOptions = {}): Message[] {
      return listMessagesStmt
        .all({
          conversationId,
          after: options.after ?? 0,
          limit: options.limit ?? PAGE_LIMIT_DEFAULT,
          since: options.since ?? null,
        })
        .map(toMessage);
    },

    /** The last `limit` messages below `before`, oldest first, and whether there are older ones. */
    newestMessages(
      conversationId: string,
      limit: number,
      before = Number.MAX_SAFE_INTEGER,
    ): { messages: Message[]; older: boolean } {
      const rows = newestMessagesStmt.all(conversationId, before, limit + 1);
      return { messages: rows.slice(0, limit).reverse().map(toMessage), older: rows.length > limit };
    },

    latestSeq,

    appendMessage(input: AppendMessageInput): { message: Message; created: boolean } {
      return appendMessageTx(input);
    },

    markSeen(conversationId: string, member: string, upTo: number): number {
      return markSeenTx(conversationId, member, upTo);
    },

    seenUpTo(conversationId: string, member: string): number {
      return markerOf(conversationId, member);
    },

    unreadFor(conversationId: string, member: string): Message[] {
      return unreadForTx(conversationId, member);
    },

    createClaudeToken(ownerSubject: string): CreatedClaudeToken {
      return createClaudeTokenTx(ownerSubject);
    },

    resolveClaudeToken(token: string): ResolvedClaudeToken | null {
      const row = resolveTokenStmt.get(now(), hashToken(token));
      return row === undefined
        ? null
        : { tokenId: row.id, ownerSubject: row.owner_subject, conversationId: row.conversation_id };
    },

    listClaudeTokens(ownerSubject: string): ClaudeTokenSummary[] {
      return listTokensStmt.all(ownerSubject).map((row) => ({
        id: row.id,
        createdAt: row.created_at,
        lastUsedAt: row.last_used_at,
        revokedAt: row.revoked_at,
      }));
    },

    revokeClaudeToken(ownerSubject: string, id: string): RevokeClaudeTokenResponse | null {
      const row = revokeTokenStmt.get(now(), id, ownerSubject);
      return row === undefined ? null : { id: row.id, revokedAt: row.revoked_at };
    },

    savePushSubscription(subject: string, subscription: PushSubscriptionInput): { created: boolean } {
      return savePushSubscriptionTx(subject, subscription);
    },

    deletePushSubscription(subject: string, endpoint: string): boolean {
      return deleteOwnPushSubStmt.run(endpoint, subject).changes > 0;
    },

    listPushSubscriptions(subject: string): StoredPushSubscription[] {
      return listPushSubsStmt.all(subject).map((row) => ({
        endpoint: row.endpoint,
        p256dh: row.p256dh,
        auth: row.auth,
        session:
          row.session_id_hash === null || row.session_expires_at === null
            ? null
            : { idHash: row.session_id_hash, expiresAt: row.session_expires_at, wardSid: row.session_ward_sid },
        endedAtWard: row.session_ended_at_ward === 1,
        createdAt: row.created_at,
        lastSuccessAt: row.last_success_at,
      }));
    },

    forgetPushEndpoint(endpoint: string): void {
      deletePushSubStmt.run(endpoint);
    },

    /**
     * Only while it is still the subscription of that session: the device may have signed in again since. Says whether
     * it was there.
     */
    forgetPushOfSession(endpoint: string, sessionIdHash: string | null): boolean {
      return deletePushSubOfSessionStmt.run(endpoint, sessionIdHash).changes > 0;
    },

    /** Deletes the subscriptions of a session, whatever became of it. */
    forgetPushesOfSession(sessionIdHash: string): void {
      deletePushSubsOfSessionStmt.run(sessionIdHash);
    },

    /** The same for a session that is deleted now, unless it ran out before or Ward ended it. */
    forgetPushesOfEndedSession(sessionIdHash: string): void {
      deletePushSubsOfEndedSessionStmt.run(sessionIdHash, clock().getTime());
    },

    /** Deletes the subscriptions of every device the account signed in with Ward on. */
    forgetWardPushes(subject: string): void {
      deleteWardPushSubsStmt.run(subject);
    },

    /** Ward has said that this session of its own is over. */
    markPushesEndedAtWard(wardSid: string): void {
      markPushSubsEndedAtWardStmt.run(wardSid);
    },

    /** Deletes the account's subscriptions, all but the one saved in the session given. */
    forgetOtherPushes(subject: string, keptSessionIdHash?: string): void {
      if (keptSessionIdHash === undefined) deleteAllPushSubsStmt.run(subject);
      else deleteOtherPushSubsStmt.run(subject, keptSessionIdHash);
    },

    movePushSessionEnd(sessionIdHash: string, expiresAt: number): void {
      movePushSessionEndStmt.run(expiresAt, sessionIdHash);
    },

    markPushDelivered(endpoint: string): void {
      pushDeliveredStmt.run(now(), endpoint);
    },

    lockOutAccount(subject: string): LockedOut {
      return lockOutAccountTx(subject);
    },

    isAccountActive(subject: string): boolean {
      return subject !== CLAUDE_MEMBER && accountStmt.get(subject)?.active === 1;
    },

    revokeAllClaudeTokens(ownerSubject: string): number {
      return revokeAllTokensStmt.run(now(), ownerSubject).changes;
    },
  };
}

export type Store = ReturnType<typeof createStore>;
