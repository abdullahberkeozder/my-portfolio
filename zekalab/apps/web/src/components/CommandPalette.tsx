import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  BarChart3,
  Bot,
  Brain,
  CornerDownLeft,
  Globe,
  Moon,
  Play,
  Search,
  Shield,
  Sun,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type { CognitiveCategory, Locale, UserRole } from "@zekalab/shared";
import { playClick } from "../lib/sound";

export interface CommandItem {
  id: string;
  group: "navigation" | "launch" | "role" | "preferences";
  labelTr: string;
  labelEn: string;
  keywords: string;
  shortcut?: string;
  icon: React.ReactNode;
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  locale: Locale;
  dark: boolean;
  soundEnabled: boolean;
  role: UserRole;
  onNavigate: (tab: "arena" | "analytics" | "leaderboard" | "studio") => void;
  onLaunchQuiz: (category: CognitiveCategory | "all") => void;
  onChangeRole: (role: UserRole) => void;
  onToggleTheme: () => void;
  onToggleLocale: () => void;
  onToggleSound: () => void;
}

const GROUP_LABELS: Record<CommandItem["group"], { tr: string; en: string }> = {
  navigation: { tr: "Gezinme", en: "Navigation" },
  launch: { tr: "Hızlı Oturum Başlat", en: "Quick Launch Quiz" },
  role: { tr: "Demo Rolü", en: "Demo Role" },
  preferences: { tr: "Tercihler", en: "Preferences" },
};

const IS_MAC =
  typeof navigator !== "undefined" &&
  /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);

const ALT_PREFIX = IS_MAC ? "⌥" : "Alt+";

