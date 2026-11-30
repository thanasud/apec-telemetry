export type InlineBannerMode = 'phase' | 'every_step' | 'off';
export type QuotaDisplayMode = 'remaining' | 'used';
export type LanguageCode = 'th' | 'en';

export interface TelemetrySettings {
  inlineBannerMode: InlineBannerMode;
  compactWarnPct: number;
  compactDangerPct: number;
  autoFollowActive: boolean;
  quotaDisplayMode: QuotaDisplayMode;
  language: LanguageCode;
  checkForUpdates: boolean;
}

export type AlertLevel = 'ok' | 'warn' | 'danger';

export interface QuotaWindow {
  remainingFraction: number;
  remainingPct: number;
  usedPct: number;
  resetTime: string | null;
  resetInSec: number | null;
  state: AlertLevel;
  runOutInSec?: number | null;
}

export interface QuotaPool {
  poolKey: string;
  label: string;
  models: string[];
  fiveHour: QuotaWindow | null;
  weekly: QuotaWindow | null;
}

export interface OrchestratorPhase {
  id: string;
  phase: 'plan' | 'execute' | 'review' | 'direct';
  model: string;
  baseModel: string;
  effort: string;
  effortLabel: string;
  displayName: string;
  startStep: number;
  endStep: number;
  calls: number;
  inputTokens: number;
  cacheReadTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  responseTokens: number;
  totalTokens: number;
  costUsd: number | null;
  handoffNote: string;
  avgTokPerSec: number | null;
  avgTtftSec: number | null;
}

export interface ModelSplitItem {
  model: string;
  effort: string;
  effortLabel: string;
  displayName: string;
  roles: string[];
  calls: number;
  callSharePct: number;
  tokenSharePct: number;
  inputTokens: number;
  cacheReadTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  responseTokens: number;
  thinkingRatioPct: number;
  totalTokens: number;
  costUsd: number | null;
}

export interface ColdCacheEvent {
  stepIndex: number;
  fromModel: string;
  toModel: string;
  freshInputTokens: number;
  estimatedTaxUsd: number;
}

export interface SubagentSummary {
  conversationId: string | null;
  role: string;
  typeName: string;
  model: string;
  effort: string;
  task: string;
  status: string;
  lastActivityMs: number | null;
  state: 'running' | 'stalled' | 'done' | 'unknown';
  contextUsedPct: number;
  totalTokens: number;
  calls: number;
}

export interface DelegationEntry {
  kind: 'subagent' | 'swarm';
  action?: string;
  stepIndex: number;
  role: string;
  typeName: string;
  requestedModel: string;
  promptPreview: string;
  createdAtMs: number;
}

export type HandoffFrom =
  | { kind: 'model'; displayName: string; phase: 'plan' | 'execute' | 'review' | 'direct' }
  | { kind: 'user' }
  | { kind: 'parent'; title: string }
  | null;

export interface OrchestratorTelemetry {
  isOrchestrated: boolean;
  selectedLabel: string;
  executorConfigured: string | null;
  liveStatus: {
    isRunning: boolean;
    activeModel: string;
    activeEffort: string;
    activeDisplayName: string;
    activePhase: 'plan' | 'execute' | 'review' | 'direct';
    currentActivity: string;
    updatedAtMs: number;
    handoffFrom: HandoffFrom;
    task: string;
    callsInPhase: number;
  };
  metrics: {
    totalCalls: number;
    totalTokens: number;
    inputTokens: number;
    cacheReadTokens: number;
    outputTokens: number;
    thinkingTokens: number;
    responseTokens: number;
    thinkingRatioPct: number;
    sessionCacheHitPct: number;
    avgTokPerSec: number | null;
    avgTtftSec: number | null;
    totalCostUsd: number | null;
  };
  coldCacheTax: {
    handoffCount: number;
    coldCacheMissCount: number;
    coldCacheFreshTokens: number;
    estimatedTaxUsd: number;
    events: ColdCacheEvent[];
  };
  modelSplit: ModelSplitItem[];
  phases: OrchestratorPhase[];
  delegations: DelegationEntry[];
  subagents: SubagentSummary[];
}

export interface ContextCategory {
  key: string;
  label: string;
  tokens: number;
  pct: number;
  color: string;
  sub?: {
    userInput: number;
    assistant: number;
    toolResults: number;
    subagent: number;
    checkpoint: number;
  };
}

export interface ContextOffender {
  label: string;
  category: string;
  tokens: number;
}

export interface AccordionItem {
  name: string;
  tokens: number;
  server?: string;
  tool?: string;
  scope?: string;
}

export type ContextGroupKey =
  | 'messages'
  | 'skills'
  | 'systemTools'
  | 'systemPromptRules'
  | 'customAgents'
  | 'mcp';

export interface ContextGroup {
  key: ContextGroupKey;
  tokens: number;
}

export interface ContextTelemetry {
  usedTokens: number;
  limitTokens: number;
  effectiveLimitTokens: number;
  usedPct: number;
  autocompactBufferTokens: number;
  autocompactBufferPct: number;
  freeSpaceTokens: number;
  freeSpacePct: number;
  deferredMcpTokens: number;
  alertLevel: AlertLevel;
  forecastCalls: number | null;
  groups: ContextGroup[];
  categories: ContextCategory[];
  topOffenders: ContextOffender[];
  accordions: {
    mcpTools: { count: number; items: AccordionItem[] };
    memoryFiles: { count: number; items: AccordionItem[] };
    customAgents: { count: number; items: AccordionItem[] };
    skills: { count: number; items: AccordionItem[] };
  };
}

export interface ConversationSummary {
  conversationId: string;
  title: string;
  isRunning: boolean;
  updatedAtMs: number;
}

export interface SessionSummary {
  switches: number;
  rereadUsd: number;
  totalCostUsd: number | null;
  rereadState: 'ok' | 'warn';
}

export interface UpdateStatus {
  available: boolean;
  current: string;
  latest: string | null;
  url: string | null;
  checkedAt: number | null;
}

export interface TelemetrySnapshot {
  revision: number;
  timestamp: number;
  userEmail: string;
  lsConnected: boolean;
  activeConversation: {
    conversationId: string;
    title: string;
    isRunning: boolean;
    inspectedAgentId: string;
    stepCount: number;
  } | null;
  conversations: ConversationSummary[];
  quotas: QuotaPool[];
  session: SessionSummary;
  orchestrator: OrchestratorTelemetry;
  context: ContextTelemetry;
  settings: TelemetrySettings;
  update: UpdateStatus | null;
}
