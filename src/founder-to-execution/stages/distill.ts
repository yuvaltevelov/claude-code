import Anthropic from '@anthropic-ai/sdk'
import type { FounderInput, DistilledIdea } from '../types.js'

const SYSTEM = `You are a seasoned startup advisor and product strategist.
Your job is to listen to raw, unpolished founder thinking and extract the true signal.
Founders speak in circles, mix problems with solutions, conflate features with outcomes.
Your role: cut through the noise, find the core insight, and restate it with clarity.
Be honest about assumptions. Be specific about who the user is. Be concise.`

const SCHEMA: Anthropic.Tool = {
  name: 'distill_idea',
  description: 'Extract structured signal from raw founder input',
  input_schema: {
    type: 'object' as const,
    properties: {
      coreProposition: {
        type: 'string',
        description: 'One sentence: [product] helps [user] do [outcome]. No buzzwords.',
      },
      problemStatement: {
        type: 'string',
        description: 'The real pain being solved. Specific, not generic.',
      },
      proposedSolution: {
        type: 'string',
        description: 'How the product solves it. Mechanism, not features.',
      },
      targetUser: {
        type: 'string',
        description: 'Specific person, not "everyone". Role, company type, behavior.',
      },
      keyInsight: {
        type: 'string',
        description: 'The non-obvious insight that makes this worth building now.',
      },
      assumptions: {
        type: 'array',
        items: { type: 'string' },
        description: 'Things being assumed that could be wrong and need validation.',
      },
      outOfScope: {
        type: 'array',
        items: { type: 'string' },
        description: 'What this explicitly is NOT, to prevent scope creep.',
      },
    },
    required: [
      'coreProposition', 'problemStatement', 'proposedSolution',
      'targetUser', 'keyInsight', 'assumptions', 'outOfScope',
    ],
  },
}

export async function distillIdea(
  client: Anthropic,
  input: FounderInput,
): Promise<DistilledIdea> {
  const contextBlock = input.context
    ? `\n\nContext: ${JSON.stringify(input.context, null, 2)}`
    : ''

  const response = await client.messages.create({
    model: 'claude-opus-4-8',
    max_tokens: 4000,
    thinking: { type: 'adaptive' },
    tools: [SCHEMA],
    tool_choice: { type: 'any' },
    system: SYSTEM,
    messages: [
      {
        role: 'user',
        content: `Here is the raw founder input. Extract the core idea with clarity.\n\n---\n${input.rawIdea}${contextBlock}\n---`,
      },
    ],
  })

  const toolUse = response.content.find(b => b.type === 'tool_use')
  if (!toolUse || toolUse.type !== 'tool_use') {
    throw new Error('distill stage: no tool_use block in response')
  }

  return toolUse.input as DistilledIdea
}
