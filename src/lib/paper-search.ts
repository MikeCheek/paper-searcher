import type {
  ArxivSource,
  CodeAudit,
  PackageAudit,
  PaperResult,
  SearchIntent
} from '@/lib/paper-types'

type SeedPaper = Omit<PaperResult, 'relevance' | 'reasons'>

export interface SearchOptions {
  useOnlineSources?: boolean
}

const STOP_WORDS = new Set([
  'a',
  'an',
  'and',
  'best',
  'can',
  'for',
  'find',
  'how',
  'is',
  'latest',
  'looking',
  'me',
  'most',
  'new',
  'of',
  'on',
  'paper',
  'papers',
  'please',
  'search',
  'show',
  'the',
  'this',
  'to',
  'want',
  'with',
  'work',
  'what',
  'where',
  'you',
  'your'
])

// const seedCorpus: SeedPaper[] = [
//   {
//     id: "attention-is-all-you-need",
//     title: "Attention Is All You Need",
//     authors: ["Ashish Vaswani", "Noam Shazeer", "Niki Parmar", "Jakob Uszkoreit", "Llion Jones", "Aidan N. Gomez", "Łukasz Kaiser", "Illia Polosukhin"],
//     year: 2017,
//     venue: "NeurIPS",
//     abstract: "Introduced the Transformer architecture and replaced recurrence with attention for sequence modeling.",
//     url: "https://arxiv.org/abs/1706.03762",
//     doi: "10.48550/arXiv.1706.03762",
//     codeUrl: "https://github.com/tensorflow/tensor2tensor",
//     datasetUrl: "https://www.statmt.org/wmt14/translation-task.html",
//     tags: ["transformer", "attention", "sequence modeling", "NLP"],
//     source: "seed",
//   },
//   {
//     id: "segment-anything",
//     title: "Segment Anything",
//     authors: ["Alexander Kirillov", "Eric Mintun", "Nikhila Ravi", "Hannah Mao", "Chloe Rolland", "Piotr Dollár", "Ross Girshick", "Kaiming He"],
//     year: 2023,
//     venue: "ICCV",
//     abstract: "A promptable foundation model for image segmentation trained on the large-scale SA-1B dataset.",
//     url: "https://arxiv.org/abs/2304.02643",
//     doi: "10.48550/arXiv.2304.02643",
//     codeUrl: "https://github.com/facebookresearch/segment-anything",
//     datasetUrl: "https://ai.meta.com/datasets/segment-anything/",
//     tags: ["computer vision", "segmentation", "foundation model", "promptable"],
//     source: "seed",
//   },
//   {
//     id: "lora",
//     title: "LoRA: Low-Rank Adaptation of Large Language Models",
//     authors: ["Edward J. Hu", "Yelong Shen", "Phillip Wallis", "Zeyuan Allen-Zhu", "Yuanzhi Li", "Shean Wang", "Lu Wang", "Weizhu Chen"],
//     year: 2021,
//     venue: "ICLR",
//     abstract: "Proposed a parameter-efficient fine-tuning method that injects low-rank matrices into large models.",
//     url: "https://arxiv.org/abs/2106.09685",
//     doi: "10.48550/arXiv.2106.09685",
//     codeUrl: "https://github.com/microsoft/LoRA",
//     datasetUrl: "https://huggingface.co/datasets",
//     tags: ["llm", "fine-tuning", "parameter-efficient", "adaptation"],
//     source: "seed",
//   },
//   {
//     id: "denoising-diffusion-probabilistic-models",
//     title: "Denoising Diffusion Probabilistic Models",
//     authors: ["Jonathan Ho", "Ajay Jain", "Pieter Abbeel"],
//     year: 2020,
//     venue: "NeurIPS",
//     abstract: "Formalized diffusion probabilistic models and demonstrated strong sample quality in image generation.",
//     url: "https://arxiv.org/abs/2006.11239",
//     doi: "10.48550/arXiv.2006.11239",
//     codeUrl: "https://github.com/hojonathanho/diffusion",
//     datasetUrl: "https://www.cs.toronto.edu/~kriz/cifar.html",
//     tags: ["diffusion", "probabilistic modeling", "generative AI"],
//     source: "seed",
//   },
//   {
//     id: "clip",
//     title: "Learning Transferable Visual Models From Natural Language Supervision",
//     authors: ["Alec Radford", "Jong Wook Kim", "Chris Hallacy", "Aditya Ramesh", "Gabriel Goh", "Sandhini Agarwal", "Ilya Sutskever"],
//     year: 2021,
//     venue: "ICML",
//     abstract: "Introduced CLIP, a contrastive image-text pretraining system for zero-shot transfer.",
//     url: "https://arxiv.org/abs/2103.00020",
//     doi: "10.48550/arXiv.2103.00020",
//     codeUrl: "https://github.com/openai/CLIP",
//     datasetUrl: "https://github.com/openai/CLIP#notes",
//     tags: ["vision-language", "contrastive learning", "zero-shot"],
//     source: "seed",
//   },
//   {
//     id: "retrieval-augmented-generation",
//     title: "Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks",
//     authors: ["Patrick Lewis", "Ethan Perez", "Aleksandra Piktus", "Fabio Petroni", "Vladimir Karpukhin", "Mike Lewis", "et al."],
//     year: 2020,
//     venue: "NeurIPS",
//     abstract: "Combined parametric generation with external retrieval for knowledge-intensive question answering and generation.",
//     url: "https://arxiv.org/abs/2005.11401",
//     doi: "10.48550/arXiv.2005.11401",
//     codeUrl: "https://github.com/facebookresearch/DPR",
//     datasetUrl: "https://github.com/facebookresearch/DPR#pre-trained-retriever-checkpoints",
//     tags: ["retrieval", "generation", "knowledge-intensive NLP"],
//     source: "seed",
//   },
// ];

