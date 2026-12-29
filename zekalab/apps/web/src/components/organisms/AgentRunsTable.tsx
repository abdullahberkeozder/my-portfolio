import React from "react";
import { ShieldCheck } from "lucide-react";
import type { CognitiveCategory, Locale } from "@zekalab/shared";
import type { AgentRunRecord } from "../../lib/api";
import { CATEGORY_META } from "../../lib/i18n";
import { StatusChip, ZekaButton, ZekaTooltip, type StatusTone } from "../atoms";
import { N8nDeliveryChip } from "../molecules/N8nDeliveryChip";

export interface AgentRunsTableProps {
  runs: AgentRunRecord[];
  selectedRunId: string | null;
  onSelectRun: (run: AgentRunRecord) => void;
  onInspectRun: (run: AgentRunRecord) => void;
  locale: Locale;
}

function getRunStatusTone(status: string): StatusTone {
  const normalized = status.toLowerCase();
  if (normalized === "published" || normalized === "completed") return "emerald";
  if (normalized === "pending_review") return "indigo";
  if (normalized === "retry" || normalized === "self_healed") return "amber";
  if (normalized === "rejected" || normalized === "failed") return "rose";
  return "neutral";
}

function getRunStatusLabel(status: string, locale: Locale): string {
  const normalized = status.toLowerCase();
  if (locale === "tr") {
    switch (normalized) {
      case "published":
        return "Yayınlandı";
      case "completed":
        return "Tamamlandı";
      case "pending_review":
        return "Onay Bekliyor";
      case "retry":
        return "Tekrar";
      case "self_healed":
        return "Self-Heal";
      case "rejected":
        return "Reddedildi";
      case "failed":
        return "Hata";
      default:
        return status;
    }
  }
  switch (normalized) {
    case "published":
      return "Published";
    case "completed":
      return "Completed";
    case "pending_review":
      return "Pending Review";
    case "retry":
      return "Retry";
    case "self_healed":
      return "Self-Healed";
    case "rejected":
      return "Rejected";
    case "failed":
      return "Failed";
    default:
      return status;
  }
}

function abbreviateRunId(id: string): string {
  if (id.length <= 16) return id;
  return `${id.slice(0, 8)}…${id.slice(-4)}`;
}

function getCategoryMeta(category: string) {
  return CATEGORY_META[category as CognitiveCategory] ?? null;
}

export const AgentRunsTable: React.FC<AgentRunsTableProps> = ({
  runs,
  selectedRunId,
  onSelectRun,
  onInspectRun,
  locale,
}) => {
  const isTr = locale === "tr";

  return (
    <section className="surface-card overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-4 py-2.5">
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-primary)]">
          {isTr ? "SON PIPELINE ÇALIŞTIRMALARI" : "RECENT PIPELINE RUNS"}
        </h3>
        <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
          {isTr ? `${runs.length} kayıt` : `${runs.length} runs`}
        </span>
      </div>

      {runs.length === 0 ? (
        <div className="px-6 py-10 text-center text-xs text-[var(--text-muted)]">
          {isTr
            ? "Henüz kayıtlı pipeline çalıştırması yok."
            : "No pipeline runs recorded yet."}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                <th className="px-4 py-2.5 font-semibold">workflow_run_id</th>
                <th className="px-3 py-2.5 font-semibold">
                  {isTr ? "Kategori" : "Category"}
                </th>
                <th className="px-3 py-2.5 font-semibold">Model</th>
                <th className="px-3 py-2.5 text-right font-semibold">
                  {isTr ? "Tekrar" : "Retries"}
                </th>
                <th className="px-3 py-2.5 text-right font-semibold">
                  {isTr ? "Kalite" : "Quality"}
                </th>
                <th className="px-3 py-2.5 text-right font-semibold">
                  {isTr ? "Gecikme" : "Latency"}
                </th>
                <th className="px-3 py-2.5 font-semibold">n8n</th>
                <th className="px-3 py-2.5 font-semibold">
                  {isTr ? "Durum" : "Status"}
                </th>
                <th className="px-4 py-2.5 text-right font-semibold">
                  {isTr ? "İşlem" : "Action"}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {runs.map((run) => {
                const isSelected = selectedRunId === run.workflow_run_id || selectedRunId === run.id;
                const catMeta = getCategoryMeta(run.category);
                const statusTone = getRunStatusTone(run.status);

                return (
                  <tr
                    key={run.id}
                    onClick={() => onSelectRun(run)}
                    aria-selected={isSelected}
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? "bg-[#5E6AD2]/8 dark:bg-[#6B77E8]/12"
                        : "hover:bg-[var(--bg-surface-elevated)]/70"
                    }`}
                  >
                    <td className="whitespace-nowrap px-4 py-2.5">
                      <ZekaTooltip title={run.workflow_run_id}>
                        <span className="font-mono text-[11px] text-[var(--text-primary)]">
                          {abbreviateRunId(run.workflow_run_id)}
                        </span>
                      </ZekaTooltip>
                    </td>

                    <td className="whitespace-nowrap px-3 py-2.5">
                      {catMeta ? (
                        <span
                          className={`inline-flex items-center rounded px-2 py-0.5 text-[11px] font-medium ${catMeta.bg}`}
                        >
                          {isTr ? catMeta.tr : catMeta.en}
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded bg-[var(--bg-surface-elevated)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                          {run.category}
                        </span>
                      )}
                    </td>

                    <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] text-[var(--text-secondary)]">
                      {run.model_name}
                    </td>

                    <td
                      className={`whitespace-nowrap px-3 py-2.5 text-right font-mono text-[11px] tabular-nums ${
                        run.retry_count > 0
                          ? "font-semibold text-amber-600 dark:text-amber-400"
                          : "text-[var(--text-muted)]"
                      }`}
                    >
                      {run.retry_count}
                    </td>

                    <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-[11px] tabular-nums text-[var(--text-primary)]">
                      {run.quality_score}/100
                    </td>

                    <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
                      {run.latency_ms}ms
                    </td>

                    <td className="whitespace-nowrap px-3 py-2.5">
                      <N8nDeliveryChip
                        status={run.n8n_status}
                        executionId={run.n8n_execution_id}
                        dispatchedAt={run.n8n_dispatched_at}
                        lastError={run.n8n_last_error}
                        locale={locale}
                      />
                    </td>

                    <td className="whitespace-nowrap px-3 py-2.5">
                      <StatusChip
                        tone={statusTone}
                        label={getRunStatusLabel(run.status, locale)}
                      />
                    </td>

                    <td className="whitespace-nowrap px-4 py-2.5 text-right">
                      <ZekaButton
                        tone="ghost"
                        onClick={(e) => {
                          e.stopPropagation();
                          onInspectRun(run);
                        }}
                        sx={{ minHeight: 26, px: 1, py: 0.25, fontSize: "0.7rem" }}
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        {isTr ? "İncele" : "Inspect"}
                      </ZekaButton>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
