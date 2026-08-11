---
description: Empaqueta la CLI foundry-workflows en un zip listo para distribuir (publish + zip)
argument-hint: [--rid win-x64] [--out ruta.zip] [--fdd] [--force]
allowed-tools: Bash(deployment/scripts/package-workflow-cli.sh:*), Bash(unzip -l:*), Bash(ls:*)
---

Empaqueta la consola `foundry-workflows`
([backend/src/Foundry.Up.WorkflowDownloader](../../backend/src/Foundry.Up.WorkflowDownloader))
para repartirla a otra máquina.

Ejecuta el script del repo, que es la fuente de verdad del proceso (publish single-file
autocontenido → borrar símbolos → zip con carpeta contenedora):

```bash
deployment/scripts/package-workflow-cli.sh $ARGUMENTS
```

Cuando termine, informa de:

- ruta y tamaño del zip,
- qué contiene,
- que quien lo ejecute necesita `az login`, y el rol *Storage Blob Data Contributor* si
  además va a subir a Blob Storage,
- que la primera prueba en la máquina destino conviene hacerla con `--upload --dry-run`,
  que valida credenciales, configuración y rutas sin escribir nada.

Reglas:

- Si el script aborta porque el zip ya existe, **no** lo sobrescribas por tu cuenta:
  pregunta si quiere `--force` u otra ruta con `--out`.
- Si el destino no es el entorno de dev, avisa de que `appsettings.json` viaja dentro del
  zip con la cuenta de storage y el endpoint de dev, y que hay que editarlo antes de
  comprimir o usar variables de entorno en el destino.
- No puedes ejecutar el `.exe` desde aquí: no afirmes que el paquete funciona en Windows,
  solo que se ha generado y qué contiene.

Por defecto: `win-x64` autocontenido (~32 MB comprimidos) en
`~/Downloads/foundry-workflows-win-x64.zip`. `--fdd` genera el paquete pequeño (~4,6 MB)
que requiere el runtime .NET 10 instalado. `--rid win-arm64` para portátiles ARM.
