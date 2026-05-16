import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import {
  buildAssistantSummary,
  inferSearchIntent,
  searchPapers,
  uniqueByKey
} from '@/lib/paper-search'
import {
  auditRepositoryDependencies,
  enrichPaperCitationCounts,
  searchInternetResearch
} from '@/lib/research-tools'
import {
  loadConversationThread,
  recordConversationTurn,
  recordSearchMemory,
  searchMemory
} from '@/lib/vector-memory'
import type {
  ConversationThread,
  ResearchLead,
  ResearchSettings,
  ResearchStreamEvent,
  ResearchTraceEntry,
  SearchProvider,
  SearchResponse
} from '@/lib/paper-types'

function splitIntoChunks (text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .flatMap(sentence => sentence.match(/.{1,90}(?:\s+|$)/g) ?? [sentence])
    .map(chunk => chunk.trim())
    .filter(Boolean)
}

function normalizeSettings (settings: ResearchSettings): ResearchSettings {
  return {
    provider: settings.provider,
    useOnlineSources: settings.useOnlineSources,
    openrouterModel:
      settings.openrouterModel.trim() ||
      'meta-llama/llama-3.1-8b-instruct:free',
    ollamaBaseUrl: settings.ollamaBaseUrl.trim() || 'http://127.0.0.1:11434',
    ollamaModel: settings.ollamaModel.trim() || 'llama3.1'
  }
}

function createTraceEntry (
  entry: Omit<ResearchTraceEntry, 'id' | 'timestamp'>
): ResearchTraceEntry {
  return {
    id: randomUUID(),
    timestamp: new Date().toISOString(),
    ...entry
  }
}

function summarizeTraceDetails (details: string[], fallback: string): string {
  return details.length > 0 ? details.join(' ') : fallback
}

function formatConversationContext (thread: ConversationThread | null): string {
  if (!thread || thread.messages.length === 0) {
    return ''
  }

  return thread.messages
    .slice(-6)
    .map(message => `${message.role.toUpperCase()}: ${message.content}`)
    .join('\n')
}

