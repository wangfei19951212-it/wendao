import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";
import { relations } from "drizzle-orm";

// ============================================================
// Helper: 通用时间戳字段
// ============================================================

const timestamps = {
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
};

// ============================================================
// 1. model_providers — 模型供应商
// ============================================================

export const modelProviders = sqliteTable("model_providers", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  baseUrl: text("base_url").notNull(),
  apiKeyRef: text("api_key_ref").notNull(), // secret://provider/{id}
  status: text("status").notNull().default("untested"), // untested | available | failed
  lastTestedAt: text("last_tested_at"),
  ...timestamps,
});

// ============================================================
// 2. model_configs — 模型配置
// ============================================================

export const modelConfigs = sqliteTable("model_configs", {
  id: text("id").primaryKey(),
  providerId: text("provider_id")
    .notNull()
    .references(() => modelProviders.id),
  modelId: text("model_id").notNull(), // 用户手动填写的模型 ID
  displayName: text("display_name").notNull(),
  isDefault: integer("is_default", { mode: "boolean" }).notNull().default(false),
  status: text("status").notNull().default("untested"), // untested | available | failed
  ...timestamps,
});

// ============================================================
// 3. projects — 项目
// ============================================================

export const projects = sqliteTable("projects", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  goal: text("goal").notNull(),
  techPreferences: text("tech_preferences"),
  status: text("status").notNull().default("draft"), // draft | planning | waiting_decision | completed_m0 | failed | paused
  phase: text("phase"), // requirement_analysis | technical_design | technical_review | completed
  ...timestamps,
});

// ============================================================
// 4. work_packages — 工作包
// ============================================================

export const workPackages = sqliteTable("work_packages", {
  id: text("id").primaryKey(),
  projectId: text("project_id")
    .notNull()
    .references(() => projects.id),
  type: text("type").notNull(), // requirement_analysis | technical_design | technical_review
  phase: text("phase").notNull(), // requirement_analysis | technical_design | technical_review
  targetAgent: text("target_agent").notNull(), // pm | architect | reviewer
  title: text("title").notNull(),
  goal: text("goal").notNull(),
  inputContext: text("input_context"), // JSON string
  outputRequirements: text("output_requirements"), // JSON string
  acceptanceCriteria: text("acceptance_criteria"),
  status: text("status").notNull().default("pending"), // pending | running | completed | failed | cancelled
  retryCount: integer("retry_count").notNull().default(0),
  createdAt: text("created_at").notNull(),
  startedAt: text("started_at"),
  completedAt: text("completed_at"),
});

// ============================================================
// 5. agent_runs — 智能体执行记录
// ============================================================

export const agentRuns = sqliteTable("agent_runs", {
  id: text("id").primaryKey(),
  workPackageId: text("work_package_id")
    .notNull()
    .references(() => workPackages.id),
  projectId: text("project_id")
    .notNull()
    .references(() => projects.id),
  agentRole: text("agent_role").notNull(), // pm | architect | reviewer
  modelConfigId: text("model_config_id")
    .notNull()
    .references(() => modelConfigs.id),
  status: text("status").notNull().default("running"), // running | succeeded | failed | cancelled
  promptSnapshot: text("prompt_snapshot"),
  responseText: text("response_text"),
  errorCode: text("error_code"),
  errorMessage: text("error_message"),
  startedAt: text("started_at").notNull(),
  completedAt: text("completed_at"),
});

// ============================================================
// 6. artifacts — 产物
// ============================================================

export const artifacts = sqliteTable("artifacts", {
  id: text("id").primaryKey(),
  projectId: text("project_id")
    .notNull()
    .references(() => projects.id),
  workPackageId: text("work_package_id")
    .notNull()
    .references(() => workPackages.id),
  agentRunId: text("agent_run_id")
    .notNull()
    .references(() => agentRuns.id),
  type: text("type").notNull(), // requirement_draft | technical_plan | review_report
  title: text("title").notNull(),
  contentMarkdown: text("content_markdown").notNull(),
  status: text("status").notNull().default("draft"), // draft | pending_confirmation | confirmed | superseded | discarded
  createdByAgent: text("created_by_agent").notNull(), // pm | architect | reviewer
  ...timestamps,
});

// ============================================================
// 7. decisions — 决策
// ============================================================

