export type SearchProvider = 'local' | 'openrouter' | 'ollama'

export type PaperSource = 'seed' | 'openalex'

export type ResearchToolName =
  | 'openalex_knowledge'
  | 'memory_search'
  | 'memory_save'
  | 'internet_search'
  | 'repository_audit'

export type ResearchTraceKind = 'plan' | 'tool' | 'synthesis'

export type ResearchTraceStatus = 'running' | 'completed' | 'skipped' | 'error'

export type AppScreen = 'search' | 'library' | 'memory' | 'settings'

export type MemoryKind = 'search' | 'favorite' | 'note'

export type ResearchStage =
  | 'planner'
  | 'retriever'
  | 'memory'
  | 'verifier'
  | 'synthesizer'

export interface ResearchSettings {
  provider: SearchProvider
  useOnlineSources: boolean
  openrouterApiKey: string
  openrouterModel: string
  ollamaBaseUrl: string
  ollamaModel: string
}

export interface SearchRequestPayload {
  query: string
  provider: SearchProvider
  settings: ResearchSettings
}

export interface PackageAudit {
  name: string
  declaredVersion: string
  latestVersion?: string
  releasedAt?: string
  ageDays?: number
  status: 'fresh' | 'stale' | 'unknown'
}

export interface CodeAudit {
  repoName: string
  pushedAt?: string
  ageDays?: number
  packageAudits: PackageAudit[]
}

export interface ResearchLead {
  kind: 'paper' | 'repository' | 'package'
  title: string
  url: string
  source: string
  summary: string
  score: number
  metadata?: Record<string, string | number | boolean | undefined>
}

export interface ResearchTraceEntry {
  id: string
  kind: ResearchTraceKind
  title: string
  summary: string
  status: ResearchTraceStatus
  details: string[]
  toolName?: ResearchToolName
  timestamp: string
}

export interface PaperResult {
  id: string
  title: string
  authors: string[]
  year: number
  venue: string
  abstract: string
  url: string
  doi?: string
  codeUrl?: string
  datasetUrl?: string
  tags: string[]
  source: PaperSource
  relevance: number
  reasons: string[]
  codeAudit?: CodeAudit
}

export interface SearchIntent {
  summary: string
  focusTerms: string[]
  wantsCode: boolean
  wantsDataset: boolean
  wantsRecent: boolean
}

export interface SearchResponse {
  query: string
  provider: SearchProvider
  rewrittenQuery: string
  intent: SearchIntent
  summary: string
  results: PaperResult[]
  leads: ResearchLead[]
  trace: ResearchTraceEntry[]
  sources: string[]
  fallbackUsed: boolean
  memoryMatches: MemorySearchMatch[]
}

export interface ResearchStreamEvent {
  type:
    | 'status'
    | 'results'
    | 'trace-step'
    | 'summary-delta'
    | 'summary-final'
    | 'final'
    | 'error'
  stage?: ResearchStage
  message?: string
  delta?: string
  trace?: ResearchTraceEntry | ResearchTraceEntry[]
  query?: string
  provider?: SearchProvider
  intent?: SearchIntent
  rewrittenQuery?: string
  results?: PaperResult[]
  leads?: ResearchLead[]
  sources?: string[]
  fallbackUsed?: boolean
  memoryMatches?: MemorySearchMatch[]
  response?: SearchResponse
  error?: string
}

export interface MemoryRecord {
  id: string
  kind: MemoryKind
  title: string
  content: string
  embedding: number[]
  tags: string[]
  createdAt: string
  metadata?: {
    query?: string
    provider?: SearchProvider
    paperId?: string
    paperTitle?: string
    resultIds?: string[]
    resultCount?: number
    notes?: string[]
    paper?: PaperResult
  }
}

export interface MemorySnapshot {
  recentSearches: MemoryRecord[]
  starredPapers: MemoryRecord[]
  notes: MemoryRecord[]
}

export interface MemorySearchMatch extends MemoryRecord {
  score: number
}
