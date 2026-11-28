import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const transcriptMemo = new Map();

function parseIsoMs(val) {
  if (typeof val !== 'string' || !val) return 0;
  const ms = Date.parse(val);
  return Number.isFinite(ms) ? ms : 0;
}

function parseProtoDurationSec(val) {
  if (typeof val !== 'string') return null;
  const m = val.match(/^(\d+(?:\.\d+)?)s$/);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function extractUserTitle(rawContent) {
  if (typeof rawContent !== 'string' || !rawContent.trim()) return '';
  const cleaned = rawContent
    .replace(/<CONTEXT_SUMMARY>[\s\S]*?<\/CONTEXT_SUMMARY>/gi, '')
    .replace(/<SYSTEM_MESSAGE>[\s\S]*$/i, '')
    .replace(/<ADDITIONAL_METADATA>[\s\S]*$/i, '');
  const matches = [...cleaned.matchAll(/<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/gi)];
  const body = matches.length > 0 ? matches[matches.length - 1][1] : cleaned;
  const line = String(body || '')
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .find(Boolean);
  if (!line) return '';
  return line.length > 64 ? `${line.slice(0, 63)}…` : line;
}

export function listLocalTranscripts(brainDir) {
  if (!brainDir || !existsSync(brainDir)) return [];
  const items = [];
  try {
    for (const entry of readdirSync(brainDir)) {
      const id = String(entry || '').trim();
      if (!UUID_RE.test(id)) continue;
      const transcriptPath = join(brainDir, id, '.system_generated', 'logs', 'transcript.jsonl');
      if (!existsSync(transcriptPath)) continue;
      try {
        const st = statSync(transcriptPath);
        items.push({
          conversationId: id.toLowerCase(),
          transcriptPath,
          mtimeMs: Number(st.mtimeMs || 0),
          size: Number(st.size || 0),
        });
      } catch {
        // skip unreadable transcript
      }
    }
  } catch {
    return [];
  }
  items.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return items;
}

export function parseTranscriptLines(lines) {
  const steps = [];
  let title = '';
  let lastToolLabel = '';

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    if (!raw || typeof raw !== 'object') continue;
    const stepIndex = Number.isFinite(Number(raw.step_index)) ? Number(raw.step_index) : i;
    const type = String(raw.type || '').trim().toUpperCase();
    const source = String(raw.source || '').trim().toUpperCase();
    const status = String(raw.status || '').trim().toUpperCase();
    const createdAt = String(raw.created_at || raw.createdAt || '');
    const createdAtMs = parseIsoMs(createdAt);
    const content = typeof raw.content === 'string' ? raw.content : '';
    const thinking = typeof raw.thinking === 'string' ? raw.thinking : '';

    if (!title && (type === 'USER_INPUT' || type === 'CORTEX_STEP_TYPE_USER_INPUT')) {
      title = extractUserTitle(content);
    }

    const toolCalls = Array.isArray(raw.tool_calls)
      ? raw.tool_calls.map((tc) => ({
          id: tc?.id || '',
          name: String(tc?.name || '').replace(/^default_api:/, ''),
          args: tc?.args && typeof tc.args === 'object' ? tc.args : {},
        }))
      : [];

    const strippedPlanContent = content.replace(/<plan>[\s\S]*?<\/plan>/gi, '');
    const isExecuteHandoff =
      type === 'SYSTEM_MESSAGE' && /Plan mode is off\b/i.test(strippedPlanContent);
    const isPlanReview =
      type === 'SYSTEM_MESSAGE' &&
      !isExecuteHandoff &&
      (/\[plan review(?: due)?\]/i.test(strippedPlanContent) || /plan_mode.*on/i.test(strippedPlanContent));

    const isCompaction =
      type === 'CHECKPOINT' ||
      type === 'CORTEX_STEP_TYPE_CHECKPOINT' ||
      (type === 'SYSTEM_MESSAGE' && /^\s*#\s*Resuming from a compaction\b/i.test(content));

    const isModelStep =
      type === 'PLANNER_RESPONSE' ||
      type === 'CORTEX_STEP_TYPE_PLANNER_RESPONSE' ||
      raw.input_tokens !== undefined ||
      raw.cache_read_tokens !== undefined ||
      raw.output_tokens !== undefined;

    if (toolCalls.length > 0) {
      const lastTc = toolCalls[toolCalls.length - 1];
      const argHint =
        lastTc.args?.Path ||
        lastTc.args?.toolSummary ||
        lastTc.args?.CommandLine ||
        lastTc.args?.Role ||
        lastTc.args?.action ||
        '';
      lastToolLabel = argHint ? `${lastTc.name}: ${String(argHint).slice(0, 40)}` : lastTc.name;
    }

    const inputTokens = Math.max(0, Number(raw.input_tokens ?? raw.metadata?.modelUsage?.inputTokens ?? 0) || 0);
    const cacheReadTokens = Math.max(0, Number(raw.cache_read_tokens ?? raw.metadata?.modelUsage?.cacheReadTokens ?? 0) || 0);
    const outputTokens = Math.max(0, Number(raw.output_tokens ?? raw.metadata?.modelUsage?.outputTokens ?? 0) || 0);
    const thinkingTokens = Math.max(0, Number(raw.thinking_tokens ?? raw.metadata?.modelUsage?.thinkingOutputTokens ?? 0) || 0);
    const responseTokens =
      raw.response_tokens !== undefined
        ? Math.max(0, Number(raw.response_tokens) || 0)
        : Math.max(0, outputTokens - thinkingTokens);

    steps.push({
      stepIndex,
      type,
      source,
      status,
      createdAt,
      createdAtMs,
      isModelStep,
      isUserInput: type === 'USER_INPUT' || type === 'CORTEX_STEP_TYPE_USER_INPUT',
      isSystemMessage: type === 'SYSTEM_MESSAGE',
      isExecuteHandoff,
      isPlanReview,
      isCompaction,
      model: String(raw.model || raw.generator_model || raw.metadata?.modelUsage?.model || '').trim(),
      modelDisplayName: String(raw.model_display_name || '').trim(),
      responseModel: String(raw.response_model || '').trim(),
      inputTokens,
      cacheReadTokens,
      outputTokens,
      thinkingTokens,
      responseTokens,
      thinkingTextLen: thinking.length,
      contentLen: content.length,
      contentPreview: content ? content.slice(0, 120).replace(/\s+/g, ' ').trim() : '',
      toolCalls,
      lastToolLabel,
      timeToFirstTokenSec: null,
      totalDurationSec: null,
      tokPerSec: null,
      maxContextTokens: null,
      tokenBreakdown: null,
    });
  }

  return { title, steps };
}

export function parseTranscriptFile(filePath) {
  if (!filePath || !existsSync(filePath)) {
    return { title: '', steps: [], mtimeMs: 0, size: 0 };
  }
  try {
    const st = statSync(filePath);
    const mtimeMs = Number(st.mtimeMs || 0);
    const size = Number(st.size || 0);
    const cached = transcriptMemo.get(filePath);
    if (cached && cached.mtimeMs === mtimeMs && cached.size === size) {
      return cached.data;
    }

    const rawText = readFileSync(filePath, 'utf8');
    const parsedLines = [];
    for (const line of rawText.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        parsedLines.push(JSON.parse(trimmed));
      } catch {
        // ignore partial trailing line during active write
      }
    }

    const parsed = parseTranscriptLines(parsedLines);
    const data = { ...parsed, mtimeMs, size };
    if (transcriptMemo.size >= 40 && !transcriptMemo.has(filePath)) {
      const oldest = transcriptMemo.keys().next().value;
      if (oldest !== undefined) transcriptMemo.delete(oldest);
    }
    transcriptMemo.set(filePath, { mtimeMs, size, data });
    return data;
  } catch {
    return { title: '', steps: [], mtimeMs: 0, size: 0 };
  }
}

