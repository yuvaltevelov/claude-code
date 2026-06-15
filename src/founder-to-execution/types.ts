// Raw input from a founder — could be a voice transcript, email, Slack dump, notes
export interface FounderInput {
  rawIdea: string
  context?: {
    companyStage?: 'idea' | 'pre-seed' | 'seed' | 'series-a' | 'growth'
    teamSize?: number
    existingProduct?: string
    timeline?: string
    budget?: string
  }
}

// Stage 1 output: distilled signal from noisy founder input
export interface DistilledIdea {
  coreProposition: string         // one sentence: what + for whom
  problemStatement: string        // the pain being solved
  proposedSolution: string        // how it gets solved
  targetUser: string              // who benefits
  keyInsight: string              // the non-obvious insight the founder has
  assumptions: string[]           // things being assumed that need validation
  outOfScope: string[]            // what this is explicitly NOT
}

// Stage 2 output: product strategy framing
export interface ProductStrategy {
  productVision: string           // 1-sentence north star
  successMetrics: Metric[]        // how we know it worked
  userStories: UserStory[]        // top 5 user stories
  riskAssessment: Risk[]          // prioritized risks
  competitiveLandscape: string    // brief honest assessment
  mvpDefinition: string           // minimum to validate the core assumption
  phaseRoadmap: Phase[]           // high-level phases
}

export interface Metric {
  name: string
  target: string
  measurementMethod: string
  timeframe: string
}

export interface UserStory {
  id: string
  persona: string
  want: string
  soThat: string
  acceptanceCriteria: string[]
  priority: 'must-have' | 'should-have' | 'nice-to-have'
}

export interface Risk {
  title: string
  description: string
  severity: 'critical' | 'high' | 'medium' | 'low'
  mitigation: string
}

export interface Phase {
  name: string
  goal: string
  duration: string
  keyDeliverable: string
}

// Stage 3 output: technical architecture
export interface TechnicalArchitecture {
  systemOverview: string
  components: Component[]
  dataModel: DataEntity[]
  integrations: Integration[]
  techStack: TechChoice[]
  infrastructureNotes: string
  securityConsiderations: string[]
  scalabilityNotes: string
  architectureDiagram: string     // mermaid diagram
}

export interface Component {
  name: string
  responsibility: string
  technology: string
  interfaces: string[]
}

export interface DataEntity {
  name: string
  fields: string[]
  relationships: string[]
}

export interface Integration {
  service: string
  purpose: string
  complexity: 'low' | 'medium' | 'high'
  alternative?: string
}

export interface TechChoice {
  layer: string
  choice: string
  rationale: string
  alternatives: string[]
}

// Stage 4 output: execution plan
export interface ExecutionPlan {
  sprints: Sprint[]
  milestones: Milestone[]
  taskBreakdown: Epic[]
  teamRequirements: TeamRole[]
  criticalPath: string[]
  totalEstimate: string
}

export interface Sprint {
  number: number
  goal: string
  duration: string
  tasks: Task[]
  deliverable: string
}

export interface Milestone {
  name: string
  description: string
  targetDate: string
  successCriteria: string[]
  dependencies: string[]
}

export interface Epic {
  id: string
  title: string
  description: string
  owner: string
  stories: Story[]
  estimate: string
  priority: number
}

export interface Story {
  id: string
  title: string
  description: string
  tasks: Task[]
  estimate: string
  acceptanceCriteria: string[]
}

export interface Task {
  id: string
  title: string
  description: string
  owner: string
  estimate: string
  dependencies: string[]
  status: 'todo' | 'in-progress' | 'done'
}

export interface TeamRole {
  role: string
  responsibilities: string[]
  startSprint: number
  allocation: string
}

export interface Milestone {
  name: string
  description: string
  targetDate: string
  successCriteria: string[]
  dependencies: string[]
}

// Final structured output package
export interface ExecutionPackage {
  metadata: {
    generatedAt: string
    processingTimeMs: number
    inputWordCount: number
  }
  distilled: DistilledIdea
  strategy: ProductStrategy
  architecture: TechnicalArchitecture | null   // null on Free plan
  plan: ExecutionPlan | null                   // null on Free plan
  artifacts: {
    readmeSection: string                      // always produced (Free+)
    prd: string | null                         // Premium+
    sprintPlan: string | null                  // Premium+
    linearTickets: LinearTicket[] | null       // Pro only
    architectureMd: string | null              // Pro only
  }
}

export interface LinearTicket {
  type: 'Epic' | 'Story' | 'Task'
  title: string
  description: string
  priority: 1 | 2 | 3 | 4        // 1=urgent, 2=high, 3=medium, 4=low
  estimate?: number               // story points
  labels: string[]
  parentId?: string
}
