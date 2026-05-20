import type { TestStep, TestSuite } from "@/types/test-suite";

const KEY_PREFIX = "foundry-test-suite:";

const storageKey = (agentId: string) => `${KEY_PREFIX}${agentId}`;

export function emptySuite(agentId: string): TestSuite {
  return {
    version: 1,
    agentId,
    name: "Test suite",
    steps: [],
    updatedAt: new Date().toISOString(),
  };
}

export function loadSuite(agentId: string): TestSuite {
  try {
    const raw = localStorage.getItem(storageKey(agentId));
    if (!raw) return emptySuite(agentId);
    const parsed = JSON.parse(raw);
    if (!isValidSuite(parsed)) return emptySuite(agentId);
    return { ...parsed, agentId };
  } catch {
    return emptySuite(agentId);
  }
}

export function saveSuite(agentId: string, suite: TestSuite): void {
  const payload: TestSuite = {
    ...suite,
    agentId,
    updatedAt: new Date().toISOString(),
  };
  localStorage.setItem(storageKey(agentId), JSON.stringify(payload));
}

export function clearSuite(agentId: string): void {
  localStorage.removeItem(storageKey(agentId));
}

export function exportJson(suite: TestSuite): string {
  return JSON.stringify(suite, null, 2);
}

export function importJson(text: string, agentId: string): TestSuite {
  const parsed = JSON.parse(text);
  if (!isValidSuite(parsed)) {
    throw new Error("JSON inválido: no es una test suite reconocible.");
  }
  return { ...parsed, agentId, updatedAt: new Date().toISOString() };
}

function isValidSuite(value: unknown): value is TestSuite {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  if (v.version !== 1) return false;
  if (typeof v.name !== "string") return false;
  if (!Array.isArray(v.steps)) return false;
  return v.steps.every(isValidStep);
}

function isValidStep(value: unknown): value is TestStep {
  if (!value || typeof value !== "object") return false;
  const s = value as Record<string, unknown>;
  if (typeof s.id !== "string") return false;
  if (s.kind === "message") return typeof s.content === "string";
  if (s.kind === "delay") return typeof s.ms === "number" && s.ms >= 0;
  if (s.kind === "breakpoint")
    return s.label === undefined || typeof s.label === "string";
  return false;
}

let stepCounter = 0;
export function newStepId(): string {
  return `step-${Date.now().toString(36)}-${++stepCounter}`;
}
