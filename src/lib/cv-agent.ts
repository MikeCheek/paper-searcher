import { randomUUID } from 'node:crypto'
import { z } from 'zod'

export type CvAdvisorSettings = {
  provider: 'openrouter' | 'ollama' | 'local'
  openrouterModel?: string
  ollamaBaseUrl?: string
  ollamaModel?: string
}

export type CvAdvice = {
  topArchitectures: string[]
  dataTypes: string[]
  annotationTypes: string[]
  trainingRecommendations: string[]
  evaluationMetrics: string[]
  deploymentOptions: string[]
  concisePlan: string
}

export type CvAdvisorTraceEntry = {
  id: string
  kind: 'plan' | 'tool' | 'synthesis'
  title: string
  summary: string
  status: 'running' | 'completed' | 'skipped' | 'error'
  details: string[]
  timestamp: string
  toolName?: string
}

export type CvAdvisorStreamEvent =
  | {
      type: 'status'
      stage: 'planner' | 'reformulator' | 'adviser' | 'synthesizer'
      message: string
    }
  | { type: 'trace-step'; trace: CvAdvisorTraceEntry }
  | { type: 'advice-delta'; delta: string }
  | {
      type: 'final'
      advice: CvAdvice
      trace: CvAdvisorTraceEntry[]
      query: string
      rewrittenQuery: string
      provider: CvAdvisorSettings['provider']
    }
  | { type: 'error'; error: string }

async function fetchWithTimeout (
  url: string,
  opts: RequestInit,
  timeout = 15000
) {
  const controller = new AbortController()
  const id = setTimeout(() => controller.abort(), timeout)
  try {
    const res = await fetch(url, { ...opts, signal: controller.signal })
    clearTimeout(id)
    return res
  } finally {
    clearTimeout(id)
  }
}

async function callProvider (
  settings: CvAdvisorSettings,
  prompt: string
): Promise<string | null> {
  if (settings.provider === 'local') return null

  if (settings.provider === 'openrouter') {
    const apiKey = process.env.OPENROUTER_API_KEY || ''
    if (!apiKey) return null

    const model =
      settings.openrouterModel ||
      process.env.OPENROUTER_MODEL ||
      'meta-llama/llama-3.1-8b-instruct:free'
    const res = await fetchWithTimeout(
      'https://openrouter.ai/api/v1/chat/completions',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model,
          messages: [
            {
              role: 'system',
              content:
                'You are a concise expert advisor for computer vision system design.'
            },
            { role: 'user', content: prompt }
          ]
        })
      },
      15000
    )

    if (!res.ok) return null
    const payload = await res.json()
    try {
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
      const parsed = OpenRouterSchema.parse(payload)
      return parsed.choices?.[0]?.message?.content?.trim() ?? null
    } catch {
      return null
    }
  }

  // Ollama
  const baseUrl = (
    settings.ollamaBaseUrl ||
    process.env.OLLAMA_BASE_URL ||
    'http://127.0.0.1:11434'
  ).replace(/\/$/, '')
  const model = settings.ollamaModel || process.env.OLLAMA_MODEL || 'llama3.1'
  const res = await fetchWithTimeout(
    `${baseUrl}/api/chat`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages: [
          {
            role: 'system',
            content:
              'You are a concise expert advisor for computer vision system design.'
          },
          { role: 'user', content: prompt }
        ],
        stream: false
      })
    },
    15000
  )

  if (!res.ok) return null
  const payload = await res.json()
  try {
    const schema = z.object({
      message: z.object({ content: z.string().optional() }).optional()
    })
    const parsed = schema.parse(payload)
    return parsed.message?.content?.trim() ?? null
  } catch {
    return null
  }
}

function createTraceEntry (
  entry: Omit<CvAdvisorTraceEntry, 'id' | 'timestamp'>
): CvAdvisorTraceEntry {
  return {
    id: randomUUID(),
    timestamp: new Date().toISOString(),
    ...entry
  }
}

function splitIntoChunks (text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .flatMap(sentence => sentence.match(/.{1,90}(?:\s+|$)/g) ?? [sentence])
    .map(chunk => chunk.trim())
    .filter(Boolean)
}

function inferCvIntent (query: string) {
  const lower = query.toLowerCase()
  return {
    wantsDetection: /detect|detection|bbox|object|localization/.test(lower),
    wantsSegmentation: /segment|segmentation|mask|instance/.test(lower),
    wantsClassification:
      /classif|classification|label|recognition|identify/.test(lower),
    wantsVideo: /video|tracking|temporal|sequence|motion/.test(lower),
    wantsMedical: /medical|radiology|x-ray|ct|mri|ultrasound/.test(lower)
  }
}

