import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { contextState } from './alerts.mjs';
import { forecastContextCalls } from './forecast.mjs';

const deferredMemo = { sig: '', data: null };

function estimateTokensFromBytes(bytes) {
  return Math.ceil(Math.max(0, Number(bytes) || 0) / 3.5);
}

function classifyPromptBucket(name = '', type = '') {
  const k = String(name || type || '')
    .trim()
    .toLowerCase()
    .replace(/^token_type_/, '')
    .replace(/[\s-]+/g, '_');
  if (k === 'skills' || k === 'skill') return 'skills';
  if (k === 'user_rules' || k === 'user_rule' || k === 'rules' || k === 'rule') return 'memoryFiles';
  if (k === 'subagents' || k === 'custom_agents' || k === 'agents') return 'customAgents';
  if (k === 'mcp_servers' || k === 'mcp_instructions' || k === 'plugins' || k.startsWith('mcp_')) {
    return 'mcpInstructions';
  }
  return 'systemPrompt';
}

function isMcpTool(name = '', source = '', type = '') {
  const n = String(name || '').toLowerCase();
  const s = String(source || '').toUpperCase();
  const t = String(type || '').toUpperCase();
  return s.includes('MCP') || t.includes('MCP') || n.startsWith('mcp_') || n.startsWith('mcp-');
}

function classifyChatChild(child) {
  const raw = String(child?.name || child?.type || '').toUpperCase();
  if (raw.includes('CHECKPOINT') || raw.includes('SUMMARY')) return 'checkpoint';
  if (raw.includes('PLANNER_RESPONSE') || raw.includes('ASSISTANT') || raw.includes('MODEL')) return 'assistant';
  if (raw.includes('SYSTEM_MESSAGE') || raw.includes('SUBAGENT')) return 'subagent';
  if (raw.includes('USER_INPUT') || raw === 'USER') return 'userInput';
  return 'toolResults';
}

function scaleProportional(buckets, targetTotal) {
  const keys = Object.keys(buckets);
  const sum = keys.reduce((acc, k) => acc + Math.max(0, buckets[k] || 0), 0);
  const out = {};
  if (targetTotal <= 0 || sum <= 0) {
    for (const k of keys) out[k] = 0;
    return out;
  }
  let assigned = 0;
  const rems = [];
  for (const k of keys) {
    const exact = (Math.max(0, buckets[k] || 0) * targetTotal) / sum;
    const floored = Math.floor(exact);
    out[k] = floored;
    assigned += floored;
    rems.push({ k, rem: exact - floored });
  }
  rems.sort((a, b) => b.rem - a.rem);
  let diff = targetTotal - assigned;
  let i = 0;
  while (diff > 0 && rems.length > 0) {
    out[rems[i % rems.length].k] += 1;
    diff -= 1;
    i += 1;
  }
  return out;
}

