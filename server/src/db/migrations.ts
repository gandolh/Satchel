import type { Database } from "better-sqlite3";

export const migrations: readonly string[] = [
  `
  CREATE TABLE accounts (
    subject       TEXT PRIMARY KEY,
    display_name  TEXT NOT NULL,
    created_at    TEXT NOT NULL,
    last_seen_at  TEXT NOT NULL
  );

  CREATE TABLE conversations (
    id          TEXT PRIMARY KEY,
    kind        TEXT NOT NULL CHECK (kind IN ('inbox', 'direct', 'group')),
    title       TEXT,
    created_by  TEXT NOT NULL REFERENCES accounts(subject),
    created_at  TEXT NOT NULL
  );
  CREATE UNIQUE INDEX conversations_one_inbox ON conversations(created_by) WHERE kind = 'inbox';

  -- NOT NULL is explicit: SQLite lets a non-INTEGER primary key column hold NULL.
  CREATE TABLE members (
    conversation_id  TEXT NOT NULL REFERENCES conversations(id),
    member           TEXT NOT NULL,
    seen_up_to       INTEGER NOT NULL DEFAULT 0,
    seen_at          TEXT,
    joined_at        TEXT NOT NULL,
    PRIMARY KEY (conversation_id, member)
  );

  CREATE TABLE messages (
    seq              INTEGER PRIMARY KEY AUTOINCREMENT,
    conversation_id  TEXT NOT NULL REFERENCES conversations(id),
    sender           TEXT NOT NULL,
    client_id        TEXT NOT NULL UNIQUE,
    text             TEXT NOT NULL,
    sent_at          TEXT NOT NULL
  );
  CREATE INDEX messages_by_conversation ON messages(conversation_id, seq);

  CREATE TRIGGER messages_no_update BEFORE UPDATE ON messages
  BEGIN
    SELECT RAISE(ABORT, 'messages are append-only');
  END;

  CREATE TRIGGER messages_no_delete BEFORE DELETE ON messages
  BEGIN
    SELECT RAISE(ABORT, 'messages are append-only');
  END;

  CREATE TABLE agent_tokens (
    id               TEXT PRIMARY KEY,
    owner_subject    TEXT NOT NULL REFERENCES accounts(subject),
    conversation_id  TEXT NOT NULL REFERENCES conversations(id),
    token_hash       TEXT NOT NULL UNIQUE,
    created_at       TEXT NOT NULL,
    last_used_at     TEXT,
    revoked_at       TEXT
  );
  `,
  `
  ALTER TABLE conversations ADD COLUMN direct_key TEXT
    CHECK ((kind = 'direct') = (direct_key IS NOT NULL));
  CREATE UNIQUE INDEX conversations_one_direct_per_pair ON conversations(direct_key);
  `,
  `
  CREATE TABLE push_subs (
    endpoint         TEXT NOT NULL UNIQUE,
    subject          TEXT NOT NULL REFERENCES accounts(subject),
    p256dh           TEXT NOT NULL,
    auth             TEXT NOT NULL,
    created_at       TEXT NOT NULL,
    last_success_at  TEXT
  );
  CREATE INDEX push_subs_by_subject ON push_subs(subject);
  `,
  `
  ALTER TABLE accounts ADD COLUMN active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1));
  `,
  `
  -- The session a subscription was saved in: auth_sessions.id_hash, expires_at (epoch milliseconds) and, for one that
  -- began at Ward, ward_sid. All are NULL until the device saves its subscription again.
  ALTER TABLE push_subs ADD COLUMN session_id_hash TEXT;
  ALTER TABLE push_subs ADD COLUMN session_expires_at INTEGER
    CHECK ((session_id_hash IS NULL) = (session_expires_at IS NULL));
  ALTER TABLE push_subs ADD COLUMN session_ward_sid TEXT
    CHECK (session_ward_sid IS NULL OR session_id_hash IS NOT NULL);
  -- 1 once Ward has said that this session is over.
  ALTER TABLE push_subs ADD COLUMN session_ended_at_ward INTEGER NOT NULL DEFAULT 0
    CHECK (session_ended_at_ward = 0 OR (session_ended_at_ward = 1 AND session_ward_sid IS NOT NULL));
  `,
];

export function migrate(db: Database, list: readonly string[] = migrations): void {
  const current = db.pragma("user_version", { simple: true }) as number;
  if (current > list.length) {
    throw new Error(
      `The database is at schema version ${current}, but this server only knows ${list.length}. Run a newer server.`,
    );
  }
  list.slice(current).forEach((sql, index) => {
    const version = current + index + 1;
    db.transaction(() => {
      db.exec(sql);
      db.pragma(`user_version = ${version}`);
    })();
  });
}
