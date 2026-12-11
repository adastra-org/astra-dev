---
title: astra-artifacts, updates de FXServer y txAdmin juzgadas contra este server
summary: Chequea si hay builds nuevas de FXServer y txAdmin, lista qué cambió entre la versión instalada y la candidata y clasifica cada cambio contra los natives, convars y manifests que este server usa. Veredicto safe, review o blocked antes de aplicar nada.
tags: [herramientas, servidor]
related: [astra-boot, astra-lint]
since: 0.1.0
---

`astra-artifacts` separa dos updates que no caminan juntas: el build de FXServer y la versión de txAdmin. Lee el canal recomendado, el último o el crítico desde la API de changelogs de Cfx, compara contra lo instalado en disco y, lo importante, juzga cada cambio contra el uso real de este server: los natives que los resources llaman, los convars de la cadena cfg, las directivas de manifest en uso y el `sv_enforceGameBuild 3889` forzado. Vive en `tools/astra-artifacts` del repo del servidor, Bun con TypeScript strict, y las corridas quedan en `runs/` fuera de git.

## Ejemplo mínimo

```bash
cd tools/astra-artifacts
bun install
bun run check-updates
bun run check-updates -- --channel latest
bun run plan --channel latest
bun run check
bun run apply --component txadmin
```

## Qué reporta cada comando

`check-updates` muestra, por componente, lo instalado y el candidato del canal, si hay update disponible y hasta cuándo tiene soporte el build instalado (avisa si faltan menos de 30 días). `changes` lista lo que cambió entre ambos: en FXServer, los commits del compare entre el build instalado y el candidato; en txAdmin, las notas de cada release en el medio. `analyze` suma la clasificación y el veredicto. `plan` hace todo junto para los dos componentes y guarda el reporte diario en `runs/plan-AAAA-MM-DD.md`, con código de salida 1 cuando algún veredicto es bloqueante.

La clasificación es determinista y por cambio: `none`, `low`, `review` o `critical`, con el motivo y el hit `archivo:línea` de este server. Un native usado en un mensaje de breaking sube a crítico; tocar el runtime Lua, un convar seteado o una directiva en uso deja el cambio en revisión; un typo en la documentación es none. El veredicto del componente es `safe` solo con cambios none o low, `blocked` con algún crítico o cuando el candidato queda por debajo del mínimo `/server:N` que exige un manifest (hoy 12913). Si la variable `DEEPSEEK_API_KEY` está seteada, una capa semántica opina sobre cada cambio y gana el veredicto más estricto de las dos capas; sin la key, manda la determinista.

## Aplicar y revertir

`apply` solo avanza con veredicto `safe`, o con `--force-review` si es `review`. Sin `--yes` no descarga ni toca nada. Antes de aplicar se niega si hay jugadores online o un FXServer corriendo que no sea el del smoke boot. En FXServer descarga el artefacto a `builds/<build>`, lo verifica con un boot de prueba vía `astra-boot` (marcador de ready, cero errores, warnings no mayores que la última corrida guardada) y recién ahí reapunta el junction `current`. En txAdmin descarga el `monitor.zip` de la release, guarda el monitor anterior como `monitor.<versión>.bak` dentro del build actual y corre el mismo smoke boot; si falla, restaura el respaldo. `rollback` vuelve al estado anterior en ambos casos. Cada intento deja su registro JSON en `runs/`.

El pasaje del layout actual, con los artifacts sueltos en la raíz del server, a `builds/<build>` más el junction `current` es una migración única que no se ejecutó todavía: `bun run migrate-layout` la muestra en dry-run y recién con `--yes` mueve archivos. Hasta ese paso, conviene revisar qué ejecutable lanza txAdmin antes de dar por bueno un cambio de junction.

## Detalle y límites

Hay dos límites de las fuentes que el reporte marca en vez de esconder. El compare de GitHub trae los archivos de todo el rango, no por commit, así que el análisis agrega un cambio sintético de rango con esos archivos y el resto se juzga por los mensajes. Y el listing público de artifacts ya no trae el sha de cada build junto a su número: cuando no se puede resolver el sha exacto del exe, el compare usa una ventana por la fecha de build que trae el propio exe y la sección del componente lo declara aproximado, con la base y la cabeza usadas a la vista. La versión de txAdmin instalado se detecta desde su manifest, su `package.json` o los logs de txData, porque el manifest que trae upstream falsea la versión.

Para la corrida diaria alcanza una tarea programada que ejecute `plan` cada mañana; el reporte queda en `runs/` y un veredicto bloqueante deja la tarea en error.

```bash
schtasks /create /tn "Astra artifacts plan" /sc daily /st 09:00 /tr "bun run --cwd E:\FiveM\Astra\tools\astra-artifacts plan"
```