export function scanDeferredResources({ mcpDir = '', configDir = '', workspacePaths = [] } = {}) {
  const sigParts = [];
  for (const dir of [mcpDir, join(configDir, 'skills'), join(configDir, 'agents'), ...(workspacePaths || [])]) {
    if (!dir) continue;
    try {
      sigParts.push(`${dir}:${existsSync(dir) ? statSync(dir).mtimeMs : 'none'}`);
    } catch {
      sigParts.push(`${dir}:err`);
    }
  }
  const sig = sigParts.join('|');
  if (deferredMemo.sig === sig && deferredMemo.data) {
    return deferredMemo.data;
  }

  const mcpTools = [];
  const mcpServerTotals = new Map();
  let mcpInstructionsTokens = 0;

  if (mcpDir && existsSync(mcpDir)) {
    try {
      for (const serverName of readdirSync(mcpDir)) {
        const srvDir = join(mcpDir, serverName);
        try {
          if (!statSync(srvDir).isDirectory()) continue;
          let srvTokens = 0;
          for (const file of readdirSync(srvDir)) {
            const full = join(srvDir, file);
            const st = statSync(full);
            if (!st.isFile()) continue;
            const tok = estimateTokensFromBytes(st.size);
            if (file === 'instructions.md') {
              mcpInstructionsTokens += tok;
            } else if (file.endsWith('.json')) {
              const toolName = file.slice(0, -5);
              srvTokens += tok;
              mcpTools.push({
                name: `${serverName} · ${toolName}`,
                server: serverName,
                tool: toolName,
                tokens: tok,
              });
            }
          }
          if (srvTokens > 0) mcpServerTotals.set(serverName, srvTokens);
        } catch {
          // ignore unreadable server dir
        }
      }
    } catch {
      // ignore
    }
  }
  mcpTools.sort((a, b) => b.tokens - a.tokens);

  const skills = [];
  const skillRoots = [join(configDir, 'skills')];
  for (const ws of workspacePaths || []) {
    if (ws) skillRoots.push(join(ws, '.agents', 'skills'));
  }
  for (const root of skillRoots) {
    if (!root || !existsSync(root)) continue;
    try {
      for (const name of readdirSync(root)) {
        const skillMd = join(root, name, 'SKILL.md');
        if (!existsSync(skillMd)) continue;
        const st = statSync(skillMd);
        skills.push({
          name,
          tokens: estimateTokensFromBytes(st.size),
          scope: root.includes('.agents') ? 'workspace' : 'global',
        });
      }
    } catch {
      // ignore
    }
  }
  skills.sort((a, b) => b.tokens - a.tokens);

  const memoryFiles = [];
  const memoryCandidates = [
    { name: 'Global GEMINI.md', path: join(configDir, '..', 'GEMINI.md') },
    { name: 'Global AGENTS.md', path: join(configDir, 'AGENTS.md') },
    { name: 'Global rules/AGENTS.md', path: join(configDir, 'rules', 'AGENTS.md') },
  ];
  for (const ws of workspacePaths || []) {
    if (!ws) continue;
    memoryCandidates.push(
      { name: 'Workspace GEMINI.md', path: join(ws, 'GEMINI.md') },
      { name: 'Workspace AGENTS.md', path: join(ws, 'AGENTS.md') },
      { name: 'Workspace .agents/rules', path: join(ws, '.agents', 'rules') }
    );
  }
  for (const cand of memoryCandidates) {
    try {
      if (!existsSync(cand.path)) continue;
      const st = statSync(cand.path);
      if (st.isFile()) {
        memoryFiles.push({ name: cand.name, tokens: estimateTokensFromBytes(st.size) });
      } else if (st.isDirectory()) {
        for (const f of readdirSync(cand.path)) {
          const full = join(cand.path, f);
          const fst = statSync(full);
          if (fst.isFile()) {
            memoryFiles.push({ name: `${cand.name}/${f}`, tokens: estimateTokensFromBytes(fst.size) });
          }
        }
      }
    } catch {
      // ignore
    }
  }
  memoryFiles.sort((a, b) => b.tokens - a.tokens);

  const customAgents = [];
  const agentRoots = [join(configDir, 'agents')];
  for (const ws of workspacePaths || []) {
    if (ws) agentRoots.push(join(ws, '.agents', 'agents'));
  }
  for (const root of agentRoots) {
    if (!root || !existsSync(root)) continue;
    try {
      for (const f of readdirSync(root)) {
        if (!f.endsWith('.md')) continue;
        const st = statSync(join(root, f));
        customAgents.push({
          name: f.slice(0, -3),
          tokens: estimateTokensFromBytes(st.size),
        });
      }
    } catch {
      // ignore
    }
  }
  customAgents.sort((a, b) => b.tokens - a.tokens);

  const deferredMcpTotal = mcpTools.reduce((sum, t) => sum + t.tokens, 0);
  const data = {
    mcpTools,
    mcpServerTotals: Array.from(mcpServerTotals.entries())
      .map(([server, tokens]) => ({ server, tokens }))
      .sort((a, b) => b.tokens - a.tokens),
    deferredMcpTotal,
    mcpInstructionsTokens,
    skills,
    memoryFiles,
    customAgents,
  };
  deferredMemo.sig = sig;
  deferredMemo.data = data;
  return data;
}

