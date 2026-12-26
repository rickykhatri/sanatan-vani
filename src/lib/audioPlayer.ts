/**
 * Web Audio API playback engine for Sanatan Katha by RK.
 *
 * Why Web Audio API instead of a detached HTMLAudioElement?
 * 1. Unlocking AudioContext synchronously inside a click/tap handler guarantees
 *    audio plays on Android Chrome, iOS Safari, and sandboxed iframes even
 *    after an async fetch('/api/tts') that takes several seconds.
 * 2. Avoids blob: URL MIME/CSP issues and trailing-chunk quirks (e.g. C2PA)
 *    in mobile WebViews by parsing WAV PCM directly when needed.
 */

import { getSilentWavDataUrl, unlockAudioElement } from './youtubeKeepAlive';

export interface AudioPlayerCallbacks {
  onTimeUpdate: (currentTime: number) => void;
  onDurationChange: (duration: number) => void;
  onPlayingChange: (playing: boolean) => void;
  onEnded: () => void;
}

function parseWavToAudioBuffer(
  ctx: AudioContext,
  arrayBuffer: ArrayBuffer
): AudioBuffer | null {
  try {
    const view = new DataView(arrayBuffer);
    if (view.byteLength < 44) return null;

    const readTag = (offset: number) =>
      String.fromCharCode(
        view.getUint8(offset),
        view.getUint8(offset + 1),
        view.getUint8(offset + 2),
        view.getUint8(offset + 3)
      );

    if (readTag(0) !== 'RIFF' || readTag(8) !== 'WAVE') {
      return null;
    }

    let offset = 12;
    let audioFormat = 1;
    let numChannels = 1;
    let sampleRate = 24000;
    let bitsPerSample = 16;
    let dataOffset = -1;
    let dataSize = 0;

    while (offset + 8 <= view.byteLength) {
      const chunkId = readTag(offset);
      const chunkSize = view.getUint32(offset + 4, true);
      const bodyStart = offset + 8;

      if (chunkId === 'fmt ' && chunkSize >= 16 && bodyStart + 16 <= view.byteLength) {
        audioFormat = view.getUint16(bodyStart, true);
        numChannels = view.getUint16(bodyStart + 2, true);
        sampleRate = view.getUint32(bodyStart + 4, true);
        bitsPerSample = view.getUint16(bodyStart + 14, true);
      } else if (chunkId === 'data') {
        dataOffset = bodyStart;
        dataSize = Math.min(chunkSize, view.byteLength - bodyStart);
        break;
      }

      offset = bodyStart + chunkSize + (chunkSize % 2);
    }

    if (dataOffset < 0 || dataSize <= 0 || numChannels <= 0 || sampleRate <= 0) {
      return null;
    }

    // Standard 16-bit signed linear PCM
    if (audioFormat === 1 && bitsPerSample === 16) {
      const bytesPerFrame = numChannels * 2;
      const frameCount = Math.floor(dataSize / bytesPerFrame);
      const audioBuffer = ctx.createBuffer(numChannels, frameCount, sampleRate);

      for (let ch = 0; ch < numChannels; ch++) {
        const channelData = audioBuffer.getChannelData(ch);
        for (let i = 0; i < frameCount; i++) {
          const sampleOffset = dataOffset + (i * numChannels + ch) * 2;
          channelData[i] = view.getInt16(sampleOffset, true) / 32768;
        }
      }
      return audioBuffer;
    }

    // 32-bit float PCM
    if (audioFormat === 3 && bitsPerSample === 32) {
      const bytesPerFrame = numChannels * 4;
      const frameCount = Math.floor(dataSize / bytesPerFrame);
      const audioBuffer = ctx.createBuffer(numChannels, frameCount, sampleRate);

      for (let ch = 0; ch < numChannels; ch++) {
        const channelData = audioBuffer.getChannelData(ch);
        for (let i = 0; i < frameCount; i++) {
          const sampleOffset = dataOffset + (i * numChannels + ch) * 4;
          channelData[i] = view.getFloat32(sampleOffset, true);
        }
      }
      return audioBuffer;
    }

    return null;
  } catch {
    return null;
  }
}

