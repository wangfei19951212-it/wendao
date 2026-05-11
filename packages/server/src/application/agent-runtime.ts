import { and, eq } from "drizzle-orm";
import { db } from "../db/index.js";
import {
  agentRuns,
  artifacts,
  workPackages,
  projects,
} from "../db/schema.js";
import { modelConfigService } from "./model-config.service.js";
import { progressEventService } from "./progress-event.service.js";
import { projectMemoryService } from "./project-memory.service.js";
import { workPackageService } from "./work-package.service.js";
import { callModel } from "../infrastructure/model-gateway.js";
import { renderPrompt, PM_STAGE_LABELS } from "../infrastructure/prompt-renderer.js";
import { projectFileService } from "../infrastructure/project-files.js";
import { secretStore } from "../infrastructure/secret-store.js";
import { generateId } from "../utils/id.js";
import { BizErrors } from "../utils/errors.js";
import {
  AgentRole,
  WorkPackageType,
  ArtifactType,
  ArtifactStatus,
  ProgressEventType,
  RelatedEntityType,
  ProjectStatus,
  ProjectPhase,
  AgentRunStatus,
  MemoryType,
  MemorySourceType,
} from "@wendao/shared";
import type { AgentRole as AgentRoleType } from "@wendao/shared";

// ===== 工作包类型 → 产物类型 映射 =====

const WORK_PACKAGE_TO_ARTIFACT: Record<string, { type: string; titlePrefix: string }> = {
  [WorkPackageType.RequirementAnalysis]: {
    type: ArtifactType.RequirementDraft,
    titlePrefix: "PM产品需求交付包",
  },
  [WorkPackageType.TechnicalDesign]: {
    type: ArtifactType.TechnicalPlan,
    titlePrefix: "Architect数据与底层设计交付包",
  },
  [WorkPackageType.TechnicalReview]: {
    type: ArtifactType.ReviewReport,
    titlePrefix: "Reviewer评审与落地配套交付包",
  },
};

const activeRunControllers = new Map<string, AbortController>();

// ===== Service =====