function normalizeText (value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9\s]/g, ' ')
}

function tokenize (value: string): string[] {
  return normalizeText(value)
    .split(/\s+/)
    .map(token => token.trim())
    .filter(token => token.length > 2 && !STOP_WORDS.has(token))
}

function decodeXmlEntities (value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
}

function extractFirstMatch (
  value: string,
  pattern: RegExp
): string | undefined {
  const match = value.match(pattern)
  return match?.[1]?.trim()
}

function extractAllMatches (
  value: string,
  pattern: RegExp
): string[] {
  return Array.from(value.matchAll(pattern))
    .map(match => match[1]?.trim())
    .filter((entry): entry is string => Boolean(entry))
}

function normalizePaperKey (paper: Pick<PaperResult, 'doi' | 'title' | 'arxivId'>): string {
  return (
    paper.doi?.trim().toLowerCase() ||
    paper.arxivId?.trim().toLowerCase() ||
    normalizeText(paper.title).replace(/\s+/g, ' ').trim()
  )
}

function formatCitationCount (value?: number): string | null {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    return null
  }

  if (value >= 1000) {
    return `${Math.round(value / 100) / 10}k citations`
  }

  return `${value} citations`
}

function scorePaper (
  paper: SeedPaper | PaperResult,
  query: string
): { relevance: number; reasons: string[] } {
  const normalizedQuery = normalizeText(query)
  const queryTokens = tokenize(query)
  const normalizedPhrase = normalizedQuery.replace(/\s+/g, ' ').trim()
  const haystack = normalizeText(
    [
      paper.title,
      paper.abstract,
      paper.venue,
      paper.tags.join(' '),
      paper.authors.join(' ')
    ].join(' ')
  )
  const title = normalizeText(paper.title)
  const reasons: string[] = []
  let score = 0

  if (normalizedPhrase && title.includes(normalizedPhrase)) {
    score += 24
    reasons.push('title phrase match')
  }

  queryTokens.forEach(token => {
    if (title.includes(token)) {
      score += 20
      reasons.push(`title: ${token}`)
    }

    if (haystack.includes(token)) {
      score += 6
      if (!reasons.includes(`topic: ${token}`)) {
        reasons.push(`topic: ${token}`)
      }
    }
  })

  const overlapCount = queryTokens.filter(token => haystack.includes(token)).length
  if (overlapCount > 1) {
    score += overlapCount * 4
    reasons.push(`topic overlap: ${overlapCount}`)
  }

  if (normalizedQuery.includes('code') && paper.codeUrl) {
    score += 8
    reasons.push('code link available')
  }

  if (normalizedQuery.includes('dataset') && paper.datasetUrl) {
    score += 8
    reasons.push('dataset link available')
  }

  if (
    normalizedQuery.includes('recent') ||
    normalizedQuery.includes('latest')
  ) {
    score += Math.max(0, 12 - Math.max(0, 2026 - paper.year))
    reasons.push(`recentness: ${paper.year}`)
  }

  if (paper.citationCount && paper.citationCount > 0) {
    score += Math.min(12, Math.log10(paper.citationCount + 1) * 4)
    const label = formatCitationCount(paper.citationCount)
    if (label) {
      reasons.push(label)
    }
  }

  if (score === 0) {
    score = 2
  }

  return {
    relevance: Math.min(99, score),
    reasons: Array.from(new Set(reasons)).slice(0, 4)
  }
}

