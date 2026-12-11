import { ERROR_STATUS, apiError, type ErrorCode } from "@satchel/shared";
import { ResponseSerializationError, hasZodFastifySchemaValidationErrors } from "@fastify/type-provider-zod";
import type { FastifyError, FastifyPluginAsync, FastifyReply } from "fastify";
import fp from "fastify-plugin";
import { z } from "zod";
import { ApiError } from "../lib/api-error.js";
import { ClientIdConflict } from "../db/store.js";

export function sendError(reply: FastifyReply, code: ErrorCode, message: string): FastifyReply {
  return reply.code(ERROR_STATUS[code]).send(apiError(code, message));
}

const INTERNAL_MESSAGE = "The server hit an error. Try again later.";

function codeForClientStatus(status: number): ErrorCode {
  if (status === 401) return "unauthorized";
  if (status === 403) return "forbidden";
  if (status === 404) return "not_found";
  return "invalid_request";
}

function statusOf(error: unknown): number | undefined {
  const status = (error as Partial<FastifyError> | null)?.statusCode;
  return typeof status === "number" ? status : undefined;
}

const errorHandling: FastifyPluginAsync = async (app) => {
  app.setErrorHandler((error: unknown, request, reply) => {
    if (error instanceof ApiError) return sendError(reply, error.code, error.message);

    if (hasZodFastifySchemaValidationErrors(error)) {
      return sendError(reply, "invalid_request", error.validation[0]?.message ?? "The request is not valid.");
    }

    if (error instanceof z.core.$ZodError) {
      return sendError(reply, "invalid_request", error.issues[0]?.message ?? "The request is not valid.");
    }

    if (error instanceof ClientIdConflict) return sendError(reply, "client_id_conflict", error.message);

    if (error instanceof ResponseSerializationError) {
      const fields = error.cause.issues.map((issue) => ({ path: issue.path.join("."), code: issue.code }));
      request.log.error(
        { err: { name: error.name, code: error.code }, fields },
        `${error.method} ${error.url}: the reply doesn't match its response schema`,
      );
      return sendError(reply, "internal", INTERNAL_MESSAGE);
    }

    const status = statusOf(error);
    if (status !== undefined && status >= 400 && status < 500) {
      const message = error instanceof Error ? error.message : "The request is not valid.";
      return reply.code(status).send(apiError(codeForClientStatus(status), message));
    }

    request.log.error({ err: error }, "unhandled error");
    return sendError(reply, "internal", INTERNAL_MESSAGE);
  });

  app.setNotFoundHandler((_request, reply) => sendError(reply, "not_found", "There is no such route."));
};

export const errors = fp(errorHandling, { name: "satchel-errors" });
