import { contentKeys } from '@/lib/keys'
import type { Block, Section } from '@/lib/docs/types'
import { CodeBlock } from './CodeBlock'
import { Collapsible } from './Collapsible'
import { useLang } from '@/lib/use-lang'

/** Hash corto y determinista del contenido del bloque: clave estable sin reusar el índice. */
function blockKey(b: Block): string {
  const s = b.type === 'code' ? `${b.lang}:${b.code}` : b.html
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0
  return `${b.type}:${h.toString(36)}`
}

function Blocks({ blocks }: { blocks: Block[] }) {
  const keys = contentKeys(blocks, blockKey)
  return blocks.map((b, i) =>
    b.type === 'code' ? (
      <CodeBlock
        key={keys[i]}
        code={b.code}
        lang={b.lang || undefined}
        html={b.html}
        runnable={b.runnable}
      />
    ) : (
      // HTML generado en build desde Markdown del repo (HTML crudo escapado).
      <div
        key={keys[i]}
        className="doc-prose"
        dangerouslySetInnerHTML={{ __html: b.html }}
      />
    ),
  )
}

/**
 * Una sección del doc. La introducción va sin título; las secciones cortas, abiertas; las largas,
 * plegadas (`collapsible`, decidido en el build). "Ejemplo mínimo" nunca se pliega.
 */
export function DocSection({ section }: { section: Section }) {
  const { id, title, kind, collapsible, blocks } = section
  const { tr } = useLang()

  if (kind === 'intro' || !id || !title)
    return (
      <div className="flex flex-col gap-4">
        <Blocks blocks={blocks} />
      </div>
    )

  if (collapsible)
    return (
      <Collapsible title={title} headingId={id}>
        <Blocks blocks={blocks} />
      </Collapsible>
    )

  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="text-h3 scroll-mt-20 [text-wrap:balance]">
        {title}
        <a
          className="anchor"
          href={`#${id}`}
          aria-label={tr('doc.anchor', { title })}
        >
          #
        </a>
      </h2>
      <Blocks blocks={blocks} />
    </section>
  )
}
