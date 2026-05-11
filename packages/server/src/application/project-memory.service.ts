import { and, eq } from "drizzle-orm";
import { db } from "../db/index.js";
import { projectMemories } from "../db/schema.js";
import { generateId } from "../utils/id.js";
import type { MemoryType, MemorySourceType } from "@wendao/shared";

// ===== Types =====

interface CreateMemoryInput {
  projectId: string;
  type: MemoryType;
  title: string;
  content: string;
  sourceType: MemorySourceType;
  sourceId?: string;
}

// ===== Service =====

export const projectMemoryService = {
  async create(input: CreateMemoryInput) {
    const id = generateId();
    const now = new Date().toISOString();

    await db.insert(projectMemories).values({
      id,
      projectId: input.projectId,
      type: input.type,
      title: input.title,
      content: input.content,
      sourceType: input.sourceType,
      sourceId: input.sourceId ?? null,
      status: "active",
      createdAt: now,
      updatedAt: now,
    });

    return { id };
  },

  async listByProject(projectId: string) {
    const memories = await db.query.projectMemories.findMany({
      where: and(
        eq(projectMemories.projectId, projectId),
        eq(projectMemories.status, "active"),
      ),
    });
    return memories;
  },

  async deactivate(memoryId: string) {
    const now = new Date().toISOString();
    await db
      .update(projectMemories)
      .set({ status: "inactive", updatedAt: now })
      .where(eq(projectMemories.id, memoryId));
  },
};
