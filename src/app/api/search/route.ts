import { runResearchPipeline } from '@/lib/research-agent'
import { z } from 'zod'
import type { ResearchSettings } from '@/lib/paper-types'

export const runtime = 'nodejs'

const requestSchema = z.object({
  query: z
    .string()
    .trim()
    .min(1, 'A query is required.')
    .max(500, 'Query is too long.'),
  provider: z.enum(['local', 'openrouter', 'ollama']).optional(),
  conversationId: z.string().trim().min(1).max(128).optional(),
  settings: z
    .object({
      provider: z.enum(['local', 'openrouter', 'ollama']).optional(),
      useOnlineSources: z.boolean().optional(),
      openrouterModel: z.string().trim().optional(),
      ollamaBaseUrl: z.string().trim().optional(),
      ollamaModel: z.string().trim().optional()
    })
    .optional()
})

const RATE_LIMIT_WINDOW_MS = 60_000
const RATE_LIMIT_MAX_REQUESTS = 8
const requestBuckets = new Map<string, number[]>()

function getClientKey (request: Request): string {
  const forwardedFor = request.headers.get('x-forwarded-for') ?? ''
  const realIp = request.headers.get('x-real-ip') ?? ''
  const userAgent = request.headers.get('user-agent') ?? ''
  return [forwardedFor.split(',')[0]?.trim() || realIp || 'unknown', userAgent]
    .filter(Boolean)
    .join('|')
}

function checkRateLimit (request: Request): {
  limited: boolean
  retryAfter?: number
} {
  const key = getClientKey(request)
  const now = Date.now()
  const windowStart = now - RATE_LIMIT_WINDOW_MS
  const timestamps = (requestBuckets.get(key) ?? []).filter(
    timestamp => timestamp > windowStart
  )

  if (timestamps.length >= RATE_LIMIT_MAX_REQUESTS) {
    const oldest = timestamps[0] ?? now
    const retryAfter = Math.max(
      1,
      Math.ceil((RATE_LIMIT_WINDOW_MS - (now - oldest)) / 1000)
    )
    requestBuckets.set(key, timestamps)
    return { limited: true, retryAfter }
  }

  timestamps.push(now)
  requestBuckets.set(key, timestamps)
  return { limited: false }
}

export async function POST (request: Request) {
  const rateLimit = checkRateLimit(request)
  if (rateLimit.limited) {
    return Response.json(
      {
        error: 'Too many research requests. Please wait a moment and try again.'
      },
      {
        status: 429,
        headers: {
          'Retry-After': String(rateLimit.retryAfter ?? 1),
          'Cache-Control': 'no-store'
        }
      }
    )
  }

  const payload = await request.json().catch(() => null)
  const parsed = requestSchema.safeParse(payload)

  if (!parsed.success) {
    return Response.json(
      {
        error:
          parsed.error.issues[0]?.message ?? 'The search request is invalid.',
        issues: parsed.error.issues.map(issue => ({
          path: issue.path.join('.'),
          message: issue.message
        }))
      },
      {
        status: 400,
        headers: {
          'Cache-Control': 'no-store'
        }
      }
    )
  }

  const { query } = parsed.data
  const settings: ResearchSettings = {
    provider: parsed.data.settings?.provider ?? parsed.data.provider ?? 'local',
    useOnlineSources: parsed.data.settings?.useOnlineSources ?? true,
    openrouterModel:
      parsed.data.settings?.openrouterModel ??
      'meta-llama/llama-3.1-8b-instruct:free',
    ollamaBaseUrl:
      parsed.data.settings?.ollamaBaseUrl ?? 'http://127.0.0.1:11434',
    ollamaModel: parsed.data.settings?.ollamaModel ?? 'llama3.1'
  }

  const encoder = new TextEncoder()

  const stream = new ReadableStream({
    async start (controller) {
      try {
        for await (const event of runResearchPipeline(
          query,
          settings,
          parsed.data.conversationId
        )) {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`))
        }
      } catch (error) {
        controller.enqueue(
          encoder.encode(
            `${JSON.stringify({
              type: 'error',
              error:
                error instanceof Error
                  ? error.message
                  : 'Research pipeline failed.'
            })}\n`
          )
        )
      } finally {
        controller.close()
      }
    }
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  })
}
