// Estado del chat Ask Ether fuera de React: la conversación sobrevive a cerrar el panel y el
// palette puede abrirlo sin pasar por un contexto. Se lee con `useSyncExternalStore`
// (`useAsk`, en components/ask). El reductor y el store no importan React ni tocan el DOM, así
// se prueban con `bun test` y un `fetch` simulado.
import { setPaletteAccess } from '@/lib/palette/registry'
import type { Permission } from '@/lib/palette/types'
import { API_BASE, streamChat } from './client'
import { memoryStore, textsTokens, type MemoryRef } from './memories'
import {
  isMemoryTool,
  type MemoryDecision,
  type MemoryProposal,
} from './memory-tools'
import { bodies, canAdd, type Mention, type MentionResult } from './mentions'
import { prefsStore, type StyleBody } from './prefs'
import { toWire, type ToolResult } from './tool-result'
import { TOOL_NAMES, runTool } from './tools'
import { addQuote, composeQuestion, quoteSlugs, type Quote } from './quote'
import { newSessionId, type SessionStore, sessionStore } from './sessions'
import {
  AskError,
  type AskEvent,
  type AskSource,
  type AskStep,
  type HistoryTurn,
  type SearchMode,
  type ToolStepWire,
} from './types'

/** Characters of the model's text kept per tool step (the server rejects more). */
export const STEP_TEXT_MAX = 2000
/** The server never allows more steps than this in one request. */
export const MAX_TOOL_ROUNDS = 24

/** One tool call of the model inside a turn. Rendered between the text before and after it. */
export interface ToolRun {
  round: number
  name: string
  /** The code or text the model put in the tag. Untrusted: shown as text, run only in the sandbox. */
  body: string
  /** Offset in `Turn.text` where the call happened: the UI splits the answer there. */
  at: number
  /** What the model wrote in this round before the tag (the part of `text` since the previous call). */
  text: string
  status: 'running' | 'done' | 'stopped'
  result: ToolResult | null
  /** Memory tools: what the model wants to write, waiting for the user's decision. */
  proposal?: MemoryProposal | null
}

export type TurnStatus = 'waiting' | 'streaming' | 'done' | 'stopped' | 'error'

export interface Turn {
  id: number
  /** Lo que la persona escribió. Las citas van aparte: al modelo viajan con `composeQuestion`. */
  question: string
  /** Fragmentos de respuestas anteriores que acompañaron la pregunta, con sus fuentes. */
  quotes: Quote[]
  /** Respuesta acumulada (Markdown). */
  text: string
  sources: AskSource[]
  cited: number[]
  status: TurnStatus
  refused: boolean
  truncated: boolean
  /** Vino de la caché del server: sin llamada al modelo. */
  cached: boolean
  mode: SearchMode | null
  degraded: boolean
  /** Lo que hizo el server antes del modelo, en orden. */
  steps: AskStep[]
  /** Razonamiento del modelo (solo staff). No entra al historial ni a la respuesta. */
  thinking: string
  error: { code: string; retryAfter?: number } | null
  /** Milisegundos del reloj del store: al enviar, en el primer texto y al terminar. */
  timing: {
    startedAt: number | null
    firstDeltaAt: number | null
    doneAt: number | null
  }
  /** Uso de tokens que informó el `done`. Null hasta que llega. */
  usage: { inputTokens: number; outputTokens: number } | null
  usageEstimated: boolean
  /** Velocidad que midió el modelo (`done.tps`). Null si el proveedor no la informó. */
  serverTps: number | null
  /** Tokens estimados del contexto extra de este envío: memorias y sesiones mencionadas (0 si ninguno). */
  memoryTokens: number
  /** Herramientas que el modelo llamó en esta respuesta, en orden. */
  tools: ToolRun[]
  /** El server pidió confirmar para seguir (owner, tope de rondas). */
  confirm: { rounds: number } | null
  /** Veces que se confirmó "Seguir" en esta respuesta. */
  continued: number
  /** Lo que el usuario adjuntó con `@` en esta pregunta. */
  mentions: Mention[]
}

export type ViewerRole = Permission | 'unknown'

