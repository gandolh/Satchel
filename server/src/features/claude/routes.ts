import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { CLAUDE_MEMBER, routes } from "@satchel/shared";
import type { FastifyRequest } from "fastify";
import type { ResolvedClaudeToken, Store } from "../../db/store.js";
import { sendError } from "../../plugins/errors.js";
import type { LivePublisher } from "../live/index.js";
import type { PushNotifier } from "../push/index.js";

export const UNKNOWN_CLAUDE_TOKEN_MESSAGE =
  "Unknown or revoked Claude token. Create a new one in Satchel under Settings → Connect Claude.";

// `Authorization: Bearer <token>`. The scheme is case-insensitive (RFC 7235).
const BEARER = /^Bearer +(\S+) *$/i;

declare module "fastify" {
  interface FastifyRequest {
    claudeToken: ResolvedClaudeToken | null;
  }
}

function claudeToken(request: FastifyRequest): ResolvedClaudeToken {
  if (!request.claudeToken) {
    throw new Error("claudeToken() was called on a route the bearer hook does not cover");
  }
  return request.claudeToken;
}

export interface ClaudeRoutesOptions {
  store: Store;
  live: LivePublisher;
  push: PushNotifier;
}

export const claudeRoutes: FastifyPluginAsyncZod<ClaudeRoutesOptions> = async (app, { store, live, push }) => {
  app.decorateRequest("claudeToken", null);

  app.addHook("onRequest", async (request, reply) => {
    const header = request.headers.authorization;
    const token = typeof header === "string" ? BEARER.exec(header)?.[1] : undefined;
    const resolved = token === undefined ? null : store.resolveClaudeToken(token);
    if (resolved === null) {
      reply.header("www-authenticate", "Bearer");
      return sendError(reply, "unauthorized", UNKNOWN_CLAUDE_TOKEN_MESSAGE);
    }
    request.claudeToken = resolved;
  });

  app.get(routes.claudeUnread.path, { schema: { response: { 200: routes.claudeUnread.response } } }, (request) => {
    const { conversationId } = claudeToken(request);
    const seenUpTo = store.seenUpTo(conversationId, CLAUDE_MEMBER);
    const messages = store
      .unreadFor(conversationId, CLAUDE_MEMBER)
      .map(({ seq, sentAt, text }) => ({ seq, sentAt, text }));
    return { seenUpTo, messages };
  });

  app.post(
    routes.claudeSeen.path,
    { schema: { body: routes.claudeSeen.body, response: { 200: routes.claudeSeen.response } } },
    (request) => {
      const { conversationId } = claudeToken(request);
      const { upTo } = request.body;
      const before = store.seenUpTo(conversationId, CLAUDE_MEMBER);
      const seenUpTo = store.markSeen(conversationId, CLAUDE_MEMBER, upTo);
      if (seenUpTo !== before) live.seenMoved(conversationId, CLAUDE_MEMBER);
      return { seenUpTo };
    },
  );

  app.get(
    routes.claudeMessages.path,
    { schema: { querystring: routes.claudeMessages.query, response: { 200: routes.claudeMessages.response } } },
    (request) => {
      const { conversationId } = claudeToken(request);
      const { after, since, limit } = request.query;
      const seenUpTo = store.seenUpTo(conversationId, CLAUDE_MEMBER);
      const { messages, older } =
        after === undefined && since === undefined
          ? store.newestMessages(conversationId, limit)
          : { messages: store.listMessages(conversationId, { after, since, limit }), older: false };
      return {
        messages: messages.map(({ seq, sentAt, text, sender }) => ({
          seq,
          sentAt,
          text,
          seen: seq <= seenUpTo,
          fromClaude: sender === CLAUDE_MEMBER,
        })),
        older,
      };
    },
  );

  app.post(
    routes.claudeReply.path,
    {
      schema: {
        body: routes.claudeReply.body,
        response: { 200: routes.claudeReply.response, 201: routes.claudeReply.response },
      },
    },
    (request, reply) => {
      const { conversationId } = claudeToken(request);
      const { clientId, text } = request.body;
      const { message, created } = store.appendMessage({
        conversationId,
        sender: CLAUDE_MEMBER,
        clientId,
        text,
        markSenderSeen: false,
      });
      if (created) {
        live.messageStored(message);
        push.messageStored(message);
      }
      void reply.code(created ? 201 : 200);
      return { message: { seq: message.seq, sentAt: message.sentAt, text: message.text } };
    },
  );
};
