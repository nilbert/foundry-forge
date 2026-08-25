# foundry-workflows

Consola que descarga los YAML de los workflows de Azure AI Foundry como
`<Nombre>_<version>.yml` (ej. `Reports_164.yml`) **junto con los agentes que invoca cada
uno**, y opcionalmente lo sube todo a un contenedor de Blob Storage.

```
https://stcvmprocessordev.blob.core.windows.net/workflows/minors-travel/MinorTravelPermit_117.yml
                                                └ contenedor ┘└ carpeta ┘└──── fichero ─────┘
```

Cada carpeta queda como una **foto completa de esa versión del workflow**: el YAML más los
agentes tal como estaban al publicarlo.

```
workflows/minors-travel/
  MinorTravelPermit_132.yml
  agents/132/                        ← 132 es la versión del workflow
    MinorOpenAgent_68.md             ← el prompt, legible
    MinorOpenAgent_68.json           ← la definición completa: model, reasoning, tools
    SharedPreviewConfirmationAgent_7.md
    SharedPreviewConfirmationAgent_7.json
    …
```

Habla directamente con el REST de Foundry: **no necesita que `FoundryAgentsApi` esté
levantada**.

## Requisitos

- .NET SDK 10
- `az login` con una cuenta con acceso al proyecto de Foundry
- Para subir: rol **Storage Blob Data Contributor** sobre la cuenta o el contenedor

## Uso rápido

```bash
# Ver todos los flags (referencia viva, siempre al día)
dotnet run --project backend/src/Foundry.Up.WorkflowDownloader -- --help

# Descargar todos los workflows (y sus agentes) a ./workflows
dotnet run --project backend/src/Foundry.Up.WorkflowDownloader -- -o ./workflows

# Ver a qué URLs iría cada fichero, sin escribir nada
dotnet run --project backend/src/Foundry.Up.WorkflowDownloader -- --upload --dry-run

# Subir a Storage sin dejar copia local y sin sobrescribir lo que ya exista
dotnet run --project backend/src/Foundry.Up.WorkflowDownloader -- --upload --no-local --skip-existing

# Solo un workflow, a una carpeta concreta del contenedor
dotnet run --project backend/src/Foundry.Up.WorkflowDownloader -- \
  --upload -n MinorTravel -p MinorTravelPermit=minors-travel
```

Desde Claude Code hay dos comandos que envuelven esto: **`/sync-workflows`** (plan en
dry-run → confirmación → subida) y **`/package-cli`** (empaquetar para distribuir).

Compilado una vez, se puede lanzar sin `dotnet run`:

```bash
dotnet publish backend/src/Foundry.Up.WorkflowDownloader -c Release -o ./dist-workflows
./dist-workflows/foundry-workflows --upload --dry-run
```

## Distribución a compañeros (Windows)

Se cross-compila desde macOS o Linux sin necesidad de una máquina Windows. Dos opciones:

```bash
# A) Necesita el runtime de .NET 10 instalado en el equipo destino (~4,6 MB)
dotnet publish backend/src/Foundry.Up.WorkflowDownloader \
  -c Release -r win-x64 --self-contained false -o ./dist-win

# B) No necesita nada instalado: un único .exe (~78 MB)
dotnet publish backend/src/Foundry.Up.WorkflowDownloader \
  -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true -o ./dist-win
```

En ambos casos hay que **repartir `appsettings.json` junto al `.exe`**: tampoco en la
opción B va embutido en el ejecutable. Para portátiles ARM (Surface), usa `-r win-arm64`.

### Empaquetar para enviar

Hay un script que hace el proceso completo — publish, borrar símbolos y comprimir:

```bash
deployment/scripts/package-workflow-cli.sh                  # win-x64 autocontenido → ~/Downloads
deployment/scripts/package-workflow-cli.sh --fdd            # paquete pequeño (requiere runtime)
deployment/scripts/package-workflow-cli.sh --rid win-arm64
deployment/scripts/package-workflow-cli.sh --out /ruta/mi-paquete.zip --force
```

Se niega a sobrescribir un zip existente salvo con `--force`. Desde Claude Code, el mismo
proceso está en el comando `/package-cli`.

A mano son cuatro pasos: publicar en una carpeta cuyo nombre sea lo que verá quien
descomprima, quitar los símbolos y comprimir esa carpeta.

```bash
STAGE=/tmp/foundry-workflows
rm -rf "$STAGE" && mkdir -p "$STAGE"

dotnet publish backend/src/Foundry.Up.WorkflowDownloader \
  -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true -o "$STAGE"

rm -f "$STAGE"/*.pdb   # los símbolos no se distribuyen

cd "$(dirname "$STAGE")" && zip -qr ~/Downloads/foundry-workflows-win-x64.zip foundry-workflows
```

