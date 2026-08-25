# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A browsing/testing console for **Azure AI Foundry agents**: an ASP.NET Core minimal API (`backend/`) that reads agents from a Foundry project and proxies chat to them, plus a React/Vite SPA (`frontend/`) that lists agents, shows their prompts, and runs scripted conversations against them. In production both ship as one container — the API serves the built SPA from `wwwroot`.

## Commands

Backend (`backend/src/FoundryAgentsApi`):
```bash
dotnet watch run --no-hot-reload   # dev server: http://localhost:52051, https://localhost:52050
dotnet build backend/src/FoundryAgentsApi/FoundryAgentsApi.csproj
az login                            # required — see Authentication below
```

Frontend (`frontend/`):
```bash
npm install --legacy-peer-deps      # peer ranges don't resolve cleanly with plain `npm install`
npm run dev                         # http://localhost:5173, proxies /api → localhost:52051
npm run build                       # tsc -b && vite build → dist/
npm run lint
```

Workflow downloader CLI (`backend/src/Foundry.Up.WorkflowDownloader`):
```bash
dotnet run --project backend/src/Foundry.Up.WorkflowDownloader -- --help
dotnet run --project backend/src/Foundry.Up.WorkflowDownloader -- -o ./workflows
dotnet run --project backend/src/Foundry.Up.WorkflowDownloader -- --upload --dry-run
```
Writes each workflow's YAML as `<Name>_<version>.yml` (e.g. `Reports_164.yml`) and optionally uploads it to Blob Storage as `<container>/<prefix>/<Name>_<version>.yml`. It talks to Foundry directly with its own copy of the list-and-paginate logic — it does **not** need the API running, and it duplicates the models in `FoundryAgentService`; keep the two in sync.

Alongside each workflow it also writes the **prompt agents that workflow invokes**, to `<prefix>/agents/<workflow version>/<Agent>_<agent version>.md` (the prompt) and `.json` (the full definition — model, reasoning, tools). Watch the two versions: the folder carries the *workflow's*, the filename the *agent's*. Which agents belong to a workflow is derived by scanning its YAML for `InvokeAzureAgent` actions (`agent:` → `name:`) in `WorkflowAgentResolver`, not from name prefixes — so agents no workflow references are never downloaded, and a shared agent is deliberately copied into every folder that uses it. Locally the YAML stays flat in `-o` and agents go to `agents/<Workflow>_<version>/`, because the container prefix is a `Storage:Paths` concept.

Storage target lives in that project's `appsettings.json` under `Storage` — account, container, and a `Paths` map from workflow name to blob folder (`Reports` → `reports`, `MinorTravelPermit` → `minors-travel`). A workflow with no mapping falls back to a slug of its name and the run prints a warning, so add new workflows to `Paths` (or pass `-p Name=folder`) rather than relying on the fallback. Uploads use `DefaultAzureCredential` and need **Storage Blob Data Contributor**; `--dry-run` prints the target URLs without writing, and `--skip-existing` turns the upload into an `If-None-Match: *` write so existing blobs are never clobbered.

Version numbers come from `versions.latest` at the moment of the call, so consecutive runs legitimately produce different file names as workflows get republished in Foundry.

To hand the CLI to someone else, `deployment/scripts/package-workflow-cli.sh` cross-compiles a Windows zip from macOS/Linux (`--fdd` for the runtime-dependent variant, `--rid` for other targets) — that script is the source of truth for the packaging steps, and the `/package-cli` slash command just calls it. Full usage lives in that project's [README](backend/src/Foundry.Up.WorkflowDownloader/README.md).

Two project slash commands wrap this CLI: `/sync-workflows` (dry-run plan → confirmation → upload, defaulting to `--no-local --skip-existing`) and `/package-cli`. Both live in `.claude/commands/`; uploads go to a shared dev environment, so keep the confirmation step if you edit them.

VS Code: task **"Start Dev (VS Code Terminals)"** (default build task) runs both dev servers; launch config **"Full Stack Debug"** attaches the .NET debugger and Chrome.

Container: `docker build -f deployment/Dockerfile -t foundry-up .` from the repo root (build context must be the root — the Dockerfile copies both `frontend/` and `backend/`).

There are no tests in this repo, and no test framework is wired up. Don't invent test commands; verify changes by running the two dev servers.

## Authentication

Everything authenticates with `DefaultAzureCredential` against scope `https://ai.azure.com/.default` — there are no API keys anywhere. Locally that resolves to your Azure CLI login, so `az login` (with access to the Foundry project in `AzureFoundry:ProjectEndpoint`) is a prerequisite for *any* endpoint working. `launchSettings.json` sets `AZURE_CREDENTIAL=AzureCli` and `IS_LOCAL=true`; in the container it falls through to managed identity.

## Architecture

### Two independent paths into Foundry

The backend talks to the same Foundry project two different ways, and it matters which one you extend:

