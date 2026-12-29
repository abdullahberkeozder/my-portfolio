import React, { useId, useMemo, useState } from "react";
import { LayoutGroup, motion } from "motion/react";
import { CheckCircle2, RotateCcw, Shuffle, XCircle } from "lucide-react";
import type { Locale, OrderingConstraint, OrderingSlotsSpec } from "@zekalab/shared";
import { playClick, playCorrect } from "../lib/sound";

interface InteractiveOrderingBoardProps {
  spec: OrderingSlotsSpec;
  locale: Locale;
  compact?: boolean;
}

function evaluateConstraint(order: string[], c: OrderingConstraint): boolean {
  const tokenIdx = order.indexOf(c.token);
  if (tokenIdx === -1) return false;

  if (c.kind === "fixed" && typeof c.position === "number") {
    return tokenIdx === c.position - 1;
  }
  if (c.kind === "not_at" && typeof c.position === "number") {
    return tokenIdx !== c.position - 1;
  }
  if (c.kind === "immediately_after" && c.target) {
    const targetIdx = order.indexOf(c.target);
    return targetIdx !== -1 && tokenIdx === targetIdx + 1;
  }
  if (c.kind === "before" && c.target) {
    const targetIdx = order.indexOf(c.target);
    return targetIdx !== -1 && tokenIdx < targetIdx;
  }
  return false;
}

