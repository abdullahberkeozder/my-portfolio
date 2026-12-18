import React from "react";
import { CheckCircle2, Flame, Grid3x3, Sparkles, Target } from "lucide-react";
import type { CognitiveCategory, DailyQuest, Locale } from "@zekalab/shared";

interface DailyQuestsBarProps {
  quests: DailyQuest[];
  streakDays: number;
  locale: Locale;
  onSelectCategory?: (category: CognitiveCategory) => void;
}

export const DailyQuestsBar: React.FC<DailyQuestsBarProps> = ({
  quests,
  streakDays,
  locale,
  onSelectCategory,
}) => {
  if (quests.length === 0) return null;

  const completedCount = quests.filter((q) => q.completed).length;

  return (
    <section
      aria-label={locale === "tr" ? "Günlük Görevler" : "Daily Quests"}
      className="surface-card mb-4 px-4 py-3 shadow-xs sm:px-5"
    >
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        {/* Left: Active Streak + Completion Counter */}
        <div className="flex shrink-0 items-center gap-3">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/12 px-3 py-1 text-xs font-extrabold text-amber-800 dark:text-amber-300">
            <Flame className="h-3.5 w-3.5 fill-current" />
            <span className="tabular-nums">{streakDays}</span>
            <span>{locale === "tr" ? "gün seri" : "day streak"}</span>
          </div>
          <div className="text-xs font-semibold text-[var(--text-secondary)]">
            <span className="text-[var(--text-primary)]">
              {locale === "tr" ? "Günlük Görevler" : "Daily Quests"}
            </span>
            <span className="tabular-nums ml-1.5 rounded-md bg-[var(--bg-surface-elevated)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--text-muted)]">
              {completedCount}/{quests.length}
            </span>
          </div>
        </div>

        {/* Right: 3 Compact Quest Pills with Progress Bars */}
        <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-3 lg:max-w-[700px]">
          {quests.map((quest) => {
            const pct = Math.min(100, Math.round((quest.current / Math.max(1, quest.target)) * 100));
            const isSpatial = quest.id === "daily_spatial";
            const clickable = isSpatial && !quest.completed && Boolean(onSelectCategory);

            const Icon = quest.completed
              ? CheckCircle2
              : quest.id === "daily_spatial"
                ? Grid3x3
                : quest.id === "daily_combo"
                  ? Sparkles
                  : Target;

            const inner = (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-1.5 text-[11px] font-semibold text-[var(--text-primary)]">
                    <Icon
                      className={`h-3.5 w-3.5 shrink-0 ${
                        quest.completed
                          ? "text-[#29CC57]"
                          : "text-[#1D4ED8] dark:text-[#6B77E8]"
                      }`}
                    />
                    <span className="truncate">{quest.title[locale]}</span>
                  </span>
                  <span
                    className={`tabular-nums shrink-0 rounded px-1.5 py-0.5 font-mono text-[9px] font-bold ${
                      quest.completed
                        ? "bg-[#29CC57]/15 text-[#158034] dark:text-[#4AE073]"
                        : "bg-[var(--bg-surface)] text-[var(--text-muted)]"
                    }`}
                  >
                    +{quest.xpReward} XP
                  </span>
                </div>
                <div className="mt-1.5 flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-black/[0.08] dark:bg-white/[0.10]">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        quest.completed ? "bg-[#29CC57]" : "bg-[#1D4ED8] dark:bg-[#5E6AD2]"
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="tabular-nums font-mono text-[10px] font-bold text-[var(--text-muted)]">
                    {quest.current}/{quest.target}
                  </span>
                </div>
              </>
            );

            const baseClass = `flex flex-col rounded-xl border px-3 py-2 text-left transition ${
              quest.completed
                ? "border-[#29CC57]/35 bg-[#29CC57]/[0.06]"
                : "border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)]"
            } ${clickable ? "cursor-pointer hover:border-[#1D4ED8]/50 hover:bg-blue-50/40 dark:hover:bg-[#5E6AD2]/10" : ""}`;

            if (clickable) {
              return (
                <button
                  key={quest.id}
                  type="button"
                  onClick={() => onSelectCategory?.("spatial")}
                  className={baseClass}
                >
                  {inner}
                </button>
              );
            }

            return (
              <div key={quest.id} className={baseClass}>
                {inner}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
