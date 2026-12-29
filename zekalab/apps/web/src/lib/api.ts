import type {
  AgentTraceStep,
  CategoryAnalytics,
  CognitiveCategory,
  DailyActivityDay,
  DailyQuest,
  LeaderboardEntry,
  Locale,
  PublicQuestionPayload,
  SessionQuestionReviewItem,
  UserRole,
} from "@zekalab/shared";

const API_BASE = import.meta.env.VITE_API_URL ?? "";

async function apiFetch<T>(path: string, role: UserRole, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      "X-Demo-Role": role,
      ...(init?.headers ?? {}),
    },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error ?? `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  getHealth: () => apiFetch<{ status: string; dbMode: string; firebaseMode: string; aiMode: string; publishedQuestions: number }>("/health", "player"),

  getMe: (role: UserRole) =>
    apiFetch<{ user: { id: string; firebaseUid: string; displayName: string; role: UserRole; currentElo: number } }>("/api/me", role),

  getLeaderboard: (role: UserRole) =>
    apiFetch<{ period: string; entries: LeaderboardEntry[] }>("/api/public/leaderboard", role),

  startSession: (
    role: UserRole,
    payload: {
      mode?: string;
      categoryFilter?: CognitiveCategory;
      questionCount?: number;
      preferProcedural?: boolean;
    }
  ) =>
    apiFetch<{
      sessionId: string;
      mode: string;
      startedAt: string;
      expiresAt: string;
      totalQuestions: number;
      questions: PublicQuestionPayload[];
    }>("/api/sessions/start", role, { method: "POST", body: JSON.stringify(payload) }),

  getSession: (role: UserRole, sessionId: string) =>
    apiFetch<{
      sessionId: string;
      status: string;
      remainingMs: number;
      totalScore: number;
      maxStreak: number;
      questions: PublicQuestionPayload[];
      answered: Array<{ question_version_id: string; is_correct: boolean; awarded_points: number }>;
    }>(`/api/sessions/${sessionId}`, role),

  submitAnswer: (
    role: UserRole,
    sessionId: string,
    payload: { questionVersionId: string; submittedOptionIndex: number | null; responseMs: number }
  ) =>
    apiFetch<{
      isCorrect: boolean;
      correctOptionIndex: number;
      awardedPoints: number;
      totalScore: number;
      streak: number;
      flaggedAnomaly: boolean;
      explanation: { tr: string; en: string };
    }>(`/api/sessions/${sessionId}/answer`, role, { method: "POST", body: JSON.stringify(payload) }),

  finishSession: (role: UserRole, sessionId: string) =>
    apiFetch<{
      sessionId: string;
      totalScore: number;
      totalAnswered: number;
      totalCorrect: number;
      accuracyPct: number;
      maxStreak: number;
      eloBefore: number;
      eloAfter: number;
      eloDelta: number;
      ratingDeviation: number;
      categoryBreakdown: Array<{ category: string; correct: number; total: number; eloDelta: number }>;
      questionReview: SessionQuestionReviewItem[];
    }>(`/api/sessions/${sessionId}/finish`, role, { method: "POST" }),

  requestHint: (role: UserRole, sessionId: string, questionVersionId: string, locale: Locale) =>
    apiFetch<{
      hintLevel: 1 | 2;
      hintText: string;
      eliminatedOptionIndex: number | null;
      guardrailTriggered: boolean;
    }>(`/api/agent/sessions/${sessionId}/hint`, role, {
      method: "POST",
      body: JSON.stringify({ questionVersionId, locale }),
    }),

  getProceduralPreview: (category: CognitiveCategory, seed: number, elo = 1320) =>
    apiFetch<{
      category: CognitiveCategory;
      difficultyRating: number;
      visualSpec: Record<string, unknown>;
    }>(
      `/api/analytics/procedural-preview?category=${encodeURIComponent(category)}&seed=${encodeURIComponent(String(seed))}&elo=${encodeURIComponent(String(elo))}`,
      "player"
    ),

  getMyAnalytics: (role: UserRole) =>
    apiFetch<{
      user: { id: string; displayName: string; currentElo: number; role: UserRole };
      categories: CategoryAnalytics[];
      eloTimeline: Array<{ category: string; elo_after: number; delta: number; recorded_at: string }>;
      activeStreakDays: number;
      activityHeatmap: DailyActivityDay[];
      dailyQuests: DailyQuest[];
    }>("/api/analytics/me", role),

  generatePuzzle: (
    role: UserRole,
    payload: {
      category: CognitiveCategory;
      targetDifficulty: number;
      simulateRetry: boolean;
      interactiveMode?: boolean;
    }
  ) =>
    apiFetch<{
      workflowRunId: string;
      questionId: string | null;
      status: string;
      isValid: boolean;
      retryCount: number;
      qualityScore: number;
      latencyMs: number;
      verifierSolution: { solvedIndex: number; reasoning: string; confidencePct: number } | null;
      traceSteps: AgentTraceStep[];
    }>("/api/agent/generate-question", role, { method: "POST", body: JSON.stringify(payload) }),

  getReviewQueue: (role: UserRole) =>
    apiFetch<{
      items: Array<{
        question_id: string;
        category: CognitiveCategory;
        difficulty_rating: number;
        prompt_tr: string;
        prompt_en: string;
        options_tr: string[];
        options_en: string[];
        correct_option_index: number;
        explanation_tr: string;
        explanation_en: string;
        quality_score: number;
        retry_count: number;
        verifier_reasoning: string;
        trace_steps: AgentTraceStep[];
        visual_spec?: Record<string, unknown> | null;
      }>;
    }>("/api/agent/review-queue", role),

  getAgentRuns: (role: UserRole) =>
    apiFetch<{
      summary: { totalRuns: number; validRuns: number; validityRatePct: number; selfHealedCount: number };
      runs: Array<{
        id: string;
        workflow_run_id: string;
        category: string;
        model_name: string;
        retry_count: number;
        is_valid: boolean;
        quality_score: number;
        latency_ms: number;
        status: string;
        trace_steps: AgentTraceStep[];
      }>;
    }>("/api/agent/runs", role),

  publishQuestion: (role: UserRole, questionId: string) =>
    apiFetch<{ ok: boolean; status: string }>(`/api/agent/questions/${questionId}/publish`, role, {
      method: "POST",
    }),

  updateDraftQuestion: (
    role: UserRole,
    questionId: string,
    payload: {
      difficultyRating: number;
      promptTr: string;
      promptEn: string;
      optionsTr: [string, string, string, string];
      optionsEn: [string, string, string, string];
      correctOptionIndex: number;
      explanationTr: string;
      explanationEn: string;
    }
  ) =>
    apiFetch<{ ok: boolean; questionId: string; difficultyRating: number }>(
      `/api/agent/questions/${questionId}`,
      role,
      { method: "PATCH", body: JSON.stringify(payload) }
    ),

  rejectQuestion: (role: UserRole, questionId: string) =>
    apiFetch<{ ok: boolean; status: string }>(`/api/agent/questions/${questionId}/reject`, role, {
      method: "POST",
    }),
};
