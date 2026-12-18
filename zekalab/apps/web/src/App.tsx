import React, { Suspense, lazy, useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Brain, BarChart3, Trophy, Bot, Moon, Sun, Globe } from "lucide-react";
import type { Locale, UserRole } from "@zekalab/shared";
import { api } from "./lib/api";
import { UI_TEXT } from "./lib/i18n";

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

  const navItems: Array<{ id: TabId; label: string; icon: React.ReactNode }> = [
    { id: "arena", label: t.navArena, icon: <Brain className="h-4 w-4" /> },
    { id: "analytics", label: t.navAnalytics, icon: <BarChart3 className="h-4 w-4" /> },
    { id: "leaderboard", label: t.navLeaderboard, icon: <Trophy className="h-4 w-4" /> },
    { id: "studio", label: t.navStudio, icon: <Bot className="h-4 w-4" /> },
  ];

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-[#111827] dark:bg-[#0F1419] dark:text-[#F3F4F6]">
      {/* Editorial Studio Header */}
      <header className="sticky top-0 z-20 border-b border-[#E4E8EE] bg-white/90 backdrop-blur dark:border-[#27323F] dark:bg-[#182028]/90">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#1D4ED8] text-white shadow-sm">
              <Brain className="h-5 w-5" />
            </div>
            <div>
              <div className="font-display text-base font-extrabold leading-none">ZekaLab</div>
              <div className="text-[11px] text-[#5B6472] dark:text-[#9CA3AF]">{t.brandSub}</div>
            </div>
          </div>

          <nav className="flex items-center gap-1 rounded-xl border border-[#E4E8EE] bg-[#F8F9FA] p-1 dark:border-[#27323F] dark:bg-[#0F1419]">
            {navItems.map((item) => (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  tab === item.id
                    ? "bg-white text-[#1D4ED8] shadow-xs dark:bg-[#182028] dark:text-blue-400"
                    : "text-[#5B6472] hover:text-[#111827] dark:text-[#9CA3AF] dark:hover:text-white"
                }`}
              >
                {item.icon}
                {item.label}
              </button>
            ))}
          </nav>

          {/* 1-Click Recruiter Demo Role + Locale + Theme */}
          <div className="flex items-center gap-2">
            <select
              aria-label="Demo Role"
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className="rounded-lg border border-[#E4E8EE] bg-[#F8F9FA] px-2.5 py-1.5 text-xs font-semibold dark:border-[#27323F] dark:bg-[#0F1419]"
            >
              <option value="player">Demo: {locale === "tr" ? "Oyuncu" : "Player"}</option>
              <option value="editor">Demo: {locale === "tr" ? "Editör" : "Editor"}</option>
              <option value="admin">Demo: Admin</option>
            </select>

            {meQuery.data?.user && (
              <span className="tabular-nums hidden rounded-lg bg-blue-50 px-2.5 py-1.5 text-xs font-bold text-[#1D4ED8] sm:inline-block dark:bg-blue-950/60 dark:text-blue-300">
                Elo {meQuery.data.user.currentElo}
              </span>
            )}

            <button
              onClick={() => setLocale((l) => (l === "tr" ? "en" : "tr"))}
              className="inline-flex items-center gap-1 rounded-lg border border-[#E4E8EE] px-2.5 py-1.5 text-xs font-semibold dark:border-[#27323F]"
              title="Switch Language"
            >
              <Globe className="h-3.5 w-3.5" />
              {locale.toUpperCase()}
            </button>

            <button
              onClick={() => setDark((d) => !d)}
              className="rounded-lg border border-[#E4E8EE] p-1.5 dark:border-[#27323F]"
              title="Toggle Theme"
            >
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1200px] px-4 py-8">
        <Suspense
          fallback={<div className="py-12 text-center text-sm text-[#5B6472]">Loading view...</div>}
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
    </div>
  );
}
