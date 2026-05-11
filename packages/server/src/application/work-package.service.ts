import { eq } from "drizzle-orm";
import { db } from "../db/index.js";
import { workPackages } from "../db/schema.js";
import { generateId } from "../utils/id.js";
import { BizErrors } from "../utils/errors.js";
import type {
  WorkPackageType,
  AgentRole,
  ProjectPhase,
} from "@wendao/shared";

// ===== Types =====

interface CreateWorkPackageInput {
  projectId: string;
  type: WorkPackageType;
  phase: ProjectPhase;
  targetAgent: AgentRole;
  title: string;
  goal: string;
  inputContext?: Record<string, unknown>;
  outputRequirements?: Record<string, unknown>;
  acceptanceCriteria?: string;
}

// ===== Service =====

export const workPackageService = {
  async create(input: CreateWorkPackageInput) {
    const id = generateId();
    const now = new Date().toISOString();

    await db.insert(workPackages).values({
      id,
      projectId: input.projectId,
      type: input.type,
      phase: input.phase,
      targetAgent: input.targetAgent,
      title: input.title,
      goal: input.goal,
      inputContext: input.inputContext
        ? JSON.stringify(input.inputContext)
        : null,
      outputRequirements: input.outputRequirements
        ? JSON.stringify(input.outputRequirements)
        : null,
      acceptanceCriteria: input.acceptanceCriteria ?? null,
      status: "pending",
      retryCount: 0,
      createdAt: now,
    });

    return { id };
  },

  async getById(id: string) {
    const wp = await db.query.workPackages.findFirst({
      where: eq(workPackages.id, id),
    });
    if (!wp) throw BizErrors.NOT_FOUND("work_package");
    return wp;
  },

  async listByProject(projectId: string) {
    const list = await db.query.workPackages.findMany({
      where: eq(workPackages.projectId, projectId),
    });
    return list;
  },

  async updateStatus(
    id: string,
    status: string,
    extra?: { startedAt?: string; completedAt?: string },
  ) {
    await db
      .update(workPackages)
      .set({ status, ...extra })
      .where(eq(workPackages.id, id));
  },

  async incrementRetry(id: string) {
    const wp = await this.getById(id);
    await db
      .update(workPackages)
      .set({ retryCount: wp.retryCount + 1 })
      .where(eq(workPackages.id, id));
  },
};
