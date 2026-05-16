"use client";

import { useEffect, useMemo, useState, useCallback } from "react";
import {
  ArrowRight,
  BookOpen,
  ChevronDown,
  Code2,
  Database,
  ExternalLink,
  FileText,
  Loader2,
  Mic,
  MicOff,
  Search,
  Sparkles,
  Star,
  X,
} from "lucide-react";
import { AppShell } from "./app-shell";
import type {
  AppScreen,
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

const defaultResearchSettings: ResearchSettings = {
  provider: "local",
  useOnlineSources: true,
  openrouterModel: "meta-llama/llama-3.1-8b-instruct:free",
  ollamaBaseUrl: "http://127.0.0.1:11434",
  ollamaModel: "llama3.1",
};

const starterPrompts = [
  "Find papers on transformer architectures with implementation code",
  "Search for retrieval-augmented generation research papers",
  "Low-rank fine-tuning papers for large language models",
];

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
  }).format(new Date(value));
}

function parseTags(text: string): string[] {
  return text.split(",").map((tag) => tag.trim()).filter(Boolean).slice(0, 6);
}

function createBibTeXEntry(paper: PaperResult): string {
  const firstAuthor = paper.authors[0]?.split(/\s+/).slice(-1)[0] ?? "paper";
  const key = `${firstAuthor}${paper.year}`.toLowerCase().replace(/[^a-z0-9]/g, "");
  const authors = paper.authors.length > 0 ? paper.authors.join(" and ") : "Unknown";
  const fields = [
    `author = {${authors}}`,
    `title = {${paper.title}}`,
    `year = {${paper.year}}`,
    paper.venue ? `journal = {${paper.venue}}` : null,
    paper.doi ? `doi = {${paper.doi}}` : null,
    `url = {${paper.url}}`,
  ].filter(Boolean);
  return `@article{${key},\n  ${fields.join(",\n  ")}\n}`;
}

function exportBibTeX(papers: PaperResult[]): void {
  if (papers.length === 0 || typeof window === "undefined") return;
  const content = papers.map((paper) => createBibTeXEntry(paper)).join("\n\n");
  const blob = new Blob([content], { type: "application/x-bibtex;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `research-${new Date().toISOString().slice(0, 10)}.bib`;
  anchor.click();
  URL.revokeObjectURL(url);
}

// Reusable UI Components
function Badge({ children, variant = "default" }: { children: React.ReactNode; variant?: "default" | "primary" | "success" }) {
  const variants = {
    default: "bg-secondary text-muted",
    primary: "bg-primary/10 text-primary",
    success: "bg-emerald-500/10 text-emerald-400",
  };
  return (
    <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ${variants[variant]}`}>
      {children}
    </span>
  );
}

function Button({
  children,
  variant = "default",
  size = "default",
  loading,
  disabled,
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "default" | "primary" | "ghost";
  size?: "default" | "sm" | "icon";
  loading?: boolean;
}) {
  const variants = {
    default: "bg-secondary text-foreground hover:bg-secondary/80",
    primary: "bg-primary text-primary-foreground hover:bg-primary/90",
    ghost: "text-muted hover:bg-secondary hover:text-foreground",
  };
  const sizes = {
    default: "h-10 px-4 text-sm",
    sm: "h-8 px-3 text-xs",
    icon: "h-9 w-9",
  };
  return (
    <button
      type="button"
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${variants[variant]} ${sizes[size]} ${className}`}
      {...props}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
}

function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`rounded-xl border border-border bg-card p-4 ${className}`}>
      {children}
    </div>
  );
}

function Input({
  className = "",
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={`h-10 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:ring-offset-background ${className}`}
      {...props}
    />
  );
}

function Textarea({
  className = "",
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={`w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:ring-offset-background resize-none ${className}`}
      {...props}
    />
  );
}

