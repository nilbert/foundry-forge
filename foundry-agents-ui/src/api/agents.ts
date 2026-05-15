import type { AgentDetail, AgentSummary } from "@/types/agent";

const BASE = "/api";

export async function getAgents(): Promise<AgentSummary[]> {
  const res = await fetch(`${BASE}/agents`);
  if (!res.ok) throw new Error(`Failed to fetch agents: ${res.status}`);
  return res.json();
}

export async function getAgent(id: string): Promise<AgentDetail> {
  const res = await fetch(`${BASE}/agents/${id}`);
  if (!res.ok) throw new Error(`Failed to fetch agent ${id}: ${res.status}`);
  return res.json();
}
