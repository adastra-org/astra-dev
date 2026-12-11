---
title: astra-vehicles-install, instalador de autos descargados
summary: Normaliza una descarga de vehículo (carpeta o .zip, con wrapper o plana, con su propio fxmanifest) hacia data/<modelo>/ y stream/<modelo>/ de un pack activo. Dry-run por defecto, rehúsa colisiones de modelo, handling, txd y assets salvo --force, y descarta basura y layouts ya compartidos.
tags: [herramientas, vehiculos]
related: [astra-vehicles, vehiculos-duplicados]
since: 0.23.0
---

Instalar un auto descargado a mano mezcla tres problemas: la carpeta trae su propio `fxmanifest.lua` que nadie debería activar, a veces trae una carpeta wrapper de más, y casi siempre trae basura (plantillas `.psd`/`.png`, `.txt`, `.bak`) y `*vehiclelayouts*.meta` que ya existen compartidos en el pack. `astra-vehicles-install` normaliza todo eso contra el índice de packs activos y deja el auto en el lugar correcto sin reintroducir duplicados. El contexto de por qué importa está en [Vehículos duplicados](/docs/vehiculos-duplicados).

## Ejemplo mínimo

```bash
cd tools/astra-lint
bun src/vehicles-install-cli.ts ~/Downloads/aaq4.zip --pack Nuevos          # dry-run: solo reporta
bun src/vehicles-install-cli.ts ~/Downloads/aaq4.zip --pack Nuevos --apply  # instala, con journal
```

El destino es siempre `<pack>/data/<modelo>/` para los archivos de datos y `<pack>/stream/<modelo>/` para los de stream. La fuente puede ser una carpeta o un `.zip` (método stored o deflate, sin zip64), plana o con una carpeta wrapper encima: el instalador busca las carpetas `data/` y `stream/` adentro, así que no importa cómo venga envuelta.

## Qué descarta y qué avisa

De la descarga nunca se copia:

- El `fxmanifest.lua` propio (a cualquier profundidad): un manifiesto suelto dentro de un pack no se activa, y si algún día carga, duplica el auto entero.
- La basura: extensiones que el juego no carga en runtime (`.png`, `.psd`, `.bak`, `.txt`, `.zip`, `.blend`, etc.) y cualquier archivo que no sea de datos ni de stream.
- Los `*vehiclelayouts*.meta` byte-idénticos a los que ya viven en `data/_shared/` del pack destino, y los layouts repetidos dentro de la propia descarga.

El reporte avisa, sin bloquear:

- Si falta `<modelo>.yft` o el `<txdName>.ytd` de alguna textura declarada en los metas.
- Si el stream de la descarga supera los umbrales `vehicles` de `astra-lint.config.json` (`packWarnMB`/`packErrorMB`, hoy 75/150 MB), o si el pack destino quedaría por encima del umbral de aviso sumando la descarga.

El modelo sale del `<modelName>` de los metas de la descarga. Si una descarga trae más de un modelo distinto, el plan se bloquea: se instala un auto por vez.

## Colisiones: el namespace es global

Antes de copiar, el instalador cruza el modelo, los `handlingName`, los `txdName` y cada nombre de asset de stream contra todos los packs activos. Cualquier choque se lista como colisión (tipo, nombre y pack donde ya existe) y bloquea la instalación. Esto cubre el error típico de bajar un auto que ya está en otro pack con otra variante del mismo `.yft`: sin el chequeo, el server cargaría una de las dos copias según el orden de los resources.

Con `--force` la instalación procede igual y pisa los archivos del destino cuando hace falta; el archivo pisado se respalda como `<archivo>.pre-install.bak` y queda registrado en el journal, así que el undo lo restaura. Si un archivo destino ya es byte-idéntico al que viene, se saltea sin copiar.

## Aplicar y revertir

```bash
bun src/vehicles-install-cli.ts ~/Downloads/aaq4.zip --pack Nuevos --apply
bun src/vehicles-install-cli.ts --undo vehicles-install-journal.json
bun src/vehicles-install-cli.ts --undo vehicles-install-journal.json --apply
```

Por defecto el dry-run no escribe nada y sale con código 2 si el plan está bloqueado. Con `--apply` escribe un journal (por defecto `vehicles-install-journal.json`, o el que pases con `--journal`): cada archivo creado y cada respaldo quedan verificados por sha256. El undo sin `--apply` solo valida y cuenta; con `--apply` borra lo creado y restaura los respaldos. La fuente (carpeta o zip) nunca se modifica.

## Dónde vive cada parte

Corre desde `tools/astra-lint` en el repo del servidor: la lógica en `src/vehicles-install.ts` (incluye un lector de zip mínimo sin dependencias), la CLI en `src/vehicles-install-cli.ts`, y el journal compartido con el optimizer en `src/vehicles-journal.ts`. El índice de packs activos y el parseo de metas se reutilizan de [astra-vehicles](/docs/astra-vehicles) vía `src/vehicles-fs.ts`. Los tests usan fixtures sintéticos mínimos (una carpeta wrapper, un zip stored armado en el test y un pack con un `_shared` previo), nunca archivos reales de los packs.
