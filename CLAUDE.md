# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 项目概述

**问道 (Wendao)** 是一个 AI 驱动的软件研发智能协作平台。核心价值：用户配置 OpenAI 协议兼容模型后，PM、Architect、Reviewer 三个智能体自动交接产物，用户无需手动转发上下文。

当前阶段为 **M0 核心协作验证版**，目标是跑通核心链路：
```
模型配置 → 创建项目 → PM需求草案 → Architect技术方案 → Reviewer审查 → 决策台 → 产物沉淀
```

## 技术栈

TypeScript 全栈，pnpm workspaces monorepo。

| 层 | 技术 | 说明 |
|---|---|---|
| 前端 | React + Vite | SPA，负责工作台 UI |
| 后端 | Fastify | REST API，承载领域逻辑和智能体调度 |
| ORM | Drizzle ORM | 类型安全，原生 SQLite 支持 |
| 数据库 | SQLite (@libsql/client) | 本地嵌入式，纯 JS/WASM，无需 C++ 编译 |
| 安全存储 | AES-256-GCM 本地加密文件 | 基于 hostname+homedir 派生密钥，存储于 `data/secrets.enc`（后续可升级为 OS keychain） |
| 桌面化(后期) | Electron 或 Tauri | M0 先做本地 Web，后续封装 |

### 项目结构

```
wendao/
├── packages/
│   ├── web/                # React + Vite + TailwindCSS 前端
│   │   └── src/
│   │       ├── main.tsx / App.tsx         # 入口 + 路由
│   │       ├── api.ts                    # API 客户端
│   │       ├── components/Layout.tsx     # 导航布局
│   │       └── pages/
│   │           ├── ModelsPage.tsx         # 模型配置页
│   │           ├── ProjectsPage.tsx       # 项目列表/创建页
│   │           └── DashboardPage.tsx      # 项目驾驶舱
│   ├── server/             # Fastify 后端
│   │   └── src/
│   │       ├── index.ts                  # Fastify 入口
│   │       ├── db/
│   │       │   ├── schema.ts             # Drizzle ORM schema（9 张表）
│   │       │   └── index.ts              # 数据库初始化
│   │       ├── routes/
│   │       │   ├── providers.router.ts   # 模型配置端点
│   │       │   ├── projects.router.ts    # 项目管理端点
│   │       │   ├── artifacts.router.ts   # 产物管理端点
│   │       │   └── decisions.router.ts   # 决策管理端点
│   │       ├── application/
│   │       │   ├── model-config.service.ts
│   │       │   ├── project.service.ts
│   │       │   ├── work-package.service.ts
│   │       │   ├── project-memory.service.ts
│   │       │   ├── progress-event.service.ts
│   │       │   ├── artifact.service.ts
│   │       │   ├── decision.service.ts
│   │       │   └── agent-runtime.ts      # 智能体执行引擎
│   │       ├── infrastructure/
│   │       │   ├── model-gateway.ts      # OpenAI 协议网关
│   │       │   ├── prompt-renderer.ts    # PM/Architect/Reviewer Prompt 模板
│   │       │   ├── project-files.ts      # 项目文件管理（产物导出/归档）
│   │       │   └── secret-store.ts       # AES-256-GCM 密钥存储
│   │       └── utils/
│   │           ├── errors.ts
│   │           ├── response.ts
│   │           └── id.ts                 # ULID 生成
│   └── shared/             # 跨前后端共享的类型定义和枚举
│       └── src/
│           └── types/
│               └── enums.ts              # 16 个业务枚举
├── docs/
│   ├── 产品文件/            # 产品设计文档
│   └── 架构文件/            # 技术架构文档
├── pnpm-workspace.yaml
├── package.json
└── tsconfig.base.json
```

### 常用命令

```bash
pnpm install                  # 安装所有依赖
pnpm --filter web dev         # 启动前端开发服务器
pnpm --filter server dev      # 启动后端开发服务器
pnpm --filter shared build    # 构建共享类型包
pnpm --filter web build       # 构建前端
pnpm --filter server build    # 构建后端
pnpm --filter server test     # 运行后端测试
pnpm --filter web test        # 运行前端测试
```

## 当前状态

项目处于 **M1-M6 已完成、M7 黄金路径验收待进行** 阶段。仓库包含完整的产品设计文档（`docs/产品文件/`）和技术架构文档（`docs/架构文件/`），共 42 篇 Markdown 文档。实现应严格以这些文档为依据。

### 已实现
- **shared**：16 个业务枚举（ProjectStatus, AgentRole, WorkPackageStatus 等）
- **server 数据库**：9 张表完整 schema + 启动时自动建表 + foreign keys
- **server 模型配置**：供应商 CRUD + 连接测试（5 个端点）
- **server 项目管理**：创建项目 + 驾驶舱 + 工作包/记忆/事件查询 + 重试（7 个端点）
- **server 产物管理**：产物列表 + 详情 + 确认（自动触发下游智能体）（3 个端点）
- **server 决策管理**：决策列表 + 详情 + 处理（confirm/modify_confirm/redo）（3 个端点）
- **server PromptRenderer**：PM/Architect/Reviewer 三个智能体的 Prompt 模板渲染
- **server AgentRuntime**：智能体执行引擎（获取模型→渲染 Prompt→调用 LLM→保存产物→驱动状态机）
- **server Coordinator 逻辑**：PM→Architect→Reviewer 全自动交接，阻塞风险检测→Decision 创建
- **server ModelGateway**：OpenAI 协议兼容调用 + 连接测试
- **server SecretStore**：AES-256-GCM 文件加密存储 API Key
- **server 基础设施**：错误处理框架、响应工具函数、ULID 生成
- **web**：完整 SPA（React + Vite + TailwindCSS + React Router）
  - 模型配置页：供应商 CRUD + 测试连接
  - 项目列表页：创建项目 + 列表浏览
  - 项目驾驶舱：阶段进度 + 产物查看/确认 + 决策处理 + 时间线 + 记忆 + 失败重试
  - API 代理：Vite proxy `/api` → `localhost:3000`
