import { NavLink, Outlet } from "react-router-dom";

const links = [
  { to: "/models", label: "模型配置", icon: "⚡" },
  { to: "/projects", label: "项目", icon: "◈" },
];

export function Layout() {
  return (
    <div className="min-h-screen bg-surface">
      {/* 顶部渐变光晕 */}
      <div className="fixed top-0 left-1/2 -translate-x-1/2 w-[800px] h-[400px] bg-gradient-to-b from-brand-500/8 via-brand-700/4 to-transparent rounded-full blur-3xl pointer-events-none" />

      <nav className="relative z-10 border-b border-border-dim bg-surface/80 backdrop-blur-xl">
        <div className="max-w-[1440px] mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-8">
            {/* Logo */}
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-brand-400 to-brand-600 flex items-center justify-center shadow-lg shadow-brand-500/20">
                <span className="text-white text-sm font-bold">W</span>
              </div>
              <span className="text-lg font-bold gradient-text tracking-tight">
                问道
              </span>
            </div>

            {/* Nav links */}
            <div className="flex gap-1">
              {links.map((l) => (
                <NavLink
                  key={l.to}
                  to={l.to}
                  className={({ isActive }) =>
                    `px-4 py-2 rounded-lg text-sm font-medium transition-all duration-200 flex items-center gap-2 ${
                      isActive
                        ? "bg-brand-500/15 text-brand-300 shadow-sm shadow-brand-500/10"
                        : "text-text-secondary hover:text-text-primary hover:bg-surface-overlay"
                    }`
                  }
                >
                  <span className="text-xs">{l.icon}</span>
                  {l.label}
                </NavLink>
              ))}
            </div>
          </div>

          <div className="text-xs text-text-muted">
            AI 研发协作平台
          </div>
        </div>
      </nav>

      <main className="relative z-10 max-w-[1440px] mx-auto px-6 py-6 animate-fade-in">
        <Outlet />
      </main>
    </div>
  );
}
