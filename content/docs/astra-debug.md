---
title: astra_debug, inspector de entidades en juego
summary: Inspector solo para staff con láser de apuntado, panel NUI por tipo de entidad, cajas de dimensión, overlay de LOD y controles de LOD con reset. Vive en el repo del servidor, rama dev.
tags: [herramientas, lua]
related: [ui-con-astra-kit, ticking-por-hexagonos, astra-lint]
since: 0.23.0
---

`astra_debug` es una herramienta de desarrollo solo para staff que inspecciona entidades en juego: láser de apuntado, panel NUI con los datos según el tipo (vehículo, ped u objeto), cajas de dimensión, overlay de LOD y controles de LOD. Usa Qbox y ox_lib, y vive en `resources/[astra]/[dev]/astra_debug` del repo [adastra-org/astra](https://github.com/adastra-org/astra), rama `dev`.

## Ejemplo mínimo

```
add_ace group.admin astra.debug allow
```

```
/astradebug          # activa el inspector; si hay algo activo, apaga todo
/astradebug area     # cajas y etiquetas de área
/astradebug lod      # overlay de LOD por distancia al corte
/astradebug copy     # copia el nombre del modelo apuntado (F9)
/astradebug off      # apaga y restaura todo lo alterado
```

Todo comando se valida en el servidor contra el ACE `astra.debug`; el dibujo y los natives de LOD quedan del lado del cliente, que es defensa en profundidad y no un límite de seguridad.

## Apuntado, cajas y LOD

El apuntado valida cada handle antes de leerlo (`DoesEntityExist` más `GetEntityType` en ped, vehículo u objeto): las entidades de mapa sin handle de script se muestran solo con sus coordenadas, y ningún native de entidad se llama sobre un handle sin validar. Sobre la entidad apuntada va siempre un outline, y las cajas de dimensión salen de `GetModelDimensions` (la caja del modelo, no la malla). El overlay de LOD colorea cada entidad contra su distancia de corte: verde lejos del corte, amarillo cerca, rojo pasado, gris sin dato.

Los controles de LOD (distancia de la entidad, multiplicadores de vehículo y ped, escala global) se tocan desde el panel con foco o por comando, y todo lo alterado se restaura al apagar el inspector. No existe ningún native para forzar un nivel de LOD exacto (high, medium, low) ni para leer qué nivel dibuja el juego: para ver cada nivel de una malla está el ModelViewer de AstraMapper, fuera del juego.

## Polígonos y peso: el índice offline

GTA V no expone ningún native de triángulos, vértices ni peso de un modelo. Esos datos salen de un índice offline (`asset-index.json`, generado por `asset_index` de AstraMapper) que vive solo en el servidor: se lee al iniciar, no está en `files` (el cliente no lo descarga) y cada consulta del modelo apuntado valida el ACE en el servidor. El panel muestra triángulos por LOD, vértices y peso en disco con los avisos del índice (sin LODs, textura pesada, formato no legible). Un modelo que no está en el índice se muestra como "sin datos (modelo base)", sin errores.

## Flujo con AstraMapper

1. Apuntá a la entidad en juego y copiá el nombre del modelo con `/astradebug copy` (o F9).
2. En AstraMapper abrí ese modelo (`.ydr`, `.yft` o `.ydd`): el ModelViewer tiene wireframe y selector de LOD por nivel de malla.
3. Contrastá la distancia de LOD del panel en juego con los niveles que ves en AstraMapper.

El wireframe y el peso por modelo no son posibles en juego porque ningún native accede a la malla; el índice offline cubre el peso y AstraMapper cubre la geometría.

## Estado

Versión 0.2.0, sin probar en juego todavía: los natives están cruzados contra el dataset oficial y el flujo completo se probó con natives simulados, pero la checklist de verificación manual (ACE, apuntado, outline, LOD, áreas y `resmon`) sigue abierta en el README del resource.
