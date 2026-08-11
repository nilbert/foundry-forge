#pragma warning disable OPENAI001
using System.ClientModel;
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


var allowedOrigins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>()
                     ?? new[] { "http://localhost:8080" };

builder.Services.AddCors(options =>
{
    options.AddPolicy("AllowFrontend", policy =>
    {
        // In development, allow any localhost port for flexibility
        if (builder.Environment.IsDevelopment())
        {
            policy.SetIsOriginAllowed(origin => 
                {
                    if (Uri.TryCreate(origin, UriKind.Absolute, out var uri))
                    {
                        return uri.Host == "localhost" || uri.Host == "127.0.0.1";
                    }
                    return false;
                })
                .AllowAnyMethod()
                .AllowAnyHeader()
                .AllowCredentials();
        }  
        else
        {
            policy.WithOrigins(allowedOrigins)
                .AllowAnyMethod()
                .AllowAnyHeader()
                .AllowCredentials();
        }
    });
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

app.MapPost("/api/workflows/chat", async (
    WorkflowChatRequest request,
    AIProjectClient projectClient,
    ILoggerFactory loggerFactory,
    CancellationToken ct) =>
{
    var logger = loggerFactory.CreateLogger("WorkflowChat");

    if (string.IsNullOrWhiteSpace(request.Name))
        return Results.BadRequest(new { error = "Workflow name is required." });
    if (string.IsNullOrWhiteSpace(request.Message))
        return Results.BadRequest(new { error = "Message is required." });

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

    AgentReference agentRef = string.IsNullOrEmpty(request.Version)
        ? new AgentReference(name: request.Name)
        : new AgentReference(name: request.Name, version: request.Version);
  
    var responsesClient = projectClient.ProjectOpenAIClient
        .GetProjectResponsesClientForAgent(agentRef, conversationId);

    var options = new CreateResponseOptions
    {
        ParallelToolCallsEnabled = true,
        StreamingEnabled = false,
        BackgroundModeEnabled = true,
        ToolChoice = ResponseToolChoice.CreateAutoChoice(),
        ConversationOptions = new ResponseConversationOptions(conversationId)
    };
    options.InputItems.Add(ResponseItem.CreateUserMessageItem(request.Message));

    try
    {
        ClientResult<ResponseResult> response = await responsesClient.CreateResponseAsync(options, cancellationToken: ct);
        while (response.Value.Status != ResponseStatus.Completed)
        {
            response = await responsesClient.GetResponseAsync(response.Value.Id, cancellationToken: ct);
        }

        if (logger.IsEnabled(LogLevel.Information))
        {
            var rawResponse = response.GetRawResponse();
            var rawJson = rawResponse.Content?.ToString() ?? "";
            logger.LogInformation(
                "Workflow response | name={Name} version={Version} status={Status} httpStatus={HttpStatus} bodyLen={BodyLen}\n{Body}",
                request.Name,
                request.Version,
                response.Value.Status,
                rawResponse.Status,
                rawJson.Length,
                rawJson);
        }

        var outputText = response.Value.GetOutputText();
        // var content = ExtractResponseText(response.Value);
        return Results.Ok(new WorkflowChatResponse(conversationId, outputText));
    }
    catch (Exception ex) when (!ct.IsCancellationRequested)
    {
        return Results.Problem(detail: ex.Message, statusCode: 500);
    }
})
.WithName("ChatWithWorkflow")
.WithTags("Chat")
.Accepts<WorkflowChatRequest>("application/json")
.Produces<WorkflowChatResponse>(200)
.Produces(400)
.Produces(500);

// Serve static files from wwwroot (frontend)
app.UseDefaultFiles();
app.UseStaticFiles();

app.UseCors("AllowFrontend");


app.Run();

static string ExtractResponseText(object response)
{
    
    if (response is null) return string.Empty;
    var type = response.GetType();

    // Preferred: response.OutputText (string) — present on OpenAIResponse / ResponseResult.
    var outputTextProp = type.GetProperty("OutputText");
    if (outputTextProp?.GetValue(response) is string text && !string.IsNullOrEmpty(text))
        return text;

    // Fallback: GetOutputText() method.
    var getOutputText = type.GetMethod("GetOutputText", System.Type.EmptyTypes);
    if (getOutputText?.Invoke(response, null) is string text2 && !string.IsNullOrEmpty(text2))
        return text2;

    // Last resort: serialize whole thing.
    return JsonSerializer.Serialize(response);
}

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

public record WorkflowChatRequest(string Name, string? Version, string Message, string? ConversationId);

public record WorkflowChatResponse(string ConversationId, string Content);

public record DownloadPromptsRequest(IReadOnlyList<string>? Ids);
