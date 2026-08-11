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

    var workflows = await client.GetWorkflowsAsync(cts.Token);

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
    var written = 0;
    var uploaded = 0;
    var skipped = 0;

    foreach (var workflow in workflows.OrderBy(w => w.Name, StringComparer.OrdinalIgnoreCase))
    {
        var fileName = namer.GetFileName(workflow);

        if (writer is not null)
        {
            if (await writer.WriteAsync(fileName, workflow.Yaml, cts.Token))
                written++;
            else
                skipped++;
        }

        if (uploader is null)
        {
            // "→" in dry-run: the file was not written.
            Console.WriteLine($"  {(options.DryRun ? "→" : "✓")} {fileName}");
            continue;
        }

        var prefix = uploader.ResolvePrefix(workflow, out var mapped);
        if (!mapped)
            unmapped.Add(workflow.Name);

        var blobName = uploader.BuildBlobName(workflow, fileName);
        var blobUri = uploader.BlobUri(blobName);

        if (options.DryRun)
        {
            Console.WriteLine($"  → {blobUri}{(mapped ? "" : $"  (ruta '{prefix}' sin mapear)")}");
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
    }

    Console.WriteLine();

    if (options.DryRun)
        Console.WriteLine($"{workflows.Count} workflow(s) encontrado(s). Dry-run: no se ha escrito nada.");
    else if (uploader is not null)
        Console.WriteLine($"{uploaded} workflow(s) subido(s) a {uploader.ContainerUri}"
                          + (writer is not null ? $" · {written} escrito(s) en {writer.Directory}" : "")
                          + (skipped > 0 ? $" · {skipped} omitido(s)" : ""));
    else
        Console.WriteLine($"{written} workflow(s) descargado(s) en {writer!.Directory}"
                          + (skipped > 0 ? $" · {skipped} omitido(s)" : ""));

    if (unmapped.Count > 0)
    {
        Console.WriteLine();
        Console.WriteLine("Sin mapeo en Storage:Paths (se ha usado un slug del nombre): "
                          + string.Join(", ", unmapped.Distinct()));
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
