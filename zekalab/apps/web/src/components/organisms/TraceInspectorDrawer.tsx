import React, { useEffect, useMemo, useState } from "react";
import { Drawer, Tab, Tabs } from "@mui/material";
import { Check, Copy, ShieldCheck, X } from "lucide-react";
import type {
  AgentTraceStep,
  CheckpointStatus,
  DecisionSource,
  DraftAttemptRecord,
  Locale,
  N8nRoutingStatus,
} from "@zekalab/shared";
import { StatusChip, ZekaButton } from "../atoms";
import { N8nDeliveryChip } from "../molecules/N8nDeliveryChip";
import { RedactedContractBox } from "../molecules/RedactedContractBox";
import { RepairDiffRow } from "../molecules/RepairDiffRow";
import { useToast } from "../ToastProvider";

export interface TraceInspectorSubject {
  workflowRunId: string | null;
  questionId?: string | null;
  blindPayloadHash?: string | null;
  traceSteps: AgentTraceStep[];
  draftAttempts: DraftAttemptRecord[];
  n8nStatus?: N8nRoutingStatus | null;
  n8nExecutionId?: string | null;
  n8nResumeUrl?: string | null;
  n8nDispatchedAt?: string | null;
  n8nLastError?: string | null;
  decisionSource?: DecisionSource | null;
  checkpointThreadId?: string | null;
  checkpointStatus?: CheckpointStatus | null;
}

export interface TraceInspectorDrawerProps {
  open: boolean;
  onClose: () => void;
  subject: TraceInspectorSubject | null;
  locale: Locale;
  busy?: boolean;
  onRetryN8n?: (questionId: string) => void;
  onSimulateN8nApproval?: (questionId: string) => void;
}

function shortHash(hash: string): string {
  const normalized = hash.startsWith("sha256:") ? hash.slice(7) : hash;
  if (normalized.length <= 16) {
    return `sha256:${normalized}`;
  }
  return `sha256:${normalized.slice(0, 12)}…`;
}

