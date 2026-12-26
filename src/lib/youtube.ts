export type YouTubeEmbedKind = 'video' | 'playlist';

export interface SavedYouTubeItem {
  id: string;
  title: string;
  kind: YouTubeEmbedKind;
  embedId: string;
  sourceUrl: string;
  trackId?: string;
  trackCode?: string;
  addedAt: number;
}

const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const PLAYLIST_ID_RE = /^[A-Za-z0-9_-]{10,64}$/;

/**
 * Safely parses a user-supplied YouTube URL (watch, short, youtu.be, music,
 * embed, playlist) or bare 11-char video ID into an allowlisted embed target.
 * Returns null if the input is not a valid YouTube video or playlist reference.
 */
export function parseYouTubeInput(
  raw: string
): { kind: YouTubeEmbedKind; embedId: string; canonicalUrl: string } | null {
  const input = raw.trim();
  if (!input) return null;

  // Bare 11-char video ID
  if (VIDEO_ID_RE.test(input)) {
    return {
      kind: 'video',
      embedId: input,
      canonicalUrl: `https://www.youtube.com/watch?v=${input}`,
    };
  }

  let url: URL;
  try {
    url = new URL(input.startsWith('http://') || input.startsWith('https://') ? input : `https://${input}`);
  } catch {
    return null;
  }

  const host = url.hostname.replace(/^www\./, '').toLowerCase();
  const isYouTubeHost =
    host === 'youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'music.youtube.com' ||
    host === 'youtube-nocookie.com' ||
    host === 'youtu.be';

  if (!isYouTubeHost) return null;

  // youtu.be/<id>
  if (host === 'youtu.be') {
    const seg = url.pathname.split('/').filter(Boolean)[0] ?? '';
    if (VIDEO_ID_RE.test(seg)) {
      return {
        kind: 'video',
        embedId: seg,
        canonicalUrl: `https://www.youtube.com/watch?v=${seg}`,
      };
    }
    return null;
  }

  // Standard watch URL with video ID (prefer video over playlist radio mix)
  const vParam = url.searchParams.get('v') ?? '';
  if (VIDEO_ID_RE.test(vParam)) {
    return {
      kind: 'video',
      embedId: vParam,
      canonicalUrl: `https://www.youtube.com/watch?v=${vParam}`,
    };
  }

  // /shorts/<id>, /embed/<id>, /live/<id>
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts.length >= 2 && ['shorts', 'embed', 'live', 'v'].includes(parts[0])) {
    const seg = parts[1];
    if (VIDEO_ID_RE.test(seg)) {
      return {
        kind: 'video',
        embedId: seg,
        canonicalUrl: `https://www.youtube.com/watch?v=${seg}`,
      };
    }
  }

  // Playlist URL (?list=...)
  const listParam = url.searchParams.get('list') ?? '';
  if (PLAYLIST_ID_RE.test(listParam) && !listParam.startsWith('RD')) {
    return {
      kind: 'playlist',
      embedId: listParam,
      canonicalUrl: `https://www.youtube.com/playlist?list=${listParam}`,
    };
  }

  return null;
}

/**
 * Builds a strict YouTube embed URL with IFrame JS API enabled so Sanatan Katha by RK
 * can control play/pause, MediaSession, and background playback recovery.
 */
export function buildYouTubeEmbedUrl(
  kind: YouTubeEmbedKind,
  embedId: string,
  autoplay = false
): string | null {
  const auto = autoplay ? '1' : '0';
  const originParam =
    typeof window !== 'undefined' && window.location?.origin
      ? `&origin=${encodeURIComponent(window.location.origin)}`
      : '';

  if (kind === 'video' && VIDEO_ID_RE.test(embedId)) {
    return `https://www.youtube.com/embed/${encodeURIComponent(embedId)}?enablejsapi=1&playsinline=1&rel=0&modestbranding=1&autoplay=${auto}${originParam}`;
  }
  if (kind === 'playlist' && PLAYLIST_ID_RE.test(embedId)) {
    return `https://www.youtube.com/embed/videoseries?list=${encodeURIComponent(embedId)}&enablejsapi=1&playsinline=1&rel=0&modestbranding=1&autoplay=${auto}${originParam}`;
  }
  return null;
}

export function buildYouTubeSearchUrl(query: string): string {
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
}

export interface YTPlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  seekTo?: (seconds: number, allowSeekAhead?: boolean) => void;
  loadVideoById?: (videoId: string) => void;
  cueVideoById?: (videoId: string) => void;
  loadPlaylist?: (playlist: { list: string; listType: 'playlist'; index?: number }) => void;
  cuePlaylist?: (playlist: { list: string; listType: 'playlist'; index?: number }) => void;
  nextVideo?: () => void;
  previousVideo?: () => void;
  playVideoAt?: (index: number) => void;
  getPlaylistIndex?: () => number;
  getPlaylist?: () => string[];
  getPlayerState: () => number;
  getVideoData?: () => { title?: string; author?: string; video_id?: string };
  destroy: () => void;
}

export interface YTGlobalNamespace {
  Player: new (
    elementOrId: string | HTMLElement,
    options: {
      width?: string | number;
      height?: string | number;
      videoId?: string;
      playerVars?: {
        autoplay?: 0 | 1;
        playsinline?: 0 | 1;
        rel?: 0 | 1;
        modestbranding?: 0 | 1;
        enablejsapi?: 0 | 1;
        origin?: string;
        listType?: 'playlist';
        list?: string;
      };
      events?: {
        onReady?: (event: { target: YTPlayerInstance }) => void;
        onStateChange?: (event: { target: YTPlayerInstance; data: number }) => void;
        onError?: (event: { target: YTPlayerInstance; data: number }) => void;
      };
    }
  ) => YTPlayerInstance;
  PlayerState?: {
    UNSTARTED: number;
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    CUED: number;
  };
}

declare global {
  interface Window {
    YT?: YTGlobalNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<YTGlobalNamespace | null> | null = null;

/**
 * Loads YouTube's official IFrame Player API once on the client.
 */
export function ensureYouTubeIframeApi(): Promise<YTGlobalNamespace | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(null);
  }
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) {
    return ytApiPromise;
  }

  ytApiPromise = new Promise((resolve) => {
    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.youtube.com/iframe_api"]'
    );

    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      try {
        prevReady?.();
      } catch {
        // ignore
      }
      resolve(window.YT ?? null);
    };

    if (!existingScript) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        ytApiPromise = null;
        resolve(null);
      };
      document.head.appendChild(script);
    }

    // Fallback poll in case callback fired before hook attached
    const checkTimer = window.setInterval(() => {
      if (window.YT?.Player) {
        window.clearInterval(checkTimer);
        resolve(window.YT);
      }
    }, 150);

    window.setTimeout(() => {
      window.clearInterval(checkTimer);
      resolve(window.YT ?? null);
    }, 10000);
  });

  return ytApiPromise;
}

