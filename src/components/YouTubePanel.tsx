import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Disc3,
  ExternalLink,
  Headphones,
  Link2,
  ListVideo,
  Loader2,
  Maximize2,
  Music2,
  Pause,
  Play,
  Plus,
  Radio,
  Repeat,
  Search,
  SkipBack,
  SkipForward,
  Trash2,
  WifiOff,
  X,
  Youtube,
} from 'lucide-react';
import { RAMAYAN_TRACKS } from '../data/ramayanCatalog';
import {
  buildYouTubeEmbedUrl,
  ensureYouTubeIframeApi,
  parseYouTubeInput,
  SavedYouTubeItem,
  YTPlayerInstance,
} from '../lib/youtube';
import { unlockAudioElement, youtubeKeepAlive } from '../lib/youtubeKeepAlive';
import { RamayanTrack } from '../types';

interface YouTubeSearchResult {
  videoId: string;
  title: string;
  channel: string;
  duration: string;
  viewCount: string;
  thumbnailUrl: string;
}

export interface BackgroundAudioTrack {
  id: string;
  title: string;
  artist: string;
  durationSec: number;
  streamUrl: string;
  source: 'audius' | 'archive';
  artworkUrl?: string;
}

interface YouTubePanelProps {
  activeTrack: RamayanTrack;
  isOnline: boolean;
  desktopActive: boolean;
  mobileActive: boolean;
  pauseSignal: number;
  savedItems: SavedYouTubeItem[];
  selectedItemId: string | null;
  onAddItem: (item: SavedYouTubeItem) => void;
  onSelectItem: (item: SavedYouTubeItem) => void;
  onDeleteItem: (id: string) => void;
  onPauseDeviceAudio: () => void;
  onPlayCatalogTrack?: (track: RamayanTrack) => void;
  onOpenYouTubeTab: () => void;
  onPlayingChange: (playing: boolean) => void;
  onBackgroundAudioActiveChange?: (active: boolean) => void;
}

const YT_STORAGE_KEYS = {
  bgMode: 'sanatan_vani_yt_bg_mode',
  autoPlay: 'sanatan_vani_yt_autoplay',
};

const QUICK_SEARCH_TOPICS = [
  { label: 'Namami Shambhu', query: 'Namami Shambhu Rudrashtakam bhajan' },
  { label: 'Joi Joi Pyaro Kare', query: 'Joi Joi Pyaro Kare bhajan' },
  { label: 'Ramchandra Kripalu', query: 'Shri Ramchandra Kripalu Bhajman' },
  { label: 'Hanuman Chalisa', query: 'Hanuman Chalisa full bhajan' },
  { label: 'Shiv Tandav', query: 'Shiv Tandav Stotram' },
  { label: 'Om Jai Jagdish Hare', query: 'Om Jai Jagdish Hare aarti' },
];

function formatDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const rem = total % 60;
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}

