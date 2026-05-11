import { eq } from "drizzle-orm";
import { db } from "../db/index.js";
import { modelProviders, modelConfigs } from "../db/schema.js";
import { secretStore } from "../infrastructure/secret-store.js";
import { testModelConnection } from "../infrastructure/model-gateway.js";
import { generateId } from "../utils/id.js";
import { BizErrors } from "../utils/errors.js";

// ===== Types =====

interface CreateProviderInput {
  name: string;
  baseUrl: string;
  apiKey: string;
  modelId: string;
  modelDisplayName: string;
}

interface UpdateProviderInput {
  name?: string;
  baseUrl?: string;
  apiKey?: string;
  modelId?: string;
  modelDisplayName?: string;
}

// ===== Service =====

export const modelConfigService = {
  async listProviders() {
    const providers = await db.query.modelProviders.findMany({
      with: { configs: true },
    });
    return providers;
  },

  async createProvider(input: CreateProviderInput) {
    const now = new Date().toISOString();
    const providerId = generateId();
    const configId = generateId();
    const apiKeyRef = `secret://provider/${providerId}`;

    // 标准化 baseUrl：去除末尾 /
    const baseUrl = input.baseUrl.replace(/\/+$/, "");

    // 存储 API Key 到安全存储
    secretStore.set(apiKeyRef, input.apiKey);

    // 写入数据库
    await db.insert(modelProviders).values({
      id: providerId,
      name: input.name,
      baseUrl,
      apiKeyRef,
      status: "untested",
      createdAt: now,
      updatedAt: now,
    });

    // 检查是否已有默认模型
    const existingDefault = await db.query.modelConfigs.findFirst({
      where: eq(modelConfigs.isDefault, true),
    });

    await db.insert(modelConfigs).values({
      id: configId,
      providerId,
      modelId: input.modelId,
      displayName: input.modelDisplayName,
      isDefault: !existingDefault, // 首个自动设为默认
      status: "untested",
      createdAt: now,
      updatedAt: now,
    });

    return { providerId, modelConfigId: configId };
  },

  async updateProvider(providerId: string, input: UpdateProviderInput) {
    const provider = await db.query.modelProviders.findFirst({
      where: eq(modelProviders.id, providerId),
      with: { configs: true },
    });
    if (!provider) throw BizErrors.NOT_FOUND("provider");

    const now = new Date().toISOString();
    const baseUrl = input.baseUrl
      ? input.baseUrl.replace(/\/+$/, "")
      : undefined;

    // 更新 API Key
    if (input.apiKey) {
      secretStore.set(provider.apiKeyRef, input.apiKey);
    }

    // 更新 provider
    await db
      .update(modelProviders)
      .set({
        ...(input.name && { name: input.name }),
        ...(baseUrl && { baseUrl }),
        status: "untested", // 更新后重置状态
        updatedAt: now,
      })
      .where(eq(modelProviders.id, providerId));

    // 更新关联的 model_config（M0 一个 provider 一个 config）
    const config = provider.configs[0];
    if (config) {
      await db
        .update(modelConfigs)
        .set({
          ...(input.modelId && { modelId: input.modelId }),
          ...(input.modelDisplayName && { displayName: input.modelDisplayName }),
          status: "untested",
          updatedAt: now,
        })
        .where(eq(modelConfigs.id, config.id));
    }

    return { providerId, modelConfigId: config?.id };
  },

  async deleteProvider(providerId: string) {
    const provider = await db.query.modelProviders.findFirst({
      where: eq(modelProviders.id, providerId),
      with: { configs: true },
    });
    if (!provider) throw BizErrors.NOT_FOUND("provider");

    // 删除安全存储中的 API Key
    secretStore.delete(provider.apiKeyRef);

    // 删除关联的 model_configs
    for (const config of provider.configs) {
      await db.delete(modelConfigs).where(eq(modelConfigs.id, config.id));
    }

    // 删除 provider
    await db.delete(modelProviders).where(eq(modelProviders.id, providerId));

    return { success: true };
  },

  async testConnection(providerId: string) {
    const provider = await db.query.modelProviders.findFirst({
      where: eq(modelProviders.id, providerId),
      with: { configs: true },
    });
    if (!provider) throw BizErrors.NOT_FOUND("provider");

    const config = provider.configs[0];
    if (!config) throw BizErrors.NOT_FOUND("model_config");

    // 从安全存储读取 API Key
    const apiKey = secretStore.get(provider.apiKeyRef);
    if (!apiKey) throw BizErrors.VALIDATION("API Key 未找到，请重新配置");

    const now = new Date().toISOString();

    // 调用模型网关测试连接
    const responsePreview = await testModelConnection(
      provider.baseUrl,
      apiKey,
      config.modelId,
    );

    // 更新状态为 available
    await db
      .update(modelProviders)
      .set({ status: "available", lastTestedAt: now, updatedAt: now })
      .where(eq(modelProviders.id, providerId));

    await db
      .update(modelConfigs)
      .set({ status: "available", updatedAt: now })
      .where(eq(modelConfigs.id, config.id));

    return { status: "available" as const, responsePreview };
  },

  async getDefaultModel() {
    const config = await db.query.modelConfigs.findFirst({
      where: eq(modelConfigs.isDefault, true),
      with: { provider: true },
    });
    return config ?? null;
  },
};
