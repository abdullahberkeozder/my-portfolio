import React from "react";
import { Check, Flame } from "lucide-react";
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

  return (
    <section
      aria-label={locale === "tr" ? "Günlük Görevler" : "Daily Quests"}
      className="mb-8 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-[var(--border-hairline)] pb-4 text-xs"
    >
      <div className="flex items-center gap-2 font-semibold text-[var(--text-primary)]">
        <Flame className="h-3.5 w-3.5 text-amber-500" />
        <span className="tabular-nums">
          {streakDays} {locale === "tr" ? "gün seri" : "day streak"}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[var(--text-secondary)]">
        {quests.map((quest) => {
          const isSpatial = quest.id === "daily_spatial";
          const clickable = isSpatial && !quest.completed && Boolean(onSelectCategory);
          const content = (
            <span className="inline-flex items-center gap-1.5">
              {quest.completed ? (
                <Check className="h-3.5 w-3.5 text-[#16A34A] dark:text-[#22C55E]" />
              ) : (
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--border-strong)]" />
              )}
              <span className={quest.completed ? "text-[var(--text-muted)] line-through decoration-1" : "font-medium text-[var(--text-primary)]"}>
                {quest.title[locale]}
              </span>
              {!quest.completed && (
                <span className="tabular-nums font-mono text-[11px] text-[var(--text-muted)]">
                  {quest.current}/{quest.target}
                </span>
              )}
            </span>
          );

          if (clickable) {
            return (
              <button
                key={quest.id}
                type="button"
                onClick={() => onSelectCategory?.("spatial")}
                className="transition hover:text-[var(--text-primary)]"
              >
                {content}
              </button>
            );
          }
          return <div key={quest.id}>{content}</div>;
        })}
      </div>
    </section>
  );
};
