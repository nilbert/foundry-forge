import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  ArrowLeft,
  FlaskConical,
  HandMetal,
  Pause,
  Play,
  RotateCcw,
  Send,
  SkipForward,
  Square,
} from "lucide-react";
import { getAgent } from "@/api/agents";
import { ChatMessage, TypingIndicator } from "@/components/ChatMessage";
import { AutoResizeTextarea } from "@/components/AutoResizeTextarea";
import { TestStepEditor } from "@/components/TestStepEditor";
import { useTestRunner } from "@/hooks/useTestRunner";
import { useWorkflowChatRunner } from "@/hooks/useWorkflowChatRunner";
import {
  exportJson,
  importJson,
  loadSuite,
  saveSuite,
} from "@/lib/test-suite-storage";
import type { TestStep, TestSuite } from "@/types/test-suite";

export function AgentTestSuitePage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const { data: agent } = useQuery({
    queryKey: ["agent", id],
    queryFn: () => getAgent(id!),
    enabled: !!id,
    staleTime: 60_000,
  });

  const [suite, setSuite] = useState<TestSuite | null>(() =>
    id ? loadSuite(id) : null
  );
  const [loadedId, setLoadedId] = useState<string | undefined>(id);
  if (id && id !== loadedId) {
    setLoadedId(id);
    setSuite(loadSuite(id));
  }

  // autosave (debounced)
  useEffect(() => {
    if (!id || !suite) return;
    const t = window.setTimeout(() => saveSuite(id, suite), 300);
    return () => window.clearTimeout(t);
  }, [id, suite]);

  const steps = useMemo(() => suite?.steps ?? [], [suite]);

  const chatRunner = useWorkflowChatRunner({
    name: agent?.id,
    version: agent?.version ?? null,
  });
  const runner = useTestRunner(chatRunner, steps);
  const { chat, mode, status, currentIdx, play, pause, stepOnce, stop, takeover, resumeScript } =
    runner;

  const [input, setInput] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chat.messages, chat.showTyping]);

  useEffect(() => {
    if (mode === "manual") textareaRef.current?.focus();
  }, [mode]);

  const setSteps = (next: TestStep[]) => {
    setSuite((prev) =>
      prev ? { ...prev, steps: next } : prev
    );
  };

  const handleExport = () => {
    if (!suite) return;
    const blob = new Blob([exportJson(suite)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${suite.name || "test-suite"}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleImport = (text: string) => {
    if (!id) return;
    try {
      const imported = importJson(text, id);
      setSuite(imported);
      runner.resetRun();
    } catch (err) {
      alert(`Error al importar JSON: ${err instanceof Error ? err.message : err}`);
    }
  };

  const handleSendManual = async () => {
    const text = input.trim();
    if (!text || chat.isStreaming || mode !== "manual" || !id) return;
    setInput("");
    await chat.sendMessage(text);
    textareaRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSendManual();
    }
  };

  const editingDisabled = mode === "running";
  const isAtEnd = currentIdx >= steps.length;
  const noSteps = steps.length === 0;
  const agentReady = Boolean(agent?.id);

  if (!suite) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-muted-foreground">
        Cargando…
      </div>
    );
  }

  return (
    <div className="h-screen bg-background flex flex-col">
      {/* Header */}
      <header className="border-b px-4 py-2.5 flex items-center gap-3 shrink-0">
        <Button variant="ghost" size="sm" onClick={() => navigate(-1)}>
          <ArrowLeft className="h-4 w-4 mr-1.5" />
          Volver
        </Button>
        <Separator orientation="vertical" className="h-5" />
        <FlaskConical className="h-4 w-4 text-muted-foreground" />
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <span className="font-medium text-sm truncate">
            Test suite · {agent?.name ?? id}
          </span>
          {agent?.kind && (
            <Badge variant="outline" className="capitalize text-xs shrink-0">
              {agent.kind}
            </Badge>
          )}
          <ModeBadge mode={mode} />
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => navigate(`/agents/${id}/test`)}
        >
          Chat manual
        </Button>
      </header>

      <div className="flex flex-1 overflow-hidden">
        {/* Left: step editor + transport */}
        <aside className="w-105 shrink-0 border-r flex flex-col">
          <div className="flex-1 overflow-hidden">
            <TestStepEditor
              steps={steps}
              onChange={setSteps}
              status={status}
              currentIdx={currentIdx}
              disabled={editingDisabled}
              onExport={handleExport}
              onImport={handleImport}
            />
          </div>

          <div className="border-t px-3 py-2.5 flex flex-wrap gap-1.5 shrink-0 bg-muted/30">
            {mode === "manual" ? (
              <Button size="sm" onClick={resumeScript} className="gap-1.5">
                <Play className="h-3.5 w-3.5" />
                Reanudar script
              </Button>
            ) : mode === "running" ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={pause}
                className="gap-1.5"
              >
                <Pause className="h-3.5 w-3.5" />
                Pausar
              </Button>
            ) : (
              <Button
                size="sm"
                onClick={play}
                disabled={noSteps || isAtEnd || !agentReady}
                className="gap-1.5"
              >
                <Play className="h-3.5 w-3.5" />
                {currentIdx > 0 ? "Continuar" : "Play"}
              </Button>
            )}

            <Button
              size="sm"
              variant="outline"
              onClick={stepOnce}
              disabled={mode === "running" || mode === "manual" || noSteps || isAtEnd || !agentReady}
              className="gap-1.5"
              title="Ejecutar solo el siguiente paso"
            >
              <SkipForward className="h-3.5 w-3.5" />
              Step
            </Button>

            <Button
              size="sm"
              variant="outline"
              onClick={takeover}
              disabled={mode === "manual"}
              className="gap-1.5"
              title="Detener el script y tomar control manual"
            >
              <HandMetal className="h-3.5 w-3.5" />
              Tomar control
            </Button>

            <div className="flex-1" />

            <Button
              size="sm"
              variant="ghost"
              onClick={stop}
              disabled={mode === "idle" && currentIdx === 0 && chat.messages.length === 0}
              className="gap-1.5"
              title="Detener y reiniciar"
            >
              <Square className="h-3.5 w-3.5" />
              Stop
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                runner.resetRun();
                chat.reset();
              }}
              disabled={chat.messages.length === 0 && currentIdx === 0}
              className="gap-1.5"
              title="Limpiar la conversación y el progreso"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </Button>
          </div>
        </aside>

        {/* Right: chat */}
        <main className="flex-1 flex flex-col min-w-0">
          {mode === "manual" && (
            <div className="bg-amber-50 dark:bg-amber-950/30 border-b border-amber-200 dark:border-amber-900 px-4 py-2 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2 shrink-0">
              <HandMetal className="h-3.5 w-3.5" />
              Ejecución pausada · control manual. Escribe libremente; pulsa
              «Reanudar script» para volver al dataset.
            </div>
          )}

          <div className="flex-1 overflow-y-auto py-4">
            {chat.messages.length === 0 && !chat.isStreaming && (
              <div className="flex flex-col items-center justify-center h-full gap-3 text-center px-6 py-16">
                <div className="size-12 rounded-full bg-muted flex items-center justify-center text-lg font-semibold text-muted-foreground">
                  AI
                </div>
                <div>
                  <p className="font-medium">{agent?.name ?? "Workflow"}</p>
                  <p className="text-sm text-muted-foreground mt-1 max-w-sm">
                    {noSteps
                      ? "Añade pasos en el panel de la izquierda y pulsa Play para ejecutarlos."
                      : "Pulsa Play para ejecutar el dataset, o «Tomar control» para escribir manualmente."}
                  </p>
                </div>
              </div>
            )}

            {chat.messages.map((msg) => (
              <ChatMessage key={msg.id} message={msg} />
            ))}

            {chat.showTyping && <TypingIndicator />}
            <div ref={bottomRef} />
          </div>

          <div className="border-t bg-background px-4 py-3 shrink-0">
            <div className="max-w-3xl mx-auto flex gap-2 items-end">
              <AutoResizeTextarea
                ref={textareaRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                disabled={mode !== "manual" || chat.isStreaming}
                placeholder={
                  mode === "manual"
                    ? "Escribe un mensaje… (Enter para enviar, Shift+Enter para nueva línea)"
                    : "Pulsa «Tomar control» para escribir manualmente"
                }
              />
              {chat.isStreaming ? (
                <Button
                  size="icon"
                  variant="destructive"
                  onClick={chat.abort}
                  title="Detener"
                >
                  <Square className="h-4 w-4" />
                </Button>
              ) : (
                <Button
                  size="icon"
                  onClick={handleSendManual}
                  disabled={!input.trim() || mode !== "manual"}
                  title="Enviar"
                >
                  <Send className="h-4 w-4" />
                </Button>
              )}
            </div>
            <p className="text-center text-xs text-muted-foreground mt-1.5">
              {mode === "manual"
                ? "Tu mensaje se enviará en la misma conversación que el script."
                : "El input se habilita al tomar control manual."}
            </p>
          </div>
        </main>
      </div>
    </div>
  );
}

function ModeBadge({ mode }: { mode: string }) {
  const map: Record<string, { label: string; cls: string }> = {
    idle: { label: "Listo", cls: "bg-muted text-muted-foreground" },
    running: {
      label: "Ejecutando",
      cls: "bg-primary text-primary-foreground",
    },
    paused: {
      label: "Pausado",
      cls: "bg-amber-100 text-amber-900 dark:bg-amber-900 dark:text-amber-100",
    },
    manual: {
      label: "Manual",
      cls: "bg-amber-200 text-amber-900 dark:bg-amber-800 dark:text-amber-100",
    },
  };
  const { label, cls } = map[mode] ?? map.idle;
  return (
    <span
      className={`text-[10px] font-medium px-1.5 py-0.5 rounded ${cls}`}
    >
      {label}
    </span>
  );
}
