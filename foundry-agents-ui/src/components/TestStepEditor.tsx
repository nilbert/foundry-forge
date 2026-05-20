import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  ArrowDown,
  ArrowUp,
  Check,
  CircleAlert,
  Copy,
  Download,
  Loader2,
  MessageSquare,
  Pause,
  Plus,
  Timer,
  Trash2,
  Upload,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { StepStatus, TestStep } from "@/types/test-suite";
import { newStepId } from "@/lib/test-suite-storage";

interface Props {
  steps: TestStep[];
  onChange: (steps: TestStep[]) => void;
  status: Record<string, StepStatus>;
  currentIdx: number;
  disabled: boolean;
  onExport: () => void;
  onImport: (text: string) => void;
}

export function TestStepEditor({
  steps,
  onChange,
  status,
  currentIdx,
  disabled,
  onExport,
  onImport,
}: Props) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const update = (idx: number, patch: Partial<TestStep>) => {
    onChange(
      steps.map((s, i) => (i === idx ? ({ ...s, ...patch } as TestStep) : s))
    );
  };

  const remove = (idx: number) => {
    onChange(steps.filter((_, i) => i !== idx));
  };

  const duplicate = (idx: number) => {
    const copy = { ...steps[idx], id: newStepId() };
    const next = [...steps];
    next.splice(idx + 1, 0, copy);
    onChange(next);
  };

  const move = (idx: number, delta: number) => {
    const target = idx + delta;
    if (target < 0 || target >= steps.length) return;
    const next = [...steps];
    [next[idx], next[target]] = [next[target], next[idx]];
    onChange(next);
  };

  const addStep = (kind: TestStep["kind"]) => {
    const base = { id: newStepId() };
    let step: TestStep;
    if (kind === "message") step = { ...base, kind, content: "" };
    else if (kind === "delay") step = { ...base, kind, ms: 1000 };
    else step = { ...base, kind, label: "" };
    onChange([...steps, step]);
  };

  const triggerImport = () => fileInputRef.current?.click();

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    file
      .text()
      .then(onImport)
      .catch((err) => {
        console.error(err);
        alert(`Error al importar JSON: ${err.message ?? err}`);
      })
      .finally(() => {
        if (fileInputRef.current) fileInputRef.current.value = "";
      });
  };

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-4 py-2 border-b">
        <div className="text-sm font-medium">Pasos del test</div>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            onClick={triggerImport}
            disabled={disabled}
            title="Importar JSON"
          >
            <Upload className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={onExport}
            disabled={steps.length === 0}
            title="Exportar JSON"
          >
            <Download className="h-3.5 w-3.5" />
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={handleFileSelected}
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-2">
        {steps.length === 0 && (
          <p className="text-xs text-muted-foreground text-center py-6 px-4">
            No hay pasos definidos. Añade el primero con los botones de abajo.
          </p>
        )}
        {steps.map((step, idx) => (
          <StepRow
            key={step.id}
            step={step}
            idx={idx}
            isFirst={idx === 0}
            isLast={idx === steps.length - 1}
            status={status[step.id] ?? "pending"}
            isCurrent={idx === currentIdx}
            disabled={disabled}
            onUpdate={(patch) => update(idx, patch)}
            onRemove={() => remove(idx)}
            onDuplicate={() => duplicate(idx)}
            onMoveUp={() => move(idx, -1)}
            onMoveDown={() => move(idx, +1)}
          />
        ))}
      </div>

      <div className="border-t px-3 py-2.5 flex flex-wrap gap-1.5 shrink-0">
        <Button
          variant="outline"
          size="sm"
          onClick={() => addStep("message")}
          disabled={disabled}
        >
          <Plus className="h-3.5 w-3.5 mr-1" />
          Mensaje
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => addStep("delay")}
          disabled={disabled}
        >
          <Plus className="h-3.5 w-3.5 mr-1" />
          Delay
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => addStep("breakpoint")}
          disabled={disabled}
        >
          <Plus className="h-3.5 w-3.5 mr-1" />
          Breakpoint
        </Button>
      </div>
    </div>
  );
}

