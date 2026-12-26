import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Disc3,
  ExternalLink,
  Headphones,
  Link2,
  ListVideo,
  Loader2,
  Maximize2,
  Mic,
  MicOff,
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
  Users,
  WifiOff,
  X,
  Youtube,
} from 'lucide-react';
import { RAMAYAN_TRACKS } from '../data/ramayanCatalog';
import { autoCorrectSpeechTranscript } from '../lib/speechAutoCorrect';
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

interface YouTubePlaylistResult {
  playlistId: string;
  title: string;
  channel: string;
  videoCount: string;
  thumbnailUrl: string;
}

interface YouTubeChannelResult {
  channelId: string;
  title: string;
  handle: string;
  subscriberCount: string;
  thumbnailUrl: string;
  canonicalUrl: string;
}

interface ChannelDetailData {
  channel: YouTubeChannelResult;
  uploadsPlaylistId: string | null;
  videos: YouTubeSearchResult[];
  playlists: YouTubePlaylistResult[];
}

interface PlaylistQueueData {
  playlistId: string;
  title: string;
  channel: string;
  tracks: YouTubeSearchResult[];
}

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: {
    resultIndex: number;
    results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
  }) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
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

type SearchTabMode = 'videos' | 'playlists' | 'channels' | 'audio' | 'url';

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
  const [inputMode, setInputMode] = useState<SearchTabMode>('videos');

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

  // Search, voice mic & live autocomplete state
  const [searchQuery, setSearchQuery] = useState('');
  const [voiceCorrectedNotice, setVoiceCorrectedNotice] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [activeSuggestIdx, setActiveSuggestIdx] = useState(-1);
  const [searchResults, setSearchResults] = useState<YouTubeSearchResult[]>([]);
  const [playlistResults, setPlaylistResults] = useState<YouTubePlaylistResult[]>([]);
  const [channelResults, setChannelResults] = useState<YouTubeChannelResult[]>([]);
  const [audioResults, setAudioResults] = useState<BackgroundAudioTrack[]>([]);
  const [lastSearched, setLastSearched] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [brokenThumbs, setBrokenThumbs] = useState<Set<string>>(new Set());
  const skipNextSuggestRef = useRef(false);

  // Voice search mic state
  const [speechLang, setSpeechLang] = useState<'en-IN' | 'hi-IN'>('hi-IN');
  const [isListening, setIsListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const speechRecRef = useRef<BrowserSpeechRecognition | null>(null);

  // Channel drill-down & active playlist queue state
  const [channelDetail, setChannelDetail] = useState<ChannelDetailData | null>(null);
  const [channelLoading, setChannelLoading] = useState(false);
  const [channelError, setChannelError] = useState<string | null>(null);
  const [channelSubTab, setChannelSubTab] = useState<'videos' | 'playlists'>('videos');
  const [activePlaylistQueue, setActivePlaylistQueue] = useState<PlaylistQueueData | null>(null);
  const [playlistQueueLoading, setPlaylistQueueLoading] = useState(false);
  const [activePlaylistTrackIdx, setActivePlaylistTrackIdx] = useState(0);
  const [pendingPlaylistIndex, setPendingPlaylistIndex] = useState<number | null>(null);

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
  const pendingPlaylistIndexRef = useRef<number | null>(null);

  bgPlaybackModeRef.current = bgPlaybackMode;
  autoPlayEnabledRef.current = autoPlayEnabled;
  matchedBgStreamRef.current = matchedBgStream;
  onPlayCatalogTrackRef.current = onPlayCatalogTrack;
  pendingPlaylistIndexRef.current = pendingPlaylistIndex;

  // Notify App.tsx whether native background MP3 player is active so it stays mounted across tabs
  useEffect(() => {
    onBackgroundAudioActiveChange?.(Boolean(activeAudioTrack));
  }, [activeAudioTrack, onBackgroundAudioActiveChange]);

  const selectedItem = useMemo(
    () => savedItems.find((item) => item.id === selectedItemId) ?? savedItems[0] ?? null,
    [savedItems, selectedItemId]
  );

  // Fetch playlist tracks whenever a YouTube playlist item is active
  useEffect(() => {
    if (!selectedItem || selectedItem.kind !== 'playlist' || !isOnline) {
      setActivePlaylistQueue(null);
      setActivePlaylistTrackIdx(0);
      return undefined;
    }
    let cancelled = false;
    setPlaylistQueueLoading(true);
    fetch(`/api/youtube/playlist?list=${encodeURIComponent(selectedItem.embedId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: PlaylistQueueData | null) => {
        if (cancelled || !data) return;
        setActivePlaylistQueue({
          playlistId: data.playlistId || selectedItem.embedId,
          title: data.title || selectedItem.title,
          channel: data.channel || 'YouTube',
          tracks: Array.isArray(data.tracks) ? data.tracks : [],
        });
      })
      .catch(() => {
        if (!cancelled) setActivePlaylistQueue(null);
      })
      .finally(() => {
        if (!cancelled) setPlaylistQueueLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedItem, isOnline]);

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

  const stepPlaylistOrSavedRef = useRef<(delta: number, forcePlay?: boolean) => void>(() => {});
  const handleStepSaved = useCallback(
    (delta: number, forcePlay = autoPlayEnabledRef.current) => {
      if (selectedItem?.kind === 'playlist' && ytPlayerRef.current) {
        stopBgAudio(true);
        unlockAudioElement(bgAudioRef.current);
        onPauseDeviceAudio();
        if (bgPlaybackModeRef.current) youtubeKeepAlive.start();
        shouldBePlayingRef.current = true;
        setMiniDismissed(false);
        try {
          if (delta >= 0) ytPlayerRef.current.nextVideo?.();
          else ytPlayerRef.current.previousVideo?.();
        } catch {
          // ignore
        }
        return;
      }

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
    [savedItems, selectedIdx, selectedItem, onPauseDeviceAudio, onSelectItem, stopBgAudio]
  );
  stepPlaylistOrSavedRef.current = handleStepSaved;

  // Auto-advance handler when a YouTube video completes and Auto-Play is enabled
  const handleVideoEndedRef = useRef<() => void>(() => {});
  handleVideoEndedRef.current = () => {
    if (!autoPlayEnabledRef.current) {
      shouldBePlayingRef.current = false;
      youtubeKeepAlive.stop();
      setYtPlaying(false);
      return;
    }

    if (selectedItem?.kind === 'playlist') {
      // Playlists advance natively via YT.Player; if playlist reached end and Auto-Play is ON, restart or move to next saved
      if (savedItems.length > 1) {
        const nextIdx = (selectedIdx + 1 + savedItems.length) % savedItems.length;
        shouldBePlayingRef.current = true;
        onSelectItem(savedItems[nextIdx]);
        return;
      }
      try {
        shouldBePlayingRef.current = true;
        ytPlayerRef.current?.playVideoAt?.(0);
      } catch {
        // ignore
      }
      return;
    }

    if (selectedItem?.embedId) {
      recentAutoPlayedIdsRef.current.add(selectedItem.embedId);
    }

    if (savedItems.length > 1) {
      stepPlaylistOrSavedRef.current(1, true);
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
              const startIdx = pendingPlaylistIndexRef.current ?? 0;
              if (pendingPlaylistIndexRef.current !== null) {
                setPendingPlaylistIndex(null);
              }
              if (latest && latest.id !== loadedItemIdRef.current) {
                loadedItemIdRef.current = latest.id;
                if (latest.kind === 'video') {
                  if (wantPlay) event.target.loadVideoById?.(latest.embedId);
                  else event.target.cueVideoById?.(latest.embedId);
                } else {
                  if (wantPlay) {
                    event.target.loadPlaylist?.({
                      list: latest.embedId,
                      listType: 'playlist',
                      index: startIdx,
                    });
                  } else {
                    event.target.cuePlaylist?.({
                      list: latest.embedId,
                      listType: 'playlist',
                      index: startIdx,
                    });
                  }
                }
                return;
              }

              if (wantPlay) {
                shouldBePlayingRef.current = true;
                if (bgPlaybackModeRef.current) youtubeKeepAlive.start();
                try {
                  if (latest?.kind === 'playlist' && startIdx > 0 && event.target.playVideoAt) {
                    event.target.playVideoAt(startIdx);
                  } else {
                    event.target.playVideo();
                  }
                } catch {
                  // ignore
                }
              }
            },
            onStateChange: (event) => {
              if (cancelled) return;
              const state = event.data;
              try {
                if (selectedItemRef.current?.kind === 'playlist') {
                  const pIdx = event.target.getPlaylistIndex?.();
                  if (typeof pIdx === 'number' && pIdx >= 0) {
                    setActivePlaylistTrackIdx(pIdx);
                  }
                }
              } catch {
                // ignore
              }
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
    const startIdx = pendingPlaylistIndexRef.current ?? 0;
    if (pendingPlaylistIndexRef.current !== null) {
      setPendingPlaylistIndex(null);
    }

    try {
      if (selectedItem.kind === 'video') {
        if (wantPlay) player.loadVideoById?.(selectedItem.embedId);
        else player.cueVideoById?.(selectedItem.embedId);
      } else {
        if (wantPlay) {
          player.loadPlaylist?.({
            list: selectedItem.embedId,
            listType: 'playlist',
            index: startIdx,
          });
        } else {
          player.cuePlaylist?.({
            list: selectedItem.embedId,
            listType: 'playlist',
            index: startIdx,
          });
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
          artist: `${activeAudioTrack.artist} — Sanatan Katha by RK`,
          album: 'Sanatan Katha by RK',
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
        artist: 'YouTube Bhajan — Sanatan Katha by RK',
        album: 'Sanatan Katha by RK',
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
      navigator.mediaSession.setActionHandler('previoustrack', () =>
        stepPlaylistOrSavedRef.current(-1, true)
      );
      navigator.mediaSession.setActionHandler('nexttrack', () =>
        stepPlaylistOrSavedRef.current(1, true)
      );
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
      try {
        speechRecRef.current?.abort?.();
      } catch {
        // ignore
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

  const runSearch = useCallback(
    async (queryText: string, modeOverride?: Exclude<SearchTabMode, 'url'>) => {
      const clean = queryText.trim();
      if (!clean) return;
      if (!isOnline) {
        setSearchError('Connect to the internet to search YouTube and audio streams.');
        return;
      }

      const targetMode: Exclude<SearchTabMode, 'url'> =
        modeOverride ?? (inputMode === 'url' ? 'videos' : inputMode);

      skipNextSuggestRef.current = true;
      setSearchQuery(clean);
      setShowSuggestions(false);
      setSuggestions([]);
      setSearchError(null);
      setVoiceError(null);
      setIsSearching(true);
      setLastSearched(clean);
      setInputMode(targetMode);
      if (targetMode === 'channels') {
        setChannelDetail(null);
        setChannelError(null);
      }

      try {
        if (targetMode === 'audio') {
          const audioRes = await fetch(`/api/audio/search?q=${encodeURIComponent(clean)}`);
          if (audioRes.ok) {
            const aData = (await audioRes.json()) as { results?: BackgroundAudioTrack[] };
            setAudioResults(Array.isArray(aData.results) ? aData.results : []);
          } else {
            setAudioResults([]);
          }
          return;
        }

        if (targetMode === 'playlists') {
          const plRes = await fetch(
            `/api/youtube/search?q=${encodeURIComponent(clean)}&type=playlists`
          );
          if (plRes.ok) {
            const pData = (await plRes.json()) as { playlists?: YouTubePlaylistResult[] };
            setPlaylistResults(Array.isArray(pData.playlists) ? pData.playlists : []);
          } else {
            setPlaylistResults([]);
          }
          return;
        }

        if (targetMode === 'channels') {
          const chRes = await fetch(
            `/api/youtube/search?q=${encodeURIComponent(clean)}&type=channels`
          );
          if (chRes.ok) {
            const cData = (await chRes.json()) as { channels?: YouTubeChannelResult[] };
            setChannelResults(Array.isArray(cData.channels) ? cData.channels : []);
          } else {
            setChannelResults([]);
          }
          return;
        }

        // Default: 'videos' + preload matching background MP3 streams in parallel
        const [ytRes, audioRes] = await Promise.allSettled([
          fetch(`/api/youtube/search?q=${encodeURIComponent(clean)}&type=videos`),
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
        if (targetMode === 'videos') setSearchResults([]);
        if (targetMode === 'playlists') setPlaylistResults([]);
        if (targetMode === 'channels') setChannelResults([]);
        if (targetMode === 'audio') setAudioResults([]);
        setSearchError(err instanceof Error ? err.message : 'Unable to search right now.');
      } finally {
        setIsSearching(false);
      }
    },
    [inputMode, isOnline]
  );

  const runSearchRef = useRef(runSearch);
  runSearchRef.current = runSearch;

  const [speechSupported, setSpeechSupported] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const win = window as unknown as Record<string, unknown>;
    setSpeechSupported(Boolean(win.SpeechRecognition || win.webkitSpeechRecognition));
  }, []);

  const toggleVoiceSearch = useCallback(() => {
    setVoiceError(null);
    if (isListening) {
      try {
        speechRecRef.current?.stop();
      } catch {
        // ignore
      }
      setIsListening(false);
      return;
    }

    if (typeof window === 'undefined') return;
    const win = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognition;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
    };
    const SpeechRecCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRecCtor) {
      setVoiceError('Voice mic is not supported in this browser. Please type your search above.');
      return;
    }

    try {
      const rec = new SpeechRecCtor();
      rec.lang = speechLang;
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 1;

      let latestTranscript = '';
      let submittedFinal = false;

      rec.onstart = () => {
        setIsListening(true);
        setShowSuggestions(false);
      };

      rec.onresult = (event) => {
        let combined = '';
        let hasFinal = false;
        for (let i = 0; i < event.results.length; i += 1) {
          const r = event.results[i];
          combined += r[0]?.transcript ?? '';
          if (r.isFinal) hasFinal = true;
        }
        const trimmed = combined.trim();
        if (trimmed) {
          const corrected = autoCorrectSpeechTranscript(trimmed);
          latestTranscript = corrected;
          skipNextSuggestRef.current = true;
          setSearchQuery(corrected);
          if (corrected.toLowerCase() !== trimmed.toLowerCase()) {
            setVoiceCorrectedNotice(`Auto-corrected "${trimmed}" → "${corrected}"`);
            window.setTimeout(() => setVoiceCorrectedNotice(null), 4000);
          }
        }
        if (hasFinal && trimmed && !submittedFinal) {
          submittedFinal = true;
          setIsListening(false);
          try {
            rec.stop();
          } catch {
            // ignore
          }
          void runSearchRef.current(latestTranscript);
        }
      };

      rec.onerror = (event) => {
        const code = event?.error || '';
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          setVoiceError('Microphone access denied. Allow mic permission in browser settings or type above.');
        } else if (code === 'no-speech') {
          setVoiceError('Did not hear anything. Tap the mic and speak clearly.');
        } else if (code === 'network') {
          setVoiceError('Voice search needs an active internet connection.');
        } else if (code !== 'aborted') {
          setVoiceError('Could not capture voice right now. Please try again.');
        }
        setIsListening(false);
      };

      rec.onend = () => {
        setIsListening(false);
        if (!submittedFinal && latestTranscript.trim()) {
          submittedFinal = true;
          void runSearchRef.current(latestTranscript.trim());
        }
      };

      speechRecRef.current = rec;
      rec.start();
    } catch {
      setIsListening(false);
      setVoiceError('Unable to start microphone right now.');
    }
  }, [isListening, speechLang]);

  const handleOpenChannel = useCallback(
    async (channel: YouTubeChannelResult) => {
      if (!isOnline) {
        setChannelError('Connect to the internet to browse channels.');
        return;
      }
      setChannelLoading(true);
      setChannelError(null);
      setChannelSubTab('videos');
      try {
        const res = await fetch(
          `/api/youtube/channel?id=${encodeURIComponent(channel.channelId)}`
        );
        if (!res.ok) {
          throw new Error('Could not load channel videos right now.');
        }
        const data = (await res.json()) as ChannelDetailData;
        setChannelDetail(data);
      } catch (err: unknown) {
        setChannelError(err instanceof Error ? err.message : 'Unable to open channel.');
      } finally {
        setChannelLoading(false);
      }
    },
    [isOnline]
  );

  const handlePlayCompletePlaylist = useCallback(
    (playlistId: string, title: string, sourceUrl?: string, startIndex = 0) => {
      stopBgAudio(true);
      unlockAudioElement(bgAudioRef.current);
      onPauseDeviceAudio();
      if (bgPlaybackMode) youtubeKeepAlive.start();
      shouldBePlayingRef.current = true;
      setMiniDismissed(false);
      setBgResumedNotice(false);
      setBgAutoHandoffNotice(false);
      setAutoplay(true);
      setActivePlaylistTrackIdx(startIndex);
      setPendingPlaylistIndex(startIndex > 0 ? startIndex : null);

      const existing = savedItems.find(
        (i) => i.kind === 'playlist' && i.embedId === playlistId
      );
      if (existing) {
        onSelectItem(existing);
        if (selectedItem?.id === existing.id) {
          try {
            if (startIndex > 0 && ytPlayerRef.current?.playVideoAt) {
              ytPlayerRef.current.playVideoAt(startIndex);
            } else {
              ytPlayerRef.current?.loadPlaylist?.({
                list: playlistId,
                listType: 'playlist',
                index: startIndex,
              });
            }
          } catch {
            // ignore
          }
        }
        return;
      }

      const newItem: SavedYouTubeItem = {
        id: `playlist-${playlistId}-${Date.now()}`,
        title,
        kind: 'playlist',
        embedId: playlistId,
        sourceUrl: sourceUrl || `https://www.youtube.com/playlist?list=${playlistId}`,
        trackId: linkToActiveTrack ? activeTrack.id : undefined,
        trackCode: linkToActiveTrack ? activeTrack.code : undefined,
        addedAt: Date.now(),
      };
      onAddItem(newItem);
    },
    [
      stopBgAudio,
      onPauseDeviceAudio,
      bgPlaybackMode,
      savedItems,
      onSelectItem,
      selectedItem?.id,
      linkToActiveTrack,
      activeTrack.id,
      activeTrack.code,
      onAddItem,
    ]
  );

  const handlePlayPlaylistTrackAt = useCallback(
    (idx: number, track: YouTubeSearchResult) => {
      if (
        selectedItem?.kind === 'playlist' &&
        ytPlayerRef.current?.playVideoAt &&
        !apiFallbackUrl
      ) {
        stopBgAudio(true);
        unlockAudioElement(bgAudioRef.current);
        onPauseDeviceAudio();
        if (bgPlaybackMode) youtubeKeepAlive.start();
        shouldBePlayingRef.current = true;
        setActivePlaylistTrackIdx(idx);
        setBgResumedNotice(false);
        try {
          ytPlayerRef.current.playVideoAt(idx);
        } catch {
          // fallback below
        }
        return;
      }
      // Fallback: play track individually
      stopBgAudio(true);
      unlockAudioElement(bgAudioRef.current);
      onPauseDeviceAudio();
      if (bgPlaybackMode) youtubeKeepAlive.start();
      shouldBePlayingRef.current = true;
      setAutoplay(true);
      onAddItem({
        id: `video-${track.videoId}-${Date.now()}`,
        title: track.title,
        kind: 'video',
        embedId: track.videoId,
        sourceUrl: `https://www.youtube.com/watch?v=${track.videoId}`,
        addedAt: Date.now(),
      });
    },
    [
      selectedItem?.kind,
      apiFallbackUrl,
      stopBgAudio,
      onPauseDeviceAudio,
      bgPlaybackMode,
      onAddItem,
    ]
  );

  const handleSwitchInputMode = (nextMode: SearchTabMode) => {
    setInputMode(nextMode);
    if (nextMode === 'url') return;
    const activeQ = searchQuery.trim() || lastSearched.trim();
    if (!activeQ || !isOnline) return;
    const needFetch =
      (nextMode === 'videos' && searchResults.length === 0) ||
      (nextMode === 'playlists' && playlistResults.length === 0) ||
      (nextMode === 'channels' && channelResults.length === 0 && !channelDetail) ||
      (nextMode === 'audio' && audioResults.length === 0) ||
      activeQ.toLowerCase() !== lastSearched.toLowerCase();
    if (needFetch) {
      void runSearch(activeQ, nextMode);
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

    // 3) Fallback to best matching Built-in Sanatan Katha by RK background track if available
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
    if (desktopActive && mobileActive) return 'block space-y-5';
    if (desktopActive && !mobileActive) {
      return hasDockedContent ? 'block lg:space-y-5' : 'hidden lg:block lg:space-y-5';
    }
    if (!desktopActive && mobileActive) {
      return hasDockedContent ? 'block max-lg:space-y-5' : 'block lg:hidden space-y-5';
    }
    return hasDockedContent ? 'block' : 'hidden';
  }, [desktopActive, mobileActive, hasDockedContent]);

  const isMiniOnDesktop = !desktopActive;
  const isMiniOnMobile = !mobileActive;
  const isDockedMiniEverywhere = isMiniOnDesktop && isMiniOnMobile;

  const stageDockClass = [
    'sv-panel overflow-hidden transition-all duration-200',
    isDockedMiniEverywhere
      ? 'fixed bottom-[68px] lg:bottom-5 left-3 right-3 sm:left-auto sm:right-6 sm:w-[420px] z-30 rounded-2xl shadow-2xl border border-[var(--sv-border-strong)]'
      : isMiniOnDesktop && !isMiniOnMobile
        ? 'rounded-[22px] lg:fixed lg:bottom-5 lg:right-6 lg:w-[420px] lg:z-30 lg:rounded-2xl lg:shadow-2xl lg:border lg:border-[var(--sv-border-strong)]'
        : !isMiniOnDesktop && isMiniOnMobile
          ? 'max-lg:fixed max-lg:bottom-[68px] max-lg:left-3 max-lg:right-3 max-lg:sm:left-auto max-lg:sm:right-6 max-lg:sm:w-[420px] max-lg:z-30 max-lg:rounded-2xl max-lg:shadow-2xl max-lg:border max-lg:border-[var(--sv-border-strong)] lg:rounded-[22px]'
          : 'rounded-[22px]',
  ].join(' ');

  const fullHeaderClass = [
    'px-4 sm:px-6 py-3.5 border-b border-[var(--sv-border-subtle)] flex-wrap items-center justify-between gap-3',
    isDockedMiniEverywhere
      ? 'hidden'
      : isMiniOnDesktop
        ? 'flex lg:hidden'
        : isMiniOnMobile
          ? 'hidden lg:flex'
          : 'flex',
  ].join(' ');

  const fullModeBarClass = [
    'px-4 sm:px-6 py-2.5 border-b border-[var(--sv-border-subtle)] bg-[var(--sv-surface-inset)] flex-wrap items-center justify-between gap-2',
    isDockedMiniEverywhere
      ? 'hidden'
      : isMiniOnDesktop
        ? 'flex lg:hidden'
        : isMiniOnMobile
          ? 'hidden lg:flex'
          : 'flex',
  ].join(' ');

  const fullFooterClass = [
    'px-4 sm:px-5 py-3 border-t border-[var(--sv-border-subtle)] text-[11px] text-[var(--sv-text-subtle)] leading-relaxed flex flex-wrap items-center justify-between gap-2',
    isDockedMiniEverywhere
      ? 'hidden'
      : isMiniOnDesktop
        ? 'flex lg:hidden'
        : isMiniOnMobile
          ? 'hidden lg:flex'
          : 'flex',
  ].join(' ');

  const stageRowClass = [
    'flex',
    isDockedMiniEverywhere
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
      ? isDockedMiniEverywhere
        ? 'w-14 h-14 rounded-xl shrink-0'
        : isMiniOnDesktop
          ? 'w-full lg:w-14 lg:h-14 lg:rounded-xl lg:shrink-0'
          : isMiniOnMobile
            ? 'max-lg:w-14 max-lg:h-14 max-lg:rounded-xl max-lg:shrink-0 lg:w-full'
            : 'w-full'
      : isDockedMiniEverywhere
        ? 'w-28 aspect-video rounded-lg shrink-0'
        : isMiniOnDesktop
          ? 'aspect-video w-full lg:w-32 lg:rounded-lg lg:shrink-0'
          : isMiniOnMobile
            ? 'max-lg:w-28 max-lg:aspect-video max-lg:rounded-lg max-lg:shrink-0 lg:aspect-video lg:w-full'
            : 'aspect-video w-full',
  ].join(' ');

  const miniControlsClass = [
    'min-w-0 flex-1 items-center justify-between gap-2',
    isDockedMiniEverywhere
      ? 'flex'
      : isMiniOnDesktop
        ? 'hidden lg:flex'
        : isMiniOnMobile
          ? 'flex lg:hidden'
          : 'hidden',
  ].join(' ');

  const searchSectionsClass = [
    'space-y-5',
    isDockedMiniEverywhere
      ? 'hidden'
      : isMiniOnDesktop
        ? 'block lg:hidden'
        : isMiniOnMobile
          ? 'hidden lg:block'
          : 'block',
  ].join(' ');

  const activePlaylistTrackTitle =
    selectedItem?.kind === 'playlist' && activePlaylistQueue?.tracks[activePlaylistTrackIdx]?.title
      ? activePlaylistQueue.tracks[activePlaylistTrackIdx].title
      : null;

  const stageTitle = activeAudioTrack
    ? activeAudioTrack.title
    : selectedItem
      ? activePlaylistTrackTitle
        ? `${selectedItem.title} — ${activePlaylistTrackTitle}`
        : selectedItem.title
      : 'YouTube Player';

  const canStepYouTube =
    selectedItem?.kind === 'playlist' || savedItems.length > 1;

  const searchPlaceholder =
    inputMode === 'audio'
      ? 'Search background MP3 bhajans (screen-off ready)...'
      : inputMode === 'playlists'
        ? 'Search full bhajan or Ramayan playlists...'
        : inputMode === 'channels'
          ? 'Search YouTube devotional channels (e.g. T-Series Bhakti)...'
          : 'Search bhajan, aarti, katha or tap the mic...';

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

      {/* Persistent Player Stage (appears cleanly once a video, playlist, or MP3 is chosen) */}
      {hasActiveMedia && (
        <div className={stageDockClass}>
          <div className={fullHeaderClass}>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-xs font-medium text-[var(--sv-gold)] tracking-wide">
                {activeAudioTrack ? (
                  <Radio className="w-4 h-4 shrink-0 text-[var(--sv-success)]" />
                ) : selectedItem?.kind === 'playlist' ? (
                  <ListVideo className="w-4 h-4 shrink-0" />
                ) : (
                  <Youtube className="w-4 h-4 shrink-0" />
                )}
                <span>
                  {activeAudioTrack
                    ? 'Background Audio (MP3)'
                    : selectedItem?.kind === 'playlist'
                      ? 'YouTube Playlist'
                      : 'YouTube Video'}
                </span>
                {isCurrentlyPlaying && bgPlaybackMode && (
                  <span className="text-[11px] font-mono text-[var(--sv-success)]">
                    · {activeAudioTrack ? 'Screen-Off Ready' : 'Background ON'}
                  </span>
                )}
                {isAutoAdvancing && (
                  <span className="text-[11px] font-mono text-[var(--sv-gold)]">
                    · Next...
                  </span>
                )}
              </div>
              <h2 className="mt-1 font-display text-base sm:text-lg font-semibold text-[var(--sv-text-strong)] truncate">
                {stageTitle}
              </h2>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={togglePlayPause}
                aria-label={isCurrentlyPlaying ? 'Pause' : 'Play'}
                className="min-h-[40px] px-3.5 rounded-xl bg-[var(--sv-accent)] text-[var(--sv-accent-ink)] text-xs font-semibold hover:bg-[var(--sv-accent-hover)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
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

              {activeAudioTrack ? (
                <>
                  {audioQueue.length > 1 && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => stepBgAudio(-1)}
                        aria-label="Previous background audio"
                        className="min-h-[40px] min-w-[40px] rounded-xl border border-[var(--sv-border)] bg-[var(--sv-surface-alt)] text-[var(--sv-gold)] hover:bg-[var(--sv-surface-hover)] flex items-center justify-center cursor-pointer transition-colors"
                      >
                        <SkipBack className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => stepBgAudio(1)}
                        aria-label="Next background audio"
                        className="min-h-[40px] min-w-[40px] rounded-xl border border-[var(--sv-border)] bg-[var(--sv-surface-alt)] text-[var(--sv-gold)] hover:bg-[var(--sv-surface-hover)] flex items-center justify-center cursor-pointer transition-colors"
                      >
                        <SkipForward className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                  {selectedItem && (
                    <button
                      type="button"
                      onClick={() => stopBgAudio(true)}
                      className="min-h-[40px] px-3 rounded-xl border border-[var(--sv-border)] bg-[var(--sv-surface-alt)] text-xs font-medium text-[var(--sv-gold)] hover:bg-[var(--sv-surface-hover)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Youtube className="w-3.5 h-3.5" />
                      <span>Back to Video</span>
                    </button>
                  )}
                </>
              ) : (
                <>
                  {canStepYouTube && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleStepSaved(-1, true)}
                        aria-label={
                          selectedItem?.kind === 'playlist'
                            ? 'Previous playlist track'
                            : 'Previous saved video'
                        }
                        className="min-h-[40px] min-w-[40px] rounded-xl border border-[var(--sv-border)] bg-[var(--sv-surface-alt)] text-[var(--sv-gold)] hover:bg-[var(--sv-surface-hover)] flex items-center justify-center cursor-pointer transition-colors"
                      >
                        <SkipBack className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStepSaved(1, true)}
                        aria-label={
                          selectedItem?.kind === 'playlist'
                            ? 'Next playlist track'
                            : 'Next saved video'
                        }
                        className="min-h-[40px] min-w-[40px] rounded-xl border border-[var(--sv-border)] bg-[var(--sv-surface-alt)] text-[var(--sv-gold)] hover:bg-[var(--sv-surface-hover)] flex items-center justify-center cursor-pointer transition-colors"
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
                      title="Switch to native MP3 audio stream that plays with app minimized or screen off"
                      className="min-h-[40px] px-3 rounded-xl border border-[var(--sv-border-strong)] bg-[var(--sv-surface-alt)] text-xs font-medium text-[var(--sv-gold)] hover:bg-[var(--sv-surface-hover)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                    >
                      {switchingToAudio ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Radio className="w-3.5 h-3.5" />
                      )}
                      <span className="sm:hidden">MP3</span>
                      <span className="hidden sm:inline">Play BG MP3</span>
                    </button>
                  )}

                  {selectedItem && (
                    <a
                      href={selectedItem.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="Open on YouTube"
                      className="min-h-[40px] min-w-[40px] sm:px-3 rounded-xl border border-[var(--sv-border)] bg-[var(--sv-surface-alt)] text-xs font-medium text-[var(--sv-gold)] hover:bg-[var(--sv-surface-hover)] inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <span className="hidden md:inline">YouTube</span>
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
                className={`min-h-[38px] px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-2 transition-colors cursor-pointer ${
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
                <span>Background</span>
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
                className={`min-h-[38px] px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-2 transition-colors cursor-pointer ${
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
                    ? 'Screen awake + background keep-alive active'
                    : 'Continues across Lyrics, Index & background'
                  : 'Pauses when switching tabs'}
            </div>
          </div>

          <div className={stageRowClass}>
            <div className={videoBoxClass}>
              {activeAudioTrack ? (
                isDockedMiniEverywhere ? (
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
                  <Youtube className="w-9 h-9 text-[var(--sv-gold)] opacity-80 mb-2" />
                  <p className="text-xs text-[var(--sv-text-muted)]">Select a bhajan below</p>
                </div>
              )}
            </div>

            {/* Mini-Player Dock Info & Controls (shown when Background Mode is ON across other tabs) */}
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
                {(activeAudioTrack ? audioQueue.length > 1 : canStepYouTube) && (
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

                {(activeAudioTrack ? audioQueue.length > 1 : canStepYouTube) && (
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
          </div>

          {/* Complete Playlist Interactive Queue (when playing a full YouTube playlist) */}
          {selectedItem?.kind === 'playlist' && !activeAudioTrack && !isDockedMiniEverywhere && (
            <div
              className={`border-t border-[var(--sv-border-subtle)] bg-[var(--sv-surface-inset)] ${
                isMiniOnDesktop ? 'lg:hidden' : isMiniOnMobile ? 'hidden lg:block' : 'block'
              }`}
            >
              <div className="px-4 sm:px-5 py-2.5 flex items-center justify-between gap-2 border-b border-[var(--sv-border-subtle)]">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--sv-gold)] min-w-0">
                  <ListVideo className="w-4 h-4 shrink-0" />
                  <span className="truncate">
                    Playlist Queue
                    {activePlaylistQueue?.tracks.length
                      ? ` (${Math.min(activePlaylistTrackIdx + 1, activePlaylistQueue.tracks.length)}/${activePlaylistQueue.tracks.length})`
                      : ''}
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleStepSaved(-1, true)}
                    className="min-h-[34px] px-2.5 rounded-lg border border-[var(--sv-border)] bg-[var(--sv-surface)] text-[11px] font-medium text-[var(--sv-text)] hover:text-[var(--sv-gold)] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <SkipBack className="w-3 h-3" />
                    <span>Prev</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStepSaved(1, true)}
                    className="min-h-[34px] px-2.5 rounded-lg border border-[var(--sv-border)] bg-[var(--sv-surface)] text-[11px] font-medium text-[var(--sv-text)] hover:text-[var(--sv-gold)] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>Next</span>
                    <SkipForward className="w-3 h-3" />
                  </button>
                </div>
              </div>

              {playlistQueueLoading ? (
                <div className="p-4 flex items-center justify-center gap-2 text-xs text-[var(--sv-text-muted)]">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--sv-accent)]" />
                  <span>Loading playlist tracks...</span>
                </div>
              ) : activePlaylistQueue && activePlaylistQueue.tracks.length > 0 ? (
                <div className="max-h-[220px] overflow-y-auto divide-y divide-[var(--sv-border-subtle)]">
                  {activePlaylistQueue.tracks.map((track, idx) => {
                    const isTrackActive = idx === activePlaylistTrackIdx;
                    return (
                      <button
                        key={`${track.videoId}-${idx}`}
                        type="button"
                        onClick={() => handlePlayPlaylistTrackAt(idx, track)}
                        className={`w-full text-left px-4 py-2.5 flex items-center gap-3 transition-colors cursor-pointer ${
                          isTrackActive
                            ? 'bg-[var(--sv-surface-alt)]'
                            : 'hover:bg-[var(--sv-surface-hover)]'
                        }`}
                      >
                        <span
                          className={`w-6 text-center font-mono text-[11px] tabular-nums shrink-0 ${
                            isTrackActive
                              ? 'text-[var(--sv-accent)] font-bold'
                              : 'text-[var(--sv-text-subtle)]'
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <div className="w-12 aspect-video rounded overflow-hidden shrink-0 bg-[var(--sv-surface-alt)] border border-[var(--sv-border-subtle)]">
                          <img
                            src={track.thumbnailUrl}
                            alt={track.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div
                            className={`text-xs font-medium truncate ${
                              isTrackActive
                                ? 'text-[var(--sv-gold)]'
                                : 'text-[var(--sv-text-strong)]'
                            }`}
                          >
                            {track.title}
                          </div>
                          {track.duration && (
                            <div className="text-[11px] font-mono text-[var(--sv-text-subtle)] tabular-nums">
                              {track.duration}
                            </div>
                          )}
                        </div>
                        {isTrackActive && (
                          <span className="text-[11px] font-semibold text-[var(--sv-accent)] shrink-0">
                            Playing
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="px-4 py-3 text-xs text-[var(--sv-text-muted)]">
                  Full playlist queued — videos play one after another automatically. Use Prev / Next to skip.
                </div>
              )}
            </div>
          )}

          <div className={fullFooterClass}>
            <div className="min-w-0 flex-1">
              {bgAutoHandoffNotice && activeAudioTrack ? (
                <span className="text-[var(--sv-success)] block">
                  Kept playing via Background MP3 while app was minimized (tap &ldquo;Back to Video&rdquo; anytime).
                </span>
              ) : bgResumedNotice && !activeAudioTrack ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[var(--sv-gold)]">
                    Mobile OS paused YouTube in background. Tap to continue with Background MP3:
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
                  <strong className="text-[var(--sv-gold)] font-medium">Up Next:</strong>{' '}
                  {upNextLabel}
                </span>
              ) : (
                <span>
                  {matchedBgStream
                    ? 'Background MP3 stream ready for automatic mobile handoff.'
                    : 'Use Videos, Playlists, Channels, or Background MP3 below.'}
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Search-First Discovery Card (Videos, Playlists, Channels, Background MP3, Paste Link) */}
      <div className={searchSectionsClass}>
        <div className="sv-panel rounded-[22px] p-4 sm:p-6 space-y-4">
          {/* Compact Top Bar: Quick Mode Switch + Background/Voice Settings */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--sv-surface-inset)] overflow-x-auto max-w-full">
              {(
                [
                  { id: 'videos', label: 'Videos', icon: Youtube },
                  { id: 'playlists', label: 'Playlists', icon: ListVideo },
                  { id: 'channels', label: 'Channels', icon: Users },
                  { id: 'audio', label: 'BG MP3', icon: Radio },
                  { id: 'url', label: 'Link', icon: Link2 },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = inputMode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleSwitchInputMode(tab.id)}
                    className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[var(--sv-accent)] text-[var(--sv-accent-ink)]'
                        : 'text-[var(--sv-text-muted)] hover:text-[var(--sv-text-strong)]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {!hasActiveMedia && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  role="switch"
                  aria-checked={bgPlaybackMode}
                  onClick={() => setBgPlaybackMode((v) => !v)}
                  className="min-h-[36px] px-2.5 rounded-lg border border-[var(--sv-border-subtle)] bg-[var(--sv-surface-inset)] text-[11px] font-medium text-[var(--sv-text)] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Headphones className="w-3.5 h-3.5 text-[var(--sv-gold)]" />
                  <span>BG: {bgPlaybackMode ? 'ON' : 'OFF'}</span>
                </button>
                <button
                  type="button"
                  role="switch"
                  aria-checked={autoPlayEnabled}
                  onClick={() => setAutoPlayEnabled((v) => !v)}
                  className="min-h-[36px] px-2.5 rounded-lg border border-[var(--sv-border-subtle)] bg-[var(--sv-surface-inset)] text-[11px] font-medium text-[var(--sv-text)] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Repeat className="w-3.5 h-3.5 text-[var(--sv-gold)]" />
                  <span>Auto: {autoPlayEnabled ? 'ON' : 'OFF'}</span>
                </button>
              </div>
            )}
          </div>

          {inputMode !== 'url' ? (
            <div className="space-y-3.5">
              {voiceCorrectedNotice && (
              <div className="mb-3 rounded-xl border border-[var(--sv-gold)]/40 bg-[var(--sv-gold)]/15 px-4 py-2 text-xs font-medium text-[var(--sv-text-strong)] flex items-center justify-between gap-2">
                <span>✨ {voiceCorrectedNotice}</span>
                <button
                  type="button"
                  onClick={() => setVoiceCorrectedNotice(null)}
                  className="text-xs opacity-75 hover:opacity-100 cursor-pointer"
                >
                  ✕
                </button>
              </div>
            )}

            {/* Search Box + Voice Mic Button */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runSearch(searchQuery);
                }}
                className="relative"
              >
                <div className="flex items-center gap-2">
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
                      placeholder={searchPlaceholder}
                      className="w-full min-h-[48px] pl-10 pr-10 rounded-xl border border-[var(--sv-border)] bg-[var(--sv-surface)] text-sm text-[var(--sv-text)] placeholder:text-[var(--sv-text-subtle)] focus:outline-none focus:border-[var(--sv-border-strong)]"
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
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-[var(--sv-text-muted)] hover:text-[var(--sv-text-strong)] cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {/* Voice Mic Button */}
                  <button
                    type="button"
                    onClick={toggleVoiceSearch}
                    aria-label={isListening ? 'Stop voice search' : 'Search by voice'}
                    title={
                      speechSupported
                        ? `Voice search (${speechLang === 'hi-IN' ? 'Hindi' : 'English'})`
                        : 'Voice search'
                    }
                    className={`min-h-[48px] min-w-[48px] px-3 rounded-xl border flex items-center justify-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
                      isListening
                        ? 'border-[var(--sv-accent)] bg-[var(--sv-accent)] text-[var(--sv-accent-ink)]'
                        : 'border-[var(--sv-border-strong)] bg-[var(--sv-surface-alt)] text-[var(--sv-gold)] hover:bg-[var(--sv-surface-hover)]'
                    }`}
                  >
                    {isListening ? (
                      <MicOff className="w-4 h-4" />
                    ) : (
                      <Mic className="w-4 h-4" />
                    )}
                    <span className="hidden md:inline text-xs font-semibold">
                      {isListening ? 'Stop' : 'Mic'}
                    </span>
                  </button>

                  <button
                    type="submit"
                    disabled={isSearching || !searchQuery.trim()}
                    aria-label="Search YouTube"
                    className="min-h-[48px] px-4 rounded-xl bg-[var(--sv-accent)] text-[var(--sv-accent-ink)] font-semibold text-sm hover:bg-[var(--sv-accent-hover)] disabled:opacity-50 inline-flex items-center gap-2 shrink-0 cursor-pointer"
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

              {/* Active Voice Listening Strip / Compact Utility Row */}
              {isListening ? (
                <div className="rounded-xl border border-[var(--sv-border-strong)] bg-[var(--sv-surface-inset)] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs text-[var(--sv-gold)] font-medium">
                    <Mic className="w-4 h-4 text-[var(--sv-accent)]" />
                    <span>
                      Listening ({speechLang === 'hi-IN' ? 'Hindi' : 'English'})... Speak bhajan or channel name
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={toggleVoiceSearch}
                    className="min-h-[32px] px-2.5 rounded-lg bg-[var(--sv-accent)] text-[var(--sv-accent-ink)] text-xs font-semibold cursor-pointer"
                  >
                    Stop
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => void runSearch(`${activeTrack.titleEnglish} bhajan`)}
                    className="text-xs font-medium text-[var(--sv-gold)] hover:text-[var(--sv-text-strong)] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer min-h-[32px]"
                  >
                    <Search className="w-3.5 h-3.5" />
                    <span>Find &ldquo;{activeTrack.titleEnglish}&rdquo;</span>
                  </button>

                  <div className="flex items-center gap-1.5 text-[11px] text-[var(--sv-text-muted)]">
                    <span>Voice:</span>
                    <button
                      type="button"
                      onClick={() => setSpeechLang((l) => (l === 'hi-IN' ? 'en-IN' : 'hi-IN'))}
                      className="min-h-[30px] px-2.5 rounded-lg border border-[var(--sv-border)] bg-[var(--sv-surface-inset)] font-mono font-semibold text-[var(--sv-gold)] hover:bg-[var(--sv-surface-hover)] cursor-pointer"
                      title="Switch microphone language between Hindi and English"
                    >
                      {speechLang === 'hi-IN' ? 'HI / हिन्दी' : 'EN / English'}
                    </button>
                  </div>
                </div>
              )}

              {voiceError && (
                <p className="text-xs text-[var(--sv-notice-text)] bg-[var(--sv-notice-bg)] border border-[var(--sv-notice-border)] rounded-lg px-3 py-2">
                  {voiceError}
                </p>
              )}

              {/* Quick Topic Shortcuts (shown cleanly before first search, or compactly in Videos) */}
              {!isSearching && !lastSearched && !channelDetail && (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {QUICK_SEARCH_TOPICS.map((topic) => (
                    <button
                      key={topic.label}
                      type="button"
                      onClick={() => void runSearch(topic.query)}
                      className="min-h-[38px] px-3 rounded-xl bg-[var(--sv-surface-alt)] border border-[var(--sv-border-subtle)] text-xs font-medium text-[var(--sv-text-body)] hover:bg-[var(--sv-surface-hover)] hover:text-[var(--sv-gold)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                    >
                      <Search className="w-3 h-3 text-[var(--sv-gold)] opacity-80" />
                      <span>{topic.label}</span>
                    </button>
                  ))}
                </div>
              )}

              {searchError && (
                <p className="text-xs text-[var(--sv-notice-text)] bg-[var(--sv-notice-bg)] border border-[var(--sv-notice-border)] rounded-lg px-3 py-2">
                  {searchError}
                </p>
              )}

              {isSearching && (
                <div className="py-8 flex items-center justify-center gap-2.5 text-sm text-[var(--sv-text-muted)]">
                  <Loader2 className="w-4 h-4 animate-spin text-[var(--sv-accent)]" />
                  <span>
                    {inputMode === 'channels'
                      ? 'Searching YouTube channels...'
                      : inputMode === 'playlists'
                        ? 'Searching YouTube playlists...'
                        : inputMode === 'audio'
                          ? 'Finding background MP3 streams...'
                          : 'Searching YouTube videos...'}
                  </span>
                </div>
              )}

              {/* VIDEOS MODE RESULTS */}
              {inputMode === 'videos' && !isSearching && (
                <>
                  {/* Compact Background MP3 + Built-in Track Shortcut Bar */}
                  {(audioResults.length > 0 || (matchedCatalogTracks.length > 0 && onPlayCatalogTrack)) && (
                    <div className="rounded-xl border border-[var(--sv-border-subtle)] bg-[var(--sv-surface-inset)] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {audioResults.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setInputMode('audio')}
                            className="min-h-[34px] px-3 rounded-lg bg-[var(--sv-surface)] border border-[var(--sv-border)] text-xs font-medium text-[var(--sv-success)] hover:bg-[var(--sv-surface-hover)] inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Radio className="w-3.5 h-3.5" />
                            <span>{audioResults.length} Screen-Off MP3 Streams</span>
                          </button>
                        )}
                        {matchedCatalogTracks.slice(0, 2).map((track) => (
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
                              onPlayCatalogTrack?.(track);
                            }}
                            className="min-h-[34px] px-3 rounded-lg bg-[var(--sv-surface)] border border-[var(--sv-border-subtle)] text-xs font-medium text-[var(--sv-text-strong)] hover:text-[var(--sv-gold)] inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Disc3 className="w-3.5 h-3.5 text-[var(--sv-gold)]" />
                            <span>
                              {track.code} · {track.titleEnglish}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {lastSearched && searchResults.length === 0 && !searchError && (
                    <div className="py-6 text-center text-sm text-[var(--sv-text-muted)]">
                      No YouTube videos found for &ldquo;{lastSearched}&rdquo;. Try another phrase.
                    </div>
                  )}

                  {searchResults.length > 0 && (
                    <div className="pt-1 space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs text-[var(--sv-text-muted)]">
                        <span>
                          Videos ({searchResults.length} for &ldquo;{lastSearched}&rdquo;)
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
                              <div className="relative w-28 sm:w-32 aspect-video rounded-lg overflow-hidden shrink-0 bg-[var(--sv-surface-alt)] border border-[var(--sv-border-subtle)] flex items-center justify-center">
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
                                className={`min-h-[40px] px-3 rounded-xl shrink-0 inline-flex items-center gap-1 text-xs font-semibold ${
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
                </>
              )}

              {/* PLAYLISTS MODE RESULTS */}
              {inputMode === 'playlists' && !isSearching && (
                <>
                  {lastSearched && playlistResults.length === 0 && !searchError && (
                    <div className="py-6 text-center text-sm text-[var(--sv-text-muted)]">
                      No YouTube playlists found for &ldquo;{lastSearched}&rdquo;. Try another phrase or browse a Channel.
                    </div>
                  )}

                  {!lastSearched && playlistResults.length === 0 && (
                    <div className="py-4 text-center text-xs text-[var(--sv-text-muted)]">
                      Search above or tap a quick topic to find complete YouTube bhajan &amp; katha playlists.
                    </div>
                  )}

                  {playlistResults.length > 0 && (
                    <div className="pt-1 space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs text-[var(--sv-text-muted)]">
                        <span>
                          Complete Playlists ({playlistResults.length} for &ldquo;{lastSearched}&rdquo;)
                        </span>
                        <button
                          type="button"
                          onClick={() => setPlaylistResults([])}
                          className="text-[var(--sv-gold)] hover:text-[var(--sv-text-strong)] cursor-pointer shrink-0"
                        >
                          Clear
                        </button>
                      </div>

                      <div className="divide-y divide-[var(--sv-border-subtle)] rounded-xl border border-[var(--sv-border-subtle)] bg-[var(--sv-surface-inset)] overflow-hidden">
                        {playlistResults.map((pl) => {
                          const isCurrent =
                            !activeAudioTrack &&
                            selectedItem?.kind === 'playlist' &&
                            selectedItem.embedId === pl.playlistId;

                          return (
                            <button
                              key={pl.playlistId}
                              type="button"
                              onClick={() =>
                                handlePlayCompletePlaylist(
                                  pl.playlistId,
                                  pl.title,
                                  `https://www.youtube.com/playlist?list=${pl.playlistId}`
                                )
                              }
                              className={`w-full text-left flex items-center gap-3 p-3 transition-colors cursor-pointer ${
                                isCurrent
                                  ? 'bg-[var(--sv-surface-alt)]'
                                  : 'hover:bg-[var(--sv-surface-hover)]'
                              }`}
                            >
                              <div className="relative w-28 sm:w-32 aspect-video rounded-lg overflow-hidden shrink-0 bg-[var(--sv-surface-alt)] border border-[var(--sv-border-subtle)] flex items-center justify-center">
                                {pl.thumbnailUrl && !brokenThumbs.has(pl.playlistId) ? (
                                  <img
                                    src={pl.thumbnailUrl}
                                    alt={pl.title}
                                    referrerPolicy="no-referrer"
                                    onError={() =>
                                      setBrokenThumbs((prev) => new Set(prev).add(pl.playlistId))
                                    }
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <ListVideo className="w-6 h-6 text-[var(--sv-gold)] opacity-80" />
                                )}
                                <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/85 font-mono text-[10px] font-medium text-[#FFF4DF] inline-flex items-center gap-1">
                                  <ListVideo className="w-2.5 h-2.5" />
                                  <span>{pl.videoCount}</span>
                                </span>
                              </div>

                              <div className="min-w-0 flex-1">
                                <div className="text-sm font-medium text-[var(--sv-text-strong)] line-clamp-2 leading-snug">
                                  {pl.title}
                                </div>
                                <div className="mt-1 text-xs text-[var(--sv-text-muted)] truncate">
                                  {pl.channel} · Full Playlist
                                </div>
                              </div>

                              <div
                                className={`min-h-[40px] px-3 rounded-xl shrink-0 inline-flex items-center gap-1.5 text-xs font-semibold ${
                                  isCurrent
                                    ? 'bg-[var(--sv-accent)] text-[var(--sv-accent-ink)]'
                                    : 'border border-[var(--sv-border-strong)] bg-[var(--sv-surface)] text-[var(--sv-gold)]'
                                }`}
                              >
                                <Play className="w-3.5 h-3.5 fill-current" />
                                <span className="hidden sm:inline">
                                  {isCurrent ? 'Playing' : 'Play All'}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* CHANNELS MODE (Search Results & Channel Drill-Down) */}
              {inputMode === 'channels' && !isSearching && (
                <div className="space-y-3">
                  {channelError && (
                    <p className="text-xs text-[var(--sv-notice-text)] bg-[var(--sv-notice-bg)] border border-[var(--sv-notice-border)] rounded-lg px-3 py-2">
                      {channelError}
                    </p>
                  )}

                  {channelLoading && (
                    <div className="py-8 flex items-center justify-center gap-2 text-sm text-[var(--sv-text-muted)]">
                      <Loader2 className="w-4 h-4 animate-spin text-[var(--sv-accent)]" />
                      <span>Loading channel videos &amp; playlists...</span>
                    </div>
                  )}

                  {!channelLoading && channelDetail ? (
                    <div className="space-y-3">
                      <button
                        type="button"
                        onClick={() => setChannelDetail(null)}
                        className="min-h-[38px] px-3 rounded-xl border border-[var(--sv-border)] bg-[var(--sv-surface-inset)] text-xs font-medium text-[var(--sv-gold)] hover:bg-[var(--sv-surface-hover)] inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>Back to Channel Search</span>
                      </button>

                      {/* Channel Header Card */}
                      <div className="rounded-xl border border-[var(--sv-border-strong)] bg-[var(--sv-surface-inset)] p-4 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <div className="w-14 h-14 rounded-full overflow-hidden shrink-0 border border-[var(--sv-border)] bg-[var(--sv-surface)] flex items-center justify-center">
                            {channelDetail.channel.thumbnailUrl ? (
                              <img
                                src={channelDetail.channel.thumbnailUrl}
                                alt={channelDetail.channel.title}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Users className="w-6 h-6 text-[var(--sv-gold)]" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <h3 className="text-base font-semibold text-[var(--sv-text-strong)] truncate">
                              {channelDetail.channel.title}
                            </h3>
                            <p className="text-xs text-[var(--sv-text-muted)] truncate">
                              {[channelDetail.channel.handle, channelDetail.channel.subscriberCount]
                                .filter(Boolean)
                                .join(' · ') || 'YouTube Channel'}
                            </p>
                          </div>
                        </div>

                        {channelDetail.uploadsPlaylistId && (
                          <button
                            type="button"
                            onClick={() =>
                              handlePlayCompletePlaylist(
                                channelDetail.uploadsPlaylistId!,
                                `${channelDetail.channel.title} — All Videos`,
                                channelDetail.channel.canonicalUrl
                              )
                            }
                            className="min-h-[42px] px-4 rounded-xl bg-[var(--sv-accent)] text-[var(--sv-accent-ink)] text-xs font-semibold hover:bg-[var(--sv-accent-hover)] inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                          >
                            <Play className="w-3.5 h-3.5 fill-current" />
                            <span>Play All Channel Videos</span>
                          </button>
                        )}
                      </div>

                      {/* Channel Sub-tabs: Videos vs Playlists */}
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setChannelSubTab('videos')}
                          className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold cursor-pointer ${
                            channelSubTab === 'videos'
                              ? 'bg-[var(--sv-accent)] text-[var(--sv-accent-ink)]'
                              : 'bg-[var(--sv-surface-inset)] text-[var(--sv-text-muted)] hover:text-[var(--sv-text-strong)]'
                          }`}
                        >
                          Videos ({channelDetail.videos.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => setChannelSubTab('playlists')}
                          className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold cursor-pointer ${
                            channelSubTab === 'playlists'
                              ? 'bg-[var(--sv-accent)] text-[var(--sv-accent-ink)]'
                              : 'bg-[var(--sv-surface-inset)] text-[var(--sv-text-muted)] hover:text-[var(--sv-text-strong)]'
                          }`}
                        >
                          Playlists ({channelDetail.playlists.length})
                        </button>
                      </div>

                      {channelSubTab === 'videos' ? (
                        channelDetail.videos.length === 0 ? (
                          <p className="py-4 text-center text-xs text-[var(--sv-text-muted)]">
                            No public videos listed on this channel.
                          </p>
                        ) : (
                          <div className="divide-y divide-[var(--sv-border-subtle)] rounded-xl border border-[var(--sv-border-subtle)] bg-[var(--sv-surface-inset)] overflow-hidden">
                            {channelDetail.videos.map((video) => (
                              <button
                                key={video.videoId}
                                type="button"
                                onClick={() => handlePlaySearchResult(video)}
                                className="w-full text-left flex items-center gap-3 p-3 hover:bg-[var(--sv-surface-hover)] transition-colors cursor-pointer"
                              >
                                <div className="relative w-24 sm:w-28 aspect-video rounded-lg overflow-hidden shrink-0 bg-[var(--sv-surface-alt)] border border-[var(--sv-border-subtle)]">
                                  <img
                                    src={video.thumbnailUrl}
                                    alt={video.title}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-cover"
                                  />
                                  <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/80 font-mono text-[10px] text-[#FFF4DF] tabular-nums">
                                    {video.duration}
                                  </span>
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="text-sm font-medium text-[var(--sv-text-strong)] line-clamp-2 leading-snug">
                                    {video.title}
                                  </div>
                                  {video.viewCount && (
                                    <div className="mt-1 text-xs text-[var(--sv-text-muted)] truncate">
                                      {video.viewCount}
                                    </div>
                                  )}
                                </div>
                                <Play className="w-4 h-4 text-[var(--sv-gold)] shrink-0" />
                              </button>
                            ))}
                          </div>
                        )
                      ) : channelDetail.playlists.length === 0 ? (
                        <p className="py-4 text-center text-xs text-[var(--sv-text-muted)]">
                          No public playlists listed on this channel. Use &ldquo;Play All Channel Videos&rdquo; above to play all uploads.
                        </p>
                      ) : (
                        <div className="divide-y divide-[var(--sv-border-subtle)] rounded-xl border border-[var(--sv-border-subtle)] bg-[var(--sv-surface-inset)] overflow-hidden">
                          {channelDetail.playlists.map((pl) => (
                            <button
                              key={pl.playlistId}
                              type="button"
                              onClick={() =>
                                handlePlayCompletePlaylist(
                                  pl.playlistId,
                                  pl.title,
                                  `https://www.youtube.com/playlist?list=${pl.playlistId}`
                                )
                              }
                              className="w-full text-left flex items-center gap-3 p-3 hover:bg-[var(--sv-surface-hover)] transition-colors cursor-pointer"
                            >
                              <div className="relative w-24 sm:w-28 aspect-video rounded-lg overflow-hidden shrink-0 bg-[var(--sv-surface-alt)] border border-[var(--sv-border-subtle)] flex items-center justify-center">
                                {pl.thumbnailUrl ? (
                                  <img
                                    src={pl.thumbnailUrl}
                                    alt={pl.title}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <ListVideo className="w-5 h-5 text-[var(--sv-gold)]" />
                                )}
                                <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/85 font-mono text-[10px] text-[#FFF4DF]">
                                  {pl.videoCount}
                                </span>
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="text-sm font-medium text-[var(--sv-text-strong)] line-clamp-2">
                                  {pl.title}
                                </div>
                                <div className="mt-1 text-xs text-[var(--sv-text-muted)]">
                                  Complete Playlist
                                </div>
                              </div>
                              <div className="min-h-[38px] px-3 rounded-xl border border-[var(--sv-border-strong)] bg-[var(--sv-surface)] text-xs font-semibold text-[var(--sv-gold)] inline-flex items-center gap-1 shrink-0">
                                <Play className="w-3.5 h-3.5 fill-current" />
                                <span className="hidden sm:inline">Play All</span>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <>
                      {lastSearched && channelResults.length === 0 && !searchError && (
                        <div className="py-6 text-center text-sm text-[var(--sv-text-muted)]">
                          No YouTube channels found for &ldquo;{lastSearched}&rdquo;.
                        </div>
                      )}

                      {!lastSearched && channelResults.length === 0 && (
                        <div className="py-4 text-center text-xs text-[var(--sv-text-muted)]">
                          Search any devotional channel (e.g. T-Series Bhakti Sagar, Rajshri Soul) to browse its videos, playlists, or play all uploads.
                        </div>
                      )}

                      {channelResults.length > 0 && (
                        <div className="divide-y divide-[var(--sv-border-subtle)] rounded-xl border border-[var(--sv-border-subtle)] bg-[var(--sv-surface-inset)] overflow-hidden">
                          {channelResults.map((ch) => {
                            const uploadsId = ch.channelId.startsWith('UC')
                              ? `UU${ch.channelId.slice(2)}`
                              : null;
                            return (
                              <div
                                key={ch.channelId}
                                className="flex flex-wrap sm:flex-nowrap items-center gap-3 p-3.5 hover:bg-[var(--sv-surface-hover)] transition-colors"
                              >
                                <button
                                  type="button"
                                  onClick={() => void handleOpenChannel(ch)}
                                  className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer"
                                >
                                  <div className="w-12 h-12 rounded-full overflow-hidden shrink-0 border border-[var(--sv-border)] bg-[var(--sv-surface)] flex items-center justify-center">
                                    {ch.thumbnailUrl && !brokenThumbs.has(ch.channelId) ? (
                                      <img
                                        src={ch.thumbnailUrl}
                                        alt={ch.title}
                                        referrerPolicy="no-referrer"
                                        onError={() =>
                                          setBrokenThumbs((prev) => new Set(prev).add(ch.channelId))
                                        }
                                        className="w-full h-full object-cover"
                                      />
                                    ) : (
                                      <Users className="w-5 h-5 text-[var(--sv-gold)]" />
                                    )}
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <div className="text-sm font-semibold text-[var(--sv-text-strong)] truncate">
                                      {ch.title}
                                    </div>
                                    <div className="mt-0.5 text-xs text-[var(--sv-text-muted)] truncate">
                                      {[ch.handle, ch.subscriberCount].filter(Boolean).join(' · ') ||
                                        'YouTube Channel'}
                                    </div>
                                  </div>
                                </button>

                                <div className="flex items-center gap-2 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => void handleOpenChannel(ch)}
                                    className="min-h-[38px] px-3 rounded-xl border border-[var(--sv-border)] bg-[var(--sv-surface)] text-xs font-medium text-[var(--sv-gold)] hover:bg-[var(--sv-surface-alt)] cursor-pointer"
                                  >
                                    Browse
                                  </button>
                                  {uploadsId && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handlePlayCompletePlaylist(
                                          uploadsId,
                                          `${ch.title} — All Videos`,
                                          ch.canonicalUrl
                                        )
                                      }
                                      className="min-h-[38px] px-3 rounded-xl bg-[var(--sv-accent)] text-[var(--sv-accent-ink)] text-xs font-semibold hover:bg-[var(--sv-accent-hover)] inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <Play className="w-3.5 h-3.5 fill-current" />
                                      <span>Play All</span>
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* BACKGROUND MP3 MODE RESULTS */}
              {inputMode === 'audio' && !isSearching && (
                <div className="space-y-3">
                  {matchedCatalogTracks.length > 0 && onPlayCatalogTrack && (
                    <div className="rounded-xl border border-[var(--sv-border-subtle)] bg-[var(--sv-surface-inset)] p-3.5 space-y-2">
                      <span className="text-xs font-medium text-[var(--sv-gold)] inline-flex items-center gap-1.5">
                        <Disc3 className="w-3.5 h-3.5" />
                        Built-in Background Tracks (Offline &amp; Screen-Off)
                      </span>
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
                              onPlayCatalogTrack(track);
                            }}
                            className="min-h-[38px] px-3 rounded-lg border border-[var(--sv-border)] bg-[var(--sv-surface)] hover:bg-[var(--sv-surface-hover)] text-xs font-medium text-[var(--sv-text-strong)] inline-flex items-center gap-2 cursor-pointer"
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

                  {audioResults.length > 0 ? (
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
                  ) : lastSearched ? (
                    <div className="py-5 text-center text-xs text-[var(--sv-text-muted)]">
                      No direct MP3 streams matched &ldquo;{lastSearched}&rdquo;. Try a shorter title like &ldquo;Hanuman Chalisa&rdquo; or &ldquo;Ramchandra Kripalu&rdquo;.
                    </div>
                  ) : (
                    <div className="py-4 text-center text-xs text-[var(--sv-text-muted)]">
                      Search above to play MP3 devotional streams that keep playing when your phone is locked or minimized.
                    </div>
                  )}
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
                  placeholder="https://youtu.be/... or https://www.youtube.com/playlist?list=..."
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-[var(--sv-border)] bg-[var(--sv-surface-inset)] text-sm text-[var(--sv-text)] placeholder:text-[var(--sv-text-subtle)] focus:outline-none focus:border-[var(--sv-border-strong)]"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="yt-title-input" className="block text-xs text-[var(--sv-text-muted)] mb-1">
                    Song or playlist title (optional)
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
          <div className="px-5 py-3.5 border-b border-[var(--sv-border-subtle)] flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-[var(--sv-gold)]">
              Saved YouTube Bhajans &amp; Playlists
            </span>
            <span className="text-xs font-mono text-[var(--sv-text-subtle)] tabular-nums">
              {savedItems.length} saved
            </span>
          </div>

          {savedItems.length === 0 ? (
            <div className="p-6 text-center text-sm text-[var(--sv-text-muted)]">
              Search above and tap any video, playlist, or channel to start playing.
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
                          <span>{item.kind === 'playlist' ? 'Complete Playlist' : 'Video'}</span>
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
