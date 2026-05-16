"use client";

import { useEffect, useState } from "react";
import {
  ArrowRight,
  BrainCircuit,
  ChevronDown,
  Cpu,
  Database,
  Layers,
  Loader2,
  Sparkles,
  Target,
  X,
  Zap,
} from "lucide-react";
import { AppShell } from "./app-shell";
import type {
  CvAdvice,
  CvAdvisorSettings,
  CvAdvisorStreamEvent,
  CvAdvisorTraceEntry,
} from "@/lib/cv-agent";
import type { MemoryRecord, MemorySnapshot } from "@/lib/paper-types";

type Provider = "local" | "openrouter" | "ollama";

const starterPrompts = [
  "Detect small objects in aerial imagery with high recall",
  "Medical image segmentation with limited labeled data",
  "Real-time video tracking for warehouse cameras",
];

const defaultSettings: CvAdvisorSettings = {
  provider: "local",
  openrouterModel: "meta-llama/llama-3.1-8b-instruct:free",
  ollamaBaseUrl: "http://127.0.0.1:11434",
  ollamaModel: "llama3.1",
};

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
  }).format(new Date(value));
}

function parseTags(text: string): string[] {
  return text.split(",").map((tag) => tag.trim()).filter(Boolean).slice(0, 6);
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

// Trace Step Component
function TraceStep({ entry }: { entry: CvAdvisorTraceEntry }) {
  const [expanded, setExpanded] = useState(false);
  
  return (
    <div className="flex gap-3">
      <div className="flex flex-col items-center">
        <div className={`h-2 w-2 rounded-full ${
          entry.status === "completed" ? "bg-emerald-400" : 
          entry.status === "running" ? "bg-primary animate-pulse" : 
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

// Recommendation Card Component
function RecommendationCard({
  icon: Icon,
  title,
  items,
}: {
  icon: typeof Cpu;
  title: string;
  items: string[];
}) {
  if (!items || items.length === 0) return null;

  return (
    <Card>
      <div className="flex items-center gap-2 mb-3">
        <Icon className="h-4 w-4 text-primary" />
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      </div>
      <div className="space-y-2">
        {items.map((item, i) => (
          <div
            key={i}
            className="rounded-lg bg-background p-3 text-sm text-muted"
          >
            {item}
          </div>
        ))}
      </div>
    </Card>
  );
}

// Note Card Component
function NoteCard({ record }: { record: MemoryRecord }) {
  return (
    <Card className="bg-background">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs text-muted">{formatDate(record.createdAt)}</p>
          <h4 className="mt-1 text-sm font-medium text-foreground">{record.title}</h4>
        </div>
      </div>
      <p className="mt-2 text-sm text-muted line-clamp-2">{record.content}</p>
      {record.tags.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {record.tags.slice(0, 3).map((tag) => (
            <Badge key={tag}>{tag}</Badge>
          ))}
        </div>
      )}
    </Card>
  );
}

// Settings Panel
function SettingsPanel({
  settings,
  provider,
  onSettingsChange,
  onProviderChange,
  onClose,
}: {
  settings: CvAdvisorSettings;
  provider: Provider;
  onSettingsChange: (settings: CvAdvisorSettings) => void;
  onProviderChange: (provider: Provider) => void;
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
              value={provider}
              onChange={(e) => onProviderChange(e.target.value as Provider)}
              className="mt-1.5 h-10 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground"
            >
              <option value="local">Local (Offline)</option>
              <option value="openrouter">OpenRouter</option>
              <option value="ollama">Ollama</option>
            </select>
          </div>

          {provider === "openrouter" && (
            <div>
              <label className="text-sm font-medium text-foreground">Model</label>
              <Input
                value={settings.openrouterModel}
                onChange={(e) => onSettingsChange({ ...settings, openrouterModel: e.target.value })}
                className="mt-1.5"
              />
              <p className="mt-1.5 text-xs text-muted">
                Requires OPENROUTER_API_KEY environment variable
              </p>
            </div>
          )}

          {provider === "ollama" && (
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
export default function CvAdvisorDashboard() {
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [advice, setAdvice] = useState<CvAdvice | null>(null);
  const [trace, setTrace] = useState<CvAdvisorTraceEntry[]>([]);
  const [streamMessage, setStreamMessage] = useState("");
  const [provider, setProvider] = useState<Provider>("local");
  const [settings, setSettings] = useState(defaultSettings);
  const [memorySnapshot, setMemorySnapshot] = useState<MemorySnapshot>({
    recentSearches: [],
    starredPapers: [],
    notes: [],
    conversations: [],
  });
  const [noteTitle, setNoteTitle] = useState("");
  const [noteContent, setNoteContent] = useState("");
  const [noteTags, setNoteTags] = useState("");
  const [memoryBusy, setMemoryBusy] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showTrace, setShowTrace] = useState(false);
  const [showNoteForm, setShowNoteForm] = useState(false);

  const hasAdvice = advice !== null;

  // Load settings and memory
  useEffect(() => {
    const loadSettings = () => {
      try {
        const stored = localStorage.getItem("ai-cv-advisor-settings");
        if (stored) {
          const parsed = JSON.parse(stored) as Partial<CvAdvisorSettings>;
          setSettings((current) => ({ ...current, ...parsed }));
          setProvider((parsed.provider ?? "local") as Provider);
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
      localStorage.setItem("ai-cv-advisor-settings", JSON.stringify({ ...settings, provider }));
    } catch {
      // Ignore storage errors
    }
  }, [provider, settings]);

  async function refreshMemory() {
    try {
      const res = await fetch("/api/memory", { cache: "no-store" });
      if (!res.ok) return;

      const payload = await res.json();
      setMemorySnapshot(payload);
    } catch {
      // Ignore fetch errors
    }
  }

  async function saveNote(content: string) {
    const title = noteTitle.trim() || "CV Recommendation";
    const note = content.trim();
    if (!note) return;

    setMemoryBusy(true);
    try {
      const res = await fetch("/api/memory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "note",
          title,
          content: note,
          tags: parseTags(noteTags || "computer vision, architecture"),
        }),
      });

      if (res.ok) {
        await refreshMemory();
        setNoteTitle("");
        setNoteContent("");
        setNoteTags("");
        setShowNoteForm(false);
      }
    } finally {
      setMemoryBusy(false);
    }
  }

  async function handleSubmit() {
    const text = query.trim();
    if (!text || loading) return;

    setLoading(true);
    setAdvice(null);
    setTrace([]);
    setStreamMessage("Analyzing your requirements...");
    setShowTrace(true);

    try {
      const settingsToSend: CvAdvisorSettings = {
        ...settings,
        provider,
      };

      const res = await fetch("/api/cv-advisor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: text, settings: settingsToSend }),
      });

      if (!res.ok || !res.body) {
        setStreamMessage("Failed to get advice. Please try again.");
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let liveTrace: CvAdvisorTraceEntry[] = [];
      let livePlan = "";

      const applyEvent = (event: CvAdvisorStreamEvent) => {
        if (event.type === "status") {
          setStreamMessage(event.message);
        } else if (event.type === "trace-step") {
          liveTrace = [...liveTrace, event.trace];
          setTrace(liveTrace);
        } else if (event.type === "advice-delta") {
          livePlan += event.delta ?? "";
          setAdvice((current) =>
            current
              ? { ...current, concisePlan: livePlan }
              : {
                  topArchitectures: [],
                  dataTypes: [],
                  annotationTypes: [],
                  trainingRecommendations: [],
                  evaluationMetrics: [],
                  deploymentOptions: [],
                  concisePlan: livePlan,
                }
          );
        } else if (event.type === "final") {
          setTrace(event.trace ?? liveTrace);
          setAdvice(event.advice);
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
            applyEvent(JSON.parse(line) as CvAdvisorStreamEvent);
          }
        }
      }

      if (buffer.trim()) {
        applyEvent(JSON.parse(buffer.trim()) as CvAdvisorStreamEvent);
      }

      await refreshMemory();
    } catch {
      setStreamMessage("An error occurred. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-6xl px-4 py-6 pb-24 md:pb-6">
        {/* Header Section */}
        <section className="mb-6">
          <div className="flex flex-col gap-4">
            <div>
              <h1 className="text-2xl font-semibold text-foreground md:text-3xl">
                CV Advisor
              </h1>
              <p className="mt-1 text-sm text-muted">
                Get architecture recommendations for computer vision tasks
              </p>
            </div>

            {/* Input */}
            <div className="flex flex-col gap-3">
              <Textarea
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Describe your computer vision task..."
                rows={3}
                className="min-h-24"
              />
              <div className="flex items-center justify-between gap-3">
                <Button
                  variant="primary"
                  onClick={handleSubmit}
                  loading={loading}
                  className="h-11 px-6"
                >
                  {loading ? "Thinking..." : "Get Advice"}
                </Button>
                <Badge>{provider}</Badge>
              </div>
            </div>

            {/* Starter Prompts */}
            {!hasAdvice && !loading && (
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

        {/* Results */}
        {hasAdvice && (
          <div className="grid gap-6 lg:grid-cols-3">
            {/* Main Content */}
            <div className="lg:col-span-2 space-y-4">
              {/* Plan */}
              {advice.concisePlan && (
                <Card>
                  <div className="flex items-center gap-2 mb-3">
                    <Sparkles className="h-4 w-4 text-primary" />
                    <h3 className="text-sm font-semibold text-foreground">Recommendation</h3>
                  </div>
                  <p className="text-sm text-muted leading-relaxed whitespace-pre-wrap">
                    {advice.concisePlan}
                  </p>
                  <div className="mt-4 flex gap-2">
                    <Button
                      size="sm"
                      onClick={() => {
                        setNoteContent(advice.concisePlan || "");
                        setShowNoteForm(true);
                      }}
                    >
                      Save as Note
                    </Button>
                  </div>
                </Card>
              )}

              {/* Recommendations Grid */}
              <div className="grid gap-4 md:grid-cols-2">
                <RecommendationCard
                  icon={Cpu}
                  title="Architectures"
                  items={advice.topArchitectures}
                />
                <RecommendationCard
                  icon={Database}
                  title="Data Types"
                  items={advice.dataTypes}
                />
                <RecommendationCard
                  icon={Target}
                  title="Evaluation Metrics"
                  items={advice.evaluationMetrics}
                />
                <RecommendationCard
                  icon={Zap}
                  title="Deployment"
                  items={advice.deploymentOptions}
                />
                <RecommendationCard
                  icon={Layers}
                  title="Training Tips"
                  items={advice.trainingRecommendations}
                />
              </div>
            </div>

            {/* Sidebar */}
            <div className="space-y-4">
              {/* Trace */}
              {trace.length > 0 && (
                <Card>
                  <button
                    type="button"
                    onClick={() => setShowTrace(!showTrace)}
                    className="flex w-full items-center justify-between"
                  >
                    <h3 className="text-sm font-semibold text-foreground">
                      Reasoning Steps
                    </h3>
                    <ChevronDown className={`h-4 w-4 text-muted transition-transform ${showTrace ? "rotate-180" : ""}`} />
                  </button>
                  {showTrace && (
                    <div className="mt-4">
                      {trace.map((entry) => (
                        <TraceStep key={entry.id} entry={entry} />
                      ))}
                    </div>
                  )}
                </Card>
              )}

              {/* Notes */}
              {memorySnapshot.notes.length > 0 && (
                <Card>
                  <h3 className="text-sm font-semibold text-foreground mb-3">
                    Saved Notes
                  </h3>
                  <div className="space-y-3">
                    {memorySnapshot.notes.slice(0, 3).map((note) => (
                      <NoteCard key={note.id} record={note} />
                    ))}
                  </div>
                </Card>
              )}
            </div>
          </div>
        )}

        {/* Empty State */}
        {!hasAdvice && !loading && (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-secondary mb-4">
              <BrainCircuit className="h-8 w-8 text-muted" />
            </div>
            <h2 className="text-lg font-semibold text-foreground">
              Describe your CV task
            </h2>
            <p className="mt-1 text-sm text-muted max-w-md">
              Tell us about your computer vision challenge and get architecture recommendations, training tips, and deployment strategies.
            </p>
          </div>
        )}
      </div>

      {/* Note Form Modal */}
      {showNoteForm && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-background/80 backdrop-blur-sm md:items-center md:p-4"
          onClick={() => setShowNoteForm(false)}
        >
          <div
            className="w-full max-w-md max-h-[80dvh] overflow-y-auto rounded-t-2xl md:rounded-2xl border border-border bg-card animate-slide-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border p-4">
              <h2 className="text-lg font-semibold text-foreground">Save Note</h2>
              <button
                type="button"
                onClick={() => setShowNoteForm(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-secondary text-muted hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            
            <div className="p-4 space-y-4">
              <div>
                <label className="text-sm font-medium text-foreground">Title</label>
                <Input
                  value={noteTitle}
                  onChange={(e) => setNoteTitle(e.target.value)}
                  placeholder="CV Architecture Note"
                  className="mt-1.5"
                />
              </div>
              <div>
                <label className="text-sm font-medium text-foreground">Content</label>
                <Textarea
                  value={noteContent}
                  onChange={(e) => setNoteContent(e.target.value)}
                  placeholder="What do you want to remember?"
                  rows={4}
                  className="mt-1.5"
                />
              </div>
              <div>
                <label className="text-sm font-medium text-foreground">Tags</label>
                <Input
                  value={noteTags}
                  onChange={(e) => setNoteTags(e.target.value)}
                  placeholder="computer vision, architecture"
                  className="mt-1.5"
                />
              </div>
              <Button
                variant="primary"
                onClick={() => saveNote(noteContent)}
                loading={memoryBusy}
                className="w-full"
              >
                Save Note
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Settings Modal */}
      {showSettings && (
        <SettingsPanel
          settings={settings}
          provider={provider}
          onSettingsChange={setSettings}
          onProviderChange={setProvider}
          onClose={() => setShowSettings(false)}
        />
      )}
    </AppShell>
  );
}
