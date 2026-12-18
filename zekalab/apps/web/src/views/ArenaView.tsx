import React, { useCallback, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  BookOpen,
  Brain,
  CheckCircle2,
  Flame,
  Grid3x3,
  Layers,
  Lightbulb,
  Play,
  RotateCcw,
  Sigma,
  Sparkles,
  Trophy,
  WifiOff,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import type {
  AnalogyBridgeSpec,
  CognitiveCategory,
  FunctionMachineSpec,
  Locale,
  OrderingSlotsSpec,
  PublicQuestionPayload,
  SessionQuestionReviewItem,
  UserRole,
} from "@zekalab/shared";
import { api } from "../lib/api";
import { CATEGORY_META, UI_TEXT } from "../lib/i18n";
import { playCelebrate, playClick, playCorrect, playHint, playWrong } from "../lib/sound";
import { parseRavenOptionCell, RavenMatrixSvg } from "../components/RavenMatrixSvg";
import { ConfettiBurst } from "../components/ConfettiBurst";
import { EloTierBadge, ProgressRing } from "../components/UiPrimitives";
import { useToast } from "../components/ToastProvider";
import { DailyQuestsBar } from "../components/DailyQuestsBar";
import { SessionReviewChart } from "../components/SessionReviewChart";
import { InteractiveOrderingBoard } from "../components/InteractiveOrderingBoard";
import { FunctionMachineBoard } from "../components/FunctionMachineBoard";
import { AnalogyBridgeBoard } from "../components/AnalogyBridgeBoard";

interface ArenaViewProps {
  role: UserRole;
  locale: Locale;
  quickLaunch?: { category: CognitiveCategory | "all"; nonce: number } | null;
  onSessionFinished: () => void;
}

const QUESTION_DURATION_SEC = 45;

const PREVIEW_RAVEN_SPEC: Record<string, unknown> = {
  type: "raven_3x3",
  rule: "ROT +45° · DOTS +1",
  rows: [
    [
      { shape: "arrow", rot: 0, dots: 1, color: "#1D4ED8" },
      { shape: "arrow", rot: 45, dots: 2, color: "#1D4ED8" },
      { shape: "arrow", rot: 90, dots: 3, color: "#1D4ED8" },
    ],
    [
      { shape: "arrow", rot: 90, dots: 1, color: "#0D9488" },
      { shape: "arrow", rot: 135, dots: 2, color: "#0D9488" },
      { shape: "arrow", rot: 180, dots: 3, color: "#0D9488" },
    ],
    [
      { shape: "arrow", rot: 180, dots: 1, color: "#E11D48" },
      { shape: "arrow", rot: 225, dots: 2, color: "#E11D48" },
      null,
    ],
  ],
};

const PREVIEW_ORDERING_SPEC: OrderingSlotsSpec = {
  type: "ordering_slots",
  tokens: ["E", "F", "G", "H"],
  initialOrder: ["F", "H", "E", "G"],
  constraints: [
    { kind: "fixed", token: "G", position: 1, labelTr: "G 1. sırada", labelEn: "G is 1st" },
    { kind: "immediately_after", token: "H", target: "E", labelTr: "H, E'den hemen sonra", labelEn: "H right after E" },
    { kind: "immediately_after", token: "F", target: "H", labelTr: "F, H'den hemen sonra", labelEn: "F right after H" },
  ],
};

const PREVIEW_FUNCTION_SPEC: FunctionMachineSpec = {
  type: "function_machine",
  ruleKind: "pow2_minus_1",
  seedInputs: [1, 2, 3, 4, 5],
  targetInput: 6,
  hypotheses: [
    { id: "h1", formula: "2n + 1", labelTr: "Doğrusal artış", labelEn: "Linear growth", isCorrect: false },
    { id: "h2", formula: "2^(n+1) - 1", labelTr: "Üstel ikiye katlanan fark", labelEn: "Exponential doubling diff", isCorrect: true },
    { id: "h3", formula: "n² + 2", labelTr: "Karesel dizi", labelEn: "Quadratic growth", isCorrect: false },
  ],
};

const PREVIEW_ANALOGY_SPEC: AnalogyBridgeSpec = {
  type: "analogy_bridge",
  relationTr: "Ölçüm Aracı → Fiziksel Büyüklük",
  relationEn: "Instrument → Measured Quantity",
  pairs: [
    { id: "p1", leftTr: "Pusula", leftEn: "Compass", rightTr: "Yön", rightEn: "Direction" },
    { id: "p2", leftTr: "Termometre", leftEn: "Thermometer", rightTr: "Sıcaklık", rightEn: "Temperature" },
    { id: "p3", leftTr: "Kronometre", leftEn: "Stopwatch", rightTr: "Süre", rightEn: "Duration" },
    { id: "p4", leftTr: "Barometre", leftEn: "Barometer", rightTr: "Basınç", rightEn: "Pressure" },
  ],
};

const CATEGORY_CARDS: Array<{
  id: CognitiveCategory | "all";
  icon: LucideIcon;
  iconBg: string;
  activeBorder: string;
  subTr: string;
  subEn: string;
  count: number;
}> = [
  {
    id: "all",
    icon: Layers,
    iconBg: "bg-[#29CC57]/15 text-[#1B8F3C] dark:bg-[#29CC57]/20 dark:text-[#29CC57]",
    activeBorder:
      "border-[#22B34B] border-b-[#1B8F3C] bg-[#29CC57]/[0.07] dark:border-[#29CC57] dark:border-b-[#1B913C] dark:bg-[#29CC57]/10",
    subTr: "Karma Glicko-2 akışı",
    subEn: "Mixed Glicko-2 flow",
    count: 5,
  },
  {
    id: "logic",
    icon: Brain,
    iconBg: "bg-blue-500/15 text-blue-600 dark:bg-blue-500/20 dark:text-blue-400",
    activeBorder:
      "border-blue-500 border-b-blue-700 bg-blue-500/[0.06] dark:border-blue-400 dark:border-b-blue-600 dark:bg-blue-500/10",
    subTr: "Çıkarım ve önermeler",
    subEn: "Deduction & syllogisms",
    count: 3,
  },
  {
    id: "numeric",
    icon: Sigma,
    iconBg: "bg-teal-500/15 text-teal-600 dark:bg-teal-500/20 dark:text-teal-400",
    activeBorder:
      "border-teal-500 border-b-teal-700 bg-teal-500/[0.06] dark:border-teal-400 dark:border-b-teal-600 dark:bg-teal-500/10",
    subTr: "Örüntü ve sayı dizileri",
    subEn: "Sequences & patterns",
    count: 3,
  },
  {
    id: "verbal",
    icon: BookOpen,
    iconBg: "bg-amber-500/15 text-amber-600 dark:bg-amber-500/20 dark:text-amber-400",
    activeBorder:
      "border-amber-500 border-b-amber-700 bg-amber-500/[0.07] dark:border-amber-400 dark:border-b-amber-600 dark:bg-amber-500/10",
    subTr: "Analoji ve anlam bağı",
    subEn: "Analogies & semantics",
    count: 3,
  },
  {
    id: "spatial",
    icon: Grid3x3,
    iconBg: "bg-rose-500/15 text-rose-600 dark:bg-rose-500/20 dark:text-rose-400",
    activeBorder:
      "border-rose-500 border-b-rose-700 bg-rose-500/[0.06] dark:border-rose-400 dark:border-b-rose-600 dark:bg-rose-500/10",
    subTr: "Raven 3×3 matrisleri",
    subEn: "Raven 3×3 matrices",
    count: 3,
  },
];

const CircularTimer: React.FC<{ secondsLeft: number; duration: number; paused?: boolean }> = ({
  secondsLeft,
  duration,
  paused = false,
}) => {
  const size = 42;
  const strokeWidth = 3.5;
  const r = (size - strokeWidth) / 2;
  const circ = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(1, secondsLeft / duration));
  const offset = circ * (1 - pct);

  const isCritical = secondsLeft <= 8;
  const isWarning = secondsLeft <= 15 && !isCritical;
  const strokeColor = isCritical ? "#DC2626" : isWarning ? "#D97706" : "#1D4ED8";
  const textClass = isCritical
    ? "text-rose-600 dark:text-rose-400 animate-pulse"
    : isWarning
      ? "text-amber-600 dark:text-amber-400"
      : "text-[var(--text-primary)]";

  return (
    <div
      className={`relative inline-flex shrink-0 items-center justify-center ${paused ? "opacity-60" : ""}`}
      style={{ width: size, height: size }}
      aria-label={`${secondsLeft}s`}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className="text-black/[0.07] dark:text-white/[0.1]"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={offset}
          className="transition-all duration-500 ease-linear"
        />
      </svg>
      <span className={`tabular-nums absolute text-[11px] font-bold leading-none ${textClass}`}>
        {secondsLeft}s
      </span>
    </div>
  );
};

