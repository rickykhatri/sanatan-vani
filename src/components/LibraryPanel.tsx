import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  Check,
  Download,
  Loader2,
  Music,
  Pause,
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
  onSelectTrack: (track: RamayanTrack) => void;
  onPlayAsSong?: (track: RamayanTrack) => void;
  onDownloadTrack: (track: RamayanTrack) => void;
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
  onSelectTrack,
  onPlayAsSong,
  onDownloadTrack,
}) => {
  const [selectedGranth, setSelectedGranth] = useState<'all' | GranthId>('all');
  const [filter, setFilter] = useState<'all' | 'bookmarks' | KandaId>('all');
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
      if (selectedGranth !== 'all' && kanda.granth !== selectedGranth) return false;
      if (filter !== 'all' && filter !== 'bookmarks' && t.kanda !== filter) return false;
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
  }, [tracks, selectedGranth, filter, query, bookmarkedIds]);

  const activeGranthInfo = selectedGranth !== 'all' ? getGranthById(selectedGranth) : null;

  return (
    <div className="space-y-4">
      {/* Puran / Granth Identifier Selector */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#C9AE84]">
            Scripture &amp; Puran Library
          </span>
          {selectedGranth !== 'all' && (
            <button
              type="button"
              onClick={() => handleSelectGranth('all')}
              className="text-xs font-medium text-[#E5C178] hover:text-[#FFF0CE] cursor-pointer"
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
                className={`text-left rounded-xl border p-3 min-h-[68px] transition-all cursor-pointer flex flex-col justify-between ${
                  active
                    ? 'border-[#D9822B] bg-[#3B2113] shadow-[inset_0_1px_0_rgba(247,214,146,0.28)]'
                    : 'border-[#422819] bg-[#22140C] hover:bg-[#2D1A10]'
                }`}
              >
                <div className="font-hindi text-[15px] leading-snug text-[#FFF3DC] truncate">
                  {granth.nameHindi}
                </div>
                <div className="mt-1 flex items-center justify-between gap-1 text-[11px]">
                  <span
                    className={`font-semibold truncate ${
                      active ? 'text-[#F5D692]' : 'text-[#CCB599]'
                    }`}
                  >
                    {granth.shortLabel}
                  </span>
                  <span className="font-mono text-[#B09270] tabular-nums shrink-0">{count}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Search bar */}
      <div className="relative">
        <Search className="w-4 h-4 text-[#A98F74] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search track (01–66), Ramayan, Bhagwat, Shiv Puran, or Bhajan..."
          className="w-full min-h-[46px] pl-10 pr-10 rounded-xl border border-[#4A2E1D] bg-[#21130C] text-sm text-[#F5ECDE] placeholder:text-[#8E755B] focus:outline-none focus:border-[#C89B4B]"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="Clear search"
            className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#B59C80] hover:text-[#F5ECDE] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Secondary quick filters */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => {
            setSelectedGranth('all');
            setFilter('all');
          }}
          className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
            selectedGranth === 'all' && filter === 'all'
              ? 'bg-[#D9822B] text-[#1A0D07] font-semibold'
              : 'bg-[#26160E] text-[#CCB599] border border-[#422819] hover:bg-[#331E13]'
          }`}
        >
          All ({tracks.length})
        </button>
        <button
          type="button"
          onClick={() => {
            setSelectedGranth('all');
            setFilter('bookmarks');
          }}
          className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors inline-flex items-center gap-1.5 ${
            filter === 'bookmarks'
              ? 'bg-[#D9822B] text-[#1A0D07] font-semibold'
              : 'bg-[#26160E] text-[#CCB599] border border-[#422819] hover:bg-[#331E13]'
          }`}
        >
          <Bookmark className="w-3.5 h-3.5" />
          <span>Saved Marks ({bookmarkedIds.size})</span>
        </button>
        <button
          type="button"
          onClick={() => {
            const chalisa = tracks.find((t) => t.id === 'stuti-23-full' || t.code === '23');
            if (chalisa) onSelectTrack(chalisa);
          }}
          className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors border border-[#C89B4B]/50 bg-[#382114] text-[#F2D28B] hover:bg-[#492B1A]"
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
            className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              filter === kanda.id
                ? 'bg-[#D9822B] text-[#1A0D07] font-semibold'
                : 'bg-[#26160E] text-[#CCB599] border border-[#422819] hover:bg-[#331E13]'
            }`}
          >
            {kanda.nameEnglish}
          </button>
        ))}
      </div>

      {/* Concise Granth / Puran context strip when one scripture is selected */}
      {activeGranthInfo && (
        <div className="rounded-xl border border-[#C89B4B]/35 bg-[#28160E] px-4 py-3 text-xs text-[#E8CFA0] leading-relaxed">
          <span className="font-semibold text-[#F5D692]">
            {activeGranthInfo.nameEnglish} ({activeGranthInfo.nameHindi})
          </span>
          <span className="mx-1.5 text-[#C89B4B]" aria-hidden="true">·</span>
          <span>{activeGranthInfo.categoryLabel}</span>
          <span className="mx-1.5 text-[#C89B4B]" aria-hidden="true">·</span>
          <span>{activeGranthInfo.subtitle}</span>
        </div>
      )}

      {/* Track booklet rows */}
      <div className="rounded-2xl border border-[#4A2E1D] bg-[#20130C] divide-y divide-[#332015] overflow-hidden">
        {filteredTracks.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm text-[#C4AE94]">
              {filter === 'bookmarks'
                ? 'No bookmarked verses yet. Tap Mark on the device or lyrics view to save your favorites.'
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
                  isActive ? 'bg-[#351E13]' : 'hover:bg-[#291910]'
                }`}
              >
                {/* Track number / play affordance */}
                <button
                  type="button"
                  onClick={() => onSelectTrack(track)}
                  className="flex items-center gap-3 flex-1 min-w-0 text-left min-h-[44px] cursor-pointer"
                >
                  <div
                    className={`w-10 h-10 rounded-xl shrink-0 flex items-center justify-center font-mono text-xs font-semibold tabular-nums border ${
                      isActive
                        ? 'bg-[#D9822B] border-[#F2D28B]/70 text-[#1A0D07]'
                        : 'bg-[#2C1A10] border-[#4A2E1D] text-[#E5C178]'
                    }`}
                  >
                    {isActive && isPlaying ? (
                      <Pause className="w-4 h-4 fill-current" />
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
                          isActive ? 'text-[#FFF4DF]' : 'text-[#F1E4D0]'
                        }`}
                      >
                        {track.titleHindi}
                      </span>
                      {bookmarkedIds.has(track.id) && (
                        <Bookmark className="w-3.5 h-3.5 text-[#E5C178] shrink-0 fill-current" />
                      )}
                    </div>
                    <div className="text-xs text-[#BFA68A] truncate flex items-center gap-1.5">
                      <span className="text-[#E5C178] font-medium shrink-0">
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
                          <span className="text-[#A8DAB0] shrink-0">Saved</span>
                        </>
                      ) : serverCachedIds?.has(track.id) ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#E5C178] shrink-0">Studio Ready</span>
                        </>
                      ) : serverCooldownSec > 0 ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#B59C80] shrink-0">Device Voice</span>
                        </>
                      ) : null}
                    </div>
                  </div>
                </button>

                {/* Play as Song button on Bhajan / Aarti / Chalisa tracks */}
                {onPlayAsSong &&
                  (track.verseType === 'Bhajan' ||
                    track.verseType === 'Aarti' ||
                    track.verseType === 'Chalisa' ||
                    track.kanda === 'bhajan' ||
                    track.id === 'bhagwat-29' ||
                    track.id === 'shiv-57') && (
                    <button
                      type="button"
                      onClick={() => onPlayAsSong(track)}
                      title="Play as Bhajan song with harmonium & tabla"
                      aria-label={`Play ${track.titleEnglish} as song`}
                      className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center shrink-0 text-[#E5C178] hover:bg-[#3A2215] transition-colors cursor-pointer"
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
                      ? 'text-[#A8DAB0] hover:bg-[#233624]'
                      : 'text-[#C4AE94] hover:text-[#F2D28B] hover:bg-[#382115]'
                  }`}
                >
                  {isDl ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#F2D28B]" />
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
