import React from 'react';
import { Keyboard } from 'lucide-react';
import {
  RESOLVED_THEME_LABELS,
  ResolvedThemeId,
  THEME_CHOICES,
  ThemeChoiceId,
} from '../lib/themes';

interface ThemeBarProps {
  themeChoice: ThemeChoiceId;
  resolvedTheme: ResolvedThemeId;
  activeGranthName: string;
  onSelectTheme: (choice: ThemeChoiceId) => void;
  onOpenShortcuts?: () => void;
}

export const ThemeBar: React.FC<ThemeBarProps> = ({
  themeChoice,
  resolvedTheme,
  activeGranthName,
  onSelectTheme,
  onOpenShortcuts,
}) => {
  return (
    <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-center gap-2 overflow-x-auto pb-0.5 sm:pb-0">
        <div
          role="radiogroup"
          aria-label="App theme"
          className="inline-flex items-center gap-0.5 p-1 rounded-xl bg-[var(--sv-surface-inset)] border border-[var(--sv-border-subtle)]"
        >
          {THEME_CHOICES.map((theme) => {
            const active = themeChoice === theme.id;
            return (
              <button
                key={theme.id}
                type="button"
                role="radio"
                aria-checked={active}
                title={theme.description}
                onClick={() => onSelectTheme(theme.id)}
                className={`min-h-[34px] px-2.5 sm:px-3.5 rounded-lg text-xs whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-all cursor-pointer active:scale-[0.98] ${
                  active
                    ? 'bg-[var(--sv-surface)] text-[var(--sv-text-strong)] font-semibold shadow-sm'
                    : 'text-[var(--sv-text-muted)] hover:text-[var(--sv-text)] font-medium'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`w-2.5 h-2.5 rounded-full shrink-0 transition-transform ${
                    active ? 'scale-110 ring-1 ring-white/25' : 'opacity-80'
                  }`}
                  style={{
                    background: `linear-gradient(135deg, ${theme.swatchPrimary} 45%, ${theme.swatchAccent} 55%)`,
                  }}
                />
                <span>{theme.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex items-center justify-between sm:justify-end gap-4 text-xs text-[var(--sv-text-subtle)] whitespace-nowrap shrink-0">
        <span>
          <span className="text-[var(--sv-text-muted)] font-medium">
            {RESOLVED_THEME_LABELS[resolvedTheme]}
          </span>
          {themeChoice === 'auto' && (
            <>
              <span className="mx-1.5 opacity-60" aria-hidden="true">·</span>
              <span>Synced to {activeGranthName}</span>
            </>
          )}
        </span>

        {onOpenShortcuts && (
          <button
            type="button"
            onClick={onOpenShortcuts}
            title="Keyboard shortcuts (?)"
            className="hidden lg:inline-flex items-center gap-1.5 min-h-[32px] px-2 rounded-lg text-xs text-[var(--sv-text-muted)] hover:text-[var(--sv-gold)] hover:bg-[var(--sv-surface-hover)]/60 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Keyboard className="w-3.5 h-3.5" />
            <span>Shortcuts</span>
          </button>
        )}
      </div>
    </div>
  );
};