export function inferSearchIntent (query: string): SearchIntent {
  const normalized = normalizeText(query)
  const focusTerms = tokenize(query).slice(0, 6)

  return {
    summary:
      focusTerms.length > 0
        ? `Looking for work around ${focusTerms.join(', ')}.`
        : 'Looking for papers that best match the request.',
    focusTerms,
    wantsCode:
      normalized.includes('code') ||
      normalized.includes('repo') ||
      normalized.includes('github'),
    wantsDataset: normalized.includes('dataset') || normalized.includes('data'),
    wantsRecent:
      normalized.includes('latest') ||
      normalized.includes('recent') ||
      normalized.includes('2024') ||
      normalized.includes('2025') ||
      normalized.includes('2026')
  }
}

// export function searchSeedCorpus(query: string): PaperResult[] {
//   return seedCorpus
//     .map((paper) => {
//       const scored = scorePaper(paper, query);
//       return {
//         ...paper,
//         relevance: scored.relevance,
//         reasons: scored.reasons,
//       } satisfies PaperResult;
//     })
//     .sort((left, right) => right.relevance - left.relevance)
//     .slice(0, 6);
// }

interface OpenAlexWork {
  id?: string
  doi?: string
  title?: string
  publication_year?: number
  cited_by_count?: number
  authorships?: Array<{
    author?: {
      display_name?: string
    }
  }>
  primary_location?: {
    landing_page_url?: string
    pdf_url?: string
    source?: {
      display_name?: string
    }
  }
  abstract_inverted_index?: Record<string, number[]>
  concepts?: Array<{
    display_name?: string
  }>
}

function decodeOpenAlexAbstract (
  invertedIndex?: Record<string, number[]>
): string {
  if (!invertedIndex) {
    return ''
  }

  const tokens: string[] = []

  Object.entries(invertedIndex).forEach(([word, positions]) => {
    positions.forEach(position => {
      tokens[position] = word
    })
  })

  return tokens.filter(Boolean).join(' ')
}

function normalizeOpenAlexWork (
  work: OpenAlexWork,
  query: string
): PaperResult | null {
  const title = work.title?.trim()

  if (!title) {
    return null
  }

  const abstract =
    decodeOpenAlexAbstract(work.abstract_inverted_index) ||
    `OpenAlex indexed work matched for ${title}.`
  const authors = (work.authorships ?? [])
    .map(authorship => authorship.author?.display_name?.trim())
    .filter((name): name is string => Boolean(name))

  const result: PaperResult = {
    id: work.id ?? title,
    title,
    authors: authors.slice(0, 10),
    year: work.publication_year ?? new Date().getFullYear(),
    venue: work.primary_location?.source?.display_name ?? 'OpenAlex',
    abstract,
    url:
      work.primary_location?.landing_page_url ??
      work.primary_location?.pdf_url ??
      work.doi ??
      work.id ??
      'https://openalex.org',
    doi: work.doi,
    tags: (work.concepts ?? [])
      .map(concept => concept.display_name ?? '')
      .filter(Boolean)
      .slice(0, 5),
    source: 'openalex',
    citationCount: work.cited_by_count,
    citationSource:
      typeof work.cited_by_count === 'number' ? 'openalex' : undefined,
    relevance: 1,
    reasons: ['OpenAlex match']
  }

  const scored = scorePaper(result, query)

  return {
    ...result,
    relevance: scored.relevance,
    reasons: scored.reasons.length > 0 ? scored.reasons : ['OpenAlex match']
  }
}

