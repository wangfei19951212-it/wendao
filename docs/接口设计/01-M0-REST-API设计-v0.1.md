# 问道 M0 REST API 设计 V0.1

## 1. 文档目标

本文档定义 M0 阶段前后端之间的 REST API 接口。

服务边界依据 [08-接口边界与服务设计-v0.1.md](../架构文件/08-接口边界与服务设计-v0.1.md)，页面依据 [02-M0原型清单-v0.1.md](../产品文件/01-M0研发入口/02-M0原型清单-v0.1.md)。

## 2. 设计原则

- 所有接口前缀 `/api`
- 请求和响应均为 JSON
- 时间字段统一 ISO 8601 格式
- ID 由服务端生成
- 错误响应统一结构
- 内部服务（OrchestrationService、WorkPackageService、ProjectMemoryService、ProgressEventService）不直接暴露为 HTTP 端点

## 3. 统一响应结构

### 3.1 成功响应

```json
{
  "data": { ... }
}
```

### 3.2 列表响应

```json
{
  "data": [ ... ]
}
```

### 3.3 错误响应

```json
{
  "error": {
    "code": "MODEL_AUTH_FAILED",
    "message": "请检查 API Key 是否正确或是否过期"
  }
}
```

## 4. 接口与页面对应关系

| 页面 | 依赖接口 |
|---|---|
| 欢迎/空状态页 | `GET /api/providers`、`GET /api/projects` |
| 模型配置页 | `POST /api/providers`、`PUT /api/providers/:id`、`DELETE /api/providers/:id`、`POST /api/providers/:id/test`、`GET /api/providers` |
| 创建项目页 | `POST /api/projects` |
| 项目驾驶舱 | `GET /api/projects/:id/dashboard` |
| 决策台 | `GET /api/projects/:id/decisions`、`POST /api/decisions/:id/resolve` |
| 项目产物页 | `GET /api/projects/:id/artifacts`、`GET /api/artifacts/:id`、`POST /api/artifacts/:id/confirm` |

## 5. 模型配置接口

### 5.1 获取供应商列表

```
GET /api/providers
```

**响应：**

```json
{
  "data": [
    {
      "id": "provider_01",
      "name": "OpenAI",
      "baseUrl": "https://api.openai.com/v1",
      "status": "available",
      "lastTestedAt": "2026-05-08T10:00:00.000Z",
      "modelConfigs": [
        {
          "id": "config_01",
          "modelId": "gpt-4o",
          "displayName": "GPT-4o",
          "isDefault": true,
          "status": "available"
        }
      ],
      "createdAt": "2026-05-08T09:00:00.000Z",
      "updatedAt": "2026-05-08T10:00:00.000Z"
    }
  ]
}
```

### 5.2 创建供应商（含模型配置）

```
POST /api/providers
```

**请求：**

```json
{
  "name": "OpenAI",
  "baseUrl": "https://api.openai.com/v1",
  "apiKey": "sk-xxxxxxxx",
  "modelId": "gpt-4o",
  "modelDisplayName": "GPT-4o"
}
```

**说明：**

- 一次创建完成 provider + model_config + API Key 安全存储
- M0 自动将首个模型配置设为默认
- `apiKey` 仅在此请求中传输，不进入数据库，不会在任何响应中返回

**响应：**

```json
{
  "data": {
    "providerId": "provider_01",
    "modelConfigId": "config_01"
  }
}
```

### 5.3 更新供应商

```
PUT /api/providers/:id
```

**请求：**

```json
{
  "name": "OpenAI",
  "baseUrl": "https://api.openai.com/v1",
  "apiKey": "sk-xxxxxxxx",
  "modelId": "gpt-4o",
  "modelDisplayName": "GPT-4o"
}
```

**说明：**

- 所有字段可选，仅传需要更新的字段
- 传入 `apiKey` 时更新安全存储
- 更新后自动将 provider 和 model_config 状态重置为 `untested`

**响应：**

```json
{
  "data": {
    "providerId": "provider_01",
    "modelConfigId": "config_01"
  }
}
```

### 5.4 删除供应商

