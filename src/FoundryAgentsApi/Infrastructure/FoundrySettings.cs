namespace FoundryAgentsApi.Infrastructure;

public sealed class FoundrySettings
{
    /// <summary>
    /// Full project endpoint, e.g.:
    /// https://{resource}.services.ai.azure.com/api/projects/{project}
    /// </summary>
    public string ProjectEndpoint { get; set; } = string.Empty;

    /// <summary>
    /// API version to use. Defaults to "v1".
    /// Other valid values: "2025-05-01", "2025-05-15-preview"
    /// </summary>
    public string ApiVersion { get; set; } = "v1";
}
