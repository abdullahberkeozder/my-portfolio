import React, { useCallback, useEffect, useRef, useState } from "react";
import { Flame, Lightbulb, Play, RotateCcw, Sparkles, CheckCircle2, XCircle, Clock } from "lucide-react";
import type { CognitiveCategory, Locale, PublicQuestionPayload, UserRole } from "@zekalab/shared";
import { api } from "../lib/api";
import { CATEGORY_META, UI_TEXT } from "../lib/i18n";
import { RavenMatrixSvg } from "../components/RavenMatrixSvg";

interface ArenaViewProps {
  role: UserRole;
  locale: Locale;
  onSessionFinished: () => void;
}

const QUESTION_DURATION_SEC = 45;

export const ArenaView: React.FC<ArenaViewProps> = ({ role, locale, onSessionFinished }) => {
  const t = UI_TEXT[locale];
  const [selectedCat, setSelectedCat] = useState<CognitiveCategory | "all">("all");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState(typeof navigator !== "undefined" ? !navigator.onLine : false);

  const [sessionId, setSessionId] = useState<string | null>(null);
  const [questions, setQuestions] = useState<PublicQuestionPayload[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(QUESTION_DURATION_SEC);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);

  const [hints, setHints] = useState<Array<{ level: number; text: string }>>([]);
  const [eliminatedIndices, setEliminatedIndices] = useState<number[]>([]);
  const [answerFeedback, setAnswerFeedback] = useState<{
    isCorrect: boolean;
    correctOptionIndex: number;
    awardedPoints: number;
    explanation: { tr: string; en: string };
  } | null>(null);

  const [summary, setSummary] = useState<{
    totalScore: number;
    totalAnswered: number;
    totalCorrect: number;
    accuracyPct: number;
    maxStreak: number;
    eloBefore: number;
    eloAfter: number;
    eloDelta: number;
  } | null>(null);

  const questionStartRef = useRef<number>(Date.now());
  const currentQuestion = questions[currentIdx] ?? null;

  // Offline / reconnect detection
  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  // Recover active session on browser refresh & reset cleanly if Demo Role changes
  useEffect(() => {
    let cancelled = false;
    const storageKey = `zekalab_active_session_${role}`;
    const savedId = sessionStorage.getItem(storageKey);

    setSessionId(null);
    setQuestions([]);
    setSummary(null);
    setError(null);

    if (!savedId) return;
    void api
      .getSession(role, savedId)
      .then((rec) => {
        if (cancelled) return;
        if (rec.status !== "active" || rec.remainingMs <= 0) {
          sessionStorage.removeItem(storageKey);
          return;
        }
        const nextIdx = Math.min(rec.answered.length, Math.max(0, rec.questions.length - 1));
        setSessionId(rec.sessionId);
        setQuestions(rec.questions);
        setCurrentIdx(nextIdx);
        setScore(rec.totalScore);
        setStreak(rec.maxStreak);
        setSecondsLeft(Math.min(QUESTION_DURATION_SEC, Math.ceil(rec.remainingMs / 1000)));
        questionStartRef.current = Date.now();
      })
      .catch(() => {
        sessionStorage.removeItem(storageKey);
      });

    return () => {
      cancelled = true;
    };
  }, [role]);

  const startNewSession = async () => {
    setLoading(true);
    setError(null);
    setSummary(null);
    try {
      const res = await api.startSession(role, {
        mode: selectedCat === "all" ? "adaptive" : "category_drill",
        categoryFilter: selectedCat === "all" ? undefined : selectedCat,
        questionCount: selectedCat === "all" ? 5 : 3,
      });
      setSessionId(res.sessionId);
      sessionStorage.setItem(`zekalab_active_session_${role}`, res.sessionId);
      setQuestions(res.questions);
      setCurrentIdx(0);
      setSelectedOption(null);
      setAnswerFeedback(null);
      setHints([]);
      setEliminatedIndices([]);
      setScore(0);
      setStreak(0);
      setSecondsLeft(QUESTION_DURATION_SEC);
      questionStartRef.current = Date.now();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to start session");
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = useCallback(
    async (forcedTimeout = false) => {
      if (!sessionId || !currentQuestion || answerFeedback || loading) return;
      const choice = forcedTimeout ? selectedOption : selectedOption;
      if (!forcedTimeout && choice === null) return;

      setLoading(true);
      try {
        const responseMs = Math.max(500, Date.now() - questionStartRef.current);
        const res = await api.submitAnswer(role, sessionId, {
          questionVersionId: currentQuestion.questionVersionId,
          submittedOptionIndex: choice,
          responseMs,
        });
        setAnswerFeedback({
          isCorrect: res.isCorrect,
          correctOptionIndex: res.correctOptionIndex,
          awardedPoints: res.awardedPoints,
          explanation: res.explanation,
        });
        setScore(res.totalScore);
        setStreak(res.streak);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to submit answer");
      } finally {
        setLoading(false);
      }
    },
    [sessionId, currentQuestion, answerFeedback, loading, selectedOption, role]
  );

  const handleRequestHint = useCallback(async () => {
    if (!sessionId || !currentQuestion || answerFeedback || hints.length >= 2) return;
    try {
      const res = await api.requestHint(role, sessionId, currentQuestion.questionVersionId, locale);
      setHints((prev) => [...prev, { level: res.hintLevel, text: res.hintText }]);
      if (res.eliminatedOptionIndex !== null) {
        setEliminatedIndices((prev) => [...prev, res.eliminatedOptionIndex!]);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Hint unavailable");
    }
  }, [sessionId, currentQuestion, answerFeedback, hints.length, role, locale]);

  const handleNextOrFinish = useCallback(async () => {
    if (!sessionId) return;
    if (currentIdx + 1 < questions.length) {
      setCurrentIdx((i) => i + 1);
      setSelectedOption(null);
      setAnswerFeedback(null);
      setHints([]);
      setEliminatedIndices([]);
      setSecondsLeft(QUESTION_DURATION_SEC);
      questionStartRef.current = Date.now();
      return;
    }

    setLoading(true);
    try {
      const fin = await api.finishSession(role, sessionId);
      setSummary(fin);
      setSessionId(null);
      sessionStorage.removeItem(`zekalab_active_session_${role}`);
      onSessionFinished();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to finish session");
    } finally {
      setLoading(false);
    }
  }, [sessionId, currentIdx, questions.length, role, onSessionFinished]);

  // Countdown timer (pauses cleanly while offline)
  useEffect(() => {
    if (!sessionId || answerFeedback || isOffline) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          void handleSubmit(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [sessionId, answerFeedback, currentIdx, handleSubmit]);

  // Keyboard-first quiz UX: 1-4 select, H hint, Enter submit/advance
  useEffect(() => {
    if (!sessionId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (!answerFeedback && ["1", "2", "3", "4"].includes(e.key)) {
        const idx = Number(e.key) - 1;
        if (!eliminatedIndices.includes(idx)) setSelectedOption(idx);
      } else if (e.key.toLowerCase() === "h" && !answerFeedback) {
        void handleRequestHint();
      } else if (e.key === "Enter") {
        if (answerFeedback) void handleNextOrFinish();
        else if (selectedOption !== null) void handleSubmit(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [sessionId, answerFeedback, eliminatedIndices, selectedOption, handleRequestHint, handleSubmit, handleNextOrFinish]);

  // 1. Summary Screen
  if (summary) {
    return (
      <div className="mx-auto max-w-[720px] rounded-2xl border border-[#E4E8EE] bg-white p-8 shadow-sm dark:border-[#27323F] dark:bg-[#182028]">
        <div className="flex items-center gap-3">
          <Sparkles className="h-7 w-7 text-amber-500" />
          <h2 className="text-2xl font-bold">{t.sessionComplete}</h2>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div className="rounded-xl border border-[#E4E8EE] bg-[#F8F9FA] p-4 dark:border-[#27323F] dark:bg-[#0F1419]">
            <div className="text-xs text-[#5B6472] dark:text-[#9CA3AF]">{t.totalScore}</div>
            <div className="tabular-nums mt-1 text-2xl font-bold">{summary.totalScore}</div>
          </div>
          <div className="rounded-xl border border-[#E4E8EE] bg-[#F8F9FA] p-4 dark:border-[#27323F] dark:bg-[#0F1419]">
            <div className="text-xs text-[#5B6472] dark:text-[#9CA3AF]">{t.accuracy}</div>
            <div className="tabular-nums mt-1 text-2xl font-bold">{summary.accuracyPct}%</div>
          </div>
          <div className="rounded-xl border border-[#E4E8EE] bg-[#F8F9FA] p-4 dark:border-[#27323F] dark:bg-[#0F1419]">
            <div className="text-xs text-[#5B6472] dark:text-[#9CA3AF]">{t.eloDelta}</div>
            <div
              className={`tabular-nums mt-1 text-2xl font-bold ${
                summary.eloDelta >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600"
              }`}
            >
              {summary.eloDelta >= 0 ? `+${summary.eloDelta}` : summary.eloDelta}
            </div>
            <div className="tabular-nums text-xs text-[#5B6472] dark:text-[#9CA3AF]">
              {summary.eloBefore} → {summary.eloAfter}
            </div>
          </div>
          <div className="rounded-xl border border-[#E4E8EE] bg-[#F8F9FA] p-4 dark:border-[#27323F] dark:bg-[#0F1419]">
            <div className="text-xs text-[#5B6472] dark:text-[#9CA3AF]">{t.maxStreak}</div>
            <div className="tabular-nums mt-1 text-2xl font-bold text-amber-600">{summary.maxStreak}</div>
          </div>
        </div>

        <button
          onClick={() => setSummary(null)}
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#1D4ED8] px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-700"
        >
          <RotateCcw className="h-4 w-4" />
          {t.playAgain}
        </button>
      </div>
    );
  }

  // 2. Pre-Session Hero & Category Picker
  if (!sessionId || !currentQuestion) {
    return (
      <div className="mx-auto max-w-[780px] space-y-6">
        <div className="rounded-2xl border border-[#E4E8EE] bg-white p-8 shadow-sm dark:border-[#27323F] dark:bg-[#182028]">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
            <Sparkles className="h-3.5 w-3.5" />
            Glicko-2 · Firebase · PostgreSQL · LangGraph
          </span>
          <h1 className="mt-4 text-3xl font-extrabold tracking-tight sm:text-4xl">{t.heroTitle}</h1>
          <p className="mt-3 text-base leading-relaxed text-[#5B6472] dark:text-[#9CA3AF]">{t.heroDesc}</p>

          <div className="mt-6 flex flex-wrap gap-2">
            {(["all", "logic", "numeric", "verbal", "spatial"] as const).map((cat) => {
              const active = selectedCat === cat;
              return (
                <button
                  key={cat}
                  onClick={() => setSelectedCat(cat)}
                  className={`rounded-lg border px-3.5 py-2 text-sm font-medium transition ${
                    active
                      ? "border-[#1D4ED8] bg-[#1D4ED8] text-white"
                      : "border-[#E4E8EE] bg-[#F8F9FA] text-[#111827] hover:border-blue-300 dark:border-[#27323F] dark:bg-[#0F1419] dark:text-[#F3F4F6]"
                  }`}
                >
                  {cat === "all" ? t.allCategories : CATEGORY_META[cat][locale]}
                </button>
              );
            })}
          </div>

          {error && (
            <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
              {error}
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center gap-4">
            <button
              onClick={startNewSession}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-xl bg-[#1D4ED8] px-6 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-60"
            >
              <Play className="h-4 w-4 fill-current" />
              {t.startAdaptive}
            </button>
            <span className="text-xs text-[#5B6472] dark:text-[#9CA3AF]">{t.keyboardHint}</span>
          </div>
        </div>
      </div>
    );
  }

  // 3. Active Keyboard-First Quiz Stage
  const catMeta = CATEGORY_META[currentQuestion.category];
  const timerPct = Math.max(0, (secondsLeft / QUESTION_DURATION_SEC) * 100);
  const timerBarColor =
    secondsLeft <= 8 ? "bg-rose-600" : secondsLeft <= 15 ? "bg-amber-500" : "bg-[#1D4ED8]";

  return (
    <div className="mx-auto max-w-[720px] space-y-4">
      {isOffline && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
          {locale === "tr"
            ? "Bağlantı kesildi — sayaç duraklatıldı, yeniden bağlanıldığında devam edecek."
            : "Connection lost — timer paused until reconnected."}
        </div>
      )}
      {/* Top Progress & Telemetry Bar */}
      <div className="flex items-center justify-between rounded-xl border border-[#E4E8EE] bg-white px-4 py-3 dark:border-[#27323F] dark:bg-[#182028]">
        <div className="flex items-center gap-3">
          <span className="tabular-nums text-sm font-semibold">
            {currentIdx + 1} / {questions.length}
          </span>
          <span className={`rounded-md px-2.5 py-0.5 text-xs font-semibold ${catMeta.bg}`}>
            {catMeta[locale]}
          </span>
          <span className="tabular-nums text-xs text-[#5B6472] dark:text-[#9CA3AF]">
            Elo {currentQuestion.difficultyRating}
          </span>
        </div>

        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1 text-sm font-semibold text-amber-600">
            <Flame className="h-4 w-4" />
            <span className="tabular-nums">{streak}</span>
          </div>
          <div className="tabular-nums text-sm font-semibold">{score} pts</div>
          <div
            className={`flex items-center gap-1 text-sm font-bold ${
              secondsLeft <= 8 ? "text-rose-600" : secondsLeft <= 15 ? "text-amber-600" : ""
            }`}
          >
            <Clock className="h-4 w-4" />
            <span className="tabular-nums">{secondsLeft}s</span>
          </div>
        </div>
      </div>

      {/* Smooth Timer Progress Bar */}
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E4E8EE] dark:bg-[#27323F]">
        <div
          className={`h-full transition-all duration-700 ${timerBarColor}`}
          style={{ width: `${timerPct}%` }}
        />
      </div>

      {/* Question Card */}
      <div className="rounded-2xl border border-[#E4E8EE] bg-white p-6 shadow-sm dark:border-[#27323F] dark:bg-[#182028]">
        <p className="text-lg font-medium leading-relaxed">{currentQuestion.prompt[locale]}</p>

        {currentQuestion.visualSpec && <RavenMatrixSvg spec={currentQuestion.visualSpec} />}

        {/* Socratic Hints */}
        {hints.length > 0 && (
          <div className="mt-4 space-y-2">
            {hints.map((h) => (
              <div
                key={h.level}
                className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200"
              >
                <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <div>
                  <span className="font-mono text-xs font-bold uppercase">
                    Socratic Hint L{h.level}:{" "}
                  </span>
                  {h.text}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* 4 Options */}
        <div className="mt-5 grid gap-3">
          {currentQuestion.options.map((opt, idx) => {
            const isEliminated = eliminatedIndices.includes(idx);
            const isSelected = selectedOption === idx;
            const isCorrectOpt = answerFeedback && answerFeedback.correctOptionIndex === idx;
            const isWrongSelected =
              answerFeedback && isSelected && answerFeedback.correctOptionIndex !== idx;

            let cardStyle =
              "border-[#E4E8EE] bg-[#F8F9FA] hover:border-blue-400 dark:border-[#27323F] dark:bg-[#0F1419]";
            if (isCorrectOpt) {
              cardStyle =
                "border-emerald-500 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200";
            } else if (isWrongSelected) {
              cardStyle = "border-rose-500 bg-rose-50 text-rose-900 dark:bg-rose-950/50 dark:text-rose-200";
            } else if (isSelected) {
              cardStyle =
                "border-[#1D4ED8] bg-blue-50/70 ring-1 ring-[#1D4ED8] dark:bg-blue-950/40";
            }

            return (
              <button
                key={idx}
                disabled={Boolean(answerFeedback) || isEliminated}
                onClick={() => setSelectedOption(idx)}
                className={`flex min-h-[52px] items-center justify-between rounded-xl border px-4 py-3 text-left text-sm font-medium transition ${cardStyle} ${
                  isEliminated ? "opacity-40 line-through" : ""
                }`}
              >
                <div className="flex items-center gap-3">
                  <kbd className="rounded border border-[#D1D5DB] bg-white px-2 py-0.5 font-mono text-xs font-semibold text-[#5B6472] dark:border-[#374151] dark:bg-[#182028] dark:text-[#9CA3AF]">
                    {idx + 1}
                  </kbd>
                  <span>{opt[locale]}</span>
                </div>
                {isCorrectOpt && <CheckCircle2 className="h-5 w-5 text-emerald-600" />}
                {isWrongSelected && <XCircle className="h-5 w-5 text-rose-600" />}
              </button>
            );
          })}
        </div>

        {/* Post-Answer Explanation */}
        {answerFeedback && (
          <div className="mt-4 rounded-xl border border-[#E4E8EE] bg-[#F8F9FA] p-4 text-sm dark:border-[#27323F] dark:bg-[#0F1419]">
            <div className="flex items-center justify-between font-semibold">
              <span className={answerFeedback.isCorrect ? "text-emerald-600" : "text-rose-600"}>
                {answerFeedback.isCorrect ? `+${answerFeedback.awardedPoints} pts` : "0 pts"}
              </span>
            </div>
            <p className="mt-1.5 text-[#5B6472] dark:text-[#9CA3AF]">
              {answerFeedback.explanation[locale]}
            </p>
          </div>
        )}

        {/* Action Bar */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <button
            onClick={() => void handleRequestHint()}
            disabled={Boolean(answerFeedback) || hints.length >= 2}
            className="inline-flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-800 transition hover:bg-amber-100 disabled:opacity-40 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
          >
            <Lightbulb className="h-4 w-4" />
            {t.hintBtn} ({2 - hints.length})
            <kbd className="ml-1 rounded bg-white/80 px-1.5 py-0.5 font-mono text-[10px] dark:bg-black/30">
              H
            </kbd>
          </button>

          {!answerFeedback ? (
            <button
              onClick={() => void handleSubmit(false)}
              disabled={selectedOption === null || loading}
              className="inline-flex items-center gap-2 rounded-xl bg-[#1D4ED8] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:opacity-40"
            >
              {t.submitBtn}
              <kbd className="rounded bg-white/20 px-1.5 py-0.5 font-mono text-[10px]">↵</kbd>
            </button>
          ) : (
            <button
              onClick={() => void handleNextOrFinish()}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700"
            >
              {currentIdx + 1 < questions.length ? t.nextBtn : t.finishBtn}
              <kbd className="rounded bg-white/20 px-1.5 py-0.5 font-mono text-[10px]">↵</kbd>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
