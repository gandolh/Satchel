import { z } from "zod";
import { PAGE_LIMIT_DEFAULT, PAGE_LIMIT_MAX } from "./limits.js";
import { conversationSummarySchema, messageSchema, messageTextSchema, personSchema } from "./model.js";

const timestamp = z.iso.datetime();
const id = z.string().min(1);
const seq = z.number().int().positive();
const seqOrZero = z.number().int().nonnegative();
const after = z.coerce.number<number>().int().nonnegative().optional();
const before = z.coerce.number<number>().int().min(1).optional();
const limit = z.coerce.number<number>().int().min(1).max(PAGE_LIMIT_MAX).default(PAGE_LIMIT_DEFAULT);

const since = z
  .union([z.iso.datetime({ offset: true }), z.iso.date()])
  .transform((value) => new Date(value).toISOString());

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type RouteAuth = "none" | "ward" | "claude";

export interface Route {
  method: HttpMethod;
  path: string;
  auth: RouteAuth;
  params?: z.ZodType;
  query?: z.ZodType;
  body?: z.ZodType;
  response: z.ZodType;
}

export const ERROR_CODES = [
  "unauthorized",
  "forbidden",
  "not_found",
  "invalid_request",
  "client_id_conflict",
  "other_account",
  "unavailable",
  "internal",
] as const;
export const errorCodeSchema = z.enum(ERROR_CODES);
export type ErrorCode = z.infer<typeof errorCodeSchema>;

export const ERROR_STATUS = {
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  invalid_request: 400,
  client_id_conflict: 409,
  other_account: 409,
  unavailable: 503,
  internal: 500,
} as const satisfies Record<ErrorCode, number>;

/**
 * The header in which a page names the account it is drawn for, by its id. When the session is another account's, the
 * server answers `other_account` and does nothing. A request without it goes by the session alone.
 */
export const ACCOUNT_HEADER = "x-satchel-account";

export const errorResponseSchema = z.object({
  error: z.object({ code: errorCodeSchema, message: z.string() }),
});
export type ErrorResponse = z.infer<typeof errorResponseSchema>;

export function apiError(code: ErrorCode, message: string): ErrorResponse {
  return { error: { code, message } };
}

export const healthResponseSchema = z.object({ ok: z.literal(true) });
export type HealthResponse = z.infer<typeof healthResponseSchema>;

export const meResponseSchema = z.object({
  subject: id,
  displayName: z.string(),
  inboxId: id.nullable(),
});
export type MeResponse = z.infer<typeof meResponseSchema>;

export const conversationsResponseSchema = z.object({
  conversations: z.array(conversationSummarySchema),
});
export type ConversationsResponse = z.infer<typeof conversationsResponseSchema>;

export const peopleResponseSchema = z.object({ people: z.array(personSchema) });
export type PeopleResponse = z.infer<typeof peopleResponseSchema>;

export const GROUP_TITLE_MAX_LENGTH = 80;
export const GROUP_MEMBERS_MIN = 2;
export const GROUP_MEMBERS_MAX = 20;

const requiredSubject = (message: string) => z.string({ error: message }).min(1, message);

export const createDirectRequestSchema = z.object({
  kind: z.literal("direct"),
  with: requiredSubject("Say who the chat is with."),
});

export const createGroupRequestSchema = z.object({
  kind: z.literal("group"),
  title: z
    .string({ error: "A group needs a title." })
    .trim()
    .min(1, "A group needs a title.")
    .max(GROUP_TITLE_MAX_LENGTH, `A group title can be at most ${GROUP_TITLE_MAX_LENGTH} characters.`),
  members: z
    .array(requiredSubject("Each member must be a subject."), { error: "A group needs a list of members." })
    .min(GROUP_MEMBERS_MIN, `A group needs at least ${GROUP_MEMBERS_MIN} other members.`)
    .max(GROUP_MEMBERS_MAX, `A group can have at most ${GROUP_MEMBERS_MAX} other members.`)
    .refine((members) => new Set(members).size === members.length, "Each member can be listed only once."),
});

