using System.Text.RegularExpressions;

namespace Foundry.Up.WorkflowDownloader;

/// <summary>
/// Works out which prompt agents a workflow invokes by reading its YAML. Every call sits
/// inside an InvokeAzureAgent action:
///
///   - kind: InvokeAzureAgent
///     id: Agent_MinorSetRestrictionsAgent
///     agent:
///       name: MinorSetRestrictionsAgent
/// </summary>
internal static partial class WorkflowAgentResolver
{
    [GeneratedRegex(@"agent:[ \t]*\r?\n[ \t]*name:[ \t]*(?<name>[^\r\n#]+)")]
    private static partial Regex AgentReferenceRegex { get; }

    [GeneratedRegex(@"kind:[ \t]*InvokeAzureAgent\b")]
    private static partial Regex InvokeActionRegex { get; }

    /// <summary>
    /// Resolves the workflow's agent references against the project's prompt agents,
    /// preserving first-seen order and dropping duplicates.
    /// </summary>
    public static WorkflowAgents Resolve(
        WorkflowDocument workflow,
        IReadOnlyDictionary<string, PromptAgentDocument> promptAgents)
    {
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var resolved = new List<PromptAgentDocument>();
        var unresolved = new List<string>();

        foreach (Match match in AgentReferenceRegex.Matches(workflow.Yaml))
        {
            var name = CleanName(match.Groups["name"].Value);
            if (name.Length == 0 || !seen.Add(name))
                continue;

            if (promptAgents.TryGetValue(name, out var agent))
                resolved.Add(agent);
            else
                unresolved.Add(name);
        }

        // A reference the regex misses would silently drop an agent, so compare what we
        // matched against the number of InvokeAzureAgent actions and let the caller warn.
        var invokeActions = InvokeActionRegex.Count(workflow.Yaml);
        var references = AgentReferenceRegex.Count(workflow.Yaml);

        return new WorkflowAgents(resolved, unresolved, invokeActions, references);
    }

    /// <summary>Strips the quoting and trailing whitespace YAML allows on a scalar.</summary>
    private static string CleanName(string raw) =>
        raw.Trim().Trim('"', '\'').Trim();
}

/// <summary>
/// The agents a workflow invokes, plus what the extraction itself found:
/// <paramref name="Unresolved"/> holds references with no matching prompt agent, and the
/// two counts disagree when the YAML uses a shape the regex does not cover.
/// </summary>
internal sealed record WorkflowAgents(
    IReadOnlyList<PromptAgentDocument> Agents,
    IReadOnlyList<string> Unresolved,
    int InvokeActionCount,
    int ReferenceCount)
{
    public bool IsComplete => ReferenceCount >= InvokeActionCount;
}
