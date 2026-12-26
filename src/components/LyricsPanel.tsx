import React, { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileDown,
  Loader2,
  Music,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Trash2,
} from 'lucide-react';
import { formatBytes, getGranthById, getKandaById } from '../data/ramayanCatalog';
import { getRagaMeta, pickRagaForTrack, PlaybackStyle } from '../lib/bhajanMusicEngine';
import { RamayanTrack } from '../types';

interface LyricsPanelProps {
  track: RamayanTrack;
  prevTrack?: RamayanTrack;
  nextTrack?: RamayanTrack;
  isPlaying: boolean;
  currentTime?: number;
  duration?: number;
  isSavedOffline: boolean;
  savedSizeBytes: number;
  isDownloading: boolean;
  isBookmarked: boolean;
  errorMessage: string | null;
  playbackStyle: PlaybackStyle;
  musicMix: number;
  onPlayTrack: () => void;
  onPlayAsSong: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  onSeek?: (time: number) => void;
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
  prevTrack,
  nextTrack,
  isPlaying,
  currentTime = 0,
  duration = 0,
  isSavedOffline,
  savedSizeBytes,
  isDownloading,
  isBookmarked,
  errorMessage,
  playbackStyle,
  musicMix,
  onPlayTrack,
  onPlayAsSong,
  onPrev,
  onNext,
  onSeek,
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
  const [autoFollow, setAutoFollow] = useState(true);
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

  const displayDuration = duration > 0 ? duration : track.durationSec;

  // Map non-heading lyric lines for proportional auto-sync & tap-to-seek
  const playableLineIndices = useMemo(
    () =>
      track.devanagari
        .map((line, i) => ({ i, isHeading: line.trim().endsWith('—') }))
        .filter((x) => !x.isHeading)
        .map((x) => x.i),
    [track.devanagari]
  );

  const syncedLineIdx = useMemo(() => {
    if (!autoFollow || !isPlaying || playableLineIndices.length === 0 || displayDuration <= 0) {
      return null;
    }
    const ratio = Math.max(0, Math.min(0.999, currentTime / displayDuration));
    const slot = Math.floor(ratio * playableLineIndices.length);
    return playableLineIndices[slot] ?? null;
  }, [autoFollow, isPlaying, currentTime, displayDuration, playableLineIndices]);

  const activeHighlightIdx = focusedLineIdx !== null ? focusedLineIdx : syncedLineIdx;
  const mixPct = `${Math.round(((musicMix - 0.08) / (0.75 - 0.08)) * 100)}%`;

