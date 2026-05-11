import { eq } from "drizzle-orm";
import { db } from "../db/index.js";
import { decisions, projects, artifacts } from "../db/schema.js";
import { BizErrors } from "../utils/errors.js";
import { progressEventService } from "./progress-event.service.js";
import { projectMemoryService } from "./project-memory.service.js";
import { workPackageService } from "./work-package.service.js";
import { agentRuntime } from "./agent-runtime.js";
import {
  DecisionStatus,
  ProjectStatus,
  ProjectPhase,
  ArtifactStatus,
  MemoryType,
  MemorySourceType,
  ProgressEventType,
  RelatedEntityType,
  WorkPackageType,
  AgentRole,
} from "@wendao/shared";

// ===== Service =====

export const decisionService = {
  async listByProject(projectId: string, status?: string) {
    const list = await db.query.decisions.findMany({
      where: eq(decisions.projectId, projectId),
    });
    if (status) {
      return list.filter((d) => d.status === status);
    }
    return list;
  },

  async getById(id: string) {
    const decision = await db.query.decisions.findFirst({
      where: eq(decisions.id, id),
    });
    if (!decision) throw BizErrors.NOT_FOUND("decision");
    return decision;
  },

  /**
   * 处理决策：confirm / modify_confirm / redo
   */
  async resolve(
    decisionId: string,
    action: "confirm" | "modify_confirm" | "redo",
    userResponse: string,
  ) {
    const decision = await this.getById(decisionId);

    // 幂等守卫
    if (
      decision.status === DecisionStatus.Confirmed ||
      decision.status === DecisionStatus.ModifiedConfirmed ||
      decision.status === DecisionStatus.RedoRequested
    ) {
      return {
        decisionId,
        status: decision.status,
        projectStatus: (
          await db.query.projects.findFirst({
            where: eq(projects.id, decision.projectId),
          })
        )?.status,
      };
    }

    if (decision.status !== DecisionStatus.Pending) {
      throw BizErrors.ALREADY_RESOLVED("decision");
    }

    const now = new Date().toISOString();

    if (action === "confirm" || action === "modify_confirm") {
      return this.handleConfirm(decision, action, userResponse, now);
    } else if (action === "redo") {
      return this.handleRedo(decision, userResponse, now);
    }

    throw BizErrors.INVALID_ACTION(`不支持的操作: ${action}`);
  },

  async handleConfirm(
    decision: { id: string; projectId: string; artifactId: string | null },
    action: "confirm" | "modify_confirm",
    userResponse: string,
    now: string,
  ) {
    const newStatus =
      action === "confirm"
        ? DecisionStatus.Confirmed
        : DecisionStatus.ModifiedConfirmed;

    // 更新决策状态
    await db
      .update(decisions)
      .set({ status: newStatus, userResponse, resolvedAt: now })
      .where(eq(decisions.id, decision.id));

    // 写入记忆
    await projectMemoryService.create({
      projectId: decision.projectId,
      type: MemoryType.UserDecision,
      title: action === "confirm" ? "用户确认决策" : "用户修改后确认决策",
      content: userResponse,
      sourceType: MemorySourceType.Decision,
      sourceId: decision.id,
    });

    // 完成 M0
    await db
      .update(projects)
      .set({
        status: ProjectStatus.CompletedM0,
        phase: ProjectPhase.Completed,
        updatedAt: now,
      })
      .where(eq(projects.id, decision.projectId));

    await progressEventService.create({
      projectId: decision.projectId,
      type: ProgressEventType.DecisionResolved,
      title: "决策已处理",
      summary: `用户选择了${action === "confirm" ? "确认" : "修改后确认"}`,
      relatedEntityType: RelatedEntityType.Decision,
      relatedEntityId: decision.id,
    });

    await progressEventService.create({
      projectId: decision.projectId,
      type: ProgressEventType.AgentCompleted,
      title: "M0 流程完成",
      summary: "所有阶段已完成",
      relatedEntityType: RelatedEntityType.Project,
      relatedEntityId: decision.projectId,
    });

    return {
      decisionId: decision.id,
      status: newStatus,
      projectStatus: ProjectStatus.CompletedM0,
    };
  },

  async handleRedo(
    decision: { id: string; projectId: string; artifactId: string | null },
    userResponse: string,
    now: string,
  ) {
    // 更新决策状态
    await db
      .update(decisions)
      .set({
        status: DecisionStatus.RedoRequested,
        userResponse,
        resolvedAt: now,
      })
      .where(eq(decisions.id, decision.id));

    // 写入记忆
    await projectMemoryService.create({
      projectId: decision.projectId,
      type: MemoryType.UserDecision,
      title: "用户要求重做技术方案",
      content: userResponse,
      sourceType: MemorySourceType.Decision,
      sourceId: decision.id,
    });

    // 将原技术方案标记为 superseded
    if (decision.artifactId) {
      await db
        .update(artifacts)
        .set({ status: ArtifactStatus.Superseded, updatedAt: now })
        .where(eq(artifacts.id, decision.artifactId));
    }

    // 创建新的 Architect 工作包
    const memories = await projectMemoryService.listByProject(
      decision.projectId,
    );
    const confirmedReq = memories.find(
      (m) => m.type === MemoryType.ConfirmedRequirement,
    );

    const { id: wpId } = await workPackageService.create({
      projectId: decision.projectId,
      type: WorkPackageType.TechnicalDesign,
      phase: ProjectPhase.TechnicalDesign,
      targetAgent: AgentRole.Architect,
      title: "数据与底层设计（重做）",
      goal: "根据用户反馈重新生成数据与底层设计交付包，必须继承已确认产品需求交付包中的范围、字段、状态、权限和验收标准",
      inputContext: {
        confirmed_requirements: confirmedReq?.content ?? "",
        redo_reason: userResponse,
      },
      outputRequirements: {
        sections: [
          "方案摘要",
          "继承的需求约束",
          "技术路线",
          "架构总览",
          "模块划分",
          "数据模型",
          "数据库表结构设计",
          "核心实体关系ER图",
          "接口清单",
          "字典编码规则设计",
          "状态流转",
          "错误处理",
          "安全与隐私",
          "实施顺序",
          "技术风险",
          "需要用户决策",
        ],
      },
      acceptanceCriteria: [
        "必须继承字段说明清单、数据字典、枚举状态值和角色权限矩阵",
        "必须包含数据库表结构设计、核心实体关系 ER 图、接口清单和字典编码规则设计",
        "必须说明重做反馈如何被处理",
      ].join("\n"),
    });

    // 更新项目状态
    await db
      .update(projects)
      .set({
        status: ProjectStatus.Planning,
        phase: ProjectPhase.TechnicalDesign,
        updatedAt: now,
      })
      .where(eq(projects.id, decision.projectId));

    await progressEventService.create({
      projectId: decision.projectId,
      type: ProgressEventType.DecisionResolved,
      title: "决策已处理 - 重做",
      summary: "用户要求重新设计技术方案",
      relatedEntityType: RelatedEntityType.Decision,
      relatedEntityId: decision.id,
    });

    await progressEventService.create({
      projectId: decision.projectId,
      type: ProgressEventType.WorkPackageCreated,
      title: "Architect 工作包已创建（重做）",
      summary: "重新生成数据与底层设计交付包",
      relatedEntityType: RelatedEntityType.WorkPackage,
      relatedEntityId: wpId,
    });

    // 异步执行 Architect
    agentRuntime.execute(wpId).catch(() => {});

    return {
      decisionId: decision.id,
      status: DecisionStatus.RedoRequested,
      projectStatus: ProjectStatus.Planning,
    };
  },
};
