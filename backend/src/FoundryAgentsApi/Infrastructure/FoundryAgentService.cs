using System.IO.Compression;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using FoundryAgentsApi.Application.Services;
using Microsoft.Extensions.Options;

namespace FoundryAgentsApi.Infrastructure;

public sealed class FoundryAgentService : IFoundryAgentService
{
    private readonly HttpClient _http;
    private readonly IFoundryTokenProvider _tokenProvider;
    private readonly FoundrySettings _settings;
    private readonly ILogger<FoundryAgentService> _logger;

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull
    };

    public FoundryAgentService(
        HttpClient http,
        IFoundryTokenProvider tokenProvider,
        IOptions<FoundrySettings> settings,
        ILogger<FoundryAgentService> logger)
    {
        _http = http;
        _tokenProvider = tokenProvider;
        _settings = settings.Value;
        _logger = logger;
    }

    public async Task<IReadOnlyList<AgentSummaryDto>> GetAllAgentsAsync(CancellationToken ct = default)
    {
        var agents = await FetchAgentsAsync(ct);
        return agents.Select(MapToSummary).ToList();
    }

    public async Task<AgentDetailDto?> GetAgentByIdAsync(string agentId, CancellationToken ct = default)
    {
        await SetAuthHeaderAsync(ct);

        var url = $"agents/{agentId}?api-version={_settings.ApiVersion}";
        using var response = await _http.GetAsync(url, ct);

        if (response.StatusCode == System.Net.HttpStatusCode.NotFound)
            return null;

        response.EnsureSuccessStatusCode();

        var json = await response.Content.ReadAsStringAsync(ct);
        var agent = JsonSerializer.Deserialize<FoundryAgent>(json, JsonOptions)!;

        return MapToDetail(agent);
    }

    public async Task<AgentsExportDto> ExportAllAgentsAsync(CancellationToken ct = default)
    {
        var agents = await FetchAgentsAsync(ct);
        var details = agents.Select(MapToDetail).ToList();

        return new AgentsExportDto(
            DateTimeOffset.UtcNow,
            details.Count,
            details);
    }

    public async Task<byte[]> DownloadPromptsZipAsync(IEnumerable<string>? ids = null, CancellationToken ct = default)
    {
        var agents = await FetchAgentsAsync(ct);

        HashSet<string>? filter = null;
        if (ids is not null)
        {
            var set = new HashSet<string>(ids, StringComparer.Ordinal);
            if (set.Count > 0)
                filter = set;
        }

        using var memStream = new MemoryStream();
        using (var zip = new ZipArchive(memStream, ZipArchiveMode.Create, leaveOpen: true))
        {
            foreach (var agent in agents)
            {
                if (filter is not null && !filter.Contains(agent.Id))
                    continue;

                var def = agent.Versions?.Latest?.Definition;
                var (content, extension) = GetPromptContentAndExtension(def);
                if (string.IsNullOrWhiteSpace(content))
                    continue;

                var sanitized = SanitizeFileName(agent.Name ?? agent.Id);
                if (string.IsNullOrWhiteSpace(sanitized))
                    sanitized = agent.Id;

                var entry = zip.CreateEntry($"{sanitized}.{extension}", CompressionLevel.Optimal);
                await using var writer = new StreamWriter(entry.Open(), Encoding.UTF8);
                await writer.WriteAsync(content);
            }
        }

        return memStream.ToArray();
    }

    private static (string? content, string extension) GetPromptContentAndExtension(FoundryAgentDefinition? def)
    {
        if (def is null)
            return (null, "md");

        var isWorkflow = string.Equals(def.Kind, "workflow", StringComparison.OrdinalIgnoreCase);
        if (isWorkflow && !string.IsNullOrWhiteSpace(def.Workflow))
            return (def.Workflow, "yml");

        return (def.Instructions, "md");
    }

    private static string SanitizeFileName(string name)
    {
        var invalid = Path.GetInvalidFileNameChars();
        var clean = new string(name.Select(c => invalid.Contains(c) ? '_' : c).ToArray());
        return Regex.Replace(clean.Trim(), @"\s+", "_");
    }

    // --- Private helpers ---

    private async Task<List<FoundryAgent>> FetchAgentsAsync(CancellationToken ct)
    {
        await SetAuthHeaderAsync(ct);

        var allAgents = new List<FoundryAgent>();
        string? after = null;

        do
        {
            var url = $"agents?api-version={_settings.ApiVersion}&limit=100";
            if (after is not null)
                url += $"&after={after}";

            _logger.LogDebug("Fetching agents: {Url}", url);

            var response = await _http.GetAsync(url, ct);
            response.EnsureSuccessStatusCode();

            var json = await response.Content.ReadAsStringAsync(ct);
            var page = DeserializeListPage(json);

            allAgents.AddRange(page.Data);
            after = page.HasMore ? page.Data.LastOrDefault()?.Id : null;

        } while (after is not null);

        _logger.LogInformation("Fetched {Count} agents from Foundry", allAgents.Count);
        return allAgents;
    }

    private static AgentsListResponse DeserializeListPage(string json)
    {
        using var doc = JsonDocument.Parse(json);

        // Handle raw array response
        if (doc.RootElement.ValueKind == JsonValueKind.Array)
        {
            var items = JsonSerializer.Deserialize<List<FoundryAgent>>(json, JsonOptions) ?? [];
            return new AgentsListResponse { Data = items, HasMore = false };
        }

        // Handle { "data": [...], "has_more": ... } wrapper
        return JsonSerializer.Deserialize<AgentsListResponse>(json, JsonOptions)
            ?? new AgentsListResponse();
    }

    private async Task SetAuthHeaderAsync(CancellationToken ct)
    {
        var token = await _tokenProvider.GetTokenAsync(ct);
        _http.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", token);
    }

    // --- Mapping ---

    private static AgentSummaryDto MapToSummary(FoundryAgent a)
    {
        var latest = a.Versions?.Latest;
        var def = latest?.Definition;

        return new AgentSummaryDto(
            a.Id,
            a.Name,
            def?.Description ?? latest?.Description,
            def?.Kind ?? "unknown",
            latest?.Version,
            latest?.Status,
            latest?.CreatedAt > 0
                ? DateTimeOffset.FromUnixTimeSeconds(latest.CreatedAt)
                : null);
    }

    private static AgentDetailDto MapToDetail(FoundryAgent a)
    {
        var latest = a.Versions?.Latest;
        var def = latest?.Definition;

        // Extract the prompt / instructions:
        //  - workflow agents  → definition.workflow (YAML)
        //  - prompt agents    → definition.instructions
        var instructions = def?.Workflow ?? def?.Instructions;

        var protocols = a.AgentEndpoint?.Protocols;

        return new AgentDetailDto(
            a.Id,
            a.Name,
            def?.Description ?? latest?.Description,
            def?.Kind ?? "unknown",
            latest?.Version,
            latest?.Status,
            instructions,
            latest?.Metadata,
            protocols,
            latest?.CreatedAt > 0
                ? DateTimeOffset.FromUnixTimeSeconds(latest.CreatedAt)
                : null);
    }
}

