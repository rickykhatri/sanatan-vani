import React, { useEffect, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  Check,
  Copy,
  Download,
  FileDown,
  Loader2,
  Music,
  Play,
  Trash2,
} from 'lucide-react';
import { formatBytes, getGranthById, getKandaById } from '../data/ramayanCatalog';
import { getRagaMeta, pickRagaForTrack, PlaybackStyle } from '../lib/bhajanMusicEngine';
import { RamayanTrack } from '../types';

interface LyricsPanelProps {
  track: RamayanTrack;
  isPlaying: boolean;
  isSavedOffline: boolean;
  savedSizeBytes: number;
  isDownloading: boolean;
  isBookmarked: boolean;
  errorMessage: string | null;
  playbackStyle: PlaybackStyle;
  musicMix: number;
  onPlayTrack: () => void;
  onPlayAsSong: () => void;
  onPlaybackStyleChange: (style: PlaybackStyle) => void;
  onMusicMixChange: (vol: number) => void;
  onSaveOffline: () => void;
  onRemoveOffline: () => void;
  onExportWav: () => void;
  onToggleBookmark: () => void;
  onUseBrowserSpeech: () => void;
}

export const LyricsPanel: React.FC<LyricsPanelProps> = ({
  track,
  isPlaying,
  isSavedOffline,
  savedSizeBytes,
  isDownloading,
  isBookmarked,
  errorMessage,
  playbackStyle,
  musicMix,
  onPlayTrack,
  onPlayAsSong,
  onPlaybackStyleChange,
  onMusicMixChange,
  onSaveOffline,
  onRemoveOffline,
  onExportWav,
  onToggleBookmark,
  onUseBrowserSpeech,
}) => {
  const [fontScale, setFontScale] = useState<'md' | 'lg' | 'xl'>('lg');
  const [showTranslit, setShowTranslit] = useState(true);
  const [meaningLang, setMeaningLang] = useState<'english' | 'hindi'>('hindi');
  const [copied, setCopied] = useState(false);
  const [focusedLineIdx, setFocusedLineIdx] = useState<number | null>(null);

  useEffect(() => {
    setFocusedLineIdx(null);
  }, [track.id]);

  const kanda = getKandaById(track.kanda);
  const granth = getGranthById(kanda.granth);
  const raga = getRagaMeta(pickRagaForTrack(track.id, track.verseType));
  const isSongCapable =
    track.verseType === 'Bhajan' ||
    track.verseType === 'Aarti' ||
    track.verseType === 'Chalisa' ||
    track.kanda === 'bhajan' ||
    track.id === 'bhagwat-29' ||
    track.id === 'shiv-57';

  const handleCopy = async () => {
    const text = `${track.titleHindi}\n\n${track.devanagari.join('\n')}\n\n${track.meaningEnglish}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const verseSizeClass =
    fontScale === 'xl'
      ? 'text-[26px] sm:text-[32px] leading-[1.85]'
      : fontScale === 'lg'
        ? 'text-[22px] sm:text-[26px] leading-[1.8]'
        : 'text-[18px] sm:text-[21px] leading-[1.75]';

  return (
    <div className="space-y-6">
      {/* Chapter header with scenic artwork & measured contrast scrim */}
      <div className="relative overflow-hidden rounded-2xl border border-[var(--sv-border)] bg-[var(--sv-surface)]">
        <div className="relative h-40 sm:h-48 w-full">
          <img
            src={kanda.coverImage}
            alt={kanda.nameEnglish}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(to top, rgba(12, 8, 6, 0.92) 0%, rgba(12, 8, 6, 0.56) 55%, rgba(12, 8, 6, 0.16) 100%)',
            }}
          />
          <div className="absolute bottom-4 left-5 right-5 flex flex-col sm:flex-row sm:items-end justify-between gap-2.5">
            <div className="min-w-0">
              <div className="text-xs text-[#F5D692] font-medium tabular-nums">
                {granth.nameEnglish}
                <span className="mx-1.5" aria-hidden="true">·</span>
                Track {track.code}
                <span className="mx-1.5" aria-hidden="true">·</span>
                {track.reference}
                <span className="mx-1.5" aria-hidden="true">·</span>
                {track.verseType}
              </div>
              <h2 className="mt-1 font-hindi text-2xl sm:text-3xl text-[#FFF7E8] leading-tight">
                {track.titleHindi}
              </h2>
              <p className="text-sm text-[#E5D2B8]">{track.titleEnglish}</p>
            </div>

            <div className="self-start sm:self-end flex items-center gap-2 shrink-0">
              {isSongCapable && (
                <button
                  type="button"
                  onClick={onPlayAsSong}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-xl border border-[#F5D692]/60 bg-black/55 backdrop-blur-sm text-[#FFF2D4] font-semibold text-sm hover:bg-black/75 active:scale-[0.97] transition-all whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Music className="w-4 h-4 text-[#F5C669]" />
                  <span>{isPlaying && playbackStyle !== 'recite' ? 'Playing Song' : 'Play as Song'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onPlayTrack}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-[var(--sv-accent)] text-[var(--sv-accent-ink)] font-semibold text-sm hover:bg-[var(--sv-accent-hover)] active:scale-[0.97] transition-all whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>{isPlaying ? 'Playing' : 'Recite Now'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Bhajan Song Accompaniment Controls */}
      {(isSongCapable || playbackStyle !== 'recite') && (
        <div className="rounded-xl border border-[var(--sv-border)] bg-[var(--sv-surface-alt)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors duration-300">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--sv-gold)]">
              <Music className="w-3.5 h-3.5 shrink-0" />
              <span>Bhajan Song Accompaniment</span>
            </div>
            <div className="mt-0.5 text-[11px] text-[var(--sv-text-muted)]">
              {raga.label}
              <span className="mx-1.5" aria-hidden="true">·</span>
              {raga.taalLabel}
              <span className="mx-1.5" aria-hidden="true">·</span>
              Harmonium, Tabla &amp; Manjira (offline)
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[var(--sv-surface-inset)] border border-[var(--sv-border-subtle)]">
              {(
                [
                  { id: 'recite', label: 'Recite' },
                  { id: 'song', label: 'Song' },
                  { id: 'melody', label: 'Melody' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onPlaybackStyleChange(m.id)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    playbackStyle === m.id
                      ? 'bg-[var(--sv-accent)] text-[var(--sv-accent-ink)] font-semibold'
                      : 'text-[var(--sv-text-muted)] hover:text-[var(--sv-text-strong)]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {playbackStyle !== 'recite' && (
              <div className="flex items-center gap-2 min-w-[116px]">
                <span className="text-[11px] text-[var(--sv-text-muted)] shrink-0">Music</span>
                <input
                  type="range"
                  min={0.08}
                  max={0.75}
                  step={0.02}
                  value={musicMix}
                  onChange={(e) => onMusicMixChange(Number(e.target.value))}
                  aria-label="Bhajan music accompaniment volume"
                  className="brass-slider flex-1"
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* Playback error / offline fallback notice */}
      {errorMessage && (
        <div className="rounded-xl border border-[var(--sv-notice-border)] bg-[var(--sv-notice-bg)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-sm text-[var(--sv-notice-text)] leading-relaxed">{errorMessage}</p>
          <button
            type="button"
            onClick={onUseBrowserSpeech}
            className="min-h-[40px] px-3.5 py-2 rounded-lg border border-[var(--sv-border-strong)] bg-[var(--sv-surface)] text-xs font-semibold text-[var(--sv-text-strong)] hover:bg-[var(--sv-surface-hover)] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Use Device Voice
          </button>
        </div>
      )}

      {/* Action & reading controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--sv-border-subtle)]">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              setFontScale((prev) => (prev === 'md' ? 'lg' : prev === 'lg' ? 'xl' : 'md'))
            }
            className="min-h-[40px] px-3 rounded-lg border border-[var(--sv-border)] bg-[var(--sv-surface)] text-xs font-medium text-[var(--sv-text-body)] hover:bg-[var(--sv-surface-hover)] whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.97] transition-all"
          >
            Text size: {fontScale.toUpperCase()}
          </button>

          <button
            type="button"
            onClick={() => setShowTranslit((v) => !v)}
            className={`min-h-[40px] px-3 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.97] transition-all ${
              showTranslit
                ? 'border-[var(--sv-border-strong)] bg-[var(--sv-surface-alt)] text-[var(--sv-gold)]'
                : 'border-[var(--sv-border)] bg-[var(--sv-surface)] text-[var(--sv-text-muted)] hover:bg-[var(--sv-surface-hover)]'
            }`}
          >
            Transliteration
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleBookmark}
            aria-label="Toggle bookmark"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-[var(--sv-border)] bg-[var(--sv-surface)] text-[var(--sv-text-body)] hover:bg-[var(--sv-surface-hover)] cursor-pointer active:scale-[0.95] transition-all"
          >
            {isBookmarked ? (
              <BookmarkCheck className="w-4 h-4 text-[var(--sv-accent)]" />
            ) : (
              <Bookmark className="w-4 h-4" />
            )}
          </button>

          <button
            type="button"
            onClick={handleCopy}
            aria-label="Copy verse text"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-[var(--sv-border)] bg-[var(--sv-surface)] text-[var(--sv-text-body)] hover:bg-[var(--sv-surface-hover)] cursor-pointer active:scale-[0.95] transition-all"
          >
            {copied ? <Check className="w-4 h-4 text-[var(--sv-success)]" /> : <Copy className="w-4 h-4" />}
          </button>

          {isSavedOffline ? (
            <>
              <button
                type="button"
                onClick={onExportWav}
                title="Download audio file to device"
                className="min-h-[40px] px-3 rounded-lg border border-[var(--sv-border)] bg-[var(--sv-surface)] text-xs font-medium text-[var(--sv-gold)] hover:bg-[var(--sv-surface-hover)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FileDown className="w-4 h-4" />
                <span>Export</span>
              </button>
              <button
                type="button"
                onClick={onRemoveOffline}
                title="Remove cached offline audio"
                className="min-h-[40px] px-3 rounded-lg border border-[var(--sv-success-border)] bg-[var(--sv-success-bg)] text-xs font-medium text-[var(--sv-success)] hover:opacity-90 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span className="tabular-nums">Saved · {formatBytes(savedSizeBytes)}</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onSaveOffline}
              disabled={isDownloading}
              className="min-h-[40px] px-3.5 rounded-lg border border-[var(--sv-border-strong)] bg-[var(--sv-surface-alt)] text-xs font-semibold text-[var(--sv-gold)] hover:bg-[var(--sv-surface-hover)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
            >
              {isDownloading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>{isDownloading ? 'Saving...' : 'Save Offline'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Primary Interactive Devanagari Verse Card (Tap any line to highlight focus) */}
      <div className="rounded-2xl border border-[var(--sv-border)] bg-[var(--sv-surface)] p-5 sm:p-8 text-center transition-colors duration-300">
        <div className="mb-3 text-[11px] text-[var(--sv-text-subtle)]">
          Tap any line to highlight your place while chanting
        </div>
        <div className="space-y-1.5 sm:space-y-2">
          {track.devanagari.map((line, i) => {
            const isSectionHeading = line.trim().endsWith('—');
            const isFocused = focusedLineIdx === i;
            if (isSectionHeading) {
              return (
                <p
                  key={i}
                  className={`font-hindi text-base sm:text-lg font-medium text-[var(--sv-gold)] tracking-wider ${
                    i > 0 ? 'pt-5 pb-1' : 'pb-1'
                  }`}
                >
                  {line}
                </p>
              );
            }
            return (
              <button
                key={i}
                type="button"
                onClick={() => setFocusedLineIdx((prev) => (prev === i ? null : i))}
                className={`block w-full rounded-xl px-3 py-1.5 transition-all duration-150 cursor-pointer font-hindi tracking-wide text-center ${verseSizeClass} ${
                  isFocused
                    ? 'bg-[var(--sv-surface-alt)] text-[var(--sv-text-strong)] ring-1 ring-[var(--sv-border-strong)]'
                    : focusedLineIdx !== null
                      ? 'text-[var(--sv-text-muted)] opacity-60 hover:opacity-100 hover:bg-[var(--sv-surface-hover)]'
                      : 'text-[var(--sv-text-strong)] hover:bg-[var(--sv-surface-hover)]'
                }`}
              >
                {line}
              </button>
            );
          })}
        </div>

        {showTranslit && (
          <div className="mt-6 pt-5 border-t border-[var(--sv-border-subtle)] space-y-1.5">
            {track.transliteration.map((line, i) => (
              <p key={i} className="text-sm sm:text-[15px] italic text-[var(--sv-text-muted)] leading-relaxed">
                {line}
              </p>
            ))}
          </div>
        )}
      </div>

      {/* Bhavarth / Meaning Toggle */}
      <div className="rounded-2xl border border-[var(--sv-border)] bg-[var(--sv-surface)] p-5 sm:p-6 transition-colors duration-300">
        <div className="flex items-center justify-between gap-4 pb-3 border-b border-[var(--sv-border-subtle)]">
          <h3 className="text-sm font-semibold text-[var(--sv-gold)]">
            {meaningLang === 'hindi' ? 'भावार्थ (Meaning in Hindi)' : 'Meaning in English'}
          </h3>
          <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[var(--sv-surface-inset)] border border-[var(--sv-border-subtle)]">
            <button
              type="button"
              onClick={() => setMeaningLang('hindi')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                meaningLang === 'hindi'
                  ? 'bg-[var(--sv-surface-alt)] text-[var(--sv-text-strong)]'
                  : 'text-[var(--sv-text-muted)] hover:text-[var(--sv-text)]'
              }`}
            >
              हिन्दी
            </button>
            <button
              type="button"
              onClick={() => setMeaningLang('english')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                meaningLang === 'english'
                  ? 'bg-[var(--sv-surface-alt)] text-[var(--sv-text-strong)]'
                  : 'text-[var(--sv-text-muted)] hover:text-[var(--sv-text)]'
              }`}
            >
              English
            </button>
          </div>
        </div>
        <p
          className={`mt-4 text-[var(--sv-text-body)] leading-relaxed max-w-[70ch] ${
            meaningLang === 'hindi' ? 'font-hindi text-lg sm:text-xl leading-[1.8]' : 'text-[15px] sm:text-base'
          }`}
        >
          {meaningLang === 'hindi' ? track.meaningHindi : track.meaningEnglish}
        </p>
      </div>
    </div>
  );
};
