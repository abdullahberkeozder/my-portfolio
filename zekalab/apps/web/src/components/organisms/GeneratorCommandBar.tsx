import React from "react";
import { RefreshCw } from "lucide-react";
import type { CognitiveCategory, Locale } from "@zekalab/shared";
import { CATEGORY_META, UI_TEXT } from "../../lib/i18n";
import {
  ThinkingPhasePill,
  ZekaButton,
  ZekaSelect,
  ZekaSwitch,
  ZekaTextField,
} from "../atoms";

export interface GeneratorCommandBarProps {
  category: CognitiveCategory;
  onCategoryChange: (c: CognitiveCategory) => void;
  difficulty: number;
  onDifficultyChange: (d: number) => void;
  simulateRetry: boolean;
  onSimulateRetryChange: (v: boolean) => void;
  interactiveMode: boolean;
  onInteractiveModeChange: (v: boolean) => void;
  generating: boolean;
  activePhaseLabel?: string | null;
  onGenerate: () => void;
  locale: Locale;
}

export const GeneratorCommandBar: React.FC<GeneratorCommandBarProps> = ({
  category,
  onCategoryChange,
  difficulty,
  onDifficultyChange,
  simulateRetry,
  onSimulateRetryChange,
  interactiveMode,
  onInteractiveModeChange,
  generating,
  activePhaseLabel,
  onGenerate,
  locale,
}) => {
  const t = UI_TEXT[locale];

  return (
    <div className="flex flex-wrap items-center gap-2.5 border-b border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-4 py-3">
      <ZekaSelect<CognitiveCategory>
        value={category}
        onChange={onCategoryChange}
        ariaLabel={locale === "tr" ? "Kategori" : "Category"}
        options={(["logic", "numeric", "verbal", "spatial"] as const).map((c) => ({
          value: c,
          label: CATEGORY_META[c][locale],
          dotColor: CATEGORY_META[c].color,
        }))}
      />

      <div className="flex items-center">
        <ZekaTextField
          type="number"
          value={difficulty}
          onChange={(e) => onDifficultyChange(Number(e.target.value))}
          inputProps={{
            min: 900,
            max: 2000,
            step: 50,
            "aria-label": locale === "tr" ? "Hedef Elo" : "Target Elo",
          }}
          sx={{
            width: 96,
            "& .MuiInputBase-input": {
              fontFamily: '"JetBrains Mono", ui-monospace, monospace',
              fontVariantNumeric: "tabular-nums",
              fontWeight: 600,
            },
          }}
        />
      </div>

      <ZekaSwitch
        checked={simulateRetry}
        onChange={onSimulateRetryChange}
        label={t.simulateRetry}
        accent="amber"
      />

      <ZekaSwitch
        checked={interactiveMode}
        onChange={onInteractiveModeChange}
        label={locale === "tr" ? "Neuro-Symbolic Kısıt Tahtası" : "Neuro-Symbolic Ordering"}
        accent="indigo"
      />

      <ThinkingPhasePill
        active={generating}
        label={
          activePhaseLabel
            ? `${activePhaseLabel}...`
            : locale === "tr"
              ? "LangGraph çalışıyor..."
              : "Running blind solver..."
        }
      />

      <ZekaButton
        tone="primary"
        onClick={onGenerate}
        disabled={generating}
        sx={{ ml: "auto" }}
      >
        <RefreshCw className={`h-3.5 w-3.5 ${generating ? "animate-spin" : ""}`} />
        {t.generateBtn}
      </ZekaButton>
    </div>
  );
};
