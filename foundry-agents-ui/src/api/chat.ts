import type { ChatEvent } from "@/types/chat";

export async function* streamChat(
  agentId: string,
  message: string,
  conversationId: string | null
): AsyncGenerator<ChatEvent> {
  const res = await fetch(`/api/agents/${agentId}/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, conversationId }),
  });

  if (!res.ok) {
    const text = await res.text();
    yield { type: "error", value: text || `HTTP ${res.status}` };
    return;
  }

  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";

    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      const raw = line.slice("data:".length).trim();
      if (!raw) continue;
      try {
        yield JSON.parse(raw) as ChatEvent;
      } catch {
        // skip malformed line
      }
    }
  }
}
