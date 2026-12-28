import {
  ACCOUNT_HEADER,
  errorResponseSchema,
  routes,
  type ClaudeTokensResponse,
  type ConversationsResponse,
  type CreateClaudeTokenResponse,
  type HttpMethod,
  type MeResponse,
  type MessagesResponse,
  type CreateConversationRequest,
  type CreateConversationResponse,
  type PeopleResponse,
  type PushKeyResponse,
  type PushOkResponse,
  type RevokeClaudeTokenResponse,
  type SavePushSubscriptionRequest,
  type SeenRequest,
  type SeenResponse,
  type SendMessageRequest,
  type SendMessageResponse,
} from "@satchel/shared";
import { accountKnown } from "./account-known";
import { API_BASE, REQUEST_TIMEOUT_MS } from "./base";
import { ApiError, NetworkError, SignedOut, Unavailable } from "./errors";
import { sessionEnded } from "./ward";

export { API_BASE } from "./base";
export { ApiError, NetworkError, SignedOut, Unavailable } from "./errors";

export interface CallOptions {
  signal?: AbortSignal;
}

export type MessagesQueryInput = (typeof routes.listMessages.query)["_zod"]["input"];

export type AuthEvent = "signed-out" | "other-account";

const authListeners = new Set<(event: AuthEvent) => void>();

export function onAuthEvent(listener: (event: AuthEvent) => void): () => void {
  authListeners.add(listener);
  return () => {
    authListeners.delete(listener);
  };
}

function emit(event: AuthEvent): void {
  for (const listener of authListeners) listener(event);
}

let pageAccount: string | null = null;

/** Whom the auth gate has let in, by the account's id, or null for nobody. Every request made from then on names it. */
export function setPageAccount(id: string | null): void {
  pageAccount = id;
}

/** The question whose cookie the browser sends, so the one request here that names nobody and waits for no answer. */
export function getMe(options?: CallOptions): Promise<MeResponse> {
  return call(routes.me, {}, options);
}

export function listPeople(options?: CallOptions): Promise<PeopleResponse> {
  return call(routes.listPeople, {}, options);
}

export function createConversation(
  body: CreateConversationRequest,
  options?: CallOptions,
): Promise<CreateConversationResponse> {
  return call(routes.createConversation, { body }, options);
}

export function listConversations(options?: CallOptions): Promise<ConversationsResponse> {
  return call(routes.listConversations, {}, options);
}

export function listMessages(
  conversationId: string,
  query: MessagesQueryInput = {},
  options?: CallOptions,
): Promise<MessagesResponse> {
  return call(routes.listMessages, { id: conversationId, query }, options);
}

export function sendMessage(
  conversationId: string,
  body: SendMessageRequest,
  options?: CallOptions,
): Promise<SendMessageResponse> {
  return call(routes.sendMessage, { id: conversationId, body }, options);
}

export function markSeen(conversationId: string, body: SeenRequest, options?: CallOptions): Promise<SeenResponse> {
  return call(routes.markSeen, { id: conversationId, body }, options);
}

export function listClaudeTokens(options?: CallOptions): Promise<ClaudeTokensResponse> {
  return call(routes.listClaudeTokens, {}, options);
}

export function createClaudeToken(options?: CallOptions): Promise<CreateClaudeTokenResponse> {
  return call(routes.createClaudeToken, {}, options);
}

export function revokeClaudeToken(tokenId: string, options?: CallOptions): Promise<RevokeClaudeTokenResponse> {
  return call(routes.revokeClaudeToken, { id: tokenId }, options);
}

export function getPushKey(options?: CallOptions): Promise<PushKeyResponse> {
  return call(routes.pushKey, {}, options);
}

export function savePushSubscription(
  body: SavePushSubscriptionRequest,
  options?: CallOptions,
): Promise<PushOkResponse> {
  return call(routes.savePushSubscription, { body }, options);
}

