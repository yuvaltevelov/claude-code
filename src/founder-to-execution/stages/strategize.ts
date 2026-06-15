import Anthropic from '@anthropic-ai/sdk'
import type { DistilledIdea, ProductStrategy } from '../types.js'

const SYSTEM = `You are a Head of Product with 15 years of experience at growth startups.
You turn distilled ideas into product strategies grounded in user psychology and business reality.
You define what success looks like before anyone writes code. You identify the riskiest assumptions.
You scope MVPs ruthlessly — the goal is to validate the core hypothesis with minimal build.
You write user stories from real user behavior, not from feature lists.`

const SCHEMA: Anthropic.Tool = {
  name: 'product_strategy',
  description: 'Create a product strategy from a distilled idea',
  input_schema: {
    type: 'object' as const,
    properties: {
      productVision: {
        type: 'string',
        description: 'One sentence north star. Inspirational but grounded.',
      },
      successMetrics: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            target: { type: 'string' },
            measurementMethod: { type: 'string' },
            timeframe: { type: 'string' },
          },
          required: ['name', 'target', 'measurementMethod', 'timeframe'],
        },
        description: '3-5 concrete metrics. Mix leading and lagging indicators.',
      },
      userStories: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            persona: { type: 'string' },
            want: { type: 'string' },
            soThat: { type: 'string' },
            acceptanceCriteria: { type: 'array', items: { type: 'string' } },
            priority: { type: 'string', enum: ['must-have', 'should-have', 'nice-to-have'] },
          },
          required: ['id', 'persona', 'want', 'soThat', 'acceptanceCriteria', 'priority'],
        },
        description: '5-8 user stories covering the core flow. Must-haves define the MVP.',
      },
      riskAssessment: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            description: { type: 'string' },
            severity: { type: 'string', enum: ['critical', 'high', 'medium', 'low'] },
            mitigation: { type: 'string' },
          },
          required: ['title', 'description', 'severity', 'mitigation'],
        },
        description: 'Top risks ordered by severity. Be honest about what could kill this.',
      },
      competitiveLandscape: {
        type: 'string',
        description: 'Brief honest assessment of alternatives and why this is differentiated.',
      },
      mvpDefinition: {
        type: 'string',
        description: 'Precise definition of the MVP. What must be true to ship and learn?',
      },
      phaseRoadmap: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            goal: { type: 'string' },
            duration: { type: 'string' },
            keyDeliverable: { type: 'string' },
          },
          required: ['name', 'goal', 'duration', 'keyDeliverable'],
        },
        description: '3-4 phases from MVP to scale. Each phase has a single goal.',
      },
    },
    required: [
      'productVision', 'successMetrics', 'userStories', 'riskAssessment',
      'competitiveLandscape', 'mvpDefinition', 'phaseRoadmap',
    ],
  },
}

export async function strategize(
  client: Anthropic,
  distilled: DistilledIdea,
): Promise<ProductStrategy> {
  const response = await client.messages.create({
    model: 'claude-opus-4-8',
    max_tokens: 6000,
    thinking: { type: 'adaptive' },
    tools: [SCHEMA],
    tool_choice: { type: 'any' },
    system: SYSTEM,
    messages: [
      {
        role: 'user',
        content: `Create a product strategy for this idea:\n\n${JSON.stringify(distilled, null, 2)}`,
      },
    ],
  })

  const toolUse = response.content.find(b => b.type === 'tool_use')
  if (!toolUse || toolUse.type !== 'tool_use') {
    throw new Error('strategize stage: no tool_use block in response')
  }

  return toolUse.input as ProductStrategy
}
