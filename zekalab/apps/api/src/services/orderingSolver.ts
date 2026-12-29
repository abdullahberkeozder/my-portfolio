import type { OrderingConstraint, OrderingSlotsSpec } from "@zekalab/shared";

function permuteTokens(items: string[]): string[][] {
  if (items.length <= 1) return [items];
  const out: string[][] = [];
  for (let i = 0; i < items.length; i++) {
    const rest = [...items.slice(0, i), ...items.slice(i + 1)];
    for (const tail of permuteTokens(rest)) {
      out.push([items[i], ...tail]);
    }
  }
  return out;
}

function matchesConstraint(order: string[], c: OrderingConstraint): boolean {
  const tokenIdx = order.indexOf(c.token);
  if (tokenIdx === -1) return false;
  if (c.kind === "fixed" && typeof c.position === "number") return tokenIdx === c.position - 1;
  if (c.kind === "not_at" && typeof c.position === "number") return tokenIdx !== c.position - 1;
  if (c.kind === "immediately_after" && c.target) {
    const targetIdx = order.indexOf(c.target);
    return targetIdx !== -1 && tokenIdx === targetIdx + 1;
  }
  if (c.kind === "before" && c.target) {
    const targetIdx = order.indexOf(c.target);
    return targetIdx !== -1 && tokenIdx < targetIdx;
  }
  return false;
}

/**
 * Deterministic Neuro-Symbolic constraint solver for ordering_slots puzzles.
 * Enumerates all N! permutations (e.g. 4! = 24) and returns every valid assignment.
 */
export function solveOrderingConstraints(spec: OrderingSlotsSpec): string[][] {
  return permuteTokens(spec.tokens).filter((perm) =>
    spec.constraints.every((c) => matchesConstraint(perm, c))
  );
}
