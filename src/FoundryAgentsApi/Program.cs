#pragma warning disable OPENAI001
using System.Text.Json;
using Azure.AI.Extensions.OpenAI;
using Azure.AI.Projects;
using Azure.Identity;
using FoundryAgentsApi.Application.Services;
using FoundryAgentsApi.Infrastructure;
using Microsoft.Extensions.Options;
using OpenAI.Responses;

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

// AIProjectClient singleton — used by the chat endpoint
builder.Services.AddSingleton(sp =>
{
    var settings = sp.GetRequiredService<IOptions<FoundrySettings>>().Value;
    var credential = new DefaultAzureCredential();
    return new AIProjectClient(new Uri(settings.ProjectEndpoint), credential);
});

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

app.MapGet("/api/agents/download-prompts", async (IFoundryAgentService service, CancellationToken ct) =>
{
    var zipBytes = await service.DownloadPromptsZipAsync(ids: null, ct: ct);
    var fileName = $"prompts_{DateTimeOffset.UtcNow:yyyyMMdd_HHmmss}.zip";
    return Results.File(zipBytes, "application/zip", fileName);
})
.WithName("DownloadPromptsZip")
.WithTags("Agents")
.Produces(200);

app.MapPost("/api/agents/download-prompts", async (
    DownloadPromptsRequest? req,
    IFoundryAgentService service,
    CancellationToken ct) =>
{
    var zipBytes = await service.DownloadPromptsZipAsync(req?.Ids, ct);
    var fileName = $"prompts_{DateTimeOffset.UtcNow:yyyyMMdd_HHmmss}.zip";
    return Results.File(zipBytes, "application/zip", fileName);
})
.WithName("DownloadPromptsZipFiltered")
.WithTags("Agents")
.Accepts<DownloadPromptsRequest>("application/json")
.Produces(200, contentType: "application/zip");

app.MapPost("/api/agents/{agentId}/chat", async (
    string agentId,
    ChatRequest request,
    AIProjectClient projectClient,
    HttpContext httpContext,
    CancellationToken ct) =>
{
    // Create or retrieve the conversation that maintains multi-turn state
    var conversationsClient = projectClient.ProjectOpenAIClient.GetProjectConversationsClient();

    string conversationId;
    if (string.IsNullOrEmpty(request.ConversationId))
    {
        var conv = await conversationsClient.CreateProjectConversationAsync(cancellationToken: ct);
        conversationId = conv.Value.Id;
    }
    else
    {
        conversationId = request.ConversationId;
    }

    // Bind responses client to the specific agent + conversation
    var agentRef = new AgentReference(name: agentId);
    var responsesClient = projectClient.ProjectOpenAIClient
        .GetProjectResponsesClientForAgent(agentRef, conversationId);

    // Build options with the user message
    var options = new CreateResponseOptions();
    options.InputItems.Add(ResponseItem.CreateUserMessageItem(request.Message));

    // Set SSE headers
    httpContext.Response.ContentType = "text/event-stream";
    httpContext.Response.Headers.Append("Cache-Control", "no-cache");
    httpContext.Response.Headers.Append("X-Accel-Buffering", "no");

    async Task EmitAsync(string data)
    {
        await httpContext.Response.WriteAsync($"data: {data}\n\n", ct);
        await httpContext.Response.Body.FlushAsync(ct);
    }

    // Always emit conversation_id first so the frontend can persist it
    await EmitAsync($"{{\"type\":\"conversation_id\",\"value\":{JsonSerializer.Serialize(conversationId)}}}");

    try
    {
        await foreach (var update in responsesClient.CreateResponseStreamingAsync(options, ct))
        {
            if (update is StreamingResponseOutputTextDeltaUpdate delta)
            {
                if (!string.IsNullOrEmpty(delta.Delta))
                    await EmitAsync($"{{\"type\":\"chunk\",\"value\":{JsonSerializer.Serialize(delta.Delta)}}}");
            }
            else if (update is StreamingResponseCompletedUpdate)
            {
                break;
            }
            else if (update is StreamingResponseErrorUpdate err)
            {
                await EmitAsync($"{{\"type\":\"error\",\"value\":{JsonSerializer.Serialize(err.Message)}}}");
                break;
            }
        }
    }
    catch (Exception ex) when (!ct.IsCancellationRequested)
    {
        await EmitAsync($"{{\"type\":\"error\",\"value\":{JsonSerializer.Serialize(ex.Message)}}}");
    }

    await EmitAsync("{\"type\":\"done\"}");
})
.WithName("ChatWithAgent")
.WithTags("Chat")
.Produces(200);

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

public record ChatRequest(string Message, string? ConversationId);

public record DownloadPromptsRequest(IReadOnlyList<string>? Ids);
