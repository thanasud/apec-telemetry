import { existsSync, watch } from 'node:fs';
import { join } from 'node:path';
import { PLUGIN_ROOT, readJsonSafe, resolveApecPaths } from './paths.mjs';
import { loadSettings, resetSettings, saveSettings } from './settings.mjs';
import { createLsClient } from './ls-client.mjs';
import { createQuotaCollector } from './quota-collector.mjs';
import { listLocalTranscripts, mergeTrajectoryData, parseTranscriptFile } from './transcript-analyzer.mjs';
import { analyzeOrchestrator } from './orchestrator-tracker.mjs';
import { buildContextBreakdown, scanDeferredResources } from './context-inspector.mjs';
import { isLiveFresh, quotaWindowState, rereadCostState } from './alerts.mjs';
import { forecastQuotaRunOut } from './forecast.mjs';
import { createQuotaHistory } from './quota-history.mjs';
import { createUpdateChecker } from './update-check.mjs';

export function createTelemetryService(options = {}) {
  const paths = options.paths || resolveApecPaths();
  const lsClient = options.lsClient || createLsClient({ daemonDir: paths.daemonDir });
  const fetchQuotas = createQuotaCollector(lsClient);
  const quotaHistory = createQuotaHistory(paths.quotaHistoryFile);
  const pluginMeta = readJsonSafe(join(PLUGIN_ROOT, 'plugin.json'), null);

  let revision = 1;
  const waiters = new Set();
  let watchedTranscriptPath = '';
  let transcriptWatcher = null;
  let liveStateWatcher = null;
  let debounceTimer = null;

  function bumpRevision() {
    revision += 1;
    for (const resolveWaiter of waiters) {
      resolveWaiter(revision);
    }
    waiters.clear();
  }

  const updateChecker = createUpdateChecker({
    currentVersion: pluginMeta?.version || '0.0.0',
    cacheFile: paths.updateCheckFile,
    onChange: bumpRevision,
  });

  function scheduleBump() {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      bumpRevision();
    }, 80);
    debounceTimer.unref?.();
  }

  function ensureLiveStateWatcher() {
    if (liveStateWatcher) return;
    try {
      if (existsSync(paths.pluginDataDir)) {
        liveStateWatcher = watch(paths.pluginDataDir, (_ev, filename) => {
          if (!filename || filename === 'live-state.json' || filename === 'settings.json') {
            scheduleBump();
          }
        });
        liveStateWatcher.unref?.();
      }
    } catch {
      // ignore watch unsupported
    }
  }

  function ensureTranscriptWatcher(transcriptPath) {
    if (!transcriptPath || transcriptPath === watchedTranscriptPath) return;
    if (transcriptWatcher) {
      try {
        transcriptWatcher.close();
      } catch {
        // ignore
      }
      transcriptWatcher = null;
    }
    watchedTranscriptPath = transcriptPath;
    try {
      if (existsSync(transcriptPath)) {
        transcriptWatcher = watch(transcriptPath, () => {
          scheduleBump();
        });
        transcriptWatcher.unref?.();
      }
    } catch {
      // ignore
    }
  }

  async function waitForNextRevision(sinceRev, timeoutMs = 2500) {
    const targetRev = Number(sinceRev || 0);
    if (!targetRev || targetRev !== revision) {
      return revision;
    }
    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        waiters.delete(onBump);
        clearTimeout(timer);
        resolve(revision);
      };
      const onBump = () => finish();
      const timer = setTimeout(finish, Math.max(200, Math.min(10_000, Number(timeoutMs) || 2500)));
      timer.unref?.();
      waiters.add(onBump);
    });
  }

  async function getSnapshot({
    conversationId = '',
    agentId = '',
    forceQuota = false,
    workspacePaths = [],
  } = {}) {
    ensureLiveStateWatcher();
    const settings = loadSettings(paths.pluginDataDir);
    const updateCheckEnabled =
      Boolean(settings.checkForUpdates) && process.env.APEC_DISABLE_UPDATE_CHECK !== '1';
    void updateChecker.refreshIfDue(updateCheckEnabled);
    const liveStore = readJsonSafe(paths.liveStateFile, { conversations: {} });
    const localTranscripts = listLocalTranscripts(paths.brainDir);

    const nowMs = Date.now();
    const [quotaState, lsAllTraj] = await Promise.all([
      fetchQuotas({ force: Boolean(forceQuota) }),
      lsClient.callLsService('GetAllCascadeTrajectories', {}, 2000),
    ]);
    quotaHistory.record(quotaState.pools, nowMs);

    const quotas = (quotaState.pools || []).map((pool) => {
      let fiveHour = pool.fiveHour || null;
      if (fiveHour) {
        const fc = forecastQuotaRunOut(quotaHistory.samples(pool.poolKey), nowMs, fiveHour.resetInSec);
        fiveHour = {
          ...fiveHour,
          runOutInSec: fc.runOutInSec,
          state: quotaWindowState(fiveHour.remainingPct, fc.beforeReset),
        };
      }
      let weekly = pool.weekly || null;
      if (weekly) {
        weekly = {
          ...weekly,
          state: quotaWindowState(weekly.remainingPct, false),
        };
      }
      return {
        ...pool,
        fiveHour,
        weekly,
      };
    });

    const summariesObj = lsAllTraj?.trajectorySummaries || {};
    const convCandidates = new Map();

    for (const item of localTranscripts) {
      const liveInfo = liveStore?.conversations?.[item.conversationId] || null;
      const lsSum = summariesObj[item.conversationId] || null;
      convCandidates.set(item.conversationId, {
        conversationId: item.conversationId,
        transcriptPath: item.transcriptPath,
        title: lsSum?.annotations?.title || lsSum?.summary || '',
        isRunning: Boolean(
          isLiveFresh(liveInfo?.isRunning, liveInfo?.updatedAtMs, nowMs) ||
            lsSum?.status === 'CASCADE_RUN_STATUS_RUNNING'
        ),
        updatedAtMs: Math.max(item.mtimeMs, liveInfo?.updatedAtMs || 0),
        parentConversationId: String(lsSum?.trajectoryMetadata?.parentConversationId || '').toLowerCase(),
      });
    }

    const convList = Array.from(convCandidates.values())
      .filter((c) => !c.parentConversationId)
      .sort((a, b) => Number(b.isRunning) - Number(a.isRunning) || b.updatedAtMs - a.updatedAtMs)
      .slice(0, 25);

    const requestedCid = String(conversationId || '').trim().toLowerCase();
    let targetCid = requestedCid;
    if (!targetCid || !convCandidates.has(targetCid)) {
      const activeRunning = convList.find((c) => c.isRunning);
      targetCid = activeRunning?.conversationId || convList[0]?.conversationId || '';
    }

    // Build dynamic model map from LS clientModelConfigs
    const dynamicModels = new Map();
    for (const cfg of quotaState.clientModelConfigs || []) {
      const k = cfg?.modelOrAlias?.model;
      if (k) {
        dynamicModels.set(k, {
          modelId: cfg.modelId || k,
          label: cfg.label || cfg.modelId || k,
        });
      }
    }

    let orchestrator = analyzeOrchestrator([], { dynamicModels, nowMs });
    let context = buildContextBreakdown({ settings });
    let activeConversation = null;

    if (targetCid) {
      const targetMeta = convCandidates.get(targetCid);
      if (targetMeta?.transcriptPath) {
        ensureTranscriptWatcher(targetMeta.transcriptPath);
      }
      const rawTranscript = parseTranscriptFile(targetMeta?.transcriptPath || '');
      const trajRes = await lsClient.callLsService('GetCascadeTrajectory', { cascadeId: targetCid }, 2500);
      const merged = mergeTrajectoryData(rawTranscript, trajRes);

      let parentTitle = '';
      const parentCid = targetMeta?.parentConversationId;
      if (parentCid) {
        const parentMeta = convCandidates.get(parentCid);
        const parentSum = summariesObj[parentCid];
        parentTitle =
          parentMeta?.title ||
          parentSum?.annotations?.title ||
          parentSum?.summary ||
          (parentMeta?.transcriptPath ? parseTranscriptFile(parentMeta.transcriptPath).title : '') ||
          '';
      }

      // Load subagent snapshots for any referenced subagent conversations
      const subagentSnapshots = [];
      for (const ref of merged.subagentRefs || []) {
        const subMeta = convCandidates.get(ref.conversationId) || {
          transcriptPath: join(paths.brainDir, ref.conversationId, '.system_generated', 'logs', 'transcript.jsonl'),
        };
        if (existsSync(subMeta.transcriptPath)) {
          const subParsed = parseTranscriptFile(subMeta.transcriptPath);
          const subOrch = analyzeOrchestrator(subParsed.steps, { dynamicModels, nowMs });
          const subCtx = buildContextBreakdown({ steps: subParsed.steps, settings });
          const subLive = liveStore?.conversations?.[ref.conversationId];
          subagentSnapshots.push({
            conversationId: ref.conversationId,
            role: ref.role,
            typeName: ref.typeName,
            activeModel: subOrch.liveStatus.activeModel,
            activeEffort: subOrch.liveStatus.activeEffort,
            isRunning: isLiveFresh(subLive?.isRunning, subLive?.updatedAtMs, nowMs),
            lastActivityMs: subLive?.updatedAtMs ?? null,
            contextUsedPct: subCtx.usedPct,
            totalTokens: subOrch.metrics.totalTokens,
            calls: subOrch.metrics.totalCalls,
            _parsedSteps: subParsed.steps,
          });
        }
      }

      const liveConvState = liveStore?.conversations?.[targetCid] || null;
      orchestrator = analyzeOrchestrator(merged.steps, {
        plannerConfig: merged.plannerConfig,
        liveState: liveConvState,
        subagentSnapshots,
        dynamicModels,
        summaryModelLabel: targetMeta?.isRunning ? 'Orchestrator' : '',
        nowMs,
        parentTitle,
      });

      const deferredResources = scanDeferredResources({
        mcpDir: paths.mcpDir,
        configDir: paths.configDir,
        workspacePaths,
      });

      // Allow inspecting either main conversation or a selected subagent's own context window
      const inspectedSubagent =
        agentId && agentId !== 'main'
          ? subagentSnapshots.find((s) => s.conversationId === agentId.toLowerCase())
          : null;

      context = buildContextBreakdown({
        steps: inspectedSubagent ? inspectedSubagent._parsedSteps : merged.steps,
        latestTokenBreakdown: inspectedSubagent ? null : merged.latestTokenBreakdown,
        maxContextTokens: inspectedSubagent ? 0 : merged.maxContextTokens,
        deferredResources,
        settings,
      });

      // The Language Server's own RUNNING status also counts (covers long tool steps with no hook events).
      orchestrator.liveStatus.isRunning = orchestrator.liveStatus.isRunning || Boolean(targetMeta?.isRunning);

      activeConversation = {
        conversationId: targetCid,
        title: targetMeta?.title || merged.title || targetCid.slice(0, 8),
        isRunning: orchestrator.liveStatus.isRunning,
        inspectedAgentId: inspectedSubagent ? inspectedSubagent.conversationId : 'main',
        stepCount: merged.steps.length,
      };
    }

    // Hydrate titles for conversation dropdown cleanly
    const conversations = convList.map((c) => {
      const title = c.title || parseTranscriptFile(c.transcriptPath).title || c.conversationId.slice(0, 8);
      return {
        conversationId: c.conversationId,
        title,
        isRunning: c.isRunning,
        updatedAtMs: c.updatedAtMs,
      };
    });

    const switches = orchestrator.coldCacheTax?.handoffCount ?? 0;
    const rereadUsd = orchestrator.coldCacheTax?.estimatedTaxUsd ?? 0;
    const totalCostUsd = orchestrator.metrics?.totalCostUsd ?? null;
    const session = {
      switches,
      rereadUsd,
      totalCostUsd,
      rereadState: rereadCostState(rereadUsd, totalCostUsd ?? 0),
    };

    return {
      revision,
      timestamp: nowMs,
      userEmail: quotaState.userEmail || '',
      lsConnected: Boolean(lsClient.getEndpoint(false)),
      activeConversation,
      conversations,
      quotas,
      session,
      orchestrator,
      context,
      settings,
      update: updateCheckEnabled ? updateChecker.status() : null,
    };
  }

  return {
    paths,
    getRevision: () => revision,
    bumpRevision,
    waitForNextRevision,
    getSnapshot,
    updateSettings(patch) {
      const next = saveSettings(paths.pluginDataDir, patch);
      bumpRevision();
      return next;
    },
    resetSettings() {
      const next = resetSettings(paths.pluginDataDir);
      bumpRevision();
      return next;
    },
    close() {
      if (transcriptWatcher) transcriptWatcher.close();
      if (liveStateWatcher) liveStateWatcher.close();
    },
  };
}