Salen ~32 MB comprimidos con dos ficheros dentro de una carpeta `foundry-workflows/`:

```
foundry-workflows/
  foundry-workflows.exe    78 MB
  appsettings.json
```

Si el destino no es el entorno de dev, edita `appsettings.json` en `$STAGE` **antes** de
comprimir, o dile a quien lo reciba que use variables de entorno.

Publicando desde Windows, el último paso en PowerShell es:

```powershell
Compress-Archive -Path .\dist-win\* -DestinationPath .\foundry-workflows-win-x64.zip
```

Lo que necesita quien lo ejecuta:

- **Azure CLI** con `az login` hecho. `DefaultAzureCredential` acepta también Azure
  PowerShell o Visual Studio, pero **no** abre navegador por su cuenta: sin ninguna de
  esas sesiones iniciadas, falla la autenticación.
- Acceso al proyecto de Foundry para descargar, y el rol *Storage Blob Data Contributor*
  si además va a subir.
- Si el zip se comparte por descarga, Windows marca el `.exe` como bloqueado y SmartScreen
  avisa (no está firmado): *Más información → Ejecutar de todas formas*, o
  `Unblock-File .\foundry-workflows.exe` en PowerShell.

No uses `PublishTrimmed`: los SDK de Azure resuelven tipos por reflexión y el recorte
puede romperlos en tiempo de ejecución. NativeAOT tampoco es opción cruzada — requiere
compilar en Windows.

## Opciones

`--help` es la lista canónica. Resumen:

| Opción | Qué hace |
| --- | --- |
| `-e, --endpoint <url>` | Project endpoint de Foundry |
| `-a, --api-version <ver>` | Versión del API (por defecto `v1`) |
| `-n, --name <texto>` | Solo workflows cuyo nombre contenga `<texto>`. Repetible |
| `-o, --output <dir>` | Carpeta local de salida (por defecto `./workflows`) |
| `--no-local` | No escribe copia local. Requiere `--upload` |
| `-u, --upload` | Sube los YAML y sus agentes al contenedor |
| `--account <cuenta>` | Nombre (`stcvmprocessordev`) o URL completa de la cuenta |
| `-c, --container <nombre>` | Contenedor (por defecto `workflows`) |
| `-p, --path <Nom>=<ruta>` | Carpeta destino de un workflow. Repetible |
| `--dry-run` | Muestra el plan y **no escribe nada**, ni local ni en Storage |
| `--skip-existing` | No sobrescribe ficheros ni blobs existentes |

## Configuración

Precedencia: **argumentos > variables de entorno > `appsettings.json`**.

```json
{
  "AzureFoundry": {
    "ProjectEndpoint": "https://…/api/projects/germanyproject",
    "ApiVersion": "v1"
  },
  "Output": { "Directory": "workflows" },
  "Storage": {
    "Account": "https://stcvmprocessordev.blob.core.windows.net",
    "Container": "workflows",
    "Paths": {
      "Reports": "reports",
      "MinorTravelPermit": "minors-travel"
    }
  }
}
```

| Variable de entorno | Equivale a |
| --- | --- |
| `FOUNDRY_PROJECT_ENDPOINT` | `AzureFoundry:ProjectEndpoint` |
| `FOUNDRY_API_VERSION` | `AzureFoundry:ApiVersion` |
| `FOUNDRY_STORAGE_ACCOUNT` | `Storage:Account` |
| `FOUNDRY_STORAGE_CONTAINER` | `Storage:Container` |
| `AZURE_STORAGE_CONNECTION_STRING` | Usa connection string en lugar de `DefaultAzureCredential` |

`appsettings.json` se lee **junto al ejecutable** (`AppContext.BaseDirectory`), no desde la
carpeta del proyecto:

- `dotnet run` → `bin/Debug/net10.0/appsettings.json`
- `dotnet publish -o ./dist` → `./dist/appsettings.json`, en la raíz del publish, al lado
  del binario. Con `PublishSingleFile` también queda como fichero suelto: no se embute en
  el ejecutable.

Así que para cambiar la configuración de un binario ya publicado, edita el
`appsettings.json` que tiene al lado (o pasa los valores por argumentos / variables de
entorno). Ojo: el item es `CopyToOutputDirectory="PreserveNewest"`, así que un
`appsettings.json` editado en la carpeta de publish **sobrevive** a un `dotnet publish`
posterior si es más nuevo que el del proyecto.

