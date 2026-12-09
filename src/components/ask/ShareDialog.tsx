import { Check, Copy, Link2, Share2, Trash2, TriangleAlert } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { describeAskError, type ErrorView } from '@/lib/ask/errors'
import {
  buildSharePayload,
  createShare,
  defaultSelection,
  listMyShares,
  revokeShare,
  shareableTurns,
  SHARE_TTL_CHOICES,
  shareUrl,
  type ShareAudience,
  type ShareConfig,
  type SharePayloadTurn,
  type ShareSummary,
} from '@/lib/ask/share'
import type { Turn } from '@/lib/ask/store'
import { AskError } from '@/lib/ask/types'
import { contentKeys } from '@/lib/keys'
import type { MessageKey } from '@/lib/i18n'
import { useLang } from '@/lib/use-lang'
import { Choice } from './OnboardingDialog'

const BTN =
  'text-label inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-4 md:min-h-8 disabled:opacity-50'

type Phase = 'idle' | 'creating' | 'done'

const short = (s: string, n = 70) => {
  const one = s.replace(/\s+/g, ' ').trim()
  return one.length > n ? `${one.slice(0, n - 1)}…` : one
}

const fmtDate = (lang: string, iso: string) =>
  new Date(iso).toLocaleDateString(lang, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })

/**
 * Compartir una charla (issue #34). `<dialog>` modal nativo, como el onboarding. El cuerpo se
 * monta solo con `open` (`ShareBody`): su estado nace limpio en cada apertura, sin efecto de
 * reseteo. Contrato en docs/server/README.md.
 */
export function ShareDialog({
  open,
  onClose,
  turns,
  memories,
  config,
}: {
  open: boolean
  onClose: () => void
  turns: readonly Turn[]
  /** Textos de las memorias de este navegador: se tapan si aparecen literales. */
  memories: readonly string[]
  config: ShareConfig
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const uid = useId()

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    else if (!open && d.open) d.close()
  }, [open])

  // Clic en el fondo: cae sobre el propio `<dialog>`.
  useEffect(() => {
    const d = ref.current
    if (!d) return
    const onBackdrop = (e: MouseEvent) => {
      if (e.target === d) onClose()
    }
    d.addEventListener('click', onBackdrop)
    return () => d.removeEventListener('click', onBackdrop)
  })

  return (
    <dialog
      ref={ref}
      aria-labelledby={`${uid}-title`}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClose={() => {
        if (open) onClose()
      }}
      className="bg-surface-raised text-ink border-border shadow-card backdrop:bg-brand-dark/70 m-auto max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-xl flex-col overflow-hidden rounded-lg border p-0 open:flex"
    >
      {open && (
        <ShareBody
          uid={uid}
          turns={turns}
          memories={memories}
          config={config}
          onClose={onClose}
        />
      )}
    </dialog>
  )
}

