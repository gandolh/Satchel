import type { FastifyInstance, FastifyRequest } from "fastify";
import { ApiError } from "../../lib/api-error.js";
import { sendError } from "../errors.js";
import type { Store } from "../../db/store.js";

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
  if (SAFE_METHODS.has(request.method)) return false;
  const origin = request.headers.origin;
  if (origin !== undefined) return origin !== publicOrigin;
  const fetchSite = request.headers["sec-fetch-site"];
  return fetchSite !== undefined && fetchSite !== "same-origin";
}

export interface AccountGuardDeps {
  store: Store;
  publicOrigin: string;
}

export function registerAccountGuard(app: FastifyInstance, { store, publicOrigin }: AccountGuardDeps): void {
  app.decorateRequest("account", null);

  app.addHook("onRequest", async (request, reply) => {
    if (!isApiRoute(request) || request.auth === null || request.auth === undefined) return;

    if (crossOriginWrite(request, publicOrigin)) {
      request.log.warn({ method: request.method, url: request.url }, "cross-origin write refused");
      return sendError(reply, "forbidden", "Satchel only accepts changes from its own pages.");
    }

    const { id, username, role } = request.auth.user;
    store.upsertAccount(id, username);
    const owner = role === OWNER_ROLE;
    if (!owner) store.revokeAllClaudeTokens(id);
    const inboxId = owner ? store.ensureInbox(id) : null;
    request.account = { subject: id, username, roles: [role], inboxId };
  });
}