// ── Internal models matching the real Foundry agents API response ──

internal sealed class AgentsListResponse
{
    [JsonPropertyName("data")]
    public List<FoundryAgent> Data { get; set; } = [];

    [JsonPropertyName("has_more")]
    public bool HasMore { get; set; }

    [JsonPropertyName("object")]
    public string? Object { get; set; }
}

internal sealed class FoundryAgent
{
    [JsonPropertyName("object")]
    public string? Object { get; set; }

    [JsonPropertyName("id")]
    public string Id { get; set; } = string.Empty;

    [JsonPropertyName("name")]
    public string? Name { get; set; }

    [JsonPropertyName("versions")]
    public FoundryAgentVersions? Versions { get; set; }

    [JsonPropertyName("agent_endpoint")]
    public FoundryAgentEndpoint? AgentEndpoint { get; set; }
}

internal sealed class FoundryAgentVersions
{
    [JsonPropertyName("latest")]
    public FoundryAgentVersion? Latest { get; set; }
}

internal sealed class FoundryAgentVersion
{
    [JsonPropertyName("object")]
    public string? Object { get; set; }

    [JsonPropertyName("id")]
    public string? Id { get; set; }

    [JsonPropertyName("name")]
    public string? Name { get; set; }

    [JsonPropertyName("version")]
    public string? Version { get; set; }

    [JsonPropertyName("description")]
    public string? Description { get; set; }

    [JsonPropertyName("created_at")]
    public long CreatedAt { get; set; }

    [JsonPropertyName("status")]
    public string? Status { get; set; }

    [JsonPropertyName("metadata")]
    public Dictionary<string, string>? Metadata { get; set; }

    [JsonPropertyName("definition")]
    public FoundryAgentDefinition? Definition { get; set; }

    [JsonPropertyName("agent_guid")]
    public string? AgentGuid { get; set; }
}

internal sealed class FoundryAgentDefinition
{
    [JsonPropertyName("kind")]
    public string? Kind { get; set; }

    [JsonPropertyName("id")]
    public string? Id { get; set; }

    [JsonPropertyName("name")]
    public string? Name { get; set; }

    [JsonPropertyName("description")]
    public string? Description { get; set; }

    /// <summary>Workflow YAML — present when kind == "workflow".</summary>
    [JsonPropertyName("workflow")]
    public string? Workflow { get; set; }

    /// <summary>System prompt — present when kind == "prompt".</summary>
    [JsonPropertyName("instructions")]
    public string? Instructions { get; set; }
}

internal sealed class FoundryAgentEndpoint
{
    [JsonPropertyName("protocols")]
    public List<string>? Protocols { get; set; }

    [JsonPropertyName("version_selector")]
    public JsonElement? VersionSelector { get; set; }
}
