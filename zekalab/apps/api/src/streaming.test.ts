import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import { initDatabase } from "./db/client.js";
import { createApp } from "./app.js";

interface SseEvent {
  event: string;
  data: Record<string, unknown>;
}

function parseSseFrames(raw: string): SseEvent[] {
  const frames: SseEvent[] = [];
  for (const chunk of raw.split(/\r?\n\r?\n/)) {
    const trimmed = chunk.trim();
    if (!trimmed) continue;

    let event = "message";
    const dataLines: string[] = [];

    for (const line of trimmed.split(/\r?\n/)) {
      if (line.startsWith("event:")) {
        event = line.slice("event:".length).trim();
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice("data:".length).trim());
      }
    }

    if (dataLines.length === 0) continue;
    const rawData = dataLines.join("\n");
    const parsed = JSON.parse(rawData) as Record<string, unknown>;
    frames.push({ event, data: parsed });
  }
  return frames;
}

describe("ZekaLab LangGraph SSE Streaming", () => {
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    await initDatabase();
    app = createApp();
  });

  it("streams start, ordered LangGraph node steps, and final done payload over text/event-stream", async () => {
    const res = await request(app)
      .post("/api/agent/generate-question/stream")
      .set("X-Demo-Role", "editor")
      .send({
        category: "logic",
        targetDifficulty: 1420,
        simulateRetry: true,
        interactiveMode: true,
      });

    expect(res.status).toBe(200);
    expect(String(res.headers["content-type"] ?? "")).toMatch(/text\/event-stream/i);

    const events = parseSseFrames(res.text);
    expect(events.length).toBeGreaterThanOrEqual(9);

    const startEvent = events[0];
    expect(startEvent.event).toBe("start");
    expect(typeof startEvent.data.workflowRunId).toBe("string");
    expect((startEvent.data.workflowRunId as string).length).toBeGreaterThan(0);

    const stepEvents = events.filter((e) => e.event === "step");
    expect(stepEvents.length).toBeGreaterThanOrEqual(7);

    const hasStep = (node: string, status?: string): boolean =>
      stepEvents.some(
        (s) => s.data.node === node && (status === undefined || s.data.status === status)
      );

    expect(hasStep("generatorNode")).toBe(true);
    expect(hasStep("blindSolverNode")).toBe(true);
    expect(hasStep("judgeNode", "retry")).toBe(true);
    expect(hasStep("judgeNode", "passed")).toBe(true);
    expect(hasStep("calibratorNode")).toBe(true);
    expect(hasStep("n8nRouterNode")).toBe(true);

    const doneEvent = events[events.length - 1];
    expect(doneEvent.event).toBe("done");
    expect(doneEvent.data.isValid).toBe(true);
    expect(doneEvent.data.retryCount).toBe(1);
    expect(Boolean(doneEvent.data.questionId)).toBe(true);
    expect(String(doneEvent.data.blindPayloadHash ?? "")).toMatch(/^[0-9a-f]{16}$/);
    expect(Array.isArray(doneEvent.data.draftAttempts)).toBe(true);
    expect(doneEvent.data.draftAttempts as unknown[]).toHaveLength(2);
  });

  it("blocks player role with 403 JSON before opening SSE stream", async () => {
    const res = await request(app)
      .post("/api/agent/generate-question/stream")
      .set("X-Demo-Role", "player")
      .send({
        category: "logic",
        targetDifficulty: 1420,
        simulateRetry: true,
        interactiveMode: true,
      });

    expect(res.status).toBe(403);
    expect(String(res.headers["content-type"] ?? "")).toMatch(/application\/json/i);
  });
});
