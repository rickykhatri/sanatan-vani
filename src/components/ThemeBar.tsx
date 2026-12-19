import React from 'react';
import { Palette } from 'lucide-react';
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
}

export const ThemeBar: React.FC<ThemeBarProps> = ({
  themeChoice,
  resolvedTheme,
  activeGranthName,
  onSelectTheme,
}) => {
  return (
    <div className="mb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
      <div
        role="radiogroup"
        aria-label="App theme"
        className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:pb-0"
      >
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--sv-text-muted)] mr-1 shrink-0">
          <Palette className="w-3.5 h-3.5 text-[var(--sv-gold)]" />
          <span>Theme</span>
        </span>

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
              className={`min-h-[38px] px-3 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 inline-flex items-center gap-2 transition-all cursor-pointer active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sv-accent)] border ${
                active
                  ? 'bg-[var(--sv-surface-alt)] border-[var(--sv-border-strong)] text-[var(--sv-text-strong)] font-semibold'
                  : 'bg-[var(--sv-surface)] border-[var(--sv-border-subtle)] text-[var(--sv-text-muted)] hover:bg-[var(--sv-surface-hover)] hover:text-[var(--sv-text)]'
              }`}
            >
              <span
                aria-hidden="true"
                className="w-3.5 h-3.5 rounded-full border border-black/20 shrink-0"
                style={{
                  background: `linear-gradient(135deg, ${theme.swatchPrimary} 50%, ${theme.swatchAccent} 50%)`,
                }}
              />
              <span>{theme.label}</span>
            </button>
          );
        })}
      </div>

      <div className="text-xs text-[var(--sv-text-subtle)] whitespace-nowrap shrink-0 pl-0.5 sm:pl-0">
        <span className="text-[var(--sv-text-muted)] font-medium">
          {RESOLVED_THEME_LABELS[resolvedTheme]}
        </span>
        {themeChoice === 'auto' && (
          <>
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span>Synced to {activeGranthName}</span>
          </>
        )}
      </div>
    </div>
  );
};
