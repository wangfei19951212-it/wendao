import type { FastifyReply } from "fastify";
import { AppError } from "./errors.js";

export function ok<T>(reply: FastifyReply, data: T, statusCode = 200) {
  return reply.status(statusCode).send({ data });
}

export function err(reply: FastifyReply, error: AppError) {
  return reply.status(error.statusCode).send({
    error: { code: error.code, message: error.message },
  });
}
