import { useCallback, useRef, useState } from "react";
import { workflowChat } from "@/api/workflow-chat";
import type { ChatMessage } from "@/types/chat";
import type { UseChatRunnerResult } from "@/hooks/useChatRunner";

let msgCounter = 0;
const nextId = () => `wf-msg-${++msgCounter}`;

interface Params {
  name: string | undefined;
  version: string | null | undefined;
}

export function useWorkflowChatRunner({
  name,
  version,
}: Params): UseChatRunnerResult {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [showTyping, setShowTyping] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);

  const conversationIdRef = useRef<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const sendMessage = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || !name) return;

      setMessages((prev) => [
        ...prev,
        { id: nextId(), role: "user", content: trimmed },
      ]);
      setShowTyping(true);
      setIsStreaming(true);

      const controller = new AbortController();
      abortControllerRef.current = controller;

      const assistantId = nextId();

      try {
        const result = await workflowChat({
          name,
          version: version ?? null,
          message: trimmed,
          conversationId: conversationIdRef.current,
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        conversationIdRef.current = result.conversationId;
        setConversationId(result.conversationId);
        setMessages((prev) => [
          ...prev,
          {
            id: assistantId,
            role: "assistant",
            content: result.content || "(respuesta vacía)",
          },
        ]);
      } catch (err) {
        if (controller.signal.aborted) return;
        const message = err instanceof Error ? err.message : String(err);
        setMessages((prev) => [
          ...prev,
          {
            id: assistantId,
            role: "assistant",
            content: `❌ Error: ${message}`,
          },
        ]);
      } finally {
        setShowTyping(false);
        setIsStreaming(false);
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
      }
    },
    [name, version]
  );

  const abort = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setIsStreaming(false);
    setShowTyping(false);
  }, []);

  const reset = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    conversationIdRef.current = null;
    setMessages([]);
    setConversationId(null);
    setIsStreaming(false);
    setShowTyping(false);
  }, []);

  return {
    messages,
    conversationId,
    isStreaming,
    showTyping,
    sendMessage,
    abort,
    reset,
  };
}
