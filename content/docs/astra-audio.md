---
title: astra-audio
summary: Auditoría y staging del resource Sonidos. Detecta refs muertas y duplicadas del manifest, compara cada .awc contra vanilla y descarta los idénticos antes de publicar.
tags: [tools, audio]
related: [astra-vehicles]
since: 0.1.0
---

El resource Sonidos se publica entero en cada join, así que cada .awc que ya viene con GTA V o que el manifest ni siquiera referencia pesa en la descarga inicial. `astra-audio` audita el manifest, compara los wavepacks contra la instalación vanilla y deja una copia limpia en staging, sin tocar el resource original.

## Ejemplo mínimo

```bash
cd E:\FiveM\Astra\tools\astra-audio
bun run audit
bun run stage --staging E:\Proyectos\_scratch\astra-audio-staging\Sonidos --force
```

El audit lista las referencias muertas y duplicadas del `fxmanifest.lua` y los wavepacks sin referenciar. El stage copia el resource con el manifest limpio.

## Detalle

La comparación contra vanilla la hace `CodeWalker.AudioCli awc-diff`, un proyecto .NET 8 sobre CodeWalker.Core que carga los RPF de GTA V y clasifica cada `.awc` en `identical`, `modified` o `new` comparando stream por stream (hash de nombre, codec, sample rate y hash de la data). El stage de Bun descarta solo los `identical` y los wavepacks que queden vacíos, y consume ese resultado con `--diff`.

```bash
set ASTRA_AUDIO_CLI=E:\Proyectos\Astra\CodeWalkerAstra\CodeWalker.AudioCli\bin\Release\net8.0\CodeWalker.AudioCli.exe
bun src/cli.ts stage --staging E:\Proyectos\_scratch\astra-audio-staging\Sonidos --gta "E:\SteamLibrary\steamapps\common\Grand Theft Auto V" --force
```

## Qué no hace

No borra wavepacks sin referenciar: se listan para revisión, porque pueden estar sonando por otro camino. Un `.rpf` parcialmente idéntico se conserva entero. La recompresión PCM a ADPCM existe como comando experimental (`awc-compress`) pero al 2026-12-11 la verificación rechaza su salida, así que copia los originales.

## Requisitos

Bun para la herramienta principal. Para el diff contra vanilla hace falta el .NET 8 SDK y compilar CodeWalker.AudioCli con MSBuild; el detalle de build está en el README de ese proyecto dentro de CodeWalkerAstra.
