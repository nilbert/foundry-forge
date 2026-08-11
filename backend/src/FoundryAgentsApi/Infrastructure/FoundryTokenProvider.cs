using Azure.Core;
using Azure.Identity;

namespace FoundryAgentsApi.Infrastructure;

public interface IFoundryTokenProvider
{
    Task<string> GetTokenAsync(CancellationToken ct = default);
}

public sealed class FoundryTokenProvider : IFoundryTokenProvider
{
    private static readonly string[] Scopes = ["https://ai.azure.com/.default"];
    private readonly DefaultAzureCredential _credential = new();

    public async Task<string> GetTokenAsync(CancellationToken ct = default)
    {
        var tokenRequestContext = new TokenRequestContext(Scopes);
        var token = await _credential.GetTokenAsync(tokenRequestContext, ct);
        return token.Token;
    }
}
