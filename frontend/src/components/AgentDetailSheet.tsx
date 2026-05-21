import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Separator } from "@/components/ui/separator";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { ExternalLink, MessageSquare } from "lucide-react";
import { getAgent } from "@/api/agents";
import { InstructionTabs } from "./InstructionTabs";

interface Props {
  agentId: string | null;
  onClose: () => void;
}

export function AgentDetailSheet({ agentId, onClose }: Props) {
  const open = agentId !== null;
  const navigate = useNavigate();

  const { data, isLoading } = useQuery({
    queryKey: ["agent", agentId],
    queryFn: () => getAgent(agentId!),
    enabled: open,
    staleTime: 60_000,
  });

  const handleOpenFull = () => {
    if (agentId) {
      navigate(`/agents/${agentId}`);
      onClose();
    }
  };

  const handleTest = () => {
    if (agentId) {
      navigate(`/agents/${agentId}/test`);
      onClose();
    }
  };

  return (
    <Sheet open={open} onOpenChange={(v) => !v && onClose()}>
      <SheetContent className="w-full sm:max-w-2xl p-0 flex flex-col">
        <SheetHeader className="px-6 pt-6 pb-4 border-b">
          {isLoading ? (
            <Skeleton className="h-6 w-48" />
          ) : (
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2 flex-wrap">
                <SheetTitle className="text-lg">{data?.name ?? data?.id}</SheetTitle>
                {data?.kind && (
                  <Badge variant="outline" className="capitalize">{data.kind}</Badge>
                )}
                {data?.status && (
                  <Badge variant="secondary" className="capitalize">{data.status}</Badge>
                )}
              </div>
              <div className="flex gap-1.5 shrink-0">
                <Button size="sm" onClick={handleTest}>
                  <MessageSquare className="h-3.5 w-3.5 mr-1.5" />
                  Probar
                </Button>
                <Button size="sm" variant="outline" onClick={handleOpenFull}>
                  <ExternalLink className="h-3.5 w-3.5 mr-1.5" />
                  Detalle
                </Button>
              </div>
            </div>
          )}
          {data?.description && (
            <p className="text-sm text-muted-foreground mt-1">{data.description}</p>
          )}
        </SheetHeader>

        <div className="flex-1 overflow-hidden px-6 py-4">
          {isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-4/5" />
              <Skeleton className="h-4 w-3/5" />
            </div>
          ) : data ? (
            <>
              {data.metadata && Object.keys(data.metadata).length > 0 && (
                <>
                  <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-xs mb-4">
                    {Object.entries(data.metadata).map(([k, v]) => (
                      <>
                        <dt key={`k-${k}`} className="font-medium text-muted-foreground">{k}</dt>
                        <dd key={`v-${k}`} className="truncate">{v}</dd>
                      </>
                    ))}
                  </dl>
                  <Separator className="mb-4" />
                </>
              )}
              <InstructionTabs agent={data} fillHeight />
            </>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
