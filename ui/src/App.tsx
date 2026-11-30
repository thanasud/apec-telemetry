import { useCallback, useEffect, useRef, useState } from 'react';
import { createTelemetryClient, type TelemetryClient } from './lib/transport';
import type { TelemetrySettings, TelemetrySnapshot } from './types';
import { tr } from './i18n';
import { TopBar } from './components/TopBar';
import { phaseCssVar, RunningNow } from './components/RunningNow';
import { ContextSection } from './components/ContextSection';
import { AgentsSection } from './components/AgentsSection';
import { QuotaSection } from './components/QuotaSection';
import { MetricsSection } from './components/MetricsSection';
import { HistoryView } from './components/HistoryView';
import { SettingsDrawer } from './components/SettingsDrawer';
import { UpdateNotice } from './components/UpdateNotice';

type ViewMode = 'main' | 'history';

export function App() {
  const [client, setClient] = useState<TelemetryClient | null>(null);
  const [snapshot, setSnapshot] = useState<TelemetrySnapshot | null>(null);
  const [inspectedAgentId, setInspectedAgentId] = useState('main');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [view, setView] = useState<ViewMode>('main');

  const boundConvRef = useRef('');
  const inspectedAgentRef = useRef(inspectedAgentId);
  inspectedAgentRef.current = inspectedAgentId;

  useEffect(() => {
    let cancelled = false;
    let unsub = () => {};
    let activeClient: TelemetryClient | null = null;

    createTelemetryClient().then(async (c) => {
      if (cancelled) {
        c.dispose();
        return;
      }
      activeClient = c;
      setClient(c);
      boundConvRef.current = c.initialConversationId || '';
      unsub = c.subscribePush((pushed) => setSnapshot(pushed));
      const initial = await c.fetchSnapshot({
        conversationId: boundConvRef.current,
        agentId: inspectedAgentRef.current,
      });
      if (!cancelled && initial) {
        setSnapshot(initial);
      }
    });

    return () => {
      cancelled = true;
      unsub();
      activeClient?.dispose();
    };
  }, []);

  useEffect(() => {
    if (!client) return;
    let stopped = false;
    let currentRev = snapshot?.revision || 0;

    async function loop() {
      while (!stopped && client) {
        try {
          const next = await client.fetchSnapshot({
            conversationId: boundConvRef.current,
            agentId: inspectedAgentRef.current,
            sinceRev: client.mode === 'mcp' ? 0 : currentRev,
            waitMs: client.mode === 'mcp' ? 0 : 2500,
          });
          if (!stopped && next) {
            currentRev = next.revision;
            setSnapshot(next);
          }
        } catch {
          // retry cleanly after short delay
        }
        await new Promise((r) => setTimeout(r, client.mode === 'mcp' ? 1800 : 120));
      }
    }
    void loop();
    return () => {
      stopped = true;
    };
  }, [client]);

  const refreshNow = useCallback(
    async (agentId = inspectedAgentId, force = false) => {
      if (!client) return;
      const next = await client.fetchSnapshot({
        conversationId: boundConvRef.current,
        agentId,
        force,
      });
      if (next) setSnapshot(next);
    },
    [client, inspectedAgentId]
  );

  const handleUpdateSettings = async (patch: Partial<TelemetrySettings>) => {
    if (!client) return;
    const nextSettings = await client.updateSettings(patch);
    setSnapshot((prev) => (prev ? { ...prev, settings: nextSettings } : prev));
  };

  const handleResetSettings = async () => {
    if (!client) return;
    const nextSettings = await client.resetSettings();
    setSnapshot((prev) => (prev ? { ...prev, settings: nextSettings } : prev));
  };

  const lang = snapshot?.settings?.language || 'en';

  if (!snapshot) {
    return (
      <main className="app-shell">
        <section className="section">
          <div className="empty-note">{tr(lang, 'loadingTelemetry')}</div>
        </section>
      </main>
    );
  }

  const activeCid = snapshot.activeConversation?.conversationId || boundConvRef.current;

  return (
    <main className="app-shell">
      <TopBar
        lang={lang}
        isRunning={Boolean(snapshot.activeConversation?.isRunning)}
        settingsOpen={settingsOpen}
        onRefresh={() => void refreshNow(inspectedAgentId, true)}
        onOpenSettings={() => setSettingsOpen((v) => !v)}
        onToggleLang={() => void handleUpdateSettings({ language: lang === 'th' ? 'en' : 'th' })}
      />

      {settingsOpen && (
        <SettingsDrawer
          lang={lang}
          settings={snapshot.settings}
          onUpdate={(patch) => void handleUpdateSettings(patch)}
          onReset={() => void handleResetSettings()}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {view === 'history' ? (
        <HistoryView
          lang={lang}
          orchestrator={snapshot.orchestrator}
          context={snapshot.context}
          onBack={() => setView('main')}
          onInspectAgent={(aid) => {
            setInspectedAgentId(aid);
            void refreshNow(aid);
          }}
          onOpenChat={
            client?.canSwitchConversationTab ? (cid) => client.openConversation(cid) : undefined
          }
        />
      ) : (
        <>
          <UpdateNotice
            lang={lang}
            update={snapshot.update}
            onOpenExternal={(url) => client?.openExternal(url)}
          />

          <RunningNow
            lang={lang}
            live={snapshot.orchestrator.liveStatus}
            isRunning={Boolean(snapshot.activeConversation?.isRunning)}
          />

          <ContextSection
            lang={lang}
            data={snapshot.context}
            canSendCompact={Boolean(client?.canSendCompact)}
            inspectedAgentId={inspectedAgentId}
            hasConversation={Boolean(snapshot.activeConversation)}
            isLive={Boolean(snapshot.activeConversation?.isRunning)}
            phaseColor={phaseCssVar(snapshot.orchestrator.liveStatus.activePhase)}
            onCompact={() => {
              if (client && activeCid) void client.triggerCompact(activeCid);
            }}
            onBackToMain={() => {
              setInspectedAgentId('main');
              void refreshNow('main');
            }}
          />

          <AgentsSection
            lang={lang}
            agents={snapshot.orchestrator.subagents}
            inspectedAgentId={inspectedAgentId}
            onInspect={(aid) => {
              setInspectedAgentId(aid);
              void refreshNow(aid);
            }}
            onOpenChat={
              client?.canSwitchConversationTab ? (cid) => client.openConversation(cid) : undefined
            }
          />

          <QuotaSection
            lang={lang}
            pools={snapshot.quotas}
            session={snapshot.session}
            mode={snapshot.settings.quotaDisplayMode}
            lsConnected={snapshot.lsConnected}
            onOpenHistory={() => setView('history')}
          />

          {activeCid && <MetricsSection lang={lang} orchestrator={snapshot.orchestrator} />}
        </>
      )}
    </main>
  );
}
