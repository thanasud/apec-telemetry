import { computeCostUsd, parseModelIdentity } from './model-parser.mjs';
import { agentState, isLiveFresh } from './alerts.mjs';

// Plan text arrives JSON-escaped and in markdown; reduce it to plain readable words.
function cleanNoteText(raw) {
  let text = String(raw || '')
    .replace(/\\"/g, '"')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .trim();
  for (let i = 0; i < 2; i++) {
    text = text.replace(/^["'“”‘’`]+|["'“”‘’`]+$/g, '').trim();
    text = text.replace(/^#+\s*/, '').trim();
  }
  return text;
}

function cleanTaskText(raw) {
  let text = String(raw || '').trim();
  text = text.replace(/^New user turn returned to Planner\s*/i, '');
  // User turns arrive wrapped in host tags; keep only the request text.
  text = text
    .replace(/<(ADDITIONAL_METADATA|SYSTEM_MESSAGE|CONTEXT_SUMMARY)>[\s\S]*$/i, '')
    .replace(/<\/?USER_REQUEST>/gi, '')
    .trim();
  text = cleanNoteText(text);
  if (text.length > 160) {
    return `${text.slice(0, 159)}…`;
  }
  return text;
}

function inferThinkingTokensFromStep(step) {
  if (step.thinkingTokens > 0 || step.responseTokens > 0) {
    return {
      thinkingTokens: step.thinkingTokens,
      responseTokens: step.responseTokens,
    };
  }
  const totalOut = Math.max(0, Number(step.outputTokens || 0));
  if (totalOut === 0) return { thinkingTokens: 0, responseTokens: 0 };
  const tLen = Number(step.thinkingTextLen || 0);
  const cLen = Number(step.contentLen || 0);
  if (tLen + cLen === 0) {
    return { thinkingTokens: 0, responseTokens: totalOut };
  }
  const thinkingTokens = Math.round((tLen / (tLen + cLen)) * totalOut);
  return {
    thinkingTokens,
    responseTokens: Math.max(0, totalOut - thinkingTokens),
  };
}

function summarizePlanPreview(toolCalls = []) {
  const exitCall = toolCalls.find((t) => t.name === 'exit_plan_mode');
  if (!exitCall) return '';
  const planText = String(exitCall.args?.plan || '').trim();
  if (!planText) return 'Plan submitted to executor';
  const firstLine = planText
    .split(/\r?\n|\\n/) // plan args sometimes arrive with escaped "\n"
    .map((l) => cleanNoteText(l.replace(/^[#*\-\s]+/, '')))
    .find(Boolean);
  return firstLine ? (firstLine.length > 160 ? `${firstLine.slice(0, 159)}…` : firstLine) : 'Plan submitted';
}

export function analyzeOrchestrator(steps = [], options = {}) {
  const {
    plannerConfig = null,
    liveState = null,
    subagentSnapshots = [],
    dynamicModels = null,
    summaryModelLabel = '',
    nowMs = Date.now(),
    parentTitle = '',
  } = options;

  const modelSteps = [];
  let hasExitPlanMode = false;
  let hasPlanReview = false;
  const distinctModelKeys = new Set();

  for (const s of steps) {
    if (s.isPlanReview) hasPlanReview = true;
    if (s.toolCalls?.some((t) => t.name === 'exit_plan_mode')) hasExitPlanMode = true;
    if (s.isModelStep && (s.model || s.inputTokens > 0 || s.outputTokens > 0)) {
      const ident = parseModelIdentity(s.model, {
        displayName: s.modelDisplayName,
        responseModel: s.responseModel,
        dynamicModels,
      });
      distinctModelKeys.add(`${ident.baseModel}|${ident.effort}`);
    }
  }

  const execConfigModel = String(plannerConfig?.planExecuteConfig?.executionModel || '').trim();
  const isOrchestrated = Boolean(
    execConfigModel || hasExitPlanMode || hasPlanReview || distinctModelKeys.size > 1
  );

  // State machine over steps to label phases accurately
  let currentPhase = isOrchestrated ? 'plan' : 'direct';
  let pendingHandoffNote = '';
  let plannerIdentity = null;

  const delegations = [];
  const subagentsByCid = new Map();
  for (const snap of subagentSnapshots) {
    if (snap?.conversationId) {
      subagentsByCid.set(snap.conversationId.toLowerCase(), snap);
    }
  }

  for (const step of steps) {
    if (step.isUserInput && currentPhase === 'execute') {
      currentPhase = 'plan';
      pendingHandoffNote = 'New user turn returned to Planner';
    }
    if (step.isExecuteHandoff) {
      currentPhase = 'execute';
      if (!pendingHandoffNote) pendingHandoffNote = 'Execution phase started';
    } else if (step.isPlanReview) {
      currentPhase = 'review';
      pendingHandoffNote = 'Plan review requested';
    }

    // Track subagent & swarm delegations
    for (const tc of step.toolCalls || []) {
      if (tc.name === 'invoke_subagent') {
        delegations.push({
          kind: 'subagent',
          stepIndex: step.stepIndex,
          role: String(tc.args?.Role || tc.args?.TypeName || 'Subagent'),
          typeName: String(tc.args?.TypeName || 'subagent'),
          requestedModel: String(tc.args?.Model || 'inherit'),
          promptPreview: String(tc.args?.Prompt || '').slice(0, 90),
          createdAtMs: step.createdAtMs,
        });
      } else if (tc.name === 'swarm') {
        const action = String(tc.args?.action || '');
        if (action === 'add' || action === 'model') {
          delegations.push({
            kind: 'swarm',
            action,
            stepIndex: step.stepIndex,
            role: String(tc.args?.name || 'swarm-worker'),
            typeName: 'swarm',
            requestedModel: String(tc.args?.model || 'inherit'),
            promptPreview: String(tc.args?.brief || '').slice(0, 90),
            createdAtMs: step.createdAtMs,
          });
        }
      }
    }

    if (!step.isModelStep) continue;

    const ident = parseModelIdentity(step.model, {
      displayName: step.modelDisplayName,
      responseModel: step.responseModel,
      dynamicModels,
    });
    if (!plannerIdentity && currentPhase === 'plan') {
      plannerIdentity = ident;
    }

    // If model switched back to planner identity during execute without explicit [plan review], mark review
    if (
      isOrchestrated &&
      currentPhase === 'execute' &&
      plannerIdentity &&
      ident.baseModel === plannerIdentity.baseModel &&
      ident.effort === plannerIdentity.effort &&
      !pendingHandoffNote
    ) {
      currentPhase = 'review';
      pendingHandoffNote = 'Handed back to Planner';
    }

    const { thinkingTokens, responseTokens } = inferThinkingTokensFromStep(step);
    const totalTokens = step.inputTokens + step.cacheReadTokens + step.outputTokens;
    const costUsd = computeCostUsd(step, ident.pricing);

    modelSteps.push({
      stepIndex: step.stepIndex,
      phase: currentPhase,
      handoffNote: pendingHandoffNote,
      ident,
      modelKey: `${ident.baseModel} (${ident.effortLabel})`,
      inputTokens: step.inputTokens,
      cacheReadTokens: step.cacheReadTokens,
      outputTokens: step.outputTokens,
      thinkingTokens,
      responseTokens,
      totalTokens,
      costUsd,
      tokPerSec: step.tokPerSec,
      ttftSec: step.timeToFirstTokenSec,
      createdAtMs: step.createdAtMs,
      lastToolLabel: step.lastToolLabel,
    });
    pendingHandoffNote = '';

    // Check transitions triggered at the END of this model step
    if (step.toolCalls?.some((t) => t.name === 'exit_plan_mode')) {
      currentPhase = 'execute';
      pendingHandoffNote = summarizePlanPreview(step.toolCalls);
    } else if (step.toolCalls?.some((t) => t.name === 'enter_plan_mode')) {
      currentPhase = 'review';
      pendingHandoffNote = 'Returned to Planner for design/review';
    }
  }

  // Group consecutive steps into phase timeline blocks
  const phases = [];
  for (const ms of modelSteps) {
    const prev = phases[phases.length - 1];
    if (
      prev &&
      prev.phase === ms.phase &&
      prev.baseModel === ms.ident.baseModel &&
      prev.effort === ms.ident.effort &&
      !ms.handoffNote
    ) {
      prev.endStep = ms.stepIndex;
      prev.calls += 1;
      prev.inputTokens += ms.inputTokens;
      prev.cacheReadTokens += ms.cacheReadTokens;
      prev.outputTokens += ms.outputTokens;
      prev.thinkingTokens += ms.thinkingTokens;
      prev.responseTokens += ms.responseTokens;
      prev.totalTokens += ms.totalTokens;
      if (ms.costUsd !== null) prev.costUsd = +((prev.costUsd ?? 0) + ms.costUsd).toFixed(4);
      if (ms.tokPerSec) prev._tps.push(ms.tokPerSec);
      if (ms.ttftSec !== null) prev._ttft.push(ms.ttftSec);
    } else {
      phases.push({
        id: `${ms.phase}-${ms.stepIndex}`,
        phase: ms.phase,
        model: ms.ident.baseModel,
        baseModel: ms.ident.baseModel,
        effort: ms.ident.effort,
        effortLabel: ms.ident.effortLabel,
        displayName: ms.ident.displayName,
        startStep: ms.stepIndex,
        endStep: ms.stepIndex,
        calls: 1,
        inputTokens: ms.inputTokens,
        cacheReadTokens: ms.cacheReadTokens,
        outputTokens: ms.outputTokens,
        thinkingTokens: ms.thinkingTokens,
        responseTokens: ms.responseTokens,
        totalTokens: ms.totalTokens,
        costUsd: ms.costUsd !== null ? +ms.costUsd.toFixed(4) : null,
        handoffNote: ms.handoffNote || '',
        _tps: ms.tokPerSec ? [ms.tokPerSec] : [],
        _ttft: ms.ttftSec !== null ? [ms.ttftSec] : [],
      });
    }
  }

  for (const p of phases) {
    p.avgTokPerSec = p._tps.length ? +(p._tps.reduce((a, b) => a + b, 0) / p._tps.length).toFixed(1) : null;
    p.avgTtftSec = p._ttft.length ? +(p._ttft.reduce((a, b) => a + b, 0) / p._ttft.length).toFixed(2) : null;
    delete p._tps;
    delete p._ttft;
  }

  // Work split per (baseModel + effort + primary phase role)
  const splitMap = new Map();
  let totalCalls = 0;
  let totalAllTokens = 0;
  let totalInput = 0;
  let totalCache = 0;
  let totalOutput = 0;
  let totalThinking = 0;
  let totalResponse = 0;
  let totalCostUsd = 0;
  let hasCost = false;
  const allTps = [];
  const allTtft = [];

  for (const ms of modelSteps) {
    totalCalls += 1;
    totalAllTokens += ms.totalTokens;
    totalInput += ms.inputTokens;
    totalCache += ms.cacheReadTokens;
    totalOutput += ms.outputTokens;
    totalThinking += ms.thinkingTokens;
    totalResponse += ms.responseTokens;
    if (ms.costUsd !== null) {
      totalCostUsd += ms.costUsd;
      hasCost = true;
    }
    if (ms.tokPerSec) allTps.push(ms.tokPerSec);
    if (ms.ttftSec !== null) allTtft.push(ms.ttftSec);

    const key = `${ms.ident.baseModel}|${ms.ident.effort}`;
    if (!splitMap.has(key)) {
      splitMap.set(key, {
        model: ms.ident.baseModel,
        effort: ms.ident.effort,
        effortLabel: ms.ident.effortLabel,
        displayName: ms.ident.displayName,
        roles: new Set(),
        calls: 0,
        inputTokens: 0,
        cacheReadTokens: 0,
        outputTokens: 0,
        thinkingTokens: 0,
        responseTokens: 0,
        totalTokens: 0,
        costUsd: 0,
        hasCost: false,
      });
    }
    const row = splitMap.get(key);
    row.roles.add(ms.phase);
    row.calls += 1;
    row.inputTokens += ms.inputTokens;
    row.cacheReadTokens += ms.cacheReadTokens;
    row.outputTokens += ms.outputTokens;
    row.thinkingTokens += ms.thinkingTokens;
    row.responseTokens += ms.responseTokens;
    row.totalTokens += ms.totalTokens;
    if (ms.costUsd !== null) {
      row.costUsd += ms.costUsd;
      row.hasCost = true;
    }
  }

  const modelSplit = Array.from(splitMap.values()).map((r) => ({
    model: r.model,
    effort: r.effort,
    effortLabel: r.effortLabel,
    displayName: r.displayName,
    roles: Array.from(r.roles),
    calls: r.calls,
    callSharePct: totalCalls > 0 ? +((r.calls / totalCalls) * 100).toFixed(1) : 0,
    tokenSharePct: totalAllTokens > 0 ? +((r.totalTokens / totalAllTokens) * 100).toFixed(1) : 0,
    inputTokens: r.inputTokens,
    cacheReadTokens: r.cacheReadTokens,
    outputTokens: r.outputTokens,
    thinkingTokens: r.thinkingTokens,
    responseTokens: r.responseTokens,
    thinkingRatioPct: r.outputTokens > 0 ? +((r.thinkingTokens / r.outputTokens) * 100).toFixed(1) : 0,
    totalTokens: r.totalTokens,
    costUsd: r.hasCost ? +r.costUsd.toFixed(4) : null,
  }));

  // Handoff Cold-Cache Tax detector
  const coldCacheEvents = [];
  let handoffCount = 0;
  let coldCacheFreshTokens = 0;
  let coldCacheTaxUsd = 0;

  for (let i = 1; i < modelSteps.length; i++) {
    const prev = modelSteps[i - 1];
    const curr = modelSteps[i];
    if (prev.modelKey !== curr.modelKey) {
      handoffCount += 1;
      const prevTotalPrompt = prev.inputTokens + prev.cacheReadTokens;
      const prevHit = prevTotalPrompt > 0 ? prev.cacheReadTokens / prevTotalPrompt : 0;
      const currTotalPrompt = curr.inputTokens + curr.cacheReadTokens;
      const currHit = currTotalPrompt > 0 ? curr.cacheReadTokens / currTotalPrompt : 0;
      const isColdMiss = curr.inputTokens >= 2000 && (curr.cacheReadTokens === 0 || (prevHit > 0.5 && currHit < 0.2));
      if (isColdMiss) {
        coldCacheFreshTokens += curr.inputTokens;
        const taxUsd = curr.ident.pricing
          ? (curr.inputTokens / 1_000_000) * Math.max(0, curr.ident.pricing.input - curr.ident.pricing.cache)
          : 0;
        coldCacheTaxUsd += taxUsd;
        coldCacheEvents.push({
          stepIndex: curr.stepIndex,
          fromModel: prev.modelKey,
          toModel: curr.modelKey,
          freshInputTokens: curr.inputTokens,
          estimatedTaxUsd: +taxUsd.toFixed(4),
        });
      }
    }
  }

  // Merge subagent runtime snapshots if present, and append unresolved delegations
  const matchedDelegationIndices = new Set();
  const subagents = subagentSnapshots.map((snap, idx) => {
    let dIdx = delegations.findIndex(
      (d, i) =>
        !matchedDelegationIndices.has(i) &&
        d.kind === 'subagent' &&
        ((snap.role && d.role === snap.role) || (snap.typeName && d.typeName === snap.typeName))
    );
    if (dIdx < 0 && idx < delegations.length && !matchedDelegationIndices.has(idx)) {
      dIdx = idx;
    }
    const del = dIdx >= 0 ? delegations[dIdx] : null;
    if (dIdx >= 0) matchedDelegationIndices.add(dIdx);

    const status = snap.isRunning ? 'running' : 'done';
    const lastActivityMs = snap.lastActivityMs ?? null;
    const state = agentState(
      { status, lastActivityMs: lastActivityMs ?? undefined },
      nowMs
    );

    return {
      conversationId: snap.conversationId,
      role: snap.role || del?.role || `Subagent ${idx + 1}`,
      typeName: snap.typeName || del?.typeName || 'subagent',
      model: snap.activeModel || del?.requestedModel || 'inherit',
      effort: snap.activeEffort || 'Default',
      task: del?.promptPreview || '',
      status,
      lastActivityMs,
      state,
      contextUsedPct: snap.contextUsedPct ?? 0,
      totalTokens: snap.totalTokens ?? 0,
      calls: snap.calls ?? 0,
    };
  });

  for (let i = 0; i < delegations.length; i++) {
    if (matchedDelegationIndices.has(i)) continue;
    const d = delegations[i];
    subagents.push({
      conversationId: null,
      role: d.role,
      typeName: d.typeName,
      model: d.requestedModel,
      effort: 'Default',
      task: d.promptPreview || '',
      status: 'unknown',
      lastActivityMs: null,
      state: 'unknown',
      contextUsedPct: 0,
      totalTokens: 0,
      calls: 0,
    });
  }

  let latestUserStep = null;
  for (let i = steps.length - 1; i >= 0; i--) {
    if (steps[i]?.isUserInput) {
      latestUserStep = steps[i];
      break;
    }
  }
  const currentPhaseObj = phases[phases.length - 1] || null;
  const prevPhaseObj = phases.length >= 2 ? phases[phases.length - 2] : null;
  const callsInPhase = currentPhaseObj ? currentPhaseObj.calls : 0;
  const cleanParentTitle = String(parentTitle || '').trim();

  let handoffFrom = null;
  let task = '';
  if (cleanParentTitle) {
    handoffFrom = { kind: 'parent', title: cleanParentTitle };
    const useHandoffNote =
      currentPhaseObj &&
      prevPhaseObj &&
      currentPhaseObj.handoffNote &&
      !/user turn/i.test(currentPhaseObj.handoffNote);
    task = cleanTaskText(
      useHandoffNote ? currentPhaseObj.handoffNote : latestUserStep?.contentPreview || currentPhaseObj?.handoffNote || ''
    );
  } else if (!currentPhaseObj) {
    handoffFrom = null;
    task = cleanTaskText(latestUserStep?.contentPreview || '');
  } else if ((currentPhaseObj.phase === 'plan' && /user turn/i.test(currentPhaseObj.handoffNote)) || !prevPhaseObj) {
    handoffFrom = { kind: 'user' };
    task = cleanTaskText(latestUserStep?.contentPreview || '');
  } else {
    handoffFrom = {
      kind: 'model',
      displayName: prevPhaseObj.displayName,
      phase: prevPhaseObj.phase,
    };
    task = cleanTaskText(currentPhaseObj.handoffNote || latestUserStep?.contentPreview || '');
  }

  const latestModelStep = modelSteps[modelSteps.length - 1] || null;
  const liveIdent = liveState?.model
    ? parseModelIdentity(liveState.model, { dynamicModels })
    : latestModelStep?.ident || null;

  const activePhase = liveState?.isRunning && liveState?.phase
    ? liveState.phase
    : latestModelStep?.phase || (isOrchestrated ? 'plan' : 'direct');

  const promptTokensTotal = totalInput + totalCache;
  const sessionCacheHitPct =
    promptTokensTotal > 0 ? +((totalCache / promptTokensTotal) * 100).toFixed(1) : 0;
  const thinkingRatioPct =
    totalOutput > 0 ? +((totalThinking / totalOutput) * 100).toFixed(1) : 0;

  return {
    isOrchestrated,
    selectedLabel: summaryModelLabel || (isOrchestrated ? 'Orchestrator' : liveIdent?.displayName || 'Auto'),
    executorConfigured: execConfigModel
      ? parseModelIdentity(execConfigModel, { dynamicModels }).displayName
      : null,
    liveStatus: {
      isRunning: isLiveFresh(liveState?.isRunning, liveState?.updatedAtMs, nowMs),
      activeModel: liveIdent?.baseModel || 'Waiting for model…',
      activeEffort: liveIdent?.effortLabel || 'Default',
      activeDisplayName: liveIdent?.displayName || 'Waiting…',
      activePhase,
      currentActivity: liveState?.lastTool || latestModelStep?.lastToolLabel || '',
      updatedAtMs: liveState?.updatedAtMs || latestModelStep?.createdAtMs || 0,
      handoffFrom,
      task,
      callsInPhase,
    },
    metrics: {
      totalCalls,
      totalTokens: totalAllTokens,
      inputTokens: totalInput,
      cacheReadTokens: totalCache,
      outputTokens: totalOutput,
      thinkingTokens: totalThinking,
      responseTokens: totalResponse,
      thinkingRatioPct,
      sessionCacheHitPct,
      avgTokPerSec: allTps.length ? +(allTps.reduce((a, b) => a + b, 0) / allTps.length).toFixed(1) : null,
      avgTtftSec: allTtft.length ? +(allTtft.reduce((a, b) => a + b, 0) / allTtft.length).toFixed(2) : null,
      totalCostUsd: hasCost ? +totalCostUsd.toFixed(4) : null,
    },
    coldCacheTax: {
      handoffCount,
      coldCacheMissCount: coldCacheEvents.length,
      coldCacheFreshTokens,
      estimatedTaxUsd: +coldCacheTaxUsd.toFixed(4),
      events: coldCacheEvents,
    },
    modelSplit,
    phases,
    delegations,
    subagents,
  };
}