export async function searchOpenAlex (
  query: string,
  enabled = false
): Promise<PaperResult[]> {
  if (!enabled) {
    return []
  }

  const abortController = new AbortController()
  const timeout = setTimeout(() => abortController.abort(), 4500)

  try {
    const response = await fetch(
      `https://api.openalex.org/works?search=${encodeURIComponent(
        query
      )}&per-page=6`,
      {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'ai-research-assistant/0.1'
        },
        signal: abortController.signal
      }
    )

    if (!response.ok) {
      return []
    }

    const payload = (await response.json()) as { results?: OpenAlexWork[] }
    return (payload.results ?? [])
      .map(work => normalizeOpenAlexWork(work, query))
      .filter((paper): paper is PaperResult => Boolean(paper))
      .sort((left, right) => right.relevance - left.relevance)
      .slice(0, 6)
  } catch {
    return []
  } finally {
    clearTimeout(timeout)
  }
}

function parseArxivId (value?: string): string | undefined {
  if (!value) {
    return undefined
  }

  const candidate = value.split('/').pop() ?? value
  return candidate.replace(/v\d+$/u, '')
}

function normalizeArxivSource (
  source: ArxivSource,
  query: string
): PaperResult | null {
  const title = source.title.trim()

  if (!title) {
    return null
  }

  const paper: PaperResult = {
    id: source.arxivId || source.id || title,
    title,
    authors: source.authors.slice(0, 10),
    year: source.publishedAt ? new Date(source.publishedAt).getFullYear() : new Date().getFullYear(),
    venue: source.primaryCategory ? `arXiv ${source.primaryCategory}` : 'arXiv',
    abstract: source.abstract || `ArXiv paper matched for ${title}.`,
    url: source.url || `https://arxiv.org/abs/${source.arxivId}`,
    doi: source.doi,
    tags: Array.from(
      new Set([...(source.categories ?? []), source.primaryCategory].filter((value): value is string => Boolean(value)))
    ).slice(0, 6),
    source: 'arxiv',
    arxivId: source.arxivId,
    relevance: 1,
    reasons: ['ArXiv match']
  }

  if (source.pdfUrl) {
    paper.codeUrl = source.pdfUrl
  }

  const scored = scorePaper(paper, query)

  return {
    ...paper,
    relevance: scored.relevance,
    reasons: scored.reasons.length > 0 ? scored.reasons : ['ArXiv match']
  }
}

function parseArxivFeed (xml: string): ArxivSource[] {
  return Array.from(xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g))
    .map(match => {
      const entryXml = match[1]
      const id = extractFirstMatch(entryXml, /<id>([\s\S]*?)<\/id>/)
      const title = decodeXmlEntities(
        extractFirstMatch(entryXml, /<title>([\s\S]*?)<\/title>/) ?? ''
      )

      if (!id || !title) {
        return null
      }

      const authors = extractAllMatches(
        entryXml,
        /<author>\s*<name>([\s\S]*?)<\/name>\s*<\/author>/g
      ).map(author => decodeXmlEntities(author))
      const categories = Array.from(
        new Set([
          ...extractAllMatches(entryXml, /<category[^>]*term="([^"]+)"/g),
          extractFirstMatch(entryXml, /<arxiv:primary_category[^>]*term="([^"]+)"/)
        ].filter((value): value is string => Boolean(value)))
      )

      return {
        id,
        arxivId: parseArxivId(id) ?? id,
        title,
        authors,
        abstract: decodeXmlEntities(
          extractFirstMatch(entryXml, /<summary>([\s\S]*?)<\/summary>/) ?? ''
        ),
        url: id,
        pdfUrl:
          extractFirstMatch(entryXml, /<link[^>]*title="pdf"[^>]*href="([^"]+)"/) ??
          extractFirstMatch(entryXml, /<link[^>]*type="application\/pdf"[^>]*href="([^"]+)"/),
        doi: extractFirstMatch(entryXml, /<arxiv:doi>([\s\S]*?)<\/arxiv:doi>/),
        publishedAt: extractFirstMatch(entryXml, /<published>([\s\S]*?)<\/published>/),
        updatedAt: extractFirstMatch(entryXml, /<updated>([\s\S]*?)<\/updated>/),
        primaryCategory:
          extractFirstMatch(entryXml, /<arxiv:primary_category[^>]*term="([^"]+)"/) ??
          categories[0],
        categories,
        comment: extractFirstMatch(entryXml, /<arxiv:comment>([\s\S]*?)<\/arxiv:comment>/)
      } satisfies ArxivSource
    })
    .filter((entry): entry is ArxivSource => Boolean(entry))
}

