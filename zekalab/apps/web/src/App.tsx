import React, { Suspense, lazy, useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Brain,
  BarChart3,
  Trophy,
  Bot,
  Moon,
  Sun,
  Globe,
  Flame,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type { Locale, UserRole } from "@zekalab/shared";
import { api } from "./lib/api";
import { UI_TEXT } from "./lib/i18n";
import { EloTierBadge, PlayerAvatar } from "./components/UiPrimitives";

const ArenaView = lazy(() => import("./views/ArenaView").then((m) => ({ default: m.ArenaView })));
const AnalyticsView = lazy(() =>
  import("./views/AnalyticsView").then((m) => ({ default: m.AnalyticsView }))
);
const LeaderboardView = lazy(() =>
  import("./views/LeaderboardView").then((m) => ({ default: m.LeaderboardView }))
);
const StudioView = lazy(() => import("./views/StudioView").then((m) => ({ default: m.StudioView })));

type TabId = "arena" | "analytics" | "leaderboard" | "studio";

export function App() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<TabId>("arena");
  const [role, setRole] = useState<UserRole>("player");
  const [locale, setLocale] = useState<Locale>("tr");
  const [dark, setDark] = useState(false);

  const t = UI_TEXT[locale];

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);

  const meQuery = useQuery({
    queryKey: ["me", role],
    queryFn: () => api.getMe(role),
  });

  const healthQuery = useQuery({
    queryKey: ["health"],
    queryFn: () => api.getHealth(),
    staleTime: 60_000,
  });

  // Global quick view shortcuts (Alt+1..4) inspired by Linear
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey) return;
      if (e.key === "1") setTab("arena");
      if (e.key === "2") setTab("analytics");
      if (e.key === "3") setTab("leaderboard");
      if (e.key === "4") setTab("studio");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const navItems: Array<{ id: TabId; label: string; shortcut: string; icon: React.ReactNode }> = [
    { id: "arena", label: t.navArena, shortcut: "1", icon: <Brain className="h-[18px] w-[18px]" /> },
    { id: "analytics", label: t.navAnalytics, shortcut: "2", icon: <BarChart3 className="h-[18px] w-[18px]" /> },
    { id: "leaderboard", label: t.navLeaderboard, shortcut: "3", icon: <Trophy className="h-[18px] w-[18px]" /> },
    { id: "studio", label: t.navStudio, shortcut: "4", icon: <Bot className="h-[18px] w-[18px]" /> },
  ];

  const user = meQuery.data?.user;

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] lg:flex">
      {/* Desktop Persistent Sidebar Rail (Linear × Chess.com hybrid) */}
      <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-[252px] lg:shrink-0 lg:flex-col lg:justify-between border-r border-[var(--border-hairline)] bg-[var(--bg-sidebar)] p-4">
        <div className="space-y-6">
          {/* Brand Mark */}
          <div className="flex items-center gap-3 px-2 pt-1">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#29CC57] to-[#1D4ED8] text-white shadow-sm">
              <Brain className="h-5 w-5" />
            </div>
            <div>
              <div className="font-display text-lg font-extrabold leading-none tracking-tight">
                ZekaLab
              </div>
              <div className="mt-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Adaptive AI Arena
              </div>
            </div>
          </div>

          {/* Primary Navigation */}
          <nav className="space-y-1">
            <div className="px-2.5 pb-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {locale === "tr" ? "Çalışma Alanı" : "Workspace"}
            </div>
            {navItems.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id)}
                  className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
                    active
                      ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs ring-1 ring-[var(--border-hairline)]"
                      : "text-[var(--text-secondary)] hover:bg-black/[0.04] hover:text-[var(--text-primary)] dark:hover:bg-white/[0.05]"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <span className={active ? "text-[#1D4ED8] dark:text-[#29CC57]" : ""}>
                      {item.icon}
                    </span>
                    {item.label}
                  </span>
                  <span className="keycap text-[10px] opacity-70">⌥{item.shortcut}</span>
                </button>
              );
            })}
          </nav>

          {/* Compact System Telemetry Status Card */}
          {healthQuery.data && (
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 text-xs">
              <div className="flex items-center justify-between font-semibold">
                <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
                  <span className="h-2 w-2 rounded-full bg-[#29CC57]" />
                  {locale === "tr" ? "Sistem Aktif" : "System Online"}
                </span>
                <span className="font-mono text-[10px] text-[var(--text-muted)]">
                  {healthQuery.data.publishedQuestions} Q
                </span>
              </div>
              <div className="mt-2.5 grid grid-cols-2 gap-1.5 font-mono text-[10px] text-[var(--text-muted)]">
                <div className="rounded-md bg-[var(--bg-canvas)] px-2 py-1">
                  DB: <span className="font-semibold text-[var(--text-primary)]">{healthQuery.data.dbMode}</span>
                </div>
                <div className="rounded-md bg-[var(--bg-canvas)] px-2 py-1">
                  AI: <span className="font-semibold text-[var(--text-primary)]">{healthQuery.data.aiMode}</span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Profile, Demo Role & Utility Controls */}
        <div className="space-y-3 border-t border-[var(--border-hairline)] pt-4">
          {user && (
            <div className="flex items-center gap-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5">
              <PlayerAvatar name={user.displayName} size="sm" online />
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-bold">{user.displayName}</div>
                <div className="mt-0.5 flex items-center gap-1.5">
                  <EloTierBadge elo={user.currentElo} locale={locale} compact />
                  <span className="tabular-nums text-[11px] font-bold text-[#1D4ED8] dark:text-[#6B9AFF]">
                    {user.currentElo}
                  </span>
                </div>
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block px-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {locale === "tr" ? "Demo Rolü (1 Tık)" : "Demo Role (1-Click)"}
            </label>
            <select
              aria-label="Demo Role"
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold outline-none focus:ring-2 focus:ring-[#1D4ED8]/40"
            >
              <option value="player">🎮 {locale === "tr" ? "Oyuncu (Player)" : "Player"}</option>
              <option value="editor">✍️ {locale === "tr" ? "Editör (HITL Studio)" : "Editor (HITL Studio)"}</option>
              <option value="admin">🛡️ Admin (Full Access)</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setLocale((l) => (l === "tr" ? "en" : "tr"))}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] py-2 text-xs font-semibold transition hover:border-[var(--border-strong)]"
              title="Switch Language"
            >
              <Globe className="h-3.5 w-3.5" />
              {locale === "tr" ? "Türkçe" : "English"}
            </button>
            <button
              onClick={() => setDark((d) => !d)}
              className="flex h-9 w-10 items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] transition hover:border-[var(--border-strong)]"
              title="Toggle Theme"
              aria-label="Toggle Theme"
            >
              {dark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-h-screen flex-1 flex-col">
        {/* Compact Mobile / Tablet Header */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]/90 px-4 py-2.5 backdrop-blur-md lg:hidden">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-[#29CC57] to-[#1D4ED8] text-white">
              <Brain className="h-4 w-4" />
            </div>
            <span className="font-display text-base font-extrabold">ZekaLab</span>
          </div>
          <div className="flex items-center gap-1.5">
            {user && (
              <span className="tabular-nums rounded-lg bg-[#1D4ED8]/10 px-2 py-1 text-xs font-bold text-[#1D4ED8] dark:text-[#6B9AFF]">
                {user.currentElo}
              </span>
            )}
            <button
              onClick={() => setLocale((l) => (l === "tr" ? "en" : "tr"))}
              className="rounded-lg border border-[var(--border-hairline)] px-2 py-1 text-xs font-semibold"
            >
              {locale.toUpperCase()}
            </button>
            <button
              onClick={() => setDark((d) => !d)}
              className="rounded-lg border border-[var(--border-hairline)] p-1.5"
              aria-label="Toggle Theme"
            >
              {dark ? <Sun className="h-3.5 w-3.5 text-amber-400" /> : <Moon className="h-3.5 w-3.5" />}
            </button>
          </div>
        </header>

        {/* Top Contextual Status Strip (Desktop) */}
        <div className="hidden lg:flex items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]/70 px-8 py-3 backdrop-blur-md">
          <div className="flex items-center gap-2.5 text-xs font-medium text-[var(--text-secondary)]">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
              <Sparkles className="h-3.5 w-3.5 text-[#1D4ED8] dark:text-[#29CC57]" />
              {navItems.find((n) => n.id === tab)?.label}
            </span>
            <span className="opacity-30">/</span>
            <span>{t.brandSub}</span>
          </div>

          <div className="flex items-center gap-3 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1 font-medium text-[var(--text-secondary)]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#29CC57]" />
              {locale === "tr" ? "Anti-Spoiler & Blind Verifier Aktif" : "Anti-Spoiler & Blind Verifier"}
            </span>
            {user && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 font-semibold text-amber-700 dark:text-amber-300">
                <Flame className="h-3.5 w-3.5" />
                <span className="tabular-nums">{user.currentElo} Elo</span>
              </span>
            )}
          </div>
        </div>

        {/* Dynamic View Stage */}
        <main className="mx-auto w-full max-w-[1160px] flex-1 px-4 py-6 pb-24 sm:px-6 lg:px-8 lg:py-8 lg:pb-10">
          <Suspense
            fallback={
              <div className="surface-card flex h-64 items-center justify-center text-sm text-[var(--text-muted)]">
                Loading...
              </div>
            }
          >
            {tab === "arena" && (
              <ArenaView
                role={role}
                locale={locale}
                onSessionFinished={() => {
                  void qc.invalidateQueries({ queryKey: ["me"] });
                  void qc.invalidateQueries({ queryKey: ["leaderboard"] });
                  void qc.invalidateQueries({ queryKey: ["analytics"] });
                }}
              />
            )}
            {tab === "analytics" && <AnalyticsView role={role} locale={locale} />}
            {tab === "leaderboard" && <LeaderboardView role={role} locale={locale} />}
            {tab === "studio" && <StudioView role={role} locale={locale} />}
          </Suspense>
        </main>

        {/* Mobile Bottom Navigation Dock */}
        <nav className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-[var(--border-hairline)] bg-[var(--bg-surface)]/95 px-2 py-2 backdrop-blur-md lg:hidden">
          {navItems.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`flex flex-col items-center gap-0.5 rounded-xl px-3 py-1.5 text-[11px] font-semibold transition ${
                  active ? "text-[#1D4ED8] dark:text-[#29CC57]" : "text-[var(--text-muted)]"
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
