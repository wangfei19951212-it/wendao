import type { FastifyInstance } from "fastify";
import { artifactService } from "../application/artifact.service.js";
import { projectService } from "../application/project.service.js";
import { ok } from "../utils/response.js";

export async function artifactsRouter(app: FastifyInstance) {
  // GET /api/projects/:id/artifacts — 项目产物列表
  app.get<{ Params: { id: string } }>(
    "/projects/:id/artifacts",
    async (req, reply) => {
      await projectService.getProject(req.params.id);
      const list = await artifactService.listByProject(req.params.id);
      return ok(reply, list);
    },
  );

  // GET /api/artifacts/:id — 产物详情
  app.get<{ Params: { id: string } }>(
    "/artifacts/:id",
    async (req, reply) => {
      const artifact = await artifactService.getById(req.params.id);
      return ok(reply, artifact);
    },
  );

  // POST /api/artifacts/:id/confirm — 确认产物
  app.post<{
    Params: { id: string };
    Body: { userNote?: string };
  }>("/artifacts/:id/confirm", async (req, reply) => {
    const result = await artifactService.confirmArtifact(
      req.params.id,
      req.body?.userNote,
    );
    return ok(reply, result);
  });
}
