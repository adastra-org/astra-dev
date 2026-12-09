import { describe, expect, test } from 'bun:test'
import { contentKeys } from './keys'

describe('contentKeys', () => {
  test('key comes from the content, not the position', () => {
    const a = [{ text: 'uno' }, { text: 'dos' }]
    const b = [{ text: 'dos' }, { text: 'uno' }]
    expect(contentKeys(a, (x) => x.text)).toEqual(['uno', 'dos'])
    // Al reordenar, cada ítem conserva su clave.
    expect(contentKeys(b, (x) => x.text)).toEqual(['dos', 'uno'])
  })

  test('exact duplicates get an occurrence suffix', () => {
    const items = [{ text: 'x' }, { text: 'x' }, { text: 'x' }]
    expect(contentKeys(items, (x) => x.text)).toEqual(['x', 'x~1', 'x~2'])
  })
})