export function deletePushSubscription(endpoint: string, options?: CallOptions): Promise<PushOkResponse> {
  return call(routes.deletePushSubscription, { body: { endpoint } }, options);
}

interface ResponseSchema<T> {
  safeParse(data: unknown): { success: true; data: T } | { success: false };
}

interface CallRoute<T> {
  method: HttpMethod;
  path: string;
  response: ResponseSchema<T>;
}

interface CallParts {
  id?: string;
  query?: Record<string, string | number | undefined>;
  body?: unknown;
}

export function urlFor(path: string, parts: Pick<CallParts, "id" | "query"> = {}): string {
  const filled = path.replace(":id", () => {
    if (parts.id === undefined || parts.id === "") throw new Error(`${path} needs an id`);
    return encodeURIComponent(parts.id);
  });
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(parts.query ?? {})) {
    if (value !== undefined) search.set(key, String(value));
  }
  const query = search.toString();
  return `${API_BASE}${filled}${query ? `?${query}` : ""}`;
}

async function call<T>(route: CallRoute<T>, parts: CallParts, options: CallOptions = {}): Promise<T> {
  const url = urlFor(route.path, parts);
  const headers: Record<string, string> = { accept: "application/json" };
  const signal = options.signal ?? AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const init: RequestInit = { method: route.method, credentials: "same-origin", headers, signal };
  if (parts.body !== undefined) {
    headers["content-type"] = "application/json";
    init.body = JSON.stringify(parts.body);
  }

  if (route.path !== routes.me.path) {
    // Before the wait, which can outlast the page the request was made on.
    if (pageAccount !== null) headers[ACCOUNT_HEADER] = pageAccount;
    const wait = accountKnown();
    if (wait !== undefined) await wait.catch(rethrowUnasked);
  }
  const response = await send(url, init, options.signal);
  if (response.status !== 401) return read(route.response, response, signal).catch(rethrowOtherAccount);

  emit("signed-out");
  sessionEnded();
  throw new SignedOut();
}

/** The request itself never went out, so a refused question must not read as the server's no to it. */
function rethrowUnasked(error: unknown): never {
  throw error instanceof ApiError && error.status >= 400 && error.status < 500 ? new NetworkError(error) : error;
}

/** The server did nothing, so this too reads as a request that never went out. The page then asks who is signed in. */
function rethrowOtherAccount(error: unknown): never {
  if (!(error instanceof ApiError && error.code === "other_account")) throw error;
  emit("other-account");
  sessionEnded();
  throw new NetworkError(error);
}

async function send(url: string, init: RequestInit, signal: AbortSignal | undefined): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (error) {
    // The caller's own signal. The app's time limit ran out like any other lost connection.
    if (signal?.aborted) throw signal.reason ?? error;
    throw new NetworkError(error);
  }
}

/**
 * The whole answer, or undefined when it isn't JSON. One that breaks off is no answer: nobody knows what the server
 * did. Some browsers hand over the part that came as if it were all.
 */
async function wholeBody(response: Response, signal: AbortSignal): Promise<unknown> {
  try {
    const text = await response.text();
    return response.headers.get("content-type")?.includes("json") ? (JSON.parse(text) as unknown) : undefined;
  } catch (error) {
    throw new NetworkError(signal.aborted ? signal.reason : error);
  }
}

async function read<T>(schema: ResponseSchema<T>, response: Response, signal: AbortSignal): Promise<T> {
  const body = await wholeBody(response, signal);

  if (response.ok) {
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      throw new ApiError(response.status, null, "Satchel sent an answer this app doesn't understand. Reload the page.");
    }
    return parsed.data;
  }

  const failure = errorResponseSchema.safeParse(body);
  if (!failure.success) {
    throw new ApiError(response.status, null, "Satchel isn't answering right now.");
  }
  const { code, message } = failure.data.error;
  if (code === "unavailable") throw new Unavailable(response.status, message);
  throw new ApiError(response.status, code, message);
}