export async function searchArXiv (
  query: string,
  enabled = false
): Promise<PaperResult[]> {
  if (!enabled) {
    return []
  }

  const abortController = new AbortController()
  const timeout = setTimeout(() => abortController.abort(), 5500)

  try {
    const response = await fetch(
      `https://export.arxiv.org/api/query?search_query=${encodeURIComponent(
        `all:${query}`
      )}&start=0&max_results=8&sortBy=relevance&sortOrder=descending`,
      {
        headers: {
          Accept: 'application/atom+xml',
          'User-Agent': 'ai-research-assistant/0.1'
        },
        signal: abortController.signal
      }
    )

    if (!response.ok) {
      return []
    }

    const payload = await response.text()
    return parseArxivFeed(payload)
      .map(entry => normalizeArxivSource(entry, query))
      .filter((paper): paper is PaperResult => Boolean(paper))
      .sort((left, right) => right.relevance - left.relevance)
      .slice(0, 6)
  } catch {
    return []
  } finally {
    clearTimeout(timeout)
  }
}

function parseGithubRepo (
  codeUrl: string
): { owner: string; repo: string } | null {
  try {
    const parsed = new URL(codeUrl)

    if (!parsed.hostname.includes('github.com')) {
      return null
    }

    const segments = parsed.pathname.split('/').filter(Boolean)

    if (segments.length < 2) {
      return null
    }

    return {
      owner: segments[0],
      repo: segments[1].replace(/\.git$/u, '')
    }
  } catch {
    return null
  }
}

function normalizeDeclaredVersion (version: string): string {
  return version.replace(/^[~^><=\s]+/, '').trim()
}

async function inspectPackage (
  packageName: string,
  declaredVersion: string
): Promise<PackageAudit> {
  try {
    const response = await fetch(
      `https://registry.npmjs.org/${encodeURIComponent(packageName)}`,
      {
        headers: {
          Accept: 'application/json'
        }
      }
    )

    if (!response.ok) {
      return {
        name: packageName,
        declaredVersion,
        status: 'unknown'
      }
    }

    const registry = (await response.json()) as {
      'dist-tags'?: {
        latest?: string
      }
      time?: Record<string, string>
    }

    const latestVersion = registry['dist-tags']?.latest
    const releaseVersion =
      latestVersion ?? normalizeDeclaredVersion(declaredVersion)
    const releasedAt = releaseVersion
      ? registry.time?.[releaseVersion]
      : undefined
    const ageDays = releasedAt
      ? Math.max(
          0,
          Math.round((Date.now() - new Date(releasedAt).getTime()) / 86_400_000)
        )
      : undefined
    const normalizedDeclared = normalizeDeclaredVersion(declaredVersion)
    const status: PackageAudit['status'] =
      latestVersion && normalizedDeclared === latestVersion
        ? 'fresh'
        : latestVersion && normalizedDeclared !== latestVersion
        ? 'stale'
        : 'unknown'

    return {
      name: packageName,
      declaredVersion,
      latestVersion,
      releasedAt,
      ageDays,
      status
    }
  } catch {
    return {
      name: packageName,
      declaredVersion,
      status: 'unknown'
    }
  }
}