function formatProviderLabel (provider: SearchProvider): string {
  if (provider === 'openrouter') return 'OpenRouter'
  if (provider === 'ollama') return 'Ollama'
  return 'local fallback'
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

function createSummaryPrompt (
  query: string,
  intent: ReturnType<typeof inferSearchIntent>,
  results: Awaited<ReturnType<typeof searchPapers>>['results'],
  leads: ResearchLead[],
  trace: ResearchTraceEntry[],
  conversationContext: string
): string {
  const topResults = results.slice(0, 4).map((paper, index) => {
    const authorList = paper.authors.slice(0, 4).join(', ')
    const suffix = paper.authors.length > 4 ? ', et al.' : ''
    const audit = paper.codeAudit
      ? ` repo ${paper.codeAudit.repoName}${
          formatAgeLabel(paper.codeAudit.ageDays)
            ? `, ${formatAgeLabel(paper.codeAudit.ageDays)}`
            : ''
        }`
      : ''

    return `${index + 1}. ${paper.title} (${
      paper.year
    }) by ${authorList}${suffix}. Code: ${
      paper.codeUrl ? 'yes' : 'no'
    }. Dataset: ${paper.datasetUrl ? 'yes' : 'no'}.${audit}`
  })

  const topLeads = leads
    .slice(0, 6)
    .map(
      (lead, index) =>
        `${index + 1}. [${lead.kind}] ${lead.title} - ${lead.summary}`
    )
  const traceSummaries = trace.map(step => `- ${step.title}: ${step.summary}`)

  return [
    `User query: ${query}`,
    `Intent summary: ${intent.summary}`,
    `Focus terms: ${intent.focusTerms.join(', ') || 'none'}`,
    `Needs code: ${intent.wantsCode ? 'yes' : 'no'}`,
    `Needs dataset: ${intent.wantsDataset ? 'yes' : 'no'}`,
    `Needs recent work: ${intent.wantsRecent ? 'yes' : 'no'}`,
    conversationContext ? 'Conversation memory:' : '',
    conversationContext || '',
    'Top paper results:',
    ...topResults,
    'Research leads from web and repositories:',
    ...topLeads,
    'Agent trace:',
    ...traceSummaries,
    'Write a concise research answer. Lead with the strongest paper match, then call out code, dataset, repository freshness, and stale dependency risks when available. Do not mention hidden chain-of-thought; summarize only the observable steps and findings.'
  ].join('\n')
}

function generateSearchVariants (
  query: string,
  intent: ReturnType<typeof inferSearchIntent>
): string[] {
  const variants = new Set<string>()
  variants.add(query)

  const focus = intent.focusTerms.join(' ')
  if (focus) variants.add(focus)

  if (intent.wantsCode) variants.add(`${query} code repository github`)
  if (intent.wantsDataset) variants.add(`${query} dataset`)
  if (intent.wantsRecent) variants.add(`${query} recent`) // bias towards recent work

  // fallback broadened form: drop stop words and keep main terms
  const broad = intent.focusTerms.slice(0, 6).join(' ')
  if (broad) variants.add(broad)

  return Array.from(variants)
}

async function callBrainModel (
  provider: SearchProvider,
  settings: ResearchSettings,
  prompt: string
): Promise<string | null> {
  if (provider === 'local') {
    return null
  }

  async function fetchWithTimeout (
    url: string,
    opts: RequestInit,
    timeout = 15000,
    retries = 1
  ): Promise<Response> {
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      const controller = new AbortController()
      const id = setTimeout(() => controller.abort(), timeout)

      try {
        const res = await fetch(url, { ...opts, signal: controller.signal })
        clearTimeout(id)
        return res
      } catch (err) {
        clearTimeout(id)
        if (attempt === retries) throw err
        // small backoff
        await new Promise(r => setTimeout(r, 250 * (attempt + 1)))
      }
    }
    // unreachable
    throw new Error('fetchWithTimeout failed')
  }

  if (provider === 'openrouter') {
    const apiKey = process.env.OPENROUTER_API_KEY || ''

    if (!apiKey) {
      return null
    }

    const response = await fetchWithTimeout(
      'https://openrouter.ai/api/v1/chat/completions',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer':
            process.env.OPENROUTER_SITE_URL ?? 'http://localhost:3000',
          'X-Title': process.env.OPENROUTER_APP_NAME ?? 'AI Research Assistant'
        },
        body: JSON.stringify({
          model:
            settings.openrouterModel ||
            process.env.OPENROUTER_MODEL ||
            'meta-llama/llama-3.1-8b-instruct:free',
          messages: [
            {
              role: 'system',
              content:
                'You are a precise research agent for papers, repositories, and package audits. Return a concise answer in 4 to 7 sentences.'
            },
            {
              role: 'user',
              content: prompt
            }
          ]
        })
      },
      15_000,
      1
    )

    if (!response.ok) {
      return null
    }

    const payload = await response.json()

    // validate shape
    const OpenRouterSchema = z.object({
      choices: z
        .array(
          z
            .object({
              message: z.object({ content: z.string().optional() }).optional()
            })
            .optional()
        )
        .optional()
    })

    const parsed = OpenRouterSchema.safeParse(payload)
    if (!parsed.success) return null

    return parsed.data.choices?.[0]?.message?.content?.trim() ?? null
  }

  const baseUrl = (
    settings.ollamaBaseUrl ||
    process.env.OLLAMA_BASE_URL ||
    'http://127.0.0.1:11434'
  ).replace(/\/$/, '')
  const response = await fetchWithTimeout(
    `${baseUrl}/api/chat`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: settings.ollamaModel || process.env.OLLAMA_MODEL || 'llama3.1',
        messages: [
          {
            role: 'system',
            content:
              'You are a precise research agent for papers, repositories, and package audits. Return a concise answer in 4 to 7 sentences.'
          },
          {
            role: 'user',
            content: prompt
          }
        ],
        stream: false
      })
    },
    15_000,
    1
  )

  if (!response.ok) {
    return null
  }

  const payload = await response.json()

  const OllamaSchema = z.object({
    message: z.object({ content: z.string().optional() }).optional()
  })
  const parsed = OllamaSchema.safeParse(payload)
  if (!parsed.success) return null
  return parsed.data.message?.content?.trim() ?? null
}

