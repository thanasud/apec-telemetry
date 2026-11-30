import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { LanguageCode, OrchestratorTelemetry } from '../types';
import { tr } from '../i18n';
import { formatElapsedSince, formatOrdinalEn } from '../lib/format';

type LiveStatus = OrchestratorTelemetry['liveStatus'];
type Phase = LiveStatus['activePhase'];

interface RunningNowProps {
  lang: LanguageCode;
  live: LiveStatus;
  isRunning: boolean;
}

export function phaseCssVar(phase: Phase): string {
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

function formatLiveElapsed(updatedAtMs: number, nowMs: number): string {
  const totalSec = Math.max(0, Math.floor((nowMs - updatedAtMs) / 1000));
  if (totalSec < 60) return `${totalSec}s`;
  const min = Math.floor(totalSec / 60);
  const remSec = totalSec % 60;
  if (min < 60) return `${min}m ${String(remSec).padStart(2, '0')}s`;
  const hr = Math.floor(min / 60);
  const remMin = min % 60;
  return `${hr}h ${String(remMin).padStart(2, '0')}m`;
}

function afterPhaseText(lang: LanguageCode, phase: Phase): string {
  switch (phase) {
    case 'plan':
      return tr(lang, 'afterPlanning');
    case 'execute':
      return tr(lang, 'afterExecuting');
    case 'review':
      return tr(lang, 'afterReviewing');
    default:
      return tr(lang, 'afterDirect');
  }
}

function phasePhraseText(lang: LanguageCode, phase: Phase): string {
  switch (phase) {
    case 'plan':
      return tr(lang, 'phasePhrasePlan');
    case 'execute':
      return tr(lang, 'phasePhraseExecute');
    case 'review':
      return tr(lang, 'phasePhraseReview');
    default:
      return tr(lang, 'phasePhraseDirect');
  }
}

export function RunningNow({ lang, live, isRunning }: RunningNowProps) {
  const prevRelayRef = useRef<{ model: string; phase: Phase } | null>(null);
  const [handoffSeq, setHandoffSeq] = useState(0);
  const [isHandoff, setIsHandoff] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const prev = prevRelayRef.current;
    prevRelayRef.current = { model: live.activeModel, phase: live.activePhase };
    if (!prev) return;
    if (prev.model !== live.activeModel || prev.phase !== live.activePhase) {
      setHandoffSeq((n) => n + 1);
      setIsHandoff(true);
    }
  }, [live.activeModel, live.activePhase]);

  useEffect(() => {
    if (!isHandoff) return;
    const id = window.setTimeout(() => setIsHandoff(false), 1400);
    return () => window.clearTimeout(id);
  }, [isHandoff, handoffSeq]);

  useEffect(() => {
    if (!isRunning || live.updatedAtMs <= 0) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [isRunning, live.updatedAtMs]);

  const isEmpty =
    live.handoffFrom === null &&
    live.callsInPhase === 0 &&
    !live.task &&
    (!live.activeModel || live.activeModel === 'Waiting for model…');

  if (isEmpty) {
    return (
      <section className="now-section">
        <h2 className="cap">{tr(lang, 'runningNowTitle')}</h2>
        <div className="empty-note">
          <strong>{tr(lang, 'emptySessionHeading')}</strong>
          <div className="fact-muted" style={{ marginTop: 2 }}>
            {tr(lang, 'emptySessionHint')}
          </div>
        </div>
      </section>
    );
  }

  const fromColor =
    live.handoffFrom?.kind === 'model'
      ? phaseCssVar(live.handoffFrom.phase)
      : 'var(--ink-2)';
  const toColor = phaseCssVar(live.activePhase);

  const railVars = {
    '--from': fromColor,
    '--to': toColor,
  } as CSSProperties;

  const callOrdinal =
    lang === 'en' ? formatOrdinalEn(live.callsInPhase) : String(live.callsInPhase);
  const doingNote = isRunning
    ? live.callsInPhase > 0
      ? tr(lang, 'callInRun', { n: live.callsInPhase, ordinal: callOrdinal })
      : ''
    : live.updatedAtMs > 0
      ? tr(lang, 'stoppedAgo', { ago: formatElapsedSince(live.updatedAtMs) })
      : '';

  const doingPrimary = isRunning
    ? live.currentActivity || tr(lang, 'thinkingNow')
    : tr(lang, 'waitingForYou');

  const showTimer = isRunning && live.updatedAtMs > 0;
  const sectionClass = [
    'now-section',
    isRunning ? 'is-live' : '',
    isHandoff ? 'is-handoff' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <section className={sectionClass} style={railVars}>
      <div className="now-head">
        <h2 className="cap">{tr(lang, isRunning ? 'runningNowTitle' : 'lastRanTitle')}</h2>
      </div>

      <div key={handoffSeq}>
        <div className="relay">
          <div className="rail" aria-hidden="true">
            <i className="rail-from" />
            <i className="rail-line" />
            <div className="rail-track">
              <i className="rail-trail" />
              <i className="rail-tok" />
              <i className="rail-tok t2" />
              <i className="rail-tok t3" />
            </div>
            <i className="rail-ring" />
            <i className="rail-to" />
            <div className="rail-baton-wrap">
              <i className="rail-baton" />
            </div>
          </div>

          <div className="relay-body">
            <div className="relay-from-text">
              {live.handoffFrom?.kind === 'model' && (
                <>
                  {tr(lang, 'handedOverByPrefix')}{' '}
                  <strong>{live.handoffFrom.displayName}</strong>{' '}
                  {afterPhaseText(lang, live.handoffFrom.phase)}
                </>
              )}
              {live.handoffFrom?.kind === 'parent' && (
                <>
                  {tr(lang, 'delegatedByMain')}
                  {live.handoffFrom.title ? (
                    <>
                      {' · '}
                      <strong>{live.handoffFrom.title}</strong>
                    </>
                  ) : null}
                </>
              )}
              {(live.handoffFrom?.kind === 'user' || live.handoffFrom === null) && (
                <>{tr(lang, 'startedFromUser')}</>
              )}
            </div>

            <div className="relay-model">{live.activeModel}</div>
            <div className="relay-sub">
              {tr(lang, 'effortPhrase', { effort: live.activeEffort })}
              {' · '}
              <span className="relay-sub-phase">{phasePhraseText(lang, live.activePhase)}</span>
            </div>
          </div>
        </div>

        <div className="facts">
          <span className="cap">{tr(lang, 'taskLabel')}</span>
          <span
            className={live.task ? 'fact-val fact-val-clamp' : 'fact-val'}
            title={live.task || undefined}
          >
            {live.task ? <strong>{live.task}</strong> : <span className="fact-muted">{tr(lang, 'noTask')}</span>}
          </span>

          <span className="cap">{tr(lang, 'doingLabel')}</span>
          <span className="fact-val">
            <span className="doing">
              <strong>{doingPrimary}</strong>
              {doingNote ? <span className="fact-muted num"> · {doingNote}</span> : null}
              {showTimer ? (
                <span className="fact-muted num"> · {formatLiveElapsed(live.updatedAtMs, nowMs)}</span>
              ) : null}
            </span>
          </span>
        </div>
      </div>
    </section>
  );
}