// Paper Card Component
function PaperCard({
  paper,
  onView,
  onStar,
}: {
  paper: PaperResult;
  onView: () => void;
  onStar: () => void;
}) {
  return (
    <Card className="group hover:border-border/80 transition-colors">
      <button type="button" onClick={onView} className="w-full text-left">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h3 className="font-medium text-foreground line-clamp-2 text-balance">
              {paper.title}
            </h3>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
              <span>{paper.year}</span>
              {paper.venue && (
                <>
                  <span className="text-border">|</span>
                  <span className="truncate max-w-32">{paper.venue}</span>
                </>
              )}
              {typeof paper.citationCount === "number" && (
                <>
                  <span className="text-border">|</span>
                  <span>{paper.citationCount} citations</span>
                </>
              )}
            </div>
          </div>
          <Badge variant="primary">{paper.relevance.toFixed(0)}%</Badge>
        </div>
      </button>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {paper.codeUrl && (
          <a
            href={paper.codeUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-md bg-emerald-500/10 px-2 py-1 text-xs text-emerald-400 hover:bg-emerald-500/20"
          >
            <Code2 className="h-3 w-3" />
            Code
          </a>
        )}
        {paper.datasetUrl && (
          <a
            href={paper.datasetUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-500/10 px-2 py-1 text-xs text-blue-400 hover:bg-blue-500/20"
          >
            <Database className="h-3 w-3" />
            Dataset
          </a>
        )}
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onStar(); }}
          className="inline-flex items-center gap-1.5 rounded-md bg-secondary px-2 py-1 text-xs text-muted hover:bg-secondary/80 hover:text-foreground"
        >
          <Star className="h-3 w-3" />
          Save
        </button>
      </div>
    </Card>
  );
}

