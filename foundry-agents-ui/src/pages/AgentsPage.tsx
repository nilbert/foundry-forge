import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AgentList } from "@/components/AgentList";
import { AgentDetailSheet } from "@/components/AgentDetailSheet";
import { getAgents } from "@/api/agents";

export function AgentsPage() {
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const { data = [], isLoading, error } = useQuery({
    queryKey: ["agents"],
    queryFn: getAgents,
    staleTime: 60_000,
  });

  const workflows = data.filter((a) => a.kind === "workflow");
  const agents = data.filter((a) => a.kind !== "workflow");

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b px-6 py-4">
        <h1 className="text-2xl font-semibold tracking-tight">Foundry Agents</h1>
        {!isLoading && !error && (
          <p className="text-sm text-muted-foreground mt-0.5">
            {data.length} agent{data.length !== 1 ? "s" : ""} total
          </p>
        )}
      </header>

      <main className="px-6 py-6">
        {error ? (
          <div className="rounded-md bg-destructive/10 text-destructive px-4 py-3 text-sm">
            Failed to load agents. Make sure the API is running on port 52051.
          </div>
        ) : (
          <Tabs defaultValue="agents">
            <TabsList className="mb-6">
              <TabsTrigger value="agents">
                Agents
                {!isLoading && (
                  <span className="ml-1.5 text-xs text-muted-foreground">({agents.length})</span>
                )}
              </TabsTrigger>
              <TabsTrigger value="workflows">
                Workflows
                {!isLoading && (
                  <span className="ml-1.5 text-xs text-muted-foreground">({workflows.length})</span>
                )}
              </TabsTrigger>
            </TabsList>

            <TabsContent value="agents">
              <AgentList agents={agents} isLoading={isLoading} onSelect={setSelectedId} />
            </TabsContent>

            <TabsContent value="workflows">
              <AgentList agents={workflows} isLoading={isLoading} onSelect={setSelectedId} />
            </TabsContent>
          </Tabs>
        )}
      </main>

      <AgentDetailSheet agentId={selectedId} onClose={() => setSelectedId(null)} />
    </div>
  );
}
