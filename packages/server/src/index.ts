import Fastify from "fastify";
import cors from "@fastify/cors";
import { AppError } from "./utils/errors.js";
import { initDatabase } from "./db/index.js";
import { providersRouter } from "./routes/providers.router.js";
import { projectsRouter } from "./routes/projects.router.js";
import { artifactsRouter } from "./routes/artifacts.router.js";
import { decisionsRouter } from "./routes/decisions.router.js";
import { agentRuntime } from "./application/agent-runtime.js";

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || "0.0.0.0";

const app = Fastify({ logger: true });

// CORS
await app.register(cors, { origin: true });

// 全局错误处理
app.setErrorHandler((error: Error & { validation?: unknown }, _request, reply) => {
  if (error instanceof AppError) {
    return reply.status(error.statusCode).send({
      error: { code: error.code, message: error.message },
    });
  }

  // Fastify 校验错误
  if (error.validation) {
    return reply.status(400).send({
      error: { code: "VALIDATION_ERROR", message: error.message },
    });
  }

  // 未知错误
  app.log.error(error);
  return reply.status(500).send({
    error: { code: "INTERNAL_ERROR", message: "服务内部错误" },
  });
});

// 初始化数据库
await initDatabase();
await agentRuntime.recoverStaleRuns();

// 路由
await app.register(providersRouter, { prefix: "/api" });
await app.register(projectsRouter, { prefix: "/api" });
await app.register(artifactsRouter, { prefix: "/api" });
await app.register(decisionsRouter, { prefix: "/api" });

// 启动
try {
  await app.listen({ port: PORT, host: HOST });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
