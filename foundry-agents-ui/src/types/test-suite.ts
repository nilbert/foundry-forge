export type TestStepKind = "message" | "delay" | "breakpoint";

export type TestStep =
  | { id: string; kind: "message"; content: string }
  | { id: string; kind: "delay"; ms: number }
  | { id: string; kind: "breakpoint"; label?: string };

export interface TestSuite {
  version: 1;
  agentId: string;
  name: string;
  steps: TestStep[];
  updatedAt: string;
}

export type StepStatus = "pending" | "running" | "done" | "skipped" | "error";

export type RunnerMode = "idle" | "running" | "paused" | "manual";