export const ArenaView: React.FC<ArenaViewProps> = ({ role, locale, quickLaunch, onSessionFinished }) => {
  const t = UI_TEXT[locale];
  const { toast } = useToast();
  const [selectedCat, setSelectedCat] = useState<CognitiveCategory | "all">("all");
  const [previewTab, setPreviewTab] = useState<"raven" | "ordering" | "function" | "analogy">("raven");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState(typeof navigator !== "undefined" ? !navigator.onLine : false);

  const analyticsQuery = useQuery({
    queryKey: ["analytics", role],
    queryFn: () => api.getMyAnalytics(role),
    staleTime: 30_000,
  });

  const [sessionId, setSessionId] = useState<string | null>(null);
  const [questions, setQuestions] = useState<PublicQuestionPayload[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [hoveredOptionIdx, setHoveredOptionIdx] = useState<number | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(QUESTION_DURATION_SEC);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [answerHistory, setAnswerHistory] = useState<Record<number, boolean>>({});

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
    questionReview: SessionQuestionReviewItem[];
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
    setAnswerHistory({});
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
        const restoredHistory: Record<number, boolean> = {};
        rec.answered.forEach((a, idx) => {
          restoredHistory[idx] = a.is_correct;
        });
        setSessionId(rec.sessionId);
        setQuestions(rec.questions);
        setCurrentIdx(nextIdx);
        setAnswerHistory(restoredHistory);
        setScore(rec.totalScore);
        setStreak(rec.maxStreak);
        setSecondsLeft(Math.min(QUESTION_DURATION_SEC, Math.ceil(rec.remainingMs / 1000)));
        questionStartRef.current = Date.now();
        toast({
          tone: "info",
          message:
            locale === "tr"
              ? `Aktif oturum kurtarıldı (Soru ${nextIdx + 1}/${rec.questions.length})`
              : `Active session restored (Question ${nextIdx + 1}/${rec.questions.length})`,
        });
      })
      .catch(() => {
        sessionStorage.removeItem(storageKey);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role]);

  const startSessionFor = useCallback(
    async (categoryToStart: CognitiveCategory | "all") => {
      setSelectedCat(categoryToStart);
      setLoading(true);
      setError(null);
      setSummary(null);
      try {
        const res = await api.startSession(role, {
          mode: categoryToStart === "all" ? "adaptive" : "category_drill",
          categoryFilter: categoryToStart === "all" ? undefined : categoryToStart,
          questionCount: categoryToStart === "all" ? 5 : 3,
        });
        playClick();
        setSessionId(res.sessionId);
        sessionStorage.setItem(`zekalab_active_session_${role}`, res.sessionId);
        setQuestions(res.questions);
        setCurrentIdx(0);
        setSelectedOption(null);
        setAnswerFeedback(null);
        setAnswerHistory({});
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
    },
    [role]
  );

  const startNewSession = () => void startSessionFor(selectedCat);

  const handledLaunchNonceRef = useRef<number | null>(null);
  useEffect(() => {
    if (!quickLaunch) return;
    if (handledLaunchNonceRef.current === quickLaunch.nonce) return;
    handledLaunchNonceRef.current = quickLaunch.nonce;
    void startSessionFor(quickLaunch.category);
  }, [quickLaunch, startSessionFor]);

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
        setAnswerHistory((prev) => ({ ...prev, [currentIdx]: res.isCorrect }));
        setScore(res.totalScore);
        setStreak(res.streak);
        if (res.isCorrect) playCorrect(res.streak);
        else playWrong();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to submit answer");
      } finally {
        setLoading(false);
      }
    },
    [sessionId, currentQuestion, answerFeedback, loading, selectedOption, role, currentIdx]
  );

  const handleRequestHint = useCallback(async () => {
    if (!sessionId || !currentQuestion || answerFeedback || hints.length >= 2) return;
    try {
      const res = await api.requestHint(role, sessionId, currentQuestion.questionVersionId, locale);
      playHint();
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
      setHoveredOptionIdx(null);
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
      playCelebrate();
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
  }, [sessionId, answerFeedback, isOffline, currentIdx, handleSubmit]);

  // Keyboard-first quiz UX: 1-4 select, H hint, Enter submit/advance (guarded against modifiers & modals)
  useEffect(() => {
    if (!sessionId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (!answerFeedback && ["1", "2", "3", "4"].includes(e.key)) {
        const idx = Number(e.key) - 1;
        if (!eliminatedIndices.includes(idx)) {
          playClick();
          setSelectedOption(idx);
        }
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

  // 1. Celebratory Summary Screen
  if (summary) {
    const positive = summary.eloDelta >= 0;
    const accuracyColor =
      summary.accuracyPct >= 75 ? "#29CC57" : summary.accuracyPct >= 45 ? "#D97706" : "#DC2626";

    return (
      <div className="mx-auto max-w-[780px] animate-zeka-pop">
        <ConfettiBurst active={Boolean(summary && (summary.eloDelta >= 0 || summary.accuracyPct >= 60))} />
        <div className="surface-card overflow-hidden bg-white shadow-sm dark:bg-[#141517]">
          {/* Celebratory Hero Band */}
          <div className="bg-editorial-grid relative border-b border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-6 py-8 text-center sm:px-10">
            <div className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl border border-b-4 border-amber-300 border-b-amber-500 bg-amber-50 text-amber-600 shadow-sm dark:border-amber-600/50 dark:border-b-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
              <Trophy className="h-7 w-7" />
            </div>

            <h2 className="mt-4 text-3xl font-extrabold tracking-tight text-[var(--text-primary)]">
              {t.sessionComplete}
            </h2>
            <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
              {locale === "tr"
                ? `${summary.totalAnswered} sorudan ${summary.totalCorrect} doğru · Glicko-2 derecelendirmen güncellendi`
                : `${summary.totalCorrect} of ${summary.totalAnswered} correct · Glicko-2 rating updated`}
            </p>

            {/* Big Animated Elo Delta Hero Pill */}
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <span
                className={`animate-zeka-pop inline-flex items-center gap-2 rounded-full border-2 px-5 py-2 font-mono text-xl font-extrabold tabular-nums shadow-sm ${
                  positive
                    ? "border-[#22B34B] bg-[#29CC57]/15 text-[#137A30] dark:border-[#29CC57] dark:text-[#4AE073]"
                    : "border-rose-400 bg-rose-500/12 text-rose-700 dark:border-rose-500 dark:text-rose-300"
                }`}
              >
                <Sparkles className="h-5 w-5" />
                {positive ? `+${summary.eloDelta}` : summary.eloDelta} ELO
              </span>
              <EloTierBadge elo={summary.eloAfter} locale={locale} />
            </div>
          </div>

          {/* 4 KPI Cards */}
          <div className="p-6 sm:p-8">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div className="surface-elevated flex flex-col items-center justify-center p-4 text-center">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  {t.totalScore}
                </div>
                <div className="tabular-nums mt-2 text-2xl font-extrabold text-[var(--text-primary)]">
                  {summary.totalScore}
                </div>
                <div className="mt-0.5 text-[11px] font-medium text-[var(--text-secondary)]">pts</div>
              </div>

              <div className="surface-elevated flex flex-col items-center justify-center p-4 text-center">
                <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  {t.accuracy}
                </div>
                <ProgressRing percent={summary.accuracyPct} color={accuracyColor} size={62} strokeWidth={6}>
                  <span className="tabular-nums text-xs font-extrabold text-[var(--text-primary)]">
                    {summary.accuracyPct}%
                  </span>
                </ProgressRing>
              </div>

              <div className="surface-elevated flex flex-col items-center justify-center p-4 text-center">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  {t.eloDelta}
                </div>
                <div className="tabular-nums mt-2 flex items-center gap-1.5 text-lg font-extrabold text-[var(--text-primary)]">
                  <span className="text-[var(--text-secondary)]">{summary.eloBefore}</span>
                  <ArrowRight className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                  <span className={positive ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}>
                    {summary.eloAfter}
                  </span>
                </div>
                <div
                  className={`tabular-nums mt-0.5 text-xs font-bold ${
                    positive ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
                  }`}
                >
                  {positive ? `+${summary.eloDelta}` : summary.eloDelta}
                </div>
              </div>

              <div className="surface-elevated flex flex-col items-center justify-center p-4 text-center">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  {t.maxStreak}
                </div>
                <div className="tabular-nums mt-2 flex items-center gap-1 text-2xl font-extrabold text-amber-600 dark:text-amber-400">
                  <Flame className="h-5 w-5 fill-current" />
                  {summary.maxStreak}
                </div>
                <div className="mt-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                  {locale === "tr" ? "üst üste" : "in a row"}
                </div>
              </div>
            </div>

            <SessionReviewChart
              items={summary.questionReview ?? []}
              eloBefore={summary.eloBefore}
              locale={locale}
            />

            <div className="mt-7 flex justify-center">
              <button
                onClick={() => setSummary(null)}
                className="btn-tactile btn-brilliant px-7 py-3.5 text-sm"
              >
                <RotateCcw className="h-4 w-4" />
                {t.playAgain}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 2. Pre-Session Split Editorial Hero & Category Mastery Cards
  if (!sessionId || !currentQuestion) {
    return (
      <div className="mx-auto max-w-[1040px]">
        <DailyQuestsBar
          quests={analyticsQuery.data?.dailyQuests ?? []}
          streakDays={analyticsQuery.data?.activeStreakDays ?? 0}
          locale={locale}
          onSelectCategory={(cat) => setSelectedCat(cat)}
        />
        <div className="surface-card overflow-hidden bg-white shadow-sm dark:bg-[#141517]">
          <div className="grid grid-cols-1 items-center gap-8 p-6 sm:p-9 lg:grid-cols-12 lg:gap-10">
            {/* Left Column: Editorial Hero + Tactile Category Cards + Primary CTA */}
            <div className="lg:col-span-7">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#22B34B]/30 bg-[#29CC57]/12 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#158034] dark:border-[#29CC57]/35 dark:text-[#4AE073]">
                <Sparkles className="h-3.5 w-3.5" />
                {locale === "tr" ? "İnteraktif Bilişsel Arena" : "Interactive Cognitive Arena"}
              </span>

              <h1 className="mt-4 text-3xl font-extrabold leading-[1.12] tracking-tight text-[var(--text-primary)] sm:text-[40px]">
                {t.heroTitle}
              </h1>
              <p className="mt-3 max-w-[54ch] text-[15px] leading-relaxed text-[var(--text-secondary)]">
                {t.heroDesc}
              </p>

              {/* Symmetric Category Mastery Grid: Featured Full-Width Adaptive Bar + 2×2 Pillar Grid */}
              <div className="mt-6 space-y-2.5">
                {(() => {
                  const adaptiveCard = CATEGORY_CARDS[0];
                  const AdaptiveIcon = adaptiveCard.icon;
                  const adaptiveActive = selectedCat === "all";
                  return (
                    <button
                      type="button"
                      onClick={() => setSelectedCat("all")}
                      className={`group flex w-full items-center justify-between gap-4 rounded-2xl border p-3.5 text-left transition-all duration-150 ${
                        adaptiveActive
                          ? `${adaptiveCard.activeBorder} shadow-[0_3px_0_rgba(27,143,60,0.45)]`
                          : "border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] shadow-[0_2px_0_var(--border-strong)] hover:-translate-y-0.5 hover:border-[var(--border-strong)] hover:bg-white dark:hover:bg-[#1C1E21]"
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-transform duration-150 group-hover:scale-105 ${adaptiveCard.iconBg}`}
                        >
                          <AdaptiveIcon className="h-5 w-5" />
                        </span>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-[var(--text-primary)]">
                              {t.allCategories}
                            </span>
                            <span className="rounded-full bg-[#29CC57]/15 px-2 py-0.5 font-mono text-[10px] font-bold text-[#158034] dark:text-[#4AE073]">
                              {locale === "tr" ? "Önerilen" : "Recommended"}
                            </span>
                          </div>
                          <span className="mt-0.5 block text-[11px] leading-snug text-[var(--text-secondary)]">
                            {locale === "tr" ? adaptiveCard.subTr : adaptiveCard.subEn}
                          </span>
                        </div>
                      </div>
                      <span className="tabular-nums shrink-0 rounded-md border border-[var(--border-hairline)] bg-white/80 px-2 py-1 text-[11px] font-bold text-[var(--text-muted)] dark:bg-[#141517]/80">
                        {adaptiveCard.count}Q
                      </span>
                    </button>
                  );
                })()}

                <div className="grid grid-cols-2 gap-2.5">
                  {CATEGORY_CARDS.slice(1).map((card) => {
                    const Icon = card.icon;
                    const active = selectedCat === card.id;
                    const label = card.id === "all" ? t.allCategories : CATEGORY_META[card.id][locale];
                    return (
                      <button
                        key={card.id}
                        type="button"
                        onClick={() => setSelectedCat(card.id)}
                        className={`group flex flex-col items-start rounded-2xl border p-3.5 text-left transition-all duration-150 ${
                          active
                            ? `${card.activeBorder} -translate-y-0.5 shadow-[0_3px_0_rgba(0,0,0,0.12)]`
                            : "border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] shadow-[0_2px_0_var(--border-strong)] hover:-translate-y-0.5 hover:border-[var(--border-strong)] hover:bg-white dark:hover:bg-[#1C1E21]"
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <span
                            className={`inline-flex h-8 w-8 items-center justify-center rounded-xl transition-transform duration-150 group-hover:scale-105 ${card.iconBg}`}
                          >
                            <Icon className="h-4 w-4" />
                          </span>
                          <span className="tabular-nums rounded-md border border-[var(--border-hairline)] bg-white/80 px-1.5 py-0.5 text-[10px] font-bold text-[var(--text-muted)] dark:bg-[#141517]/80">
                            {card.count}Q
                          </span>
                        </div>
                        <span className="mt-2.5 text-sm font-bold text-[var(--text-primary)]">{label}</span>
                        <span className="mt-0.5 text-[11px] leading-snug text-[var(--text-secondary)]">
                          {locale === "tr" ? card.subTr : card.subEn}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {error && (
                <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
                  {error}
                </div>
              )}

              {/* Primary CTA & Keyboard Shortcut Strip */}
              <div className="mt-6 flex flex-col items-start gap-4">
                <button
                  onClick={startNewSession}
                  disabled={loading}
                  className="btn-tactile btn-brilliant px-7 py-3.5 text-[15px] shadow-sm"
                >
                  <Play className="h-4 w-4 fill-current" />
                  {t.startAdaptive}
                </button>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[var(--text-secondary)]">
                  <span className="inline-flex items-center gap-1.5">
                    <kbd className="keycap">1</kbd>
                    <span className="text-[var(--text-muted)]">–</span>
                    <kbd className="keycap">4</kbd>
                    <span>{locale === "tr" ? "Seç" : "Select"}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <kbd className="keycap">H</kbd>
                    <span>{locale === "tr" ? "İpucu" : "Hint"}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <kbd className="keycap">↵</kbd>
                    <span>{locale === "tr" ? "Gönder / İlerle" : "Submit / Next"}</span>
                  </span>
                </div>
              </div>
            </div>

            {/* Right Column: Live Interactive Preview Card */}
            <div className="lg:col-span-5">
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] p-4 shadow-sm sm:p-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div
                    role="tablist"
                    aria-label={locale === "tr" ? "Önizleme Laboratuvarı" : "Preview Lab"}
                    className="inline-flex flex-wrap rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-0.5"
                  >
                    {(
                      [
                        { id: "raven", label: "Raven" },
                        { id: "ordering", label: "Ordering" },
                        { id: "function", label: "Function" },
                        { id: "analogy", label: "Analogy" },
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        role="tab"
                        aria-selected={previewTab === item.id}
                        onClick={() => setPreviewTab(item.id)}
                        className={`rounded-lg px-2 py-1 font-mono text-[10px] font-bold transition ${
                          previewTab === item.id
                            ? "bg-[#1D4ED8] text-white shadow-xs dark:bg-[#5E6AD2]"
                            : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                  <span className="tabular-nums rounded-md border border-[var(--border-hairline)] bg-white px-2 py-0.5 text-[11px] font-bold text-[#1D4ED8] dark:bg-[#141517] dark:text-blue-400">
                    Elo 1420
                  </span>
                </div>

                {previewTab === "raven" && <RavenMatrixSvg spec={PREVIEW_RAVEN_SPEC} compact />}
                {previewTab === "ordering" && (
                  <InteractiveOrderingBoard spec={PREVIEW_ORDERING_SPEC} locale={locale} compact />
                )}
                {previewTab === "function" && (
                  <FunctionMachineBoard spec={PREVIEW_FUNCTION_SPEC} locale={locale} compact />
                )}
                {previewTab === "analogy" && (
                  <AnalogyBridgeBoard spec={PREVIEW_ANALOGY_SPEC} locale={locale} compact />
                )}

                <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-3">
                  <p className="text-[11px] font-medium text-[var(--text-secondary)]">
                    {locale === "tr"
                      ? "Canlı Prosedürel Matris · Glicko-2 Adaptif Motor"
                      : "Live Procedural Matrix · Glicko-2 Adaptive Engine"}
                  </p>
                  <span className="shrink-0 rounded-full bg-blue-500/10 px-2 py-0.5 font-mono text-[10px] font-bold text-blue-700 dark:text-blue-300">
                    45s
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 3. Active Keyboard-First Quiz Stage (Brilliant.org Focus Mode)
  const catMeta = CATEGORY_META[currentQuestion.category];
  const isLastQuestion = currentIdx + 1 >= questions.length;

  return (
    <div className="mx-auto max-w-[780px] space-y-4">
      {isOffline && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
          <WifiOff className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          {locale === "tr"
            ? "Bağlantı kesildi — sayaç duraklatıldı, yeniden bağlanıldığında devam edecek."
            : "Connection lost — timer paused until reconnected."}
        </div>
      )}

      {/* Top Focus Bar: Segmented Pill Progress + Telemetry + Circular Countdown Ring */}
      <div className="surface-card flex flex-wrap items-center justify-between gap-3 bg-white px-4 py-3 shadow-xs dark:bg-[#141517]">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-3">
          {/* Segmented Pill Progress Bar */}
          <div className="flex items-center gap-1.5" aria-label={`${currentIdx + 1} / ${questions.length}`}>
            {questions.map((_, idx) => {
              const isPast = idx < currentIdx;
              const isCurrent = idx === currentIdx;
              const outcome = answerHistory[idx];

              let segClass = "w-5 bg-black/[0.08] dark:bg-white/[0.12]";
              if (isCurrent && outcome === undefined) {
                segClass = "w-8 bg-[#1D4ED8] animate-pulse dark:bg-[#4F7DF3]";
              } else if (outcome === true) {
                segClass = "w-5 bg-[#29CC57]";
              } else if (outcome === false) {
                segClass = "w-5 bg-rose-500";
              } else if (isPast) {
                segClass = "w-5 bg-[#29CC57]";
              }

              return (
                <span
                  key={idx}
                  className={`h-2.5 rounded-full transition-all duration-300 ${segClass}`}
                />
              );
            })}
          </div>

          <span className="tabular-nums text-sm font-bold text-[var(--text-primary)]">
            {currentIdx + 1} / {questions.length}
          </span>

          <span className={`rounded-lg px-2.5 py-0.5 text-xs font-bold ${catMeta.bg}`}>
            {catMeta[locale]}
          </span>

          <span className="tabular-nums rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-2 py-0.5 text-xs font-semibold text-[var(--text-secondary)]">
            Elo {currentQuestion.difficultyRating}
          </span>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 rounded-full border border-amber-500/25 bg-amber-500/10 px-2.5 py-1 text-xs font-bold text-amber-700 dark:text-amber-300">
            <Flame className="h-3.5 w-3.5 fill-current" />
            <span className="tabular-nums">{streak}</span>
          </div>
          {streak >= 2 && (
            <span className="animate-zeka-pop rounded-full border border-amber-500/40 bg-gradient-to-r from-amber-500/20 to-orange-500/20 px-2 py-0.5 font-mono text-[11px] font-extrabold text-amber-800 dark:text-amber-200">
              {streak >= 5 ? "2×" : streak >= 3 ? "1.5×" : "COMBO"}
            </span>
          )}

          <div className="tabular-nums rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-2.5 py-1 text-xs font-bold text-[var(--text-primary)]">
            {score} pts
          </div>

          <CircularTimer secondsLeft={secondsLeft} duration={QUESTION_DURATION_SEC} paused={isOffline} />
        </div>
      </div>

      {/* Elevated Editorial Question Card */}
      <div className="surface-card overflow-hidden bg-white shadow-sm dark:bg-[#141517]">
        <div className="p-6 sm:p-8">
          <p className="text-[19px] font-semibold leading-relaxed tracking-[-0.01em] text-[var(--text-primary)]">
            {currentQuestion.prompt[locale]}
          </p>

          {currentQuestion.visualSpec?.type === "raven_3x3" && (
            <RavenMatrixSvg
              spec={currentQuestion.visualSpec}
              previewCell={
                !answerFeedback && hoveredOptionIdx !== null && currentQuestion.options[hoveredOptionIdx]
                  ? parseRavenOptionCell(
                      currentQuestion.options[hoveredOptionIdx][locale],
                      currentQuestion.visualSpec
                    )
                  : !answerFeedback && selectedOption !== null && currentQuestion.options[selectedOption]
                    ? parseRavenOptionCell(
                        currentQuestion.options[selectedOption][locale],
                        currentQuestion.visualSpec
                      )
                    : null
              }
            />
          )}

          {currentQuestion.visualSpec?.type === "ordering_slots" && (
            <InteractiveOrderingBoard
              key={currentQuestion.questionVersionId}
              spec={currentQuestion.visualSpec as unknown as OrderingSlotsSpec}
              locale={locale}
            />
          )}

          {currentQuestion.visualSpec?.type === "function_machine" && (
            <FunctionMachineBoard
              key={currentQuestion.questionVersionId}
              spec={currentQuestion.visualSpec as unknown as FunctionMachineSpec}
              locale={locale}
            />
          )}

          {currentQuestion.visualSpec?.type === "analogy_bridge" && (
            <AnalogyBridgeBoard
              key={currentQuestion.questionVersionId}
              spec={currentQuestion.visualSpec as unknown as AnalogyBridgeSpec}
              locale={locale}
            />
          )}

          {/* Warm Amber Socratic Hint Callouts */}
          {hints.length > 0 && (
            <div className="mt-5 space-y-2.5">
              {hints.map((h) => (
                <div
                  key={h.level}
                  className="animate-zeka-pop flex items-start gap-3 rounded-2xl border border-amber-300/80 border-b-2 border-b-amber-400/70 bg-amber-50/90 px-4 py-3 text-sm leading-relaxed text-amber-950 dark:border-amber-700/60 dark:border-b-amber-600/70 dark:bg-amber-950/40 dark:text-amber-100"
                >
                  <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-amber-500/20 text-amber-700 dark:text-amber-300">
                    <Lightbulb className="h-3.5 w-3.5" />
                  </span>
                  <div>
                    <span
                      lang="en"
                      className="font-mono text-xs font-bold tracking-wide text-amber-800 dark:text-amber-300"
                    >
                      SOCRATIC HINT L{h.level}:{" "}
                    </span>
                    <span>{h.text}</span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Tactile 3D Answer Cards */}
          <div className="mt-6 grid gap-3">
            {currentQuestion.options.map((opt, idx) => {
              const isEliminated = eliminatedIndices.includes(idx);
              const isSelected = selectedOption === idx;
              const isCorrectOpt = Boolean(answerFeedback && answerFeedback.correctOptionIndex === idx);
              const isWrongSelected = Boolean(
                answerFeedback && isSelected && answerFeedback.correctOptionIndex !== idx
              );

              let cardStyle =
                "border-[var(--border-hairline)] bg-white text-[var(--text-primary)] shadow-[0_3px_0_var(--border-strong)] hover:-translate-y-0.5 hover:border-blue-300 hover:bg-blue-50/30 hover:shadow-[0_3px_0_#93C5FD] active:translate-y-[2px] active:shadow-[0_1px_0_#93C5FD] dark:bg-[#141517] dark:hover:border-blue-500/50 dark:hover:bg-blue-950/20";
              let keycapStyle = "";

              if (isCorrectOpt) {
                cardStyle =
                  "border-[#22B34B] bg-emerald-50 text-emerald-950 shadow-[0_3px_0_#1B8F3C] dark:border-[#29CC57] dark:bg-emerald-950/45 dark:text-emerald-100 dark:shadow-[0_3px_0_#1B913C]";
                keycapStyle =
                  "!border-[#22B34B] !border-b-[#1B8F3C] !bg-[#29CC57] !text-[#092612]";
              } else if (isWrongSelected) {
                cardStyle =
                  "border-rose-500 bg-rose-50 text-rose-950 shadow-[0_3px_0_#BE123C] dark:border-rose-500 dark:bg-rose-950/45 dark:text-rose-100 dark:shadow-[0_3px_0_#9F1239]";
                keycapStyle = "!border-rose-600 !border-b-rose-800 !bg-rose-500 !text-white";
              } else if (!answerFeedback && isSelected) {
                cardStyle =
                  "border-[#1D4ED8] bg-blue-50/80 text-[#19232D] shadow-[0_3px_0_#172E83] dark:border-[#4F7DF3] dark:bg-blue-950/40 dark:text-[#F7F8F8] dark:shadow-[0_3px_0_#2C55C9]";
                keycapStyle = "!border-[#1E40AF] !border-b-[#172E83] !bg-[#1D4ED8] !text-white";
              }

              return (
                <button
                  key={idx}
                  disabled={Boolean(answerFeedback) || isEliminated}
                  onMouseEnter={() => {
                    if (!answerFeedback && !isEliminated) setHoveredOptionIdx(idx);
                  }}
                  onMouseLeave={() => setHoveredOptionIdx(null)}
                  onFocus={() => {
                    if (!answerFeedback && !isEliminated) setHoveredOptionIdx(idx);
                  }}
                  onBlur={() => setHoveredOptionIdx(null)}
                  onClick={() => {
                    playClick();
                    setSelectedOption(idx);
                  }}
                  className={`flex min-h-[58px] items-center justify-between gap-3 rounded-2xl border px-4 py-3.5 text-left text-[15px] font-medium transition-all duration-100 disabled:cursor-default ${cardStyle} ${
                    isEliminated ? "opacity-40 line-through hover:translate-y-0" : ""
                  }`}
                >
                  <div className="flex items-center gap-3.5">
                    <kbd className={`keycap shrink-0 text-xs ${keycapStyle}`}>{idx + 1}</kbd>
                    <span className="leading-snug">{opt[locale]}</span>
                  </div>
                  {isCorrectOpt && <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 dark:text-[#29CC57]" />}
                  {isWrongSelected && <XCircle className="h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />}
                </button>
              );
            })}
          </div>

          {/* Pre-Answer Action Bar */}
          {!answerFeedback && (
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 pt-1">
              <button
                onClick={() => void handleRequestHint()}
                disabled={hints.length >= 2}
                className="btn-tactile btn-amber px-4 py-2.5 text-sm"
              >
                <Lightbulb className="h-4 w-4" />
                {t.hintBtn} ({2 - hints.length})
                <kbd className="ml-0.5 rounded bg-white/80 px-1.5 py-0.5 font-mono text-[10px] text-amber-900 dark:bg-black/30 dark:text-amber-200">
                  H
                </kbd>
              </button>

              <button
                onClick={() => void handleSubmit(false)}
                disabled={selectedOption === null || loading}
                className="btn-tactile btn-cobalt px-6 py-2.5 text-sm"
              >
                {t.submitBtn}
                <kbd className="rounded bg-white/20 px-1.5 py-0.5 font-mono text-[10px]">↵</kbd>
              </button>
            </div>
          )}
        </div>

        {/* Bottom-Anchored Result Drawer (Brilliant.org Signature) */}
        {answerFeedback && (
          <div
            className={`animate-zeka-pop border-t-2 px-6 py-5 sm:px-8 ${
              answerFeedback.isCorrect
                ? "border-[#22B34B]/40 bg-emerald-50/90 dark:border-[#29CC57]/35 dark:bg-emerald-950/40"
                : "border-rose-400/50 bg-rose-50/90 dark:border-rose-500/40 dark:bg-rose-950/40"
            }`}
          >
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <span
                  className={`mt-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-b-2 ${
                    answerFeedback.isCorrect
                      ? "border-[#22B34B]/40 border-b-[#1B8F3C]/60 bg-[#29CC57]/20 text-[#137A30] dark:text-[#4AE073]"
                      : "border-rose-400/50 border-b-rose-600/60 bg-rose-500/15 text-rose-700 dark:text-rose-300"
                  }`}
                >
                  {answerFeedback.isCorrect ? (
                    <CheckCircle2 className="h-5 w-5" />
                  ) : (
                    <XCircle className="h-5 w-5" />
                  )}
                </span>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`font-display text-base font-extrabold ${
                        answerFeedback.isCorrect
                          ? "text-[#137A30] dark:text-[#4AE073]"
                          : "text-rose-700 dark:text-rose-300"
                      }`}
                    >
                      {answerFeedback.isCorrect
                        ? locale === "tr"
                          ? "Harika!"
                          : "Correct!"
                        : locale === "tr"
                          ? "Tam değil!"
                          : "Not quite!"}
                    </span>
                    <span
                      className={`tabular-nums rounded-full px-2.5 py-0.5 text-xs font-extrabold ${
                        answerFeedback.isCorrect
                          ? "bg-[#29CC57]/20 text-[#137A30] dark:text-[#4AE073]"
                          : "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                      }`}
                    >
                      {answerFeedback.isCorrect ? `+${answerFeedback.awardedPoints} pts` : "0 pts"}
                    </span>
                  </div>
                  <p className="mt-1 text-sm leading-relaxed text-[var(--text-secondary)]">
                    {answerFeedback.explanation[locale]}
                  </p>
                </div>
              </div>

              <button
                onClick={() => void handleNextOrFinish()}
                disabled={loading}
                className={`btn-tactile shrink-0 px-6 py-3 text-sm ${
                  answerFeedback.isCorrect ? "btn-brilliant" : "btn-cobalt"
                }`}
              >
                {isLastQuestion ? t.finishBtn : t.nextBtn}
                <kbd
                  className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                    answerFeedback.isCorrect ? "bg-black/10 text-[#092612]" : "bg-white/20 text-white"
                  }`}
                >
                  ↵
                </kbd>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
