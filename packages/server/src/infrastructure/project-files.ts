import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { basename, join, relative, resolve, sep } from "node:path";
import { ArtifactType } from "@wendao/shared";
import { BizErrors } from "../utils/errors.js";

const PROJECTS_ROOT =
  resolve(process.env.WENDAO_PROJECTS_ROOT || "./data/projects");

interface ProjectFileInput {
  projectId: string;
  projectName: string;
  goal: string;
  techPreferences?: string | null;
}

interface ArtifactFileInput {
  projectId: string;
  projectName: string;
  artifactId: string;
  artifactType: string;
  title: string;
  contentMarkdown: string;
}

export interface ProjectFileNode {
  name: string;
  path: string;
  type: "directory" | "file";
  size?: number;
  children?: ProjectFileNode[];
}

export interface ProjectFilePreview {
  path: string;
  name: string;
  size: number;
  content: string;
  truncated: boolean;
}

const MAX_PREVIEW_BYTES = 256 * 1024;

export const projectFileService = {
  getProjectDir(projectId: string, projectName: string): string {
    return join(PROJECTS_ROOT, `${projectId}-${slugify(projectName)}`);
  },

  async createProjectWorkspace(input: ProjectFileInput): Promise<string> {
    const projectDir = this.getProjectDir(input.projectId, input.projectName);
    const artifactsDir = join(projectDir, "artifacts");
    const runsDir = join(projectDir, "runs");

    await mkdir(artifactsDir, { recursive: true });
    await createArtifactPackageDirs(artifactsDir);
    await mkdir(runsDir, { recursive: true });

    const readmePath = join(projectDir, "README.md");
    if (!existsSync(readmePath)) {
      await writeFile(
        readmePath,
        renderProjectReadme(input),
        "utf-8",
      );
    }

    return projectDir;
  },

  async writeArtifact(input: ArtifactFileInput): Promise<string> {
    const projectDir = this.getProjectDir(input.projectId, input.projectName);
    const artifactsDir = join(projectDir, "artifacts");
    await mkdir(artifactsDir, { recursive: true });
    await createArtifactPackageDirs(artifactsDir);

    const baseName = artifactFileBaseName(input.artifactType);
    const latestPath = join(artifactsDir, `${baseName}.md`);
    const content = renderArtifactFile(input);

    await writeFile(latestPath, content, "utf-8");
    await writeArtifactPackageFiles(artifactsDir, input);

    return latestPath;
  },

  async archiveProjectWorkspace(
    projectId: string,
    projectName: string,
  ): Promise<string | null> {
    const projectDir = this.getProjectDir(projectId, projectName);
    if (!existsSync(projectDir)) return null;

    const deletedRoot = join(PROJECTS_ROOT, "_deleted");
    await mkdir(deletedRoot, { recursive: true });

    const archivedDir = join(
      deletedRoot,
      `${new Date().toISOString().replace(/[:.]/g, "-")}-${basename(projectDir)}`,
    );

    await rename(projectDir, archivedDir);
    return archivedDir;
  },

  async listProjectFiles(
    projectId: string,
    projectName: string,
  ): Promise<ProjectFileNode[]> {
    const projectDir = this.getProjectDir(projectId, projectName);
    if (!existsSync(projectDir)) return [];
    return listDirectory(projectDir, projectDir);
  },

  async previewProjectFile(
    projectId: string,
    projectName: string,
    filePath: string,
  ): Promise<ProjectFilePreview> {
    const projectDir = this.getProjectDir(projectId, projectName);
    const targetPath = resolveWithinProject(projectDir, filePath);
    const fileStat = await stat(targetPath).catch(() => null);
    if (!fileStat || !fileStat.isFile()) {
      throw BizErrors.NOT_FOUND("file");
    }
    if (!isTextPreviewPath(targetPath)) {
      throw BizErrors.INVALID_ACTION("当前文件类型暂不支持预览");
    }

    const bytesToRead = Math.min(fileStat.size, MAX_PREVIEW_BYTES);
    const buffer = await readFile(targetPath);
    const content = buffer.subarray(0, bytesToRead).toString("utf-8");

    return {
      path: normalizeRelativePath(relative(projectDir, targetPath)),
      name: basename(targetPath),
      size: fileStat.size,
      content,
      truncated: fileStat.size > MAX_PREVIEW_BYTES,
    };
  },
};

