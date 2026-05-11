import { useState, useEffect, useCallback } from "react";
import { providers as api, type Provider } from "../api";

export function ModelsPage() {
  const [list, setList] = useState<Provider[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [testing, setTesting] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<{
    id: string;
    ok: boolean;
    msg: string;
  } | null>(null);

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
    const fd = new FormData(e.currentTarget);
    await api.create({
      name: fd.get("name") as string,
      baseUrl: fd.get("baseUrl") as string,
      apiKey: fd.get("apiKey") as string,
      modelId: fd.get("modelId") as string,
      modelDisplayName:
        (fd.get("displayName") as string) || (fd.get("modelId") as string),
    });
    setShowForm(false);
    load();
  }

  async function handleTest(id: string) {
    setTesting(id);
    setTestResult(null);
    try {
      const res = await api.test(id);
      setTestResult({ id, ok: true, msg: res.responsePreview });
      load();
    } catch (err) {
      setTestResult({
        id,
        ok: false,
        msg: err instanceof Error ? err.message : "测试失败",
      });
    } finally {
      setTesting(null);
    }
  }

  async function handleDelete(id: string) {
    await api.remove(id);
    load();
  }

  return (
    <div className="animate-slide-up">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-text-primary">模型配置</h1>
          <p className="text-sm text-text-muted mt-1">管理 AI 模型供应商和连接</p>
        </div>
        <button
          onClick={() => setShowForm(!showForm)}
          className={`px-5 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 ${
            showForm
              ? "bg-surface-overlay text-text-secondary border border-border-dim hover:border-border-bright"
              : "bg-gradient-to-r from-brand-500 to-brand-600 text-white shadow-lg shadow-brand-500/25 hover:shadow-brand-500/40 hover:from-brand-400 hover:to-brand-500"
          }`}
        >
          {showForm ? "取消" : "+ 添加供应商"}
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleCreate}
          className="glass-bright rounded-2xl p-6 mb-8 space-y-4 animate-slide-up"
        >
          <h3 className="text-sm font-semibold text-text-primary mb-1">
            新建模型供应商
          </h3>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-text-muted mb-1.5">供应商名称</label>
              <input
                name="name"
                placeholder="如 OpenAI"
                required
                className="input-dark w-full rounded-lg px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-text-muted mb-1.5">Base URL</label>
              <input
                name="baseUrl"
                placeholder="https://api.openai.com/v1"
                required
                className="input-dark w-full rounded-lg px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-text-muted mb-1.5">API Key</label>
              <input
                name="apiKey"
                type="password"
                placeholder="sk-..."
                required
                className="input-dark w-full rounded-lg px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-text-muted mb-1.5">模型 ID</label>
              <input
                name="modelId"
                placeholder="如 gpt-4o"
                required
                className="input-dark w-full rounded-lg px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-text-muted mb-1.5">
                显示名称（可选）
              </label>
              <input
                name="displayName"
                placeholder="自定义显示名"
                className="input-dark w-full rounded-lg px-3.5 py-2.5 text-sm"
              />
            </div>
          </div>
          <button
            type="submit"
            className="px-5 py-2.5 bg-gradient-to-r from-brand-500 to-brand-600 text-white rounded-xl text-sm font-medium shadow-lg shadow-brand-500/25 hover:shadow-brand-500/40 transition-all duration-200"
          >
            创建供应商
          </button>
        </form>
      )}

      {loading ? (
        <div className="space-y-4">
          {[1, 2].map((i) => (
            <div key={i} className="shimmer-bg rounded-2xl h-24" />
          ))}
        </div>
      ) : list.length === 0 ? (
        <div className="text-center py-20 animate-fade-in">
          <div className="w-20 h-20 mx-auto mb-6 rounded-2xl bg-gradient-to-br from-brand-500/20 to-brand-700/20 border border-brand-500/20 flex items-center justify-center">
            <span className="text-3xl">⚡</span>
          </div>
          <p className="text-lg text-text-secondary mb-2">尚未配置模型</p>
          <p className="text-sm text-text-muted">
            添加一个 OpenAI 协议兼容的模型供应商以开始使用
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {list.map((p, idx) => (
            <div
              key={p.id}
              className="glass glow-hover rounded-2xl p-5 flex items-center justify-between animate-slide-up"
              style={{ animationDelay: `${idx * 60}ms` }}
            >
              <div className="flex items-center gap-4">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-brand-400/20 to-brand-600/20 border border-brand-500/20 flex items-center justify-center flex-shrink-0">
                  <span className="text-brand-400 text-sm font-bold">
                    {p.name.charAt(0).toUpperCase()}
                  </span>
                </div>
                <div>
                  <div className="flex items-center gap-2.5">
                    <span className="font-semibold text-text-primary">
                      {p.name}
                    </span>
                    <StatusBadge status={p.status} />
                    {p.configs[0]?.isDefault && (
                      <span className="text-[10px] font-medium bg-brand-500/15 text-brand-300 px-2 py-0.5 rounded-full border border-brand-500/20">
                        DEFAULT
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-text-muted mt-1 font-mono">
                    {p.baseUrl}
                    <span className="text-border-bright mx-1.5">·</span>
                    <span className="text-text-secondary">
                      {p.configs[0]?.modelId ?? "—"}
                    </span>
                  </p>
                  {testResult?.id === p.id && (
                    <p
                      className={`text-xs mt-1.5 ${testResult.ok ? "text-accent-green" : "text-accent-red"}`}
                    >
                      {testResult.msg}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => handleTest(p.id)}
                  disabled={testing === p.id}
                  className="px-4 py-2 rounded-lg text-xs font-medium border border-border-dim text-text-secondary hover:text-text-primary hover:border-brand-500/40 hover:bg-brand-500/5 transition-all duration-200 disabled:opacity-40"
                >
                  {testing === p.id ? (
                    <span className="flex items-center gap-1.5">
                      <span className="inline-block w-3 h-3 border-2 border-brand-400 border-t-transparent rounded-full" style={{ animation: "spin-slow 0.8s linear infinite" }} />
                      测试中
                    </span>
                  ) : (
                    "测试连接"
                  )}
                </button>
                <button
                  onClick={() => handleDelete(p.id)}
                  className="px-4 py-2 rounded-lg text-xs font-medium border border-border-dim text-accent-red/70 hover:text-accent-red hover:border-accent-red/30 hover:bg-accent-red/5 transition-all duration-200"
                >
                  删除
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, { label: string; dot: string; bg: string; text: string }> = {
    untested: {
      label: "未测试",
      dot: "bg-text-muted",
      bg: "bg-surface-overlay",
      text: "text-text-muted",
    },
    available: {
      label: "可用",
      dot: "bg-accent-green",
      bg: "bg-accent-green/10",
      text: "text-accent-green",
    },
    failed: {
      label: "失败",
      dot: "bg-accent-red",
      bg: "bg-accent-red/10",
      text: "text-accent-red",
    },
  };
  const s = styles[status] ?? styles.untested;
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-[10px] font-medium px-2 py-0.5 rounded-full ${s.bg} ${s.text}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${s.dot}`} />
      {s.label}
    </span>
  );
}
