import React, { useEffect, useState } from "react";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import { X } from "lucide-react";
import type { CognitiveCategory, Locale } from "@zekalab/shared";
import { CATEGORY_META } from "../../lib/i18n";
import { ZekaButton, ZekaTextField } from "../atoms";
import { BilingualTabs } from "../molecules/BilingualTabs";

export interface EditableDraft {
  questionId: string;
  category: CognitiveCategory;
  difficultyRating: number;
  promptTr: string;
  promptEn: string;
  optionsTr: [string, string, string, string];
  optionsEn: [string, string, string, string];
  correctOptionIndex: number;
  explanationTr: string;
  explanationEn: string;
}

export interface DraftEditorDialogProps {
  draft: EditableDraft | null;
  locale: Locale;
  saving: boolean;
  error: string | null;
  onChange: (next: EditableDraft) => void;
  onClose: () => void;
  onSave: (andPublish: boolean) => void;
}

const OPTION_LETTERS = ["A", "B", "C", "D"] as const;

export const DraftEditorDialog: React.FC<DraftEditorDialogProps> = ({
  draft,
  locale,
  saving,
  error,
  onChange,
  onClose,
  onSave,
}) => {
  const [langTab, setLangTab] = useState<"tr" | "en">(locale);
  const questionId = draft?.questionId ?? null;

  useEffect(() => {
    if (questionId) {
      setLangTab(locale);
    }
  }, [questionId, locale]);

  const isTr = langTab === "tr";
  const categoryMeta = draft ? CATEGORY_META[draft.category] : null;

  const updateOption = (index: number, value: string) => {
    if (!draft) return;
    if (isTr) {
      const nextOptions = [...draft.optionsTr] as [string, string, string, string];
      nextOptions[index] = value;
      onChange({ ...draft, optionsTr: nextOptions });
    } else {
      const nextOptions = [...draft.optionsEn] as [string, string, string, string];
      nextOptions[index] = value;
      onChange({ ...draft, optionsEn: nextOptions });
    }
  };

  const handleDifficultyChange = (raw: string) => {
    if (!draft) return;
    const parsed = Number(raw);
    onChange({
      ...draft,
      difficultyRating: Number.isFinite(parsed) ? parsed : draft.difficultyRating,
    });
  };

  return (
    <Dialog
      open={Boolean(draft)}
      onClose={() => {
        if (!saving) onClose();
      }}
      maxWidth="md"
      fullWidth
      aria-labelledby="hitl-draft-editor-title"
      slotProps={{
        paper: {
          elevation: 0,
          sx: {
            backgroundImage: "none",
            bgcolor: "background.paper",
            border: "1px solid",
            borderColor: "divider",
          },
        },
      }}
    >
      <DialogTitle
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 2,
          py: 1.5,
          px: 2.5,
        }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            id="hitl-draft-editor-title"
            className="text-sm font-semibold tracking-tight truncate"
          >
            {locale === "tr" ? "HITL Taslak Düzenleyici" : "HITL Draft Editor"}
          </span>
          {categoryMeta && (
            <span
              className={`shrink-0 rounded px-2 py-0.5 font-mono text-[11px] font-medium ${categoryMeta.bg}`}
            >
              {locale === "tr" ? categoryMeta.tr : categoryMeta.en}
            </span>
          )}
        </div>
        <ZekaButton
          tone="ghost"
          disabled={saving}
          onClick={onClose}
          aria-label={locale === "tr" ? "Kapat" : "Close"}
          sx={{ minWidth: 32, px: 0.75 }}
        >
          <X size={16} aria-hidden="true" />
        </ZekaButton>
      </DialogTitle>

      <DialogContent
        dividers
        sx={{
          borderColor: "divider",
          display: "flex",
          flexDirection: "column",
          gap: 2.5,
          p: 2.5,
        }}
      >
        {error && (
          <div
            role="alert"
            className="rounded-lg bg-red-500/10 px-3 py-2 text-xs font-medium text-red-600 dark:text-red-400"
          >
            {error}
          </div>
        )}

        {draft && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <BilingualTabs
                value={langTab}
                onChange={setLangTab}
                ariaLabel={locale === "tr" ? "Düzenleme Dili" : "Editing Language"}
              />
              <ZekaTextField
                id="hitl-difficulty-elo"
                type="number"
                label={locale === "tr" ? "Zorluk Elo" : "Difficulty Elo"}
                value={draft.difficultyRating}
                onChange={(e) => handleDifficultyChange(e.target.value)}
                disabled={saving}
                slotProps={{
                  htmlInput: { min: 800, max: 2200, step: 25 },
                }}
                sx={{ width: 148 }}
              />
            </div>

            <ZekaTextField
              id="hitl-prompt-input"
              multiline
              minRows={3}
              fullWidth
              label={
                isTr
                  ? "Soru Kökü (TR)"
                  : "Question Stem (EN)"
              }
              value={isTr ? draft.promptTr : draft.promptEn}
              onChange={(e) =>
                onChange(
                  isTr
                    ? { ...draft, promptTr: e.target.value }
                    : { ...draft, promptEn: e.target.value },
                )
              }
              disabled={saving}
            />

            <fieldset className="flex flex-col gap-2" disabled={saving}>
              <legend className="text-xs font-medium text-[var(--text-secondary)] mb-1">
                {locale === "tr"
                  ? "Seçenekler (doğru yanıtı işaretleyin)"
                  : "Options (select the canonical answer)"}
              </legend>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {OPTION_LETTERS.map((letter, idx) => {
                  const isCanonical = draft.correctOptionIndex === idx;
                  const value = isTr ? draft.optionsTr[idx] : draft.optionsEn[idx];
                  return (
                    <label
                      key={letter}
                      className={`flex items-center gap-2.5 rounded-lg px-3 py-2 transition-colors ${
                        isCanonical
                          ? "bg-emerald-500/10 ring-1 ring-emerald-500/40"
                          : "bg-[var(--bg-surface-elevated)]"
                      }`}
                    >
                      <input
                        type="radio"
                        name="canonical-option"
                        checked={isCanonical}
                        onChange={() =>
                          onChange({ ...draft, correctOptionIndex: idx })
                        }
                        disabled={saving}
                        className="h-3.5 w-3.5 shrink-0 accent-[#16A34A] cursor-pointer"
                        aria-label={
                          locale === "tr"
                            ? `Seçenek ${letter} doğru yanıt`
                            : `Option ${letter} canonical answer`
                        }
                      />
                      <span
                        className={`shrink-0 font-mono text-xs font-semibold ${
                          isCanonical
                            ? "text-[#16A34A] dark:text-[#22C55E]"
                            : "text-[var(--text-secondary)]"
                        }`}
                      >
                        {letter}
                      </span>
                      <input
                        type="text"
                        value={value}
                        onChange={(e) => updateOption(idx, e.target.value)}
                        disabled={saving}
                        aria-label={
                          isTr
                            ? `Seçenek ${letter} (TR)`
                            : `Option ${letter} (EN)`
                        }
                        className="w-full min-w-0 bg-transparent text-xs text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]"
                      />
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <ZekaTextField
              id="hitl-explanation-input"
              multiline
              minRows={2}
              fullWidth
              label={
                isTr
                  ? "Çözüm Açıklaması (TR)"
                  : "Explanation (EN)"
              }
              value={isTr ? draft.explanationTr : draft.explanationEn}
              onChange={(e) =>
                onChange(
                  isTr
                    ? { ...draft, explanationTr: e.target.value }
                    : { ...draft, explanationEn: e.target.value },
                )
              }
              disabled={saving}
            />
          </>
        )}
      </DialogContent>

      <DialogActions
        sx={{
          justifyContent: "space-between",
          gap: 1.5,
          px: 2.5,
          py: 1.5,
          flexWrap: "wrap",
        }}
      >
        <span className="font-mono text-[11px] text-[var(--text-secondary)]">
          Esc
        </span>
        <div className="flex items-center gap-2">
          <ZekaButton tone="secondary" disabled={saving} onClick={onClose}>
            {locale === "tr" ? "İptal" : "Cancel"}
          </ZekaButton>
          <ZekaButton
            tone="primary"
            disabled={saving}
            onClick={() => onSave(false)}
          >
            {locale === "tr" ? "Değişiklikleri Kaydet" : "Save Changes"}
          </ZekaButton>
          <ZekaButton
            tone="emerald"
            disabled={saving}
            onClick={() => onSave(true)}
          >
            {locale === "tr" ? "Kaydet & Yayınla" : "Save & Publish"}
          </ZekaButton>
        </div>
      </DialogActions>
    </Dialog>
  );
};
