---
title: Vehículos duplicados en los packs, qué pesa y cómo se limpia
summary: 'Reporte de duplicados de los cinco packs de vehículos: 13 modelos entre packs, 186 archivos vehiclelayouts con 82 contenidos distintos y 73 archivos de basura. Incluye el dry-run del optimizer por pack y cómo aplicar la limpieza con journal reversible.'
tags: [herramientas, vehiculos]
related: [astra-vehicles, astra-vehicles-install]
since: 0.23.0
---

Los packs de vehículos activos son `Pruebas`, `Vehiculos`, `Nuevos` y `uwuautos` en `[cochespruebas]`, más `Facciones` en `[cochesfacciones]`. El namespace de modelos y de assets de stream es global al server, así que un modelo repetido entre packs no suma dos autos: carga uno y el otro sobra, mientras el cliente descarga y parsea los dos. Lo mismo pasa con los `*vehiclelayouts*.meta`: cada pack los declara con `data_file 'VEHICLE_LAYOUTS_FILE' 'data/**/*vehiclelayouts*.meta'`, así que cada copia idéntica se baja y se parsea en cada join.

## Ejemplo mínimo

```bash
cd tools/astra-lint
bun src/vehicles-dupes-cli.ts               # reporte de texto
bun src/vehicles-dupes-cli.ts --json        # reporte completo en JSON
bun src/vehicles-dupes-cli.ts --md out.md   # además, el reporte en Markdown
bun src/vehicles-optimize-cli.ts            # dry-run: no toca nada
```

`astra-vehicles-dupes` solo lee: nunca modifica archivos y siempre sale con código 0, porque es un reporte y no un gate. `astra-vehicles-optimize` también arranca en dry-run; recién con `--apply` escribe.

## Qué está duplicado hoy

El reporte se generó sobre el árbol real (739 modelos definidos entre los cinco packs):

| Pack      | Archivos | data     | stream      | Modelos |
| --------- | -------- | -------- | ----------- | ------- |
| Pruebas   | 3938     | 75,61 MB | 11173 MB    | 285     |
| Vehiculos | 6495     | 33,26 MB | 10833,67 MB | 442     |
| uwuautos  | 83       | 0,55 MB  | 447,33 MB   | 17      |
| Facciones | 70       | 0,6 MB   | 99,09 MB    | 6       |
| Nuevos    | 15       | 0,03 MB  | 43,43 MB    | 2       |

### Modelos en más de un pack

Hay 13 modelos definidos en dos packs a la vez. En 9 de ellos el `.yft` es byte-idéntico entre packs, así que una de las dos copias es peso muerto puro: `aaq4`, `aleutianems`, `aw109`, `goldwing`, `kiasor21`, `mach1`, `sawlx500d`, `wildtrak` y `zeekr001`. En los otros 4 el modelo coincide pero los bytes difieren, lo que además crea colisiones de nombre en el stream global: `ccx`, `l111s`, `Purosangue` y `Q82023`. A eso se suman 25 modelos definidos más de una vez dentro del mismo pack.

### Archivos de datos idénticos

Hay 186 `*vehiclelayouts*.meta` activos con solo 82 contenidos distintos. Los más repetidos:

| Contenido (sha256, 8) | Copias | Tamaño c/u | Desperdicio |
| --------------------- | ------ | ---------- | ----------- |
| `93468394`            | 37     | 1,84 MB    | 66,29 MB    |
| `fd42f493`            | 4      | 1,84 MB    | 5,52 MB     |
| `3c671328`            | 11     | 0,32 MB    | 3,24 MB     |
| `24485cd7`            | 6      | 0,15 MB    | 0,74 MB     |

Contando todos los tipos de datos (layouts, carcols, variations, handling, vehicles), hay 182 grupos de archivos byte-idénticos que desperdician 78,51 MB, de los cuales 76,56 MB son layouts. Esa cifra es global: cuenta una sola copia por contenido en todo el árbol. El optimizer deduplica por pack, así que el ahorro real al aplicarlo es un poco menor (ver abajo).

### Assets de stream idénticos y colisiones

