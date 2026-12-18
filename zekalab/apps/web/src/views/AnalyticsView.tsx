import React from "react";
import { useQuery } from "@tanstack/react-query";
import {
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
} from "recharts";
import type { Locale, UserRole } from "@zekalab/shared";
import { api } from "../lib/api";
import { CATEGORY_META, UI_TEXT } from "../lib/i18n";

export const AnalyticsView: React.FC<{ role: UserRole; locale: Locale }> = ({ role, locale }) => {
  const t = UI_TEXT[locale];
  const { data, isLoading, error } = useQuery({
    queryKey: ["analytics", role],
    queryFn: () => api.getMyAnalytics(role),
  });

  if (isLoading) {
    return <div className="py-12 text-center text-sm text-[#5B6472]">Loading SQL analytics...</div>;
  }
  if (error || !data) {
    return <div className="py-12 text-center text-sm text-rose-600">Failed to load analytics.</div>;
  }

  if (data.categories.length === 0) {
    return (
      <div className="mx-auto max-w-[640px] rounded-2xl border border-[#E4E8EE] bg-white p-8 text-center dark:border-[#27323F] dark:bg-[#182028]">
        <h3 className="text-lg font-bold">{t.radarTitle}</h3>
        <p className="mt-2 text-sm text-[#5B6472] dark:text-[#9CA3AF]">
          {locale === "tr"
            ? "Bilişsel radarınızı ve SQL yüzdelik dilimlerinizi görmek için Arena'da ilk oturumunuzu tamamlayın."
            : "Complete your first Arena session to unlock your 4-axis Cognitive Radar and SQL percentiles."}
        </p>
      </div>
    );
  }

  const radarData = data.categories.map((c) => ({
    subject: CATEGORY_META[c.category][locale],
    elo: c.elo,
    percentile: c.percentile,
  }));

  return (
    <div className="mx-auto max-w-[1100px] space-y-6">
      <div className="grid gap-6 lg:grid-cols-12">
        {/* 4-Axis Cognitive Radar */}
        <div className="rounded-2xl border border-[#E4E8EE] bg-white p-6 shadow-sm lg:col-span-6 dark:border-[#27323F] dark:bg-[#182028]">
          <h2 className="text-xl font-bold">{t.radarTitle}</h2>
          <p className="mt-1 text-xs text-[#5B6472] dark:text-[#9CA3AF]">{t.radarSub}</p>
          <div className="mt-4 h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart cx="50%" cy="50%" outerRadius="75%" data={radarData}>
                <PolarGrid stroke="#CBD5E1" />
                <PolarAngleAxis dataKey="subject" tick={{ fill: "#64748B", fontSize: 12 }} />
                <PolarRadiusAxis domain={[1000, 1700]} tick={{ fontSize: 10 }} />
                <Radar
                  name="Elo"
                  dataKey="elo"
                  stroke="#1D4ED8"
                  fill="#1D4ED8"
                  fillOpacity={0.28}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#182028",
                    border: "1px solid #27323F",
                    borderRadius: "0.75rem",
                    color: "#F3F4F6",
                    fontSize: "12px",
                  }}
                />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* SQL Window Function Category Percentile Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-6">
          {data.categories.map((c) => {
            const meta = CATEGORY_META[c.category];
            return (
              <div
                key={c.category}
                className="flex flex-col justify-between rounded-2xl border border-[#E4E8EE] bg-white p-5 shadow-sm dark:border-[#27323F] dark:bg-[#182028]"
              >
                <div className="flex items-center justify-between">
                  <span className={`rounded-md px-2.5 py-0.5 text-xs font-semibold ${meta.bg}`}>
                    {meta[locale]}
                  </span>
                  <span className="tabular-nums text-xs font-semibold text-[#5B6472] dark:text-[#9CA3AF]">
                    Rank #{c.categoryRank}
                  </span>
                </div>
                <div className="mt-4">
                  <div className="tabular-nums text-3xl font-extrabold">{c.elo}</div>
                  <div className="mt-1 text-xs text-[#5B6472] dark:text-[#9CA3AF]">
                    PERCENT_RANK:{" "}
                    <span className="tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                      Top {Math.max(1, Math.round(100 - c.percentile))}%
                    </span>{" "}
                    ({c.percentile}th)
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <p className="text-xs text-[#5B6472] dark:text-[#9CA3AF]">{t.disclaimer}</p>
    </div>
  );
};
