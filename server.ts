import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Audio TTS requires v1beta endpoint
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const ALLOWED_VOICES = ['Charon', 'Fenrir', 'Kore'] as const;
const ALLOWED_VOICE_SET = new Set<string>(ALLOWED_VOICES);
const CACHE_DIR = '/tmp/bolti-ramayan-tts-cache';
const STATE_FILE = path.join(CACHE_DIR, 'rate-limit-state.json');

if (!fs.existsSync(CACHE_DIR)) {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
}

function getApiKeyFingerprint(): string {
  const key = process.env.GEMINI_API_KEY || '';
  return key ? crypto.createHash('sha256').update(key).digest('hex').slice(0, 12) : 'none';
}

interface RateLimitState {
  keyFingerprint: string;
  rateLimitedUntil: number;
  message: string;
}

function loadRateLimitState(): RateLimitState {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) as Partial<RateLimitState>;
      const currentFp = getApiKeyFingerprint();
      if (
        parsed.keyFingerprint === currentFp &&
        typeof parsed.rateLimitedUntil === 'number' &&
        parsed.rateLimitedUntil > Date.now()
      ) {
        return {
          keyFingerprint: currentFp,
          rateLimitedUntil: parsed.rateLimitedUntil,
          message: typeof parsed.message === 'string' ? parsed.message : '',
        };
      }
    }
  } catch {
    // Ignore corrupt state file
  }
  return {
    keyFingerprint: getApiKeyFingerprint(),
    rateLimitedUntil: 0,
    message: '',
  };
}

function saveRateLimitState(state: RateLimitState): void {
  try {
    fs.writeFileSync(STATE_FILE, JSON.stringify(state));
  } catch {
    // Non-fatal
  }
}

let rateLimitState: RateLimitState = loadRateLimitState();

// Deduplicate concurrent identical TTS calls so double-clicks never waste quota
const inFlightRequests = new Map<string, Promise<{ buffer: Buffer; mimeType: string }>>();

function hashKey(key: string): string {
  const hash = crypto.createHash('sha256').update(key).digest('hex');
  return path.join(CACHE_DIR, `${hash}.wav`);
}

function findExistingCachedWav(
  trackId: string,
  voice: string,
  text: string
): { filePath: string; buffer: Buffer } | null {
  const normalizedText = text.trim();
  const candidates = [
    hashKey(`${voice}::${normalizedText}`),
    hashKey(`${trackId}::${voice}::${normalizedText}`),
  ];

  for (const filePath of candidates) {
    if (fs.existsSync(filePath)) {
      try {
        const buffer = fs.readFileSync(filePath);
        if (buffer.length > 44) {
          return { filePath, buffer };
        }
      } catch {
        // Ignore unreadable cache file
      }
    }
  }
  return null;
}

function hasCachedWav(trackId: string, voice: string, text: string): boolean {
  const normalizedText = text.trim();
  return (
    fs.existsSync(hashKey(`${voice}::${normalizedText}`)) ||
    fs.existsSync(hashKey(`${trackId}::${voice}::${normalizedText}`))
  );
}

function getActiveCooldownMs(): number {
  const currentFp = getApiKeyFingerprint();
  if (rateLimitState.keyFingerprint !== currentFp) {
    // API key changed (e.g. user upgraded key in Settings > Secrets)
    rateLimitState = { keyFingerprint: currentFp, rateLimitedUntil: 0, message: '' };
    saveRateLimitState(rateLimitState);
    return 0;
  }
  return Math.max(0, rateLimitState.rateLimitedUntil - Date.now());
}

function parseRetryAfterMs(message: string): number {
  const match = message.match(/retry in\s+(?:(\d+)h)?\s*(?:(\d+)m)?\s*(?:(\d+)s)?/i);
  if (match && (match[1] || match[2] || match[3])) {
    const hours = Number(match[1] || 0);
    const mins = Number(match[2] || 0);
    const secs = Number(match[3] || 0);
    const totalMs = (hours * 3600 + mins * 60 + secs) * 1000;
    if (totalMs > 0) return Math.min(totalMs, 24 * 60 * 60 * 1000);
  }
  return 60 * 1000;
}