export const TraceInspectorDrawer: React.FC<TraceInspectorDrawerProps> = ({
  open,
  onClose,
  subject,
  locale,
  busy = false,
  onRetryN8n,
  onSimulateN8nApproval,
}) => {
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState(0);
  const [selectedAttemptIdx, setSelectedAttemptIdx] = useState(0);
  const [copied, setCopied] = useState(false);

  const attempts = subject?.draftAttempts ?? [];
  const workflowRunId = subject?.workflowRunId ?? null;
  const lastAttemptIdx = attempts.length > 0 ? attempts.length - 1 : 0;

  useEffect(() => {
    setSelectedAttemptIdx(lastAttemptIdx);
  }, [workflowRunId, lastAttemptIdx]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const safeAttemptIdx = Math.min(selectedAttemptIdx, Math.max(0, attempts.length - 1));
  const selectedAttempt = attempts[safeAttemptIdx] ?? null;

  const repairEntries = useMemo(() => {
    return attempts
      .map((attempt, index) => ({
        attempt,
        previousCritique: index > 0 ? attempts[index - 1]?.verification.critique ?? null : null,
      }))
      .filter((entry) => entry.attempt.repairDiffs.length > 0);
  }, [attempts]);

  const formattedJson = useMemo(() => {
    if (!subject) return "{}";
    return JSON.stringify(
      {
        workflowRunId: subject.workflowRunId,
        questionId: subject.questionId ?? null,
        blindPayloadHash: subject.blindPayloadHash ?? null,
        n8n: {
          status: subject.n8nStatus ?? null,
          decisionSource: subject.decisionSource ?? null,
          executionId: subject.n8nExecutionId ?? null,
          dispatchedAt: subject.n8nDispatchedAt ?? null,
          resumeUrl: subject.n8nResumeUrl ?? null,
          lastError: subject.n8nLastError ?? null,
        },
        traceSteps: subject.traceSteps,
        draftAttempts: subject.draftAttempts,
      },
      null,
      2
    );
  }, [subject]);

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(formattedJson);
      setCopied(true);
      toast({
        message: locale === "tr" ? "JSON panoya kopyalandı" : "JSON copied to clipboard",
        tone: "success",
      });
    } catch {
      toast({
        message: locale === "tr" ? "Panoya kopyalanamadı" : "Failed to copy to clipboard",
        tone: "error",
      });
    }
  };

  const questionId = subject?.questionId ?? null;
  const resolvedHash =
    subject?.blindPayloadHash ?? selectedAttempt?.verification.blindPayloadSha256 ?? null;

  const metadataRows: Array<{ key: string; value: string }> = [
    { key: "checkpoint_thread_id", value: subject?.checkpointThreadId ?? "—" },
    { key: "checkpoint_status", value: subject?.checkpointStatus ?? "—" },
    { key: "n8n_status", value: subject?.n8nStatus ?? "—" },
    { key: "decision_source", value: subject?.decisionSource ?? "—" },
    { key: "n8n_execution_id", value: subject?.n8nExecutionId ?? "—" },
    { key: "n8n_dispatched_at", value: subject?.n8nDispatchedAt ?? "—" },
    { key: "n8n_resume_url", value: subject?.n8nResumeUrl ?? "—" },
    { key: "n8n_last_error", value: subject?.n8nLastError ?? "—" },
  ];

  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={onClose}
      slotProps={{
        paper: {
          role: "dialog",
          "aria-modal": true,
          "aria-labelledby": "trace-inspector-title",
          elevation: 0,
          sx: {
            width: { xs: "100%", sm: 580 },
            maxWidth: "100vw",
            backgroundImage: "none",
            display: "flex",
            flexDirection: "column",
            borderLeft: "1px solid var(--border-hairline)",
            bgcolor: "var(--bg-surface)",
          },
        },
      }}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3 border-b border-[var(--border-hairline)] px-5 py-4">
        <div className="min-w-0 space-y-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#5E6AD2] dark:text-[#6B77E8]" />
            <h2
              id="trace-inspector-title"
              className="truncate text-sm font-semibold tracking-tight text-[var(--text-primary)]"
            >
              {locale === "tr" ? "Kör Kanıt & İz Denetçisi" : "Blind Proof & Trace Inspector"}
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {subject?.workflowRunId && (
              <StatusChip tone="neutral" mono label={subject.workflowRunId} />
            )}
            {resolvedHash && (
              <StatusChip tone="indigo" mono label={shortHash(resolvedHash)} />
            )}
          </div>
        </div>
        <ZekaButton
          tone="ghost"
          onClick={onClose}
          aria-label={locale === "tr" ? "Kapat" : "Close"}
          sx={{ minWidth: 32, minHeight: 32, px: 0.75, py: 0.75 }}
        >
          <X className="h-4 w-4" />
        </ZekaButton>
      </div>

      {/* Tabs */}
      <Tabs
        value={activeTab}
        onChange={(_, nextValue: number) => setActiveTab(nextValue)}
        variant="fullWidth"
        sx={{
          minHeight: 40,
          borderBottom: "1px solid var(--border-hairline)",
          "& .MuiTabs-indicator": {
            backgroundColor: "#5E6AD2",
            height: 2,
          },
          "& .MuiTab-root": {
            minHeight: 40,
            py: 1,
            px: 1.5,
            fontSize: "0.75rem",
            fontWeight: 500,
            textTransform: "none",
            color: "var(--text-secondary)",
          },
          "& .MuiTab-root.Mui-selected": {
            color: "var(--text-primary)",
            fontWeight: 600,
          },
        }}
      >
        <Tab
          disableRipple
          label={locale === "tr" ? "Kör Sözleşme" : "Blind Contract"}
        />
        <Tab
          disableRipple
          label={locale === "tr" ? "Onarım Diff" : "Repair Diff"}
        />
        <Tab disableRipple label="n8n & JSON" />
      </Tabs>

      {/* Body */}
      <div className="flex-1 overflow-y-auto px-5 py-4">
        {activeTab === 0 && (
          <div className="space-y-4">
            {selectedAttempt ? (
              <>
                {attempts.length > 1 && (
                  <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--border-hairline)] pb-3">
                    {attempts.map((attempt, idx) => {
                      const isActive = idx === safeAttemptIdx;
                      return (
                        <button
                          key={attempt.attempt}
                          type="button"
                          onClick={() => setSelectedAttemptIdx(idx)}
                          className={`rounded-md border px-2.5 py-1 font-mono text-[11px] font-medium transition-colors ${
                            isActive
                              ? "border-[#5E6AD2] bg-[#5E6AD2]/10 text-[#5E6AD2] dark:border-[#6B77E8] dark:text-[#6B77E8]"
                              : "border-[var(--border-hairline)] bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                          }`}
                        >
                          {`Attempt #${attempt.attempt}`}
                        </button>
                      );
                    })}
                  </div>
                )}
                <RedactedContractBox artifact={selectedAttempt.verification} locale={locale} />
              </>
            ) : (
              <div className="space-y-2 py-6">
                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                  {locale === "tr"
                    ? "Bu çalıştırma için henüz kaydedilmiş kör doğrulama sözleşmesi bulunmuyor."
                    : "No blind verification contract has been recorded for this run yet."}
                </p>
                {resolvedHash && (
                  <p className="break-all font-mono text-[11px] text-[var(--text-muted)]">
                    sha256:{resolvedHash.startsWith("sha256:") ? resolvedHash.slice(7) : resolvedHash}
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {activeTab === 1 && (
          <div className="space-y-5">
            {repairEntries.length > 0 ? (
              repairEntries.map(({ attempt, previousCritique }) => (
                <section
                  key={attempt.attempt}
                  className="border-b border-[var(--border-hairline)] pb-4 last:border-b-0 last:pb-0"
                >
                  <h3 className="mb-2 font-mono text-xs font-semibold text-[var(--text-primary)]">
                    {`Attempt #${Math.max(1, attempt.attempt - 1)} → #${attempt.attempt}`}
                  </h3>
                  {previousCritique && (
                    <div className="mb-2 border-l-2 border-[#5E6AD2] bg-[var(--bg-surface-elevated)] px-3 py-1.5 font-mono text-[11px] leading-relaxed text-[var(--text-secondary)]">
                      {previousCritique}
                    </div>
                  )}
                  <div>
                    {attempt.repairDiffs.map((diff, diffIdx) => (
                      <RepairDiffRow key={`${attempt.attempt}-${diff.field}-${diffIdx}`} diff={diff} />
                    ))}
                  </div>
                </section>
              ))
            ) : (
              <p className="py-6 text-xs text-[var(--text-secondary)]">
                {locale === "tr"
                  ? "İlk turda doğrulandı — onarım farkı yok"
                  : "Verified on first pass — no repair diffs"}
              </p>
            )}
          </div>
        )}

        {activeTab === 2 && (
          <div className="space-y-4">
            <section className="space-y-4 border-b border-[var(--border-hairline)] pb-4">
              <N8nDeliveryChip
                status={subject?.n8nStatus ?? null}
                executionId={subject?.n8nExecutionId ?? null}
                dispatchedAt={subject?.n8nDispatchedAt ?? null}
                lastError={subject?.n8nLastError ?? null}
                locale={locale}
                disabled={busy}
                onRetryDispatch={
                  questionId && onRetryN8n ? () => onRetryN8n(questionId) : undefined
                }
                onSimulateCallback={
                  questionId && onSimulateN8nApproval
                    ? () => onSimulateN8nApproval(questionId)
                    : undefined
                }
              />

              <dl className="grid grid-cols-1 gap-x-4 gap-y-2.5 sm:grid-cols-2">
                {metadataRows.map((row) => (
                  <div key={row.key} className="min-w-0">
                    <dt className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      {row.key}
                    </dt>
                    <dd className="mt-0.5 break-all font-mono text-[11px] text-[var(--text-primary)]">
                      {row.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>

            <section className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  JSON
                </span>
                <ZekaButton
                  tone="secondary"
                  onClick={handleCopyJson}
                  sx={{ minHeight: 26, px: 1.25, py: 0, fontSize: "0.6875rem" }}
                >
                  {copied ? (
                    <Check className="h-3 w-3 text-[#16A34A] dark:text-[#22C55E]" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  {locale === "tr" ? "Kopyala" : "Copy"}
                </ZekaButton>
              </div>
              <pre className="max-h-[420px] overflow-auto rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] p-3 font-mono text-[11px] leading-relaxed text-[var(--text-secondary)]">
                {formattedJson}
              </pre>
            </section>
          </div>
        )}
      </div>
    </Drawer>
  );
};
