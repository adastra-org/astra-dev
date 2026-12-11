---
title: astra-cfg, el auditor de configuración del servidor
summary: Sigue la cadena de exec desde server.cfg, resuelve qué resources arranca y reporta secretos inline, ensures a resources inexistentes o duplicados, payload upfront enorme, convars de debug y claves deprecadas en Enhanced.
tags: [herramientas, cfg]
related: [astra-lint, astra-vehicles]
since: 0.23.0
---

`astra-cfg` audita los `.cfg` del servidor sin arrancarlo: parsea `server.cfg` (o su `.example` si el real no existe), expande la cadena de `exec` en orden y cruza el resultado con lo que hay en `resources/` (resources con `fxmanifest.lua`, categorías `[x]` y carpetas sin manifest). Los valores de secretos nunca se imprimen: salen enmascarados (`<oculto, N car.>`), y el archivo de secretos fuera del repo ni se lee.

## Ejemplo mínimo

```bash
cd tools/astra-lint
bun install
bun run cfg                          # contra cfg-baseline.json: falla solo con hallazgos nuevos
bun run cfg:update-baseline          # regenera la baseline (revisar el diff en el PR)
bun run check                        # typecheck + tests (incluye el auditor de cfg)
```

Para un perfil o una regla puntual: `bun src/cfg-audit-cli.ts --profile dev` corre sin las reglas solo-prod, y `--rule cfg-secret-inline` filtra por regla. Acepta `--json`, `--min-severity`, `--fail-on` y `--list-rules`, igual que `astra-vehicles`. Con `--example` lee siempre los `*.cfg.example`, pensado para CI determinista.

## Reglas

- `cfg-secret-inline` (error): `sv_licenseKey`, `mysql_connection_string` con password, `steam_webApiKey` o una convar con `token`/`key`/`secret`/`webhook`/`password` fuera del archivo de secretos, o replicada con `setr`/`sets` (termina en los clientes). Los secretos viven en `../secrets/astra.cfg`, fuera del repo.
- `cfg-license-missing` y `cfg-exec-missing`: ningún cfg define `sv_licenseKey`, o un `exec` apunta a un archivo que no existe ni en su versión `.example`.
- `cfg-start-missing`, `cfg-duplicate-ensure` y `cfg-duplicate-resource-name`: `ensure`/`start` de un resource o categoría inexistente, el mismo resource arrancado dos veces (un `ensure` lo reinicia a él y a sus dependientes), o dos carpetas con el mismo nombre y manifest.
- `cfg-dev-resource` (solo prod): se arranca un resource de `[dev]` o de `cfg.devResources`.
- `cfg-versioncheck`: convar `*versioncheck*` activa (warning) y, como info, `checkForUpdates`/`CheckVersion = true`, `lib.versionCheck(` o un `PerformHttpRequest` a `api.github.com/.../releases` al cargar un resource arrancado.
- `cfg-boot-db-scan` (solo prod): `qbx:cleanPlayerGroups "true"` recorre toda la tabla de jugadores en cada arranque.
- `cfg-category-no-manifest`: una categoría arrancada contiene carpetas sin `fxmanifest.lua`, incluidos un `fxmanifest.lua.bak` (resource deshabilitado a mano) o una carpeta que no es un resource, como `graphify-out`.
- `cfg-multiple-loadscreens` (error): más de un resource arrancado declara `loadscreen`.
- `cfg-heavy-upfront`: el `files{}` más los `data_file` de un resource arrancado descargan al cliente al conectar (warning desde 50 MB, error desde 200 MB; umbrales en `astra-lint.config.json` → `cfg`).
- `cfg-debug-convar` (solo prod) y `cfg-insecure-convar`: debug/devmode activo, `sv_scriptHookAllowed true`, o ACE de comandos para `builtin.everyone`.
- `cfg-oxmysql`: falta `mysql_slow_query_warning` o `connectionLimit` en la connection string (info); `mysql_debug` activo es warning.
- `cfg-enhanced-deprecated`: claves viejas sin efecto en Enhanced (`sv_useAccurateSends`, `sv_entityLockdown`, `sv_devMode`): el reemplazo es `sv_syncTickRate`, `sv_protectServerEntities` y `+set moo`, respectivamente.
- Resources de sistema: `chat`, `monitor`, `webpack` y `yarn` vienen con los artefactos de FXServer (`citizen/system_resources`) y cuentan como existentes; `--artifacts <dir>` (o `FXSERVER_ARTIFACTS`) suma los que haya ahí. Asegurar `chat` sin un resource `chat` en el árbol exige `resources_useSystemChat true`.
- `cfg-sandbox-permission`: `add_filesystem_permission` y permisos `add_unsafe_*` amplían el sandbox; solo para un resource de total confianza.

## Secretos

El `exec ../secrets/astra.cfg` de `server.cfg` no se abre: el auditor registra que el archivo existe y sigue, sin leer sus valores. Por eso el chequeo de oxmysql no corre sobre esa connection string, y la ausencia de `cfg-license-missing` se da por buena cuando hay un archivo externo de secretos en la cadena. Los secretos sí pueden vivir en un `secrets.cfg` dentro del árbol para los fixtures, pero en el server real quedan fuera del repo.

## Baseline

Igual que `astra-lint` y `astra-vehicles`, guarda los hallazgos aceptados con huella por regla y archivo en `cfg-baseline.json`: mover líneas de un cfg no genera hallazgos nuevos, pero agregar un secreto inline, un `ensure` a un resource que no existe o un payload enorme sí. La huella no incluye el valor del secreto, solo la regla, el convar y el archivo.

## Dónde vive

El gate corre desde `tools/astra-lint` en el repo del servidor ([adastra-org/astra](https://github.com/adastra-org/astra), `tools/astra-lint/src/cfg-audit.ts` y `cfg-audit-cli.ts`), porque ahí corren los checks de cada PR. El parser de cfg y las reglas son funciones puras sobre una interfaz de lectura (`CfgFs`): en disco usan el sistema de archivos y en los tests un árbol en memoria con tamaños simulados, así que ningún fixture necesita un payload real de 50 MB ni secretos de verdad.
