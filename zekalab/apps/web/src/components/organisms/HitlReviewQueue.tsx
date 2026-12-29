import React from "react";
import { Check, Pencil, RefreshCw, ShieldCheck, Sparkles, X } from "lucide-react";
import type { Locale, OrderingSlotsSpec } from "@zekalab/shared";
import type { ReviewQueueItem } from "../../lib/api";
import { CATEGORY_META, UI_TEXT } from "../../lib/i18n";
import { InteractiveOrderingBoard } from "../InteractiveOrderingBoard";
import { DiffStat, StatusChip, ZekaButton } from "../atoms";
import { N8nDeliveryChip } from "../molecules";

const OPTION_LETTERS = ["A", "B", "C", "D"] as const;

export interface HitlReviewQueueProps {
  items: ReviewQueueItem[];
  busyQuestionId: string | null;
  locale: Locale;
  onEdit: (item: ReviewQueueItem) => void;
  onPublish: (questionId: string) => void;
  onReject: (questionId: string) => void;
  onInspectProof: (item: ReviewQueueItem) => void;
  onRetryN8n: (questionId: string) => void;
  onSimulateN8nApproval: (questionId: string) => void;
}

export const HitlReviewQueue: React.FC<HitlReviewQueueProps> = ({
  items,
  busyQuestionId,
  locale,
  onEdit,
  onPublish,
  onReject,
  onInspectProof,
  onRetryN8n,
  onSimulateN8nApproval,
}) => {
  const t = UI_TEXT[locale];

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-base font-bold text-[var(--text-primary)]">
          <ShieldCheck className="h-4.5 w-4.5 text-emerald-600 dark:text-emerald-400" />
          {t.reviewQueue}
          <span className="tabular-nums rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)]">
            {items.length}
          </span>
        </h3>
      </div>

      {items.length === 0 && (
        <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)]/60 p-7 text-center text-sm text-[var(--text-secondary)]">
          {locale === "tr"
            ? "Onay bekleyen AI taslağı yok. Yukarıdan LangGraph ile yeni bir bilişsel soru üretin."
            : "No pending AI drafts. Click Generate Puzzle via LangGraph above to queue a verified draft."}
        </div>
      )}

      <div className="space-y-3">
        {items.map((item) => {
          const options = locale === "tr" ? item.options_tr : item.options_en;
          const stem = locale === "tr" ? item.prompt_tr : item.prompt_en;
          const isBusy = busyQuestionId === item.question_id;
          const diffCount = (item.draft_attempts ?? []).reduce(
            (acc, a) => acc + (a.repairDiffs?.length ?? 0),
            0
          );

          return (
            <article key={item.question_id} className="surface-card overflow-hidden">
              {/* Meta Header (aligned with langchain-ai/agent-inbox HumanInterrupt) */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-4 py-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${CATEGORY_META[item.category].bg}`}>
                    {CATEGORY_META[item.category][locale]}
                  </span>
                  <StatusChip mono label={`Elo ${item.difficulty_rating}`} />
                  <StatusChip tone="emerald" mono label={`Quality ${item.quality_score}/100`} />
                  {item.retry_count > 0 && (
                    <StatusChip
                      tone="amber"
                      mono
                      icon={<RefreshCw className="h-3 w-3" />}
                      label={`Self-Healed (${item.retry_count}×)`}
                    />
                  )}
                  <DiffStat count={diffCount} label={locale === "tr" ? "onarım" : "edits"} />
                  {(() => {
                    const lastProof =
                      item.draft_attempts && item.draft_attempts.length > 0
                        ? item.draft_attempts[item.draft_attempts.length - 1]?.verification?.formalProof
                        : null;
                    const badge =
                      lastProof?.verified
                        ? lastProof.badgeLabel
                        : item.visual_spec?.type === "ordering_slots"
                          ? "1/24 Formal Verified"
                          : null;
                    if (!badge) return null;
                    return (
                      <StatusChip
                        tone="indigo"
                        mono
                        icon={<Sparkles className="h-3 w-3" />}
                        label={badge}
                      />
                    );
                  })()}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <ZekaButton tone="secondary" disabled={isBusy} onClick={() => onInspectProof(item)}>
                    <ShieldCheck className="h-3.5 w-3.5 text-[#5E6AD2]" />
                    {locale === "tr" ? "Kanıt" : "Proof"}
                  </ZekaButton>
                  <ZekaButton tone="secondary" disabled={isBusy} onClick={() => onEdit(item)}>
                    <Pencil className="h-3.5 w-3.5" />
                    {locale === "tr" ? "Düzenle" : "Edit Draft"}
                  </ZekaButton>
                  <ZekaButton tone="emerald" disabled={isBusy} onClick={() => onPublish(item.question_id)}>
                    <Check className="h-3.5 w-3.5" />
                    {t.approvePublish}
                  </ZekaButton>
                  <ZekaButton tone="danger" disabled={isBusy} onClick={() => onReject(item.question_id)}>
                    <X className="h-3.5 w-3.5" />
                    {t.rejectDraft}
                  </ZekaButton>
                </div>
              </div>

              {/* n8n Routing & Holds Strip (inspired by flohoeller/affectui approval-gates) */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] px-4 py-2 text-[11px]">
                <span className="font-mono text-[10px] text-[var(--text-muted)]">
                  {locale === "tr"
                    ? "Bekleyen adımlar: PostgreSQL Yayın → Firestore Canlı Senkron"
                    : "Holds: PostgreSQL publish → Firestore live projection"}
                </span>
                <N8nDeliveryChip
                  status={item.n8n_status}
                  executionId={item.n8n_execution_id}
                  dispatchedAt={item.n8n_dispatched_at}
                  lastError={item.n8n_last_error}
                  locale={locale}
                  disabled={isBusy}
                  onRetryDispatch={() => onRetryN8n(item.question_id)}
                  onSimulateCallback={() => onSimulateN8nApproval(item.question_id)}
                />
              </div>

              {/* Body (flat — zero nested bordered cards) */}
              <div className="space-y-4 p-4">
                <p className="text-sm font-medium leading-relaxed text-[var(--text-primary)]">{stem}</p>

                {item.visual_spec?.type === "ordering_slots" && (
                  <InteractiveOrderingBoard
                    spec={item.visual_spec as unknown as OrderingSlotsSpec}
                    locale={locale}
                    compact
                  />
                )}

                {options && options.length > 0 && (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {options.map((opt, idx) => {
                      const isCanonical = idx === item.correct_option_index;
                      return (
                        <div
                          key={idx}
                          className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs ${
                            isCanonical
                              ? "bg-emerald-50/85 text-emerald-950 ring-1 ring-emerald-300/80 dark:bg-emerald-950/30 dark:text-emerald-100 dark:ring-emerald-500/40"
                              : "bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)]"
                          }`}
                        >
                          <span
                            className={`tabular-nums flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[10px] font-bold ${
                              isCanonical
                                ? "bg-emerald-500 text-white"
                                : "bg-[var(--bg-surface)] text-[var(--text-muted)]"
                            }`}
                          >
                            {OPTION_LETTERS[idx] ?? idx + 1}
                          </span>
                          <span className="min-w-0 flex-1 leading-snug">{opt}</span>
                          {isCanonical && (
                            <span className="inline-flex shrink-0 items-center gap-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                              <Check className="h-3 w-3" />
                              {locale === "tr" ? "Doğru" : "Verified"}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="border-t border-[var(--border-hairline)] pt-3">
                  <div
                    lang="en"
                    className="mb-1 flex items-center gap-1.5 font-mono text-[10px] font-semibold tracking-wider text-[var(--text-muted)]"
                  >
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    BLIND VERIFIER REASONING
                  </div>
                  <p className="font-mono text-[11px] leading-relaxed text-[var(--text-secondary)]">
                    {item.verifier_reasoning}
                  </p>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
};
