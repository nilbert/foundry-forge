import { useCallback, useRef, useState } from "react";
import { streamChat } from "@/api/chat";
import type { ChatMessage } from "@/types/chat";

let msgCounter = 0;
const nextId = () => `msg-${++msgCounter}`;

export interface UseChatRunnerResult {
  messages: ChatMessage[];
  conversationId: string | null;
  isStreaming: boolean;
  showTyping: boolean;
  sendMessage: (text: string) => Promise<void>;
  abort: () => void;
  reset: () => void;
}

export function useChatRunner(agentId: string | undefined): UseChatRunnerResult {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [showTyping, setShowTyping] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);

  const abortRef = useRef<(() => void) | null>(null);
  const conversationIdRef = useRef<string | null>(null);

  const sendMessage = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || !agentId) return;

      setMessages((prev) => [
        ...prev,
        { id: nextId(), role: "user", content: trimmed },
      ]);
      setShowTyping(true);
      setIsStreaming(true);

      const assistantId = nextId();
      let aborted = false;
      abortRef.current = () => {
        aborted = true;
      };

      try {
        const gen = streamChat(agentId, trimmed, conversationIdRef.current);
        let started = false;

        for await (const event of gen) {
          if (aborted) break;

          if (event.type === "conversation_id" && event.value) {
            conversationIdRef.current = event.value;
            setConversationId(event.value);
          } else if (event.type === "chunk" && event.value) {
            if (!started) {
              setShowTyping(false);
              setMessages((prev) => [
                ...prev,
                {
                  id: assistantId,
                  role: "assistant",
                  content: event.value!,
                  streaming: true,
                },
              ]);
              started = true;
            } else {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? { ...m, content: m.content + event.value }
                    : m
                )
              );
            }
          } else if (event.type === "done") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId ? { ...m, streaming: false } : m
              )
            );
            break;
          } else if (event.type === "error") {
            setShowTyping(false);
            if (!started) {
              setMessages((prev) => [
                ...prev,
                {
                  id: assistantId,
                  role: "assistant",
                  content: `❌ Error: ${event.value}`,
                },
              ]);
            }
            break;
          }
        }

        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId ? { ...m, streaming: false } : m
          )
        );
      } finally {
        setShowTyping(false);
        setIsStreaming(false);
        abortRef.current = null;
      }
    },
    [agentId]
  );

  const abort = useCallback(() => {
    abortRef.current?.();
    setIsStreaming(false);
    setShowTyping(false);
    setMessages((prev) =>
      prev.map((m) => (m.streaming ? { ...m, streaming: false } : m))
    );
  }, []);

  const reset = useCallback(() => {
    abortRef.current?.();
    abortRef.current = null;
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