export const createConversationRequestSchema = z.discriminatedUnion(
  "kind",
  [createDirectRequestSchema, createGroupRequestSchema],
  { error: 'kind must be "direct" or "group".' },
);
export type CreateConversationRequest = z.infer<typeof createConversationRequestSchema>;

export const createConversationResponseSchema = z.object({ conversation: conversationSummarySchema });
export type CreateConversationResponse = z.infer<typeof createConversationResponseSchema>;

export const conversationParamsSchema = z.object({ id });
export type ConversationParams = z.infer<typeof conversationParamsSchema>;

/** No `after` asks for the newest messages. `before` asks for the last ones below that `seq`, and counts when both are sent. */
export const messagesQuerySchema = z.object({ after, before, limit });
export type MessagesQuery = z.infer<typeof messagesQuerySchema>;

export const messagesResponseSchema = z.object({
  conversation: conversationSummarySchema,
  messages: z.array(messageSchema),
  latestSeq: seqOrZero,
  /** Sent when the newest messages or the ones before one were asked for: there are some before these. */
  older: z.boolean().optional(),
});
export type MessagesResponse = z.infer<typeof messagesResponseSchema>;

export const sendMessageRequestSchema = z.object({
  clientId: z.uuid(),
  text: messageTextSchema,
});
export type SendMessageRequest = z.infer<typeof sendMessageRequestSchema>;

export const sendMessageResponseSchema = z.object({ message: messageSchema });
export type SendMessageResponse = z.infer<typeof sendMessageResponseSchema>;

export const seenRequestSchema = z.object({ upTo: seqOrZero });
export type SeenRequest = z.infer<typeof seenRequestSchema>;

export const seenResponseSchema = z.object({ seenUpTo: seqOrZero });
export type SeenResponse = z.infer<typeof seenResponseSchema>;

export const claudeTokenSummarySchema = z.strictObject({
  id,
  createdAt: timestamp,
  lastUsedAt: timestamp.nullable(),
  revokedAt: timestamp.nullable(),
});
export type ClaudeTokenSummary = z.infer<typeof claudeTokenSummarySchema>;

export const claudeTokensResponseSchema = z.strictObject({
  tokens: z.array(claudeTokenSummarySchema),
});
export type ClaudeTokensResponse = z.infer<typeof claudeTokensResponseSchema>;

export const createClaudeTokenResponseSchema = z.object({
  id,
  token: z.string().regex(/^stl_[A-Za-z0-9_-]+$/),
  createdAt: timestamp,
});
export type CreateClaudeTokenResponse = z.infer<typeof createClaudeTokenResponseSchema>;

export const claudeTokenParamsSchema = z.object({ id });
export type ClaudeTokenParams = z.infer<typeof claudeTokenParamsSchema>;

export const revokeClaudeTokenResponseSchema = z.object({ id, revokedAt: timestamp });
export type RevokeClaudeTokenResponse = z.infer<typeof revokeClaudeTokenResponseSchema>;

export const claudeUnreadMessageSchema = z.strictObject({
  seq,
  sentAt: timestamp,
  text: z.string(),
});
export type ClaudeUnreadMessage = z.infer<typeof claudeUnreadMessageSchema>;

export const claudeUnreadResponseSchema = z.strictObject({
  seenUpTo: seqOrZero,
  messages: z.array(claudeUnreadMessageSchema),
});
export type ClaudeUnreadResponse = z.infer<typeof claudeUnreadResponseSchema>;

/** No `after` and no `since` asks for the newest messages, so a missing `after` isn't a 0 here. */
export const claudeMessagesQuerySchema = z.object({
  after: z.coerce.number<number>().int().nonnegative().optional(),
  since: since.optional(),
  limit,
});
export type ClaudeMessagesQuery = z.infer<typeof claudeMessagesQuerySchema>;