export class RamayanAudioPlayer {
  private ctx: AudioContext | null = null;
  private gainNode: GainNode | null = null;
  private source: AudioBufferSourceNode | null = null;
  private buffer: AudioBuffer | null = null;

  private isPlaying = false;
  private volume = 0.85;
  private playbackRate = 1;
  private offsetSec = 0;
  private startedAtCtxTime = 0;
  private loadedKey: string | null = null;
  private tickTimer: number | null = null;
  private callbacks: AudioPlayerCallbacks;

  // Fallback HTMLAudioElement if AudioContext cannot be created or for native MP3 playback
  private fallbackAudio: HTMLAudioElement | null = null;
  private fallbackUrl: string | null = null;
  private usingFallback = false;

  // Dedicated background keep-alive <audio> so mobile Safari/Chrome don't suspend AudioContext
  private keepAliveEl: HTMLAudioElement | null = null;
  private visibilityListener: (() => void) | null = null;

  constructor(callbacks: AudioPlayerCallbacks) {
    this.callbacks = callbacks;
    if (typeof document !== 'undefined') {
      this.visibilityListener = () => {
        if (this.isPlaying && !this.usingFallback && this.ctx && this.ctx.state !== 'running') {
          this.ctx.resume().catch(() => {});
        }
      };
      document.addEventListener('visibilitychange', this.visibilityListener);
    }
  }

  private ensureKeepAlive(): HTMLAudioElement | null {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
    if (!this.keepAliveEl) {
      const el = new Audio(getSilentWavDataUrl());
      el.loop = true;
      el.preload = 'auto';
      el.volume = 0.01;
      el.setAttribute('playsinline', '');
      this.keepAliveEl = el;
    }
    return this.keepAliveEl;
  }

  private startKeepAlive(): void {
    const el = this.ensureKeepAlive();
    if (el && el.paused) {
      el.play().catch(() => {});
    }
  }

  private stopKeepAlive(): void {
    if (this.keepAliveEl && !this.keepAliveEl.paused) {
      this.keepAliveEl.pause();
    }
  }

