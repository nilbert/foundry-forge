using System.Text.Json;

namespace Foundry.Up.WorkflowDownloader;

internal sealed class CommandLineOptions
{
    public string ProjectEndpoint { get; private init; } = string.Empty;
    public string ApiVersion { get; private init; } = "v1";
    public string OutputDirectory { get; private init; } = "workflows";
    public IReadOnlyList<string> NameFilters { get; private init; } = [];
    public bool SkipExisting { get; private init; }
    public bool ShowHelp { get; private init; }

    // Blob storage
    public bool Upload { get; private init; }
    public bool NoLocal { get; private init; }
    public bool DryRun { get; private init; }
    public string StorageAccount { get; private init; } = string.Empty;
    public string ContainerName { get; private init; } = "workflows";
    public string? StorageConnectionString { get; private init; }
    public IReadOnlyDictionary<string, string> PathMap { get; private init; } =
        new Dictionary<string, string>();

    public const string HelpText = """
        foundry-workflows — descarga los YAML de los workflows de Azure AI Foundry
        como <Nombre>_<version>.yml (por ejemplo Reports_164.yml) junto con los
        agentes que invoca cada uno, y opcionalmente lo sube todo a un contenedor
        de Blob Storage.

        De cada agente referenciado se escriben dos ficheros: <Nombre>_<version>.md
        con el prompt y <Nombre>_<version>.json con la definición completa (modelo,
        reasoning, tools). Van a <carpeta>/agents/<version del workflow>/, así que
        cada carpeta queda como una foto completa de esa versión del workflow.

        Uso:
          dotnet run --project backend/src/Foundry.Up.WorkflowDownloader -- [opciones]

        Origen (Foundry):
          -e, --endpoint <url>      Project endpoint de Foundry
                                    (por defecto: FOUNDRY_PROJECT_ENDPOINT o appsettings.json)
          -a, --api-version <ver>   Versión del API (por defecto: v1)
          -n, --name <texto>        Solo workflows cuyo nombre contenga <texto>.
                                    Se puede repetir para filtrar por varios nombres.

        Salida local:
          -o, --output <dir>        Carpeta de salida (por defecto: ./workflows)
                                    Los agentes van a <dir>/agents/<Workflow>_<version>/
              --no-local            No escribe la copia local (solo sube a Storage)

        Blob Storage:
          -u, --upload              Sube los YAML y sus agentes al contenedor
              --account <cuenta>    Cuenta de storage: nombre o URL completa
                                    (por defecto: FOUNDRY_STORAGE_ACCOUNT o appsettings.json)
          -c, --container <nombre>  Contenedor (por defecto: workflows)
          -p, --path <Nom>=<ruta>   Carpeta destino para un workflow. Se puede repetir.
                                    Ej: -p MinorTravelPermit=minors-travel
              --dry-run             Solo muestra qué se subiría, sin escribir nada

        Común:
              --skip-existing       No sobrescribe ficheros ni blobs que ya existan
          -h, --help                Muestra esta ayuda

        Autenticación: DefaultAzureCredential en Foundry y en Storage. En local basta
        con `az login`; la cuenta necesita el rol "Storage Blob Data Contributor" sobre
        el contenedor. Alternativamente, exporta AZURE_STORAGE_CONNECTION_STRING.

        Rutas: se resuelven con la sección Storage:Paths de appsettings.json (o con
        --path). Un workflow sin mapeo usa un slug de su nombre (Reports → reports).

        Agentes: se descubren leyendo las acciones InvokeAzureAgent del YAML, así que
        solo bajan los que el workflow usa de verdad. Un agente compartido por varios
        workflows se copia en la carpeta de cada uno.
        """;

