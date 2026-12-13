// HTTP shell (Elysia). Behind nginx the public paths are `/api/*`; nginx strips the prefix, so the
// routes here are `/health`, `/ready`, `/graphql` and `/chat`.
import { createHash } from 'node:crypto'
import { Elysia } from 'elysia'
import { parseLang } from './chat/environment.ts'
import { citedLog } from './chat/log.ts'
import { parseSources } from './chat/carry.ts'
import { parseMemories } from './chat/memories.ts'
import { parseMentions, resolveMentions } from './chat/mentions.ts'
import { isDefaultStyle, parseStyle, styleLabel } from './chat/style.ts'
import { sseResponse } from './chat/sse.ts'
import {
  STEPS_MAX_CHARS,
  STEPS_MAX_CHARS_OWNER,
  parseContinued,
  parseSteps,
  parseTools,
} from './chat/tools.ts'
import type { AppDeps } from './context.ts'
import { AppError, toAppError } from './errors.ts'
import { createGraphqlHandler } from './graphql.ts'
import { policyFor } from './policy.ts'
import { UsageCollector } from './usage/collector.ts'
import { atLeast, requireChatAccess } from './viewer.ts'

type ServerLike = { requestIP(req: Request): { address: string } | null } | null

const IP_RE = /^[0-9a-fA-F:.]{3,45}$/

/** Largest `/graphql` body accepted (bytes). */
const GRAPHQL_MAX_BODY = 128 * 1024

export function clientIp(
  request: Request,
  server: ServerLike,
  trustProxy: boolean,
): string {
  if (trustProxy) {
    // nginx sets X-Real-IP to $remote_addr, overwriting whatever the client sent.
    const real = request.headers.get('x-real-ip')?.trim()
    if (real && IP_RE.test(real)) return real
  }
  return server?.requestIP(request)?.address ?? 'unknown'
}

const ipHash = (ip: string) =>
  createHash('sha256').update(ip).digest('hex').slice(0, 12)

const jsonError = (e: AppError, requestId?: string) =>
  new Response(JSON.stringify(e.toBody()), {
    status: e.status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...(e.retryAfter === undefined
        ? {}
        : { 'retry-after': String(e.retryAfter) }),
      ...(requestId ? { 'x-request-id': requestId } : {}),
    },
  })

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  })

/** Reject cross-site browser requests: a cookie-authenticated POST must come from our own origin. */
function checkOrigin(request: Request, allowed: readonly string[]) {
  const origin = request.headers.get('origin')
  if (origin !== null && !allowed.includes(origin))
    throw new AppError('forbidden_origin', 'Origin not allowed.')
}

/**
 * `maxBytes` is the cap of a plain request; `maxWithSteps` the larger one a request that carries
 * tool `steps` may use (the continuation of a tool call). A body over `maxBytes` without a
 * non-empty `steps` is a 413 like before.
 */
async function readChatBody(
  request: Request,
  maxBytes: number,
  maxWithSteps: number,
) {
  const type = request.headers.get('content-type') ?? ''
  if (!type.toLowerCase().startsWith('application/json'))
    throw new AppError('bad_request', 'Content-Type must be application/json.')
  const declared = Number(request.headers.get('content-length') ?? '0')
  if (declared > maxWithSteps)
    throw new AppError('payload_too_large', 'Request body is too large.')
  const buf = await request.arrayBuffer()
  if (buf.byteLength > maxWithSteps)
    throw new AppError('payload_too_large', 'Request body is too large.')
  let body: unknown
  try {
    body = JSON.parse(new TextDecoder().decode(buf))
  } catch {
    throw new AppError('bad_request', 'Body is not valid JSON.')
  }
  if (body === null || typeof body !== 'object' || Array.isArray(body))
    throw new AppError('bad_request', 'Body must be a JSON object.')
  const {
    question,
    history,
    lang,
    memories,
    mentions,
    sources,
    style,
    tools,
    steps,
    continued,
  } = body as {
    question?: unknown
    history?: unknown
    lang?: unknown
    memories?: unknown
    mentions?: unknown
    sources?: unknown
    style?: unknown
    tools?: unknown
    steps?: unknown
    continued?: unknown
  }
  if (buf.byteLength > maxBytes && !(Array.isArray(steps) && steps.length > 0))
    throw new AppError('payload_too_large', 'Request body is too large.')
  if (typeof question !== 'string')
    throw new AppError('bad_request', '`question` must be a string.')
  return {
    question,
    history,
    lang: parseLang(lang),
    memories: parseMemories(memories),
    mentions: parseMentions(mentions),
    style: parseStyle(style),
    sources: parseSources(sources),
    tools: parseTools(tools),
    rawSteps: steps,
    continued: parseContinued(continued),
  }
}

