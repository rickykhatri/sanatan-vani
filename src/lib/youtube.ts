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
 * Builds a strict, privacy-enhanced YouTube embed URL from a validated item.
 */
export function buildYouTubeEmbedUrl(
  kind: YouTubeEmbedKind,
  embedId: string,
  autoplay = false
): string | null {
  const auto = autoplay ? '1' : '0';
  if (kind === 'video' && VIDEO_ID_RE.test(embedId)) {
    return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(embedId)}?rel=0&modestbranding=1&autoplay=${auto}`;
  }
  if (kind === 'playlist' && PLAYLIST_ID_RE.test(embedId)) {
    return `https://www.youtube-nocookie.com/embed/videoseries?list=${encodeURIComponent(embedId)}&rel=0&modestbranding=1&autoplay=${auto}`;
  }
  return null;
}

export function buildYouTubeSearchUrl(query: string): string {
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
}
