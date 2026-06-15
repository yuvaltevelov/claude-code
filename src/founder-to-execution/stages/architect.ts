import Anthropic from '@anthropic-ai/sdk'
import type { DistilledIdea, ProductStrategy, TechnicalArchitecture } from '../types.js'

const SYSTEM = `You are a Principal Engineer and Solutions Architect with deep experience
at scaling startups. You choose boring, proven technology for MVPs. You avoid over-engineering.
You think in systems: data flows, integration points, failure modes, and scaling bottlenecks.
You produce architecture that a small team can actually build and maintain.
Your mermaid diagrams are clean, readable, and accurate. You name components specifically.`

const SCHEMA: Anthropic.Tool = {
  name: 'technical_architecture',
  description: 'Design the technical architecture for a product',
  input_schema: {
    type: 'object' as const,
    properties: {
      systemOverview: {
        type: 'string',
        description: 'A paragraph describing how the system works end-to-end.',
      },
      components: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            responsibility: { type: 'string' },
            technology: { type: 'string' },
            interfaces: { type: 'array', items: { type: 'string' } },
          },
          required: ['name', 'responsibility', 'technology', 'interfaces'],
        },
      },
      dataModel: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            fields: { type: 'array', items: { type: 'string' } },
            relationships: { type: 'array', items: { type: 'string' } },
          },
          required: ['name', 'fields', 'relationships'],
        },
        description: 'Core entities only. No premature normalization.',
      },
      integrations: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            service: { type: 'string' },
            purpose: { type: 'string' },
            complexity: { type: 'string', enum: ['low', 'medium', 'high'] },
            alternative: { type: 'string' },
          },
          required: ['service', 'purpose', 'complexity'],
        },
      },
      techStack: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            layer: { type: 'string' },
            choice: { type: 'string' },
            rationale: { type: 'string' },
            alternatives: { type: 'array', items: { type: 'string' } },
          },
          required: ['layer', 'choice', 'rationale', 'alternatives'],
        },
      },
      infrastructureNotes: {
        type: 'string',
        description: 'Deployment approach, hosting, CI/CD. Keep it simple for MVP.',
      },
      securityConsiderations: {
        type: 'array',
        items: { type: 'string' },
        description: 'Security requirements specific to this product. Not generic advice.',
      },
      scalabilityNotes: {
        type: 'string',
        description: 'Where the system will break under load and how to address it later.',
      },
      architectureDiagram: {
        type: 'string',
        description: 'A valid Mermaid diagram (graph TD or C4Context style) showing component relationships.',
      },
    },
    required: [
      'systemOverview', 'components', 'dataModel', 'integrations',
      'techStack', 'infrastructureNotes', 'securityConsiderations',
      'scalabilityNotes', 'architectureDiagram',
    ],
  },
}

export async function architect(
  client: Anthropic,
  distilled: DistilledIdea,
  strategy: ProductStrategy,
): Promise<TechnicalArchitecture> {
  const response = await client.messages.create({
    model: 'claude-opus-4-8',
    max_tokens: 8000,
    thinking: { type: 'adaptive' },
    tools: [SCHEMA],
    tool_choice: { type: 'any' },
    system: SYSTEM,
    messages: [
      {
        role: 'user',
        content: `Design the technical architecture for this product.

## Distilled Idea
${JSON.stringify(distilled, null, 2)}

## Product Strategy
MVP Definition: ${strategy.mvpDefinition}

User Stories (must-haves):
${strategy.userStories
  .filter(s => s.priority === 'must-have')
  .map(s => `- As ${s.persona}, I want to ${s.want} so that ${s.soThat}`)
  .join('\n')}

Phase 1 Goal: ${strategy.phaseRoadmap[0]?.goal ?? 'See phaseRoadmap'}`,
      },
    ],
  })

  const toolUse = response.content.find(b => b.type === 'tool_use')
  if (!toolUse || toolUse.type !== 'tool_use') {
    throw new Error('architect stage: no tool_use block in response')
  }

  return toolUse.input as TechnicalArchitecture
}
