import { Fragment, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { CodeBlock } from '@/components/doc/CodeBlock'
import { parseAnswer, type Block, type Inline } from '@/lib/ask/markdown'
import { contentKeys } from '@/lib/keys'
import { isLinkable } from '@/lib/ask/sources'
import type { AskSource } from '@/lib/ask/types'

interface Props {
  text: string
  sources: readonly AskSource[]
  /** Se llamó a un enlace de cita: el panel se cierra y el foco va al contenido. */
  onNavigate: () => void
}

/**
 * Respuesta del modelo como nodos de React: sin HTML crudo, imágenes ni enlaces del modelo
 * (`lib/ask/markdown.ts`). Las citas `[n]` enlazan a las fuentes del server.
 */
export function AnswerBody({ text, sources, onNavigate }: Props) {
  const blocks = parseAnswer(text, sources.length)
  const keys = contentKeys(blocks, (b) => JSON.stringify(b))
  return (
    <div data-ask-answer="" className="flex min-w-0 flex-col gap-3">
      {blocks.map((b, i) => (
        <BlockView
          key={keys[i]}
          block={b}
          sources={sources}
          onNavigate={onNavigate}
        />
      ))}
    </div>
  )
}

function BlockView({
  block,
  sources,
  onNavigate,
}: {
  block: Block
  sources: readonly AskSource[]
  onNavigate: () => void
}): ReactNode {
  switch (block.kind) {
    case 'p':
      return (
        <p data-block="" className="text-body text-ink">
          <Inlines
            items={block.children}
            sources={sources}
            onNavigate={onNavigate}
          />
        </p>
      )
    case 'code':
      return <CodeBlock code={block.text} lang={block.lang || undefined} bare />
    case 'list': {
      const Tag = block.ordered ? 'ol' : 'ul'
      const itemKeys = contentKeys(block.items, (x) => JSON.stringify(x))
      const innerKeys = block.items.map((item) =>
        contentKeys(item, (x) => JSON.stringify(x)),
      )
      return (
        <Tag
          className={[
            'text-body text-ink flex flex-col gap-1 pl-5',
            block.ordered ? 'list-decimal' : 'list-disc',
          ].join(' ')}
        >
          {block.items.map((item, i) => (
            <li key={itemKeys[i]} data-block="" className="pl-1">
              {item.map((b, j) => (
                <Fragment key={innerKeys[i]![j]}>
                  {b.kind === 'p' ? (
                    <Inlines
                      items={b.children}
                      sources={sources}
                      onNavigate={onNavigate}
                    />
                  ) : (
                    <BlockView
                      block={b}
                      sources={sources}
                      onNavigate={onNavigate}
                    />
                  )}
                </Fragment>
              ))}
            </li>
          ))}
        </Tag>
      )
    }
    case 'table': {
      const headKeys = contentKeys(block.head, (c) => JSON.stringify(c))
      const rowKeys = contentKeys(block.rows, (r) => JSON.stringify(r))
      const cellKeys = block.rows.map((r) =>
        contentKeys(r, (c) => JSON.stringify(c)),
      )
      return (
        <div
          className="bg-surface-sunken max-w-full overflow-x-auto rounded-md"
          tabIndex={0}
        >
          <table className="text-body-sm w-full border-collapse text-left">
            <thead>
              <tr>
                {block.head.map((c, i) => (
                  <th
                    key={headKeys[i]}
                    scope="col"
                    className="text-label text-ink px-3 py-2 align-top"
                  >
                    <Inlines
                      items={c}
                      sources={sources}
                      onNavigate={onNavigate}
                    />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((r, i) => (
                <tr key={rowKeys[i]} data-block="">
                  {r.map((c, j) => (
                    <td
                      key={cellKeys[i]![j]}
                      className="text-ink-muted px-3 py-2 align-top"
                    >
                      <Inlines
                        items={c}
                        sources={sources}
                        onNavigate={onNavigate}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    }
    case 'quote': {
      const keys = contentKeys(block.children, (b) => JSON.stringify(b))
      return (
        <div className="bg-surface-sunken text-ink-muted flex flex-col gap-2 rounded-md px-4 py-2">
          {block.children.map((b, i) => (
            <BlockView
              key={keys[i]}
              block={b}
              sources={sources}
              onNavigate={onNavigate}
            />
          ))}
        </div>
      )
    }
  }
}

function Inlines({
  items,
  sources,
  onNavigate,
}: {
  items: readonly Inline[]
  sources: readonly AskSource[]
  onNavigate: () => void
}) {
  const keys = contentKeys(items, (it) => JSON.stringify(it))
  return items.map((it, i) => {
    const key = keys[i]
    switch (it.kind) {
      case 'text':
        return <Fragment key={key}>{it.text}</Fragment>
      case 'code':
        return (
          <code
            key={key}
            className={[
              'text-code bg-surface-sunken rounded-sm px-1.5 py-0.5',
              // Solo un token largo y sin espacios puede partirse (DESIGN.md, "Wrapping").
              it.text.length > 36 && !/s/.test(it.text)
                ? '[overflow-wrap:anywhere]'
                : 'whitespace-nowrap',
            ].join(' ')}
          >
            {it.text}
          </code>
        )
      case 'strong':
        return (
          <strong key={key} className="font-semibold">
            <Inlines
              items={it.children}
              sources={sources}
              onNavigate={onNavigate}
            />
          </strong>
        )
      case 'em':
        return (
          <em key={key}>
            <Inlines
              items={it.children}
              sources={sources}
              onNavigate={onNavigate}
            />
          </em>
        )
      case 'br':
        return <br key={key} />
      case 'cite':
        return (
          <Cite
            key={key}
            source={sources[it.n - 1]}
            n={it.n}
            onNavigate={onNavigate}
          />
        )
    }
  })
}

const CITE =
  'text-data text-ink-muted bg-surface-sunken mx-0.5 inline-grid h-6 min-w-6 place-items-center rounded-sm px-1.5 align-baseline'

function Cite({
  source,
  n,
  onNavigate,
}: {
  source: AskSource | undefined
  n: number
  onNavigate: () => void
}) {
  if (!source)
    return (
      <span data-cite={n} className={CITE}>
        {n}
      </span>
    )
  const label = `Fuente ${n}: ${source.title}`
  if (!isLinkable(source))
    return (
      <span
        data-cite={n}
        className={CITE}
        title={label}
        role="img"
        aria-label={label}
      >
        {n}
      </span>
    )
  return (
    <Link
      to={source.path}
      data-cite={n}
      onClick={onNavigate}
      aria-label={label}
      title={label}
      className={`${CITE} hover:bg-surface-overlay hover:text-ink`}
    >
      {n}
    </Link>
  )
}
