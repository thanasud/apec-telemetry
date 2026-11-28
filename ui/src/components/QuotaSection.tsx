import type {
  LanguageCode,
  QuotaDisplayMode,
  QuotaPool,
  QuotaWindow,
  SessionSummary,
} from '../types';
import { tr } from '../i18n';
import { formatCostUsd, formatDuration } from '../lib/format';
import { InfoTip } from './InfoTip';
import { InfoIcon } from './icons';

interface QuotaSectionProps {
  lang: LanguageCode;
  pools: QuotaPool[];
  session: SessionSummary;
  mode: QuotaDisplayMode;
  onOpenHistory: () => void;
  lsConnected?: boolean;
}

function windowStateClass(state: QuotaWindow['state']): string {
  if (state === 'danger') return 'is-danger';
  if (state === 'warn') return 'is-warn';
  return '';
}

function formatPct(val: number): string {
  const clamped = Math.max(0, Math.min(100, Number(val || 0)));
  return Number.isInteger(clamped) ? `${clamped}%` : `${clamped.toFixed(1)}%`;
}

function windowNote(
  lang: LanguageCode,
  win: QuotaWindow,
  includeForecast: boolean
): string {
  const parts: string[] = [];
  if (
    includeForecast &&
    win.runOutInSec !== null &&
    win.runOutInSec !== undefined &&
    win.runOutInSec > 0
  ) {
    parts.push(tr(lang, 'runsOutIn', { time: formatDuration(win.runOutInSec) }));
  }
  if (win.resetInSec !== null && win.resetInSec !== undefined && win.resetInSec > 0) {
    parts.push(tr(lang, 'resetsInTime', { time: formatDuration(win.resetInSec) }));
  }
  return parts.join(' · ');
}

function QuotaBarRow({
  lang,
  label,
  win,
  mode,
  includeForecast,
}: {
  lang: LanguageCode;
  label: string;
  win: QuotaWindow;
  mode: QuotaDisplayMode;
  includeForecast: boolean;
}) {
  const displayPct = mode === 'used' ? win.usedPct : win.remainingPct;
  const barWidth = Math.max(0, Math.min(100, displayPct));
  const note = windowNote(lang, win, includeForecast);

  return (
    <div className={`quota-bar-row ${windowStateClass(win.state)}`}>
      <span className="cap">{label}</span>
      <span className="quota-track" aria-hidden="true">
        <i className="quota-fill" style={{ width: `${barWidth}%` }} />
      </span>
      <span className="quota-val num">{formatPct(displayPct)}</span>
      {note ? <small className="quota-note num">{note}</small> : null}
    </div>
  );
}

export function QuotaSection({
  lang,
  pools,
  session,
  mode,
  onOpenHistory,
  lsConnected = true,
}: QuotaSectionProps) {
  const modeHeader = mode === 'used' ? tr(lang, 'pctUsedHead') : tr(lang, 'pctLeftHead');

  return (
    <section className="section">
      <div className="section-head">
        <h2 className="cap" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          {tr(lang, 'quotaSectionTitle')}
          <InfoTip text={tr(lang, 'tipQuotaTitle')} dotted={false}>
            <InfoIcon size={12} />
          </InfoTip>
        </h2>
        <span className="cap">{modeHeader}</span>
      </div>

      {pools.length === 0 ? (
        <div className="empty-note">
          {lsConnected ? tr(lang, 'noQuotaPools') : tr(lang, 'quotaUnavailable')}
        </div>
      ) : (
        pools.map((pool) => {
          if (!pool.fiveHour && !pool.weekly) return null;
          return (
            <div key={pool.poolKey} className="pool-block">
              <div className="pool-name">{pool.label}</div>
              {pool.fiveHour && (
                <QuotaBarRow
                  lang={lang}
                  label={tr(lang, 'window5h')}
                  win={pool.fiveHour}
                  mode={mode}
                  includeForecast
                />
              )}
              {pool.weekly && (
                <QuotaBarRow
                  lang={lang}
                  label={tr(lang, 'windowWeek')}
                  win={pool.weekly}
                  mode={mode}
                  includeForecast={false}
                />
              )}
            </div>
          );
        })
      )}

      <div className="session-line">
        {session.switches === 0 && session.rereadUsd === 0 ? (
          <span />
        ) : (
          <span>
            <strong className="num">{session.switches}</strong> {tr(lang, 'modelSwitches')}
            {' · '}
            <strong className={`num ${session.rereadState === 'warn' ? 'is-warn' : ''}`}>
              +{formatCostUsd(session.rereadUsd)}
            </strong>{' '}
            {tr(lang, 'rereadingContext')}
          </span>
        )}

        <button type="button" className="text-link" onClick={onOpenHistory}>
          {tr(lang, 'historyLink')}
        </button>
      </div>
    </section>
  );
}
