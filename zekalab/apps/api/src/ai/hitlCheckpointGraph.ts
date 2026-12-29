import {
  Annotation,
  Command,
  END,
  START,
  StateGraph,
  interrupt,
} from "@langchain/langgraph";
import type {
  AgentTraceStep,
  CheckpointStatus,
  DecisionSource,
  HumanInterruptEnvelope,
} from "@zekalab/shared";
import {
  ZekaPostgresCheckpointSaver,
  countThreadCheckpoints,
} from "./pgCheckpointer.js";

export const zekaHitlCheckpointer = new ZekaPostgresCheckpointSaver();

const HitlApprovalState = Annotation.Root({
  questionId: Annotation<string>(),
  workflowRunId: Annotation<string>(),
  blindPayloadHash: Annotation<string>(),
  interruptEnvelope: Annotation<HumanInterruptEnvelope | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),
  decision: Annotation<"approve" | "reject" | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),
  decisionSource: Annotation<DecisionSource | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),
  editorNote: Annotation<string | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),
  traceStep: Annotation<AgentTraceStep | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),
});

type HitlStateType = typeof HitlApprovalState.State;

interface HitlResumePayload {
  decision: "approve" | "reject";
  source: DecisionSource;
  editorNote?: string;
}

function stageInterruptNode(_state: HitlStateType): Partial<HitlStateType> {
  return {};
}

function humanApprovalGateNode(state: HitlStateType): Partial<HitlStateType> {
  const resumePayload = interrupt(state.interruptEnvelope) as HitlResumePayload;
  return {
    decision: resumePayload.decision,
    decisionSource: resumePayload.source,
    editorNote: resumePayload.editorNote ?? null,
  };
}

function finalizeDecisionNode(state: HitlStateType): Partial<HitlStateType> {
  const traceStep: AgentTraceStep = {
    node: "hitlGateNode",
    status: state.decision === "approve" ? "passed" : "failed",
    latencyMs: 2,
    summary: `HITL checkpoint resumed: ${state.decision} via ${state.decisionSource}`,
    attempt: 1,
  };

  return { traceStep };
}

export const hitlApprovalGraph = new StateGraph(HitlApprovalState)
  .addNode("stageInterruptNode", stageInterruptNode)
  .addNode("humanApprovalGateNode", humanApprovalGateNode)
  .addNode("finalizeDecisionNode", finalizeDecisionNode)
  .addEdge(START, "stageInterruptNode")
  .addEdge("stageInterruptNode", "humanApprovalGateNode")
  .addEdge("humanApprovalGateNode", "finalizeDecisionNode")
  .addEdge("finalizeDecisionNode", END)
  .compile({ checkpointer: zekaHitlCheckpointer });

function extractInterrupts(
  tasks: ReadonlyArray<{ interrupts?: ReadonlyArray<unknown> }>
): unknown[] {
  return tasks.flatMap((task) => task.interrupts ?? []);
}

export async function pauseHitlThread(input: {
  threadId: string;
  questionId: string;
  workflowRunId: string;
  blindPayloadHash: string;
  interruptEnvelope: HumanInterruptEnvelope;
}) {
  const config = { configurable: { thread_id: input.threadId } };

  await hitlApprovalGraph.invoke(
    {
      questionId: input.questionId,
      workflowRunId: input.workflowRunId,
      blindPayloadHash: input.blindPayloadHash,
      interruptEnvelope: input.interruptEnvelope,
    },
    config
  );

  const state = await hitlApprovalGraph.getState(config);
  const interrupts = extractInterrupts(state.tasks);

  return {
    threadId: input.threadId,
    checkpointId: state.config.configurable?.checkpoint_id ?? null,
    status: "interrupted" as CheckpointStatus,
    interrupts,
  };
}

export async function resumeHitlThread(input: {
  threadId: string;
  decision: "approve" | "reject";
  source: DecisionSource;
  editorNote?: string;
}) {
  const config = { configurable: { thread_id: input.threadId } };

  const result = await hitlApprovalGraph.invoke(
    new Command({
      resume: {
        decision: input.decision,
        source: input.source,
        editorNote: input.editorNote,
      },
    }),
    config
  );

  const state = await hitlApprovalGraph.getState(config);

  return {
    threadId: input.threadId,
    checkpointId: state.config.configurable?.checkpoint_id ?? null,
    status: "completed" as CheckpointStatus,
    decision: result.decision,
    source: result.decisionSource,
    traceStep: result.traceStep,
  };
}

export async function inspectHitlThread(threadId: string) {
  const config = { configurable: { thread_id: threadId } };
  const [state, checkpointCount] = await Promise.all([
    hitlApprovalGraph.getState(config),
    countThreadCheckpoints(threadId),
  ]);

  if (checkpointCount === 0) {
    return null;
  }

  const next = state.next ?? [];
  const interrupts = extractInterrupts(state.tasks);
  const status: CheckpointStatus =
    next.length > 0 && interrupts.length > 0
      ? "interrupted"
      : next.length === 0
        ? "completed"
        : "resumed";

  return {
    threadId,
    checkpointId: state.config.configurable?.checkpoint_id ?? null,
    status,
    next,
    interrupts,
    checkpointCount,
    values: state.values,
  };
}
