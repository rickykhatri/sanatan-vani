import React, { useState } from 'react';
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
      {/* Chapter header with scenic artwork */}
      <div className="relative overflow-hidden rounded-2xl border border-[#4A2E1D] bg-[#24150D]">
        <div className="relative h-36 sm:h-44 w-full">
          <img
            src={kanda.coverImage}
            alt={kanda.nameEnglish}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#24150D] via-[#24150D]/55 to-transparent" />
          <div className="absolute bottom-4 left-5 right-5 flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <div className="text-xs text-[#E5C178] font-medium tabular-nums">
                {granth.nameEnglish}
                <span className="mx-1.5" aria-hidden="true">·</span>
                Track {track.code}
                <span className="mx-1.5" aria-hidden="true">·</span>
                {track.reference}
                <span className="mx-1.5" aria-hidden="true">·</span>
                {track.verseType}
              </div>
              <h2 className="mt-1 font-hindi text-2xl sm:text-3xl text-[#FFF5E2] leading-tight">
                {track.titleHindi}
              </h2>
              <p className="text-sm text-[#D6C2A8]">{track.titleEnglish}</p>
            </div>

            <div className="self-start sm:self-end flex items-center gap-2 shrink-0">
              {isSongCapable && (
                <button
                  type="button"
                  onClick={onPlayAsSong}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-xl border border-[#F2D28B]/60 bg-[#3B2113]/95 text-[#FFF0CE] font-semibold text-sm hover:bg-[#4F2C18] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Music className="w-4 h-4 text-[#F5C669]" />
                  <span>{isPlaying && playbackStyle !== 'recite' ? 'Playing Song' : 'Play as Song'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onPlayTrack}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-[#D9822B] text-[#1A0D07] font-semibold text-sm hover:bg-[#E8943A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
        <div className="rounded-xl border border-[#5A3921] bg-[#28160E] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#F5D692]">
              <Music className="w-3.5 h-3.5 shrink-0" />
              <span>Bhajan Song Accompaniment</span>
            </div>
            <div className="mt-0.5 text-[11px] text-[#CBB295]">
              {raga.label}
              <span className="mx-1.5" aria-hidden="true">·</span>
              {raga.taalLabel}
              <span className="mx-1.5" aria-hidden="true">·</span>
              Harmonium, Tabla &amp; Manjira (offline)
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#190E08] border border-[#442A1A]">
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
                      ? 'bg-[#D9822B] text-[#1A0D07] font-semibold'
                      : 'text-[#C4AE94] hover:text-[#FFF1D6]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {playbackStyle !== 'recite' && (
              <div className="flex items-center gap-2 min-w-[116px]">
                <span className="text-[11px] text-[#CBB295] shrink-0">Music</span>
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
        <div className="rounded-xl border border-[#8C5328] bg-[#361D10] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-sm text-[#F4D9A8] leading-relaxed">{errorMessage}</p>
          <button
            type="button"
            onClick={onUseBrowserSpeech}
            className="min-h-[40px] px-3.5 py-2 rounded-lg border border-[#C89B4B]/45 bg-[#4D2A17] text-xs font-semibold text-[#FFF2D4] hover:bg-[#5E341D] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Use Device Voice
          </button>
        </div>
      )}

      {/* Action & reading controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#3D2518]">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              setFontScale((prev) => (prev === 'md' ? 'lg' : prev === 'lg' ? 'xl' : 'md'))
            }
            className="min-h-[40px] px-3 rounded-lg border border-[#4A2E1D] bg-[#24150D] text-xs font-medium text-[#E4CFAF] hover:bg-[#321E13] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Text size: {fontScale.toUpperCase()}
          </button>

          <button
            type="button"
            onClick={() => setShowTranslit((v) => !v)}
            className={`min-h-[40px] px-3 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              showTranslit
                ? 'border-[#C89B4B]/55 bg-[#3A2214] text-[#F2D28B]'
                : 'border-[#4A2E1D] bg-[#24150D] text-[#C4AE94] hover:bg-[#321E13]'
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
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-[#4A2E1D] bg-[#24150D] text-[#E4CFAF] hover:bg-[#321E13] cursor-pointer"
          >
            {isBookmarked ? (
              <BookmarkCheck className="w-4 h-4 text-[#F2D28B]" />
            ) : (
              <Bookmark className="w-4 h-4" />
            )}
          </button>

          <button
            type="button"
            onClick={handleCopy}
            aria-label="Copy verse text"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-[#4A2E1D] bg-[#24150D] text-[#E4CFAF] hover:bg-[#321E13] cursor-pointer"
          >
            {copied ? <Check className="w-4 h-4 text-[#A8DAB0]" /> : <Copy className="w-4 h-4" />}
          </button>

          {isSavedOffline ? (
            <>
              <button
                type="button"
                onClick={onExportWav}
                title="Download WAV file to device"
                className="min-h-[40px] px-3 rounded-lg border border-[#5B4529] bg-[#2C1C10] text-xs font-medium text-[#E8CFA0] hover:bg-[#3B2616] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FileDown className="w-4 h-4" />
                <span>WAV</span>
              </button>
              <button
                type="button"
                onClick={onRemoveOffline}
                title="Remove cached offline audio"
                className="min-h-[40px] px-3 rounded-lg border border-[#4F6B4E] bg-[#1F2E20] text-xs font-medium text-[#B8DFBE] hover:bg-[#293D2A] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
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
              className="min-h-[40px] px-3.5 rounded-lg border border-[#C89B4B]/45 bg-[#331E12] text-xs font-semibold text-[#F2D28B] hover:bg-[#422717] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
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

      {/* Primary Devanagari Verse Card */}
      <div className="rounded-2xl border border-[#4A2E1D] bg-[#22140C] p-6 sm:p-8 text-center">
        <div className="space-y-3 sm:space-y-4">
          {track.devanagari.map((line, i) => {
            const isSectionHeading = line.trim().endsWith('—');
            return isSectionHeading ? (
              <p
                key={i}
                className={`font-hindi text-base sm:text-lg font-medium text-[#E5C178] tracking-wider ${
                  i > 0 ? 'pt-4' : ''
                }`}
              >
                {line}
              </p>
            ) : (
              <p key={i} className={`font-hindi text-[#FFF4DF] tracking-wide ${verseSizeClass}`}>
                {line}
              </p>
            );
          })}
        </div>

        {showTranslit && (
          <div className="mt-6 pt-5 border-t border-[#3E2618] space-y-1.5">
            {track.transliteration.map((line, i) => (
              <p key={i} className="text-sm sm:text-[15px] italic text-[#CCB599] leading-relaxed">
                {line}
              </p>
            ))}
          </div>
        )}
      </div>

      {/* Bhavarth / Meaning Toggle */}
      <div className="rounded-2xl border border-[#4A2E1D] bg-[#20130C] p-5 sm:p-6">
        <div className="flex items-center justify-between gap-4 pb-3 border-b border-[#3A2417]">
          <h3 className="text-sm font-semibold text-[#F2D28B]">
            {meaningLang === 'hindi' ? 'भावार्थ (Meaning in Hindi)' : 'Meaning in English'}
          </h3>
          <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#160C07] border border-[#3E2618]">
            <button
              type="button"
              onClick={() => setMeaningLang('hindi')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                meaningLang === 'hindi'
                  ? 'bg-[#3C2315] text-[#FFF1D6]'
                  : 'text-[#B59C80] hover:text-[#F5ECDE]'
              }`}
            >
              हिन्दी
            </button>
            <button
              type="button"
              onClick={() => setMeaningLang('english')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                meaningLang === 'english'
                  ? 'bg-[#3C2315] text-[#FFF1D6]'
                  : 'text-[#B59C80] hover:text-[#F5ECDE]'
              }`}
            >
              English
            </button>
          </div>
        </div>
        <p
          className={`mt-4 text-[#E6D6BF] leading-relaxed max-w-[70ch] ${
            meaningLang === 'hindi' ? 'font-hindi text-lg sm:text-xl leading-[1.8]' : 'text-[15px] sm:text-base'
          }`}
        >
          {meaningLang === 'hindi' ? track.meaningHindi : track.meaningEnglish}
        </p>
      </div>
    </div>
  );
};
