import React, { useMemo, useState } from "react";
import { CheckCircle2, Link2, RotateCcw } from "lucide-react";
import type { AnalogyBridgeSpec, Locale } from "@zekalab/shared";
import { playClick, playCorrect, playWrong } from "../lib/sound";

interface AnalogyBridgeBoardProps {
  spec: AnalogyBridgeSpec;
  locale: Locale;
  compact?: boolean;
}

export const AnalogyBridgeBoard: React.FC<AnalogyBridgeBoardProps> = ({
  spec,
  locale,
  compact = false,
}) => {
  const [selectedLeft, setSelectedLeft] = useState<string | null>(null);
  const [matchedIds, setMatchedIds] = useState<string[]>([]);
  const [flashWrong, setFlashWrong] = useState<string | null>(null);

  // Deterministic shuffled right column so pairs never sit directly across from each other
  const shuffledRight = useMemo(() => {
    const arr = [...spec.pairs];
    if (arr.length >= 4) {
      return [arr[2], arr[0], arr[3], arr[1]];
    }
    return [...arr].reverse();
  }, [spec.pairs]);

  const allMatched = matchedIds.length === spec.pairs.length && spec.pairs.length > 0;

  const handleRightClick = (rightPairId: string) => {
    if (!selectedLeft || matchedIds.includes(rightPairId)) return;
    if (selectedLeft === rightPairId) {
      const next = [...matchedIds, rightPairId];
      setMatchedIds(next);
      setSelectedLeft(null);
      playCorrect(next.length);
    } else {
      playWrong();
      setFlashWrong(rightPairId);
      window.setTimeout(() => {
        setFlashWrong(null);
        setSelectedLeft(null);
      }, 360);
    }
  };

  const handleReset = () => {
    setSelectedLeft(null);
    setMatchedIds([]);
    setFlashWrong(null);
    playClick();
  };

  return (
    <div
      className={`${
        compact ? "p-3.5" : "my-5 p-5"
      } rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] bg-editorial-grid`}
    >
      {/* Header */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <span lang="en" className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold tracking-wider text-[var(--text-muted)]">
          <Link2 className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
          ANALOGY BRIDGE
        </span>
        <button
          type="button"
          onClick={handleReset}
          className="inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--text-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
        >
          <RotateCcw className="h-3 w-3" />
          {locale === "tr" ? "Sıfırla" : "Reset"}
        </button>
      </div>

      {/* Semantic Relation Pill */}
      <div className="mb-3 text-center">
        <span className="inline-flex rounded-full border border-amber-500/35 bg-amber-500/12 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 dark:text-amber-300">
          {locale === "tr" ? spec.relationTr : spec.relationEn}
        </span>
      </div>

      {/* Two-Column Match Grid */}
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2">
          {spec.pairs.map((pair) => {
            const matched = matchedIds.includes(pair.id);
            const selected = selectedLeft === pair.id;
            return (
              <button
                key={pair.id}
                type="button"
                disabled={matched}
                onClick={() => {
                  playClick();
                  setSelectedLeft((cur) => (cur === pair.id ? null : pair.id));
                }}
                className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-xs font-bold transition ${
                  matched
                    ? "border-[#22B34B]/50 bg-[#29CC57]/12 text-[#137A30] dark:text-[#4AE073]"
                    : selected
                      ? "border-[#1D4ED8] bg-blue-50 text-[#1D4ED8] ring-2 ring-[#1D4ED8]/25 dark:border-[#6B77E8] dark:bg-[#5E6AD2]/20 dark:text-white"
                      : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[0_2px_0_var(--border-strong)] hover:-translate-y-0.5 hover:border-amber-400"
                }`}
              >
                <span className="truncate">{locale === "tr" ? pair.leftTr : pair.leftEn}</span>
                {matched && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
              </button>
            );
          })}
        </div>

        <div className="space-y-2">
          {shuffledRight.map((pair) => {
            const matched = matchedIds.includes(pair.id);
            const wrong = flashWrong === pair.id;
            return (
              <button
                key={pair.id}
                type="button"
                disabled={matched}
                onClick={() => handleRightClick(pair.id)}
                className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-xs font-bold transition ${
                  matched
                    ? "border-[#22B34B]/50 bg-[#29CC57]/12 text-[#137A30] dark:text-[#4AE073]"
                    : wrong
                      ? "border-rose-500 bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300"
                      : selectedLeft
                        ? "border-amber-400/70 bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[0_2px_0_var(--border-strong)] hover:-translate-y-0.5 hover:border-[#1D4ED8]"
                        : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                }`}
              >
                <span className="truncate">{locale === "tr" ? pair.rightTr : pair.rightEn}</span>
                {matched && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
              </button>
            );
          })}
        </div>
      </div>

      {allMatched ? (
        <div className="animate-zeka-pop mt-3 text-center text-xs font-extrabold text-[#158034] dark:text-[#4AE073]">
          {locale === "tr"
            ? "Tüm anlamsal köprüler kuruldu! (4/4)"
            : "All semantic bridges connected! (4/4)"}
        </div>
      ) : (
        <p className="mt-2.5 text-center text-[10px] font-medium text-[var(--text-muted)]">
          {selectedLeft
            ? locale === "tr"
              ? "Şimdi sağ sütundaki karşılığını seç →"
              : "Now pick the matching quantity on the right →"
            : locale === "tr"
              ? `Soldan bir kavram seç · ${matchedIds.length}/${spec.pairs.length} eşleşti`
              : `Select a concept on the left · ${matchedIds.length}/${spec.pairs.length} matched`}
        </p>
      )}
    </div>
  );
};