function formatRemainingTime(ms: number): string {
  const totalSec = Math.max(1, Math.ceil(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

function extractErrorDetails(err: unknown): {
  status: number;
  message: string;
  isRateLimit: boolean;
  rawMessage: string;
} {
  const rawMessage =
    err instanceof Error ? err.message : 'Unable to generate devotional recitation audio.';
  const errObj = err as { status?: number; statusCode?: number } | null;
  const httpStatus = Number(errObj?.status ?? errObj?.statusCode ?? 0);

  const isRateLimit =
    httpStatus === 429 ||
    rawMessage.includes('429') ||
    rawMessage.includes('RESOURCE_EXHAUSTED') ||
    rawMessage.includes('too_many_requests') ||
    rawMessage.toLowerCase().includes('rate limit exceeded');

  if (isRateLimit) {
    const retryMatch = rawMessage.match(/retry in\s+((?:\d+h)?\s*(?:\d+m)?\s*(?:\d+s)?)/i);
    const retryHint = retryMatch && retryMatch[1]?.trim() ? ` Please retry in ${retryMatch[1].trim()}.` : '';
    return {
      status: 429,
      isRateLimit: true,
      rawMessage,
      message: `Studio audio daily quota reached (Free Tier: 10 requests/day).${retryHint} Cached tracks and Device Voice continue playing offline. Upgrade to a billing-enabled API key in Settings > Secrets for higher quota.`,
    };
  }

  const isAuthError =
    httpStatus === 403 ||
    httpStatus === 401 ||
    rawMessage.includes('403') ||
    rawMessage.includes('PERMISSION_DENIED') ||
    rawMessage.includes('API_KEY_INVALID');

  if (isAuthError) {
    return {
      status: 403,
      isRateLimit: false,
      rawMessage,
      message: 'API key permission error. Please check your GEMINI_API_KEY in Settings > Secrets.',
    };
  }

  return {
    status: httpStatus >= 400 && httpStatus < 600 ? httpStatus : 500,
    isRateLimit: false,
    rawMessage,
    message: rawMessage.length > 260 ? rawMessage.slice(0, 260) : rawMessage,
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '1mb' }));

  const resolvePublicBaseUrl = (req: express.Request): string => {
    const rawHost = (req.get('x-forwarded-host') || req.get('host') || '')
      .split(',')[0]
      .trim();
    const isLocalHost =
      !rawHost || rawHost.startsWith('localhost') || rawHost.startsWith('127.0.0.1');
    if (!isLocalHost) {
      const rawProto = (req.get('x-forwarded-proto') || req.protocol || 'https')
        .split(',')[0]
        .trim();
      return `${rawProto}://${rawHost}`;
    }
    const envUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
    if (envUrl) return envUrl;
    return `http://${rawHost || `localhost:${PORT}`}`;
  };

  app.get('/robots.txt', (req, res) => {
    const baseUrl = resolvePublicBaseUrl(req);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.send(`User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${baseUrl}/sitemap.xml\n`);
  });

  app.get(['/ads.txt', '/Ads.txt'], (_req, res) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.send('google.com, pub-8095019692187403, DIRECT, f08c47fec0942fa0\n');
  });

  app.get('/sitemap.xml', (req, res) => {
    const baseUrl = resolvePublicBaseUrl(req);
    const lastMod = new Date().toISOString().split('T')[0];
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.send(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${baseUrl}/</loc>
    <lastmod>${lastMod}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>1.0</priority>
  </url>
</urlset>
`);
  });

  app.get('/api/health', (_req, res) => {
    const cooldownMs = getActiveCooldownMs();
    let cachedFileCount = 0;
    try {
      cachedFileCount = fs.readdirSync(CACHE_DIR).filter((f) => f.endsWith('.wav')).length;
    } catch {
      cachedFileCount = 0;
    }
    res.json({
      ok: true,
      hasKey: Boolean(process.env.GEMINI_API_KEY),
      cachedFileCount,
      rateLimited: cooldownMs > 0,
      retryAfterSec: Math.ceil(cooldownMs / 1000),
      retryMessage: cooldownMs > 0 ? rateLimitState.message : null,
    });
  });

  // Lets the client know which tracks are already cached on disk & whether quota is cooling down
  app.post('/api/tts/check', (req, res) => {
    const { items } = req.body ?? {};
    const cachedKeys: string[] = [];
    if (Array.isArray(items)) {
      for (const item of items.slice(0, 100)) {
        const trackId = typeof item?.trackId === 'string' ? item.trackId : '';
        const voice = typeof item?.voice === 'string' ? item.voice : '';
        const text = typeof item?.text === 'string' ? item.text : '';
        if (trackId && ALLOWED_VOICE_SET.has(voice) && text) {
          if (hasCachedWav(trackId, voice, text)) {
            cachedKeys.push(`${trackId}::${voice}`);
          }
        }
      }
    }
    const cooldownMs = getActiveCooldownMs();
    res.json({
      cachedKeys,
      rateLimited: cooldownMs > 0,
      retryAfterSec: Math.ceil(cooldownMs / 1000),
      retryMessage: cooldownMs > 0 ? rateLimitState.message : null,
    });
  });

  app.post('/api/tts', async (req, res) => {
    try {
      const { trackId, text, voice, style } = req.body ?? {};
      if (typeof text !== 'string' || text.trim().length === 0 || text.length > 6000) {
        res.status(400).json({ error: 'Invalid verse text provided for recitation.' });
        return;
      }

      const selectedVoice =
        typeof voice === 'string' && ALLOWED_VOICE_SET.has(voice) ? voice : 'Charon';
      const safeTrackId = typeof trackId === 'string' ? trackId.slice(0, 64) : 'custom';
      const safeStyle =
        typeof style === 'string' && style.trim().length > 0
          ? style.trim().slice(0, 180)
          : 'Calm, reverent, warm Indian devotional reciter chanting Shri Ramcharitmanas slowly in clear Hindi';

      // Always serve disk cache first — zero quota cost, even during cooldown
      const cached = findExistingCachedWav(safeTrackId, selectedVoice, text);
      if (cached) {
        res.setHeader('Content-Type', 'audio/wav');
        res.setHeader('Content-Length', cached.buffer.length);
        res.setHeader('X-Audio-Cache', 'HIT');
        res.send(cached.buffer);
        return;
      }

      // Fast-fail during active rate-limit cooldown so no doomed upstream requests fire
      const cooldownMs = getActiveCooldownMs();
      if (cooldownMs > 0) {
        res.status(429).json({
          code: 'RATE_LIMIT',
          error: `Studio audio quota is cooling down (retry in ${formatRemainingTime(cooldownMs)}). Cached tracks and Device Voice still work offline. Select a billing-enabled API key in Settings > Secrets for higher quota.`,
          retryAfterSec: Math.ceil(cooldownMs / 1000),
        });
        return;
      }

      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({
          error: 'Recitation service is not configured. Check GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }

      const canonicalKey = `${selectedVoice}::${text.trim()}`;
      let pending = inFlightRequests.get(canonicalKey);

      if (!pending) {
        pending = (async () => {
          const interaction = await audioAi.interactions.create({
            model: 'gemini-3.8-flash-lite-tts',
            input: [
              {
                type: 'text',
                text: text.trim(),
                annotations: [
                  {
                    type: 'speech_metadata',
                    style: safeStyle,
                  },
                ],
              },
            ],
            response_format: { type: 'audio' },
            generation_config: {
              speech_config: [
                {
                  language: 'hi-IN',
                  voice: selectedVoice,
                },
              ],
            },
            store: false,
          });

          const audio = interaction.output_audio;
          if (!audio?.data) {
            throw new Error('No audio returned by recitation service.');
          }

          const wavBuffer = Buffer.from(audio.data, 'base64');
          const mimeType = audio.mime_type || 'audio/wav';
          try {
            fs.writeFileSync(hashKey(canonicalKey), wavBuffer);
          } catch {
            // Non-fatal
          }
          return { buffer: wavBuffer, mimeType };
        })();

        inFlightRequests.set(canonicalKey, pending);
        pending.finally(() => {
          inFlightRequests.delete(canonicalKey);
        });
      }

      const result = await pending;
      res.setHeader('Content-Type', result.mimeType);
      res.setHeader('Content-Length', result.buffer.length);
      res.setHeader('X-Audio-Cache', 'MISS');
      res.send(result.buffer);
    } catch (err: unknown) {
      const details = extractErrorDetails(err);
      if (details.isRateLimit) {
        const cooldownMs = parseRetryAfterMs(details.rawMessage);
        rateLimitState = {
          keyFingerprint: getApiKeyFingerprint(),
          rateLimitedUntil: Date.now() + cooldownMs,
          message: details.message,
        };
        saveRateLimitState(rateLimitState);
        console.warn(`[TTS] Rate limit reached; cooling down for ${formatRemainingTime(cooldownMs)}.`);
        res.status(429).json({
          code: 'RATE_LIMIT',
          error: details.message,
          retryAfterSec: Math.ceil(cooldownMs / 1000),
        });
        return;
      }

      console.warn(`[TTS] Request failed (${details.status}): ${details.message}`);
      res.status(details.status).json({ error: details.message });
    }
  });

  // Free Hindi MP3 recitation endpoint (no API key / daily quota cap)
  app.post('/api/tts/free', async (req, res) => {
    try {
      const { text } = req.body ?? {};
      if (typeof text !== 'string' || text.trim().length === 0 || text.length > 6000) {
        res.status(400).json({ error: 'Invalid verse text provided for recitation.' });
        return;
      }

      const normalized = text.trim();
      const cacheKey = `free-hi::${normalized}`;
      const cacheFile = path.join(
        CACHE_DIR,
        `free_${crypto.createHash('sha256').update(cacheKey).digest('hex')}.mp3`
      );

      if (fs.existsSync(cacheFile)) {
        try {
          const cached = fs.readFileSync(cacheFile);
          if (cached.length > 200) {
            res.setHeader('Content-Type', 'audio/mpeg');
            res.setHeader('Content-Length', cached.length);
            res.setHeader('X-Audio-Cache', 'HIT');
            res.setHeader('X-Audio-Engine', 'free-hindi');
            res.send(cached);
            return;
          }
        } catch {
          // continue and regenerate
        }
      }

      const chunks: string[] = [];
      const parts = normalized
        .split(/(?<=[।॥,\.\n])\s*/)
        .map((s) => s.trim())
        .filter(Boolean);
      let current = '';
      for (const p of parts) {
        if ((current + ' ' + p).trim().length <= 170) {
          current = (current + ' ' + p).trim();
        } else {
          if (current) chunks.push(current);
          if (p.length <= 170) {
            current = p;
          } else {
            const words = p.split(/\s+/);
            current = '';
            for (const w of words) {
              if ((current + ' ' + w).trim().length <= 170) {
                current = (current + ' ' + w).trim();
              } else {
                if (current) chunks.push(current);
                current = w.slice(0, 170);
              }
            }
          }
        }
      }
      if (current) chunks.push(current);

      const audioBuffers: Buffer[] = [];
      for (const chunkText of chunks) {
        const url =
          'https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=hi&q=' +
          encodeURIComponent(chunkText);
        const upstream = await fetch(url, {
          headers: { 'User-Agent': 'Mozilla/5.0' },
        });
        if (!upstream.ok) {
          throw new Error(`Free Hindi TTS upstream returned HTTP ${upstream.status}`);
        }
        const buf = Buffer.from(await upstream.arrayBuffer());
        if (buf.length > 0) audioBuffers.push(buf);
      }

      const merged = Buffer.concat(audioBuffers);
      if (merged.length < 200) {
        throw new Error('Free Hindi audio returned empty response.');
      }

      try {
        fs.writeFileSync(cacheFile, merged);
      } catch {
        // non-fatal
      }

      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Content-Length', merged.length);
      res.setHeader('X-Audio-Cache', 'MISS');
      res.setHeader('X-Audio-Engine', 'free-hindi');
      res.send(merged);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to generate free Hindi audio.';
      console.warn(`[TTS Free] Failed: ${msg}`);
      res.status(502).json({ error: msg });
    }
  });

  // Live YouTube autocomplete, multi-type search (videos/playlists/channels), channel browse, and playlist tracklist
  interface YtVideoResult {
    videoId: string;
    title: string;
    channel: string;
    duration: string;
    viewCount: string;
    thumbnailUrl: string;
  }
  interface YtPlaylistResult {
    playlistId: string;
    title: string;
    channel: string;
    videoCount: string;
    thumbnailUrl: string;
  }
  interface YtChannelResult {
    channelId: string;
    title: string;
    handle: string;
    subscriberCount: string;
    thumbnailUrl: string;
    canonicalUrl: string;
  }

  const ytSearchCache = new Map<
    string,
    {
      ts: number;
      results: YtVideoResult[];
      playlists: YtPlaylistResult[];
      channels: YtChannelResult[];
    }
  >();
  const ytChannelCache = new Map<
    string,
    {
      ts: number;
      channel: YtChannelResult;
      uploadsPlaylistId: string | null;
      videos: YtVideoResult[];
      playlists: YtPlaylistResult[];
    }
  >();
  const ytPlaylistCache = new Map<
    string,
    {
      ts: number;
      playlistId: string;
      title: string;
      channel: string;
      tracks: YtVideoResult[];
    }
  >();

  const YT_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
  const YT_PLAYLIST_ID_RE = /^[A-Za-z0-9_-]{10,64}$/;
  const YT_CHANNEL_ID_RE = /^UC[A-Za-z0-9_-]{20,24}$/;

  const normalizeYtThumb = (raw?: string): string => {
    if (!raw || typeof raw !== 'string') return '';
    if (raw.startsWith('//')) return `https:${raw}`;
    return raw;
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ytText = (val: any): string => {
    if (!val) return '';
    if (typeof val === 'string') return val.trim();
    if (typeof val.content === 'string') return val.content.trim();
    if (typeof val.simpleText === 'string') return val.simpleText.trim();
    if (Array.isArray(val.runs)) {
      return val.runs
        .map((r: { text?: string }) => r?.text ?? '')
        .join('')
        .trim();
    }
    return '';
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const fetchYtInitialData = async (url: string): Promise<any> => {
    const upstream = await fetch(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9,hi;q=0.8',
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!upstream.ok) {
      throw new Error(`YouTube returned HTTP ${upstream.status}`);
    }
    const html = await upstream.text();
    const match =
      html.match(/var ytInitialData = (\{.+?\});<\/script>/) ||
      html.match(/window\["ytInitialData"\] = (\{.+?\});<\/script>/);
    if (!match) {
      throw new Error('Could not parse YouTube page data.');
    }
    return JSON.parse(match[1]);
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const extractLockupDurationOrBadge = (overlays: any[] | undefined): string => {
    if (!Array.isArray(overlays)) return '';
    for (const ov of overlays) {
      const bottom = ov?.thumbnailBottomOverlayViewModel;
      if (Array.isArray(bottom?.badges)) {
        for (const b of bottom.badges) {
          const txt = ytText(b?.thumbnailBadgeViewModel?.text);
          if (txt) return txt;
        }
      }
      const badgeOverlay = ov?.thumbnailOverlayBadgeViewModel;
      if (Array.isArray(badgeOverlay?.thumbnailBadges)) {
        for (const b of badgeOverlay.thumbnailBadges) {
          const txt = ytText(b?.thumbnailBadgeViewModel?.text);
          if (txt) return txt;
        }
      }
    }
    return '';
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const parseVideoFromEntry = (entry: any, fallbackChannel = 'YouTube'): YtVideoResult | null => {
    const v = entry?.videoRenderer;
    if (v && typeof v.videoId === 'string' && YT_VIDEO_ID_RE.test(v.videoId)) {
      const title = ytText(v.title);
      if (!title) return null;
      return {
        videoId: v.videoId,
        title,
        channel: ytText(v.ownerText) || ytText(v.longBylineText) || fallbackChannel,
        duration: ytText(v.lengthText) || 'Live',
        viewCount: ytText(v.shortViewCountText),
        thumbnailUrl: `https://i.ytimg.com/vi/${v.videoId}/mqdefault.jpg`,
      };
    }

    const pv = entry?.playlistVideoRenderer;
    if (pv && typeof pv.videoId === 'string' && YT_VIDEO_ID_RE.test(pv.videoId)) {
      const title = ytText(pv.title);
      if (!title) return null;
      return {
        videoId: pv.videoId,
        title,
        channel: ytText(pv.shortBylineText) || fallbackChannel,
        duration: ytText(pv.lengthText) || '',
        viewCount: '',
        thumbnailUrl: `https://i.ytimg.com/vi/${pv.videoId}/mqdefault.jpg`,
      };
    }

    const l = entry?.lockupViewModel;
    if (
      l &&
      typeof l.contentId === 'string' &&
      YT_VIDEO_ID_RE.test(l.contentId) &&
      (l.contentType === 'LOCKUP_CONTENT_TYPE_VIDEO' || l.contentImage?.thumbnailViewModel)
    ) {
      const meta = l.metadata?.lockupMetadataViewModel;
      const title = ytText(meta?.title);
      if (!title) return null;
      const rows = meta?.metadata?.contentMetadataViewModel?.metadataRows ?? [];
      const rowTexts: string[] = [];
      for (const r of rows) {
        const parts = (r?.metadataParts ?? []).map((p: { text?: unknown }) => ytText(p?.text)).filter(Boolean);
        if (parts.length > 0) rowTexts.push(parts.join(' · '));
      }
      const duration =
        extractLockupDurationOrBadge(l.contentImage?.thumbnailViewModel?.overlays) || 'Video';
      return {
        videoId: l.contentId,
        title,
        channel: fallbackChannel !== 'YouTube' ? fallbackChannel : rowTexts[0] || 'YouTube',
        duration,
        viewCount: fallbackChannel !== 'YouTube' ? rowTexts[0] || '' : rowTexts[1] || '',
        thumbnailUrl: `https://i.ytimg.com/vi/${l.contentId}/mqdefault.jpg`,
      };
    }

    return null;
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const parsePlaylistFromEntry = (entry: any, fallbackChannel = 'YouTube'): YtPlaylistResult | null => {
    const p = entry?.playlistRenderer || entry?.gridPlaylistRenderer;
    if (p && typeof p.playlistId === 'string' && YT_PLAYLIST_ID_RE.test(p.playlistId)) {
      const title = ytText(p.title);
      if (!title) return null;
      const thumbs = p.thumbnails?.[0]?.thumbnails ?? p.thumbnail?.thumbnails ?? [];
      const thumb = normalizeYtThumb(thumbs[thumbs.length - 1]?.url || thumbs[0]?.url);
      return {
        playlistId: p.playlistId,
        title,
        channel: ytText(p.shortBylineText) || ytText(p.longBylineText) || fallbackChannel,
        videoCount: p.videoCount ? `${p.videoCount} videos` : ytText(p.videoCountText) || 'Playlist',
        thumbnailUrl: thumb,
      };
    }

    const l = entry?.lockupViewModel;
    if (
      l &&
      typeof l.contentId === 'string' &&
      YT_PLAYLIST_ID_RE.test(l.contentId) &&
      (l.contentType === 'LOCKUP_CONTENT_TYPE_PLAYLIST' || l.contentImage?.collectionThumbnailViewModel)
    ) {
      const meta = l.metadata?.lockupMetadataViewModel;
      const title = ytText(meta?.title);
      if (!title) return null;
      const primaryThumb = l.contentImage?.collectionThumbnailViewModel?.primaryThumbnail?.thumbnailViewModel;
      const sources = primaryThumb?.image?.sources ?? [];
      const thumb = normalizeYtThumb(sources[sources.length - 1]?.url || sources[0]?.url);
      const countBadge = extractLockupDurationOrBadge(primaryThumb?.overlays) || 'Playlist';
      const rows = meta?.metadata?.contentMetadataViewModel?.metadataRows ?? [];
      const firstRowParts = (rows[0]?.metadataParts ?? [])
        .map((part: { text?: unknown }) => ytText(part?.text))
        .filter(Boolean);
      const channel =
        firstRowParts[0] && !firstRowParts[0].toLowerCase().includes('playlist')
          ? firstRowParts[0]
          : fallbackChannel;
      return {
        playlistId: l.contentId,
        title,
        channel,
        videoCount: countBadge,
        thumbnailUrl: thumb,
      };
    }

    return null;
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const parseChannelFromEntry = (entry: any): YtChannelResult | null => {
    const c = entry?.channelRenderer;
    if (!c || typeof c.channelId !== 'string' || !YT_CHANNEL_ID_RE.test(c.channelId)) return null;
    const title = ytText(c.title);
    if (!title) return null;
    const thumbs = c.thumbnail?.thumbnails ?? [];
    const thumb = normalizeYtThumb(thumbs[thumbs.length - 1]?.url || thumbs[0]?.url);
    const subA = ytText(c.subscriberCountText);
    const subB = ytText(c.videoCountText);
    const handle = subA.startsWith('@') ? subA : '';
    const subscriberCount = subA.startsWith('@') ? subB : subA || subB;
    const canon = c.navigationEndpoint?.browseEndpoint?.canonicalBaseUrl;
    return {
      channelId: c.channelId,
      title,
      handle,
      subscriberCount,
      thumbnailUrl: thumb,
      canonicalUrl: canon ? `https://www.youtube.com${canon}` : `https://www.youtube.com/channel/${c.channelId}`,
    };
  };

  app.get('/api/youtube/suggest', async (req, res) => {
    try {
      const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      if (!rawQ || rawQ.length > 120) {
        res.json({ suggestions: [] });
        return;
      }
      const url =
        'https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&q=' +
        encodeURIComponent(rawQ);
      const upstream = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(4000),
      });
      if (!upstream.ok) {
        res.json({ suggestions: [] });
        return;
      }
      const data = (await upstream.json()) as unknown;
      const list = Array.isArray(data) && Array.isArray(data[1]) ? data[1] : [];
      const suggestions = list
        .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        .slice(0, 8);
      res.json({ suggestions });
    } catch {
      res.json({ suggestions: [] });
    }
  });

  app.get('/api/youtube/search', async (req, res) => {
    try {
      const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      const rawType = typeof req.query.type === 'string' ? req.query.type.trim().toLowerCase() : 'videos';
      const searchType =
        rawType === 'playlists' || rawType === 'channels' ? rawType : 'videos';

      if (!rawQ || rawQ.length > 120) {
        res.status(400).json({ error: 'Please enter a valid search query.' });
        return;
      }

      const cacheKey = `${searchType}::${rawQ.toLowerCase()}`;
      const cached = ytSearchCache.get(cacheKey);
      if (cached && Date.now() - cached.ts < 5 * 60 * 1000) {
        res.json({
          results: cached.results,
          playlists: cached.playlists,
          channels: cached.channels,
        });
        return;
      }

      const spParam =
        searchType === 'playlists'
          ? '&sp=EgIQAw%3D%3D'
          : searchType === 'channels'
            ? '&sp=EgIQAg%3D%3D'
            : '';
      const searchUrl =
        'https://www.youtube.com/results?search_query=' + encodeURIComponent(rawQ) + spParam;
      const data = await fetchYtInitialData(searchUrl);

      const sections =
        data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer
          ?.contents ?? [];
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const rawItems: any[] = sections.flatMap((s: any) => s?.itemSectionRenderer?.contents ?? []);

      const seenVideos = new Set<string>();
      const seenPlaylists = new Set<string>();
      const seenChannels = new Set<string>();
      const results: YtVideoResult[] = [];
      const playlists: YtPlaylistResult[] = [];
      const channels: YtChannelResult[] = [];

      for (const entry of rawItems) {
        if (searchType === 'videos') {
          const video = parseVideoFromEntry(entry);
          if (video && !seenVideos.has(video.videoId)) {
            seenVideos.add(video.videoId);
            results.push(video);
            if (results.length >= 14) break;
          }
        } else if (searchType === 'playlists') {
          const pl = parsePlaylistFromEntry(entry);
          if (pl && !seenPlaylists.has(pl.playlistId)) {
            seenPlaylists.add(pl.playlistId);
            playlists.push(pl);
            if (playlists.length >= 14) break;
          }
        } else if (searchType === 'channels') {
          const ch = parseChannelFromEntry(entry);
          if (ch && !seenChannels.has(ch.channelId)) {
            seenChannels.add(ch.channelId);
            channels.push(ch);
            if (channels.length >= 12) break;
          }
        }
      }

      if (ytSearchCache.size >= 80) {
        const oldestKey = ytSearchCache.keys().next().value;
        if (oldestKey) ytSearchCache.delete(oldestKey);
      }
      ytSearchCache.set(cacheKey, { ts: Date.now(), results, playlists, channels });
      res.json({ results, playlists, channels });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to search YouTube right now.';
      console.warn(`[YouTube Search] Failed: ${msg}`);
      res.status(502).json({ error: msg });
    }
  });

  app.get('/api/youtube/channel', async (req, res) => {
    try {
      const rawId = typeof req.query.id === 'string' ? req.query.id.trim() : '';
      if (!YT_CHANNEL_ID_RE.test(rawId)) {
        res.status(400).json({ error: 'Invalid YouTube channel ID.' });
        return;
      }

      const cached = ytChannelCache.get(rawId);
      if (cached && Date.now() - cached.ts < 5 * 60 * 1000) {
        res.json(cached);
        return;
      }

      const [videosRes, playlistsRes] = await Promise.allSettled([
        fetchYtInitialData(`https://www.youtube.com/channel/${encodeURIComponent(rawId)}/videos`),
        fetchYtInitialData(`https://www.youtube.com/channel/${encodeURIComponent(rawId)}/playlists`),
      ]);

      const videosData = videosRes.status === 'fulfilled' ? videosRes.value : null;
      const playlistsData = playlistsRes.status === 'fulfilled' ? playlistsRes.value : null;
      if (!videosData && !playlistsData) {
        throw new Error('Could not load YouTube channel details.');
      }

      const primary = videosData || playlistsData;
      const chanMeta = primary?.metadata?.channelMetadataRenderer;
      const pageHeader = primary?.header?.pageHeaderRenderer;
      const c4Header = primary?.header?.c4TabbedHeaderRenderer;

      const title =
        ytText(pageHeader?.pageTitle) ||
        ytText(c4Header?.title) ||
        ytText(chanMeta?.title) ||
        'YouTube Channel';

      const avatarSources =
        pageHeader?.content?.pageHeaderViewModel?.image?.decoratedAvatarViewModel?.avatar
          ?.avatarViewModel?.image?.sources ??
        c4Header?.avatar?.thumbnails ??
        chanMeta?.avatar?.thumbnails ??
        [];
      const avatarThumb = normalizeYtThumb(
        avatarSources[avatarSources.length - 1]?.url || avatarSources[0]?.url
      );

      let handle = '';
      let subscriberCount = ytText(c4Header?.subscriberCountText);
      const metaRows =
        pageHeader?.content?.pageHeaderViewModel?.metadata?.contentMetadataViewModel
          ?.metadataRows ?? [];
      for (const row of metaRows) {
        for (const part of row?.metadataParts ?? []) {
          const t = ytText(part?.text);
          if (!t) continue;
          if (t.startsWith('@') && !handle) handle = t;
          else if (t.toLowerCase().includes('subscriber') && !subscriberCount) {
            subscriberCount = t;
          }
        }
      }

      const channelInfo: YtChannelResult = {
        channelId: rawId,
        title,
        handle,
        subscriberCount,
        thumbnailUrl: avatarThumb,
        canonicalUrl: `https://www.youtube.com/channel/${rawId}`,
      };

      const videos: YtVideoResult[] = [];
      const seenVid = new Set<string>();
      const vTabs = videosData?.contents?.twoColumnBrowseResultsRenderer?.tabs ?? [];
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const selectedVTab = vTabs.find((t: any) => t?.tabRenderer?.selected)?.tabRenderer;
      const gridContents = selectedVTab?.content?.richGridRenderer?.contents ?? [];
      for (const item of gridContents) {
        const content = item?.richItemRenderer?.content;
        if (!content) continue;
        const parsed = parseVideoFromEntry(content, title);
        if (parsed && !seenVid.has(parsed.videoId)) {
          seenVid.add(parsed.videoId);
          videos.push(parsed);
          if (videos.length >= 24) break;
        }
      }

      const playlists: YtPlaylistResult[] = [];
      const seenPl = new Set<string>();
      const pTabs = playlistsData?.contents?.twoColumnBrowseResultsRenderer?.tabs ?? [];
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const selectedPTab = pTabs.find((t: any) => t?.tabRenderer?.selected)?.tabRenderer;
      const pSections = selectedPTab?.content?.sectionListRenderer?.contents ?? [];
      for (const sec of pSections) {
        const secItems = sec?.itemSectionRenderer?.contents ?? [];
        for (const block of secItems) {
          const items =
            block?.gridRenderer?.items ??
            block?.shelfRenderer?.content?.horizontalListRenderer?.items ??
            [block];
          for (const entry of items) {
            const parsed = parsePlaylistFromEntry(entry, title);
            if (parsed && !seenPl.has(parsed.playlistId)) {
              seenPl.add(parsed.playlistId);
              playlists.push(parsed);
              if (playlists.length >= 16) break;
            }
          }
        }
      }
      // Also support richGridRenderer playlists layout
      const pRichContents = selectedPTab?.content?.richGridRenderer?.contents ?? [];
      for (const item of pRichContents) {
        const content = item?.richItemRenderer?.content;
        if (!content) continue;
        const parsed = parsePlaylistFromEntry(content, title);
        if (parsed && !seenPl.has(parsed.playlistId)) {
          seenPl.add(parsed.playlistId);
          playlists.push(parsed);
          if (playlists.length >= 16) break;
        }
      }

      const uploadsPlaylistId = rawId.startsWith('UC') ? `UU${rawId.slice(2)}` : null;

      if (ytChannelCache.size >= 40) {
        const oldestKey = ytChannelCache.keys().next().value;
        if (oldestKey) ytChannelCache.delete(oldestKey);
      }
      const payload = {
        ts: Date.now(),
        channel: channelInfo,
        uploadsPlaylistId,
        videos,
        playlists,
      };
      ytChannelCache.set(rawId, payload);
      res.json(payload);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to load channel right now.';
      console.warn(`[YouTube Channel] Failed: ${msg}`);
      res.status(502).json({ error: msg });
    }
  });

  app.get('/api/youtube/playlist', async (req, res) => {
    try {
      const listId = typeof req.query.list === 'string' ? req.query.list.trim() : '';
      if (!YT_PLAYLIST_ID_RE.test(listId)) {
        res.status(400).json({ error: 'Invalid YouTube playlist ID.' });
        return;
      }

      const cached = ytPlaylistCache.get(listId);
      if (cached && Date.now() - cached.ts < 5 * 60 * 1000) {
        res.json(cached);
        return;
      }

      const data = await fetchYtInitialData(
        `https://www.youtube.com/playlist?list=${encodeURIComponent(listId)}`
      );

      const headerTitle =
        ytText(data?.header?.playlistHeaderRenderer?.title) ||
        ytText(data?.header?.pageHeaderRenderer?.pageTitle) ||
        ytText(data?.metadata?.playlistMetadataRenderer?.title) ||
        'YouTube Playlist';

      const headerChannel =
        ytText(data?.header?.playlistHeaderRenderer?.ownerText) ||
        'YouTube';

      const tracks: YtVideoResult[] = [];
      const seen = new Set<string>();
      const tabs = data?.contents?.twoColumnBrowseResultsRenderer?.tabs ?? [];
      const secContents = tabs[0]?.tabRenderer?.content?.sectionListRenderer?.contents ?? [];
      for (const sec of secContents) {
        const items = sec?.itemSectionRenderer?.contents ?? [];
        for (const item of items) {
          const direct = parseVideoFromEntry(item, headerChannel);
          if (direct && !seen.has(direct.videoId)) {
            seen.add(direct.videoId);
            tracks.push(direct);
            continue;
          }
          const pvList = item?.playlistVideoListRenderer?.contents ?? [];
          for (const pvEntry of pvList) {
            const parsed = parseVideoFromEntry(pvEntry, headerChannel);
            if (parsed && !seen.has(parsed.videoId)) {
              seen.add(parsed.videoId);
              tracks.push(parsed);
            }
          }
        }
      }

      if (ytPlaylistCache.size >= 40) {
        const oldestKey = ytPlaylistCache.keys().next().value;
        if (oldestKey) ytPlaylistCache.delete(oldestKey);
      }
      const payload = {
        ts: Date.now(),
        playlistId: listId,
        title: headerTitle,
        channel: headerChannel,
        tracks: tracks.slice(0, 60),
      };
      ytPlaylistCache.set(listId, payload);
      res.json(payload);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to load playlist tracks right now.';
      console.warn(`[YouTube Playlist] Failed: ${msg}`);
      res.status(502).json({ error: msg });
    }
  });

  // Direct MP3 / audio-only devotional stream search (Audius + Internet Archive)
  // Enables true background & screen-off playback on mobile browsers via native <audio>
  interface BackgroundAudioTrack {
    id: string;
    title: string;
    artist: string;
    durationSec: number;
    streamUrl: string;
    source: 'audius' | 'archive';
    artworkUrl?: string;
  }
  const bgAudioSearchCache = new Map<string, { ts: number; results: BackgroundAudioTrack[] }>();

  const cleanAudioQuery = (q: string): string =>
    q
      .replace(/\|.*$/g, ' ')
      .replace(/\(.*?\)|\[.*?\]/g, ' ')
      .replace(
        /\b(full\s*video|official\s*video|lyrical\s*video|music\s*video|audio\s*song|video\s*song|hd|4k|1080p|lyrics|with\s*lyrics|latest|superhit|devotional\s*song|bhakti\s*song|bhajan\s*song|song|video)\b/gi,
        ' '
      )
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const expandDevotionalQuery = (clean: string): string => {
    const lower = clean.toLowerCase();
    if (lower.includes('namami') || lower.includes('shamishan')) return 'Rudrashtakam';
    if (lower.includes('ramchandra') && lower.includes('kripalu')) return 'Ramchandra Kripalu Bhajman';
    if (lower.includes('shiv') && lower.includes('tandav')) return 'Shiv Tandav Stotram';
    if (lower.includes('jai') && lower.includes('jagdish')) return 'Om Jai Jagdish Hare';
    if (lower.includes('hanuman') && lower.includes('chalisa')) return 'Hanuman Chalisa';
    return clean;
  };

  const scoreAudioTrackMatch = (queryTokens: string[], title: string, artist: string): number => {
    if (queryTokens.length === 0) return 1;
    const hay = `${title} ${artist}`.toLowerCase();
    let hits = 0;
    for (const tok of queryTokens) {
      if (hay.includes(tok)) {
        hits += 2;
      } else if (tok.length >= 5 && hay.includes(tok.slice(0, tok.length - 1))) {
        hits += 1;
      }
    }
    return hits;
  };

  app.get('/api/audio/search', async (req, res) => {
    try {
      const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      if (!rawQ || rawQ.length > 160) {
        res.status(400).json({ error: 'Please enter a valid search query.' });
        return;
      }

      const cleaned = cleanAudioQuery(rawQ) || rawQ;
      const expanded = expandDevotionalQuery(cleaned);
      const searchTerm = cleaned.split(/\s+/).slice(0, 5).join(' ');
      const cacheKey = `${searchTerm.toLowerCase()}|${expanded.toLowerCase()}`;
      const cached = bgAudioSearchCache.get(cacheKey);
      if (cached && Date.now() - cached.ts < 5 * 60 * 1000) {
        res.json({ results: cached.results });
        return;
      }

      const queryTokens = Array.from(
        new Set(
          `${searchTerm} ${expanded}`
            .toLowerCase()
            .split(/\s+/)
            .filter((w) => w.length >= 3 && !['bhajan', 'aarti', 'stuti', 'full', 'hindi'].includes(w))
        )
      );

      const queryAudius = async (term: string): Promise<BackgroundAudioTrack[]> => {
        try {
          const r = await fetch(
            `https://discoveryprovider.audius.co/v1/tracks/search?query=${encodeURIComponent(term)}&limit=8`,
            { signal: AbortSignal.timeout(4500) }
          );
          if (!r.ok) return [];
          const json = (await r.json()) as {
            data?: Array<{
              id?: string;
              title?: string;
              duration?: number;
              user?: { name?: string };
              artwork?: { '150x150'?: string; '480x480'?: string };
            }>;
          };
          return (json.data ?? [])
            .filter((t) => typeof t.id === 'string' && typeof t.title === 'string' && t.title.trim())
            .map((t) => ({
              id: `audius-${t.id}`,
              title: (t.title ?? '').trim(),
              artist: t.user?.name?.trim() || 'Devotional Audio',
              durationSec: Number(t.duration || 0),
              streamUrl: `https://discoveryprovider.audius.co/v1/tracks/${encodeURIComponent(t.id!)}/stream`,
              source: 'audius' as const,
              artworkUrl: t.artwork?.['480x480'] || t.artwork?.['150x150'],
            }));
        } catch {
          return [];
        }
      };

      const queryArchive = async (term: string): Promise<BackgroundAudioTrack[]> => {
        try {
          const qExpr = `${term} AND mediatype:(audio)`;
          const r = await fetch(
            `https://archive.org/advancedsearch.php?q=${encodeURIComponent(qExpr)}&fl[]=identifier,title,creator&output=json&rows=6`,
            { signal: AbortSignal.timeout(4500) }
          );
          if (!r.ok) return [];
          const json = (await r.json()) as {
            response?: { docs?: Array<{ identifier?: string; title?: string; creator?: string | string[] }> };
          };
          const docs = (json.response?.docs ?? []).slice(0, 5);
          const resolved = await Promise.all(
            docs.map(async (doc): Promise<BackgroundAudioTrack | null> => {
              const id = typeof doc.identifier === 'string' ? doc.identifier : '';
              if (!id) return null;
              try {
                const metaRes = await fetch(`https://archive.org/metadata/${encodeURIComponent(id)}`, {
                  signal: AbortSignal.timeout(3500),
                });
                if (!metaRes.ok) return null;
                const meta = (await metaRes.json()) as {
                  files?: Array<{ name?: string; format?: string; length?: string }>;
                };
                const mp3 = (meta.files ?? []).find(
                  (f) => typeof f.name === 'string' && f.name.toLowerCase().endsWith('.mp3')
                );
                if (!mp3?.name) return null;
                const rawCreator = Array.isArray(doc.creator) ? doc.creator[0] : doc.creator;
                const lengthNum = Number(mp3.length || 0);
                return {
                  id: `archive-${id}`,
                  title: (doc.title || id).trim(),
                  artist: typeof rawCreator === 'string' && rawCreator.trim() ? rawCreator.trim() : 'Internet Archive',
                  durationSec: Number.isFinite(lengthNum) ? Math.round(lengthNum) : 0,
                  streamUrl: `https://archive.org/download/${encodeURIComponent(id)}/${encodeURIComponent(mp3.name)}`,
                  source: 'archive' as const,
                };
              } catch {
                return null;
              }
            })
          );
          return resolved.filter((x): x is BackgroundAudioTrack => Boolean(x));
        } catch {
          return [];
        }
      };

      const searches: Array<Promise<BackgroundAudioTrack[]>> = [
        queryAudius(searchTerm),
        queryArchive(searchTerm),
      ];
      if (expanded.toLowerCase() !== searchTerm.toLowerCase()) {
        searches.push(queryAudius(expanded), queryArchive(expanded));
      }

      const batches = await Promise.all(searches);
      const dedup = new Map<string, BackgroundAudioTrack>();
      for (const list of batches) {
        for (const item of list) {
          if (!dedup.has(item.id)) dedup.set(item.id, item);
        }
      }

      const scored = Array.from(dedup.values())
        .map((track) => ({
          track,
          score: scoreAudioTrackMatch(queryTokens, track.title, track.artist),
        }))
        .filter((entry) => queryTokens.length === 0 || entry.score >= 2)
        .sort((a, b) => b.score - a.score);

      const results = scored.map((s) => s.track).slice(0, 12);

      if (bgAudioSearchCache.size >= 60) {
        const oldestKey = bgAudioSearchCache.keys().next().value;
        if (oldestKey) bgAudioSearchCache.delete(oldestKey);
      }
      bgAudioSearchCache.set(cacheKey, { ts: Date.now(), results });
      res.json({ results });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to search audio streams right now.';
      res.status(502).json({ error: msg });
    }
  });

  if (!IS_PROD) {
    process.env.DISABLE_HMR = 'true';
    // Prevent @vite/client from opening a failing HMR WebSocket to port 24678
    // in single-port preview environments while preserving live CSS injection.
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send(`
const sheets = new Map();
export function updateStyle(id, content) {
  let style = sheets.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    document.head.appendChild(style);
    sheets.set(id, style);
  }
  style.textContent = content;
}
export function removeStyle(id) {
  const style = sheets.get(id);
  if (style) {
    style.remove();
    sheets.delete(id);
  }
}
export function injectQuery(url, queryToInject) {
  return url;
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    decline() {},
    on() {},
    off() {},
    send() {},
  };
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Sanatan Katha by RK server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
