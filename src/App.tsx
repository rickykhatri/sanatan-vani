import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Disc3,
  HardDrive,
  ListMusic,
  Loader2,
  Moon,
  Pause,
  Play,
  SkipForward,
  Sun,
  WifiOff,
  X,
  Youtube,
} from 'lucide-react';
import { AdsPanel } from './components/AdsPanel';
import { BoltiDevice } from './components/BoltiDevice';
import { LibraryPanel } from './components/LibraryPanel';
import { LyricsPanel } from './components/LyricsPanel';
import { AutoSyncStatus, OfflineVaultPanel } from './components/OfflineVaultPanel';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ThemeBar } from './components/ThemeBar';
import { YouTubePanel } from './components/YouTubePanel';
import {
  getGranthById,
  getKandaById,
  RAMAYAN_TRACKS,
} from './data/ramayanCatalog';
import { useOnlineStatus } from './hooks/usePWAInstall';
import { devotionalAudio } from './lib/ambientAudio';
import { RamayanAudioPlayer } from './lib/audioPlayer';
import {
  bhajanMusicEngine,
  pickRagaForTrack,
  PlaybackStyle,
} from './lib/bhajanMusicEngine';
import {
  clearAllOfflineAudio,
  deleteOfflineAudio,
  getOfflineAudioBlob,
  listOfflineTracks,
  makeCacheKey,
  saveAudioOffline,
} from './lib/offlineDb';
import {
  RESOLVED_THEME_COLORS,
  resolveThemeId,
  ThemeChoiceId,
} from './lib/themes';
import { SavedYouTubeItem } from './lib/youtube';
import { OfflineTrackMeta, RamayanTrack, ReciterVoiceId, RepeatMode } from './types';

type MobileTab = 'device' | 'lyrics' | 'index' | 'youtube' | 'offline';
type DesktopTab = 'lyrics' | 'index' | 'youtube' | 'offline';

const STORAGE_KEYS = {
  lastTrackId: 'bolti_ramayan_last_track',
  bookmarks: 'bolti_ramayan_bookmarks',
  voice: 'bolti_ramayan_voice',
  volume: 'bolti_ramayan_volume',
  speed: 'bolti_ramayan_speed',
  repeat: 'bolti_ramayan_repeat',
  playbackStyle: 'sanatan_vani_style',
  musicMix: 'sanatan_vani_music_mix',
  theme: 'sanatan_vani_theme',
  themeUserPicked: 'sanatan_vani_theme_v2_picked',
  youtubeLinks: 'sanatan_vani_youtube_links',
  autoSync: 'sanatan_vani_auto_sync',
};

const SLEEP_OPTIONS = [null, 15, 30, 60] as const;