export interface AskState {
  open: boolean
  /** Texto sin enviar del campo; sobrevive a cerrar el panel. */
  draft: string
  /** Menciones elegidas para la próxima pregunta (chips sobre el campo). */
  mentions: Mention[]
  /** Fragmentos citados que acompañarán la próxima pregunta. */
  quotes: Quote[]
  /** Identidad de la conversación en curso en `sessionStore`. */
  sessionId: string
  turns: Turn[]
  viewerRole: ViewerRole
  /** Ventana de contexto del modelo, desde `meta`. Null hasta la primera respuesta. */
  contextWindow: number | null
}

/** Citas y menciones de un turno, para reenviarlo, editarlo o reintentarlo tal cual. */
const replay = (t: Turn) => ({
  quotes: t.quotes ?? [],
  mentions: t.mentions ?? [],
})

export const emptyTurn = (
  id: number,
  question: string,
  quotes: Quote[] = [],
): Turn => ({
  id,
  question,
  quotes,
  text: '',
  sources: [],
  cited: [],
  status: 'waiting',
  refused: false,
  truncated: false,
  cached: false,
  mode: null,
  degraded: false,
  steps: [],
  thinking: '',
  error: null,
  timing: { startedAt: null, firstDeltaAt: null, doneAt: null },
  usage: null,
  usageEstimated: false,
  serverTps: null,
  memoryTokens: 0,
  tools: [],
  confirm: null,
  continued: 0,
  mentions: [],
})

/**
 * Aplica un evento SSE a un turno. Puro: `at` es el instante del evento según el reloj del store
 * (sin él no se registran tiempos).
 */
export function applyEvent(turn: Turn, ev: AskEvent, at?: number): Turn {
  switch (ev.type) {
    case 'meta':
      return { ...turn, mode: ev.mode, degraded: ev.degraded }
    case 'step':
      // Later rounds repeat the pipeline: only the first one is shown.
      return turn.tools.length
        ? turn
        : { ...turn, steps: [...turn.steps, ev.step] }
    case 'thinking':
      return { ...turn, thinking: turn.thinking + ev.text }
    case 'sources':
      // The answer so far cited the first round's sources; keep them.
      return turn.tools.length ? turn : { ...turn, sources: ev.sources }
    case 'delta': {
      const first = turn.timing.firstDeltaAt === null && at !== undefined
      return {
        ...turn,
        text: turn.text + ev.text,
        status: turn.status === 'waiting' ? 'streaming' : turn.status,
        ...(first ? { timing: { ...turn.timing, firstDeltaAt: at } } : {}),
      }
    }
    case 'tool_call': {
      const prevAt = turn.tools.at(-1)?.at ?? 0
      const run: ToolRun = {
        round: ev.round,
        name: ev.name,
        body: ev.body,
        at: turn.text.length,
        text: turn.text.slice(prevAt),
        status: 'running',
        result: null,
        proposal: null,
      }
      return { ...turn, tools: [...turn.tools, run] }
    }
    case 'confirm':
      return { ...turn, confirm: { rounds: ev.rounds } }
    case 'done':
      // A call is not the end: the turn keeps going once the browser runs the tool.
      if (ev.stop === 'tool_call')
        return {
          ...turn,
          status: 'streaming',
          cited: ev.cited,
          usage: ev.usage,
          usageEstimated: ev.usageEstimated === true,
        }
      return {
        ...turn,
        status: 'done',
        cited: ev.cited,
        refused: ev.refused,
        truncated: ev.truncated,
        cached: ev.cached === true,
        usage: ev.usage,
        usageEstimated: ev.usageEstimated === true,
        serverTps:
          typeof ev.tps === 'number' && Number.isFinite(ev.tps) && ev.tps > 0
            ? ev.tps
            : null,
        ...(at === undefined ? {} : { timing: { ...turn.timing, doneAt: at } }),
      }
    case 'error':
      return { ...turn, status: 'error', error: { code: ev.code } }
  }
}

const MAX_HISTORY_EXCHANGES = 3
const MAX_HISTORY_CHARS = 800

/** Rounds already run, in the shape the server wants back. Only finished ones count. */
export function stepsFor(turn: Turn): ToolStepWire[] {
  return turn.tools.flatMap((t) =>
    t.status === 'done' && t.result
      ? [
          {
            text: t.text.slice(-STEP_TEXT_MAX),
            tool: t.name,
            body: t.body,
            result: toWire(t.result),
          },
        ]
      : [],
  )
}