export const agentRuntime = {
  async recoverStaleRuns(maxAgeMs = 3 * 60_000) {
    const now = new Date();
    const staleStartedBefore = now.getTime() - maxAgeMs;
    const runningWorkPackages = await db.query.workPackages.findMany({
      where: eq(workPackages.status, "running"),
    });

    for (const wp of runningWorkPackages) {
      if (!wp.startedAt || Date.parse(wp.startedAt) > staleStartedBefore) {
        continue;
      }

      const completedAt = now.toISOString();
      const message =
        "服务重启或模型流式输出长时间无响应，已自动标记为失败，可在页面重试。";

      await db
        .update(agentRuns)
        .set({
          status: "failed",
          errorCode: "STALE_AGENT_RUN",
          errorMessage: message,
          completedAt,
        })
        .where(
          and(
            eq(agentRuns.workPackageId, wp.id),
            eq(agentRuns.status, "running"),
          ),
        );

      await workPackageService.updateStatus(wp.id, "failed", {
        completedAt,
      });

      await db
        .update(projects)
        .set({ status: ProjectStatus.Failed, updatedAt: completedAt })
        .where(eq(projects.id, wp.projectId));

      await progressEventService.create({
        projectId: wp.projectId,
        type: ProgressEventType.FlowFailed,
        title: "智能体执行超时",
        summary: message,
        relatedEntityType: RelatedEntityType.WorkPackage,
        relatedEntityId: wp.id,
      });
    }
  },

  /**
   * 执行工作包：获取默认模型 → 渲染 Prompt → 调用模型 → 保存结果
   * 异步执行，不抛出错误到调用方（错误记录在 agent_run 和 work_package 中）。
   */
  async execute(workPackageId: string) {
    const wp = await workPackageService.getById(workPackageId);
    const now = new Date().toISOString();

    // 1. 更新工作包状态为 running
    await workPackageService.updateStatus(workPackageId, "running", {
      startedAt: now,
    });

    // 2. 更新项目状态
    await db
      .update(projects)
      .set({ status: ProjectStatus.Planning, updatedAt: now })
      .where(eq(projects.id, wp.projectId));

    // 3. 获取默认模型
    const defaultModel = await modelConfigService.getDefaultModel();
    if (!defaultModel || !defaultModel.provider) {
      await this.failWorkPackage(wp.projectId, workPackageId, "NO_DEFAULT_MODEL", "尚未配置默认模型");
      return;
    }

    // 4. 获取 API Key
    const apiKey = secretStore.get(defaultModel.provider.apiKeyRef);
    if (!apiKey) {
      await this.failWorkPackage(wp.projectId, workPackageId, "API_KEY_MISSING", "API Key 未找到");
      return;
    }

    // 5. 获取项目记忆
    const memories = await projectMemoryService.listByProject(wp.projectId);

    // 6. 渲染 Prompt
    const inputContext = wp.inputContext
      ? JSON.parse(wp.inputContext)
      : {};
    const { systemMessage, userMessage } = renderPrompt({
      agentRole: wp.targetAgent as AgentRoleType,
      inputContext,
      memories: memories.map((m) => ({
        type: m.type,
        title: m.title,
        content: m.content,
      })),
    });

    // 7. 创建 AgentRun 记录
    const runId = generateId();
    await db.insert(agentRuns).values({
      id: runId,
      workPackageId,
      projectId: wp.projectId,
      agentRole: wp.targetAgent,
      modelConfigId: defaultModel.id,
      status: "running",
      promptSnapshot: JSON.stringify({ systemMessage, userMessage }),
      startedAt: now,
    });
    const abortController = new AbortController();
    activeRunControllers.set(runId, abortController);

    // 8. 记录进展事件：agent_started
    await progressEventService.create({
      projectId: wp.projectId,
      type: ProgressEventType.AgentStarted,
      title: `${agentLabel(wp.targetAgent)} 开始执行`,
      summary: wp.title,
      relatedEntityType: RelatedEntityType.AgentRun,
      relatedEntityId: runId,
    });

    // 9. 调用模型
    try {
      let lastPersistAt = 0;
      let persistPromise: Promise<unknown> = Promise.resolve();
      const response = await callModel({
        baseUrl: defaultModel.provider.baseUrl,
        apiKey,
        modelId: defaultModel.modelId,
        systemMessage,
        userMessage,
        signal: abortController.signal,
        onToken: (_token, fullContent) => {
          const nowMs = Date.now();
          if (nowMs - lastPersistAt < 500) return;
          lastPersistAt = nowMs;
          persistPromise = persistPromise.then(() =>
            db
              .update(agentRuns)
              .set({ responseText: fullContent })
              .where(eq(agentRuns.id, runId)),
          );
        },
      });
      await persistPromise;

      const completedAt = new Date().toISOString();
      const runAfterModel = await db.query.agentRuns.findFirst({
        where: eq(agentRuns.id, runId),
      });
      const wpAfterModel = await db.query.workPackages.findFirst({
        where: eq(workPackages.id, workPackageId),
      });
      if (
        runAfterModel?.status === AgentRunStatus.Cancelled ||
        wpAfterModel?.status === "cancelled"
      ) {
        return;
      }

      // 10. 更新 AgentRun 为成功
      await db
        .update(agentRuns)
        .set({
          status: "succeeded",
          responseText: response.content,
          completedAt,
        })
        .where(eq(agentRuns.id, runId));

      // 11. 创建产物
      const artifactMapping = WORK_PACKAGE_TO_ARTIFACT[wp.type];
      const artifactId = generateId();
      const artifactStatus =
        wp.type === WorkPackageType.TechnicalReview
          ? ArtifactStatus.Draft
          : ArtifactStatus.PendingConfirmation;

      // PM 各阶段动态标题
      let artifactTitle = artifactMapping.titlePrefix;
      const pmStage = inputContext.pm_stage as number | undefined;
      if (wp.type === WorkPackageType.RequirementAnalysis && pmStage) {
        const stageLabel = PM_STAGE_LABELS[pmStage] ?? `阶段${pmStage}`;
        artifactTitle = `PM产品需求交付包：${stageLabel}（${pmStage}/4）`;
      }

      await db.insert(artifacts).values({
        id: artifactId,
        projectId: wp.projectId,
        workPackageId,
        agentRunId: runId,
        type: artifactMapping.type,
        title: artifactTitle,
        contentMarkdown: response.content,
        status: artifactStatus,
        createdByAgent: wp.targetAgent,
        createdAt: completedAt,
        updatedAt: completedAt,
      });

      const project = await db.query.projects.findFirst({
        where: eq(projects.id, wp.projectId),
      });
      if (project) {
        const artifactPath = await projectFileService.writeArtifact({
          projectId: wp.projectId,
          projectName: project.name,
          artifactId,
          artifactType: artifactMapping.type,
          title: artifactTitle,
          contentMarkdown: response.content,
        });

        await progressEventService.create({
          projectId: wp.projectId,
          type: ProgressEventType.ArtifactCreated,
          title: `${artifactTitle}已写入文件`,
          summary: artifactPath,
          relatedEntityType: RelatedEntityType.Artifact,
          relatedEntityId: artifactId,
        });
      }

      // 12. 更新工作包为完成
      await workPackageService.updateStatus(workPackageId, "completed", {
        completedAt,
      });

      // 13. 记录进展事件
      await progressEventService.create({
        projectId: wp.projectId,
        type: ProgressEventType.AgentCompleted,
        title: `${agentLabel(wp.targetAgent)} 执行完成`,
        relatedEntityType: RelatedEntityType.AgentRun,
        relatedEntityId: runId,
      });

      await progressEventService.create({
        projectId: wp.projectId,
        type: ProgressEventType.ArtifactCreated,
        title: `${artifactTitle}已生成`,
        summary: `等待${wp.type === WorkPackageType.TechnicalReview ? "查看" : "确认"}`,
        relatedEntityType: RelatedEntityType.Artifact,
        relatedEntityId: artifactId,
      });

      // 14. 后续流程处理
      await this.handlePostExecution(wp.projectId, wp.type, artifactId, response.content);
    } catch (error) {
      const completedAt = new Date().toISOString();
      const latestRun = await db.query.agentRuns.findFirst({
        where: eq(agentRuns.id, runId),
      });
      const latestWorkPackage = await db.query.workPackages.findFirst({
        where: eq(workPackages.id, workPackageId),
      });
      if (
        latestRun?.status === AgentRunStatus.Cancelled ||
        latestWorkPackage?.status === "cancelled"
      ) {
        return;
      }

      const errMsg = error instanceof Error ? error.message : String(error);
      const errCode =
        error instanceof Error && "code" in error
          ? (error as { code: string }).code
          : "UNKNOWN";

      // 更新 AgentRun 为失败
      await db
        .update(agentRuns)
        .set({
          status: "failed",
          errorCode: errCode,
          errorMessage: errMsg,
          completedAt,
        })
        .where(eq(agentRuns.id, runId));

      await this.failWorkPackage(wp.projectId, workPackageId, errCode, errMsg);
    } finally {
      activeRunControllers.delete(runId);
    }
  },

  /**
   * 用户在智能体执行中介入：取消当前运行，记录补充说明，并用同阶段新工作包重跑。
   */
  async intervene(projectId: string, message: string) {
    const project = await db.query.projects.findFirst({
      where: eq(projects.id, projectId),
    });
    if (!project) throw BizErrors.NOT_FOUND("project");
    if (!message.trim()) throw BizErrors.VALIDATION("介入说明不能为空");

    const runningWp = await db.query.workPackages.findFirst({
      where: and(
        eq(workPackages.projectId, projectId),
        eq(workPackages.status, "running"),
      ),
    });
    if (!runningWp) {
      throw BizErrors.INVALID_ACTION("当前没有正在执行的智能体");
    }

    const runningRun = await db.query.agentRuns.findFirst({
      where: and(
        eq(agentRuns.workPackageId, runningWp.id),
        eq(agentRuns.status, AgentRunStatus.Running),
      ),
    });
    if (!runningRun) {
      throw BizErrors.INVALID_ACTION("当前没有正在执行的智能体调用");
    }

    const now = new Date().toISOString();
    const intervention = message.trim();

    await projectMemoryService.create({
      projectId,
      type: MemoryType.UserDecision,
      title: `${agentLabel(runningWp.targetAgent)} 执行中介入`,
      content: intervention,
      sourceType: MemorySourceType.UserInput,
      sourceId: runningRun.id,
    });

    await db
      .update(agentRuns)
      .set({
        status: AgentRunStatus.Cancelled,
        errorCode: "USER_INTERVENTION",
        errorMessage: "用户介入，已中止本次智能体执行",
        completedAt: now,
      })
      .where(eq(agentRuns.id, runningRun.id));

    await workPackageService.updateStatus(runningWp.id, "cancelled", {
      completedAt: now,
    });

    activeRunControllers.get(runningRun.id)?.abort();

    await progressEventService.create({
      projectId,
      type: ProgressEventType.UserIntervened,
      title: "用户介入智能体执行",
      summary: intervention,
      relatedEntityType: RelatedEntityType.AgentRun,
      relatedEntityId: runningRun.id,
    });

    const originalInputContext = runningWp.inputContext
      ? JSON.parse(runningWp.inputContext)
      : {};
    const originalOutputRequirements = runningWp.outputRequirements
      ? JSON.parse(runningWp.outputRequirements)
      : undefined;
    const { id: replacementWorkPackageId } = await workPackageService.create({
      projectId,
      type: runningWp.type as WorkPackageType,
      phase: runningWp.phase as ProjectPhase,
      targetAgent: runningWp.targetAgent as AgentRoleType,
      title: `${runningWp.title}（已介入重跑）`,
      goal: runningWp.goal,
      inputContext: {
        ...originalInputContext,
        user_intervention: intervention,
      },
      outputRequirements: originalOutputRequirements,
      acceptanceCriteria: runningWp.acceptanceCriteria ?? undefined,
    });

    await db
      .update(projects)
      .set({
        status: ProjectStatus.Planning,
        phase: runningWp.phase,
        updatedAt: now,
      })
      .where(eq(projects.id, projectId));

    await progressEventService.create({
      projectId,
      type: ProgressEventType.WorkPackageCreated,
      title: "介入后的工作包已创建",
      summary: "已带入用户补充说明并重新执行当前阶段",
      relatedEntityType: RelatedEntityType.WorkPackage,
      relatedEntityId: replacementWorkPackageId,
    });

    this.execute(replacementWorkPackageId).catch(() => {});

    return {
      cancelledWorkPackageId: runningWp.id,
      cancelledAgentRunId: runningRun.id,
      workPackageId: replacementWorkPackageId,
    };
  },

  /**
   * 执行完成后的后续流程处理（Coordinator 逻辑）
   */
  async handlePostExecution(
    projectId: string,
    workPackageType: string,
    artifactId: string,
    responseContent: string,
  ) {
    const now = new Date().toISOString();

    if (workPackageType === WorkPackageType.RequirementAnalysis) {
      // PM 完成 → 等待用户确认需求
      await db
        .update(projects)
        .set({
          status: ProjectStatus.WaitingDecision,
          updatedAt: now,
        })
        .where(eq(projects.id, projectId));
    } else if (workPackageType === WorkPackageType.TechnicalDesign) {
      // Architect 完成 → 自动创建 Reviewer 工作包并执行
      await this.triggerReviewer(projectId, artifactId, responseContent);
    } else if (workPackageType === WorkPackageType.TechnicalReview) {
      // Reviewer 完成 → 检查是否有阻塞风险
      await this.handleReviewResult(projectId, artifactId, responseContent);
    }
  },

  /**
   * 触发 Reviewer
   */
  async triggerReviewer(
    projectId: string,
    technicalPlanArtifactId: string,
    technicalPlanContent: string,
  ) {
    const now = new Date().toISOString();
    const memories = await projectMemoryService.listByProject(projectId);

    const { id: wpId } = await workPackageService.create({
      projectId,
      type: WorkPackageType.TechnicalReview,
      phase: ProjectPhase.TechnicalReview,
      targetAgent: AgentRole.Reviewer,
      title: "技术方案评审",
      goal: "审查数据与底层设计是否满足已确认产品需求交付包，重点检查需求覆盖、字段状态权限一致性、阻塞问题、非阻塞建议和需要用户决策的问题",
      inputContext: {
        technical_plan: technicalPlanContent,
      },
      outputRequirements: {
        sections: [
          "需求评审纪要",
          "需求符合度检查",
          "字段状态权限一致性检查",
          "技术产物一致性检查",
          "阻塞问题",
          "非阻塞建议",
          "已接受风险",
          "过度设计检查",
          "安全与数据风险",
          "待确认问题清单",
          "需求变更记录",
          "版本迭代范围清单",
          "下一步建议",
        ],
      },
      acceptanceCriteria: [
        "必须检查方案是否满足 MVP 范围和不做事项",
        "必须检查字段说明清单、数据字典、枚举状态值和角色权限是否被技术方案覆盖",
        "必须检查数据库表结构、ER 图、接口清单和字典编码规则的一致性",
        "必须区分阻塞问题和非阻塞建议",
        "必须给出是否通过的总体结论",
        "最后必须输出固定文本：是否存在阻塞风险：是/否",
      ].join("\n"),
    });

    await db
      .update(projects)
      .set({ phase: ProjectPhase.TechnicalReview, updatedAt: now })
      .where(eq(projects.id, projectId));

    await progressEventService.create({
      projectId,
      type: ProgressEventType.WorkPackageCreated,
      title: "Reviewer 工作包已创建",
      summary: "自动触发技术方案评审",
      relatedEntityType: RelatedEntityType.WorkPackage,
      relatedEntityId: wpId,
    });

    // 异步执行 Reviewer
    this.execute(wpId).catch(() => {});
  },

  /**
   * 处理评审结果：检查阻塞风险
   */
  async handleReviewResult(
    projectId: string,
    reviewArtifactId: string,
    reviewContent: string,
  ) {
    const now = new Date().toISOString();
    const hasBlockingRisks = /是否存在阻塞风险：是/.test(reviewContent);

    if (hasBlockingRisks) {
      // 创建 Decision
      const decisionId = generateId();

      // 从评审报告中提取阻塞问题段落，兼容旧模板的“阻塞风险”
      const blockingSection = extractFirstSection(reviewContent, [
        "阻塞问题",
        "阻塞风险",
        "Blocking Risks",
      ]);
      const decisionSection = extractFirstSection(reviewContent, [
        "建议进入决策台的问题",
        "需要用户决策",
      ]);

      await db.insert((await import("../db/schema.js")).decisions).values({
        id: decisionId,
        projectId,
        workPackageId: (
          await db.query.artifacts.findFirst({
            where: eq(artifacts.id, reviewArtifactId),
          })
        )!.workPackageId,
        artifactId: reviewArtifactId,
        title: "技术方案存在阻塞风险",
        background:
          blockingSection ||
          decisionSection ||
          "评审发现阻塞风险，请查看评审报告详情。",
        recommendation:
          decisionSection || "建议处理阻塞风险后再继续",
        impact: "如不处理，可能导致项目实施失败",
        status: "pending",
        createdByAgent: AgentRole.Reviewer,
        createdAt: now,
      });

      await db
        .update(projects)
        .set({ status: ProjectStatus.WaitingDecision, updatedAt: now })
        .where(eq(projects.id, projectId));

      await progressEventService.create({
        projectId,
        type: ProgressEventType.DecisionCreated,
        title: "需要用户决策",
        summary: "技术方案评审发现阻塞风险",
        relatedEntityType: RelatedEntityType.Decision,
        relatedEntityId: decisionId,
      });
    } else {
      // 无阻塞风险 → 完成 M0
      await db
        .update(projects)
        .set({
          status: ProjectStatus.CompletedM0,
          phase: ProjectPhase.Completed,
          updatedAt: now,
        })
        .where(eq(projects.id, projectId));

      await progressEventService.create({
        projectId,
        type: ProgressEventType.AgentCompleted,
        title: "M0 流程完成",
        summary: "所有阶段已完成，无阻塞风险",
        relatedEntityType: RelatedEntityType.Project,
        relatedEntityId: projectId,
      });
    }
  },

  /**
   * 标记工作包失败 + 更新项目状态
   */
  async failWorkPackage(
    projectId: string,
    workPackageId: string,
    errorCode: string,
    errorMessage: string,
  ) {
    const now = new Date().toISOString();
    await workPackageService.updateStatus(workPackageId, "failed", {
      completedAt: now,
    });

    await db
      .update(projects)
      .set({ status: ProjectStatus.Failed, updatedAt: now })
      .where(eq(projects.id, projectId));

    await progressEventService.create({
      projectId,
      type: ProgressEventType.FlowFailed,
      title: "流程执行失败",
      summary: `${errorCode}: ${errorMessage}`,
      relatedEntityType: RelatedEntityType.WorkPackage,
      relatedEntityId: workPackageId,
    });
  },
};

// ===== Helpers =====

function agentLabel(role: string): string {
  const labels: Record<string, string> = {
    pm: "PM",
    architect: "Architect",
    reviewer: "Reviewer",
  };
  return labels[role] ?? role;
}

function extractSection(markdown: string, sectionName: string): string | null {
  const regex = new RegExp(
    `##\\s*\\d*\\.?\\s*${sectionName}[^\\n]*\\n([\\s\\S]*?)(?=\\n##\\s|$)`,
  );
  const match = markdown.match(regex);
  return match ? match[1].trim() : null;
}

function extractFirstSection(
  markdown: string,
  sectionNames: string[],
): string | null {
  for (const sectionName of sectionNames) {
    const section = extractSection(markdown, sectionName);
    if (section) return section;
  }
  return null;
}
