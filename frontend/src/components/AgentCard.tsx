import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import type { AgentSummary } from "@/types/agent";

interface Props {
  agent: AgentSummary;
  onClick: (id: string) => void;
}

const STATUS_VARIANT: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  enabled: "default",
  disabled: "secondary",
  error: "destructive",
};

export function AgentCard({ agent, onClick }: Props) {
  const createdAt = agent.createdAt
    ? new Date(agent.createdAt).toLocaleDateString()
    : null;

  return (
    <Card
      className="cursor-pointer hover:shadow-md transition-shadow"
      onClick={() => onClick(agent.id)}
    >
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between gap-2">
          <CardTitle className="text-base leading-tight">
            {agent.name ?? agent.id}
          </CardTitle>
          <div className="flex gap-1 shrink-0 flex-wrap justify-end">
            <Badge variant="outline" className="text-xs capitalize">
              {agent.kind}
            </Badge>
            {agent.status && (
              <Badge
                variant={STATUS_VARIANT[agent.status] ?? "outline"}
                className="text-xs capitalize"
              >
                {agent.status}
              </Badge>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-1">
        {agent.description && (
          <p className="text-sm text-muted-foreground line-clamp-2">
            {agent.description}
          </p>
        )}
        <div className="flex items-center justify-between text-xs text-muted-foreground pt-1">
          {agent.version && <span>v{agent.version}</span>}
          {createdAt && <span>{createdAt}</span>}
        </div>
      </CardContent>
    </Card>
  );
}