  private ensureFallbackAudio(): HTMLAudioElement {
    if (!this.fallbackAudio) {
      const el = new Audio();
      el.setAttribute('playsinline', '');
      el.addEventListener('timeupdate', () => this.callbacks.onTimeUpdate(el.currentTime));
      el.addEventListener('loadedmetadata', () => {
        if (Number.isFinite(el.duration) && el.duration > 0) {
          this.callbacks.onDurationChange(el.duration);
        }
      });
      el.addEventListener('play', () => {
        this.isPlaying = true;
        this.callbacks.onPlayingChange(true);
      });
      el.addEventListener('pause', () => {
        this.isPlaying = false;
        this.callbacks.onPlayingChange(false);
      });
      el.addEventListener('ended', () => {
        this.isPlaying = false;
        this.callbacks.onPlayingChange(false);
        this.callbacks.onEnded();
      });
      this.fallbackAudio = el;
    }
    return this.fallbackAudio;
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.ctx.addEventListener?.('statechange', () => {
        if (this.isPlaying && !this.usingFallback && this.ctx && this.ctx.state !== 'running') {
          this.ctx.resume().catch(() => {});
        }
      });
      this.gainNode = this.ctx.createGain();
      this.gainNode.gain.value = this.volume;
      this.gainNode.connect(this.ctx.destination);
    }
    return this.ctx;
  }

  /**
   * Call synchronously inside click/tap handlers to unlock browser autoplay.
   */
  public unlock(): void {
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    if (ctx && ctx.state === 'running') {
      // Play a 1-sample silent buffer to guarantee unlock on iOS Safari / Android WebView
      try {
        const silent = ctx.createBuffer(1, 1, ctx.sampleRate);
        const src = ctx.createBufferSource();
        src.buffer = silent;
        src.connect(ctx.destination);
        src.start(0);
      } catch {
        // ignore
      }
    }
    // Synchronously unlock both HTMLAudioElements inside user gesture
    unlockAudioElement(this.ensureKeepAlive());
    unlockAudioElement(this.ensureFallbackAudio());
  }

  public getLoadedKey(): string | null {
    return this.loadedKey;
  }

  public hasLoadedAudio(): boolean {
    return Boolean(this.buffer || (this.usingFallback && this.fallbackAudio?.src));
  }

  public getCurrentTime(): number {
    if (this.usingFallback && this.fallbackAudio) {
      return this.fallbackAudio.currentTime;
    }
    if (!this.buffer) return 0;
    if (!this.isPlaying || !this.ctx) {
      return Math.min(this.offsetSec, this.buffer.duration);
    }
    const elapsed = (this.ctx.currentTime - this.startedAtCtxTime) * this.playbackRate;
    return Math.min(this.buffer.duration, Math.max(0, this.offsetSec + elapsed));
  }

  public getDuration(): number {
    if (this.usingFallback && this.fallbackAudio) {
      return Number.isFinite(this.fallbackAudio.duration) ? this.fallbackAudio.duration : 0;
    }
    return this.buffer?.duration ?? 0;
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.gainNode && this.ctx) {
      this.gainNode.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02);
    }
    if (this.fallbackAudio) {
      this.fallbackAudio.volume = this.volume;
    }
  }

  public setPlaybackRate(rate: number): void {
    const safeRate = Math.max(0.5, Math.min(2, rate));
    if (this.isPlaying && this.source && this.ctx) {
      // Snapshot current offset before changing rate so timer stays exact
      this.offsetSec = this.getCurrentTime();
      this.startedAtCtxTime = this.ctx.currentTime;
      this.source.playbackRate.setValueAtTime(safeRate, this.ctx.currentTime);
    }
    this.playbackRate = safeRate;
    if (this.fallbackAudio) {
      this.fallbackAudio.playbackRate = safeRate;
    }
  }

  public async loadAndPlayBlob(blob: Blob, key: string): Promise<void> {
    this.stopSourceOnly();
    this.offsetSec = 0;
    this.loadedKey = key;

    // For standard MP3 files, prefer native HTMLAudioElement first for rock-solid OS background playback
    const isMp3 = blob.type.includes('mpeg') || blob.type.includes('mp3');
    if (isMp3) {
      try {
        this.stopKeepAlive();
        this.usingFallback = true;
        this.buffer = null;
        const el = this.ensureFallbackAudio();
        if (this.fallbackUrl) {
          URL.revokeObjectURL(this.fallbackUrl);
        }
        const url = URL.createObjectURL(blob);
        this.fallbackUrl = url;
        el.src = url;
        el.volume = this.volume;
        el.playbackRate = this.playbackRate;
        await el.play();
        return;
      } catch {
        // Fall through to Web Audio decoding if HTMLAudioElement fails
        this.usingFallback = false;
      }
    }

    const ctx = this.ensureContext();
    if (ctx) {
      if (ctx.state === 'suspended') {
        try {
          await ctx.resume();
        } catch {
          // continue and try decoding anyway
        }
      }

      const arrayBuffer = await blob.arrayBuffer();
      let decoded: AudioBuffer | null = null;

      // Prefer deterministic WAV PCM parsing first (handles trailing C2PA chunks reliably)
      decoded = parseWavToAudioBuffer(ctx, arrayBuffer);

      if (!decoded) {
        try {
          // decodeAudioData detaches the buffer, so pass a copy
          decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
        } catch {
          decoded = null;
        }
      }

      if (decoded) {
        this.usingFallback = false;
        this.buffer = decoded;
        this.callbacks.onDurationChange(decoded.duration);
        this.callbacks.onTimeUpdate(0);
        this.startBufferFrom(0);
        return;
      }
    }

    // Fallback to HTMLAudioElement if Web Audio failed or unavailable
    this.stopKeepAlive();
    this.usingFallback = true;
    this.buffer = null;
    const el = this.ensureFallbackAudio();

    if (this.fallbackUrl) {
      URL.revokeObjectURL(this.fallbackUrl);
    }
    const url = URL.createObjectURL(blob);
    this.fallbackUrl = url;
    el.src = url;
    el.volume = this.volume;
    el.playbackRate = this.playbackRate;
    await el.play();
  }

  public resume(): void {
    if (this.usingFallback && this.fallbackAudio) {
      this.fallbackAudio.play().catch(() => {});
      return;
    }
    if (!this.buffer || this.isPlaying) return;
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    if (this.offsetSec >= this.buffer.duration - 0.05) {
      this.offsetSec = 0;
    }
    this.startBufferFrom(this.offsetSec);
  }

  public pause(): void {
    if (this.usingFallback && this.fallbackAudio) {
      this.fallbackAudio.pause();
      return;
    }
    if (!this.isPlaying) return;
    this.offsetSec = this.getCurrentTime();
    this.stopSourceOnly();
    this.stopKeepAlive();
    this.isPlaying = false;
    this.callbacks.onPlayingChange(false);
    this.callbacks.onTimeUpdate(this.offsetSec);
  }

  public seek(targetSec: number): void {
    if (this.usingFallback && this.fallbackAudio) {
      const maxD = Number.isFinite(this.fallbackAudio.duration) ? this.fallbackAudio.duration : 0;
      const clamped = Math.max(0, Math.min(maxD, targetSec));
      this.fallbackAudio.currentTime = clamped;
      this.callbacks.onTimeUpdate(clamped);
      return;
    }
    if (!this.buffer) return;
    const clamped = Math.max(0, Math.min(this.buffer.duration, targetSec));
    this.offsetSec = clamped;
    this.callbacks.onTimeUpdate(clamped);
    if (this.isPlaying) {
      this.stopSourceOnly();
      this.startBufferFrom(clamped);
    }
  }

  public stop(): void {
    this.stopSourceOnly();
    this.stopKeepAlive();
    if (this.fallbackAudio) {
      this.fallbackAudio.pause();
      this.fallbackAudio.currentTime = 0;
    }
    this.isPlaying = false;
    this.offsetSec = 0;
    this.callbacks.onPlayingChange(false);
    this.callbacks.onTimeUpdate(0);
  }

  public destroy(): void {
    this.stop();
    if (this.visibilityListener && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.visibilityListener);
      this.visibilityListener = null;
    }
    if (this.keepAliveEl) {
      this.keepAliveEl.pause();
      this.keepAliveEl.removeAttribute('src');
      this.keepAliveEl = null;
    }
    if (this.fallbackUrl) {
      URL.revokeObjectURL(this.fallbackUrl);
      this.fallbackUrl = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }

  private startBufferFrom(offset: number): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.buffer || !this.gainNode) return;

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const src = ctx.createBufferSource();
    src.buffer = this.buffer;
    src.playbackRate.value = this.playbackRate;
    src.connect(this.gainNode);

    const safeOffset = Math.max(0, Math.min(this.buffer.duration - 0.01, offset));
    this.offsetSec = safeOffset;
    this.startedAtCtxTime = ctx.currentTime;
    this.source = src;
    this.isPlaying = true;
    this.startKeepAlive();
    this.callbacks.onPlayingChange(true);

    src.onended = () => {
      if (this.source !== src) return;
      this.source = null;
      this.clearTickTimer();
      this.stopKeepAlive();
      this.isPlaying = false;
      this.offsetSec = 0;
      this.callbacks.onPlayingChange(false);
      this.callbacks.onTimeUpdate(this.buffer?.duration ?? 0);
      this.callbacks.onEnded();
    };

    src.start(0, safeOffset);
    this.startTickTimer();
  }

  private stopSourceOnly(): void {
    this.clearTickTimer();
    if (this.source) {
      const s = this.source;
      this.source = null;
      s.onended = null;
      try {
        s.stop();
        s.disconnect();
      } catch {
        // already stopped
      }
    }
  }

  private startTickTimer(): void {
    this.clearTickTimer();
    this.tickTimer = window.setInterval(() => {
      if (!this.isPlaying) return;
      this.callbacks.onTimeUpdate(this.getCurrentTime());
    }, 200);
  }

  private clearTickTimer(): void {
    if (this.tickTimer !== null) {
      window.clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
  }
}
