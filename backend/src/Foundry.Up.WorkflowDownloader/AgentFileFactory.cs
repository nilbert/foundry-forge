using System.Text.Json;
using System.Text.Json.Serialization;

namespace Foundry.Up.WorkflowDownloader;

/// <summary>
/// Turns a prompt agent into the files that go next to its workflow: the instructions as
/// Markdown (readable) and the whole definition as JSON (enough to recreate the agent —
/// model, reasoning, tools… are lost in the Markdown).
/// </summary>
internal static class AgentFileFactory
{
    private static readonly JsonSerializerOptions ExportOptions = new()
    {
        WriteIndented = true,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
        // Keep the accents and quotes of Spanish prompts readable instead of \uXXXX.
        Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping
    };

    /// <summary>
    /// The files for one agent: always the JSON, plus the Markdown when the agent actually
    /// carries instructions — the same rule the API's zip export uses.
    /// </summary>
    public static IReadOnlyList<AgentFile> Build(PromptAgentDocument agent)
    {
        var baseName = BuildBaseName(agent);
        var files = new List<AgentFile>(2);

        if (!string.IsNullOrWhiteSpace(agent.Instructions))
            files.Add(new AgentFile($"{baseName}.md", agent.Instructions));

        var export = new AgentExport(agent.Id, agent.Name, agent.Version, agent.Definition);
        files.Add(new AgentFile($"{baseName}.json", JsonSerializer.Serialize(export, ExportOptions)));

        return files;
    }

    /// <summary>"MinorOpenAgent_68", or just "MinorOpenAgent" when there is no version.</summary>
    private static string BuildBaseName(PromptAgentDocument agent)
    {
        var name = WorkflowNaming.SanitizeSegment(agent.Name);
        if (string.IsNullOrEmpty(name))
            name = WorkflowNaming.SanitizeSegment(agent.Id);

        var version = WorkflowNaming.SanitizeSegment(agent.Version ?? string.Empty);
        return string.IsNullOrEmpty(version) ? name : $"{name}_{version}";
    }

    private sealed record AgentExport(
        [property: JsonPropertyName("id")] string Id,
        [property: JsonPropertyName("name")] string Name,
        [property: JsonPropertyName("version")] string? Version,
        [property: JsonPropertyName("definition")] FoundryAgentDefinition Definition);
}

/// <summary>One file to write locally and/or upload, with its content already rendered.</summary>
internal sealed record AgentFile(string FileName, string Content);
