import React from "react";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Activity } from "lucide-react";
import type { Locale, SessionQuestionReviewItem } from "@zekalab/shared";
import { CATEGORY_META } from "../lib/i18n";

interface SessionReviewChartProps {
  items: SessionQuestionReviewItem[];
  eloBefore: number;
  locale: Locale;
}

interface ChartDatum extends SessionQuestionReviewItem {
  label: string;
}

const ReviewTooltip: React.FC<{
  active?: boolean;
  payload?: Array<{ payload: ChartDatum }>;
  locale: Locale;
}> = ({ active, payload, locale }) => {
  if (!active || !payload?.length) return null;
  const item = payload[0].payload;
  const catMeta = CATEGORY_META[item.category];
  const sec = (item.responseMs / 1000).toFixed(1);
  const deltaPositive = item.eloDelta >= 0;

  return (
    <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-3.5 py-2.5 text-xs shadow-lg">
      <div className="flex items-center justify-between gap-4 font-semibold text-[var(--text-primary)]">
        <span>
          {item.label} · {catMeta[locale]}
        </span>
        <span
          className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold ${
            item.isCorrect
              ? "bg-[#29CC57]/15 text-[#158034] dark:text-[#4AE073]"
              : "bg-rose-500/15 text-rose-700 dark:text-rose-300"
          }`}
        >
          {item.isCorrect ? (locale === "tr" ? "Doğru" : "Correct") : locale === "tr" ? "Yanlış" : "Wrong"}
        </span>
      </div>
      <div className="mt-1.5 space-y-0.5 text-[var(--text-secondary)]">
        <div className="flex items-center justify-between gap-4">
          <span>{locale === "tr" ? "Soru Zorluğu" : "Question Elo"}</span>
          <span className="tabular-nums font-semibold text-[var(--text-primary)]">{item.difficultyRating}</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span>{locale === "tr" ? "Güncel Elo" : "Running Elo"}</span>
          <span className="tabular-nums font-bold text-[var(--text-primary)]">
            {item.runningEloEstimate}{" "}
            <span className={deltaPositive ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}>
              ({deltaPositive ? `+${item.eloDelta}` : item.eloDelta})
            </span>
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span>{locale === "tr" ? "Süre" : "Response"}</span>
          <span className="tabular-nums font-medium">{sec}s</span>
        </div>
      </div>
    </div>
  );
};

export const SessionReviewChart: React.FC<SessionReviewChartProps> = ({
  items,
  eloBefore,
  locale,
}) => {
  if (!items || items.length === 0) return null;

  const data: ChartDatum[] = items.map((item) => ({
    ...item,
    label: `${locale === "tr" ? "S" : "Q"}${item.index}`,
  }));

  const allValues = [
    eloBefore,
    ...items.map((i) => i.difficultyRating),
    ...items.map((i) => i.runningEloEstimate),
  ];
  const minVal = Math.floor((Math.min(...allValues) - 40) / 25) * 25;
  const maxVal = Math.ceil((Math.max(...allValues) + 40) / 25) * 25;

  return (
    <div className="surface-elevated mt-6 p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-[var(--text-primary)]">
            <Activity className="h-4 w-4 text-[#1D4ED8] dark:text-[#6B77E8]" />
            {locale === "tr"
              ? "Oturum İncelemesi — Adaptif Zorluk & Elo Eğrisi"
              : "Session Review — Adaptive Difficulty & Elo Curve"}
          </h3>
          <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
            {locale === "tr"
              ? "Sütunlar: soru zorluğu · Çizgi: Glicko-2 tahmini Elo akışı"
              : "Bars: question difficulty · Line: Glicko-2 running Elo trajectory"}
          </p>
        </div>
        <div className="flex items-center gap-3 text-[10px] font-semibold text-[var(--text-muted)]">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-[#29CC57]" />
            {locale === "tr" ? "Doğru" : "Correct"}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
            {locale === "tr" ? "Yanlış" : "Wrong"}
          </span>
        </div>
      </div>

      <div className="h-[196px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.25)" />
            <XAxis
              dataKey="label"
              tick={{ fill: "var(--text-muted)", fontSize: 11, fontWeight: 600 }}
              axisLine={{ stroke: "rgba(148, 163, 184, 0.3)" }}
              tickLine={false}
            />
            <YAxis
              domain={[minVal, maxVal]}
              tick={{ fill: "var(--text-muted)", fontSize: 11 }}
              axisLine={false}
              tickLine={false}
            />
            <ReferenceLine
              y={eloBefore}
              stroke="#1D4ED8"
              strokeDasharray="4 4"
              strokeOpacity={0.55}
            />
            <Tooltip content={<ReviewTooltip locale={locale} />} />
            <Bar
              dataKey="difficultyRating"
              barSize={24}
              radius={[6, 6, 0, 0]}
              fill="#64748B"
              fillOpacity={0.22}
            />
            <Line
              type="monotone"
              dataKey="runningEloEstimate"
              stroke="#1D4ED8"
              strokeWidth={2.5}
              dot={(props: { cx?: number; cy?: number; payload?: ChartDatum; index?: number }) => {
                const { cx, cy, payload, index } = props;
                if (typeof cx !== "number" || typeof cy !== "number" || !payload) return <g key={index} />;
                return (
                  <circle
                    key={`dot-${payload.index}`}
                    cx={cx}
                    cy={cy}
                    r={6}
                    fill={payload.isCorrect ? "#29CC57" : "#EF4444"}
                    stroke="var(--bg-surface)"
                    strokeWidth={2}
                  />
                );
              }}
              activeDot={{ r: 7.5, stroke: "#1D4ED8", strokeWidth: 2 }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      {/* Screen-reader accessible summary list */}
      <ul className="sr-only">
        {data.map((d) => (
          <li key={d.index}>
            {d.label}: {CATEGORY_META[d.category][locale]}, Elo {d.difficultyRating},{" "}
            {d.isCorrect ? (locale === "tr" ? "doğru" : "correct") : locale === "tr" ? "yanlış" : "wrong"},{" "}
            {(d.responseMs / 1000).toFixed(1)}s, {locale === "tr" ? "yeni Elo" : "running Elo"} {d.runningEloEstimate}
          </li>
        ))}
      </ul>
    </div>
  );
};
