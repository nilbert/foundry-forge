namespace Foundry.Up.WorkflowDownloader;

/// <summary>Writes the workflow YAML to a local folder.</summary>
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

    /// <summary>Returns true when the file was written, false when it already existed and was skipped.</summary>
    public async Task<bool> WriteAsync(string fileName, string yaml, CancellationToken ct = default)
    {
        var path = Path.Combine(Directory, fileName);

        if (_skipExisting && File.Exists(path))
            return false;

        // File.WriteAllTextAsync defaults to UTF-8 without BOM, which is what YAML tooling expects.
        await File.WriteAllTextAsync(path, yaml, ct);
        return true;
    }
}