export default function App() {
  const isOnline = useOnlineStatus();

  const [isPoweredOn, setIsPoweredOn] = useState(true);
  const [mobileTab, setMobileTab] = useState<MobileTab>('device');
  const [desktopTab, setDesktopTab] = useState<DesktopTab>('lyrics');
  const [showShortcuts, setShowShortcuts] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [youtubeItems, setYoutubeItems] = useState<SavedYouTubeItem[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.youtubeLinks);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed.filter(
            (item): item is SavedYouTubeItem =>
              Boolean(item) &&
              typeof item === 'object' &&
              typeof item.id === 'string' &&
              typeof item.title === 'string' &&
              (item.kind === 'video' || item.kind === 'playlist') &&
              typeof item.embedId === 'string' &&
              typeof item.sourceUrl === 'string'
          );
        }
      }
    } catch {
      // ignore
    }
    return [];
  });
  const [selectedYouTubeId, setSelectedYouTubeId] = useState<string | null>(null);
  const [youtubePlaying, setYoutubePlaying] = useState(false);
  const [bgAudioActive, setBgAudioActive] = useState(false);
  const [pauseYouTubeSignal, setPauseYouTubeSignal] = useState(0);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.youtubeLinks, JSON.stringify(youtubeItems));
    } catch {
      // ignore
    }
  }, [youtubeItems]);

  const [activeTrackId, setActiveTrackId] = useState<string>(() => {
    try {
      const savedRaw = localStorage.getItem(STORAGE_KEYS.lastTrackId);
      const saved = savedRaw === 'stuti-23' ? 'stuti-23-full' : savedRaw;
      if (saved && RAMAYAN_TRACKS.some((t) => t.id === saved)) return saved;
    } catch {
      // ignore storage errors
    }
    return RAMAYAN_TRACKS[0].id;
  });

  const [selectedVoice, setSelectedVoice] = useState<ReciterVoiceId>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.voice);
      if (saved === 'Charon' || saved === 'Fenrir' || saved === 'Kore') return saved;
    } catch {
      // ignore
    }
    return 'Charon';
  });

  const [volume, setVolume] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(STORAGE_KEYS.volume));
      if (Number.isFinite(saved) && saved >= 0 && saved <= 1) return saved;
    } catch {
      // ignore
    }
    return 0.85;
  });

  const [playbackRate, setPlaybackRate] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(STORAGE_KEYS.speed));
      if (saved === 0.75 || saved === 1 || saved === 1.25) return saved;
    } catch {
      // ignore
    }
    return 1;
  });

  const [repeatMode, setRepeatMode] = useState<RepeatMode>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.repeat);
      if (saved === 'off' || saved === 'one' || saved === 'all') return saved;
    } catch {
      // ignore
    }
    return 'all';
  });

  const [bookmarkedIds, setBookmarkedIds] = useState<Set<string>>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.bookmarks);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return new Set(parsed.map((id) => (id === 'stuti-23' ? 'stuti-23-full' : id)));
        }
      }
    } catch {
      // ignore
    }
    return new Set(['bal-03', 'sundar-15', 'stuti-23-full']);
  });

  const [tanpuraOn, setTanpuraOn] = useState(false);
  const [playbackStyle, setPlaybackStyle] = useState<PlaybackStyle>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.playbackStyle);
      if (saved === 'recite' || saved === 'song' || saved === 'melody') return saved;
    } catch {
      // ignore
    }
    return 'recite';
  });
  const [musicMix, setMusicMix] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(STORAGE_KEYS.musicMix));
      if (Number.isFinite(saved) && saved >= 0.08 && saved <= 0.75) return saved;
    } catch {
      // ignore
    }
    return 0.28;
  });
  const [themeChoice, setThemeChoice] = useState<ThemeChoiceId>(() => {
    try {
      const userPicked = localStorage.getItem(STORAGE_KEYS.themeUserPicked) === '1';
      if (userPicked) {
        const saved = localStorage.getItem(STORAGE_KEYS.theme);
        if (
          saved === 'auto' ||
          saved === 'mandir' ||
          saved === 'dawn' ||
          saved === 'kailash' ||
          saved === 'vrindavan'
        ) {
          return saved;
        }
      }
    } catch {
      // ignore
    }
    return 'dawn';
  });

  const handleSelectTheme = useCallback((choice: ThemeChoiceId) => {
    setThemeChoice(choice);
    try {
      localStorage.setItem(STORAGE_KEYS.themeUserPicked, '1');
      localStorage.setItem(STORAGE_KEYS.theme, choice);
    } catch {
      // ignore
    }
  }, []);
  const [sleepOptionIdx, setSleepOptionIdx] = useState(0);
  const [sleepEndTimestamp, setSleepEndTimestamp] = useState<number | null>(null);
  const [sleepMinutesLeft, setSleepMinutesLeft] = useState<number | null>(null);

  // Web Audio API player ref
  const playerRef = useRef<RamayanAudioPlayer | null>(null);
  const playRequestIdRef = useRef(0);
  const batchCancelRef = useRef(false);
  const melodyTimerRef = useRef<number | null>(null);
  const currentTimeRef = useRef(0);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoadingAudio, setIsLoadingAudio] = useState(false);
  const [audioSource, setAudioSource] = useState<'offline' | 'network' | 'speech' | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Offline IndexedDB vault state
  const [offlineMetaList, setOfflineMetaList] = useState<OfflineTrackMeta[]>([]);
  const [offlineReady, setOfflineReady] = useState(false);
  const [serverCheckDone, setServerCheckDone] = useState(false);
  const [serverCachedKeys, setServerCachedKeys] = useState<Set<string>>(new Set());
  const [serverCooldownSec, setServerCooldownSec] = useState<number>(0);
  const [downloadingTrackIds, setDownloadingTrackIds] = useState<Set<string>>(new Set());
  const [batchState, setBatchState] = useState<{
    active: boolean;
    label: string;
    completed: number;
    total: number;
    errors: number;
  } | null>(null);

  // Automatic startup sync state
  const [autoSyncEnabled, setAutoSyncEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.autoSync);
      if (saved === 'false') return false;
      if (saved === 'true') return true;
    } catch {
      // ignore
    }
    return true;
  });
  const [autoSyncPausedForSession, setAutoSyncPausedForSession] = useState(false);
  const [showSyncCompleteBanner, setShowSyncCompleteBanner] = useState(false);
  const [autoSyncStatus, setAutoSyncStatus] = useState<AutoSyncStatus>({
    active: false,
    completed: 0,
    total: RAMAYAN_TRACKS.length,
    skipped: 0,
    currentTrackCode: null,
    currentTrackTitle: null,
    phase: 'idle',
  });

  const autoSyncCancelRef = useRef(false);
  const autoSyncRunningRef = useRef(false);
  const offlineMetaListRef = useRef<OfflineTrackMeta[]>(offlineMetaList);
  const serverCachedKeysRef = useRef<Set<string>>(serverCachedKeys);
  const batchActiveRef = useRef(false);
  const activeTrackIdRef = useRef(activeTrackId);
  const selectedVoiceRef = useRef(selectedVoice);

  useEffect(() => {
    offlineMetaListRef.current = offlineMetaList;
  }, [offlineMetaList]);

  useEffect(() => {
    serverCachedKeysRef.current = serverCachedKeys;
  }, [serverCachedKeys]);

  useEffect(() => {
    batchActiveRef.current = Boolean(batchState?.active);
  }, [batchState]);

  useEffect(() => {
    activeTrackIdRef.current = activeTrackId;
  }, [activeTrackId]);

  useEffect(() => {
    selectedVoiceRef.current = selectedVoice;
  }, [selectedVoice]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.autoSync, String(autoSyncEnabled));
    } catch {
      // ignore
    }
  }, [autoSyncEnabled]);

  const activeIndex = useMemo(
    () => Math.max(0, RAMAYAN_TRACKS.findIndex((t) => t.id === activeTrackId)),
    [activeTrackId]
  );
  const activeTrack = RAMAYAN_TRACKS[activeIndex] ?? RAMAYAN_TRACKS[0];
  const prevTrack =
    RAMAYAN_TRACKS[(activeIndex - 1 + RAMAYAN_TRACKS.length) % RAMAYAN_TRACKS.length];
  const nextTrack = RAMAYAN_TRACKS[(activeIndex + 1) % RAMAYAN_TRACKS.length];
  const activeGranth = useMemo(
    () => getGranthById(getKandaById(activeTrack.kanda).granth),
    [activeTrack.kanda]
  );
  const resolvedTheme = useMemo(
    () => resolveThemeId(themeChoice, activeGranth.id),
    [themeChoice, activeGranth.id]
  );

  const offlineTrackIdsForVoice = useMemo(() => {
    const set = new Set<string>();
    offlineMetaList.forEach((m) => {
      if (m.voice === selectedVoice) set.add(m.trackId);
    });
    return set;
  }, [offlineMetaList, selectedVoice]);

  const serverCachedIdsForVoice = useMemo(() => {
    const set = new Set<string>();
    RAMAYAN_TRACKS.forEach((t) => {
      if (serverCachedKeys.has(makeCacheKey(t.id, selectedVoice))) set.add(t.id);
    });
    return set;
  }, [serverCachedKeys, selectedVoice]);

  const activeOfflineMeta = useMemo(
    () => offlineMetaList.find((m) => m.trackId === activeTrack.id && m.voice === selectedVoice),
    [offlineMetaList, activeTrack.id, selectedVoice]
  );

  // Load offline catalog metadata on mount
  const refreshOfflineMeta = useCallback(async () => {
    try {
      const list = await listOfflineTracks();
      offlineMetaListRef.current = list;
      setOfflineMetaList(list);
    } finally {
      setOfflineReady(true);
    }
  }, []);

  const refreshServerCacheStatus = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.onLine) {
      setServerCheckDone(true);
      return;
    }
    try {
      const items = RAMAYAN_TRACKS.flatMap((track) =>
        (['Charon', 'Fenrir', 'Kore'] as ReciterVoiceId[]).map((voice) => ({
          trackId: track.id,
          voice,
          text: track.ttsText,
        }))
      );
      const res = await fetch('/api/tts/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        cachedKeys?: string[];
        rateLimited?: boolean;
        retryAfterSec?: number;
      };
      if (Array.isArray(data.cachedKeys)) {
        const nextSet = new Set(data.cachedKeys);
        serverCachedKeysRef.current = nextSet;
        setServerCachedKeys(nextSet);
      }
      setServerCooldownSec(data.rateLimited ? Number(data.retryAfterSec || 60) : 0);
    } catch {
      // Ignore offline / transient errors
    } finally {
      setServerCheckDone(true);
    }
  }, []);

  useEffect(() => {
    refreshOfflineMeta();
    refreshServerCacheStatus();
  }, [refreshOfflineMeta, refreshServerCacheStatus]);

  useEffect(() => {
    if (isOnline) {
      refreshServerCacheStatus();
    }
  }, [isOnline, refreshServerCacheStatus]);

  // Sequential background auto-sync: prefers server-cached Studio WAVs (zero quota),
  // fills remaining tracks with quota-free Hindi MP3s so all tracks play offline.
  const runAutoSync = useCallback(
    async (options?: { force?: boolean }) => {
      if (typeof navigator === 'undefined') return;
      if (!options?.force && !autoSyncEnabled) return;
      if (!navigator.onLine) {
        setAutoSyncStatus((prev) => ({ ...prev, active: false, phase: 'offline' }));
        return;
      }
      if (autoSyncRunningRef.current || batchActiveRef.current) return;

      const voice = selectedVoiceRef.current;
      const getSavedSet = () => {
        const set = new Set<string>();
        offlineMetaListRef.current.forEach((m) => {
          if (m.voice === voice) set.add(m.trackId);
        });
        return set;
      };

      const initialSaved = getSavedSet();
      const unsaved = RAMAYAN_TRACKS.filter((t) => !initialSaved.has(t.id));
      if (unsaved.length === 0) {
        setAutoSyncStatus({
          active: false,
          completed: RAMAYAN_TRACKS.length,
          total: RAMAYAN_TRACKS.length,
          skipped: 0,
          currentTrackCode: null,
          currentTrackTitle: null,
          phase: 'complete',
        });
        return;
      }

      // Prioritize active track first, then server-cached Studio WAVs, then catalog order
      const activeId = activeTrackIdRef.current;
      const queue = [...unsaved].sort((a, b) => {
        if (a.id === activeId) return -1;
        if (b.id === activeId) return 1;
        const aCached = serverCachedKeysRef.current.has(makeCacheKey(a.id, voice)) ? 0 : 1;
        const bCached = serverCachedKeysRef.current.has(makeCacheKey(b.id, voice)) ? 0 : 1;
        if (aCached !== bCached) return aCached - bCached;
        return a.number - b.number;
      });

      autoSyncRunningRef.current = true;
      autoSyncCancelRef.current = false;
      setShowSyncCompleteBanner(false);

      let skipped = 0;
      let downloadedThisRun = 0;

      setAutoSyncStatus({
        active: true,
        completed: initialSaved.size,
        total: RAMAYAN_TRACKS.length,
        skipped: 0,
        currentTrackCode: queue[0].code,
        currentTrackTitle: queue[0].titleEnglish,
        phase: 'syncing',
      });

      for (const track of queue) {
        if (
          autoSyncCancelRef.current ||
          batchActiveRef.current ||
          selectedVoiceRef.current !== voice
        ) {
          break;
        }
        if (!navigator.onLine) {
          break;
        }
        if (getSavedSet().has(track.id)) {
          continue;
        }

        setAutoSyncStatus({
          active: true,
          completed: getSavedSet().size,
          total: RAMAYAN_TRACKS.length,
          skipped,
          currentTrackCode: track.code,
          currentTrackTitle: track.titleEnglish,
          phase: 'syncing',
        });

        setDownloadingTrackIds((prev) => new Set(prev).add(track.id));
        let failed = false;
        try {
          const isCachedOnServer = serverCachedKeysRef.current.has(
            makeCacheKey(track.id, voice)
          );
          const blob = isCachedOnServer
            ? await fetchTrackWav(track, voice)
            : await fetchFreeHindiMp3(track);
          if (selectedVoiceRef.current !== voice) break;
          await saveAudioOffline(track.id, voice, blob);
          downloadedThisRun += 1;
          await refreshOfflineMeta();
        } catch {
          skipped += 1;
          failed = true;
        } finally {
          setDownloadingTrackIds((prev) => {
            const next = new Set(prev);
            next.delete(track.id);
            return next;
          });
        }

        // Small yield between tracks so playback and UI scrolling stay responsive
        await new Promise((resolve) => window.setTimeout(resolve, failed ? 350 : 120));
      }

      autoSyncRunningRef.current = false;

      if (selectedVoiceRef.current !== voice) return;

      const finalSavedCount = getSavedSet().size;
      if (finalSavedCount >= RAMAYAN_TRACKS.length) {
        setAutoSyncStatus({
          active: false,
          completed: RAMAYAN_TRACKS.length,
          total: RAMAYAN_TRACKS.length,
          skipped,
          currentTrackCode: null,
          currentTrackTitle: null,
          phase: 'complete',
        });
        if (downloadedThisRun > 0) {
          setShowSyncCompleteBanner(true);
        }
      } else if (!navigator.onLine) {
        setAutoSyncStatus({
          active: false,
          completed: finalSavedCount,
          total: RAMAYAN_TRACKS.length,
          skipped,
          currentTrackCode: null,
          currentTrackTitle: null,
          phase: 'offline',
        });
      } else {
        setAutoSyncStatus({
          active: false,
          completed: finalSavedCount,
          total: RAMAYAN_TRACKS.length,
          skipped,
          currentTrackCode: null,
          currentTrackTitle: null,
          phase: 'paused',
        });
      }
    },
    [autoSyncEnabled, refreshOfflineMeta]
  );

  // Trigger startup sync shortly after initial vault & server cache check settle
  useEffect(() => {
    if (
      !offlineReady ||
      !serverCheckDone ||
      !autoSyncEnabled ||
      autoSyncPausedForSession ||
      Boolean(batchState?.active)
    ) {
      return undefined;
    }
    if (!isOnline) {
      if (offlineTrackIdsForVoice.size < RAMAYAN_TRACKS.length) {
        setAutoSyncStatus((prev) =>
          prev.phase === 'offline'
            ? prev
            : {
                active: false,
                completed: offlineTrackIdsForVoice.size,
                total: RAMAYAN_TRACKS.length,
                skipped: prev.skipped,
                currentTrackCode: null,
                currentTrackTitle: null,
                phase: 'offline',
              }
        );
      }
      return undefined;
    }
    if (offlineTrackIdsForVoice.size >= RAMAYAN_TRACKS.length) {
      return undefined;
    }
    if (autoSyncRunningRef.current) return undefined;

    const timer = window.setTimeout(() => {
      void runAutoSync();
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [
    offlineReady,
    serverCheckDone,
    isOnline,
    autoSyncEnabled,
    autoSyncPausedForSession,
    batchState?.active,
    selectedVoice,
    offlineTrackIdsForVoice.size,
    runAutoSync,
  ]);

  // Auto-dismiss completion confirmation banner after 6 seconds
  useEffect(() => {
    if (!showSyncCompleteBanner) return undefined;
    const timer = window.setTimeout(() => setShowSyncCompleteBanner(false), 6000);
    return () => window.clearTimeout(timer);
  }, [showSyncCompleteBanner]);

  // Tick down the server rate-limit cooldown live and auto-recheck when it resets
  useEffect(() => {
    if (serverCooldownSec <= 0) return undefined;
    const timer = setInterval(() => {
      setServerCooldownSec((prev) => {
        if (prev <= 1) {
          refreshServerCacheStatus();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [serverCooldownSec > 0, refreshServerCacheStatus]);

  // Persist user preferences
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.lastTrackId, activeTrackId);
    } catch {
      // ignore
    }
  }, [activeTrackId]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.voice, selectedVoice);
    } catch {
      // ignore
    }
  }, [selectedVoice]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.volume, String(volume));
    } catch {
      // ignore
    }
    playerRef.current?.setVolume(volume);
    if (tanpuraOn && isPoweredOn) {
      devotionalAudio.setTanpuraDrone(true, Math.max(0.015, volume * 0.08));
    }
  }, [volume, tanpuraOn, isPoweredOn]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.speed, String(playbackRate));
    } catch {
      // ignore
    }
    playerRef.current?.setPlaybackRate(playbackRate);
  }, [playbackRate]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.repeat, repeatMode);
    } catch {
      // ignore
    }
  }, [repeatMode]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.bookmarks, JSON.stringify(Array.from(bookmarkedIds)));
    } catch {
      // ignore
    }
  }, [bookmarkedIds]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.playbackStyle, playbackStyle);
    } catch {
      // ignore
    }
  }, [playbackStyle]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.musicMix, String(musicMix));
    } catch {
      // ignore
    }
  }, [musicMix]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.theme, themeChoice);
    } catch {
      // ignore
    }
  }, [themeChoice]);

  useEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme;
    const meta = RESOLVED_THEME_COLORS[resolvedTheme];
    document.documentElement.classList.toggle('dark', !meta.isLight);
    const themeMetaEl = document.querySelector('meta[name="theme-color"]');
    if (themeMetaEl) {
      themeMetaEl.setAttribute('content', meta.metaColor);
    }
  }, [resolvedTheme]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const canonicalUrl = `${window.location.origin}${window.location.pathname}`;

    let canonicalLink = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!canonicalLink) {
      canonicalLink = document.createElement('link');
      canonicalLink.rel = 'canonical';
      document.head.appendChild(canonicalLink);
    }
    canonicalLink.href = canonicalUrl;

    let ogUrlMeta = document.querySelector('meta[property="og:url"]') as HTMLMetaElement | null;
    if (!ogUrlMeta) {
      ogUrlMeta = document.createElement('meta');
      ogUrlMeta.setAttribute('property', 'og:url');
      document.head.appendChild(ogUrlMeta);
    }
    ogUrlMeta.content = canonicalUrl;

    const absImage = `${window.location.origin}/pwa-512x512.png`;
    const ogImg = document.querySelector('meta[property="og:image"]') as HTMLMetaElement | null;
    if (ogImg) ogImg.content = absImage;
    const twImg = document.querySelector('meta[name="twitter:image"]') as HTMLMetaElement | null;
    if (twImg) twImg.content = absImage;
  }, []);

  const stopSpeech = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  const clearMelodyTimer = useCallback(() => {
    if (melodyTimerRef.current !== null) {
      clearInterval(melodyTimerRef.current);
      melodyTimerRef.current = null;
    }
  }, []);

  const getMusicVolume = useCallback(
    (style: PlaybackStyle, masterVol: number, mix: number) => {
      if (style === 'melody') {
        return Math.max(0.08, masterVol * Math.min(0.85, mix + 0.25));
      }
      return Math.max(0.04, masterVol * mix);
    },
    []
  );

  const stopAllPlayback = useCallback(() => {
    playRequestIdRef.current += 1;
    clearMelodyTimer();
    stopSpeech();
    bhajanMusicEngine.stop();
    playerRef.current?.stop();
    setIsPlaying(false);
    setIsLoadingAudio(false);
  }, [clearMelodyTimer, stopSpeech]);

  // Tanpura ambient drone synchronization
  useEffect(() => {
    devotionalAudio.setTanpuraDrone(isPoweredOn && tanpuraOn, Math.max(0.015, volume * 0.08));
    return () => {
      devotionalAudio.setTanpuraDrone(false);
    };
  }, [isPoweredOn, tanpuraOn, volume]);

  // Bhajan song accompaniment synchronization (Harmonium + Tanpura + Tabla + Manjira)
  useEffect(() => {
    if (isPoweredOn && isPlaying && playbackStyle !== 'recite' && volume > 0.005) {
      const raga = pickRagaForTrack(activeTrack.id, activeTrack.verseType);
      bhajanMusicEngine.start(raga, getMusicVolume(playbackStyle, volume, musicMix));
    } else {
      bhajanMusicEngine.stop();
    }
  }, [
    isPoweredOn,
    isPlaying,
    playbackStyle,
    volume,
    musicMix,
    activeTrack.id,
    activeTrack.verseType,
    getMusicVolume,
  ]);

  // Sleep timer countdown
  useEffect(() => {
    if (!sleepEndTimestamp || !isPoweredOn) {
      setSleepMinutesLeft(null);
      return undefined;
    }
    const update = () => {
      const msLeft = sleepEndTimestamp - Date.now();
      if (msLeft <= 0) {
        stopAllPlayback();
        setTanpuraOn(false);
        setSleepEndTimestamp(null);
        setSleepOptionIdx(0);
        setSleepMinutesLeft(null);
      } else {
        setSleepMinutesLeft(Math.ceil(msLeft / 60000));
      }
    };
    update();
    const timer = setInterval(update, 15000);
    return () => clearInterval(timer);
  }, [sleepEndTimestamp, isPoweredOn, stopAllPlayback]);

  // Fetch recitation WAV from backend API
  const fetchTrackWav = useCallback(
    async (track: RamayanTrack, voice: ReciterVoiceId): Promise<Blob> => {
      const response = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trackId: track.id,
          text: track.ttsText,
          voice,
          style: track.reciterStyle,
        }),
      });
      if (!response.ok) {
        let message = 'Unable to load recitation audio right now.';
        let code = '';
        let retryAfterSec = 0;
        try {
          const data = await response.json();
          if (typeof data?.error === 'string') message = data.error;
          if (typeof data?.code === 'string') code = data.code;
          if (typeof data?.retryAfterSec === 'number') retryAfterSec = data.retryAfterSec;
        } catch {
          // keep default message
        }
        if (response.status === 429 || code === 'RATE_LIMIT') {
          setServerCooldownSec(retryAfterSec > 0 ? retryAfterSec : 3600);
        }
        const err = new Error(message) as Error & { status?: number; code?: string };
        err.status = response.status;
        err.code = code || (response.status === 429 ? 'RATE_LIMIT' : '');
        throw err;
      }
      const blob = await response.blob();
      if (blob.size < 100) {
        throw new Error('Received empty audio response from server.');
      }
      setServerCachedKeys((prev) => new Set(prev).add(makeCacheKey(track.id, voice)));
      return blob;
    },
    []
  );

  // Fetch free Hindi MP3 recitation (no API key or daily quota limit)
  const fetchFreeHindiMp3 = useCallback(async (track: RamayanTrack): Promise<Blob> => {
    const response = await fetch('/api/tts/free', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: track.ttsText }),
    });
    if (!response.ok) {
      let message = 'Unable to load free Hindi audio right now.';
      try {
        const data = await response.json();
        if (typeof data?.error === 'string') message = data.error;
      } catch {
        // keep default
      }
      throw new Error(message);
    }
    const blob = await response.blob();
    if (blob.size < 200) {
      throw new Error('Received empty audio response.');
    }
    return blob;
  }, []);

  // Browser speech synthesis fallback when offline or studio quota cooling down
  const playWithBrowserSpeech = useCallback(
    (track: RamayanTrack, preserveNotice = false) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        setErrorMessage('Device speech synthesis is not supported here. Connect once to download WAV audio.');
        return;
      }
      stopAllPlayback();
      if (!preserveNotice) {
        setErrorMessage(null);
      }
      setAudioSource('speech');
      setCurrentTime(0);
      setDuration(track.durationSec);

      const utter = new SpeechSynthesisUtterance(track.ttsText);
      utter.lang = 'hi-IN';
      utter.rate = Math.max(0.65, Math.min(1.25, playbackRate * 0.88));
      utter.volume = volume;
      const voices = window.speechSynthesis.getVoices();
      const hindiVoice = voices.find((v) => v.lang.toLowerCase().startsWith('hi'));
      if (hindiVoice) utter.voice = hindiVoice;

      utter.onstart = () => setIsPlaying(true);
      utter.onend = () => {
        setIsPlaying(false);
        setAudioSource(null);
      };
      utter.onerror = () => {
        setIsPlaying(false);
        setAudioSource(null);
        setErrorMessage('Device voice unavailable. Please try studio audio again.');
      };
      window.speechSynthesis.speak(utter);
    },
    [playbackRate, volume, stopAllPlayback]
  );

  // Play track (unlocks Web Audio synchronously -> IndexedDB offline WAV/MP3 -> free Hindi MP3 for Bhajans -> network WAV + auto-cache)
  const loadAndPlayTrack = useCallback(
    async (
      track: RamayanTrack,
      voice: ReciterVoiceId = selectedVoice,
      styleOverride?: PlaybackStyle
    ) => {
      if (!isPoweredOn) return;
      const effectiveStyle = styleOverride ?? playbackStyle;

      setPauseYouTubeSignal((n) => n + 1);
      setYoutubePlaying(false);

      // Unlock AudioContexts synchronously while still inside user gesture call stack
      playerRef.current?.unlock();
      if (effectiveStyle !== 'recite') {
        bhajanMusicEngine.unlock();
      }

      const reqId = ++playRequestIdRef.current;
      clearMelodyTimer();
      stopSpeech();
      playerRef.current?.pause();
      setErrorMessage(null);

      // Pure instrumental sing-along mode: zero vocal download or quota needed
      if (effectiveStyle === 'melody') {
        playerRef.current?.stop();
        setIsLoadingAudio(false);
        setAudioSource(null);
        setCurrentTime(0);
        setDuration(track.durationSec);
        if (volume > 0.005) {
          bhajanMusicEngine.start(
            pickRagaForTrack(track.id, track.verseType),
            getMusicVolume('melody', volume, musicMix)
          );
        }
        setIsPlaying(true);
        return;
      }

      if (effectiveStyle === 'song' && volume > 0.005) {
        bhajanMusicEngine.start(
          pickRagaForTrack(track.id, track.verseType),
          getMusicVolume('song', volume, musicMix)
        );
      }

      setIsLoadingAudio(true);

      const cacheKey = makeCacheKey(track.id, voice);
      const isBhajanTrack = track.kanda === 'bhajan' || track.verseType === 'Bhajan';

      try {
        let blob = await getOfflineAudioBlob(track.id, voice);
        let source: 'offline' | 'network' = 'offline';

        if (!blob) {
          const isCachedOnServer = serverCachedKeys.has(cacheKey);
          if (!navigator.onLine) {
            throw new Error(
              `Track ${track.code} is not saved offline yet. Connect once to download audio, or switch to Melody mode / Device Voice.`
            );
          }

          if (isBhajanTrack && !isCachedOnServer) {
            // Bhajans use the fast, quota-free Hindi MP3 engine by default when not saved offline
            blob = await fetchFreeHindiMp3(track);
            source = 'network';
          } else if (!isCachedOnServer && serverCooldownSec > 0) {
            // Avoid firing doomed API calls while studio quota is cooling down
            setIsLoadingAudio(false);
            setErrorMessage(
              `Studio audio daily quota reached — playing Track ${track.code} with Hindi Device Voice.`
            );
            playWithBrowserSpeech(track, true);
            return;
          } else {
            blob = await fetchTrackWav(track, voice);
            source = 'network';
          }

          // Auto-cache played audio into IndexedDB for instant future offline playback
          try {
            await saveAudioOffline(track.id, voice, blob);
            await refreshOfflineMeta();
          } catch {
            // Non-fatal if storage quota exceeded
          }
        }

        if (reqId !== playRequestIdRef.current) return;

        const player = playerRef.current;
        if (!player) {
          throw new Error('Audio engine failed to initialize.');
        }

        player.setVolume(volume);
        player.setPlaybackRate(playbackRate);
        setAudioSource(source);
        await player.loadAndPlayBlob(blob, cacheKey);
      } catch (err: unknown) {
        if (reqId !== playRequestIdRef.current) return;
        const typedErr = err as Error & { status?: number; code?: string };
        if (typedErr?.status === 429 || typedErr?.code === 'RATE_LIMIT') {
          setIsLoadingAudio(false);
          setErrorMessage(
            typedErr.message ||
              'Studio audio daily quota reached — switched to Hindi Device Voice.'
          );
          playWithBrowserSpeech(track, true);
          return;
        }
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to play this track. Connect to internet or use device voice.';
        setErrorMessage(msg);
        setIsPlaying(false);
        setAudioSource(null);
      } finally {
        if (reqId === playRequestIdRef.current) {
          setIsLoadingAudio(false);
        }
      }
    },
    [
      isPoweredOn,
      selectedVoice,
      playbackStyle,
      clearMelodyTimer,
      stopSpeech,
      volume,
      musicMix,
      getMusicVolume,
      serverCachedKeys,
      serverCooldownSec,
      playWithBrowserSpeech,
      fetchFreeHindiMp3,
      fetchTrackWav,
      refreshOfflineMeta,
      playbackRate,
    ]
  );

  // Advance helpers
  const goToIndex = useCallback(
    (index: number, autoPlay = true, styleOverride?: PlaybackStyle) => {
      const normalized = (index + RAMAYAN_TRACKS.length) % RAMAYAN_TRACKS.length;
      const nextTrack = RAMAYAN_TRACKS[normalized];
      setActiveTrackId(nextTrack.id);
      setCurrentTime(0);
      setDuration(nextTrack.durationSec);
      setErrorMessage(null);
      if (autoPlay && isPoweredOn) {
        playerRef.current?.unlock();
        if ((styleOverride ?? playbackStyle) !== 'recite') {
          bhajanMusicEngine.unlock();
        }
        devotionalAudio.playTempleBell(0.08 * Math.max(0.2, volume));
        loadAndPlayTrack(nextTrack, selectedVoice, styleOverride);
      } else {
        stopAllPlayback();
      }
    },
    [isPoweredOn, playbackStyle, selectedVoice, volume, loadAndPlayTrack, stopAllPlayback]
  );

  const handleTrackEndRef = useRef<() => void>(() => {});
  handleTrackEndRef.current = () => {
    if (repeatMode === 'one') {
      if (playbackStyle === 'melody') {
        setCurrentTime(0);
        setIsPlaying(true);
      } else {
        playerRef.current?.seek(0);
        playerRef.current?.resume();
      }
      return;
    }
    if (repeatMode === 'all') {
      goToIndex(activeIndex + 1, true);
      return;
    }
    setIsPlaying(false);
    bhajanMusicEngine.stop();
  };

  useEffect(() => {
    currentTimeRef.current = currentTime;
  }, [currentTime]);

  // Advance progress bar smoothly when playing in pure Melody (instrumental) mode
  useEffect(() => {
    clearMelodyTimer();
    if (!isPoweredOn || !isPlaying || playbackStyle !== 'melody') {
      return undefined;
    }
    const maxD = duration > 0 ? duration : activeTrack.durationSec;
    melodyTimerRef.current = window.setInterval(() => {
      const next = currentTimeRef.current + 0.25 * playbackRate;
      if (next >= maxD) {
        currentTimeRef.current = 0;
        setCurrentTime(0);
        handleTrackEndRef.current();
      } else {
        currentTimeRef.current = next;
        setCurrentTime(next);
      }
    }, 250);
    return () => {
      clearMelodyTimer();
    };
  }, [isPoweredOn, isPlaying, playbackStyle, duration, activeTrack.durationSec, playbackRate, clearMelodyTimer]);

  // Initialize RamayanAudioPlayer once
  useEffect(() => {
    const player = new RamayanAudioPlayer({
      onTimeUpdate: (t) => setCurrentTime(t),
      onDurationChange: (d) => {
        if (Number.isFinite(d) && d > 0) setDuration(d);
      },
      onPlayingChange: (playing) => setIsPlaying(playing),
      onEnded: () => handleTrackEndRef.current(),
    });
    player.setVolume(volume);
    player.setPlaybackRate(playbackRate);
    playerRef.current = player;

    const unlockOnGesture = () => {
      player.unlock();
    };
    document.addEventListener('pointerdown', unlockOnGesture, { once: true, capture: true, passive: true });

    return () => {
      document.removeEventListener('pointerdown', unlockOnGesture, { capture: true });
      clearMelodyTimer();
      bhajanMusicEngine.stop();
      player.destroy();
      playerRef.current = null;
      stopSpeech();
    };
    // Intentionally initialize player once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Android lock screen & notification media controls (Media Session API)
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    if (youtubePlaying || bgAudioActive || (Boolean(selectedYouTubeId) && !isPlaying)) return;
    const kanda = getKandaById(activeTrack.kanda);
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: `${activeTrack.code} · ${activeTrack.titleHindi}`,
        artist: `${activeTrack.titleEnglish} — Sanatan Katha by RK`,
        album: `${kanda.nameEnglish} (${kanda.nameHindi})`,
        artwork: [
          { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
        ],
      });
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
      navigator.mediaSession.setActionHandler('play', () => {
        if (playbackStyle === 'melody') {
          bhajanMusicEngine.unlock();
          setIsPlaying(true);
          return;
        }
        const key = makeCacheKey(activeTrack.id, selectedVoice);
        if (playerRef.current?.getLoadedKey() === key && playerRef.current.hasLoadedAudio()) {
          playerRef.current.resume();
        } else {
          loadAndPlayTrack(activeTrack);
        }
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        if (playbackStyle === 'melody') {
          setIsPlaying(false);
          bhajanMusicEngine.stop();
          return;
        }
        playerRef.current?.pause();
        bhajanMusicEngine.stop();
        stopSpeech();
      });
      navigator.mediaSession.setActionHandler('previoustrack', () => goToIndex(activeIndex - 1, true));
      navigator.mediaSession.setActionHandler('nexttrack', () => goToIndex(activeIndex + 1, true));
    } catch {
      // MediaSession partially unsupported
    }
  }, [
    activeTrack,
    activeIndex,
    selectedVoice,
    playbackStyle,
    youtubePlaying,
    bgAudioActive,
    selectedYouTubeId,
    isPlaying,
    goToIndex,
    loadAndPlayTrack,
    stopSpeech,
  ]);

  const handleTogglePower = () => {
    if (isPoweredOn) {
      stopAllPlayback();
      setIsPoweredOn(false);
    } else {
      setIsPoweredOn(true);
      playerRef.current?.unlock();
      devotionalAudio.playTempleBell(0.11 * Math.max(0.25, volume));
    }
  };

  const handleTogglePlay = () => {
    if (!isPoweredOn) return;
    playerRef.current?.unlock();
    if (playbackStyle !== 'recite') {
      bhajanMusicEngine.unlock();
    }

    if (isPlaying) {
      if (playbackStyle === 'melody') {
        clearMelodyTimer();
        bhajanMusicEngine.stop();
        setIsPlaying(false);
      } else if (audioSource === 'speech') {
        stopSpeech();
        bhajanMusicEngine.stop();
        setIsPlaying(false);
      } else {
        bhajanMusicEngine.stop();
        playerRef.current?.pause();
      }
      return;
    }

    setPauseYouTubeSignal((n) => n + 1);
    setYoutubePlaying(false);

    if (playbackStyle === 'melody') {
      const maxD = duration > 0 ? duration : activeTrack.durationSec;
      setDuration(maxD);
      if (currentTime >= maxD) setCurrentTime(0);
      if (volume > 0.005) {
        bhajanMusicEngine.start(
          pickRagaForTrack(activeTrack.id, activeTrack.verseType),
          getMusicVolume('melody', volume, musicMix)
        );
      }
      setIsPlaying(true);
      return;
    }

    const expectedKey = makeCacheKey(activeTrack.id, selectedVoice);
    if (
      audioSource !== 'speech' &&
      playerRef.current?.getLoadedKey() === expectedKey &&
      playerRef.current.hasLoadedAudio()
    ) {
      if (playbackStyle === 'song' && volume > 0.005) {
        bhajanMusicEngine.start(
          pickRagaForTrack(activeTrack.id, activeTrack.verseType),
          getMusicVolume('song', volume, musicMix)
        );
      }
      playerRef.current.resume();
      return;
    }

    loadAndPlayTrack(activeTrack);
  };

  const handlePlaybackStyleChange = (nextStyle: PlaybackStyle) => {
    playerRef.current?.unlock();
    bhajanMusicEngine.unlock();
    if (nextStyle === playbackStyle) return;

    const prevStyle = playbackStyle;
    setPlaybackStyle(nextStyle);

    if (nextStyle === 'melody') {
      playRequestIdRef.current += 1;
      stopSpeech();
      playerRef.current?.stop();
      setIsLoadingAudio(false);
      setAudioSource(null);
      if (duration <= 0) setDuration(activeTrack.durationSec);
      if (isPoweredOn && isPlaying && volume > 0.005) {
        bhajanMusicEngine.start(
          pickRagaForTrack(activeTrack.id, activeTrack.verseType),
          getMusicVolume('melody', volume, musicMix)
        );
      }
      return;
    }

    if (nextStyle === 'recite') {
      clearMelodyTimer();
      bhajanMusicEngine.stop();
      if (prevStyle === 'melody' && isPlaying && isPoweredOn) {
        loadAndPlayTrack(activeTrack, selectedVoice, 'recite');
      }
      return;
    }

    // Switching to 'song'
    if (isPoweredOn && isPlaying) {
      clearMelodyTimer();
      if (volume > 0.005) {
        bhajanMusicEngine.start(
          pickRagaForTrack(activeTrack.id, activeTrack.verseType),
          getMusicVolume('song', volume, musicMix)
        );
      }
      if (prevStyle === 'melody') {
        loadAndPlayTrack(activeTrack, selectedVoice, 'song');
      }
    }
  };

  const handlePlayAsSong = (track: RamayanTrack = activeTrack) => {
    playerRef.current?.unlock();
    bhajanMusicEngine.unlock();
    setIsPoweredOn(true);
    setPlaybackStyle('song');

    if (volume > 0.005) {
      bhajanMusicEngine.start(
        pickRagaForTrack(track.id, track.verseType),
        getMusicVolume('song', volume, musicMix)
      );
    }

    if (track.id !== activeTrack.id) {
      const idx = RAMAYAN_TRACKS.findIndex((t) => t.id === track.id);
      if (idx !== -1) {
        goToIndex(idx, true, 'song');
      }
    } else if (!isPlaying || playbackStyle === 'melody') {
      loadAndPlayTrack(track, selectedVoice, 'song');
    }

    setDesktopTab('lyrics');
    setMobileTab('lyrics');
  };

  const handleSeek = (time: number) => {
    if (playbackStyle === 'melody') {
      const maxD = duration > 0 ? duration : activeTrack.durationSec;
      setCurrentTime(Math.max(0, Math.min(maxD, time)));
      return;
    }
    if (audioSource === 'speech') return;
    playerRef.current?.seek(time);
  };

  const handleJumpSeconds = (delta: number) => {
    const maxD = duration > 0 ? duration : activeTrack.durationSec;
    if (playbackStyle === 'melody') {
      setCurrentTime((prev) => Math.max(0, Math.min(maxD, prev + delta)));
      return;
    }
    if (audioSource === 'speech' || !playerRef.current) return;
    const next = Math.max(0, Math.min(maxD, playerRef.current.getCurrentTime() + delta));
    playerRef.current.seek(next);
  };

  const handleCycleRepeat = () => {
    setRepeatMode((prev) => (prev === 'off' ? 'all' : prev === 'all' ? 'one' : 'off'));
  };

  const handleCycleSleep = () => {
    const nextIdx = (sleepOptionIdx + 1) % SLEEP_OPTIONS.length;
    setSleepOptionIdx(nextIdx);
    const mins = SLEEP_OPTIONS[nextIdx];
    setSleepEndTimestamp(mins ? Date.now() + mins * 60000 : null);
    setSleepMinutesLeft(mins);
  };

  const handleToggleBookmark = (trackId: string = activeTrack.id) => {
    setBookmarkedIds((prev) => {
      const next = new Set(prev);
      if (next.has(trackId)) next.delete(trackId);
      else next.add(trackId);
      return next;
    });
  };

  const handleDownloadSingle = async (track: RamayanTrack) => {
    if (downloadingTrackIds.has(track.id)) return;
    if (!navigator.onLine) {
      setErrorMessage('You are offline. Reconnect briefly to download new tracks for offline listening.');
      return;
    }
    setDownloadingTrackIds((prev) => new Set(prev).add(track.id));
    setErrorMessage(null);
    try {
      const blob = await fetchTrackWav(track, selectedVoice);
      await saveAudioOffline(track.id, selectedVoice, blob);
      await refreshOfflineMeta();
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : `Could not save track ${track.code} offline.`
      );
    } finally {
      setDownloadingTrackIds((prev) => {
        const next = new Set(prev);
        next.delete(track.id);
        return next;
      });
    }
  };

  const handleRemoveOffline = async (trackId: string) => {
    await deleteOfflineAudio(makeCacheKey(trackId, selectedVoice));
    await refreshOfflineMeta();
  };

  const handleExportWav = async (track: RamayanTrack) => {
    const blob = await getOfflineAudioBlob(track.id, selectedVoice);
    if (!blob) return;
    const ext = blob.type.includes('mpeg') || blob.type.includes('mp3') ? 'mp3' : 'wav';
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Sanatan-Katha-by-RK-${track.code}-${track.titleEnglish.replace(/\s+/g, '-')}.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleDownloadFreeTracks = async (subset: RamayanTrack[], label: string) => {
    const unsaved = subset.filter((t) => !offlineTrackIdsForVoice.has(t.id));
    if (unsaved.length === 0) return;

    autoSyncCancelRef.current = true;
    batchCancelRef.current = false;
    setBatchState({
      active: true,
      label,
      completed: 0,
      total: unsaved.length,
      errors: 0,
    });
    setErrorMessage(null);

    let completed = 0;
    let errors = 0;
    for (const track of unsaved) {
      if (batchCancelRef.current) break;
      setDownloadingTrackIds((prev) => new Set(prev).add(track.id));
      try {
        // Use server-cached Studio WAV when available (zero quota cost!), else Free Hindi MP3
        const isCachedOnServer = serverCachedKeys.has(makeCacheKey(track.id, selectedVoice));
        const blob = isCachedOnServer
          ? await fetchTrackWav(track, selectedVoice)
          : await fetchFreeHindiMp3(track);
        await saveAudioOffline(track.id, selectedVoice, blob);
        completed += 1;
        await refreshOfflineMeta();
      } catch {
        errors += 1;
      } finally {
        setDownloadingTrackIds((prev) => {
          const next = new Set(prev);
          next.delete(track.id);
          return next;
        });
      }
      setBatchState({
        active: true,
        label,
        completed,
        total: unsaved.length,
        errors,
      });
    }
    setBatchState(null);
    if (completed > 0) {
      setErrorMessage(
        `Saved ${completed} track${completed === 1 ? '' : 's'} offline using cached studio recordings and free Hindi audio${errors > 0 ? ` (${errors} failed)` : ''}.`
      );
    }
  };

  const handleBatchDownload = async (subset: RamayanTrack[], label: string) => {
    const unsaved = subset.filter((t) => !offlineTrackIdsForVoice.has(t.id));
    if (unsaved.length === 0) return;

    // Sort server-cached tracks first so they save cleanly with zero quota cost
    const pending = [...unsaved].sort((a, b) => {
      const aCached = serverCachedKeys.has(makeCacheKey(a.id, selectedVoice)) ? 0 : 1;
      const bCached = serverCachedKeys.has(makeCacheKey(b.id, selectedVoice)) ? 0 : 1;
      return aCached - bCached;
    });

    autoSyncCancelRef.current = true;
    batchCancelRef.current = false;
    setBatchState({
      active: true,
      label,
      completed: 0,
      total: pending.length,
      errors: 0,
    });

    let completed = 0;
    let errors = 0;
    let stoppedByRateLimit = false;
    for (const track of pending) {
      if (batchCancelRef.current) break;
      const isCachedOnServer = serverCachedKeys.has(makeCacheKey(track.id, selectedVoice));
      if (!isCachedOnServer && serverCooldownSec > 0) {
        setErrorMessage(
          `Saved ${completed} cached studio track${completed === 1 ? '' : 's'} offline. Remaining tracks are waiting for the studio daily quota reset (use Device Voice anytime).`
        );
        break;
      }

      setDownloadingTrackIds((prev) => new Set(prev).add(track.id));
      try {
        const blob = await fetchTrackWav(track, selectedVoice);
        await saveAudioOffline(track.id, selectedVoice, blob);
        completed += 1;
        await refreshOfflineMeta();
      } catch (err: unknown) {
        errors += 1;
        const typedErr = err as Error & { status?: number; code?: string };
        if (typedErr?.status === 429 || typedErr?.code === 'RATE_LIMIT') {
          setErrorMessage(
            typedErr.message ||
              'Studio audio daily quota reached. Saved tracks and Device Voice still work offline.'
          );
          stoppedByRateLimit = true;
        }
      } finally {
        setDownloadingTrackIds((prev) => {
          const next = new Set(prev);
          next.delete(track.id);
          return next;
        });
      }
      setBatchState({
        active: true,
        label,
        completed,
        total: pending.length,
        errors,
      });
      if (stoppedByRateLimit) break;
    }
    setBatchState(null);
  };

  const handleCancelBatch = () => {
    batchCancelRef.current = true;
  };

  const handleClearCache = async () => {
    autoSyncCancelRef.current = true;
    setAutoSyncPausedForSession(true);
    setShowSyncCompleteBanner(false);
    await clearAllOfflineAudio();
    await refreshOfflineMeta();
    setAutoSyncStatus({
      active: false,
      completed: 0,
      total: RAMAYAN_TRACKS.length,
      skipped: 0,
      currentTrackCode: null,
      currentTrackTitle: null,
      phase: 'paused',
    });
  };

  const handleToggleAutoSync = (enabled: boolean) => {
    setAutoSyncEnabled(enabled);
    if (enabled) {
      setAutoSyncPausedForSession(false);
    } else {
      autoSyncCancelRef.current = true;
      setAutoSyncStatus((prev) => ({
        ...prev,
        active: false,
        phase: prev.phase === 'syncing' ? 'paused' : prev.phase,
      }));
    }
  };

  const handlePauseAutoSync = () => {
    autoSyncCancelRef.current = true;
    setAutoSyncPausedForSession(true);
    setAutoSyncStatus((prev) => ({
      ...prev,
      active: false,
      phase: 'paused',
    }));
  };

  const handleTriggerSyncNow = () => {
    setAutoSyncPausedForSession(false);
    setShowSyncCompleteBanner(false);
    if (!autoSyncEnabled) {
      setAutoSyncEnabled(true);
    }
    void runAutoSync({ force: true });
  };

  const handleImportAudioFiles = async (files: FileList) => {
    let imported = 0;
    let skipped = 0;
    const fileArray = Array.from(files);

    for (const file of fileArray) {
      // Match leading track number (e.g., "01.mp3", "12-shabari.wav", "23 chalisa.m4a")
      const numMatch = file.name.match(/^(\d{1,2})\b/);
      let targetTrack: RamayanTrack | undefined;
      if (numMatch) {
        const num = parseInt(numMatch[1], 10);
        targetTrack = RAMAYAN_TRACKS.find((t) => t.number === num);
      } else if (fileArray.length === 1) {
        // Single file without a number maps directly to the currently selected track
        targetTrack = activeTrack;
      }

      if (!targetTrack) {
        skipped += 1;
        continue;
      }
      try {
        await saveAudioOffline(targetTrack.id, selectedVoice, file);
        imported += 1;
      } catch {
        skipped += 1;
      }
    }

    await refreshOfflineMeta();
    if (imported > 0) {
      setErrorMessage(
        `Imported ${imported} audio file${imported === 1 ? '' : 's'} into offline storage${skipped > 0 ? ` (${skipped} unmatched filename${skipped === 1 ? '' : 's'} skipped)` : ''}.`
      );
    } else {
      setErrorMessage(
        'Could not match filenames. Start each filename with the track number (e.g. 12.mp3 or 23-chalisa.wav), or select one file at a time.'
      );
    }
  };

  const handleVoiceChange = (nextVoice: ReciterVoiceId) => {
    autoSyncCancelRef.current = true;
    setAutoSyncPausedForSession(false);
    setShowSyncCompleteBanner(false);
    setSelectedVoice(nextVoice);
    stopAllPlayback();
    setAudioSource(null);
    setAutoSyncStatus((prev) => ({
      ...prev,
      active: false,
      phase: 'idle',
      skipped: 0,
      currentTrackCode: null,
      currentTrackTitle: null,
    }));
  };

  const handleSelectTrackFromList = (track: RamayanTrack) => {
    playerRef.current?.unlock();
    if (track.id === activeTrack.id && isPlaying) {
      handleTogglePlay();
      return;
    }
    const idx = RAMAYAN_TRACKS.findIndex((t) => t.id === track.id);
    if (idx !== -1) {
      setIsPoweredOn(true);
      goToIndex(idx, true);
      setDesktopTab('lyrics');
      if (window.innerWidth < 1024) {
        setMobileTab('device');
      } else {
        setMobileTab('lyrics');
      }
    }
  };

  const handleKeypadJump = (trackNumber: number) => {
    const idx = trackNumber - 1;
    if (idx >= 0 && idx < RAMAYAN_TRACKS.length) {
      goToIndex(idx, true);
    }
  };

  const deviceProps = {
    track: activeTrack,
    nextTrack,
    allTracks: RAMAYAN_TRACKS,
    isPoweredOn,
    isPlaying,
    isLoadingAudio,
    audioSource,
    errorMessage,
    currentTime,
    duration,
    volume,
    playbackRate,
    playbackStyle,
    repeatMode,
    sleepMinutesLeft,
    tanpuraOn,
    isSavedOffline: offlineTrackIdsForVoice.has(activeTrack.id),
    isDownloading: downloadingTrackIds.has(activeTrack.id),
    isBookmarked: bookmarkedIds.has(activeTrack.id),
    totalTracks: RAMAYAN_TRACKS.length,
    onTogglePower: handleTogglePower,
    onTogglePlay: handleTogglePlay,
    onPrev: () => goToIndex(activeIndex - 1, true),
    onNext: () => goToIndex(activeIndex + 1, true),
    onSeek: handleSeek,
    onJumpSeconds: handleJumpSeconds,
    onVolumeChange: setVolume,
    onSpeedChange: setPlaybackRate,
    onPlaybackStyleChange: handlePlaybackStyleChange,
    onCycleRepeat: handleCycleRepeat,
    onCycleSleep: handleCycleSleep,
    onToggleTanpura: () => {
      playerRef.current?.unlock();
      setTanpuraOn((v) => !v);
    },
    onRingBell: () => {
      playerRef.current?.unlock();
      devotionalAudio.playTempleBell(0.18 * Math.max(0.25, volume));
    },
    onToggleBookmark: () => handleToggleBookmark(activeTrack.id),
    onSaveOffline: () => handleDownloadSingle(activeTrack),
    onKeypadJump: handleKeypadJump,
    onKeyClickSound: () => devotionalAudio.playKeyClick(),
    onUseBrowserSpeech: () => playWithBrowserSpeech(activeTrack),
  };

  // Desktop keyboard shortcuts for fast hands-free control
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditing =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;

      if (e.key === 'Escape' && showShortcuts) {
        setShowShortcuts(false);
        return;
      }
      if (isEditing || e.metaKey || e.ctrlKey || e.altKey) return;

      const key = e.key.toLowerCase();
      if (e.key === ' ') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleJumpSeconds(10);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleJumpSeconds(-10);
      } else if (key === 'n') {
        goToIndex(activeIndex + 1, true);
      } else if (key === 'p') {
        goToIndex(activeIndex - 1, true);
      } else if (key === 'm') {
        setVolume((v) => (v > 0 ? 0 : 0.85));
      } else if (key === 'b') {
        handleToggleBookmark(activeTrack.id);
      } else if (key === 'g') {
        playerRef.current?.unlock();
        devotionalAudio.playTempleBell(0.18 * Math.max(0.25, volume));
      } else if (e.key === '1') {
        setDesktopTab('lyrics');
        setMobileTab('lyrics');
      } else if (e.key === '2') {
        setDesktopTab('index');
        setMobileTab('index');
      } else if (e.key === '3') {
        setDesktopTab('youtube');
        setMobileTab('youtube');
      } else if (e.key === '4') {
        setDesktopTab('offline');
        setMobileTab('offline');
      } else if (e.key === '/') {
        e.preventDefault();
        setDesktopTab('index');
        setMobileTab('index');
        window.setTimeout(() => searchInputRef.current?.focus(), 60);
      } else if (e.key === '?') {
        setShowShortcuts((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  return (
    <div className="relative min-h-dvh flex flex-col">
      {/* Living ambient atmospheric backdrop */}
      <div
        aria-hidden="true"
        className={`sv-ambient-backdrop ${isPoweredOn && isPlaying ? 'sv-playing-backdrop' : ''}`}
      >
        <div className="sv-orb sv-orb-a" />
        <div className="sv-orb sv-orb-b" />
        <div className="sv-orb sv-orb-c" />
      </div>

      {/* Top Bar Contract: Single row, 3 balanced zones */}
      <header
        className="sticky top-0 z-30 h-[56px] backdrop-blur-xl border-b border-[var(--sv-border-subtle)] transition-colors duration-300"
        style={{ backgroundColor: 'var(--sv-header-bg)' }}
      >
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4 sm:gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setMobileTab('device');
              setDesktopTab('lyrics');
            }}
            className="font-display text-lg sm:text-xl font-semibold tracking-[0.06em] text-[var(--sv-text-strong)] whitespace-nowrap shrink-0"
          >
            Sanatan Katha by RK
          </a>

          <nav aria-label="Primary navigation" className="hidden lg:flex items-center gap-1.5 text-sm font-medium text-[var(--sv-text-muted)]">
            {(
              [
                { id: 'lyrics', label: 'Lyrics', icon: BookOpen },
                { id: 'index', label: 'Tracks', icon: ListMusic },
                { id: 'youtube', label: 'YouTube', icon: Youtube },
                { id: 'offline', label: 'Offline', icon: HardDrive },
              ] as const
            ).map((nav) => {
              const Icon = nav.icon;
              const active = desktopTab === nav.id;
              return (
                <button
                  key={nav.id}
                  type="button"
                  onClick={() => {
                    setDesktopTab(nav.id);
                    setMobileTab(nav.id);
                  }}
                  className={`relative whitespace-nowrap shrink-0 min-h-[40px] px-3.5 rounded-xl inline-flex items-center gap-2 transition-all cursor-pointer ${
                    active
                      ? 'bg-[var(--sv-surface)] text-[var(--sv-accent)] font-semibold shadow-sm border border-[var(--sv-border)]'
                      : 'text-[var(--sv-text-muted)] hover:text-[var(--sv-text-strong)] hover:bg-[var(--sv-surface-alt)]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{nav.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                handleSelectTheme(
                  RESOLVED_THEME_COLORS[resolvedTheme].isLight ? 'mandir' : 'dawn'
                )
              }
              aria-label={
                RESOLVED_THEME_COLORS[resolvedTheme].isLight
                  ? 'Switch to dark Mandir theme'
                  : 'Switch to Light theme'
              }
              title={
                RESOLVED_THEME_COLORS[resolvedTheme].isLight
                  ? 'Switch to dark theme'
                  : 'Switch to light theme'
              }
              className="min-h-[38px] min-w-[38px] px-2.5 rounded-xl border border-[var(--sv-border)] bg-[var(--sv-surface)] text-[var(--sv-gold)] hover:bg-[var(--sv-surface-alt)] inline-flex items-center justify-center gap-1.5 text-xs font-medium cursor-pointer transition-colors"
            >
              {RESOLVED_THEME_COLORS[resolvedTheme].isLight ? (
                <>
                  <Moon className="w-4 h-4" />
                  <span className="hidden sm:inline">Dark</span>
                </>
              ) : (
                <>
                  <Sun className="w-4 h-4" />
                  <span className="hidden sm:inline">Light</span>
                </>
              )}
            </button>
            <PWAInstallButton compact />
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main id="top" className="relative z-10 flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 pt-3.5 pb-24 lg:py-6">
        <h1 className="sr-only">
          Sanatan Katha by RK – Ramayan, Shrimad Bhagwat, Mahabharat, Shiv Mahapuran, Hanuman Chalisa &amp; Bhajan Offline Audio Player
        </h1>
        {/* Interactive Theme Switcher Bar */}
        <ThemeBar
          themeChoice={themeChoice}
          resolvedTheme={resolvedTheme}
          activeGranthName={activeGranth.shortLabel}
          onSelectTheme={handleSelectTheme}
          onOpenShortcuts={() => setShowShortcuts(true)}
        />

        {/* Quick Mobile Now-Playing Bar when browsing Tracks or Offline */}
        {isPoweredOn && isPlaying && (mobileTab === 'index' || mobileTab === 'offline') && (
          <div className="lg:hidden mb-4 rounded-2xl border border-[var(--sv-border-strong)] bg-[var(--sv-surface)] px-3.5 py-2.5 shadow-sm flex items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={() => setMobileTab('device')}
              className="min-w-0 flex-1 text-left flex items-center gap-2.5 cursor-pointer"
            >
              <div className="w-9 h-9 rounded-xl bg-[var(--sv-accent)] text-[var(--sv-accent-ink)] flex items-center justify-center shrink-0">
                <Disc3 className="w-4 h-4 animate-spin" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-hindi text-sm font-semibold text-[var(--sv-text-strong)] truncate">
                  {activeTrack.titleHindi}
                </div>
                <div className="text-[11px] text-[var(--sv-text-muted)] truncate">
                  Track {activeTrack.code} · Tap to open Player
                </div>
              </div>
            </button>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleTogglePlay}
                aria-label="Pause playback"
                className="min-h-[38px] min-w-[38px] rounded-xl bg-[var(--sv-surface-alt)] border border-[var(--sv-border)] text-[var(--sv-text-strong)] flex items-center justify-center cursor-pointer"
              >
                <Pause className="w-4 h-4 fill-current" />
              </button>
              <button
                type="button"
                onClick={() => goToIndex(activeIndex + 1, true)}
                aria-label="Next track"
                className="min-h-[38px] min-w-[38px] rounded-xl bg-[var(--sv-surface-alt)] border border-[var(--sv-border)] text-[var(--sv-gold)] flex items-center justify-center cursor-pointer"
              >
                <SkipForward className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Offline status notice when connectivity drops */}
        {!isOnline && (
          <div className="mb-5 rounded-xl border border-[var(--sv-notice-border)] bg-[var(--sv-notice-bg)] px-4 py-2.5 flex items-center gap-2.5 text-xs sm:text-sm text-[var(--sv-notice-text)]">
            <WifiOff className="w-4 h-4 shrink-0 text-[var(--sv-accent)]" />
            <span>
              Offline mode active — playing saved recordings from your device vault ({offlineTrackIdsForVoice.size} of {RAMAYAN_TRACKS.length} cached).
            </span>
          </div>
        )}

        {/* Startup offline auto-sync status strip (in-flow, non-sticky) */}
        {autoSyncStatus.phase === 'syncing' && !batchState?.active && (
          <div className="sv-panel mb-6 rounded-2xl px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <Loader2 className="w-4 h-4 text-[var(--sv-accent)] animate-spin shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs sm:text-sm text-[var(--sv-text-strong)]">
                  <span className="font-medium">Syncing tracks offline</span>
                  <span className="font-mono text-xs text-[var(--sv-gold)] tabular-nums">
                    {offlineTrackIdsForVoice.size}/{RAMAYAN_TRACKS.length}
                  </span>
                  {autoSyncStatus.currentTrackCode && (
                    <span className="text-xs text-[var(--sv-text-muted)] truncate">
                      · {autoSyncStatus.currentTrackCode} {autoSyncStatus.currentTrackTitle}
                    </span>
                  )}
                </div>
                <div className="mt-1.5 h-1.5 w-full rounded-full bg-[var(--sv-surface-inset)] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[var(--sv-accent)] transition-all duration-300"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round((offlineTrackIdsForVoice.size / RAMAYAN_TRACKS.length) * 100)
                      )}%`,
                    }}
                  />
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handlePauseAutoSync}
              className="min-h-[40px] px-3 rounded-lg border border-[var(--sv-border)] bg-[var(--sv-surface-alt)] text-xs font-medium text-[var(--sv-text)] hover:bg-[var(--sv-surface-hover)] inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <Pause className="w-3.5 h-3.5" />
              <span>Pause</span>
            </button>
          </div>
        )}

        {autoSyncStatus.phase === 'paused' &&
          autoSyncEnabled &&
          isOnline &&
          !batchState?.active &&
          offlineTrackIdsForVoice.size < RAMAYAN_TRACKS.length && (
            <div className="mb-5 rounded-xl border border-[var(--sv-border)] bg-[var(--sv-surface)] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs sm:text-sm text-[var(--sv-text-muted)] tabular-nums">
                Offline sync paused —{' '}
                <span className="font-semibold text-[var(--sv-text-strong)]">
                  {offlineTrackIdsForVoice.size}/{RAMAYAN_TRACKS.length}
                </span>{' '}
                tracks saved
                {autoSyncStatus.skipped > 0 ? ` (${autoSyncStatus.skipped} skipped)` : ''}.
              </div>
              <button
                type="button"
                onClick={handleTriggerSyncNow}
                className="min-h-[40px] px-3 rounded-lg border border-[var(--sv-border-strong)] bg-[var(--sv-surface-alt)] text-xs font-semibold text-[var(--sv-gold)] hover:bg-[var(--sv-surface-hover)] inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Resume Sync</span>
              </button>
            </div>
          )}

        {showSyncCompleteBanner && autoSyncStatus.phase === 'complete' && (
          <div className="mb-5 rounded-xl border border-[var(--sv-success-border)] bg-[var(--sv-success-bg)] px-4 py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm text-[var(--sv-success)]">
            <div className="flex items-center gap-2 min-w-0">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>
                All {RAMAYAN_TRACKS.length} tracks synced offline and ready to play without internet.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowSyncCompleteBanner(false)}
              aria-label="Dismiss sync complete notice"
              className="p-1.5 rounded-lg hover:bg-black/10 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Unified Responsive Console Layout (keeps YouTube mounted across all tabs) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 lg:gap-8 items-start">
          <div
            className={
              mobileTab === 'device'
                ? 'max-w-md mx-auto w-full lg:max-w-none lg:col-span-5 lg:sticky lg:top-20'
                : 'hidden lg:block lg:col-span-5 lg:sticky lg:top-20'
            }
          >
            <BoltiDevice {...deviceProps} />
          </div>

          <div className="lg:col-span-7 min-w-0">
            <div className={mobileTab === 'device' ? 'hidden lg:block' : 'block'}>
              {desktopTab === 'lyrics' && (
                <LyricsPanel
                  track={activeTrack}
                  prevTrack={prevTrack}
                  nextTrack={nextTrack}
                  isPlaying={isPlaying}
                  currentTime={currentTime}
                  duration={duration}
                  isSavedOffline={offlineTrackIdsForVoice.has(activeTrack.id)}
                  savedSizeBytes={activeOfflineMeta?.sizeBytes ?? 0}
                  isDownloading={downloadingTrackIds.has(activeTrack.id)}
                  isBookmarked={bookmarkedIds.has(activeTrack.id)}
                  errorMessage={errorMessage}
                  playbackStyle={playbackStyle}
                  musicMix={musicMix}
                  onPlayTrack={handleTogglePlay}
                  onPlayAsSong={() => handlePlayAsSong(activeTrack)}
                  onPrev={() => goToIndex(activeIndex - 1, true)}
                  onNext={() => goToIndex(activeIndex + 1, true)}
                  onSeek={handleSeek}
                  onPlaybackStyleChange={handlePlaybackStyleChange}
                  onMusicMixChange={setMusicMix}
                  onSaveOffline={() => handleDownloadSingle(activeTrack)}
                  onRemoveOffline={() => handleRemoveOffline(activeTrack.id)}
                  onExportWav={() => handleExportWav(activeTrack)}
                  onToggleBookmark={() => handleToggleBookmark(activeTrack.id)}
                  onUseBrowserSpeech={() => playWithBrowserSpeech(activeTrack)}
                />
              )}

              {desktopTab === 'index' && (
                <LibraryPanel
                  tracks={RAMAYAN_TRACKS}
                  activeTrackId={activeTrack.id}
                  isPlaying={isPlaying}
                  offlineTrackIds={offlineTrackIdsForVoice}
                  serverCachedIds={serverCachedIdsForVoice}
                  serverCooldownSec={serverCooldownSec}
                  downloadingTrackIds={downloadingTrackIds}
                  bookmarkedIds={bookmarkedIds}
                  searchInputRef={searchInputRef}
                  onSelectTrack={handleSelectTrackFromList}
                  onPlayAsSong={handlePlayAsSong}
                  onDownloadTrack={handleDownloadSingle}
                />
              )}

              {desktopTab === 'offline' && (
                <OfflineVaultPanel
                  tracks={RAMAYAN_TRACKS}
                  offlineMetaList={offlineMetaList}
                  selectedVoice={selectedVoice}
                  isOnline={isOnline}
                  batchState={batchState}
                  errorMessage={errorMessage}
                  serverCachedIds={serverCachedIdsForVoice}
                  serverCooldownSec={serverCooldownSec}
                  autoSyncEnabled={autoSyncEnabled}
                  autoSyncStatus={autoSyncStatus}
                  onVoiceChange={handleVoiceChange}
                  onDownloadTracks={handleBatchDownload}
                  onCancelBatch={handleCancelBatch}
                  onClearCache={handleClearCache}
                  onRefreshQuota={refreshServerCacheStatus}
                  onImportAudioFiles={handleImportAudioFiles}
                  onDownloadFreeTracks={handleDownloadFreeTracks}
                  onToggleAutoSync={handleToggleAutoSync}
                  onSyncNow={handleTriggerSyncNow}
                  onPauseAutoSync={handlePauseAutoSync}
                />
              )}
            </div>

            {(desktopTab === 'youtube' ||
              mobileTab === 'youtube' ||
              Boolean(selectedYouTubeId) ||
              bgAudioActive) && (
              <YouTubePanel
                activeTrack={activeTrack}
                isOnline={isOnline}
                desktopActive={desktopTab === 'youtube'}
                mobileActive={mobileTab === 'youtube'}
                pauseSignal={pauseYouTubeSignal}
                savedItems={youtubeItems}
                selectedItemId={selectedYouTubeId}
                onAddItem={(item) => {
                  setYoutubeItems((prev) => [item, ...prev]);
                  setSelectedYouTubeId(item.id);
                }}
                onSelectItem={(item) => setSelectedYouTubeId(item.id)}
                onDeleteItem={(id) => {
                  setYoutubeItems((prev) => prev.filter((item) => item.id !== id));
                  if (selectedYouTubeId === id) setSelectedYouTubeId(null);
                }}
                onPauseDeviceAudio={stopAllPlayback}
                onPlayCatalogTrack={(track) => {
                  const idx = RAMAYAN_TRACKS.findIndex((t) => t.id === track.id);
                  if (idx !== -1) {
                    setIsPoweredOn(true);
                    goToIndex(idx, true, 'song');
                  }
                }}
                onOpenYouTubeTab={() => {
                  setDesktopTab('youtube');
                  setMobileTab('youtube');
                }}
                onPlayingChange={setYoutubePlaying}
                onBackgroundAudioActiveChange={setBgAudioActive}
              />
            )}
          </div>
        </div>

        {/* Non-intrusive Sponsored Ads Panel */}
        <AdsPanel />

        {/* Clean App & Developer Footer */}
        <footer className="mt-8 pt-6 border-t border-[var(--sv-border-subtle)] text-center text-xs text-[var(--sv-text-subtle)]">
          <span className="font-display text-[var(--sv-gold)] tracking-[0.08em]">Sanatan Katha by RK</span>
          <span className="mx-2 opacity-50" aria-hidden="true">·</span>
          <span>Curated by <span className="text-[var(--sv-text)] font-medium">Ricky Khatri (RK)</span></span>
        </footer>
      </main>

      {/* Mobile Fixed Thumb-Zone Bottom Tab Bar (60px height, keeps sticky total < 15%) */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-[60px] backdrop-blur-xl border-t border-[var(--sv-border-subtle)] grid grid-cols-5 items-center transition-colors duration-300"
        style={{ backgroundColor: 'var(--sv-nav-bg)' }}
      >
        {(
          [
            { id: 'device', label: 'Player', icon: Disc3 },
            { id: 'lyrics', label: 'Lyrics', icon: BookOpen },
            { id: 'index', label: 'Tracks', icon: ListMusic },
            { id: 'youtube', label: 'YouTube', icon: Youtube },
            { id: 'offline', label: 'Offline', icon: HardDrive },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = mobileTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setMobileTab(tab.id);
                if (tab.id !== 'device') {
                  setDesktopTab(tab.id);
                }
              }}
              className={`relative h-full min-h-[44px] flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors ${
                active ? 'text-[var(--sv-accent)] font-semibold' : 'text-[var(--sv-text-muted)]'
              }`}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 inset-x-3 h-[2.5px] rounded-full bg-[var(--sv-accent)]"
                />
              )}
              <Icon className={`w-[19px] h-[19px] ${active ? 'scale-105' : ''} transition-transform`} />
              <span className="text-[11px] leading-none">{tab.label}</span>
            </button>
          );
        })}
      </nav>
        {/* Keyboard Shortcuts Modal (Desktop) */}
      {showShortcuts && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
          onClick={() => setShowShortcuts(false)}
        >
          <div
            className="sv-fade-up sv-panel w-full max-w-sm rounded-[22px] p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 pb-3 border-b border-[var(--sv-border-subtle)]">
              <div>
                <h3 className="font-display text-lg font-semibold text-[var(--sv-text-strong)]">
                  Keyboard Shortcuts
                </h3>
                <p className="mt-0.5 text-xs text-[var(--sv-text-muted)]">
                  Quick controls while listening on desktop
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowShortcuts(false)}
                aria-label="Close shortcuts"
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-[var(--sv-text-muted)] hover:text-[var(--sv-text-strong)] hover:bg-[var(--sv-surface-hover)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 divide-y divide-[var(--sv-border-subtle)] text-sm">
              {[
                { key: 'Space', label: 'Play / Pause' },
                { key: '← / →', label: 'Seek backward / forward 10s' },
                { key: 'N / P', label: 'Next / Previous track' },
                { key: 'M', label: 'Mute / Unmute volume' },
                { key: 'B', label: 'Bookmark current track' },
                { key: 'G', label: 'Ring temple bell' },
                { key: '1 – 4', label: 'Switch Lyrics / Index / YouTube / Offline' },
                { key: '/', label: 'Search track library' },
              ].map((item) => (
                <div key={item.key} className="py-2 flex items-center justify-between gap-4">
                  <span className="text-[var(--sv-text-body)]">{item.label}</span>
                  <kbd className="px-2 py-0.5 rounded-md border border-[var(--sv-border)] bg-[var(--sv-surface-inset)] font-mono text-xs text-[var(--sv-gold)] shrink-0">
                    {item.key}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