// Paper Detail Modal
function PaperModal({
  paper,
  onClose,
  onStar,
}: {
  paper: PaperResult;
  onClose: () => void;
  onStar: () => void;
}) {
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-background/80 backdrop-blur-sm md:items-center md:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto rounded-t-2xl md:rounded-2xl border border-border bg-card animate-slide-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 flex items-start justify-between gap-4 border-b border-border bg-card p-4">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-xs text-muted mb-2">
              <span>{paper.year}</span>
              {paper.venue && (
                <>
                  <span className="text-border">|</span>
                  <span>{paper.venue}</span>
                </>
              )}
            </div>
            <h2 className="text-lg font-semibold text-foreground text-balance">
              {paper.title}
            </h2>
            <p className="mt-2 text-sm text-muted">
              {paper.authors.slice(0, 5).join(", ")}
              {paper.authors.length > 5 && ` +${paper.authors.length - 5} more`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-secondary text-muted hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-4 space-y-4">
          {/* Abstract */}
          <section>
            <h3 className="text-xs font-medium uppercase tracking-wider text-muted mb-2">
              Abstract
            </h3>
            <p className="text-sm leading-relaxed text-foreground/90">
              {paper.abstract}
            </p>
          </section>

          {/* Tags */}
          {paper.tags.length > 0 && (
            <section>
              <h3 className="text-xs font-medium uppercase tracking-wider text-muted mb-2">
                Topics
              </h3>
              <div className="flex flex-wrap gap-2">
                {paper.tags.map((tag) => (
                  <Badge key={tag}>{tag}</Badge>
                ))}
              </div>
            </section>
          )}

          {/* Why it matched */}
          {paper.reasons.length > 0 && (
            <section>
              <h3 className="text-xs font-medium uppercase tracking-wider text-muted mb-2">
                Why it matched
              </h3>
              <div className="flex flex-wrap gap-2">
                {paper.reasons.map((reason) => (
                  <Badge key={reason} variant="primary">{reason}</Badge>
                ))}
              </div>
            </section>
          )}

          {/* Code Audit */}
          {paper.codeAudit && (
            <section>
              <h3 className="text-xs font-medium uppercase tracking-wider text-muted mb-2">
                Repository Info
              </h3>
              <Card className="bg-background">
                <p className="text-sm text-foreground font-medium">{paper.codeAudit.repoName}</p>
                {paper.codeAudit.packageAudits.length > 0 && (
                  <div className="mt-2 space-y-1">
                    {paper.codeAudit.packageAudits.slice(0, 3).map((pkg) => (
                      <div key={pkg.name} className="flex items-center justify-between text-xs">
                        <span className="text-muted">{pkg.name}</span>
                        <Badge variant={pkg.status === "fresh" ? "success" : "default"}>
                          {pkg.declaredVersion}
                        </Badge>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </section>
          )}
        </div>

        {/* Actions */}
        <div className="sticky bottom-0 flex flex-wrap gap-2 border-t border-border bg-card p-4">
          <a
            href={paper.url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            <ExternalLink className="h-4 w-4" />
            Open Paper
          </a>
          {paper.codeUrl && (
            <a
              href={paper.codeUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-lg bg-secondary px-4 py-2.5 text-sm font-medium text-foreground hover:bg-secondary/80"
            >
              <Code2 className="h-4 w-4" />
              Code
            </a>
          )}
          <button
            type="button"
            onClick={onStar}
            className="inline-flex items-center gap-2 rounded-lg bg-secondary px-4 py-2.5 text-sm font-medium text-foreground hover:bg-secondary/80"
          >
            <Star className="h-4 w-4" />
            Save
          </button>
          <button
            type="button"
            onClick={() => exportBibTeX([paper])}
            className="inline-flex items-center gap-2 rounded-lg bg-secondary px-4 py-2.5 text-sm font-medium text-foreground hover:bg-secondary/80"
          >
            <FileText className="h-4 w-4" />
            BibTeX
          </button>
        </div>
      </div>
    </div>
  );
}

// Trace Step Component
function TraceStep({ entry }: { entry: ResearchTraceEntry }) {
  const [expanded, setExpanded] = useState(false);
  
  return (
    <div className="flex gap-3">
      <div className="flex flex-col items-center">
        <div className={`h-2 w-2 rounded-full ${
          entry.status === "completed" ? "bg-emerald-400" : 
          entry.status === "running" ? "bg-primary animate-pulse-subtle" : 
          "bg-muted"
        }`} />
        <div className="flex-1 w-px bg-border" />
      </div>
      <div className="flex-1 pb-4">
        <button
          type="button"
          onClick={() => setExpanded(!expanded)}
          className="w-full text-left"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-foreground">{entry.title}</span>
            {entry.details.length > 0 && (
              <ChevronDown className={`h-4 w-4 text-muted transition-transform ${expanded ? "rotate-180" : ""}`} />
            )}
          </div>
          <p className="text-xs text-muted mt-0.5">{entry.summary}</p>
        </button>
        {expanded && entry.details.length > 0 && (
          <div className="mt-2 space-y-1 text-xs text-muted animate-fade-in">
            {entry.details.map((detail, i) => (
              <p key={i}>{detail}</p>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// Settings Panel
function SettingsPanel({
  settings,
  onSettingsChange,
  onClose,
}: {
  settings: ResearchSettings;
  onSettingsChange: (settings: ResearchSettings) => void;
  onClose: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-background/80 backdrop-blur-sm md:items-center md:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[80dvh] overflow-y-auto rounded-t-2xl md:rounded-2xl border border-border bg-card animate-slide-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border p-4">
          <h2 className="text-lg font-semibold text-foreground">Settings</h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-secondary text-muted hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        
        <div className="p-4 space-y-4">
          <div>
            <label className="text-sm font-medium text-foreground">Provider</label>
            <select
              value={settings.provider}
              onChange={(e) => onSettingsChange({ ...settings, provider: e.target.value as SearchProvider })}
              className="mt-1.5 h-10 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground"
            >
              <option value="local">Local (Offline)</option>
              <option value="openrouter">OpenRouter</option>
              <option value="ollama">Ollama</option>
            </select>
          </div>

          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-foreground">Online Sources</p>
              <p className="text-xs text-muted">Search arXiv and OpenAlex</p>
            </div>
            <button
              type="button"
              onClick={() => onSettingsChange({ ...settings, useOnlineSources: !settings.useOnlineSources })}
              className={`relative h-6 w-11 rounded-full transition-colors ${
                settings.useOnlineSources ? "bg-primary" : "bg-secondary"
              }`}
            >
              <span
                className={`absolute top-1 h-4 w-4 rounded-full bg-foreground transition-transform ${
                  settings.useOnlineSources ? "left-6" : "left-1"
                }`}
              />
            </button>
          </div>

          {settings.provider === "openrouter" && (
            <div>
              <label className="text-sm font-medium text-foreground">Model</label>
              <Input
                value={settings.openrouterModel}
                onChange={(e) => onSettingsChange({ ...settings, openrouterModel: e.target.value })}
                className="mt-1.5"
              />
            </div>
          )}

          {settings.provider === "ollama" && (
            <>
              <div>
                <label className="text-sm font-medium text-foreground">Ollama URL</label>
                <Input
                  value={settings.ollamaBaseUrl}
                  onChange={(e) => onSettingsChange({ ...settings, ollamaBaseUrl: e.target.value })}
                  className="mt-1.5"
                />
              </div>
              <div>
                <label className="text-sm font-medium text-foreground">Model</label>
                <Input
                  value={settings.ollamaModel}
                  onChange={(e) => onSettingsChange({ ...settings, ollamaModel: e.target.value })}
                  className="mt-1.5"
                />
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// Main Dashboard Component
export default function PaperSearchDashboard() {
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<PaperResult[]>([]);
  const [response, setResponse] = useState<SearchResponse | null>(null);
  const [selectedPaper, setSelectedPaper] = useState<PaperResult | null>(null);
  const [traceEntries, setTraceEntries] = useState<ResearchTraceEntry[]>([]);
  const [streamSummary, setStreamSummary] = useState("");
  const [streamMessage, setStreamMessage] = useState("");
  const [memorySnapshot, setMemorySnapshot] = useState<MemorySnapshot>({
    recentSearches: [],
    starredPapers: [],
    notes: [],
    conversations: [],
  });
  const [settings, setSettings] = useState(defaultResearchSettings);
  const [showSettings, setShowSettings] = useState(false);
  const [voiceState, setVoiceState] = useState<"idle" | "listening" | "unsupported">("idle");
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [showTrace, setShowTrace] = useState(false);

  const summaryText = response?.summary ?? streamSummary;
  const hasResults = results.length > 0;

  // Load settings and memory
  useEffect(() => {
    const loadSettings = () => {
      try {
        const stored = localStorage.getItem("ai-research-settings");
        if (stored) {
          const parsed = JSON.parse(stored) as Partial<ResearchSettings>;
          setSettings((current) => ({ ...current, ...parsed }));
        }
      } catch {
        // Ignore storage errors
      }
    };

    loadSettings();
    refreshMemory();
  }, []);

  // Save settings
  useEffect(() => {
    try {
      localStorage.setItem("ai-research-settings", JSON.stringify(settings));
    } catch {
      // Ignore storage errors
    }
  }, [settings]);

  async function refreshMemory(queryText?: string) {
    try {
      const url = queryText
        ? `/api/memory?query=${encodeURIComponent(queryText)}&limit=6`
        : "/api/memory";
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) return;

      const payload = await res.json();
      setMemorySnapshot({
        recentSearches: payload.recentSearches ?? [],
        starredPapers: payload.starredPapers ?? [],
        notes: payload.notes ?? [],
        conversations: payload.conversations ?? [],
      });
    } catch {
      // Ignore fetch errors
    }
  }

  async function handleSearch() {
    const text = query.trim();
    if (!text || loading) return;

    setLoading(true);
    setResults([]);
    setResponse(null);
    setSelectedPaper(null);
    setTraceEntries([]);
    setStreamSummary("");
    setStreamMessage("Starting research...");
    setShowTrace(true);

    try {
      const res = await fetch("/api/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: text,
          provider: settings.provider,
          conversationId: activeConversationId,
          settings,
        }),
      });

      if (!res.ok || !res.body) {
        setStreamMessage("Search failed. Please try again.");
        return;
      }

      const decoder = new TextDecoder();
      const reader = res.body.getReader();
      let buffer = "";
      let liveSummary = "";
      let liveTrace: ResearchTraceEntry[] = [];

      const applyEvent = (event: ResearchStreamEvent) => {
        if (event.type === "status") {
          setStreamMessage(event.message ?? "Working...");
        } else if (event.type === "trace-step" && event.trace && !Array.isArray(event.trace)) {
          liveTrace = [...liveTrace, event.trace];
          setTraceEntries(liveTrace);
        } else if (event.type === "summary-delta") {
          liveSummary += event.delta ?? "";
          setStreamSummary(liveSummary);
        } else if (event.type === "results") {
          setResults(event.results ?? []);
          if (event.conversationId) {
            setActiveConversationId(event.conversationId);
          }
        } else if (event.type === "final" && event.response) {
          setResponse(event.response);
          setResults(event.response.results);
          setTraceEntries(event.response.trace);
          setStreamMessage("");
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
          if (line) {
            applyEvent(JSON.parse(line) as ResearchStreamEvent);
          }
        }
      }

      if (buffer.trim()) {
        applyEvent(JSON.parse(buffer.trim()) as ResearchStreamEvent);
      }

      await refreshMemory(text);
    } catch {
      setStreamMessage("An error occurred. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function toggleFavorite(paper: PaperResult) {
    try {
      await fetch("/api/memory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "toggle-favorite", paper }),
      });
      await refreshMemory();
    } catch {
      // Ignore errors
    }
  }

  function startVoiceInput() {
    if (typeof window === "undefined") return;

    const SpeechRecognition =
      (window as typeof window & { SpeechRecognition?: typeof window.SpeechRecognition }).SpeechRecognition ??
      (window as typeof window & { webkitSpeechRecognition?: typeof window.SpeechRecognition }).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setVoiceState("unsupported");
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = "en-US";
    recognition.interimResults = true;
    recognition.continuous = false;
    setVoiceState("listening");

    recognition.onresult = (event: SpeechRecognitionEvent) => {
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
    <AppShell>
      <div className="mx-auto max-w-6xl px-4 py-6 pb-24 md:pb-6">
        {/* Search Section */}
        <section className="mb-6">
          <div className="flex flex-col gap-4">
            <div>
              <h1 className="text-2xl font-semibold text-foreground md:text-3xl">
                Paper Search
              </h1>
              <p className="mt-1 text-sm text-muted">
                Find research papers with code, datasets, and citations
              </p>
            </div>

            {/* Search Input */}
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                  placeholder="Search for research papers..."
                  className="h-12 w-full rounded-xl border border-border bg-card pl-10 pr-12 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                />
                <button
                  type="button"
                  onClick={startVoiceInput}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-foreground"
                >
                  {voiceState === "listening" ? (
                    <MicOff className="h-4 w-4 text-destructive" />
                  ) : (
                    <Mic className="h-4 w-4" />
                  )}
                </button>
              </div>
              <Button
                variant="primary"
                onClick={handleSearch}
                loading={loading}
                className="h-12 px-6"
              >
                {loading ? "Searching..." : "Search"}
              </Button>
            </div>

            {/* Starter Prompts */}
            {!hasResults && !loading && (
              <div className="flex flex-wrap gap-2">
                {starterPrompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => setQuery(prompt)}
                    className="rounded-lg bg-secondary px-3 py-2 text-xs text-muted hover:bg-secondary/80 hover:text-foreground transition-colors"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Status Message */}
        {streamMessage && (
          <div className="mb-4 flex items-center gap-2 rounded-lg bg-primary/10 px-4 py-3 text-sm text-primary">
            <Loader2 className="h-4 w-4 animate-spin" />
            {streamMessage}
          </div>
        )}

        {/* Results Grid */}
        {hasResults && (
          <div className="grid gap-6 lg:grid-cols-3">
            {/* Papers Column */}
            <div className="lg:col-span-2 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold text-foreground">
                  Results ({results.length})
                </h2>
                <div className="flex items-center gap-2">
                  <Badge variant="success">
                    {results.filter((p) => p.codeUrl).length} with code
                  </Badge>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => exportBibTeX(results)}
                  >
                    Export BibTeX
                  </Button>
                </div>
              </div>

              <div className="space-y-3">
                {results.map((paper) => (
                  <PaperCard
                    key={paper.id}
                    paper={paper}
                    onView={() => setSelectedPaper(paper)}
                    onStar={() => toggleFavorite(paper)}
                  />
                ))}
              </div>
            </div>

            {/* Sidebar */}
            <div className="space-y-4">
              {/* Summary */}
              {summaryText && (
                <Card>
                  <div className="flex items-center gap-2 mb-3">
                    <Sparkles className="h-4 w-4 text-primary" />
                    <h3 className="text-sm font-semibold text-foreground">AI Summary</h3>
                  </div>
                  <p className="text-sm text-muted leading-relaxed">{summaryText}</p>
                </Card>
              )}

              {/* Trace */}
              {traceEntries.length > 0 && (
                <Card>
                  <button
                    type="button"
                    onClick={() => setShowTrace(!showTrace)}
                    className="flex w-full items-center justify-between"
                  >
                    <h3 className="text-sm font-semibold text-foreground">
                      Research Steps
                    </h3>
                    <ChevronDown className={`h-4 w-4 text-muted transition-transform ${showTrace ? "rotate-180" : ""}`} />
                  </button>
                  {showTrace && (
                    <div className="mt-4">
                      {traceEntries.map((entry) => (
                        <TraceStep key={entry.id} entry={entry} />
                      ))}
                    </div>
                  )}
                </Card>
              )}

              {/* Recent Searches */}
              {memorySnapshot.recentSearches.length > 0 && (
                <Card>
                  <h3 className="text-sm font-semibold text-foreground mb-3">
                    Recent Searches
                  </h3>
                  <div className="space-y-2">
                    {memorySnapshot.recentSearches.slice(0, 5).map((search) => (
                      <button
                        key={search.id}
                        type="button"
                        onClick={() => setQuery(search.metadata?.query ?? search.title)}
                        className="flex w-full items-center justify-between rounded-lg bg-background p-2 text-left text-sm text-muted hover:bg-secondary hover:text-foreground"
                      >
                        <span className="truncate">{search.title}</span>
                        <ArrowRight className="h-3 w-3 flex-shrink-0" />
                      </button>
                    ))}
                  </div>
                </Card>
              )}
            </div>
          </div>
        )}

        {/* Empty State */}
        {!hasResults && !loading && (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-secondary mb-4">
              <BookOpen className="h-8 w-8 text-muted" />
            </div>
            <h2 className="text-lg font-semibold text-foreground">
              Start your research
            </h2>
            <p className="mt-1 text-sm text-muted max-w-md">
              Search for papers by topic, find implementations with code, and save your favorites for later.
            </p>
          </div>
        )}
      </div>

      {/* Paper Modal */}
      {selectedPaper && (
        <PaperModal
          paper={selectedPaper}
          onClose={() => setSelectedPaper(null)}
          onStar={() => toggleFavorite(selectedPaper)}
        />
      )}

      {/* Settings Modal */}
      {showSettings && (
        <SettingsPanel
          settings={settings}
          onSettingsChange={setSettings}
          onClose={() => setShowSettings(false)}
        />
      )}
    </AppShell>
  );
}
