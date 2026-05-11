import { eq } from "drizzle-orm";
import { db } from "../db/index.js";
import { artifacts, projects } from "../db/schema.js";
import { BizErrors } from "../utils/errors.js";
import { progressEventService } from "./progress-event.service.js";
import { projectMemoryService } from "./project-memory.service.js";
import { workPackageService } from "./work-package.service.js";
import { agentRuntime } from "./agent-runtime.js";
import {
  ArtifactType,
  ArtifactStatus,
  ProjectStatus,
  ProjectPhase,
  MemoryType,
  MemorySourceType,
  ProgressEventType,
  RelatedEntityType,
  WorkPackageType,
  AgentRole,
} from "@wendao/shared";

// ===== Service =====

export const artifactService = {
  async listByProject(projectId: string) {
    const list = await db.query.artifacts.findMany({
      where: eq(artifacts.projectId, projectId),
    });
    return list;
  },

  async getById(id: string) {
    const artifact = await db.query.artifacts.findFirst({
      where: eq(artifacts.id, id),
    });
    if (!artifact) throw BizErrors.NOT_FOUND("artifact");
    return artifact;
  },

  /**
   * 确认产物。根据产物类型触发不同后续流程：
   * - requirement_draft → 写入记忆 + 创建 Architect 工作包 + 执行
   * - technical_plan → 写入记忆
   */
  async confirmArtifact(artifactId: string, userNote?: string) {
    const artifact = await this.getById(artifactId);

    // 幂等守卫
    if (artifact.status === ArtifactStatus.Confirmed) {
      return { artifactId, status: artifact.status };
    }

    if (artifact.status !== ArtifactStatus.PendingConfirmation) {
      throw BizErrors.NOT_CONFIRMABLE("artifact");
    }

    const now = new Date().toISOString();

    // 更新产物状态
    await db
      .update(artifacts)
      .set({ status: ArtifactStatus.Confirmed, updatedAt: now })
      .where(eq(artifacts.id, artifactId));

    if (artifact.type === ArtifactType.RequirementDraft) {
      await this.handleRequirementConfirmed(artifact, userNote);
    } else if (artifact.type === ArtifactType.TechnicalPlan) {
      await this.handleTechnicalPlanConfirmed(artifact, userNote);
    }

    return { artifactId, status: ArtifactStatus.Confirmed };
  },

  /**
   * 需求确认 → 根据 PM 阶段决定下一步：
   * - 阶段 1-3：保存本阶段产出到记忆 + 创建下一阶段 PM 工作包
   * - 阶段 4（或无阶段标记）：合并所有阶段 → 提取记忆 → 触发 Architect
   */
  async handleRequirementConfirmed(
    artifact: {
      id: string;
      projectId: string;
      workPackageId: string;
      contentMarkdown: string;
    },
    userNote?: string,
  ) {
    // 获取工作包以读取 pm_stage
    const wp = await workPackageService.getById(artifact.workPackageId);
    const inputContext = wp.inputContext ? JSON.parse(wp.inputContext) : {};
    const pmStage = (inputContext.pm_stage as number) || 0;

    if (pmStage >= 1 && pmStage < 4) {
      await this.handlePmStageConfirmed(artifact, inputContext, pmStage, userNote);
    } else {
      await this.handleFinalRequirementConfirmed(artifact, inputContext, userNote);
    }
  },

  /**
   * PM 阶段 1-3 确认 → 保存记忆 + 创建下一阶段工作包
   */
  async handlePmStageConfirmed(
    artifact: { id: string; projectId: string; contentMarkdown: string },
    inputContext: Record<string, unknown>,
    currentStage: number,
    userNote?: string,
  ) {
    const now = new Date().toISOString();
    const nextStage = currentStage + 1;

    const stageLabels: Record<number, string> = {
      1: "前期调研",
      2: "业务流程与结构",
      3: "功能与交互设计",
      4: "PRD与规格定义",
    };

    // 保存当前阶段产出到记忆
    const stageMemoryTypes: Record<number, MemoryType> = {
      1: MemoryType.PmStage1Output,
      2: MemoryType.PmStage2Output,
      3: MemoryType.PmStage3Output,
    };
    await projectMemoryService.create({
      projectId: artifact.projectId,
      type: stageMemoryTypes[currentStage],
      title: `PM阶段${currentStage}：${stageLabels[currentStage]}`,
      content: artifact.contentMarkdown,
      sourceType: MemorySourceType.Artifact,
      sourceId: artifact.id,
    });

    // 阶段2确认时额外提取业务流程和权限记忆
    if (currentStage === 2) {
      const businessFlow = extractFirstSection(artifact.contentMarkdown, [
        "整体业务流程图",
        "细分模块业务流程图",
      ]);
      if (businessFlow) {
        await projectMemoryService.create({
          projectId: artifact.projectId,
          type: MemoryType.BusinessFlow,
          title: "业务流程",
          content: businessFlow,
          sourceType: MemorySourceType.Artifact,
          sourceId: artifact.id,
        });
      }
      const rolePermissions = extractSection(artifact.contentMarkdown, "角色权限矩阵");
      if (rolePermissions) {
        await projectMemoryService.create({
          projectId: artifact.projectId,
          type: MemoryType.RolePermissions,
          title: "角色权限矩阵",
          content: rolePermissions,
          sourceType: MemorySourceType.Artifact,
          sourceId: artifact.id,
        });
      }
    }

    // 如果用户有备注，写入记忆
    if (userNote?.trim()) {
      await projectMemoryService.create({
        projectId: artifact.projectId,
        type: MemoryType.UserDecision,
        title: `用户确认PM阶段${currentStage}时的备注`,
        content: userNote,
        sourceType: MemorySourceType.UserInput,
      });
    }

    // 记录进展事件
    await progressEventService.create({
      projectId: artifact.projectId,
      type: ProgressEventType.DecisionResolved,
      title: `PM阶段${currentStage}已确认`,
      summary: `用户确认了${stageLabels[currentStage]}，进入阶段${nextStage}`,
      relatedEntityType: RelatedEntityType.Artifact,
      relatedEntityId: artifact.id,
    });

    // 构建下一阶段的 inputContext，带入所有已确认阶段的产出
    const nextInputContext: Record<string, unknown> = {
      project_name: inputContext.project_name,
      project_goal: inputContext.project_goal,
      pm_stage: nextStage,
    };
    if (inputContext.tech_preferences) {
      nextInputContext.tech_preferences = inputContext.tech_preferences;
    }
    // 传递所有已确认阶段产出
    for (let s = 1; s <= currentStage; s++) {
      const key = `pm_stage_${s}_output`;
      if (s === currentStage) {
        nextInputContext[key] = artifact.contentMarkdown;
      } else if (inputContext[key]) {
        nextInputContext[key] = inputContext[key];
      }
    }

    // 创建下一阶段 PM 工作包
    const nextSections: Record<number, string[]> = {
      2: ["整体业务流程图", "细分模块业务流程图", "角色权限矩阵", "业务规则说明", "信息架构图", "页面导航层级图"],
      3: ["功能模块拆分清单", "原型说明", "页面交互规则说明", "状态流转图", "异常场景处理方案", "弹窗提示空状态规范"],
      4: ["PRD产品需求文档", "字段说明清单", "数据字典", "枚举值状态值定义表", "验收标准", "待确认问题清单", "需求变更记录", "版本迭代范围清单"],
    };
    const nextGoals: Record<number, string> = {
      2: "基于已确认的前期调研，设计业务流程、角色权限矩阵、业务规则和信息架构",
      3: "基于已确认的调研和流程，设计功能模块、页面原型、交互规则、状态流转和异常处理",
      4: "基于前三个阶段的成果，编写 PRD、字段清单、数据字典、枚举定义和验收标准",
    };

    const { id: wpId } = await workPackageService.create({
      projectId: artifact.projectId,
      type: WorkPackageType.RequirementAnalysis,
      phase: ProjectPhase.RequirementAnalysis,
      targetAgent: AgentRole.Pm,
      title: `产品需求交付包：${stageLabels[nextStage]}（${nextStage}/4）`,
      goal: nextGoals[nextStage],
      inputContext: nextInputContext,
      outputRequirements: { sections: nextSections[nextStage] },
    });

    // 更新项目状态为 planning
    await db
      .update(projects)
      .set({ status: ProjectStatus.Planning, updatedAt: now })
      .where(eq(projects.id, artifact.projectId));

    // 记录进展事件
    await progressEventService.create({
      projectId: artifact.projectId,
      type: ProgressEventType.WorkPackageCreated,
      title: `PM 工作包已创建（${nextStage}/4）`,
      summary: `进入${stageLabels[nextStage]}阶段`,
      relatedEntityType: RelatedEntityType.WorkPackage,
      relatedEntityId: wpId,
    });

    // 异步执行下一阶段
    agentRuntime.execute(wpId).catch(() => {});
  },

  /**
   * PM 最终阶段（阶段4或无阶段标记）确认 → 合并产出 → 提取记忆 → 触发 Architect
   */
  async handleFinalRequirementConfirmed(
    artifact: { id: string; projectId: string; contentMarkdown: string },
    inputContext: Record<string, unknown>,
    userNote?: string,
  ) {
    const now = new Date().toISOString();

    // 合并所有阶段产出（如果是分阶段模式）
    const stageParts: string[] = [];
    for (let s = 1; s <= 3; s++) {
      const stageContent = inputContext[`pm_stage_${s}_output`] as string | undefined;
      if (stageContent) stageParts.push(stageContent);
    }
    stageParts.push(artifact.contentMarkdown);
    const mergedContent = stageParts.join("\n\n---\n\n");

    // 写入记忆：confirmed_requirement（合并后的完整内容）
    await projectMemoryService.create({
      projectId: artifact.projectId,
      type: MemoryType.ConfirmedRequirement,
      title: "已确认需求",
      content: mergedContent,
      sourceType: MemorySourceType.Artifact,
      sourceId: artifact.id,
    });

    // 从合并后的完整内容中提取关键上下文写入记忆
    const mvpScope = extractSection(mergedContent, "MVP 范围");
    if (mvpScope) {
      await projectMemoryService.create({
        projectId: artifact.projectId,
        type: MemoryType.MvpScope,
        title: "MVP 范围",
        content: mvpScope,
        sourceType: MemorySourceType.Artifact,
        sourceId: artifact.id,
      });
    }

    const excludedScope = extractSection(mergedContent, "不做事项");
    if (excludedScope) {
      await projectMemoryService.create({
        projectId: artifact.projectId,
        type: MemoryType.ExcludedScope,
        title: "不做事项",
        content: excludedScope,
        sourceType: MemorySourceType.Artifact,
        sourceId: artifact.id,
      });
    }

    // 业务流程和权限可能已在阶段2确认时写入，这里做补充（如果之前没有）
    const businessFlow = extractFirstSection(mergedContent, [
      "整体业务流程图",
      "细分模块业务流程图",
    ]);
    const rolePermissions = extractSection(mergedContent, "角色权限矩阵");

    const fieldList = extractSection(mergedContent, "字段说明清单");
    if (fieldList) {
      await projectMemoryService.create({
        projectId: artifact.projectId,
        type: MemoryType.FieldList,
        title: "字段说明清单",
        content: fieldList,
        sourceType: MemorySourceType.Artifact,
        sourceId: artifact.id,
      });
    }

    const dataDictionary = extractSection(mergedContent, "数据字典");
    if (dataDictionary) {
      await projectMemoryService.create({
        projectId: artifact.projectId,
        type: MemoryType.DataDictionary,
        title: "数据字典",
        content: dataDictionary,
        sourceType: MemorySourceType.Artifact,
        sourceId: artifact.id,
      });
    }

    const enumStatusValues = extractSection(mergedContent, "枚举值状态值定义表");
    if (enumStatusValues) {
      await projectMemoryService.create({
        projectId: artifact.projectId,
        type: MemoryType.EnumStatusValues,
        title: "枚举值状态值定义表",
        content: enumStatusValues,
        sourceType: MemorySourceType.Artifact,
        sourceId: artifact.id,
      });
    }

    const acceptanceCriteria = extractSection(mergedContent, "验收标准");
    if (acceptanceCriteria) {
      await projectMemoryService.create({
        projectId: artifact.projectId,
        type: MemoryType.AcceptanceCriteria,
        title: "验收标准",
        content: acceptanceCriteria,
        sourceType: MemorySourceType.Artifact,
        sourceId: artifact.id,
      });
    }

    const openQuestions = extractFirstSection(mergedContent, [
      "待确认问题清单",
      "待确认问题",
    ]);
    if (openQuestions && !isEffectivelyEmpty(openQuestions)) {
      await projectMemoryService.create({
        projectId: artifact.projectId,
        type: MemoryType.OpenQuestions,
        title: "需求阶段待确认问题",
        content: openQuestions,
        sourceType: MemorySourceType.Artifact,
        sourceId: artifact.id,
      });
    }

    // 如果用户有备注，写入记忆
    if (userNote?.trim()) {
      await projectMemoryService.create({
        projectId: artifact.projectId,
        type: MemoryType.UserDecision,
        title: "用户确认需求时的备注",
        content: userNote,
        sourceType: MemorySourceType.UserInput,
      });
    }

    // 记录进展事件
    await progressEventService.create({
      projectId: artifact.projectId,
      type: ProgressEventType.DecisionResolved,
      title: "需求已全部确认",
      summary: "用户确认了产品需求交付包（全部4个阶段）",
      relatedEntityType: RelatedEntityType.Artifact,
      relatedEntityId: artifact.id,
    });

    // 创建 Architect 工作包
    const { id: wpId } = await workPackageService.create({
      projectId: artifact.projectId,
      type: WorkPackageType.TechnicalDesign,
      phase: ProjectPhase.TechnicalDesign,
      targetAgent: AgentRole.Architect,
      title: "数据与底层设计",
      goal: "根据已确认产品需求交付包生成数据与底层设计，必须继承 MVP 范围、不做事项、验收标准、字段清单、数据字典、枚举状态值、角色权限和用户技术偏好",
      inputContext: {
        confirmed_requirements: mergedContent,
        mvp_scope: mvpScope,
        excluded_scope: excludedScope,
        business_flow: businessFlow,
        role_permissions: rolePermissions,
        field_list: fieldList,
        data_dictionary: dataDictionary,
        enum_status_values: enumStatusValues,
        acceptance_criteria: acceptanceCriteria,
        requirement_open_questions: openQuestions,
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
        "必须明确列出继承的 MVP 范围和不做事项",
        "必须继承字段说明清单、数据字典、枚举状态值和角色权限矩阵",
        "不得引入违反不做事项的设计",
        "必须包含模块划分、数据库表结构设计、核心实体关系 ER 图、接口清单和字典编码规则设计",
        "技术风险必须有级别、影响和建议处理方式",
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
      .where(eq(projects.id, artifact.projectId));

    // 记录进展事件
    await progressEventService.create({
      projectId: artifact.projectId,
      type: ProgressEventType.WorkPackageCreated,
      title: "Architect 工作包已创建",
      summary: "自动触发技术方案设计",
      relatedEntityType: RelatedEntityType.WorkPackage,
      relatedEntityId: wpId,
    });

    // 异步触发 Architect 执行
    agentRuntime.execute(wpId).catch(() => {});
  },

  /**
   * 技术方案确认 → 写入记忆
   */
  async handleTechnicalPlanConfirmed(
    artifact: { id: string; projectId: string; contentMarkdown: string },
    userNote?: string,
  ) {
    await projectMemoryService.create({
      projectId: artifact.projectId,
      type: MemoryType.ConfirmedTechnicalPlan,
      title: "已确认技术方案",
      content: artifact.contentMarkdown,
      sourceType: MemorySourceType.Artifact,
      sourceId: artifact.id,
    });

    if (userNote?.trim()) {
      await projectMemoryService.create({
        projectId: artifact.projectId,
        type: MemoryType.UserDecision,
        title: "用户确认技术方案时的备注",
        content: userNote,
        sourceType: MemorySourceType.UserInput,
      });
    }
  },
};

// ===== Helpers =====

function extractSection(markdown: string, sectionName: string): string | null {
  const escaped = escapeRegExp(sectionName);
  const regex = new RegExp(
    `#{2,4}\\s*\\d*(?:\\.\\d+)*[.、]?\\s*${escaped}[^\\n]*\\n([\\s\\S]*?)(?=\\n#{2,4}\\s|$)`,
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

function isEffectivelyEmpty(content: string): boolean {
  const normalized = content
    .replace(/\|/g, "")
    .replace(/[-:\s]/g, "")
    .trim();
  return normalized.length === 0 || /^(无|暂无|没有|不需要)$/i.test(normalized);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
