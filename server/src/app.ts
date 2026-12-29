import { serializerCompiler, validatorCompiler } from "@fastify/type-provider-zod";
import fastifyWebsocket from "@fastify/websocket";
import Fastify, { type FastifyInstance, type FastifyServerOptions } from "fastify";
import type { WardClient } from "../vendor/ward/ward-auth.js";
import type { VapidKeys } from "./config.js";
import type { Db } from "./db/open.js";
import type { Store } from "./db/store.js";
import { claudeRoutes } from "./features/claude/index.js";
import { conversationRoutes } from "./features/conversations/index.js";
import { healthRoutes } from "./features/health/index.js";
import {
  LIVE_CLOSE_TIMEOUT_MS,
  LIVE_MAX_PAYLOAD_BYTES,
  closeLiveSockets,
  createHub,
  createLivePublisher,
  liveRoutes,
  type LivePublisher,
} from "./features/live/index.js";
import { meRoutes } from "./features/me/index.js";
import {
  createPushNotifier,
  createSessionCheck,
  pushOff,
  pushRoutes,
  webPushSender,
  withPushesEndedAtWard,
  type PushNotifier,
  type SendPush,
} from "./features/push/index.js";
import { tokenRoutes } from "./features/tokens/index.js";
import type { Clock } from "./lib/clock.js";
import type { LocalAccounts } from "./plugins/auth/guard.js";
import { authPlugin } from "./plugins/auth/index.js";
import { errors } from "./plugins/errors.js";
import { jsonBody } from "./plugins/json-body.js";

export const AUTH_ROUTE_PREFIX = "/auth";

export const BODY_LIMIT_BYTES = 64 * 1024;

export const REDACTED_LOG_PATHS = [
  "req.headers.authorization",
  "req.headers.cookie",
  "headers.authorization",
  "headers.cookie",
  "*.headers.authorization",
  "*.headers.cookie",
];

export interface LogOptions {
  level?: string;
  stream?: { write(line: string): void };
}

export interface PushOptions {
  vapid: VapidKeys;
  send?: SendPush;
}

export const SESSION_COOKIE = "satchel_session";

export type ServerOptions = Pick<
  FastifyServerOptions,
  "trustProxy" | "connectionTimeout" | "requestTimeout" | "keepAliveTimeout"
>;

export interface AppDeps {
  store: Store;
  accounts: LocalAccounts;
  db?: Db;
  ward?: WardClient;
  publicOrigin: string;
  apiPrefix: string;
  webBase: string;
  trustedProxies?: readonly string[];
  clock: Clock;
  push?: PushOptions;
  liveRecheckMs?: number;
  logger?: boolean | LogOptions;
  server?: ServerOptions;
}

export interface RouteDeps {
  store: Store;
  clock: Clock;
  live: LivePublisher;
  push: PushNotifier;
}

function loggerOptions(logger: AppDeps["logger"]): FastifyServerOptions["logger"] {
  const setting = logger ?? true;
  if (setting === false) return false;
  const options = setting === true ? {} : setting;
  return {
    level: options.level ?? "info",
    redact: { paths: REDACTED_LOG_PATHS, censor: "[redacted]" },
    ...(options.stream ? { stream: options.stream } : {}),
  };
}

export async function buildApp({
  store,
  accounts,
  db,
  ward: wardClient,
  publicOrigin,
  apiPrefix,
  webBase,
  trustedProxies = [],
  clock,
  push: pushOptions,
  liveRecheckMs,
  logger,
  server,
}: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({ ...server, logger: loggerOptions(logger), bodyLimit: BODY_LIMIT_BYTES });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  const ward = wardClient && withPushesEndedAtWard(wardClient, store);

  // Before the requests under way have ended, so no notification waits for Ward as long as they do.
  const closing = new AbortController();
  app.addHook("preClose", (done) => {
    closing.abort(new Error("the server is closing"));
    done();
  });

  await app.register(errors);
  await app.register(jsonBody);
  await app.register(authPlugin, {
    store,
    accounts,
    ...(ward ? { ward } : {}),
    publicOrigin,
    apiPrefix,
    webBase,
    trustedProxies,
    cookieName: SESSION_COOKIE,
    routePrefix: AUTH_ROUTE_PREFIX,
  });

  await app.register(fastifyWebsocket, {
    options: { maxPayload: LIVE_MAX_PAYLOAD_BYTES, closeTimeout: LIVE_CLOSE_TIMEOUT_MS },
    preClose(done) {
      closeLiveSockets(this.websocketServer);
      done();
    },
  });

  const hub = createHub(app.log);
  const push = pushOptions
    ? createPushNotifier({
        store,
        checkSession: createSessionCheck({
          store,
          accounts,
          ...(ward ? { ward } : {}),
          clock,
          log: app.log,
          closing: closing.signal,
        }),
        publicKey: pushOptions.vapid.publicKey,
        send: pushOptions.send ?? webPushSender(pushOptions.vapid),
        log: app.log,
      })
    : pushOff;
  app.addHook("onClose", async () => {
    await push.whenIdle();
    db?.close();
  });
  const deps: RouteDeps = { store, clock, live: createLivePublisher({ hub, store, log: app.log }), push };
  await app.register(healthRoutes);
  await app.register(meRoutes);
  await app.register(conversationRoutes, deps);
  await app.register(tokenRoutes, deps);
  await app.register(pushRoutes, deps);
  await app.register(claudeRoutes, deps);
  await app.register(liveRoutes, {
    hub,
    sessionUrl: `${AUTH_ROUTE_PREFIX}/session`,
    ...(liveRecheckMs ? { recheckMs: liveRecheckMs } : {}),
  });

  return app;
}