```
DELETE /api/providers/:id
```

**说明：**

- 同时删除关联的 model_config 和安全存储中的 API Key
- 如果该供应商下的模型是默认模型，删除后需清除默认标记

**响应：**

```json
{
  "data": { "success": true }
}
```

### 5.5 测试连接

```
POST /api/providers/:id/test
```

**说明：**

- 向模型发送测试请求："请回复：问道模型连接测试成功"
- 连接测试超时 30 秒
- 更新 provider.status 和 model_config.status
- 更新 provider.last_tested_at

**响应（成功）：**

```json
{
  "data": {
    "status": "available",
    "responsePreview": "问道模型连接测试成功"
  }
}
```

**响应（失败）：**

```json
{
  "error": {
    "code": "MODEL_AUTH_FAILED",
    "message": "请检查 API Key 是否正确或是否过期"
  }
}
```

**错误码一览：**

| 错误码 | 含义 |
|---|---|
| MODEL_BASE_URL_UNREACHABLE | 地址不可访问 |
| MODEL_AUTH_FAILED | 鉴权失败 |
| MODEL_NOT_FOUND | 模型不存在 |
| MODEL_TIMEOUT | 响应超时 |
| MODEL_EMPTY_RESPONSE | 返回为空 |
| MODEL_PROTOCOL_INCOMPATIBLE | 协议不兼容 |
| MODEL_UNKNOWN_ERROR | 未知错误 |

## 6. 项目接口

### 6.1 获取项目列表

```
GET /api/projects
```

**响应：**

```json
{
  "data": [
    {
      "id": "proj_01",
      "name": "个人记账应用",
      "goal": "做一个个人记账 Web 应用...",
      "status": "planning",
      "phase": "requirement_analysis",
      "createdAt": "2026-05-08T09:30:00.000Z",
      "updatedAt": "2026-05-08T09:35:00.000Z"
    }
  ]
}
```

### 6.2 创建项目

```
POST /api/projects
```

**请求：**

```json
{
  "name": "个人记账应用",
  "goal": "做一个个人记账 Web 应用，支持记录收入支出、按月统计、分类管理",
  "techPreferences": "希望用 React，尽量简单"
}
```

**说明：**

- 校验默认模型可用，不可用时返回错误
- 创建 Project（status=planning, phase=requirement_analysis）
- 写入项目目标到 ProjectMemory
- 创建 PM WorkPackage
- 异步执行 PM 智能体
- 记录 ProgressEvent

**响应：**

```json
{
  "data": {
    "projectId": "proj_01"
  }
}
```

**错误：**

| 错误码 | 含义 |
|---|---|
| NO_DEFAULT_MODEL | 尚未配置默认模型 |
| MODEL_NOT_AVAILABLE | 默认模型连接不可用 |
| VALIDATION_ERROR | 必填字段缺失 |

### 6.3 获取项目驾驶舱

```
GET /api/projects/:id/dashboard
```

**说明：**

- 聚合返回驾驶舱所需的全部数据
- 一次请求满足驾驶舱页面渲染

**响应：**

```json
{
  "data": {
    "project": {
      "id": "proj_01",
      "name": "个人记账应用",
      "goal": "...",
      "techPreferences": "...",
      "status": "planning",
      "phase": "requirement_analysis",
      "createdAt": "...",
      "updatedAt": "..."
    },
    "currentWorkPackage": {
      "id": "wp_01",
      "type": "requirement_analysis",
      "targetAgent": "pm",
      "status": "running",
      "title": "需求分析"
    },
    "pendingDecisions": [],
    "latestArtifacts": [
      {
        "id": "art_01",
        "type": "requirement_draft",
        "title": "需求草案",
        "status": "pending_confirmation",
        "createdByAgent": "pm",
        "createdAt": "..."
      }
    ],
    "progressEvents": [
      {
        "id": "evt_01",
        "type": "project_created",
        "title": "项目已创建",
        "summary": "...",
        "createdAt": "..."
      }
    ],
    "memories": [
      {
        "id": "mem_01",
        "type": "project_goal",
        "title": "项目目标",
        "content": "..."
      }
    ]
  }
}
```

