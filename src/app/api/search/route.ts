import { runResearchPipeline } from '@/lib/research-agent'
import type { ResearchSettings, SearchRequestPayload } from '@/lib/paper-types'

export const runtime = 'nodejs'

export async function POST (request: Request) {
  const payload = (await request
    .json()
    .catch(() => null)) as Partial<SearchRequestPayload> | null
  const query = typeof payload?.query === 'string' ? payload.query.trim() : ''

  if (!query) {
    return new Response(JSON.stringify({ error: 'A query is required.' }), {
      status: 400,
      headers: {
        'Content-Type': 'application/json'
      }
    })
  }

  const settings: ResearchSettings = {
    provider: payload?.settings?.provider ?? payload?.provider ?? 'local',
    useOnlineSources: payload?.settings?.useOnlineSources ?? true,
    openrouterApiKey: payload?.settings?.openrouterApiKey ?? '',
    openrouterModel:
      payload?.settings?.openrouterModel ??
      'meta-llama/llama-3.1-8b-instruct:free',
    ollamaBaseUrl: payload?.settings?.ollamaBaseUrl ?? 'http://127.0.0.1:11434',
    ollamaModel: payload?.settings?.ollamaModel ?? 'llama3.1'
  }

  const encoder = new TextEncoder()

  const stream = new ReadableStream({
    async start (controller) {
      try {
        for await (const event of runResearchPipeline(query, settings)) {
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
