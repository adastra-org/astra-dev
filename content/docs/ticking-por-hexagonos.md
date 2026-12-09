---
title: Ticking por hexágonos con @adastrarp/hex
summary: Una grilla de hexágonos para todo lo espacial del servidor y un TickScheduler que ejecuta sistemas por celda con tiers, presupuesto de tiempo y métricas.
tags: [herramientas, servidor]
related: [astra-lint, astra-debug]
since: 0.23.0
---

`@adastrarp/hex` pone una sola grilla hexagonal para todo lo espacial de Ad Astra y el ticking por celda que corre sobre ella. Es pointy-top, en coordenadas axiales `(q, r)`, con `size` en metros del centro a una esquina. La misma convención usa el streaming por celdas de AstraMapper, con tests que fijan los fixtures compartidos. El repo es [adastra-org/astra-hex](https://github.com/adastra-org/astra-hex) y el paquete corre dentro del runtime JS del servidor (V8), sin APIs de Bun ni Node.

## Ejemplo mínimo

```ts
import { TickScheduler } from '@adastrarp/hex'

const scheduler = new TickScheduler({
  radius: 2, // ActiveSet: 19 celdas alrededor de cada jugador
  extra: 1, // anillo de histéresis
  budget: { maxMs: 8 }, // presupuesto por step
})

scheduler.register({
  id: 'npc-population',
  tiers: { hot: 250, warm: 2000 }, // ms por tier; cold no corre salvo pedido explícito
  run(cell, ctx) {
    // trabajo por celda: ctx.tier, ctx.now, ctx.dt
  },
})

// una vez por vuelta del loop del servidor:
scheduler.setPresence(playerCells)
scheduler.step(nowMs)
```

## Tiers

Cada celda tiene un tier y cada ticker define su intervalo por tier:

- `hot`: hay un jugador en la celda. Corre a su intervalo.
- `warm`: activa (radio más histéresis) pero vacía. Corre más lento.
- `cold`: conocida pero inactiva. No corre, salvo que el ticker declare `cold`.

El loop recomendado es un `setInterval` de 100 a 250 ms en JS del servidor, alimentado con las celdas de los jugadores (`getPlayers()` más `GetEntityCoords(GetPlayerPed(id))`). Nada de `setTick`: dispara en cada tick del servidor, mucho más seguido de lo que cualquier ticker necesita; por debajo del período del loop, un intervalo menor corre cada step igual.

## Presupuesto y justicia

El `step` deja de llamar tickers cuando gasta el presupuesto (`maxMs` medido con el propio reloj del scheduler, o `maxCalls`); lo que queda se difiere y va primero en el step siguiente. Al menos una llamada corre siempre, así que un presupuesto chico frena el mundo sin congelarlo. El reparto entre celdas es round-robin (retoma donde quedó la vez anterior) y dentro de la celda corre el ticker más atrasado, así que bajo sobrecarga todas las celdas reciben la misma parte. Tras una pausa larga, un ticker corre una vez y los intervalos perdidos se cuentan en `skipped`: no hay ráfagas. La primera corrida de cada ticker por celda lleva un jitter determinista (hash del id, la celda y la `seed`), desactivable con `jitter: 0`.

## Piezas y métricas

Alrededor del scheduler: `HexLayer<T>` (datos tipados por celda, con JSON de entrada y salida), `PresenceTracker` (en qué celda está cada jugador o vehículo, con eventos `enter` y `leave` y banda muerta), `ActiveSet` (celdas vivas alrededor de los jugadores) y las funciones de matemática (`worldToHex`, `hexCenter`, `hexDisk`, `hexNeighbors`). Un ticker que tira un error se cuenta, se reporta a `onError` y el loop sigue.

`scheduler.metrics()` devuelve JSON plano (llamadas, errores, tiempos por ticker y globales, celdas por tier) para un panel de desarrollo como el de [astra-debug](/docs/astra-debug). El presupuesto es vivo: `scheduler.budget` se puede cambiar en runtime.

## Estado

Todavía no hay resource de servidor que lo consuma ni nada probado en juego: el tamaño de celda (250 m hoy) es un placeholder a fijar midiendo densidad real, y dónde viven los layers (JSON en el repo o base de datos) sigue abierto. La primera publicación del paquete en npm se hace a mano desde un shell con sesión iniciada.
