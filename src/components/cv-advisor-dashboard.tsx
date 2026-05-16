"use client"

import { useEffect, useState } from 'react'
import { ArrowRight, BrainCircuit, Cpu, Database, Globe, Image, Layers3, MonitorSmartphone, Settings2, Sparkles } from 'lucide-react'
import type {
  CvAdvice,
  CvAdvisorSettings,
  CvAdvisorStreamEvent,
  CvAdvisorTraceEntry
} from '@/lib/cv-agent'
import type { MemoryRecord, MemorySnapshot } from '@/lib/paper-types'

type Provider = 'local' | 'openrouter' | 'ollama'

const starterPrompts = [
  'Detect small objects in aerial imagery with high recall',
  'Suggest an architecture for medical segmentation with limited labels',
  'Design a low-latency video tracking system for a warehouse camera feed'
]

const defaultSettings: CvAdvisorSettings = {
  provider: 'local',
  openrouterModel: 'meta-llama/llama-3.1-8b-instruct:free',
  ollamaBaseUrl: 'http://127.0.0.1:11434',
  ollamaModel: 'llama3.1'
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('en', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  }).format(new Date(value))
}

function parseTags(text: string): string[] {
  return text
    .split(',')
    .map(tag => tag.trim())
    .filter(Boolean)
    .slice(0, 6)
}

function TraceCard({ entry }: { entry: CvAdvisorTraceEntry }) {
  return (
    <details className="rounded-2xl border border-white/6 bg-[#121212] p-4">
      <summary className="flex cursor-pointer list-none items-start justify-between gap-4">
        <div>
          <p className="text-[10px] uppercase tracking-[0.28em] text-slate-500">
            {entry.kind}{entry.toolName ? ` · ${entry.toolName}` : ''}
          </p>
          <h4 className="mt-1 text-sm font-semibold text-white">{entry.title}</h4>
          <p className="mt-2 text-sm leading-6 text-slate-300">{entry.summary}</p>
        </div>
        <span className="rounded-full border border-white/6 bg-white/5 px-2.5 py-1 text-[10px] uppercase tracking-[0.24em] text-slate-300">
          {entry.status}
        </span>
      </summary>
      {entry.details.length > 0 ? (
        <div className="mt-4 space-y-2 border-t border-white/6 pt-3 text-sm leading-6 text-slate-400">
          {entry.details.map((detail, index) => (
            <p key={index}>{detail}</p>
          ))}
        </div>
      ) : null}
    </details>
  )
}

function MemoryCard({ record }: { record: MemoryRecord }) {
  return (
    <article className="rounded-2xl border border-white/6 bg-[#121212] p-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-[10px] uppercase tracking-[0.28em] text-slate-500">{record.kind}</p>
          <h4 className="mt-1 text-sm font-semibold text-white">{record.title}</h4>
        </div>
        <span className="text-[11px] text-slate-500">{formatDate(record.createdAt)}</span>
      </div>
      <p className="mt-3 text-sm leading-6 text-slate-300">{record.content}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {record.tags.map(tag => (
          <span key={tag} className="rounded-full border border-white/6 bg-white/5 px-2.5 py-1 text-[11px] text-slate-300">
            {tag}
          </span>
        ))}
      </div>
    </article>
  )
}

