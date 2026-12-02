import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';
import type { TelemetrySettings, TelemetrySnapshot } from '../types';

declare global {
  interface Window {
    sidecar?: {
      conversationId?: string | null;
      fetch: (url: string, options?: RequestInit) => Promise<Response>;
      agent?: {
        sendMessage: (message: string, convId?: string) => Promise<unknown>;
      };
      ui?: {
        toggleConversation: (conversationId: string, options?: Record<string, unknown>) => void;
      };
    };
  }
}

export type SurfaceMode = 'sidecar' | 'mcp' | 'browser';

export interface TelemetryClient {
  mode: SurfaceMode;
  canSendCompact: boolean;
  canSwitchConversationTab: boolean;
  initialConversationId: string;
  fetchSnapshot: (params: {
    conversationId?: string;
    agentId?: string;
    sinceRev?: number;
    waitMs?: number;
    force?: boolean;
  }) => Promise<TelemetrySnapshot | null>;
  updateSettings: (patch: Partial<TelemetrySettings>) => Promise<TelemetrySettings>;
  resetSettings: () => Promise<TelemetrySettings>;
  triggerCompact: (conversationId: string) => Promise<void>;
  openConversation: (conversationId: string) => void;
  openExternal: (url: string) => void;
  subscribePush: (cb: (snap: TelemetrySnapshot) => void) => () => void;
  dispose: () => void;
}

export async function createTelemetryClient(): Promise<TelemetryClient> {
  if (typeof window !== 'undefined' && window.sidecar) {
    const sc = window.sidecar;
    return {
      mode: 'sidecar',
      canSendCompact: Boolean(sc.agent?.sendMessage),
      canSwitchConversationTab: Boolean(sc.ui?.toggleConversation),
      initialConversationId: sc.conversationId || '',
      async fetchSnapshot({ conversationId = '', agentId = '', sinceRev = 0, waitMs = 0, force = false }) {
        const qs = new URLSearchParams();
        if (conversationId) qs.set('conversationId', conversationId);
        if (agentId) qs.set('agentId', agentId);
        if (sinceRev > 0) qs.set('sinceRev', String(sinceRev));
        if (waitMs > 0) qs.set('waitMs', String(waitMs));
        if (force) qs.set('force', '1');
        const res = await sc.fetch(`/api/telemetry?${qs.toString()}`, { method: 'GET' });
        if (!res.ok) return null;
        return (await res.json()) as TelemetrySnapshot;
      },
      async updateSettings(patch) {
        const res = await sc.fetch('/api/settings', {
          method: 'POST',
          body: JSON.stringify(patch),
        });
        return (await res.json()) as TelemetrySettings;
      },
      async resetSettings() {
        const res = await sc.fetch('/api/settings/reset', { method: 'POST', body: '{}' });
        return (await res.json()) as TelemetrySettings;
      },
      async triggerCompact(conversationId) {
        if (sc.agent?.sendMessage) {
          await sc.agent.sendMessage('/compact', conversationId);
        }
      },
      openConversation(conversationId) {
        sc.ui?.toggleConversation(conversationId);
      },
      openExternal(url) {
        if (url) window.open(url, '_blank', 'noopener,noreferrer');
      },
      subscribePush() {
        return () => {};
      },
      dispose() {},
    };
  }

  const isIframe = typeof window !== 'undefined' && window.parent && window.parent !== window;
  if (isIframe) {
    const app = new App({ name: 'APEC Telemetry', version: '0.1.4' }, {});
    const listeners = new Set<(snap: TelemetrySnapshot) => void>();

    app.ontoolresult = (result) => {
      const sc = result?.structuredContent as TelemetrySnapshot | undefined;
      if (sc && typeof sc === 'object' && 'orchestrator' in sc) {
        for (const fn of listeners) fn(sc);
      }
    };
    app.onhostcontextchanged = (ctx) => {
      if (ctx.theme) applyDocumentTheme(ctx.theme);
      if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
    };

    try {
      await app.connect();
      const ctx = app.getHostContext();
      if (ctx?.theme) applyDocumentTheme(ctx.theme);
      if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
    } catch {
      // fallback safely if opened in generic preview iframe
    }

    const caps = app.getHostCapabilities();
    return {
      mode: 'mcp',
      canSendCompact: Boolean(caps?.message),
      canSwitchConversationTab: false,
      initialConversationId: '',
      async fetchSnapshot({ conversationId = '', agentId = '', force = false }) {
        try {
          const res = await app.callServerTool({
            name: 'apec_get_telemetry',
            arguments: { conversationId, agentId, forceQuota: force },
          });
          return (res?.structuredContent as unknown as TelemetrySnapshot) || null;
        } catch {
          return null;
        }
      },
      async updateSettings(patch) {
        const res = await app.callServerTool({
          name: 'apec_update_settings',
          arguments: patch as Record<string, unknown>,
        });
        return res?.structuredContent as unknown as TelemetrySettings;
      },
      async resetSettings() {
        const res = await app.callServerTool({
          name: 'apec_update_settings',
          arguments: { reset: true },
        });
        return res?.structuredContent as unknown as TelemetrySettings;
      },
      async triggerCompact() {
        await app.sendMessage({
          role: 'user',
          content: [{ type: 'text', text: '/compact' }],
        });
      },
      openConversation() {},
      openExternal(url) {
        if (!url) return;
        try {
          void app.openLink({ url }).catch(() => {});
        } catch {
          // ignore openLink errors
        }
      },
      subscribePush(cb) {
        listeners.add(cb);
        return () => listeners.delete(cb);
      },
      dispose() {
        listeners.clear();
      },
    };
  }

  return {
    mode: 'browser',
    canSendCompact: false,
    canSwitchConversationTab: false,
    initialConversationId: '',
    async fetchSnapshot({ conversationId = '', agentId = '', sinceRev = 0, waitMs = 0, force = false }) {
      const qs = new URLSearchParams();
      if (conversationId) qs.set('conversationId', conversationId);
      if (agentId) qs.set('agentId', agentId);
      if (sinceRev > 0) qs.set('sinceRev', String(sinceRev));
      if (waitMs > 0) qs.set('waitMs', String(waitMs));
      if (force) qs.set('force', '1');
      const res = await fetch(`/api/telemetry?${qs.toString()}`);
      if (!res.ok) return null;
      return (await res.json()) as TelemetrySnapshot;
    },
    async updateSettings(patch) {
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      return (await res.json()) as TelemetrySettings;
    },
    async resetSettings() {
      const res = await fetch('/api/settings/reset', { method: 'POST', body: '{}' });
      return (await res.json()) as TelemetrySettings;
    },
    async triggerCompact() {},
    openConversation() {},
    openExternal(url) {
      if (url) window.open(url, '_blank', 'noopener,noreferrer');
    },
    subscribePush() {
      return () => {};
    },
    dispose() {},
  };
}
