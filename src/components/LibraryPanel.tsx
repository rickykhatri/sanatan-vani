import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  Check,
  Download,
  HardDrive,
  Loader2,
  Music,
  Play,
  Search,
  X,
} from 'lucide-react';
import {
  formatTime,
  getGranthById,
  getKandaById,
  GRANTHS,
  KANDAS,
} from '../data/ramayanCatalog';
import { GranthId, KandaId, RamayanTrack } from '../types';

interface LibraryPanelProps {
  tracks: RamayanTrack[];
  activeTrackId: string;
  isPlaying: boolean;
  offlineTrackIds: Set<string>;
  serverCachedIds?: Set<string>;
  serverCooldownSec?: number;
  downloadingTrackIds: Set<string>;
  bookmarkedIds: Set<string>;
  searchInputRef?: React.RefObject<HTMLInputElement | null>;
  onSelectTrack: (track: RamayanTrack) => void;
  onPlayAsSong?: (track: RamayanTrack) => void;
  onDownloadTrack: (track: RamayanTrack) => void;
}

function isSongCapableTrack(track: RamayanTrack): boolean {
  return (
    track.verseType === 'Bhajan' ||
    track.verseType === 'Aarti' ||
    track.verseType === 'Chalisa' ||
    track.kanda === 'bhajan' ||
    track.id === 'bhagwat-29' ||
    track.id === 'shiv-57'
  );
}

