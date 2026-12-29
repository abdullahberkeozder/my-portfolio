import React, { Suspense, lazy, useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ThemeProvider } from "@mui/material/styles";
import { createZekaTheme } from "./theme/zekaTheme";
import {
  Brain,
  BarChart3,
  Trophy,
  Bot,
  Moon,
  Sun,
  Globe,
  Volume2,
  VolumeX,
  Search,
} from "lucide-react";
import type { CognitiveCategory, Locale, UserRole } from "@zekalab/shared";
import { api } from "./lib/api";
import { UI_TEXT } from "./lib/i18n";
import { isSoundEnabled, setSoundEnabled } from "./lib/sound";
import { PlayerAvatar } from "./components/UiPrimitives";
import { CommandPalette } from "./components/CommandPalette";
import { SkeletonBlock } from "./components/Skeleton";
import { useToast } from "./components/ToastProvider";

const IS_MAC =
  typeof navigator !== "undefined" &&
  /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);
const CMD_KEYCAP = IS_MAC ? "⌘K" : "Ctrl+K";

function cleanDisplayName(raw: string): string {
  return raw.replace(/\s*\([^)]*demo[^)]*\)\s*/gi, "").replace(/\s*\(Admin\)\s*/gi, "").trim();
}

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
  const { toast } = useToast();
  const [tab, setTab] = useState<TabId>("arena");
  const [role, setRole] = useState<UserRole>("player");
  const [locale, setLocale] = useState<Locale>("tr");
  const [dark, setDark] = useState(false);
  const [soundEnabled, setSoundState] = useState<boolean>(() => isSoundEnabled());
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [quickLaunch, setQuickLaunch] = useState<{ category: CognitiveCategory | "all"; nonce: number } | null>(null);

  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundState(next);
    setSoundEnabled(next);
    toast({
      tone: next ? "success" : "info",
      message:
        locale === "tr"
          ? next
            ? "Ses efektleri açıldı"
            : "Ses efektleri kapatıldı"
          : next
            ? "Sound effects enabled"
            : "Sound effects muted",
    });
  };

  const t = UI_TEXT[locale];
  const zekaTheme = useMemo(() => createZekaTheme(dark ? "dark" : "light"), [dark]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const meQuery = useQuery({
    queryKey: ["me", role],
    queryFn: () => api.getMe(role),
  });

  // Global quick view shortcuts (Alt+1..4) + Ctrl+K / Cmd+K Command Palette (isolated behind open modals)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const hasModalOpen = Boolean(document.querySelector('[aria-modal="true"]'));

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        // Do not open CommandPalette on top of another modal (e.g. Studio HITL Editor)
        if (!paletteOpen && hasModalOpen) return;
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
        return;
      }

      if (paletteOpen || hasModalOpen) return;
      if (!e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === "1") {
        e.preventDefault();
        setTab("arena");
      } else if (e.key === "2") {
        e.preventDefault();
        setTab("analytics");
      } else if (e.key === "3") {
        e.preventDefault();
        setTab("leaderboard");
      } else if (e.key === "4") {
        e.preventDefault();
        setTab("studio");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [paletteOpen]);

  const navItems: Array<{ id: TabId; label: string; icon: React.ReactNode }> = [
    { id: "arena", label: t.navArena, icon: <Brain className="h-4 w-4" /> },
    { id: "analytics", label: t.navAnalytics, icon: <BarChart3 className="h-4 w-4" /> },
    { id: "leaderboard", label: t.navLeaderboard, icon: <Trophy className="h-4 w-4" /> },
    { id: "studio", label: t.navStudio, icon: <Bot className="h-4 w-4" /> },
  ];

  const user = meQuery.data?.user;

  return (
    <ThemeProvider theme={zekaTheme}>
      <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] lg:flex">
      {/* Calm Desktop Sidebar Rail (Linear / shadcn restraint) */}
      <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-[232px] lg:shrink-0 lg:flex-col lg:justify-between border-r border-[var(--border-hairline)] bg-[var(--bg-sidebar)] px-3.5 py-5">
        <div className="space-y-5">
          {/* Minimal Wordmark */}
          <div className="flex items-center gap-2.5 px-2">
            <Brain className="h-5 w-5 text-[#16A34A] dark:text-[#22C55E]" />
            <span className="font-display text-base font-bold tracking-tight text-[var(--text-primary)]">
              ZekaLab
            </span>
          </div>

          {/* Quiet Command Palette Trigger */}
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            aria-label="Open Command Palette"
            className="flex w-full items-center justify-between rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-muted)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            <span className="inline-flex items-center gap-2">
              <Search className="h-3.5 w-3.5" />
              <span>{locale === "tr" ? "Komutlar" : "Search"}</span>
            </span>
            <kbd className="font-mono text-[10px] opacity-80">{CMD_KEYCAP}</kbd>
          </button>

          {/* Primary Navigation */}
          <nav className="space-y-0.5">
            {navItems.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id)}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition ${
                    active
                      ? "bg-[var(--bg-surface)] font-semibold text-[var(--text-primary)] shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-[var(--border-hairline)]"
                      : "text-[var(--text-secondary)] hover:bg-black/[0.03] hover:text-[var(--text-primary)] dark:hover:bg-white/[0.04]"
                  }`}
                >
                  <span className={active ? "text-[var(--text-primary)]" : "text-[var(--text-muted)]"}>
                    {item.icon}
                  </span>
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Profile, Demo Role & Quiet Utility Row */}
        <div className="space-y-3 border-t border-[var(--border-hairline)] pt-4">
          {user && (() => {
            const cleanName = cleanDisplayName(user.displayName);
            return (
              <div className="flex items-center gap-2.5 px-1">
                <PlayerAvatar name={cleanName} size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-semibold text-[var(--text-primary)]">
                    {cleanName}
                  </div>
                  <div className="tabular-nums text-[11px] text-[var(--text-muted)]">
                    {user.currentElo} Elo
                  </div>
                </div>
              </div>
            );
          })()}

          <div>
            <select
              id="sidebar-demo-role"
              aria-label="Demo Role"
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] outline-none transition hover:border-[var(--border-strong)] focus:ring-2 focus:ring-[var(--accent-blue)]/25"
            >
              <option value="player">{locale === "tr" ? "Rol: Oyuncu" : "Role: Player"}</option>
              <option value="editor">{locale === "tr" ? "Rol: Editör" : "Role: Editor"}</option>
              <option value="admin">{locale === "tr" ? "Rol: Admin" : "Role: Admin"}</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setLocale((l) => (l === "tr" ? "en" : "tr"))}
              className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--text-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
              title="Switch Language"
            >
              <Globe className="h-3.5 w-3.5" />
              {locale.toUpperCase()}
            </button>
            <button
              onClick={toggleSound}
              aria-pressed={soundEnabled}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
              title={soundEnabled ? "Mute Sound" : "Enable Sound"}
              aria-label="Toggle Sound"
            >
              {soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5 opacity-60" />}
            </button>
            <button
              onClick={() => setDark((d) => !d)}
              aria-pressed={dark}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
              title="Toggle Theme"
              aria-label="Toggle Theme"
            >
              {dark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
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
              onClick={toggleSound}
              aria-pressed={soundEnabled}
              className="rounded-lg border border-[var(--border-hairline)] p-1.5"
              aria-label="Toggle Sound"
            >
              {soundEnabled ? <Volume2 className="h-3.5 w-3.5 text-[#29CC57]" /> : <VolumeX className="h-3.5 w-3.5 text-[var(--text-muted)]" />}
            </button>
            <button
              onClick={() => setDark((d) => !d)}
              aria-pressed={dark}
              className="rounded-lg border border-[var(--border-hairline)] p-1.5"
              aria-label="Toggle Theme"
            >
              {dark ? <Sun className="h-3.5 w-3.5 text-amber-400" /> : <Moon className="h-3.5 w-3.5" />}
            </button>
          </div>
        </header>

        {/* Dynamic View Stage (generous whitespace, zero redundant top strip) */}
        <main className="mx-auto w-full max-w-[1040px] flex-1 px-5 py-8 pb-24 sm:px-8 lg:px-10 lg:py-10 lg:pb-12">
          <Suspense
            fallback={
              <div className="space-y-5">
                <SkeletonBlock className="h-44 w-full" />
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <SkeletonBlock className="h-28" />
                  <SkeletonBlock className="h-28" />
                  <SkeletonBlock className="h-28" />
                  <SkeletonBlock className="h-28" />
                </div>
              </div>
            }
          >
            {tab === "arena" && (
              <ArenaView
                role={role}
                locale={locale}
                quickLaunch={quickLaunch}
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

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        locale={locale}
        dark={dark}
        soundEnabled={soundEnabled}
        role={role}
        onNavigate={(nextTab) => setTab(nextTab)}
        onLaunchQuiz={(cat) => {
          setTab("arena");
          setQuickLaunch({ category: cat, nonce: Date.now() });
        }}
        onChangeRole={(nextRole) => setRole(nextRole)}
        onToggleTheme={() => setDark((d) => !d)}
        onToggleLocale={() => setLocale((l) => (l === "tr" ? "en" : "tr"))}
        onToggleSound={toggleSound}
      />
      </div>
    </ThemeProvider>
  );
}