Corolario: el endpoint de Foundry y la cuenta de storage de **dev** viajan dentro del
artefacto publicado. En otros entornos, sobreescríbelos por variables de entorno.

La cuenta que trae por defecto es la de **dev**. Para otros entornos, override con
`--account` o `FOUNDRY_STORAGE_ACCOUNT`.

## Qué agentes se descargan

Los que el workflow **invoca de verdad**, no todos los del proyecto. Se descubren leyendo
las acciones `InvokeAzureAgent` del propio YAML:

```yaml
- kind: InvokeAzureAgent
  id: Agent_MinorSetRestrictionsAgent
  agent:
    name: MinorSetRestrictionsAgent
```

Consecuencias prácticas:

- Un agente compartido por varios workflows (los `Shared*Agent`) se **copia en la carpeta de
  cada uno**. Es a propósito: cada carpeta tiene que sostenerse sola.
- Los agentes que no referencia ningún workflow (pruebas, borradores) **no se descargan**.
  Para esos está el endpoint `/api/agents/download-prompts` de la API.
- Si una referencia apunta a un agente que ya no existe, la ejecución lo avisa al terminar
  en vez de fallar.
- Si el número de referencias leídas no cuadra con el de acciones `InvokeAzureAgent`, avisa
  también: es la señal de que Foundry ha cambiado el formato del YAML y el extractor se ha
  quedado corto.

## Nombres de fichero y carpetas

- **Fichero**: `<Nombre>_<version>.yml`. Si el agente no tiene versión, `<Nombre>.yml`.
  Los caracteres inválidos y los espacios pasan a `_`. Se escribe en UTF-8 sin BOM.
- **Carpeta en el contenedor**: se busca el nombre del workflow (o su id) en
  `Storage:Paths`; si no hay mapeo se usa un *slug* del nombre (`Reports` → `reports`,
  `My Workflow` → `my-workflow`) y la ejecución lo avisa al terminar. `MinorTravelPermit`
  → `minors-travel` **no** es derivable, así que casos así necesitan mapeo explícito.
- Si dos workflows generasen el mismo fichero, al segundo se le añade el id del agente en
  vez de sobrescribirlo en silencio.
- **Agentes**: `<carpeta del workflow>/agents/<version del workflow>/<Agente>_<version>.md`
  y `.json`. Ojo con las dos versiones: la de la carpeta es la del **workflow**, la del
  fichero es la del **agente**. Un workflow sin versión usa `agents/latest/`.
- En local el YAML sigue en la raíz de `-o` y los agentes van a
  `agents/<Workflow>_<version>/`: la carpeta del contenedor sale de `Storage:Paths`, que es
  un concepto solo de Storage.
- Los blobs se suben con el `Content-Type` que toca: `application/yaml`, `text/markdown` o
  `application/json`.

## Códigos de salida

| Código | Significado |
| --- | --- |
| `0` | OK |
| `1` | Error de ejecución (auth, red, Storage) |
| `2` | Argumentos inválidos (imprime la ayuda) |
| `130` | Cancelado con Ctrl+C |

## Problemas frecuentes

- **`Error de autenticación`** → `az login`, y comprueba que la suscripción activa da
  acceso al proyecto de Foundry.
- **`Error de Storage (403)`** → falta el rol *Storage Blob Data Contributor*. Ojo: los
  roles de plano de control (Owner, Contributor) **no** dan acceso a datos de blob.
- **`Error de Storage (404)`** → la cuenta o el contenedor no existen. La consola no crea
  el contenedor; revisa `--account` y `--container`.
- **Los números de versión cambian entre ejecuciones** → es lo esperado: se descarga
  siempre `versions.latest` en el instante de la llamada. Si alguien publica una versión
  nueva en Foundry, la siguiente ejecución genera otro nombre de fichero.

## Límites conocidos

- Solo baja la **última versión publicada** de cada workflow. El histórico
  (`Reports_163`, `162`…) requeriría llamar al endpoint de versiones por agente.
- De los agentes también baja solo su **última versión publicada**, aunque el workflow
  fuese publicado contra una anterior. La carpeta `agents/<version>` fija la versión del
  workflow, no congela el histórico de cada agente.
- Los agentes que ningún workflow invoca no se descargan; para esos está
  `/api/agents/download-prompts` en la API.
- Los modelos del API de Foundry están duplicados respecto a
  `FoundryAgentsApi/Infrastructure/FoundryAgentService.cs`; si cambia el contrato, hay que
  tocar los dos sitios.
