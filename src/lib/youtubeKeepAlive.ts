/**
 * Keeps the browser media session & audio focus alive while YouTube plays in
 * background tabs or when the mobile screen turns off.
 *
 * Plays an in-memory silent PCM WAV loop via a real <audio> element unlocked
 * inside the user's tap/click gesture so Chromium/Safari maintain active audio
 * focus and MediaSession lock-screen controls stay responsive.
 */

function createSilentWavDataUrl(): string {
  // 1 second of 8000 Hz, 16-bit mono silence (16000 PCM bytes + 44-byte RIFF header)
  const sampleRate = 8000;
  const numSamples = sampleRate;
  const dataSize = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);
  // PCM samples remain 0 (pure silence)

  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `data:audio/wav;base64,${btoa(binary)}`;
}

class YouTubeKeepAliveEngine {
  private audio: HTMLAudioElement | null = null;
  private dataUrl: string | null = null;
  private active = false;

  private ensureAudio(): HTMLAudioElement | null {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
    if (!this.audio) {
      this.dataUrl = createSilentWavDataUrl();
      const el = new Audio(this.dataUrl);
      el.loop = true;
      el.preload = 'auto';
      el.volume = 0.01; // Near-zero volume so it keeps audio focus without audible output
      el.setAttribute('playsinline', '');
      this.audio = el;
    }
    return this.audio;
  }

  public unlock(): void {
    const el = this.ensureAudio();
    if (!el || this.active) return;
    // Play and immediately keep silent loop ready inside gesture so later async start() succeeds
    el.play()
      .then(() => {
        if (!this.active) {
          el.pause();
        }
      })
      .catch(() => {
        // ignore
      });
  }

  public start(): void {
    const el = this.ensureAudio();
    if (!el) return;
    this.active = true;
    if (el.paused) {
      el.play().catch(() => {
        // Ignore autoplay rejection if triggered outside gesture
      });
    }
  }

  public stop(): void {
    this.active = false;
    if (this.audio && !this.audio.paused) {
      this.audio.pause();
    }
  }

  public isRunning(): boolean {
    return this.active && Boolean(this.audio && !this.audio.paused);
  }
}

export const youtubeKeepAlive = new YouTubeKeepAliveEngine();
