import type { FastifyInstance } from "fastify";
import { projectService } from "../application/project.service.js";
import { workPackageService } from "../application/work-package.service.js";
import { projectMemoryService } from "../application/project-memory.service.js";
import { progressEventService } from "../application/progress-event.service.js";
import { agentRuntime } from "../application/agent-runtime.js";
import { ok } from "../utils/response.js";
import { BizErrors } from "../utils/errors.js";

export async function projectsRouter(app: FastifyInstance) {
  // GET /api/projects — 项目列表
  app.get("/projects", async (_req, reply) => {
    const projects = await projectService.listProjects();
    return ok(reply, projects);
  });

  // POST /api/projects — 创建项目
  app.post<{
    Body: {
      name: string;
      goal: string;
      techPreferences?: string;
    };
  }>("/projects", async (req, reply) => {
    const { name, goal, techPreferences } = req.body;

    if (!name?.trim()) throw BizErrors.VALIDATION("name 不能为空");
    if (!goal?.trim()) throw BizErrors.VALIDATION("goal 不能为空");

    const result = await projectService.createProject({
      name: name.trim(),
      goal: goal.trim(),
      techPreferences: techPreferences?.trim() || undefined,
    });

    return ok(reply, result, 201);
  });

  // DELETE /api/projects/:id — 删除项目
  app.delete<{ Params: { id: string } }>(
    "/projects/:id",
    async (req, reply) => {
      const result = await projectService.deleteProject(req.params.id);
      return ok(reply, result);
    },
  );

  // GET /api/projects/:id/dashboard — 项目驾驶舱
  app.get<{ Params: { id: string } }>(
    "/projects/:id/dashboard",
    async (req, reply) => {
      const dashboard = await projectService.getProjectDashboard(
        req.params.id,
      );
      return ok(reply, dashboard);
    },
  );

  // GET /api/projects/:id/files — 项目文件树
  app.get<{ Params: { id: string } }>(
    "/projects/:id/files",
    async (req, reply) => {
      const result = await projectService.listProjectFiles(req.params.id);
      return ok(reply, result);
    },
  );

  // GET /api/projects/:id/files/preview?path=README.md — 文件预览
  app.get<{
    Params: { id: string };
    Querystring: { path?: string };
  }>("/projects/:id/files/preview", async (req, reply) => {
    const filePath = req.query.path?.trim();
    if (!filePath) throw BizErrors.VALIDATION("path 不能为空");

    const result = await projectService.previewProjectFile(
      req.params.id,
      filePath,
    );
    return ok(reply, result);
  });

  // GET /api/projects/:id/work-packages — 项目工作包列表
  app.get<{ Params: { id: string } }>(
    "/projects/:id/work-packages",
    async (req, reply) => {
      // 先验证项目存在
      await projectService.getProject(req.params.id);
      const list = await workPackageService.listByProject(req.params.id);
      return ok(reply, list);
    },
  );

  // GET /api/projects/:id/memories — 项目记忆列表
  app.get<{ Params: { id: string } }>(
    "/projects/:id/memories",
    async (req, reply) => {
      await projectService.getProject(req.params.id);
      const memories = await projectMemoryService.listByProject(req.params.id);
      return ok(reply, memories);
    },
  );

  // POST /api/projects/:id/retry — 重试失败的工作包
  app.post<{
    Params: { id: string };
    Body: { workPackageId: string };
  }>("/projects/:id/retry", async (req, reply) => {
    const project = await projectService.getProject(req.params.id);
    if (project.status !== "failed") {
      throw BizErrors.INVALID_ACTION("只有失败状态的项目才能重试");
    }

    const { workPackageId } = req.body;
    if (!workPackageId?.trim()) {
      throw BizErrors.VALIDATION("workPackageId 不能为空");
    }

    const wp = await workPackageService.getById(workPackageId);
    if (wp.projectId !== req.params.id) {
      throw BizErrors.VALIDATION("工作包不属于该项目");
    }
    if (wp.status !== "failed") {
      throw BizErrors.INVALID_ACTION("只有失败的工作包才能重试");
    }

    // 重置工作包状态
    await workPackageService.updateStatus(workPackageId, "pending");
    await workPackageService.incrementRetry(workPackageId);

    // 异步重新执行
    agentRuntime.execute(workPackageId).catch(() => {});

    return ok(reply, { workPackageId });
  });

  // POST /api/projects/:id/intervene — 执行中介入并重跑当前阶段
  app.post<{
    Params: { id: string };
    Body: { message: string };
  }>("/projects/:id/intervene", async (req, reply) => {
    await projectService.getProject(req.params.id);
    const message = req.body.message?.trim();
    if (!message) {
      throw BizErrors.VALIDATION("message 不能为空");
    }

    const result = await agentRuntime.intervene(req.params.id, message);
    return ok(reply, result);
  });

  // GET /api/projects/:id/events — 进展事件时间线
  app.get<{
    Params: { id: string };
    Querystring: { limit?: string };
  }>("/projects/:id/events", async (req, reply) => {
    await projectService.getProject(req.params.id);
    const limit = req.query.limit ? Number(req.query.limit) : 20;
    const events = await progressEventService.listByProject(
      req.params.id,
      limit,
    );
    return ok(reply, events);
  });
}