### 6.4 重试失败流程

```
POST /api/projects/:id/retry
```

**请求：**

```json
{
  "workPackageId": "wp_01"
}
```

**说明：**

- 仅在 project.status = failed 时可调用
- 重置 WorkPackage 状态为 pending，重新执行

**响应：**

```json
{
  "data": {
    "workPackageId": "wp_01"
  }
}
```

## 7. 产物接口

### 7.1 获取项目产物列表

```
GET /api/projects/:id/artifacts
```

**响应：**

```json
{
  "data": [
    {
      "id": "art_01",
      "type": "requirement_draft",
      "title": "需求草案",
      "status": "confirmed",
      "createdByAgent": "pm",
      "createdAt": "...",
      "updatedAt": "..."
    }
  ]
}
```

### 7.2 获取产物详情

```
GET /api/artifacts/:id
```

**响应：**

```json
{
  "data": {
    "id": "art_01",
    "projectId": "proj_01",
    "workPackageId": "wp_01",
    "type": "requirement_draft",
    "title": "需求草案",
    "contentMarkdown": "# 个人记账应用需求草案\n\n## 功能范围\n...",
    "status": "pending_confirmation",
    "createdByAgent": "pm",
    "createdAt": "...",
    "updatedAt": "..."
  }
}
```

### 7.3 确认产物

```
POST /api/artifacts/:id/confirm
```

**请求：**

```json
{
  "userNote": "需求确认，可以开始技术设计"
}
```

**说明：**

- 更新 Artifact.status = confirmed
- 根据产物类型触发 OrchestrationService：
  - requirement_draft 确认 → 写入已确认需求记忆 → 创建 Architect WorkPackage → 异步执行 Architect
  - technical_plan 确认 → 写入已确认技术方案记忆
- 记录 ProgressEvent
- `userNote` 可选

**响应：**

```json
{
  "data": {
    "artifactId": "art_01",
    "status": "confirmed"
  }
}
```

**错误：**

| 错误码 | 含义 |
|---|---|
| ARTIFACT_NOT_FOUND | 产物不存在 |
| ARTIFACT_ALREADY_CONFIRMED | 产物已确认，幂等处理 |
| ARTIFACT_NOT_CONFIRMABLE | 产物状态不允许确认 |

## 8. 决策接口

### 8.1 获取项目决策列表

```
GET /api/projects/:id/decisions
```

**查询参数：**

- `status`（可选）：筛选状态，如 `pending`

**响应：**

```json
{
  "data": [
    {
      "id": "dec_01",
      "title": "本地存储风险",
      "status": "pending",
      "createdByAgent": "reviewer",
      "createdAt": "..."
    }
  ]
}
```

### 8.2 获取决策详情

```
GET /api/decisions/:id
```

**响应：**

```json
{
  "data": {
    "id": "dec_01",
    "projectId": "proj_01",
    "workPackageId": "wp_03",
    "artifactId": "art_03",
    "title": "本地存储风险",
    "background": "技术方案使用 localStorage，存在数据丢失风险",
    "recommendation": "建议使用 IndexedDB 或本地数据库",
    "impact": "影响数据持久性和迁移能力",
    "status": "pending",
    "createdByAgent": "reviewer",
    "createdAt": "...",
    "resolvedAt": null
  }
}
```

### 8.3 处理决策

```
POST /api/decisions/:id/resolve
```

**请求：**

```json
{
  "action": "confirm",
  "userResponse": "接受本地存储风险，第一版先这样做"
}
```

**action 枚举：**

| action | 含义 | 后续动作 |
|---|---|---|
| `confirm` | 确认 | Decision.status = confirmed → 写入记忆 → 完成 M0 或继续流程 |
| `modify_confirm` | 修改后确认 | Decision.status = modified_confirmed → 写入记忆 → 完成 M0 或继续流程 |
| `redo` | 要求重做 | Decision.status = redo_requested → 原技术方案标记 superseded → 重新创建 Architect WorkPackage |

**说明：**