export function mergeTrajectoryData(transcriptData, trajectoryRes) {
  const traj = trajectoryRes?.trajectory;
  if (!traj || !Array.isArray(traj.steps)) {
    return {
      ...transcriptData,
      plannerConfig: null,
      subagentRefs: [],
      latestTokenBreakdown: null,
      maxContextTokens: null,
    };
  }

  const genByStep = new Map();
  let plannerConfig = null;
  let latestTokenBreakdown = null;
  let latestMaxContextTokens = null;

  for (const gm of traj.generatorMetadata || []) {
    if (gm?.plannerConfig?.planExecuteConfig?.executionModel || gm?.plannerConfig?.modelName) {
      plannerConfig = gm.plannerConfig;
    }
    const chat = gm?.chatModel;
    if (chat) {
      const tb = chat?.chatStartMetadata?.contextWindowMetadata?.tokenBreakdown;
      const maxCtx = Number(chat?.chatStartMetadata?.contextWindowMetadata?.maxContextTokens || 0);
      if (maxCtx > 0) latestMaxContextTokens = maxCtx;
      if (tb?.groups?.length) latestTokenBreakdown = chat;
      for (const idx of gm?.stepIndices || []) {
        genByStep.set(Number(idx), gm);
      }
    }
  }

  const byIdx = new Map();
  for (const s of transcriptData.steps || []) {
    byIdx.set(s.stepIndex, { ...s });
  }

  const subagentRefs = [];

  for (let i = 0; i < traj.steps.length; i++) {
    const rawStep = traj.steps[i];
    const m = rawStep?.metadata || {};
    const stepIdx = Number(m?.sourceTrajectoryStepInfo?.stepIndex ?? i);

    if (rawStep?.invokeSubagent) {
      const inv = rawStep.invokeSubagent;
      const subSpecs = Array.isArray(inv.subagents) ? inv.subagents : [];
      const results = Array.isArray(inv.results) ? inv.results : [];
      const count = Math.max(subSpecs.length, results.length, inv.conversationId ? 1 : 0);
      for (let k = 0; k < count; k++) {
        const cid = String(
          results[k]?.conversationId ||
            results[k]?.subagentConversationId ||
            subSpecs[k]?.conversationId ||
            (k === 0 ? inv.conversationId || inv.subagentConversationId : '') ||
            ''
        )
          .trim()
          .toLowerCase();
        if (cid) {
          subagentRefs.push({
            conversationId: cid,
            role: subSpecs[k]?.role || '',
            typeName: subSpecs[k]?.typeName || '',
            model: subSpecs[k]?.model || '',
          });
        }
      }
    }

    const u = m?.modelUsage || m?.retryInfos?.[0]?.usage;
    if (!u) continue;

    const inlineGm = Array.isArray(m.generatorMetadata)
      ? m.generatorMetadata.find((g) => g?.chatModel || g?.plannerConfig)
      : null;
    if (inlineGm?.plannerConfig && !plannerConfig) {
      plannerConfig = inlineGm.plannerConfig;
    }
    const gm = inlineGm || genByStep.get(stepIdx);
    const chat = gm?.chatModel;

    const startMs = parseIsoMs(m.createdAt);
    const endMs = parseIsoMs(m.finishedGeneratingAt || m.completedAt);
    const totalDurationSec = startMs > 0 && endMs > startMs ? (endMs - startMs) / 1000 : null;
    const ttftSec = parseProtoDurationSec(chat?.timeToFirstToken);

    const outTok = Number(u.outputTokens || 0);
    const thinkTok = Number(
      rawStep?.plannerResponse?.thinkingTokens ??
        u.thinkingOutputTokens ??
        chat?.usage?.thinkingOutputTokens ??
        0
    );
    const respTok =
      rawStep?.plannerResponse?.responseTokens ??
      u.responseOutputTokens ??
      chat?.usage?.responseOutputTokens ??
      Math.max(0, outTok - thinkTok);
    const tokPerSec =
      totalDurationSec && totalDurationSec >= 0.3 && outTok > 0
        ? +(outTok / totalDurationSec).toFixed(1)
        : null;

    const ctxMeta = chat?.chatStartMetadata?.contextWindowMetadata;
    const maxCtx = Number(ctxMeta?.maxContextTokens || 0) || null;
    if (maxCtx) latestMaxContextTokens = maxCtx;
    if (ctxMeta?.tokenBreakdown?.groups?.length) {
      latestTokenBreakdown = chat;
    }

    const existing = byIdx.get(stepIdx);
    if (existing) {
      existing.model = existing.model || String(u.model || chat?.model || '').trim();
      existing.modelDisplayName = String(chat?.modelDisplayName || existing.modelDisplayName || '').trim();
      existing.responseModel = String(chat?.responseModel || u.responseModel || existing.responseModel || '').trim();
      existing.inputTokens = existing.inputTokens || Number(u.inputTokens || 0);
      existing.cacheReadTokens = existing.cacheReadTokens || Number(u.cacheReadTokens || 0);
      existing.outputTokens = existing.outputTokens || outTok;
      existing.thinkingTokens = thinkTok || existing.thinkingTokens;
      existing.responseTokens = Number(respTok) || existing.responseTokens;
      existing.timeToFirstTokenSec = ttftSec;
      existing.totalDurationSec = totalDurationSec ? +totalDurationSec.toFixed(2) : null;
      existing.tokPerSec = tokPerSec;
      existing.maxContextTokens = maxCtx;
      existing.tokenBreakdown = ctxMeta?.tokenBreakdown?.groups?.length ? chat : null;
    } else {
      byIdx.set(stepIdx, {
        stepIndex: stepIdx,
        type: String(rawStep.type || 'PLANNER_RESPONSE').toUpperCase(),
        source: 'MODEL',
        status: String(rawStep.status || 'DONE').toUpperCase(),
        createdAt: m.createdAt || '',
        createdAtMs: startMs,
        isModelStep: true,
        isUserInput: false,
        isSystemMessage: false,
        isPlanReview: false,
        isCompaction: false,
        model: String(u.model || chat?.model || '').trim(),
        modelDisplayName: String(chat?.modelDisplayName || '').trim(),
        responseModel: String(chat?.responseModel || u.responseModel || '').trim(),
        inputTokens: Number(u.inputTokens || 0),
        cacheReadTokens: Number(u.cacheReadTokens || 0),
        outputTokens: outTok,
        thinkingTokens: thinkTok,
        responseTokens: Number(respTok) || Math.max(0, outTok - thinkTok),
        thinkingTextLen: 0,
        contentLen: 0,
        contentPreview: '',
        toolCalls: Array.isArray(rawStep?.plannerResponse?.toolCalls)
          ? rawStep.plannerResponse.toolCalls.map((tc) => ({
              id: tc?.id || '',
              name: String(tc?.name || '').replace(/^default_api:/, ''),
              args: {},
            }))
          : [],
        lastToolLabel: '',
        timeToFirstTokenSec: ttftSec,
        totalDurationSec: totalDurationSec ? +totalDurationSec.toFixed(2) : null,
        tokPerSec,
        maxContextTokens: maxCtx,
        tokenBreakdown: ctxMeta?.tokenBreakdown?.groups?.length ? chat : null,
      });
    }
  }

  const mergedSteps = Array.from(byIdx.values()).sort((a, b) => a.stepIndex - b.stepIndex);
  return {
    ...transcriptData,
    steps: mergedSteps,
    plannerConfig,
    subagentRefs,
    latestTokenBreakdown,
    maxContextTokens: latestMaxContextTokens,
  };
}
