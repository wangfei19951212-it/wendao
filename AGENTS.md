# Agents.md

这份文件给 AI 编程助手看。目标很简单：先看懂这个项目，再动手改代码，别乱发挥。

## 项目是做什么的

**问道（Wendao）** 是一个本地优先的 AI 软件研发协作工具。

用户配置一个兼容 OpenAI 协议的模型后，系统会让几个智能体自动接力：

```text
配置模型 -> 创建项目 -> PM 写需求草案 -> Architect 写技术方案 -> Reviewer 做审查 -> 用户做决策 -> 保存产物
```

现在重点是把这条核心链路跑通，不追求大而全。

## 技术栈

- 前端：React + Vite + TailwindCSS
- 后端：Fastify
- 语言：TypeScript
- 数据库：SQLite（通过 Drizzle ORM）
- 包管理：pnpm workspaces
- API Key：本地加密保存，不要明文进数据库、日志或 Prompt

## 目录怎么分

```text
packages/
  web/       前端页面和 API 客户端
  server/    后端接口、数据库、业务逻辑、智能体运行逻辑
  shared/    前后端共享类型和枚举

docs/
  产品文件/   产品设计文档
  架构文件/   技术架构文档
```

运行时项目文件默认放在：

```text
packages/server/data/projects/{projectId}-{项目名}/
  README.md
  artifacts/
    01-requirement-draft.md
    02-technical-plan.md
    03-review-report.md
  runs/
```

智能体生成产物后，除了写入数据库 Artifact，也要同步写入项目目录，方便用户直接用文件管理。

开发时优先看 `docs/产品文件/01-M0研发入口/` 和 `docs/架构文件/`，不要只凭感觉改。

## 常用命令

```bash
pnpm install
pnpm --filter web dev
pnpm --filter server dev
pnpm --filter shared build
pnpm --filter web build
pnpm --filter server build
pnpm --filter server test
pnpm --filter web test
```

## 当前阶段

项目已经完成了 M1 到 M6 的主要功能。M0 跑通后发现流程和产物质量还不够理想，所以当前建议先做 **M0.5 流程与产物质量打磨**，再决定是否进入 M1 或继续扩功能。

已经有的能力：

- 模型供应商配置、增删改查、连接测试
- 项目创建和项目驾驶舱
- PM、Architect、Reviewer 三个智能体的 Prompt 和执行流程
- PM 到 Architect 到 Reviewer 的自动交接
- 产物保存、查看、确认
- 阻塞风险检测和用户决策处理
- 前端完整 SPA

M0.5 重点文档在 `docs/产品文件/04-M0.5流程与产物标准/`。

测试目前还很少，改重要逻辑时要补测试或至少手动验证清楚。

## 智能体分工

- **Coordinator**：程序状态机，不调用 LLM，只负责流程推进
- **PM**：根据项目目标写需求草案
- **Architect**：根据确认后的需求写技术方案
- **Reviewer**：审查技术方案，找阻塞风险和非阻塞风险

目前不要加 Developer、QA、自动写代码智能体，这些不是 M0 范围。

## 状态流转

大致流程是：

```text
ProjectCreated
-> RequirementRunning
-> RequirementWaitingConfirm
-> TechnicalDesignRunning
-> ReviewRunning
-> WaitingDecision 或 CompletedM0
```

如果失败，进入 `Failed`。如果用户要求重做，可以回退到更早阶段。

改状态机时要特别小心，必须保证重复请求不会把流程推进两次。

## 开发规则

1. 优先遵守现有代码风格，不要突然换一套写法。
2. 先看相关文档和已有实现，再改代码。
3. 类型、枚举、接口尽量放在合适的位置，不要到处复制。
4. 后端业务逻辑优先放在 `packages/server/src/application/`。
5. 路由只做参数处理和响应封装，不要塞一堆业务流程。
6. 前端页面要保持工作台风格，清晰、直接、可操作，不要做成营销页。
7. API Key 不能明文保存，不能打印，不能传给不该拿到它的地方。
8. 不要让 LLM 自己决定状态流转，状态流转必须由程序控制。
9. 所有 AI 输出都应该保存为 Artifact，方便用户查看和确认。
10. 用户确认过的需求、排除项和决策，才算可信上下文。

## 命名规则

- 数据库表和字段：`snake_case`
- TypeScript 变量和函数：`camelCase`
- TypeScript 类型和接口：`PascalCase`
- 文件名：`kebab-case`
- 数据库存储的状态值：`snake_case`

## M0 不做什么

这些先不要做：

- 自动读取或修改用户本地代码
- 自动代码生成智能体
- Developer / QA 智能体
- 多模型路由
- 云同步
- 组织、权限、多人协作
- 插件市场
- Token 计费
- 复杂产物版本管理

## 改代码前的检查

动手前先确认：

- 这个改动是不是 M0 范围内？
- 有没有对应的产品或架构文档？
- 会不会影响项目状态机？
- 会不会泄露 API Key？
- 前后端类型是不是一致？
- 是否需要补测试或手动跑一遍核心流程？

如果不确定，先把相关代码和文档读清楚，再做最小必要改动。