export const claudeHistoryMessageSchema = z.strictObject({
  seq,
  sentAt: timestamp,
  text: z.string(),
  seen: z.boolean(),
  fromClaude: z.boolean(),
});
export type ClaudeHistoryMessage = z.infer<typeof claudeHistoryMessageSchema>;

/** `older`: the newest messages were asked for and there are some before them. An older server doesn't send it. */
export const claudeMessagesResponseSchema = z.strictObject({
  messages: z.array(claudeHistoryMessageSchema),
  older: z.boolean().optional(),
});
export type ClaudeMessagesResponse = z.infer<typeof claudeMessagesResponseSchema>;

export const claudeReplyResponseSchema = z.strictObject({
  message: claudeUnreadMessageSchema,
});
export type ClaudeReplyResponse = z.infer<typeof claudeReplyResponseSchema>;

export const LIVE_PATH = "/api/live";

export const LIVE_CLOSE_SESSION_EXPIRED = 4001;

export const LIVE_CLOSE_TOO_MANY_SOCKETS = 4002;

/** What the server sends while a live connection is quiet, so a page can tell it from a dead one. Not a live event. */
export const LIVE_BEAT = JSON.stringify({ type: "beat" });

export const liveMessageEventSchema = z.object({
  type: z.literal("message"),
  conversationId: id,
  message: messageSchema,
});

export const liveSeenEventSchema = z.object({
  type: z.literal("seen"),
  conversationId: id,
  member: id,
  seenUpTo: seqOrZero,
  seenAt: timestamp,
});

export const liveConversationEventSchema = z.object({
  type: z.literal("conversation"),
  conversation: conversationSummarySchema,
});

export const liveEventSchema = z.discriminatedUnion("type", [
  liveMessageEventSchema,
  liveSeenEventSchema,
  liveConversationEventSchema,
]);
export type LiveEvent = z.infer<typeof liveEventSchema>;
export type LiveMessageEvent = z.infer<typeof liveMessageEventSchema>;
export type LiveSeenEvent = z.infer<typeof liveSeenEventSchema>;
export type LiveConversationEvent = z.infer<typeof liveConversationEventSchema>;

export const PUSH_ENDPOINT_MAX_LENGTH = 2048;
export const PUSH_BODY_MAX_LENGTH = 120;

const IPV4_HOST = /^\d{1,3}(\.\d{1,3}){3}$/;

export function isPushEndpoint(value: string): boolean {
  if (value.length > PUSH_ENDPOINT_MAX_LENGTH || !URL.canParse(value)) return false;
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username !== "" || url.password !== "") return false;
  const host = url.hostname.toLowerCase().replace(/\.+$/, "");
  if (host.startsWith("[") || IPV4_HOST.test(host) || !host.includes(".")) return false;
  return (
    host !== "localhost" && !host.endsWith(".localhost") && !host.endsWith(".local") && !host.endsWith(".internal")
  );
}

const pushEndpointSchema = z
  .string({ error: "A push subscription needs an endpoint." })
  .refine(isPushEndpoint, "A push subscription's endpoint must be a push service's https URL.");

const base64url = /^[A-Za-z0-9_-]+={0,2}$/;
const pushKeysSchema = z.object(
  {
    p256dh: z
      .string()
      .regex(base64url, "keys.p256dh must be base64url.")
      .refine((value) => value.replace(/=+$/, "").length === 87, "keys.p256dh must be a 65-byte P-256 key."),
    auth: z
      .string()
      .regex(base64url, "keys.auth must be base64url.")
      .refine(
        (value) => value.replace(/=+$/, "").length >= 22 && value.length <= 64,
        "keys.auth must be 16 bytes or more.",
      ),
  },
  { error: "A push subscription needs keys.p256dh and keys.auth." },
);

export const pushKeyResponseSchema = z.object({ publicKey: z.string().min(1) });
export type PushKeyResponse = z.infer<typeof pushKeyResponseSchema>;

export const savePushSubscriptionRequestSchema = z.object({
  endpoint: pushEndpointSchema,
  expirationTime: z.number().nullable().optional(),
  keys: pushKeysSchema,
});
export type SavePushSubscriptionRequest = z.infer<typeof savePushSubscriptionRequestSchema>;

