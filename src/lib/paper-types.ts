export type SearchProvider = 'local' | 'openrouter' | 'ollama'

export type PaperSource = 'seed' | 'openalex' | 'arxiv'

export type CitationStyle = 'bibtex' | 'apa' | 'mla' | 'chicago'

export interface CitationReference {
  style: CitationStyle
  citation: string
  key?: string
}

export interface BibTeXCitation {
  key: string
  entry: string
}

export interface ArxivSource {
  id: string
  arxivId: string
  title: string
  authors: string[]
  abstract: string
  url: string
  pdfUrl?: string
  doi?: string
  publishedAt?: string
  updatedAt?: string
  primaryCategory?: string
  categories: string[]
  comment?: string
}

export type ConversationRole = 'system' | 'user' | 'assistant' | 'tool'

export interface ConversationMessage {
  id: string
  conversationId: string
  role: ConversationRole
  content: string
  createdAt: string
  citations?: CitationReference[]
  metadata?: Record<string, unknown>
}

export interface ConversationThread {
  id: string
  title: string
  createdAt: string
  updatedAt: string
  messages: ConversationMessage[]
}

export interface ConversationHistorySnapshot {
  conversations: ConversationThread[]
}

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
  openrouterModel: string
  ollamaBaseUrl: string
  ollamaModel: string
}

export interface SearchRequestPayload {
  query: string
  provider: SearchProvider
  conversationId?: string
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
  citationCount?: number
  citationSource?: 'openalex' | 'semantic_scholar'
  arxivId?: string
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
  conversationId?: string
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
  conversationId?: string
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
    project?: string
    customTags?: string[]
    [key: string]: unknown
  }
}

export interface MemorySnapshot {
  recentSearches: MemoryRecord[]
  starredPapers: MemoryRecord[]
  notes: MemoryRecord[]
  conversations: ConversationThread[]
}

export interface MemorySearchMatch extends MemoryRecord {
  score: number
}
