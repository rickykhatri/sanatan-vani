import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--sv-accent)] text-[var(--sv-accent-ink)] font-semibold whitespace-nowrap shrink-0 hover:bg-[var(--sv-accent-hover)] active:scale-[0.97] transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sv-gold)] ${
          compact ? 'px-3 py-2 text-xs min-h-[40px]' : 'px-4 py-2 text-sm min-h-[44px]'
        }`}
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>Install App</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className={`inline-flex items-center justify-center gap-2 rounded-lg border border-[var(--sv-border)] bg-[var(--sv-surface)] text-[var(--sv-gold)] font-medium whitespace-nowrap shrink-0 hover:bg-[var(--sv-surface-hover)] active:scale-[0.97] transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sv-accent)] ${
          compact ? 'px-3 py-2 text-xs min-h-[40px]' : 'px-4 py-2 text-sm min-h-[44px]'
        }`}
      >
        <Smartphone className="w-4 h-4 shrink-0" />
        <span>{isIOS ? 'Add to Home' : 'Get App'}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-[var(--sv-border)] bg-[var(--sv-surface)] p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="font-display text-lg font-semibold text-[var(--sv-text-strong)]">
                  Install Sanatan Vani
                </h3>
                <p className="mt-1 text-xs text-[var(--sv-text-muted)]">
                  Run full-screen offline like an Android app
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install instructions"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[var(--sv-text-muted)] hover:text-[var(--sv-text-strong)] hover:bg-[var(--sv-surface-hover)] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-4 space-y-2.5 text-sm text-[var(--sv-text-body)] leading-relaxed">
                <li>1. Tap the <strong>Share</strong> button in Safari&apos;s toolbar.</li>
                <li>2. Scroll down and select <strong>Add to Home Screen</strong>.</li>
                <li>3. Tap <strong>Add</strong> to launch Sanatan Vani offline anytime.</li>
              </ol>
            ) : (
              <ol className="mt-4 space-y-2.5 text-sm text-[var(--sv-text-body)] leading-relaxed">
                <li>1. Open your browser menu (three dots in Chrome on Android).</li>
                <li>2. Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>
                <li>3. Save tracks in the <strong>Offline</strong> tab for airplane-mode listening.</li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-6 w-full min-h-[44px] rounded-xl bg-[var(--sv-accent)] text-[var(--sv-accent-ink)] font-semibold text-sm hover:bg-[var(--sv-accent-hover)] transition-colors cursor-pointer"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
};
