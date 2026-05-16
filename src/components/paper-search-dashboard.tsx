"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowRight, BookSearch, BrainCircuit, Cpu, DatabaseSearch, FileSearch, Globe, LayoutGrid, Settings2, Sparkles } from 'lucide-react';
import type {
  AppScreen,
  ConversationMessage,
  ConversationThread,
  MemoryRecord,
  MemorySearchMatch,
  MemorySnapshot,
  PaperResult,
  ResearchLead,
  ResearchSettings,
  ResearchStreamEvent,
  ResearchTraceEntry,
  SearchProvider,
  SearchResponse,
} from "@/lib/paper-types";

const providerOptions: Array<{ value: SearchProvider; label: string; description: string }> = [
  { value: "local", label: "Local-only", description: "Runs fully offline with the built-in corpus and vector memory." },
  { value: "openrouter", label: "OpenRouter", description: "Optional hosted summaries when OPENROUTER_API_KEY is set in the environment." },
  { value: "ollama", label: "Ollama", description: "Local model server for private, offline research assistance." },
];

const navigation: Array<{ value: AppScreen; label: string; hint: string; icon: typeof BookSearch }> = [
  { value: "search", label: "Search", hint: "Find papers and audit code", icon: BookSearch },
  { value: "library", label: "Library", hint: "Recent searches and stars", icon: LayoutGrid },
  { value: "memory", label: "Memory", hint: "Vector matches from past work", icon: DatabaseSearch },
  { value: "settings", label: "Settings", hint: "Providers and deployment", icon: Settings2 },
];

const starterPrompts = [
  "Find promptable segmentation papers with code and dataset links.",
  "Show recent retrieval-augmented generation papers and include implementation repos.",
  "I need papers on low-rank fine-tuning for LLMs, ideally with package version checks.",
];

const defaultResearchSettings: ResearchSettings = {
  provider: "local",
  useOnlineSources: true,
  openrouterModel: "meta-llama/llama-3.1-8b-instruct:free",
  ollamaBaseUrl: "http://127.0.0.1:11434",
  ollamaModel: "llama3.1",
};

interface LocalBrainOption {
  model: string;
  label: string;
  summary: string;
  pullCommand: string;
  url: string;
  minimumMemoryGb: number;
  minimumCores: number;
}

interface MachineProfile {
  cores: number;
  memoryGb: number;
}

const localBrainOptions: LocalBrainOption[] = [
  {
    model: "llama3.2:1b",
    label: "Llama 3.2 1B",
    summary: "Smallest option. Best when the machine is tight on RAM or you want the fastest local brain.",
    pullCommand: "ollama pull llama3.2:1b",
    url: "https://ollama.com/library/llama3.2",
    minimumMemoryGb: 4,
    minimumCores: 2,
  },
  {
    model: "phi3.5",
    label: "Phi-3.5",
    summary: "Good compact default for most laptops and smaller desktops.",
    pullCommand: "ollama pull phi3.5",
    url: "https://ollama.com/library/phi3.5",
    minimumMemoryGb: 6,
    minimumCores: 4,
  },
  {
    model: "llama3.1:8b",
    label: "Llama 3.1 8B",
    summary: "Balanced quality and speed for a mid-range machine.",
    pullCommand: "ollama pull llama3.1:8b",
    url: "https://ollama.com/library/llama3.1",
    minimumMemoryGb: 8,
    minimumCores: 6,
  },
  {
    model: "qwen2.5:7b",
    label: "Qwen 2.5 7B",
    summary: "Strong reasoning and instruction following when you have more headroom.",
    pullCommand: "ollama pull qwen2.5:7b",
    url: "https://ollama.com/library/qwen2.5",
    minimumMemoryGb: 12,
    minimumCores: 8,
  },
  {
    model: "gemma3:4b",
    label: "Gemma 3 4B",
    summary: "A modern option with a good speed-to-quality balance on capable machines.",
    pullCommand: "ollama pull gemma3:4b",
    url: "https://ollama.com/library/gemma3",
    minimumMemoryGb: 8,
    minimumCores: 6,
  },
];

function detectMachineProfile(): MachineProfile | null {
  if (typeof navigator === "undefined") {
    return null;
  }

  const browserNavigator = navigator as Navigator & { deviceMemory?: number };

  return {
    cores: browserNavigator.hardwareConcurrency || 4,
    memoryGb: typeof browserNavigator.deviceMemory === "number" ? browserNavigator.deviceMemory : 8,
  };
}

function chooseLocalBrain(profile: MachineProfile | null): LocalBrainOption {
  if (!profile) {
    return localBrainOptions[2];
  }

  if (profile.memoryGb >= 16 && profile.cores >= 8) {
    return localBrainOptions[3];
  }

  if (profile.memoryGb >= 12 && profile.cores >= 8) {
    return localBrainOptions[3];
  }

  if (profile.memoryGb >= 8 && profile.cores >= 6) {
    return localBrainOptions[2];
  }

  if (profile.memoryGb >= 6 && profile.cores >= 4) {
    return localBrainOptions[4];
  }

  return localBrainOptions[0];
}

function orderLocalBrainOptions(recommended: LocalBrainOption): LocalBrainOption[] {
  return [
    recommended,
    ...localBrainOptions.filter((option) => option.model !== recommended.model),
  ];
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function parseTags(text: string): string[] {
  return text
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean)
    .slice(0, 6);
}

function formatAgeLabel(ageDays?: number): string | null {
  if (ageDays === undefined) return null;
  if (ageDays < 30) return "less than a month ago";
  if (ageDays < 60) return "about 1 month ago";
  if (ageDays < 365) {
    const months = Math.max(2, Math.round(ageDays / 30));
    return `about ${months} months ago`;
  }
  const years = Math.max(1, Math.round(ageDays / 365));
  return years === 1 ? "about 1 year ago" : `about ${years} years ago`;
}

function getPaperTechnology(paper: PaperResult): string {
  const technologyTags = paper.tags.slice(0, 3);
  if (technologyTags.length > 0) {
    return technologyTags.join(" · ");
  }
  return paper.venue || "research";
}

function getPackageStalenessLabel(status: string, ageDays?: number): string {
  const ageLabel = formatAgeLabel(ageDays);
  if (!ageLabel) return status;
  return `${status} · ${ageLabel}`;
}

function getPaperSourceBadge(paper: PaperResult): string | null {
  if (paper.source === "arxiv" || paper.arxivId) {
    return "arXiv";
  }

  if (paper.source === "openalex") {
    return "OpenAlex";
  }

  return null;
}

