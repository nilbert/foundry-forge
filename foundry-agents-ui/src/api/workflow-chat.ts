export interface WorkflowChatResponse {
  conversationId: string;
  content: string;
}

export async function workflowChat(params: {
  name: string;
  version: string | null;
  message: string;
  conversationId: string | null;
  signal?: AbortSignal;
}): Promise<WorkflowChatResponse> {
  const res = await fetch("/api/workflows/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: params.name,
      version: params.version,
      message: params.message,
      conversationId: params.conversationId,
    }),
    signal: params.signal,
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `HTTP ${res.status}`);
  }

  return (await res.json()) as WorkflowChatResponse;
}
