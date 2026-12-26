import React from 'react';
import { Keyboard, Sun, Moon } from 'lucide-react';
import {
  RESOLVED_THEME_COLORS,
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
  const isLight = RESOLVED_THEME_COLORS[resolvedTheme].isLight;

  return (
    <div className="mb-4 sm:mb-5 flex flex-wrap items-center justify-between gap-2.5">
      <div className="flex items-center gap-2 overflow-x-auto max-w-full pb-0.5 sm:pb-0">
        <div
          role="radiogroup"
          aria-label="App theme"
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--sv-surface-inset)] border border-[var(--sv-border-subtle)]"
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
                className={`min-h-[36px] px-2.5 sm:px-3.5 rounded-lg text-xs whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-all cursor-pointer active:scale-[0.98] ${
                  active
                    ? 'bg-[var(--sv-surface)] text-[var(--sv-text-strong)] font-semibold shadow-sm ring-1 ring-[var(--sv-border)]'
                    : 'text-[var(--sv-text-muted)] hover:text-[var(--sv-text-strong)] font-medium'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`w-2.5 h-2.5 rounded-full shrink-0 transition-transform border border-black/15 ${
                    active ? 'scale-110' : 'opacity-85'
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

      <div className="flex items-center justify-between sm:justify-end gap-3 text-xs text-[var(--sv-text-subtle)] whitespace-nowrap shrink-0">
        <span className="inline-flex items-center gap-1.5">
          {isLight ? (
            <Sun className="w-3.5 h-3.5 text-[var(--sv-accent)]" />
          ) : (
            <Moon className="w-3.5 h-3.5 text-[var(--sv-gold)]" />
          )}
          <span className="text-[var(--sv-text-muted)] font-medium">
            {RESOLVED_THEME_LABELS[resolvedTheme]}
          </span>
          {themeChoice === 'auto' && (
            <>
              <span className="opacity-60" aria-hidden="true">·</span>
              <span>{activeGranthName}</span>
            </>
          )}
        </span>

        {onOpenShortcuts && (
          <button
            type="button"
            onClick={onOpenShortcuts}
            title="Keyboard shortcuts (?)"
            className="hidden lg:inline-flex items-center gap-1.5 min-h-[34px] px-2.5 rounded-lg border border-[var(--sv-border-subtle)] bg-[var(--sv-surface)] text-xs text-[var(--sv-text-muted)] hover:text-[var(--sv-gold)] hover:border-[var(--sv-border)] transition-colors cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Keyboard className="w-3.5 h-3.5" />
            <span>Shortcuts</span>
          </button>
        )}
      </div>
    </div>
  );
};
