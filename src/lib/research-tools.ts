import { enrichCodeAudit, searchPapers } from '@/lib/paper-search'
import { searchMemory } from '@/lib/vector-memory'
import type {
  CodeAudit,
  PaperResult,
  ResearchLead,
  SearchIntent
} from '@/lib/paper-types'

const citationCache = new Map<string, number | undefined>()

function clamp (value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function normalizeText (value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function canonicalPaperKey (
  paper: Pick<PaperResult, 'title' | 'doi' | 'arxivId'>
): string {
  return (
    paper.doi?.trim().toLowerCase() ||
    paper.arxivId?.trim().toLowerCase() ||
    normalizeText(paper.title)
  )
}

function canonicalLeadKey (lead: ResearchLead): string {
  const metadata = lead.metadata ?? {}
  const urlKey = lead.url.trim().toLowerCase()
  const doiKey =
    typeof metadata.doi === 'string' ? metadata.doi.trim().toLowerCase() : ''
  const arxivKey =
    typeof metadata.arxivId === 'string'
      ? metadata.arxivId.trim().toLowerCase()
      : ''
  const titleKey = normalizeText(lead.title)

  return doiKey || arxivKey || titleKey || urlKey
}

function formatAgeLabel (ageDays?: number): string | null {
  if (ageDays === undefined) {
    return null
  }

  if (ageDays < 30) {
    return 'less than a month ago'
  }

  if (ageDays < 60) {
    return 'about 1 month ago'
  }

  if (ageDays < 365) {
    const months = Math.max(2, Math.round(ageDays / 30))
    return `about ${months} months ago`
  }

  const years = Math.max(1, Math.round(ageDays / 365))
  return years === 1 ? 'about 1 year ago' : `about ${years} years ago`
}

function dedupeLeads (leads: ResearchLead[]): ResearchLead[] {
  const seen = new Set<string>()

  return leads.filter(lead => {
    const key = `${lead.kind}:${canonicalLeadKey(lead)}`

    if (seen.has(key)) {
      return false
    }

    seen.add(key)
    return true
  })
}

function paperToLead (paper: PaperResult): ResearchLead {
  const codeNote = paper.codeUrl
    ? `Code: ${paper.codeUrl}`
    : 'No code link surfaced.'
  const datasetNote = paper.datasetUrl
    ? `Dataset: ${paper.datasetUrl}`
    : 'No dataset link surfaced.'
  const auditNote = paper.codeAudit
    ? `Repo freshness: ${paper.codeAudit.repoName}${
        formatAgeLabel(paper.codeAudit.ageDays)
          ? `, ${formatAgeLabel(paper.codeAudit.ageDays)}`
          : ''
      }`
    : 'No repository audit was available.'

  return {
    kind: 'paper',
    title: paper.title,
    url: paper.url,
    source: paper.source,
    summary: [
      `${paper.year} · ${paper.authors.slice(0, 4).join(', ')}${
        paper.authors.length > 4 ? ', et al.' : ''
      }`,
      paper.abstract.slice(0, 180),
      codeNote,
      datasetNote,
      auditNote,
      typeof paper.citationCount === 'number'
        ? `Citation count: ${paper.citationCount}.`
        : null,
      paper.source === 'arxiv' && paper.arxivId
        ? `ArXiv ID: ${paper.arxivId}.`
        : null
    ].join(' '),
    score: paper.relevance,
    metadata: {
      venue: paper.venue,
      codeUrl: paper.codeUrl,
      datasetUrl: paper.datasetUrl,
      repoName: paper.codeAudit?.repoName,
      repoAgeDays: paper.codeAudit?.ageDays,
      citationCount: paper.citationCount,
      citationSource: paper.citationSource,
      arxivId: paper.arxivId,
      doi: paper.doi
    }
  }
}

async function fetchCitationCount (
  paper: Pick<PaperResult, 'title' | 'doi' | 'arxivId'>
): Promise<number | undefined> {
  const key = canonicalPaperKey(paper)

  if (!key) {
    return undefined
  }

  if (citationCache.has(key)) {
    return citationCache.get(key)
  }

  const query = paper.doi ?? paper.arxivId ?? paper.title

  try {
    const response = await fetch(
      `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(
        query
      )}&limit=1&fields=citationCount,title,year,externalIds,url`,
      {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'ai-research-assistant/0.1'
        }
      }
    )

    if (!response.ok) {
      citationCache.set(key, undefined)
      return undefined
    }

    const payload = (await response.json()) as {
      data?: Array<{ citationCount?: number }>
    }

    const citationCount = payload.data?.[0]?.citationCount
    citationCache.set(key, citationCount)
    return citationCount
  } catch {
    citationCache.set(key, undefined)
    return undefined
  }
}

export async function enrichPaperCitationCounts (
  papers: PaperResult[]
): Promise<PaperResult[]> {
  return Promise.all(
    papers.map(async paper => {
      if (typeof paper.citationCount === 'number') {
        return paper
      }

      const citationCount = await fetchCitationCount({
        title: paper.title,
        doi: paper.doi,
        arxivId: paper.arxivId
      })

      return typeof citationCount === 'number'
        ? {
            ...paper,
            citationCount,
            citationSource: 'semantic_scholar'
          }
        : paper
    })
  )
}

function repositoryLeadFromResult (item: {
  full_name?: string
  html_url?: string
  description?: string
  stargazers_count?: number
  pushed_at?: string
  updated_at?: string
  language?: string
}): ResearchLead | null {
  const title = item.full_name?.trim()

  if (!title || !item.html_url) {
    return null
  }

  const pushedAt = item.pushed_at ?? item.updated_at
  const ageDays = pushedAt
    ? Math.max(
        0,
        Math.round((Date.now() - new Date(pushedAt).getTime()) / 86_400_000)
      )
    : undefined

  return {
    kind: 'repository',
    title,
    url: item.html_url,
    source: 'GitHub search',
    summary: [
      item.description?.trim() || 'Repository matched the research query.',
      item.language ? `Primary language: ${item.language}.` : null,
      typeof item.stargazers_count === 'number'
        ? `Stars: ${item.stargazers_count}.`
        : null,
      formatAgeLabel(ageDays) ? `Last push ${formatAgeLabel(ageDays)}.` : null
    ]
      .filter(Boolean)
      .join(' '),
    score: clamp((item.stargazers_count ?? 0) / 100, 1, 100),
    metadata: {
      language: item.language,
      stars: item.stargazers_count,
      ageDays
    }
  }
}

function packageLeadFromResult (item: {
  package?: { name?: string }
  version?: string
  description?: string
  date?: string
  links?: { npm?: string }
}): ResearchLead | null {
  const title = item.package?.name?.trim()

  if (!title || !item.links?.npm) {
    return null
  }

  const releasedAt = item.date
  const ageDays = releasedAt
    ? Math.max(
        0,
        Math.round((Date.now() - new Date(releasedAt).getTime()) / 86_400_000)
      )
    : undefined

  return {
    kind: 'package',
    title,
    url: item.links.npm,
    source: 'npm registry search',
    summary: [
      item.description?.trim() || 'Package matched the research query.',
      item.version ? `Latest matched version: ${item.version}.` : null,
      formatAgeLabel(ageDays) ? `Published ${formatAgeLabel(ageDays)}.` : null
    ]
      .filter(Boolean)
      .join(' '),
    score: clamp(100 - (ageDays ?? 0) / 10, 1, 100),
    metadata: {
      version: item.version,
      releasedAt,
      ageDays
    }
  }
}

export async function searchLocalKnowledge (query: string): Promise<{
  papers: PaperResult[]
  memoryMatches: Awaited<ReturnType<typeof searchMemory>>
}> {
  const [papers, memoryMatches] = await Promise.all([
    searchPapers(query, { useOnlineSources: false }),
    searchMemory(query, 4)
  ])

  return {
    papers: papers.results,
    memoryMatches
  }
}

export async function searchInternetResearch (
  query: string,
  intent: SearchIntent
): Promise<ResearchLead[]> {
  const paperPromise = searchPapers(query, { useOnlineSources: true })

  const githubPromise = fetch(
    `https://api.github.com/search/repositories?q=${encodeURIComponent(
      query
    )}&per_page=5&sort=stars&order=desc`,
    {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'ai-research-assistant/0.1'
      }
    }
  )
    .then(async response => {
      if (!response.ok) {
        return [] as ResearchLead[]
      }

      const payload = (await response.json()) as {
        items?: Array<{
          full_name?: string
          html_url?: string
          description?: string
          stargazers_count?: number
          pushed_at?: string
          updated_at?: string
          language?: string
        }>
      }

      return (payload.items ?? [])
        .map(repositoryLeadFromResult)
        .filter((lead): lead is ResearchLead => Boolean(lead))
    })
    .catch(() => [] as ResearchLead[])

  const npmPromise = fetch(
    `https://registry.npmjs.org/-/v1/search?text=${encodeURIComponent(
      query
    )}&size=5`,
    {
      headers: {
        Accept: 'application/json'
      }
    }
  )
    .then(async response => {
      if (!response.ok) {
        return [] as ResearchLead[]
      }

      const payload = (await response.json()) as {
        objects?: Array<{
          package?: { name?: string; description?: string }
          version?: string
          date?: string
          links?: { npm?: string }
        }>
      }

      return (payload.objects ?? [])
        .map(item => packageLeadFromResult(item))
        .filter((lead): lead is ResearchLead => Boolean(lead))
    })
    .catch(() => [] as ResearchLead[])

  const [paperResults, githubResults, npmResults] = await Promise.all([
    paperPromise,
    githubPromise,
    npmPromise
  ])

  const citedPaperResults = await enrichPaperCitationCounts(
    paperResults.results
  )
  const paperLeads = citedPaperResults.map(paperToLead)
  const intentLead: ResearchLead | null =
    intent.focusTerms.length > 0
      ? {
          kind: 'package',
          title: 'Intent focus',
          url: 'about:blank',
          source: 'agent planner',
          summary: `Planner focus terms: ${intent.focusTerms.join(
            ', '
          )}. Code requested: ${
            intent.wantsCode ? 'yes' : 'no'
          }. Dataset requested: ${
            intent.wantsDataset ? 'yes' : 'no'
          }. Recent work requested: ${intent.wantsRecent ? 'yes' : 'no'}.`,
          score: 1,
          metadata: {
            wantsCode: intent.wantsCode,
            wantsDataset: intent.wantsDataset,
            wantsRecent: intent.wantsRecent
          }
        }
      : null

  return dedupeLeads([
    ...paperLeads,
    ...githubResults,
    ...npmResults,
    ...(intentLead ? [intentLead] : [])
  ])
}

export async function auditRepositoryDependencies (
  repoUrl: string
): Promise<CodeAudit | null> {
  const stubPaper: PaperResult = {
    id: repoUrl,
    title: repoUrl,
    authors: [],
    year: new Date().getFullYear(),
    venue: 'GitHub',
    abstract: 'Repository dependency audit placeholder.',
    url: repoUrl,
    codeUrl: repoUrl,
    tags: [],
    source: 'seed',
    relevance: 1,
    reasons: ['repository audit']
  }

  const audited = await enrichCodeAudit(stubPaper)
  return audited.codeAudit ?? null
}
