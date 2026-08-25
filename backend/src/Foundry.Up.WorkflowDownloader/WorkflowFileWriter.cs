namespace Foundry.Up.WorkflowDownloader;

/// <summary>Writes the workflow YAML and its agent files to a local folder.</summary>
internal sealed class WorkflowFileWriter
{
    private readonly bool _skipExisting;

    public WorkflowFileWriter(string directory, bool skipExisting)
    {
        Directory = Path.GetFullPath(directory);
        _skipExisting = skipExisting;
    }

    public string Directory { get; }

    public void EnsureDirectory() => System.IO.Directory.CreateDirectory(Directory);

    /// <summary>
    /// Writes one file. <paramref name="relativePath"/> may contain subfolders (the agent
    /// files live under "agents/&lt;Workflow&gt;_&lt;version&gt;/"), which are created on demand.
    /// Returns true when the file was written, false when it already existed and was skipped.
    /// </summary>
    public async Task<bool> WriteAsync(string relativePath, string content, CancellationToken ct = default)
    {
        var path = Path.Combine(Directory, relativePath);

        if (_skipExisting && File.Exists(path))
            return false;

        var parent = Path.GetDirectoryName(path);
        if (!string.IsNullOrEmpty(parent))
            System.IO.Directory.CreateDirectory(parent);

        // File.WriteAllTextAsync defaults to UTF-8 without BOM, which is what YAML tooling expects.
        await File.WriteAllTextAsync(path, content, ct);
        return true;
    }
}
