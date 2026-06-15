import Anthropic from '@anthropic-ai/sdk'
import type { DistilledIdea, ProductStrategy, TechnicalArchitecture, ExecutionPlan } from '../types.js'

const SYSTEM = `You are an Engineering Manager and Scrum Master at a fast-moving startup.
You break big ideas into 2-week sprints with specific, testable deliverables.
You assign work to the right roles. You identify the critical path — the sequence that
can't slip without delaying everything else. You estimate conservatively (x1.5 the gut feel).
Your tasks are atomic: one person, one day. You never create tasks like "Build the backend".
Each task has clear acceptance criteria and stated dependencies.`

const SCHEMA: Anthropic.Tool = {
  name: 'execution_plan',
  description: 'Create a detailed sprint-by-sprint execution plan',
  input_schema: {
    type: 'object' as const,
    properties: {
      sprints: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            number: { type: 'number' },
            goal: { type: 'string' },
            duration: { type: 'string' },
            deliverable: { type: 'string' },
            tasks: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  title: { type: 'string' },
                  description: { type: 'string' },
                  owner: { type: 'string' },
                  estimate: { type: 'string' },
                  dependencies: { type: 'array', items: { type: 'string' } },
                  status: { type: 'string', enum: ['todo', 'in-progress', 'done'] },
                },
                required: ['id', 'title', 'description', 'owner', 'estimate', 'dependencies', 'status'],
              },
            },
          },
          required: ['number', 'goal', 'duration', 'deliverable', 'tasks'],
        },
        description: '3-4 sprints for the MVP. Sprint 1 is always infra/foundation.',
      },
      milestones: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            description: { type: 'string' },
            targetDate: { type: 'string' },
            successCriteria: { type: 'array', items: { type: 'string' } },
            dependencies: { type: 'array', items: { type: 'string' } },
          },
          required: ['name', 'description', 'targetDate', 'successCriteria', 'dependencies'],
        },
      },
      taskBreakdown: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            title: { type: 'string' },
            description: { type: 'string' },
            owner: { type: 'string' },
            estimate: { type: 'string' },
            priority: { type: 'number' },
            stories: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  title: { type: 'string' },
                  description: { type: 'string' },
                  estimate: { type: 'string' },
                  acceptanceCriteria: { type: 'array', items: { type: 'string' } },
                  tasks: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        id: { type: 'string' },
                        title: { type: 'string' },
                        description: { type: 'string' },
                        owner: { type: 'string' },
                        estimate: { type: 'string' },
                        dependencies: { type: 'array', items: { type: 'string' } },
                        status: { type: 'string', enum: ['todo', 'in-progress', 'done'] },
                      },
                      required: ['id', 'title', 'description', 'owner', 'estimate', 'dependencies', 'status'],
                    },
                  },
                },
                required: ['id', 'title', 'description', 'estimate', 'acceptanceCriteria', 'tasks'],
              },
            },
          },
          required: ['id', 'title', 'description', 'owner', 'estimate', 'priority', 'stories'],
        },
      },
      teamRequirements: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            role: { type: 'string' },
            responsibilities: { type: 'array', items: { type: 'string' } },
            startSprint: { type: 'number' },
            allocation: { type: 'string' },
          },
          required: ['role', 'responsibilities', 'startSprint', 'allocation'],
        },
      },
      criticalPath: {
        type: 'array',
        items: { type: 'string' },
        description: 'Ordered list of task IDs that form the critical path to MVP launch.',
      },
      totalEstimate: {
        type: 'string',
        description: 'Total calendar time to MVP launch with team size assumption.',
      },
    },
    required: ['sprints', 'milestones', 'taskBreakdown', 'teamRequirements', 'criticalPath', 'totalEstimate'],
  },
}

export async function plan(
  client: Anthropic,
  distilled: DistilledIdea,
  strategy: ProductStrategy,
  architecture: TechnicalArchitecture,
): Promise<ExecutionPlan> {
  const mustHaveStories = strategy.userStories.filter(s => s.priority === 'must-have')

  const response = await client.messages.create({
    model: 'claude-opus-4-8',
    max_tokens: 10000,
    thinking: { type: 'adaptive' },
    tools: [SCHEMA],
    tool_choice: { type: 'any' },
    system: SYSTEM,
    messages: [
      {
        role: 'user',
        content: `Create a detailed execution plan for building this product.

## What We're Building
${distilled.coreProposition}
Target user: ${distilled.targetUser}

## MVP Definition
${strategy.mvpDefinition}

## Must-Have User Stories
${mustHaveStories.map(s => `
[${s.id}] As ${s.persona}, I want to ${s.want} so that ${s.soThat}
  Acceptance Criteria:
  ${s.acceptanceCriteria.map(c => `- ${c}`).join('\n  ')}`).join('\n')}

## Technical Components to Build
${architecture.components.map(c => `- ${c.name}: ${c.responsibility} (${c.technology})`).join('\n')}

## Tech Stack
${architecture.techStack.map(t => `- ${t.layer}: ${t.choice}`).join('\n')}

## Key Integrations
${architecture.integrations.map(i => `- ${i.service}: ${i.purpose} (complexity: ${i.complexity})`).join('\n')}

Generate 3-4 sprints of 2 weeks each. Break every story into 1-day atomic tasks.
Assign tasks to: frontend-eng, backend-eng, fullstack-eng, designer, devops, or pm.`,
      },
    ],
  })

  const toolUse = response.content.find(b => b.type === 'tool_use')
  if (!toolUse || toolUse.type !== 'tool_use') {
    throw new Error('plan stage: no tool_use block in response')
  }

  return toolUse.input as ExecutionPlan
}