    /// <summary>
    /// Resolves settings with precedence: command line > environment > appsettings.json.
    /// </summary>
    public static CommandLineOptions Parse(string[] args)
    {
        var file = ReadAppSettings();

        string? endpoint = null;
        string? apiVersion = null;
        string? output = null;
        string? account = null;
        string? container = null;
        var nameFilters = new List<string>();
        var pathOverrides = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        var skipExisting = false;
        var upload = false;
        var noLocal = false;
        var dryRun = false;

        for (var i = 0; i < args.Length; i++)
        {
            var arg = args[i];
            switch (arg)
            {
                case "-h" or "--help":
                    return new CommandLineOptions { ShowHelp = true };

                case "-o" or "--output":
                    output = NextValue(args, ref i, arg);
                    break;

                case "-e" or "--endpoint":
                    endpoint = NextValue(args, ref i, arg);
                    break;

                case "-a" or "--api-version":
                    apiVersion = NextValue(args, ref i, arg);
                    break;

                case "-n" or "--name":
                    nameFilters.Add(NextValue(args, ref i, arg));
                    break;

                case "-u" or "--upload":
                    upload = true;
                    break;

                case "--account":
                    account = NextValue(args, ref i, arg);
                    break;

                case "-c" or "--container":
                    container = NextValue(args, ref i, arg);
                    break;

                case "-p" or "--path":
                    AddPathOverride(pathOverrides, NextValue(args, ref i, arg));
                    break;

                case "--no-local":
                    noLocal = true;
                    break;

                case "--dry-run":
                    dryRun = true;
                    break;

                case "--skip-existing":
                    skipExisting = true;
                    break;

                default:
                    throw new ArgumentException($"Opción desconocida: {arg}");
            }
        }

        var resolvedEndpoint =
            endpoint
            ?? Environment.GetEnvironmentVariable("FOUNDRY_PROJECT_ENDPOINT")
            ?? file.ProjectEndpoint;

        if (string.IsNullOrWhiteSpace(resolvedEndpoint))
            throw new ArgumentException(
                "Falta el project endpoint. Indícalo con --endpoint, con la variable " +
                "FOUNDRY_PROJECT_ENDPOINT o en appsettings.json (AzureFoundry:ProjectEndpoint).");

        var connectionString = Environment.GetEnvironmentVariable("AZURE_STORAGE_CONNECTION_STRING");

        var resolvedAccount =
            account
            ?? Environment.GetEnvironmentVariable("FOUNDRY_STORAGE_ACCOUNT")
            ?? file.StorageAccount
            ?? string.Empty;

        if (noLocal && !upload)
            throw new ArgumentException("--no-local solo tiene sentido junto con --upload.");

        if (upload
            && string.IsNullOrWhiteSpace(resolvedAccount)
            && string.IsNullOrWhiteSpace(connectionString))
        {
            throw new ArgumentException(
                "Falta la cuenta de storage. Indícala con --account, con la variable " +
                "FOUNDRY_STORAGE_ACCOUNT, en appsettings.json (Storage:Account) o exporta " +
                "AZURE_STORAGE_CONNECTION_STRING.");
        }

        // Command-line --path entries win over appsettings.json.
        var pathMap = new Dictionary<string, string>(file.Paths, StringComparer.OrdinalIgnoreCase);
        foreach (var (key, value) in pathOverrides)
            pathMap[key] = value;

        return new CommandLineOptions
        {
            ProjectEndpoint = resolvedEndpoint,
            ApiVersion = apiVersion
                ?? Environment.GetEnvironmentVariable("FOUNDRY_API_VERSION")
                ?? file.ApiVersion
                ?? "v1",
            OutputDirectory = output ?? file.OutputDirectory ?? "workflows",
            NameFilters = nameFilters,
            SkipExisting = skipExisting,
            Upload = upload,
            NoLocal = noLocal,
            DryRun = dryRun,
            StorageAccount = resolvedAccount,
            ContainerName = container
                ?? Environment.GetEnvironmentVariable("FOUNDRY_STORAGE_CONTAINER")
                ?? file.Container
                ?? "workflows",
            StorageConnectionString = connectionString,
            PathMap = pathMap
        };
    }

    private static void AddPathOverride(Dictionary<string, string> map, string value)
    {
        var separator = value.IndexOf('=');
        if (separator <= 0 || separator == value.Length - 1)
            throw new ArgumentException($"--path espera <Nombre>=<ruta>, recibido: {value}");

        map[value[..separator].Trim()] = value[(separator + 1)..].Trim();
    }

    private static string NextValue(string[] args, ref int i, string option)
    {
        if (i + 1 >= args.Length)
            throw new ArgumentException($"La opción {option} necesita un valor.");
        return args[++i];
    }

    private static FileSettings ReadAppSettings()
    {
        var path = Path.Combine(AppContext.BaseDirectory, "appsettings.json");
        if (!File.Exists(path))
            return new FileSettings();

        try
        {
            using var doc = JsonDocument.Parse(File.ReadAllText(path));
            var root = doc.RootElement;

            var settings = new FileSettings();

            if (root.TryGetProperty("AzureFoundry", out var foundry))
            {
                settings = settings with
                {
                    ProjectEndpoint = GetString(foundry, "ProjectEndpoint"),
                    ApiVersion = GetString(foundry, "ApiVersion")
                };
            }

            if (root.TryGetProperty("Output", out var output))
                settings = settings with { OutputDirectory = GetString(output, "Directory") };

            if (root.TryGetProperty("Storage", out var storage))
            {
                var paths = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
                if (storage.TryGetProperty("Paths", out var pathsElement)
                    && pathsElement.ValueKind == JsonValueKind.Object)
                {
                    foreach (var entry in pathsElement.EnumerateObject())
                    {
                        if (entry.Value.ValueKind == JsonValueKind.String)
                            paths[entry.Name] = entry.Value.GetString()!;
                    }
                }

                settings = settings with
                {
                    StorageAccount = GetString(storage, "Account"),
                    Container = GetString(storage, "Container"),
                    Paths = paths
                };
            }

            return settings;
        }
        catch (JsonException ex)
        {
            throw new ArgumentException($"appsettings.json no es un JSON válido: {ex.Message}");
        }
    }

    private static string? GetString(JsonElement element, string property) =>
        element.TryGetProperty(property, out var value) && value.ValueKind == JsonValueKind.String
            ? value.GetString()
            : null;

    private sealed record FileSettings
    {
        public string? ProjectEndpoint { get; init; }
        public string? ApiVersion { get; init; }
        public string? OutputDirectory { get; init; }
        public string? StorageAccount { get; init; }
        public string? Container { get; init; }
        public IReadOnlyDictionary<string, string> Paths { get; init; } =
            new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
    }
}