async function listDirectory(
  rootDir: string,
  currentDir: string,
): Promise<ProjectFileNode[]> {
  const entries = await readdir(currentDir, { withFileTypes: true });
  const nodes = await Promise.all(
    entries
      .filter((entry) => !entry.name.startsWith("."))
      .map(async (entry) => {
        const absolutePath = join(currentDir, entry.name);
        const relativePath = normalizeRelativePath(relative(rootDir, absolutePath));
        if (entry.isDirectory()) {
          return {
            name: entry.name,
            path: relativePath,
            type: "directory" as const,
            children: await listDirectory(rootDir, absolutePath),
          };
        }

        const fileStat = await stat(absolutePath);
        return {
          name: entry.name,
          path: relativePath,
          type: "file" as const,
          size: fileStat.size,
        };
      }),
  );

  return nodes.sort((a, b) => {
    if (a.type !== b.type) return a.type === "directory" ? -1 : 1;
    return a.name.localeCompare(b.name, "zh-CN");
  });
}

function resolveWithinProject(projectDir: string, filePath: string): string {
  const root = resolve(projectDir);
  const target = resolve(root, filePath);
  if (target !== root && !target.startsWith(`${root}${sep}`)) {
    throw BizErrors.INVALID_ACTION("文件路径超出项目目录");
  }
  return target;
}

function normalizeRelativePath(filePath: string): string {
  return filePath.split(sep).join("/");
}

function isTextPreviewPath(filePath: string): boolean {
  return /\.(md|txt|json|yaml|yml|log|ts|tsx|js|jsx|css|html)$/i.test(filePath);
}

function renderProjectReadme(input: ProjectFileInput): string {
  const techPreferences = input.techPreferences?.trim()
    ? input.techPreferences.trim()
    : "未填写";

  return `# ${input.projectName}

## 项目目标

${input.goal}

## 技术偏好

${techPreferences}

## 目录说明

- \`artifacts/\`：智能体输出的需求、技术方案、评审报告
- \`artifacts/01-前期调研与业务梳理/\` 到 \`artifacts/08-交付与上线配套/\`：中文命名的项目交付包
- \`runs/\`：后续可用于保存智能体运行过程和调试材料

## 说明

这个目录由问道在创建项目时自动生成。后续智能体产物会同步写入这里，方便直接用文件管理。
`;
}

function renderArtifactFile(input: ArtifactFileInput): string {
  return `---
artifact_id: ${input.artifactId}
artifact_type: ${input.artifactType}
title: ${input.title}
---

${input.contentMarkdown}
`;
}

function artifactFileBaseName(artifactType: string): string {
  const map: Record<string, string> = {
    [ArtifactType.RequirementDraft]: "00-PM产品需求交付包",
    [ArtifactType.TechnicalPlan]: "00-Architect数据与底层设计交付包",
    [ArtifactType.ReviewReport]: "00-Reviewer评审与落地配套交付包",
  };
  return map[artifactType] ?? `artifact-${slugify(artifactType)}`;
}

const ARTIFACT_PACKAGE_DIRS = [
  "01-前期调研与业务梳理",
  "02-业务流程设计",
  "03-产品结构设计",
  "04-原型与交互设计",
  "05-需求规格",
  "06-数据与底层设计",
  "07-评审与落地配套",
  "08-交付与上线配套",
] as const;

interface PlannedArtifactFile {
  dir: string;
  file: string;
  section: string;
}

const PM_PACKAGE_FILES: PlannedArtifactFile[] = [
  { dir: "01-前期调研与业务梳理", file: "01-业务现状梳理.md", section: "业务现状梳理" },
  { dir: "01-前期调研与业务梳理", file: "02-用户角色画像.md", section: "用户角色画像" },
  { dir: "01-前期调研与业务梳理", file: "03-业务痛点清单.md", section: "业务痛点清单" },
  { dir: "01-前期调研与业务梳理", file: "04-原始需求收集整理表.md", section: "原始需求收集整理表" },
  { dir: "01-前期调研与业务梳理", file: "05-竞品分析报告.md", section: "竞品分析报告" },
  { dir: "02-业务流程设计", file: "01-整体业务流程图.md", section: "整体业务流程图" },
  { dir: "02-业务流程设计", file: "02-细分模块业务流程图.md", section: "细分模块业务流程图" },
  { dir: "02-业务流程设计", file: "03-角色权限矩阵.md", section: "角色权限矩阵" },
  { dir: "02-业务流程设计", file: "04-业务规则说明.md", section: "业务规则说明" },
  { dir: "03-产品结构设计", file: "01-信息架构图.md", section: "信息架构图" },
  { dir: "03-产品结构设计", file: "02-页面导航层级图.md", section: "页面导航层级图" },
  { dir: "03-产品结构设计", file: "03-功能模块拆分清单.md", section: "功能模块拆分清单" },
  { dir: "04-原型与交互设计", file: "01-原型说明.md", section: "原型说明" },
  { dir: "04-原型与交互设计", file: "02-页面交互规则说明.md", section: "页面交互规则说明" },
  { dir: "04-原型与交互设计", file: "03-状态流转图.md", section: "状态流转图" },
  { dir: "04-原型与交互设计", file: "04-异常场景处理方案.md", section: "异常场景处理方案" },
  { dir: "04-原型与交互设计", file: "05-弹窗提示空状态规范.md", section: "弹窗提示空状态规范" },
  { dir: "05-需求规格", file: "01-PRD产品需求文档.md", section: "PRD产品需求文档" },
  { dir: "05-需求规格", file: "02-字段说明清单.md", section: "字段说明清单" },
  { dir: "05-需求规格", file: "03-数据字典.md", section: "数据字典" },
  { dir: "05-需求规格", file: "04-枚举值状态值定义表.md", section: "枚举值状态值定义表" },
  { dir: "05-需求规格", file: "05-验收标准.md", section: "验收标准" },
  { dir: "07-评审与落地配套", file: "02-待确认问题清单.md", section: "待确认问题清单" },
  { dir: "07-评审与落地配套", file: "03-需求变更记录.md", section: "需求变更记录" },
  { dir: "07-评审与落地配套", file: "04-版本迭代范围清单.md", section: "版本迭代范围清单" },
];

