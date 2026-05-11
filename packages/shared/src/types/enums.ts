// ===== Project =====

export const ProjectStatus = {
  Draft: "draft",
  Planning: "planning",
  WaitingDecision: "waiting_decision",
  CompletedM0: "completed_m0",
  Failed: "failed",
  Paused: "paused",
} as const;
export type ProjectStatus = (typeof ProjectStatus)[keyof typeof ProjectStatus];

export const ProjectPhase = {
  RequirementAnalysis: "requirement_analysis",
  TechnicalDesign: "technical_design",
  TechnicalReview: "technical_review",
  Completed: "completed",
} as const;
export type ProjectPhase = (typeof ProjectPhase)[keyof typeof ProjectPhase];

// ===== ModelProvider =====

export const ProviderStatus = {
  Untested: "untested",
  Available: "available",
  Failed: "failed",
} as const;
export type ProviderStatus = (typeof ProviderStatus)[keyof typeof ProviderStatus];

// ===== ModelConfig =====

export const ModelConfigStatus = {
  Untested: "untested",
  Available: "available",
  Failed: "failed",
} as const;
export type ModelConfigStatus =
  (typeof ModelConfigStatus)[keyof typeof ModelConfigStatus];

// ===== Agent =====

export const AgentRole = {
  Coordinator: "coordinator",
  Pm: "pm",
  Architect: "architect",
  Reviewer: "reviewer",
} as const;
export type AgentRole = (typeof AgentRole)[keyof typeof AgentRole];

// ===== WorkPackage =====

export const WorkPackageType = {
  RequirementAnalysis: "requirement_analysis",
  TechnicalDesign: "technical_design",
  TechnicalReview: "technical_review",
} as const;
export type WorkPackageType =
  (typeof WorkPackageType)[keyof typeof WorkPackageType];

export const WorkPackageStatus = {
  Pending: "pending",
  Running: "running",
  Completed: "completed",
  Failed: "failed",
  Cancelled: "cancelled",
} as const;
export type WorkPackageStatus =
  (typeof WorkPackageStatus)[keyof typeof WorkPackageStatus];

// ===== AgentRun =====

export const AgentRunStatus = {
  Running: "running",
  Succeeded: "succeeded",
  Failed: "failed",
  Cancelled: "cancelled",
} as const;
export type AgentRunStatus =
  (typeof AgentRunStatus)[keyof typeof AgentRunStatus];

// ===== Artifact =====

export const ArtifactType = {
  RequirementDraft: "requirement_draft",
  TechnicalPlan: "technical_plan",
  ReviewReport: "review_report",
} as const;
export type ArtifactType = (typeof ArtifactType)[keyof typeof ArtifactType];

export const ArtifactStatus = {
  Draft: "draft",
  PendingConfirmation: "pending_confirmation",
  Confirmed: "confirmed",
  Superseded: "superseded",
  Discarded: "discarded",
} as const;
export type ArtifactStatus =
  (typeof ArtifactStatus)[keyof typeof ArtifactStatus];

// ===== Decision =====

export const DecisionStatus = {
  Pending: "pending",
  Confirmed: "confirmed",
  ModifiedConfirmed: "modified_confirmed",
  RedoRequested: "redo_requested",
  Closed: "closed",
} as const;
export type DecisionStatus =
  (typeof DecisionStatus)[keyof typeof DecisionStatus];

// ===== ProjectMemory =====

export const MemoryType = {
  ProjectGoal: "project_goal",
  TechPreference: "tech_preference",
  ConfirmedRequirement: "confirmed_requirement",
  MvpScope: "mvp_scope",
  ExcludedScope: "excluded_scope",
  RolePermissions: "role_permissions",
  BusinessFlow: "business_flow",
  FieldList: "field_list",
  DataDictionary: "data_dictionary",
  EnumStatusValues: "enum_status_values",
  AcceptanceCriteria: "acceptance_criteria",
  OpenQuestions: "open_questions",
  UserDecision: "user_decision",
  ConfirmedTechnicalPlan: "confirmed_technical_plan",
  PmStage1Output: "pm_stage_1_output",
  PmStage2Output: "pm_stage_2_output",
  PmStage3Output: "pm_stage_3_output",
} as const;
export type MemoryType = (typeof MemoryType)[keyof typeof MemoryType];

export const MemorySourceType = {
  UserInput: "user_input",
  Artifact: "artifact",
  Decision: "decision",
  System: "system",
} as const;
export type MemorySourceType =
  (typeof MemorySourceType)[keyof typeof MemorySourceType];

export const MemoryStatus = {
  Active: "active",
  Inactive: "inactive",
} as const;
export type MemoryStatus = (typeof MemoryStatus)[keyof typeof MemoryStatus];

// ===== ProgressEvent =====

export const ProgressEventType = {
  ProjectCreated: "project_created",
  WorkPackageCreated: "work_package_created",
  AgentStarted: "agent_started",
  AgentCompleted: "agent_completed",
  ArtifactCreated: "artifact_created",
  DecisionCreated: "decision_created",
  DecisionResolved: "decision_resolved",
  UserIntervened: "user_intervened",
  FlowFailed: "flow_failed",
} as const;
export type ProgressEventType =
  (typeof ProgressEventType)[keyof typeof ProgressEventType];

export const RelatedEntityType = {
  Project: "project",
  WorkPackage: "work_package",
  AgentRun: "agent_run",
  Artifact: "artifact",
  Decision: "decision",
} as const;
export type RelatedEntityType =
  (typeof RelatedEntityType)[keyof typeof RelatedEntityType];
