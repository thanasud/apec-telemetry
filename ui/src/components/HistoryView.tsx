import { useState } from 'react';
import type {
  AccordionItem,
  ContextTelemetry,
  LanguageCode,
  OrchestratorTelemetry,
} from '../types';
import { tr } from '../i18n';
import { formatCostUsd, formatTokens } from '../lib/format';
import { InfoTip } from './InfoTip';
import { ArrowUpRightIcon, BackIcon, ChevronIcon, InfoIcon } from './icons';

interface HistoryViewProps {
  lang: LanguageCode;
  orchestrator: OrchestratorTelemetry;
  context: ContextTelemetry;
  onBack: () => void;
  onInspectAgent: (agentId: string) => void;
  onOpenChat?: (conversationId: string) => void;
}

function phaseColor(phase: string): string {
  switch (phase) {
    case 'plan':
      return 'var(--phase-plan)';
    case 'execute':
      return 'var(--phase-execute)';
    case 'review':
      return 'var(--phase-review)';
    default:
      return 'var(--phase-direct)';
  }
}

function phaseShortLabel(lang: LanguageCode, phase: string): string {
  switch (phase) {
    case 'plan':
      return tr(lang, 'phasePlan');
    case 'execute':
      return tr(lang, 'phaseExecute');
    case 'review':
      return tr(lang, 'phaseReview');
    default:
      return tr(lang, 'phaseDirect');
  }
}

