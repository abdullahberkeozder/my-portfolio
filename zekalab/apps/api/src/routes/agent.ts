import crypto from "node:crypto";
import { Router, type Request } from "express";
import { z } from "zod";
import {
  CognitiveCategorySchema,
  LocaleSchema,
  type AgentTraceStep,
  type CognitiveCategory,
} from "@zekalab/shared";
import { env } from "../config/env.js";
import { getDb } from "../db/client.js";
import { firebaseProjection } from "../firebase/admin.js";
import { authMiddleware, requireRole } from "../middleware/auth.js";

const UuidSchema = z.string().uuid();
import { runPuzzleGenerationGraph } from "../ai/puzzleGraph.js";
import { inspectHitlThread, pauseHitlThread, resumeHitlThread } from "../ai/hitlCheckpointGraph.js";
import { generateSocraticHint } from "../ai/socraticHint.js";
import { dispatchVerifiedDraftToN8n, verifyN8nSignature } from "../services/n8nDispatcher.js";
import { createRateLimiter } from "../middleware/rateLimit.js";

const generateLimiter = createRateLimiter({
  name: "agent-generate",
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.RATE_LIMIT_GENERATE_MAX,
});

const hintLimiter = createRateLimiter({
  name: "agent-hint",
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.RATE_LIMIT_HINT_MAX,
});

const GenerateQuestionSchema = z.object({
  category: CognitiveCategorySchema,
  targetDifficulty: z.number().int().min(800).max(2200).default(1300),
  simulateRetry: z.boolean().optional().default(true),
  interactiveMode: z.boolean().optional().default(false),
});

const N8nDecisionSchema = z.object({
  decision: z.enum(["approve", "reject"]),
  editorNote: z.string().max(400).optional(),
  n8nExecutionId: z.string().max(120).optional(),
});

const HintRequestSchema = z.object({
  questionVersionId: z.string().uuid(),
  locale: LocaleSchema.default("tr"),
});

const UpdateDraftSchema = z.object({
  difficultyRating: z.number().int().min(800).max(2200),
  promptTr: z.string().trim().min(10),
  promptEn: z.string().trim().min(10),
  optionsTr: z.tuple([
    z.string().trim().min(1),
    z.string().trim().min(1),
    z.string().trim().min(1),
    z.string().trim().min(1),
  ]),
  optionsEn: z.tuple([
    z.string().trim().min(1),
    z.string().trim().min(1),
    z.string().trim().min(1),
    z.string().trim().min(1),
  ]),
  correctOptionIndex: z.number().int().min(0).max(3),
  explanationTr: z.string().trim().min(10),
  explanationEn: z.string().trim().min(10),
});

