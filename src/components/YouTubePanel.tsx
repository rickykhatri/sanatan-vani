import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ExternalLink,
  Link2,
  ListVideo,
  Loader2,
  Play,
  Plus,
  Search,
  SkipBack,
  SkipForward,
  Trash2,
  WifiOff,
  X,
  Youtube,
} from 'lucide-react';
import {
  buildYouTubeEmbedUrl,
  parseYouTubeInput,
  SavedYouTubeItem,
} from '../lib/youtube';
import { RamayanTrack } from '../types';

interface YouTubeSearchResult {
  videoId: string;
  title: string;
  channel: string;
  duration: string;
  viewCount: string;
  thumbnailUrl: string;
}

interface YouTubePanelProps {
  activeTrack: RamayanTrack;
  isOnline: boolean;
  savedItems: SavedYouTubeItem[];
  selectedItemId: string | null;
  onAddItem: (item: SavedYouTubeItem) => void;
  onSelectItem: (item: SavedYouTubeItem) => void;
  onDeleteItem: (id: string) => void;
  onPauseDeviceAudio: () => void;
}

const QUICK_SEARCH_TOPICS = [
  { label: 'Namami Shambhu', query: 'Namami Shambhu Rudrashtakam bhajan' },
  { label: 'Joi Joi Pyaro Kare', query: 'Joi Joi Pyaro Kare bhajan' },
  { label: 'Ramchandra Kripalu', query: 'Shri Ramchandra Kripalu Bhajman' },
  { label: 'Hanuman Chalisa', query: 'Hanuman Chalisa full bhajan' },
  { label: 'Om Jai Jagdish Hare', query: 'Om Jai Jagdish Hare aarti' },
  { label: 'Om Jai Shiv Omkara', query: 'Om Jai Shiv Omkara aarti' },
];

