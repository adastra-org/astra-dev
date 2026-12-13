# Panel de Ask Ether (M3, v0.8.0)

Chat de solo lectura sobre la documentación, en el cliente. Consume `POST /chat` (SSE) del [server](../server/README.md) y se abre desde el botón **Preguntar a Ether** de la barra superior o desde la paleta Ctrl+K. Reglas visuales en [`DESIGN.md`](../../DESIGN.md#ask-ether-panel).

## Uso

| Acción             | Cómo                                                                                                     |
| ------------------ | -------------------------------------------------------------------------------------------------------- |
| Abrir              | Botón de la barra (icono bajo `md`, con texto desde `md`) o Ctrl+K y elegir "Preguntar a Ether"          |
| Preguntar          | Escribir y `Intro` (o el botón). `Mayús + Intro` es salto de línea. Un ejemplo del estado vacío envía    |
| Detener            | El botón se vuelve "Detener" mientras responde; conserva lo recibido                                     |
| Seguir una cita    | Clic en la ficha `[n]` del texto o en una fila de "Fuentes": va a la página y al encabezado              |
| Nueva conversación | Botón de la cabecera del panel                                                                           |
| Cerrar             | `Esc`, el fondo o la X. La conversación y el texto sin enviar se conservan; una respuesta en curso sigue |

Quién puede usarlo lo decide el server (`subscriber` o `staff`). Para quien no, el panel dice por qué en vez de fallar mudo (ver "Estados").

## Flujo

```
askStore.ask(pregunta)
  └─ streamChat ── POST /api/chat {question, history, memories?, style?} ─► eventos SSE
       meta → sources → delta* → done | error
  └─ applyEvent (puro) acumula en el Turn: texto, fuentes, citadas, rechazo, caché
  └─ AskPanel ── useSyncExternalStore ── pinta cada Turn (AnswerBody + Fuentes + avisos)
```

- El historial que se manda son los últimos 3 intercambios terminados bien (sin errores ni rechazos), recortados a 800 caracteres; el server vuelve a sanearlos.
- Una pregunta a la vez. Mientras responde, Intro y los ejemplos no envían.
- `/api` es nginx en producción y un proxy de Vite en desarrollo (`vite.config.ts`): mismo origen, misma cookie de sesión, sin CORS.

## Estados

| Estado                                     | Qué se ve                                                                                                             |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| Vacío                                      | Qué hace Ether, tres preguntas de ejemplo, qué se envía al modelo (DeepSeek) y qué guarda el server                   |
| Sin acceso (rol `public` conocido)         | Aviso con candado: es para suscriptores y staff; Ctrl+K sigue disponible. Un 401/403 al preguntar lo confirma         |
| Buscando                                   | "Buscando en la documentación…" con el icono pulsando (solo sin `prefers-reduced-motion`)                             |
| Respondiendo                               | El texto crece; el scroll sigue el final salvo que subas a leer                                                       |
| Terminada                                  | Texto + "Fuentes" (solo las citadas) + avisos                                                                         |
| Fuera de la documentación (`refused`)      | La frase de rechazo del server, una pista y un enlace a Documentación; sin fuentes                                    |
| `rate_limited`                             | "Hiciste demasiadas preguntas seguidas. Puedes volver a intentar en N s." y Reintentar (usa `Retry-After`)            |
| `budget_exceeded`                          | "Se alcanzó el límite diario… se restablece a las 00:00 UTC, en N h." Sin Reintentar                                  |
| `llm_unavailable`, red, corte, 5xx         | Qué pasó y Reintentar (reemplaza el turno fallido). Si el modelo falla a medias, el texto parcial se conserva         |
| `unauthenticated`, `subscription_required` | Mensaje de acceso, sin Reintentar                                                                                     |
| Avisos al pie de una respuesta             | Búsqueda por palabras clave (índice semántico no disponible), cortada por longitud, detenida, reutilizada de la caché |

Los mensajes están en `src/lib/ask/errors.ts` (texto del usuario; el del server es para logs).

## Seguridad del renderizado

La respuesta del modelo es texto no confiable (el server ya lo acota, esto es la segunda capa). `src/lib/ask/markdown.ts` convierte el Markdown en un árbol y React lo pinta como nodos:

- **Sin HTML crudo**: `<script>`, `<img onerror>` y demás salen como texto literal escapado. No se usa `dangerouslySetInnerHTML`.
- **Sin imágenes ni enlaces del modelo**: de `[texto](url)` solo queda el texto; de `![alt](url)` el alt. Nada se carga ni se abre.
- Las únicas ligas son las citas `[n]`, y apuntan a `source.path`, que arma el server a partir de lo recuperado. Un `[n]` fuera de las fuentes recibidas queda como texto.
- Se renderizan párrafos, énfasis, código en línea, bloques de código (con Copiar), listas, citas, tablas (con scroll horizontal propio) y títulos como negrita.

Probado en `src/lib/ask/ask.test.ts`.

## Memorias (v0.16.0)

En `/ask`, el rail tiene una sección **Memorias**: frases cortas ("responde corto", "uso Windows") que se mandan con cada pregunta como `memories` y el modelo usa para adaptar el tono y el nivel. Viven **solo en este navegador** (`localStorage`, clave `astra.ask.memories.v1`); el server no las guarda, no las cachea y no escribe su texto en ningún log. Plan, topes y privacidad: [chat/README.md](../chat/README.md#fase-3-memorias-del-usuario-v0160-rama-featchat-memories).

- Lógica en `src/lib/ask/memories.ts` (puro + `MemoryStore`, storage inyectable); UI en `src/components/ask/MemoriesPanel.tsx`.
- Topes: 12 memorias, 280 caracteres cada una, 2000 entre las activas. Solo viajan las activas.
- Si `localStorage` no está disponible (modo privado, bloqueado, cuota), las memorias siguen funcionando en memoria durante la sesión y el panel avisa que no se guardan.
- El medidor de contexto suma los tokens estimados de las memorias activas.
- Tests: `memories.test.ts`, `memories-panel.test.tsx`, y los casos de `memories` en `ask.test.ts` y `budget.test.ts`.

Las citas a **natives** (`kind: "native"`) enlazan a `/natives/<slug>` (páginas publicadas en M2, v0.7.0; el slug es el del importador, el mismo del índice del server). `NATIVE_PAGES_PUBLISHED` en `src/lib/ask/sources.ts` es el interruptor si hubiera que volver a texto plano.

Textos del panel en el diccionario (`ask.*` en `src/lib/i18n.ts`, ES y EN, ver [i18n/README.md](../i18n/README.md)); los mensajes de error pasan por `describeError(code, retryAfter, tr)`. El idioma de la respuesta lo decide el server: el de la pregunta.

## Menciones con `@` (v0.21.0)

Con `@` en el campo (al inicio o tras un espacio) se abre una lista de lo que se puede adjuntar a la próxima pregunta: **sesiones** (conversaciones de `/ask` guardadas en este navegador), **natives** y **issues** (solo staff; para el resto la sección no existe). Al elegir una opción se escribe `@etiqueta` en el texto y queda un chip arriba del campo, con una X para quitarla. Máximo 5 adjuntos por pregunta. La pregunta enviada muestra lo adjunto en solo lectura; reintentar, editar y reenviar lo reutilizan.

- **Sesiones**: cada conversación con respuestas terminadas se guarda sola en `localStorage` (clave `astra.ask.sessions.v1`, hasta 20 sesiones de 12 intercambios, mismo patrón que las memorias: si no se puede guardar, vive en memoria). Al mencionarla viaja un **resumen acotado** (los últimos intercambios que entran en 2000 caracteres), nunca la conversación entera. El medidor de contexto lo suma.
- **Natives e issues**: viaja el slug o el número; el server resuelve el contenido. Los issues pasan por el mismo permiso de staff que el resto del proyecto.
- **Teclado**: ↑ ↓ mueven, Intro o Tab eligen, Esc cierra la lista sin cerrar el panel. Es un combobox ARIA sobre el campo (`aria-activedescendant`); el foco no sale del campo.
- Contrato del server: [docs/server](../server/README.md#mentions-opcional-v0210).
- Lógica en `src/lib/ask/{mentions,sessions}.ts` (puro + `SessionStore`, storage inyectable); UI en `components/ask/{MentionPicker.tsx,useMentionOptions.ts}` y el campo de `Conversation.tsx`. Tests: `mentions.test.ts`, `sessions.test.ts`.

## Accesibilidad

- `<dialog>` modal nativo: foco atrapado, fondo inerte, `Esc` cierra, el foco vuelve a quien abrió. Tras seguir una cita el foco va a `#main`.
- Al abrir el foco queda en el campo. Campo con `aria-label`, botones con nombre, todos de 44 px.
- La conversación es una lista con nombre; un `role="status"` anuncia "Buscando…", "Ether está respondiendo", "Respuesta lista, N fuentes citadas" (no cada fragmento del stream). El error es un `role="alert"`.
- Las citas del texto tienen `aria-label="Fuente n: título"` (24 px como mínimo; la lista de fuentes da el objetivo de 44 px).
- Nunca solo color: los errores llevan icono y texto. Foco visible con el anillo del DS.
- `prefers-reduced-motion`: sin animación de entrada ni pulso.
- A 375 px el panel ocupa el ancho menos 16 px por lado; sin scroll horizontal de página (tablas y código scrollean dentro).

## Paleta Ctrl+K

Proveedor `ask-ether` (`permission: subscriber`): ver [cmdk/README.md](../cmdk/README.md#preguntar-a-ether-v080).

## Decisión: componentes propios

Se consultó el kit con `list_packages`: no hay un componente "Ask Ether" (paquetes: accounts, config, embed, gitview, orb, tokens, ui). `@wefaber/ui` ya se descartó para el palette ([cmdk/README.md](../cmdk/README.md#decisión-componentes-propios-no-wefaberui)) por las mismas razones (tokens de otro tema, bordes propios). El panel se construyó sobre `<dialog>` y los roles del DS de Ad Astra. Si WeKit publica el componente, el contrato de datos (`lib/ask`) no cambia: solo se reemplaza `components/ask`.

## Archivos

| Archivo                                    | Qué hace                                                                    |
| ------------------------------------------ | --------------------------------------------------------------------------- |
| `src/lib/ask/types.ts`                     | Contrato SSE, `AskError`                                                    |
| `src/lib/ask/sse.ts`                       | Parser incremental de SSE                                                   |
| `src/lib/ask/client.ts`                    | `streamChat`: `POST /api/chat`, errores previos al stream, cortes           |
| `src/lib/ask/store.ts`                     | Estado de la conversación fuera de React (`askStore`), historial, reintento |
| `src/lib/ask/errors.ts`                    | Mensajes por código de error                                                |
| `src/lib/ask/markdown.ts`                  | Markdown del modelo a árbol seguro                                          |
| `src/lib/ask/sources.ts`                   | Qué fuentes se listan y cuáles enlazan                                      |
| `src/lib/ask/quote.ts`                     | Citas de fragmentos: `makeQuote`, `composeQuestion`, topes                  |
| `src/lib/ask/palette.ts`                   | Proveedor de la paleta                                                      |
| `src/components/ask/useAnswerSelection.ts` | Selección dentro de una respuesta y barra "Citar en la pregunta"            |
| `src/components/ask/AskPanel.tsx`          | Diálogo, conversación, campo, estados (se carga al abrir por primera vez)   |
| `src/components/ask/AnswerBody.tsx`        | Árbol seguro a elementos de React, citas                                    |
| `src/components/ask/AskTrigger.tsx`        | Botón de la barra superior                                                  |
| `src/styles/ask.css`                       | Entrada del panel                                                           |

## Estado de verificación

| Qué                                                                                                | Estado                                                                                                                |
| -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Pregunta de punta a punta (UI, proxy, server, DeepSeek real, índice por palabras clave)            | Verificado en el navegador, escritorio y 375 px                                                                       |
| Citas como enlaces (ruta y ancla), rechazo, `rate_limited` con Reintentar, `subscription_required` | Verificado en el navegador (los errores con `fetch` simulado en la página)                                            |
| Caché: pregunta repetida sin modelo                                                                | Verificado en el navegador y en los logs del server                                                                   |
| Entrada desde la paleta Ctrl+K                                                                     | Verificado en el navegador                                                                                            |
| Parser SSE, cliente, store, Markdown seguro, errores, proveedor de la paleta                       | 31 tests (`bun test`)                                                                                                 |
| `budget_exceeded` y 401 en pantalla; lector de pantalla real                                       | Cubierto por tests de mensajes/estado; **no** probado en pantalla ni con un lector real                               |
| react-doctor                                                                                       | **No ejecutado**: `bunx react-doctor@latest` lo bloqueó el modo automático (descarga código externo). Correrlo a mano |
| Índice semántico con el embedder real y cuentas reales (viewer, suscriptores, staff)               | **No verificado**: solo existen en el VPS                                                                             |

## Página `/ask` (v0.15.0)

Misma conversación que el panel (`askStore`): transcript, composer y las acciones de cada pregunta (Editar, Reenviar) son los mismos componentes (`components/ask/Conversation.tsx`). El rail de la página muestra:

- **Contexto**: tokens del próximo envío (último uso informado por el server más el borrador estimado con `chars/3`) sobre `LLM_CONTEXT_WINDOW`. Avisa desde 80 % y al 100 %, con texto e icono.
- **Velocidad**: primer texto (ms) y tokens por segundo, medidos en el navegador de primer a último texto. Respuestas de caché no se miden.
- **Sesión**: preguntas y tokens enviados y recibidos.

Editar una pregunta corta la conversación en ese punto y la reenvía; Reenviar repite la pregunta. Sin endpoint nuevo: el historial que se manda es lo que queda antes del turno.

Lógica pura en `lib/ask/budget.ts` y `lib/ask/status.ts`; pruebas en `budget.test.ts`, `workspace.test.ts` y `components/ask/ask-page.test.tsx`.

## Memorias que guarda Ether (v0.19.8, #41)

- Ether puede proponer **guardar, cambiar o borrar** una memoria cuando dices una preferencia duradera ("respóndeme siempre corto"). Cada propuesta aparece como una tarjeta **"Ether quiere recordar: …"** con el texto (editable), **Guardar** y **Descartar**. Hasta que decides no se escribe nada.
- En Memorias, el interruptor **"Permitir que Ether recuerde sin preguntar"** (apagado por defecto) deja que guarde y cambie **sus propias** memorias sin preguntar. Borrar, o cambiar una que escribiste tú, siempre pregunta.
- Las que guardó Ether llevan una marca discreta "Ether" y se editan, desactivan o borran como cualquier otra (editarla la hace tuya). Mismos topes que las manuales (12, 280 caracteres, 2000 activos); si no entra, Ether lo ve como error y te lo dice. Máximo 3 propuestas por respuesta.
- Viven solo en este navegador. Archivos: `src/lib/ask/memory-tools.ts`, `memories.ts` (`source`, `auto`), `store.ts` (`decideMemory`), `src/components/ask/MemoryStep.tsx`. Tests: `memory-tools.test.ts`, `memory-flow.test.ts`, `memory-step.test.tsx`.

## Herramientas del chat (v0.19.0, fase 2)

> Bloqueado para merge hasta la revisión de seguridad humana de M4. Amenazas, controles y checklist: [chat/tools-security.md](../chat/tools-security.md). Protocolo y esquema: [chat/README.md](../chat/README.md#fase-2-herramientas-ejecutar-y-check-v0190-rama-featchat-tools-issue-40).

- **El modelo puede probar su propio código.** Si escribe `<herramienta nombre="ejecutar">` con Lua, el server corta su respuesta, el navegador lo corre en el sandbox de M4 y la respuesta continúa con el resultado. `check` revisa sin ejecutar (sintaxis, locales sin usar, globales que el sandbox no tiene). Máximo 3 herramientas por pregunta; el owner llega a 8 y el panel le pregunta si sigue ("Seguir").
- **Tarjeta por llamada**, en el lugar de la respuesta donde ocurrió: el código que mandó el modelo, y debajo el resultado (estado, salida, error con su línea, duración, aviso si se recortó). Todo se pinta como texto.
- **Botón Ejecutar manual**: cada bloque de código `lua` de una respuesta terminada tiene Ejecutar, Revisar y Formatear (el mismo `CodeBlock` de M4). Es una acción explícita del usuario: nada se ejecuta solo por que el modelo lo escribió en un bloque. Otros lenguajes no tienen botón. Mientras la respuesta se escribe no hay botones (el bloque puede estar a medias).
- **Detener** corta también la ejecución en curso (mata el worker del sandbox).
- Archivos: `src/lib/ask/tools.ts` (registro del cliente), `tool-result.ts` (esquema), `store.ts` (bucle de rondas, `Turn.tools`, `continueTurn`), `src/components/ask/ToolStep.tsx` (tarjeta), `Conversation.tsx` (`TurnBody`, `ContinuePrompt`).
- Tests: `chat-tools.test.ts` (esquema, registro, bucle con `fetch` simulado, golden compartido con el server), `tool-step.test.tsx`.

## Onboarding con Ether (v0.19.1)

La primera vez que se abre `/ask` aparece un diálogo de tres pasos (hola y nombre; tono y largo; color). Se puede saltar (botón, Esc o clic fuera: queda como visto con los valores por defecto) y rehacer desde **Personalizar a Ether** en el rail. Todo vive **solo en este navegador** (`localStorage`, clave `astra.ask.prefs.v1`); si no se puede guardar, funciona en memoria y el diálogo avisa.

- Al server viajan únicamente `tone` y `length`, como enums en `style` (ver [docs/server](../server/README.md)). El nombre (texto libre, hasta 40 caracteres) y el color no se envían.
- El color (`violet` de marca, `orchid`, `pink`, `mono`) se aplica con `data-chat-accent` en la página `/ask` y en el panel; el resto del sitio no cambia. Los presets están en `src/styles/ask.css` y su contraste (4.5:1 en Void y Dawn) lo mide `accent.test.ts`.
- Lógica en `src/lib/ask/prefs.ts` (enums, lectura defensiva, `PrefsStore`) y `onboarding.ts` (pasos y avance, portado de `eternum/lux`); UI en `OnboardingDialog.tsx` y `PersonalizePanel.tsx`.
- Voz con Cartesia: fuera de alcance (issue #42).

## Compartir una charla (v0.22.0)

Desde el rail de `/ask`, **Compartir** abre un diálogo que crea un enlace de solo lectura (`/ask/s/<token>`). El botón solo existe si el server tiene la función encendida (`shareConfig.enabled`). Modelo de amenazas, permisos y variables en [docs/server](../server/README.md#compartir-una-charla-v0220-issue-34); reglas visuales en [`DESIGN.md`](../../DESIGN.md#compartir-una-charla).

- **Qué se envía** (allow-list en `buildSharePayload`): por cada turno elegido, pregunta, respuesta y las fuentes citadas como `{n, slug, anchor}`. Nunca memorias, `<entorno>`, razonamiento, pasos, uso ni tiempos. Solo turnos terminados o detenidos con texto.
- **Memorias**: el cliente reemplaza por `[memoria]` las coincidencias literales de todas tus memorias guardadas y avisa cuántas fueron y si algún turno se generó con memorias activas. La pregunta es texto libre: la vista previa muestra exactamente lo que se envía y cada turno se puede desmarcar.
- **Quién ve**: `staff` por defecto (cuenta con rol de equipo); `public` cualquiera con el enlace, y pide marcar una confirmación. Por ahora solo staff y owner crean enlaces `public` (`shareConfig.publicAllowed`; el texto viene del cliente y un suscriptor podría publicar respuestas inventadas). **Vence** en 24 h, 7 días (por defecto) o 30 días.
- **Enlace**: se muestra una vez, con Copiar. "Mis enlaces" lista los activos y permite revocar (borra el contenido del server).
- **Lectura**: `SharedChat.tsx`. Banner fijo de captura sin verificar, autoría solo en `staff`, `noindex` y `no-referrer` por `<meta>`. Vencido, revocado o inexistente dan el mismo mensaje.

Lógica pura en `src/lib/ask/share.ts` (payload, enmascarado, cliente GraphQL); UI en `ShareDialog.tsx` y `pages/SharedChat.tsx`; pruebas en `share.test.ts` y `share-dialog.test.tsx`.

## Citar un fragmento (v0.20.0)

Al seleccionar texto dentro de una respuesta (página y panel) aparece la barra **Citar en la pregunta**. El fragmento queda como chip sobre el campo (máx. 2, se quita con la X) y viaja con la siguiente pregunta.

- **Fuentes del fragmento**: las citas `[n]` que contiene; si no tiene, las de su bloque (párrafo, ítem o fila). Esas fuentes reemplazan a las de la última respuesta en `sources` para ese seguimiento; sin ninguna, siguen las de la última respuesta.
- **Sin cambios en el server**: el texto se antepone a `question` como `«fragmento» (Título1; Título2)` y una línea en blanco. El fragmento se recorta a 160 caracteres, los títulos a 32 y 2 fuentes; lo que se recorta para respetar los 800 caracteres de `ASK_MAX_QUESTION` es lo escrito, nunca el prefijo (`questionRoom`).
- El turno enviado muestra el fragmento como bloque con sus fuentes (enlaces cuando son navegables). Editar y Reenviar conservan las citas; el historial las incluye.
- La barra es `position: fixed` y vive dentro del transcript, así funciona dentro del `<dialog>` modal. Se oculta al hacer scroll o al soltar la selección.
- Lógica pura y tests en `lib/ask/quote.ts` y `quote.test.ts`; selección en `useAnswerSelection.ts`; los atributos `data-ask-answer`, `data-block` y `data-cite` los pone `AnswerBody.tsx`.
