---
title: astra-boot, la medición de boot del servidor por resource
summary: Spawnea FXServer directo, timestampa cada línea de consola y atribuye a cada resource su tiempo de arranque. Guarda cada corrida en runs/ y la compara con la anterior. Incluye historial svBoot de txAdmin y el join del cliente desde el CitizenFX_log.
tags: [herramientas, servidor]
related: [astra-lint]
since: 0.1.0
---

`astra-boot` responde cuánto tarda el boot y qué resource se lleva el tiempo. El historial de txAdmin ya muestra boots fríos de 110–148 s (`svBoot` en `stats_svRuntime.json`), pero no dice dónde se va el tiempo: esta herramienta spawnea `FXServer.exe` directo (sin pasar por txAdmin), le pone timestamp a cada línea de stdout/stderr al llegar y le asigna a cada resource el delta hasta el siguiente `Started resource`. Vive en `tools/astra-boot` del repo del servidor, Bun con TypeScript strict, y las corridas quedan en `runs/<iso>-<etiqueta>.json` (fuera de git) para compararlas entre sí.

## Ejemplo mínimo

```bash
cd tools/astra-boot
bun install
bun run boot --label baseline
bun run boot:compare runs/<iso>-baseline.json runs/<iso>-otra.json
bun run boot:history
bun run join
```

## Qué mide un boot

El proceso arranca con los args exactos `+set onesync +exec server.cfg` y cwd en la raíz del server. El estado listo se declara cuando `http://127.0.0.1:30120/info.json` responde 200 y pasaron 3 s sin un `Started resource` nuevo. La corrida guarda total, scan (spawn hasta el primer resource), el tiempo por resource con su top 20, warnings y errores. Al terminar escribe `quit` por stdin y, si el proceso sigue a los 20 s, lo mata con `taskkill /T /F /PID`.

La primera corrida real (warm, 2026-12-11) dio total 16,6 s, scan 1,15 s y 196 resources arrancados, con `Pruebas`, `Nuevos` y `yecoyz_duty` arriba de los 2 s cada uno. Ese número no se compara directo con los 110–148 s de txAdmin: aquello es un boot frío y el `duration` de txAdmin incluye su propio camino de arranque. El valor está en el delta entre corridas propias, con la misma máquina y el mismo estado de caché.

Antes de medir, conviene confirmar que no haya otro FXServer corriendo (`tasklist | grep -i FXServer`) y verificar después que el proceso quedó detenido. Las líneas que manda FXServer directo traen códigos ANSI de color: la herramienta los descarta antes de guardar.

## Historial y join

`bun run boot:history` lee la serie `svBoot` de txAdmin y la resume (cantidad, min/mediana/max/última). `bun run join` toma el `CitizenFX_log` más reciente y extrae solo lo que el log trae de verdad: variables del servidor, descarga, `Connecting to server...`, `Network connected...`, el fin de la loadscreen (`LoadScreenFuncs::OnEnd`) y la creación de entornos de script. El log no trae línea de spawn ni de apagado de la loadscreen, así que esas fases no se inventan.

## MCP por Code Mode

Las mismas funciones están expuestas a agentes con el estándar WeFaber Code Mode: dos tools MCP (`search` y `execute`) y cinco operaciones en `src/registry.ts` — `astra.boot.run` (scope admin, porque spawnea el server), `astra.boot.history`, `astra.boot.last`, `astra.boot.compare` y `astra.join.last` (scope read). Cada corrida deja su fila de auditoría en `runs/audit.jsonl`, y `spec.json` más `client.d.ts` se generan del registry con `bun run codemode:gen` (el `wcm check` falla si quedaron viejos). El detalle de transporte y los snippets de config para OpenCode y Claude Code están en el `README.md` de la herramienta.

```bash
bun run mcp        # MCP HTTP en 127.0.0.1:30130
bun run mcp:stdio  # el mismo handler puenteado a stdio
bun run check      # typecheck + tests (parser, atribución, compare, historial, join)
```
