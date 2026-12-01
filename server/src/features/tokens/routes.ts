import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { routes } from "@satchel/shared";
import type { Store } from "../../db/store.js";
import { ApiError } from "../../lib/api-error.js";
import { requireOwner } from "../../plugins/auth/guard.js";

export const OWNER_ONLY_MESSAGE = "Only Satchel's owner can connect Claude.";

export interface TokenRoutesOptions {
  store: Store;
}

export const tokenRoutes: FastifyPluginAsyncZod<TokenRoutesOptions> = async (app, { store }) => {
  app.get(
    routes.listClaudeTokens.path,
    { schema: { response: { 200: routes.listClaudeTokens.response } } },
    (request) => {
      const { subject } = requireOwner(request, OWNER_ONLY_MESSAGE);
      return { tokens: store.listClaudeTokens(subject) };
    },
  );

  app.post(
    routes.createClaudeToken.path,
    { schema: { response: { 201: routes.createClaudeToken.response } } },
    (request, reply) => {
      const { subject } = requireOwner(request, OWNER_ONLY_MESSAGE);
      void reply.code(201).header("cache-control", "no-store");
      return store.createClaudeToken(subject);
    },
  );

  app.post(
    routes.revokeClaudeToken.path,
    { schema: { params: routes.revokeClaudeToken.params, response: { 200: routes.revokeClaudeToken.response } } },
    (request) => {
      const { subject } = requireOwner(request, OWNER_ONLY_MESSAGE);
      const revoked = store.revokeClaudeToken(subject, request.params.id);
      if (revoked === null) throw new ApiError("not_found", "No such Claude token.");
      return revoked;
    },
  );
};
