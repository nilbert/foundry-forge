namespace FoundryAgentsApi.Application.Services;

public interface IFoundryAgentService
{
    Task<IReadOnlyList<AgentSummaryDto>> GetAllAgentsAsync(CancellationToken ct = default);
    Task<AgentDetailDto?> GetAgentByIdAsync(string agentId, CancellationToken ct = default);
    Task<AgentsExportDto> ExportAllAgentsAsync(CancellationToken ct = default);
    Task<byte[]> DownloadPromptsZipAsync(IEnumerable<string>? ids = null, CancellationToken ct = default);
}
