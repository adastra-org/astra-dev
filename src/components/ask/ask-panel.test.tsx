// El panel del chat abierto y vacío: encabezado con sus acciones y el campo de pregunta.
// Sin navegador: SSR a cadena; los efectos (foco, scroll) no corren acá.
import { afterEach, describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { t, type UiLang } from '@/lib/i18n'
import { askStore } from '@/lib/ask/store'
import { LangContext, type LangValue } from '@/lib/use-lang'
import { AskPanel } from './AskPanel'

const value = (lang: UiLang): LangValue => ({
  lang,
  setLang: () => {},
  tr: (key, vars) => t(lang, key, vars),
})

const html = (lang: UiLang = 'es') =>
  renderToString(
    <MemoryRouter>
      <LangContext.Provider value={value(lang)}>
        <AskPanel />
      </LangContext.Provider>
    </MemoryRouter>,
  )

describe('AskPanel', () => {
  afterEach(() => {
    askStore.close()
    askStore.reset()
  })

  test('abierto y sin turnos: encabezado completo y campo de pregunta', () => {
    askStore.open()
    const out = html()
    expect(out).toContain('<dialog')
    expect(out).toContain('aria-label="Ask Ether"')
    expect(out).toContain('aria-label="Abrir en página completa"')
    expect(out).toContain('href="/ask"')
    expect(out).toContain('aria-label="Cerrar Ask Ether"')
    expect(out).toContain('Haz una pregunta')
    // Sin conversación no hay botón de nueva conversación.
    expect(out).not.toContain('aria-label="Nueva conversación"')
  })

  test('cerrado no monta el cuerpo', () => {
    askStore.close()
    const out = html()
    expect(out).toContain('<dialog')
    expect(out).not.toContain('Haz una pregunta')
  })
})