- 仅在 Decision.status = pending 时可调用
- `userResponse` 必填，记录用户决定理由
- 根据 action 触发 OrchestrationService 后续流程
- 记录 ProgressEvent

**响应：**

```json
{
  "data": {
    "decisionId": "dec_01",
    "status": "confirmed",
    "projectStatus": "completed_m0"
  }
}
```

**错误：**

| 错误码 | 含义 |
|---|---|
| DECISION_NOT_FOUND | 决策不存在 |
| DECISION_ALREADY_RESOLVED | 决策已处理，幂等处理 |
| INVALID_ACTION | 无效的 action 值 |

## 9. 进展事件接口

### 9.1 获取项目进展流

```
GET /api/projects/:id/events
```

**查询参数：**

- `limit`（可选）：返回条数，默认 20

**响应：**

```json
{
  "data": [
    {
      "id": "evt_01",
      "type": "project_created",
      "title": "项目已创建",
      "summary": "项目「个人记账应用」已创建",
      "relatedEntityType": "project",
      "relatedEntityId": "proj_01",
      "createdAt": "2026-05-08T09:30:00.000Z"
    }
  ]
}
```

## 10. 接口汇总

| 方法 | 路径 | 说明 | 对应服务 |
|---|---|---|---|
| GET | `/api/providers` | 供应商列表（含模型配置） | ModelConfigService |
| POST | `/api/providers` | 创建供应商 | ModelConfigService |
| PUT | `/api/providers/:id` | 更新供应商 | ModelConfigService |
| DELETE | `/api/providers/:id` | 删除供应商 | ModelConfigService |
| POST | `/api/providers/:id/test` | 测试连接 | ModelConfigService |
| GET | `/api/projects` | 项目列表 | ProjectService |
| POST | `/api/projects` | 创建项目 | ProjectService → OrchestrationService |
| GET | `/api/projects/:id/dashboard` | 项目驾驶舱 | ProjectService |
| POST | `/api/projects/:id/retry` | 重试失败流程 | ProjectService → OrchestrationService |
| GET | `/api/projects/:id/artifacts` | 项目产物列表 | ArtifactService |
| GET | `/api/artifacts/:id` | 产物详情 | ArtifactService |
| POST | `/api/artifacts/:id/confirm` | 确认产物 | ArtifactService → OrchestrationService |
| GET | `/api/projects/:id/decisions` | 项目决策列表 | DecisionService |
| GET | `/api/decisions/:id` | 决策详情 | DecisionService |
| POST | `/api/decisions/:id/resolve` | 处理决策 | DecisionService → OrchestrationService |
| GET | `/api/projects/:id/events` | 项目进展流 | ProgressEventService |

共 16 个端点，覆盖 M0 全部 6 个页面。

## 11. 异步行为说明

以下接口会触发异步智能体执行：

| 接口 | 异步动作 |
|---|---|
| `POST /api/projects` | 创建项目后异步执行 PM |
| `POST /api/artifacts/:id/confirm` | 确认需求草案后异步执行 Architect |
| `POST /api/decisions/:id/resolve` (action=redo) | 重做时异步重新执行 Architect |
| `POST /api/projects/:id/retry` | 重试时异步重新执行失败的智能体 |

异步执行期间，前端通过轮询 `GET /api/projects/:id/dashboard` 获取最新状态。M0 不实现 WebSocket/SSE 推送。

## 12. 幂等性

| 接口 | 幂等策略 |
|---|---|
| `POST /api/artifacts/:id/confirm` | 已确认的产物不重复写入记忆，不重复创建工作包 |
| `POST /api/decisions/:id/resolve` | 已处理的决策不允许再次处理，返回当前状态 |
| `POST /api/providers/:id/test` | 可重复调用，每次更新状态 |

## 13. 校验规则

| 接口 | 校验 |
|---|---|
| `POST /api/providers` | name、baseUrl、apiKey、modelId 必填；baseUrl 去除末尾 `/` |
| `POST /api/projects` | name、goal 必填；默认模型必须 status = available |
| `POST /api/decisions/:id/resolve` | action 必须为 confirm / modify_confirm / redo；userResponse 必填 |