1. **Raw REST over `HttpClient`** — [FoundryAgentService.cs](backend/src/FoundryAgentsApi/Infrastructure/FoundryAgentService.cs) with a bearer token from [FoundryTokenProvider.cs](backend/src/FoundryAgentsApi/Infrastructure/FoundryTokenProvider.cs). Used for listing, detail, export, and prompt download. It deserializes Foundry's own JSON shape (`FoundryAgent` → `versions.latest.definition`) into the API's DTOs. The list call paginates by passing the last item's id as `after` until `has_more` is false.
2. **`Azure.AI.Projects` SDK (`AIProjectClient` singleton)** — used only by the two chat endpoints in [Program.cs](backend/src/FoundryAgentsApi/Program.cs).

### prompt agents vs. workflow agents

This distinction runs through the whole stack. Foundry returns `definition.kind`; a **prompt** agent carries its system prompt in `definition.instructions` (Markdown), a **workflow** agent carries YAML in `definition.workflow`. `MapToDetail` flattens both into the single `AgentDetailDto.Instructions` field — so downstream code re-checks `kind` to know what it's holding (the zip export writes `.md` vs `.yml`; `InstructionTabs` shows a YAML tab only for workflows).

They also chat differently:
- `POST /api/agents/{agentId}/chat` — **streaming SSE** for prompt agents. Not the OpenAI event format: each `data:` line is a hand-rolled JSON envelope `{type: "conversation_id"|"chunk"|"done"|"error", value}`, and `conversation_id` is always emitted first so the client can persist it. Parsed by [chat.ts](frontend/src/api/chat.ts).
- `POST /api/workflows/chat` — **non-streaming** for workflows. Runs in background mode and polls `GetResponseAsync` until `ResponseStatus.Completed`, then returns the whole text. Workflows can take a long time; there is no timeout or progress signal on this path.

Multi-turn state lives in a Foundry *conversation*: the client sends `conversationId` back on every request, and a null/empty one makes the server create a fresh conversation. Note that the frontend passes the agent's **id** as the `AgentReference` *name*.

### Frontend

React 19 + Vite + TanStack Query + react-router, shadcn/ui components (`base-nova` style) over Tailwind v4, `@` aliased to `src/`. Routes are in [App.tsx](frontend/src/App.tsx).

The chat abstraction is the key piece: [useChatRunner](frontend/src/hooks/useChatRunner.ts) (SSE) and [useWorkflowChatRunner](frontend/src/hooks/useWorkflowChatRunner.ts) (request/response) both return the same `UseChatRunnerResult` interface, so [useTestRunner](frontend/src/hooks/useTestRunner.ts) — the play/pause/step/breakpoint engine for scripted test suites — drives either one. When adding a third transport, implement that interface rather than changing the runner.

`useTestRunner` mirrors its own React state into refs (`modeRef`, `idxRef`, `stepsRef`) because the run loop is a plain `while` loop reading current values mid-iteration; state updates alone would be stale there. Keep both sides in sync via the `applyMode`/`applyIdx` helpers.

Test suites (message/delay/breakpoint steps) are persisted per agent in `localStorage` under `foundry-test-suite:{agentId}` and validated on load by [test-suite-storage.ts](frontend/src/lib/test-suite-storage.ts) — bump `version` and handle migration if the shape changes.

The test-suite page ([AgentTestSuitePage](frontend/src/pages/AgentTestSuitePage.tsx)) is hardwired to the workflow runner, and is only reachable from the detail page when `kind === "workflow"`.

UI copy is in **Spanish**; match that when adding user-facing strings.

## Things that will trip you up

- `backend/src/Foundry.Up.Infrastructure` and `backend/src/Fountry.Up.Application` (note the typo) are empty `net8.0` placeholders. All real code is in `FoundryAgentsApi` (`net10.0`), which references neither. Build/publish the API `.csproj` directly, not the solution.
- `frontend/package-lock.json` is gitignored, but `deployment/Dockerfile` runs `npm ci`. Local builds work off the on-disk lockfile; a clean checkout will fail there.
- `Program.cs` registers CORS twice — a named `AllowFrontend` policy (reads `Cors:AllowedOrigins`, any localhost origin in Development) *and* an allow-any-origin default policy — then calls `app.UseCors()` before the endpoints and `app.UseCors("AllowFrontend")` again at the bottom of the file. Two CORS middlewares in one pipeline with the permissive one first: treat the effective policy as "any origin", and untangle this deliberately before relying on `Cors:AllowedOrigins`.
- The `AzureFoundry:ProjectEndpoint` in `appsettings.json` is a real hardcoded project endpoint, not a placeholder.

## Skills

`.claude/skills/` vendors `dotnet-backend-patterns` and `dotnet-best-practices` (pinned in `skills-lock.json`); consult them for C#/.NET conventions before larger backend changes.
