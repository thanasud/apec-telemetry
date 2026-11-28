import { closeSync, existsSync, openSync, readFileSync, readSync, realpathSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { readJsonSafe, resolveApecPaths, writeJsonAtomic } from '../core/paths.mjs';
import { loadSettings } from '../core/settings.mjs';
import { parseModelIdentity } from '../core/model-parser.mjs';

const GENERIC_MODEL_RE = /^(?:auto|orchestrator|unknown|default|inherit|)$/i;

function readTranscriptTailSummary(transcriptPath) {
  if (!transcriptPath || !existsSync(transcriptPath)) {
    return { model: '', phase: '', contextTokens: 0, lastHandoff: '' };
  }
  try {
    const st = statSync(transcriptPath);
    const size = Number(st.size || 0);
    const maxBytes = 48 * 1024;
    let raw = '';
    if (size > maxBytes) {
      const fd = openSync(transcriptPath, 'r');
      try {
        const buf = Buffer.allocUnsafe(maxBytes);
        const bytesRead = readSync(fd, buf, 0, maxBytes, size - maxBytes);
        raw = buf.toString('utf8', 0, bytesRead);
        const nl = raw.indexOf('\n');
        if (nl >= 0) raw = raw.slice(nl + 1);
      } finally {
        closeSync(fd);
      }
    } else {
      raw = readFileSync(transcriptPath, 'utf8');
    }

    let lastModel = '';
    let phase = '';
    let contextTokens = 0;
    let lastHandoff = '';
    let seenExitPlan = false;

    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      let obj;
      try {
        obj = JSON.parse(trimmed);
      } catch {
        continue;
      }
      const type = String(obj.type || '').toUpperCase();
      if (type === 'SYSTEM_MESSAGE') {
        const stripped = String(obj.content || '').replace(/<plan>[\s\S]*?<\/plan>/gi, '');
        if (/Plan mode is off\b/i.test(stripped)) {
          phase = 'execute';
          lastHandoff = 'Plan approved → Execute';
        } else if (/\[plan review(?: due)?\]/i.test(stripped)) {
          phase = 'review';
          lastHandoff = 'Plan review requested';
        }
      }
      if (type === 'USER_INPUT' && seenExitPlan) {
        phase = 'plan';
      }
      if (obj.model) {
        lastModel = String(obj.model).trim();
      }
      if (obj.input_tokens !== undefined || obj.cache_read_tokens !== undefined || obj.output_tokens !== undefined) {
        contextTokens =
          (Number(obj.input_tokens) || 0) +
          (Number(obj.cache_read_tokens) || 0) +
          (Number(obj.output_tokens) || 0);
      }
      if (Array.isArray(obj.tool_calls)) {
        for (const tc of obj.tool_calls) {
          const name = String(tc?.name || '').replace(/^default_api:/, '');
          if (name === 'exit_plan_mode') {
            seenExitPlan = true;
            phase = 'execute';
            lastHandoff = 'Plan approved → Execute';
          } else if (name === 'enter_plan_mode') {
            phase = 'review';
            lastHandoff = 'Handed back → Planner';
          }
        }
      }
    }

    return { model: lastModel, phase, contextTokens, lastHandoff };
  } catch {
    return { model: '', phase: '', contextTokens: 0, lastHandoff: '' };
  }
}

function formatK(tok) {
  if (!tok || tok <= 0) return '0';
  if (tok >= 1000) return `${(tok / 1000).toFixed(1)}K`;
  return String(tok);
}

