import React, { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { ArrowLeft, FileText, Send, Square } from "lucide-react";
import { getAgent } from "@/api/agents";
import { streamChat } from "@/api/chat";
import { ChatMessage, TypingIndicator } from "@/components/ChatMessage";
import type { ChatMessage as ChatMessageType } from "@/types/chat";

let msgCounter = 0;
const nextId = () => `msg-${++msgCounter}`;

export function AgentTestPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const { data: agent } = useQuery({
    queryKey: ["agent", id],
    queryFn: () => getAgent(id!),
    enabled: !!id,
    staleTime: 60_000,
  });

  const [messages, setMessages] = useState<ChatMessageType[]>([]);
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [showTyping, setShowTyping] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);

  const abortRef = useRef<(() => void) | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, showTyping]);

  const handleSend = async () => {
    const text = input.trim();
    if (!text || isStreaming || !id) return;

    setInput("");
    setMessages((prev) => [
      ...prev,
      { id: nextId(), role: "user", content: text },
    ]);
    setShowTyping(true);
    setIsStreaming(true);

    const assistantId = nextId();
    let aborted = false;
    abortRef.current = () => { aborted = true; };

    try {
      const gen = streamChat(id, text, conversationId);
      let started = false;

      for await (const event of gen) {
        if (aborted) break;

        if (event.type === "conversation_id" && event.value) {
          setConversationId(event.value);
        } else if (event.type === "chunk" && event.value) {
          if (!started) {
            setShowTyping(false);
            setMessages((prev) => [
              ...prev,
              { id: assistantId, role: "assistant", content: event.value!, streaming: true },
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
            prev.map((m) => (m.id === assistantId ? { ...m, streaming: false } : m))
          );
          break;
        } else if (event.type === "error") {
          setShowTyping(false);
          if (!started) {
            setMessages((prev) => [
              ...prev,
              { id: assistantId, role: "assistant", content: `❌ Error: ${event.value}` },
            ]);
          }
          break;
        }
      }

      setMessages((prev) =>
        prev.map((m) => (m.id === assistantId ? { ...m, streaming: false } : m))
      );
    } finally {
      setShowTyping(false);
      setIsStreaming(false);
      abortRef.current = null;
      textareaRef.current?.focus();
    }
  };

  const handleStop = () => {
    abortRef.current?.();
    setIsStreaming(false);
    setShowTyping(false);
    setMessages((prev) =>
      prev.map((m) => (m.streaming ? { ...m, streaming: false } : m))
    );
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleNewChat = () => {
    setMessages([]);
    setConversationId(null);
    textareaRef.current?.focus();
  };

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Header */}
      <header className="border-b px-4 py-2.5 flex items-center gap-3 shrink-0">
        <Button variant="ghost" size="sm" onClick={() => navigate(-1)}>
          <ArrowLeft className="h-4 w-4 mr-1.5" />
          Volver
        </Button>
        <Separator orientation="vertical" className="h-5" />
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <span className="font-medium text-sm truncate">{agent?.name ?? id}</span>
          {agent?.kind && (
            <Badge variant="outline" className="capitalize text-xs shrink-0">{agent.kind}</Badge>
          )}
          {agent?.status && (
            <Badge variant="secondary" className="capitalize text-xs shrink-0">{agent.status}</Badge>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button variant="ghost" size="sm" onClick={() => navigate(`/agents/${id}`)}>
            <FileText className="h-4 w-4 mr-1.5" />
            Ver detalle
          </Button>
          {messages.length > 0 && (
            <Button variant="outline" size="sm" onClick={handleNewChat}>
              Nueva conversación
            </Button>
          )}
        </div>
      </header>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto py-4">
        {messages.length === 0 && !isStreaming && (
          <div className="flex flex-col items-center justify-center h-full gap-3 text-center px-6 py-16">
            <div className="size-12 rounded-full bg-muted flex items-center justify-center text-lg font-semibold text-muted-foreground">
              AI
            </div>
            <div>
              <p className="font-medium">{agent?.name ?? "Agente"}</p>
              {agent?.description && (
                <p className="text-sm text-muted-foreground mt-1 max-w-sm">{agent.description}</p>
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-2">
              Escribe un mensaje para comenzar la conversación
            </p>
          </div>
        )}

        {messages.map((msg) => (
          <ChatMessage key={msg.id} message={msg} />
        ))}

        {showTyping && <TypingIndicator />}
        <div ref={bottomRef} />
      </div>

      {/* Input bar */}
      <div className="border-t bg-background px-4 py-3 shrink-0">
        <div className="max-w-3xl mx-auto flex gap-2 items-end">
          <AutoResizeTextarea
            ref={textareaRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={isStreaming}
            placeholder="Escribe un mensaje… (Enter para enviar, Shift+Enter para nueva línea)"
          />
          {isStreaming ? (
            <Button size="icon" variant="destructive" onClick={handleStop} title="Detener">
              <Square className="h-4 w-4" />
            </Button>
          ) : (
            <Button
              size="icon"
              onClick={handleSend}
              disabled={!input.trim()}
              title="Enviar"
            >
              <Send className="h-4 w-4" />
            </Button>
          )}
        </div>
        <p className="text-center text-xs text-muted-foreground mt-1.5">
          Shift+Enter para nueva línea · Enter para enviar
        </p>
      </div>
    </div>
  );
}

interface AutoResizeTextareaProps extends Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, "onInput"> {}

const AutoResizeTextarea = React.forwardRef<HTMLTextAreaElement, AutoResizeTextareaProps>(
  ({ className, ...props }, ref) => {
    const handleInput = (e: React.FormEvent<HTMLTextAreaElement>) => {
      const el = e.currentTarget;
      el.style.height = "auto";
      el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
    };

    return (
      <textarea
        ref={ref}
        rows={1}
        className={`flex-1 resize-none rounded-xl border bg-background px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50 min-h-10.5 max-h-40 overflow-y-auto ${className ?? ""}`}
        onInput={handleInput}
        {...props}
      />
    );
  }
);
AutoResizeTextarea.displayName = "AutoResizeTextarea";
