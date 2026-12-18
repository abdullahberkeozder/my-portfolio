import React, { useMemo, useState } from "react";
import { CalendarDays, Flame } from "lucide-react";
import type { DailyActivityDay, Locale } from "@zekalab/shared";

interface ActivityHeatmapProps {
  days: DailyActivityDay[];
  streakDays: number;
  locale: Locale;
}

const INTENSITY_CLASSES: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: "bg-[#EBEDF0] dark:bg-[#1E2024]",
  1: "bg-[#C6F6D5] dark:bg-[#123524]",
  2: "bg-[#68D391] dark:bg-[#185A37]",
  3: "bg-[#29CC57] dark:bg-[#22A84D]",
  4: "bg-[#158034] dark:bg-[#4AE073]",
};

function formatDayLabel(isoDate: string, locale: Locale): string {
  const dt = new Date(`${isoDate}T12:00:00Z`);
  if (Number.isNaN(dt.getTime())) return isoDate;
  return dt.toLocaleDateString(locale === "tr" ? "tr-TR" : "en-US", {
    day: "numeric",
    month: "short",
  });
}

export const ActivityHeatmap: React.FC<ActivityHeatmapProps> = ({
  days,
  streakDays,
  locale,
}) => {
  const [selectedDay, setSelectedDay] = useState<DailyActivityDay | null>(null);

  const summary = useMemo(() => {
    const totalAnswers = days.reduce((acc, d) => acc + d.answers, 0);
    const activeDays = days.filter((d) => d.answers > 0).length;
    return { totalAnswers, activeDays };
  }, [days]);

  if (days.length === 0) return null;

  const activeDetail = selectedDay ?? days[days.length - 1];

  return (
    <section
      aria-label={locale === "tr" ? "28 Günlük Aktivite Takvimi" : "28-Day Activity Heatmap"}
      className="surface-card p-5 shadow-xs sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-extrabold text-[var(--text-primary)]">
            <CalendarDays className="h-4 w-4 text-[#29CC57]" />
            {locale === "tr" ? "28 Günlük Bilişsel Aktivite Takvimi" : "28-Day Cognitive Activity"}
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            {locale === "tr"
              ? `Son 28 günde ${summary.activeDays} aktif gün · ${summary.totalAnswers} toplam yanıt`
              : `${summary.activeDays} active days · ${summary.totalAnswers} total answers in the last 28 days`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-xs font-bold text-amber-800 dark:text-amber-300">
            <Flame className="h-3.5 w-3.5 fill-current" />
            <span className="tabular-nums">{streakDays}</span>
            <span>{locale === "tr" ? "gün seri" : "day streak"}</span>
          </span>

          {/* 5-Step Legend */}
          <div className="hidden items-center gap-1 text-[10px] font-medium text-[var(--text-muted)] sm:flex">
            <span>{locale === "tr" ? "Az" : "Less"}</span>
            {([0, 1, 2, 3, 4] as const).map((lvl) => (
              <span
                key={lvl}
                aria-hidden="true"
                className={`h-3 w-3 rounded-[4px] border border-black/[0.05] dark:border-white/[0.06] ${INTENSITY_CLASSES[lvl]}`}
              />
            ))}
            <span>{locale === "tr" ? "Çok" : "More"}</span>
          </div>
        </div>
      </div>

      {/* 28-Day Interactive Grid */}
      <div className="mt-4 grid grid-cols-7 gap-1.5 sm:grid-cols-14 lg:grid-cols-28">
        {days.map((day) => {
          const isSelected = activeDetail?.date === day.date;
          const label = formatDayLabel(day.date, locale);
          const ariaText =
            locale === "tr"
              ? `${label}: ${day.answers} soru, %${day.accuracyPct} doğruluk`
              : `${label}: ${day.answers} questions, ${day.accuracyPct}% accuracy`;

          return (
            <button
              key={day.date}
              type="button"
              aria-label={ariaText}
              title={ariaText}
              onMouseEnter={() => setSelectedDay(day)}
              onFocus={() => setSelectedDay(day)}
              onClick={() => setSelectedDay(day)}
              className={`aspect-square w-full rounded-md border transition-transform duration-100 hover:scale-110 ${
                INTENSITY_CLASSES[day.intensity]
              } ${
                isSelected
                  ? "ring-2 ring-[#1D4ED8] ring-offset-1 ring-offset-[var(--bg-surface)] dark:ring-[#6B77E8]"
                  : "border-black/[0.05] dark:border-white/[0.06]"
              }`}
            />
          );
        })}
      </div>

      {/* Interactive Focus / Hover Readout Strip */}
      {activeDetail && (
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-3 text-xs text-[var(--text-secondary)]">
          <span className="font-mono font-semibold text-[var(--text-primary)]">
            {formatDayLabel(activeDetail.date, locale)}
          </span>
          <div className="flex items-center gap-3">
            <span className="tabular-nums font-medium">
              <strong className="text-[var(--text-primary)]">{activeDetail.answers}</strong>{" "}
              {locale === "tr" ? "soru" : "questions"}
            </span>
            <span className="text-[var(--border-strong)]">•</span>
            <span
              className={`tabular-nums font-semibold ${
                activeDetail.answers > 0
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-[var(--text-muted)]"
              }`}
            >
              {activeDetail.answers > 0
                ? `${activeDetail.accuracyPct}% ${locale === "tr" ? "isabet" : "acc"}`
                : locale === "tr"
                  ? "Aktivite yok"
                  : "No activity"}
            </span>
          </div>
        </div>
      )}
    </section>
  );
};