function generateQueryVariants (query: string): string[] {
  const variants = new Set<string>()
  variants.add(query)
  variants.add(`${query} architecture dataset training deployment`)
  variants.add(`${query} state of the art benchmark evaluation`)

  const intent = inferCvIntent(query)
  if (intent.wantsDetection)
    variants.add(`${query} object detection YOLO Faster R-CNN`)
  if (intent.wantsSegmentation)
    variants.add(`${query} segmentation U-Net Mask R-CNN`)
  if (intent.wantsClassification)
    variants.add(`${query} classification ResNet ViT EfficientNet`)
  if (intent.wantsVideo) variants.add(`${query} video tracking temporal model`)
  if (intent.wantsMedical)
    variants.add(`${query} medical imaging data annotation evaluation`)

  return Array.from(variants)
}

function buildAdvicePrompt (query: string, variants: string[]): string {
  return [
    'You are a pragmatic computer vision architect and advisor.',
    'Return concise JSON with keys: topArchitectures, dataTypes, annotationTypes, trainingRecommendations, evaluationMetrics, deploymentOptions, concisePlan.',
    'Keep every array short and task-specific.',
    `Task: ${query}`,
    `Search / reformulation variants: ${variants.join(' | ')}`,
    'Prefer specific architecture families, data and annotation types, training tactics, evaluation metrics, and deployment approaches.'
  ].join('\n')
}

function parseAdviceText (providerText: string, fallback: CvAdvice): CvAdvice {
  try {
    const parsed = JSON.parse(providerText)
    const schema = z.object({
      topArchitectures: z.array(z.string()).optional(),
      dataTypes: z.array(z.string()).optional(),
      annotationTypes: z.array(z.string()).optional(),
      trainingRecommendations: z.array(z.string()).optional(),
      evaluationMetrics: z.array(z.string()).optional(),
      deploymentOptions: z.array(z.string()).optional(),
      concisePlan: z.string().optional()
    })
    const out = schema.parse(parsed)
    return {
      topArchitectures: out.topArchitectures ?? fallback.topArchitectures,
      dataTypes: out.dataTypes ?? fallback.dataTypes,
      annotationTypes: out.annotationTypes ?? fallback.annotationTypes,
      trainingRecommendations:
        out.trainingRecommendations ?? fallback.trainingRecommendations,
      evaluationMetrics: out.evaluationMetrics ?? fallback.evaluationMetrics,
      deploymentOptions: out.deploymentOptions ?? fallback.deploymentOptions,
      concisePlan: out.concisePlan ?? fallback.concisePlan
    }
  } catch {
    const lines = providerText
      .split(/\r?\n/)
      .map(line => line.trim())
      .filter(Boolean)
    const note = lines.slice(0, 3).join(' ')
    return {
      ...fallback,
      concisePlan: note
        ? `${fallback.concisePlan} Provider note: ${note}.`
        : fallback.concisePlan
    }
  }
}

function buildFallbackAdvice (query: string): CvAdvice {
  const lower = query.toLowerCase()
  const wantsDetection = /detect|detection|bbox|object/.test(lower)
  const wantsSegmentation = /segment|segmentation|mask/.test(lower)
  const wantsClassification = /classif|classification|label|predict/.test(lower)

  const topArchitectures = [] as string[]
  if (wantsDetection)
    topArchitectures.push(
      'YOLOv8 / YOLOX (real-time detection)',
      'Detectron2 / Faster R-CNN (accurate)'
    )
  if (wantsSegmentation)
    topArchitectures.push('DeepLabV3+', 'Segmenter / Mask R-CNN')
  if (wantsClassification)
    topArchitectures.push(
      'ResNet family',
      'EfficientNet / ConvNeXt',
      'Vision Transformers (ViT)'
    )
  if (topArchitectures.length === 0)
    topArchitectures.push(
      'ResNet / EfficientNet for classification',
      'U-Net / DeepLab for dense prediction',
      'YOLO or Detectron for detection'
    )

  const dataTypes = [
    'RGB images',
    'High-res images (if fine-grained)',
    'Video frames (for tracking)',
    'Multi-spectral or depth (if available)'
  ]
  const annotationTypes = [
    'Image-level labels',
    'Bounding boxes',
    'Segmentation masks',
    'Keypoints / landmarks',
    'Temporal tracks for video'
  ]
  const trainingRecommendations = [
    'Start with transfer learning from ImageNet-pretrained backbones',
    'Use multi-scale augmentation, color jitter, and MixUp/CutMix',
    'Progressively fine-tune: freeze backbone then unfreeze',
    'Use class-balanced sampling for long-tail datasets'
  ]
  const evaluationMetrics = [
    'mAP (COCO) for detection',
    'IoU / mIoU for segmentation',
    'Top-1/Top-5 accuracy for classification',
    'Precision/Recall and F1 for imbalanced tasks'
  ]
  const deploymentOptions = [
    'Edge: TensorRT or ONNX Runtime',
    'Cloud: GPU inference with Triton',
    'Serverless containers with batching',
    'Mobile: TFLite / CoreML'
  ]

  const concisePlan = `Recommend starting with ${topArchitectures[0]}. Collect ${dataTypes[0]} with ${annotationTypes[0]} + ${annotationTypes[1]} as needed. Train with transfer learning, strong augmentations, and validate with ${evaluationMetrics[0]}. Deploy using ${deploymentOptions[0]} or ${deploymentOptions[1]} depending on latency.`

  return {
    topArchitectures,
    dataTypes,
    annotationTypes,
    trainingRecommendations,
    evaluationMetrics,
    deploymentOptions,
    concisePlan
  }
}

