import type { FastifyInstance, FastifyRequest } from "fastify";
import { sendError } from "../errors.js";

export function isWebSocketUpgrade(request: FastifyRequest): boolean {
  return request.headers.upgrade?.toLowerCase() === "websocket";
}

export function registerUpgradeChecks(app: FastifyInstance, publicOrigin: string): void {
  app.addHook("onRequest", async (request, reply) => {
    if (!isWebSocketUpgrade(request)) return;
    void reply.header("connection", "close");
    if (request.headers.origin === publicOrigin) return;
    request.log.warn({ url: request.url, origin: request.headers.origin ?? null }, "cross-origin websocket refused");
    return sendError(reply, "forbidden", "Satchel only opens live updates for its own pages.");
  });

  app.addHook("onResponse", async (request) => {
    if (isWebSocketUpgrade(request)) request.raw.socket.destroy();
  });
}
