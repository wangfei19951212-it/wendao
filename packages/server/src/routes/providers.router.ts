import type { FastifyInstance } from "fastify";
import { modelConfigService } from "../application/model-config.service.js";
import { ok } from "../utils/response.js";
import { BizErrors } from "../utils/errors.js";

export async function providersRouter(app: FastifyInstance) {
  // GET /api/providers — 供应商列表（含模型配置）
  app.get("/providers", async (_req, reply) => {
    const providers = await modelConfigService.listProviders();
    return ok(reply, providers);
  });

  // POST /api/providers — 创建供应商
  app.post<{
    Body: {
      name: string;
      baseUrl: string;
      apiKey: string;
      modelId: string;
      modelDisplayName: string;
    };
  }>("/providers", async (req, reply) => {
    const { name, baseUrl, apiKey, modelId, modelDisplayName } = req.body;

    if (!name?.trim()) throw BizErrors.VALIDATION("name 不能为空");
    if (!baseUrl?.trim()) throw BizErrors.VALIDATION("baseUrl 不能为空");
    if (!apiKey?.trim()) throw BizErrors.VALIDATION("apiKey 不能为空");
    if (!modelId?.trim()) throw BizErrors.VALIDATION("modelId 不能为空");

    const result = await modelConfigService.createProvider({
      name: name.trim(),
      baseUrl: baseUrl.trim(),
      apiKey: apiKey.trim(),
      modelId: modelId.trim(),
      modelDisplayName: modelDisplayName?.trim() || modelId.trim(),
    });

    return ok(reply, result, 201);
  });

  // PUT /api/providers/:id — 更新供应商
  app.put<{
    Params: { id: string };
    Body: {
      name?: string;
      baseUrl?: string;
      apiKey?: string;
      modelId?: string;
      modelDisplayName?: string;
    };
  }>("/providers/:id", async (req, reply) => {
    const result = await modelConfigService.updateProvider(
      req.params.id,
      req.body,
    );
    return ok(reply, result);
  });

  // DELETE /api/providers/:id — 删除供应商
  app.delete<{ Params: { id: string } }>(
    "/providers/:id",
    async (req, reply) => {
      const result = await modelConfigService.deleteProvider(req.params.id);
      return ok(reply, result);
    },
  );

  // POST /api/providers/:id/test — 测试连接
  app.post<{ Params: { id: string } }>(
    "/providers/:id/test",
    async (req, reply) => {
      const result = await modelConfigService.testConnection(req.params.id);
      return ok(reply, result);
    },
  );
}
