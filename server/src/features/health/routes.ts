import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { routes } from "@satchel/shared";

export const healthRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(routes.health.path, { schema: { response: { 200: routes.health.response } } }, () => ({
    ok: true as const,
  }));
};