/** Finishes the running call of `round` with its result. */
export function finishTool(
  turn: Turn,
  round: number,
  result: ToolResult,
): Turn {
  return {
    ...turn,
    tools: turn.tools.map((t) =>
      t.round === round ? { ...t, status: 'done' as const, result } : t,
    ),
  }
}

/** Contexto para la siguiente pregunta: los últimos intercambios que terminaron bien. */
export function historyFor(turns: readonly Turn[]): HistoryTurn[] {
  const ok = turns.filter(
    (t) =>
      (t.status === 'done' || t.status === 'stopped') && t.text && !t.refused,
  )
  return ok.slice(-MAX_HISTORY_EXCHANGES).flatMap((t) => [
    {
      role: 'user' as const,
      content: composeQuestion(t.quotes, t.question).slice(
        0,
        MAX_HISTORY_CHARS,
      ),
    },
    {
      role: 'assistant' as const,
      content: t.text.slice(0, MAX_HISTORY_CHARS),
    },
  ])
}

const MAX_CARRIED_SOURCES = 8

/** Slugs que usó la última respuesta buena: el server los vuelve a usar en un follow-up ("explicame eso"). */
export function sourcesFor(turns: readonly Turn[]): string[] {
  const last = turns.findLast(
    (t) =>
      (t.status === 'done' || t.status === 'stopped') && t.text && !t.refused,
  )
  if (!last) return []
  return [...new Set(last.sources.map((s) => s.slug))].slice(
    0,
    MAX_CARRIED_SOURCES,
  )
}

const isPermission = (v: unknown): v is Permission =>
  v === 'public' || v === 'subscriber' || v === 'staff' || v === 'owner'

export interface AskStoreOptions {
  fetch?: typeof fetch
  base?: string
  /** Reloj en milisegundos para medir tiempos. Por defecto `performance.now`. */
  now?: () => number
  /** Memorias activas a enviar. Por defecto las del navegador (`memoryStore`). */
  memories?: () => string[]
  /** Las mismas con su `id`, para que las herramientas de memoria apunten a una. Por defecto las del navegador. */
  memoryRefs?: () => MemoryRef[]
  /** Tono y largo a enviar. Por defecto los del navegador (`prefsStore`). */
  style?: () => StyleBody | undefined
  /** Herramientas que se ofrecen al modelo. Por defecto las del registro del cliente. */
  tools?: readonly string[]
  /** Ejecuta una llamada del modelo. Por defecto el sandbox del navegador. */
  runTool?: typeof runTool
  /** Dónde se guardan las conversaciones. Por defecto las del navegador (`sessionStore`). */
  sessions?: SessionStore
}

interface RunBase {
  question: string
  history: HistoryTurn[]
  sources: string[]
  memories: string[]
  /** Foto de las memorias enviadas: el número que ve el modelo es la posición en esta lista. */
  refs: MemoryRef[]
  style: StyleBody | undefined
  quotes: Quote[]
  mentions: Mention[]
}

