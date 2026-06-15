import type {
  DistilledIdea,
  ProductStrategy,
  TechnicalArchitecture,
  ExecutionPlan,
  LinearTicket,
} from '../types.js'

export interface FormattedArtifacts {
  // Always produced (Free plan and up)
  readmeSection: string
  // Premium plan and up (requires architect + plan stages)
  prd: string | null
  sprintPlan: string | null
  // Pro plan only
  linearTickets: LinearTicket[] | null
  architectureMd: string | null
}

export function formatArtifacts(
  distilled: DistilledIdea,
  strategy: ProductStrategy,
  architecture?: TechnicalArchitecture,
  plan?: ExecutionPlan,
): FormattedArtifacts {
  return {
    readmeSection: buildReadmeSection(distilled, strategy),
    prd: architecture ? buildPRD(distilled, strategy, architecture) : null,
    sprintPlan: plan ? buildSprintPlan(plan) : null,
    linearTickets: plan ? buildLinearTickets(plan) : null,
    architectureMd: architecture ? buildArchitectureMd(architecture) : null,
  }
}

function buildPRD(
  distilled: DistilledIdea,
  strategy: ProductStrategy,
  architecture: TechnicalArchitecture,
): string {
  const mustHaves = strategy.userStories.filter(s => s.priority === 'must-have')
  const shouldHaves = strategy.userStories.filter(s => s.priority === 'should-have')
  const niceToHaves = strategy.userStories.filter(s => s.priority === 'nice-to-have')

  return `# Product Requirements Document

**Generated**: ${new Date().toISOString().split('T')[0]}

---

## Vision

${strategy.productVision}

## Problem Statement

${distilled.problemStatement}

## Proposed Solution

${distilled.proposedSolution}

## Target User

${distilled.targetUser}

## Key Insight

${distilled.keyInsight}

---

## Success Metrics

| Metric | Target | How to Measure | Timeframe |
|--------|--------|----------------|-----------|
${strategy.successMetrics.map(m => `| ${m.name} | ${m.target} | ${m.measurementMethod} | ${m.timeframe} |`).join('\n')}

---

## MVP Definition

${strategy.mvpDefinition}

---

## User Stories

### Must Have (MVP)

${mustHaves.map(s => `
#### [${s.id}] ${s.persona} — ${s.want}

**As** ${s.persona}
**I want to** ${s.want}
**So that** ${s.soThat}

**Acceptance Criteria:**
${s.acceptanceCriteria.map(c => `- [ ] ${c}`).join('\n')}
`).join('\n')}

### Should Have (Post-MVP)

${shouldHaves.map(s => `- [${s.id}] As ${s.persona}, I want to ${s.want}`).join('\n')}

### Nice to Have

${niceToHaves.map(s => `- [${s.id}] As ${s.persona}, I want to ${s.want}`).join('\n')}

---

## Technical Architecture

${architecture.systemOverview}

### Tech Stack

| Layer | Choice | Rationale |
|-------|--------|-----------|
${architecture.techStack.map(t => `| ${t.layer} | ${t.choice} | ${t.rationale} |`).join('\n')}

### Architecture Diagram

\`\`\`mermaid
${architecture.architectureDiagram}
\`\`\`

---

## Risk Assessment

${strategy.riskAssessment.map(r => `
### ${r.severity.toUpperCase()}: ${r.title}

${r.description}

**Mitigation:** ${r.mitigation}
`).join('\n')}

---

## Roadmap

${strategy.phaseRoadmap.map((p, i) => `### Phase ${i + 1}: ${p.name} (${p.duration})

**Goal:** ${p.goal}
**Deliverable:** ${p.keyDeliverable}
`).join('\n')}

---

## Assumptions & Out of Scope

**Assumptions:**
${distilled.assumptions.map(a => `- ${a}`).join('\n')}

**Out of Scope:**
${distilled.outOfScope.map(o => `- ${o}`).join('\n')}

---

## Competitive Landscape

${strategy.competitiveLandscape}
`
}

