import type { FastifyPluginAsync } from "fastify";
import fp from "fastify-plugin";

const jsonBodyParser: FastifyPluginAsync = async (app) => {
  const parseJson = app.getDefaultJsonParser("error", "error");
  app.removeContentTypeParser("application/json");
  app.addContentTypeParser("application/json", { parseAs: "string" }, (request, body, done) => {
    if (body === "") {
      done(null, undefined);
      return;
    }
    void parseJson(request, body as string, done);
  });
};

export const jsonBody = fp(jsonBodyParser, { name: "satchel-json-body" });