function formatInlineBanner({ phase, ident, contextTokens, handoffNote, subagentNote }) {
  const phaseBadgeMap = {
    plan: '🧠 **PLAN PHASE**',
    execute: '⚡ **EXECUTE PHASE**',
    review: '🔍 **PLAN REVIEW**',
    direct: '📡 **ACTIVE MODEL**',
  };
  const badge = phaseBadgeMap[phase] || phaseBadgeMap.direct;
  const parts = [
    badge,
    `Model: \`${ident.baseModel}\``,
    `Effort: \`${ident.effortLabel}\``,
  ];
  if (contextTokens > 0) {
    parts.push(`Ctx: \`${formatK(contextTokens)}\``);
  }
  if (handoffNote) {
    parts.push(`_${handoffNote}_`);
  }
  if (subagentNote) {
    parts.push(subagentNote);
  }
  return `> **APEC Telemetry** · ${parts.join(' · ')}`;
}

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export async function processHookPayload(payload, paths = resolveApecPaths()) {
  if (!payload || typeof payload !== 'object') return {};

  const event = String(payload.hookEventName || '');
  const cid = String(payload.conversationId || '').trim().toLowerCase();
  if (!cid) return {};

  const settings = loadSettings(paths.pluginDataDir);
  const liveStore = readJsonSafe(paths.liveStateFile, { conversations: {} });
  if (!liveStore.conversations || typeof liveStore.conversations !== 'object') {
    liveStore.conversations = {};
  }

  const prevConv = liveStore.conversations[cid] || {};
  const tail = readTranscriptTailSummary(payload.transcriptPath);

  const rawHookModel = String(payload.modelName || '').trim();
  const isGenericHookModel = GENERIC_MODEL_RE.test(rawHookModel);
  const resolvedRawModel = !isGenericHookModel ? rawHookModel : tail.model || prevConv.model || '';
  const ident = resolvedRawModel ? parseModelIdentity(resolvedRawModel) : null;

  let phase = prevConv.phase || tail.phase || 'direct';
  let handoffNote = tail.lastHandoff || '';
  let subagentNote = '';

  if (event === 'PostToolUse') {
    const toolName = String(payload.toolCall?.name || '').replace(/^default_api:/, '');
    if (toolName === 'exit_plan_mode') {
      phase = 'execute';
      handoffNote = 'exit_plan_mode → Executor';
    } else if (toolName === 'invoke_subagent') {
      const role = payload.toolCall?.args?.Role || payload.toolCall?.args?.TypeName || 'subagent';
      const subModel = payload.toolCall?.args?.Model || 'inherit';
      subagentNote = `Subagent: \`${role}\` (${subModel})`;
    } else if (toolName === 'swarm') {
      const act = payload.toolCall?.args?.action || '';
      const name = payload.toolCall?.args?.name || '';
      if (act === 'add' || act === 'model') {
        subagentNote = `Swarm ${act}: \`${name}\``;
      }
    }
  } else if (tail.phase) {
    phase = tail.phase;
  }

  const nextConv = {
    ...prevConv,
    isRunning: event !== 'Stop',
    model: resolvedRawModel || prevConv.model || '',
    baseModel: ident?.baseModel || prevConv.baseModel || '',
    effort: ident?.effortLabel || prevConv.effort || '',
    phase,
    lastEvent: event,
    lastTool:
      event === 'PostToolUse'
        ? String(payload.toolCall?.name || '')
        : prevConv.lastTool || '',
    updatedAtMs: Date.now(),
  };

  let response = {};
  const bannerMode = settings.inlineBannerMode;

  if (bannerMode !== 'off' && ident && (event === 'PreInvocation' || event === 'PostInvocation')) {
    const signature = `${ident.baseModel}|${ident.effortLabel}|${phase}`;
    const shouldAnnounceOnPre =
      event === 'PreInvocation' &&
      !isGenericHookModel &&
      (bannerMode === 'every_step' || prevConv.lastAnnouncedSig !== signature);
    const shouldAnnounceOnPost =
      event === 'PostInvocation' &&
      prevConv.deferredAnnouncement === true &&
      prevConv.lastAnnouncedSig !== signature;

    if (event === 'PreInvocation' && isGenericHookModel) {
      nextConv.deferredAnnouncement = true;
    }

    if (shouldAnnounceOnPre || shouldAnnounceOnPost) {
      nextConv.lastAnnouncedSig = signature;
      nextConv.deferredAnnouncement = false;
      const markdown = formatInlineBanner({
        phase,
        ident,
        contextTokens: tail.contextTokens,
        handoffNote,
        subagentNote,
      });
      response = {
        injectSteps: [
          {
            systemMessage: {
              systemMessage: '',
              metadata: {
                user_markdown: markdown,
              },
            },
          },
        ],
      };
    }
  }

  // Prune old entries to keep live-state.json compact
  liveStore.conversations[cid] = nextConv;
  const entries = Object.entries(liveStore.conversations);
  if (entries.length > 40) {
    entries.sort((a, b) => Number(b[1]?.updatedAtMs || 0) - Number(a[1]?.updatedAtMs || 0));
    liveStore.conversations = Object.fromEntries(entries.slice(0, 40));
  }

  writeJsonAtomic(paths.liveStateFile, liveStore);
  return response;
}

async function main() {
  try {
    const raw = await readStdin();
    const payload = raw.trim() ? JSON.parse(raw) : null;
    const out = await processHookPayload(payload);
    process.stdout.write(JSON.stringify(out));
  } catch {
    process.stdout.write('{}');
  }
}

function isDirectEntrypoint(metaUrl) {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(metaUrl));
  } catch {
    return false;
  }
}

if (isDirectEntrypoint(import.meta.url)) {
  void main();
}
