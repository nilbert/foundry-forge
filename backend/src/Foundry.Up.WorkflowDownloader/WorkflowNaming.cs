using System.Text.RegularExpressions;

namespace Foundry.Up.WorkflowDownloader;

/// <summary>
/// Builds the "&lt;Name&gt;_&lt;version&gt;.yml" file name (e.g. Reports_164.yml) used both
/// for the local copy and for the blob name. Stateful: remembers the names handed out
/// during a run so two workflows can never collide on the same file.
/// </summary>
internal sealed class WorkflowNaming
{
    private readonly HashSet<string> _used = new(StringComparer.OrdinalIgnoreCase);

    public string GetFileName(WorkflowDocument workflow)
    {
        var name = SanitizeSegment(workflow.Name);
        if (string.IsNullOrEmpty(name))
            name = SanitizeSegment(workflow.Id);

        var version = SanitizeSegment(workflow.Version ?? string.Empty);
        var baseName = string.IsNullOrEmpty(version) ? name : $"{name}_{version}";

        var fileName = $"{baseName}.yml";
        if (_used.Add(fileName))
            return fileName;

        fileName = $"{baseName}_{SanitizeSegment(workflow.Id)}.yml";
        var suffix = 2;
        while (!_used.Add(fileName))
            fileName = $"{baseName}_{SanitizeSegment(workflow.Id)}_{suffix++}.yml";

        return fileName;
    }

    /// <summary>
    /// Folder that holds the agents of this workflow version, e.g. "132". Falls back to
    /// "latest" for a workflow with no published version.
    /// </summary>
    public static string GetVersionFolder(WorkflowDocument workflow)
    {
        var version = SanitizeSegment(workflow.Version ?? string.Empty);
        return string.IsNullOrEmpty(version) ? "latest" : version;
    }

    /// <summary>
    /// Makes one path segment safe: invalid characters and whitespace become "_".
    /// Shared with the agent files so both sides name things the same way.
    /// </summary>
    public static string SanitizeSegment(string value)
    {
        var invalid = Path.GetInvalidFileNameChars();
        var clean = new string(value.Select(c => invalid.Contains(c) ? '_' : c).ToArray());
        return Regex.Replace(clean.Trim(), @"\s+", "_");
    }
}
