import {
  serializerCompiler,
  validatorCompiler,
  type FastifyPluginAsyncZod,
  type ZodTypeProvider,
} from "@fastify/type-provider-zod";
import Fastify, { type FastifySchema } from "fastify";

export async function routeSchemas<Options extends Record<string, unknown>>(
  plugin: FastifyPluginAsyncZod<Options>,
  options: Options,
): Promise<Record<string, FastifySchema>> {
  const app = Fastify().withTypeProvider<ZodTypeProvider>();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  const schemas: Record<string, FastifySchema> = {};
  app.addHook("onRoute", (route) => {
    if (route.schema === undefined) return;
    const { params, querystring, body, headers, response } = route.schema;
    const declared = Object.fromEntries(
      Object.entries({ params, querystring, body, headers, response }).filter(([, part]) => part !== undefined),
    );
    for (const method of [route.method].flat()) if (method !== "HEAD") schemas[`${method} ${route.url}`] = declared;
  });
  await app.register(plugin, options);
  await app.ready();
  await app.close();
  return schemas;
}
