using Azure.Identity;
using FoundryAgentsApi.Application.Services;
using FoundryAgentsApi.Infrastructure;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(c =>
{
    c.SwaggerDoc("v1", new() { Title = "Foundry Agents API", Version = "v1" });
});

builder.Services.Configure<FoundrySettings>(
    builder.Configuration.GetSection("AzureFoundry"));

builder.Services.AddHttpClient<IFoundryAgentService, FoundryAgentService>((sp, client) =>
{
    var settings = builder.Configuration
        .GetSection("AzureFoundry")
        .Get<FoundrySettings>()!;

    client.BaseAddress = new Uri(settings.ProjectEndpoint.TrimEnd('/') + "/");
    client.DefaultRequestHeaders.Add("Accept", "application/json");
});

builder.Services.AddSingleton<IFoundryTokenProvider, FoundryTokenProvider>();

builder.Services.AddCors(options =>
{
    options.AddDefaultPolicy(policy =>
        policy.AllowAnyOrigin().AllowAnyMethod().AllowAnyHeader());
});

var app = builder.Build();

app.UseSwagger();
app.UseSwaggerUI();
app.UseCors();

// --- Endpoints ---

app.MapGet("/api/agents", async (IFoundryAgentService service, CancellationToken ct) =>
{
    var agents = await service.GetAllAgentsAsync(ct);
    return Results.Ok(agents);
})
.WithName("GetAllAgents")
.WithTags("Agents")
.Produces<IEnumerable<AgentSummaryDto>>(200);

app.MapGet("/api/agents/{agentId}", async (string agentId, IFoundryAgentService service, CancellationToken ct) =>
{
    var agent = await service.GetAgentByIdAsync(agentId, ct);
    return agent is null ? Results.NotFound() : Results.Ok(agent);
})
.WithName("GetAgentById")
.WithTags("Agents")
.Produces<AgentDetailDto>(200)
.Produces(404);

app.MapGet("/api/agents/export", async (IFoundryAgentService service, CancellationToken ct) =>
{
    var export = await service.ExportAllAgentsAsync(ct);
    return Results.Ok(export);
})
.WithName("ExportAllAgents")
.WithTags("Agents")
.Produces<AgentsExportDto>(200);

app.Run();

// --- DTOs ---

public record AgentSummaryDto(
    string Id,
    string? Name,
    string? Description,
    string Kind,
    string? Version,
    string? Status,
    DateTimeOffset? CreatedAt);

public record AgentDetailDto(
    string Id,
    string? Name,
    string? Description,
    string Kind,
    string? Version,
    string? Status,
    string? Instructions,
    Dictionary<string, string>? Metadata,
    List<string>? Protocols,
    DateTimeOffset? CreatedAt);

public record ToolDto(string Type, Dictionary<string, object>? Properties);

public record AgentsExportDto(
    DateTimeOffset ExportedAt,
    int TotalAgents,
    IReadOnlyList<AgentDetailDto> Agents);