export async function enrichCodeAudit (
  paper: PaperResult
): Promise<PaperResult> {
  if (!paper.codeUrl) {
    return paper
  }

  const repo = parseGithubRepo(paper.codeUrl)

  if (!repo) {
    return paper
  }

  const repoResponse = await fetch(
    `https://api.github.com/repos/${repo.owner}/${repo.repo}`,
    {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'ai-research-assistant/0.1'
      }
    }
  )

  if (!repoResponse.ok) {
    return paper
  }

  const repoJson = (await repoResponse.json()) as {
    pushed_at?: string
    updated_at?: string
    full_name?: string
  }
  const pushedAt = repoJson.pushed_at ?? repoJson.updated_at
  const ageDays = pushedAt
    ? Math.max(
        0,
        Math.round((Date.now() - new Date(pushedAt).getTime()) / 86_400_000)
      )
    : undefined

  const packageResponse = await fetch(
    `https://api.github.com/repos/${repo.owner}/${repo.repo}/contents/package.json`,
    {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'ai-research-assistant/0.1'
      }
    }
  )

  let packageAudits: PackageAudit[] = []

  if (packageResponse.ok) {
    const packagePayload = (await packageResponse.json()) as {
      content?: string
      encoding?: string
    }

    if (packagePayload.content && packagePayload.encoding === 'base64') {
      const decoded = Buffer.from(packagePayload.content, 'base64').toString(
        'utf8'
      )

      try {
        const parsed = JSON.parse(decoded) as {
          dependencies?: Record<string, string>
          devDependencies?: Record<string, string>
        }

        const topPackages = [
          ...Object.entries(parsed.dependencies ?? {}),
          ...Object.entries(parsed.devDependencies ?? {})
        ]
          .slice(0, 4)
          .map(([name, version]) => inspectPackage(name, version))

        packageAudits = await Promise.all(topPackages)
      } catch {
        packageAudits = []
      }
    }
  }

  const codeAudit: CodeAudit = {
    repoName: repoJson.full_name ?? `${repo.owner}/${repo.repo}`,
    pushedAt,
    ageDays,
    packageAudits
  }

  return {
    ...paper,
    codeAudit
  }
}

export function uniqueByKey (papers: PaperResult[]): PaperResult[] {
  const seen = new Set<string>()

  return papers.filter(paper => {
    const key = normalizePaperKey(paper)

    if (seen.has(key)) {
      return false
    }

    seen.add(key)
    return true
  })
}

export function buildAssistantSummary (
  query: string,
  intent: SearchIntent,
  results: PaperResult[]
): string {
  if (results.length === 0) {
    return `I could not find a strong match for "${query}" yet. Try a broader phrasing, a method name, or the dataset / domain you care about.`
  }

  const top = results[0]
  const authorList = top.authors.slice(0, 4).join(', ')
  const codeNote = top.codeUrl
    ? 'Code is linked for the leading candidate.'
    : 'No code link surfaced for the lead candidate.'
  const citationNote =
    typeof top.citationCount === 'number'
      ? `Citation count: ${formatCitationCount(top.citationCount) ?? top.citationCount}.`
      : ''
  const datasetNote = intent.wantsDataset
    ? results.some(paper => Boolean(paper.datasetUrl))
      ? 'Dataset links were found in the shortlist.'
      : 'No dataset link surfaced in the shortlist.'
    : ''

  return [
    `I found ${results.length} likely matches for "${query}".`,
    `The strongest match is ${top.title} (${top.year}) by ${authorList}${
      top.authors.length > 4 ? ', et al.' : ''
    }.`,
    top.relevance > 60
      ? `It aligns closely with ${
          intent.focusTerms.slice(0, 3).join(', ') || 'the requested topic'
        }.`
      : `The results are close thematic matches rather than an exact hit.`,
    codeNote,
    citationNote,
    datasetNote
  ]
    .filter(Boolean)
    .join(' ')
}

