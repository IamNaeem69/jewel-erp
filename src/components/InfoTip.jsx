import { useLayoutEffect, useRef, useState } from 'react';

export default function InfoTip({ text }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0, ready: false });
  const btnRef = useRef(null);
  const tipRef = useRef(null);

  useLayoutEffect(() => {
    if (!open || !btnRef.current) return;
    const rect = btnRef.current.getBoundingClientRect();
    const tipRect = tipRef.current ? tipRef.current.getBoundingClientRect() : { width: 250, height: 64 };
    const pad = 10;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // Prefer above; flip below if not enough space near top edge
    let top = rect.top - tipRect.height - 8;
    if (top < pad) {
      top = Math.min(vh - tipRect.height - pad, rect.bottom + 8);
    }

    // Center horizontally on icon, then clamp safely within viewport
    let left = rect.left + rect.width / 2 - tipRect.width / 2;
    left = Math.max(pad, Math.min(vw - tipRect.width - pad, left));

    setPos({ top: Math.round(top), left: Math.round(left), ready: true });
  }, [open, text]);

  if (!text) return null;

  return (
    <span
      className="info-tip-wrap"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        ref={btnRef}
        type="button"
        className="info-tip-btn"
        aria-label={text}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((v) => !v);
        }}
      >
        i
      </button>
      {open && (
        <span
          ref={tipRef}
          role="tooltip"
          className="info-tip-bubble info-tip-fixed"
          style={{
            top: `${pos.top}px`,
            left: `${pos.left}px`,
            opacity: pos.ready ? 1 : 0,
          }}
        >
          {text}
        </span>
      )}
    </span>
  );
}