export const YouTubePanel: React.FC<YouTubePanelProps> = ({
  activeTrack,
  isOnline,
  savedItems,
  selectedItemId,
  onAddItem,
  onSelectItem,
  onDeleteItem,
  onPauseDeviceAudio,
}) => {
  const [inputMode, setInputMode] = useState<'search' | 'url'>('search');

  // Search & live autocomplete state
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [activeSuggestIdx, setActiveSuggestIdx] = useState(-1);
  const [searchResults, setSearchResults] = useState<YouTubeSearchResult[]>([]);
  const [lastSearched, setLastSearched] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [brokenThumbs, setBrokenThumbs] = useState<Set<string>>(new Set());
  const skipNextSuggestRef = useRef(false);

  // Paste URL state
  const [urlInput, setUrlInput] = useState('');
  const [titleInput, setTitleInput] = useState('');
  const [linkToActiveTrack, setLinkToActiveTrack] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [autoplay, setAutoplay] = useState(false);

  const selectedItem = useMemo(
    () => savedItems.find((item) => item.id === selectedItemId) ?? savedItems[0] ?? null,
    [savedItems, selectedItemId]
  );

  const embedUrl = useMemo(() => {
    if (!selectedItem) return null;
    return buildYouTubeEmbedUrl(selectedItem.kind, selectedItem.embedId, autoplay);
  }, [selectedItem, autoplay]);

  // Debounced live YouTube search suggestions while typing
  useEffect(() => {
    const q = searchQuery.trim();
    if (!isOnline || inputMode !== 'search' || q.length < 2) {
      setSuggestions([]);
      return undefined;
    }
    if (skipNextSuggestRef.current) {
      skipNextSuggestRef.current = false;
      return undefined;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/youtube/suggest?q=${encodeURIComponent(q)}`, {
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = (await res.json()) as { suggestions?: string[] };
        if (Array.isArray(data.suggestions)) {
          setSuggestions(data.suggestions);
          setActiveSuggestIdx(-1);
          setShowSuggestions(true);
        }
      } catch {
        // Ignore aborted or transient suggest errors
      }
    }, 220);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery, isOnline, inputMode]);

  const runSearch = async (queryText: string) => {
    const clean = queryText.trim();
    if (!clean) return;
    if (!isOnline) {
      setSearchError('Connect to the internet to search YouTube videos.');
      return;
    }
    skipNextSuggestRef.current = true;
    setSearchQuery(clean);
    setShowSuggestions(false);
    setSuggestions([]);
    setSearchError(null);
    setIsSearching(true);
    setLastSearched(clean);
    setInputMode('search');

    try {
      const res = await fetch(`/api/youtube/search?q=${encodeURIComponent(clean)}`);
      const data = (await res.json()) as { results?: YouTubeSearchResult[]; error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Unable to search YouTube right now.');
      }
      setSearchResults(Array.isArray(data.results) ? data.results : []);
    } catch (err: unknown) {
      setSearchResults([]);
      setSearchError(
        err instanceof Error ? err.message : 'Unable to search YouTube right now.'
      );
    } finally {
      setIsSearching(false);
    }
  };

  const handlePlaySearchResult = (video: YouTubeSearchResult) => {
    onPauseDeviceAudio();
    setAutoplay(true);

    const existing = savedItems.find(
      (i) => i.kind === 'video' && i.embedId === video.videoId
    );
    if (existing) {
      onSelectItem(existing);
      return;
    }

    const newItem: SavedYouTubeItem = {
      id: `video-${video.videoId}-${Date.now()}`,
      title: video.title,
      kind: 'video',
      embedId: video.videoId,
      sourceUrl: `https://www.youtube.com/watch?v=${video.videoId}`,
      trackId: linkToActiveTrack ? activeTrack.id : undefined,
      trackCode: linkToActiveTrack ? activeTrack.code : undefined,
      addedAt: Date.now(),
    };
    onAddItem(newItem);
  };

  const handleUrlSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const parsed = parseYouTubeInput(urlInput);
    if (!parsed) {
      setFormError(
        'Please paste a valid YouTube video or playlist link (e.g. youtube.com/watch?v=... or youtu.be/...).'
      );
      return;
    }

    const existing = savedItems.find(
      (i) => i.kind === parsed.kind && i.embedId === parsed.embedId
    );
    if (existing) {
      onPauseDeviceAudio();
      setAutoplay(true);
      onSelectItem(existing);
      setUrlInput('');
      setTitleInput('');
      return;
    }

    const cleanTitle =
      titleInput.trim() ||
      (linkToActiveTrack
        ? `${activeTrack.titleEnglish}`
        : parsed.kind === 'playlist'
          ? 'Saved Bhajan Playlist'
          : 'Saved Bhajan Video');

    const newItem: SavedYouTubeItem = {
      id: `${parsed.kind}-${parsed.embedId}-${Date.now()}`,
      title: cleanTitle,
      kind: parsed.kind,
      embedId: parsed.embedId,
      sourceUrl: parsed.canonicalUrl,
      trackId: linkToActiveTrack ? activeTrack.id : undefined,
      trackCode: linkToActiveTrack ? activeTrack.code : undefined,
      addedAt: Date.now(),
    };

    onPauseDeviceAudio();
    setAutoplay(true);
    onAddItem(newItem);
    setUrlInput('');
    setTitleInput('');
  };

  const handleSelectSaved = (item: SavedYouTubeItem) => {
    onPauseDeviceAudio();
    setAutoplay(true);
    onSelectItem(item);
  };

  const selectedIdx = useMemo(
    () => (selectedItem ? savedItems.findIndex((i) => i.id === selectedItem.id) : -1),
    [savedItems, selectedItem]
  );

  const handleStepSaved = (delta: number) => {
    if (savedItems.length <= 1 || selectedIdx < 0) return;
    const nextIdx = (selectedIdx + delta + savedItems.length) % savedItems.length;
    handleSelectSaved(savedItems[nextIdx]);
  };

  return (
    <div className="sv-fade-up space-y-6">
      {/* Embedded Player Stage */}
      <div className="sv-panel rounded-[22px] overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-[var(--sv-border-subtle)] flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-xs font-medium text-[var(--sv-gold)] tracking-wide">
              <Youtube className="w-4 h-4 shrink-0" />
              <span>YouTube Bhajan Player</span>
            </div>
            <h2 className="mt-1 font-display text-lg sm:text-xl font-semibold text-[var(--sv-text-strong)] truncate">
              {selectedItem ? selectedItem.title : 'Search or pick a bhajan below'}
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {savedItems.length > 1 && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleStepSaved(-1)}
                  aria-label="Previous saved video"
                  className="min-h-[38px] min-w-[38px] rounded-lg border border-[var(--sv-border)] bg-[var(--sv-surface-alt)] text-[var(--sv-gold)] hover:bg-[var(--sv-surface-hover)] flex items-center justify-center cursor-pointer transition-colors"
                >
                  <SkipBack className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleStepSaved(1)}
                  aria-label="Next saved video"
                  className="min-h-[38px] min-w-[38px] rounded-lg border border-[var(--sv-border)] bg-[var(--sv-surface-alt)] text-[var(--sv-gold)] hover:bg-[var(--sv-surface-hover)] flex items-center justify-center cursor-pointer transition-colors"
                >
                  <SkipForward className="w-4 h-4" />
                </button>
              </div>
            )}

            {selectedItem && (
              <a
                href={selectedItem.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[38px] px-3 rounded-lg border border-[var(--sv-border)] bg-[var(--sv-surface-alt)] text-xs font-medium text-[var(--sv-gold)] hover:bg-[var(--sv-surface-hover)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <span>Open on YouTube</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        </div>

        <div className="relative aspect-video w-full bg-[var(--sv-surface-inset)]">
          {!isOnline ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center">
              <WifiOff className="w-8 h-8 text-[var(--sv-accent)] mb-3" />
              <p className="text-sm font-medium text-[var(--sv-text-strong)]">
                You are currently offline
              </p>
              <p className="mt-1 text-xs text-[var(--sv-text-muted)] max-w-sm leading-relaxed">
                YouTube videos need an internet connection. Your saved tracks in the Offline Vault remain available anytime.
              </p>
            </div>
          ) : embedUrl ? (
            <iframe
              key={`${selectedItem?.id}-${autoplay ? 'auto' : 'idle'}`}
              src={embedUrl}
              title={selectedItem?.title || 'YouTube bhajan player'}
              className="w-full h-full border-0"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              referrerPolicy="strict-origin-when-cross-origin"
              allowFullScreen
            />
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center">
              <Youtube className="w-10 h-10 text-[var(--sv-gold)] opacity-80 mb-3" />
              <p className="text-sm font-semibold text-[var(--sv-text-strong)]">
                Type any bhajan below to play directly
              </p>
              <p className="mt-1.5 text-xs text-[var(--sv-text-muted)] max-w-md leading-relaxed">
                Choose from live suggestions and click any video to play and save it inside Sanatan Vani.
              </p>
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-[var(--sv-border-subtle)] text-[11px] text-[var(--sv-text-subtle)] leading-relaxed">
          Streams via YouTube&apos;s official player (internet required). If a music label disables embedding for an upload, pick another video from the suggestions or tap <strong>Open on YouTube</strong>.
        </div>
      </div>

      {/* Live Search & Paste URL Panel */}
      <div className="sv-panel rounded-[22px] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-0.5 p-1 rounded-xl bg-[var(--sv-surface-inset)]">
            <button
              type="button"
              onClick={() => setInputMode('search')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap ${
                inputMode === 'search'
                  ? 'bg-[var(--sv-accent)] text-[var(--sv-accent-ink)]'
                  : 'text-[var(--sv-text-muted)] hover:text-[var(--sv-text-strong)]'
              }`}
            >
              <Search className="w-3.5 h-3.5" />
              <span>Search YouTube</span>
            </button>
            <button
              type="button"
              onClick={() => setInputMode('url')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap ${
                inputMode === 'url'
                  ? 'bg-[var(--sv-accent)] text-[var(--sv-accent-ink)]'
                  : 'text-[var(--sv-text-muted)] hover:text-[var(--sv-text-strong)]'
              }`}
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>Paste Link</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => runSearch(`${activeTrack.titleEnglish} bhajan`)}
            className="text-xs font-medium text-[var(--sv-gold)] hover:text-[var(--sv-text-strong)] inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Search className="w-3.5 h-3.5" />
            <span>Find &ldquo;{activeTrack.titleEnglish}&rdquo;</span>
          </button>
        </div>

        {inputMode === 'search' ? (
          <div className="space-y-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runSearch(searchQuery);
              }}
              className="relative"
            >
              <div className="flex gap-2">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-4 h-4 text-[var(--sv-text-subtle)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onFocus={() => {
                      if (suggestions.length > 0) setShowSuggestions(true);
                    }}
                    onBlur={() => {
                      window.setTimeout(() => setShowSuggestions(false), 160);
                    }}
                    onKeyDown={(e) => {
                      if (!showSuggestions || suggestions.length === 0) return;
                      if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        setActiveSuggestIdx((i) => (i + 1) % suggestions.length);
                      } else if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        setActiveSuggestIdx((i) => (i <= 0 ? suggestions.length - 1 : i - 1));
                      } else if (e.key === 'Escape') {
                        setShowSuggestions(false);
                        setActiveSuggestIdx(-1);
                      } else if (e.key === 'Enter' && activeSuggestIdx >= 0) {
                        e.preventDefault();
                        runSearch(suggestions[activeSuggestIdx]);
                      }
                    }}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setActiveSuggestIdx(-1);
                    }}
                    placeholder="Type bhajan name (e.g. Namami Shambhu, Joi Joi Pyaro Kare)..."
                    className="w-full min-h-[46px] pl-10 pr-10 rounded-xl border border-[var(--sv-border)] bg-[var(--sv-surface-inset)] text-sm text-[var(--sv-text)] placeholder:text-[var(--sv-text-subtle)] focus:outline-none focus:border-[var(--sv-border-strong)]"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setSuggestions([]);
                        setActiveSuggestIdx(-1);
                        setShowSuggestions(false);
                      }}
                      aria-label="Clear search"
                      className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[var(--sv-text-muted)] hover:text-[var(--sv-text-strong)] cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={isSearching || !searchQuery.trim()}
                  className="min-h-[46px] px-4 rounded-xl bg-[var(--sv-accent)] text-[var(--sv-accent-ink)] font-semibold text-sm hover:bg-[var(--sv-accent-hover)] disabled:opacity-50 inline-flex items-center gap-2 shrink-0 cursor-pointer"
                >
                  {isSearching ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Search className="w-4 h-4" />
                  )}
                  <span className="hidden sm:inline">Search</span>
                </button>
              </div>

              {/* Live Autocomplete Suggestions Dropdown */}
              {showSuggestions && suggestions.length > 0 && (
                <div className="absolute left-0 right-0 sm:right-28 mt-1.5 z-20 rounded-xl border border-[var(--sv-border-strong)] bg-[var(--sv-surface)] shadow-2xl overflow-hidden divide-y divide-[var(--sv-border-subtle)]">
                  {suggestions.map((text, idx) => (
                    <button
                      key={text}
                      type="button"
                      onMouseEnter={() => setActiveSuggestIdx(idx)}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        runSearch(text);
                      }}
                      className={`w-full px-3.5 py-2.5 text-left text-sm flex items-center gap-2.5 cursor-pointer transition-colors ${
                        activeSuggestIdx === idx
                          ? 'bg-[var(--sv-surface-hover)] text-[var(--sv-text-strong)]'
                          : 'text-[var(--sv-text)] hover:bg-[var(--sv-surface-hover)]'
                      }`}
                    >
                      <Search className="w-3.5 h-3.5 text-[var(--sv-gold)] shrink-0" />
                      <span className="truncate">{text}</span>
                    </button>
                  ))}
                </div>
              )}
            </form>

            {/* Quick Topic Links */}
            <div className="flex flex-wrap gap-1.5">
              {QUICK_SEARCH_TOPICS.map((topic) => (
                <button
                  key={topic.label}
                  type="button"
                  onClick={() => runSearch(topic.query)}
                  className="min-h-[34px] px-3 rounded-lg bg-[var(--sv-surface-alt)] text-xs font-medium text-[var(--sv-text-body)] hover:bg-[var(--sv-surface-hover)] hover:text-[var(--sv-gold)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                >
                  <Search className="w-3 h-3 text-[var(--sv-gold)] opacity-80" />
                  <span>{topic.label}</span>
                </button>
              ))}
            </div>

            {searchError && (
              <p className="text-xs text-[var(--sv-notice-text)] bg-[var(--sv-notice-bg)] border border-[var(--sv-notice-border)] rounded-lg px-3 py-2">
                {searchError}
              </p>
            )}

            {/* Video Search Results — Click any video to play & add to player */}
            {isSearching && (
              <div className="py-8 flex items-center justify-center gap-2.5 text-sm text-[var(--sv-text-muted)]">
                <Loader2 className="w-4 h-4 animate-spin text-[var(--sv-accent)]" />
                <span>Finding videos on YouTube...</span>
              </div>
            )}

            {!isSearching && lastSearched && searchResults.length === 0 && !searchError && (
              <div className="py-6 text-center text-sm text-[var(--sv-text-muted)]">
                No videos found for &ldquo;{lastSearched}&rdquo;. Try another phrase.
              </div>
            )}

            {!isSearching && searchResults.length > 0 && (
              <div className="pt-2 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs text-[var(--sv-text-muted)]">
                  <span>
                    Click any video to play &amp; save ({searchResults.length} results for &ldquo;{lastSearched}&rdquo;)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchResults([]);
                      setLastSearched('');
                    }}
                    className="text-[var(--sv-gold)] hover:text-[var(--sv-text-strong)] cursor-pointer shrink-0"
                  >
                    Clear
                  </button>
                </div>

                <div className="divide-y divide-[var(--sv-border-subtle)] rounded-xl border border-[var(--sv-border-subtle)] bg-[var(--sv-surface-inset)] overflow-hidden">
                  {searchResults.map((video) => {
                    const isCurrent =
                      selectedItem?.kind === 'video' && selectedItem.embedId === video.videoId;
                    const alreadySaved = savedItems.some(
                      (i) => i.kind === 'video' && i.embedId === video.videoId
                    );
                    const thumbBroken = brokenThumbs.has(video.videoId);

                    return (
                      <button
                        key={video.videoId}
                        type="button"
                        onClick={() => handlePlaySearchResult(video)}
                        className={`w-full text-left flex items-center gap-3 p-3 transition-colors cursor-pointer ${
                          isCurrent
                            ? 'bg-[var(--sv-surface-alt)]'
                            : 'hover:bg-[var(--sv-surface-hover)]'
                        }`}
                      >
                        <div className="relative w-28 sm:w-32 aspect-video rounded-lg overflow-hidden shrink-0 bg-black/40 border border-[var(--sv-border-subtle)] flex items-center justify-center">
                          {!thumbBroken ? (
                            <img
                              src={video.thumbnailUrl}
                              alt={video.title}
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setBrokenThumbs((prev) => new Set(prev).add(video.videoId))
                              }
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Youtube className="w-6 h-6 text-[var(--sv-gold)] opacity-70" />
                          )}
                          <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/80 font-mono text-[10px] font-medium text-[#FFF4DF] tabular-nums">
                            {video.duration}
                          </span>
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-medium text-[var(--sv-text-strong)] line-clamp-2 leading-snug">
                            {video.title}
                          </div>
                          <div className="mt-1 text-xs text-[var(--sv-text-muted)] truncate flex items-center gap-1.5">
                            <span className="truncate">{video.channel}</span>
                            {video.viewCount && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="shrink-0">{video.viewCount}</span>
                              </>
                            )}
                            {alreadySaved && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-[var(--sv-success)] shrink-0">Saved</span>
                              </>
                            )}
                          </div>
                        </div>

                        <div
                          className={`min-h-[38px] px-3 rounded-lg shrink-0 inline-flex items-center gap-1 text-xs font-semibold ${
                            isCurrent
                              ? 'bg-[var(--sv-accent)] text-[var(--sv-accent-ink)]'
                              : 'border border-[var(--sv-border-strong)] bg-[var(--sv-surface)] text-[var(--sv-gold)]'
                          }`}
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          <span className="hidden sm:inline">{isCurrent ? 'Playing' : 'Play'}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={handleUrlSubmit} className="space-y-3">
            <div>
              <label htmlFor="yt-url-input" className="block text-xs text-[var(--sv-text-muted)] mb-1">
                YouTube video or playlist URL
              </label>
              <input
                id="yt-url-input"
                type="text"
                value={urlInput}
                onChange={(e) => {
                  setUrlInput(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder="https://youtu.be/... or https://www.youtube.com/watch?v=..."
                className="w-full min-h-[46px] px-3.5 rounded-xl border border-[var(--sv-border)] bg-[var(--sv-surface-inset)] text-sm text-[var(--sv-text)] placeholder:text-[var(--sv-text-subtle)] focus:outline-none focus:border-[var(--sv-border-strong)]"
              />
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="yt-title-input" className="block text-xs text-[var(--sv-text-muted)] mb-1">
                  Song title (optional)
                </label>
                <input
                  id="yt-title-input"
                  type="text"
                  value={titleInput}
                  onChange={(e) => setTitleInput(e.target.value)}
                  placeholder={linkToActiveTrack ? activeTrack.titleEnglish : 'e.g. Namami Shambhu'}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-[var(--sv-border)] bg-[var(--sv-surface-inset)] text-sm text-[var(--sv-text)] placeholder:text-[var(--sv-text-subtle)] focus:outline-none focus:border-[var(--sv-border-strong)]"
                />
              </div>

              <div className="flex items-end">
                <label className="w-full min-h-[44px] px-3.5 rounded-xl border border-[var(--sv-border-subtle)] bg-[var(--sv-surface-alt)] flex items-center gap-2.5 text-xs text-[var(--sv-text-body)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={linkToActiveTrack}
                    onChange={(e) => setLinkToActiveTrack(e.target.checked)}
                    className="accent-[var(--sv-accent)] w-4 h-4 shrink-0"
                  />
                  <span className="truncate">
                    Tag with Track {activeTrack.code} ({activeTrack.titleEnglish})
                  </span>
                </label>
              </div>
            </div>

            {formError && (
              <p className="text-xs text-[var(--sv-notice-text)] bg-[var(--sv-notice-bg)] border border-[var(--sv-notice-border)] rounded-lg px-3 py-2">
                {formError}
              </p>
            )}

            <button
              type="submit"
              className="min-h-[44px] px-5 rounded-xl bg-[var(--sv-accent)] text-[var(--sv-accent-ink)] font-semibold text-sm hover:bg-[var(--sv-accent-hover)] active:scale-[0.97] transition-all inline-flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Play &amp; Save</span>
            </button>
          </form>
        )}
      </div>

      {/* Saved YouTube Library */}
      <div className="sv-panel rounded-[22px] overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--sv-border-subtle)] flex items-center justify-between gap-2">
          <span className="text-sm font-semibold text-[var(--sv-gold)]">
            Saved YouTube Bhajans
          </span>
          <span className="text-xs font-mono text-[var(--sv-text-subtle)] tabular-nums">
            {savedItems.length} saved
          </span>
        </div>

        {savedItems.length === 0 ? (
          <div className="p-8 text-center text-sm text-[var(--sv-text-muted)]">
            No saved YouTube videos yet. Search above and click any video to play and save it here.
          </div>
        ) : (
          <div className="divide-y divide-[var(--sv-border-subtle)]">
            {savedItems.map((item) => {
              const active = selectedItem?.id === item.id;
              return (
                <div
                  key={item.id}
                  className={`flex items-center gap-3 px-4 py-3 transition-colors ${
                    active ? 'bg-[var(--sv-surface-alt)]' : 'hover:bg-[var(--sv-surface-hover)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleSelectSaved(item)}
                    className="flex items-center gap-3 flex-1 min-w-0 text-left min-h-[44px] cursor-pointer"
                  >
                    <div
                      className={`w-10 h-10 rounded-xl shrink-0 flex items-center justify-center border ${
                        active
                          ? 'bg-[var(--sv-accent)] border-[var(--sv-border-strong)] text-[var(--sv-accent-ink)]'
                          : 'bg-[var(--sv-surface-inset)] border-[var(--sv-border)] text-[var(--sv-gold)]'
                      }`}
                    >
                      {active ? (
                        <div aria-hidden="true" className="sv-eq-playing flex items-end gap-[2px] h-3.5">
                          <span className="sv-eq-bar w-[2.5px] h-full rounded-full bg-current" />
                          <span className="sv-eq-bar w-[2.5px] h-full rounded-full bg-current" />
                          <span className="sv-eq-bar w-[2.5px] h-full rounded-full bg-current" />
                        </div>
                      ) : item.kind === 'playlist' ? (
                        <ListVideo className="w-4 h-4" />
                      ) : (
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium text-[var(--sv-text-strong)] truncate">
                        {item.title}
                      </div>
                      <div className="text-xs text-[var(--sv-text-muted)] truncate flex items-center gap-1.5">
                        <span>{item.kind === 'playlist' ? 'Playlist' : 'Video'}</span>
                        {item.trackCode && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono text-[var(--sv-gold)] tabular-nums">
                              Track {item.trackCode}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </button>

                  <a
                    href={item.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Open ${item.title} on YouTube`}
                    className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center shrink-0 text-[var(--sv-text-muted)] hover:text-[var(--sv-gold)] hover:bg-[var(--sv-surface-inset)] transition-colors"
                  >
                    <ExternalLink className="w-4 h-4" />
                  </a>

                  <button
                    type="button"
                    onClick={() => onDeleteItem(item.id)}
                    aria-label={`Remove ${item.title}`}
                    className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center shrink-0 text-[var(--sv-text-muted)] hover:text-[var(--sv-notice-text)] hover:bg-[var(--sv-surface-inset)] transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
