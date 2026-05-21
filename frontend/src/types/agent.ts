export interface AgentSummary {
  id: string;
  name: string | null;
  description: string | null;
  kind: string;
  version: string | null;
  status: string | null;
  createdAt: string | null;
}

export interface AgentDetail {
  id: string;
  name: string | null;
  description: string | null;
  kind: string;
  version: string | null;
  status: string | null;
  instructions: string | null;
  metadata: Record<string, string> | null;
  protocols: string[] | null;
  createdAt: string | null;
}
