---
title: astra-sim, el simulador de arranque del servidor
summary: Corre los resources arrancados en una VM Lua 5.4 (wasmoon) con un shim de FiveM, sin FXServer, y reporta cuales rompen al boot, cuales son test-only, cuanto tardan en cargar, que SQL y HTTP hacen al arrancar y cuanto payload le mandan al cliente. Mergea los hallazgos de astra-lint por resource.
tags: [herramientas, lua]
related: [astra-lint, astra-vehicles]
since: 0.23.0
---

`astra-sim` evalua el set arrancado del servidor sin prender FXServer: sigue la cadena de cfg (`server.cfg` y sus `exec`, salteando `../secrets/astra.cfg`), resuelve `ensure`/`start` y `start [categoria]`, ejecuta cada `fxmanifest.lua` en wasmoon (Lua 5.4 real en WebAssembly) con stubs de directivas, y simula cada resource server-side con un shim (threads con tiempo virtual, eventos, exports, convars del cfg, MySQL y HTTP solo registrados, `SaveResourceFile` registrado sin escribir). Termina disparando el `onResourceStart` propio y corriendo el scheduler hasta 30 segundos de tiempo virtual. El resultado clasifica cada resource en `keep`, `review`, `test-only` o `broken`, configurable en `astra-sim.config.json`.

## Ejemplo mínimo

```bash
cd tools/astra-sim
bun install
bun run sim                                   # todos los arrancados + merge de astra-lint
bun run sim -- --resource ox_lib,qbx_core     # solo estos dos
bun run sim -- --no-lint --no-report          # rapido, sin merge ni reportes
bun run check                                 # typecheck + tests de fixtures
```

El reporte queda en `reports/sim-<fecha>.md` (resumen: top de costo de boot, HTTP y SQL al cargar, top de payload al cliente, listas de `broken` y `test-only`) y `.json` (detalle completo por resource). La carpeta `reports/` no se versiona.

## Que mide por resource

- Estado ok/error con mensaje y archivo:linea, tiempo de carga simulado, threads creados/con error, eventos, handlers y comandos registrados.
- Exports provistos, llamados y faltantes (contra el registro de proveedores de la corrida; `oxmysql` y `ox_lib:hasLoaded` son casos especiales del shim).
- SQL al cargar y durante el scheduler (solo se registra, devuelve vacio), HTTP al cargar (solo se registra: no hay red), escrituras intentadas con `SaveResourceFile`.
- Payload al cliente en bytes: `client_scripts` + `files` + `data_file` + `ui_page` del manifest resueltos contra el arbol real.
- Hallazgos de [astra-lint](/docs/astra-lint) mergeados por resource (conteos por severidad y reglas top; se llama a su CLI sin baseline para traer el total, no solo lo nuevo).
- Natives y globals desconocidas que el shim no cubre, archivos cifrados FXAP y scripts no-Lua salteados.

## Clasificacion

Precedencia: `explicit` (mapa por nombre en `astra-sim.config.json`) > `broken` (error de manifest o de carga) > `test-only` (resources y patrones configurables; por defecto `[dev]`, `[cochespruebas]`, `*test*`, `*probe*`, `*demo*`) > `review` (errores de lint, exports faltantes, errores de thread, escrituras al boot, o umbrales de ms de boot y bytes de payload) > `keep`. Los umbrales y los switches `reviewOn*` viven en `thresholds` de la config.

## Limites de la simulacion

Cada resource corre en un VM aislado: los exports de otros resources se registran pero no se ejecutan en su VM (devuelven un stub), los eventos de otros resources no llegan (solo se dispara el `onResourceStart` propio) y no hay jugadores (`GetPlayers` vacio, `source` vacio). Los scripts de cliente nunca corren: solo cuentan para el payload. Las natives no shimeadas devuelven un stub universal registrado por nombre. El detalle completo del shim y de estos gaps esta en el README de la herramienta (`tools/astra-sim/README.md` en el repo del servidor).

## Donde vive

En el repo del servidor (`tools/astra-sim`), junto a `astra-lint`: mismo patron Bun + TypeScript strict, y reusa el preprocesador de CfxLua de astra-lint (con una capa extra de ejecucion para el acceso seguro `?.` y los hashes joaat). No arranca FXServer, no edita resources ni cfg, y no tiene gate de CI propio todavia: es una herramienta de diagnostico para decidir que se queda, que se revisa y que se borra del set arrancado.