function findMatchingCatalogTracks(queryText: string): RamayanTrack[] {
  const clean = queryText
    .toLowerCase()
    .replace(/\b(bhajan|aarti|song|full|video|audio|stotram|stuti|lyrical|hd|official)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return [];

  const tokens = clean.split(' ').filter((w) => w.length >= 3);
  if (tokens.length === 0) return [];

  const scored = RAMAYAN_TRACKS.map((track) => {
    const haystack = [
      track.titleEnglish,
      track.titleHindi,
      track.verseType,
      track.reference,
      track.meaningEnglish,
    ]
      .join(' ')
      .toLowerCase();
    let score = 0;
    if (haystack.includes(clean)) score += 6;
    for (const token of tokens) {
      if (haystack.includes(token)) score += 2;
      // Fuzzy prefix match for spelling differences (e.g. shambhu / shamishan, pyara / pyaro, kripal / kripalu)
      const stem = token.slice(0, Math.max(4, token.length - 1));
      if (stem.length >= 4 && haystack.includes(stem)) score += 1;
    }
    return { track, score };
  })
    .filter((entry) => entry.score >= 2)
    .sort((a, b) => b.score - a.score);

  return scored.slice(0, 3).map((s) => s.track);
}

export const YouTubePanel: React.FC<YouTubePanelProps> = ({
  activeTrack,
  isOnline,
  desktopActive,
  mobileActive,
  pauseSignal,
  savedItems,
  selectedItemId,
  onAddItem,
  onSelectItem,
  onDeleteItem,
  onPauseDeviceAudio,
  onPlayCatalogTrack,
  onOpenYouTubeTab,
  onPlayingChange,
  onBackgroundAudioActiveChange,
}) => {
  const [inputMode, setInputMode] = useState<'search' | 'audio' | 'url'>('search');

  // Persisted YouTube Background Playback Mode & Auto-Play preferences
  const [bgPlaybackMode, setBgPlaybackMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(YT_STORAGE_KEYS.bgMode);
      if (saved === 'false') return false;
      if (saved === 'true') return true;
    } catch {
      // ignore
    }
    return true;
  });

  const [autoPlayEnabled, setAutoPlayEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(YT_STORAGE_KEYS.autoPlay);
      if (saved === 'false') return false;
      if (saved === 'true') return true;
    } catch {
      // ignore
    }
    return true;
  });

  useEffect(() => {
    try {
      localStorage.setItem(YT_STORAGE_KEYS.bgMode, String(bgPlaybackMode));
    } catch {
      // ignore
    }
  }, [bgPlaybackMode]);

  useEffect(() => {
    try {
      localStorage.setItem(YT_STORAGE_KEYS.autoPlay, String(autoPlayEnabled));
    } catch {
      // ignore
    }
  }, [autoPlayEnabled]);

  // Search & live autocomplete state
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [activeSuggestIdx, setActiveSuggestIdx] = useState(-1);
  const [searchResults, setSearchResults] = useState<YouTubeSearchResult[]>([]);
  const [audioResults, setAudioResults] = useState<BackgroundAudioTrack[]>([]);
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

  // Persistent YouTube IFrame API playback state
  const [ytPlaying, setYtPlaying] = useState(false);
  const [miniDismissed, setMiniDismissed] = useState(false);
  const [bgResumedNotice, setBgResumedNotice] = useState(false);
  const [bgAutoHandoffNotice, setBgAutoHandoffNotice] = useState(false);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [isAutoAdvancing, setIsAutoAdvancing] = useState(false);
  const [apiFallbackUrl, setApiFallbackUrl] = useState<string | null>(null);

  // Native <audio> Background MP3 Player state (works with screen off & app minimized!)
  const [activeAudioTrack, setActiveAudioTrack] = useState<BackgroundAudioTrack | null>(null);
  const [audioQueue, setAudioQueue] = useState<BackgroundAudioTrack[]>([]);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [audioLoading, setAudioLoading] = useState(false);
  const [audioCurrentTime, setAudioCurrentTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [switchingToAudio, setSwitchingToAudio] = useState(false);
  const [matchedBgStream, setMatchedBgStream] = useState<BackgroundAudioTrack | null>(null);

  const bgAudioRef = useRef<HTMLAudioElement | null>(null);
  const playerHostRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const playerReadyRef = useRef(false);
  const loadedItemIdRef = useRef<string | null>(null);
  const shouldBePlayingRef = useRef(false);
  const lastPauseSignalRef = useRef(pauseSignal);
  const bgPlaybackModeRef = useRef(bgPlaybackMode);
  const autoPlayEnabledRef = useRef(autoPlayEnabled);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const recentAutoPlayedIdsRef = useRef<Set<string>>(new Set());
  const matchedBgStreamRef = useRef<BackgroundAudioTrack | null>(null);
  const matchedCatalogTracksRef = useRef<RamayanTrack[]>([]);
  const onPlayCatalogTrackRef = useRef(onPlayCatalogTrack);
  const pauseVerifyTimerRef = useRef<number | null>(null);

  bgPlaybackModeRef.current = bgPlaybackMode;
  autoPlayEnabledRef.current = autoPlayEnabled;
  matchedBgStreamRef.current = matchedBgStream;
  onPlayCatalogTrackRef.current = onPlayCatalogTrack;

  // Notify App.tsx whether native background MP3 player is active so it stays mounted across tabs
  useEffect(() => {
    onBackgroundAudioActiveChange?.(Boolean(activeAudioTrack));
  }, [activeAudioTrack, onBackgroundAudioActiveChange]);

  const selectedItem = useMemo(
    () => savedItems.find((item) => item.id === selectedItemId) ?? savedItems[0] ?? null,
    [savedItems, selectedItemId]
  );

  const matchedCatalogTracks = useMemo(() => {
    const q = lastSearched || selectedItem?.title || searchQuery;
    return findMatchingCatalogTracks(q);
  }, [lastSearched, selectedItem?.title, searchQuery]);
  matchedCatalogTracksRef.current = matchedCatalogTracks;

  // Passive document-level unlock so tapping directly inside cross-origin YouTube iframe still has unlocked audio
  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const handleFirstGesture = () => {
      if (bgPlaybackModeRef.current) {
        youtubeKeepAlive.unlock();
        unlockAudioElement(bgAudioRef.current);
      }
    };
    document.addEventListener('pointerdown', handleFirstGesture, { capture: true, passive: true });
    return () => {
      document.removeEventListener('pointerdown', handleFirstGesture, { capture: true });
    };
  }, []);

  // Pre-resolve matching Background MP3 stream for the current YouTube item so mobile background handoff is instant
  useEffect(() => {
    if (!selectedItem || !isOnline || !bgPlaybackMode) {
      setMatchedBgStream(null);
      return undefined;
    }

    const cleanTitle = selectedItem.title
      .replace(/\|.*$/g, ' ')
      .replace(/\(.*?\)|\[.*?\]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!cleanTitle) {
      setMatchedBgStream(null);
      return undefined;
    }

    const tokens = cleanTitle
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !['bhajan', 'full', 'video', 'official', 'song', 'hindi'].includes(w));

    const findBest = (list: BackgroundAudioTrack[]): BackgroundAudioTrack | null => {
      if (list.length === 0) return null;
      if (tokens.length === 0) return list[0];
      let best: { item: BackgroundAudioTrack; score: number } | null = null;
      for (const item of list) {
        const hay = `${item.title} ${item.artist}`.toLowerCase();
        let score = 0;
        for (const t of tokens) {
          if (hay.includes(t)) score += 2;
          else if (t.length >= 5 && hay.includes(t.slice(0, t.length - 1))) score += 1;
        }
        if (score >= 2 && (!best || score > best.score)) {
          best = { item, score };
        }
      }
      return best?.item ?? null;
    };

    const existingMatch = findBest(audioResults);
    if (existingMatch) {
      setMatchedBgStream(existingMatch);
      return undefined;
    }

    let cancelled = false;
    const controller = new AbortController();
    fetch(`/api/audio/search?q=${encodeURIComponent(cleanTitle)}`, {
      signal: controller.signal,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { results?: BackgroundAudioTrack[] } | null) => {
        if (cancelled) return;
        const tracks = Array.isArray(data?.results) ? data.results : [];
        if (tracks.length > 0) {
          setMatchedBgStream(findBest(tracks) ?? tracks[0]);
        } else {
          setMatchedBgStream(null);
        }
      })
      .catch(() => {
        if (!cancelled) setMatchedBgStream(null);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [selectedItem, isOnline, bgPlaybackMode, audioResults]);

  // Combined playing signal for App.tsx MediaSession ownership
  useEffect(() => {
    onPlayingChange(ytPlaying || audioPlaying);
  }, [ytPlaying, audioPlaying, onPlayingChange]);

  // Track which item would play next when Auto-Play is on
  const upNextLabel = useMemo(() => {
    if (!autoPlayEnabled) return null;
    if (activeAudioTrack) {
      if (audioQueue.length > 1) {
        const idx = audioQueue.findIndex((t) => t.id === activeAudioTrack.id);
        const next = audioQueue[(idx + 1 + audioQueue.length) % audioQueue.length];
        return next?.title ?? null;
      }
      return 'Replay current MP3 track';
    }
    if (!selectedItem) return null;
    if (savedItems.length > 1) {
      const idx = savedItems.findIndex((i) => i.id === selectedItem.id);
      const next = savedItems[(idx + 1 + savedItems.length) % savedItems.length];
      return next?.title ?? null;
    }
    const nextResult = searchResults.find((r) => r.videoId !== selectedItem.embedId);
    if (nextResult) return nextResult.title;
    return 'Auto-queue related bhajan';
  }, [autoPlayEnabled, activeAudioTrack, audioQueue, selectedItem, savedItems, searchResults]);

  // Restore mini-player dock whenever user visits the YouTube tab
  useEffect(() => {
    if (desktopActive || mobileActive) {
      setMiniDismissed(false);
    }
  }, [desktopActive, mobileActive]);

  // Stop native MP3 audio cleanly
  const stopBgAudio = useCallback((clearTrack = false) => {
    const el = bgAudioRef.current;
    if (el) {
      el.pause();
      if (clearTrack) {
        el.removeAttribute('src');
        el.load();
        delete el.dataset.unlocked;
      }
    }
    setAudioPlaying(false);
    setAudioLoading(false);
    if (clearTrack) {
      setActiveAudioTrack(null);
      setBgAutoHandoffNotice(false);
      setAudioCurrentTime(0);
      setAudioDuration(0);
    }
  }, []);

  // Play a native MP3 stream (works 100% in background on Android, iOS & Desktop!)
  const playBgAudioTrack = useCallback(
    (track: BackgroundAudioTrack, queueOverride?: BackgroundAudioTrack[], isAutoHandoff = false) => {
      onPauseDeviceAudio();
      // Pause YouTube video if currently playing
      shouldBePlayingRef.current = false;
      youtubeKeepAlive.stop();
      setYtPlaying(false);
      setBgResumedNotice(false);
      setBgAutoHandoffNotice(isAutoHandoff);
      try {
        ytPlayerRef.current?.pauseVideo();
      } catch {
        // ignore
      }

      if (queueOverride && queueOverride.length > 0) {
        setAudioQueue(queueOverride);
      } else {
        setAudioQueue((prev) => (prev.some((t) => t.id === track.id) ? prev : [track, ...prev]));
      }

      setAudioError(null);
      setAudioLoading(true);
      setAudioCurrentTime(0);
      setAudioDuration(track.durationSec || 0);
      setActiveAudioTrack(track);
      setMiniDismissed(false);

      const el = bgAudioRef.current;
      if (el) {
        el.muted = false;
        el.src = track.streamUrl;
        el.play().catch(() => {
          setAudioLoading(false);
          setAudioError('Tap Play below to start background MP3 audio.');
        });
      }
    },
    [onPauseDeviceAudio]
  );

  const playBgAudioTrackRef = useRef(playBgAudioTrack);
  playBgAudioTrackRef.current = playBgAudioTrack;
  const audioResultsRef = useRef(audioResults);
  audioResultsRef.current = audioResults;

  const toggleBgAudioPlayPause = useCallback(() => {
    const el = bgAudioRef.current;
    if (!el || !activeAudioTrack) return;
    if (audioPlaying) {
      el.pause();
    } else {
      onPauseDeviceAudio();
      shouldBePlayingRef.current = false;
      youtubeKeepAlive.stop();
      try {
        ytPlayerRef.current?.pauseVideo();
      } catch {
        // ignore
      }
      el.play().catch(() => {
        setAudioError('Unable to resume this audio stream. Try another track.');
      });
    }
  }, [activeAudioTrack, audioPlaying, onPauseDeviceAudio]);

  const stepBgAudioRef = useRef<(delta: number) => void>(() => {});
  const stepBgAudio = useCallback(
    (delta: number) => {
      if (!activeAudioTrack) return;
      if (audioQueue.length <= 1) {
        const el = bgAudioRef.current;
        if (el) {
          el.currentTime = 0;
          el.play().catch(() => {});
        }
        return;
      }
      const idx = audioQueue.findIndex((t) => t.id === activeAudioTrack.id);
      const nextIdx = (idx + delta + audioQueue.length) % audioQueue.length;
      playBgAudioTrack(audioQueue[nextIdx], audioQueue);
    },
    [activeAudioTrack, audioQueue, playBgAudioTrack]
  );
  stepBgAudioRef.current = stepBgAudio;

  // Wire native <audio> events
  useEffect(() => {
    const el = bgAudioRef.current;
    if (!el) return undefined;

    const onPlay = () => {
      setAudioPlaying(true);
      setAudioLoading(false);
      setAudioError(null);
    };
    const onPause = () => {
      setAudioPlaying(false);
    };
    const onWaiting = () => setAudioLoading(true);
    const onCanPlay = () => setAudioLoading(false);
    const onTimeUpdate = () => setAudioCurrentTime(el.currentTime || 0);
    const onLoadedMeta = () => {
      if (Number.isFinite(el.duration) && el.duration > 0) {
        setAudioDuration(el.duration);
      }
    };
    const onEnded = () => {
      setAudioPlaying(false);
      if (autoPlayEnabledRef.current) {
        stepBgAudioRef.current(1);
      }
    };
    const onError = () => {
      setAudioPlaying(false);
      setAudioLoading(false);
      setAudioError('This MP3 stream could not load — try another background result below.');
    };

    el.addEventListener('play', onPlay);
    el.addEventListener('pause', onPause);
    el.addEventListener('waiting', onWaiting);
    el.addEventListener('canplay', onCanPlay);
    el.addEventListener('timeupdate', onTimeUpdate);
    el.addEventListener('loadedmetadata', onLoadedMeta);
    el.addEventListener('ended', onEnded);
    el.addEventListener('error', onError);

    return () => {
      el.removeEventListener('play', onPlay);
      el.removeEventListener('pause', onPause);
      el.removeEventListener('waiting', onWaiting);
      el.removeEventListener('canplay', onCanPlay);
      el.removeEventListener('timeupdate', onTimeUpdate);
      el.removeEventListener('loadedmetadata', onLoadedMeta);
      el.removeEventListener('ended', onEnded);
      el.removeEventListener('error', onError);
    };
  }, []);

  // If Background Mode is turned OFF and the user navigates away from YouTube tab, pause cleanly
  useEffect(() => {
    if (typeof window === 'undefined' || bgPlaybackMode) return undefined;

    const checkTabAndPause = () => {
      const onYouTubeTab = window.innerWidth >= 1024 ? desktopActive : mobileActive;
      if (!onYouTubeTab) {
        if (shouldBePlayingRef.current || ytPlaying) {
          shouldBePlayingRef.current = false;
          youtubeKeepAlive.stop();
          setYtPlaying(false);
          try {
            ytPlayerRef.current?.pauseVideo();
          } catch {
            // ignore
          }
        }
        if (audioPlaying) {
          stopBgAudio(false);
        }
      }
    };

    checkTabAndPause();
    window.addEventListener('resize', checkTabAndPause);
    return () => window.removeEventListener('resize', checkTabAndPause);
  }, [bgPlaybackMode, desktopActive, mobileActive, ytPlaying, audioPlaying, stopBgAudio]);

  // Manage Screen Wake Lock while YouTube Video is actively playing in Background Mode
  const releaseWakeLock = useCallback(() => {
    const sentinel = wakeLockRef.current;
    wakeLockRef.current = null;
    setWakeLockActive(false);
    if (sentinel) {
      sentinel.release().catch(() => {});
    }
  }, []);

  const acquireWakeLock = useCallback(async () => {
    if (
      typeof navigator === 'undefined' ||
      !('wakeLock' in navigator) ||
      document.visibilityState !== 'visible'
    ) {
      return;
    }
    if (wakeLockRef.current) return;
    try {
      const nav = navigator as Navigator & {
        wakeLock?: {
          request: (
            type: 'screen'
          ) => Promise<{ release: () => Promise<void>; addEventListener?: (evt: string, cb: () => void) => void }>;
        };
      };
      const sentinel = await nav.wakeLock?.request('screen');
      if (sentinel) {
        wakeLockRef.current = sentinel;
        setWakeLockActive(true);
        sentinel.addEventListener?.('release', () => {
          if (wakeLockRef.current === sentinel) {
            wakeLockRef.current = null;
            setWakeLockActive(false);
          }
        });
      }
    } catch {
      setWakeLockActive(false);
    }
  }, []);

  useEffect(() => {
    if (ytPlaying && bgPlaybackMode) {
      void acquireWakeLock();
    } else {
      releaseWakeLock();
    }
    return () => {
      releaseWakeLock();
    };
  }, [ytPlaying, bgPlaybackMode, acquireWakeLock, releaseWakeLock]);

  const selectedItemRef = useRef(selectedItem);
  const selectedItemIdRef = useRef(selectedItemId);
  const onPauseDeviceAudioRef = useRef(onPauseDeviceAudio);
  const onSelectItemRef = useRef(onSelectItem);
  const autoplayRef = useRef(autoplay);

  selectedItemRef.current = selectedItem;
  selectedItemIdRef.current = selectedItemId;
  onPauseDeviceAudioRef.current = onPauseDeviceAudio;
  onSelectItemRef.current = onSelectItem;
  autoplayRef.current = autoplay;

  const selectedIdx = useMemo(
    () => (selectedItem ? savedItems.findIndex((i) => i.id === selectedItem.id) : -1),
    [savedItems, selectedItem]
  );

  const stepSavedRef = useRef<(delta: number, forcePlay?: boolean) => void>(() => {});
  const handleStepSaved = useCallback(
    (delta: number, forcePlay = autoPlayEnabledRef.current) => {
      if (savedItems.length <= 1 || selectedIdx < 0) return;
      stopBgAudio(true);
      const nextIdx = (selectedIdx + delta + savedItems.length) % savedItems.length;
      if (forcePlay) {
        onPauseDeviceAudio();
        if (bgPlaybackModeRef.current) youtubeKeepAlive.start();
        shouldBePlayingRef.current = true;
        setAutoplay(true);
      } else {
        shouldBePlayingRef.current = false;
        youtubeKeepAlive.stop();
        setYtPlaying(false);
        setAutoplay(false);
      }
      setMiniDismissed(false);
      onSelectItem(savedItems[nextIdx]);
    },
    [savedItems, selectedIdx, onPauseDeviceAudio, onSelectItem, stopBgAudio]
  );
  stepSavedRef.current = handleStepSaved;

  // Auto-advance handler when a YouTube video completes and Auto-Play is enabled
  const handleVideoEndedRef = useRef<() => void>(() => {});
  handleVideoEndedRef.current = () => {
    if (!autoPlayEnabledRef.current) {
      shouldBePlayingRef.current = false;
      youtubeKeepAlive.stop();
      setYtPlaying(false);
      return;
    }

    if (selectedItem?.embedId) {
      recentAutoPlayedIdsRef.current.add(selectedItem.embedId);
    }

    if (savedItems.length > 1) {
      stepSavedRef.current(1, true);
      return;
    }

    const candidateFromSearch = searchResults.find(
      (r) => r.videoId !== selectedItem?.embedId && !recentAutoPlayedIdsRef.current.has(r.videoId)
    );
    if (candidateFromSearch) {
      const nextItem: SavedYouTubeItem = {
        id: `video-${candidateFromSearch.videoId}-${Date.now()}`,
        title: candidateFromSearch.title,
        kind: 'video',
        embedId: candidateFromSearch.videoId,
        sourceUrl: `https://www.youtube.com/watch?v=${candidateFromSearch.videoId}`,
        addedAt: Date.now(),
      };
      onPauseDeviceAudio();
      if (bgPlaybackModeRef.current) youtubeKeepAlive.start();
      shouldBePlayingRef.current = true;
      setAutoplay(true);
      onAddItem(nextItem);
      return;
    }

    if (selectedItem && isOnline) {
      setIsAutoAdvancing(true);
      void (async () => {
        try {
          const query = `${selectedItem.title} bhajan`;
          const res = await fetch(`/api/youtube/search?q=${encodeURIComponent(query)}`);
          const data = (await res.json()) as { results?: YouTubeSearchResult[] };
          const next = (data.results ?? []).find(
            (r) => r.videoId !== selectedItem.embedId && !recentAutoPlayedIdsRef.current.has(r.videoId)
          );
          if (next && autoPlayEnabledRef.current) {
            setSearchResults(data.results ?? []);
            const nextItem: SavedYouTubeItem = {
              id: `video-${next.videoId}-${Date.now()}`,
              title: next.title,
              kind: 'video',
              embedId: next.videoId,
              sourceUrl: `https://www.youtube.com/watch?v=${next.videoId}`,
              addedAt: Date.now(),
            };
            onPauseDeviceAudio();
            if (bgPlaybackModeRef.current) youtubeKeepAlive.start();
            shouldBePlayingRef.current = true;
            setAutoplay(true);
            onAddItem(nextItem);
            return;
          }
        } catch {
          // Fall back to seamless replay below
        } finally {
          setIsAutoAdvancing(false);
        }

        try {
          if (autoPlayEnabledRef.current) {
            shouldBePlayingRef.current = true;
            if (bgPlaybackModeRef.current) youtubeKeepAlive.start();
            ytPlayerRef.current?.seekTo?.(0, true);
            ytPlayerRef.current?.playVideo();
          }
        } catch {
          // ignore
        }
      })();
      return;
    }

    try {
      shouldBePlayingRef.current = true;
      ytPlayerRef.current?.seekTo?.(0, true);
      ytPlayerRef.current?.playVideo();
    } catch {
      setYtPlaying(false);
    }
  };

  const togglePlayPause = useCallback(() => {
    unlockAudioElement(bgAudioRef.current);
    if (activeAudioTrack) {
      toggleBgAudioPlayPause();
      return;
    }
    if (!selectedItem || !isOnline) return;
    const player = ytPlayerRef.current;
    if (ytPlaying || shouldBePlayingRef.current) {
      shouldBePlayingRef.current = false;
      youtubeKeepAlive.stop();
      setYtPlaying(false);
      try {
        player?.pauseVideo();
      } catch {
        // ignore
      }
    } else {
      onPauseDeviceAudio();
      if (selectedItem.id !== selectedItemId) {
        onSelectItem(selectedItem);
      }
      shouldBePlayingRef.current = true;
      if (bgPlaybackModeRef.current) youtubeKeepAlive.start();
      setAutoplay(true);
      setBgResumedNotice(false);
      setBgAutoHandoffNotice(false);
      try {
        player?.playVideo();
      } catch {
        // ignore
      }
    }
  }, [
    activeAudioTrack,
    toggleBgAudioPlayPause,
    selectedItem,
    selectedItemId,
    isOnline,
    ytPlaying,
    onPauseDeviceAudio,
    onSelectItem,
  ]);

  // Pause both YouTube & native MP3 cleanly whenever Bolti Device starts local playback
  useEffect(() => {
    if (pauseSignal !== lastPauseSignalRef.current) {
      lastPauseSignalRef.current = pauseSignal;
      if (shouldBePlayingRef.current || ytPlaying) {
        shouldBePlayingRef.current = false;
        youtubeKeepAlive.stop();
        setYtPlaying(false);
        try {
          ytPlayerRef.current?.pauseVideo();
        } catch {
          // ignore
        }
      }
      if (audioPlaying) {
        stopBgAudio(false);
      }
    }
  }, [pauseSignal, ytPlaying, audioPlaying, stopBgAudio]);

  // Mount official YouTube IFrame Player API directly via YT.Player(hostSlot)
  const hasYouTubeStage = Boolean(selectedItem) && !activeAudioTrack;

  useEffect(() => {
    if (!isOnline || !hasYouTubeStage || !playerHostRef.current) {
      return undefined;
    }

    const initialItem = selectedItemRef.current;
    if (!initialItem) return undefined;

    let cancelled = false;
    let playerInstance: YTPlayerInstance | null = null;
    const hostEl = playerHostRef.current;
    setApiFallbackUrl(null);

    void ensureYouTubeIframeApi().then((YT) => {
      if (cancelled || !hostEl.isConnected) return;
      if (!YT?.Player) {
        const latest = selectedItemRef.current;
        if (latest) {
          setApiFallbackUrl(
            buildYouTubeEmbedUrl(
              latest.kind,
              latest.embedId,
              shouldBePlayingRef.current || autoplayRef.current
            )
          );
        }
        return;
      }

      const mountItem = selectedItemRef.current ?? initialItem;
      const shouldStart = shouldBePlayingRef.current || autoplayRef.current;
      loadedItemIdRef.current = mountItem.id;
      playerReadyRef.current = false;

      const slot = document.createElement('div');
      slot.style.width = '100%';
      slot.style.height = '100%';
      hostEl.replaceChildren(slot);

      try {
        playerInstance = new YT.Player(slot, {
          width: '100%',
          height: '100%',
          ...(mountItem.kind === 'video' ? { videoId: mountItem.embedId } : {}),
          playerVars: {
            autoplay: shouldStart ? 1 : 0,
            playsinline: 1,
            rel: 0,
            modestbranding: 1,
            enablejsapi: 1,
            origin: window.location.origin,
            ...(mountItem.kind === 'playlist'
              ? { listType: 'playlist' as const, list: mountItem.embedId }
              : {}),
          },
          events: {
            onReady: (event) => {
              if (cancelled) return;
              playerReadyRef.current = true;
              ytPlayerRef.current = event.target;

              const createdIframe = hostEl.querySelector('iframe');
              if (createdIframe) {
                createdIframe.className = 'w-full h-full border-0';
                createdIframe.setAttribute(
                  'allow',
                  'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share'
                );
              }

              const latest = selectedItemRef.current;
              const wantPlay = shouldBePlayingRef.current || autoplayRef.current;
              if (latest && latest.id !== loadedItemIdRef.current) {
                loadedItemIdRef.current = latest.id;
                if (latest.kind === 'video') {
                  if (wantPlay) event.target.loadVideoById?.(latest.embedId);
                  else event.target.cueVideoById?.(latest.embedId);
                } else {
                  if (wantPlay) {
                    event.target.loadPlaylist?.({ list: latest.embedId, listType: 'playlist' });
                  } else {
                    event.target.cuePlaylist?.({ list: latest.embedId, listType: 'playlist' });
                  }
                }
                return;
              }

              if (wantPlay) {
                shouldBePlayingRef.current = true;
                if (bgPlaybackModeRef.current) youtubeKeepAlive.start();
                try {
                  event.target.playVideo();
                } catch {
                  // ignore
                }
              }
            },
            onStateChange: (event) => {
              if (cancelled) return;
              const state = event.data;
              if (state === 1) {
                if (pauseVerifyTimerRef.current !== null) {
                  window.clearTimeout(pauseVerifyTimerRef.current);
                  pauseVerifyTimerRef.current = null;
                }
                onPauseDeviceAudioRef.current();
                const current = selectedItemRef.current;
                if (current && current.id !== selectedItemIdRef.current) {
                  onSelectItemRef.current(current);
                }
                shouldBePlayingRef.current = true;
                setYtPlaying(true);
                setBgResumedNotice(false);
                setBgAutoHandoffNotice(false);
                if (bgPlaybackModeRef.current) youtubeKeepAlive.start();
                return;
              }
              if (state === 3) {
                if (shouldBePlayingRef.current && bgPlaybackModeRef.current) {
                  youtubeKeepAlive.start();
                }
                return;
              }
              if (state === 2) {
                if (bgPlaybackModeRef.current && shouldBePlayingRef.current) {
                  if (pauseVerifyTimerRef.current !== null) {
                    window.clearTimeout(pauseVerifyTimerRef.current);
                  }
                  // Wait briefly in case visibilitychange fires just after state === 2 on iOS/Android
                  pauseVerifyTimerRef.current = window.setTimeout(() => {
                    pauseVerifyTimerRef.current = null;
                    if (cancelled || !shouldBePlayingRef.current || !bgPlaybackModeRef.current) return;
                    const isBackgrounded =
                      typeof document !== 'undefined' &&
                      (document.hidden || document.visibilityState === 'hidden');
                    if (!isBackgrounded) {
                      // User tapped Pause inside the iframe while viewing the app
                      shouldBePlayingRef.current = false;
                      youtubeKeepAlive.stop();
                      setYtPlaying(false);
                      return;
                    }

                    // OS paused YouTube iframe in background: retry playVideo, then seamlessly hand off to pre-matched MP3
                    try {
                      event.target.playVideo();
                    } catch {
                      // ignore
                    }

                    window.setTimeout(() => {
                      if (cancelled || !shouldBePlayingRef.current || !bgPlaybackModeRef.current) return;
                      let stateNow = 2;
                      try {
                        stateNow = event.target.getPlayerState();
                      } catch {
                        stateNow = 2;
                      }
                      if (stateNow === 1 || stateNow === 3) return;

                      const matchedStream = matchedBgStreamRef.current;
                      if (matchedStream) {
                        const queue =
                          audioResultsRef.current.length > 0
                            ? [matchedStream, ...audioResultsRef.current.filter((t) => t.id !== matchedStream.id)]
                            : [matchedStream];
                        playBgAudioTrackRef.current(matchedStream, queue, true);
                        return;
                      }

                      const catalogMatch = matchedCatalogTracksRef.current[0];
                      if (catalogMatch && onPlayCatalogTrackRef.current) {
                        shouldBePlayingRef.current = false;
                        youtubeKeepAlive.stop();
                        setYtPlaying(false);
                        setBgAutoHandoffNotice(true);
                        onPlayCatalogTrackRef.current(catalogMatch);
                        return;
                      }

                      setBgResumedNotice(true);
                    }, 420);
                  }, 140);
                  return;
                }
                shouldBePlayingRef.current = false;
                youtubeKeepAlive.stop();
                setYtPlaying(false);
                return;
              }
              if (state === 0) {
                handleVideoEndedRef.current();
              }
            },
          },
        });
        ytPlayerRef.current = playerInstance;
      } catch {
        const latest = selectedItemRef.current;
        if (latest) {
          setApiFallbackUrl(buildYouTubeEmbedUrl(latest.kind, latest.embedId, shouldStart));
        }
      }
    });

    return () => {
      cancelled = true;
      playerReadyRef.current = false;
      loadedItemIdRef.current = null;
      ytPlayerRef.current = null;
      try {
        playerInstance?.destroy();
      } catch {
        // ignore
      }
      try {
        hostEl.replaceChildren();
      } catch {
        // ignore
      }
    };
  }, [hasYouTubeStage, isOnline]);

  // Switch YouTube videos/playlists in-place on the SAME YT.Player instance
  useEffect(() => {
    if (!selectedItem || !isOnline || activeAudioTrack) return;
    if (apiFallbackUrl) {
      setApiFallbackUrl(
        buildYouTubeEmbedUrl(
          selectedItem.kind,
          selectedItem.embedId,
          shouldBePlayingRef.current || autoplayRef.current
        )
      );
      return;
    }

    const player = ytPlayerRef.current;
    if (!player || !playerReadyRef.current) return;
    if (loadedItemIdRef.current === selectedItem.id) return;

    loadedItemIdRef.current = selectedItem.id;
    const wantPlay = shouldBePlayingRef.current || autoplayRef.current;

    try {
      if (selectedItem.kind === 'video') {
        if (wantPlay) player.loadVideoById?.(selectedItem.embedId);
        else player.cueVideoById?.(selectedItem.embedId);
      } else {
        if (wantPlay) {
          player.loadPlaylist?.({ list: selectedItem.embedId, listType: 'playlist' });
        } else {
          player.cuePlaylist?.({ list: selectedItem.embedId, listType: 'playlist' });
        }
      }
    } catch {
      // ignore
    }
  }, [selectedItem, isOnline, apiFallbackUrl, activeAudioTrack]);

  // Background Playback Mode visibility & window focus guard for YouTube
  useEffect(() => {
    if (typeof document === 'undefined') return undefined;

    const handleVisibility = () => {
      const player = ytPlayerRef.current;
      if (!bgPlaybackModeRef.current || activeAudioTrack) return;

      if (document.visibilityState === 'hidden') {
        if (!player || !shouldBePlayingRef.current) return;
        youtubeKeepAlive.start();
        [60, 220, 550, 1100, 1800].forEach((delay) => {
          window.setTimeout(() => {
            if (!shouldBePlayingRef.current || !bgPlaybackModeRef.current) return;
            try {
              if (player.getPlayerState() === 2) {
                player.playVideo();
              }
            } catch {
              // ignore
            }
          }, delay);
        });
      } else if (document.visibilityState === 'visible') {
        if (shouldBePlayingRef.current) {
          void acquireWakeLock();
          try {
            if (player && player.getPlayerState() === 2) {
              youtubeKeepAlive.start();
              player.playVideo();
              setBgResumedNotice(false);
            }
          } catch {
            // ignore
          }
        }
      }
    };

    const handleWindowFocus = () => {
      const player = ytPlayerRef.current;
      if (!activeAudioTrack && bgPlaybackModeRef.current && shouldBePlayingRef.current && player) {
        try {
          if (player.getPlayerState() === 2) {
            youtubeKeepAlive.start();
            player.playVideo();
            setBgResumedNotice(false);
          }
        } catch {
          // ignore
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleWindowFocus);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleWindowFocus);
    };
  }, [acquireWakeLock, activeAudioTrack]);

  // Lock-screen & notification Media Session metadata + action handlers (without position-state churn)
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return undefined;

    if (activeAudioTrack) {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: activeAudioTrack.title,
          artist: `${activeAudioTrack.artist} — Sanatan Vani`,
          album: 'Background Devotional Audio',
          artwork: activeAudioTrack.artworkUrl
            ? [
                { src: activeAudioTrack.artworkUrl, sizes: '480x480', type: 'image/jpeg' },
                { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
              ]
            : [
                { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
                { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
              ],
        });
        navigator.mediaSession.playbackState = audioPlaying ? 'playing' : 'paused';
        navigator.mediaSession.setActionHandler('play', () => {
          onPauseDeviceAudio();
          bgAudioRef.current?.play().catch(() => {});
        });
        navigator.mediaSession.setActionHandler('pause', () => {
          bgAudioRef.current?.pause();
        });
        navigator.mediaSession.setActionHandler('previoustrack', () => stepBgAudioRef.current(-1));
        navigator.mediaSession.setActionHandler('nexttrack', () => stepBgAudioRef.current(1));
        navigator.mediaSession.setActionHandler('seekto', (details) => {
          if (bgAudioRef.current && typeof details.seekTime === 'number') {
            bgAudioRef.current.currentTime = details.seekTime;
          }
        });
      } catch {
        // ignore unsupported mediaSession actions
      }
      return undefined;
    }

    if (!selectedItem || (!ytPlaying && !shouldBePlayingRef.current)) {
      return undefined;
    }

    try {
      const thumbUrl =
        selectedItem.kind === 'video'
          ? `https://i.ytimg.com/vi/${selectedItem.embedId}/hqdefault.jpg`
          : '/pwa-512x512.png';

      navigator.mediaSession.metadata = new MediaMetadata({
        title: selectedItem.title,
        artist: 'YouTube Bhajan — Sanatan Vani',
        album: 'Sanatan Vani',
        artwork: [
          { src: thumbUrl, sizes: '480x360', type: 'image/jpeg' },
          { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
        ],
      });
      navigator.mediaSession.playbackState = ytPlaying ? 'playing' : 'paused';

      navigator.mediaSession.setActionHandler('play', () => {
        onPauseDeviceAudio();
        shouldBePlayingRef.current = true;
        if (bgPlaybackModeRef.current) youtubeKeepAlive.start();
        setBgResumedNotice(false);
        try {
          ytPlayerRef.current?.playVideo();
        } catch {
          // ignore
        }
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        shouldBePlayingRef.current = false;
        youtubeKeepAlive.stop();
        setYtPlaying(false);
        try {
          ytPlayerRef.current?.pauseVideo();
        } catch {
          // ignore
        }
      });
      navigator.mediaSession.setActionHandler('previoustrack', () => stepSavedRef.current(-1, true));
      navigator.mediaSession.setActionHandler('nexttrack', () => stepSavedRef.current(1, true));
    } catch {
      // MediaSession partially unsupported
    }
    return undefined;
  }, [activeAudioTrack, audioPlaying, selectedItem, ytPlaying, onPauseDeviceAudio]);

  // Lightweight position-state sync for Background MP3 lock-screen scrubber
  useEffect(() => {
    if (
      !activeAudioTrack ||
      typeof navigator === 'undefined' ||
      !('mediaSession' in navigator) ||
      !('setPositionState' in navigator.mediaSession) ||
      audioDuration <= 0 ||
      audioCurrentTime > audioDuration
    ) {
      return;
    }
    try {
      navigator.mediaSession.setPositionState({
        duration: audioDuration,
        playbackRate: 1,
        position: audioCurrentTime,
      });
    } catch {
      // ignore
    }
  }, [activeAudioTrack, audioDuration, Math.floor(audioCurrentTime)]);

  useEffect(() => {
    return () => {
      if (pauseVerifyTimerRef.current !== null) {
        window.clearTimeout(pauseVerifyTimerRef.current);
      }
      youtubeKeepAlive.stop();
    };
  }, []);

  // Debounced live search suggestions while typing
  useEffect(() => {
    const q = searchQuery.trim();
    if (!isOnline || inputMode === 'url' || q.length < 2) {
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

  const runSearch = async (queryText: string, modeOverride?: 'search' | 'audio') => {
    const clean = queryText.trim();
    if (!clean) return;
    if (!isOnline) {
      setSearchError('Connect to the internet to search songs and audio streams.');
      return;
    }
    skipNextSuggestRef.current = true;
    setSearchQuery(clean);
    setShowSuggestions(false);
    setSuggestions([]);
    setSearchError(null);
    setIsSearching(true);
    setLastSearched(clean);
    if (modeOverride) {
      setInputMode(modeOverride);
    } else if (inputMode === 'url') {
      setInputMode('search');
    }

    try {
      const [ytRes, audioRes] = await Promise.allSettled([
        fetch(`/api/youtube/search?q=${encodeURIComponent(clean)}`),
        fetch(`/api/audio/search?q=${encodeURIComponent(clean)}`),
      ]);

      if (ytRes.status === 'fulfilled' && ytRes.value.ok) {
        const data = (await ytRes.value.json()) as { results?: YouTubeSearchResult[] };
        setSearchResults(Array.isArray(data.results) ? data.results : []);
      } else {
        setSearchResults([]);
      }

      if (audioRes.status === 'fulfilled' && audioRes.value.ok) {
        const aData = (await audioRes.value.json()) as { results?: BackgroundAudioTrack[] };
        setAudioResults(Array.isArray(aData.results) ? aData.results : []);
      } else {
        setAudioResults([]);
      }
    } catch (err: unknown) {
      setSearchResults([]);
      setAudioResults([]);
      setSearchError(
        err instanceof Error ? err.message : 'Unable to search right now.'
      );
    } finally {
      setIsSearching(false);
    }
  };

  // One-tap switch from YouTube Video -> Background Audio MP3 or Built-in Track
  const handleSwitchToBackgroundAudio = async () => {
    // Synchronously unlock native <audio> inside user tap BEFORE any await fetch()
    unlockAudioElement(bgAudioRef.current);

    if (matchedBgStream) {
      const queue =
        audioResults.length > 0
          ? [matchedBgStream, ...audioResults.filter((t) => t.id !== matchedBgStream.id)]
          : [matchedBgStream];
      playBgAudioTrack(matchedBgStream, queue);
      return;
    }

    // 1) If we already have an MP3 result matching the current query/title, play it immediately
    if (audioResults.length > 0) {
      playBgAudioTrack(audioResults[0], audioResults);
      return;
    }

    // 2) Otherwise query /api/audio/search for the current YouTube title first
    const query = (selectedItem?.title || lastSearched || activeTrack.titleEnglish)
      .replace(/\|.*$/, '')
      .replace(/\(.*?\)|\[.*?\]/g, '')
      .trim();

    if (query && isOnline) {
      setSwitchingToAudio(true);
      try {
        const res = await fetch(`/api/audio/search?q=${encodeURIComponent(query)}`);
        if (res.ok) {
          const data = (await res.json()) as { results?: BackgroundAudioTrack[] };
          const tracks = Array.isArray(data.results) ? data.results : [];
          if (tracks.length > 0) {
            setAudioResults(tracks);
            playBgAudioTrack(tracks[0], tracks);
            return;
          }
        }
      } catch {
        // fall through to built-in catalog or audio tab
      } finally {
        setSwitchingToAudio(false);
      }
    }

    // 3) Fallback to best matching Built-in Sanatan Vani background track if available
    if (matchedCatalogTracks.length > 0 && onPlayCatalogTrack) {
      onPlayCatalogTrack(matchedCatalogTracks[0]);
      return;
    }

    // 4) Otherwise open Background Audio (MP3) search view
    setInputMode('audio');
  };

  const handlePlaySearchResult = (video: YouTubeSearchResult) => {
    stopBgAudio(true);
    unlockAudioElement(bgAudioRef.current);
    onPauseDeviceAudio();
    if (bgPlaybackMode) youtubeKeepAlive.start();
    shouldBePlayingRef.current = true;
    setMiniDismissed(false);
    setBgResumedNotice(false);
    setBgAutoHandoffNotice(false);
    setAutoplay(true);

    const existing = savedItems.find(
      (i) => i.kind === 'video' && i.embedId === video.videoId
    );
    if (existing) {
      onSelectItem(existing);
      try {
        if (selectedItem?.id === existing.id) {
          ytPlayerRef.current?.playVideo();
        }
      } catch {
        // ignore
      }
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

    stopBgAudio(true);
    unlockAudioElement(bgAudioRef.current);

    const existing = savedItems.find(
      (i) => i.kind === parsed.kind && i.embedId === parsed.embedId
    );
    if (existing) {
      onPauseDeviceAudio();
      if (bgPlaybackMode) youtubeKeepAlive.start();
      shouldBePlayingRef.current = true;
      setMiniDismissed(false);
      setBgAutoHandoffNotice(false);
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
    if (bgPlaybackMode) youtubeKeepAlive.start();
    shouldBePlayingRef.current = true;
    setMiniDismissed(false);
    setBgAutoHandoffNotice(false);
    setAutoplay(true);
    onAddItem(newItem);
    setUrlInput('');
    setTitleInput('');
  };

  const handleSelectSaved = (item: SavedYouTubeItem) => {
    stopBgAudio(true);
    unlockAudioElement(bgAudioRef.current);
    const shouldStart = autoPlayEnabled;
    if (shouldStart) {
      onPauseDeviceAudio();
      if (bgPlaybackMode) youtubeKeepAlive.start();
      shouldBePlayingRef.current = true;
      setAutoplay(true);
    } else {
      shouldBePlayingRef.current = false;
      youtubeKeepAlive.stop();
      setYtPlaying(false);
      setAutoplay(false);
    }
    setMiniDismissed(false);
    setBgResumedNotice(false);
    setBgAutoHandoffNotice(false);
    onSelectItem(item);
    if (selectedItem?.id === item.id && shouldStart) {
      try {
        ytPlayerRef.current?.playVideo();
      } catch {
        // ignore
      }
    }
  };

  const handleDismissMiniPlayer = () => {
    shouldBePlayingRef.current = false;
    youtubeKeepAlive.stop();
    setYtPlaying(false);
    stopBgAudio(true);
    setMiniDismissed(true);
    try {
      ytPlayerRef.current?.pauseVideo();
    } catch {
      // ignore
    }
  };

  const hasActiveMedia = Boolean(activeAudioTrack || selectedItem);
  const isCurrentlyPlaying = activeAudioTrack ? audioPlaying : ytPlaying;
  const hasDockedContent = hasActiveMedia && bgPlaybackMode && !miniDismissed;

  const rootVisibilityClass = useMemo(() => {
    if (desktopActive && mobileActive) return 'block space-y-6';
    if (desktopActive && !mobileActive) {
      return hasDockedContent ? 'block lg:space-y-6' : 'hidden lg:block lg:space-y-6';
    }
    if (!desktopActive && mobileActive) {
      return hasDockedContent ? 'block max-lg:space-y-6' : 'block lg:hidden space-y-6';
    }
    return hasDockedContent ? 'block' : 'hidden';
  }, [desktopActive, mobileActive, hasDockedContent]);

  const isMiniOnDesktop = !desktopActive;
  const isMiniOnMobile = !mobileActive;

  const stageDockClass = [
    'sv-panel overflow-hidden transition-all duration-200',
    isMiniOnDesktop && isMiniOnMobile
      ? 'fixed bottom-[68px] lg:bottom-5 left-3 right-3 sm:left-auto sm:right-6 sm:w-[420px] z-30 rounded-2xl shadow-2xl border border-[var(--sv-border-strong)]'
      : isMiniOnDesktop && !isMiniOnMobile
        ? 'rounded-[22px] lg:fixed lg:bottom-5 lg:right-6 lg:w-[420px] lg:z-30 lg:rounded-2xl lg:shadow-2xl lg:border lg:border-[var(--sv-border-strong)]'
        : !isMiniOnDesktop && isMiniOnMobile
          ? 'max-lg:fixed max-lg:bottom-[68px] max-lg:left-3 max-lg:right-3 max-lg:sm:left-auto max-lg:sm:right-6 max-lg:sm:w-[420px] max-lg:z-30 max-lg:rounded-2xl max-lg:shadow-2xl max-lg:border max-lg:border-[var(--sv-border-strong)] lg:rounded-[22px]'
          : 'rounded-[22px]',
  ].join(' ');

  const fullHeaderClass = [
    'px-5 sm:px-6 py-4 border-b border-[var(--sv-border-subtle)] flex-wrap items-center justify-between gap-3',
    isMiniOnDesktop && isMiniOnMobile
      ? 'hidden'
      : isMiniOnDesktop
        ? 'flex lg:hidden'
        : isMiniOnMobile
          ? 'hidden lg:flex'
          : 'flex',
  ].join(' ');

  const fullModeBarClass = [
    'px-5 sm:px-6 py-2.5 border-b border-[var(--sv-border-subtle)] bg-[var(--sv-surface-inset)] flex-wrap items-center justify-between gap-2.5',
    isMiniOnDesktop && isMiniOnMobile
      ? 'hidden'
      : isMiniOnDesktop
        ? 'flex lg:hidden'
        : isMiniOnMobile
          ? 'hidden lg:flex'
          : 'flex',
  ].join(' ');

  const fullFooterClass = [
    'px-5 py-3 border-t border-[var(--sv-border-subtle)] text-[11px] text-[var(--sv-text-subtle)] leading-relaxed flex flex-wrap items-center justify-between gap-2',
    isMiniOnDesktop && isMiniOnMobile
      ? 'hidden'
      : isMiniOnDesktop
        ? 'flex lg:hidden'
        : isMiniOnMobile
          ? 'hidden lg:flex'
          : 'flex',
  ].join(' ');

  const stageRowClass = [
    'flex',
    isMiniOnDesktop && isMiniOnMobile
      ? 'flex-row items-center gap-3 p-2.5'
      : isMiniOnDesktop
        ? 'flex-col lg:flex-row lg:items-center lg:gap-3 lg:p-2.5'
        : isMiniOnMobile
          ? 'max-lg:flex-row max-lg:items-center max-lg:gap-3 max-lg:p-2.5 lg:flex-col'
          : 'flex-col',
  ].join(' ');

  // Keep docked YouTube video container >= 112x63px so Chromium/YouTube never flags undersized frames
  const videoBoxClass = [
    'relative bg-[var(--sv-surface-inset)] overflow-hidden',
    activeAudioTrack
      ? isMiniOnDesktop && isMiniOnMobile
        ? 'w-14 h-14 rounded-xl shrink-0'
        : isMiniOnDesktop
          ? 'w-full lg:w-14 lg:h-14 lg:rounded-xl lg:shrink-0'
          : isMiniOnMobile
            ? 'max-lg:w-14 max-lg:h-14 max-lg:rounded-xl max-lg:shrink-0 lg:w-full'
            : 'w-full'
      : isMiniOnDesktop && isMiniOnMobile
        ? 'w-28 aspect-video rounded-lg shrink-0'
        : isMiniOnDesktop
          ? 'aspect-video w-full lg:w-32 lg:rounded-lg lg:shrink-0'
          : isMiniOnMobile
            ? 'max-lg:w-28 max-lg:aspect-video max-lg:rounded-lg max-lg:shrink-0 lg:aspect-video lg:w-full'
            : 'aspect-video w-full',
  ].join(' ');

  const miniControlsClass = [
    'min-w-0 flex-1 items-center justify-between gap-2',
    isMiniOnDesktop && isMiniOnMobile
      ? 'flex'
      : isMiniOnDesktop
        ? 'hidden lg:flex'
        : isMiniOnMobile
          ? 'flex lg:hidden'
          : 'hidden',
  ].join(' ');

  const searchSectionsClass = [
    'space-y-6',
    isMiniOnDesktop && isMiniOnMobile
      ? 'hidden'
      : isMiniOnDesktop
        ? 'block lg:hidden'
        : isMiniOnMobile
          ? 'hidden lg:block'
          : 'block',
  ].join(' ');

  const stageTitle = activeAudioTrack
    ? activeAudioTrack.title
    : selectedItem
      ? selectedItem.title
      : 'Search or pick a bhajan below';

  return (
    <div
      className={rootVisibilityClass}
      onPointerDownCapture={() => {
        if (bgPlaybackMode) {
          if (!activeAudioTrack) youtubeKeepAlive.unlock();
          unlockAudioElement(bgAudioRef.current);
        }
      }}
    >
      {/* Hidden native <audio> element (sr-only instead of display:none for mobile WebKit reliability) */}
      <audio ref={bgAudioRef} playsInline preload="auto" className="sr-only" />

      {/* Persistent Player Stage */}
      <div className={stageDockClass}>
        <div className={fullHeaderClass}>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-xs font-medium text-[var(--sv-gold)] tracking-wide">
              {activeAudioTrack ? (
                <Radio className="w-4 h-4 shrink-0 text-[var(--sv-success)]" />
              ) : (
                <Youtube className="w-4 h-4 shrink-0" />
              )}
              <span>
                {activeAudioTrack ? 'Background Audio Player (MP3)' : 'YouTube Bhajan Player'}
              </span>
              {isCurrentlyPlaying && bgPlaybackMode && (
                <span className="text-[11px] font-mono text-[var(--sv-success)]">
                  · {activeAudioTrack ? 'Screen-Off Ready' : 'Background Active'}
                </span>
              )}
              {isAutoAdvancing && (
                <span className="text-[11px] font-mono text-[var(--sv-gold)]">
                  · Loading Next...
                </span>
              )}
            </div>
            <h2 className="mt-1 font-display text-lg sm:text-xl font-semibold text-[var(--sv-text-strong)] truncate">
              {stageTitle}
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {hasActiveMedia && (
              <button
                type="button"
                onClick={togglePlayPause}
                aria-label={isCurrentlyPlaying ? 'Pause' : 'Play'}
                className="min-h-[38px] px-3 rounded-lg bg-[var(--sv-accent)] text-[var(--sv-accent-ink)] text-xs font-semibold hover:bg-[var(--sv-accent-hover)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                {audioLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : isCurrentlyPlaying ? (
                  <>
                    <Pause className="w-3.5 h-3.5 fill-current" />
                    <span>Pause</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Play</span>
                  </>
                )}
              </button>
            )}

            {activeAudioTrack ? (
              <>
                {audioQueue.length > 1 && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => stepBgAudio(-1)}
                      aria-label="Previous background audio"
                      className="min-h-[38px] min-w-[38px] rounded-lg border border-[var(--sv-border)] bg-[var(--sv-surface-alt)] text-[var(--sv-gold)] hover:bg-[var(--sv-surface-hover)] flex items-center justify-center cursor-pointer transition-colors"
                    >
                      <SkipBack className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => stepBgAudio(1)}
                      aria-label="Next background audio"
                      className="min-h-[38px] min-w-[38px] rounded-lg border border-[var(--sv-border)] bg-[var(--sv-surface-alt)] text-[var(--sv-gold)] hover:bg-[var(--sv-surface-hover)] flex items-center justify-center cursor-pointer transition-colors"
                    >
                      <SkipForward className="w-4 h-4" />
                    </button>
                  </div>
                )}
                {selectedItem && (
                  <button
                    type="button"
                    onClick={() => stopBgAudio(true)}
                    className="min-h-[38px] px-3 rounded-lg border border-[var(--sv-border)] bg-[var(--sv-surface-alt)] text-xs font-medium text-[var(--sv-gold)] hover:bg-[var(--sv-surface-hover)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Youtube className="w-3.5 h-3.5" />
                    <span>Back to Video</span>
                  </button>
                )}
              </>
            ) : (
              <>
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
                  <button
                    type="button"
                    onClick={handleSwitchToBackgroundAudio}
                    disabled={switchingToAudio}
                    title="Switch to native MP3 audio stream that plays even when the mobile app is minimized or screen is off"
                    className="min-h-[38px] px-3 rounded-lg border border-[var(--sv-border-strong)] bg-[var(--sv-surface-alt)] text-xs font-medium text-[var(--sv-gold)] hover:bg-[var(--sv-surface-hover)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                  >
                    {switchingToAudio ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Radio className="w-3.5 h-3.5" />
                    )}
                    <span className="sm:hidden">BG MP3</span>
                    <span className="hidden sm:inline">Play Background MP3</span>
                  </button>
                )}

                {selectedItem && (
                  <a
                    href={selectedItem.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[38px] px-3 rounded-lg border border-[var(--sv-border)] bg-[var(--sv-surface-alt)] text-xs font-medium text-[var(--sv-gold)] hover:bg-[var(--sv-surface-hover)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <span className="hidden md:inline">Open on YouTube</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </>
            )}
          </div>
        </div>

        {/* Dedicated Background Playback Mode & Auto-Play Controls */}
        <div className={fullModeBarClass}>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              role="switch"
              aria-checked={bgPlaybackMode}
              onClick={() => {
                const next = !bgPlaybackMode;
                setBgPlaybackMode(next);
                if (next && ytPlaying && !activeAudioTrack) {
                  youtubeKeepAlive.start();
                  void acquireWakeLock();
                } else if (!next) {
                  youtubeKeepAlive.stop();
                  releaseWakeLock();
                }
              }}
              className={`min-h-[36px] px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-2 transition-colors cursor-pointer ${
                bgPlaybackMode
                  ? 'border-[var(--sv-border-strong)] bg-[var(--sv-surface)] text-[var(--sv-text-strong)]'
                  : 'border-[var(--sv-border-subtle)] bg-transparent text-[var(--sv-text-muted)] hover:text-[var(--sv-text)]'
              }`}
            >
              <Headphones
                className={`w-3.5 h-3.5 ${
                  bgPlaybackMode ? 'text-[var(--sv-accent)]' : 'text-[var(--sv-text-subtle)]'
                }`}
              />
              <span>Background Mode</span>
              <span
                className={`font-mono text-[11px] font-semibold ${
                  bgPlaybackMode ? 'text-[var(--sv-success)]' : 'text-[var(--sv-text-subtle)]'
                }`}
              >
                {bgPlaybackMode ? 'ON' : 'OFF'}
              </span>
            </button>

            <button
              type="button"
              role="switch"
              aria-checked={autoPlayEnabled}
              onClick={() => setAutoPlayEnabled((v) => !v)}
              className={`min-h-[36px] px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-2 transition-colors cursor-pointer ${
                autoPlayEnabled
                  ? 'border-[var(--sv-border-strong)] bg-[var(--sv-surface)] text-[var(--sv-text-strong)]'
                  : 'border-[var(--sv-border-subtle)] bg-transparent text-[var(--sv-text-muted)] hover:text-[var(--sv-text)]'
              }`}
            >
              <Repeat
                className={`w-3.5 h-3.5 ${
                  autoPlayEnabled ? 'text-[var(--sv-gold)]' : 'text-[var(--sv-text-subtle)]'
                }`}
              />
              <span>Auto-Play</span>
              <span
                className={`font-mono text-[11px] font-semibold ${
                  autoPlayEnabled ? 'text-[var(--sv-success)]' : 'text-[var(--sv-text-subtle)]'
                }`}
              >
                {autoPlayEnabled ? 'ON' : 'OFF'}
              </span>
            </button>
          </div>

          <div className="text-[11px] text-[var(--sv-text-muted)] truncate">
            {activeAudioTrack
              ? 'Native MP3 audio — plays with app minimized & screen off'
              : bgPlaybackMode
                ? wakeLockActive
                  ? 'Screen awake + tab background keep-alive active'
                  : 'Stays active across Lyrics, Index & background tabs'
                : 'Pauses automatically when switching tabs'}
          </div>
        </div>

        <div className={stageRowClass}>
          <div className={videoBoxClass}>
            {activeAudioTrack ? (
              isMiniOnDesktop && isMiniOnMobile ? (
                <div
                  key="bg-audio-mini"
                  className="w-14 h-14 rounded-xl bg-[var(--sv-surface-alt)] border border-[var(--sv-border)] flex items-center justify-center overflow-hidden"
                >
                  {activeAudioTrack.artworkUrl ? (
                    <img
                      src={activeAudioTrack.artworkUrl}
                      alt={activeAudioTrack.title}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Radio className="w-6 h-6 text-[var(--sv-gold)]" />
                  )}
                </div>
              ) : (
                <div
                  key="bg-audio-full"
                  className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center gap-4"
                >
                  <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl border border-[var(--sv-border)] bg-[var(--sv-surface-alt)] shrink-0 overflow-hidden flex items-center justify-center">
                    {activeAudioTrack.artworkUrl ? (
                      <img
                        src={activeAudioTrack.artworkUrl}
                        alt={activeAudioTrack.title}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Music2 className="w-8 h-8 text-[var(--sv-gold)]" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1 space-y-2.5">
                    <div>
                      <div className="text-sm font-semibold text-[var(--sv-text-strong)] truncate">
                        {activeAudioTrack.title}
                      </div>
                      <div className="text-xs text-[var(--sv-text-muted)] truncate">
                        {activeAudioTrack.artist} · {activeAudioTrack.source === 'audius' ? 'Audius Stream' : 'Archive MP3'}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <input
                        type="range"
                        min={0}
                        max={audioDuration > 0 ? audioDuration : 100}
                        value={Math.min(audioCurrentTime, audioDuration > 0 ? audioDuration : 100)}
                        onChange={(e) => {
                          const t = Number(e.target.value);
                          if (bgAudioRef.current && Number.isFinite(t)) {
                            bgAudioRef.current.currentTime = t;
                            setAudioCurrentTime(t);
                          }
                        }}
                        aria-label="Seek background audio"
                        className="w-full accent-[var(--sv-accent)] cursor-pointer"
                      />
                      <div className="flex justify-between font-mono text-[11px] text-[var(--sv-text-subtle)] tabular-nums">
                        <span>{formatDuration(audioCurrentTime)}</span>
                        <span>{formatDuration(audioDuration)}</span>
                      </div>
                    </div>

                    {audioError && (
                      <p className="text-xs text-[var(--sv-notice-text)]">{audioError}</p>
                    )}
                  </div>
                </div>
              )
            ) : !isOnline ? (
              <div
                key="yt-offline"
                className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center"
              >
                <WifiOff className="w-6 h-6 text-[var(--sv-accent)] mb-1.5" />
                <p className="text-xs font-medium text-[var(--sv-text-strong)]">Offline</p>
              </div>
            ) : selectedItem ? (
              apiFallbackUrl ? (
                <iframe
                  key="yt-fallback"
                  src={apiFallbackUrl}
                  title={selectedItem.title || 'YouTube bhajan player'}
                  className="w-full h-full border-0"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  referrerPolicy="strict-origin-when-cross-origin"
                  allowFullScreen
                />
              ) : (
                <div
                  key="yt-player-host"
                  ref={playerHostRef}
                  id="sanatan-vani-yt-player-host"
                  className="w-full h-full"
                />
              )
            ) : (
              <div
                key="yt-empty"
                className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center"
              >
                <Youtube className="w-10 h-10 text-[var(--sv-gold)] opacity-80 mb-3" />
                <p className="text-sm font-semibold text-[var(--sv-text-strong)]">
                  Search YouTube or Background Audio (MP3) below
                </p>
                <p className="mt-1.5 text-xs text-[var(--sv-text-muted)] max-w-md leading-relaxed">
                  Play YouTube videos in-app, or use Background Audio (MP3) for screen-off &amp; app-minimized mobile playback.
                </p>
              </div>
            )}
          </div>

          {/* Mini-Player Dock Info & Controls (shown when Background Mode is ON across other tabs) */}
          {hasActiveMedia && (
            <div className={miniControlsClass}>
              <button
                type="button"
                onClick={onOpenYouTubeTab}
                className="min-w-0 flex-1 text-left cursor-pointer"
                title="Open Player"
              >
                <div className="text-xs font-semibold text-[var(--sv-text-strong)] truncate">
                  {stageTitle}
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[var(--sv-text-muted)]">
                  {activeAudioTrack ? (
                    <Radio className="w-3 h-3 text-[var(--sv-success)] shrink-0" />
                  ) : (
                    <Headphones className="w-3 h-3 text-[var(--sv-gold)] shrink-0" />
                  )}
                  <span className="truncate">
                    {isCurrentlyPlaying
                      ? activeAudioTrack
                        ? 'MP3 Background Active'
                        : autoPlayEnabled
                          ? 'Background · Auto-Play ON'
                          : 'Playing in background'
                      : 'Paused · Tap to resume'}
                  </span>
                </div>
              </button>

              <div className="flex items-center gap-1 shrink-0">
                {(activeAudioTrack ? audioQueue.length > 1 : savedItems.length > 1) && (
                  <button
                    type="button"
                    onClick={() =>
                      activeAudioTrack ? stepBgAudio(-1) : handleStepSaved(-1, true)
                    }
                    aria-label="Previous track"
                    className="min-h-[36px] min-w-[36px] rounded-lg text-[var(--sv-text-muted)] hover:text-[var(--sv-gold)] hover:bg-[var(--sv-surface-hover)] flex items-center justify-center cursor-pointer"
                  >
                    <SkipBack className="w-3.5 h-3.5" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={togglePlayPause}
                  aria-label={isCurrentlyPlaying ? 'Pause' : 'Play'}
                  className="min-h-[36px] min-w-[36px] rounded-lg bg-[var(--sv-accent)] text-[var(--sv-accent-ink)] hover:bg-[var(--sv-accent-hover)] flex items-center justify-center cursor-pointer"
                >
                  {isCurrentlyPlaying ? (
                    <Pause className="w-3.5 h-3.5 fill-current" />
                  ) : (
                    <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                  )}
                </button>

                {(activeAudioTrack ? audioQueue.length > 1 : savedItems.length > 1) && (
                  <button
                    type="button"
                    onClick={() =>
                      activeAudioTrack ? stepBgAudio(1) : handleStepSaved(1, true)
                    }
                    aria-label="Next track"
                    className="min-h-[36px] min-w-[36px] rounded-lg text-[var(--sv-text-muted)] hover:text-[var(--sv-gold)] hover:bg-[var(--sv-surface-hover)] flex items-center justify-center cursor-pointer"
                  >
                    <SkipForward className="w-3.5 h-3.5" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={onOpenYouTubeTab}
                  aria-label="Expand player"
                  className="min-h-[36px] min-w-[36px] rounded-lg text-[var(--sv-text-muted)] hover:text-[var(--sv-text-strong)] hover:bg-[var(--sv-surface-hover)] flex items-center justify-center cursor-pointer"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={handleDismissMiniPlayer}
                  aria-label="Stop and close mini player"
                  className="min-h-[36px] min-w-[36px] rounded-lg text-[var(--sv-text-muted)] hover:text-[var(--sv-notice-text)] hover:bg-[var(--sv-surface-hover)] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>

        <div className={fullFooterClass}>
          <div className="min-w-0 flex-1">
            {bgAutoHandoffNotice && activeAudioTrack ? (
              <span className="text-[var(--sv-success)] block">
                Kept playing via Background MP3 while app was minimized (tap &ldquo;Back to Video&rdquo; anytime to return to YouTube).
              </span>
            ) : bgResumedNotice && !activeAudioTrack ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[var(--sv-gold)]">
                  Mobile OS paused the YouTube video iframe in background. Tap to play matching Background MP3 or built-in track:
                </span>
                <button
                  type="button"
                  onClick={handleSwitchToBackgroundAudio}
                  disabled={switchingToAudio}
                  className="px-2.5 py-1 rounded-md bg-[var(--sv-accent)] text-[var(--sv-accent-ink)] text-[11px] font-semibold cursor-pointer shrink-0"
                >
                  {switchingToAudio ? 'Loading MP3...' : 'Play Background MP3'}
                </button>
              </div>
            ) : upNextLabel ? (
              <span className="truncate block">
                <strong className="text-[var(--sv-gold)] font-medium">Up Next (Auto-Play):</strong>{' '}
                {upNextLabel}
              </span>
            ) : (
              <span>
                {matchedBgStream
                  ? 'Background MP3 stream ready — automatically takes over if your phone pauses YouTube video when minimized.'
                  : 'YouTube plays across Lyrics, Index & desktop tabs. For minimized phone & screen-off play, use Background MP3 or tracks 01–69.'}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Live Search, Background Audio (MP3), Paste Link & Saved Library */}
      <div className={searchSectionsClass}>
        <div className="sv-panel rounded-[22px] p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-0.5 p-1 rounded-xl bg-[var(--sv-surface-inset)]">
              <button
                type="button"
                onClick={() => setInputMode('search')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap ${
                  inputMode === 'search'
                    ? 'bg-[var(--sv-accent)] text-[var(--sv-accent-ink)]'
                    : 'text-[var(--sv-text-muted)] hover:text-[var(--sv-text-strong)]'
                }`}
              >
                <Youtube className="w-3.5 h-3.5" />
                <span>YouTube</span>
              </button>
              <button
                type="button"
                onClick={() => setInputMode('audio')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap ${
                  inputMode === 'audio'
                    ? 'bg-[var(--sv-accent)] text-[var(--sv-accent-ink)]'
                    : 'text-[var(--sv-text-muted)] hover:text-[var(--sv-text-strong)]'
                }`}
              >
                <Radio className="w-3.5 h-3.5" />
                <span>Background MP3</span>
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

          {inputMode !== 'url' ? (
            <div className="space-y-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runSearch(searchQuery);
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
                          void runSearch(suggestions[activeSuggestIdx]);
                        }
                      }}
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                        setActiveSuggestIdx(-1);
                      }}
                      placeholder={
                        inputMode === 'audio'
                          ? 'Search background-safe MP3 bhajans (e.g. Hanuman Chalisa, Ramchandra Kripalu)...'
                          : 'Type bhajan name (e.g. Namami Shambhu, Joi Joi Pyaro Kare)...'
                      }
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
                          void runSearch(text);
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
                    onClick={() => void runSearch(topic.query)}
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

              {isSearching && (
                <div className="py-8 flex items-center justify-center gap-2.5 text-sm text-[var(--sv-text-muted)]">
                  <Loader2 className="w-4 h-4 animate-spin text-[var(--sv-accent)]" />
                  <span>Finding YouTube videos &amp; background MP3 streams...</span>
                </div>
              )}

              {/* Matching Built-in Background Tracks (always work with app minimized & screen off!) */}
              {!isSearching && matchedCatalogTracks.length > 0 && onPlayCatalogTrack && (
                <div className="rounded-xl border border-[var(--sv-border-subtle)] bg-[var(--sv-surface-inset)] p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-[var(--sv-gold)] inline-flex items-center gap-1.5">
                      <Disc3 className="w-3.5 h-3.5" />
                      Built-in Background Tracks (Works Offline &amp; Screen Off)
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {matchedCatalogTracks.map((track) => (
                      <button
                        key={track.id}
                        type="button"
                        onClick={() => {
                          stopBgAudio(true);
                          shouldBePlayingRef.current = false;
                          youtubeKeepAlive.stop();
                          setYtPlaying(false);
                          try {
                            ytPlayerRef.current?.pauseVideo();
                          } catch {
                            // ignore
                          }
                          onPlayCatalogTrack(track);
                        }}
                        className="min-h-[38px] px-3 rounded-lg border border-[var(--sv-border)] bg-[var(--sv-surface)] hover:bg-[var(--sv-surface-hover)] text-xs font-medium text-[var(--sv-text-strong)] inline-flex items-center gap-2 cursor-pointer transition-colors"
                      >
                        <Play className="w-3 h-3 fill-current text-[var(--sv-accent)]" />
                        <span>
                          {track.code} · {track.titleEnglish}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Background Audio (MP3) Stream Results */}
              {!isSearching && (inputMode === 'audio' || audioResults.length > 0) && (
                <div className="space-y-2">
                  {audioResults.length > 0 ? (
                    <>
                      <div className="flex items-center justify-between gap-2 text-xs text-[var(--sv-text-muted)]">
                        <span className="inline-flex items-center gap-1.5">
                          <Radio className="w-3.5 h-3.5 text-[var(--sv-success)]" />
                          <span>
                            Background-Safe MP3 Streams ({audioResults.length}) — plays with app minimized
                          </span>
                        </span>
                      </div>
                      <div className="divide-y divide-[var(--sv-border-subtle)] rounded-xl border border-[var(--sv-border-subtle)] bg-[var(--sv-surface-inset)] overflow-hidden">
                        {audioResults.map((track) => {
                          const isCurrent = activeAudioTrack?.id === track.id;
                          return (
                            <button
                              key={track.id}
                              type="button"
                              onClick={() => playBgAudioTrack(track, audioResults)}
                              className={`w-full text-left flex items-center gap-3 p-3 transition-colors cursor-pointer ${
                                isCurrent
                                  ? 'bg-[var(--sv-surface-alt)]'
                                  : 'hover:bg-[var(--sv-surface-hover)]'
                              }`}
                            >
                              <div className="w-11 h-11 rounded-lg overflow-hidden shrink-0 bg-[var(--sv-surface)] border border-[var(--sv-border-subtle)] flex items-center justify-center">
                                {track.artworkUrl ? (
                                  <img
                                    src={track.artworkUrl}
                                    alt={track.title}
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <Music2 className="w-5 h-5 text-[var(--sv-gold)]" />
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="text-sm font-medium text-[var(--sv-text-strong)] truncate">
                                  {track.title}
                                </div>
                                <div className="mt-0.5 text-xs text-[var(--sv-text-muted)] truncate flex items-center gap-1.5">
                                  <span className="truncate">{track.artist}</span>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-[var(--sv-success)] shrink-0">
                                    {track.source === 'audius' ? 'Audius MP3' : 'Archive MP3'}
                                  </span>
                                  {track.durationSec > 0 && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="font-mono tabular-nums shrink-0">
                                        {formatDuration(track.durationSec)}
                                      </span>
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
                                <span className="hidden sm:inline">
                                  {isCurrent ? 'Playing' : 'Play MP3'}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </>
                  ) : (
                    inputMode === 'audio' &&
                    lastSearched && (
                      <div className="py-5 text-center text-xs text-[var(--sv-text-muted)]">
                        No direct MP3 streams matched &ldquo;{lastSearched}&rdquo;. Try a shorter title like &ldquo;Hanuman Chalisa&rdquo;, &ldquo;Ramchandra Kripalu&rdquo;, or play a built-in track above.
                      </div>
                    )
                  )}
                </div>
              )}

              {/* YouTube Video Search Results */}
              {inputMode === 'search' && !isSearching && lastSearched && searchResults.length === 0 && !searchError && (
                <div className="py-6 text-center text-sm text-[var(--sv-text-muted)]">
                  No YouTube videos found for &ldquo;{lastSearched}&rdquo;. Try another phrase.
                </div>
              )}

              {inputMode === 'search' && !isSearching && searchResults.length > 0 && (
                <div className="pt-1 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs text-[var(--sv-text-muted)]">
                    <span>
                      YouTube Videos ({searchResults.length} results for &ldquo;{lastSearched}&rdquo;)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSearchResults([]);
                        setAudioResults([]);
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
                        !activeAudioTrack &&
                        selectedItem?.kind === 'video' &&
                        selectedItem.embedId === video.videoId;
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
                const active = !activeAudioTrack && selectedItem?.id === item.id;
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
                        {active && ytPlaying ? (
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
    </div>
  );
};
