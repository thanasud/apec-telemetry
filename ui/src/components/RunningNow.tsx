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

function phaseCssVar(phase: Phase): string {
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
  const prevModelRef = useRef<string>(live.activeModel);
  const [animSeq, setAnimSeq] = useState(0);

  useEffect(() => {
    if (prevModelRef.current && prevModelRef.current !== live.activeModel) {
      setAnimSeq((n) => n + 1);
    }
    prevModelRef.current = live.activeModel;
  }, [live.activeModel]);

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

  return (
    <section className="now-section" style={railVars}>
      <div className="now-head">
        <h2 className="cap">{tr(lang, isRunning ? 'runningNowTitle' : 'lastRanTitle')}</h2>
      </div>

      <div key={animSeq} className={animSeq > 0 ? 'now-enter' : undefined}>
        <div className="relay">
          <div className="rail" aria-hidden="true">
            <i className="rail-from" />
            <i className="rail-line" />
            <i className="rail-arrow" />
            <i className="rail-to" />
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
            <strong>{doingPrimary}</strong>
            {doingNote ? <span className="fact-muted num"> · {doingNote}</span> : null}
          </span>
        </div>
      </div>
    </section>
  );
}