export async function runCvAdvisor (
  query: string,
  settings: CvAdvisorSettings
): Promise<CvAdvice> {
  const variants = generateQueryVariants(query)
  const prompt = buildAdvicePrompt(query, variants)
  const providerText = await callProvider(settings, prompt)

  if (!providerText) {
    return buildFallbackAdvice(query)
  }

  return parseAdviceText(providerText, buildFallbackAdvice(query))
}

export async function* runCvAdvisorPipeline (
  query: string,
  settings: CvAdvisorSettings
): AsyncGenerator<CvAdvisorStreamEvent> {
  const trace: CvAdvisorTraceEntry[] = []

  const plannerStep = createTraceEntry({
    kind: 'plan',
    title: 'Plan the advisory pass',
    summary: `Using ${settings.provider} as the brain and preparing query reformulation, architecture selection, data guidance, and deployment advice.`,
    status: 'completed',
    details: [
      'Will try multiple query variants before answering.',
      'Will return a compact, structured recommendation.'
    ]
  })
  trace.push(plannerStep)
  yield { type: 'trace-step', trace: plannerStep }
  yield { type: 'status', stage: 'planner', message: plannerStep.summary }

  const variants = generateQueryVariants(query)
  const reformulationStep = createTraceEntry({
    kind: 'tool',
    toolName: 'cv_reformulation',
    title: 'Reformulate the task',
    summary: `Prepared ${variants.length} task variants to improve the answer quality.`,
    status: 'completed',
    details: variants.slice(0, 6)
  })
  trace.push(reformulationStep)
  yield { type: 'trace-step', trace: reformulationStep }
  yield {
    type: 'status',
    stage: 'reformulator',
    message: reformulationStep.summary
  }

  const advicePrompt = buildAdvicePrompt(query, variants)
  const providerText = await callProvider(settings, advicePrompt)
  const fallbackAdvice = buildFallbackAdvice(query)
  const advice = providerText
    ? parseAdviceText(providerText, fallbackAdvice)
    : fallbackAdvice

  const adviceStep = createTraceEntry({
    kind: 'tool',
    title: 'Generate CV advice',
    summary: providerText
      ? `Generated structured advice with ${settings.provider}.`
      : 'Used the built-in fallback CV heuristics.',
    status: 'completed',
    details: [
      `Architectures: ${advice.topArchitectures.join(', ') || 'none'}.`,
      `Data types: ${advice.dataTypes.join(', ') || 'none'}.`,
      `Deployment options: ${advice.deploymentOptions.join(', ') || 'none'}.`
    ]
  })
  trace.push(adviceStep)
  yield { type: 'trace-step', trace: adviceStep }
  yield { type: 'status', stage: 'adviser', message: adviceStep.summary }

  for (const chunk of splitIntoChunks(advice.concisePlan)) {
    yield { type: 'advice-delta', delta: `${chunk} ` }
  }

  const synthesisStep = createTraceEntry({
    kind: 'synthesis',
    title: 'Finalize CV recommendation',
    summary:
      'Packaged architectures, data, training, evaluation, and deployment into a compact recommendation.',
    status: 'completed',
    details: ['Advice is ready to display in the dashboard.']
  })
  trace.push(synthesisStep)
  yield { type: 'trace-step', trace: synthesisStep }
  yield { type: 'status', stage: 'synthesizer', message: synthesisStep.summary }

  yield {
    type: 'final',
    advice,
    trace,
    query,
    rewrittenQuery: variants[0] ?? query,
    provider: settings.provider
  }
}

export default runCvAdvisor
