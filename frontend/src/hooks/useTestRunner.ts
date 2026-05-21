import { useCallback, useEffect, useRef, useState } from "react";
import type { UseChatRunnerResult } from "@/hooks/useChatRunner";
import type {
  RunnerMode,
  StepStatus,
  TestStep,
} from "@/types/test-suite";

export interface UseTestRunnerResult {
  chat: UseChatRunnerResult;
  status: Record<string, StepStatus>;
  currentIdx: number;
  mode: RunnerMode;
  play: () => void;
  pause: () => void;
  stepOnce: () => void;
  stop: () => void;
  takeover: () => void;
  resumeScript: () => void;
  resetRun: () => void;
}

export function useTestRunner(
  chat: UseChatRunnerResult,
  steps: TestStep[]
): UseTestRunnerResult {
  const [status, setStatus] = useState<Record<string, StepStatus>>({});
  const [currentIdx, setCurrentIdx] = useState(0);
  const [mode, setMode] = useState<RunnerMode>("idle");

  const stepsRef = useRef<TestStep[]>(steps);
  useEffect(() => {
    stepsRef.current = steps;
  }, [steps]);

  const modeRef = useRef<RunnerMode>(mode);
  const applyMode = useCallback((next: RunnerMode) => {
    modeRef.current = next;
    setMode(next);
  }, []);

  const idxRef = useRef(currentIdx);
  const applyIdx = useCallback((next: number) => {
    idxRef.current = next;
    setCurrentIdx(next);
  }, []);

  const pendingDelayRef = useRef<{ timer: number; resolve: () => void } | null>(
    null
  );
  const runningRef = useRef(false);

  const cancelDelay = useCallback(() => {
    const pending = pendingDelayRef.current;
    if (pending) {
      clearTimeout(pending.timer);
      pendingDelayRef.current = null;
      pending.resolve();
    }
  }, []);

  const runStep = useCallback(
    async (step: TestStep): Promise<"ok" | "breakpoint" | "error"> => {
      setStatus((prev) => ({ ...prev, [step.id]: "running" }));

      if (step.kind === "message") {
        try {
          await chat.sendMessage(step.content);
          setStatus((prev) => ({ ...prev, [step.id]: "done" }));
          return "ok";
        } catch {
          setStatus((prev) => ({ ...prev, [step.id]: "error" }));
          return "error";
        }
      }

      if (step.kind === "delay") {
        await new Promise<void>((resolve) => {
          const timer = window.setTimeout(() => {
            pendingDelayRef.current = null;
            resolve();
          }, Math.max(0, step.ms));
          pendingDelayRef.current = { timer, resolve };
        });
        setStatus((prev) => ({ ...prev, [step.id]: "done" }));
        return "ok";
      }

      // breakpoint
      setStatus((prev) => ({ ...prev, [step.id]: "done" }));
      return "breakpoint";
    },
    [chat]
  );

  const runLoop = useCallback(
    async (singleStep: boolean) => {
      if (runningRef.current) return;
      runningRef.current = true;
      applyMode("running");

      try {
        while (true) {
          if (modeRef.current !== "running") break;

          const idx = idxRef.current;
          const current = stepsRef.current[idx];
          if (!current) break;

          applyIdx(idx);

          const result = await runStep(current);

          if (modeRef.current !== "running") break;

          if (result === "error") {
            applyMode("paused");
            break;
          }

          const nextIdx = idx + 1;
          applyIdx(nextIdx);

          if (result === "breakpoint") {
            applyMode("paused");
            break;
          }

          if (nextIdx >= stepsRef.current.length) {
            applyMode("idle");
            break;
          }

          if (singleStep) {
            applyMode("paused");
            break;
          }
        }
      } finally {
        runningRef.current = false;
      }
    },
    [runStep, applyMode, applyIdx]
  );

  const play = useCallback(() => {
    if (modeRef.current === "running") return;
    if (idxRef.current >= stepsRef.current.length) return;
    runLoop(false);
  }, [runLoop]);

  const stepOnce = useCallback(() => {
    if (modeRef.current === "running") return;
    if (idxRef.current >= stepsRef.current.length) return;
    runLoop(true);
  }, [runLoop]);

  const pause = useCallback(() => {
    if (modeRef.current !== "running") return;
    applyMode("paused");
    cancelDelay();
    chat.abort();
  }, [applyMode, cancelDelay, chat]);

  const stop = useCallback(() => {
    applyMode("idle");
    cancelDelay();
    chat.abort();
    chat.reset();
    setStatus({});
    applyIdx(0);
  }, [applyMode, applyIdx, cancelDelay, chat]);

  const takeover = useCallback(() => {
    applyMode("manual");
    cancelDelay();
    chat.abort();
  }, [applyMode, cancelDelay, chat]);

  const resumeScript = useCallback(() => {
    if (modeRef.current !== "manual") return;
    applyMode("paused");
  }, [applyMode]);

  const resetRun = useCallback(() => {
    setStatus({});
    applyIdx(0);
  }, [applyIdx]);

  useEffect(() => {
    return () => {
      cancelDelay();
    };
  }, [cancelDelay]);

  return {
    chat,
    status,
    currentIdx,
    mode,
    play,
    pause,
    stepOnce,
    stop,
    takeover,
    resumeScript,
    resetRun,
  };
}