export function buildContextBreakdown({
  steps = [],
  latestTokenBreakdown = null,
  maxContextTokens = 0,
  modelMaxCapacity = 0,
  deferredResources = null,
  settings = {},
} = {}) {
  const modelSteps = steps.filter((s) => s.isModelStep);
  const latest = modelSteps[modelSteps.length - 1] || null;
  const chat = latest?.tokenBreakdown || latestTokenBreakdown;

  const buckets = {
    messages: 0,
    mcpTools: 0,
    systemTools: 0,
    systemPrompt: 0,
    skills: 0,
    memoryFiles: 0,
    customAgents: 0,
    mcpInstructions: 0,
  };
  const msgSub = {
    userInput: 0,
    assistant: 0,
    toolResults: 0,
    subagent: 0,
    checkpoint: 0,
  };

  const breakdownItems = [];
  const stepByIdx = new Map(steps.map((s) => [s.stepIndex, s]));
  let hasChatChildren = false;

  function formatChatChildLabel(c, subCat) {
    const rawName = String(c?.name || c?.type || subCat || '').trim();
    const m = rawName.match(/^(\d+):\s*(.+)$/);
    if (!m) return rawName || subCat;
    const sIdx = Number(m[1]);
    const st = stepByIdx.get(sIdx);
    if (!st) return rawName;
    if (st.isUserInput) return `Step ${sIdx} · User prompt`;
    if (st.isModelStep) return `Step ${sIdx} · Assistant response`;
    if (st.isCompaction) return `Step ${sIdx} · Checkpoint`;
    if (st.lastToolLabel) {
      const cleanTool = st.lastToolLabel.replace(/"/g, '');
      return `Step ${sIdx} · ${cleanTool.length > 48 ? `${cleanTool.slice(0, 47)}…` : cleanTool}`;
    }
    return rawName;
  }

  const groups = Array.isArray(chat?.chatStartMetadata?.contextWindowMetadata?.tokenBreakdown?.groups)
    ? chat.chatStartMetadata.contextWindowMetadata.tokenBreakdown.groups
    : [];

  for (const g of groups) {
    const gType = String(g?.type || '').toUpperCase();
    const gName = String(g?.name || '').toLowerCase();
    const gTok = Math.max(0, Number(g?.numTokens || 0));
    const children = Array.isArray(g?.children) ? g.children : [];

    if (gType === 'TOKEN_TYPE_SYSTEM_PROMPT' || gName === 'system prompt') {
      let cSum = 0;
      for (const c of children) {
        const tok = Math.max(0, Number(c?.numTokens || 0));
        cSum += tok;
        const target = classifyPromptBucket(c?.name ?? c?.title, c?.type);
        buckets[target] += tok;
        if (tok > 0) breakdownItems.push({ label: String(c?.name || c?.title || target), category: target, tokens: tok });
      }
      if (gTok > cSum) buckets.systemPrompt += gTok - cSum;
    } else if (gType === 'TOKEN_TYPE_SKILLS' || gName === 'skills') {
      buckets.skills += gTok;
    } else if (gType === 'TOKEN_TYPE_RULES' || gType === 'TOKEN_TYPE_USER_RULES' || gName.includes('rule')) {
      buckets.memoryFiles += gTok;
    } else if (gType === 'TOKEN_TYPE_SUBAGENTS' || gName === 'subagents' || gName === 'custom agents') {
      buckets.customAgents += gTok;
    } else if (gType === 'TOKEN_TYPE_PLUGINS' || gName.includes('mcp_server') || gName === 'plugins') {
      buckets.mcpInstructions += gTok;
    } else if (gType === 'TOKEN_TYPE_TOOLS' || gName === 'tools' || gType.includes('MCP')) {
      if (children.length > 0) {
        let cSum = 0;
        for (const c of children) {
          const tok = Math.max(0, Number(c?.numTokens || 0));
          cSum += tok;
          const isMcp = isMcpTool(c?.name, c?.source || g?.source, c?.type || g?.type);
          buckets[isMcp ? 'mcpTools' : 'systemTools'] += tok;
          if (tok > 0) {
            breakdownItems.push({
              label: String(c?.name || (isMcp ? 'MCP tool' : 'System tool')),
              category: isMcp ? 'mcpTools' : 'systemTools',
              tokens: tok,
            });
          }
        }
        if (gTok > cSum) {
          const isMcp = isMcpTool(g?.name, g?.source, g?.type);
          buckets[isMcp ? 'mcpTools' : 'systemTools'] += gTok - cSum;
        }
      } else {
        const isMcp = isMcpTool(g?.name, g?.source, g?.type);
        buckets[isMcp ? 'mcpTools' : 'systemTools'] += gTok;
      }
    } else if (gType === 'TOKEN_TYPE_CHAT_MESSAGES' || gName === 'chat messages' || gName === 'messages') {
      buckets.messages += gTok;
      let cSum = 0;
      if (children.length > 0) hasChatChildren = true;
      for (const c of children) {
        const tok = Math.max(0, Number(c?.numTokens || 0));
        cSum += tok;
        const subCat = classifyChatChild(c);
        msgSub[subCat] += tok;
        if (tok > 0) {
          breakdownItems.push({
            label: formatChatChildLabel(c, subCat),
            category: subCat,
            tokens: tok,
          });
        }
      }
      if (gTok > cSum) msgSub.userInput += gTok - cSum;
    } else if (gTok > 0) {
      const target = classifyPromptBucket(g?.name, g?.type);
      buckets[target] += gTok;
    }
  }

  const exactUsedTokens = latest
    ? Number(latest.inputTokens || 0) + Number(latest.cacheReadTokens || 0) + Number(latest.outputTokens || 0)
    : 0;

  let scaled = { ...buckets };
  const rawSum = Object.values(buckets).reduce((a, b) => a + b, 0);

  if (exactUsedTokens > 0 && rawSum > 0) {
    const promptTarget = Number(latest.inputTokens || 0) + Number(latest.cacheReadTokens || 0);
    scaled = scaleProportional(buckets, promptTarget);
    scaled.messages += Number(latest.outputTokens || 0);
    msgSub.assistant += Number(latest.outputTokens || 0);
  } else if (exactUsedTokens > 0 && rawSum === 0) {
    // Offline transcript fallback when LS tokenBreakdown is unavailable
    const mcpInstr = deferredResources?.mcpInstructionsTokens || 0;
    const skillsEst = (deferredResources?.skills || []).reduce((s, x) => s + Math.min(x.tokens, 250), 0);
    const memEst = (deferredResources?.memoryFiles || []).reduce((s, x) => s + x.tokens, 0);
    const agentEst = (deferredResources?.customAgents || []).reduce((s, x) => s + Math.min(x.tokens, 200), 0);
    const fixedSum = Math.min(exactUsedTokens, mcpInstr + skillsEst + memEst + agentEst + 12000);
    scaled.systemPrompt = Math.min(exactUsedTokens, 8000);
    scaled.systemTools = Math.min(Math.max(0, exactUsedTokens - scaled.systemPrompt), 4000);
    scaled.skills = Math.min(Math.max(0, exactUsedTokens - scaled.systemPrompt - scaled.systemTools), skillsEst);
    scaled.memoryFiles = Math.min(Math.max(0, exactUsedTokens - scaled.systemPrompt - scaled.systemTools - scaled.skills), memEst);
    scaled.customAgents = Math.min(Math.max(0, exactUsedTokens - scaled.systemPrompt - scaled.systemTools - scaled.skills - scaled.memoryFiles), agentEst);
    scaled.mcpInstructions = Math.min(Math.max(0, exactUsedTokens - fixedSum + mcpInstr), mcpInstr);
    const nonMsg = scaled.systemPrompt + scaled.systemTools + scaled.skills + scaled.memoryFiles + scaled.customAgents + scaled.mcpInstructions;
    scaled.messages = Math.max(0, exactUsedTokens - nonMsg);
  }

  const usedTokens = Object.values(scaled).reduce((a, b) => a + b, 0) || exactUsedTokens;
  const limitTokens =
    Number(latest?.maxContextTokens || maxContextTokens || 0) ||
    (usedTokens > 512_000 ? 1_000_000 : 512_000);
  const autocompactBufferTokens =
    modelMaxCapacity > limitTokens
      ? modelMaxCapacity - limitTokens
      : Math.round(limitTokens * 0.065);
  const effectiveLimitTokens = Math.max(0, limitTokens - autocompactBufferTokens);
  const freeSpaceTokens = Math.max(0, limitTokens - usedTokens - autocompactBufferTokens);
  const usedPct =
    effectiveLimitTokens > 0
      ? Math.min(100, +((usedTokens / effectiveLimitTokens) * 100).toFixed(1))
      : usedTokens > 0
        ? 100
        : 0;

  const warnPct = Number(settings.compactWarnPct || 70);
  const dangerPct = Number(settings.compactDangerPct || 85);
  const alertLevel = contextState(usedPct, warnPct, dangerPct);

  let lastCompactionIdx = -1;
  for (let i = steps.length - 1; i >= 0; i--) {
    if (steps[i]?.isCompaction) {
      lastCompactionIdx = i;
      break;
    }
  }
  const contextSizes = steps
    .slice(lastCompactionIdx + 1)
    .filter((s) => s.isModelStep)
    .map((s) => Number(s.inputTokens || 0) + Number(s.cacheReadTokens || 0));
  const forecastCalls = forecastContextCalls(contextSizes, usedTokens, effectiveLimitTokens);

  // Top 5 Active Context Offenders (excludes unloaded deferred MCP schemas)
  const stepOffenders = [];
  if (!hasChatChildren) {
    for (const s of steps) {
      if (s.contentLen > 2400 && !s.isModelStep) {
        const toolLabel = s.lastToolLabel || s.type || `Step ${s.stepIndex}`;
        stepOffenders.push({
          label: toolLabel,
          category: 'toolResults',
          tokens: Math.ceil(s.contentLen / 3.5),
        });
      }
    }
  }

  const topOffenders = [...breakdownItems, ...stepOffenders]
    .sort((a, b) => b.tokens - a.tokens)
    .slice(0, 5);

  const pctOfLimit = (tok) => (limitTokens > 0 ? +((tok / limitTokens) * 100).toFixed(1) : 0);

  const categories = [
    { key: 'messages', label: 'Messages', tokens: scaled.messages, pct: pctOfLimit(scaled.messages), color: '#3b82f6', sub: msgSub },
    { key: 'mcpTools', label: 'MCP tools', tokens: scaled.mcpTools, pct: pctOfLimit(scaled.mcpTools), color: '#f97316' },
    { key: 'systemTools', label: 'System tools', tokens: scaled.systemTools, pct: pctOfLimit(scaled.systemTools), color: '#10b981' },
    { key: 'systemPrompt', label: 'System prompt', tokens: scaled.systemPrompt, pct: pctOfLimit(scaled.systemPrompt), color: '#eab308' },
    { key: 'skills', label: 'Skills', tokens: scaled.skills, pct: pctOfLimit(scaled.skills), color: '#a855f7' },
    { key: 'memoryFiles', label: 'Memory files', tokens: scaled.memoryFiles, pct: pctOfLimit(scaled.memoryFiles), color: '#06b6d4' },
    { key: 'customAgents', label: 'Custom agents', tokens: scaled.customAgents, pct: pctOfLimit(scaled.customAgents), color: '#ec4899' },
    { key: 'mcpInstructions', label: 'MCP server instructions', tokens: scaled.mcpInstructions, pct: pctOfLimit(scaled.mcpInstructions), color: '#94a3b8' },
  ];

  const foldedGroups = [
    { key: 'messages', tokens: scaled.messages },
    { key: 'skills', tokens: scaled.skills },
    { key: 'systemTools', tokens: scaled.systemTools },
    { key: 'systemPromptRules', tokens: scaled.systemPrompt + scaled.memoryFiles },
    { key: 'customAgents', tokens: scaled.customAgents },
    { key: 'mcp', tokens: scaled.mcpTools + scaled.mcpInstructions },
  ];

  const deferredMcpList = deferredResources?.mcpTools || [];
  const memoryList = deferredResources?.memoryFiles || [];
  const agentList = deferredResources?.customAgents || [];
  const skillList = deferredResources?.skills || [];

  return {
    usedTokens,
    limitTokens,
    effectiveLimitTokens,
    usedPct,
    autocompactBufferTokens,
    autocompactBufferPct: pctOfLimit(autocompactBufferTokens),
    freeSpaceTokens,
    freeSpacePct: pctOfLimit(freeSpaceTokens),
    deferredMcpTokens: deferredResources?.deferredMcpTotal || 0,
    alertLevel,
    forecastCalls,
    groups: foldedGroups,
    categories,
    topOffenders,
    accordions: {
      mcpTools: { count: deferredMcpList.length, items: deferredMcpList },
      memoryFiles: { count: memoryList.length, items: memoryList },
      customAgents: { count: agentList.length, items: agentList },
      skills: { count: skillList.length, items: skillList },
    },
  };
}
