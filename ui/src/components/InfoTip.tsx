import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface InfoTipProps {
  text: string;
  children: ReactNode;
  dotted?: boolean;
}

export function InfoTip({ text, children }: InfoTipProps) {
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number; ready: boolean }>({
    left: 8,
    top: 8,
    ready: false,
  });

  useLayoutEffect(() => {
    if (!open || !triggerRef.current || !popoverRef.current) return;
    const trRect = triggerRef.current.getBoundingClientRect();
    const popRect = popoverRef.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pad = 8;
    const gap = 6;

    const centeredLeft = trRect.left + trRect.width / 2 - popRect.width / 2;
    const left = Math.max(pad, Math.min(vw - popRect.width - pad, centeredLeft));

    const spaceBelow = vh - trRect.bottom - pad;
    const spaceAbove = trRect.top - pad;
    let top: number;
    if (spaceBelow >= popRect.height + gap || spaceBelow >= spaceAbove) {
      top = Math.min(vh - popRect.height - pad, trRect.bottom + gap);
    } else {
      top = Math.max(pad, trRect.top - popRect.height - gap);
    }

    setPos({ left, top, ready: true });
  }, [open, text]);

  useEffect(() => {
    if (!open) return;
    const hide = () => setOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', hide);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!text) return <>{children}</>;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className="info-tip-trigger"
        aria-label={text}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setPos((prev) => ({ ...prev, ready: false }));
          setOpen((v) => !v);
        }}
        onMouseEnter={() => {
          setPos((prev) => ({ ...prev, ready: false }));
          setOpen(true);
        }}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => {
          setPos((prev) => ({ ...prev, ready: false }));
          setOpen(true);
        }}
        onBlur={() => setOpen(false)}
      >
        {children}
      </button>
      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            role="tooltip"
            className="info-tip-popover"
            style={{
              left: `${pos.left}px`,
              top: `${pos.top}px`,
              opacity: pos.ready ? 1 : 0,
            }}
          >
            {text}
          </div>,
          document.body
        )}
    </>
  );
}
