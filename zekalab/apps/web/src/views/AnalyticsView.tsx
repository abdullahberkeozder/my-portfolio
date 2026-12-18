import React, { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Activity, TrendingUp } from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { CategoryAnalytics, CognitiveCategory, Locale, UserRole } from "@zekalab/shared";
import { api } from "../lib/api";
import { getCategoryColor } from "../lib/design";
import { CATEGORY_META, UI_TEXT } from "../lib/i18n";
import { ProgressRing } from "../components/UiPrimitives";
import { SkeletonBlock } from "../components/Skeleton";
import { ActivityHeatmap } from "../components/ActivityHeatmap";

const PILLAR_ORDER: CognitiveCategory[] = ["logic", "numeric", "verbal", "spatial"];

interface RadarDatum {
  subject: string;
  elo: number;
  percentile: number;
  category: CognitiveCategory;
}

interface TimelineDatum {
  label: string;
  fullDate: string;
  elo: number;
  delta: number;
  category: string;
}

const RadarTooltipContent: React.FC<{
  active?: boolean;
  payload?: Array<{ payload: RadarDatum }>;
  locale: Locale;
}> = ({ active, payload, locale }) => {
  if (!active || !payload?.length) return null;
  const item = payload[0].payload;
  const color = getCategoryColor(item.category);
  return (
    <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-3.5 py-2.5 text-xs shadow-lg">
      <div className="flex items-center gap-2 font-semibold text-[var(--text-primary)]">
        <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: color }} />
        <span>{item.subject}</span>
      </div>
      <div className="mt-1.5 space-y-0.5 text-[var(--text-secondary)]">
        <div className="flex items-center justify-between gap-4">
          <span>Elo</span>
          <span className="tabular-nums font-bold text-[var(--text-primary)]">{item.elo}</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span>PERCENT_RANK</span>
          <span className="tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
            {item.percentile}th ({locale === "tr" ? `İlk %${Math.max(1, Math.round(100 - item.percentile))}` : `Top ${Math.max(1, Math.round(100 - item.percentile))}%`})
          </span>
        </div>
      </div>
    </div>
  );
};

const TimelineTooltipContent: React.FC<{
  active?: boolean;
  payload?: Array<{ payload: TimelineDatum }>;
  locale: Locale;
}> = ({ active, payload, locale }) => {
  if (!active || !payload?.length) return null;
  const item = payload[0].payload;
  const catMeta = CATEGORY_META[item.category as CognitiveCategory];
  const deltaPositive = item.delta >= 0;

  return (
    <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-3.5 py-2.5 text-xs shadow-lg">
      <div className="font-mono text-[10px] font-semibold text-[var(--text-muted)]">
        {item.fullDate}
      </div>
      <div className="mt-1 flex items-center justify-between gap-4">
        <span className="font-semibold text-[var(--text-primary)]">
          {catMeta ? catMeta[locale] : item.category}
        </span>
        <span className="tabular-nums text-sm font-extrabold text-[var(--text-primary)]">
          {item.elo}
        </span>
      </div>
      <div className="mt-0.5 flex items-center justify-between gap-4">
        <span className="text-[var(--text-muted)]">{locale === "tr" ? "Değişim" : "Delta"}</span>
        <span
          className={`tabular-nums font-bold ${
            deltaPositive
              ? "text-emerald-600 dark:text-emerald-400"
              : "text-rose-600 dark:text-rose-400"
          }`}
        >
          {deltaPositive ? `+${item.delta}` : item.delta}
        </span>
      </div>
    </div>
  );
};