function buildSprintPlan(plan: ExecutionPlan): string {
  const sections = [
    `# Sprint Plan`,
    ``,
    `**Total Estimate:** ${plan.totalEstimate}`,
    ``,
    `## Team`,
    ``,
    `| Role | Responsibilities | Starts Sprint | Allocation |`,
    `|------|-----------------|---------------|------------|`,
    ...plan.teamRequirements.map(
      r => `| ${r.role} | ${r.responsibilities.slice(0, 2).join(', ')} | Sprint ${r.startSprint} | ${r.allocation} |`,
    ),
    ``,
    `## Critical Path`,
    ``,
    plan.criticalPath.map((id, i) => `${i + 1}. \`${id}\``).join('\n'),
    ``,
  ]

  for (const sprint of plan.sprints) {
    sections.push(`## Sprint ${sprint.number}: ${sprint.goal}`)
    sections.push(``)
    sections.push(`**Duration:** ${sprint.duration}`)
    sections.push(`**Deliverable:** ${sprint.deliverable}`)
    sections.push(``)
    sections.push(`| Task | Owner | Estimate | Depends On |`)
    sections.push(`|------|-------|----------|------------|`)

    for (const task of sprint.tasks) {
      const deps = task.dependencies.length > 0 ? task.dependencies.join(', ') : '—'
      sections.push(`| ${task.title} | ${task.owner} | ${task.estimate} | ${deps} |`)
    }

    sections.push(``)
  }

  sections.push(`## Milestones`)
  sections.push(``)
  for (const ms of plan.milestones) {
    sections.push(`### ${ms.name} — ${ms.targetDate}`)
    sections.push(ms.description)
    sections.push(``)
    sections.push(`**Success Criteria:**`)
    ms.successCriteria.forEach(c => sections.push(`- [ ] ${c}`))
    sections.push(``)
  }

  return sections.join('\n')
}

function buildLinearTickets(plan: ExecutionPlan): LinearTicket[] {
  const tickets: LinearTicket[] = []

  for (const epic of plan.taskBreakdown) {
    const epicTicket: LinearTicket = {
      type: 'Epic',
      title: epic.title,
      description: epic.description,
      priority: epic.priority <= 1 ? 1 : epic.priority <= 2 ? 2 : 3,
      labels: ['epic'],
    }
    tickets.push(epicTicket)

    for (const story of epic.stories) {
      const storyTicket: LinearTicket = {
        type: 'Story',
        title: story.title,
        description: [
          story.description,
          '',
          '**Acceptance Criteria:**',
          ...story.acceptanceCriteria.map(c => `- ${c}`),
        ].join('\n'),
        priority: epic.priority <= 1 ? 2 : 3,
        estimate: estimateToPoints(story.estimate),
        labels: ['story'],
        parentId: epic.id,
      }
      tickets.push(storyTicket)

      for (const task of story.tasks) {
        tickets.push({
          type: 'Task',
          title: task.title,
          description: task.description,
          priority: 3,
          estimate: estimateToPoints(task.estimate),
          labels: [task.owner, 'task'],
          parentId: story.id,
        })
      }
    }
  }

  return tickets
}

function estimateToPoints(estimate: string): number {
  const lower = estimate.toLowerCase()
  if (lower.includes('hour') || lower.includes('0.5')) return 1
  if (lower.includes('1 day') || lower.includes('1d')) return 2
  if (lower.includes('2 day') || lower.includes('2d')) return 3
  if (lower.includes('3 day') || lower.includes('3d')) return 5
  if (lower.includes('week') || lower.includes('5 day')) return 8
  return 3
}

function buildReadmeSection(distilled: DistilledIdea, strategy: ProductStrategy): string {
  return `## What We're Building

${distilled.coreProposition}

${distilled.problemStatement} ${distilled.proposedSolution}

**Success looks like:** ${strategy.successMetrics[0]?.target ?? 'see PRD'} within ${strategy.successMetrics[0]?.timeframe ?? 'launch window'}.`
}

function buildArchitectureMd(architecture: TechnicalArchitecture): string {
  return [
    '# Architecture',
    '',
    architecture.systemOverview,
    '',
    '## Component Diagram',
    '',
    '```mermaid',
    architecture.architectureDiagram,
    '```',
    '',
    '## Tech Stack',
    '',
    '| Layer | Choice | Rationale |',
    '|-------|--------|-----------|',
    ...architecture.techStack.map(t => `| ${t.layer} | ${t.choice} | ${t.rationale} |`),
    '',
    '## Security',
    '',
    ...architecture.securityConsiderations.map(c => `- ${c}`),
    '',
    '## Scalability',
    '',
    architecture.scalabilityNotes,
  ].join('\n')
}
