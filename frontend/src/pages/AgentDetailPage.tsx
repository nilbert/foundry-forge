import { useParams, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowLeft, CalendarDays, FlaskConical, Hash, MessageSquare, Tag, Wifi } from "lucide-react";
import { getAgent } from "@/api/agents";
import { InstructionTabs } from "@/components/InstructionTabs";

export function AgentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const { data, isLoading, error } = useQuery({
    queryKey: ["agent", id],
    queryFn: () => getAgent(id!),
    enabled: !!id,
    staleTime: 60_000,
  });

  const createdAt = data?.createdAt
    ? new Date(data.createdAt).toLocaleString()
    : null;

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Top bar */}
      <header className="border-b px-6 py-3 flex items-center gap-4 shrink-0">
        <Button variant="ghost" size="sm" onClick={() => navigate(-1)}>
          <ArrowLeft className="h-4 w-4 mr-1.5" />
          Volver
        </Button>
        <Button size="sm" onClick={() => navigate(`/agents/${id}/test`)}>
          <MessageSquare className="h-4 w-4 mr-1.5" />
          Probar agente
        </Button>
        {data?.kind === "workflow" && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => navigate(`/agents/${id}/test-suite`)}
          >
            <FlaskConical className="h-4 w-4 mr-1.5" />
            Test suite
          </Button>
        )}
        <Separator orientation="vertical" className="h-5" />
        {isLoading ? (
          <Skeleton className="h-5 w-48" />
        ) : (
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-base font-semibold">{data?.name ?? data?.id}</h1>
            {data?.kind && (
              <Badge variant="outline" className="capitalize">{data.kind}</Badge>
            )}
            {data?.status && (
              <Badge variant="secondary" className="capitalize">{data.status}</Badge>
            )}
          </div>
        )}
      </header>

      {error ? (
        <div className="m-6 rounded-md bg-destructive/10 text-destructive px-4 py-3 text-sm">
          No se pudo cargar el agente. Verifica que la API esté corriendo.
        </div>
      ) : (
        <div className="flex flex-1 overflow-hidden">
          {/* Sidebar */}
          <aside className="w-72 shrink-0 border-r px-5 py-6 overflow-y-auto flex flex-col gap-6">
            {isLoading ? (
              <div className="space-y-3">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-4 w-1/2" />
              </div>
            ) : (
              <>
                {data?.description && (
                  <div>
                    <p className="text-sm text-muted-foreground leading-relaxed">
                      {data.description}
                    </p>
                  </div>
                )}

                <div className="space-y-3">
                  <SidebarRow icon={Hash} label="ID" value={data?.id} mono />
                  <SidebarRow icon={Tag} label="Versión" value={data?.version ? `v${data.version}` : null} />
                  <SidebarRow icon={CalendarDays} label="Creado" value={createdAt} />
                </div>

                {data?.protocols && data.protocols.length > 0 && (
                  <>
                    <Separator />
                    <div>
                      <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground mb-2">
                        <Wifi className="h-3.5 w-3.5" />
                        Protocolos
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {data.protocols.map((p) => (
                          <Badge key={p} variant="outline" className="text-xs">{p}</Badge>
                        ))}
                      </div>
                    </div>
                  </>
                )}

                {data?.metadata && Object.keys(data.metadata).length > 0 && (
                  <>
                    <Separator />
                    <div>
                      <p className="text-xs font-medium text-muted-foreground mb-2">Metadata</p>
                      <dl className="space-y-2">
                        {Object.entries(data.metadata).map(([k, v]) => (
                          <div key={k}>
                            <dt className="text-xs font-medium text-muted-foreground">{k}</dt>
                            <dd className="text-xs break-all">{v}</dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  </>
                )}
              </>
            )}
          </aside>

          {/* Main content */}
          <main className="flex-1 overflow-hidden flex flex-col px-6 py-6">
            {isLoading ? (
              <div className="space-y-3">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-4/5" />
                <Skeleton className="h-64 w-full rounded-lg" />
              </div>
            ) : data ? (
              <InstructionTabs agent={data} fillHeight />
            ) : null}
          </main>
        </div>
      )}
    </div>
  );
}

interface SidebarRowProps {
  icon: React.ElementType;
  label: string;
  value?: string | null;
  mono?: boolean;
}

function SidebarRow({ icon: Icon, label, value, mono }: SidebarRowProps) {
  if (!value) return null;
  return (
    <div className="flex items-start gap-2">
      <Icon className="h-3.5 w-3.5 text-muted-foreground mt-0.5 shrink-0" />
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className={`text-sm break-all ${mono ? "font-mono text-xs" : ""}`}>{value}</p>
      </div>
    </div>
  );
}
