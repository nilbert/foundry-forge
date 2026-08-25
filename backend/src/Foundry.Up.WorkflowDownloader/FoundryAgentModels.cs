using System.Text.Json;
using System.Text.Json.Serialization;

namespace Foundry.Up.WorkflowDownloader;

// Models matching the Foundry agents API response.
// Kept in sync with FoundryAgentsApi.Infrastructure.FoundryAgentService.

internal sealed class AgentsListResponse
{
    [JsonPropertyName("data")]
    public List<FoundryAgent> Data { get; set; } = [];

    [JsonPropertyName("has_more")]
    public bool HasMore { get; set; }
}

internal sealed class FoundryAgent
{
    [JsonPropertyName("id")]
    public string Id { get; set; } = string.Empty;

    [JsonPropertyName("name")]
    public string? Name { get; set; }

    [JsonPropertyName("versions")]
    public FoundryAgentVersions? Versions { get; set; }
}

internal sealed class FoundryAgentVersions
{
    [JsonPropertyName("latest")]
    public FoundryAgentVersion? Latest { get; set; }
}

internal sealed class FoundryAgentVersion
{
    [JsonPropertyName("name")]
    public string? Name { get; set; }

    [JsonPropertyName("version")]
    public string? Version { get; set; }

    [JsonPropertyName("status")]
    public string? Status { get; set; }

    [JsonPropertyName("definition")]
    public FoundryAgentDefinition? Definition { get; set; }
}

internal sealed class FoundryAgentDefinition
{
    /// <summary>"workflow" or "prompt".</summary>
    [JsonPropertyName("kind")]
    public string? Kind { get; set; }

    [JsonPropertyName("name")]
    public string? Name { get; set; }

    /// <summary>Workflow YAML — present when kind == "workflow".</summary>
    [JsonPropertyName("workflow")]
    public string? Workflow { get; set; }

    /// <summary>System prompt (Markdown) — present when kind == "prompt".</summary>
    [JsonPropertyName("instructions")]
    public string? Instructions { get; set; }

    /// <summary>
    /// Everything else Foundry sends for a prompt agent: model, reasoning, tools, text,
    /// tool_choice… Capturing it verbatim lets the JSON export round-trip the full
    /// definition without having to type every field the API may add.
    /// </summary>
    [JsonExtensionData]
    public Dictionary<string, JsonElement>? Extra { get; set; }
}

/// <summary>A workflow ready to be written to disk.</summary>
internal sealed record WorkflowDocument(string Id, string Name, string? Version, string Yaml);

/// <summary>What a single pass over the project returns: its workflows and the prompt
/// agents they can invoke, keyed by name (and by id when it differs).</summary>
internal sealed record FoundryProjectSnapshot(
    IReadOnlyList<WorkflowDocument> Workflows,
    IReadOnlyDictionary<string, PromptAgentDocument> PromptAgents);

/// <summary>A prompt agent invoked by a workflow, ready to be written to disk.</summary>
internal sealed record PromptAgentDocument(
    string Id,
    string Name,
    string? Version,
    string? Instructions,
    FoundryAgentDefinition Definition);
