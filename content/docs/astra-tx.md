---
title: astra-tx, el MCP local para controlar el FXServer
summary: 'MCP por Code Mode que opera el FXServer local de desarrollo: estado, consola en vivo con espera por patrón, resources, jugadores y cfg, con backend managed o bridge astra_mcp según cómo corra el server.'
tags: [herramientas, servidor]
related: [astra-boot, astra-lint]
since: 0.2.0
---

`astra-tx` es el MCP que opera el FXServer local de desarrollo de Ad Astra. Vive en `tools/astra-tx` del repo del servidor, en Bun con TypeScript strict, y habla MCP por Code Mode (`@wefaber/codemode`, el mismo patrón que [astra-boot](/docs/astra-boot)): expone dos tools, `search` y `execute`, y las capacidades corren en un sandbox como operaciones `codemode.astra.<grupo>.<operación>`. A diferencia de astra-boot, no mide un boot y apaga el server: lo mantiene vivo y lo opera donde ya esté corriendo.

## Ejemplo mínimo

Registro en OpenCode (`opencode.json`):

```json
{
  "mcp": {
    "astra-tx": {
      "type": "local",
      "command": ["bun", "E:\\FiveM\\Astra\\tools\\astra-tx\\src\\index.ts"],
      "enabled": true
    }
  }
}
```

Y una corrida de `execute` que encadena estado y consola:

```javascript
const s = await codemode.astra.server.status({})
const w = await codemode.astra.console.wait({
  pattern: 'Started resource ox_lib',
  timeoutMs: 120000,
})
return { backend: s.backend, matched: w.matched, nextSeq: w.nextSeq }
```

## Operaciones

| Operación                                                  | Scope         | Qué hace                                                                                       |
| ---------------------------------------------------------- | ------------- | ---------------------------------------------------------------------------------------------- |
| `server.status`                                            | `astra:read`  | Backend activo, modo, pid y uptime si es managed, salud del bridge si aplica                   |
| `server.start` / `server.stop` / `server.restart`          | `astra:admin` | Ciclo de vida del FXServer managed hijo de esta tool                                           |
| `server.info`                                              | `astra:read`  | Versión y cantidad de resources desde `info.json`                                              |
| `console.read`                                             | `astra:read`  | Últimas líneas de la consola, con filtro opcional                                              |
| `console.search`                                           | `astra:read`  | Busca un texto en toda la consola visible para el backend                                      |
| `console.wait`                                             | `astra:read`  | Espera en vivo una línea con el patrón dado y devuelve `nextSeq` para encadenar                |
| `console.send`                                             | `astra:admin` | Manda un comando a la consola del server (`status`, `ensure <resource>`, etc.)                 |
| `resources.list`                                           | `astra:read`  | Resources con estado; en managed salen de los `ensure` de los cfg, en bridge del propio server |
| `resources.start` / `resources.stop` / `resources.restart` | `astra:admin` | `ensure`, `stop` y `restart` de un resource por consola                                        |
| `players.list`                                             | `astra:read`  | Jugadores conectados: id, nombre, ping, identifiers y bucket si el backend lo da               |
| `cfg.info`                                                 | `astra:read`  | Resumen en disco de la cadena `exec` de `server.cfg`, sin necesitar el server corriendo        |

Los reads usan scope `astra:read`. Arrancar, parar, reiniciar, mandar comandos y tocar resources usan `astra:admin`. Sin token configurado, el principal local de loopback entra como admin.

## Backends

Hay dos backends detrás de las mismas operaciones. El managed es el FXServer que la tool spawnea como hijo, con la consola capturada a un buffer y a logs en `runs/`. El bridge es un server ya corriendo, alcanzado por HTTP a través del resource `astra_mcp` con token Bearer: consola paginada por `seq`, resources, jugadores, convars y comandos por `POST /command`, donde el resource puede denegar comandos sensibles. La selección prefiere el hijo managed vivo y, si no hay, un bridge sano; si `info.json` responde pero ninguno sirve, el estado lo dice como external con una pista para cargar `astra_mcp` y matchear el token. El ciclo de vida (`start`, `stop`, `restart`) solo aplica al managed y sobre el bridge devuelve un error claro.

El caso que motivó la consola en vivo sigue igual: un comando como `/car` falla en el juego y el error queda en la consola del server, que no escribe a archivo. Con `console.wait` o `console.search` el agente encuentra la línea exacta con su `seq` y timestamp, correlacionada con el reporte.

## Seguridad y límites

`console.send` es la consola completa del server: puede parar resources y ejecutar cualquier comando que acepte FXServer. Por eso el transporte escucha solo en loopback (stdio o el HTTP de `bun run mcp` en `127.0.0.1:30131`), con Bearer opcional en `ASTRA_TX_TOKEN`. La tool se niega a spawnear una segunda instancia si ya hay un server externo o un bridge sano, y `server.stop` jamás mata un proceso que no sea su hijo. El token del bridge se lee de `ASTRA_MCP_TOKEN` o del secrets cfg y nunca se loguea ni se devuelve. Cada corrida Code Mode queda en `runs/audit.jsonl`.
