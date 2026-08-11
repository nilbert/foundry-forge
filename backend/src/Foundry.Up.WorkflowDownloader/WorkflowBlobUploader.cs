using System.Text.RegularExpressions;
using Azure;
using Azure.Identity;
using Azure.Storage.Blobs;
using Azure.Storage.Blobs.Models;

namespace Foundry.Up.WorkflowDownloader;

/// <summary>
/// Uploads workflow YAML to a blob container, one folder per workflow, e.g.
/// https://{account}.blob.core.windows.net/workflows/minors-travel/MinorTravelPermit_114.yml
/// </summary>
internal sealed class WorkflowBlobUploader
{
    private const string YamlContentType = "application/yaml";

    private readonly BlobContainerClient _container;
    private readonly IReadOnlyDictionary<string, string> _pathMap;

    public WorkflowBlobUploader(
        string account,
        string containerName,
        IReadOnlyDictionary<string, string> pathMap,
        string? connectionString)
    {
        _pathMap = pathMap;

        _container = string.IsNullOrWhiteSpace(connectionString)
            ? new BlobServiceClient(new Uri(ResolveAccountUrl(account)), new DefaultAzureCredential())
                .GetBlobContainerClient(containerName)
            : new BlobContainerClient(connectionString, containerName);

        UsedConnectionString = !string.IsNullOrWhiteSpace(connectionString);
    }

    public bool UsedConnectionString { get; }

    public Uri ContainerUri => _container.Uri;

    /// <summary>"minors-travel/MinorTravelPermit_114.yml". Empty prefixes upload to the container root.</summary>
    public string BuildBlobName(WorkflowDocument workflow, string fileName)
    {
        var prefix = ResolvePrefix(workflow, out _);
        return string.IsNullOrEmpty(prefix) ? fileName : $"{prefix}/{fileName}";
    }

    /// <summary>
    /// Folder for this workflow: the configured mapping when there is one, otherwise a
    /// slug of the workflow name. <paramref name="mapped"/> reports which one was used.
    /// </summary>
    public string ResolvePrefix(WorkflowDocument workflow, out bool mapped)
    {
        if (_pathMap.TryGetValue(workflow.Name, out var byName))
        {
            mapped = true;
            return Normalize(byName);
        }

        if (_pathMap.TryGetValue(workflow.Id, out var byId))
        {
            mapped = true;
            return Normalize(byId);
        }

        mapped = false;
        return Slugify(workflow.Name);
    }

    public Uri BlobUri(string blobName) => _container.GetBlobClient(blobName).Uri;

    /// <summary>Returns true when the blob was uploaded, false when it existed and skipExisting was set.</summary>
    public async Task<bool> UploadAsync(
        string blobName,
        string yaml,
        bool skipExisting,
        CancellationToken ct = default)
    {
        var blob = _container.GetBlobClient(blobName);

        var options = new BlobUploadOptions
        {
            HttpHeaders = new BlobHttpHeaders { ContentType = YamlContentType }
        };

        // IfNoneMatch = * makes the service reject the write if the blob already exists.
        if (skipExisting)
            options.Conditions = new BlobRequestConditions { IfNoneMatch = ETag.All };

        try
        {
            await blob.UploadAsync(BinaryData.FromString(yaml), options, ct);
            return true;
        }
        catch (RequestFailedException ex) when (skipExisting && ex.Status == 409)
        {
            return false;
        }
    }

    private static string ResolveAccountUrl(string account) =>
        account.Contains("://", StringComparison.Ordinal)
            ? account.TrimEnd('/')
            : $"https://{account}.blob.core.windows.net";

    private static string Normalize(string prefix) => prefix.Trim().Trim('/');

    /// <summary>Fallback folder name: "Reports" → "reports", "My Workflow" → "my-workflow".</summary>
    private static string Slugify(string name)
    {
        var lower = name.Trim().ToLowerInvariant();
        var slug = Regex.Replace(lower, @"[^a-z0-9]+", "-").Trim('-');
        return slug;
    }
}
