import type { LanguageCode, OrchestratorTelemetry } from '../types';
import { tr } from '../i18n';
import { formatCostUsd, formatTokens } from '../lib/format';
import { InfoTip } from './InfoTip';
import { InfoIcon } from './icons';

interface MetricsSectionProps {
  lang: LanguageCode;
  orchestrator: OrchestratorTelemetry;
}

// Session metrics and per-model work split, shown on the main view under Quota.
export function MetricsSection({ lang, orchestrator }: MetricsSectionProps) {
  const { metrics, modelSplit } = orchestrator;

  return (
    <section className="section">
      <div className="section-head">
        <h2 className="cap">{tr(lang, 'sessionMetricsTitle')}</h2>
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
  );
}
