import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import Database from 'better-sqlite3'
import type {
  MemoryKind,
  MemoryRecord,
  MemorySnapshot,
  PaperResult,
  SearchProvider
} from '@/lib/paper-types'

const VECTOR_DB_PATH = join(process.cwd(), 'data', 'vector-memory.sqlite')
const VECTOR_SIZE = 64

// ---------------------------------------------------------------------------
// Singleton DB connection (better-sqlite3 is synchronous — no promise needed)
// ---------------------------------------------------------------------------

let _db: Database.Database | null = null

function getDb (): Database.Database {
  if (_db) return _db

  mkdirSync(dirname(VECTOR_DB_PATH), { recursive: true })
  _db = new Database(VECTOR_DB_PATH)
  _db.pragma('journal_mode = WAL') // safer concurrent reads
  _db.pragma('synchronous = NORMAL') // good balance of speed vs durability
  ensureSchema(_db)
  return _db
}

function ensureSchema (db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS records (
      id          TEXT PRIMARY KEY,
      kind        TEXT NOT NULL,
      title       TEXT NOT NULL,
      content     TEXT NOT NULL,
      embedding   TEXT NOT NULL,
      tags        TEXT NOT NULL,
      createdAt   TEXT NOT NULL,
      metadata    TEXT NOT NULL,
      paperId     TEXT,
      paperTitle  TEXT,
      provider    TEXT,
      query       TEXT,
      resultCount INTEGER
    );

    CREATE INDEX IF NOT EXISTS idx_records_kind
      ON records(kind);
    CREATE INDEX IF NOT EXISTS idx_records_paper_id
      ON records(paperId);
    CREATE INDEX IF NOT EXISTS idx_records_created_at
      ON records(createdAt DESC);
  `)
}

// ---------------------------------------------------------------------------
// Embedding helpers (unchanged logic)
// ---------------------------------------------------------------------------

function normalize (value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9\s]/g, ' ')
}

function tokenize (value: string): string[] {
  return normalize(value)
    .split(/\s+/)
    .map(token => token.trim())
    .filter(Boolean)
}

function hashToken (token: string): number {
  let hash = 0
  for (let i = 0; i < token.length; i += 1) {
    hash = (hash * 31 + token.charCodeAt(i)) >>> 0
  }
  return hash
}

export function embedText (value: string): number[] {
  const vector = new Array<number>(VECTOR_SIZE).fill(0)
  const tokens = tokenize(value)

  if (tokens.length === 0) return vector

  tokens.forEach((token, index) => {
    const hash = hashToken(token)
    const bucket = hash % VECTOR_SIZE
    const weight = 1 + Math.min(3, token.length / 8)
    vector[bucket] += weight
    vector[(bucket + index + 1) % VECTOR_SIZE] += weight * 0.3
  })

  const magnitude = Math.sqrt(vector.reduce((sum, c) => sum + c * c, 0))

  return magnitude === 0 ? vector : vector.map(c => c / magnitude)
}

function cosineSimilarity (left: number[], right: number[]): number {
  const length = Math.min(left.length, right.length)
  let dot = 0,
    lMag = 0,
    rMag = 0

  for (let i = 0; i < length; i += 1) {
    dot += left[i] * right[i]
    lMag += left[i] * left[i]
    rMag += right[i] * right[i]
  }

  return lMag === 0 || rMag === 0
    ? 0
    : dot / (Math.sqrt(lMag) * Math.sqrt(rMag))
}

// ---------------------------------------------------------------------------
// Row ↔ MemoryRecord conversion
// ---------------------------------------------------------------------------

interface MemoryRow {
  id: string
  kind: MemoryKind
  title: string
  content: string
  embedding: string
  tags: string
  createdAt: string
  metadata: string
  paperId: string | null
  paperTitle: string | null
  provider: SearchProvider | null
  query: string | null
  resultCount: number | null
}

function toMemoryRecord (row: MemoryRow): MemoryRecord {
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    content: row.content,
    embedding: JSON.parse(row.embedding) as number[],
    tags: JSON.parse(row.tags) as string[],
    createdAt: row.createdAt,
    metadata: JSON.parse(row.metadata) as MemoryRecord['metadata']
  }
}

function buildRecord (
  kind: MemoryKind,
  title: string,
  content: string,
  tags: string[],
  metadata?: MemoryRecord['metadata']
): MemoryRecord {
  return {
    id: randomUUID(),
    kind,
    title,
    content,
    embedding: embedText(`${title}\n${content}\n${tags.join(' ')}`),
    tags,
    createdAt: new Date().toISOString(),
    metadata
  }
}

// ---------------------------------------------------------------------------
// Prepared-statement helpers
// ---------------------------------------------------------------------------

const INSERT_SQL = `
  INSERT OR REPLACE INTO records (
    id, kind, title, content, embedding, tags, createdAt, metadata,
    paperId, paperTitle, provider, query, resultCount
  ) VALUES (
    @id, @kind, @title, @content, @embedding, @tags, @createdAt, @metadata,
    @paperId, @paperTitle, @provider, @query, @resultCount
  )
`

function insertRecord (db: Database.Database, record: MemoryRecord): void {
  const metadata = record.metadata ?? {}
  db.prepare(INSERT_SQL).run({
    id: record.id,
    kind: record.kind,
    title: record.title,
    content: record.content,
    embedding: JSON.stringify(record.embedding),
    tags: JSON.stringify(record.tags),
    createdAt: record.createdAt,
    metadata: JSON.stringify(metadata),
    paperId: (metadata as Record<string, unknown>).paperId ?? null,
    paperTitle: (metadata as Record<string, unknown>).paperTitle ?? null,
    provider: (metadata as Record<string, unknown>).provider ?? null,
    query: (metadata as Record<string, unknown>).query ?? null,
    resultCount: (metadata as Record<string, unknown>).resultCount ?? null
  })
}

function selectAllRecords (db: Database.Database): MemoryRecord[] {
  return (
    db
      .prepare('SELECT * FROM records ORDER BY createdAt DESC')
      .all() as MemoryRow[]
  ).map(toMemoryRecord)
}

// ---------------------------------------------------------------------------
// Public API  (all functions stay async for compatibility with callers)
// ---------------------------------------------------------------------------

export async function recordSearchMemory (input: {
  query: string
  provider: SearchProvider
  summary: string
  resultIds: string[]
  resultCount: number
  intent: string
}): Promise<MemoryRecord> {
  const record = buildRecord(
    'search',
    `Search: ${input.query}`,
    input.summary,
    ['search', input.provider, ...tokenize(input.query).slice(0, 6)],
    {
      query: input.query,
      provider: input.provider,
      resultIds: input.resultIds,
      resultCount: input.resultCount,
      notes: [input.intent]
    }
  )

  insertRecord(getDb(), record)
  return record
}

export async function toggleFavoritePaper (
  paper: PaperResult
): Promise<{ starred: boolean; record?: MemoryRecord }> {
  const db = getDb()

  const existing = db
    .prepare('SELECT * FROM records WHERE kind = ? AND paperId = ? LIMIT 1')
    .get('favorite', paper.id) as MemoryRow | undefined

  if (existing) {
    db.prepare('DELETE FROM records WHERE id = ?').run(existing.id)
    return { starred: false }
  }

  const record = buildRecord(
    'favorite',
    paper.title,
    `${paper.title} (${paper.year}) by ${paper.authors.slice(0, 4).join(', ')}`,
    ['favorite', paper.source, ...paper.tags.slice(0, 4)],
    {
      paperId: paper.id,
      paperTitle: paper.title,
      paper,
      notes: paper.reasons.slice(0, 4)
    }
  )

  insertRecord(db, record)
  return { starred: true, record }
}

export async function addNoteMemory (
  title: string,
  content: string,
  tags: string[] = []
): Promise<MemoryRecord> {
  const record = buildRecord('note', title, content, ['note', ...tags])
  insertRecord(getDb(), record)
  return record
}

export async function listMemorySnapshot (): Promise<MemorySnapshot> {
  const records = selectAllRecords(getDb())

  return {
    recentSearches: records.filter(r => r.kind === 'search').slice(0, 12),
    starredPapers: records.filter(r => r.kind === 'favorite').slice(0, 12),
    notes: records.filter(r => r.kind === 'note').slice(0, 12)
  }
}

export async function searchMemory (
  query: string,
  limit = 6
): Promise<Array<MemoryRecord & { score: number }>> {
  const queryEmbedding = embedText(query)

  return selectAllRecords(getDb())
    .map(record => ({
      ...record,
      score: cosineSimilarity(queryEmbedding, record.embedding)
    }))
    .filter(record => record.score > 0.2)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
}
