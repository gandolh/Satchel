import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { routes } from "@satchel/shared";
import type { FastifyRequest } from "fastify";
import type { PushSession, Store } from "../../db/store.js";
import { ApiError } from "../../lib/api-error.js";
import { signedIn } from "../../plugins/auth/guard.js";
import type { PushNotifier } from "./notifier.js";

export interface PushRoutesOptions {
  store: Store;
  push: PushNotifier;
}

function sessionOf(request: FastifyRequest): PushSession {
  if (request.auth === null) throw new Error("sessionOf() was called on a route the session guard does not cover");
  const { idHash, expiresAt, wardSid } = request.auth.session;
  return { idHash, expiresAt, wardSid };
}

export const pushRoutes: FastifyPluginAsyncZod<PushRoutesOptions> = async (app, { store, push }) => {
  const pushOff = () => new ApiError("not_found", "Push notifications are off on this server.");

  app.get(routes.pushKey.path, { schema: { response: { 200: routes.pushKey.response } } }, (request) => {
    signedIn(request);
    if (push.publicKey === null) throw pushOff();
    return { publicKey: push.publicKey };
  });

  app.post(
    routes.savePushSubscription.path,
    {
      schema: {
        body: routes.savePushSubscription.body,
        response: { 200: routes.savePushSubscription.response, 201: routes.savePushSubscription.response },
      },
    },
    (request, reply) => {
      const { subject } = signedIn(request);
      if (push.publicKey === null) throw pushOff();
      const { endpoint, keys } = request.body;
      const { created } = store.savePushSubscription(subject, {
        endpoint,
        p256dh: keys.p256dh,
        auth: keys.auth,
        session: sessionOf(request),
      });
      void reply.code(created ? 201 : 200);
      return { ok: true as const };
    },
  );

  app.delete(
    routes.deletePushSubscription.path,
    {
      schema: {
        body: routes.deletePushSubscription.body,
        response: { 200: routes.deletePushSubscription.response },
      },
    },
    (request) => {
      const { subject } = signedIn(request);
      store.deletePushSubscription(subject, request.body.endpoint);
      return { ok: true as const };
    },
  );
};
