import React from "react";
import { Lock } from "lucide-react";
import type { BlindVerificationArtifact, Locale } from "@zekalab/shared";
import { StatusChip } from "../atoms";

/**
 * Adapted from langfuse/RedactedThinkingBlock:
 * visually proves that blindSolverNode received zero answer-key fields.
 */
export const RedactedContractBox: React.FC<{
  artifact: BlindVerificationArtifact;
  locale: Locale;
}> = ({ artifact, locale }) => {
  const stem = locale === "tr" ? artifact.blindInput.stemTr : artifact.blindInput.stemEn;
  const options = locale === "tr" ? artifact.blindInput.optionsTr : artifact.blindInput.optionsEn;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          <Lock className="h-3.5 w-3.5 text-[#5E6AD2]" />
          <span>{locale === "tr" ? "Kör Doğrulayıcı Girdisi" : "Blind Solver Input Contract"}</span>
        </div>
        <span className="tabular-nums font-mono text-[10px] text-[var(--text-muted)]">
          sha256:{artifact.blindPayloadSha256}
        </span>
      </div>

      {/* Explicit redaction proof pills */}
      <div className="flex flex-wrap gap-1.5">
        {artifact.redactedFields.map((field) => (
          <StatusChip
            key={field}
            tone="indigo"
            mono
            icon={<Lock className="h-2.5 w-2.5" />}
            label={`[REDACTED: ${field}]`}
          />
        ))}
      </div>

      <div className="space-y-2 border-y border-[var(--border-hairline)] py-3 text-xs">
        <p className="font-medium leading-relaxed text-[var(--text-primary)]">{stem}</p>
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          {options.map((opt, idx) => (
            <div
              key={idx}
              className="rounded-md bg-[var(--bg-surface-elevated)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--text-secondary)]"
            >
              {idx}: {opt}
            </div>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        <StatusChip
          tone={artifact.judgeMatchedKey ? "emerald" : "amber"}
          mono
          label={`TR=${artifact.solvedIndexTr} · EN=${artifact.solvedIndexEn} · ${artifact.confidencePct}%`}
        />
        <StatusChip
          tone={artifact.judgeMatchedKey ? "emerald" : "rose"}
          mono
          label={artifact.judgeMatchedKey ? "JUDGE: KEY MATCHED" : "JUDGE: RETRY TRIGGERED"}
        />
        {artifact.formalProof && (
          <StatusChip
            tone={artifact.formalProof.verified ? "indigo" : "amber"}
            mono
            label={artifact.formalProof.badgeLabel}
          />
        )}
      </div>

      {artifact.formalProof && (
        <div className="font-mono text-[10px] text-[var(--text-muted)]">
          invariant: <span className="text-[var(--text-secondary)]">{artifact.formalProof.invariant}</span>
        </div>
      )}

      <p className="font-mono text-[11px] leading-relaxed text-[var(--text-secondary)]">
        {artifact.reasoning}
      </p>
    </div>
  );
};