function getCitationLabel(paper: PaperResult): string | null {
  if (typeof paper.citationCount !== "number") {
    return null;
  }

  return paper.citationCount >= 1000
    ? `${(paper.citationCount / 1000).toFixed(1)}k citations`
    : `${paper.citationCount} citations`;
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

function createBibTeXEntry(paper: PaperResult): string {
  const firstAuthor = paper.authors[0]?.split(/\s+/).slice(-1)[0] ?? "paper";
  const key = slugify(`${firstAuthor}${paper.year}${paper.title}`) || `paper-${paper.id}`;
  const authors = paper.authors.length > 0 ? paper.authors.join(" and ") : "Unknown";
  const fields = [
    `author = {${authors}}`,
    `title = {${paper.title}}`,
    `year = {${paper.year}}`,
    paper.venue ? `journal = {${paper.venue}}` : null,
    paper.doi ? `doi = {${paper.doi}}` : null,
    paper.arxivId ? `archivePrefix = {arXiv}` : null,
    paper.arxivId ? `eprint = {${paper.arxivId}}` : null,
    `url = {${paper.url}}`,
  ].filter(Boolean);

  return `@article{${key},\n  ${fields.join(",\n  ")}\n}`;
}

function exportBibTeX(papers: PaperResult[]): void {
  if (papers.length === 0 || typeof window === "undefined") {
    return;
  }

  const content = papers.map((paper) => createBibTeXEntry(paper)).join("\n\n");
  const blob = new Blob([content], { type: "application/x-bibtex;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `research-results-${new Date().toISOString().slice(0, 10)}.bib`;
  anchor.click();
  URL.revokeObjectURL(url);
}

function ConversationPanel({ thread }: { thread: ConversationThread | null }) {
  if (!thread || thread.messages.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-white/6 bg-[#121212] p-4 text-sm text-slate-400">
        Conversation history will appear here after the first search.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {thread.messages.slice(-8).map((message: ConversationMessage) => (
        <div key={message.id} className={`rounded-2xl border p-4 text-sm leading-6 ${message.role === "user" ? "border-cyan-500/20 bg-cyan-500/10 text-cyan-50" : "border-white/6 bg-[#121212] text-slate-300"}`}>
          <div className="mb-2 flex items-center justify-between gap-3 text-[10px] uppercase tracking-[0.28em] text-slate-500">
            <span>{message.role}</span>
            <span>{formatDate(message.createdAt)}</span>
          </div>
          <p>{message.content}</p>
        </div>
      ))}
    </div>
  );
}

function MemoryCard({
  record,
  onClick,
}: {
  record: MemoryRecord | MemorySearchMatch;
  onClick?: (record: MemoryRecord | MemorySearchMatch) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onClick?.(record)}
      className="w-full rounded-2xl border border-white/6 bg-[#121212] p-4 text-left transition hover:bg-[#181818]"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-[10px] uppercase tracking-[0.28em] text-slate-500">{record.kind}</p>
          <h4 className="mt-1 text-sm font-semibold text-white">{record.title}</h4>
        </div>
        <span className="text-[11px] text-slate-500">{formatDate(record.createdAt)}</span>
      </div>
      <p className="mt-3 text-sm leading-6 text-slate-300">{record.content}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {record.tags.map((tag) => (
          <span key={tag} className="rounded-full border border-white/6 bg-white/5 px-2.5 py-1 text-[11px] text-slate-300">
            {tag}
          </span>
        ))}
      </div>
      {"score" in record ? (
        <p className="mt-3 text-xs uppercase tracking-[0.28em] text-cyan-200">Similarity {(record.score * 100).toFixed(2)}%</p>
      ) : null}
    </button>
  );
}

function PaperCard({
  paper,
  onOpen,
  onToggleFavorite,
}: {
  paper: PaperResult;
  onOpen: (paper: PaperResult) => void;
  onToggleFavorite: (paper: PaperResult) => void;
}) {
  return (
    <article className="rounded-2xl border border-white/6 bg-[#121212] p-4">
      <button type="button" onClick={() => onOpen(paper)} className="w-full text-left">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h4 className="truncate font-semibold text-white">{paper.title}</h4>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-400">
              <span>{paper.year}</span>
              <span>·</span>
              <span>{getPaperTechnology(paper)}</span>
              {getPaperSourceBadge(paper) ? (
                <span className="rounded-full border border-cyan-500/20 bg-cyan-500/10 px-2 py-0.5 text-[10px] uppercase tracking-[0.24em] text-cyan-100">
                  {getPaperSourceBadge(paper)}
                </span>
              ) : null}
              {getCitationLabel(paper) ? (
                <span className="rounded-full border border-white/6 bg-white/5 px-2 py-0.5 text-[10px] uppercase tracking-[0.24em] text-slate-300">
                  {getCitationLabel(paper)}
                </span>
              ) : null}
            </div>
          </div>
          <div className="text-sm text-slate-400">{paper.relevance.toFixed(2)}%</div>
        </div>
      </button>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => onOpen(paper)}
          className="rounded-full border border-white/6 bg-slate-800 px-3 py-1 text-xs text-slate-200"
        >
          Details
        </button>
        {paper.codeUrl ? (
          <a href={paper.codeUrl} target="_blank" rel="noreferrer" className="rounded-full border border-white/6 bg-slate-800 px-3 py-1 text-xs">
            Code
          </a>
        ) : null}
        {paper.datasetUrl ? (
          <a href={paper.datasetUrl} target="_blank" rel="noreferrer" className="rounded-full border border-white/6 bg-slate-800 px-3 py-1 text-xs">
            Dataset
          </a>
        ) : null}
        <button
          type="button"
          onClick={() => onToggleFavorite(paper)}
          className="rounded-full border border-white/6 bg-slate-800 px-3 py-1 text-xs text-slate-200"
        >
          Star
        </button>
      </div>
    </article>
  );
}

function PaperModal({
  paper,
  onClose,
  onToggleFavorite,
}: {
  paper: PaperResult;
  onClose: () => void;
  onToggleFavorite: (paper: PaperResult) => void;
}) {
  const repoAgeLabel = formatAgeLabel(paper.codeAudit?.ageDays);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 py-6 backdrop-blur-sm" onClick={onClose}>
      <div
        className="max-h-[90vh] w-full max-w-4xl rounded-[28px] border border-white/10 bg-[#111111] shadow-2xl overflow-y-scroll"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-white/6 px-6 py-5">
          <div>
            <p className="text-[10px] uppercase tracking-[0.28em] text-slate-500">Paper details</p>
            <h3 className="mt-2 text-2xl font-semibold text-white">{paper.title}</h3>
            <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-slate-400">
              <span>{paper.year}</span>
              <span>·</span>
              <span>{paper.venue}</span>
              <span>·</span>
              <span>{getPaperTechnology(paper)}</span>
              {getPaperSourceBadge(paper) ? (
                <span className="rounded-full border border-cyan-500/20 bg-cyan-500/10 px-2 py-0.5 text-[10px] uppercase tracking-[0.24em] text-cyan-100">
                  {getPaperSourceBadge(paper)}
                </span>
              ) : null}
              {getCitationLabel(paper) ? (
                <span className="rounded-full border border-white/6 bg-white/5 px-2 py-0.5 text-[10px] uppercase tracking-[0.24em] text-slate-300">
                  {getCitationLabel(paper)}
                </span>
              ) : null}
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-full border border-white/10 bg-white/5 px-3 py-2 text-sm text-slate-200 hover:bg-white/10">
            Close
          </button>
        </div>

        <div className="grid gap-6 overflow-y-auto px-6 py-5 lg:grid-cols-[1.4fr_1fr]">
          <div className="space-y-5">
            <section className="rounded-2xl border border-white/6 bg-white/5 p-4">
              <p className="text-xs uppercase tracking-[0.28em] text-slate-500">Abstract</p>
              <p className="mt-3 text-sm leading-7 text-slate-300">{paper.abstract}</p>
            </section>
          </div>

          <div className="space-y-4">
            <section className="rounded-2xl border border-white/6 bg-white/5 p-4 text-sm leading-6 text-slate-300">
              <p className="text-xs uppercase tracking-[0.28em] text-slate-500">Metadata</p>
              <div className="mt-3 space-y-2">
                <p><span className="text-slate-500">Authors:</span> {paper.authors.join(", ")}</p>
                <p><span className="text-slate-500">Source:</span> {paper.source}</p>
                <p><span className="text-slate-500">Relevance:</span> {paper.relevance.toFixed(2)}%</p>
                <p><span className="text-slate-500">Technology:</span> {getPaperTechnology(paper)}</p>
                {paper.doi ? <p><span className="text-slate-500">DOI:</span> {paper.doi}</p> : null}
              </div>
            </section>

            <section className="rounded-2xl border border-white/6 bg-white/5 p-4 text-sm leading-6 text-slate-300">
              <p className="text-xs uppercase tracking-[0.28em] text-slate-500">Repository audit</p>
              {paper.codeAudit ? (
                <div className="mt-3 space-y-3">
                  <p><span className="text-slate-500">Repo:</span> {paper.codeAudit.repoName}</p>
                  <p><span className="text-slate-500">Freshness:</span> {repoAgeLabel ?? "recently"}</p>
                  {paper.codeAudit.packageAudits.length > 0 ? (
                    <div className="space-y-2">
                      {paper.codeAudit.packageAudits.map((pkg) => (
                        <div key={pkg.name} className="rounded-2xl border border-white/6 bg-black/20 px-3 py-2 text-xs text-slate-300">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-white">{pkg.name}</span>
                            <span>{getPackageStalenessLabel(pkg.status, pkg.ageDays)}</span>
                          </div>
                          <p className="mt-1 text-slate-400">
                            Declared: {pkg.declaredVersion}
                            {pkg.latestVersion ? ` · Latest: ${pkg.latestVersion}` : ""}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-slate-400">No package dependency audit was available.</p>
                  )}
                </div>
              ) : (
                <p className="mt-3 text-slate-400">No repository audit was available for this paper.</p>
              )}
            </section>

            <section className="rounded-2xl border border-white/6 bg-white/5 p-4 text-sm leading-6 text-slate-300">
              <p className="text-xs uppercase tracking-[0.28em] text-slate-500">Tags</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {paper.tags.map((tag) => (
                  <span key={tag} className="rounded-full border border-white/6 bg-black/20 px-3 py-1 text-xs text-slate-300">
                    {tag}
                  </span>
                ))}
              </div>
            </section>

            <section className="rounded-2xl border border-white/6 bg-white/5 p-4">
              <p className="text-xs uppercase tracking-[0.28em] text-slate-500">Why it matched</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {paper.reasons.map((reason) => (
                  <span key={reason} className="rounded-full border border-white/6 bg-black/20 px-3 py-1 text-xs text-slate-300">
                    {reason}
                  </span>
                ))}
              </div>
            </section>

            <section className="rounded-2xl border border-white/6 bg-white/5 p-4">
              <p className="text-xs uppercase tracking-[0.28em] text-slate-500">Links</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <a href={paper.url} target="_blank" rel="noreferrer" className="rounded-full border border-white/10 bg-slate-900 px-3 py-1.5 text-xs text-slate-200">
                  Open paper
                </a>
                {paper.codeUrl ? (
                  <a href={paper.codeUrl} target="_blank" rel="noreferrer" className="rounded-full border border-white/10 bg-slate-900 px-3 py-1.5 text-xs text-slate-200">
                    Open code
                  </a>
                ) : null}
                {paper.datasetUrl ? (
                  <a href={paper.datasetUrl} target="_blank" rel="noreferrer" className="rounded-full border border-white/10 bg-slate-900 px-3 py-1.5 text-xs text-slate-200">
                    Open dataset
                  </a>
                ) : null}
                <button type="button" onClick={() => exportBibTeX([paper])} className="rounded-full border border-white/10 bg-slate-900 px-3 py-1.5 text-xs text-slate-200">
                  BibTeX
                </button>
                <button type="button" onClick={() => onToggleFavorite(paper)} className="rounded-full border border-white/10 bg-slate-900 px-3 py-1.5 text-xs text-slate-200">
                  Star
                </button>
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}

function TraceCard({ entry }: { entry: ResearchTraceEntry }) {
  return (
    <details className="rounded-2xl border border-white/6 bg-[#121212] p-4">
      <summary className="flex cursor-pointer list-none items-start justify-between gap-4">
        <div>
          <p className="text-[10px] uppercase tracking-[0.28em] text-slate-500">{entry.kind}{entry.toolName ? ` · ${entry.toolName}` : ""}</p>
          <h4 className="mt-1 text-sm font-semibold text-white">{entry.title}</h4>
          <p className="mt-2 text-sm leading-6 text-slate-300">{entry.summary}</p>
        </div>
        <span className="rounded-full border border-white/6 bg-white/5 px-2.5 py-1 text-[10px] uppercase tracking-[0.24em] text-slate-300">
          {entry.status}
        </span>
      </summary>
      {entry.details.length > 0 ? (
        <div className="mt-4 space-y-2 border-t border-white/6 pt-3 text-sm leading-6 text-slate-400">
          {entry.details.map((detail, key) => (
            <p key={key}>{detail}</p>
          ))}
        </div>
      ) : null}
    </details>
  );
}

function LeadCard({ lead }: { lead: ResearchLead }) {
  return (
    <article className="rounded-2xl border border-white/6 bg-[#121212] p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] uppercase tracking-[0.28em] text-slate-500">{lead.kind} · {lead.source}</p>
          <h4 className="mt-1 text-sm font-semibold text-white">{lead.title}</h4>
        </div>
        <span className="rounded-full border border-white/6 bg-white/5 px-2.5 py-1 text-[10px] uppercase tracking-[0.24em] text-slate-300">
          {lead.score.toFixed(0)}
        </span>
      </div>
      <p className="mt-3 text-sm leading-6 text-slate-300">{lead.summary}</p>
      <a href={lead.url} target="_blank" rel="noreferrer" className="mt-3 inline-flex text-xs text-cyan-200 hover:text-cyan-100">
        Open source
      </a>
    </article>
  );
}

export function PaperSearchDashboard() {
  const [screen, setScreen] = useState<AppScreen>("search");
  const [searchMode, setSearchMode] = useState<"search" | "chat">("search");
  const [query, setQuery] = useState("Find promptable segmentation papers with code and dataset links.");
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<PaperResult[]>([]);
  const [response, setResponse] = useState<SearchResponse | null>(null);
  const [selectedPaper, setSelectedPaper] = useState<PaperResult | null>(null);
  const [traceEntries, setTraceEntries] = useState<ResearchTraceEntry[]>([]);
  const [streamSummary, setStreamSummary] = useState("");
  const [streamMessage, setStreamMessage] = useState("Ready to search.");
  const [streamLeads, setStreamLeads] = useState<ResearchLead[]>([]);
  const [voiceState, setVoiceState] = useState<"idle" | "listening" | "unsupported">("idle");
  const [memorySnapshot, setMemorySnapshot] = useState<MemorySnapshot>({ recentSearches: [], starredPapers: [], notes: [], conversations: [] });
  const [memoryMatches, setMemoryMatches] = useState<MemorySearchMatch[]>([]);
  const [noteTitle, setNoteTitle] = useState("Research note");
  const [noteContent, setNoteContent] = useState("Capture a claim, hypothesis, or link you want to remember.");
  const [noteTags, setNoteTags] = useState("paper, method, follow-up");
  const [memoryBusy, setMemoryBusy] = useState(false);
  const [researchSettings, setResearchSettings] = useState(defaultResearchSettings);
  const [machineProfile] = useState<MachineProfile | null>(() => detectMachineProfile());
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);

  const activeSettings = researchSettings;
  const currentResults = useMemo(() => results, [results]);
  const compactSearchMode = loading || currentResults.length > 0 || Boolean(response);
  const displayedLeads = response?.leads ?? streamLeads;
  const displayedTrace = response?.trace ?? traceEntries;
  const summaryText = response?.summary ?? streamSummary ?? "Run a query to get a ranked shortlist with code and dataset enrichment.";
  const recommendedLocalBrain = chooseLocalBrain(machineProfile);
  const localBrainChoices = orderLocalBrainOptions(recommendedLocalBrain);
  const activeConversation = useMemo(() => {
    const conversationId = response?.conversationId ?? activeConversationId;

    if (!conversationId) {
      return memorySnapshot.conversations[0] ?? null;
    }

    return memorySnapshot.conversations.find((thread) => thread.id === conversationId) ?? null;
  }, [activeConversationId, memorySnapshot.conversations, response?.conversationId]);

  const stats = {
    searches: memorySnapshot.recentSearches.length,
    starred: memorySnapshot.starredPapers.length,
    withCode: currentResults.filter((paper) => Boolean(paper.codeUrl)).length,
    datasets: currentResults.filter((paper) => Boolean(paper.datasetUrl)).length,
  };

  const screenTitles: Record<AppScreen, string> = {
    search: "Search papers",
    library: "Library",
    memory: "Memory",
    settings: "Settings",
  };

  useEffect(() => {
    let cancelled = false;

    async function loadStoredSettings() {
      try {
        const stored = window.localStorage.getItem("ai-research-assistant-settings");
        if (stored) {
          const parsed = JSON.parse(stored) as Partial<ResearchSettings>;
          setResearchSettings((current) => ({
            ...current,
            ...parsed,
            provider: parsed.provider ?? current.provider,
            useOnlineSources: parsed.useOnlineSources ?? current.useOnlineSources,
          }));
        }
      } catch {
        // ignore storage issues
      }

      if (!cancelled) {
        await refreshMemory();
      }
    }

    void loadStoredSettings();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    try {
      const toStore = { ...activeSettings };
      window.localStorage.setItem("ai-research-assistant-settings", JSON.stringify(toStore));
    } catch {
      // ignore storage issues
    }
  }, [activeSettings]);

  useEffect(() => {
    if (!selectedPaper) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSelectedPaper(null);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedPaper]);

  async function refreshMemory(queryText?: string) {
    const url = queryText ? `/api/memory?query=${encodeURIComponent(queryText)}&limit=6` : "/api/memory";
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) return;

    const payload = (await res.json()) as MemorySnapshot & { matches?: MemorySearchMatch[] };
    setMemorySnapshot({
      recentSearches: payload.recentSearches ?? [],
      starredPapers: payload.starredPapers ?? [],
      notes: payload.notes ?? [],
      conversations: payload.conversations ?? [],
    });
    setMemoryMatches(payload.matches ?? []);
  }

  async function submitSearch() {
    const text = query.trim();
    if (!text) return;

    setLoading(true);
    setResults([]);
    setResponse(null);
    setSelectedPaper(null);
    setTraceEntries([]);
    setStreamSummary("");
    setStreamMessage("Planning research...");
    setStreamLeads([]);

    try {
      const settingsToSend = { ...activeSettings }

      const res = await fetch('/api/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: text,
          provider: activeSettings.provider,
          conversationId: activeConversationId ?? undefined,
          settings: settingsToSend,
        }),
      })

      if (!res.ok) {
        setResults([]);
        setResponse(null);
        return;
      }

      if (!res.body) {
        setStreamMessage("Search stream was unavailable.");
        return;
      }

      const decoder = new TextDecoder();
      const reader = res.body.getReader();
      let buffer = "";
      let liveSummary = "";
      let liveTrace: ResearchTraceEntry[] = [];
      let liveLeads: ResearchLead[] = [];

      const applyEvent = (event: ResearchStreamEvent) => {
        if (event.type === "status") {
          setStreamMessage(event.message ?? "Working...");
          return;
        }

        if (event.type === "trace-step" && event.trace && !Array.isArray(event.trace)) {
          liveTrace = [...liveTrace, event.trace];
          setTraceEntries(liveTrace);
          return;
        }

        if (event.type === "summary-delta") {
          liveSummary = `${liveSummary}${event.delta ?? ""}`;
          setStreamSummary(liveSummary);
          setResponse((current) => (current ? { ...current, summary: liveSummary } : current));
          return;
        }

        if (event.type === "summary-final") {
          liveSummary = event.message ?? liveSummary;
          setStreamSummary(liveSummary);
          setResponse((current) => (current ? { ...current, summary: liveSummary } : current));
          return;
        }

        if (event.type === "results") {
          liveLeads = event.leads ?? liveLeads;
          if (Array.isArray(event.trace)) {
            liveTrace = event.trace;
            setTraceEntries(liveTrace);
          }
          if (event.conversationId) {
            setActiveConversationId(event.conversationId);
          }
          setResults(event.results ?? []);
          setMemoryMatches(event.memoryMatches ?? []);
          setStreamLeads(liveLeads);
          setResponse({
            query: event.query ?? text,
            provider: event.provider ?? activeSettings.provider,
            rewrittenQuery: event.rewrittenQuery ?? text,
            conversationId: event.conversationId ?? activeConversationId ?? undefined,
            intent: event.intent ?? {
              summary: "",
              focusTerms: [],
              wantsCode: false,
              wantsDataset: false,
              wantsRecent: false,
            },
            summary: liveSummary,
            results: event.results ?? [],
            leads: liveLeads,
            trace: liveTrace,
            sources: event.sources ?? [],
            fallbackUsed: event.fallbackUsed ?? false,
            memoryMatches: event.memoryMatches ?? [],
          });
          return;
        }

        if (event.type === "final" && event.response) {
          liveLeads = event.response.leads ?? liveLeads;
          liveTrace = event.response.trace ?? liveTrace;
          setTraceEntries(liveTrace);
          setStreamLeads(liveLeads);
          setActiveConversationId(event.response.conversationId ?? activeConversationId);
          setResponse(event.response);
          setResults(event.response.results);
          setMemoryMatches(event.response.memoryMatches);
          setStreamMessage("Search complete.");
        }
      };

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });

        let newlineIndex = buffer.indexOf("\n");
        while (newlineIndex >= 0) {
          const line = buffer.slice(0, newlineIndex).trim();
          buffer = buffer.slice(newlineIndex + 1);
          newlineIndex = buffer.indexOf("\n");

          if (!line) continue;
          applyEvent(JSON.parse(line) as ResearchStreamEvent);
        }
      }

      const trailing = buffer.trim();
      if (trailing) {
        applyEvent(JSON.parse(trailing) as ResearchStreamEvent);
      }

      await refreshMemory(text);
      setQuery(text);
      setScreen("search");
    } catch {
      setResults([]);
      setResponse(null);
      setTraceEntries([]);
      setStreamSummary("");
      setStreamLeads([]);
    } finally {
      setLoading(false);
    }
  }

  async function toggleFavorite(paper: PaperResult) {
    setMemoryBusy(true);
    try {
      const res = await fetch("/api/memory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "toggle-favorite", paper }),
      });
      if (res.ok) {
        await refreshMemory(response?.query ?? query);
      }
    } finally {
      setMemoryBusy(false);
    }
  }

  async function saveNote() {
    const title = noteTitle.trim();
    const content = noteContent.trim();
    if (!title || !content) return;

    setMemoryBusy(true);
    try {
      const res = await fetch("/api/memory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "note", title, content, tags: parseTags(noteTags) }),
      });
      if (res.ok) {
        await refreshMemory(response?.query || query);
        setScreen("memory");
      }
    } finally {
      setMemoryBusy(false);
    }
  }

  function startVoiceInput() {
    if (typeof window === "undefined") return;

    const speechWindow = window as typeof window & {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        continuous: boolean;
        onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        continuous: boolean;
        onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
      };
    };

    const SpeechRecognition = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setVoiceState("unsupported");
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = "en-US";
    recognition.interimResults = true;
    recognition.continuous = false;
    setVoiceState("listening");

    recognition.onresult = (event) => {
      const transcript = Array.from(event.results)
        .map((result) => result[0]?.transcript ?? "")
        .join(" ")
        .trim();
      if (transcript) setQuery(transcript);
    };

    recognition.onerror = () => setVoiceState("idle");
    recognition.onend = () => setVoiceState("idle");
    recognition.start();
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
              <p className="text-[10px] uppercase tracking-[0.28em] text-slate-500">Research cockpit</p>
            </div>
          </div>

          <nav className="space-y-1">
            {navigation.map((item) => {
              const active = screen === item.value;
              const badgeValue =
                item.value === "search"
                  ? currentResults.length
                  : item.value === "library"
                    ? memorySnapshot.recentSearches.length + memorySnapshot.starredPapers.length
                    : item.value === "memory"
                      ? memoryMatches.length
                      : 1;

              return (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => setScreen(item.value)}
                  className={`flex w-full items-center justify-between rounded-xl px-4 py-3 text-left transition-all ${active
                    ? "border border-white/10 bg-[#2d2d2d] text-white"
                    : "text-slate-400 hover:bg-white/5"
                    }`}
                >
                  <div className="flex items-center gap-3">
                    <item.icon className="h-4 w-4 opacity-70" />
                    <span className="text-[15px]">{item.label}</span>
                  </div>
                  <span className="rounded-full bg-blue-500/20 px-2 py-0.5 text-xs text-blue-400">{badgeValue}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-2xl border border-white/5 bg-[#1c1c1c] p-4">
            <div className="text-2xl font-semibold text-slate-200">{stats.searches}</div>
            <div className="mt-1 text-[11px] uppercase tracking-wider text-slate-500">searches</div>
          </div>
          <div className="rounded-2xl border border-white/5 bg-[#1c1c1c] p-4">
            <div className="text-2xl font-semibold text-slate-200">{stats.starred}</div>
            <div className="mt-1 text-[11px] uppercase tracking-wider text-slate-500">starred</div>
          </div>
          <div className="rounded-2xl border border-white/5 bg-[#1c1c1c] p-4">
            <div className="text-2xl font-semibold text-slate-200">{stats.withCode}</div>
            <div className="mt-1 text-[11px] uppercase tracking-wider text-slate-500">with code</div>
          </div>
          <div className="rounded-2xl border border-white/5 bg-[#1c1c1c] p-4">
            <div className="text-2xl font-semibold text-slate-200">{stats.datasets}</div>
            <div className="mt-1 text-[11px] uppercase tracking-wider text-slate-500">datasets</div>
          </div>
        </div>
      </aside>

      <main className="flex flex-1 flex-col gap-4">
        <header className="flex items-center justify-between px-2 py-1">
          <div className="flex items-center gap-3">
            <Sparkles className="h-4 w-4 text-cyan-300" />
            <h2 className="text-xl font-medium text-slate-200">{screenTitles[screen]}</h2>
          </div>
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2 rounded-full border border-white/5 bg-[#1c1c1c] px-3 py-1.5 text-xs">
              <Globe className="h-3.5 w-3.5 text-emerald-400" />
              <span className="text-slate-400">local · offline</span>
            </div>
            <button type="button" className="inline-flex items-center gap-2 rounded-lg border border-white/5 bg-[#1c1c1c] px-3 py-2 text-slate-400">
              <Settings2 className="h-4 w-4" />
              View
            </button>
          </div>
        </header>

        {screen === "search" ? (
          <>
            <section className={`relative overflow-hidden rounded-4xl border border-white/5 bg-[#1c1c1c] ${compactSearchMode ? "p-4" : "p-6"}`}>
              <div className="pointer-events-none absolute -right-10 -top-10 h-28 w-28 rounded-full bg-cyan-500/10 blur-3xl" />
              <div className="pointer-events-none absolute -bottom-10 left-1/3 h-24 w-24 rounded-full bg-indigo-500/10 blur-3xl" />
              <div className="mb-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500">
                  <FileSearch className="h-3.5 w-3.5" />
                  Query
                </div>
                <div className="inline-flex rounded-full border border-white/8 bg-black/20 p-1 text-[10px] uppercase tracking-[0.22em] text-slate-400">
                  <button
                    type="button"
                    onClick={() => setSearchMode("search")}
                    className={`rounded-full px-3 py-1 transition ${searchMode === "search" ? "bg-white/10 text-white" : "hover:text-white"}`}
                  >
                    Search
                  </button>
                  <button
                    type="button"
                    onClick={() => setSearchMode("chat")}
                    className={`rounded-full px-3 py-1 transition ${searchMode === "chat" ? "bg-cyan-500/20 text-cyan-100" : "hover:text-white"}`}
                  >
                    Chat
                  </button>
                </div>
              </div>
              <div className={`flex gap-4 ${compactSearchMode ? "items-start" : "items-stretch"}`}>
                <div className="flex flex-1 rounded-2xl border border-white/10 bg-[#121212] p-4">
                  <textarea
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    className="w-full resize-none bg-transparent leading-relaxed text-slate-200 outline-none"
                    rows={compactSearchMode ? 2 : 3}
                  />
                  <div className="flex flex-col justify-center opacity-40">
                    <span>▲</span>
                    <div className="mx-auto my-1 h-8 w-1 rounded-full bg-white/20" />
                    <span>▼</span>
                  </div>
                </div>
                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => void submitSearch()}
                    disabled={loading}
                    className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#2d2d2d] px-6 py-3 text-white hover:bg-[#3d3d3d]"
                  >
                    <BookSearch className="h-4 w-4" /> {loading ? "Searching..." : "Search"}
                  </button>
                  {searchMode === "chat" ? (
                    <button
                      type="button"
                      onClick={() => setActiveConversationId(null)}
                      className="flex items-center gap-2 rounded-xl border border-white/5 bg-[#1c1c1c] px-6 py-3 hover:bg-[#2d2d2d]"
                    >
                      <Sparkles className="h-4 w-4" /> New thread
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => startVoiceInput()}
                    className="flex items-center gap-2 rounded-xl border border-white/5 bg-[#1c1c1c] px-6 py-3 hover:bg-[#2d2d2d]"
                  >
                    <Cpu className="h-4 w-4" /> {voiceState === "listening" ? "Listening..." : voiceState === "unsupported" ? "Voice unavailable" : "Voice"}
                  </button>
                </div>
              </div>

              {!compactSearchMode ? (
                <div className="mt-4 space-y-2">
                  {starterPrompts.map((text) => (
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
              ) : (
                <div className="mt-4 flex flex-wrap gap-2 rounded-2xl border border-white/8 bg-slate-900/50 px-3 py-2 text-xs text-slate-400">
                  <span>Provider: {activeSettings.provider}</span>
                  <span>•</span>
                  <span>{activeSettings.useOnlineSources ? "Online sources on" : "Local sources only"}</span>
                  <span>•</span>
                  <span>{searchMode === "chat" ? "Conversation mode" : "Trace and leads are below"}</span>
                </div>
              )}

              {!compactSearchMode ? (
                <div className="mt-4 rounded-2xl border border-white/8 bg-slate-900/50 p-3 text-sm text-slate-300">
                  <p className="text-xs uppercase tracking-[0.28em] text-slate-500">Configuration</p>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    <div><span className="text-slate-400">Provider:</span> <span className="font-medium text-white">{activeSettings.provider}</span></div>
                    <div><span className="text-slate-400">Online sources:</span> <span className="font-medium text-white">{activeSettings.useOnlineSources ? "enabled" : "disabled"}</span></div>
                    <div><span className="text-slate-400">OpenRouter model:</span> <span className="font-medium text-white">{activeSettings.openrouterModel}</span></div>
                    <div><span className="text-slate-400">OpenRouter key:</span> <span className="font-medium text-white">Environment only</span></div>
                    <div><span className="text-slate-400">Ollama URL:</span> <span className="font-medium text-white">{activeSettings.ollamaBaseUrl}</span></div>
                    <div><span className="text-slate-400">Ollama model:</span> <span className="font-medium text-white">{activeSettings.ollamaModel}</span></div>
                  </div>
                </div>
              ) : null}
            </section>

            <div className="grid min-h-0 flex-1 grid-cols-[1fr_1.5fr] gap-4">
              <section className="flex flex-col overflow-y-auto rounded-4xl border border-white/5 bg-[#1c1c1c] p-6">
                <div className="mb-6 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <BrainCircuit className="h-4 w-4 text-cyan-300" />
                    <h3 className="font-medium text-slate-200">{searchMode === "chat" ? "Conversation" : "Agent brief"}</h3>
                  </div>
                  <span className="inline-flex items-center gap-2 text-[10px] uppercase text-slate-500">
                    <ArrowRight className="h-3.5 w-3.5" />
                    {response?.provider ?? activeSettings.provider}
                  </span>
                </div>

                <div className="mb-4 rounded-2xl border border-white/5 bg-[#121212] p-5 text-sm leading-relaxed text-slate-400">
                  {summaryText}
                </div>

                {searchMode === "chat" ? (
                  <div className="mb-4 rounded-2xl border border-white/6 bg-white/5 p-4">
                    <div className="mb-3 flex items-center justify-between gap-3 text-[10px] uppercase tracking-[0.28em] text-slate-500">
                      <span>Conversation history</span>
                      <span>{activeConversation?.messages.length ?? 0} messages</span>
                    </div>
                    <ConversationPanel thread={activeConversation} />
                  </div>
                ) : null}

                <div className="mb-6 rounded-2xl border border-white/6 bg-white/5 px-4 py-3 text-sm text-slate-300">
                  {streamMessage}
                </div>

                <div className="space-y-4">
                  <div>
                    <div className="mb-2 flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-slate-500">
                      <Sparkles className="h-3.5 w-3.5" />
                      Focus Terms
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {response?.intent.focusTerms?.length ? response.intent.focusTerms.map((term) => (
                        <span key={term} className="rounded-full border border-white/5 bg-white/5 px-3 py-1 text-xs text-slate-300">{term}</span>
                      )) : <div className="text-sm text-slate-400">Awaiting query.</div>}
                    </div>
                  </div>

                  <div>
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-slate-500">
                        <BrainCircuit className="h-3.5 w-3.5" />
                        Agent Trace
                      </div>
                      <span className="text-[10px] uppercase tracking-[0.28em] text-slate-500">{displayedTrace.length} steps</span>
                    </div>
                    <div className="space-y-3">
                      {displayedTrace.length > 0 ? displayedTrace.map((entry) => (
                        <TraceCard key={entry.id} entry={entry} />
                      )) : (
                        <div className="rounded-2xl border border-dashed border-white/6 bg-[#121212] p-4 text-sm text-slate-400">
                          Run a search to see the planner, memory, retrieval, internet search, and repository audit steps.
                        </div>
                      )}
                    </div>
                  </div>

                  <div>
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-slate-500">
                        <DatabaseSearch className="h-3.5 w-3.5" />
                        Research leads
                      </div>
                      <span className="text-[10px] uppercase tracking-[0.28em] text-slate-500">{displayedLeads.length} items</span>
                    </div>
                    <div className="space-y-3">
                      {displayedLeads.length > 0 ? displayedLeads.map((lead) => (
                        <LeadCard key={`${lead.kind}:${lead.url}`} lead={lead} />
                      )) : (
                        <div className="rounded-2xl border border-dashed border-white/6 bg-[#121212] p-4 text-sm text-slate-400">
                          Web leads from papers, repositories, and packages will appear here.
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </section>

              <section className="flex flex-col rounded-4xl border border-white/5 bg-[#1c1c1c] p-6 min-w-0">
                <div className="mb-6 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <LayoutGrid className="h-4 w-4 text-cyan-300" />
                    <h3 className="font-medium text-slate-200">Ranked results</h3>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => exportBibTeX(currentResults)}
                      disabled={currentResults.length === 0}
                      className="rounded-full border border-white/6 bg-white/5 px-3 py-1 text-[10px] uppercase tracking-[0.24em] text-slate-300 disabled:opacity-50"
                    >
                      Export BibTeX
                    </button>
                    <span className="text-[10px] uppercase text-slate-500">{response?.fallbackUsed ? "local fallback" : "hybrid retrieval"}</span>
                  </div>
                </div>

                <div className="flex-1 overflow-auto">
                  {currentResults.length === 0 ? (
                    <div className="flex h-full flex-col items-center justify-center p-8 text-center">
                      <FileSearch className="mb-4 h-10 w-10 opacity-20 text-white" />
                      <p className="max-w-75 text-sm text-slate-500">No results yet. Run a query above.</p>
                    </div>
                  ) : (
                    <div className="space-y-4 p-2">
                      {currentResults.map((paper) => (
                        <PaperCard
                          key={paper.id}
                          paper={paper}
                          onOpen={setSelectedPaper}
                          onToggleFavorite={toggleFavorite}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </section>
            </div>
          </>
        ) : screen === "library" ? (
          <section className="grid flex-1 min-h-0 gap-4 xl:grid-cols-[1fr_1fr]">
            <div className="flex min-h-0 flex-col overflow-hidden rounded-4xl border border-white/5 bg-[#1c1c1c] p-6">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="font-medium text-slate-200">Recent searches</h3>
                <span className="text-[10px] uppercase text-slate-500">{memorySnapshot.recentSearches.length}</span>
              </div>
              <div className="space-y-3 overflow-auto pr-1">
                {memorySnapshot.recentSearches.length > 0 ? memorySnapshot.recentSearches.map((record) => (
                  <MemoryCard
                    key={record.id}
                    record={record}
                    onClick={(item) => {
                      if (item.metadata?.query) setQuery(item.metadata.query);
                      setScreen("search");
                    }}
                  />
                )) : (
                  <div className="rounded-2xl border border-dashed border-white/5 bg-[#121212] p-8 text-center text-slate-400">No searches stored yet.</div>
                )}
              </div>
            </div>

            <div className="flex min-h-0 flex-col gap-4 overflow-hidden rounded-4xl border border-white/5 bg-[#1c1c1c] p-6">
              <div>
                <div className="mb-4 flex items-center justify-between">
                  <h3 className="font-medium text-slate-200">Starred papers</h3>
                  <span className="text-[10px] uppercase text-slate-500">{memorySnapshot.starredPapers.length}</span>
                </div>
                <div className="max-h-[30vh] space-y-3 overflow-auto pr-1">
                  {memorySnapshot.starredPapers.length > 0 ? memorySnapshot.starredPapers.map((record) => (
                    <MemoryCard
                      key={record.id}
                      record={record}
                      onClick={(item) => {
                        const paper = item.metadata?.paper;
                        if (paper) {
                          setResults([paper]);
                          setResponse((current) => (current ? { ...current, results: [paper] } : current));
                          setScreen("search");
                        }
                      }}
                    />
                  )) : (
                    <div className="rounded-2xl border border-dashed border-white/5 bg-[#121212] p-8 text-center text-slate-400">Star a result to keep it here.</div>
                  )}
                </div>
              </div>

              <div className="rounded-2xl border border-white/5 bg-[#121212] p-5">
                <p className="text-xs uppercase tracking-[0.3em] text-slate-500">Saved notes</p>
                <div className="mt-3 max-h-[22vh] space-y-3 overflow-auto pr-1">
                  {memorySnapshot.notes.length > 0 ? memorySnapshot.notes.map((record) => (
                    <MemoryCard key={record.id} record={record} />
                  )) : (
                    <div className="rounded-2xl border border-dashed border-white/5 bg-[#1c1c1c] p-6 text-center text-slate-400">No notes saved yet.</div>
                  )}
                </div>
              </div>

              <div className="rounded-2xl border border-white/5 bg-[#121212] p-5">
                <p className="text-xs uppercase tracking-[0.3em] text-slate-500">Write a note</p>
                <div className="mt-4 space-y-3">
                  <input value={noteTitle} onChange={(event) => setNoteTitle(event.target.value)} className="w-full rounded-[18px] border border-white/10 bg-white/5 px-4 py-3 text-white outline-none placeholder:text-slate-500" placeholder="Note title" />
                  <textarea value={noteContent} onChange={(event) => setNoteContent(event.target.value)} className="min-h-30 w-full rounded-[18px] border border-white/10 bg-white/5 px-4 py-3 text-white outline-none placeholder:text-slate-500" placeholder="What do you want to remember?" />
                  <input value={noteTags} onChange={(event) => setNoteTags(event.target.value)} className="w-full rounded-[18px] border border-white/10 bg-white/5 px-4 py-3 text-white outline-none placeholder:text-slate-500" placeholder="Tags, separated by commas" />
                  <button type="button" onClick={() => void saveNote()} disabled={memoryBusy} className="rounded-[18px] border border-white/10 bg-[#2d2d2d] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#3d3d3d] disabled:opacity-70">
                    {memoryBusy ? "Saving..." : "Save note"}
                  </button>
                </div>
              </div>
            </div>
          </section>
        ) :
          screen === "memory" ? (
            <div className="flex-1 flex flex-col gap-6 overflow-y-auto pr-2">
              {/* Note Creation Section */}
              <section className="bg-[#1c1c1c] border border-white/5 rounded-4xl p-6">
                <div className="text-[10px] uppercase tracking-[0.2em] text-slate-500 font-bold mb-4">Capture Note</div>
                <div className="grid gap-4">
                  <input
                    value={noteTitle}
                    onChange={(e) => setNoteTitle(e.target.value)}
                    className="bg-[#121212] border border-white/10 rounded-xl p-3 text-white outline-none"
                    placeholder="Note title..."
                  />
                  <textarea
                    value={noteContent}
                    onChange={(e) => setNoteContent(e.target.value)}
                    className="bg-[#121212] border border-white/10 rounded-2xl p-4 text-slate-300 min-h-25 outline-none"
                    placeholder="Research findings, hypotheses, or key links..."
                  />
                  <div className="flex gap-4 items-center">
                    <input
                      value={noteTags}
                      onChange={(e) => setNoteTags(e.target.value)}
                      className="flex-1 bg-transparent border-b border-white/10 p-2 text-sm text-slate-400 outline-none"
                      placeholder="tags (comma separated)"
                    />
                    <button
                      onClick={saveNote}
                      disabled={memoryBusy}
                      className="bg-[#2d2d2d] hover:bg-[#3d3d3d] border border-white/10 px-6 py-2 rounded-xl text-white text-sm"
                    >
                      {memoryBusy ? "Saving..." : "Save to Memory"}
                    </button>
                  </div>
                </div>
              </section>

              <div className="grid lg:grid-cols-2 gap-6">
                {/* Semantic Matches Column */}
                <section className="space-y-4">
                  <div className="flex items-center justify-between px-2">
                    <h3 className="text-slate-200 font-medium">Vector Matches</h3>
                    <span className="text-[10px] text-slate-500 uppercase tracking-widest">{memoryMatches.length} matches</span>
                  </div>
                  <div className="space-y-3">
                    {memoryMatches.length > 0 ? (
                      memoryMatches.map((match, idx) => (
                        <MemoryCard key={idx} record={match} />
                      ))
                    ) : (
                      <div className="border-2 border-dashed border-white/5 rounded-3xl p-12 text-center text-slate-500 text-sm">
                        No semantic matches found for current context.
                      </div>
                    )}
                  </div>
                </section>

                {/* History Column */}
                <section className="space-y-4">
                  <div className="flex items-center justify-between px-2">
                    <h3 className="text-slate-200 font-medium">Recent Activity</h3>
                    <button
                      onClick={() => refreshMemory()}
                      className="text-[10px] text-cyan-400 uppercase tracking-widest hover:text-cyan-300"
                    >
                      Refresh
                    </button>
                  </div>
                  <div className="space-y-3">
                    <div className="rounded-2xl border border-white/5 bg-[#121212] p-4">
                      <div className="flex items-center justify-between gap-3">
                        <p className="text-xs uppercase tracking-[0.3em] text-slate-500">Conversations</p>
                        <span className="text-[10px] uppercase tracking-[0.24em] text-slate-500">{memorySnapshot.conversations.length}</span>
                      </div>
                      <div className="mt-3 space-y-2">
                        {memorySnapshot.conversations.length > 0 ? memorySnapshot.conversations.slice(0, 4).map((thread) => (
                          <button
                            key={thread.id}
                            type="button"
                            onClick={() => {
                              setActiveConversationId(thread.id);
                              setSearchMode("chat");
                              setScreen("search");
                            }}
                            className="w-full rounded-xl border border-white/5 bg-white/5 px-3 py-3 text-left text-xs text-slate-300 hover:bg-white/8"
                          >
                            <div className="flex items-center justify-between gap-3">
                              <span className="truncate font-medium text-white">{thread.title}</span>
                              <span className="text-[10px] uppercase tracking-[0.24em] text-slate-500">{thread.messages.length} msgs</span>
                            </div>
                            <p className="mt-1 truncate text-slate-400">{thread.messages[thread.messages.length - 1]?.content ?? "No messages yet."}</p>
                          </button>
                        )) : (
                          <div className="rounded-xl border border-dashed border-white/5 bg-[#1c1c1c] p-4 text-center text-slate-500 text-xs">
                            No conversations yet.
                          </div>
                        )}
                      </div>
                    </div>
                    {memorySnapshot.recentSearches.map((search, idx) => (
                      <div key={idx} className="bg-[#1c1c1c] border border-white/5 rounded-2xl p-4 flex items-center justify-between">
                        <div className="min-w-0">
                          <p className="text-xs text-white truncate">{search.title}</p>
                          <p className="text-[10px] text-slate-500 mt-1">{formatDate(search.createdAt)}</p>
                        </div>
                        <button
                          onClick={() => { setQuery(search.title); setScreen("search"); }}
                          className="p-2 hover:bg-white/5 rounded-lg text-slate-400"
                        >
                          →
                        </button>
                      </div>
                    ))}
                    {memorySnapshot.notes.map((note, idx) => (
                      <MemoryCard key={`note-${idx}`} record={note} />
                    ))}
                  </div>
                </section>
              </div>
            </div>
          ) :
            (
              <section className="grid flex-1 min-h-0 gap-4">
                <div className="flex flex-col gap-4 overflow-auto rounded-4xl border border-white/5 bg-[#1c1c1c] p-6">
                  <div>
                    <p className="text-xs uppercase tracking-[0.32em] text-slate-500">Providers</p>
                    <h2 className="mt-2 text-2xl font-semibold text-white">Choose the model backend</h2>
                  </div>

                  <div className="space-y-3">
                    {providerOptions.map((option) => {
                      const active = option.value === activeSettings.provider;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          onClick={() => setResearchSettings((current) => ({ ...current, provider: option.value }))}
                          className={`w-full rounded-3xl border px-4 py-4 text-left transition ${active ? "border-white/10 bg-[#2d2d2d]" : "border-white/10 bg-white/4 hover:bg-white/8"}`}
                        >
                          <div className="flex items-center justify-between gap-3">
                            <span className="font-semibold text-white">{option.label}</span>
                            <span className={`rounded-full px-2.5 py-1 text-[10px] uppercase tracking-[0.2em] ${active ? "bg-blue-500/20 text-blue-300" : "bg-white/8 text-slate-400"}`}>
                              {active ? "active" : "option"}
                            </span>
                          </div>
                          <p className="mt-2 text-sm leading-6 text-slate-300">{option.description}</p>
                        </button>
                      );
                    })}
                  </div>

                  <div className="space-y-3 rounded-[28px] border border-white/10 bg-[#121212] p-5">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-xs uppercase tracking-[0.3em] text-slate-500">Local-first mode</p>
                        <h3 className="mt-2 text-lg font-semibold text-white">Research source controls</h3>
                      </div>
                      <label className="inline-flex items-center gap-2 text-sm text-slate-300">
                        <input
                          type="checkbox"
                          checked={activeSettings.useOnlineSources}
                          onChange={(event) => setResearchSettings((current) => ({ ...current, useOnlineSources: event.target.checked }))}
                          className="h-4 w-4 rounded border-white/20 bg-slate-900"
                        />
                        Allow online sources
                      </label>
                    </div>

                    <p className="text-sm leading-6 text-slate-300">
                      Keep this off for a fully local run. Turn it on only when you want the agent to also query OpenAlex.
                    </p>

                    <div className="rounded-3xl border border-emerald-500/20 bg-emerald-500/10 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-[10px] uppercase tracking-[0.3em] text-emerald-200">Recommended for this machine</p>
                          <h4 className="mt-2 text-lg font-semibold text-white">{recommendedLocalBrain.label}</h4>
                          <p className="mt-2 text-sm leading-6 text-slate-300">{recommendedLocalBrain.summary}</p>
                        </div>
                        <div className="rounded-full border border-emerald-400/20 bg-black/20 px-3 py-1 text-[11px] uppercase tracking-[0.2em] text-emerald-200">
                          {machineProfile ? `${machineProfile.cores} cores · ${machineProfile.memoryGb} GB RAM` : "Detecting specs..."}
                        </div>
                      </div>
                      <div className="mt-4 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => setResearchSettings((current) => ({ ...current, ollamaModel: recommendedLocalBrain.model }))}
                          className="rounded-full border border-emerald-400/20 bg-emerald-400/15 px-3 py-2 text-xs font-medium text-emerald-100"
                        >
                          Use recommended
                        </button>
                        <a
                          href={recommendedLocalBrain.url}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded-full border border-white/10 bg-white/5 px-3 py-2 text-xs text-slate-200"
                        >
                          Open download page
                        </a>
                      </div>
                      <p className="mt-3 text-xs text-slate-400">Pull command: <span className="font-medium text-white">{recommendedLocalBrain.pullCommand}</span></p>
                    </div>

                    <div>
                      <p className="text-xs uppercase tracking-[0.3em] text-slate-500">Predefined local brains</p>
                      <div className="mt-3 space-y-3">
                        {localBrainChoices.map((option) => {
                          const active = activeSettings.ollamaModel.trim() === option.model;
                          const recommended = option.model === recommendedLocalBrain.model;

                          return (
                            <button
                              key={option.model}
                              type="button"
                              onClick={() => setResearchSettings((current) => ({ ...current, ollamaModel: option.model }))}
                              className={`w-full rounded-3xl border p-4 text-left transition ${active
                                ? "border-emerald-400/30 bg-emerald-500/10"
                                : "border-white/10 bg-white/5 hover:bg-white/8"
                                }`}
                            >
                              <div className="flex items-start justify-between gap-3">
                                <div>
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-semibold text-white">{option.label}</span>
                                    {recommended ? (
                                      <span className="rounded-full bg-emerald-400/20 px-2 py-0.5 text-[10px] uppercase tracking-[0.2em] text-emerald-100">
                                        recommended
                                      </span>
                                    ) : null}
                                  </div>
                                  <p className="mt-2 text-sm leading-6 text-slate-300">{option.summary}</p>
                                </div>
                                <span className="rounded-full border border-white/10 bg-black/20 px-2.5 py-1 text-[10px] uppercase tracking-[0.18em] text-slate-300">
                                  {option.minimumMemoryGb}+ GB
                                </span>
                              </div>
                              <div className="mt-3 flex flex-wrap gap-2">
                                <span className="rounded-full border border-white/10 bg-black/20 px-3 py-1 text-xs text-slate-300">
                                  {option.pullCommand}
                                </span>
                                <a
                                  href={option.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  onClick={(event) => event.stopPropagation()}
                                  className="rounded-full border border-white/10 bg-slate-900 px-3 py-1 text-xs text-slate-200"
                                >
                                  Download page
                                </a>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="space-y-2 text-sm text-slate-300">
                        <span>OpenRouter API key</span>
                        <div className="rounded-[18px] border border-white/10 bg-white/5 px-4 py-3 text-sm text-slate-300">
                          Hosted summaries read `OPENROUTER_API_KEY` from your environment.
                        </div>
                      </label>
                      <label className="space-y-2 text-sm text-slate-300">
                        <span>OpenRouter model</span>
                        <input
                          value={activeSettings.openrouterModel}
                          onChange={(event) => setResearchSettings((current) => ({ ...current, openrouterModel: event.target.value }))}
                          placeholder="meta-llama/llama-3.1-8b-instruct:free"
                          className="w-full rounded-[18px] border border-white/10 bg-white/5 px-4 py-3 text-white outline-none placeholder:text-slate-500"
                        />
                      </label>
                      <label className="space-y-2 text-sm text-slate-300">
                        <span>Ollama base URL</span>
                        <input
                          value={activeSettings.ollamaBaseUrl}
                          onChange={(event) => setResearchSettings((current) => ({ ...current, ollamaBaseUrl: event.target.value }))}
                          placeholder="http://127.0.0.1:11434"
                          className="w-full rounded-[18px] border border-white/10 bg-white/5 px-4 py-3 text-white outline-none placeholder:text-slate-500"
                        />
                      </label>
                      <label className="space-y-2 text-sm text-slate-300">
                        <span>Ollama model</span>
                        <input
                          value={activeSettings.ollamaModel}
                          onChange={(event) => setResearchSettings((current) => ({ ...current, ollamaModel: event.target.value }))}
                          placeholder={recommendedLocalBrain.model}
                          className="w-full rounded-[18px] border border-white/10 bg-white/5 px-4 py-3 text-white outline-none placeholder:text-slate-500"
                        />
                      </label>
                    </div>
                  </div>

                  <div className="rounded-[28px] border border-white/10 bg-[#121212] p-5 text-sm leading-7 text-slate-300">
                    <p className="text-xs uppercase tracking-[0.3em] text-slate-500">Environment variables</p>
                    <ul className="mt-3 space-y-2">
                      <li><span className="font-medium text-white">OPENROUTER_API_KEY</span> for hosted chat summaries.</li>
                      <li><span className="font-medium text-white">OPENROUTER_MODEL</span> to pick a free or low-cost model.</li>
                      <li><span className="font-medium text-white">OLLAMA_BASE_URL</span> and <span className="font-medium text-white">OLLAMA_MODEL</span> for local inference.</li>
                    </ul>
                  </div>
                </div>
              </section>
            )}

        {memoryBusy ? (
          <div className="fixed bottom-6 right-6 rounded-full border border-white/10 bg-slate-950/90 px-4 py-3 text-sm text-slate-200 shadow-2xl backdrop-blur-xl">
            Updating vector memory...
          </div>
        ) : null}

        {selectedPaper ? (
          <PaperModal
            paper={selectedPaper}
            onClose={() => setSelectedPaper(null)}
            onToggleFavorite={toggleFavorite}
          />
        ) : null}
      </main>
    </div>
  );
}

export default PaperSearchDashboard;
