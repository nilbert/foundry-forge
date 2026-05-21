import React, { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { ArrowLeft, FileText, Send, Square } from "lucide-react";
import { getAgent } from "@/api/agents";
import { ChatMessage, TypingIndicator } from "@/components/ChatMessage";
import { AutoResizeTextarea } from "@/components/AutoResizeTextarea";
import { useChatRunner } from "@/hooks/useChatRunner";

export function AgentTestPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const { data: agent } = useQuery({
    queryKey: ["agent", id],
    queryFn: () => getAgent(id!),
    enabled: !!id,
    staleTime: 60_000,
  });

  const runner = useChatRunner(id);
  const { messages, isStreaming, showTyping, sendMessage, abort, reset } = runner;

  const [input, setInput] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, showTyping]);

  const handleSend = async () => {
    const text = input.trim();
    if (!text || isStreaming || !id) return;
    setInput("");
    await sendMessage(text);
    textareaRef.current?.focus();
  };

  const handleStop = () => {
    abort();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleNewChat = () => {
    reset();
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
