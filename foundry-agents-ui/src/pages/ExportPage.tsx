import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowLeft, Download, FileText, Loader2, Workflow } from "lucide-react";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { downloadAgentsZip, getAgents } from "@/api/agents";
import type { AgentSummary } from "@/types/agent";

const STATUS_VARIANT: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  enabled: "default",
  disabled: "secondary",
  error: "destructive",
};

export function ExportPage() {
  const navigate = useNavigate();
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const { data = [], isLoading, error } = useQuery({
    queryKey: ["agents"],
    queryFn: getAgents,
    staleTime: 60_000,
  });

  const { workflows, agents } = useMemo(() => {
    const workflows = data.filter((a) => a.kind === "workflow");
    const agents = data.filter((a) => a.kind !== "workflow");
    return { workflows, agents };
  }, [data]);

  // Reconcile: drop selected IDs that no longer exist in fetched data
  useEffect(() => {
    if (data.length === 0) return;
    setSelectedIds((prev) => {
      const valid = new Set(data.map((a) => a.id));
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (valid.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [data]);

  const toggle = (id: string, checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const selectAllVisible = (items: AgentSummary[]) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const a of items) next.add(a.id);
      return next;
    });
  };

  const clearSelectionFor = (items: AgentSummary[]) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const a of items) next.delete(a.id);
      return next;
    });
  };

  const selectedInAgents = agents.reduce((n, a) => n + (selectedIds.has(a.id) ? 1 : 0), 0);
  const selectedInWorkflows = workflows.reduce((n, a) => n + (selectedIds.has(a.id) ? 1 : 0), 0);

  const downloadMutation = useMutation({
    mutationFn: (ids?: string[]) => downloadAgentsZip(ids),
  });

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <header className="border-b px-6 py-4 flex items-center gap-3">
        <Button variant="ghost" size="icon" onClick={() => navigate("/")} aria-label="Volver">
          <ArrowLeft className="size-4" />
        </Button>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Exportar agentes</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Descargá los prompts (.md) y los workflows (.yml) en un .zip
          </p>
        </div>
      </header>

      <main className="flex-1 px-6 py-6 pb-32">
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
                  <span className="ml-1.5 text-xs text-muted-foreground">
                    ({agents.length}
                    {selectedInAgents > 0 ? ` · ${selectedInAgents} sel.` : ""})
                  </span>
                )}
              </TabsTrigger>
              <TabsTrigger value="workflows">
                Workflows
                {!isLoading && (
                  <span className="ml-1.5 text-xs text-muted-foreground">
                    ({workflows.length}
                    {selectedInWorkflows > 0 ? ` · ${selectedInWorkflows} sel.` : ""})
                  </span>
                )}
              </TabsTrigger>
            </TabsList>

            <TabsContent value="agents">
              <ExportList
                items={agents}
                isLoading={isLoading}
                selectedIds={selectedIds}
                onToggle={toggle}
                onSelectAll={() => selectAllVisible(agents)}
                onClear={() => clearSelectionFor(agents)}
              />
            </TabsContent>

            <TabsContent value="workflows">
              <ExportList
                items={workflows}
                isLoading={isLoading}
                selectedIds={selectedIds}
                onToggle={toggle}
                onSelectAll={() => selectAllVisible(workflows)}
                onClear={() => clearSelectionFor(workflows)}
              />
            </TabsContent>
          </Tabs>
        )}
      </main>

      <footer className="sticky bottom-0 border-t bg-background/95 backdrop-blur px-6 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm text-muted-foreground">
            {selectedIds.size > 0
              ? `${selectedIds.size} seleccionado${selectedIds.size === 1 ? "" : "s"}`
              : "Ninguno seleccionado"}
            {downloadMutation.isError && (
              <span className="ml-3 text-destructive">
                Error al descargar. Intentá de nuevo.
              </span>
            )}
          </div>
          <div className="flex gap-2">
            <Button
              variant="outline"
              onClick={() => downloadMutation.mutate(undefined)}
              disabled={isLoading || data.length === 0 || downloadMutation.isPending}
            >
              {downloadMutation.isPending && downloadMutation.variables === undefined ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Download className="size-4" />
              )}
              Descargar todos
            </Button>
            <Button
              onClick={() => downloadMutation.mutate([...selectedIds])}
              disabled={selectedIds.size === 0 || downloadMutation.isPending}
            >
              {downloadMutation.isPending && downloadMutation.variables !== undefined ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Download className="size-4" />
              )}
              Descargar seleccionados ({selectedIds.size})
            </Button>
          </div>
        </div>
      </footer>
    </div>
  );
}

interface ExportListProps {
  items: AgentSummary[];
  isLoading: boolean;
  selectedIds: Set<string>;
  onToggle: (id: string, checked: boolean) => void;
  onSelectAll: () => void;
  onClear: () => void;
}

function ExportList({ items, isLoading, selectedIds, onToggle, onSelectAll, onClear }: ExportListProps) {
  if (isLoading) {
    return (
      <div className="space-y-2">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-14 rounded-lg" />
        ))}
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <p className="text-muted-foreground text-sm text-center py-12">
        No hay elementos para mostrar.
      </p>
    );
  }

  const visibleSelected = items.reduce((n, a) => n + (selectedIds.has(a.id) ? 1 : 0), 0);
  const allChecked = visibleSelected === items.length;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" onClick={onSelectAll} disabled={allChecked}>
          Seleccionar todos visibles
        </Button>
        <Button variant="ghost" size="sm" onClick={onClear} disabled={visibleSelected === 0}>
          Limpiar selección
        </Button>
      </div>

      <div className="space-y-2">
        {items.map((agent) => (
          <ExportRow
            key={agent.id}
            agent={agent}
            checked={selectedIds.has(agent.id)}
            onCheckedChange={(checked) => onToggle(agent.id, checked)}
          />
        ))}
      </div>
    </div>
  );
}

interface ExportRowProps {
  agent: AgentSummary;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}

function ExportRow({ agent, checked, onCheckedChange }: ExportRowProps) {
  const createdAt = agent.createdAt ? new Date(agent.createdAt).toLocaleDateString() : null;
  const isWorkflow = agent.kind === "workflow";
  const KindIcon = isWorkflow ? Workflow : FileText;
  const extension = isWorkflow ? ".yml" : ".md";

  return (
    <Card
      className="cursor-pointer hover:bg-muted/40 transition-colors"
      onClick={() => onCheckedChange(!checked)}
    >
      <div className="flex items-center gap-3 px-4 py-3">
        <Checkbox
          checked={checked}
          onCheckedChange={(value) => onCheckedChange(Boolean(value))}
          onClick={(e) => e.stopPropagation()}
        />
        <KindIcon className="size-4 text-muted-foreground shrink-0" />
        <div className="flex-1 min-w-0">
          <div className="font-medium text-sm truncate">{agent.name ?? agent.id}</div>
          {agent.description && (
            <div className="text-xs text-muted-foreground truncate">{agent.description}</div>
          )}
        </div>
        <Badge variant="outline" className="text-xs">
          {extension}
        </Badge>
        {agent.status && (
          <Badge variant={STATUS_VARIANT[agent.status] ?? "outline"} className="text-xs capitalize">
            {agent.status}
          </Badge>
        )}
        {agent.version && (
          <span className="text-xs text-muted-foreground shrink-0">v{agent.version}</span>
        )}
        {createdAt && (
          <span className="text-xs text-muted-foreground shrink-0 hidden md:inline">{createdAt}</span>
        )}
      </div>
    </Card>
  );
}
