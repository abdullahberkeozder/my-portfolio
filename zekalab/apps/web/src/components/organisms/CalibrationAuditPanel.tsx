import React from "react";
import type {
  CalibrationDriftStatus,
  Locale,
  QuestionCalibrationItem,
  QuestionCalibrationLogEntry,
} from "@zekalab/shared";
import { CATEGORY_META } from "../../lib/i18n";
import { StatusChip, ZekaButton, type StatusTone } from "../atoms";

export interface CalibrationAuditPanelProps {
  items: QuestionCalibrationItem[];
  history: QuestionCalibrationLogEntry[];
  summary: {
    totalPublished: number;
    eligibleCount: number;
    driftedCount: number;
    avgAbsDrift: number;
  };
  running: boolean;
  locale: Locale;
  onRunCalibration: (dryRun: boolean) => void;
}

const DRIFT_STATUS_META: Record<
  CalibrationDriftStatus,
  { tone: StatusTone; tr: string; en: string }
> = {
  calibrated: { tone: "emerald", tr: "Kalibre", en: "Calibrated" },
  too_easy: { tone: "amber", tr: "Çok Kolay", en: "Too Easy" },
  too_hard: { tone: "rose", tr: "Çok Zor", en: "Too Hard" },
  insufficient_data: { tone: "neutral", tr: "Yetersiz Veri", en: "Insufficient" },
};

function formatSignedDelta(delta: number): string {
  if (delta > 0) return `(+${delta})`;
  if (delta < 0) return `(${delta})`;
  return "(0)";
}

export const CalibrationAuditPanel: React.FC<CalibrationAuditPanelProps> = ({
  items,
  history,
  summary,
  running,
  locale,
  onRunCalibration,
}) => {
  const isTr = locale === "tr";
  const topItems = items.slice(0, 8);
  const recentHistory = history.slice(0, 3);

  const driftedLabel = isTr
    ? `${summary.driftedCount} sapma`
    : `${summary.driftedCount} drifted`;

  return (
    <section className="surface-card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <h3 className="text-[11px] font-semibold tracking-wider text-[var(--text-secondary)]">
            {isTr
              ? "IRT 3PL / GLICKO-2 SORU KALİBRASYONU"
              : "IRT 3PL / GLICKO-2 ITEM CALIBRATION"}
          </h3>
          <StatusChip
            label={driftedLabel}
            tone={summary.driftedCount > 0 ? "amber" : "emerald"}
            mono
          />
          <span className="font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
            {summary.eligibleCount}/{summary.totalPublished}{" "}
            {isTr ? "uygun" : "eligible"} · Δ {summary.avgAbsDrift}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <ZekaButton
            tone="secondary"
            disabled={running}
            onClick={() => onRunCalibration(true)}
          >
            Dry-Run
          </ZekaButton>
          <ZekaButton
            tone="primary"
            disabled={running}
            onClick={() => onRunCalibration(false)}
          >
            {isTr ? "Kalibrasyonu Uygula" : "Apply Calibration"}
          </ZekaButton>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[var(--border-hairline)] text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              <th className="px-4 py-2">{isTr ? "Kategori" : "Category"}</th>
              <th className="px-3 py-2 text-right">
                {isTr ? "Mevcut Elo" : "Current Elo"}
              </th>
              <th className="px-3 py-2 text-right">
                {isTr ? "Önerilen" : "Recommended"}
              </th>
              <th className="px-3 py-2 text-right">
                {isTr ? "Çözüm" : "Attempts"}
              </th>
              <th className="px-3 py-2 text-right">
                {isTr ? "Başarı" : "Solve %"}
              </th>
              <th className="px-3 py-2 text-right">
                {isTr ? "Medyan" : "Median"}
              </th>
              <th className="px-4 py-2 text-right">
                {isTr ? "Durum" : "Status"}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-hairline)]">
            {topItems.length === 0 ? (
              <tr>
                <td
                  colSpan={7}
                  className="px-4 py-6 text-center text-xs text-[var(--text-muted)]"
                >
                  {isTr
                    ? "Kalibrasyon verisi bulunamadı."
                    : "No calibration items available."}
                </td>
              </tr>
            ) : (
              topItems.map((item) => {
                const catMeta = CATEGORY_META[item.category];
                const statusMeta = DRIFT_STATUS_META[item.driftStatus];
                const deltaColor =
                  item.recommendedDelta > 0
                    ? "text-emerald-600 dark:text-emerald-400"
                    : item.recommendedDelta < 0
                      ? "text-rose-600 dark:text-rose-400"
                      : "text-[var(--text-muted)]";

                return (
                  <tr
                    key={item.questionId}
                    className="transition-colors hover:bg-[var(--bg-surface-elevated)]/60"
                  >
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: catMeta.color }}
                        />
                        {isTr ? catMeta.tr : catMeta.en}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[var(--text-primary)]">
                      {item.targetElo}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                      <span className="text-[var(--text-primary)]">
                        {item.recommendedElo}
                      </span>{" "}
                      <span className={deltaColor}>
                        {formatSignedDelta(item.recommendedDelta)}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[var(--text-secondary)]">
                      {item.attempts}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[var(--text-secondary)]">
                      {item.solveRatePct !== null ? `${item.solveRatePct}%` : "—"}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[var(--text-secondary)]">
                      {item.medianResponseMs !== null
                        ? `${item.medianResponseMs}ms`
                        : "—"}
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
                      <StatusChip
                        label={isTr ? statusMeta.tr : statusMeta.en}
                        tone={statusMeta.tone}
                        mono
                      />
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {recentHistory.length > 0 && (
        <div className="border-t border-[var(--border-hairline)] px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[11px] text-[var(--text-secondary)]">
            <span className="font-semibold uppercase tracking-wider text-[10px] text-[var(--text-muted)]">
              {isTr ? "Son Kayıtlar" : "Recent Log"}
            </span>
            {recentHistory.map((entry) => (
              <span
                key={entry.id}
                className="inline-flex items-center gap-1.5 font-mono tabular-nums"
              >
                <span className="text-[var(--text-primary)]">
                  {entry.eloBefore} → {entry.eloAfter}
                </span>
                <span className="text-[var(--text-muted)]">·</span>
                <span>{entry.triggerSource}</span>
                <span className="text-[var(--text-muted)]">·</span>
                <span>
                  {entry.attempts} {isTr ? "çözüm" : "att."}
                </span>
              </span>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
