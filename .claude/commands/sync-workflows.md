---
description: Sincroniza los workflows de Foundry a Blob Storage (plan en dry-run, confirmación, subida)
argument-hint: [-n <filtro>] [--overwrite] [--keep-local] [--yes] [otros flags de la CLI]
allowed-tools: Bash(dotnet run --project backend/src/Foundry.Up.WorkflowDownloader:*), Bash(az account show:*), AskUserQuestion
---

Sincroniza los workflows del proyecto de Foundry al contenedor de Blob Storage usando la
CLI [foundry-workflows](../../backend/src/Foundry.Up.WorkflowDownloader). Argumentos
recibidos: `$ARGUMENTS`

Subir escribe en un entorno compartido, así que el flujo es **plan → confirmar → subir**.

## 1. Plan

Pasa a la CLI los flags recibidos que sean suyos (`-n`, `--account`, `--container`, `-p`,
`--endpoint`…), ignorando los que son de este comando (`--overwrite`, `--keep-local`,
`--yes`):

```bash
dotnet run --project backend/src/Foundry.Up.WorkflowDownloader -- --upload --dry-run <flags>
```

Muestra la lista de URLs destino. Fíjate en dos cosas y dilas si aparecen:

- **Rutas sin mapear**: la CLI avisa al final. Significa que ese workflow no está en
  `Storage:Paths` y va a una carpeta derivada de su nombre, que casi nunca es la que se
  quiere (`MinorTravelPermit` → `minortravelpermit`, no `minors-travel`). Antes de subir,
  propón añadirlo a `appsettings.json` o pasar `-p Nombre=carpeta`.
- **Contenedor y cuenta** que salen en la cabecera: confirma que son los esperados y no
  otro entorno.

Si el plan sale vacío o falla la autenticación, para aquí: con `az login` pendiente no
tiene sentido seguir.

## 2. Confirmar

Con AskUserQuestion, pide confirmación mostrando cuántos workflows se subirían y a qué
contenedor. Sáltate este paso solo si los argumentos incluyen `--yes`.

## 3. Subir

Por defecto **no sobrescribe** y **no deja copia local** (es una sincronización a Storage,
no una descarga):

```bash
dotnet run --project backend/src/Foundry.Up.WorkflowDownloader -- --upload --no-local --skip-existing <flags>
```

- Con `--overwrite` en los argumentos: quita `--skip-existing` (reemplaza los blobs que ya
  existan). Avísalo explícitamente antes, en el paso 2.
- Con `--keep-local` en los argumentos: quita `--no-local` para que además escriba en
  `./workflows`.

## 4. Informar

Di qué se subió, qué se omitió por existir ya, y las URLs finales.

Un detalle que confunde: los nombres de fichero llevan la versión de `versions.latest` en
el instante de cada llamada. Si entre el plan y la subida alguien publica en Foundry, la
subida usará **otra versión** que la que salió en el plan. Si los números no coinciden, no
es un fallo: dilo y muestra los definitivos.