/** Cuerpo del diálogo: existe solo mientras está abierto, así que el estado inicial es el reseteo. */
function ShareBody({
  uid,
  turns,
  memories,
  config,
  onClose,
}: {
  uid: string
  turns: readonly Turn[]
  memories: readonly string[]
  config: ShareConfig
  onClose: () => void
}) {
  const { tr } = useLang()
  const titleRef = useRef<HTMLHeadingElement>(null)
  const ttls = SHARE_TTL_CHOICES.filter((h) => h <= config.maxTtlHours)
  const initialTtl = ttls.includes(config.defaultTtlHours)
    ? config.defaultTtlHours
    : (ttls.at(-1) ?? config.defaultTtlHours)

  const [include, setInclude] = useState<ReadonlySet<number>>(() =>
    defaultSelection(turns, config.maxTurns),
  )
  const [audience, setAudience] = useState<ShareAudience>('staff')
  const [confirmed, setConfirmed] = useState(false)
  const [ttl, setTtl] = useState(initialTtl)
  const [phase, setPhase] = useState<Phase>('idle')
  const [error, setError] = useState<ErrorView | null>(null)
  const [result, setResult] = useState<{
    url: string
    expiresAt: string
  } | null>(null)
  const [copied, setCopied] = useState(false)
  const [mine, setMine] = useState<ShareSummary[] | null>(null)
  const [notice, setNotice] = useState('')

  const eligible = shareableTurns(turns)
  // Sin useMemo a mano: el React Compiler memoiza este cuerpo; el objeto de opciones nuevo en
  // cada render solo invalidaría la memoización manual.
  const built = buildSharePayload(turns, { include, memories })
  // `built.turns` sigue el orden de los elegibles incluidos: la clave es el `id` del turno.
  const includedIds = eligible.filter((t) => include.has(t.id)).map((t) => t.id)
  const contentPreviewKeys = contentKeys(
    built.turns,
    (t) => `${t.question}\n${t.text}`,
  )
  const previewKeys = built.turns.map((_t, i) =>
    includedIds[i] !== undefined
      ? `turn-${includedIds[i]}`
      : contentPreviewKeys[i]!,
  )
  const overMax = include.size > config.maxTurns
  const canCreate =
    phase === 'idle' &&
    built.turns.length > 0 &&
    !overMax &&
    !built.tooLong &&
    (audience === 'staff' || confirmed)

  const loadMine = () =>
    listMyShares()
      .then(setMine)
      .catch(() => setMine([]))

  useEffect(() => {
    let live = true
    listMyShares()
      .then((m) => {
        if (live) setMine(m)
      })
      .catch(() => {
        if (live) setMine([])
      })
    return () => {
      live = false
    }
  }, [])

  const toggle = (id: number) =>
    setInclude((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const create = async () => {
    if (!canCreate) return
    setPhase('creating')
    setError(null)
    try {
      const made = await createShare({
        turns: built.turns,
        audience,
        ttlHours: ttl,
      })
      setResult({
        url: shareUrl(made.token, window.location.origin),
        expiresAt: made.expiresAt,
      })
      setPhase('done')
      void loadMine()
      queueMicrotask(() => titleRef.current?.focus())
    } catch (e) {
      setPhase('idle')
      setError(
        describeAskError(
          e instanceof AskError ? e : new AskError('internal', String(e)),
          tr,
        ),
      )
    }
  }

  const copy = async () => {
    if (!result) return
    try {
      await navigator.clipboard.writeText(result.url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Sin permiso del portapapeles: el campo queda seleccionado para copiar a mano.
      document.getElementById(`${uid}-url`)?.focus()
    }
  }

  const revoke = async (id: string) => {
    try {
      await revokeShare(id)
      setNotice(tr('share.revoked'))
      setMine((m) => (m ? m.filter((s) => s.id !== id) : m))
    } catch (e) {
      setNotice('')
      setError(
        describeAskError(
          e instanceof AskError ? e : new AskError('internal', String(e)),
          tr,
        ),
      )
    }
  }

  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-4 py-4 md:px-6">
        <ShareHeader uid={uid} done={phase === 'done'} titleRef={titleRef} />

        {phase === 'done' && result ? (
          <ShareResult
            uid={uid}
            url={result.url}
            expiresAt={result.expiresAt}
            copied={copied}
            onCopy={() => void copy()}
          />
        ) : (
          <>
            <TurnPicker
              eligible={eligible}
              include={include}
              onToggle={toggle}
              none={built.turns.length === 0}
              overMax={overMax}
              maxTurns={config.maxTurns}
            />

            <SharePreview turns={built.turns} keys={previewKeys} />

            {built.scrubbed > 0 && (
              <Note>{tr('share.scrubbed', { n: built.scrubbed })}</Note>
            )}
            {built.withMemories && <Note>{tr('share.memoriesWarn')}</Note>}
            {built.tooLong && <Note>{tr('share.tooLong')}</Note>}

            <AudienceAndTtl
              uid={uid}
              config={config}
              audience={audience}
              confirmed={confirmed}
              ttl={ttl}
              ttls={ttls}
              onAudience={(v) => {
                setAudience(v)
                setConfirmed(false)
              }}
              onConfirmed={setConfirmed}
              onTtl={setTtl}
            />
          </>
        )}

        {error && <ErrorAlert error={error} />}

        <MyShares
          mine={mine}
          notice={notice}
          onRevoke={(id) => void revoke(id)}
        />
      </div>

      <div className="border-border flex flex-col-reverse gap-2 border-t px-4 py-3 sm:flex-row sm:justify-end md:px-6">
        <button
          type="button"
          onClick={onClose}
          className={`${BTN} text-ink bg-surface-overlay hover:bg-surface-sunken`}
        >
          {tr('share.close')}
        </button>
        {phase !== 'done' && (
          <button
            type="button"
            disabled={!canCreate}
            onClick={() => void create()}
            className={`${BTN} bg-accent-fill text-on-accent hover:bg-accent-fill-hover`}
          >
            {phase === 'creating' ? tr('share.creating') : tr('share.create')}
          </button>
        )}
      </div>
    </>
  )
}

function ShareHeader({
  uid,
  done,
  titleRef,
}: {
  uid: string
  done: boolean
  titleRef: RefObject<HTMLHeadingElement | null>
}) {
  const { tr } = useLang()
  return (
    <div className="flex items-start gap-3">
      <span
        aria-hidden="true"
        className="bg-surface-sunken text-accent flex size-10 shrink-0 items-center justify-center rounded-md"
      >
        {done ? <Link2 className="size-5" /> : <Share2 className="size-5" />}
      </span>
      <div className="min-w-0">
        <h2
          id={`${uid}-title`}
          ref={titleRef}
          tabIndex={-1}
          className="text-h4 outline-none"
        >
          {done ? tr('share.done.title') : tr('share.title')}
        </h2>
        <p className="text-body-sm text-ink-muted mt-1">
          {done ? tr('share.done.hint') : tr('share.lead')}
        </p>
      </div>
    </div>
  )
}

/** El enlace creado, tal como se entrega (una sola vez: el server guarda solo su hash). */
function ShareResult({
  uid,
  url,
  expiresAt,
  copied,
  onCopy,
}: {
  uid: string
  url: string
  expiresAt: string
  copied: boolean
  onCopy: () => void
}) {
  const { tr, lang } = useLang()
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={`${uid}-url`} className="text-label">
        {tr('share.url.label')}
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          id={`${uid}-url`}
          type="text"
          readOnly
          value={url}
          onFocus={(e) => e.currentTarget.select()}
          className="text-data text-ink bg-surface-sunken focus-visible:outline-focus min-h-11 min-w-0 flex-1 rounded-md px-3 outline-offset-0 focus-visible:outline-2 md:min-h-9"
        />
        <button
          type="button"
          onClick={onCopy}
          className={`${BTN} bg-accent-fill text-on-accent hover:bg-accent-fill-hover`}
        >
          {copied ? (
            <Check className="size-4" aria-hidden="true" />
          ) : (
            <Copy className="size-4" aria-hidden="true" />
          )}
          {copied ? tr('share.copied') : tr('share.copy')}
        </button>
      </div>
      <p role="status" className="text-caption text-ink-muted">
        {tr('share.view.expires', { date: fmtDate(lang, expiresAt) })}
        <span className="sr-only">
          {copied ? ` ${tr('share.copied')}` : ''}
        </span>
      </p>
    </div>
  )
}

function TurnPicker({
  eligible,
  include,
  onToggle,
  none,
  overMax,
  maxTurns,
}: {
  eligible: readonly Turn[]
  include: ReadonlySet<number>
  onToggle: (id: number) => void
  none: boolean
  overMax: boolean
  maxTurns: number
}) {
  const { tr } = useLang()
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-label mb-2">{tr('share.turns.legend')}</legend>
      {eligible.map((t, i) => {
        const on = include.has(t.id)
        return (
          <label
            key={t.id}
            className="has-[:focus-visible]:outline-focus flex min-h-11 cursor-pointer items-start gap-3 rounded-md px-1 py-2 has-[:focus-visible]:outline-2"
          >
            <input
              type="checkbox"
              checked={on}
              onChange={() => onToggle(t.id)}
              className="sr-only"
            />
            <span
              aria-hidden="true"
              className={`${on ? 'bg-accent-fill text-on-accent' : 'border-border-strong border'} mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-sm`}
            >
              {on && <Check className="size-3.5" />}
            </span>
            <span className="text-body-sm min-w-0 break-words">
              {tr('share.turns.item', {
                n: i + 1,
                q: short(t.question),
              })}
            </span>
          </label>
        )
      })}
      {none && (
        <p className="text-body-sm text-ink-muted">{tr('share.turns.none')}</p>
      )}
      {overMax && (
        <p className="text-body-sm text-danger">
          {tr('share.turns.max', { n: maxTurns })}
        </p>
      )}
    </fieldset>
  )
}

