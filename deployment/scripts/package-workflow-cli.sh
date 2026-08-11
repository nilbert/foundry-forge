#!/usr/bin/env bash
# Empaqueta la CLI foundry-workflows en un zip listo para distribuir.
# Uso: deployment/scripts/package-workflow-cli.sh [--rid win-x64] [--out ruta.zip] [--fdd] [--force]
#   --fdd    paquete pequeño que requiere el runtime .NET 10 instalado en el destino
#   --force  reemplaza el zip si ya existe
set -euo pipefail

RID="win-x64"
OUT=""
SELF_CONTAINED=true
FORCE=false

while [[ $# -gt 0 ]]; do
  case "$1" in
    --rid)   RID="${2:?--rid necesita un valor}"; shift 2 ;;
    --out)   OUT="${2:?--out necesita un valor}"; shift 2 ;;
    --fdd)   SELF_CONTAINED=false; shift ;;
    --force) FORCE=true; shift ;;
    -h|--help) sed -n '2,5p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "Opción desconocida: $1" >&2; exit 2 ;;
  esac
done

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PROJECT="$REPO_ROOT/backend/src/Foundry.Up.WorkflowDownloader"
: "${OUT:=$HOME/Downloads/foundry-workflows-$RID.zip}"

command -v zip >/dev/null || { echo "Falta 'zip' en el PATH." >&2; exit 1; }

if [[ -e "$OUT" && "$FORCE" != true ]]; then
  echo "Ya existe $OUT — usa --force para reemplazarlo o pasa otro --out." >&2
  exit 1
fi

# La carpeta de staging da nombre a lo que verá quien descomprima el zip.
STAGE_ROOT="$(mktemp -d)"
trap 'rm -rf "$STAGE_ROOT"' EXIT
STAGE="$STAGE_ROOT/foundry-workflows"
mkdir -p "$STAGE"

echo "Publicando $RID (self-contained=$SELF_CONTAINED)…"
if [[ "$SELF_CONTAINED" == true ]]; then
  dotnet publish "$PROJECT" -c Release -r "$RID" \
    --self-contained true -p:PublishSingleFile=true -o "$STAGE" | tail -2
else
  dotnet publish "$PROJECT" -c Release -r "$RID" \
    --self-contained false -o "$STAGE" | tail -2
fi

# Los símbolos no se distribuyen.
rm -f "$STAGE"/*.pdb

# appsettings.json viaja siempre junto al ejecutable: sin él la CLI no arranca configurada.
[[ -f "$STAGE/appsettings.json" ]] || {
  echo "El publish no ha incluido appsettings.json." >&2
  exit 1
}

mkdir -p "$(dirname "$OUT")"
rm -f "$OUT"
( cd "$STAGE_ROOT" && zip -qr "$OUT" foundry-workflows )

echo
echo "Paquete: $OUT ($(du -h "$OUT" | cut -f1))"
unzip -l "$OUT"
echo "Quien lo ejecute necesita 'az login'; para subir a Storage, el rol Storage Blob Data Contributor."
