// Doc y Native antes de cargar: el 404 de un slug desconocido y el "cargando" de uno real.
// Sin navegador: SSR a cadena (los efectos de carga no corren); los loaders de test rechazan.
import { describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { docs } from '@/lib/docs'
import { t, type UiLang } from '@/lib/i18n'
import { LangContext, type LangValue } from '@/lib/use-lang'
import Doc from './Doc'
import Native from './Native'

const value = (lang: UiLang): LangValue => ({
  lang,
  setLang: () => {},
  tr: (key, vars) => t(lang, key, vars),
})

const render = (path: string, node: React.ReactNode, lang: UiLang = 'es') =>
  renderToString(
    <LangContext.Provider value={value(lang)}>
      <MemoryRouter initialEntries={[path]}>{node}</MemoryRouter>
    </LangContext.Provider>,
  )

const docPage = (
  <Routes>
    <Route path="/docs/:slug" element={<Doc />} />
  </Routes>
)
const nativePage = (
  <Routes>
    <Route path="/natives/:slug" element={<Native />} />
  </Routes>
)

describe('Doc', () => {
  test('un slug desconocido muestra el 404 con el slug pedido', () => {
    const out = render('/docs/no-existe-xyz', docPage)
    expect(out).toContain('Documento no encontrado')
    expect(out).toContain('no-existe-xyz')
    expect(out).toContain('href="/docs"')
  })

  test('un slug real arranca cargando (el contenido llega por efecto)', () => {
    const slug = docs[0]?.slug
    expect(slug).toBeTruthy()
    const out = render(`/docs/${slug}`, docPage)
    expect(out).toContain('Cargando documento…')
  })
})

describe('Native', () => {
  test('antes de cargar muestra el estado de carga', () => {
    const out = render('/natives/alguna-native', nativePage)
    expect(out).toContain('Cargando native…')
  })
})
