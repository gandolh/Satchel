import { ACCOUNT_HEADER } from "@satchel/shared";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { ApiError } from "../../lib/api-error.js";
import { sendError } from "../errors.js";
import type { Store } from "../../db/store.js";
import { sameOrigin, type Accounts, type SqliteAuthStore } from "../../../vendor/ward/ward-auth.js";

export const OWNER_ROLE = "admin";

export interface SignedInAccount {
  subject: string;
  username: string;
  roles: readonly string[];
  inboxId: string | null;
}

declare module "fastify" {
  interface FastifyRequest {
    account: SignedInAccount | null;
  }
}

export function signedIn(request: FastifyRequest): SignedInAccount {
  if (request.account === null) {
    throw new Error("signedIn() was called on a route the session guard does not cover");
  }
  return request.account;
}

export function isOwner(account: SignedInAccount): boolean {
  return account.roles.includes(OWNER_ROLE);
}

export function requireOwner(request: FastifyRequest, message: string): SignedInAccount {
  const account = signedIn(request);
  if (!isOwner(account)) throw new ApiError("forbidden", message);
  return account;
}

export function isApiRoute(request: FastifyRequest): boolean {
  return (request.routeOptions.url ?? "").startsWith("/api/");
}

const SAFE_METHODS: ReadonlySet<string> = new Set(["GET", "HEAD", "OPTIONS"]);

export function crossOriginWrite(request: FastifyRequest, publicOrigin: string): boolean {
  return !SAFE_METHODS.has(request.method) && !sameOrigin(request, publicOrigin);
}

/** The library's accounts over the app's own database, whose store answers without a wait. */
export interface LocalAccounts extends Accounts {
  readonly store: SqliteAuthStore;
}

export interface AccountGuardDeps {
  store: Store;
  accounts: LocalAccounts;
  publicOrigin: string;
}

export function registerAccountGuard(app: FastifyInstance, { store, accounts, publicOrigin }: AccountGuardDeps): void {
  app.decorateRequest("account", null);

  app.addHook("onRequest", async (request, reply) => {
    if (!isApiRoute(request) || request.auth === null || request.auth === undefined) return;

    if (crossOriginWrite(request, publicOrigin)) {
      request.log.warn({ method: request.method, url: request.url }, "cross-origin write refused");
      return sendError(reply, "forbidden", "Satchel only accepts changes from its own pages.");
    }

    const { id } = request.auth.user;
    const named = request.headers[ACCOUNT_HEADER];
    if (named !== undefined && named !== id) {
      return sendError(reply, "other_account", "Somebody else is signed in in this browser.");
    }

    // The session check may have waited for Ward since it read the user, and the account becomes active here.
    const user = store.upsertAccountIfEnabled(() => accounts.store.findUserById(id));
    if (user === undefined) return reply.code(401).send({ error: "unauthorized" });

    const { username, role } = user;
    const owner = role === OWNER_ROLE;
    if (!owner) store.revokeAllClaudeTokens(id);
    const inboxId = owner ? store.ensureInbox(id) : null;
    request.account = { subject: id, username, roles: [role], inboxId };
  });

  // A body can take its time to arrive, so a request that changes something has its user read again once it is here.
  // `account` is undefined, not null, on the library's own routes.
  app.addHook("preHandler", async (request, reply) => {
    if (!request.account || SAFE_METHODS.has(request.method)) return;
    const user = accounts.store.findUserById(request.account.subject);
    if (user === undefined || user.disabledAt !== null) return reply.code(401).send({ error: "unauthorized" });
  });
}
