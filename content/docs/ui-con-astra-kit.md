---
title: UI para NUI con astra-kit
summary: Paquetes @adastrarp/tokens, @adastrarp/nui y @adastrarp/ui para construir NUI con el sistema de diseño de Ad Astra, su modo Glass y las reglas de rendimiento del CEF.
tags: [herramientas, ui]
related: [astra-debug, sistema-de-diseno]
since: 0.23.0
---

astra-kit es el monorepo de UI reutilizable para las NUI del servidor: tokens del sistema de diseño, un bridge tipado entre React y Lua, y primitivas visuales. Publica su código fuente sin paso de build bajo el scope `@adastrarp`. El repo es [adastra-org/astra-kit](https://github.com/adastra-org/astra-kit).

## Ejemplo mínimo

```bash
bun add @adastrarp/tokens @adastrarp/nui @adastrarp/ui react react-dom motion tailwindcss
```

```css
@import 'tailwindcss';
@import '@adastrarp/tokens/theme.css';
@import '@adastrarp/ui/styles.css';
```

```tsx
import { useNuiVisibility } from '@adastrarp/nui'
import { Panel, Button, Reveal } from '@adastrarp/ui'

export function App() {
  const visible = useNuiVisibility()
  return (
    <Reveal open={visible}>
      <Panel
        title="Inventario"
        glass="fake"
        actions={<Button>Cerrar</Button>}
      />
    </Reveal>
  )
}
```

La NUI es transparente sobre el juego: `html, body { background: transparent }`.

## Paquetes

- `@adastrarp/tokens`: tokens del DS para Tailwind v4 (Void oscuro por defecto y Dawn claro), roles de color, utilidades tipográficas y fuentes self-hosted.
- `@adastrarp/nui`: `fetchNui` para llamar callbacks de Lua, `useNuiEvent` para escuchar mensajes, `useNuiVisibility` para abrir y cerrar, `debugData` y `mockNui` fuera del juego, y el blur del mundo.
- `@adastrarp/ui`: primitivas (`Glass`, `Surface`, `Panel`, `Reveal`, `Button`, `IconButton`, `Chip`, `Kbd`, `Field`) y el motor goo para el sistema de pills.

## Glass y el blur del mundo

La NUI de FiveM es una página CEF transparente compuesta encima del frame del juego (Chromium 144 en modo OSR): el mundo no está en el DOM, así que `backdrop-filter` solo difumina lo que haya detrás dentro de la página y nunca el mundo. Por eso `Glass` tiene dos modos:

- `fake` (por defecto): tinte translúcido, sheen, borde e inset de luz, sin `backdrop-filter`.
- `backdrop` (opt-in): `backdrop-filter` real, solo útil sobre contenido DOM.

El blur del mundo lo hace Lua con `TriggerScreenblurFadeIn` y `TriggerScreenblurFadeOut`; `useScreenBlur` de `@adastrarp/nui` llama al callback solo cuando el estado cambia. Para menús modales, la combinación pensada es `fake` más ese blur. Nada de esto está verificado dentro del juego todavía: hay una checklist en el repo (`docs/in-game-checklist.md` de astra-kit).

## Reglas de rendimiento de NUI

Cada NUI propia corre en su propio iframe con su propio heap, así que el costo se multiplica por resource abierto. Las reglas que fijan los paquetes y el [inspector `astra-debug`](/docs/astra-debug):

- La UI cerrada se desmonta, no se esconde: nada de renders en reposo ni `requestAnimationFrame` sin cambios.
- Los mensajes de Lua a NUI salen solo cuando el estado cambia; un HUD se actualiza a 4–10 Hz como máximo, nunca por frame.
- El estado se serializa y se compara antes de enviar; si no cambió, no se manda.

## Estado

Versión 0.1.0 de cada paquete, todavía sin publicación confirmada en npm y sin verificación en juego de Glass ni del bridge. La migración de las NUI propias del servidor a estos paquetes va de a una, midiendo `resmon` antes y después.
