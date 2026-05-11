import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { projects as api, type Project } from "../api";

export function ProjectsPage() {
  const [list, setList] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [creating, setCreating] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const navigate = useNavigate();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setList(await api.list());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function handleCreate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setCreating(true);
    try {
      const fd = new FormData(e.currentTarget);
      const result = await api.create({
        name: fd.get("name") as string,
        goal: fd.get("goal") as string,
        techPreferences: (fd.get("techPreferences") as string) || undefined,
      });
      navigate(`/projects/${result.projectId}`);
    } finally {
      setCreating(false);
    }
  }

  async function handleDeleteProject(
    e: React.MouseEvent<HTMLButtonElement>,
    project: Project,
  ) {
    e.stopPropagation();
    const confirmed = window.confirm(
      `确定删除项目「${project.name}」吗？\n\n项目记录会从列表中移除，项目文件夹会移动到 _deleted 归档目录。`,
    );
    if (!confirmed) return;

    setDeletingId(project.id);
    try {
      await api.remove(project.id);
      await load();
    } finally {
      setDeletingId(null);
    }
  }

  const statusConfig: Record<
    string,
    { label: string; dot: string; bg: string; text: string; glow?: string }
  > = {
    draft: { label: "草稿", dot: "bg-text-muted", bg: "bg-surface-overlay", text: "text-text-muted" },
    planning: {
      label: "进行中",
      dot: "bg-accent-blue",
      bg: "bg-accent-blue/10",
      text: "text-accent-blue",
      glow: "shadow-accent-blue/20",
    },
    waiting_decision: {
      label: "等待决策",
      dot: "bg-accent-yellow",
      bg: "bg-accent-yellow/10",
      text: "text-accent-yellow",
      glow: "shadow-accent-yellow/20",
    },
    completed_m0: {
      label: "已完成",
      dot: "bg-accent-green",
      bg: "bg-accent-green/10",
      text: "text-accent-green",
    },
    failed: { label: "失败", dot: "bg-accent-red", bg: "bg-accent-red/10", text: "text-accent-red" },
    paused: { label: "暂停", dot: "bg-text-muted", bg: "bg-surface-overlay", text: "text-text-muted" },
  };

  const phaseLabels: Record<string, string> = {
    requirement_analysis: "需求分析",
    technical_design: "技术设计",
    technical_review: "技术评审",
    completed: "已完成",
  };

  return (
    <div className="animate-slide-up">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-text-primary">项目</h1>
          <p className="text-sm text-text-muted mt-1">
            创建项目，AI 智能体自动完成需求分析、技术设计和评审
          </p>
        </div>
        <button
          onClick={() => setShowForm(!showForm)}
          className={`px-5 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 ${
            showForm
              ? "bg-surface-overlay text-text-secondary border border-border-dim hover:border-border-bright"
              : "bg-gradient-to-r from-brand-500 to-brand-600 text-white shadow-lg shadow-brand-500/25 hover:shadow-brand-500/40 hover:from-brand-400 hover:to-brand-500"
          }`}
        >
          {showForm ? "取消" : "+ 创建项目"}
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleCreate}
          className="glass-bright rounded-2xl p-6 mb-8 space-y-4 animate-slide-up"
        >
          <h3 className="text-sm font-semibold text-text-primary mb-1">
            新建项目
          </h3>
          <div>
            <label className="block text-xs text-text-muted mb-1.5">项目名称</label>
            <input
              name="name"
              placeholder="给项目起个名字"
              required
              className="input-dark w-full rounded-lg px-3.5 py-2.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-text-muted mb-1.5">项目目标</label>
            <textarea
              name="goal"
              placeholder="描述你想做什么，越具体越好..."
              required
              rows={3}
              className="input-dark w-full rounded-lg px-3.5 py-2.5 text-sm resize-none"
            />
          </div>
          <div>
            <label className="block text-xs text-text-muted mb-1.5">
              技术偏好（可选）
            </label>
            <input
              name="techPreferences"
              placeholder="如 React + Node.js、Python + FastAPI..."
              className="input-dark w-full rounded-lg px-3.5 py-2.5 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={creating}
            className="px-5 py-2.5 bg-gradient-to-r from-brand-500 to-brand-600 text-white rounded-xl text-sm font-medium shadow-lg shadow-brand-500/25 hover:shadow-brand-500/40 transition-all duration-200 disabled:opacity-50 flex items-center gap-2"
          >
            {creating ? (
              <>
                <span className="inline-block w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full" style={{ animation: "spin-slow 0.8s linear infinite" }} />
                创建中...
              </>
            ) : (
              "创建并启动 →"
            )}
          </button>
        </form>
      )}

      {loading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="shimmer-bg rounded-2xl h-28" />
          ))}
        </div>
      ) : list.length === 0 ? (
        <div className="text-center py-24 animate-fade-in">
          <div className="w-24 h-24 mx-auto mb-6 rounded-3xl bg-gradient-to-br from-brand-500/15 to-accent-purple/15 border border-brand-500/15 flex items-center justify-center">
            <span className="text-4xl">◈</span>
          </div>
          <p className="text-xl text-text-secondary mb-2 font-medium">
            开始你的第一个项目
          </p>
          <p className="text-sm text-text-muted max-w-md mx-auto">
            描述你的项目目标，PM → Architect → Reviewer 三个 AI 智能体将自动协作，为你生成需求文档、技术方案和评审报告
          </p>
        </div>
      ) : (
        <div className="grid gap-4">
          {list.map((p, idx) => {
            const s = statusConfig[p.status] ?? statusConfig.draft;
            return (
              <div
                key={p.id}
                onClick={() => navigate(`/projects/${p.id}`)}
                className="glass glow-hover rounded-2xl p-5 cursor-pointer group animate-slide-up"
                style={{ animationDelay: `${idx * 60}ms` }}
              >
                <div className="flex items-start justify-between">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-3 mb-2">
                      <h3 className="font-semibold text-text-primary group-hover:text-brand-300 transition-colors truncate">
                        {p.name}
                      </h3>
                      <span
                        className={`inline-flex items-center gap-1.5 text-[10px] font-medium px-2 py-0.5 rounded-full flex-shrink-0 ${s.bg} ${s.text}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${s.dot} ${p.status === "planning" ? "animate-pulse" : ""}`} />
                        {s.label}
                      </span>
                      {p.phase && (
                        <span className="text-[10px] text-text-muted bg-surface-overlay px-2 py-0.5 rounded-full flex-shrink-0">
                          {phaseLabels[p.phase] ?? p.phase}
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-text-secondary line-clamp-2">
                      {p.goal}
                    </p>
                    <div className="flex items-center gap-3 mt-3">
                      {p.techPreferences && (
                        <span className="text-[10px] text-accent-purple bg-accent-purple/10 px-2 py-0.5 rounded-full">
                          {p.techPreferences}
                        </span>
                      )}
                      <span className="text-[10px] text-text-muted">
                        {new Date(p.createdAt).toLocaleString("zh-CN")}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 ml-4">
                    <button
                      type="button"
                      onClick={(e) => handleDeleteProject(e, p)}
                      disabled={deletingId === p.id}
                      className="px-3 py-1.5 rounded-lg border border-accent-red/20 bg-accent-red/5 text-xs text-accent-red hover:bg-accent-red/10 hover:border-accent-red/40 transition-colors disabled:opacity-50"
                    >
                      {deletingId === p.id ? "删除中" : "删除"}
                    </button>
                    <span className="text-text-muted group-hover:text-brand-400 transition-colors text-lg">
                      →
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