/** El texto exacto que se enviaría, con las memorias ya enmascaradas. */
function SharePreview({
  turns,
  keys,
}: {
  turns: readonly SharePayloadTurn[]
  keys: readonly string[]
}) {
  const { tr } = useLang()
  return (
    <details className="bg-surface-sunken rounded-md">
      <summary className="text-label min-h-11 cursor-pointer px-3 py-3 md:min-h-8 md:py-1.5">
        {tr('share.preview')}
      </summary>
      <div className="flex max-h-64 flex-col gap-3 overflow-y-auto px-3 pb-3">
        {turns.map((t, i) => (
          <div key={keys[i]} className="flex flex-col gap-1">
            <p className="text-eyebrow">{tr('share.preview.question')}</p>
            <p className="text-body-sm break-words whitespace-pre-wrap">
              {t.question}
            </p>
            <p className="text-eyebrow">{tr('share.preview.answer')}</p>
            <p className="text-body-sm text-ink-muted break-words whitespace-pre-wrap">
              {t.text}
            </p>
          </div>
        ))}
      </div>
    </details>
  )
}

function AudienceAndTtl({
  uid,
  config,
  audience,
  confirmed,
  ttl,
  ttls,
  onAudience,
  onConfirmed,
  onTtl,
}: {
  uid: string
  config: ShareConfig
  audience: ShareAudience
  confirmed: boolean
  ttl: number
  ttls: readonly number[]
  onAudience: (v: ShareAudience) => void
  onConfirmed: (v: boolean) => void
  onTtl: (v: number) => void
}) {
  const { tr } = useLang()
  return (
    <>
      {config.publicAllowed && (
        <Choice
          name={`${uid}-audience`}
          legend={tr('share.audience.legend')}
          value={audience}
          options={(['staff', 'public'] as const).map((v) => ({
            value: v,
            label: tr(`share.audience.${v}` as MessageKey),
            desc: tr(`share.audience.${v}.desc` as MessageKey),
          }))}
          onChange={onAudience}
        />
      )}

      {config.publicAllowed && audience === 'public' && (
        <label className="has-[:focus-visible]:outline-focus flex min-h-11 cursor-pointer items-start gap-3 rounded-md px-1 py-2 has-[:focus-visible]:outline-2">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => onConfirmed(e.target.checked)}
            className="sr-only"
          />
          <span
            aria-hidden="true"
            className={`${confirmed ? 'bg-accent-fill text-on-accent' : 'border-border-strong border'} mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-sm`}
          >
            {confirmed && <Check className="size-3.5" />}
          </span>
          <span className="text-body-sm">{tr('share.audience.confirm')}</span>
        </label>
      )}

      {ttls.length > 1 && (
        <Choice
          name={`${uid}-ttl`}
          legend={tr('share.ttl.legend')}
          value={String(ttl)}
          options={ttls.map((h) => ({
            value: String(h),
            label: tr(`share.ttl.${h}` as MessageKey),
            desc: '',
          }))}
          onChange={(v) => onTtl(Number(v))}
        />
      )}
    </>
  )
}