export default function CvAdvisorDashboard() {
  const [query, setQuery] = useState(starterPrompts[0])
  const [loading, setLoading] = useState(false)
  const [advice, setAdvice] = useState<CvAdvice | null>(null)
  const [trace, setTrace] = useState<CvAdvisorTraceEntry[]>([])
  const [streamMessage, setStreamMessage] = useState('Ready to advise.')
  const [provider, setProvider] = useState<Provider>('local')
  const [settings, setSettings] = useState(defaultSettings)
  const [memorySnapshot, setMemorySnapshot] = useState<MemorySnapshot>({ recentSearches: [], starredPapers: [], notes: [] })
  const [noteTitle, setNoteTitle] = useState('CV design note')
  const [noteContent, setNoteContent] = useState('Capture a suggestion, architecture choice, or dataset idea.')
  const [noteTags, setNoteTags] = useState('computer vision, architecture, deployment')
  const [memoryBusy, setMemoryBusy] = useState(false)

  async function refreshMemory() {
    const res = await fetch('/api/memory', { cache: 'no-store' })
    if (!res.ok) return

    const payload = (await res.json()) as MemorySnapshot
    setMemorySnapshot(payload)
  }

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem('ai-research-assistant-cv-settings')
      if (stored) {
        const parsed = JSON.parse(stored) as Partial<CvAdvisorSettings>
        setSettings(current => ({ ...current, ...parsed, provider: (parsed.provider ?? current.provider) as Provider }))
        setProvider((parsed.provider ?? 'local') as Provider)
      }
    } catch {
      // ignore storage issues
    }

    void refreshMemory()
  }, [])

  useEffect(() => {
    try {
      const toStore = { ...settings, provider }
      window.localStorage.setItem('ai-research-assistant-cv-settings', JSON.stringify(toStore))
    } catch {
      // ignore storage issues
    }
  }, [provider, settings])

  async function saveNote(content: string) {
    const title = noteTitle.trim()
    const note = content.trim()
    if (!title || !note) return

    setMemoryBusy(true)
    try {
      const res = await fetch('/api/memory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'note', title, content: note, tags: parseTags(noteTags) })
      })

      if (res.ok) {
        await refreshMemory()
      }
    } finally {
      setMemoryBusy(false)
    }
  }

  async function submit() {
    const text = query.trim()
    if (!text) return

    setLoading(true)
    setAdvice(null)
    setTrace([])
    setStreamMessage('Planning CV advice...')

    try {
      const settingsToSend: CvAdvisorSettings = {
        ...settings,
        provider
      }

      const res = await fetch('/api/cv-advisor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: text, settings: settingsToSend })
      })

      if (!res.ok || !res.body) {
        setStreamMessage('Advisor stream was unavailable.')
        return
      }

      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      let liveTrace: CvAdvisorTraceEntry[] = []
      let livePlan = ''

      const applyEvent = (event: CvAdvisorStreamEvent) => {
        if (event.type === 'status') {
          setStreamMessage(event.message)
          return
        }

        if (event.type === 'trace-step') {
          liveTrace = [...liveTrace, event.trace]
          setTrace(liveTrace)
          return
        }

        if (event.type === 'advice-delta') {
          livePlan = `${livePlan}${event.delta ?? ''}`
          setAdvice(current =>
            current
              ? { ...current, concisePlan: livePlan }
              : {
                  topArchitectures: [],
                  dataTypes: [],
                  annotationTypes: [],
                  trainingRecommendations: [],
                  evaluationMetrics: [],
                  deploymentOptions: [],
                  concisePlan: livePlan
                }
          )
          return
        }

        if (event.type === 'final') {
          liveTrace = event.trace ?? liveTrace
          setTrace(liveTrace)
          livePlan = event.advice.concisePlan ?? livePlan
          setAdvice(event.advice)
          setStreamMessage('Advice ready.')
        }
      }

      while (true) {
        const { value, done } = await reader.read()
        if (done) break

        buffer += decoder.decode(value, { stream: true })
        let newlineIndex = buffer.indexOf('\n')
        while (newlineIndex >= 0) {
          const line = buffer.slice(0, newlineIndex).trim()
          buffer = buffer.slice(newlineIndex + 1)
          newlineIndex = buffer.indexOf('\n')

          if (!line) continue
          applyEvent(JSON.parse(line) as CvAdvisorStreamEvent)
        }
      }

      const trailing = buffer.trim()
      if (trailing) {
        applyEvent(JSON.parse(trailing) as CvAdvisorStreamEvent)
      }

      await refreshMemory()
      await saveNote(livePlan || text)
    } catch {
      setStreamMessage('CV advisor failed to respond.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-screen w-full gap-4 bg-[#121212] p-4 font-sans text-slate-300">
      <aside className="flex w-72 flex-col gap-4">
        <div className="flex flex-1 flex-col rounded-3xl border border-white/5 bg-[#1c1c1c] p-4">
          <div className="mb-8 flex items-center gap-3 px-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-100">
              <BrainCircuit className="h-4 w-4" />
            </div>
            <div>
              <h1 className="text-lg font-medium text-slate-200">AI Research Assistant</h1>
              <p className="text-xs uppercase tracking-[0.24em] text-slate-500">Architecture assistant</p>
            </div>
          </div>

          <div className="space-y-3 rounded-2xl border border-white/5 bg-[#121212] p-4 text-sm text-slate-300">
            <p className="flex items-center gap-2 text-xs uppercase tracking-[0.28em] text-slate-500">
              <Settings2 className="h-3.5 w-3.5" />
              Provider
            </p>
            <label className="block text-sm text-slate-400">
              <select
                value={provider}
                onChange={event => setProvider(event.target.value as Provider)}
                className="mt-2 w-full rounded-xl border border-white/10 bg-[#121212] p-3 text-white outline-none"
              >
                <option value="local">Local</option>
                <option value="openrouter">OpenRouter</option>
                <option value="ollama">Ollama</option>
              </select>
            </label>

            {provider === 'openrouter' ? (
              <div className="rounded-xl border border-white/10 bg-[#121212] p-3 text-xs text-slate-400">
                OpenRouter uses <span className="font-medium text-white">OPENROUTER_API_KEY</span> from the environment.
              </div>
            ) : null}

            <label className="block text-sm text-slate-400">
              OpenRouter model
              <input
                value={settings.openrouterModel}
                onChange={event => setSettings(current => ({ ...current, openrouterModel: event.target.value }))}
                className="mt-2 w-full rounded-xl border border-white/10 bg-[#121212] p-3 text-white outline-none"
              />
            </label>

            <label className="block text-sm text-slate-400">
              Ollama model
              <input
                value={settings.ollamaModel}
                onChange={event => setSettings(current => ({ ...current, ollamaModel: event.target.value }))}
                className="mt-2 w-full rounded-xl border border-white/10 bg-[#121212] p-3 text-white outline-none"
              />
            </label>
          </div>

          <div className="mt-4 rounded-2xl border border-white/5 bg-[#121212] p-4 text-sm text-slate-300">
            <p className="flex items-center gap-2 text-xs uppercase tracking-[0.28em] text-slate-500">
              <Database className="h-3.5 w-3.5" />
              Memory
            </p>
            <div className="mt-2 space-y-2">
              <p><span className="text-slate-500">Notes:</span> {memorySnapshot.notes.length}</p>
              <p><span className="text-slate-500">Starred:</span> {memorySnapshot.starredPapers.length}</p>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-white/5 bg-[#1c1c1c] p-4">
          <div className="text-2xl font-semibold text-slate-200">{memorySnapshot.recentSearches.length}</div>
          <div className="mt-1 text-[11px] uppercase tracking-wider text-slate-500">recent notes</div>
        </div>
      </aside>

      <main className="flex flex-1 flex-col gap-4">
        <header className="flex items-center justify-between px-2 py-1">
          <div className="flex items-center gap-3">
            <Sparkles className="h-4 w-4 text-cyan-300" />
            <h2 className="text-xl font-medium text-slate-200">Computer vision planning</h2>
          </div>
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2 rounded-full border border-white/5 bg-[#1c1c1c] px-3 py-1.5 text-xs">
              <MonitorSmartphone className="h-3.5 w-3.5 text-emerald-400" />
              <span className="text-slate-400">local-first</span>
            </div>
          </div>
        </header>

        <section className="relative overflow-hidden rounded-4xl border border-white/5 bg-[#1c1c1c] p-6">
          <div className="pointer-events-none absolute -right-10 -top-10 h-28 w-28 rounded-full bg-cyan-500/10 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-10 left-1/3 h-24 w-24 rounded-full bg-violet-500/10 blur-3xl" />
          <div className="mb-4 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500">
            <Image className="h-3.5 w-3.5" />
            Task
          </div>
          <div className="flex gap-4">
            <div className="flex flex-1 rounded-2xl border border-white/10 bg-[#121212] p-4">
              <textarea
                value={query}
                onChange={event => setQuery(event.target.value)}
                className="w-full resize-none bg-transparent leading-relaxed text-slate-200 outline-none"
                rows={3}
              />
            </div>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => void submit()}
                disabled={loading}
                className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#2d2d2d] px-6 py-3 text-white hover:bg-[#3d3d3d]"
              >
                <BrainCircuit className="h-4 w-4" /> {loading ? 'Thinking...' : 'Advise'}
              </button>
            </div>
          </div>

          <div className="mt-4 space-y-2">
            {starterPrompts.map(text => (
              <button
                key={text}
                type="button"
                onClick={() => setQuery(text)}
                className="block w-full rounded-2xl border border-white/5 bg-[#242424] px-5 py-3 text-left text-sm text-slate-400 hover:bg-[#2d2d2d]"
              >
                {text}
              </button>
            ))}
          </div>

          <div className="mt-4 rounded-2xl border border-white/8 bg-slate-900/50 px-3 py-2 text-xs text-slate-400">
            {streamMessage}
          </div>
        </section>

        <div className="grid min-h-0 flex-1 grid-cols-[1fr_1.5fr] gap-4">
          <section className="flex flex-col overflow-y-auto rounded-4xl border border-white/5 bg-[#1c1c1c] p-6">
            <div className="mb-6 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Layers3 className="h-4 w-4 text-cyan-300" />
                <h3 className="font-medium text-slate-200">Agent trace</h3>
              </div>
              <span className="text-[10px] uppercase text-slate-500">{trace.length} steps</span>
            </div>

            <div className="space-y-3">
              {trace.length > 0 ? (
                trace.map(entry => <TraceCard key={entry.id} entry={entry} />)
              ) : (
                <div className="rounded-2xl border border-dashed border-white/6 bg-[#121212] p-4 text-sm text-slate-400">
                  Run a query to see the planner, reformulator, and answer synthesis steps.
                </div>
              )}
            </div>

            <div className="mt-6 rounded-2xl border border-white/6 bg-[#121212] p-4">
              <p className="flex items-center gap-2 text-xs uppercase tracking-[0.28em] text-slate-500">
                <Database className="h-3.5 w-3.5" />
                Saved notes
              </p>
              <div className="mt-3 space-y-3">
                {memorySnapshot.notes.length > 0 ? (
                  memorySnapshot.notes.slice(0, 4).map(record => <MemoryCard key={record.id} record={record} />)
                ) : (
                  <div className="rounded-2xl border border-dashed border-white/5 bg-[#1c1c1c] p-6 text-center text-slate-400">
                    No notes saved yet.
                  </div>
                )}
              </div>
            </div>

            <div className="mt-6 rounded-2xl border border-white/5 bg-[#121212] p-5">
              <p className="flex items-center gap-2 text-xs uppercase tracking-[0.28em] text-slate-500">
                <ArrowRight className="h-3.5 w-3.5" />
                Write a note
              </p>
              <div className="mt-4 space-y-3">
                <input
                  value={noteTitle}
                  onChange={event => setNoteTitle(event.target.value)}
                  className="w-full rounded-[18px] border border-white/10 bg-white/5 px-4 py-3 text-white outline-none placeholder:text-slate-500"
                  placeholder="Note title"
                />
                <textarea
                  value={noteContent}
                  onChange={event => setNoteContent(event.target.value)}
                  className="min-h-28 w-full rounded-[18px] border border-white/10 bg-white/5 px-4 py-3 text-white outline-none placeholder:text-slate-500"
                  placeholder="What do you want to remember?"
                />
                <input
                  value={noteTags}
                  onChange={event => setNoteTags(event.target.value)}
                  className="w-full rounded-[18px] border border-white/10 bg-white/5 px-4 py-3 text-white outline-none placeholder:text-slate-500"
                  placeholder="Tags, separated by commas"
                />
                <button
                  type="button"
                  onClick={() => void saveNote(advice?.concisePlan ?? noteContent)}
                  disabled={memoryBusy}
                  className="rounded-[18px] border border-white/10 bg-[#2d2d2d] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#3d3d3d] disabled:opacity-70"
                >
                  {memoryBusy ? 'Saving...' : 'Save note'}
                </button>
              </div>
            </div>
          </section>

          <section className="flex flex-col rounded-4xl border border-white/5 bg-[#1c1c1c] p-6 min-w-0">
            <div className="mb-6 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Cpu className="h-4 w-4 text-cyan-300" />
                <h3 className="font-medium text-slate-200">Advisor output</h3>
              </div>
              <span className="text-[10px] uppercase text-slate-500">{provider}</span>
            </div>

            <div className="flex-1 overflow-auto space-y-4">
              <div className="rounded-2xl border border-white/5 bg-[#121212] p-5 text-sm leading-relaxed text-slate-400">
                {advice?.concisePlan ?? 'Run a query to get a structured CV recommendation.'}
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <div className="rounded-2xl border border-white/6 bg-[#121212] p-4">
                  <h4 className="text-sm font-semibold text-white">Top architectures</h4>
                  <div className="mt-3 space-y-2 text-sm text-slate-300">
                    {advice?.topArchitectures.length ? advice.topArchitectures.map(item => (
                      <div key={item} className="rounded-md border border-white/5 p-3">{item}</div>
                    )) : <div className="text-slate-500">No advice yet.</div>}
                  </div>
                </div>

                <div className="rounded-2xl border border-white/6 bg-[#121212] p-4">
                  <h4 className="text-sm font-semibold text-white">Data & annotations</h4>
                  <div className="mt-3 space-y-2 text-sm text-slate-300">
                    {advice ? (
                      <>
                        <div><strong>Data types:</strong> {advice.dataTypes.join(', ')}</div>
                        <div><strong>Annotations:</strong> {advice.annotationTypes.join(', ')}</div>
                      </>
                    ) : (
                      <div className="text-slate-500">No advice yet.</div>
                    )}
                  </div>
                </div>

                <div className="rounded-2xl border border-white/6 bg-[#121212] p-4">
                  <h4 className="text-sm font-semibold text-white">Training</h4>
                  <div className="mt-3 space-y-2 text-sm text-slate-300">
                    {advice?.trainingRecommendations.length ? advice.trainingRecommendations.map(item => (
                      <div key={item} className="rounded-md border border-white/5 p-3">{item}</div>
                    )) : <div className="text-slate-500">No advice yet.</div>}
                  </div>
                </div>

                <div className="rounded-2xl border border-white/6 bg-[#121212] p-4">
                  <h4 className="text-sm font-semibold text-white">Eval & deploy</h4>
                  <div className="mt-3 space-y-2 text-sm text-slate-300">
                    {advice ? (
                      <>
                        <div><strong>Metrics:</strong> {advice.evaluationMetrics.join(', ')}</div>
                        <div><strong>Deploy:</strong> {advice.deploymentOptions.join(', ')}</div>
                      </>
                    ) : (
                      <div className="text-slate-500">No advice yet.</div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>
  )
}