export function createApp(deps: AppDeps) {
  const { config, logger } = deps
  const graphql = createGraphqlHandler(deps)
  const now = deps.now ?? Date.now

  return new Elysia()
    .get('/health', () => json({ ok: true }))
    .get('/ready', () => {
      const r = deps.retriever
      const body = {
        ok: r !== null,
        app: 'astra-dev-server',
        sha: deps.build.sha,
        version: deps.build.version,
        slot: deps.build.slot,
        index: r?.info ?? null,
        llm: config.llm.provider,
      }
      return json(body, r ? 200 : 503)
    })
    .all('/graphql', ({ request, server }) => {
      // Same rule as /chat: a browser request from another site is refused before it is executed.
      try {
        checkOrigin(request, config.allowedOrigins)
        // The largest legitimate body is a shared chat (SHARE_MAX_BYTES plus the query). nginx cuts at
        // 64 KiB in production; this keeps a direct hit on the port bounded too.
        if (
          Number(request.headers.get('content-length') ?? '0') >
          GRAPHQL_MAX_BODY
        )
          throw new AppError('payload_too_large', 'Request body is too large.')
      } catch (e) {
        return jsonError(toAppError(e))
      }
      return graphql(request, clientIp(request, server, config.trustProxy))
    })
    .post('/chat', async ({ request, server }) => {
      const started = now()
      const requestId = crypto.randomUUID()
      const ip = clientIp(request, server, config.trustProxy)
      const log: Record<string, unknown> = {
        requestId,
        route: 'chat',
        ip: ipHash(ip),
      }
      const usage = deps.usage
        ? new UsageCollector(deps.usage, config, requestId, 'chat', started)
        : null
      try {
        checkOrigin(request, config.allowedOrigins)
        const viewer = await deps.viewers.resolve(request)
        log.viewer = viewer.id
        log.role = viewer.role
        if (usage)
          usage.who = {
            id: viewer.id,
            handle: viewer.handle,
            role: viewer.role,
          }
        requireChatAccess(viewer)

        const policy = policyFor(viewer, config)
        if (policy.rateLimits) {
          deps.limiters.chatIp.hit(ip)
          deps.limiters.chatViewer.hit(viewer.id!)
        }

        if (!deps.chat)
          throw new AppError(
            'index_unavailable',
            'The docs index is not loaded.',
          )
        const {
          question,
          history,
          lang,
          memories,
          mentions,
          sources,
          style,
          tools,
          rawSteps,
          continued,
        } = await readChatBody(
          request,
          config.chat.maxBodyBytes,
          config.chat.maxBodyBytes + config.chat.maxStepsBytes,
        )
        // The step cap depends on who asks (owner: larger), so it is checked here, after the policy.
        const steps = parseSteps(
          rawSteps,
          tools,
          policy.sizeCaps ? STEPS_MAX_CHARS : STEPS_MAX_CHARS_OWNER,
        )
        // Issues are read here, after the same staff gate as the `project` query.
        const resolved = mentions.length
          ? await resolveMentions(mentions, {
              viewer,
              policy,
              project: deps.project ?? null,
            })
          : undefined

        const run = await deps.chat.prepare({
          requestId,
          viewerKey: viewer.id!,
          role: viewer.role,
          question,
          history,
          memories,
          ...(resolved ? { mentions: resolved } : {}),
          style,
          sources,
          lang,
          user: { handle: viewer.handle },
          tools,
          steps,
          continued,
          showThinking: atLeast(viewer.role, 'staff'),
          policy,
        })
        log.mode = run.mode
        log.degraded = run.degraded
        log.sources = run.sources.length
        log.cache = run.cacheHit ? 'hit' : 'miss'
        if (usage) {
          usage.cacheHit = run.cacheHit === true
          usage.telemetry = run.telemetry
        }
        if (run.usedHistory != null) log.usedHistory = run.usedHistory
        // Only how many; the text of a memory never reaches a log.
        if (memories.length) log.memories = memories.length
        // Counts only: neither the code nor its output reaches a log.
        if (tools.length) log.tools = tools.length
        if (steps.length) log.rounds = steps.length
        if (mentions.length) log.mentions = mentions.length
        // Enums only (tone/length): safe to log.
        if (!isDefaultStyle(style)) log.style = styleLabel(style)
        if (run.gate) log.gate = `${run.gate.kept}/${run.gate.total}`

        return sseResponse(
          async function* (signal) {
            let outcome = 'ok'
            let tokens = 0
            try {
              for await (const ev of run.events(signal)) {
                if (ev.type === 'error') outcome = ev.code
                if (ev.type === 'done') {
                  if (ev.stop) outcome = ev.stop
                  tokens = ev.usage.inputTokens + ev.usage.outputTokens
                  Object.assign(log, citedLog(ev))
                  if (usage) {
                    usage.tokens = {
                      input: ev.usage.inputTokens,
                      output: ev.usage.outputTokens,
                    }
                    if (ev.refused) outcome = 'refused'
                    else if (ev.cached) outcome = 'cached'
                    else if (ev.truncated) outcome = 'truncated'
                  }
                }
                yield ev
              }
            } finally {
              if (usage) {
                usage.outcome = outcome
                usage.finish(now() - started)
              }
              logger.info('request', {
                ...log,
                status: 200,
                outcome,
                tokens,
                ms: now() - started,
              })
            }
          },
          { 'x-request-id': requestId },
        )
      } catch (e) {
        const err = toAppError(e)
        if (err.code === 'internal') logger.error('chat_failed', { requestId })
        if (usage) {
          usage.outcome = err.code
          usage.finish(now() - started)
        }
        logger.info('request', {
          ...log,
          status: err.status,
          outcome: err.code,
          ms: now() - started,
        })
        return jsonError(err, requestId)
      }
    })
    .onError(({ code, error }) => {
      if (code === 'NOT_FOUND')
        return jsonError(new AppError('not_found', 'Not found.'))
      logger.error('unhandled', {
        code: String(code),
        name: (error as Error).name,
      })
      return jsonError(new AppError('internal', 'Internal error'))
    })
}

export type App = ReturnType<typeof createApp>
