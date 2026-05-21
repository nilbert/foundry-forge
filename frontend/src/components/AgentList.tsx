import { Skeleton } from "@/components/ui/skeleton";
import { AgentCard } from "./AgentCard";
import type { AgentSummary } from "@/types/agent";

interface Props {
  agents: AgentSummary[];
  isLoading: boolean;
  onSelect: (id: string) => void;
}

export function AgentList({ agents, isLoading, onSelect }: Props) {
  if (isLoading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-32 rounded-xl" />
        ))}
      </div>
    );
  }

  if (agents.length === 0) {
    return (
      <p className="text-muted-foreground text-sm text-center py-12">
        No agents found.
      </p>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {agents.map((agent) => (
        <AgentCard key={agent.id} agent={agent} onClick={onSelect} />
      ))}
    </div>
  );
}
