import { desc, eq } from "drizzle-orm";
import { db } from "../db/index.js";
import { progressEvents } from "../db/schema.js";
import { generateId } from "../utils/id.js";
import type {
  ProgressEventType,
  RelatedEntityType,
} from "@wendao/shared";

// ===== Types =====

interface CreateEventInput {
  projectId: string;
  type: ProgressEventType;
  title: string;
  summary?: string;
  relatedEntityType?: RelatedEntityType;
  relatedEntityId?: string;
}

// ===== Service =====

export const progressEventService = {
  async create(input: CreateEventInput) {
    const id = generateId();
    const now = new Date().toISOString();

    await db.insert(progressEvents).values({
      id,
      projectId: input.projectId,
      type: input.type,
      title: input.title,
      summary: input.summary ?? null,
      relatedEntityType: input.relatedEntityType ?? null,
      relatedEntityId: input.relatedEntityId ?? null,
      createdAt: now,
    });

    return { id };
  },

  async listByProject(projectId: string, limit = 20) {
    const events = await db.query.progressEvents.findMany({
      where: eq(progressEvents.projectId, projectId),
      orderBy: [desc(progressEvents.createdAt)],
      limit,
    });
    return events;
  },
};