export const InteractiveOrderingBoard: React.FC<InteractiveOrderingBoardProps> = ({
  spec,
  locale,
  compact = false,
}) => {
  const boardId = useId();
  const [order, setOrder] = useState<string[]>(() =>
    spec.initialOrder.length === spec.tokens.length ? [...spec.initialOrder] : [...spec.tokens]
  );
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [grabbedIdx, setGrabbedIdx] = useState<number | null>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [hoverDropIdx, setHoverDropIdx] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [celebrated, setCelebrated] = useState(false);

  const checks = useMemo(
    () => spec.constraints.map((c) => ({ constraint: c, ok: evaluateConstraint(order, c) })),
    [order, spec.constraints]
  );
  const allSatisfied = checks.length > 0 && checks.every((c) => c.ok);

  const swapPositions = (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0 || fromIdx >= order.length || toIdx >= order.length) {
      return;
    }
    const next = [...order];
    const tmp = next[fromIdx];
    next[fromIdx] = next[toIdx];
    next[toIdx] = tmp;
    setOrder(next);
    playClick();

    const nowSolved = spec.constraints.every((c) => evaluateConstraint(next, c));
    if (nowSolved && !celebrated) {
      playCorrect(3);
      setCelebrated(true);
    } else if (!nowSolved) {
      setCelebrated(false);
    }

    setAnnouncement(
      locale === "tr"
        ? `${tmp} ile ${order[toIdx]} yer değiştirdi (${toIdx + 1}. sıra).`
        : `Swapped ${tmp} to slot ${toIdx + 1}.`
    );
  };

  const handleTileClick = (idx: number) => {
    if (selectedIdx === null) {
      setSelectedIdx(idx);
      playClick();
      setAnnouncement(
        locale === "tr"
          ? `${order[idx]} seçildi. Yer değiştirmek için başka bir kareye dokun.`
          : `Selected ${order[idx]}. Tap another tile to swap.`
      );
      return;
    }
    if (selectedIdx === idx) {
      setSelectedIdx(null);
      return;
    }
    swapPositions(selectedIdx, idx);
    setSelectedIdx(null);
  };

  const handleTileKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      if (grabbedIdx === null) {
        setGrabbedIdx(idx);
        setSelectedIdx(idx);
        playClick();
        setAnnouncement(
          locale === "tr"
            ? `${order[idx]} tutuldu (${idx + 1}. sıra). Ok tuşlarıyla taşı, Space ile bırak.`
            : `Picked up ${order[idx]} at slot ${idx + 1}. Use Arrow keys to move, Space to drop.`
        );
      } else {
        setGrabbedIdx(null);
        setSelectedIdx(null);
        setAnnouncement(
          locale === "tr"
            ? `${order[idx]} ${idx + 1}. sıraya bırakıldı.`
            : `Dropped ${order[idx]} at slot ${idx + 1}.`
        );
      }
    } else if (e.key === "Escape" && grabbedIdx !== null) {
      e.preventDefault();
      setGrabbedIdx(null);
      setSelectedIdx(null);
    } else if (e.key === "ArrowLeft" && grabbedIdx !== null && idx > 0) {
      e.preventDefault();
      e.stopPropagation();
      swapPositions(idx, idx - 1);
      setGrabbedIdx(idx - 1);
      setSelectedIdx(idx - 1);
    } else if (e.key === "ArrowRight" && grabbedIdx !== null && idx < order.length - 1) {
      e.preventDefault();
      e.stopPropagation();
      swapPositions(idx, idx + 1);
      setGrabbedIdx(idx + 1);
      setSelectedIdx(idx + 1);
    }
  };

  const handleReset = () => {
    setOrder([...spec.initialOrder]);
    setSelectedIdx(null);
    setGrabbedIdx(null);
    setCelebrated(false);
    playClick();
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
        <div className="flex items-center gap-2 text-[11px] font-semibold text-[var(--text-muted)]">
          <Shuffle className="h-3.5 w-3.5 text-[#1D4ED8] dark:text-[#6B77E8]" />
          <span lang="en" className="font-mono tracking-wider">
            ORDERING LAB
          </span>
          <span className="hidden text-[10px] font-medium sm:inline">
            · {locale === "tr" ? "Sürükle veya tıkla-değiştir" : "Drag or click-to-swap"}
          </span>
        </div>
        <button
          type="button"
          onClick={handleReset}
          className="inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--text-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
        >
          <RotateCcw className="h-3 w-3" />
          {locale === "tr" ? "Sıfırla" : "Reset"}
        </button>
      </div>

      {/* Tactile Slot Tray */}
      <LayoutGroup id={boardId}>
        <div
          role="group"
          aria-label={locale === "tr" ? "Sıralama yuvaları" : "Ordering slots"}
          className={`mx-auto grid gap-2.5 ${order.length === 4 ? "grid-cols-4" : "grid-cols-5"} ${
            compact ? "max-w-[300px]" : "max-w-[420px]"
          }`}
        >
          {order.map((token, idx) => {
            const isSelected = selectedIdx === idx || grabbedIdx === idx;
            const isDropTarget = hoverDropIdx === idx && dragIdx !== null && dragIdx !== idx;

            return (
              <div key={`slot-${idx}`} className="flex flex-col items-center gap-1">
                <span className="font-mono text-[10px] font-bold text-[var(--text-muted)]">
                  #{idx + 1}
                </span>
                <motion.div
                  key={token}
                  layout
                  layoutId={`${boardId}-tile-${token}`}
                  transition={{ type: "spring", stiffness: 520, damping: 34, mass: 0.7 }}
                  className="w-full"
                >
                  <button
                    type="button"
                    draggable
                    aria-grabbed={grabbedIdx === idx}
                    aria-label={
                      locale === "tr"
                        ? `${token} taşı, ${idx + 1}. sıra`
                        : `Tile ${token}, slot ${idx + 1}`
                    }
                    onDragStart={() => {
                      setDragIdx(idx);
                      setSelectedIdx(null);
                    }}
                    onDragEnd={() => {
                      setDragIdx(null);
                      setHoverDropIdx(null);
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setHoverDropIdx(idx);
                    }}
                    onDragLeave={() => setHoverDropIdx((cur) => (cur === idx ? null : cur))}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (dragIdx !== null) swapPositions(dragIdx, idx);
                      setDragIdx(null);
                      setHoverDropIdx(null);
                    }}
                    onClick={() => handleTileClick(idx)}
                    onKeyDown={(e) => handleTileKeyDown(e, idx)}
                    className={`flex aspect-square w-full cursor-grab items-center justify-center rounded-2xl border font-display font-extrabold transition-colors duration-150 active:translate-y-0.5 active:cursor-grabbing ${
                      compact ? "text-lg" : "text-2xl"
                    } ${
                      allSatisfied
                        ? "border-[#22B34B] bg-[#29CC57]/15 text-[#137A30] shadow-[0_3px_0_#1B8F3C] dark:border-[#29CC57] dark:text-[#4AE073]"
                        : isSelected
                          ? "border-[#1D4ED8] bg-blue-50 text-[#1D4ED8] shadow-[0_3px_0_#172E83] ring-2 ring-[#1D4ED8]/30 dark:border-[#6B77E8] dark:bg-[#5E6AD2]/20 dark:text-white"
                          : isDropTarget
                            ? "scale-[1.04] border-dashed border-[#1D4ED8] bg-blue-50/70 text-[#1D4ED8] dark:border-[#6B77E8] dark:bg-[#5E6AD2]/15"
                            : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[0_3px_0_var(--border-strong)] hover:-translate-y-0.5 hover:border-[#1D4ED8]/60"
                    }`}
                  >
                    {token}
                  </button>
                </motion.div>
              </div>
            );
          })}
        </div>
      </LayoutGroup>

      {/* Live Constraint-Check Pills */}
      <div className="mt-4 flex flex-wrap items-center justify-center gap-1.5">
        {checks.map(({ constraint, ok }, idx) => (
          <span
            key={idx}
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
              ok
                ? "border-[#29CC57]/40 bg-[#29CC57]/12 text-[#158034] dark:text-[#4AE073]"
                : "border-rose-300/70 bg-rose-50/80 text-rose-700 dark:border-rose-500/40 dark:bg-rose-950/35 dark:text-rose-300"
            }`}
          >
            {ok ? (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <XCircle className="h-3.5 w-3.5 shrink-0" />
            )}
            <span>{locale === "tr" ? constraint.labelTr : constraint.labelEn}</span>
          </span>
        ))}
      </div>

      {allSatisfied && (
        <div className="animate-zeka-pop mt-3 text-center text-xs font-extrabold text-[#158034] dark:text-[#4AE073]">
          {locale === "tr"
            ? `Tüm kısıtlar sağlandı! Sıralama: ${order.join(" → ")}`
            : `All constraints satisfied! Order: ${order.join(" → ")}`}
        </div>
      )}

      {/* Live region for keyboard reordering announcements */}
      <div aria-live="polite" className="sr-only">
        {announcement}
      </div>
    </div>
  );
};
