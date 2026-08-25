using System.Net.Http.Headers;
using System.Text.Json;
using Azure.Core;
using Azure.Identity;

namespace Foundry.Up.WorkflowDownloader;

/// <summary>
/// Reads workflow agents straight from the Foundry REST API using
/// DefaultAzureCredential (az login locally, managed identity elsewhere).
/// </summary>
internal sealed class FoundryWorkflowClient : IDisposable
{
    private static readonly string[] Scopes = ["https://ai.azure.com/.default"];

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower
    };

    private readonly HttpClient _http;
    private readonly TokenCredential _credential;
    private readonly string _apiVersion;

    public FoundryWorkflowClient(string projectEndpoint, string apiVersion)
    {
        _apiVersion = apiVersion;
        _credential = new DefaultAzureCredential();
        _http = new HttpClient
        {
            BaseAddress = new Uri(projectEndpoint.TrimEnd('/') + "/"),
            Timeout = TimeSpan.FromMinutes(2)
        };
        _http.DefaultRequestHeaders.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));
    }

    /// <summary>
    /// Fetches every agent once and splits it in two: the workflows to download and the
    /// prompt agents they can invoke, indexed by name and by id so a workflow reference
    /// resolves either way.
    /// </summary>
    public async Task<FoundryProjectSnapshot> GetProjectAsync(CancellationToken ct = default)
    {
        var agents = await FetchAllAgentsAsync(ct);

        var workflows = new List<WorkflowDocument>();
        var prompts = new Dictionary<string, PromptAgentDocument>(StringComparer.OrdinalIgnoreCase);

        foreach (var agent in agents)
        {
            var latest = agent.Versions?.Latest;
            var definition = latest?.Definition;

            if (definition is null)
                continue;

            var name = agent.Name ?? latest?.Name ?? definition.Name ?? agent.Id;

            if (string.Equals(definition.Kind, "workflow", StringComparison.OrdinalIgnoreCase))
            {
                if (!string.IsNullOrWhiteSpace(definition.Workflow))
                    workflows.Add(new WorkflowDocument(agent.Id, name, latest?.Version, definition.Workflow));

                continue;
            }

            var prompt = new PromptAgentDocument(
                agent.Id,
                name,
                latest?.Version,
                definition.Instructions,
                definition);

            // The name is the primary key; the id is only an alias when it differs.
            prompts[name] = prompt;
            if (!string.IsNullOrEmpty(agent.Id))
                prompts.TryAdd(agent.Id, prompt);
        }

        return new FoundryProjectSnapshot(workflows, prompts);
    }

    private async Task<List<FoundryAgent>> FetchAllAgentsAsync(CancellationToken ct)
    {
        await SetAuthHeaderAsync(ct);

        var all = new List<FoundryAgent>();
        string? after = null;

        do
        {
            var url = $"agents?api-version={_apiVersion}&limit=100";
            if (after is not null)
                url += $"&after={after}";

            using var response = await _http.GetAsync(url, ct);
            if (!response.IsSuccessStatusCode)
            {
                var body = await response.Content.ReadAsStringAsync(ct);
                throw new InvalidOperationException(
                    $"Foundry devolvió {(int)response.StatusCode} {response.ReasonPhrase} para {url}. {Truncate(body, 500)}");
            }

            var json = await response.Content.ReadAsStringAsync(ct);
            var page = DeserializeListPage(json);

            all.AddRange(page.Data);
            after = page.HasMore ? page.Data.LastOrDefault()?.Id : null;

        } while (after is not null);

        return all;
    }

    private static AgentsListResponse DeserializeListPage(string json)
    {
        using var doc = JsonDocument.Parse(json);

        // The API returns either a raw array or a { "data": [...], "has_more": ... } wrapper.
        if (doc.RootElement.ValueKind == JsonValueKind.Array)
        {
            var items = JsonSerializer.Deserialize<List<FoundryAgent>>(json, JsonOptions) ?? [];
            return new AgentsListResponse { Data = items, HasMore = false };
        }

        return JsonSerializer.Deserialize<AgentsListResponse>(json, JsonOptions) ?? new AgentsListResponse();
    }

    private async Task SetAuthHeaderAsync(CancellationToken ct)
    {
        var token = await _credential.GetTokenAsync(new TokenRequestContext(Scopes), ct);
        _http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token.Token);
    }

    private static string Truncate(string value, int max) =>
        value.Length <= max ? value : value[..max] + "…";

    public void Dispose() => _http.Dispose();
}
