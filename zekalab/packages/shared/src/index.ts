import { z } from "zod";

export const CognitiveCategorySchema = z.enum([
  "logic",
  "numeric",
  "verbal",
  "spatial",
]);
export type CognitiveCategory = z.infer<typeof CognitiveCategorySchema>;

export const UserRoleSchema = z.enum(["player", "editor", "admin"]);
export type UserRole = z.infer<typeof UserRoleSchema>;

export const LocaleSchema = z.enum(["tr", "en"]);
export type Locale = z.infer<typeof LocaleSchema>;

export const QuestionStatusSchema = z.enum([
  "draft",
  "pending_review",
  "published",
  "archived",
]);
export type QuestionStatus = z.infer<typeof QuestionStatusSchema>;

export interface LocalizedText {
  tr: string;
  en: string;
}

/**
 * Sanitized question payload sent to clients during an active session.
 * Anti-spoiler guarantee: NEVER includes correctOptionIndex or explanation.
 */
export interface PublicQuestionPayload {
  questionId: string;
  questionVersionId: string;
  category: CognitiveCategory;
  difficultyRating: number;
  prompt: LocalizedText;
  options: [LocalizedText, LocalizedText, LocalizedText, LocalizedText];
  cognitiveTags: string[];
  visualSpec?: Record<string, unknown> | null;
}

export interface LeaderboardEntry {
  uid: string;
  displayName: string;
  elo: number;
  rank: number;
  accuracyPct: number;
  sessionsCompleted: number;
  updatedAt: string;
}

export interface LiveSessionProjection {
  sessionId: string;
  uid: string;
  status: "active" | "finished" | "expired";
  currentIndex: number;
  totalQuestions: number;
  scoreSoFar: number;
  streak: number;
  expiresAt: string;
}

export interface CategoryAnalytics {
  category: CognitiveCategory;
  elo: number;
  categoryRank: number;
  percentile: number;
  attempts: number;
  accuracyPct: number;
  avgResponseMs: number;
}

export interface AgentTraceStep {
  node: "generatorNode" | "verifierNode" | "calibratorNode" | "rejectNode";
  status: "passed" | "retry" | "failed";
  latencyMs: number;
  summary: string;
  attempt: number;
}

export interface DailyActivityDay {
  date: string;
  answers: number;
  correct: number;
  accuracyPct: number;
  intensity: 0 | 1 | 2 | 3 | 4;
}

export interface DailyQuest {
  id: "daily_answers" | "daily_combo" | "daily_spatial";
  title: LocalizedText;
  current: number;
  target: number;
  completed: boolean;
  xpReward: number;
}

export interface SessionQuestionReviewItem {
  index: number;
  questionVersionId: string;
  category: CognitiveCategory;
  difficultyRating: number;
  isCorrect: boolean;
  responseMs: number;
  hintsUsed: number;
  eloBefore: number;
  runningEloEstimate: number;
  eloDelta: number;
}

export interface OrderingConstraint {
  kind: "fixed" | "immediately_after" | "before" | "not_at";
  token: string;
  target?: string;
  position?: number;
  labelTr: string;
  labelEn: string;
}

export interface OrderingSlotsSpec {
  type: "ordering_slots";
  tokens: string[];
  initialOrder: string[];
  constraints: OrderingConstraint[];
}

export interface FunctionMachineSpec {
  type: "function_machine";
  ruleKind: "pow2_minus_1" | "quadratic_inc" | "affine";
  params?: { a?: number; b?: number; c?: number };
  seedInputs: number[];
  targetInput: number;
  hypotheses: Array<{
    id: string;
    formula: string;
    labelTr: string;
    labelEn: string;
    isCorrect: boolean;
  }>;
}

export interface ProceduralPuzzleOutput {
  category: CognitiveCategory;
  difficultyRating: number;
  prompt: LocalizedText;
  options: [LocalizedText, LocalizedText, LocalizedText, LocalizedText];
  correctOptionIndex: number;
  explanation: LocalizedText;
  cognitiveTags: string[];
  visualSpec: Record<string, unknown>;
}

export interface AnalogyBridgePair {
  id: string;
  leftTr: string;
  leftEn: string;
  rightTr: string;
  rightEn: string;
}

export interface AnalogyBridgeSpec {
  type: "analogy_bridge";
  relationTr: string;
  relationEn: string;
  pairs: AnalogyBridgePair[];
}

export const GeneratedPuzzleSchema = z.object({
  stemTr: z.string().min(15),
  stemEn: z.string().min(15),
  optionsTr: z.tuple([z.string(), z.string(), z.string(), z.string()]),
  optionsEn: z.tuple([z.string(), z.string(), z.string(), z.string()]),
  canonicalAnswerIndex: z.number().int().min(0).max(3),
  explanationTr: z.string().min(15),
  explanationEn: z.string().min(15),
  cognitiveTags: z.array(z.string()).min(1).max(4),
  visualSpec: z.record(z.string(), z.unknown()).nullable().optional(),
});
export type GeneratedPuzzle = z.infer<typeof GeneratedPuzzleSchema>;
