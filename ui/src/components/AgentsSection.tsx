import type { LanguageCode, SubagentSummary } from '../types';
import { tr } from '../i18n';
import { formatElapsedSince } from '../lib/format';
import { ArrowUpRightIcon, InfoIcon } from './icons';
import { InfoTip } from './InfoTip';

interface AgentsSectionProps {
  lang: LanguageCode;
  agents: SubagentSummary[];
  onInspect: (conversationId: string) => void;
  onOpenChat?: (conversationId: string) => void;
  inspectedAgentId?: string;
}

function dotClass(state: SubagentSummary['state']): string {
  switch (state) {
    case 'stalled':
      return 'agent-dot is-stalled';
    case 'done':
      return 'agent-dot is-done';
    case 'unknown':
      return 'agent-dot is-unknown';
    default:
      return 'agent-dot';
  }
}

function formatAgentStatus(lang: LanguageCode, agent: SubagentSummary): string {
  const ago =
    agent.lastActivityMs && agent.lastActivityMs > 0
      ? formatElapsedSince(agent.lastActivityMs)
      : '';

  switch (agent.state) {
    case 'running':
      return ago ? tr(lang, 'agentRunningElapsed', { ago }) : tr(lang, 'agentRunning');
    case 'stalled':
      return tr(lang, 'agentNoReply', { ago: ago || '2m+' });
    case 'done':
      return tr(lang, 'agentDone');
    default:
      return tr(lang, 'agentUnknown');
  }
}

export function AgentsSection({
  lang,
  agents,
  onInspect,
  onOpenChat,
  inspectedAgentId = 'main',
}: AgentsSectionProps) {
  if (agents.length === 0) return null;

  return (
    <section className="section">
      <div className="section-head">
        <h2 className="cap" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          {tr(lang, 'agentsWorkingTitle')}
          <InfoTip text={tr(lang, 'tipSubagents')} dotted={false}>
            <InfoIcon size={12} />
          </InfoTip>
        </h2>
        <span className="cap num">{tr(lang, 'subagentCount', { n: agents.length })}</span>
      </div>

      {agents.map((agent, idx) => {
        const cid = agent.conversationId;
        const isInspected = Boolean(cid && inspectedAgentId === cid);
        const statusText = formatAgentStatus(lang, agent);
        const taskText = agent.task || agent.role;
        const titleLine = `${agent.model} · ${agent.effort}`;

        const inner = (
          <>
            <i className={dotClass(agent.state)} aria-hidden="true" />
            <span className="agent-model">{titleLine}</span>
            <span
              className={`agent-status num ${agent.state === 'stalled' ? 'is-stalled' : ''}`}
            >
              {statusText}
            </span>
            {taskText ? <span className="agent-task">{taskText}</span> : null}
          </>
        );

        return (
          <div
            key={cid ?? `${agent.role}-${idx}`}
            className={`agent-row ${isInspected ? 'is-inspected' : ''}`}
          >
            {cid ? (
              <button
                type="button"
                className="agent-row-btn"
                onClick={() => onInspect(cid)}
              >
                {inner}
              </button>
            ) : (
              inner
            )}

            {cid && onOpenChat && (
              <div className="agent-actions">
                <button
                  type="button"
                  className="text-link"
                  onClick={() => onOpenChat(cid)}
                >
                  {tr(lang, 'openChat')}
                  <ArrowUpRightIcon size={11} />
                </button>
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}
