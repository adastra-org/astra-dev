// Claves de React derivadas del contenido, para listas sin un `id` propio (bloques de una
// respuesta, bloques de un doc, ítems de un checklist). Nunca el índice del array: si la lista
// se reordena o filtra, el índice reutiliza nodos con estado sobre datos equivocados. Los
// duplicados exactos reciben un sufijo de ocurrencia (`~1`, `~2`…), así la clave es única
// dentro de la lista y estable entre renders del mismo contenido.
export function contentKeys<T>(
  items: readonly T[],
  keyOf: (item: T) => string,
): string[] {
  const seen = new Map<string, number>()
  return items.map((item) => {
    const base = keyOf(item)
    const n = seen.get(base) ?? 0
    seen.set(base, n + 1)
    return n === 0 ? base : `${base}~${n}`
  })
}
