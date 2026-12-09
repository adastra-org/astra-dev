import { useEffect, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { BackToTop } from '@/components/doc/BackToTop'
import { DocHistory, DocRelations } from '@/components/doc/DocFooter'
import { DocSection } from '@/components/doc/DocSection'
import { DocSource } from '@/components/doc/DocSource'
import { PageHeader } from '@/components/doc/PageHeader'
import { Summary } from '@/components/doc/Summary'
import { TagList } from '@/components/doc/TagList'
import { TocInline, TocSide } from '@/components/doc/Toc'
import {
  OnlySpanishNote,
  TranslationNote,
} from '@/components/doc/TranslationNote'
import { docBySlug, docs, loadDocContent } from '@/lib/docs'
import type { DocContent, DocMeta } from '@/lib/docs/types'
import { displayDoc, resolveSlugs, type DocDisplay } from '@/lib/docs-query'
import { useInternalLinks } from '@/lib/internal-links'
import { wantedLang } from '@/lib/i18n'
import { useLang } from '@/lib/use-lang'
import { usePublishHeadings } from '@/lib/palette/headings'
import { useRevealHash } from '@/lib/reveal'
import { useTitle } from '@/lib/title'

export default function Doc() {
  const { slug = '' } = useParams()
  const meta = docBySlug(slug)
  // `key`: cada documento arranca con estado limpio (carga, scroll del índice).
  return meta ? (
    <DocView key={meta.slug} meta={meta} />
  ) : (
    <DocNotFound slug={slug} />
  )
}

function DocNotFound({ slug }: { slug: string }) {
  const { tr } = useLang()
  useTitle(tr('doc.notFound.title'))
  return (
    <>
      <PageHeader
        eyebrow={tr('notFound.eyebrow')}
        title={tr('doc.notFound.title')}
        lead={
          <>
            {tr('doc.notFound.lead')}{' '}
            <code className="text-code text-ink [overflow-wrap:anywhere]">
              {slug}
            </code>
            . {tr('doc.notFound.hint')}
          </>
        }
      />
      <Link to="/docs" className="text-label text-accent">
        {tr('doc.all')}
      </Link>
    </>
  )
}

type State = { content: DocContent } | { error: true } | null

/** Cuerpo mostrado: el del documento, o el de su traducción cuando se muestra en ese idioma. */
type DocBody = DocContent | NonNullable<DocContent['es']>

/** Carga el contenido del documento (un chunk). `null` mientras llega; error si falla. */
function useDocContent(slug: string): State {
  const [state, setState] = useState<State>(null)

  useEffect(() => {
    let live = true
    loadDocContent(slug)
      .then((content) => live && setState({ content }))
      .catch(() => live && setState({ error: true }))
    return () => {
      live = false
    }
  }, [slug])

  return state
}

function DocHeader({ meta, shown }: { meta: DocMeta; shown: DocDisplay }) {
  const { tr } = useLang()
  return (
    <PageHeader
      eyebrow={meta.origin ? tr('doc.eyebrowFivem') : tr('doc.eyebrow')}
      title={shown.title}
    >
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <TagList tags={meta.tags} />
        <span className="text-data text-ink-subtle uppercase">
          {tr('doc.since', { version: meta.since })}
        </span>
      </div>
    </PageHeader>
  )
}

/** Aviso de traducción: la nota con el flag si hay traducción; si solo está en español, avisa. */
function TranslationState({
  meta,
  shown,
  wanted,
}: {
  meta: DocMeta
  shown: DocDisplay
  wanted: ReturnType<typeof wantedLang>
}) {
  const translation = meta.translations?.es
  if (translation)
    return (
      <TranslationNote
        showing={shown.lang === meta.lang ? 'en' : 'es'}
        translated={translation.translated}
        to={`/docs/${meta.slug}`}
      />
    )
  return wanted === 'en' && meta.lang === 'es' ? <OnlySpanishNote /> : null
}

/** El cuerpo según la carga: secciones, error o "cargando". */
function DocArticleBody({
  meta,
  body,
  content,
  state,
}: {
  meta: DocMeta
  body: DocBody | null
  content: DocContent | null
  state: State
}) {
  const { tr } = useLang()
  if (body && content)
    return (
      <>
        <TocInline items={body.toc} />
        {body.sections.map((s) => (
          <DocSection key={s.id ?? 'intro'} section={s} />
        ))}
        <DocRelations
          related={resolveSlugs(docs, meta.related)}
          backlinks={resolveSlugs(docs, meta.backlinks)}
        />
        {meta.origin ? (
          <DocSource origin={meta.origin} />
        ) : (
          <DocHistory history={content.history} path={meta.path} />
        )}
      </>
    )
  if (state)
    return (
      <p className="text-body text-danger" role="alert">
        {tr('doc.loadError')}
      </p>
    )
  return (
    <p className="text-body-sm text-ink-muted" role="status">
      {tr('doc.loading')}
    </p>
  )
}

function DocView({ meta }: { meta: DocMeta }) {
  const [params] = useSearchParams()
  const { lang } = useLang()
  // Se muestra el idioma de la interfaz si hay traducción; `?lang=en|es` manda sobre el selector
  // (ver DESIGN, "Idioma").
  const wanted = wantedLang(params.get('lang'), lang)
  const shown = displayDoc(meta, wanted)
  useTitle(shown.title)
  const state = useDocContent(meta.slug)

  const content = state && 'content' in state ? state.content : null
  // Cuerpo en el idioma mostrado: la traducción trae el suyo (secciones e índice).
  const body =
    content && shown.lang !== meta.lang && content.es ? content.es : content
  useRevealHash(content !== null)
  usePublishHeadings(body ? body.toc : null)

  const articleRef = useRef<HTMLElement>(null)
  useInternalLinks(articleRef)

  return (
    <div className="xl:grid xl:grid-cols-[minmax(0,44rem)_13rem] xl:gap-8">
      <article
        ref={articleRef}
        lang={shown.lang}
        className="flex min-w-0 flex-col gap-6"
      >
        <DocHeader meta={meta} shown={shown} />
        <TranslationState meta={meta} shown={shown} wanted={wanted} />
        <Summary>{shown.summary}</Summary>
        <DocArticleBody
          meta={meta}
          body={body}
          content={content}
          state={state}
        />
      </article>
      {body && <TocSide items={body.toc} />}
      <BackToTop />
    </div>
  )
}