function hasValidWebhookSecret(req: Request): boolean {
  const secretHeader = req.header("x-n8n-secret") ?? req.header("authorization")?.replace(/^Bearer\s+/i, "");
  if (!secretHeader) return false;
  const a = Buffer.from(secretHeader, "utf8");
  const b = Buffer.from(env.N8N_WEBHOOK_SECRET, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export const agentRouter = Router();

async function executeAndPersistGeneration(params: {
  req: Request;
  workflowRunId: string;
  category: CognitiveCategory;
  targetDifficulty: number;
  simulateRetry: boolean;
  interactiveMode: boolean;
  onTraceStep?: (step: AgentTraceStep) => void;
}) {
  const { req, workflowRunId, category, targetDifficulty, simulateRetry, interactiveMode, onTraceStep } =
    params;

  const graphResult = await runPuzzleGenerationGraph({
    category,
    targetDifficulty,
    simulateRetry,
    interactiveMode,
    onTraceStep,
  });
  const db = getDb();

  let createdQuestionId: string | null = null;

  if (graphResult.isValid && graphResult.finalQuestion) {
    const fq = graphResult.finalQuestion;
    createdQuestionId = await db.withTransaction(async (tx) => {
      const qRes = await tx.query<{ id: string }>(
        `INSERT INTO questions (category, difficulty_rating, status, source, cognitive_tags, created_by)
         VALUES ($1, $2, 'pending_review', 'langgraph_ai', $3::jsonb, $4)
         RETURNING id`,
        [category, fq.eloRating, JSON.stringify(fq.cognitiveTags), req.user?.id ?? null]
      );
      const questionId = qRes.rows[0].id;

      const qvRes = await tx.query<{ id: string }>(
        `INSERT INTO question_versions
           (question_id, version_num, prompt_tr, prompt_en, options_tr, options_en, correct_option_index, explanation_tr, explanation_en, visual_spec)
         VALUES ($1, 1, $2, $3, $4::jsonb, $5::jsonb, $6, $7, $8, $9::jsonb)
         RETURNING id`,
        [
          questionId,
          fq.stemTr,
          fq.stemEn,
          JSON.stringify(fq.optionsTr),
          JSON.stringify(fq.optionsEn),
          fq.canonicalAnswerIndex,
          fq.explanationTr,
          fq.explanationEn,
          fq.visualSpec ? JSON.stringify(fq.visualSpec) : null,
        ]
      );

      await tx.query("UPDATE questions SET active_version_id = $1 WHERE id = $2", [
        qvRes.rows[0].id,
        questionId,
      ]);

      return questionId;
    });
  }

  const logStatus = graphResult.isValid ? "completed" : "rejected";
  const traceSteps = [...graphResult.traceSteps];
  let n8nRouting: {
    status: string;
    executionId: string | null;
    resumeUrl: string | null;
    dispatchedAt: string | null;
    lastError: string | null;
    signature?: string;
  } = {
    status: "local_only",
    executionId: null,
    resumeUrl: null,
    dispatchedAt: null,
    lastError: null,
  };
  let interruptEnvelope = null;
  let checkpoint: { threadId: string; checkpointId: string | null; status: "none" | "interrupted" } = {
    threadId: workflowRunId,
    checkpointId: null,
    status: "none",
  };

  if (createdQuestionId && graphResult.finalQuestion) {
    const fq = graphResult.finalQuestion;
    const callbackUrl = `${req.protocol}://${req.get("host")}/api/agent/questions/${createdQuestionId}/n8n-decision`;
    const dispatch = await dispatchVerifiedDraftToN8n({
      questionId: createdQuestionId,
      workflowRunId,
      category,
      eloRating: fq.eloRating,
      qualityScore: fq.qualityScore,
      retryCount: graphResult.retryCount,
      blindPayloadHash: graphResult.blindPayloadHash,
      stemTr: fq.stemTr,
      stemEn: fq.stemEn,
      verifierReasoning: graphResult.verifierSolution?.reasoning ?? "",
      callbackUrl,
    });

    n8nRouting = {
      status: dispatch.n8nStatus,
      executionId: dispatch.n8nExecutionId,
      resumeUrl: dispatch.n8nResumeUrl,
      dispatchedAt: dispatch.n8nDispatchedAt,
      lastError: dispatch.n8nLastError,
      signature: dispatch.signature,
    };
    interruptEnvelope = dispatch.interruptEnvelope;
    if (interruptEnvelope) {
      const paused = await pauseHitlThread({
        threadId: workflowRunId,
        questionId: createdQuestionId,
        workflowRunId,
        blindPayloadHash: graphResult.blindPayloadHash,
        interruptEnvelope,
      });
      checkpoint = {
        threadId: paused.threadId,
        checkpointId: paused.checkpointId,
        status: "interrupted",
      };
    }
    const n8nStep: AgentTraceStep = {
      node: "n8nRouterNode",
      status: dispatch.n8nStatus === "webhook_failed" ? "failed" : "passed",
      latencyMs: dispatch.latencyMs,
      summary:
        dispatch.n8nStatus === "delivered"
          ? `Dispatched HMAC-signed HITL envelope to n8n (${dispatch.n8nExecutionId})`
          : dispatch.n8nStatus === "local_only"
            ? `N8N_HITL_WEBHOOK_URL unset -> prepared signed local HITL envelope (${dispatch.n8nExecutionId})`
            : `n8n webhook dispatch failed: ${dispatch.n8nLastError ?? "unknown error"}`,
      attempt: graphResult.retryCount + 1,
    };
    traceSteps.push(n8nStep);
    onTraceStep?.(n8nStep);
  }

  await db.query(
    `INSERT INTO agent_generation_logs
       (question_id, workflow_run_id, category, target_difficulty, model_name, retry_count, is_valid, quality_score, latency_ms, verifier_reasoning, trace_steps, status, draft_attempts, blind_payload_hash, n8n_status, n8n_execution_id, n8n_resume_url, n8n_dispatched_at, n8n_last_error, checkpoint_thread_id, checkpoint_status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12, $13::jsonb, $14, $15, $16, $17, $18, $19, $20, $21)`,
    [
      createdQuestionId,
      workflowRunId,
      category,
      targetDifficulty,
      graphResult.modelName,
      graphResult.retryCount,
      graphResult.isValid,
      graphResult.finalQuestion?.qualityScore ?? 0,
      graphResult.totalLatencyMs,
      graphResult.verifierSolution?.reasoning ?? graphResult.critique ?? "",
      JSON.stringify(traceSteps),
      logStatus,
      JSON.stringify(graphResult.draftAttempts ?? []),
      graphResult.blindPayloadHash || null,
      n8nRouting.status,
      n8nRouting.executionId,
      n8nRouting.resumeUrl,
      n8nRouting.dispatchedAt,
      n8nRouting.lastError,
      createdQuestionId ? checkpoint.threadId : null,
      checkpoint.status,
    ]
  );

  return {
    workflowRunId,
    questionId: createdQuestionId,
    status: createdQuestionId ? "pending_review" : "rejected",
    isValid: graphResult.isValid,
    retryCount: graphResult.retryCount,
    qualityScore: graphResult.finalQuestion?.qualityScore ?? 0,
    latencyMs: graphResult.totalLatencyMs,
    verifierSolution: graphResult.verifierSolution,
    blindPayloadHash: graphResult.blindPayloadHash,
    draftAttempts: graphResult.draftAttempts ?? [],
    n8nRouting,
    interruptEnvelope,
    checkpoint: createdQuestionId ? checkpoint : null,
    traceSteps,
    finalQuestion: graphResult.finalQuestion,
  };
}

/**
 * POST /api/agent/generate-question
 * Accessible by Editor/Admin OR n8n automation via X-N8N-Secret / Bearer secret.
 * Runs the LangGraph StateGraph (Generator -> Blind Verifier -> Calibrator),
 * persists telemetry in agent_generation_logs, and queues valid puzzles as pending_review.
 */
agentRouter.post("/generate-question", generateLimiter, async (req, res, next) => {
  try {
    const isWebhook = hasValidWebhookSecret(req);
    if (!isWebhook) {
      await new Promise<void>((resolve, reject) => {
        authMiddleware(req, res, (err?: unknown) => (err ? reject(err) : resolve()));
      });
      if (res.headersSent) return;
      if (!req.user || !["editor", "admin"].includes(req.user.role)) {
        res.status(403).json({ error: "Forbidden: editor/admin role or valid n8n webhook secret required" });
        return;
      }
    }

    const parsed = GenerateQuestionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid generation payload", details: parsed.error.flatten() });
      return;
    }

    const { category, targetDifficulty, simulateRetry, interactiveMode } = parsed.data;
    const workflowRunId = `run-${crypto.randomUUID().slice(0, 8)}`;
    const payload = await executeAndPersistGeneration({
      req,
      workflowRunId,
      category,
      targetDifficulty,
      simulateRetry,
      interactiveMode,
    });

    res.status(201).json(payload);
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/agent/generate-question/stream
 * SSE variant of /generate-question emitting start, step, done, and error events.
 */
agentRouter.post("/generate-question/stream", generateLimiter, async (req, res) => {
  const isWebhook = hasValidWebhookSecret(req);
  if (!isWebhook) {
    try {
      await new Promise<void>((resolve, reject) => {
        authMiddleware(req, res, (err?: unknown) => (err ? reject(err) : resolve()));
      });
    } catch (err) {
      if (!res.headersSent) {
        res.status(401).json({ error: err instanceof Error ? err.message : "Unauthorized" });
      }
      return;
    }
    if (res.headersSent) return;
    if (!req.user || !["editor", "admin"].includes(req.user.role)) {
      res.status(403).json({ error: "Forbidden: editor/admin role or valid n8n webhook secret required" });
      return;
    }
  }

  const parsed = GenerateQuestionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid generation payload", details: parsed.error.flatten() });
    return;
  }

  const { category, targetDifficulty, simulateRetry, interactiveMode } = parsed.data;

  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders();

  let closed = false;
  req.on("close", () => {
    closed = true;
  });

  const sendEvent = (event: string, data: unknown) => {
    if (!closed && !res.writableEnded) {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    }
  };

  const workflowRunId = `run-${crypto.randomUUID().slice(0, 8)}`;
  sendEvent("start", { workflowRunId, category, targetDifficulty, interactiveMode });

  try {
    const payload = await executeAndPersistGeneration({
      req,
      workflowRunId,
      category,
      targetDifficulty,
      simulateRetry,
      interactiveMode,
      onTraceStep: (step) => sendEvent("step", step),
    });
    sendEvent("done", payload);
  } catch (err) {
    sendEvent("error", {
      error: err instanceof Error ? err.message : "Streaming generation failed",
      requestId: req.requestId,
    });
  } finally {
    if (!res.writableEnded) res.end();
  }
});

/**
 * GET /api/agent/runs (Editor/Admin)
 * Returns LangGraph execution history + aggregate telemetry (First-Pass Rate, Self-Heal Rate).
 */
agentRouter.get("/runs", authMiddleware, requireRole("editor", "admin"), async (_req, res, next) => {
  try {
    const db = getDb();
    const rows = await db.query<{
      id: string;
      question_id: string | null;
      workflow_run_id: string;
      category: string;
      target_difficulty: number;
      model_name: string;
      retry_count: number;
      is_valid: boolean;
      quality_score: number;
      latency_ms: number;
      verifier_reasoning: string | null;
      trace_steps: unknown[];
      draft_attempts: unknown[];
      blind_payload_hash: string | null;
      n8n_status: string;
      n8n_execution_id: string | null;
      n8n_resume_url: string | null;
      n8n_dispatched_at: string | null;
      n8n_last_error: string | null;
      checkpoint_thread_id: string | null;
      checkpoint_status: string | null;
      decision_source: string | null;
      status: string;
      created_at: string;
    }>("SELECT * FROM agent_generation_logs ORDER BY created_at DESC LIMIT 25");

    const total = rows.rows.length;
    const valid = rows.rows.filter((r) => r.is_valid).length;
    const selfHealed = rows.rows.filter((r) => r.is_valid && r.retry_count > 0).length;

    res.json({
      summary: {
        totalRuns: total,
        validRuns: valid,
        validityRatePct: total > 0 ? Number(((valid / total) * 100).toFixed(1)) : 0,
        selfHealedCount: selfHealed,
      },
      runs: rows.rows,
    });
  } catch (err) {
    next(err);
  }
});

agentRouter.get("/threads/:threadId", authMiddleware, requireRole("editor", "admin"), async (req, res, next) => {
  try {
    const threadId = String(req.params.threadId).trim();
    const state = await inspectHitlThread(threadId);
    if (!state) {
      res.status(404).json({ error: "Checkpoint thread not found" });
      return;
    }
    res.json(state);
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/agent/review-queue (Editor/Admin)
 * Lists pending_review AI puzzles with Verifier trace for Human-in-the-Loop ApprovalGate.
 */
agentRouter.get("/review-queue", authMiddleware, requireRole("editor", "admin"), async (_req, res, next) => {
  try {
    const db = getDb();
    const rows = await db.query(
      `SELECT
         q.id AS question_id,
         q.category,
         q.difficulty_rating,
         q.status,
         q.cognitive_tags,
         qv.prompt_tr,
         qv.prompt_en,
         qv.options_tr,
         qv.options_en,
         qv.correct_option_index,
         qv.explanation_tr,
         qv.explanation_en,
         qv.visual_spec,
         agl.workflow_run_id,
         agl.quality_score,
         agl.retry_count,
         agl.verifier_reasoning,
         agl.trace_steps,
         agl.draft_attempts,
         agl.blind_payload_hash,
         agl.n8n_status,
         agl.n8n_execution_id,
         agl.n8n_resume_url,
         agl.n8n_dispatched_at,
         agl.n8n_last_error,
         agl.checkpoint_thread_id,
         agl.checkpoint_status,
         agl.decision_source,
         q.created_at
       FROM questions q
       JOIN question_versions qv ON qv.id = q.active_version_id
       LEFT JOIN agent_generation_logs agl ON agl.question_id = q.id
       WHERE q.status = 'pending_review'
       ORDER BY q.created_at DESC`
    );
    res.json({ items: rows.rows });
  } catch (err) {
    next(err);
  }
});

/**
 * PATCH /api/agent/questions/:id (Editor/Admin)
 * Allows HITL editing of a pending_review or draft question's stems, options,
 * canonical answer index, explanations, and Elo difficulty rating before publishing.
 */
agentRouter.patch(
  "/questions/:id",
  authMiddleware,
  requireRole("editor", "admin"),
  async (req, res, next) => {
    try {
      const idCheck = UuidSchema.safeParse(String(req.params.id));
      if (!idCheck.success) {
        res.status(400).json({ error: "Invalid question ID format (expected UUID)" });
        return;
      }

      const parsed = UpdateDraftSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: "Invalid draft update payload", details: parsed.error.flatten() });
        return;
      }

      const questionId = idCheck.data;
      const body = parsed.data;
      const db = getDb();

      const outcome = await db.withTransaction(async (tx) => {
        const qRes = await tx.query<{ status: string; active_version_id: string | null }>(
          "SELECT status, active_version_id FROM questions WHERE id = $1",
          [questionId]
        );
        if (qRes.rows.length === 0) {
          return { errorStatus: 404, error: "Question not found" } as const;
        }
        const qRow = qRes.rows[0];
        if (!["draft", "pending_review"].includes(qRow.status)) {
          return {
            errorStatus: 409,
            error: `Cannot edit question in status '${qRow.status}'`,
          } as const;
        }
        if (!qRow.active_version_id) {
          return { errorStatus: 409, error: "Question has no active version to update" } as const;
        }

        await tx.query(
          "UPDATE questions SET difficulty_rating = $1, updated_at = NOW() WHERE id = $2",
          [body.difficultyRating, questionId]
        );

        await tx.query(
          `UPDATE question_versions
           SET prompt_tr = $1,
               prompt_en = $2,
               options_tr = $3::jsonb,
               options_en = $4::jsonb,
               correct_option_index = $5,
               explanation_tr = $6,
               explanation_en = $7
           WHERE id = $8`,
          [
            body.promptTr,
            body.promptEn,
            JSON.stringify(body.optionsTr),
            JSON.stringify(body.optionsEn),
            body.correctOptionIndex,
            body.explanationTr,
            body.explanationEn,
            qRow.active_version_id,
          ]
        );

        return {
          errorStatus: null,
          questionId,
          difficultyRating: body.difficultyRating,
        } as const;
      });

      if (outcome.errorStatus) {
        res.status(outcome.errorStatus).json({ error: outcome.error });
        return;
      }

      res.json({
        ok: true,
        questionId: outcome.questionId,
        difficultyRating: outcome.difficultyRating,
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * POST /api/agent/questions/:id/retry-n8n (Editor/Admin)
 * Re-dispatches the HMAC-signed HITL envelope for a pending_review question to n8n.
 */
agentRouter.post(
  "/questions/:id/retry-n8n",
  authMiddleware,
  requireRole("editor", "admin"),
  async (req, res, next) => {
    try {
      const idCheck = UuidSchema.safeParse(String(req.params.id));
      if (!idCheck.success) {
        res.status(400).json({ error: "Invalid question ID format (expected UUID)" });
        return;
      }
      const questionId = idCheck.data;
      const db = getDb();

      const rows = await db.query<{
        id: string;
        category: string;
        difficulty_rating: number;
        status: string;
        prompt_tr: string;
        prompt_en: string;
        workflow_run_id: string | null;
        quality_score: number | null;
        retry_count: number | null;
        blind_payload_hash: string | null;
        verifier_reasoning: string | null;
      }>(
        `SELECT q.id, q.category, q.difficulty_rating, q.status,
                qv.prompt_tr, qv.prompt_en,
                agl.workflow_run_id, agl.quality_score, agl.retry_count,
                agl.blind_payload_hash, agl.verifier_reasoning
         FROM questions q
         JOIN question_versions qv ON qv.id = q.active_version_id
         LEFT JOIN agent_generation_logs agl ON agl.question_id = q.id
         WHERE q.id = $1`,
        [questionId]
      );
      if (rows.rows.length === 0) {
        res.status(404).json({ error: "Question not found" });
        return;
      }
      const row = rows.rows[0];
      if (row.status !== "pending_review") {
        res.status(409).json({ error: `Cannot re-dispatch question in status '${row.status}'` });
        return;
      }

      const callbackUrl = `${req.protocol}://${req.get("host")}/api/agent/questions/${questionId}/n8n-decision`;
      const dispatch = await dispatchVerifiedDraftToN8n({
        questionId,
        workflowRunId: row.workflow_run_id ?? `retry-${crypto.randomUUID().slice(0, 8)}`,
        category: row.category,
        eloRating: row.difficulty_rating,
        qualityScore: row.quality_score ?? 85,
        retryCount: row.retry_count ?? 0,
        blindPayloadHash: row.blind_payload_hash ?? "",
        stemTr: row.prompt_tr,
        stemEn: row.prompt_en,
        verifierReasoning: row.verifier_reasoning ?? "",
        callbackUrl,
      });

      await db.query(
        `UPDATE agent_generation_logs
         SET n8n_status = $1,
             n8n_execution_id = $2,
             n8n_resume_url = $3,
             n8n_dispatched_at = $4,
             n8n_last_error = $5
         WHERE question_id = $6`,
        [
          dispatch.n8nStatus,
          dispatch.n8nExecutionId,
          dispatch.n8nResumeUrl,
          dispatch.n8nDispatchedAt,
          dispatch.n8nLastError,
          questionId,
        ]
      );

      res.json({
        ok: true,
        questionId,
        n8nRouting: {
          status: dispatch.n8nStatus,
          executionId: dispatch.n8nExecutionId,
          resumeUrl: dispatch.n8nResumeUrl,
          dispatchedAt: dispatch.n8nDispatchedAt,
          lastError: dispatch.n8nLastError,
          signature: dispatch.signature,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * Shared atomic CAS decision handler protecting against split-brain races
 * between in-app Studio actions and asynchronous n8n editor callbacks.
 */
async function applyAtomicQuestionDecision(params: {
  questionId: string;
  targetStatus: "published" | "archived";
  source: "studio_ui" | "n8n_callback";
  n8nExecutionId?: string;
}) {
  const db = getDb();
  const n8nTerminalStatus =
    params.targetStatus === "published"
      ? params.source === "n8n_callback"
        ? "approved_n8n"
        : "approved_studio"
      : params.source === "n8n_callback"
        ? "rejected_n8n"
        : "rejected_studio";
  const logStatus = params.targetStatus === "published" ? "published" : "rejected";

  const result = await db.withTransaction(async (tx) => {
    const cas = await tx.query<{ id: string; status: string }>(
      "UPDATE questions SET status = $2, updated_at = NOW() WHERE id = $1 AND status = 'pending_review' RETURNING id, status",
      [params.questionId, params.targetStatus]
    );

    if (cas.rows.length > 0) {
      await tx.query(
        `UPDATE agent_generation_logs
         SET status = $1,
             n8n_status = $2,
             decision_source = $3,
             n8n_execution_id = COALESCE($4, n8n_execution_id)
         WHERE question_id = $5`,
        [logStatus, n8nTerminalStatus, params.source, params.n8nExecutionId ?? null, params.questionId]
      );
      const logRes = await tx.query<{
        checkpoint_thread_id: string | null;
        checkpoint_status: string | null;
        trace_steps: unknown[] | null;
      }>(
        `SELECT checkpoint_thread_id, checkpoint_status, trace_steps
         FROM agent_generation_logs
         WHERE question_id = $1`,
        [params.questionId]
      );
      const countRes = await tx.query<{ count: string }>(
        "SELECT COUNT(*)::text AS count FROM questions WHERE status = 'published'"
      );
      return {
        outcome: "applied" as const,
        status: cas.rows[0].status,
        n8nStatus: n8nTerminalStatus,
        decisionSource: params.source,
        publishedQuestions: Number(countRes.rows[0]?.count ?? 0),
        checkpointThreadId: logRes.rows[0]?.checkpoint_thread_id ?? null,
        checkpointStatus: logRes.rows[0]?.checkpoint_status ?? null,
        traceSteps: Array.isArray(logRes.rows[0]?.trace_steps) ? logRes.rows[0].trace_steps : [],
      };
    }

    const existing = await tx.query<{
      status: string;
      n8n_status: string | null;
      decision_source: string | null;
    }>(
      `SELECT q.status, agl.n8n_status, agl.decision_source
       FROM questions q
       LEFT JOIN agent_generation_logs agl ON agl.question_id = q.id
       WHERE q.id = $1`,
      [params.questionId]
    );
    if (existing.rows.length === 0) {
      return { outcome: "not_found" as const };
    }
    const row = existing.rows[0];
    if (row.status === params.targetStatus) {
      return {
        outcome: "idempotent" as const,
        status: row.status,
        n8nStatus: row.n8n_status,
        decisionSource: row.decision_source,
      };
    }
    return {
      outcome: "conflict" as const,
      currentStatus: row.status,
      n8nStatus: row.n8n_status,
      decisionSource: row.decision_source,
    };
  });

  if (result.outcome === "applied" && result.checkpointThreadId && result.checkpointStatus === "interrupted") {
    const resumed = await resumeHitlThread({
      threadId: result.checkpointThreadId,
      decision: params.targetStatus === "published" ? "approve" : "reject",
      source: params.source,
    });
    const nextTraceSteps = resumed.traceStep ? [...result.traceSteps, resumed.traceStep] : result.traceSteps;
    await db.query(
      `UPDATE agent_generation_logs
       SET checkpoint_status = 'completed',
           trace_steps = $2::jsonb
       WHERE question_id = $1`,
      [params.questionId, JSON.stringify(nextTraceSteps)]
    );
  }

  if (result.outcome === "applied") {
    return {
      outcome: result.outcome,
      status: result.status,
      n8nStatus: result.n8nStatus,
      decisionSource: result.decisionSource,
      publishedQuestions: result.publishedQuestions,
    };
  }

  return result;
}

/**
 * POST /api/agent/questions/:id/n8n-decision
 * Bidirectional n8n editor callback (accepts X-N8N-Secret, valid HMAC X-ZekaLab-Signature,
 * or Editor/Admin demo auth for local dry-run simulation).
 */
agentRouter.post("/questions/:id/n8n-decision", async (req, res, next) => {
  try {
    const rawBody: Buffer | string =
      req.rawBody && req.rawBody.length > 0 ? req.rawBody : JSON.stringify(req.body ?? {});
    const timestampHeader = req.header("x-zekalab-timestamp");
    const sigHeader = req.header("x-zekalab-signature");
    const isSecretValid = hasValidWebhookSecret(req);
    const isSigValid = verifyN8nSignature(rawBody, sigHeader, { timestampHeader });

    if (!isSecretValid && !isSigValid) {
      await new Promise<void>((resolve, reject) => {
        authMiddleware(req, res, (err?: unknown) => (err ? reject(err) : resolve()));
      });
      if (res.headersSent) return;
      if (!req.user || !["editor", "admin"].includes(req.user.role)) {
        res.status(403).json({ error: "Forbidden: valid n8n secret, HMAC signature, or editor/admin role required" });
        return;
      }
    }

    const idCheck = UuidSchema.safeParse(String(req.params.id));
    if (!idCheck.success) {
      res.status(400).json({ error: "Invalid question ID format (expected UUID)" });
      return;
    }
    const parsed = N8nDecisionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid n8n decision payload", details: parsed.error.flatten() });
      return;
    }

    const questionId = idCheck.data;
    const targetStatus = parsed.data.decision === "approve" ? "published" : "archived";
    const result = await applyAtomicQuestionDecision({
      questionId,
      targetStatus,
      source: "n8n_callback",
      n8nExecutionId: parsed.data.n8nExecutionId,
    });

    if (result.outcome === "not_found") {
      res.status(404).json({ error: "Question not found" });
      return;
    }
    if (result.outcome === "conflict") {
      res.status(409).json({
        error: `Question already resolved as '${result.currentStatus}' via ${result.decisionSource ?? "studio_ui"}`,
        currentStatus: result.currentStatus,
        n8nStatus: result.n8nStatus,
        decisionSource: result.decisionSource,
      });
      return;
    }
    if (result.outcome === "idempotent") {
      res.json({
        ok: true,
        idempotent: true,
        questionId,
        status: result.status,
        n8nStatus: result.n8nStatus,
        decisionSource: result.decisionSource,
      });
      return;
    }

    if (targetStatus === "published") {
      await firebaseProjection.updatePublicStats({
        publishedQuestions: result.publishedQuestions,
        updatedAt: new Date().toISOString(),
      });
    }

    res.json({
      ok: true,
      idempotent: false,
      questionId,
      status: result.status,
      n8nStatus: result.n8nStatus,
      decisionSource: result.decisionSource,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/agent/questions/:id/publish
 * HITL Approve & Publish (callable from Editor UI OR n8n Wait-resume webhook).
 */
agentRouter.post("/questions/:id/publish", async (req, res, next) => {
  try {
    const isWebhook = hasValidWebhookSecret(req);
    if (!isWebhook) {
      await new Promise<void>((resolve, reject) => {
        authMiddleware(req, res, (err?: unknown) => (err ? reject(err) : resolve()));
      });
      if (res.headersSent) return;
      if (!req.user || !["editor", "admin"].includes(req.user.role)) {
        res.status(403).json({ error: "Forbidden" });
        return;
      }
    }

    const idCheck = UuidSchema.safeParse(String(req.params.id));
    if (!idCheck.success) {
      res.status(400).json({ error: "Invalid question ID format (expected UUID)" });
      return;
    }
    const questionId = idCheck.data;
    const result = await applyAtomicQuestionDecision({
      questionId,
      targetStatus: "published",
      source: isWebhook ? "n8n_callback" : "studio_ui",
    });

    if (result.outcome === "not_found") {
      res.status(404).json({ error: "Question not found" });
      return;
    }
    if (result.outcome === "conflict") {
      res.status(409).json({
        error: `Question already resolved as '${result.currentStatus}' via ${result.decisionSource ?? "n8n_callback"}`,
        currentStatus: result.currentStatus,
        n8nStatus: result.n8nStatus,
        decisionSource: result.decisionSource,
      });
      return;
    }
    if (result.outcome === "idempotent") {
      res.json({ ok: true, idempotent: true, questionId, status: result.status, n8nStatus: result.n8nStatus });
      return;
    }

    await firebaseProjection.updatePublicStats({
      publishedQuestions: result.publishedQuestions,
      updatedAt: new Date().toISOString(),
    });

    res.json({
      ok: true,
      idempotent: false,
      questionId,
      status: result.status,
      n8nStatus: result.n8nStatus,
      decisionSource: result.decisionSource,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/agent/questions/:id/reject (Editor/Admin)
 */
agentRouter.post(
  "/questions/:id/reject",
  authMiddleware,
  requireRole("editor", "admin"),
  async (req, res, next) => {
    try {
      const idCheck = UuidSchema.safeParse(String(req.params.id));
      if (!idCheck.success) {
        res.status(400).json({ error: "Invalid question ID format (expected UUID)" });
        return;
      }
      const questionId = idCheck.data;
      const result = await applyAtomicQuestionDecision({
        questionId,
        targetStatus: "archived",
        source: "studio_ui",
      });
      if (result.outcome === "not_found") {
        res.status(404).json({ error: "Question not found" });
        return;
      }
      if (result.outcome === "conflict") {
        res.status(409).json({
          error: `Question already resolved as '${result.currentStatus}' via ${result.decisionSource ?? "n8n_callback"}`,
          currentStatus: result.currentStatus,
          n8nStatus: result.n8nStatus,
          decisionSource: result.decisionSource,
        });
        return;
      }
      res.json({
        ok: true,
        idempotent: result.outcome === "idempotent",
        questionId,
        status: result.status,
        n8nStatus: result.n8nStatus,
        decisionSource: result.decisionSource,
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * POST /api/agent/sessions/:id/hint
 * Stateful Socratic Hint Agent (max 2 hints per question per session).
 */
agentRouter.post("/sessions/:id/hint", authMiddleware, hintLimiter, async (req, res, next) => {
  try {
    const idCheck = UuidSchema.safeParse(String(req.params.id));
    if (!idCheck.success) {
      res.status(400).json({ error: "Invalid session ID format (expected UUID)" });
      return;
    }
    const parsed = HintRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid hint request", details: parsed.error.flatten() });
      return;
    }

    const sessionId = idCheck.data;
    const { questionVersionId, locale } = parsed.data;
    const user = req.user!;
    const db = getDb();

    const sRows = await db.query<{ user_id: string; status: string; question_version_ids: string[] }>(
      "SELECT user_id, status, question_version_ids FROM sessions WHERE id = $1",
      [sessionId]
    );
    if (sRows.rows.length === 0) {
      res.status(404).json({ error: "Session not found" });
      return;
    }
    if (sRows.rows[0].user_id !== user.id) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    if (sRows.rows[0].status !== "active") {
      res.status(409).json({ error: "Session is not active" });
      return;
    }
    if (!sRows.rows[0].question_version_ids.includes(questionVersionId)) {
      res.status(400).json({ error: "Question version does not belong to this session" });
      return;
    }

    const existingHints = await db.query<{ hint_level: number }>(
      "SELECT hint_level FROM session_hints WHERE session_id = $1 AND question_version_id = $2 ORDER BY hint_level ASC",
      [sessionId, questionVersionId]
    );

    const nextLevel = existingHints.rows.length + 1;
    if (nextLevel > 2) {
      res.status(409).json({ error: "Maximum 2 Socratic hints allowed per question" });
      return;
    }

    const qvRows = await db.query<{
      category: "logic" | "numeric" | "verbal" | "spatial";
      options_tr: [string, string, string, string];
      options_en: [string, string, string, string];
      correct_option_index: number;
      cognitive_tags: string[];
    }>(
      `SELECT q.category, qv.options_tr, qv.options_en, qv.correct_option_index, q.cognitive_tags
       FROM question_versions qv
       JOIN questions q ON q.id = qv.question_id
       WHERE qv.id = $1`,
      [questionVersionId]
    );
    if (qvRows.rows.length === 0) {
      res.status(404).json({ error: "Question version not found" });
      return;
    }

    const qv = qvRows.rows[0];
    const hint = generateSocraticHint({
      category: qv.category,
      hintLevel: nextLevel as 1 | 2,
      locale,
      options: locale === "tr" ? qv.options_tr : qv.options_en,
      correctOptionIndex: qv.correct_option_index,
      cognitiveTags: qv.cognitive_tags,
    });

    await db.query(
      `INSERT INTO session_hints (session_id, question_version_id, hint_level, hint_text)
       VALUES ($1, $2, $3, $4)`,
      [sessionId, questionVersionId, hint.hintLevel, hint.hintText]
    );

    res.json(hint);
  } catch (err) {
    next(err);
  }
});