function buildFallbackSummary (
  query: string,
  intent: ReturnType<typeof inferSearchIntent>,
  results: Awaited<ReturnType<typeof searchPapers>>['results'],
  leads: ResearchLead[],
  audits: Array<{
    repoUrl: string
    ageDays?: number
    packageAudits: number
    stalePackages: number
  }>
): string {
  const base = buildAssistantSummary(query, intent, results)
  const leadNote =
    leads.length > 0
      ? ` I also checked ${leads.length} external leads across papers, repositories, and packages.`
      : ''
  const auditNote =
    audits.length > 0
      ? ` Repository audits covered ${audits.length} codebases; ${
          audits.filter(item => item.stalePackages > 0).length
        } had stale dependencies.`
      : ''

  return `${base}${leadNote}${auditNote}`
}

export async function* runResearchPipeline (
  query: string,
  settingsInput: ResearchSettings,
  conversationId?: string
): AsyncGenerator<ResearchStreamEvent> {
  const settings = normalizeSettings(settingsInput)
  const intent = inferSearchIntent(query)
  const trace: ResearchTraceEntry[] = []
  const activeConversationId = conversationId ?? randomUUID()
  const conversationThread = conversationId
    ? await loadConversationThread(conversationId)
    : null
  const conversationContext = formatConversationContext(conversationThread)

  const plannerStep = createTraceEntry({
    kind: 'plan',
    title: 'Plan the research',
    summary: `Using ${formatProviderLabel(
      settings.provider
    )} as the brain and prioritizing memory, local papers, web leads, and repository audits.`,
    status: 'completed',
    details: [
      `Focus terms: ${
        intent.focusTerms.length > 0 ? intent.focusTerms.join(', ') : 'none'
      }.`,
      `Code requested: ${intent.wantsCode ? 'yes' : 'no'}. Dataset requested: ${
        intent.wantsDataset ? 'yes' : 'no'
      }. Recent work requested: ${intent.wantsRecent ? 'yes' : 'no'}.`
    ]
  })
  trace.push(plannerStep)
  yield { type: 'trace-step', trace: plannerStep }
  yield { type: 'status', stage: 'planner', message: plannerStep.summary }

  const memoryMatches = await searchMemory(query, 4)
  const memoryStep = createTraceEntry({
    kind: 'tool',
    toolName: 'memory_search',
    title: 'Retrieve memory',
    summary: `Memory search found ${memoryMatches.length} related notes and prior searches.`,
    status: 'completed',
    details:
      memoryMatches.length > 0
        ? memoryMatches
            .slice(0, 4)
            .map(
              match =>
                `${match.title} (${Math.round(match.score * 100)}% match)`
            )
        : ['No nearby memory matches surfaced.']
  })
  trace.push(memoryStep)
  yield { type: 'trace-step', trace: memoryStep }
  yield { type: 'status', stage: 'memory', message: memoryStep.summary }

  // Iterative search: try several query variants until we have good candidates
  const variants = generateSearchVariants(query, intent)
  let aggregatedResults: Awaited<ReturnType<typeof searchPapers>>['results'] =
    []
  let attempt = 0
  for (const v of variants) {
    attempt += 1
    const payload = await searchPapers(v, {
      useOnlineSources: settings.useOnlineSources
    })
    const got = payload.results
    aggregatedResults = uniqueByKey([...aggregatedResults, ...got])

    const attemptStep = createTraceEntry({
      kind: 'tool',
      toolName: 'openalex_knowledge',
      title: `Search OpenAlex (attempt ${attempt})`,
      summary: `Tried variant: "${v}" and found ${got.length} candidates (aggregate ${aggregatedResults.length}).`,
      status: 'completed',
      details: got
        .slice(0, 6)
        .map(p => `${p.title} (${p.year}) - ${p.relevance}% relevance.`)
    })

    trace.push(attemptStep)
    yield { type: 'trace-step', trace: attemptStep }
    yield { type: 'status', stage: 'retriever', message: attemptStep.summary }

    // If we have at least 3 candidates and at least one strong match, stop
    const strong = aggregatedResults.some(p => p.relevance >= 60)
    if (aggregatedResults.length >= 3 && strong) break
  }

  const citedResults = await enrichPaperCitationCounts(aggregatedResults)
  const openAlex = citedResults.slice(0, 6)

  const internetLeads = await searchInternetResearch(query, intent)
  const internetStep = createTraceEntry({
    kind: 'tool',
    toolName: 'internet_search',
    title: 'Search the web',
    summary: `Internet search surfaced ${internetLeads.length} additional leads across papers, GitHub repositories, and npm packages.`,
    status: 'completed',
    details: internetLeads
      .slice(0, 6)
      .map(lead => `${lead.title} [${lead.kind}] - ${lead.summary}`)
  })
  trace.push(internetStep)
  yield { type: 'trace-step', trace: internetStep }

  const repositoryTargets = Array.from(
    new Set([
      ...openAlex
        .map(paper => paper.codeUrl)
        .filter((url): url is string => Boolean(url)),
      ...internetLeads
        .filter(lead => lead.kind === 'repository')
        .map(lead => lead.url)
    ])
  ).slice(0, 6)

  const auditSummaries: Array<{
    repoUrl: string
    ageDays?: number
    packageAudits: number
    stalePackages: number
  }> = []
  const auditedopenAlex = await Promise.all(
    openAlex.map(async paper => {
      if (!paper.codeUrl || !repositoryTargets.includes(paper.codeUrl)) {
        return paper
      }

      const codeAudit = await auditRepositoryDependencies(paper.codeUrl)

      if (codeAudit) {
        auditSummaries.push({
          repoUrl: paper.codeUrl,
          ageDays: codeAudit.ageDays,
          packageAudits: codeAudit.packageAudits.length,
          stalePackages: codeAudit.packageAudits.filter(
            pkg => pkg.status === 'stale'
          ).length
        })
      }

      return codeAudit ? { ...paper, codeAudit } : paper
    })
  )

  const auditedRepositoryLeads = await Promise.all(
    internetLeads
      .filter(lead => lead.kind === 'repository')
      .filter(lead => repositoryTargets.includes(lead.url))
      .map(async lead => {
        const codeAudit = await auditRepositoryDependencies(lead.url)

        if (codeAudit) {
          auditSummaries.push({
            repoUrl: lead.url,
            ageDays: codeAudit.ageDays,
            packageAudits: codeAudit.packageAudits.length,
            stalePackages: codeAudit.packageAudits.filter(
              pkg => pkg.status === 'stale'
            ).length
          })
        }

        return { lead, codeAudit }
      })
  )

  const auditedRepositoryLeadCount = auditedRepositoryLeads.filter(
    ({ codeAudit }) => Boolean(codeAudit)
  ).length

  const repoAuditStep = createTraceEntry({
    kind: 'tool',
    toolName: 'repository_audit',
    title: 'Audit repositories',
    summary:
      auditSummaries.length > 0
        ? `Audited ${auditSummaries.length} repositories for code freshness and dependency age.`
        : 'No repository URLs were available to audit.',
    status: auditSummaries.length > 0 ? 'completed' : 'skipped',
    details:
      auditSummaries.length > 0
        ? auditSummaries.map(
            summary =>
              `${summary.repoUrl} - ${summary.packageAudits} packages checked, ${summary.stalePackages} stale.`
          )
        : [
            'No GitHub repository links were found among the current candidates.'
          ]
  })
  trace.push(repoAuditStep)
  yield { type: 'trace-step', trace: repoAuditStep }
  if (auditSummaries.length > 0 || auditedRepositoryLeadCount > 0) {
    yield { type: 'status', stage: 'verifier', message: repoAuditStep.summary }
  }

  const leads = internetLeads
  const summaryPrompt = createSummaryPrompt(
    query,
    intent,
    auditedopenAlex,
    leads,
    trace,
    conversationContext
  )
  const providerSummary = await callBrainModel(
    settings.provider,
    settings,
    summaryPrompt
  )
  const summary =
    providerSummary?.trim() ||
    buildFallbackSummary(query, intent, auditedopenAlex, leads, auditSummaries)

  const synthesisStep = createTraceEntry({
    kind: 'synthesis',
    title: 'Synthesize the answer',
    summary: providerSummary
      ? `Final answer generated with ${formatProviderLabel(settings.provider)}.`
      : 'Used the local fallback summary because the selected brain was unavailable.',
    status: 'completed',
    details: summarizeTraceDetails(
      [
        `Model provider: ${formatProviderLabel(settings.provider)}.`,
        `Paper results: ${auditedopenAlex.length}.`,
        `External leads: ${leads.length}.`,
        `Repository audits: ${auditSummaries.length}.`,
        `Repository search hits audited: ${auditedRepositoryLeadCount}.`
      ],
      'Summary generated from tool outputs.'
    )
      .split('. ')
      .filter(Boolean)
  })
  trace.push(synthesisStep)
  yield { type: 'trace-step', trace: synthesisStep }
  yield {
    type: 'status',
    stage: 'synthesizer',
    message: synthesisStep.summary
  }

  for (const chunk of splitIntoChunks(summary)) {
    yield {
      type: 'summary-delta',
      delta: `${chunk} `
    }
  }

  const response: SearchResponse = {
    query,
    provider: settings.provider,
    rewrittenQuery: query,
    intent,
    conversationId: activeConversationId,
    summary,
    results: auditedopenAlex,
    leads,
    trace,
    sources: ['OpenAlex', 'GitHub search', 'npm registry', 'Vector memory'],
    fallbackUsed: !settings.useOnlineSources && leads.length === 0,
    memoryMatches
  }

  await recordSearchMemory({
    query,
    provider: settings.provider,
    summary,
    resultIds: auditedopenAlex.map(result => result.id),
    resultCount: auditedopenAlex.length,
    intent: intent.summary
  })

  await recordConversationTurn({
    conversationId: activeConversationId,
    title: conversationThread?.title ?? query.slice(0, 72),
    query,
    response: summary,
    provider: settings.provider,
    intent: intent.summary,
    resultIds: auditedopenAlex.map(result => result.id),
    resultCount: auditedopenAlex.length,
    papers: auditedopenAlex
  })

  const memorySaveStep = createTraceEntry({
    kind: 'tool',
    toolName: 'memory_save',
    title: 'Persist the search',
    summary:
      'Saved the search summary and result references into vector memory.',
    status: 'completed',
    details: [
      `Stored ${auditedopenAlex.length} result ids for later retrieval.`,
      `Memory matches were kept at ${memoryMatches.length}.`
    ]
  })
  trace.push(memorySaveStep)
  yield { type: 'trace-step', trace: memorySaveStep }

  yield {
    type: 'summary-final',
    message: summary
  }

  yield {
    type: 'results',
    query,
    provider: settings.provider,
    intent,
    rewrittenQuery: query,
    conversationId: activeConversationId,
    results: auditedopenAlex,
    leads,
    trace,
    sources: response.sources,
    fallbackUsed: response.fallbackUsed,
    memoryMatches
  }

  yield {
    type: 'final',
    response
  }
}
