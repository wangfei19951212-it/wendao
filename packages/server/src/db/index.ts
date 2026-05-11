import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { mkdirSync, existsSync } from "node:fs";
import { dirname } from "node:path";
import * as schema from "./schema.js";

const DB_PATH = process.env.WENDAO_DB_PATH || "file:./data/wendao.db";

// 确保 data 目录存在
const filePath = DB_PATH.replace(/^file:/, "");
const dir = dirname(filePath);
if (!existsSync(dir)) mkdirSync(dir, { recursive: true });

const client = createClient({ url: DB_PATH });

export const db = drizzle(client, { schema });
export type DB = typeof db;

/**
 * 初始化数据库：执行建表（如果不存在）。
 * 使用 drizzle-kit 生成的 SQL 太重，M0 直接用 CREATE IF NOT EXISTS。
 */
export async function initDatabase() {
  await client.executeMultiple(`
    CREATE TABLE IF NOT EXISTS model_providers (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      base_url TEXT NOT NULL,
      api_key_ref TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'untested',
      last_tested_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS model_configs (
      id TEXT PRIMARY KEY NOT NULL,
      provider_id TEXT NOT NULL REFERENCES model_providers(id),
      model_id TEXT NOT NULL,
      display_name TEXT NOT NULL,
      is_default INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'untested',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      goal TEXT NOT NULL,
      tech_preferences TEXT,
      status TEXT NOT NULL DEFAULT 'draft',
      phase TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS work_packages (
      id TEXT PRIMARY KEY NOT NULL,
      project_id TEXT NOT NULL REFERENCES projects(id),
      type TEXT NOT NULL,
      phase TEXT NOT NULL,
      target_agent TEXT NOT NULL,
      title TEXT NOT NULL,
      goal TEXT NOT NULL,
      input_context TEXT,
      output_requirements TEXT,
      acceptance_criteria TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      retry_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      started_at TEXT,
      completed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS agent_runs (
      id TEXT PRIMARY KEY NOT NULL,
      work_package_id TEXT NOT NULL REFERENCES work_packages(id),
      project_id TEXT NOT NULL REFERENCES projects(id),
      agent_role TEXT NOT NULL,
      model_config_id TEXT NOT NULL REFERENCES model_configs(id),
      status TEXT NOT NULL DEFAULT 'running',
      prompt_snapshot TEXT,
      response_text TEXT,
      error_code TEXT,
      error_message TEXT,
      started_at TEXT NOT NULL,
      completed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS artifacts (
      id TEXT PRIMARY KEY NOT NULL,
      project_id TEXT NOT NULL REFERENCES projects(id),
      work_package_id TEXT NOT NULL REFERENCES work_packages(id),
      agent_run_id TEXT NOT NULL REFERENCES agent_runs(id),
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      content_markdown TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'draft',
      created_by_agent TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS decisions (
      id TEXT PRIMARY KEY NOT NULL,
      project_id TEXT NOT NULL REFERENCES projects(id),
      work_package_id TEXT NOT NULL REFERENCES work_packages(id),
      artifact_id TEXT REFERENCES artifacts(id),
      title TEXT NOT NULL,
      background TEXT,
      recommendation TEXT,
      impact TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      user_response TEXT,
      created_by_agent TEXT NOT NULL,
      created_at TEXT NOT NULL,
      resolved_at TEXT
    );

    CREATE TABLE IF NOT EXISTS project_memories (
      id TEXT PRIMARY KEY NOT NULL,
      project_id TEXT NOT NULL REFERENCES projects(id),
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      source_type TEXT NOT NULL,
      source_id TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS progress_events (
      id TEXT PRIMARY KEY NOT NULL,
      project_id TEXT NOT NULL REFERENCES projects(id),
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      summary TEXT,
      related_entity_type TEXT,
      related_entity_id TEXT,
      created_at TEXT NOT NULL
    );

    PRAGMA foreign_keys = ON;
  `);
}