function createSummaryPrompt (
  query: string,
  intent: SearchIntent,
  results: PaperResult[]
): string {
  const topResults = results.slice(0, 4).map((paper, index) => {
    const authorsLabel = paper.authors.slice(0, 4).join(', ')
    const suffix = paper.authors.length > 4 ? ', et al.' : ''
    const links = [
      paper.codeUrl ? 'code available' : null,
      paper.datasetUrl ? 'dataset available' : null
    ]
      .filter(Boolean)
      .join(', ')
    const citationLabel = formatCitationCount(paper.citationCount)

    return `${index + 1}. ${paper.title} (${
      paper.year
    }) by ${authorsLabel}${suffix}. ${
      links || 'no code or dataset link surfaced'
    }. Relevance: ${paper.relevance}.${citationLabel ? ` ${citationLabel}.` : ''}`
  })

  return [
    `User query: ${query}`,
    `Intent: ${intent.summary}`,
    `Focus terms: ${intent.focusTerms.join(', ') || 'none'}`,
    `Requested code: ${intent.wantsCode ? 'yes' : 'no'}`,
    `Requested datasets: ${intent.wantsDataset ? 'yes' : 'no'}`,
    `Requested recency: ${intent.wantsRecent ? 'yes' : 'no'}`,
    'Ranked paper candidates:',
    ...topResults,
    'Respond with a concise research assistant summary, mention the strongest match first, and call out code / dataset availability plus any stale-code risks.'
  ].join('\n')
}

export async function generateProviderSummary (
  provider: string,
  query: string,
  intent: SearchIntent,
  results: PaperResult[]
): Promise<string | null> {
  const prompt = createSummaryPrompt(query, intent, results)

  if (provider === 'openrouter') {
    const apiKey = process.env.OPENROUTER_API_KEY

    if (!apiKey) {
      return null
    }

    const response = await fetch(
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
            process.env.OPENROUTER_MODEL ??
            'meta-llama/llama-3.1-8b-instruct:free',
          messages: [
            {
              role: 'system',
              content:
                'You are a precise research assistant that summarizes paper search results in 3 to 5 sentences.'
            },
            {
              role: 'user',
              content: prompt
            }
          ]
        })
      }
    )

    if (!response.ok) {
      return null
    }

    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>
    }
    return payload.choices?.[0]?.message?.content?.trim() ?? null
  }

  if (provider === 'ollama') {
    const baseUrl = (
      process.env.OLLAMA_BASE_URL ?? 'http://127.0.0.1:11434'
    ).replace(/\/$/, '')
    const response = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: process.env.OLLAMA_MODEL ?? 'llama3.1',
        messages: [
          {
            role: 'system',
            content:
              'You are a precise research assistant that summarizes paper search results in 3 to 5 sentences.'
          },
          {
            role: 'user',
            content: prompt
          }
        ],
        stream: false
      })
    })

    if (!response.ok) {
      return null
    }

    const payload = (await response.json()) as {
      message?: { content?: string }
    }
    return payload.message?.content?.trim() ?? null
  }

  return null
}

export async function searchPapers (
  query: string,
  options: SearchOptions = {}
): Promise<{
  results: PaperResult[]
  sources: string[]
  fallbackUsed: boolean
}> {
  const useOnlineSources = options.useOnlineSources ?? true
  const [arxivResults, openAlexResults] = useOnlineSources
    ? await Promise.all([
        searchArXiv(query, true),
        searchOpenAlex(query, true)
      ])
    : [[], []]

  const merged = uniqueByKey([...arxivResults, ...openAlexResults])
    .sort((left, right) => {
      if (right.relevance !== left.relevance) {
        return right.relevance - left.relevance
      }

      const rightCitations = right.citationCount ?? -1
      const leftCitations = left.citationCount ?? -1

      if (rightCitations !== leftCitations) {
        return rightCitations - leftCitations
      }

      return right.year - left.year
    })
    .slice(0, 6)

  const audited = await Promise.all(
    merged.map(async paper => {
      if (!paper.codeUrl || !paper.codeUrl.includes('github.com')) {
        return paper
      }

      return enrichCodeAudit(paper)
    })
  )

  return {
    results: audited,
    sources: ['ArXiv', 'OpenAlex', 'GitHub repo audit', 'npm registry'],
    fallbackUsed:
      useOnlineSources && arxivResults.length === 0 && openAlexResults.length === 0
  }
}