export const AnalyticsView: React.FC<{ role: UserRole; locale: Locale }> = ({ role, locale }) => {
  const t = UI_TEXT[locale];
  const { data, isLoading, error } = useQuery({
    queryKey: ["analytics", role],
    queryFn: () => api.getMyAnalytics(role),
  });

  const analyticsSummary = useMemo(() => {
    if (!data || data.categories.length === 0) return null;

    const categoryMap = new Map<CognitiveCategory, CategoryAnalytics>();
    for (const c of data.categories) {
      categoryMap.set(c.category, c);
    }

    const totalAttempts = data.categories.reduce((acc, c) => acc + c.attempts, 0);
    const weightedAccuracy =
      totalAttempts > 0
        ? data.categories.reduce((acc, c) => acc + c.accuracyPct * c.attempts, 0) / totalAttempts
        : data.categories.reduce((acc, c) => acc + c.accuracyPct, 0) / data.categories.length;
    const avgResponseMs =
      totalAttempts > 0
        ? data.categories.reduce((acc, c) => acc + c.avgResponseMs * c.attempts, 0) / totalAttempts
        : 0;

    const sorted = [...data.categories].sort((a, b) => b.elo - a.elo);
    const strongest = sorted[0];
    const focus = sorted.length > 1 ? sorted[sorted.length - 1] : null;

    const overallElo = data.user.currentElo;
    const normalizedPct = Math.max(0, Math.min(100, (overallElo / 2000) * 100));

    const radarData: RadarDatum[] = data.categories.map((c) => ({
      subject: CATEGORY_META[c.category][locale],
      elo: c.elo,
      percentile: c.percentile,
      category: c.category,
    }));

    const minElo = Math.min(...data.categories.map((c) => c.elo));
    const maxElo = Math.max(...data.categories.map((c) => c.elo));
    const radarDomain: [number, number] = [
      Math.min(1000, Math.floor((minElo - 100) / 100) * 100),
      Math.max(1700, Math.ceil((maxElo + 100) / 100) * 100),
    ];

    const timelineSorted = [...data.eloTimeline].sort(
      (a, b) => new Date(a.recorded_at).getTime() - new Date(b.recorded_at).getTime()
    );

    const timelineData: TimelineDatum[] = timelineSorted.map((point, index) => {
      const dt = new Date(point.recorded_at);
      const validDate = !Number.isNaN(dt.getTime());
      const dateStr = validDate
        ? dt.toLocaleDateString(locale === "tr" ? "tr-TR" : "en-US", {
            month: "short",
            day: "numeric",
          })
        : `#${index + 1}`;
      const fullDate = validDate
        ? dt.toLocaleString(locale === "tr" ? "tr-TR" : "en-US", {
            month: "short",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          })
        : `#${index + 1}`;

      return {
        label: dateStr,
        fullDate,
        elo: point.elo_after,
        delta: point.delta,
        category: point.category,
      };
    });

    const netTimelineDelta =
      timelineData.length >= 2
        ? timelineData[timelineData.length - 1].elo - timelineData[0].elo
        : 0;

    return {
      categoryMap,
      totalAttempts,
      weightedAccuracy: Math.round(weightedAccuracy),
      avgResponseSec: avgResponseMs > 0 ? (avgResponseMs / 1000).toFixed(1) : null,
      strongest,
      focus,
      overallElo,
      normalizedPct,
      radarData,
      radarDomain,
      timelineData,
      netTimelineDelta,
    };
  }, [data, locale]);

  if (isLoading) {
    return (
      <div className="mx-auto max-w-[1140px] space-y-6">
        <SkeletonBlock className="h-40 w-full rounded-2xl" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <SkeletonBlock key={i} className="h-44 rounded-2xl" />
          ))}
        </div>
        <div className="grid gap-6 lg:grid-cols-12">
          <SkeletonBlock className="h-[360px] rounded-2xl lg:col-span-6" />
          <SkeletonBlock className="h-[360px] rounded-2xl lg:col-span-6" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="surface-card mx-auto max-w-[640px] p-8 text-center text-sm font-medium text-rose-600 dark:text-rose-400">
        {locale === "tr" ? "Analitik verileri yüklenemedi." : "Failed to load analytics."}
      </div>
    );
  }

  if (data.categories.length === 0 || !analyticsSummary) {
    return (
      <div className="surface-card mx-auto max-w-[640px] p-10 text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] text-[#1D4ED8] dark:text-[#29CC57]">
          <Activity className="h-6 w-6" />
        </div>
        <h3 className="text-xl font-extrabold text-[var(--text-primary)]">{t.radarTitle}</h3>
        <p className="mt-2 text-sm text-[var(--text-secondary)]">
          {locale === "tr"
            ? "Bilişsel radarınızı ve SQL yüzdelik dilimlerinizi görmek için Arena'da ilk oturumunuzu tamamlayın."
            : "Complete your first Arena session to unlock your 4-axis Cognitive Radar and SQL percentiles."}
        </p>
      </div>
    );
  }

  const {
    categoryMap,
    totalAttempts,
    weightedAccuracy,
    avgResponseSec,
    strongest,
    focus,
    overallElo,
    normalizedPct,
    radarData,
    radarDomain,
    timelineData,
    netTimelineDelta,
  } = analyticsSummary;

  return (
    <div className="mx-auto max-w-[1000px] space-y-8">
      {/* Calm Open Executive Header (sits directly on canvas, zero nested boxes) */}
      <header className="flex flex-col gap-6 border-b border-[var(--border-hairline)] pb-7 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-center gap-5">
          <ProgressRing
            percent={normalizedPct}
            color="#16A34A"
            size={76}
            strokeWidth={7}
          >
            <span className="tabular-nums text-xs font-bold text-[var(--text-primary)]">
              {Math.round(normalizedPct)}%
            </span>
          </ProgressRing>

          <div>
            <div className="text-xs font-medium text-[var(--text-muted)]">
              {locale === "tr" ? "Zeka İndeksi" : "Zeka Index"}
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="tabular-nums text-4xl font-bold leading-none tracking-tight text-[var(--text-primary)]">
                {overallElo}
              </span>
              <span className="font-mono text-xs text-[var(--text-muted)]">Elo</span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-secondary)]">
              <span className="tabular-nums">{totalAttempts} {locale === "tr" ? "deneme" : "attempts"}</span>
              <span className="opacity-30">·</span>
              <span className="tabular-nums">{weightedAccuracy}% {locale === "tr" ? "doğruluk" : "accuracy"}</span>
              {avgResponseSec && (
                <>
                  <span className="opacity-30">·</span>
                  <span className="tabular-nums">{avgResponseSec}s {locale === "tr" ? "ort. hız" : "avg speed"}</span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Quiet inline insight summary */}
        <div className="flex flex-wrap gap-6 text-xs sm:text-right">
          <div>
            <div className="text-[var(--text-muted)]">{locale === "tr" ? "En Güçlü" : "Strongest"}</div>
            <div className="mt-0.5 font-semibold text-[var(--text-primary)]">
              {CATEGORY_META[strongest.category][locale]}{" "}
              <span className="tabular-nums font-normal text-[var(--text-muted)]">{strongest.elo}</span>
            </div>
          </div>
          {focus && (
            <div>
              <div className="text-[var(--text-muted)]">{locale === "tr" ? "Odak" : "Focus"}</div>
              <div className="mt-0.5 font-semibold text-[var(--text-primary)]">
                {CATEGORY_META[focus.category][locale]}{" "}
                <span className="tabular-nums font-normal text-[var(--text-muted)]">{focus.elo}</span>
              </div>
            </div>
          )}
        </div>
      </header>

      {/* 28-Day Cognitive Activity Heatmap */}
      <ActivityHeatmap
        days={data.activityHeatmap ?? []}
        streakDays={data.activeStreakDays ?? 0}
        locale={locale}
      />

      {/* Unified 4-Column Cognitive Pillar Strip (divide-x, zero card soup) */}
      <div className="surface-card grid grid-cols-2 divide-x divide-y divide-[var(--border-hairline)] overflow-hidden lg:grid-cols-4 lg:divide-y-0">
        {PILLAR_ORDER.map((categoryKey) => {
          const c = categoryMap.get(categoryKey);
          const meta = CATEGORY_META[categoryKey];
          if (!c) {
            return (
              <div key={categoryKey} className="p-5">
                <div className="text-xs font-medium text-[var(--text-muted)]">{meta[locale]}</div>
                <div className="tabular-nums mt-2 text-2xl font-bold text-[var(--text-muted)]">--</div>
              </div>
            );
          }

          const topPct = Math.max(1, Math.round(100 - c.percentile));
          const speedSec = c.avgResponseMs > 0 ? (c.avgResponseMs / 1000).toFixed(1) : null;

          return (
            <div key={categoryKey} className="p-5">
              <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                <span className="font-medium text-[var(--text-secondary)]">{meta[locale]}</span>
                <span className="tabular-nums">#{c.categoryRank}</span>
              </div>
              <div className="tabular-nums mt-2 text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                {c.elo}
              </div>
              <div className="mt-1.5 text-[11px] text-[var(--text-muted)]">
                {locale === "tr" ? `İlk %${topPct}` : `Top ${topPct}%`} · {Math.round(c.accuracyPct)}% {locale === "tr" ? "isabet" : "acc"}
                {speedSec ? ` · ${speedSec}s` : ""}
              </div>
            </div>
          );
        })}
      </div>

      {/* Dual Chart Row: Radar + Elo Progression AreaChart */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: 4-Axis Cognitive Radar */}
        <div className="surface-card p-6 lg:col-span-6">
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              {t.radarTitle}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">{t.radarSub}</p>
          </div>

          <div className="mt-4 h-[290px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart cx="50%" cy="50%" outerRadius="74%" data={radarData}>
                <PolarGrid stroke="rgba(148, 163, 184, 0.3)" />
                <PolarAngleAxis
                  dataKey="subject"
                  tick={{ fill: "var(--text-secondary)", fontSize: 12, fontWeight: 500 }}
                />
                <PolarRadiusAxis
                  angle={30}
                  domain={radarDomain}
                  tick={false}
                  axisLine={false}
                />
                <Radar
                  name="Elo"
                  dataKey="elo"
                  stroke="#1D4ED8"
                  strokeWidth={2}
                  fill="#1D4ED8"
                  fillOpacity={0.18}
                  dot={{ r: 3.5, fill: "#1D4ED8", strokeWidth: 0 }}
                />
                <Tooltip content={<RadarTooltipContent locale={locale} />} />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Right: Elo Progression AreaChart */}
        <div className="surface-card p-6 lg:col-span-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                {locale === "tr" ? "Elo Gelişim Eğrisi" : "Elo Progression"}
              </h2>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                {locale === "tr"
                  ? "Oturum bazlı Elo değişim zaman çizelgesi"
                  : "Session-by-session rating trajectory"}
              </p>
            </div>
            {timelineData.length >= 2 && (
              <span
                className={`tabular-nums shrink-0 text-xs font-semibold ${
                  netTimelineDelta >= 0
                    ? "text-[#16A34A] dark:text-[#22C55E]"
                    : "text-rose-600 dark:text-rose-400"
                }`}
              >
                {netTimelineDelta >= 0 ? `+${netTimelineDelta}` : netTimelineDelta} Elo
              </span>
            )}
          </div>

          <div className="mt-4 h-[290px] w-full">
            {timelineData.length >= 2 ? (() => {
              const trendColor = netTimelineDelta >= 0 ? "#29CC57" : "#E11D48";
              return (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={timelineData} margin={{ top: 12, right: 12, left: -12, bottom: 0 }}>
                    <defs>
                      <linearGradient id="zekalabEloGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={trendColor} stopOpacity={0.32} />
                        <stop offset="95%" stopColor={trendColor} stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.25)" />
                    <XAxis
                      dataKey="label"
                      minTickGap={28}
                      interval="preserveStartEnd"
                      tick={{ fill: "var(--text-muted)", fontSize: 11 }}
                      axisLine={{ stroke: "rgba(148, 163, 184, 0.3)" }}
                      tickLine={false}
                    />
                    <YAxis
                      domain={["dataMin - 25", "dataMax + 25"]}
                      tick={{ fill: "var(--text-muted)", fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip content={<TimelineTooltipContent locale={locale} />} />
                    <Area
                      type="monotone"
                      dataKey="elo"
                      stroke={trendColor}
                      strokeWidth={2.5}
                      fill="url(#zekalabEloGrad)"
                      dot={{ r: 3.5, fill: trendColor, strokeWidth: 0 }}
                      activeDot={{ r: 5.5, fill: trendColor, stroke: "#FFFFFF", strokeWidth: 2 }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              );
            })() : (
              <div className="surface-elevated flex h-full flex-col items-center justify-center p-6 text-center">
                <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-muted)]">
                  <TrendingUp className="h-5 w-5" />
                </div>
                <p className="text-sm font-semibold text-[var(--text-primary)]">
                  {locale === "tr" ? "Eğri için daha fazla oturum gerekli" : "More sessions needed for trend"}
                </p>
                <p className="mt-1 max-w-[260px] text-xs text-[var(--text-muted)]">
                  {locale === "tr"
                    ? "Elo gelişim grafiğini görmek için Arena'da en az 2 oturum tamamlayın."
                    : "Complete at least 2 Arena sessions to plot your Elo progression curve."}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      <p className="text-xs text-[var(--text-muted)]">{t.disclaimer}</p>
    </div>
  );
};