export class AskStore {
  #state: AskState = {
    open: false,
    draft: '',
    mentions: [],
    quotes: [],
    sessionId: newSessionId(),
    turns: [],
    viewerRole: 'unknown',
    contextWindow: null,
  }
  #listeners = new Set<() => void>()
  #nextId = 1
  #abort: AbortController | null = null
  readonly #opts: AskStoreOptions
  readonly #now: () => number

  constructor(opts: AskStoreOptions = {}) {
    this.#opts = opts
    this.#now = opts.now ?? (() => performance.now())
  }

  getState = (): AskState => this.#state

  /** Lo que viaja en el request y la foto con ids que usan las herramientas de memoria. */
  #memorySnapshot(): { memories: string[]; refs: MemoryRef[] } {
    if (this.#opts.memories) {
      const memories = this.#opts.memories()
      return { memories, refs: this.#opts.memoryRefs?.() ?? [] }
    }
    const refs = (this.#opts.memoryRefs ?? (() => memoryStore.activeRefs()))()
    return { memories: refs.map((m) => m.text), refs }
  }

  subscribe = (cb: () => void): (() => void) => {
    this.#listeners.add(cb)
    return () => this.#listeners.delete(cb)
  }

  #set(patch: Partial<AskState>) {
    this.#state = { ...this.#state, ...patch }
    for (const l of this.#listeners) l()
  }

  #update(id: number, fn: (t: Turn) => Turn) {
    this.#set({
      turns: this.#state.turns.map((t) => (t.id === id ? fn(t) : t)),
    })
  }

  get busy(): boolean {
    return this.#state.turns.some(
      (t) => t.status === 'waiting' || t.status === 'streaming',
    )
  }

  /** Abre el panel. Con `seed` pregunta de inmediato; si no, deja el texto en el campo. */
  open(seed?: string): void {
    this.#set({ open: true })
    const q = seed?.trim()
    if (q) void this.ask(q)
  }

  close(): void {
    if (this.#state.open) this.#set({ open: false })
  }

  setDraft(draft: string): void {
    this.#set({ draft })
  }

  /** Suma una mención a la próxima pregunta, respetando los topes del server. */
  addMention(m: Mention): MentionResult {
    const res = canAdd(this.#state.mentions, m)
    if (res.ok) this.#set({ mentions: [...this.#state.mentions, m] })
    return res
  }

  removeMention(key: string): void {
    if (this.#state.mentions.some((m) => m.key === key))
      this.#set({ mentions: this.#state.mentions.filter((m) => m.key !== key) })
  }

  /** Agrega un fragmento citado a la próxima pregunta. */
  addQuote(q: Quote): void {
    this.#set({ quotes: addQuote(this.#state.quotes, q) })
  }

  removeQuote(text: string): void {
    this.#set({ quotes: this.#state.quotes.filter((q) => q.text !== text) })
  }

  /** Guarda en el navegador los intercambios terminados: la conversación queda mencionable. */
  #persist(): void {
    const pairs = this.#state.turns
      .filter(
        (t) =>
          (t.status === 'done' || t.status === 'stopped') &&
          t.text &&
          !t.refused,
      )
      .map((t) => ({ question: t.question, answer: t.text }))
    ;(this.#opts.sessions ?? sessionStore).save(this.#state.sessionId, pairs)
  }

  /** Quién es el visitante, para saber si Ask Ether le corresponde antes de que pregunte. */
  async loadViewer(): Promise<void> {
    const f = this.#opts.fetch ?? fetch
    try {
      const res = await f(`${this.#opts.base ?? API_BASE}/graphql`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ query: '{ viewer { role } }' }),
      })
      if (!res.ok) return
      const body = (await res.json()) as {
        data?: { viewer?: { role?: unknown } }
      }
      const role = body.data?.viewer?.role
      if (isPermission(role)) {
        this.#set({ viewerRole: role })
        // El palette muestra "Preguntar a Ether" solo a quien lo puede usar.
        setPaletteAccess(role)
      }
    } catch {
      // Servidor caído: queda `unknown` y el chat muestra el error real al preguntar.
    }
  }

  /**
   * Envía la pregunta (o el borrador). Ignora la llamada si ya hay una respuesta en curso. Con
   * `attach` (reenviar, editar, reintentar) usa esas citas y menciones; sin él, las del campo, que
   * se consumen. Si las citas traen fuentes, viajan esas como contexto en lugar de las de la última
   * respuesta.
   */
  async ask(
    question?: string,
    attach?: { quotes: Quote[]; mentions: Mention[] },
  ): Promise<void> {
    const q = (question ?? this.#state.draft).trim()
    if (!q || this.busy) return
    const sentQuotes = attach?.quotes ?? this.#state.quotes
    const sent = attach?.mentions ?? this.#state.mentions
    const history = historyFor(this.#state.turns)
    const quoted = quoteSlugs(sentQuotes)
    const sources = quoted.length ? quoted : sourcesFor(this.#state.turns)
    const { memories, refs } = this.#memorySnapshot()
    const style = (this.#opts.style ?? (() => prefsStore.style()))()
    const id = this.#nextId++
    const usedDraft = question === undefined
    const startedAt = this.#now()
    this.#set({
      turns: [
        ...this.#state.turns,
        {
          ...emptyTurn(id, q, sentQuotes),
          memoryTokens: textsTokens([
            ...memories,
            ...sent.flatMap((m) =>
              m.body.kind === 'session' ? [m.body.text] : [],
            ),
          ]),
          mentions: sent,
          timing: { startedAt, firstDeltaAt: null, doneAt: null },
        },
      ],
      ...(usedDraft ? { draft: '' } : {}),
      ...(attach === undefined ? { quotes: [], mentions: [] } : {}),
    })

    const ctl = new AbortController()
    this.#abort = ctl
    await this.#drive(
      id,
      {
        question: q,
        history,
        sources,
        memories,
        refs,
        style,
        quotes: sentQuotes,
        mentions: sent,
      },
      ctl,
    )
  }

  /**
   * Una respuesta completa: pide al server, y mientras el modelo llame herramientas las ejecuta en
   * el navegador y vuelve a pedir con los pasos hechos. El tope de rondas lo decide el server; acá
   * solo hay un freno duro por si el server fallara.
   */
  async #drive(id: number, base: RunBase, ctl: AbortController): Promise<void> {
    const run = this.#opts.runTool ?? runTool
    try {
      for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
        const turn = this.#state.turns.find((t) => t.id === id)
        if (!turn) return
        let call: Extract<AskEvent, { type: 'tool_call' }> | null = null
        let stop: string | undefined
        await streamChat({
          question: composeQuestion(base.quotes, base.question),
          history: base.history,
          memories: base.memories,
          mentions: bodies(base.mentions),
          ...(base.style ? { style: base.style } : {}),
          sources: base.sources,
          tools: this.#opts.tools ?? TOOL_NAMES,
          steps: stepsFor(turn),
          continued: turn.continued,
          signal: ctl.signal,
          onEvent: (ev) => {
            if (ev.type === 'meta' && typeof ev.contextWindow === 'number')
              this.#set({ contextWindow: ev.contextWindow })
            if (ev.type === 'tool_call') call = ev
            if (ev.type === 'done') stop = ev.stop
            const at = this.#now()
            this.#update(id, (t) => applyEvent(t, ev, at))
          },
          ...(this.#opts.fetch ? { fetch: this.#opts.fetch } : {}),
          ...(this.#opts.base ? { base: this.#opts.base } : {}),
        })
        if (ctl.signal.aborted || stop !== 'tool_call' || call === null) return
        const c: Extract<AskEvent, { type: 'tool_call' }> = call
        const memory = isMemoryTool(c.name)
          ? {
              refs: base.refs,
              priorWrites: turn.tools.filter(
                (t) => isMemoryTool(t.name) && t.round !== c.round,
              ).length,
              confirm: (p: MemoryProposal) =>
                this.#propose(id, c.round, p, ctl.signal),
            }
          : undefined
        const result = await run(c.name, c.body, ctl.signal, undefined, memory)
        if (ctl.signal.aborted) return
        this.#update(id, (t) => finishTool(t, c.round, result))
      }
      throw new AskError('too_many_rounds', 'Too many tool rounds')
    } catch (e) {
      const err =
        e instanceof AskError ? e : new AskError('internal', String(e))
      this.#update(id, (t) => ({
        ...t,
        status: 'error',
        error: {
          code: err.code,
          ...(err.retryAfter === undefined
            ? {}
            : { retryAfter: err.retryAfter }),
        },
      }))
      // Un 401/403 confirma el rol aunque la consulta del viewer no haya llegado.
      if (
        err.code === 'unauthenticated' ||
        err.code === 'subscription_required'
      )
        this.#set({ viewerRole: 'public' })
    } finally {
      if (this.#abort === ctl) this.#abort = null
      this.#persist()
    }
  }

  /**
   * Seguir tras el tope de rondas (owner): el server pidió confirmar y el usuario aceptó. Reenvía
   * con los pasos ya hechos y `continued` +1; el contador de rondas del server vuelve a cero.
   */
  continueTurn(id: number): void {
    const idx = this.#state.turns.findIndex((t) => t.id === id)
    const turn = this.#state.turns[idx]
    if (!turn?.confirm || this.busy) return
    const prior = this.#state.turns.slice(0, idx)
    const { memories, refs } = this.#memorySnapshot()
    const style = (this.#opts.style ?? (() => prefsStore.style()))()
    this.#update(id, (t) => ({
      ...t,
      confirm: null,
      continued: t.continued + 1,
      status: 'streaming' as const,
    }))
    const ctl = new AbortController()
    this.#abort = ctl
    void this.#drive(
      id,
      {
        question: turn.question,
        history: historyFor(prior),
        sources: sourcesFor(prior),
        memories,
        refs,
        style,
        quotes: turn.quotes,
        mentions: turn.mentions,
      },
      ctl,
    )
  }

  /** Resolvers of the memory proposals waiting for the user, by `turn:round`. */
  readonly #proposals = new Map<string, (d: MemoryDecision) => void>()

  /** The model wants to write a memory: show it on the card and wait for the user (or for Stop). */
  #propose(
    id: number,
    round: number,
    proposal: MemoryProposal,
    signal: AbortSignal,
  ): Promise<MemoryDecision> {
    return new Promise((resolve) => {
      if (signal.aborted) return resolve({ ok: false })
      const key = `${id}:${round}`
      const setProposal = (p: MemoryProposal | null) =>
        this.#update(id, (t) => ({
          ...t,
          tools: t.tools.map((r) =>
            r.round === round ? { ...r, proposal: p } : r,
          ),
        }))
      const finish = (d: MemoryDecision) => {
        signal.removeEventListener('abort', onAbort)
        this.#proposals.delete(key)
        setProposal(null)
        resolve(d)
      }
      const onAbort = () => finish({ ok: false })
      signal.addEventListener('abort', onAbort, { once: true })
      this.#proposals.set(key, finish)
      setProposal(proposal)
    })
  }

  /** The user's answer to a memory proposal (Guardar / Descartar). Ignored if nothing is waiting. */
  decideMemory(id: number, round: number, decision: MemoryDecision): void {
    this.#proposals.get(`${id}:${round}`)?.(decision)
  }

  /** Corta la respuesta en curso y conserva lo recibido. */
  stop(): void {
    this.#abort?.abort()
    this.#abort = null
    this.#set({
      turns: this.#state.turns.map((t) =>
        t.status === 'waiting' || t.status === 'streaming'
          ? {
              ...t,
              status: 'stopped' as const,
              tools: t.tools.map((r) =>
                r.status === 'running'
                  ? { ...r, status: 'stopped' as const }
                  : r,
              ),
            }
          : t,
      ),
    })
  }

  /** Reintenta la pregunta de un turno fallido: lo reemplaza por una respuesta nueva. */
  retry(id: number): void {
    const turn = this.#state.turns.find((t) => t.id === id)
    if (!turn || turn.status !== 'error' || this.busy) return
    this.#set({ turns: this.#state.turns.filter((t) => t.id !== id) })
    void this.ask(turn.question, replay(turn))
  }

  /**
   * Quita el turno `id` y los que vienen después. Si hay una respuesta en curso, la corta antes.
   * No envía nada: lo que quede en la conversación es el historial de la próxima pregunta.
   */
  rewind(id: number): void {
    const idx = this.#state.turns.findIndex((t) => t.id === id)
    if (idx < 0) return
    this.stop()
    this.#set({ turns: this.#state.turns.slice(0, idx) })
    this.#persist()
  }

  /** Edita una pregunta: la conversación vuelve a ese punto y la versión nueva se envía. */
  edit(id: number, question: string): void {
    const q = question.trim()
    const turn = this.#state.turns.find((t) => t.id === id)
    if (!q || !turn) return
    this.rewind(id)
    void this.ask(q, replay(turn))
  }

  /** Vuelve a preguntar lo mismo desde ese punto: una respuesta nueva reemplaza a la anterior. */
  resend(id: number): void {
    const turn = this.#state.turns.find((t) => t.id === id)
    if (!turn) return
    this.rewind(id)
    void this.ask(turn.question, replay(turn))
  }

  /** Nueva conversación. La anterior queda guardada y se puede mencionar con `@`. */
  reset(): void {
    this.#abort?.abort()
    this.#abort = null
    this.#persist()
    this.#set({
      turns: [],
      mentions: [],
      quotes: [],
      sessionId: newSessionId(),
    })
  }
}

/** Instancia única de la app. */
export const askStore = new AskStore()
