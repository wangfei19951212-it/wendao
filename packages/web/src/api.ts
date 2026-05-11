const BASE = "/api";

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {};
  if (options?.body) {
    headers["Content-Type"] = "application/json";
  }
  const res = await fetch(`${BASE}${path}`, {
    headers,
    ...options,
  });
  const json = await res.json();
  if (!res.ok) {
    throw new Error(json.error?.message ?? `HTTP ${res.status}`);
  }
  return json.data as T;
}

// ===== Providers =====

export interface Provider {
  id: string;
  name: string;
  baseUrl: string;
  apiKeyRef: string;
  status: string;
  lastTestedAt: string | null;
  createdAt: string;
  updatedAt: string;
  configs: ModelConfig[];
}

export interface ModelConfig {
  id: string;
  providerId: string;
  modelId: string;
  displayName: string;
  isDefault: boolean;
  status: string;
}

export const providers = {
  list: () => request<Provider[]>("/providers"),
  create: (body: {
    name: string;
    baseUrl: string;
    apiKey: string;
    modelId: string;
    modelDisplayName: string;
  }) => request<{ providerId: string; modelConfigId: string }>("/providers", {
    method: "POST",
    body: JSON.stringify(body),
  }),
  update: (id: string, body: Record<string, string>) =>
    request(`/providers/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  remove: (id: string) =>
    request(`/providers/${id}`, { method: "DELETE" }),
  test: (id: string) =>
    request<{ status: string; responsePreview: string }>(
      `/providers/${id}/test`,
      { method: "POST" },
    ),
};

// ===== Projects =====

export interface Project {
  id: string;
  name: string;
  goal: string;
  techPreferences: string | null;
  status: string;
  phase: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WorkPackage {
  id: string;
  projectId: string;
  type: string;
  phase: string;
  targetAgent: string;
  title: string;
  goal: string;
  inputContext: string | null;
  outputRequirements: string | null;
  status: string;
  retryCount: number;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
}

export interface Artifact {
  id: string;
  projectId: string;
  workPackageId: string;
  agentRunId: string;
  type: string;
  title: string;
  contentMarkdown: string;
  status: string;
  createdByAgent: string;
  createdAt: string;
  updatedAt: string;
}

export interface AgentRun {
  id: string;
  workPackageId: string;
  projectId: string;
  agentRole: string;
  modelConfigId: string;
  status: string;
  promptSnapshot: string | null;
  responseText: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  startedAt: string;
  completedAt: string | null;
}

export interface Decision {
  id: string;
  projectId: string;
  title: string;
  background: string | null;
  recommendation: string | null;
  impact: string | null;
  status: string;
  userResponse: string | null;
  createdByAgent: string;
  createdAt: string;
  resolvedAt: string | null;
}

export interface ProjectMemory {
  id: string;
  projectId: string;
  type: string;
  title: string;
  content: string;
  sourceType: string;
  status: string;
  createdAt: string;
}

export interface ProgressEvent {
  id: string;
  projectId: string;
  type: string;
  title: string;
  summary: string | null;
  relatedEntityType: string | null;
  relatedEntityId: string | null;
  createdAt: string;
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

export interface Dashboard {
  project: Project;
  projectDirectory: string;
  currentWorkPackage: WorkPackage | null;
  liveAgentRun: AgentRun | null;
  workPackages: WorkPackage[];
  artifacts: Artifact[];
  pendingDecisions: Decision[];
  decisions: Decision[];
  memories: ProjectMemory[];
  progressEvents: ProgressEvent[];
}

export const projects = {
  list: () => request<Project[]>("/projects"),
  create: (body: { name: string; goal: string; techPreferences?: string }) =>
    request<{
      projectId: string;
      workPackageId: string;
      projectDirectory: string;
    }>("/projects", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  dashboard: (id: string) =>
    request<Dashboard>(`/projects/${id}/dashboard`),
  remove: (id: string) =>
    request<{ projectId: string; archivedDirectory: string | null }>(
      `/projects/${id}`,
      { method: "DELETE" },
    ),
  retry: (id: string, workPackageId: string) =>
    request(`/projects/${id}/retry`, {
      method: "POST",
      body: JSON.stringify({ workPackageId }),
    }),
  intervene: (id: string, message: string) =>
    request<{
      cancelledWorkPackageId: string;
      cancelledAgentRunId: string;
      workPackageId: string;
    }>(`/projects/${id}/intervene`, {
      method: "POST",
      body: JSON.stringify({ message }),
    }),
  files: (id: string) =>
    request<ProjectFileNode[]>(`/projects/${id}/files`),
  previewFile: (id: string, path: string) =>
    request<ProjectFilePreview>(
      `/projects/${id}/files/preview?path=${encodeURIComponent(path)}`,
    ),
};

// ===== Artifacts =====

export const artifacts = {
  confirm: (id: string, userNote?: string) =>
    request<{ artifactId: string; status: string }>(
      `/artifacts/${id}/confirm`,
      { method: "POST", body: JSON.stringify({ userNote }) },
    ),
};

// ===== Decisions =====

export const decisions = {
  resolve: (
    id: string,
    action: "confirm" | "modify_confirm" | "redo",
    userResponse: string,
  ) =>
    request(`/decisions/${id}/resolve`, {
      method: "POST",
      body: JSON.stringify({ action, userResponse }),
    }),
};