Hay 388 grupos de `.yft`/`.ytd` byte-idénticos entre packs, con 3066,56 MB de desperdicio potencial si se elimina una de las copias (por ejemplo, al quitar un modelo duplicado de uno de los packs). Además hay 161 nombres de archivo repetidos entre packs en el stream global, de los cuales 81 son colisiones reales: mismo nombre con contenido distinto, y qué carga depende del orden de los resources. El caso típico es un modelo duplicado entre `Pruebas` y `Vehiculos` con variantes distintas del mismo `.yft` o `.ytd`.

### Basura en data/ y stream/

Hay 73 archivos que el juego nunca carga dentro de un resource de vehículos: 480,65 MB en total. El grueso son texturas y plantillas de edición que quedaron dentro de `stream/`: 12 `.dds` (176 MB), 27 `.png` (122,4 MB), 2 `.bmp` (80 MB), 1 `.psd` (51,4 MB) y 4 `.bak` (42,5 MB). Borrados a mano, no bajan en cada join.

## Cómo se limpia: el optimizer

El optimizer agrupa los `*vehiclelayouts*.meta` de cada pack por sha256. Por cada contenido repetido deja una sola copia en `data/_shared/vehiclelayouts_<sha8>.meta` y borra las originales, verificando antes que el glob `VEHICLE_LAYOUTS_FILE` del manifiesto sigue matcheando la copia compartida. Si el glob no matchea, ese pack no se toca. Nunca toca `stream/`.

Dry-run real sobre el árbol actual:

| Pack                        | Layouts | Distintos   | Grupos      | Borra       | Libera   |
| --------------------------- | ------- | ----------- | ----------- | ----------- | -------- |
| Pruebas                     | 97      | 34          | 14          | 63 archivos | 63,88 MB |
| Vehiculos                   | 83      | 54          | 10          | 29 archivos | 10,08 MB |
| Facciones, Nuevos, uwuautos | 6       | 6           | 0           | 0           | 0        |
| Total                       | 186     | 82 (global) | 24 por pack | 92 archivos | 73,96 MB |

La diferencia entre los 76,56 MB globales y los 73,96 MB del optimizer es intencional: el contenido `93468394` existe en `Pruebas` y en `Vehiculos`, y cada pack conserva su propia copia compartida.

Para aplicar y revertir:

```bash
bun src/vehicles-optimize-cli.ts --apply --journal ../vehicles-optimize-journal.json
bun src/vehicles-optimize-cli.ts --undo ../vehicles-optimize-journal.json        # valida sin tocar
bun src/vehicles-optimize-cli.ts --undo ../vehicles-optimize-journal.json --apply
```

Cada aplicación escribe un journal con la lista de archivos creados y borrados. El undo copia cada layout borrado de vuelta desde su copia `_shared` y verifica el sha256 antes de restaurar. Después de aplicar, conviene entrar al server y spawnear un par de autos por pack para confirmar que los layouts siguen cargando.

## Lo que el optimizer no hace

Los modelos duplicados entre packs y los assets de stream repetidos no se tocan automáticamente: borrar un modelo entero de un pack es una decisión de catálogo. El procedimiento manual es quedarse con una sola copia del modelo (definición más `data/` y `stream/` completos) y borrar la otra carpeta entera del otro pack. El reporte de `astra-vehicles-dupes` dice, por cada modelo, si las definiciones coinciden y si los `.yft` son idénticos, que es la señal de qué copia es seguro eliminar.

La basura de `data/` y `stream/` tampoco se borra sola: el reporte la lista con su tamaño para borrarla a mano o en un PR acotado.

## Dónde vive cada parte

Todo corre desde `tools/astra-lint` en el repo del servidor: `src/vehicles-dupes.ts` con su CLI `src/vehicles-dupes-cli.ts`, `src/vehicles-optimize.ts` con `src/vehicles-optimize-cli.ts`, y la infraestructura compartida en `src/vehicles-fs.ts` (índice de packs, hashing por streaming) y `src/vehicles-journal.ts` (journal y undo). El checker que valida modelos, handling y tamaños en CI sigue siendo [astra-vehicles](/docs/astra-vehicles). Para instalar descargas nuevas sin reintroducir duplicados, ver [astra-vehicles-install](/docs/astra-vehicles-install).
