import OpenAI from "openai";
import { ModelErrors } from "../utils/errors.js";

export interface ModelCallRequest {
  baseUrl: string;
  apiKey: string;
  modelId: string;
  systemMessage: string;
  userMessage: string;
  temperature?: number;
  timeoutMs?: number;
  streamIdleTimeoutMs?: number;
  signal?: AbortSignal;
  onToken?: (token: string, fullContent: string) => void | Promise<void>;
}

export interface ModelCallResponse {
  content: string;
}

/**
 * 统一模型调用网关。
 * 默认非流式返回；传入 onToken 时启用 OpenAI streaming，用于实时展示智能体输出。
 */
export async function callModel(req: ModelCallRequest): Promise<ModelCallResponse> {
  const client = new OpenAI({
    baseURL: req.baseUrl,
    apiKey: req.apiKey,
    timeout: req.timeoutMs ?? 120_000,
  });

  try {
    if (req.onToken) {
      let content = "";
      const startedAt = Date.now();
      let lastTokenAt = Date.now();
      const idleTimeoutMs = req.streamIdleTimeoutMs ?? 45_000;
      const maxDurationMs = req.timeoutMs ?? 120_000;
      const controller = new AbortController();
      const abortFromRequest = () => controller.abort();
      if (req.signal?.aborted) abortFromRequest();
      req.signal?.addEventListener("abort", abortFromRequest, { once: true });
      const timeoutGuard = setInterval(() => {
        const now = Date.now();
        if (
          now - lastTokenAt > idleTimeoutMs ||
          now - startedAt > maxDurationMs
        ) {
          controller.abort();
        }
      }, 1_000);

      const stream = await client.chat.completions.create({
        model: req.modelId,
        messages: [
          { role: "system", content: req.systemMessage },
          { role: "user", content: req.userMessage },
        ],
        temperature: req.temperature ?? 0.3,
        stream: true,
      }, {
        signal: controller.signal,
      });

      try {
        for await (const chunk of stream) {
          const token = chunk.choices?.[0]?.delta?.content;
          if (!token) continue;
          lastTokenAt = Date.now();
          content += token;
          await req.onToken(token, content);
        }
      } finally {
        clearInterval(timeoutGuard);
        req.signal?.removeEventListener("abort", abortFromRequest);
      }

      if (!content.trim()) {
        throw ModelErrors.EMPTY_RESPONSE();
      }

      return { content: content.trim() };
    }

    const response = await client.chat.completions.create({
      model: req.modelId,
      messages: [
        { role: "system", content: req.systemMessage },
        { role: "user", content: req.userMessage },
      ],
      temperature: req.temperature ?? 0.3,
    }, {
      signal: req.signal,
    });

    const content = response.choices?.[0]?.message?.content;
    if (!content || content.trim().length === 0) {
      throw ModelErrors.EMPTY_RESPONSE();
    }

    return { content: content.trim() };
  } catch (error) {
    throw mapOpenAIError(error);
  }
}

/**
 * 连接测试：发送简短测试请求，超时 30 秒。
 */
export async function testModelConnection(
  baseUrl: string,
  apiKey: string,
  modelId: string,
): Promise<string> {
  const result = await callModel({
    baseUrl,
    apiKey,
    modelId,
    systemMessage: "你是一个测试助手。",
    userMessage: "请回复：问道模型连接测试成功",
    temperature: 0,
    timeoutMs: 30_000,
  });
  return result.content;
}

function mapOpenAIError(error: unknown): Error {
  if (error instanceof OpenAI.APIConnectionError) {
    return ModelErrors.BASE_URL_UNREACHABLE(error.message);
  }
  if (error instanceof OpenAI.AuthenticationError) {
    return ModelErrors.AUTH_FAILED();
  }
  if (error instanceof OpenAI.NotFoundError) {
    return ModelErrors.NOT_FOUND();
  }
  if (error instanceof OpenAI.APIError) {
    if (error.status === 408 || error.code === "timeout") {
      return ModelErrors.TIMEOUT();
    }
    return ModelErrors.UNKNOWN(error.message);
  }
  if (error instanceof Error && error.name === "AbortError") {
    return ModelErrors.TIMEOUT();
  }
  return ModelErrors.UNKNOWN(error instanceof Error ? error.message : String(error));
}