export const deletePushSubscriptionRequestSchema = z.object({ endpoint: pushEndpointSchema });
export type DeletePushSubscriptionRequest = z.infer<typeof deletePushSubscriptionRequestSchema>;

export const pushOkResponseSchema = z.object({ ok: z.literal(true) });
export type PushOkResponse = z.infer<typeof pushOkResponseSchema>;

export interface PushPayload {
  conversationId: string;
  title: string;
  body: string;
}

/** The last push to a device whose session Ward ended. It says nothing about any chat. */
export interface SignInAgainPush {
  kind: "sign-in-again";
}

export const routes = {
  health: {
    method: "GET",
    path: "/api/health",
    auth: "none",
    response: healthResponseSchema,
  },
  me: {
    method: "GET",
    path: "/api/me",
    auth: "ward",
    response: meResponseSchema,
  },
  listConversations: {
    method: "GET",
    path: "/api/conversations",
    auth: "ward",
    response: conversationsResponseSchema,
  },
  createConversation: {
    method: "POST",
    path: "/api/conversations",
    auth: "ward",
    body: createConversationRequestSchema,
    response: createConversationResponseSchema,
  },
  listPeople: {
    method: "GET",
    path: "/api/people",
    auth: "ward",
    response: peopleResponseSchema,
  },
  listMessages: {
    method: "GET",
    path: "/api/conversations/:id/messages",
    auth: "ward",
    params: conversationParamsSchema,
    query: messagesQuerySchema,
    response: messagesResponseSchema,
  },
  sendMessage: {
    method: "POST",
    path: "/api/conversations/:id/messages",
    auth: "ward",
    params: conversationParamsSchema,
    body: sendMessageRequestSchema,
    response: sendMessageResponseSchema,
  },
  markSeen: {
    method: "POST",
    path: "/api/conversations/:id/seen",
    auth: "ward",
    params: conversationParamsSchema,
    body: seenRequestSchema,
    response: seenResponseSchema,
  },
  listClaudeTokens: {
    method: "GET",
    path: "/api/claude-tokens",
    auth: "ward",
    response: claudeTokensResponseSchema,
  },
  createClaudeToken: {
    method: "POST",
    path: "/api/claude-tokens",
    auth: "ward",
    response: createClaudeTokenResponseSchema,
  },
  revokeClaudeToken: {
    method: "POST",
    path: "/api/claude-tokens/:id/revoke",
    auth: "ward",
    params: claudeTokenParamsSchema,
    response: revokeClaudeTokenResponseSchema,
  },
  pushKey: {
    method: "GET",
    path: "/api/push/key",
    auth: "ward",
    response: pushKeyResponseSchema,
  },
  savePushSubscription: {
    method: "POST",
    path: "/api/push/subscriptions",
    auth: "ward",
    body: savePushSubscriptionRequestSchema,
    response: pushOkResponseSchema,
  },
  deletePushSubscription: {
    method: "DELETE",
    path: "/api/push/subscriptions",
    auth: "ward",
    body: deletePushSubscriptionRequestSchema,
    response: pushOkResponseSchema,
  },
  claudeUnread: {
    method: "GET",
    path: "/claude/unread",
    auth: "claude",
    response: claudeUnreadResponseSchema,
  },
  claudeSeen: {
    method: "POST",
    path: "/claude/seen",
    auth: "claude",
    body: seenRequestSchema,
    response: seenResponseSchema,
  },
  claudeMessages: {
    method: "GET",
    path: "/claude/messages",
    auth: "claude",
    query: claudeMessagesQuerySchema,
    response: claudeMessagesResponseSchema,
  },
  claudeReply: {
    method: "POST",
    path: "/claude/messages",
    auth: "claude",
    body: sendMessageRequestSchema,
    response: claudeReplyResponseSchema,
  },
} as const satisfies Record<string, Route>;

export type RouteName = keyof typeof routes;
