import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { oneLight } from "react-syntax-highlighter/dist/esm/styles/prism";
import type { AgentDetail } from "@/types/agent";

interface Props {
  agent: AgentDetail;
  /** When true, ScrollArea fills the remaining height of the parent flex container */
  fillHeight?: boolean;
}

export function InstructionTabs({ agent, fillHeight = false }: Props) {
  const isWorkflow = agent.kind === "workflow";
  const scrollClass = fillHeight ? "h-full" : "max-h-[calc(100vh-20rem)]";

  return (
    <Tabs
      defaultValue={isWorkflow ? "yaml" : "markdown"}
      className={fillHeight ? "h-full flex flex-col" : undefined}
    >
      <TabsList className="mb-3 shrink-0">
        {isWorkflow && <TabsTrigger value="yaml">YAML Preview</TabsTrigger>}
        <TabsTrigger value="markdown">Markdown</TabsTrigger>
        <TabsTrigger value="raw">Raw</TabsTrigger>
      </TabsList>

      {isWorkflow && (
        <TabsContent value="yaml" className={fillHeight ? "flex-1 overflow-hidden mt-0" : "mt-0"}>
          <ScrollArea className={scrollClass}>
            <SyntaxHighlighter
              language="yaml"
              style={oneLight}
              customStyle={{ margin: 0, borderRadius: 8, fontSize: 13 }}
              showLineNumbers
            >
              {agent.instructions ?? ""}
            </SyntaxHighlighter>
          </ScrollArea>
        </TabsContent>
      )}

      <TabsContent value="markdown" className={fillHeight ? "flex-1 overflow-hidden mt-0" : "mt-0"}>
        <ScrollArea className={scrollClass}>
          {agent.instructions ? (
            <div className="prose prose-sm max-w-none p-1">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>
                {agent.instructions}
              </ReactMarkdown>
            </div>
          ) : (
            <p className="text-muted-foreground text-sm italic p-1">No instructions available.</p>
          )}
        </ScrollArea>
      </TabsContent>

      <TabsContent value="raw" className={fillHeight ? "flex-1 overflow-hidden mt-0" : "mt-0"}>
        <ScrollArea className={scrollClass}>
          <SyntaxHighlighter
            language={isWorkflow ? "yaml" : "markdown"}
            style={oneLight}
            customStyle={{ margin: 0, borderRadius: 8, fontSize: 13 }}
            showLineNumbers
          >
            {agent.instructions ?? ""}
          </SyntaxHighlighter>
        </ScrollArea>
      </TabsContent>
    </Tabs>
  );
}
