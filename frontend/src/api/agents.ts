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

export async function downloadAgentsZip(ids?: string[]): Promise<void> {
  const res = await fetch(`${BASE}/agents/download-prompts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ids: ids?.length ? ids : null }),
  });
  if (!res.ok) throw new Error(`Failed to download zip: ${res.status}`);

  const blob = await res.blob();
  const fallback = `prompts_${new Date().toISOString().replace(/[:.]/g, "-")}.zip`;
  const filename = parseFilenameFromContentDisposition(res.headers.get("Content-Disposition")) ?? fallback;

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function parseFilenameFromContentDisposition(header: string | null): string | null {
  if (!header) return null;
  const utf8Match = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(header);
  if (utf8Match) {
    try {
      return decodeURIComponent(utf8Match[1].trim());
    } catch {
      // fall through
    }
  }
  const quoted = /filename\s*=\s*"([^"]+)"/i.exec(header);
  if (quoted) return quoted[1];
  const bare = /filename\s*=\s*([^;]+)/i.exec(header);
  if (bare) return bare[1].trim();
  return null;
}
