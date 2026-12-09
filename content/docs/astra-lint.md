---
title: astra-lint, el lint de CfxLua del servidor
summary: Lint de FiveM para resources con baseline de hallazgos aceptados, formato StyLua en modo CfxLua y chequeo de tipos con LuaLS. Corre desde tools/astra-lint del repo del servidor.
tags: [herramientas, lua]
related: [ticking-por-hexagonos, astra-debug]
since: 0.23.0
---

`astra-lint` es el lint de FiveM/CfxLua para el árbol `resources/` del servidor. Es Bun con TypeScript strict y un parser `luaparse` con preprocesador de CfxLua (hash con backtick, `+=`, `?.`, `/* */`, `local a, b in t`, `<const>`). No ejecuta nada del servidor: lee el árbol y reporta. Vive en `tools/astra-lint` del repo [adastra-org/astra](https://github.com/adastra-org/astra).

## Ejemplo mínimo

```bash
cd tools/astra-lint
bun install
bun run lint                  # reglas FiveM contra la baseline: falla solo con hallazgos nuevos
bun run lint:update-baseline  # regenera la baseline (revisar el diff en el PR)
bun run format:check          # StyLua (CfxLua) sin escribir, solo código propio
bun run luals                 # lua-language-server contra su baseline
bun run check                 # typecheck + tests (fixtures por regla)
```

Para mirar una regla puntual: `bun src/cli.ts --rule loop-no-wait`. La CLI acepta `--json`, `--scope own,astra`, `--min-severity` y rutas como argumentos; `--list-rules` lista cada regla con su severidad por defecto.

## Reglas

- Seguridad del lado del servidor (heurísticas, hay que revisarlas): `net-event-no-source`, `net-event-unvalidated-payload`, `net-event-source-param`.
- Rendimiento: `loop-no-wait`, `wait0-heavy`, `tick-send`, `hashkey-literal-in-loop`.
- Natives obsoletas: `deprecated-native`.
- `fxmanifest.lua`: `manifest-fx-version`, `manifest-lua54`, `manifest-server-exposed`, `manifest-legacy`, `manifest-parse-error`.
- `parse-error`: Lua que no parsea; los archivos cifrados con Escrow (FXAP) salen como `info`.

La configuración está en `astra-lint.config.json`: carpetas excluidas, scopes por carpeta, qué cuenta como código propio (el `author` del resource) y reglas apagadas o con otra severidad.

## Baseline

El repo tiene mucho código de terceros, así que la baseline guarda los hallazgos aceptados con una huella (regla más texto de la línea, no el número): mover código no genera hallazgos nuevos, pero sumar otra copia del mismo patrón sí. Al arreglar código se regenera con `lint:update-baseline` y la lista baja en el mismo PR. La baseline inicial tiene 791 hallazgos aceptados, con la mayor parte en eventos de red sin validar; el orden de trabajo es código propio y `[astra]` primero.

## StyLua y LuaLS

`stylua.toml` en la raíz del repo fija `syntax = "CfxLua"`. `format:check` usa el paquete WASM, nunca escribe y solo mira código propio; `stylua-baseline.json` lista los archivos propios todavía sin formatear. LuaLS necesita el binario y el addon de CFX de overextended; solo `undefined-global` hace fallar el chequeo, el resto se cuenta.

El snapshot de natives que usan las reglas sale del índice oficial importado en este mismo sitio (`content/generated/natives`), así que una native nombrada en una regla tiene test contra el dataset real.
