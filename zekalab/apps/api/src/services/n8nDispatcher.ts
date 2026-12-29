import crypto from "node:crypto";
import type { HumanInterruptEnvelope, N8nRoutingStatus } from "@zekalab/shared";
import { env } from "../config/env.js";

export const N8N_SIGNATURE_MAX_SKEW_SEC = 300;

export function signN8nPayload(payload: string | Buffer, secret = env.N8N_WEBHOOK_SECRET): string {
  const hmac =
    typeof payload === "string"
      ? crypto.createHmac("sha256", secret).update(payload, "utf8")
      : crypto.createHmac("sha256", secret).update(payload);
  return `sha256=${hmac.digest("hex")}`;
}

export function signN8nTimestampedPayload(
  payload: string | Buffer,
  timestampSec: string,
  secret = env.N8N_WEBHOOK_SECRET
): string {
  const hmac = crypto.createHmac("sha256", secret).update(`${timestampSec}.`, "utf8");
  if (typeof payload === "string") {
    hmac.update(payload, "utf8");
  } else {
    hmac.update(payload);
  }
  return `sha256=${hmac.digest("hex")}`;
}

export function verifyN8nSignature(
  rawPayload: string | Buffer,
  sigHeader: string | undefined,
  secretOrOptions?:
    | string
    | { secret?: string; timestampHeader?: string; maxSkewSec?: number; nowMs?: number }
): boolean {
  if (!sigHeader) return false;
  const options =
    typeof secretOrOptions === "string" ? { secret: secretOrOptions } : secretOrOptions ?? {};
  const secret = options.secret ?? env.N8N_WEBHOOK_SECRET;
  const { timestampHeader, maxSkewSec = N8N_SIGNATURE_MAX_SKEW_SEC, nowMs = Date.now() } = options;

  let expected: string;
  if (timestampHeader !== undefined) {
    if (!/^\d+$/.test(timestampHeader)) return false;
    const parsedTs = Number.parseInt(timestampHeader, 10);
    if (Math.abs(Math.floor(nowMs / 1000) - parsedTs) > maxSkewSec) return false;
    expected = signN8nTimestampedPayload(rawPayload, timestampHeader, secret);
  } else {
    expected = signN8nPayload(rawPayload, secret);
  }

  const a = Buffer.from(sigHeader, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export interface DispatchDraftInput {
  questionId: string;
  workflowRunId: string;
  category: string;
  eloRating: number;
  qualityScore: number;
  retryCount: number;
  blindPayloadHash: string;
  stemTr: string;
  stemEn: string;
  verifierReasoning: string;
  callbackUrl: string;
  webhookUrlOverride?: string;
  fetchImpl?: typeof fetch;
}

export interface DispatchDraftResult {
  n8nStatus: N8nRoutingStatus;
  n8nExecutionId: string | null;
  n8nResumeUrl: string | null;
  n8nDispatchedAt: string;
  n8nLastError: string | null;
  signature: string;
  interruptEnvelope: HumanInterruptEnvelope;
  latencyMs: number;
}

/**
 * Outbound n8n HITL dispatcher: sends a verified pending_review puzzle and its
 * HumanInterruptEnvelope to n8n for editor approval, signed with HMAC-SHA256.
 * When N8N_HITL_WEBHOOK_URL is unset (default local/CI dev), creates a signed
 * local dry-run envelope with status 'local_only' so the UI remains fully testable.
 */
export async function dispatchVerifiedDraftToN8n(
  input: DispatchDraftInput
): Promise<DispatchDraftResult> {
  const t0 = Date.now();
  const dispatchedAt = new Date().toISOString();

  const interruptEnvelope: HumanInterruptEnvelope = {
    action: "publish_puzzle",
    questionId: input.questionId,
    workflowRunId: input.workflowRunId,
    holds: [
      "Publish to PostgreSQL questions table",
      "Project live counts to Cloud Firestore",
    ],
    allowAccept: true,
    allowEdit: true,
    allowReject: true,
  };

  const payload = {
    event: "puzzle.pending_review",
    questionId: input.questionId,
    workflowRunId: input.workflowRunId,
    category: input.category,
    eloRating: input.eloRating,
    qualityScore: input.qualityScore,
    retryCount: input.retryCount,
    blindPayloadHash: input.blindPayloadHash,
    stemTr: input.stemTr,
    stemEn: input.stemEn,
    verifierReasoning: input.verifierReasoning,
    callbackUrl: input.callbackUrl,
    interruptEnvelope,
    dispatchedAt,
  };

  const payloadJson = JSON.stringify(payload);
  const timestampSec = String(Math.floor(Date.now() / 1000));
  const signature = signN8nTimestampedPayload(payloadJson, timestampSec);
  const targetUrl = (input.webhookUrlOverride ?? env.N8N_HITL_WEBHOOK_URL).trim();

  if (!targetUrl) {
    return {
      n8nStatus: "local_only",
      n8nExecutionId: `local-${input.workflowRunId}`,
      n8nResumeUrl: null,
      n8nDispatchedAt: dispatchedAt,
      n8nLastError: null,
      signature,
      interruptEnvelope,
      latencyMs: Math.max(1, Date.now() - t0 + 1),
    };
  }

  const doFetch = input.fetchImpl ?? fetch;
  try {
    const res = await doFetch(targetUrl, {
      method: "POST",
      signal: AbortSignal.timeout(2500),
      headers: {
        "Content-Type": "application/json",
        "X-N8N-Secret": env.N8N_WEBHOOK_SECRET,
        "X-ZekaLab-Timestamp": timestampSec,
        "X-ZekaLab-Signature": signature,
        "X-Idempotency-Key": `${input.workflowRunId}:${input.questionId}`,
      },
      body: payloadJson,
    });

    if (!res.ok) {
      return {
        n8nStatus: "webhook_failed",
        n8nExecutionId: null,
        n8nResumeUrl: null,
        n8nDispatchedAt: dispatchedAt,
        n8nLastError: `n8n webhook responded with HTTP ${res.status}`,
        signature,
        interruptEnvelope,
        latencyMs: Math.max(1, Date.now() - t0),
      };
    }

    const body = (await res.json().catch(() => ({}))) as {
      executionId?: string;
      resumeUrl?: string;
    };

    return {
      n8nStatus: "delivered",
      n8nExecutionId: body.executionId ?? `n8n-${input.workflowRunId}`,
      n8nResumeUrl: body.resumeUrl ?? null,
      n8nDispatchedAt: dispatchedAt,
      n8nLastError: null,
      signature,
      interruptEnvelope,
      latencyMs: Math.max(1, Date.now() - t0),
    };
  } catch (err) {
    return {
      n8nStatus: "webhook_failed",
      n8nExecutionId: null,
      n8nResumeUrl: null,
      n8nDispatchedAt: dispatchedAt,
      n8nLastError: err instanceof Error ? err.message : String(err),
      signature,
      interruptEnvelope,
      latencyMs: Math.max(1, Date.now() - t0),
    };
  }
}
