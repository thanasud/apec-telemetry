import { Fragment, useState, type CSSProperties } from 'react';
import type { ContextGroupKey, ContextTelemetry, LanguageCode } from '../types';
import { tr } from '../i18n';
import { formatTokens } from '../lib/format';
import { CellGrid } from './CellGrid';
import { InfoTip } from './InfoTip';
import { BackIcon, ChevronIcon, InfoIcon } from './icons';

const TOP5_STORAGE_KEY = 'apec.top5.open';

function readTop5InitialState(): boolean {
  try {
    return window.localStorage.getItem(TOP5_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeTop5State(next: boolean): void {
  try {
    window.localStorage.setItem(TOP5_STORAGE_KEY, next ? '1' : '0');
  } catch {
    // ignore storage failures in restricted webviews
  }
}

interface ContextSectionProps {
  lang: LanguageCode;
  data: ContextTelemetry;
  canSendCompact: boolean;
  onCompact: () => void;
  inspectedAgentId?: string;
  onBackToMain?: () => void;
  hasConversation?: boolean;
  isLive?: boolean;
  phaseColor?: string;
}

export function ContextSection({
  lang,
  data,
  canSendCompact,
  onCompact,
  inspectedAgentId = 'main',
  onBackToMain,
  hasConversation = true,
  isLive = false,
  phaseColor,
}: ContextSectionProps) {
  const [top5Open, setTop5Open] = useState<boolean>(readTop5InitialState);

  const groupLabels: Record<ContextGroupKey, string> = {
    messages: tr(lang, 'catMessages'),
    skills: tr(lang, 'catSkills'),
    systemTools: tr(lang, 'catSystemTools'),
    systemPromptRules: tr(lang, 'catSystemPromptRules'),
    customAgents: tr(lang, 'catCustomAgents'),
    mcp: tr(lang, 'catMcp'),
  };

  const stateClass =
    data.alertLevel === 'danger'
      ? 'is-danger'
      : data.alertLevel === 'warn'
        ? 'is-warn'
        : '';

  const isEmpty = !hasConversation && data.usedTokens === 0;
  const effectiveLimit =
    data.effectiveLimitTokens > 0
      ? data.effectiveLimitTokens
      : Math.max(0, data.limitTokens - data.autocompactBufferTokens);

  const showCompactBtn = canSendCompact && data.alertLevel !== 'ok';
  const showForecast = data.forecastCalls !== null && data.forecastCalls !== undefined;

  const toggleTop5 = () => {
    setTop5Open((prev) => {
      const next = !prev;
      writeTop5State(next);
      return next;
    });
  };

  return (
    <section className={`section ${stateClass}`}>
      <div className="section-head">
        <h2 className="cap" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          {tr(lang, 'contextTitle')}
          <InfoTip text={tr(lang, 'tipContextHeader')} dotted={false}>
            <InfoIcon size={12} />
          </InfoTip>
        </h2>

        {!isEmpty && (
          <span className="ctx-headline num">
            <span className="ctx-val">{formatTokens(data.usedTokens)}</span>{' '}
            <em>
              / {formatTokens(effectiveLimit)} {tr(lang, 'untilAutocompact')}
            </em>
            {data.alertLevel === 'danger' && (
              <span className="state-flag danger">{tr(lang, 'compactsSoon')}</span>
            )}
          </span>
        )}
      </div>

      {inspectedAgentId !== 'main' && onBackToMain && (
        <div className="agent-inspect-bar">
          <span>{tr(lang, 'inspectingSubagent')}</span>
          <button type="button" className="back-btn" onClick={onBackToMain}>
            <BackIcon size={13} />
            {tr(lang, 'backToMainAgent')}
          </button>
        </div>
      )}

      {isEmpty ? (
        <div className="empty-note">{tr(lang, 'emptyContext')}</div>
      ) : (
        <>
          <CellGrid
            groups={data.groups}
            usedTokens={data.usedTokens}
            limitTokens={data.limitTokens}
            autocompactBufferTokens={data.autocompactBufferTokens}
            groupLabels={groupLabels}
            bufferLabel={tr(lang, 'autocompactBuffer')}
            isLive={isLive}
            phaseColor={phaseColor}
          />

          <div className="ctx-legend">
            {data.groups.map((g) => (
              <Fragment key={g.key}>
                <span
                  className={`ctx-legend-label ${g.tokens === 0 ? 'ctx-legend-item-zero' : ''}`}
                  style={{ '--swatch-color': `var(--cat-${g.key})` } as CSSProperties}
                  title={groupLabels[g.key]}
                >
                  {groupLabels[g.key]}
                </span>
                <span className={`ctx-legend-val num ${g.tokens === 0 ? 'ctx-legend-item-zero' : ''}`}>
                  {formatTokens(g.tokens)}
                </span>
              </Fragment>
            ))}
          </div>

          {(showForecast || showCompactBtn) && (
            <div className="ctx-forecast-row">
              <span>
                {showForecast ? (
                  <>
                    {tr(lang, 'forecastLinePrefix')}{' '}
                    <strong className="num">
                      {tr(lang, 'forecastReplies', { n: data.forecastCalls as number })}
                    </strong>{' '}
                    {tr(lang, 'forecastLineSuffix')}
                  </>
                ) : null}
              </span>
              {showCompactBtn && (
                <button
                  type="button"
                  className={`btn ${
                    data.alertLevel === 'danger' ? 'btn-danger-solid' : 'btn-warn'
                  }`}
                  onClick={onCompact}
                >
                  {tr(lang, 'compactBtn')}
                </button>
              )}
            </div>
          )}

          <div>
            <button
              type="button"
              className="disclosure-btn"
              aria-expanded={top5Open}
              onClick={toggleTop5}
            >
              <ChevronIcon size={12} open={top5Open} />
              <span>{tr(lang, 'topOffenders')}</span>
            </button>

            {top5Open && (
              <div className="top5-list">
                {data.topOffenders.length > 0 ? (
                  data.topOffenders.map((off, idx) => (
                    <div key={`${off.label}-${idx}`} className="top5-row">
                      <span className="top5-name">
                        <span className="num">{idx + 1}.</span> {off.label}
                      </span>
                      <span className="top5-val num">{formatTokens(off.tokens)}</span>
                    </div>
                  ))
                ) : (
                  <div className="fact-muted" style={{ fontSize: 12 }}>
                    {tr(lang, 'noTopConsumers')}
                  </div>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