- **测试**：尚未编写（vitest 已配置）

## 文档导航

- **M0 研发入口（开发优先读）**：`docs/产品文件/01-M0研发入口/`
- **架构设计（10 篇）**：`docs/架构文件/`，索引见 `docs/架构文件/00-架构索引.md`
- **产品蓝图（完整版，后续迭代参考）**：`docs/产品文件/03-产品蓝图/`
- **落地评审与可行性**：`docs/产品文件/02-落地评审/`

## 架构要点

### 系统分层
1. **表现层**：用户界面（模型配置页、创建项目页、驾驶舱、决策台、产物页）
2. **应用服务层**：编排业务用例，Coordinator 驱动状态流转
3. **领域服务层**：ProjectService、ModelConfigService、WorkPackageService、AgentOrchestrator、AgentRuntime、ArtifactService、DecisionService、ProjectMemoryService、ProgressEventService
4. **基础设施层**：本地数据库、安全存储、OpenAI 协议 HTTP 调用、日志

### 核心设计模式
- **Coordinator 状态机**：程序驱动（非 LLM 自主），管理工作流状态转换
- **Work Package 模式**：结构化任务对象在智能体间传递，包含输入上下文和输出要求
- **产物优先**：所有 AI 输出保存为 Markdown 格式的 Artifact
- **项目记忆**：已确认需求、排除项、用户决策作为下游智能体的可信上下文

### 数据库表（9 张）
model_providers, model_configs, projects, work_packages, agent_runs, artifacts, decisions, project_memories, progress_events

### M0 智能体（固定 4 个）
- **Coordinator**：程序状态机，不调用 LLM
- **PM**：从项目目标生成需求草案
- **Architect**：从已确认需求生成技术方案
- **Reviewer**：审查技术方案，标记阻塞/非阻塞风险

### 项目状态机流转
```
ProjectCreated → RequirementRunning → RequirementWaitingConfirm
→ TechnicalDesignRunning → ReviewRunning
→ WaitingDecision (如有阻塞风险) 或 CompletedM0
→ [重做] 回退到更早阶段 / [失败] → Failed
```

## M0 架构约束

- **本地优先**：用户数据和 API Key 保存在本地，不做云同步
- **单用户单项目串行**：同一项目同一时间只执行一个工作包
- **单默认模型**：所有智能体共用一个模型配置，不做多模型路由
- **L1 OpenAI 协议**：仅要求 Base URL + API Key + Model ID + 文本 Chat（不要求 streaming、tool call、JSON schema）
- **不读取本地代码**：上下文仅来自用户输入、智能体产物和用户决策
- **API Key 安全**：不明文存数据库（仅存引用 `secret://provider/{id}`），不进入 Prompt/日志，当前使用 AES-256-GCM 本地加密文件存储（后续可升级为 OS keychain）
- **幂等状态转换**：工作包状态机严格守卫，防止重复推进

## M0 研发里程碑（推荐顺序）

1. **M1** ~~本地数据库 schema + 模型配置 + 连接测试~~ ✅ 已完成
2. **M2** ~~项目创建 + 工作包 + 项目记忆 + 进展流~~ ✅ 已完成
3. **M3** ~~ModelGateway + PromptRenderer + AgentRuntime + PM 执行~~ ✅ 已完成
4. **M4** ~~PM→Architect 自动交接（确认需求 → 写入记忆 → 生成 Architect 工作包）~~ ✅ 已完成
5. **M5** ~~Reviewer + 决策台（风险提取 → 决策创建 → 用户处理）~~ ✅ 已完成
6. **M6** ~~驾驶舱 UI + 产物页~~ ✅ 已完成
7. **M7** 黄金路径验收（个人记账 Web 应用、API Mock 服务、本地文件整理脚本）

## 命名约定

- 数据库表/列：snake_case（model_providers, work_packages）
- TypeScript 变量/函数/方法：camelCase（createProject, confirmArtifact）
- TypeScript 类型/接口：PascalCase（WorkPackage, ProjectMemory）
- TypeScript 枚举值：PascalCase（RequirementRunning, WaitingDecision）
- 文件名：kebab-case（model-config.service.ts, work-package.router.ts）
- 状态枚举（数据库存储值）：snake_case（pending_confirmation, waiting_decision）

## M0 明确不做

Developer/QA 智能体、自动代码生成/修改、本地代码读取、多模型路由、产物版本管理、Token 计费、云同步、权限/组织体系、插件市场。这些保留给 M1+ 阶段。
