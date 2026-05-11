import { eq } from "drizzle-orm";
import { db } from "../db/index.js";
import {
  projects,
  workPackages,
  agentRuns,
  artifacts,
  decisions,
  projectMemories,
  progressEvents,
} from "../db/schema.js";
import { generateId } from "../utils/id.js";
import { BizErrors } from "../utils/errors.js";
import { progressEventService } from "./progress-event.service.js";
import { projectMemoryService } from "./project-memory.service.js";
import { workPackageService } from "./work-package.service.js";
import { agentRuntime } from "./agent-runtime.js";
import { projectFileService } from "../infrastructure/project-files.js";
import {
  ProjectStatus,
  ProjectPhase,
  MemoryType,
  MemorySourceType,
  ProgressEventType,
  RelatedEntityType,
  WorkPackageType,
  AgentRole,
} from "@wendao/shared";

// ===== Types =====

interface CreateProjectInput {
  name: string;
  goal: string;
  techPreferences?: string;
}

// ===== Service =====

export const projectService = {
  async createProject(input: CreateProjectInput) {
    const projectId = generateId();
    const now = new Date().toISOString();

    // 1. 创建项目记录
    await db.insert(projects).values({
      id: projectId,
      name: input.name,
      goal: input.goal,
      techPreferences: input.techPreferences ?? null,
      status: ProjectStatus.Planning,
      phase: ProjectPhase.RequirementAnalysis,
      createdAt: now,
      updatedAt: now,
    });

    // 2. 创建项目文件夹
    const projectDirectory = await projectFileService.createProjectWorkspace({
      projectId,
      projectName: input.name,
      goal: input.goal,
      techPreferences: input.techPreferences,
    });

    // 3. 写入项目记忆：project_goal
    await projectMemoryService.create({
      projectId,
      type: MemoryType.ProjectGoal,
      title: "项目目标",
      content: input.goal,
      sourceType: MemorySourceType.UserInput,
    });

    if (input.techPreferences?.trim()) {
      await projectMemoryService.create({
        projectId,
        type: MemoryType.TechPreference,
        title: "技术偏好",
        content: input.techPreferences,
        sourceType: MemorySourceType.UserInput,
      });
    }

    // 4. 记录进展事件：project_created
    await progressEventService.create({
      projectId,
      type: ProgressEventType.ProjectCreated,
      title: "项目已创建",
      summary: `创建项目「${input.name}」，目录：${projectDirectory}`,
      relatedEntityType: RelatedEntityType.Project,
      relatedEntityId: projectId,
    });

    // 5. 创建 PM 阶段1 工作包
    const pmInputContext: Record<string, unknown> = {
      project_name: input.name,
      project_goal: input.goal,
      pm_stage: 1,
    };
    if (input.techPreferences) {
      pmInputContext.tech_preferences = input.techPreferences;
    }

    const { id: wpId } = await workPackageService.create({
      projectId,
      type: WorkPackageType.RequirementAnalysis,
      phase: ProjectPhase.RequirementAnalysis,
      targetAgent: AgentRole.Pm,
      title: "产品需求交付包：前期调研（1/4）",
      goal: "根据项目目标完成前期调研，包括业务现状梳理、用户角色画像、业务痛点清单、原始需求收集和竞品分析",
      inputContext: pmInputContext,
      outputRequirements: {
        sections: [
          "业务现状梳理",
          "用户角色画像",
          "业务痛点清单",
          "原始需求收集整理表",
          "竞品分析报告",
        ],
      },
      acceptanceCriteria: [
        "必须说明业务现状、目标用户、角色画像和核心使用场景",
        "必须整理原始需求并标注处理建议（纳入MVP/后续版本/不做）",
        "竞品分析基于常识做轻量分析，标注假设",
      ].join("\n"),
    });

    // 6. 记录进展事件：work_package_created
    await progressEventService.create({
      projectId,
      type: ProgressEventType.WorkPackageCreated,
      title: "PM 工作包已创建（1/4）",
      summary: "等待 PM 智能体完成前期调研",
      relatedEntityType: RelatedEntityType.WorkPackage,
      relatedEntityId: wpId,
    });

    // 7. 异步触发 PM 执行
    agentRuntime.execute(wpId).catch(() => {});

    return { projectId, workPackageId: wpId, projectDirectory };
  },

  async listProjects() {
    const list = await db.query.projects.findMany({
      orderBy: (projects, { desc }) => [desc(projects.createdAt)],
    });
    return list;
  },

  async getProject(projectId: string) {
    const project = await db.query.projects.findFirst({
      where: eq(projects.id, projectId),
    });
    if (!project) throw BizErrors.NOT_FOUND("project");
    return project;
  },

  async listProjectFiles(projectId: string) {
    const project = await this.getProject(projectId);
    return projectFileService.listProjectFiles(project.id, project.name);
  },

  async previewProjectFile(projectId: string, filePath: string) {
    const project = await this.getProject(projectId);
    return projectFileService.previewProjectFile(
      project.id,
      project.name,
      filePath,
    );
  },

  async deleteProject(projectId: string) {
    const project = await this.getProject(projectId);
    const archivedDirectory = await projectFileService.archiveProjectWorkspace(
      project.id,
      project.name,
    );

    await db.delete(progressEvents).where(eq(progressEvents.projectId, projectId));
    await db.delete(projectMemories).where(eq(projectMemories.projectId, projectId));
    await db.delete(decisions).where(eq(decisions.projectId, projectId));
    await db.delete(artifacts).where(eq(artifacts.projectId, projectId));
    await db.delete(agentRuns).where(eq(agentRuns.projectId, projectId));
    await db.delete(workPackages).where(eq(workPackages.projectId, projectId));
    await db.delete(projects).where(eq(projects.id, projectId));

    return {
      projectId,
      archivedDirectory,
    };
  },

  async getProjectDashboard(projectId: string) {
    const project = await db.query.projects.findFirst({
      where: eq(projects.id, projectId),
    });
    if (!project) throw BizErrors.NOT_FOUND("project");

    // 并行查询关联数据
    const [wpList, runList, artifactList, decisionList, memoryList, eventList] =
      await Promise.all([
        db.query.workPackages.findMany({
          where: eq(workPackages.projectId, projectId),
        }),
        db.query.agentRuns.findMany({
          where: eq(agentRuns.projectId, projectId),
        }),
        db.query.artifacts.findMany({
          where: eq(artifacts.projectId, projectId),
        }),
        db.query.decisions.findMany({
          where: eq(decisions.projectId, projectId),
        }),
        db.query.projectMemories.findMany({
          where: eq(projectMemories.projectId, projectId),
        }),
        progressEventService.listByProject(projectId, 50),
      ]);

    // 找出当前工作包（最新的非 completed/cancelled 的，或最新的）
    const currentWorkPackage =
      wpList.find(
        (wp) => wp.status === "running" || wp.status === "pending",
      ) ?? wpList[wpList.length - 1] ?? null;

    // 待处理决策
    const pendingDecisions = decisionList.filter(
      (d) => d.status === "pending",
    );

    const liveAgentRun =
      currentWorkPackage
        ? runList
            .filter((run) => run.workPackageId === currentWorkPackage.id)
            .find((run) => run.status === "running") ?? null
        : null;

    return {
      project,
      projectDirectory: projectFileService.getProjectDir(
        project.id,
        project.name,
      ),
      currentWorkPackage,
      liveAgentRun,
      workPackages: wpList,
      artifacts: artifactList,
      pendingDecisions,
      decisions: decisionList,
      memories: memoryList,
      progressEvents: eventList,
    };
  },
};
