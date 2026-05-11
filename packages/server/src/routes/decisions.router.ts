import type { FastifyInstance } from "fastify";
import { decisionService } from "../application/decision.service.js";
import { projectService } from "../application/project.service.js";
import { ok } from "../utils/response.js";
import { BizErrors } from "../utils/errors.js";

export async function decisionsRouter(app: FastifyInstance) {
  // GET /api/projects/:id/decisions — 项目决策列表
  app.get<{
    Params: { id: string };
    Querystring: { status?: string };
  }>("/projects/:id/decisions", async (req, reply) => {
    await projectService.getProject(req.params.id);
    const list = await decisionService.listByProject(
      req.params.id,
      req.query.status,
    );
    return ok(reply, list);
  });

  // GET /api/decisions/:id — 决策详情
  app.get<{ Params: { id: string } }>(
    "/decisions/:id",
    async (req, reply) => {
      const decision = await decisionService.getById(req.params.id);
      return ok(reply, decision);
    },
  );

  // POST /api/decisions/:id/resolve — 处理决策
  app.post<{
    Params: { id: string };
    Body: {
      action: "confirm" | "modify_confirm" | "redo";
      userResponse: string;
    };
  }>("/decisions/:id/resolve", async (req, reply) => {
    const { action, userResponse } = req.body;

    if (!action) throw BizErrors.VALIDATION("action 不能为空");
    if (!["confirm", "modify_confirm", "redo"].includes(action)) {
      throw BizErrors.INVALID_ACTION("action 必须是 confirm、modify_confirm 或 redo");
    }
    if (!userResponse?.trim()) {
      throw BizErrors.VALIDATION("userResponse 不能为空");
    }

    const result = await decisionService.resolve(
      req.params.id,
      action,
      userResponse.trim(),
    );
    return ok(reply, result);
  });
}
