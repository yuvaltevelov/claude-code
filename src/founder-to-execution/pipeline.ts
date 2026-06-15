import Anthropic from '@anthropic-ai/sdk'
import type { FounderInput, ExecutionPackage } from './types.js'
import { distillIdea } from './stages/distill.js'
import { strategize } from './stages/strategize.js'
import { architect } from './stages/architect.js'
import { plan } from './stages/plan.js'
import { formatArtifacts } from './stages/format.js'

export interface PipelineOptions {
  onStageStart?: (stage: string, description: string) => void
  onStageComplete?: (stage: string, durationMs: number) => void
  onError?: (stage: string, error: Error) => void
}

export async function runFounderToPipeline(
  input: FounderInput,
  options: PipelineOptions = {},
): Promise<ExecutionPackage> {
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

  const architecture = await runStage(
    'architect',
    'Designing technical architecture...',
    () => architect(client, distilled, strategy),
  )

  const executionPlan = await runStage(
    'plan',
    'Breaking into sprints and tasks...',
    () => plan(client, distilled, strategy, architecture),
  )

  const artifacts = formatArtifacts(distilled, strategy, architecture, executionPlan)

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