const ARCHITECT_PACKAGE_FILES: PlannedArtifactFile[] = [
  { dir: "06-数据与底层设计", file: "01-数据库表结构设计.md", section: "数据库表结构设计" },
  { dir: "06-数据与底层设计", file: "02-核心实体关系ER图.md", section: "核心实体关系ER图" },
  { dir: "06-数据与底层设计", file: "03-接口清单.md", section: "接口清单" },
  { dir: "06-数据与底层设计", file: "04-字典编码规则设计.md", section: "字典编码规则设计" },
];

const REVIEW_PACKAGE_FILES: PlannedArtifactFile[] = [
  { dir: "07-评审与落地配套", file: "01-需求评审纪要.md", section: "需求评审纪要" },
  { dir: "07-评审与落地配套", file: "02-待确认问题清单.md", section: "待确认问题清单" },
  { dir: "07-评审与落地配套", file: "03-需求变更记录.md", section: "需求变更记录" },
  { dir: "07-评审与落地配套", file: "04-版本迭代范围清单.md", section: "版本迭代范围清单" },
];

async function createArtifactPackageDirs(artifactsDir: string): Promise<void> {
  await Promise.all(
    ARTIFACT_PACKAGE_DIRS.map((dir) => mkdir(join(artifactsDir, dir), { recursive: true })),
  );
}

async function writeArtifactPackageFiles(
  artifactsDir: string,
  input: ArtifactFileInput,
): Promise<void> {
  const filesByType: Record<string, PlannedArtifactFile[]> = {
    [ArtifactType.RequirementDraft]: PM_PACKAGE_FILES,
    [ArtifactType.TechnicalPlan]: ARCHITECT_PACKAGE_FILES,
    [ArtifactType.ReviewReport]: REVIEW_PACKAGE_FILES,
  };
  const plannedFiles = filesByType[input.artifactType];
  if (!plannedFiles) return;

  for (const planned of plannedFiles) {
    const sectionContent = extractMarkdownSection(
      input.contentMarkdown,
      planned.section,
    );
    const content = renderSplitArtifactFile(input, planned.section, sectionContent);
    await writeFile(join(artifactsDir, planned.dir, planned.file), content, "utf-8");
  }
}

function renderSplitArtifactFile(
  input: ArtifactFileInput,
  title: string,
  sectionContent: string | null,
): string {
  const body = sectionContent?.trim()
    ? sectionContent.trim()
    : "本次智能体输出未单独覆盖该产物，请查看上级交付包总览。";

  return `---
artifact_id: ${input.artifactId}
artifact_type: ${input.artifactType}
title: ${title}
source_title: ${input.title}
---

# ${title}

${body}
`;
}

function extractMarkdownSection(markdown: string, sectionName: string): string | null {
  const escaped = escapeRegExp(sectionName);
  const regex = new RegExp(
    `^##\\s*(?:\\d+(?:\\.\\d+)*[.、]?\\s*)?${escaped}\\s*$\\n([\\s\\S]*?)(?=^##\\s+|$(?![\\s\\S]))`,
    "m",
  );
  const match = markdown.match(regex);
  return match ? match[1].trim() : null;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function slugify(value: string): string {
  const normalized = value
    .trim()
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, "-")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

  return normalized.slice(0, 60) || "untitled";
}