export const decisions = sqliteTable("decisions", {
  id: text("id").primaryKey(),
  projectId: text("project_id")
    .notNull()
    .references(() => projects.id),
  workPackageId: text("work_package_id")
    .notNull()
    .references(() => workPackages.id),
  artifactId: text("artifact_id").references(() => artifacts.id),
  title: text("title").notNull(),
  background: text("background"),
  recommendation: text("recommendation"),
  impact: text("impact"),
  status: text("status").notNull().default("pending"), // pending | confirmed | modified_confirmed | redo_requested | closed
  userResponse: text("user_response"),
  createdByAgent: text("created_by_agent").notNull(), // pm | architect | reviewer
  createdAt: text("created_at").notNull(),
  resolvedAt: text("resolved_at"),
});

// ============================================================
// 8. project_memories — 项目记忆
// ============================================================

export const projectMemories = sqliteTable("project_memories", {
  id: text("id").primaryKey(),
  projectId: text("project_id")
    .notNull()
    .references(() => projects.id),
  type: text("type").notNull(), // project_goal | confirmed_requirement | excluded_scope | user_decision | confirmed_technical_plan
  title: text("title").notNull(),
  content: text("content").notNull(),
  sourceType: text("source_type").notNull(), // user_input | artifact | decision | system
  sourceId: text("source_id"),
  status: text("status").notNull().default("active"), // active | inactive
  ...timestamps,
});

// ============================================================
// 9. progress_events — 进展事件
// ============================================================

export const progressEvents = sqliteTable("progress_events", {
  id: text("id").primaryKey(),
  projectId: text("project_id")
    .notNull()
    .references(() => projects.id),
  type: text("type").notNull(), // project_created | work_package_created | agent_started | agent_completed | artifact_created | decision_created | decision_resolved | user_intervened | flow_failed
  title: text("title").notNull(),
  summary: text("summary"),
  relatedEntityType: text("related_entity_type"), // project | work_package | agent_run | artifact | decision
  relatedEntityId: text("related_entity_id"),
  createdAt: text("created_at").notNull(),
});

// ============================================================
// Relations
// ============================================================

export const modelProvidersRelations = relations(modelProviders, ({ many }) => ({
  configs: many(modelConfigs),
}));

export const modelConfigsRelations = relations(modelConfigs, ({ one }) => ({
  provider: one(modelProviders, {
    fields: [modelConfigs.providerId],
    references: [modelProviders.id],
  }),
}));

export const projectsRelations = relations(projects, ({ many }) => ({
  workPackages: many(workPackages),
  artifacts: many(artifacts),
  decisions: many(decisions),
  memories: many(projectMemories),
  progressEvents: many(progressEvents),
}));

export const workPackagesRelations = relations(
  workPackages,
  ({ one, many }) => ({
    project: one(projects, {
      fields: [workPackages.projectId],
      references: [projects.id],
    }),
    agentRuns: many(agentRuns),
    artifacts: many(artifacts),
    decisions: many(decisions),
  })
);

export const agentRunsRelations = relations(agentRuns, ({ one }) => ({
  workPackage: one(workPackages, {
    fields: [agentRuns.workPackageId],
    references: [workPackages.id],
  }),
  project: one(projects, {
    fields: [agentRuns.projectId],
    references: [projects.id],
  }),
  modelConfig: one(modelConfigs, {
    fields: [agentRuns.modelConfigId],
    references: [modelConfigs.id],
  }),
}));

export const artifactsRelations = relations(artifacts, ({ one }) => ({
  project: one(projects, {
    fields: [artifacts.projectId],
    references: [projects.id],
  }),
  workPackage: one(workPackages, {
    fields: [artifacts.workPackageId],
    references: [workPackages.id],
  }),
  agentRun: one(agentRuns, {
    fields: [artifacts.agentRunId],
    references: [agentRuns.id],
  }),
}));

export const decisionsRelations = relations(decisions, ({ one }) => ({
  project: one(projects, {
    fields: [decisions.projectId],
    references: [projects.id],
  }),
  workPackage: one(workPackages, {
    fields: [decisions.workPackageId],
    references: [workPackages.id],
  }),
  artifact: one(artifacts, {
    fields: [decisions.artifactId],
    references: [artifacts.id],
  }),
}));

export const projectMemoriesRelations = relations(
  projectMemories,
  ({ one }) => ({
    project: one(projects, {
      fields: [projectMemories.projectId],
      references: [projects.id],
    }),
  })
);

export const progressEventsRelations = relations(
  progressEvents,
  ({ one }) => ({
    project: one(projects, {
      fields: [progressEvents.projectId],
      references: [projects.id],
    }),
  })
);
