export class AppError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly statusCode: number = 400,
  ) {
    super(message);
    this.name = "AppError";
  }
}

// 模型相关错误
export const ModelErrors = {
  BASE_URL_UNREACHABLE: (detail?: string) =>
    new AppError("MODEL_BASE_URL_UNREACHABLE", detail ?? "请检查 Base URL 是否正确", 502),
  AUTH_FAILED: () =>
    new AppError("MODEL_AUTH_FAILED", "请检查 API Key 是否正确或是否过期", 502),
  NOT_FOUND: () =>
    new AppError("MODEL_NOT_FOUND", "请检查模型 ID 是否正确", 502),
  TIMEOUT: () =>
    new AppError("MODEL_TIMEOUT", "服务响应较慢，请稍后重试", 504),
  EMPTY_RESPONSE: () =>
    new AppError("MODEL_EMPTY_RESPONSE", "模型返回为空，请更换模型或重试", 502),
  PROTOCOL_INCOMPATIBLE: () =>
    new AppError("MODEL_PROTOCOL_INCOMPATIBLE", "当前服务可能不完全兼容 OpenAI 协议", 502),
  UNKNOWN: (detail?: string) =>
    new AppError("MODEL_UNKNOWN_ERROR", detail ?? "模型调用失败，请查看详情或重试", 502),
} as const;

// 业务错误
export const BizErrors = {
  VALIDATION: (msg: string) =>
    new AppError("VALIDATION_ERROR", msg, 400),
  NOT_FOUND: (entity: string) =>
    new AppError(`${entity.toUpperCase()}_NOT_FOUND`, `${entity} 不存在`, 404),
  NO_DEFAULT_MODEL: () =>
    new AppError("NO_DEFAULT_MODEL", "尚未配置默认模型", 400),
  MODEL_NOT_AVAILABLE: () =>
    new AppError("MODEL_NOT_AVAILABLE", "默认模型连接不可用", 400),
  ALREADY_CONFIRMED: (entity: string) =>
    new AppError(`${entity.toUpperCase()}_ALREADY_CONFIRMED`, `${entity} 已确认`, 409),
  NOT_CONFIRMABLE: (entity: string) =>
    new AppError(`${entity.toUpperCase()}_NOT_CONFIRMABLE`, `${entity} 状态不允许确认`, 409),
  ALREADY_RESOLVED: (entity: string) =>
    new AppError(`${entity.toUpperCase()}_ALREADY_RESOLVED`, `${entity} 已处理`, 409),
  INVALID_ACTION: (msg: string) =>
    new AppError("INVALID_ACTION", msg, 400),
} as const;
