import type {
  AgentTraceStep,
  CategoryAnalytics,
  CheckpointStatus,
  CognitiveCategory,
  DailyActivityDay,
  DailyQuest,
  DecisionSource,
  DraftAttemptRecord,
  HumanInterruptEnvelope,
  LeaderboardEntry,
  Locale,
  N8nRoutingInfo,
  N8nRoutingStatus,
  PublicQuestionPayload,
  QuestionCalibrationItem,
  QuestionCalibrationLogEntry,
  SessionQuestionReviewItem,
  UserRole,
} from "@zekalab/shared";

const API_BASE = import.meta.env.VITE_API_URL ?? "";

export class ApiError extends Error {
  status: number;
  data?: unknown;

  constructor(message: string, status: number, data?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
  }
}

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
    throw new ApiError(
      (data as { error?: string }).error ?? `Request failed (${res.status})`,
      res.status,
      data
    );
  }
  return data as T;
}

export interface ReviewQueueItem {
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
  workflow_run_id?: string | null;
  quality_score: number;
  retry_count: number;
  verifier_reasoning: string;
  trace_steps: AgentTraceStep[];
  draft_attempts?: DraftAttemptRecord[];
  blind_payload_hash?: string | null;
  n8n_status?: N8nRoutingStatus | null;
  n8n_execution_id?: string | null;
  n8n_resume_url?: string | null;
  n8n_dispatched_at?: string | null;
  n8n_last_error?: string | null;
  decision_source?: DecisionSource | null;
  checkpoint_thread_id?: string | null;
  checkpoint_status?: CheckpointStatus | null;
  visual_spec?: Record<string, unknown> | null;
}

export interface AgentRunRecord {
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
  draft_attempts?: DraftAttemptRecord[];
  blind_payload_hash?: string | null;
  n8n_status?: N8nRoutingStatus | null;
  n8n_execution_id?: string | null;
  n8n_resume_url?: string | null;
  n8n_dispatched_at?: string | null;
  n8n_last_error?: string | null;
  decision_source?: DecisionSource | null;
  checkpoint_thread_id?: string | null;
  checkpoint_status?: CheckpointStatus | null;
}

export interface GeneratePuzzleResponse {
  workflowRunId: string;
  questionId: string | null;
  status: string;
  isValid: boolean;
  retryCount: number;
  qualityScore: number;
  latencyMs: number;
  verifierSolution: { solvedIndex: number; reasoning: string; confidencePct: number } | null;
  blindPayloadHash?: string;
  draftAttempts?: DraftAttemptRecord[];
  n8nRouting?: N8nRoutingInfo;
  checkpoint?: { threadId: string; checkpointId: string | null; status: CheckpointStatus } | null;
  interruptEnvelope?: HumanInterruptEnvelope | null;
  traceSteps: AgentTraceStep[];
}

export interface GeneratePuzzlePayload {
  category: CognitiveCategory;
  targetDifficulty: number;
  simulateRetry: boolean;
  interactiveMode?: boolean;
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

