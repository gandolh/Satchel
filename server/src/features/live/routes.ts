import { LIVE_PATH } from "@satchel/shared";
import type { FastifyPluginAsync } from "fastify";
import { sendError } from "../../plugins/errors.js";
import type { Hub } from "./hub.js";
import { LIVE_RECHECK_MS, serveLiveSocket, type LiveConnection } from "./socket.js";
import { signedIn } from "../../plugins/auth/guard.js";

export interface LiveRouteDeps {
  hub: Hub;
  sessionUrl: string;
  pingIntervalMs?: number;
  recheckMs?: number;
}

export const liveRoutes: FastifyPluginAsync<LiveRouteDeps> = async (
  app,
  { hub, sessionUrl, pingIntervalMs, recheckMs = LIVE_RECHECK_MS },
) => {
  app.route({
    method: "GET",
    url: LIVE_PATH,
    handler: (_request, reply) => sendError(reply, "invalid_request", "Open /api/live as a WebSocket."),
    wsHandler: (socket, request) => {
      const { subject } = signedIn(request);
      const cookie = request.headers.cookie ?? "";
      serveLiveSocket(socket as LiveConnection, {
        subject,
        hub,
        pingIntervalMs,
        recheckMs,
        log: request.log,
        async stillSignedIn() {
          const answer = await app.inject({ method: "GET", url: sessionUrl, headers: { cookie } });
          if (answer.statusCode !== 200) return false;
          const body = answer.json<{ user?: unknown }>();
          return body.user !== null && body.user !== undefined;
        },
      });
    },
  });
};
