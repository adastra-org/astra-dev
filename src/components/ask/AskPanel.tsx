import { Maximize2, SquarePen, X } from 'lucide-react'
import { useEffect, useRef, type RefObject, type UIEvent } from 'react'
import { Link } from 'react-router-dom'
import { orbState } from '@/lib/ask/orb-state'
import { askStore } from '@/lib/ask/store'
import { useLang } from '@/lib/use-lang'
import { Composer, Transcript } from './Conversation'
import { isTurnBusy, turnStatusText } from '@/lib/ask/status'
import { EtherOrb } from './EtherOrb'
import { useAsk } from './useAsk'
import { useAskPrefs } from './useAskPrefs'

/**
 * Panel del chat: `<dialog>` modal anclado a la derecha (foco atrapado, fondo inerte, Esc cierra).
 * La conversación vive en `askStore`, así que cerrarlo no la pierde ni corta una respuesta en curso.
 */
export function AskPanel() {
  const { open } = useAsk()
  const { prefs } = useAskPrefs()
  const { tr } = useLang()
  const ref = useRef<HTMLDialogElement>(null)
  // Tras seguir una cita el foco va al contenido; con Esc o el botón, vuelve a quien abrió.
  const toContent = useRef(false)

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) {
      toContent.current = false
      d.showModal()
    } else if (!open && d.open) {
      d.close()
      if (toContent.current)
        document.getElementById('main')?.focus({ preventScroll: true })
    }
  }, [open])

  // Clic en el fondo: cae sobre el propio `<dialog>` (el panel ocupa todo el elemento).
  useEffect(() => {
    const d = ref.current
    if (!d) return
    const onBackdrop = (e: MouseEvent) => {
      if (e.target === d) askStore.close()
    }
    d.addEventListener('click', onBackdrop)
    return () => d.removeEventListener('click', onBackdrop)
  }, [])

  return (
    <dialog
      ref={ref}
      data-palette=""
      data-chat-accent={prefs.accent}
      aria-label={tr('ask.name')}
      onCancel={(e) => {
        e.preventDefault()
        askStore.close()
      }}
      onClose={() => askStore.close()}
      className="ask-dialog bg-surface-raised text-ink border-border shadow-card backdrop:bg-brand-dark/70 mt-2 mr-2 mb-2 ml-auto h-[calc(100dvh-1rem)] max-h-none w-[calc(100%-1rem)] max-w-md flex-col overflow-hidden rounded-lg border p-0 open:flex"
    >
      {open && <Body onNavigate={() => (toContent.current = true)} />}
    </dialog>
  )
}

/**
 * Scroll del transcript: al abrir lleva el foco al campo y baja al final; mientras llega texto
 * sigue el final salvo que la persona haya subido a leer (a menos de 48 px del fondo lo retoma).
 */
function useStickScroll(
  turns: readonly { text: string; status: string }[],
  inputRef: RefObject<HTMLTextAreaElement | null>,
) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const stick = useRef(true)
  const last = turns.at(-1)

  useEffect(() => {
    inputRef.current?.focus()
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
    // Solo al montar: el campo se enfoca una vez, al abrir el panel.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const tail = `${turns.length}:${last?.text.length ?? 0}:${last?.status ?? ''}`
  useEffect(() => {
    const el = scrollRef.current
    if (el && stick.current) el.scrollTop = el.scrollHeight
  }, [tail])

  return {
    scrollRef,
    onScroll: (e: UIEvent<HTMLDivElement>) => {
      const el = e.currentTarget
      stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48
    },
    stickToBottom: () => {
      stick.current = true
    },
  }
}

function PanelHeader({
  status,
  hasTurns,
  onNewChat,
  onOpenPage,
  onClose,
}: {
  status: Parameters<typeof orbState>[0]
  hasTurns: boolean
  onNewChat: () => void
  onOpenPage: () => void
  onClose: () => void
}) {
  const { tr } = useLang()
  return (
    <header className="flex shrink-0 items-center gap-1 p-2 pl-4">
      <EtherOrb className="shrink-0" state={orbState(status)} />
      <h2 className="text-label min-w-0 flex-1 truncate">{tr('ask.name')}</h2>
      {hasTurns && (
        <button
          type="button"
          onClick={onNewChat}
          aria-label={tr('ask.newChat')}
          title={tr('ask.newChat')}
          className="text-ink-muted hover:bg-surface-overlay hover:text-ink grid size-11 shrink-0 place-items-center rounded-md"
        >
          <SquarePen className="size-5" aria-hidden="true" />
        </button>
      )}
      <Link
        to="/ask"
        onClick={onOpenPage}
        aria-label={tr('ask.page.open')}
        title={tr('ask.page.open')}
        className="text-ink-muted hover:bg-surface-overlay hover:text-ink grid size-11 shrink-0 place-items-center rounded-md"
      >
        <Maximize2 className="size-5" aria-hidden="true" />
      </Link>
      <button
        type="button"
        onClick={onClose}
        aria-label={tr('ask.close')}
        className="text-ink-muted hover:bg-surface-overlay hover:text-ink grid size-11 shrink-0 place-items-center rounded-md"
      >
        <X className="size-5" aria-hidden="true" />
      </button>
    </header>
  )
}

function Body({ onNavigate }: { onNavigate: () => void }) {
  const { turns, viewerRole } = useAsk()
  const { tr } = useLang()
  const busy = isTurnBusy(turns)
  const last = turns.at(-1)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const { scrollRef, onScroll, stickToBottom } = useStickScroll(turns, inputRef)

  return (
    <>
      <PanelHeader
        status={last?.status}
        hasTurns={turns.length > 0}
        onNewChat={() => {
          askStore.reset()
          inputRef.current?.focus()
        }}
        onOpenPage={() => {
          onNavigate()
          askStore.close()
        }}
        onClose={() => askStore.close()}
      />

      <div
        ref={scrollRef}
        onScroll={onScroll}
        className="min-h-0 flex-1 overflow-y-auto px-4 pb-4"
        aria-busy={busy}
      >
        <Transcript
          turns={turns}
          viewerRole={viewerRole}
          onNavigate={() => {
            onNavigate()
            askStore.close()
          }}
          onQuoted={() => inputRef.current?.focus()}
        />
      </div>

      <p role="status" className="sr-only">
        {turnStatusText(last, tr)}
      </p>

      <div className="shrink-0 p-3">
        <Composer inputRef={inputRef} onSubmit={stickToBottom} />
      </div>
    </>
  )
}
