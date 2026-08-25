using Azure;
using Foundry.Up.WorkflowDownloader;

using var cts = new CancellationTokenSource();
Console.CancelKeyPress += (_, e) =>
{
    e.Cancel = true;
    cts.Cancel();
};

CommandLineOptions options;
try
{
    options = CommandLineOptions.Parse(args);
}
catch (ArgumentException ex)
{
    Console.Error.WriteLine($"Error: {ex.Message}");
    Console.Error.WriteLine();
    Console.Error.WriteLine(CommandLineOptions.HelpText);
    return 2;
}

if (options.ShowHelp)
{
    Console.WriteLine(CommandLineOptions.HelpText);
    return 0;
}

try
{
    using var client = new FoundryWorkflowClient(options.ProjectEndpoint, options.ApiVersion);

    Console.WriteLine($"Proyecto: {options.ProjectEndpoint}");
    Console.WriteLine("Consultando agentes…");

    var project = await client.GetProjectAsync(cts.Token);
    var workflows = project.Workflows;

    if (options.NameFilters.Count > 0)
    {
        workflows = workflows
            .Where(w => options.NameFilters.Any(f => w.Name.Contains(f, StringComparison.OrdinalIgnoreCase)))
            .ToList();
    }

    if (workflows.Count == 0)
    {
        Console.WriteLine(options.NameFilters.Count > 0
            ? "No hay workflows que coincidan con el filtro."
            : "No se ha encontrado ningún workflow en el proyecto.");
        return 0;
    }

    var writeLocal = !options.NoLocal && !options.DryRun;

    WorkflowFileWriter? writer = null;
    if (writeLocal)
    {
        writer = new WorkflowFileWriter(options.OutputDirectory, options.SkipExisting);
        writer.EnsureDirectory();
        Console.WriteLine($"Carpeta local: {writer.Directory}");
    }

    WorkflowBlobUploader? uploader = null;
    if (options.Upload)
    {
        uploader = new WorkflowBlobUploader(
            options.StorageAccount,
            options.ContainerName,
            options.PathMap,
            options.StorageConnectionString);

        var auth = uploader.UsedConnectionString ? "connection string" : "DefaultAzureCredential";
        Console.WriteLine($"Contenedor: {uploader.ContainerUri} ({auth})");
    }

    if (options.DryRun)
        Console.WriteLine("Modo dry-run: no se escribe nada.");

    Console.WriteLine();

    var namer = new WorkflowNaming();
    var unmapped = new List<string>();
    var unresolvedAgents = new List<string>();
    var partialWorkflows = new List<string>();
    var written = 0;
    var uploaded = 0;
    var skipped = 0;
    var agentFilesTotal = 0;
    var agentFilesWritten = 0;
    var agentFilesUploaded = 0;
    var agentFilesSkipped = 0;

    foreach (var workflow in workflows.OrderBy(w => w.Name, StringComparer.OrdinalIgnoreCase))
    {
        var fileName = namer.GetFileName(workflow);

        // The agents this workflow invokes travel with it, so the folder is a self-contained
        // snapshot of the workflow version.
        var agents = WorkflowAgentResolver.Resolve(workflow, project.PromptAgents);
        unresolvedAgents.AddRange(agents.Unresolved);
        if (!agents.IsComplete)
            partialWorkflows.Add(workflow.Name);

        var agentFiles = agents.Agents.SelectMany(AgentFileFactory.Build).ToList();
        agentFilesTotal += agentFiles.Count;

        var localAgentFolder = Path.Combine("agents", Path.GetFileNameWithoutExtension(fileName));

        if (writer is not null)
        {
            if (await writer.WriteAsync(fileName, workflow.Yaml, cts.Token))
                written++;
            else
                skipped++;

            foreach (var file in agentFiles)
            {
                if (await writer.WriteAsync(Path.Combine(localAgentFolder, file.FileName), file.Content, cts.Token))
                    agentFilesWritten++;
                else
                    agentFilesSkipped++;
            }
        }

        if (uploader is null)
        {
            // "→" in dry-run: the file was not written.
            Console.WriteLine($"  {(options.DryRun ? "→" : "✓")} {fileName}");
            if (agentFiles.Count > 0)
                Console.WriteLine($"  {(options.DryRun ? "→" : "✓")} {localAgentFolder}{Path.DirectorySeparatorChar}"
                                  + $"  ({agents.Agents.Count} agentes · {agentFiles.Count} ficheros)");
            continue;
        }

        var prefix = uploader.ResolvePrefix(workflow, out var mapped);
        if (!mapped)
            unmapped.Add(workflow.Name);

        var blobName = uploader.BuildBlobName(workflow, fileName);
        var blobUri = uploader.BlobUri(blobName);
        var agentFolderUri = uploader.AgentFolderUri(workflow);

        if (options.DryRun)
        {
            Console.WriteLine($"  → {blobUri}{(mapped ? "" : $"  (ruta '{prefix}' sin mapear)")}");
            if (agentFiles.Count > 0)
                Console.WriteLine($"  → {agentFolderUri}  ({agents.Agents.Count} agentes · {agentFiles.Count} ficheros)");
            continue;
        }

        if (await uploader.UploadAsync(blobName, workflow.Yaml, options.SkipExisting, cts.Token))
        {
            uploaded++;
            Console.WriteLine($"  ✓ {blobUri}");
        }
        else
        {
            skipped++;
            Console.WriteLine($"  = {blobUri} (ya existe)");
        }

        if (agentFiles.Count == 0)
            continue;

        // One line per agent folder instead of one per file: a full sync is ~90 agent blobs.
        var agentsUp = 0;
        var agentsSkipped = 0;
        foreach (var file in agentFiles)
        {
            var agentBlobName = uploader.BuildAgentBlobName(workflow, file.FileName);
            if (await uploader.UploadAsync(agentBlobName, file.Content, options.SkipExisting, cts.Token))
                agentsUp++;
            else
                agentsSkipped++;
        }

        agentFilesUploaded += agentsUp;
        agentFilesSkipped += agentsSkipped;

        Console.WriteLine($"  {(agentsUp > 0 ? "✓" : "=")} {agentFolderUri}"
                          + $"  ({agents.Agents.Count} agentes · {agentsUp} subido(s)"
                          + (agentsSkipped > 0 ? $" · {agentsSkipped} ya existían" : "")
                          + ")");
    }

    Console.WriteLine();

    var totalSkipped = skipped + agentFilesSkipped;

    if (options.DryRun)
        Console.WriteLine($"{workflows.Count} workflow(s) y {agentFilesTotal} fichero(s) de agente encontrado(s). "
                          + "Dry-run: no se ha escrito nada.");
    else if (uploader is not null)
        Console.WriteLine($"{uploaded} workflow(s) y {agentFilesUploaded} fichero(s) de agente subido(s) a {uploader.ContainerUri}"
                          + (writer is not null ? $" · {written} escrito(s) en {writer.Directory}" : "")
                          + (totalSkipped > 0 ? $" · {totalSkipped} omitido(s)" : ""));
    else
        Console.WriteLine($"{written} workflow(s) y {agentFilesWritten} fichero(s) de agente descargado(s) en {writer!.Directory}"
                          + (totalSkipped > 0 ? $" · {totalSkipped} omitido(s)" : ""));

    if (unmapped.Count > 0)
    {
        Console.WriteLine();
        Console.WriteLine("Sin mapeo en Storage:Paths (se ha usado un slug del nombre): "
                          + string.Join(", ", unmapped.Distinct()));
    }

    if (unresolvedAgents.Count > 0)
    {
        Console.WriteLine();
        Console.WriteLine("Agentes referenciados que no existen en el proyecto (no se han descargado): "
                          + string.Join(", ", unresolvedAgents.Distinct(StringComparer.OrdinalIgnoreCase)));
    }

    if (partialWorkflows.Count > 0)
    {
        Console.WriteLine();
        Console.WriteLine("Aviso: hay acciones InvokeAzureAgent que no se han sabido leer en "
                          + string.Join(", ", partialWorkflows.Distinct())
                          + ". Puede faltar algún agente; revisa el formato del YAML.");
    }

    return 0;
}
catch (OperationCanceledException)
{
    Console.Error.WriteLine("Cancelado.");
    return 130;
}
catch (Azure.Identity.AuthenticationFailedException ex)
{
    Console.Error.WriteLine($"Error de autenticación: {ex.Message}");
    Console.Error.WriteLine("Ejecuta `az login` con una cuenta que tenga acceso al proyecto de Foundry.");
    return 1;
}
catch (RequestFailedException ex)
{
    Console.Error.WriteLine($"Error de Storage ({ex.Status}): {ex.Message}");
    Console.Error.WriteLine(ex.Status switch
    {
        403 => "La identidad no tiene permisos de escritura. Necesita el rol 'Storage Blob Data Contributor' sobre la cuenta o el contenedor.",
        404 => "La cuenta o el contenedor no existen. Comprueba --account y --container.",
        _ => "Comprueba la cuenta, el contenedor y los permisos."
    });
    return 1;
}
catch (Exception ex)
{
    Console.Error.WriteLine($"Error: {ex.Message}");
    return 1;
}