  generatePuzzle: (role: UserRole, payload: GeneratePuzzlePayload) =>
    apiFetch<GeneratePuzzleResponse>("/api/agent/generate-question", role, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  generatePuzzleStream: async (
    role: UserRole,
    payload: GeneratePuzzlePayload,
    handlers?: {
      onStart?: (meta: { workflowRunId: string; category: CognitiveCategory; targetDifficulty: number }) => void;
      onStep?: (step: AgentTraceStep) => void;
    }
  ): Promise<GeneratePuzzleResponse> => {
    const res = await fetch(`${API_BASE}/api/agent/generate-question/stream`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "text/event-stream",
        "X-Demo-Role": role,
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      throw new ApiError(errData.error ?? `Request failed (${res.status})`, res.status, errData);
    }
    if (!res.body) {
      throw new ApiError("Streaming response body unavailable", 500);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let finalResult: GeneratePuzzleResponse | null = null;

    const processFrame = (frame: string) => {
      const trimmed = frame.trim();
      if (!trimmed) return;
      let eventName = "message";
      const dataLines: string[] = [];
      for (const rawLine of trimmed.split(/\r?\n/)) {
        if (rawLine.startsWith("event:")) {
          eventName = rawLine.slice(6).trim();
        } else if (rawLine.startsWith("data:")) {
          dataLines.push(rawLine.slice(5).trim());
        }
      }
      if (dataLines.length === 0) return;
      const parsed = JSON.parse(dataLines.join("\n")) as unknown;
      if (eventName === "start") {
        handlers?.onStart?.(
          parsed as { workflowRunId: string; category: CognitiveCategory; targetDifficulty: number }
        );
      } else if (eventName === "step") {
        handlers?.onStep?.(parsed as AgentTraceStep);
      } else if (eventName === "done") {
        finalResult = parsed as GeneratePuzzleResponse;
      } else if (eventName === "error") {
        const errObj = parsed as { error?: string };
        throw new ApiError(errObj.error ?? "Streaming generation failed", 500, parsed);
      }
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split(/\r?\n\r?\n/);
      buffer = parts.pop() ?? "";
      for (const part of parts) {
        processFrame(part);
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) {
      processFrame(buffer);
    }
    if (!finalResult) {
      throw new ApiError("SSE stream closed before completion", 500);
    }
    return finalResult;
  },

  getReviewQueue: (role: UserRole) =>
    apiFetch<{ items: ReviewQueueItem[] }>("/api/agent/review-queue", role),

  getAgentRuns: (role: UserRole) =>
    apiFetch<{
      summary: { totalRuns: number; validRuns: number; validityRatePct: number; selfHealedCount: number };
      runs: AgentRunRecord[];
    }>("/api/agent/runs", role),

  getAgentThread: (role: UserRole, threadId: string) =>
    apiFetch<{
      threadId: string;
      checkpointId: string | null;
      status: CheckpointStatus;
      next: string[];
      interrupts: unknown[];
      checkpointCount: number;
      values: Record<string, unknown>;
    }>(`/api/agent/threads/${encodeURIComponent(threadId)}`, role),

  getCalibrationAudit: (role: UserRole) =>
    apiFetch<{
      summary: {
        totalPublished: number;
        eligibleCount: number;
        driftedCount: number;
        avgAbsDrift: number;
      };
      items: QuestionCalibrationItem[];
      history: QuestionCalibrationLogEntry[];
    }>("/api/analytics/calibration", role),

  runItemCalibration: (
    role: UserRole,
    payload: { minAttempts?: number; minDelta?: number; dryRun?: boolean }
  ) =>
    apiFetch<{
      ok: boolean;
      dryRun: boolean;
      triggerSource: string;
      evaluatedCount: number;
      calibratedCount: number;
      updates: Array<{
        questionId: string;
        eloBefore: number;
        eloAfter: number;
        delta: number;
        attempts: number;
        solveRatePct: number;
      }>;
      ranAt: string;
    }>("/api/analytics/calibration/run", role, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  retryN8nDispatch: (role: UserRole, questionId: string) =>
    apiFetch<{ ok: boolean; questionId: string; n8nRouting: N8nRoutingInfo }>(
      `/api/agent/questions/${questionId}/retry-n8n`,
      role,
      { method: "POST" }
    ),

  submitN8nDecision: (
    role: UserRole,
    questionId: string,
    payload: { decision: "approve" | "reject"; editorNote?: string; n8nExecutionId?: string }
  ) =>
    apiFetch<{
      ok: boolean;
      idempotent: boolean;
      questionId: string;
      status: string;
      n8nStatus: N8nRoutingStatus;
      decisionSource: DecisionSource;
    }>(`/api/agent/questions/${questionId}/n8n-decision`, role, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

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