export const LibraryPanel: React.FC<LibraryPanelProps> = ({
  tracks,
  activeTrackId,
  isPlaying,
  offlineTrackIds,
  serverCachedIds,
  serverCooldownSec = 0,
  downloadingTrackIds,
  bookmarkedIds,
  searchInputRef,
  onSelectTrack,
  onPlayAsSong,
  onDownloadTrack,
}) => {
  const [selectedGranth, setSelectedGranth] = useState<'all' | GranthId>('all');
  const [filter, setFilter] = useState<'all' | 'bookmarks' | 'offline' | 'songs' | KandaId>('all');
  const [query, setQuery] = useState('');

  const granthCounts = useMemo(() => {
    const counts: Record<GranthId, number> = {
      ramayan: 0,
      bhagwat: 0,
      mahabharat: 0,
      shivpuran: 0,
      bhajan: 0,
    };
    tracks.forEach((t) => {
      const g = getKandaById(t.kanda).granth;
      counts[g] += 1;
    });
    return counts;
  }, [tracks]);

  const songCount = useMemo(() => tracks.filter(isSongCapableTrack).length, [tracks]);

  const handleSelectGranth = (next: 'all' | GranthId) => {
    setSelectedGranth(next);
    setFilter('all');
  };

  const visibleKandas = useMemo(() => {
    if (selectedGranth === 'ramayan') return KANDAS.filter((k) => k.granth === 'ramayan');
    if (selectedGranth === 'all') return KANDAS.filter((k) => k.granth === 'ramayan');
    return [];
  }, [selectedGranth]);

  const filteredTracks = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tracks.filter((t) => {
      const kanda = getKandaById(t.kanda);
      const granth = getGranthById(kanda.granth);
      if (filter === 'bookmarks' && !bookmarkedIds.has(t.id)) return false;
      if (filter === 'offline' && !offlineTrackIds.has(t.id)) return false;
      if (filter === 'songs' && !isSongCapableTrack(t)) return false;
      if (selectedGranth !== 'all' && kanda.granth !== selectedGranth) return false;
      if (
        filter !== 'all' &&
        filter !== 'bookmarks' &&
        filter !== 'offline' &&
        filter !== 'songs' &&
        t.kanda !== filter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        t.code.includes(q) ||
        t.titleHindi.toLowerCase().includes(q) ||
        t.titleEnglish.toLowerCase().includes(q) ||
        t.reference.toLowerCase().includes(q) ||
        kanda.nameEnglish.toLowerCase().includes(q) ||
        granth.nameEnglish.toLowerCase().includes(q) ||
        granth.nameHindi.toLowerCase().includes(q) ||
        granth.shortLabel.toLowerCase().includes(q)
      );
    });
  }, [tracks, selectedGranth, filter, query, bookmarkedIds, offlineTrackIds]);

  const activeGranthInfo = selectedGranth !== 'all' ? getGranthById(selectedGranth) : null;

  return (
    <div className="sv-fade-up space-y-4">
      {/* Search bar right at the top for instant track lookup */}
      <div className="relative">
        <Search className="w-4 h-4 text-[var(--sv-text-subtle)] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          ref={searchInputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search track (01–69), Ramayan, Bhagwat, Shiv Puran, or Bhajan..."
          className="sv-panel w-full min-h-[48px] pl-11 pr-11 rounded-2xl text-sm text-[var(--sv-text)] placeholder:text-[var(--sv-text-subtle)] focus:outline-none focus:border-[var(--sv-border-strong)] transition-colors"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="Clear search"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-[var(--sv-text-muted)] hover:text-[var(--sv-text-strong)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Illustrated Scripture & Puran Selector Cards */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <span className="font-display text-xs tracking-wider font-semibold text-[var(--sv-gold)]">
            Browse by Scripture
          </span>
          {selectedGranth !== 'all' && (
            <button
              type="button"
              onClick={() => handleSelectGranth('all')}
              className="text-xs font-medium text-[var(--sv-accent)] hover:underline cursor-pointer transition-colors"
            >
              Show All ({tracks.length})
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          {GRANTHS.map((granth) => {
            const active = selectedGranth === granth.id;
            const count = granthCounts[granth.id];
            return (
              <button
                key={granth.id}
                type="button"
                onClick={() => handleSelectGranth(active ? 'all' : granth.id)}
                className={`sv-interactive-card group relative overflow-hidden text-left rounded-2xl h-[78px] sm:h-[88px] cursor-pointer flex flex-col justify-end p-3 transition-all ${
                  active
                    ? 'ring-2 ring-[var(--sv-accent)] shadow-md'
                    : 'ring-1 ring-[var(--sv-border)] hover:ring-[var(--sv-border-strong)]'
                }`}
              >
                <img
                  src={granth.coverImage}
                  alt={granth.nameEnglish}
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                />
                <div
                  className="absolute inset-0"
                  style={{
                    background: active
                      ? 'linear-gradient(to top, rgba(12, 7, 4, 0.94) 15%, rgba(12, 7, 4, 0.36) 100%)'
                      : 'linear-gradient(to top, rgba(12, 7, 4, 0.9) 10%, rgba(12, 7, 4, 0.4) 100%)',
                  }}
                />
                <div className="relative z-10 min-w-0">
                  <div className="font-hindi text-[14px] sm:text-[15px] leading-snug text-[#FFF8EC] truncate">
                    {granth.nameHindi}
                  </div>
                  <div className="mt-0.5 flex items-center justify-between gap-1 text-[11px]">
                    <span
                      className={`font-medium truncate ${
                        active ? 'text-[#F5CF7E]' : 'text-[#E6D4BC]'
                      }`}
                    >
                      {granth.shortLabel}
                    </span>
                    <span className="font-mono text-[#D2C0A6] tabular-nums shrink-0 opacity-90">
                      {count}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Calm tonal quick filters */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => {
            setSelectedGranth('all');
            setFilter('all');
          }}
          className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs whitespace-nowrap shrink-0 cursor-pointer transition-colors border ${
            selectedGranth === 'all' && filter === 'all'
              ? 'bg-[var(--sv-accent)] border-[var(--sv-accent)] text-[var(--sv-accent-ink)] font-semibold'
              : 'bg-[var(--sv-surface)] border-[var(--sv-border-subtle)] text-[var(--sv-text-muted)] hover:text-[var(--sv-text-strong)] hover:bg-[var(--sv-surface-hover)]/60 font-medium'
          }`}
        >
          All ({tracks.length})
        </button>
        <button
          type="button"
          onClick={() => {
            setSelectedGranth('all');
            setFilter('songs');
          }}
          className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs whitespace-nowrap shrink-0 cursor-pointer transition-colors inline-flex items-center gap-1.5 border ${
            filter === 'songs'
              ? 'bg-[var(--sv-accent)] border-[var(--sv-accent)] text-[var(--sv-accent-ink)] font-semibold'
              : 'bg-[var(--sv-surface)] border-[var(--sv-border-subtle)] text-[var(--sv-text-muted)] hover:text-[var(--sv-text-strong)] hover:bg-[var(--sv-surface-hover)]/60 font-medium'
          }`}
        >
          <Music className="w-3.5 h-3.5" />
          <span>Songs ({songCount})</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setSelectedGranth('all');
            setFilter('offline');
          }}
          className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs whitespace-nowrap shrink-0 cursor-pointer transition-colors inline-flex items-center gap-1.5 border ${
            filter === 'offline'
              ? 'bg-[var(--sv-accent)] border-[var(--sv-accent)] text-[var(--sv-accent-ink)] font-semibold'
              : 'bg-[var(--sv-surface)] border-[var(--sv-border-subtle)] text-[var(--sv-text-muted)] hover:text-[var(--sv-text-strong)] hover:bg-[var(--sv-surface-hover)]/60 font-medium'
          }`}
        >
          <HardDrive className="w-3.5 h-3.5" />
          <span>Saved ({offlineTrackIds.size})</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setSelectedGranth('all');
            setFilter('bookmarks');
          }}
          className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs whitespace-nowrap shrink-0 cursor-pointer transition-colors inline-flex items-center gap-1.5 border ${
            filter === 'bookmarks'
              ? 'bg-[var(--sv-accent)] border-[var(--sv-accent)] text-[var(--sv-accent-ink)] font-semibold'
              : 'bg-[var(--sv-surface)] border-[var(--sv-border-subtle)] text-[var(--sv-text-muted)] hover:text-[var(--sv-text-strong)] hover:bg-[var(--sv-surface-hover)]/60 font-medium'
          }`}
        >
          <Bookmark className="w-3.5 h-3.5" />
          <span>Marks ({bookmarkedIds.size})</span>
        </button>
        <button
          type="button"
          onClick={() => {
            const chalisa = tracks.find((t) => t.id === 'stuti-23-full' || t.code === '23');
            if (chalisa) onSelectTrack(chalisa);
          }}
          className="min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors border border-[var(--sv-border)] bg-[var(--sv-surface-alt)] text-[var(--sv-gold)] hover:bg-[var(--sv-surface-hover)]"
        >
          Hanuman Chalisa
        </button>
        {visibleKandas.map((kanda) => (
          <button
            key={kanda.id}
            type="button"
            onClick={() => {
              setSelectedGranth('ramayan');
              setFilter(kanda.id);
            }}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs whitespace-nowrap shrink-0 cursor-pointer transition-colors border ${
              filter === kanda.id
                ? 'bg-[var(--sv-accent)] border-[var(--sv-accent)] text-[var(--sv-accent-ink)] font-semibold'
                : 'bg-[var(--sv-surface)] border-[var(--sv-border-subtle)] text-[var(--sv-text-muted)] hover:text-[var(--sv-text-strong)] hover:bg-[var(--sv-surface-hover)]/60 font-medium'
            }`}
          >
            {kanda.nameEnglish}
          </button>
        ))}
      </div>

      {/* Concise Granth / Puran context strip when one scripture is selected */}
      {activeGranthInfo && (
        <div className="rounded-2xl bg-[var(--sv-surface-alt)] px-4 py-3 flex items-center justify-between gap-3 text-xs text-[var(--sv-text-body)] leading-relaxed">
          <div className="min-w-0">
            <span className="font-semibold text-[var(--sv-gold)]">
              {activeGranthInfo.nameEnglish} ({activeGranthInfo.nameHindi})
            </span>
            <span className="mx-1.5 opacity-60" aria-hidden="true">·</span>
            <span>{activeGranthInfo.categoryLabel}</span>
            <span className="mx-1.5 opacity-60" aria-hidden="true">·</span>
            <span>{activeGranthInfo.subtitle}</span>
          </div>
          <span className="font-mono text-[var(--sv-gold)] tabular-nums shrink-0">
            {filteredTracks.length} tracks
          </span>
        </div>
      )}

      {/* Track booklet rows */}
      <div className="sv-panel rounded-[22px] divide-y divide-[var(--sv-border-subtle)] overflow-hidden">
        {filteredTracks.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm text-[var(--sv-text-muted)]">
              {filter === 'bookmarks'
                ? 'No bookmarked verses yet. Tap Mark on the device or lyrics view to save your favorites.'
                : filter === 'offline'
                  ? 'No saved offline tracks yet. Tap the download icon on any track or visit Offline Vault.'
                  : 'No matching tracks found.'}
            </p>
          </div>
        ) : (
          filteredTracks.map((track) => {
            const isActive = track.id === activeTrackId;
            const isSaved = offlineTrackIds.has(track.id);
            const isDl = downloadingTrackIds.has(track.id);
            const kanda = getKandaById(track.kanda);
            const granth = getGranthById(kanda.granth);

            return (
              <div
                key={track.id}
                className={`flex items-center gap-3 px-4 py-3 transition-colors ${
                  isActive ? 'bg-[var(--sv-surface-alt)]' : 'hover:bg-[var(--sv-surface-hover)]'
                }`}
              >
                {/* Track number / live equalizer / play affordance */}
                <button
                  type="button"
                  onClick={() => onSelectTrack(track)}
                  className="flex items-center gap-3 flex-1 min-w-0 text-left min-h-[44px] cursor-pointer"
                >
                  <div
                    className={`w-10 h-10 rounded-xl shrink-0 flex items-center justify-center font-mono text-xs font-semibold tabular-nums border transition-colors ${
                      isActive
                        ? 'bg-[var(--sv-accent)] border-[var(--sv-border-strong)] text-[var(--sv-accent-ink)]'
                        : 'bg-[var(--sv-surface-inset)] border-[var(--sv-border)] text-[var(--sv-gold)]'
                    }`}
                  >
                    {isActive && isPlaying ? (
                      <div aria-hidden="true" className="sv-eq-playing flex items-end gap-[2px] h-3.5">
                        <span className="sv-eq-bar w-[2.5px] h-full rounded-full bg-current" />
                        <span className="sv-eq-bar w-[2.5px] h-full rounded-full bg-current" />
                        <span className="sv-eq-bar w-[2.5px] h-full rounded-full bg-current" />
                      </div>
                    ) : isActive ? (
                      <Play className="w-4 h-4 fill-current ml-0.5" />
                    ) : (
                      track.code
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`font-hindi text-base sm:text-[17px] leading-snug truncate ${
                          isActive ? 'text-[var(--sv-text-strong)] font-medium' : 'text-[var(--sv-text)]'
                        }`}
                      >
                        {track.titleHindi}
                      </span>
                      {bookmarkedIds.has(track.id) && (
                        <Bookmark className="w-3.5 h-3.5 text-[var(--sv-accent)] shrink-0 fill-current" />
                      )}
                    </div>
                    <div className="text-xs text-[var(--sv-text-muted)] truncate flex items-center gap-1.5">
                      <span className="text-[var(--sv-gold)] font-medium shrink-0">
                        {granth.shortLabel}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{track.titleEnglish}</span>
                      <span className="hidden sm:inline" aria-hidden="true">·</span>
                      <span className="hidden sm:inline font-mono tabular-nums shrink-0">
                        {formatTime(track.durationSec)}
                      </span>
                      {isSaved ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[var(--sv-success)] shrink-0">Saved</span>
                        </>
                      ) : serverCachedIds?.has(track.id) ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[var(--sv-gold)] shrink-0">Studio Ready</span>
                        </>
                      ) : serverCooldownSec > 0 ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[var(--sv-text-subtle)] shrink-0">Device Voice</span>
                        </>
                      ) : null}
                    </div>
                  </div>
                </button>

                {/* Play as Song button on Bhajan / Aarti / Chalisa tracks */}
                {onPlayAsSong && isSongCapableTrack(track) && (
                  <button
                    type="button"
                    onClick={() => onPlayAsSong(track)}
                    title="Play as Bhajan song with harmonium & tabla"
                    aria-label={`Play ${track.titleEnglish} as song`}
                    className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center shrink-0 text-[var(--sv-gold)] hover:bg-[var(--sv-surface-inset)] transition-colors cursor-pointer"
                  >
                    <Music className="w-4 h-4" />
                  </button>
                )}

                {/* Save offline button */}
                <button
                  type="button"
                  onClick={() => onDownloadTrack(track)}
                  disabled={isDl}
                  aria-label={isSaved ? 'Saved offline' : `Save track ${track.code} offline`}
                  className={`min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                    isSaved
                      ? 'text-[var(--sv-success)] hover:bg-[var(--sv-success-bg)]'
                      : 'text-[var(--sv-text-muted)] hover:text-[var(--sv-gold)] hover:bg-[var(--sv-surface-inset)]'
                  }`}
                >
                  {isDl ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[var(--sv-accent)]" />
                  ) : isSaved ? (
                    <Check className="w-4 h-4" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
