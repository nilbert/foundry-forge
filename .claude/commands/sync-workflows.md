---
description: Sincroniza los workflows de Foundry y sus agentes a Blob Storage (plan en dry-run, confirmación, subida)
argument-hint: [-n <filtro>] [--overwrite] [--keep-local] [--yes] [otros flags de la CLI]
allowed-tools: Bash(dotnet run --project backend/src/Foundry.Up.WorkflowDownloader:*), Bash(az account show:*), AskUserQuestion
---

Sincroniza los workflows del proyecto de Foundry —y los agentes que invoca cada uno— al
contenedor de Blob Storage usando la CLI
[foundry-workflows](../../backend/src/Foundry.Up.WorkflowDownloader). Argumentos
recibidos: `$ARGUMENTS`

Cada workflow sube su YAML más una carpeta `agents/<version del workflow>/` con dos
ficheros por agente (`.md` con el prompt, `.json` con la definición completa). La CLI lo
hace siempre: no hay flag que activarlo.

Subir escribe en un entorno compartido, así que el flujo es **plan → confirmar → subir**.

## 1. Plan

Pasa a la CLI los flags recibidos que sean suyos (`-n`, `--account`, `--container`, `-p`,
`--endpoint`…), ignorando los que son de este comando (`--overwrite`, `--keep-local`,
`--yes`):

```bash
dotnet run --project backend/src/Foundry.Up.WorkflowDownloader -- --upload --dry-run <flags>
```

Muestra la lista de URLs destino: una línea por workflow y otra por su carpeta de agentes,
con cuántos agentes y ficheros lleva. Fíjate en cuatro cosas y dilas si aparecen:

- **Rutas sin mapear**: la CLI avisa al final. Significa que ese workflow no está en
  `Storage:Paths` y va a una carpeta derivada de su nombre, que casi nunca es la que se
  quiere (`MinorTravelPermit` → `minortravelpermit`, no `minors-travel`). Antes de subir,
  propón añadirlo a `appsettings.json` o pasar `-p Nombre=carpeta`.
- **Contenedor y cuenta** que salen en la cabecera: confirma que son los esperados y no
  otro entorno.
- **Agentes referenciados que no existen**: la CLI los lista al final. Suele significar que
  alguien borró o renombró un agente que el workflow sigue invocando — el workflow subirá
  incompleto, así que dilo antes de confirmar.
- **Aviso de `InvokeAzureAgent` no leídas**: el extractor se ha quedado corto porque cambió
  el formato del YAML en Foundry. Para y avisa: faltarían agentes en silencio.

Si el plan sale vacío o falla la autenticación, para aquí: con `az login` pendiente no
tiene sentido seguir.

## 2. Confirmar

Con AskUserQuestion, pide confirmación mostrando cuántos workflows **y cuántos ficheros de
agente** se subirían, y a qué contenedor. Sáltate este paso solo si los argumentos incluyen
`--yes`.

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

Di qué se subió (workflows y agentes por separado), qué se omitió por existir ya, y las
URLs finales.

Dos detalles que confunden:

- Los nombres de fichero llevan la versión de `versions.latest` en el instante de cada
  llamada. Si entre el plan y la subida alguien publica en Foundry, la subida usará **otra
  versión** que la que salió en el plan. Si los números no coinciden, no es un fallo: dilo
  y muestra los definitivos.
- Al publicarse una versión nueva de un workflow, su carpeta `agents/<version>` es nueva
  entera, así que `--skip-existing` no omite nada aunque los agentes no hayan cambiado. Es
  lo esperado: cada versión guarda su propia foto.
