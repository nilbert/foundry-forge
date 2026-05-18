export type ChatEventType = "conversation_id" | "chunk" | "done" | "error";

export interface ChatEvent {
  type: ChatEventType;
  value?: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  streaming?: boolean;
}