function ErrorAlert({ error }: { error: ErrorView }) {
  return (
    <div role="alert" className="text-body-sm flex gap-2">
      <TriangleAlert
        className="text-danger mt-0.5 size-4 shrink-0"
        aria-hidden="true"
      />
      <div className="min-w-0">
        <p className="text-ink">{error.title}</p>
        {error.hint && <p className="text-ink-muted">{error.hint}</p>}
      </div>
    </div>
  )
}

function MyShares({
  mine,
  notice,
  onRevoke,
}: {
  mine: ShareSummary[] | null
  notice: string
  onRevoke: (id: string) => void
}) {
  const { tr, lang } = useLang()
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-eyebrow">{tr('share.mine')}</h3>
      {mine === null ? (
        <p className="text-body-sm text-ink-muted">
          {tr('share.mine.loading')}
        </p>
      ) : mine.length === 0 ? (
        <p className="text-body-sm text-ink-muted">{tr('share.mine.empty')}</p>
      ) : (
        <ul className="flex flex-col">
          {mine.map((s) => (
            <li
              key={s.id}
              className="flex items-center justify-between gap-3 py-1"
            >
              <span className="text-body-sm text-ink-muted min-w-0">
                {tr('share.mine.item', {
                  audience: tr(`share.audience.${s.audience}` as MessageKey),
                  date: fmtDate(lang, s.expiresAt),
                  turns: s.turns,
                  views: s.views,
                })}
              </span>
              <button
                type="button"
                onClick={() => onRevoke(s.id)}
                aria-label={tr('share.revoke.label', {
                  date: fmtDate(lang, s.expiresAt),
                })}
                className="text-label text-ink hover:bg-surface-overlay inline-flex min-h-11 shrink-0 items-center gap-2 rounded-md px-3 md:min-h-8"
              >
                <Trash2 className="size-4" aria-hidden="true" />
                {tr('share.revoke')}
              </button>
            </li>
          ))}
        </ul>
      )}
      <p role="status" className="text-caption text-ink-muted">
        {notice}
      </p>
    </section>
  )
}

function Note({ children }: { children: string }) {
  return (
    <p className="text-body-sm text-ink-muted bg-surface-sunken flex gap-2 rounded-md p-3">
      <TriangleAlert
        className="text-warning mt-0.5 size-4 shrink-0"
        aria-hidden="true"
      />
      {children}
    </p>
  )
}
