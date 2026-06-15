#!/usr/bin/env node
/**
 * Founder-to-Execution Pipeline
 *
 * Transforms a raw, messy founder idea into a structured execution package:
 * - Distilled core proposition
 * - Product strategy with user stories and metrics
 * - Technical architecture with Mermaid diagram
 * - Sprint-by-sprint execution plan
 * - Ready-to-import Linear/Jira tickets
 * - Full PRD markdown
 *
 * Usage:
 *   ANTHROPIC_API_KEY=... npx tsx src/founder-to-execution/index.ts [--input idea.txt] [--out ./output]
 *   cat idea.txt | ANTHROPIC_API_KEY=... npx tsx src/founder-to-execution/index.ts
 */

import { readFileSync, mkdirSync, writeFileSync } from 'fs'
import { join } from 'path'
import { runFounderToPipeline } from './pipeline.js'
import type { FounderInput } from './types.js'

const DEMO_IDEA = `
okay so like, i've been thinking about this for a while. you know how when you're a founder
and you have all these ideas in your head and you talk to your team and things just kind of
get lost? like someone says "oh yeah we should do X" and then two weeks later nothing happened
and nobody remembers why?

i want to build something that captures the "why" behind decisions. not a task manager,
god knows we have enough of those. more like... institutional memory? like when a new person
joins the team and they're like "why do we do it this way" and there's no answer except
"uhh someone decided that like 6 months ago".

i'm thinking it's slack-first. you just talk to it like you talk to your team. you say
"hey we decided to use postgres over mongo because our data is relational" and it just
remembers that. and later when someone asks "why postgres?" it surfaces the context.

could also work for product decisions. like "we're not building X feature because our users
are enterprise and they don't want it" - that should be preserved.

oh and it should work with notion and linear too because that's what startups use.

my target is like, 10-50 person startups. they're big enough that institutional knowledge
starts getting lost but small enough that they can't afford a full wiki strategy.

i talked to like 8 founders and 6 of them said this was a real problem. one of them
said they'd pay $500/month for this easily.

i dunno, maybe it's too simple. or maybe nobody will use it. but i think there's something here.
`

async function main() {
  const args = process.argv.slice(2)
  const inputFlag = args.indexOf('--input')
  const outFlag = args.indexOf('--out')
  const jsonFlag = args.includes('--json')

  let rawIdea: string

  if (inputFlag !== -1 && args[inputFlag + 1]) {
    rawIdea = readFileSync(args[inputFlag + 1], 'utf-8')
  } else if (!process.stdin.isTTY) {
    // Read from stdin pipe
    rawIdea = readFileSync('/dev/stdin', 'utf-8')
  } else {
    rawIdea = DEMO_IDEA
    log('No input provided — running with built-in demo idea.\n')
  }

  const outputDir = outFlag !== -1 && args[outFlag + 1] ? args[outFlag + 1] : './founder-output'

  if (!process.env.ANTHROPIC_API_KEY) {
    console.error('Error: ANTHROPIC_API_KEY environment variable is required')
    process.exit(1)
  }

  const input: FounderInput = {
    rawIdea,
    context: {
      companyStage: 'seed',
    },
  }

  log('╔═══════════════════════════════════════╗')
  log('║   Founder → Execution Pipeline        ║')
  log('╚═══════════════════════════════════════╝\n')
  log(`Input: ${input.rawIdea.split(/\s+/).length} words`)
  log(`Output: ${outputDir}\n`)

  const result = await runFounderToPipeline(input, {
    onStageStart: (stage, description) => {
      process.stdout.write(`  [${stage.padEnd(11)}] ${description}`)
    },
    onStageComplete: (stage, ms) => {
      process.stdout.write(` ✓ (${(ms / 1000).toFixed(1)}s)\n`)
    },
    onError: (stage, error) => {
      process.stdout.write(` ✗\n`)
      console.error(`\nError in stage '${stage}':`, error.message)
    },
  })

  log('\n══ Results ══════════════════════════════════════════\n')
  log(`Core Proposition:`)
  log(`  "${result.distilled.coreProposition}"\n`)
  log(`Target User: ${result.distilled.targetUser}`)
  log(`Key Insight: ${result.distilled.keyInsight}`)
  log(`MVP: ${result.strategy.mvpDefinition}`)
  if (result.plan) {
    log(`Estimate: ${result.plan.totalEstimate}`)
    log(`Sprints: ${result.plan.sprints.length}`)
    log(`Total Tasks: ${result.plan.sprints.reduce((n, s) => n + s.tasks.length, 0)}`)
  }
  if (result.artifacts.linearTickets) {
    log(`Linear Tickets: ${result.artifacts.linearTickets.length}`)
  }
  log(`Processing Time: ${(result.metadata.processingTimeMs / 1000).toFixed(1)}s`)

  // Write output files
  mkdirSync(outputDir, { recursive: true })

  if (jsonFlag) {
    writeFileSync(join(outputDir, 'execution-package.json'), JSON.stringify(result, null, 2))
    log(`\n✓ Full JSON → ${outputDir}/execution-package.json`)
  }

  writeFileSync(join(outputDir, 'README-section.md'), result.artifacts.readmeSection)

  if (result.artifacts.prd) writeFileSync(join(outputDir, 'PRD.md'), result.artifacts.prd)
  if (result.artifacts.sprintPlan) writeFileSync(join(outputDir, 'SPRINT-PLAN.md'), result.artifacts.sprintPlan)
  if (result.artifacts.linearTickets) {
    writeFileSync(
      join(outputDir, 'linear-tickets.json'),
      JSON.stringify(result.artifacts.linearTickets, null, 2),
    )
  }
  if (result.artifacts.architectureMd) {
    writeFileSync(join(outputDir, 'architecture.md'), result.artifacts.architectureMd)
    log(`  architecture.md`)
  }
  log(`\n✓ Output files written to: ${outputDir}/`)
  log(`  README-section.md`)
  if (result.artifacts.prd) log(`  PRD.md`)
  if (result.artifacts.sprintPlan) log(`  SPRINT-PLAN.md`)
  if (result.artifacts.linearTickets) log(`  linear-tickets.json  (${result.artifacts.linearTickets.length} tickets)`)
  if (result.artifacts.architectureMd) log(`  architecture.md`)
}

function log(msg: string) {
  console.log(msg)
}

main().catch(e => {
  console.error('Fatal:', e)
  process.exit(1)
})

export { runFounderToPipeline } from './pipeline.js'
export type { FounderInput, ExecutionPackage } from './types.js'
