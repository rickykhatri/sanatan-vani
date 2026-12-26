import React, { useEffect, useRef } from 'react';

declare global {
  interface Window {
    adsbygoogle?: Array<Record<string, unknown>>;
  }
}

const ADSENSE_CLIENT = 'ca-pub-8095019692187403';
const ENV_AD_SLOT = (
  (import.meta as { env?: { VITE_ADSENSE_SLOT?: string } }).env?.VITE_ADSENSE_SLOT || ''
).trim();

interface AdsPanelProps {
  adSlot?: string;
}

/**
 * Non-intrusive Google AdSense container positioned cleanly below the
 * player and tab panels so it stays visible without interrupting playback,
 * keypad taps, or bottom navigation.
 */
export const AdsPanel: React.FC<AdsPanelProps> = ({ adSlot }) => {
  const slotId = (adSlot ?? ENV_AD_SLOT).trim();
  const insRef = useRef<HTMLModElement | null>(null);
  const pushedRef = useRef(false);

  useEffect(() => {
    if (!slotId || pushedRef.current || !insRef.current) return;
    if (insRef.current.dataset.adsbygoogleStatus) return;

    const timer = window.setTimeout(() => {
      if (pushedRef.current || !insRef.current) return;
      if (insRef.current.offsetWidth === 0) return;
      try {
        pushedRef.current = true;
        (window.adsbygoogle = window.adsbygoogle || []).push({});
      } catch {
        // Ignore AdSense initialization errors when blocked offline or by ad-blockers
      }
    }, 150);

    return () => window.clearTimeout(timer);
  }, [slotId]);

  return (
    <aside
      id="sanatan-katha-ads-panel"
      aria-label="Sponsored Advertisement"
      className="mt-7 rounded-2xl border border-[var(--sv-border-subtle)] bg-[var(--sv-surface)]/85 px-4 py-3 shadow-sm transition-colors duration-300"
    >
      <div className="flex items-center justify-between gap-3 mb-2">
        <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--sv-text-subtle)]">
          Sponsored
        </span>
        <span className="text-[11px] text-[var(--sv-text-subtle)]">
          Supports free offline katha &amp; bhajans
        </span>
      </div>

      <div className="min-h-[90px] w-full rounded-xl border border-dashed border-[var(--sv-border)] bg-[var(--sv-surface-inset)]/60 flex items-center justify-center overflow-hidden px-3 py-2 text-center">
        {slotId ? (
          <ins
            ref={insRef}
            className="adsbygoogle block w-full"
            style={{ display: 'block', minHeight: '90px' }}
            data-ad-client={ADSENSE_CLIENT}
            data-ad-slot={slotId}
            data-ad-format="auto"
            data-full-width-responsive="true"
          />
        ) : (
          <div className="space-y-0.5 select-none">
            <p className="text-xs font-medium text-[var(--sv-text-muted)]">
              Advertisement Space · Sanatan Katha by RK
            </p>
            <p className="text-[11px] text-[var(--sv-text-subtle)]">
              Google AdSense connected — partner ads appear here automatically without interrupting audio.
            </p>
          </div>
        )}
      </div>
    </aside>
  );
};
