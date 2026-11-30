import { useEffect, useRef, useState } from 'react';
import type { LanguageCode, UpdateStatus } from '../types';
import { tr } from '../i18n';
import { ArrowUpRightIcon, CloseIcon } from './icons';

const DISMISSED_KEY = 'apec.update.dismissed';
const UPDATE_COMMAND = 'agy plugin install https://github.com/thanasud/apec-telemetry';
const FALLBACK_RELEASE_URL = 'https://github.com/thanasud/apec-telemetry/releases/latest';

function readDismissedTag(): string | null {
  try {
    return window.localStorage.getItem(DISMISSED_KEY);
  } catch {
    return null;
  }
}

function writeDismissedTag(tag: string): void {
  try {
    window.localStorage.setItem(DISMISSED_KEY, tag);
  } catch {
    // ignore storage failures (e.g. sandboxed iframe)
  }
}

interface UpdateNoticeProps {
  lang: LanguageCode;
  update: UpdateStatus | null;
  onOpenExternal: (url: string) => void;
}

export function UpdateNotice({ lang, update, onOpenExternal }: UpdateNoticeProps) {
  const [dismissedTag, setDismissedTag] = useState<string | null>(() => readDismissedTag());
  const [copied, setCopied] = useState(false);
  const [showFallbackCmd, setShowFallbackCmd] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  if (!update?.available || !update.latest) {
    return null;
  }

  const latestRaw = update.latest;
  if (dismissedTag === latestRaw) {
    return null;
  }

  const latestDisplay = latestRaw.replace(/^v/i, '');
  const currentDisplay = update.current.replace(/^v/i, '');
  const releaseUrl = update.url || FALLBACK_RELEASE_URL;

  const handleDismiss = () => {
    writeDismissedTag(latestRaw);
    setDismissedTag(latestRaw);
  };

  const handleCopyCommand = async () => {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('clipboard unavailable');
      }
      await navigator.clipboard.writeText(UPDATE_COMMAND);
      setShowFallbackCmd(false);
      setCopied(true);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => {
        setCopied(false);
        timerRef.current = null;
      }, 2000);
    } catch {
      setCopied(false);
      setShowFallbackCmd(true);
    }
  };

  return (
    <aside className="update-notice" aria-label={tr(lang, 'updateBadge')}>
      <div className="update-notice-head">
        <div className="update-notice-copy">
          <span className="cap update-notice-cap">{tr(lang, 'updateBadge')}</span>
          <span className="num">
            {tr(lang, 'updateAvailable', { latest: latestDisplay, current: currentDisplay })}
          </span>
        </div>
        <button
          type="button"
          className="icon-btn"
          onClick={handleDismiss}
          title={tr(lang, 'updateDismiss')}
          aria-label={tr(lang, 'updateDismiss')}
        >
          <CloseIcon size={13} />
        </button>
      </div>

      <div className="update-notice-actions">
        <button
          type="button"
          className="btn"
          onClick={() => void handleCopyCommand()}
        >
          {copied ? tr(lang, 'updateCopied') : tr(lang, 'updateCopyCommand')}
        </button>
        <button
          type="button"
          className="text-link"
          onClick={() => onOpenExternal(releaseUrl)}
        >
          {tr(lang, 'updateWhatsNew')}
          <ArrowUpRightIcon size={12} />
        </button>
      </div>

      {showFallbackCmd && (
        <code className="update-notice-code">{UPDATE_COMMAND}</code>
      )}
    </aside>
  );
}
