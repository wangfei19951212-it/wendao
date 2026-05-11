import { useState, useEffect, useCallback, useRef } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import {
  projects as projectApi,
  artifacts as artifactApi,
  decisions as decisionApi,
  type Dashboard,
  type Artifact,
  type Decision,
  type ProjectFileNode,
  type ProjectFilePreview,
} from "../api";

export function DashboardPage() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<Dashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [fileTree, setFileTree] = useState<ProjectFileNode[]>([]);
  const [filePreview, setFilePreview] = useState<ProjectFilePreview | null>(null);
  const [selectedFilePath, setSelectedFilePath] = useState<string | null>(null);
  const [filePreviewLoading, setFilePreviewLoading] = useState(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const navigate = useNavigate();

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const [d, files] = await Promise.all([
        projectApi.dashboard(id),
        projectApi.files(id),
      ]);
      setData(d);
      setFileTree(files);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载失败");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const isAgentRunning = data?.currentWorkPackage?.status === "running";
    if (data?.project.status === "planning" || isAgentRunning) {
      intervalRef.current = setInterval(load, isAgentRunning ? 1000 : 3000);
    }
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [data?.project.status, data?.currentWorkPackage?.status, load]);

  if (loading)
    return (
      <div className="space-y-4 animate-fade-in">
        <div className="shimmer-bg rounded-2xl h-32" />
        <div className="grid grid-cols-3 gap-4">
          <div className="shimmer-bg rounded-2xl h-64" />
          <div className="shimmer-bg rounded-2xl h-64" />
          <div className="shimmer-bg rounded-2xl h-64" />
        </div>
      </div>
    );
  if (error)
    return (
      <div className="glass rounded-2xl p-8 text-center">
        <p className="text-accent-red">{error}</p>
      </div>
    );
  if (!data) return null;

  const { project } = data;
  const artifactGroups = groupArtifacts(data.artifacts);

  async function handleDeleteProject() {
    const confirmed = window.confirm(
      `确定删除项目「${project.name}」吗？\n\n项目记录会从列表中移除，项目文件夹会移动到 _deleted 归档目录。`,
    );
    if (!confirmed) return;

    setDeleting(true);
    try {
      await projectApi.remove(project.id);
      navigate("/projects");
    } finally {
      setDeleting(false);
    }
  }

  async function handlePreviewFile(path: string) {
    if (!id) return;
    setSelectedFilePath(path);
    setFilePreviewLoading(true);
    try {
      const preview = await projectApi.previewFile(id, path);
      setFilePreview(preview);
    } catch (err) {
      setFilePreview({
        path,
        name: path.split("/").pop() ?? path,
        size: 0,
        content: err instanceof Error ? err.message : "文件预览失败",
        truncated: false,
      });
    } finally {
      setFilePreviewLoading(false);
    }
  }

  return (
    <div className="animate-slide-up">
      {/* 返回 */}
      <Link
        to="/projects"
        className="inline-flex items-center gap-1.5 text-sm text-text-muted hover:text-brand-400 transition-colors mb-6"
      >
        <span>←</span> 返回项目列表
      </Link>

      {/* 项目头部 */}
      <div className="glass-bright rounded-xl p-4 mb-5">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-xl font-bold text-text-primary truncate">
              {project.name}
              </h1>
              <ProjectStatusBadge status={project.status} />
              {project.phase && <PhaseBadge phase={project.phase} />}
              {project.techPreferences && (
                <span className="text-[10px] font-medium text-accent-purple bg-accent-purple/10 px-2.5 py-1 rounded-full">
                  {project.techPreferences}
                </span>
              )}
            </div>
            <p className="text-sm text-text-secondary mt-2 line-clamp-2">
              {project.goal}
            </p>
          </div>

          <div className="flex flex-col gap-3 xl:w-[460px]">
            <div className="rounded-lg border border-border-dim bg-surface/40 px-3 py-2 min-w-0">
              <p className="text-[10px] text-text-muted mb-1">项目目录</p>
              <p className="font-mono text-xs text-text-secondary truncate">
                {data.projectDirectory}
              </p>
            </div>
            <button
              type="button"
              onClick={handleDeleteProject}
              disabled={deleting}
              className="self-start xl:self-end px-3 py-1.5 rounded-lg border border-accent-red/20 bg-accent-red/5 text-xs text-accent-red hover:bg-accent-red/10 hover:border-accent-red/40 transition-colors disabled:opacity-50"
            >
              {deleting ? "删除中" : "删除项目"}
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[340px_minmax(0,1fr)_340px] gap-5 items-start">
        {/* 左栏：项目文件 + 预览 */}
        <div className="space-y-5 xl:sticky xl:top-24 min-w-0">
          <ProjectFilesPanel
            files={fileTree}
            selectedPath={selectedFilePath}
            onPreview={handlePreviewFile}
          />

          {filePreview && (
            <FilePreviewPanel
              preview={filePreview}
              loading={filePreviewLoading}
              onClose={() => {
                setFilePreview(null);
                setSelectedFilePath(null);
              }}
            />
          )}
        </div>

        {/* 主工作区 */}
        <div className="space-y-5 min-w-0">
          {data.liveAgentRun && data.currentWorkPackage && (
            <LiveAgentOutput
              projectId={project.id}
              agent={data.liveAgentRun.agentRole}
              title={data.currentWorkPackage.title}
              content={data.liveAgentRun.responseText ?? ""}
              startedAt={data.liveAgentRun.startedAt}
              onIntervened={load}
            />
          )}

          {/* 待处理决策 */}
          {data.pendingDecisions.length > 0 && (
            <div className="rounded-xl p-4 border border-accent-yellow/20 bg-accent-yellow/5">
              <div className="flex items-center gap-2 mb-3">
                <div className="w-6 h-6 rounded-lg bg-accent-yellow/20 flex items-center justify-center">
                  <span className="text-accent-yellow text-xs">!</span>
                </div>
                <h3 className="text-sm font-semibold text-accent-yellow">
                  需要您的决策
                </h3>
              </div>
              {data.pendingDecisions.map((d) => (
                <DecisionCard key={d.id} decision={d} onResolved={load} />
              ))}
            </div>
          )}

          {/* 产物 */}
          <div className="glass rounded-xl p-4">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-xs font-semibold text-text-muted uppercase tracking-wider">
                产物
              </h3>
              <span className="text-xs text-text-muted">
                {data.artifacts.length} 个
              </span>
            </div>
            {data.artifacts.length === 0 ? (
              <div className="text-center py-12">
                <div className="w-12 h-12 mx-auto mb-3 rounded-lg bg-surface-overlay flex items-center justify-center">
                  <span className="text-text-muted text-lg">◇</span>
                </div>
                <p className="text-sm text-text-muted">
                  智能体正在工作，产物即将生成...
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {artifactGroups.map((group, groupIdx) => (
                  <div key={group.key} className="space-y-2">
                    <div className="flex items-center justify-between px-1">
                      <p className="text-xs font-medium text-text-secondary">
                        {group.label}
                      </p>
                      <span className="text-[10px] text-text-muted">
                        {group.items.length} 个
                      </span>
                    </div>
                    {group.items.map((a, idx) => (
                      <ArtifactCard
                        key={a.id}
                        artifact={a}
                        onConfirmed={load}
                        delay={(groupIdx + idx) * 60}
                      />
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* 侧栏：当前状态 + 记忆 + 时间线 */}
        <div className="space-y-5 xl:sticky xl:top-24">
          {data.currentWorkPackage && (
            <div className="glass rounded-xl p-4">
              <h3 className="text-xs font-semibold text-text-muted uppercase tracking-wider mb-3">
                当前工作
              </h3>
              <div className="flex items-start gap-3">
                <AgentAvatar agent={data.currentWorkPackage.targetAgent} />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-text-primary line-clamp-2">
                    {data.currentWorkPackage.title}
                  </p>
                  <WpStatusLine status={data.currentWorkPackage.status} />
                </div>
              </div>
            </div>
          )}

          <PhaseProgress phase={project.phase} status={project.status} />

          {data.memories.length > 0 && (
            <div className="glass rounded-xl p-4">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs font-semibold text-text-muted uppercase tracking-wider">
                  项目记忆
                </h3>
                <span className="text-xs text-text-muted">{data.memories.length}</span>
              </div>
              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {data.memories.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-start gap-2 text-xs"
                  >
                    <span className="mt-1 w-1.5 h-1.5 rounded-full bg-accent-purple/50 flex-shrink-0" />
                    <div className="min-w-0">
                      <span className="text-accent-purple/70 font-medium">
                        {memoryLabel(m.type)}
                      </span>
                      <span className="text-text-muted mx-1">·</span>
                      <span className="text-text-secondary">{m.title}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="glass rounded-xl p-4">
            <h3 className="text-xs font-semibold text-text-muted uppercase tracking-wider mb-3">
              进展时间线
            </h3>
            <div className="relative max-h-[520px] overflow-y-auto pr-1">
              {/* 竖线 */}
              <div className="absolute left-[7px] top-2 bottom-2 w-px bg-gradient-to-b from-border-bright via-border-dim to-transparent" />

              <div className="space-y-3">
                {data.progressEvents.map((e, idx) => (
                  <div
                    key={e.id}
                    className="flex gap-3.5"
                  >
                    <EventDot type={e.type} />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-text-primary leading-tight line-clamp-1">
                        {e.title}
                      </p>
                      {e.summary && (
                        <p className="text-xs text-text-muted mt-0.5 line-clamp-2">
                          {e.summary}
                        </p>
                      )}
                      <p className="text-[10px] text-text-muted/60 mt-1">
                        {new Date(e.createdAt).toLocaleTimeString("zh-CN")}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 失败重试 */}
      {project.status === "failed" && data.currentWorkPackage && (
        <RetryBar
          projectId={project.id}
          workPackageId={data.currentWorkPackage.id}
          onRetried={load}
        />
      )}
    </div>
  );
}

// ===== Sub-components =====

function ArtifactCard({
  artifact,
  onConfirmed,
  delay = 0,
}: {
  artifact: Artifact;
  onConfirmed: () => void;
  delay?: number;
}) {
  const [expanded, setExpanded] = useState(false);
  const [confirming, setConfirming] = useState(false);

  async function handleConfirm() {
    setConfirming(true);
    try {
      await artifactApi.confirm(artifact.id);
      onConfirmed();
    } finally {
      setConfirming(false);
    }
  }

  return (
    <div
      className="border border-border-dim rounded-xl overflow-hidden hover:border-border-bright transition-colors animate-slide-up"
      style={{ animationDelay: `${delay}ms` }}
    >
      <div
        className="flex items-center justify-between p-4 cursor-pointer hover:bg-surface-overlay/50 transition-colors"
        onClick={() => setExpanded(!expanded)}
      >
        <div className="flex items-center gap-3">
          <AgentAvatar agent={artifact.createdByAgent} size="sm" />
          <div>
            <span className="text-sm font-medium text-text-primary">
              {artifact.title}
            </span>
            <ArtifactStatusBadge status={artifact.status} />
          </div>
        </div>
        <span
          className={`text-text-muted text-xs transition-transform duration-200 ${expanded ? "rotate-180" : ""}`}
        >
          ▾
        </span>
      </div>

      {expanded && (
        <div className="border-t border-border-dim animate-slide-up">
          <div className="p-4 bg-surface/50 max-h-[500px] overflow-y-auto">
            <div className="prose prose-sm prose-invert max-w-none text-sm text-text-secondary whitespace-pre-wrap leading-relaxed font-mono text-[13px]">
              {artifact.contentMarkdown}
            </div>
          </div>
          {artifact.status === "pending_confirmation" && (
            <div className="p-4 border-t border-border-dim bg-surface-raised/50">
              <button
                onClick={(e) => { e.stopPropagation(); handleConfirm(); }}
                disabled={confirming}
                className="px-5 py-2 bg-gradient-to-r from-accent-green/80 to-accent-green text-surface rounded-lg text-sm font-medium hover:from-accent-green hover:to-accent-green shadow-lg shadow-accent-green/20 transition-all disabled:opacity-50 flex items-center gap-2"
              >
                {confirming ? (
                  <>
                    <span className="inline-block w-3 h-3 border-2 border-surface border-t-transparent rounded-full" style={{ animation: "spin-slow 0.8s linear infinite" }} />
                    确认中...
                  </>
                ) : (
                  "✓ 确认产物"
                )}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function DecisionCard({
  decision,
  onResolved,
}: {
  decision: Decision;
  onResolved: () => void;
}) {
  const [response, setResponse] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleResolve(action: "confirm" | "modify_confirm" | "redo") {
    if (!response.trim()) return;
    setSubmitting(true);
    try {
      await decisionApi.resolve(decision.id, action, response);
      onResolved();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="bg-surface-raised/60 rounded-xl p-4 border border-accent-yellow/10">
      <p className="font-medium text-sm text-text-primary">{decision.title}</p>
      {decision.background && (
        <p className="text-xs text-text-secondary mt-2 whitespace-pre-wrap leading-relaxed bg-surface/40 rounded-lg p-3">
          {decision.background}
        </p>
      )}
      {decision.recommendation && (
        <p className="text-xs text-accent-blue mt-2 flex items-start gap-1.5">
          <span className="text-accent-blue/50 mt-px">→</span>
          {decision.recommendation}
        </p>
      )}
      <textarea
        value={response}
        onChange={(e) => setResponse(e.target.value)}
        placeholder="输入您的回复..."
        rows={2}
        className="input-dark w-full rounded-lg px-3 py-2 text-sm mt-3 resize-none"
      />
      <div className="flex gap-2 mt-3">
        {([
          { action: "confirm" as const, label: "确认", gradient: "from-accent-green/80 to-accent-green", shadow: "shadow-accent-green/20" },
          { action: "modify_confirm" as const, label: "修改确认", gradient: "from-accent-blue/80 to-accent-blue", shadow: "shadow-accent-blue/20" },
          { action: "redo" as const, label: "重做", gradient: "from-accent-orange/80 to-accent-orange", shadow: "shadow-accent-orange/20" },
        ]).map((btn) => (
          <button
            key={btn.action}
            onClick={() => handleResolve(btn.action)}
            disabled={submitting || !response.trim()}
            className={`px-4 py-1.5 bg-gradient-to-r ${btn.gradient} text-surface rounded-lg text-xs font-medium shadow-lg ${btn.shadow} hover:brightness-110 transition-all disabled:opacity-40`}
          >
            {btn.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function LiveAgentOutput({
  projectId,
  agent,
  title,
  content,
  startedAt,
  onIntervened,
}: {
  projectId: string;
  agent: string;
  title: string;
  content: string;
  startedAt: string;
  onIntervened: () => void;
}) {
  const [now, setNow] = useState(Date.now());
  const [lastLength, setLastLength] = useState(content.length);
  const [lastChangedAt, setLastChangedAt] = useState(Date.now());
  const [intervention, setIntervention] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const outputRef = useRef<HTMLDivElement | null>(null);
  const shouldStickToBottomRef = useRef(true);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (content.length !== lastLength) {
      setLastLength(content.length);
      setLastChangedAt(Date.now());
    }
  }, [content.length, lastLength]);

  useEffect(() => {
    if (!shouldStickToBottomRef.current) return;
    const output = outputRef.current;
    if (!output) return;
    output.scrollTop = output.scrollHeight;
  }, [content]);

  function handleOutputScroll() {
    const output = outputRef.current;
    if (!output) return;
    const distanceFromBottom =
      output.scrollHeight - output.scrollTop - output.clientHeight;
    shouldStickToBottomRef.current = distanceFromBottom < 48;
  }

  const elapsedMs = Math.max(0, now - new Date(startedAt).getTime());
  const silentMs = Math.max(0, now - lastChangedAt);
  const isPossiblyStuck = content.trim().length > 0 && silentMs > 30_000;

  async function handleIntervene() {
    const message = intervention.trim();
    if (!message) return;
    setSubmitting(true);
    try {
      await projectApi.intervene(projectId, message);
      setIntervention("");
      onIntervened();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="glass rounded-2xl overflow-hidden border border-accent-blue/20">
      <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-border-dim bg-accent-blue/5 min-h-[78px]">
        <div className="flex items-center gap-3 min-w-0">
          <AgentAvatar agent={agent} size="sm" />
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-text-primary">
              实时输出
            </h3>
            <p className="text-xs text-text-muted mt-0.5 truncate">{title}</p>
          </div>
        </div>
        <div className="text-right flex-shrink-0 w-28">
          <div className={`flex items-center justify-end gap-2 text-xs ${isPossiblyStuck ? "text-accent-yellow" : "text-accent-blue"}`}>
            <span className={`inline-block w-2 h-2 rounded-full ${isPossiblyStuck ? "bg-accent-yellow" : "bg-accent-blue animate-pulse"}`} />
            已运行 {formatDuration(elapsedMs)}
          </div>
          <p className="text-[10px] text-text-muted mt-0.5">
            {content.trim()
              ? isPossiblyStuck
                ? `${formatDuration(silentMs)}无新增，可能卡住`
                : `${formatDuration(silentMs)}前更新`
              : "等待首个输出"}
          </p>
        </div>
      </div>
      <div
        ref={outputRef}
        onScroll={handleOutputScroll}
        className="p-5 bg-surface/50 h-[420px] overflow-y-scroll overscroll-contain"
      >
        {content.trim() ? (
          <pre className="whitespace-pre-wrap break-words text-[13px] leading-relaxed text-text-secondary font-mono">
            {content}
          </pre>
        ) : (
          <div className="flex h-full items-center justify-center gap-2 text-sm text-text-muted">
            <span className="inline-block w-3 h-3 border-2 border-accent-blue border-t-transparent rounded-full" style={{ animation: "spin-slow 0.8s linear infinite" }} />
            正在连接模型，准备输出...
          </div>
        )}
      </div>
      <div className="border-t border-border-dim bg-surface-raised/50 p-4 space-y-3 min-h-[150px]">
        <textarea
          value={intervention}
          onChange={(e) => setIntervention(e.target.value)}
          placeholder="输入介入说明，会中止本次输出并带着新说明重跑当前阶段..."
          rows={3}
          className="input-dark w-full rounded-lg px-3 py-2 text-sm resize-none"
        />
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-text-muted">
            适合补充约束、纠正方向或要求当前智能体重写。
          </p>
          <button
            type="button"
            onClick={handleIntervene}
            disabled={submitting || !intervention.trim()}
            className="px-4 py-2 rounded-lg bg-accent-yellow/90 text-surface text-xs font-semibold hover:bg-accent-yellow transition-colors disabled:opacity-40 disabled:hover:bg-accent-yellow/90"
          >
            {submitting ? "介入中..." : "介入并重跑"}
          </button>
        </div>
      </div>
    </div>
  );
}

function ProjectFilesPanel({
  files,
  selectedPath,
  onPreview,
}: {
  files: ProjectFileNode[];
  selectedPath: string | null;
  onPreview: (path: string) => void;
}) {
  return (
    <div className="glass rounded-xl p-4">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-xs font-semibold text-text-muted uppercase tracking-wider">
          项目文件
        </h3>
        <span className="text-xs text-text-muted">{countFiles(files)} 个</span>
      </div>
      {files.length === 0 ? (
        <p className="text-sm text-text-muted py-4">项目目录还没有文件。</p>
      ) : (
        <div className="max-h-64 overflow-y-auto pr-1 space-y-0.5">
          {files.map((node) => (
            <ProjectFileTreeNode
              key={node.path}
              node={node}
              level={0}
              selectedPath={selectedPath}
              onPreview={onPreview}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function ProjectFileTreeNode({
  node,
  level,
  selectedPath,
  onPreview,
}: {
  node: ProjectFileNode;
  level: number;
  selectedPath: string | null;
  onPreview: (path: string) => void;
}) {
  const [expanded, setExpanded] = useState(true);
  const isDirectory = node.type === "directory";
  const isSelected = selectedPath === node.path;

  return (
    <div>
      <button
        type="button"
        onClick={() => {
          if (isDirectory) {
            setExpanded((value) => !value);
          } else {
            onPreview(node.path);
          }
        }}
        className={`w-full flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors ${
          isSelected
            ? "bg-accent-blue/15 text-accent-blue"
            : "text-text-secondary hover:bg-surface-overlay hover:text-text-primary"
        }`}
        style={{ paddingLeft: `${8 + level * 14}px` }}
      >
        <span className="w-4 flex-shrink-0 text-center text-text-muted">
          {isDirectory ? (expanded ? "▾" : "▸") : "·"}
        </span>
        <span className="w-4 h-4 flex-shrink-0 text-text-muted">
          {isDirectory ? <FolderIcon /> : fileIcon(node.name)}
        </span>
        <span className="min-w-0 flex-1 truncate">{node.name}</span>
        {!isDirectory && node.size !== undefined && (
          <span className="flex-shrink-0 text-[10px] text-text-muted">
            {formatFileSize(node.size)}
          </span>
        )}
      </button>
      {isDirectory && expanded && node.children && (
        <div>
          {node.children.map((child) => (
            <ProjectFileTreeNode
              key={child.path}
              node={child}
              level={level + 1}
              selectedPath={selectedPath}
              onPreview={onPreview}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function FilePreviewPanel({
  preview,
  loading,
  onClose,
}: {
  preview: ProjectFilePreview;
  loading: boolean;
  onClose: () => void;
}) {
  return (
    <div className="glass rounded-xl overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-border-dim bg-surface-raised/50">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-text-primary truncate">
            {preview.name}
          </h3>
          <p className="text-xs text-text-muted truncate">
            {preview.path} · {formatFileSize(preview.size)}
            {preview.truncated ? " · 已截断预览" : ""}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="px-3 py-1.5 rounded-lg border border-border-dim text-xs text-text-muted hover:text-text-primary hover:bg-surface-overlay transition-colors"
        >
          关闭
        </button>
      </div>
      <div className="h-[520px] overflow-y-auto bg-surface/50 p-4">
        {loading ? (
          <div className="flex h-full items-center justify-center gap-2 text-sm text-text-muted">
            <span className="inline-block w-3 h-3 border-2 border-accent-blue border-t-transparent rounded-full" style={{ animation: "spin-slow 0.8s linear infinite" }} />
            正在读取文件...
          </div>
        ) : (
          <pre className="whitespace-pre-wrap break-words text-[13px] leading-relaxed text-text-secondary font-mono">
            {preview.content}
          </pre>
        )}
      </div>
    </div>
  );
}

function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes <= 0) return `${seconds}秒`;
  return `${minutes}分${seconds.toString().padStart(2, "0")}秒`;
}

function formatFileSize(size: number): string {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}

function countFiles(nodes: ProjectFileNode[]): number {
  return nodes.reduce((total, node) => {
    if (node.type === "file") return total + 1;
    return total + countFiles(node.children ?? []);
  }, 0);
}

function fileIcon(name: string) {
  if (/\.md$/i.test(name)) return <MarkdownIcon />;
  if (/\.json$/i.test(name)) return <CodeFileIcon />;
  if (/\.(ts|tsx|js|jsx|css|html)$/i.test(name)) return <CodeFileIcon />;
  return <TextFileIcon />;
}

function FolderIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className="w-4 h-4">
      <path
        d="M2.5 5.75c0-.97.78-1.75 1.75-1.75h3.1c.46 0 .9.18 1.23.51l1.02 1.02c.14.14.33.22.53.22h5.62c.97 0 1.75.78 1.75 1.75v6.75c0 .97-.78 1.75-1.75 1.75H4.25c-.97 0-1.75-.78-1.75-1.75v-8.5Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function TextFileIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className="w-4 h-4">
      <path
        d="M5 2.75h6.5L15 6.25v11H5v-14Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M11.5 2.75v3.5H15M7.5 10h5M7.5 13h5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function MarkdownIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className="w-4 h-4">
      <path
        d="M3.25 5.5h13.5v9H3.25v-9Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M5.75 12.25V7.75l2 2 2-2v4.5M12.25 7.75v4.5m0 0 1.5-1.5m-1.5 1.5-1.5-1.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function CodeFileIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className="w-4 h-4">
      <path
        d="M5 2.75h6.5L15 6.25v11H5v-14Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M11.5 2.75v3.5H15M9 10l-1.5 1.5L9 13m2-3 1.5 1.5L11 13" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function RetryBar({
  projectId,
  workPackageId,
  onRetried,
}: {
  projectId: string;
  workPackageId: string;
  onRetried: () => void;
}) {
  const [retrying, setRetrying] = useState(false);

  async function handleRetry() {
    setRetrying(true);
    try {
      await projectApi.retry(projectId, workPackageId);
      onRetried();
    } finally {
      setRetrying(false);
    }
  }

  return (
    <div className="mt-6 rounded-2xl p-5 border border-accent-red/20 bg-accent-red/5 flex items-center justify-between animate-slide-up">
      <div className="flex items-center gap-3">
        <div className="w-8 h-8 rounded-lg bg-accent-red/15 flex items-center justify-center">
          <span className="text-accent-red">!</span>
        </div>
        <div>
          <p className="text-sm font-medium text-accent-red">流程执行失败</p>
          <p className="text-xs text-text-muted mt-0.5">检查模型配置后可重试</p>
        </div>
      </div>
      <button
        onClick={handleRetry}
        disabled={retrying}
        className="px-5 py-2 bg-gradient-to-r from-accent-red/80 to-accent-red text-white rounded-xl text-sm font-medium shadow-lg shadow-accent-red/20 hover:brightness-110 transition-all disabled:opacity-50"
      >
        {retrying ? "重试中..." : "重试"}
      </button>
    </div>
  );
}

function PhaseProgress({
  phase,
  status,
}: {
  phase: string | null;
  status: string;
}) {
  const phases = [
    { key: "requirement_analysis", label: "需求分析", icon: "📋" },
    { key: "technical_design", label: "技术设计", icon: "🏗" },
    { key: "technical_review", label: "技术评审", icon: "🔍" },
    { key: "completed", label: "完成", icon: "✨" },
  ];

  const currentIdx = phases.findIndex((p) => p.key === phase);
  const isCompleted = status === "completed_m0";

  return (
    <div className="glass rounded-2xl p-5">
      <h3 className="text-xs font-semibold text-text-muted uppercase tracking-wider mb-4">
        阶段进度
      </h3>
      <div className="space-y-1">
        {phases.map((p, i) => {
          const done = isCompleted || i < currentIdx;
          const active = !isCompleted && i === currentIdx;
          return (
            <div
              key={p.key}
              className={`flex items-center gap-3 px-3 py-2 rounded-lg transition-colors ${
                active
                  ? "bg-brand-500/10 border border-brand-500/20"
                  : "border border-transparent"
              }`}
            >
              <div
                className={`w-6 h-6 rounded-lg flex items-center justify-center text-xs ${
                  done
                    ? "bg-accent-green/15 text-accent-green"
                    : active
                      ? "bg-brand-500/15 text-brand-400"
                      : "bg-surface-overlay text-text-muted"
                }`}
              >
                {done ? "✓" : p.icon}
              </div>
              <span
                className={`text-sm ${
                  active
                    ? "font-semibold text-brand-300"
                    : done
                      ? "text-text-secondary"
                      : "text-text-muted"
                }`}
              >
                {p.label}
              </span>
              {active && (
                <span className="ml-auto w-1.5 h-1.5 rounded-full bg-brand-400 animate-pulse" />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function AgentAvatar({
  agent,
  size = "md",
}: {
  agent: string;
  size?: "sm" | "md";
}) {
  const config: Record<string, { label: string; gradient: string }> = {
    pm: { label: "PM", gradient: "from-purple-500 to-purple-700" },
    architect: { label: "AR", gradient: "from-indigo-500 to-indigo-700" },
    reviewer: { label: "RV", gradient: "from-teal-500 to-teal-700" },
  };
  const c = config[agent] ?? { label: "?", gradient: "from-gray-500 to-gray-700" };
  const sz = size === "sm" ? "w-7 h-7 text-[10px]" : "w-8 h-8 text-xs";
  return (
    <div
      className={`${sz} rounded-lg bg-gradient-to-br ${c.gradient} flex items-center justify-center text-white font-bold shadow-lg flex-shrink-0`}
    >
      {c.label}
    </div>
  );
}

function ProjectStatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; dot: string; bg: string; text: string }> = {
    draft: { label: "草稿", dot: "bg-text-muted", bg: "bg-surface-overlay", text: "text-text-muted" },
    planning: { label: "进行中", dot: "bg-accent-blue animate-pulse", bg: "bg-accent-blue/10", text: "text-accent-blue" },
    waiting_decision: { label: "等待决策", dot: "bg-accent-yellow animate-pulse", bg: "bg-accent-yellow/10", text: "text-accent-yellow" },
    completed_m0: { label: "已完成", dot: "bg-accent-green", bg: "bg-accent-green/10", text: "text-accent-green" },
    failed: { label: "失败", dot: "bg-accent-red", bg: "bg-accent-red/10", text: "text-accent-red" },
    paused: { label: "暂停", dot: "bg-text-muted", bg: "bg-surface-overlay", text: "text-text-muted" },
  };
  const s = map[status] ?? map.draft;
  return (
    <span className={`inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-0.5 rounded-full ${s.bg} ${s.text}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${s.dot}`} />
      {s.label}
    </span>
  );
}

function PhaseBadge({ phase }: { phase: string }) {
  const map: Record<string, string> = {
    requirement_analysis: "需求分析",
    technical_design: "技术设计",
    technical_review: "技术评审",
    completed: "已完成",
  };
  return (
    <span className="text-[10px] font-medium text-text-muted bg-surface-overlay px-2.5 py-0.5 rounded-full border border-border-dim">
      {map[phase] ?? phase}
    </span>
  );
}

function WpStatusLine({ status }: { status: string }) {
  const map: Record<string, { label: string; color: string }> = {
    pending: { label: "等待执行", color: "text-text-muted" },
    running: { label: "执行中...", color: "text-accent-blue" },
    completed: { label: "已完成", color: "text-accent-green" },
    failed: { label: "执行失败", color: "text-accent-red" },
    cancelled: { label: "已取消", color: "text-text-muted" },
  };
  const s = map[status] ?? map.pending;
  return (
    <p className={`text-xs mt-0.5 ${s.color} flex items-center gap-1.5`}>
      {status === "running" && (
        <span className="inline-block w-2.5 h-2.5 border-[1.5px] border-accent-blue border-t-transparent rounded-full" style={{ animation: "spin-slow 0.8s linear infinite" }} />
      )}
      {s.label}
    </p>
  );
}

function ArtifactStatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; dot: string; bg: string; text: string }> = {
    draft: { label: "草稿", dot: "bg-text-muted", bg: "bg-surface-overlay", text: "text-text-muted" },
    pending_confirmation: { label: "待确认", dot: "bg-accent-yellow animate-pulse", bg: "bg-accent-yellow/10", text: "text-accent-yellow" },
    confirmed: { label: "已确认", dot: "bg-accent-green", bg: "bg-accent-green/10", text: "text-accent-green" },
    superseded: { label: "已替代", dot: "bg-text-muted", bg: "bg-surface-overlay", text: "text-text-muted" },
    discarded: { label: "已丢弃", dot: "bg-accent-red/50", bg: "bg-accent-red/5", text: "text-accent-red/50" },
  };
  const s = map[status] ?? map.draft;
  return (
    <span className={`inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full ml-2 ${s.bg} ${s.text}`}>
      <span className={`w-1 h-1 rounded-full ${s.dot}`} />
      {s.label}
    </span>
  );
}

function EventDot({ type }: { type: string }) {
  const config: Record<string, { color: string; ring: string }> = {
    project_created: { color: "bg-brand-400", ring: "ring-brand-400/20" },
    work_package_created: { color: "bg-accent-blue", ring: "ring-accent-blue/20" },
    agent_started: { color: "bg-accent-blue", ring: "ring-accent-blue/20" },
    agent_completed: { color: "bg-accent-green", ring: "ring-accent-green/20" },
    artifact_created: { color: "bg-accent-purple", ring: "ring-accent-purple/20" },
    decision_created: { color: "bg-accent-yellow", ring: "ring-accent-yellow/20" },
    decision_resolved: { color: "bg-accent-green", ring: "ring-accent-green/20" },
    user_intervened: { color: "bg-accent-yellow", ring: "ring-accent-yellow/20" },
    flow_failed: { color: "bg-accent-red", ring: "ring-accent-red/20" },
  };
  const c = config[type] ?? { color: "bg-text-muted", ring: "ring-text-muted/20" };
  return (
    <div className="relative flex-shrink-0 mt-1">
      <div className={`w-3.5 h-3.5 rounded-full ${c.color} ring-4 ${c.ring}`} />
    </div>
  );
}

function memoryLabel(type: string): string {
  const map: Record<string, string> = {
    project_goal: "目标",
    tech_preference: "技术",
    confirmed_requirement: "需求",
    mvp_scope: "范围",
    excluded_scope: "排除",
    business_flow: "流程",
    role_permissions: "权限",
    field_list: "字段",
    data_dictionary: "字典",
    enum_status_values: "枚举",
    acceptance_criteria: "验收",
    open_questions: "问题",
    user_decision: "决策",
    confirmed_technical_plan: "方案",
    pm_stage_1_output: "调研",
    pm_stage_2_output: "流程",
    pm_stage_3_output: "交互",
  };
  return map[type] ?? type;
}

function groupArtifacts(artifacts: Artifact[]) {
  const config: Record<string, { order: number; label: string }> = {
    requirement_draft: { order: 1, label: "产品需求交付包" },
    technical_plan: { order: 2, label: "数据与底层设计交付包" },
    review_report: { order: 3, label: "评审与落地配套交付包" },
  };
  const groups = new Map<string, Artifact[]>();
  for (const artifact of artifacts) {
    const key = artifact.type;
    groups.set(key, [...(groups.get(key) ?? []), artifact]);
  }
  return Array.from(groups.entries())
    .map(([key, items]) => ({
      key,
      label: config[key]?.label ?? key,
      order: config[key]?.order ?? 99,
      items,
    }))
    .sort((a, b) => a.order - b.order);
}