function fuzzyMatch(query: string, text: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const hay = text.toLowerCase();
  return q.split(/\s+/).every((token) => hay.includes(token));
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  locale,
  dark,
  soundEnabled,
  role,
  onNavigate,
  onLaunchQuiz,
  onChangeRole,
  onToggleTheme,
  onToggleLocale,
  onToggleSound,
}) => {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const itemRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const prevFocusedRef = useRef<HTMLElement | null>(null);

  const items: CommandItem[] = useMemo(
    () => [
      {
        id: "nav-arena",
        group: "navigation",
        labelTr: "Arena'ya Git",
        labelEn: "Go to Arena",
        keywords: "arena quiz home oyun",
        shortcut: `${ALT_PREFIX}1`,
        icon: <Brain className="h-4 w-4 text-[#29CC57]" />,
        onSelect: () => onNavigate("arena"),
      },
      {
        id: "nav-analytics",
        group: "navigation",
        labelTr: "Analitik & Bilişsel Radar",
        labelEn: "Go to Analytics & Cognitive Radar",
        keywords: "analitik analytics radar sql elo",
        shortcut: `${ALT_PREFIX}2`,
        icon: <BarChart3 className="h-4 w-4 text-[#1D4ED8]" />,
        onSelect: () => onNavigate("analytics"),
      },
      {
        id: "nav-leaderboard",
        group: "navigation",
        labelTr: "Liderlik Tablosu",
        labelEn: "Go to Leaderboard",
        keywords: "liderlik leaderboard podium ranking",
        shortcut: `${ALT_PREFIX}3`,
        icon: <Trophy className="h-4 w-4 text-amber-500" />,
        onSelect: () => onNavigate("leaderboard"),
      },
      {
        id: "nav-studio",
        group: "navigation",
        labelTr: "AI Stüdyo (LangGraph & HITL)",
        labelEn: "Go to AI Studio (LangGraph & HITL)",
        keywords: "studio stüdyo langgraph ai hitl",
        shortcut: `${ALT_PREFIX}4`,
        icon: <Bot className="h-4 w-4 text-[#5E6AD2]" />,
        onSelect: () => onNavigate("studio"),
      },
      {
        id: "launch-all",
        group: "launch",
        labelTr: "Adaptif Oturum Başlat (5 Soru)",
        labelEn: "Start Adaptive Session (5 Questions)",
        keywords: "start başlat adaptive adaptif glicko",
        icon: <Play className="h-4 w-4 text-[#29CC57]" />,
        onSelect: () => onLaunchQuiz("all"),
      },
      {
        id: "launch-logic",
        group: "launch",
        labelTr: "Mantık Egzersizi Başlat",
        labelEn: "Launch Logic Drill",
        keywords: "mantık logic deduction",
        icon: <Play className="h-4 w-4 text-blue-500" />,
        onSelect: () => onLaunchQuiz("logic"),
      },
      {
        id: "launch-numeric",
        group: "launch",
        labelTr: "Sayısal Örüntü Egzersizi Başlat",
        labelEn: "Launch Numeric Drill",
        keywords: "sayısal numeric sequence math",
        icon: <Play className="h-4 w-4 text-teal-500" />,
        onSelect: () => onLaunchQuiz("numeric"),
      },
      {
        id: "launch-verbal",
        group: "launch",
        labelTr: "Sözel Analoji Egzersizi Başlat",
        labelEn: "Launch Verbal Drill",
        keywords: "sözel verbal analogy",
        icon: <Play className="h-4 w-4 text-amber-500" />,
        onSelect: () => onLaunchQuiz("verbal"),
      },
      {
        id: "launch-spatial",
        group: "launch",
        labelTr: "Uzamsal & Raven Matrisi Egzersizi Başlat",
        labelEn: "Launch Spatial & Raven Drill",
        keywords: "uzamsal spatial raven matrix",
        icon: <Play className="h-4 w-4 text-rose-500" />,
        onSelect: () => onLaunchQuiz("spatial"),
      },
      {
        id: "role-player",
        group: "role",
        labelTr: `Rol: Oyuncu (Player)${role === "player" ? " ✓" : ""}`,
        labelEn: `Switch Role: Player${role === "player" ? " ✓" : ""}`,
        keywords: "role demo player oyuncu",
        icon: <Shield className="h-4 w-4 text-emerald-500" />,
        onSelect: () => onChangeRole("player"),
      },
      {
        id: "role-editor",
        group: "role",
        labelTr: `Rol: Editör (HITL Studio)${role === "editor" ? " ✓" : ""}`,
        labelEn: `Switch Role: Editor (HITL Studio)${role === "editor" ? " ✓" : ""}`,
        keywords: "role demo editor editör hitl",
        icon: <Shield className="h-4 w-4 text-blue-500" />,
        onSelect: () => onChangeRole("editor"),
      },
      {
        id: "role-admin",
        group: "role",
        labelTr: `Rol: Admin${role === "admin" ? " ✓" : ""}`,
        labelEn: `Switch Role: Admin${role === "admin" ? " ✓" : ""}`,
        keywords: "role demo admin full",
        icon: <Shield className="h-4 w-4 text-amber-500" />,
        onSelect: () => onChangeRole("admin"),
      },
      {
        id: "pref-theme",
        group: "preferences",
        labelTr: dark ? "Açık Temaya Geç (Light)" : "Koyu Temaya Geç (Dark)",
        labelEn: dark ? "Switch to Light Mode" : "Switch to Dark Mode",
        keywords: "theme tema dark light mode",
        icon: dark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />,
        onSelect: () => onToggleTheme(),
      },
      {
        id: "pref-locale",
        group: "preferences",
        labelTr: "Dili Değiştir (TR ↔ EN)",
        labelEn: "Switch Language (TR ↔ EN)",
        keywords: "language dil turkish english tr en",
        icon: <Globe className="h-4 w-4" />,
        onSelect: () => onToggleLocale(),
      },
      {
        id: "pref-sound",
        group: "preferences",
        labelTr: soundEnabled ? "Ses Efektlerini Kapat" : "Ses Efektlerini Aç",
        labelEn: soundEnabled ? "Mute Sound Effects" : "Enable Sound Effects",
        keywords: "sound audio ses mute unmute",
        icon: soundEnabled ? (
          <Volume2 className="h-4 w-4 text-[#29CC57]" />
        ) : (
          <VolumeX className="h-4 w-4" />
        ),
        onSelect: () => onToggleSound(),
      },
    ],
    [
      dark,
      soundEnabled,
      role,
      onNavigate,
      onLaunchQuiz,
      onChangeRole,
      onToggleTheme,
      onToggleLocale,
      onToggleSound,
    ]
  );

  const filtered = useMemo(
    () =>
      items.filter((item) =>
        fuzzyMatch(query, `${item.labelTr} ${item.labelEn} ${item.keywords}`)
      ),
    [items, query]
  );

  // Capture & restore focus on open/close
  useEffect(() => {
    if (open) {
      prevFocusedRef.current = document.activeElement as HTMLElement | null;
      setQuery("");
      setActiveIndex(0);
      const timer = window.setTimeout(() => inputRef.current?.focus(), 10);
      return () => window.clearTimeout(timer);
    }
    if (prevFocusedRef.current && document.contains(prevFocusedRef.current)) {
      prevFocusedRef.current.focus();
      prevFocusedRef.current = null;
    }
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  // Keep keyboard-selected item visible inside scrollable listbox
  useEffect(() => {
    if (!open) return;
    const activeItem = filtered[activeIndex];
    if (!activeItem) return;
    const el = itemRefs.current.get(activeItem.id);
    if (el) {
      el.scrollIntoView({ block: "nearest" });
    }
  }, [open, activeIndex, filtered]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIndex((i) => (filtered.length > 0 ? (i + 1) % filtered.length : 0));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIndex((i) =>
          filtered.length > 0 ? (i - 1 + filtered.length) % filtered.length : 0
        );
      } else if (e.key === "Enter" && filtered[activeIndex]) {
        e.preventDefault();
        playClick();
        filtered[activeIndex].onSelect();
        onClose();
      } else if (e.key === "Tab" && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, filtered, activeIndex, onClose]);

  if (!open) return null;

  const groupedOrder: CommandItem["group"][] = ["navigation", "launch", "role", "preferences"];
  const activeItemId = filtered[activeIndex] ? `cmd-item-${filtered[activeIndex].id}` : undefined;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/55 px-4 pt-[12vh] backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={locale === "tr" ? "Komut Paleti" : "Command Palette"}
        onClick={(e) => e.stopPropagation()}
        className="surface-card animate-zeka-pop w-full max-w-xl overflow-hidden shadow-2xl"
      >
        {/* Search Input Header */}
        <div className="flex items-center gap-3 border-b border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-autocomplete="list"
            aria-controls="cmd-palette-list"
            aria-activedescendant={activeItemId}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              locale === "tr"
                ? "Komut ara... (örn. Liderlik, Raven, Koyu Tema, Ses)"
                : "Type a command... (e.g. Leaderboard, Raven, Dark, Sound)"
            }
            className="min-w-0 flex-1 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus-visible:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label={locale === "tr" ? "Kapat" : "Close"}
            className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-black/5 hover:text-[var(--text-primary)] dark:hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Grouped Command List */}
        <div
          id="cmd-palette-list"
          role="listbox"
          aria-label={locale === "tr" ? "Komutlar" : "Commands"}
          className="max-h-[56vh] overflow-y-auto p-2"
        >
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-[var(--text-muted)]">
              {locale === "tr" ? "Eşleşen komut bulunamadı." : "No matching commands."}
            </div>
          ) : (
            groupedOrder.map((group) => {
              const groupItems = filtered.filter((item) => item.group === group);
              if (groupItems.length === 0) return null;
              return (
                <div key={group} role="group" aria-label={GROUP_LABELS[group][locale]} className="mb-2 last:mb-0">
                  <div className="px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    {GROUP_LABELS[group][locale]}
                  </div>
                  <div className="space-y-0.5">
                    {groupItems.map((item) => {
                      const flatIndex = filtered.indexOf(item);
                      const isActive = flatIndex === activeIndex;
                      return (
                        <button
                          key={item.id}
                          id={`cmd-item-${item.id}`}
                          ref={(node) => {
                            if (node) itemRefs.current.set(item.id, node);
                            else itemRefs.current.delete(item.id);
                          }}
                          type="button"
                          role="option"
                          aria-selected={isActive}
                          onMouseEnter={() => setActiveIndex(flatIndex)}
                          onClick={() => {
                            playClick();
                            item.onSelect();
                            onClose();
                          }}
                          className={`relative flex w-full items-center justify-between overflow-hidden rounded-xl py-2 pr-3 pl-3.5 text-left text-xs font-medium transition ${
                            isActive
                              ? "bg-[#1D4ED8]/10 text-[var(--text-primary)] dark:bg-[#5E6AD2]/20"
                              : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-elevated)]"
                          }`}
                        >
                          {isActive && (
                            <span
                              aria-hidden="true"
                              className="absolute inset-y-1.5 left-0 w-[2.5px] rounded-r-full bg-[#1D4ED8] dark:bg-[#6B77E8]"
                            />
                          )}
                          <span className="flex items-center gap-2.5">
                            {item.icon}
                            <span>{locale === "tr" ? item.labelTr : item.labelEn}</span>
                          </span>
                          {item.shortcut ? (
                            <span className="keycap text-[10px]">{item.shortcut}</span>
                          ) : isActive ? (
                            <CornerDownLeft className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer Hint Strip */}
        <div className="flex items-center justify-between border-t border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-4 py-2 font-mono text-[10px] text-[var(--text-muted)]">
          <span>
            ↑↓ {locale === "tr" ? "Seç" : "Navigate"} · ↵ {locale === "tr" ? "Çalıştır" : "Execute"}
          </span>
          <span>Esc {locale === "tr" ? "Kapat" : "Close"}</span>
        </div>
      </div>
    </div>
  );
};
