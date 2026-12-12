# Astra Dev

Documentación, herramientas y sistemas para el desarrollo del servidor Ad Astra. Vive en `development.adastrarp.com`.

Fuente de la idea: nota `astra_dev.md` (2026-11-09).

## Índice

- [plan/README.md](plan/README.md) — milestones M0–M5, estimaciones, decisiones abiertas.
- [docs-engine/README.md](docs-engine/README.md) — motor de docs (M1): frontmatter, build, vista TDA, cómo agregar un doc. Contenido en [`content/`](../content/README.md).
- [fixes-2026-11-10-v0.2.0/README.md](fixes-2026-11-10-v0.2.0/README.md) — correcciones de diseño al motor de docs (bordes, texto, animación, TOC), con su estado.
- [materiales/README.md](materiales/README.md) — materiales del juego (`materials.dat`): tabla de los 213 tipos, categorías, y las tres copias del archivo con sus índices distintos.
- [vehiculos/README.md](vehiculos/README.md) — auditoría y corrección de vehículos: flags contra la lista oficial, cristal blindado (flag vs material), materiales de colisión, shaders, tintado y LODs.
- [fixes-2026-11-12-v0.4.0/README.md](fixes-2026-11-12-v0.4.0/README.md) — problemas de vehículos reportados (blindaje, tintado, LODs, flags), con su estado.
- [fixes-2026-11-13-v0.17.0/README.md](fixes-2026-11-13-v0.17.0/README.md) — correcciones del chat `/ask` (respuestas, follow-up, UI, UX a largo plazo), con su estado.
- [fixes-2026-11-13-v0.18.0/README.md](fixes-2026-11-13-v0.18.0/README.md) — segunda tanda del chat `/ask` (pasos y razonamiento agrupados, UX a largo plazo), con su estado.
- [cmdk/README.md](cmdk/README.md) — command palette Ctrl+K (v0.3.0): contenido, ranking, regla del atajo, accesibilidad y cómo agregar un proveedor (IA después).
- [shell/README.md](shell/README.md) — shell de la app (sidebar, barra superior, rutas, tokens). Reglas visuales en [`DESIGN.md`](../DESIGN.md).
- [server/README.md](server/README.md) — server de Ask Ether (M3): chat de solo lectura con citas, índice semántico, permisos, límites, modelo de seguridad y diseño de deploy.
- [ask/README.md](ask/README.md) — panel del chat Ask Ether (M3, v0.8.0): flujo SSE, citas, estados de error, accesibilidad, seguridad del renderizado y archivos.
- [sandbox/README.md](sandbox/README.md) — sandbox de Lua (M4, v0.9.0): bloques `lua run`, runtime WASM, defensas, límites, Revisar/Formatear y estado de verificación.
- [import/README.md](import/README.md) — importador de natives (GTA + CFX) y fivem-docs: fuentes fijadas por sha, salida normalizada, overrides, licencia y fases (índice con embeddings offline, WeGraph en Code Mode).
- [project/README.md](project/README.md) — página Roadmap (M5, v0.10.0): checklist desde el plan y GitHub, evolución y burndown, complejidad medida desde git, MyChecklist, permisos y variables de entorno.
- [natives/README.md](natives/README.md) — natives publicados (M2): rutas, archivos que emite el build, notas de Astra y verificación.
- [translate/README.md](translate/README.md) — pipeline de traducción ES con deepseek-flash: uso, flags `auto`/`reviewed`, estado.
- [i18n/README.md](i18n/README.md) — idioma de la interfaz (ES/EN): diccionario, selector, contenido traducido y cómo agregar un texto.
- [server-dev/README.md](server-dev/README.md) — guardas de código del server (hook), checklist de migración a Enhanced y auditoría de seguridad de resources.
- [astra-tx](../content/docs/astra-tx.md) — MCP del FXServer por Code Mode (`tools/astra-tx` del repo del server): consola en vivo con espera por patrón, resources, jugadores y cfg; backend managed o bridge `astra_mcp`.
- [mapas/README.md](mapas/README.md) — auditoría de MLOs del servidor (2026-11-16): portales sin flag, rooms, timecycles sin resolver, duplicados y carga de YMAPs por zona.
- [fixes-2026-11-16-v0.19.3/README.md](fixes-2026-11-16-v0.19.3/README.md) — correcciones de mapas por MLO, con su estado.
- [deploy/README.md](deploy/README.md) — pasos manuales en el VPS (DNS, cert, nginx, env) y operación del deploy blue/green. Arquitectura: [../ARCHITECTURE.md](../ARCHITECTURE.md).

## Qué resuelve

La documentación oficial de FiveM y sus natives:

- No permite búsqueda en lenguaje natural ("la nativa para dibujar una UI").
- Está solo en inglés.
- Está sobrecargada de información; cuesta leerla sin entender todo el código, o con TDA.
- No se puede adaptar al uso del equipo de Ad Astra.

## Herramientas actuales

| Herramienta                                               | Qué es                                      |
| --------------------------------------------------------- | ------------------------------------------- |
| [Astra](https://github.com/adastra-org/astra)             | Código fuente del servidor                  |
| [AstraMapper](https://github.com/adastra-org/astramapper) | Port de CodeWalker a Tauri v2               |
| [CodeWalker](https://github.com/adastra-org/CodeWalker)   | Fork con PRs propias                        |
| [AstraParser](https://github.com/adastra-org/astraparser) | Parseo de vehículos; luego mapeos, texturas |
| [Alchemist](https://docs.fivem.net/docs/alchemist/)       | Conversión GEN8 a GEN9 (Rockstar)           |

Herramientas del arranque del servidor (`tools/` del repo astra, lote 2026-12-11): [astra-boot](../content/docs/astra-boot.md) (tiempo de boot por resource y MCP Code Mode), [astra-sim](../content/docs/astra-sim.md) (carga simulada de cada resource, sin server), [astra-cfg](../content/docs/astra-cfg.md) (auditor de config para producción), [astra-audio](../content/docs/astra-audio.md) (wavepacks: diff contra vanilla y manifest limpio), [astra-artifacts](../content/docs/astra-artifacts.md) (updater de FXServer y txAdmin con análisis de riesgo), [instalador de vehículos](../content/docs/astra-vehicles-install.md) y [duplicados de vehículos](../content/docs/vehiculos-duplicados.md).

## Prioridades

1. MyChecklist + GitHub Projects para organización (como en WePanel).
2. Búsqueda semántica con Ask Ether (componente de WeKit).
3. i18n EN / ES.
4. Docs propias en Markdown: sandbox de código, estilo del DS de Astra, historial de cambios, referencias cruzadas.
5. Visualización de la evolución del proyecto (issues, commits, complejidad, burndown).
