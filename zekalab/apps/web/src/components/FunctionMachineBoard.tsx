import React, { useMemo, useState } from "react";
import { ArrowRight, CheckCircle2, Cpu, Sparkles, XCircle } from "lucide-react";
import type { FunctionMachineSpec, Locale } from "@zekalab/shared";
import { playClick, playCorrect, playWrong } from "../lib/sound";

interface FunctionMachineBoardProps {
  spec: FunctionMachineSpec;
  locale: Locale;
  compact?: boolean;
}

function evalRule(spec: FunctionMachineSpec, n: number): number {
  const { ruleKind, params } = spec;
  if (ruleKind === "pow2_minus_1") {
    const a = params?.a ?? 2;
    const b = params?.b ?? -1;
    return a * Math.pow(2, n) + b;
  }
  if (ruleKind === "quadratic_inc") {
    const a = params?.a ?? 1;
    const b = params?.b ?? 1;
    const c = params?.c ?? 2;
    return a * n * n + b * n + c;
  }
  const a = params?.a ?? 3;
  const b = params?.b ?? 2;
  return a * n + b;
}

export const FunctionMachineBoard: React.FC<FunctionMachineBoardProps> = ({
  spec,
  locale,
  compact = false,
}) => {
  const [selectedInput, setSelectedInput] = useState<number>(spec.seedInputs[0] ?? 1);
  const [testedHypothesisId, setTestedHypothesisId] = useState<string | null>(null);

  const ioRows = useMemo(() => {
    return spec.seedInputs.map((n, idx) => {
      const output = evalRule(spec, n);
      const prev = idx > 0 ? evalRule(spec, spec.seedInputs[idx - 1]) : null;
      return { n, output, diff: prev !== null ? output - prev : null };
    });
  }, [spec]);

  const activeRow = ioRows.find((r) => r.n === selectedInput) ?? ioRows[0];
  const testedHypothesis = spec.hypotheses.find((h) => h.id === testedHypothesisId) ?? null;

  const handleSelectInput = (n: number) => {
    playClick();
    setSelectedInput(n);
  };

  const handleTestHypothesis = (id: string, isCorrect: boolean) => {
    setTestedHypothesisId(id);
    if (isCorrect) playCorrect(2);
    else playWrong();
  };

  return (
    <div
      className={
        compact
          ? "pt-2"
          : "my-5 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] p-5"
      }
    >
      {/* Header */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <span lang="en" className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold tracking-wider text-[var(--text-muted)]">
          <Cpu className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
          FUNCTION MACHINE
        </span>
        <span className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--text-secondary)]">
          Δ1 {locale === "tr" ? "fark analizi" : "diff explorer"}
        </span>
      </div>

      {/* Machine Visualizer: n -> f(n) -> output */}
      <div className="flex items-center justify-center gap-2.5 sm:gap-4">
        <div className="flex flex-col items-center">
          <span className="font-mono text-[9px] font-bold text-[var(--text-muted)]">INPUT n</span>
          <div className="mt-1 flex h-12 w-14 items-center justify-center rounded-xl border border-[#1D4ED8]/40 bg-blue-50 font-mono text-lg font-extrabold text-[#1D4ED8] shadow-[0_2px_0_rgba(29,78,216,0.2)] dark:bg-blue-950/40 dark:text-blue-300">
            {activeRow.n}
          </div>
        </div>

        <ArrowRight className="mt-4 h-4 w-4 text-[var(--text-muted)]" />

        <div className="flex flex-col items-center">
          <span className="font-mono text-[9px] font-bold text-[var(--text-muted)]">RULE</span>
          <div className="mt-1 flex h-12 items-center gap-1.5 rounded-xl border border-teal-500/45 bg-teal-500/12 px-4 font-mono text-sm font-extrabold text-teal-800 shadow-[0_2px_0_rgba(13,148,136,0.25)] dark:text-teal-300">
            <Sparkles className="h-3.5 w-3.5" />
            <span>f(n)</span>
          </div>
        </div>

        <ArrowRight className="mt-4 h-4 w-4 text-[var(--text-muted)]" />

        <div className="flex flex-col items-center">
          <span className="font-mono text-[9px] font-bold text-[var(--text-muted)]">OUTPUT</span>
          <div className="mt-1 flex h-12 w-16 items-center justify-center rounded-xl border border-[#22B34B]/50 bg-[#29CC57]/12 font-mono text-lg font-extrabold text-[#137A30] shadow-[0_2px_0_rgba(27,143,60,0.25)] dark:text-[#4AE073]">
            {activeRow.output}
          </div>
        </div>
      </div>

      {/* Clickable Input Chips + 1st Difference Strip */}
      <div className="mt-3.5 flex flex-wrap items-center justify-center gap-1.5">
        {ioRows.map((row) => {
          const active = row.n === selectedInput;
          return (
            <button
              key={row.n}
              type="button"
              onClick={() => handleSelectInput(row.n)}
              className={`rounded-xl border px-2.5 py-1.5 font-mono text-[11px] font-bold transition ${
                active
                  ? "border-teal-600 bg-teal-600 text-white shadow-xs dark:bg-teal-500 dark:text-[#041f1c]"
                  : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-teal-500/60 hover:text-[var(--text-primary)]"
              }`}
            >
              <span>n={row.n}</span>
              <span className="ml-1 opacity-80">→{row.output}</span>
              {row.diff !== null && (
                <span
                  className={`ml-1 rounded px-1 py-0.5 text-[9px] ${
                    active ? "bg-white/20" : "bg-amber-500/12 text-amber-700 dark:text-amber-300"
                  }`}
                >
                  +{row.diff}
                </span>
              )}
            </button>
          );
        })}
        <span className="rounded-xl border border-dashed border-[#29CC57] bg-[#29CC57]/10 px-2.5 py-1.5 font-mono text-[11px] font-extrabold text-[#158034] dark:text-[#4AE073]">
          n={spec.targetInput} → ?
        </span>
      </div>

      {/* Rule Hypothesis Tester */}
      <div className="mt-3.5 border-t border-[var(--border-hairline)] pt-3">
        <div className="mb-2 text-center font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          {locale === "tr" ? "Kural Hipotezi Test Et" : "Test a Rule Hypothesis"}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          {spec.hypotheses.map((h) => {
            const isTested = testedHypothesisId === h.id;
            const cls = isTested
              ? h.isCorrect
                ? "border-[#22B34B] bg-[#29CC57]/15 text-[#137A30] dark:border-[#29CC57] dark:text-[#4AE073]"
                : "border-rose-400 bg-rose-50 text-rose-700 dark:border-rose-500/60 dark:bg-rose-950/40 dark:text-rose-300"
              : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[#1D4ED8]/50";
            return (
              <button
                key={h.id}
                type="button"
                onClick={() => handleTestHypothesis(h.id, h.isCorrect)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-mono text-xs font-bold transition ${cls}`}
              >
                {isTested &&
                  (h.isCorrect ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5 shrink-0" />
                  ))}
                <span>{h.formula}</span>
              </button>
            );
          })}
        </div>
        {testedHypothesis && (
          <p
            className={`animate-zeka-pop mt-2 text-center text-[11px] font-semibold ${
              testedHypothesis.isCorrect
                ? "text-[#158034] dark:text-[#4AE073]"
                : "text-rose-600 dark:text-rose-400"
            }`}
          >
            {testedHypothesis.isCorrect
              ? locale === "tr"
                ? `Eşleşti! ${testedHypothesis.labelTr} (${testedHypothesis.formula}) → n=${spec.targetInput} için ${evalRule(spec, spec.targetInput)}`
                : `Match! ${testedHypothesis.labelEn} (${testedHypothesis.formula}) → f(${spec.targetInput}) = ${evalRule(spec, spec.targetInput)}`
              : locale === "tr"
                ? `Uymuyor: ${testedHypothesis.labelTr} tüm çıkışları üretmiyor.`
                : `Mismatch: ${testedHypothesis.labelEn} does not fit all outputs.`}
          </p>
        )}
      </div>
    </div>
  );
};