function DeferredResourceList({
  title,
  count,
  items,
  placeholder,
  emptyText,
  defaultOpen = false,
}: {
  title: string;
  count: number;
  items: AccordionItem[];
  placeholder: string;
  emptyText: string;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [query, setQuery] = useState('');

  const filtered = query.trim()
    ? items.filter((it) => it.name.toLowerCase().includes(query.trim().toLowerCase()))
    : items;

  return (
    <div style={{ borderTop: '1px solid var(--rule)', padding: '6px 0' }}>
      <button
        type="button"
        className="disclosure-btn"
        style={{ width: '100%', justifyContent: 'space-between', marginTop: 0 }}
        aria-expanded={count > 0 ? open : undefined}
        disabled={count === 0}
        onClick={() => setOpen((v) => !v)}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: count > 0 ? 'var(--ink)' : 'var(--ink-2)' }}>
          {count > 0 && <ChevronIcon size={12} open={open} />}
          {title}
        </span>
        <span className="num fact-muted">{count}</span>
      </button>

      {open && count > 0 && (
        <div style={{ paddingTop: 4 }}>
          {items.length > 6 && (
            <input
              type="text"
              className="filter-input"
              aria-label={`${title}: ${placeholder}`}
              placeholder={placeholder}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          )}
          {filtered.length === 0 ? (
            <div className="empty-note">{emptyText}</div>
          ) : (
            <div style={{ maxHeight: 220, overflowY: 'auto' }}>
              {filtered.slice(0, 100).map((it, idx) => (
                <div key={`${it.name}-${idx}`} className="table-row">
                  <span className="table-row-main">{it.name}</span>
                  <span className="table-row-right num">{formatTokens(it.tokens)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function HistoryView({
  lang,
  orchestrator,
  context,
  onBack,
  onInspectAgent,
  onOpenChat,
}: HistoryViewProps) {
  const { metrics, coldCacheTax, modelSplit, phases, subagents } = orchestrator;

  return (
    <div>
      <div className="history-subhead">
        <button type="button" className="back-btn" onClick={onBack}>
          <BackIcon size={14} />
          {tr(lang, 'backLabel')}
        </button>
        <h2 className="cap">{tr(lang, 'historyTitle')}</h2>
      </div>

      {/* Metrics & Cost */}
      <section className="section">
        <div className="section-head">
          <h3 className="cap">{tr(lang, 'sessionMetricsTitle')}</h3>
          <span className="cap num">{orchestrator.selectedLabel}</span>
        </div>

        <div className="kv-grid">
          <div className="kv-item">
            <span className="cap" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              {tr(lang, 'estCost')}
              <InfoTip text={tr(lang, 'tipEstCost')}>
                <InfoIcon size={11} />
              </InfoTip>
            </span>
            <span className="kv-val num">{formatCostUsd(metrics.totalCostUsd)}</span>
          </div>

          <div className="kv-item">
            <span className="cap" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              {tr(lang, 'cacheHit')}
              <InfoTip text={tr(lang, 'tipCacheHit')}>
                <InfoIcon size={11} />
              </InfoTip>
            </span>
            <span className="kv-val num">{metrics.sessionCacheHitPct}%</span>
          </div>

          <div className="kv-item">
            <span className="cap" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              {tr(lang, 'avgTps')}
              <InfoTip text={tr(lang, 'tipAvgTps')}>
                <InfoIcon size={11} />
              </InfoTip>
            </span>
            <span className="kv-val num">
              {metrics.avgTokPerSec ? `${metrics.avgTokPerSec} t/s` : '—'}
            </span>
          </div>

          <div className="kv-item">
            <span className="cap" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              {tr(lang, 'avgTtft')}
              <InfoTip text={tr(lang, 'tipAvgTtft')}>
                <InfoIcon size={11} />
              </InfoTip>
            </span>
            <span className="kv-val num">
              {metrics.avgTtftSec !== null ? `${metrics.avgTtftSec}s` : '—'}
            </span>
          </div>

          <div className="kv-item">
            <span className="cap" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              {tr(lang, 'thinkingRatio')}
              <InfoTip text={tr(lang, 'tipThinkingRatio')}>
                <InfoIcon size={11} />
              </InfoTip>
            </span>
            <span className="kv-val num">
              {metrics.thinkingRatioPct}% ({formatTokens(metrics.thinkingTokens)})
            </span>
          </div>

          <div className="kv-item">
            <span className="cap">{tr(lang, 'workSplit')}</span>
            <span className="kv-val num">
              {metrics.totalCalls} {tr(lang, 'callsWord')} · {formatTokens(metrics.totalTokens)}
            </span>
          </div>
        </div>

        {modelSplit.length > 0 && (
          <div style={{ marginTop: 8 }}>
            {modelSplit.map((m) => (
              <div key={`${m.model}-${m.effort}`} className="table-row">
                <span className="table-row-main">
                  <strong>{m.model}</strong> · {m.effortLabel}
                </span>
                <span className="table-row-right num">
                  {m.calls}× ({m.callSharePct}%) · {formatCostUsd(m.costUsd)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Handoff timeline */}
      <section className="section">
        <div className="section-head">
          <h3 className="cap" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            {tr(lang, 'timeline')}
            <InfoTip text={tr(lang, 'tipTimeline')}>
              <InfoIcon size={11} />
            </InfoTip>
          </h3>
          <span className="cap num">{phases.length}</span>
        </div>

        {phases.length === 0 ? (
          <div className="empty-note">{tr(lang, 'noPhases')}</div>
        ) : (
          // Newest first: the current segment is what people look for.
          phases.map((p, idx) => ({ p, n: idx + 1 })).reverse().map(({ p, n }) => (
            <div key={p.id} className="table-row">
              <div className="table-row-main">
                <div>
                  <span className="fact-muted num">{n}. </span>
                  <span className="phase-tag" style={{ color: phaseColor(p.phase) }}>
                    {phaseShortLabel(lang, p.phase)}
                  </span>{' '}
                  <strong>{p.model}</strong> · {p.effortLabel}
                </div>
                {p.handoffNote && (
                  <div className="fact-muted" style={{ fontSize: 12, marginTop: 2 }}>
                    {p.handoffNote}
                  </div>
                )}
              </div>
              <div className="table-row-right num">
                <div>
                  S{p.startStep}–{p.endStep} ({p.calls}×)
                </div>
                <div>{formatTokens(p.totalTokens)}</div>
              </div>
            </div>
          ))
        )}
      </section>

      {/* Cold-cache events */}
      <section className="section">
        <div className="section-head">
          <h3 className="cap" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            {tr(lang, 'coldCacheTitle')}
            <InfoTip text={tr(lang, 'tipColdCache')}>
              <InfoIcon size={11} />
            </InfoTip>
          </h3>
          <span className="cap num">+{formatCostUsd(coldCacheTax.estimatedTaxUsd)}</span>
        </div>

        {coldCacheTax.events.length === 0 ? (
          <div className="empty-note">{tr(lang, 'noColdCacheEvents')}</div>
        ) : (
          coldCacheTax.events.map((ev, idx) => (
            <div key={`${ev.stepIndex}-${idx}`} className="table-row">
              <span className="table-row-main">
                <span className="num fact-muted">S{ev.stepIndex}</span> {ev.fromModel} → {ev.toModel}
              </span>
              <span className="table-row-right num">
                {formatTokens(ev.freshInputTokens)} {tr(lang, 'freshInputLabel')} · +
                {formatCostUsd(ev.estimatedTaxUsd)}
              </span>
            </div>
          ))
        )}
      </section>

      {/* Subagent details */}
      {subagents.length > 0 && (
        <section className="section">
          <div className="section-head">
            <h3 className="cap">{tr(lang, 'subagents')}</h3>
            <span className="cap num">{subagents.length}</span>
          </div>
          {subagents.map((sa, idx) => (
            <div key={sa.conversationId ?? `${sa.role}-${idx}`} className="table-row">
              <div className="table-row-main">
                <div>
                  <strong>{sa.role}</strong> · {sa.model} ({sa.effort})
                </div>
                <div className="fact-muted num" style={{ fontSize: 12 }}>
                  {tr(lang, 'subagentMeta', {
                    pct: sa.contextUsedPct,
                    calls: sa.calls,
                    tokens: formatTokens(sa.totalTokens),
                  })}
                </div>
              </div>
              <div className="table-row-right" style={{ display: 'flex', gap: 8 }}>
                {sa.conversationId && (
                  <button
                    type="button"
                    className="text-link"
                    onClick={() => {
                      onInspectAgent(sa.conversationId!);
                      onBack();
                    }}
                  >
                    {tr(lang, 'inspectContext')}
                  </button>
                )}
                {sa.conversationId && onOpenChat && (
                  <button
                    type="button"
                    className="text-link"
                    onClick={() => onOpenChat(sa.conversationId!)}
                    aria-label={tr(lang, 'openChat')}
                  >
                    <ArrowUpRightIcon size={12} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </section>
      )}

      {/* Deferred MCP tools & system resources */}
      <section className="section">
        <div className="section-head">
          <h3 className="cap">{tr(lang, 'deferredToolsTitle')}</h3>
          <span className="cap num">{formatTokens(context.deferredMcpTokens)}</span>
        </div>

        <DeferredResourceList
          title={tr(lang, 'mcpTools')}
          count={context.accordions.mcpTools.count}
          items={context.accordions.mcpTools.items}
          placeholder={tr(lang, 'searchPlaceholder')}
          emptyText={tr(lang, 'noItems')}
        />
        <DeferredResourceList
          title={tr(lang, 'memoryFiles')}
          count={context.accordions.memoryFiles.count}
          items={context.accordions.memoryFiles.items}
          placeholder={tr(lang, 'searchPlaceholder')}
          emptyText={tr(lang, 'noItems')}
        />
        <DeferredResourceList
          title={tr(lang, 'customAgents')}
          count={context.accordions.customAgents.count}
          items={context.accordions.customAgents.items}
          placeholder={tr(lang, 'searchPlaceholder')}
          emptyText={tr(lang, 'noItems')}
        />
        <DeferredResourceList
          title={tr(lang, 'skills')}
          count={context.accordions.skills.count}
          items={context.accordions.skills.items}
          placeholder={tr(lang, 'searchPlaceholder')}
          emptyText={tr(lang, 'noItems')}
        />
      </section>
    </div>
  );
}
