import { NextResponse } from 'next/server'
import {
  addNoteMemory,
  listMemorySnapshot,
  searchMemory,
  toggleFavoritePaper,
  updateFavoritePaperMetadata
} from '@/lib/vector-memory'
import type { PaperResult } from '@/lib/paper-types'

export const runtime = 'nodejs'

export async function GET (request: Request) {
  const { searchParams } = new URL(request.url)
  const query = searchParams.get('query')?.trim() ?? ''
  const limit = Number.parseInt(searchParams.get('limit') ?? '6', 10)
  const snapshot = await listMemorySnapshot()
  const matches = query
    ? await searchMemory(query, Number.isFinite(limit) ? limit : 6)
    : []

  return NextResponse.json(
    {
      ...snapshot,
      matches
    },
    {
      headers: {
        'Cache-Control': 'no-store'
      }
    }
  )
}

export async function POST (request: Request) {
  const payload = (await request.json().catch(() => null)) as {
    action?: unknown
    paper?: unknown
    title?: unknown
    content?: unknown
    tags?: unknown
    paperId?: unknown
    project?: unknown
    customTags?: unknown
  } | null

  const action = typeof payload?.action === 'string' ? payload.action : ''

  if (action === 'toggle-favorite') {
    const paper = payload?.paper as PaperResult | undefined

    if (!paper || typeof paper.id !== 'string') {
      return NextResponse.json(
        { error: 'A valid paper is required.' },
        { status: 400 }
      )
    }

    const result = await toggleFavoritePaper(paper)

    return NextResponse.json(result, {
      headers: {
        'Cache-Control': 'no-store'
      }
    })
  }

  if (action === 'note') {
    const title = typeof payload?.title === 'string' ? payload.title.trim() : ''
    const content =
      typeof payload?.content === 'string' ? payload.content.trim() : ''
    const tags = Array.isArray(payload?.tags)
      ? payload.tags.filter((tag): tag is string => typeof tag === 'string')
      : []

    if (!title || !content) {
      return NextResponse.json(
        { error: 'Title and content are required.' },
        { status: 400 }
      )
    }

    const record = await addNoteMemory(title, content, tags)

    return NextResponse.json(
      { record },
      {
        headers: {
          'Cache-Control': 'no-store'
        }
      }
    )
  }

  if (action === 'update-favorite-meta') {
    const paperId =
      typeof payload?.paperId === 'string' ? payload.paperId.trim() : ''
    const project =
      typeof payload?.project === 'string' ? payload.project : undefined
    const customTags = Array.isArray(payload?.customTags)
      ? payload.customTags.filter(
          (tag): tag is string => typeof tag === 'string'
        )
      : undefined

    if (!paperId) {
      return NextResponse.json(
        { error: 'paperId is required.' },
        { status: 400 }
      )
    }

    const record = await updateFavoritePaperMetadata({
      paperId,
      project,
      customTags
    })

    if (!record) {
      return NextResponse.json(
        { error: 'Favorite paper was not found.' },
        { status: 404 }
      )
    }

    return NextResponse.json(
      { record },
      {
        headers: {
          'Cache-Control': 'no-store'
        }
      }
    )
  }

  return NextResponse.json(
    { error: 'Unsupported memory action.' },
    { status: 400 }
  )
}