interface StepRowProps {
  step: TestStep;
  idx: number;
  isFirst: boolean;
  isLast: boolean;
  status: StepStatus;
  isCurrent: boolean;
  disabled: boolean;
  onUpdate: (patch: Partial<TestStep>) => void;
  onRemove: () => void;
  onDuplicate: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
}

function StepRow({
  step,
  idx,
  isFirst,
  isLast,
  status,
  isCurrent,
  disabled,
  onUpdate,
  onRemove,
  onDuplicate,
  onMoveUp,
  onMoveDown,
}: StepRowProps) {
  return (
    <div
      className={cn(
        "rounded-md border bg-card px-2.5 py-2 text-sm",
        isCurrent && "ring-2 ring-primary border-primary",
        status === "error" && "border-destructive/60"
      )}
    >
      <div className="flex items-center gap-2 mb-1.5">
        <span className="text-xs text-muted-foreground font-mono w-5 text-right shrink-0">
          {idx + 1}
        </span>
        <KindBadge kind={step.kind} />
        <StatusIcon status={status} />
        <div className="flex-1" />
        <Button
          variant="ghost"
          size="sm"
          className="h-6 w-6 p-0"
          onClick={onMoveUp}
          disabled={disabled || isFirst}
          title="Subir"
        >
          <ArrowUp className="h-3.5 w-3.5" />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="h-6 w-6 p-0"
          onClick={onMoveDown}
          disabled={disabled || isLast}
          title="Bajar"
        >
          <ArrowDown className="h-3.5 w-3.5" />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="h-6 w-6 p-0"
          onClick={onDuplicate}
          disabled={disabled}
          title="Duplicar"
        >
          <Copy className="h-3.5 w-3.5" />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="h-6 w-6 p-0 text-destructive hover:text-destructive"
          onClick={onRemove}
          disabled={disabled}
          title="Eliminar"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </div>

      {step.kind === "message" && (
        <textarea
          value={step.content}
          onChange={(e) => onUpdate({ content: e.target.value })}
          disabled={disabled}
          placeholder="Mensaje a enviar como usuario…"
          rows={2}
          className="w-full resize-y rounded-md border bg-background px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-60"
        />
      )}

      {step.kind === "delay" && (
        <div className="flex items-center gap-2">
          <input
            type="number"
            min={0}
            step={100}
            value={step.ms}
            onChange={(e) =>
              onUpdate({ ms: Math.max(0, Number(e.target.value) || 0) })
            }
            disabled={disabled}
            className="w-28 rounded-md border bg-background px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-60"
          />
          <span className="text-xs text-muted-foreground">ms</span>
        </div>
      )}

      {step.kind === "breakpoint" && (
        <input
          type="text"
          value={step.label ?? ""}
          onChange={(e) => onUpdate({ label: e.target.value })}
          disabled={disabled}
          placeholder="Etiqueta opcional (ej. 'revisar respuesta')"
          className="w-full rounded-md border bg-background px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-60"
        />
      )}
    </div>
  );
}

function KindBadge({ kind }: { kind: TestStep["kind"] }) {
  if (kind === "message")
    return (
      <Badge variant="secondary" className="text-xs gap-1">
        <MessageSquare className="h-3 w-3" />
        Mensaje
      </Badge>
    );
  if (kind === "delay")
    return (
      <Badge variant="secondary" className="text-xs gap-1">
        <Timer className="h-3 w-3" />
        Delay
      </Badge>
    );
  return (
    <Badge variant="secondary" className="text-xs gap-1">
      <Pause className="h-3 w-3" />
      Breakpoint
    </Badge>
  );
}

function StatusIcon({ status }: { status: StepStatus }) {
  if (status === "running")
    return <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />;
  if (status === "done")
    return <Check className="h-3.5 w-3.5 text-green-600" />;
  if (status === "error")
    return <CircleAlert className="h-3.5 w-3.5 text-destructive" />;
  return <span className="h-3.5 w-3.5 inline-block" />;
}
