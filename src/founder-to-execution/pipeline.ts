import Anthropic from '@anthropic-ai/sdk'
import type { FounderInput, ExecutionPackage } from './types.js'
import { distillIdea } from './stages/distill.js'
import { strategize } from './stages/strategize.js'
import { architect } from './stages/architect.js'
import { plan } from './stages/plan.js'
import { formatArtifacts } from './stages/format.js'
import { checkGate, GateError } from '../subscription/gate.js'
import { incrementUsage } from '../subscription/db/client.js'
import type { PlanLimits } from '../subscription/plans.js'

export interface PipelineOptions {
  userId?: string                 // if provided, gate checks and usage tracking are active
  onStageStart?: (stage: string, description: string) => void
  onStageComplete?: (stage: string, durationMs: number) => void
  onError?: (stage: string, error: Error) => void
}

export async function runFounderToPipeline(
  input: FounderInput,
  options: PipelineOptions = {},
): Promise<ExecutionPackage> {
  const { userId } = options

  // ── Gate checks (skip for anonymous/CLI usage without userId) ─────
  if (userId) {
    const transformGate = await checkGate(userId, { type: 'transform' })
    if (!transformGate.allowed) throw new GateError(transformGate.reason!, transformGate.upgradeRequired)
  }

  const client = new Anthropic({
    apiKey: process.env.ANTHROPIC_API_KEY,
  })

  const pipelineStart = Date.now()
  const { onStageStart, onStageComplete, onError } = options

  async function runStage<T>(
    name: string,
    description: string,
    fn: () => Promise<T>,
  ): Promise<T> {
    onStageStart?.(name, description)
    const start = Date.now()
    try {
      const result = await fn()
      onStageComplete?.(name, Date.now() - start)
      return result
    } catch (e) {
      const err = e instanceof Error ? e : new Error(String(e))
      onError?.(name, err)
      throw err
    }
  }

  const distilled = await runStage(
    'distill',
    'Extracting signal from founder input...',
    () => distillIdea(client, input),
  )

  const strategy = await runStage(
    'strategize',
    'Forming product strategy and user stories...',
    () => strategize(client, distilled),
  )

  // ── Premium-gated stages ──────────────────────────────────────
  const canArchitect = !userId || (await checkGate(userId, { type: 'stage', stage: 'architect' })).allowed
  const canPlan = !userId || (await checkGate(userId, { type: 'stage', stage: 'plan' })).allowed

  const architecture = canArchitect
    ? await runStage(
        'architect',
        'Designing technical architecture...',
        () => architect(client, distilled, strategy),
      )
    : null

  const executionPlan = canPlan && architecture
    ? await runStage(
        'plan',
        'Breaking into sprints and tasks...',
        () => plan(client, distilled, strategy, architecture),
      )
    : null

  // Track usage after successful run
  if (userId) {
    await incrementUsage(userId, 'transform')
  }

  const artifacts = formatArtifacts(
    distilled,
    strategy,
    architecture ?? undefined,
    executionPlan ?? undefined,
  )

  return {
    metadata: {
      generatedAt: new Date().toISOString(),
      processingTimeMs: Date.now() - pipelineStart,
      inputWordCount: input.rawIdea.split(/\s+/).length,
    },
    distilled,
    strategy,
    architecture,
    plan: executionPlan,
    artifacts,
  }
}