  const handleLineClick = (lineIdx: number) => {
    setFocusedLineIdx((prev) => (prev === lineIdx ? null : lineIdx));
    if (onSeek && displayDuration > 0) {
      const pos = playableLineIndices.indexOf(lineIdx);
      if (pos >= 0 && playableLineIndices.length > 0) {
        const targetTime = (pos / playableLineIndices.length) * displayDuration;
        if (isPlaying) {
          onSeek(targetTime);
        }
      }
    }
  };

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
    <div className="sv-fade-up space-y-6">
      {/* Chapter header with serene scenic artwork & inline transport */}
      <div className="sv-panel relative overflow-hidden rounded-[22px]">
        <div className="relative h-44 sm:h-52 w-full overflow-hidden">
          <img
            src={kanda.coverImage}
            alt={kanda.nameEnglish}
            referrerPolicy="no-referrer"
            className={`w-full h-full object-cover transition-transform duration-700 ${
              isPlaying ? 'sv-cover-playing' : ''
            }`}
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(to top, rgba(10, 7, 5, 0.94) 0%, rgba(10, 7, 5, 0.54) 52%, rgba(10, 7, 5, 0.14) 100%)',
            }}
          />
          <div className="absolute bottom-5 left-5 right-5 sm:bottom-6 sm:left-6 sm:right-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="min-w-0">
              <div className="text-xs text-[#F3D89A] font-medium tabular-nums tracking-wide">
                {granth.nameEnglish}
                <span className="mx-1.5 opacity-60" aria-hidden="true">·</span>
                Track {track.code}
                <span className="mx-1.5 opacity-60" aria-hidden="true">·</span>
                {track.reference}
              </div>
              <h2 className="mt-1.5 font-hindi text-2xl sm:text-[32px] text-[#FFF8EC] leading-tight">
                {track.titleHindi}
              </h2>
              <p className="mt-0.5 text-sm text-[#E2D0B6] truncate">
                {track.titleEnglish}
                <span className="mx-1.5 opacity-60" aria-hidden="true">·</span>
                <span className="opacity-85">{track.verseType}</span>
              </p>
            </div>

            <div className="self-start sm:self-end flex items-center gap-2 shrink-0">
              {onPrev && (
                <button
                  type="button"
                  onClick={onPrev}
                  aria-label="Previous track"
                  className="min-h-[42px] min-w-[42px] rounded-xl bg-black/45 backdrop-blur-md text-[#FFF3D8] hover:bg-black/70 flex items-center justify-center transition-colors cursor-pointer"
                >
                  <SkipBack className="w-4 h-4" />
                </button>
              )}

              {isSongCapable && (
                <button
                  type="button"
                  onClick={onPlayAsSong}
                  className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-xl border border-[#F3D89A]/45 bg-black/45 backdrop-blur-md text-[#FFF3D8] font-medium text-sm hover:bg-black/70 active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Music className="w-4 h-4 text-[#F3CA74]" />
                  <span className="hidden sm:inline">
                    {isPlaying && playbackStyle !== 'recite' ? 'Playing Song' : 'Play as Song'}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={onPlayTrack}
                className="inline-flex items-center gap-2 min-h-[42px] px-5 py-2 rounded-xl bg-[var(--sv-accent)] text-[var(--sv-accent-ink)] font-semibold text-sm hover:bg-[var(--sv-accent-hover)] active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer shadow-lg"
              >
                {isPlaying ? (
                  <Pause className="w-4 h-4 fill-current" />
                ) : (
                  <Play className="w-4 h-4 fill-current" />
                )}
                <span>{isPlaying ? 'Pause' : 'Play'}</span>
              </button>

              {onNext && (
                <button
                  type="button"
                  onClick={onNext}
                  aria-label="Next track"
                  className="min-h-[42px] min-w-[42px] rounded-xl bg-black/45 backdrop-blur-md text-[#FFF3D8] hover:bg-black/70 flex items-center justify-center transition-colors cursor-pointer"
                >
                  <SkipForward className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Bhajan Song Accompaniment Controls */}
      {(isSongCapable || playbackStyle !== 'recite') && (
        <div className="rounded-2xl bg-[var(--sv-surface-alt)] px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors duration-300">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--sv-gold)]">
              <Music className="w-3.5 h-3.5 shrink-0" />
              <span>Bhajan Song Accompaniment</span>
            </div>
            <div className="mt-0.5 text-xs text-[var(--sv-text-muted)]">
              {raga.label}
              <span className="mx-1.5 opacity-60" aria-hidden="true">·</span>
              {raga.taalLabel}
              <span className="mx-1.5 opacity-60" aria-hidden="true">·</span>
              Harmonium, Tabla &amp; Manjira
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <div className="flex items-center gap-0.5 p-1 rounded-xl bg-[var(--sv-surface-inset)]">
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
              <div className="flex items-center gap-2 min-w-[120px]">
                <span className="text-[11px] text-[var(--sv-text-muted)] shrink-0">Music</span>
                <input
                  type="range"
                  min={0.08}
                  max={0.75}
                  step={0.02}
                  value={musicMix}
                  onChange={(e) => onMusicMixChange(Number(e.target.value))}
                  aria-label="Bhajan music accompaniment volume"
                  style={{ '--sv-pct': mixPct } as React.CSSProperties}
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

      {/* Open-canvas Reading Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-[var(--sv-border-subtle)]">
        <div className="flex flex-wrap items-center gap-1.5">
          <div
            role="group"
            aria-label="Verse text size"
            className="inline-flex items-center p-0.5 rounded-lg bg-[var(--sv-surface-inset)] border border-[var(--sv-border-subtle)]"
          >
            {(
              [
                { id: 'md', label: 'A-' },
                { id: 'lg', label: 'A' },
                { id: 'xl', label: 'A+' },
              ] as const
            ).map((sz) => (
              <button
                key={sz.id}
                type="button"
                onClick={() => setFontScale(sz.id)}
                className={`min-h-[34px] min-w-[34px] px-2 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                  fontScale === sz.id
                    ? 'bg-[var(--sv-surface)] text-[var(--sv-accent)] shadow-sm'
                    : 'text-[var(--sv-text-muted)] hover:text-[var(--sv-text-strong)]'
                }`}
              >
                {sz.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowTranslit((v) => !v)}
            className={`min-h-[38px] px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] transition-all border ${
              showTranslit
                ? 'border-[var(--sv-border-strong)] bg-[var(--sv-surface)] text-[var(--sv-accent)] font-semibold shadow-sm'
                : 'border-transparent text-[var(--sv-text-muted)] hover:bg-[var(--sv-surface-hover)]/70'
            }`}
          >
            Transliteration
          </button>

          <button
            type="button"
            onClick={() => {
              setAutoFollow((v) => !v);
              setFocusedLineIdx(null);
            }}
            className={`min-h-[38px] px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] transition-all border ${
              autoFollow
                ? 'border-[var(--sv-border-strong)] bg-[var(--sv-surface)] text-[var(--sv-accent)] font-semibold shadow-sm'
                : 'border-transparent text-[var(--sv-text-muted)] hover:bg-[var(--sv-surface-hover)]/70'
            }`}
          >
            Follow along
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleBookmark}
            aria-label="Toggle bookmark"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-[var(--sv-border-subtle)] bg-[var(--sv-surface)] text-[var(--sv-text-muted)] hover:text-[var(--sv-text-strong)] hover:bg-[var(--sv-surface-hover)]/70 cursor-pointer active:scale-[0.95] transition-all"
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
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-[var(--sv-border-subtle)] bg-[var(--sv-surface)] text-[var(--sv-text-muted)] hover:text-[var(--sv-text-strong)] hover:bg-[var(--sv-surface-hover)]/70 cursor-pointer active:scale-[0.95] transition-all"
          >
            {copied ? <Check className="w-4 h-4 text-[var(--sv-success)]" /> : <Copy className="w-4 h-4" />}
          </button>

          {isSavedOffline ? (
            <>
              <button
                type="button"
                onClick={onExportWav}
                title="Download audio file to device"
                className="min-h-[40px] px-3 rounded-lg border border-[var(--sv-border-subtle)] bg-[var(--sv-surface)] text-xs font-medium text-[var(--sv-gold)] hover:bg-[var(--sv-surface-hover)]/70 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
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
              className="min-h-[40px] px-3.5 rounded-lg border border-[var(--sv-border)] bg-[var(--sv-surface-alt)] text-xs font-semibold text-[var(--sv-gold)] hover:bg-[var(--sv-surface-hover)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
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

      {/* Primary Interactive Devanagari Verse Sanctum */}
      <div className="sv-panel rounded-[22px] p-5 sm:p-9 text-center">
        <div className="mb-5 flex items-center justify-center gap-3">
          <span className="sv-ornament-rule flex-1 max-w-[72px]" aria-hidden="true" />
          <span className="text-[11px] text-[var(--sv-text-subtle)] tracking-wide">
            {focusedLineIdx !== null
              ? 'Line focused · tap again to clear'
              : autoFollow && isPlaying
                ? 'Following playback · tap any line to jump'
                : 'Tap any line to highlight your place'}
          </span>
          <span className="sv-ornament-rule flex-1 max-w-[72px]" aria-hidden="true" />
        </div>
        <div className="space-y-1.5 sm:space-y-2.5 max-w-[38ch] mx-auto">
          {track.devanagari.map((line, i) => {
            const isSectionHeading = line.trim().endsWith('—');
            const isActive = activeHighlightIdx === i;
            if (isSectionHeading) {
              return (
                <p
                  key={i}
                  className={`font-hindi text-base sm:text-lg font-medium text-[var(--sv-gold)] tracking-wider ${
                    i > 0 ? 'pt-6 pb-1' : 'pb-1'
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
                onClick={() => handleLineClick(i)}
                className={`block w-full rounded-xl px-4 py-1.5 transition-all duration-200 cursor-pointer font-hindi tracking-wide text-center ${verseSizeClass} ${
                  isActive
                    ? 'bg-[var(--sv-surface-alt)] ring-1 ring-[var(--sv-border-strong)] text-[var(--sv-text-strong)] shadow-sm scale-[1.015]'
                    : activeHighlightIdx !== null
                      ? 'text-[var(--sv-text-muted)] opacity-55 hover:opacity-100 hover:bg-[var(--sv-surface-hover)]/60'
                      : 'text-[var(--sv-text-strong)] hover:bg-[var(--sv-surface-hover)]/60'
                }`}
              >
                {line}
              </button>
            );
          })}
        </div>

        {showTranslit && (
          <div className="mt-8 pt-6 space-y-1.5 relative">
            <div className="sv-ornament-rule absolute top-0 left-1/2 -translate-x-1/2 w-40" aria-hidden="true" />
            {track.transliteration.map((line, i) => (
              <p key={i} className="text-sm sm:text-[15px] italic text-[var(--sv-text-muted)] leading-relaxed">
                {line}
              </p>
            ))}
          </div>
        )}
      </div>

      {/* Bhavarth / Meaning Toggle */}
      <div className="sv-panel rounded-[22px] p-6 sm:p-7">
        <div className="flex items-center justify-between gap-4 pb-3.5 border-b border-[var(--sv-border-subtle)]">
          <h3 className="font-display text-sm tracking-wide font-semibold text-[var(--sv-gold)]">
            {meaningLang === 'hindi' ? 'भावार्थ · Hindi Meaning' : 'Meaning in English'}
          </h3>
          <div className="flex items-center gap-0.5 p-1 rounded-xl bg-[var(--sv-surface-inset)]">
            <button
              type="button"
              onClick={() => setMeaningLang('hindi')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                meaningLang === 'hindi'
                  ? 'bg-[var(--sv-surface)] text-[var(--sv-text-strong)] shadow-sm'
                  : 'text-[var(--sv-text-muted)] hover:text-[var(--sv-text)]'
              }`}
            >
              हिन्दी
            </button>
            <button
              type="button"
              onClick={() => setMeaningLang('english')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                meaningLang === 'english'
                  ? 'bg-[var(--sv-surface)] text-[var(--sv-text-strong)] shadow-sm'
                  : 'text-[var(--sv-text-muted)] hover:text-[var(--sv-text)]'
              }`}
            >
              English
            </button>
          </div>
        </div>
        <p
          className={`mt-4 text-[var(--sv-text-body)] leading-relaxed max-w-[68ch] ${
            meaningLang === 'hindi' ? 'font-hindi text-lg sm:text-xl leading-[1.85]' : 'text-[15px] sm:text-base'
          }`}
        >
          {meaningLang === 'hindi' ? track.meaningHindi : track.meaningEnglish}
        </p>
      </div>

      {/* Seamless Previous / Next Chapter Navigation Cards */}
      {(prevTrack || nextTrack) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {prevTrack && onPrev ? (
            <button
              type="button"
              onClick={onPrev}
              className="sv-interactive-card sv-panel rounded-2xl hover:bg-[var(--sv-surface-hover)] p-4 flex items-center gap-3 text-left cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5 text-[var(--sv-gold)] shrink-0" />
              <div className="min-w-0">
                <div className="text-[11px] font-mono text-[var(--sv-text-subtle)] tabular-nums">
                  Previous · {prevTrack.code}
                </div>
                <div className="font-hindi text-base text-[var(--sv-text-strong)] truncate">
                  {prevTrack.titleHindi}
                </div>
              </div>
            </button>
          ) : (
            <div />
          )}

          {nextTrack && onNext && (
            <button
              type="button"
              onClick={onNext}
              className="sv-interactive-card sv-panel rounded-2xl hover:bg-[var(--sv-surface-hover)] p-4 flex items-center justify-end gap-3 text-right cursor-pointer"
            >
              <div className="min-w-0">
                <div className="text-[11px] font-mono text-[var(--sv-text-subtle)] tabular-nums">
                  Next · {nextTrack.code}
                </div>
                <div className="font-hindi text-base text-[var(--sv-text-strong)] truncate">
                  {nextTrack.titleHindi}
                </div>
              </div>
              <ChevronRight className="w-5 h-5 text-[var(--sv-gold)] shrink-0" />
            </button>
          )}
        </div>
      )}
    </div>
  );
};
