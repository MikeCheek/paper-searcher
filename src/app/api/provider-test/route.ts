import { NextResponse } from 'next/server'
import { z } from 'zod'

const payloadSchema = z.object({
  provider: z.enum(['openrouter', 'ollama']),
  baseUrl: z.string().trim().optional(),
  model: z.string().trim().optional(),
  apiKey: z.string().trim().optional()
})

export const runtime = 'nodejs'

export async function POST (request: Request) {
  const payload = await request.json().catch(() => null)
  const parsed = payloadSchema.safeParse(payload)

  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid request payload.'
      },
      { status: 400 }
    )
  }

  if (parsed.data.provider === 'ollama') {
    const baseUrl = (parsed.data.baseUrl || 'http://127.0.0.1:11434').replace(
      /\/$/,
      ''
    )

    try {
      const response = await fetch(`${baseUrl}/api/tags`, {
        headers: { Accept: 'application/json' }
      })

      if (!response.ok) {
        return NextResponse.json(
          {
            ok: false,
            error: `Ollama responded with ${response.status}.`
          },
          { status: 200 }
        )
      }

      const body = (await response.json().catch(() => ({}))) as {
        models?: Array<{ name?: string }>
      }

      const availableModels = Array.isArray(body.models)
        ? body.models.map(model => model.name).filter(Boolean)
        : []

      const expectedModel = parsed.data.model?.trim()
      const hasModel = expectedModel
        ? availableModels.includes(expectedModel)
        : true

      return NextResponse.json({
        ok: true,
        provider: 'ollama',
        message: hasModel
          ? 'Connection succeeded.'
          : `Connected, but model ${expectedModel} is not installed.`,
        availableModels: availableModels.slice(0, 20)
      })
    } catch {
      return NextResponse.json({
        ok: false,
        error:
          'Could not connect to Ollama. Check the base URL and local service.'
      })
    }
  }

  const apiKey = parsed.data.apiKey || process.env.OPENROUTER_API_KEY || ''

  if (!apiKey) {
    return NextResponse.json({
      ok: false,
      error: 'OpenRouter API key is required to run this test.'
    })
  }

  try {
    const response = await fetch('https://openrouter.ai/api/v1/models', {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json'
      }
    })

    if (!response.ok) {
      return NextResponse.json({
        ok: false,
        error: `OpenRouter responded with ${response.status}.`
      })
    }

    return NextResponse.json({
      ok: true,
      provider: 'openrouter',
      message: 'Connection succeeded.'
    })
  } catch {
    return NextResponse.json({
      ok: false,
      error: 'Could not reach OpenRouter. Check your network and API key.'
    })
  }
}
