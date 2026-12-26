import React, { useEffect, useState } from 'react';
import {
  Bell,
  Bookmark,
  BookmarkCheck,
  Check,
  Download,
  Loader2,
  Moon,
  Music,
  Pause,
  Play,
  Power,
  Repeat,
  Repeat1,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { COVER_EMBLEM, formatTime, getGranthById, getKandaById } from '../data/ramayanCatalog';
import { getRagaMeta, pickRagaForTrack, PlaybackStyle } from '../lib/bhajanMusicEngine';
import { RamayanTrack, RepeatMode } from '../types';

interface BoltiDeviceProps {
  track: RamayanTrack;
  nextTrack?: RamayanTrack;
  allTracks?: RamayanTrack[];
  isPoweredOn: boolean;
  isPlaying: boolean;
  isLoadingAudio: boolean;
  audioSource: 'offline' | 'network' | 'speech' | null;
  errorMessage: string | null;
  currentTime: number;
  duration: number;
  volume: number;
  playbackRate: number;
  playbackStyle: PlaybackStyle;
  repeatMode: RepeatMode;
  sleepMinutesLeft: number | null;
  tanpuraOn: boolean;
  isSavedOffline: boolean;
  isDownloading: boolean;
  isBookmarked: boolean;
  totalTracks: number;
  onTogglePower: () => void;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (time: number) => void;
  onJumpSeconds: (delta: number) => void;
  onVolumeChange: (val: number) => void;
  onSpeedChange: (rate: number) => void;
  onPlaybackStyleChange: (style: PlaybackStyle) => void;
  onCycleRepeat: () => void;
  onCycleSleep: () => void;
  onToggleTanpura: () => void;
  onRingBell: () => void;
  onToggleBookmark: () => void;
  onSaveOffline: () => void;
  onKeypadJump: (trackNumber: number) => void;
  onKeyClickSound: () => void;
  onUseBrowserSpeech: () => void;
}

const SPEED_OPTIONS = [0.75, 1, 1.25];
const DIAL_RING_RADIUS = 88;
const DIAL_RING_CIRCUMFERENCE = 2 * Math.PI * DIAL_RING_RADIUS;

function triggerHaptic(ms = 8) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  } catch {
    // ignore unsupported vibration API
  }
}

export const BoltiDevice: React.FC<BoltiDeviceProps> = ({
  track,
  nextTrack,
  allTracks,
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
  isSavedOffline,
  isDownloading,
  isBookmarked,
  totalTracks,
  onTogglePower,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onJumpSeconds,
  onVolumeChange,
  onSpeedChange,
  onPlaybackStyleChange,
  onCycleRepeat,
  onCycleSleep,
  onToggleTanpura,
  onRingBell,
  onToggleBookmark,
  onSaveOffline,
  onKeypadJump,
  onKeyClickSound,
  onUseBrowserSpeech,
}) => {
  const [keypadBuffer, setKeypadBuffer] = useState('');
  const [keypadFeedback, setKeypadFeedback] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);
  const [bellRippleKey, setBellRippleKey] = useState(0);

  const kanda = getKandaById(track.kanda);
  const granth = getGranthById(kanda.granth);
  const raga = getRagaMeta(pickRagaForTrack(track.id, track.verseType));
  const displayDuration = duration > 0 ? duration : track.durationSec;
  const progressRatio = isPoweredOn
    ? Math.max(0, Math.min(1, displayDuration > 0 ? currentTime / displayDuration : 0))
    : 0;
  const ringOffset = DIAL_RING_CIRCUMFERENCE * (1 - progressRatio);
  const progressPct = `${Math.round(progressRatio * 1000) / 10}%`;
  const volumePct = `${Math.round(volume * 100)}%`;

  // Live preview of typed keypad track number inside the LCD screen
  const keypadPreviewTrack = (() => {
    if (!keypadBuffer || !allTracks) return null;
    const num = parseInt(keypadBuffer, 10);
    if (Number.isNaN(num) || num < 1 || num > totalTracks) return null;
    return allTracks.find((t) => t.number === num) ?? null;
  })();

  // Auto-submit keypad after 2 digits
  useEffect(() => {
    if (keypadBuffer.length === 2) {
      const timer = setTimeout(() => {
        submitKeypad(keypadBuffer);
      }, 360);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [keypadBuffer]);

  useEffect(() => {
    if (!keypadFeedback) return undefined;
    const timer = setTimeout(() => setKeypadFeedback(null), 1600);
    return () => clearTimeout(timer);
  }, [keypadFeedback]);

  const submitKeypad = (raw: string) => {
    const num = parseInt(raw, 10);
    if (!Number.isNaN(num) && num >= 1 && num <= totalTracks) {
      onKeypadJump(num);
      setKeypadFeedback(`CH ${num.toString().padStart(2, '0')}`);
    } else {
      setKeypadFeedback(`01–${totalTracks.toString().padStart(2, '0')}`);
    }
    setKeypadBuffer('');
  };

  const handleDigit = (digit: string) => {
    if (!isPoweredOn) return;
    triggerHaptic(8);
    onKeyClickSound();
    setKeypadBuffer((prev) => (prev.length >= 2 ? digit : `${prev}${digit}`));
  };

  const handleClear = () => {
    if (!isPoweredOn) return;
    triggerHaptic(6);
    onKeyClickSound();
    setKeypadBuffer('');
    setKeypadFeedback(null);
  };

  const handleGo = () => {
    if (!isPoweredOn) return;
    triggerHaptic(10);
    onKeyClickSound();
    if (keypadBuffer.length > 0) {
      submitKeypad(keypadBuffer);
    } else {
      onTogglePlay();
    }
  };

  const cycleSpeed = () => {
    triggerHaptic(6);
    onKeyClickSound();
    const idx = SPEED_OPTIONS.indexOf(playbackRate);
    const next = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    onSpeedChange(next);
  };

  const triggerBellWithRipple = () => {
    if (!isPoweredOn) return;
    triggerHaptic(14);
    setBellRippleKey((k) => k + 1);
    onRingBell();
  };

  return (
    <div className="lacquer-body relative w-full rounded-[32px] border p-5 sm:p-6">
      {/* Hairline inner inlay */}
      <div
        className="pointer-events-none absolute inset-[8px] rounded-[24px] border opacity-75"
        style={{ borderColor: 'var(--sv-device-trim)' }}
      />

      {/* Top hardware strip: Power & Brand Emblem */}
      <div
        className="relative flex items-center justify-between gap-3 pb-4 border-b"
        style={{ borderColor: 'var(--sv-device-trim)' }}
      >
        <div className="min-w-0">
          <div className="font-display text-base sm:text-[17px] font-semibold tracking-[0.14em] text-[var(--sv-gold)] truncate">
            SANATAN VANI
          </div>
          <div className="mt-0.5 text-[11px] text-[var(--sv-device-muted)] tracking-wide truncate opacity-85">
            Ramayan · Bhagwat · Mahabharat · Shiv · Bhajan
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            triggerHaptic(10);
            onKeyClickSound();
            onTogglePower();
          }}
          aria-label={isPoweredOn ? 'Turn device standby' : 'Power on device'}
          className="hw-key min-h-[42px] min-w-[42px] rounded-full border flex items-center justify-center cursor-pointer"
        >
          <Power
            className="w-4 h-4 transition-colors"
            style={{ color: isPoweredOn ? 'var(--sv-accent)' : 'var(--sv-device-muted)' }}
          />
        </button>
      </div>

      {/* Interactive Circular Speaker Grille, Precision Progress Arc & Diya Bell Dial */}
      <div className="relative flex flex-col items-center py-3 sm:py-4">
        <div className="relative w-36 h-36 sm:w-40 sm:h-40 flex items-center justify-center">
          {/* Outer SVG Playback Progress Ring */}
          <svg
            aria-hidden="true"
            viewBox="0 0 192 192"
            className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none"
          >
            <circle
              cx="96"
              cy="96"
              r={DIAL_RING_RADIUS}
              fill="none"
              stroke="var(--sv-device-trim)"
              strokeWidth="3"
            />
            <circle
              cx="96"
              cy="96"
              r={DIAL_RING_RADIUS}
              fill="none"
              stroke="var(--sv-accent)"
              strokeWidth="3"
              strokeLinecap="round"
              strokeDasharray={DIAL_RING_CIRCUMFERENCE}
              strokeDashoffset={ringOffset}
              className="sv-progress-ring"
              opacity={isPoweredOn ? 0.95 : 0.2}
            />
          </svg>

          <div className="relative w-[120px] h-[120px] sm:w-[134px] sm:h-[134px] rounded-full speaker-grille border-[3px] border-[var(--sv-device-border)] shadow-[inset_0_8px_20px_rgba(0,0,0,0.45),0_10px_22px_rgba(0,0,0,0.22)] flex items-center justify-center">
            {/* Active audio pulse ring */}
            {isPoweredOn && isPlaying && (
              <div className="speaker-pulse absolute inset-[-9px] rounded-full border-2 pointer-events-none" />
            )}

            {/* Bell tap expanding ripple ring */}
            {bellRippleKey > 0 && (
              <div
                key={bellRippleKey}
                className="sv-bell-ripple absolute inset-0 rounded-full border-2 pointer-events-none"
              />
            )}

            {/* Slowly rotating fine ornamental ring while playing */}
            <div
              className={`absolute inset-[7px] rounded-full border border-dashed border-[var(--sv-gold)]/28 pointer-events-none ${
                isPoweredOn && isPlaying ? 'sv-dial-spin' : ''
              }`}
            />

            {/* Concentric dial ring */}
            <div className="w-[84px] h-[84px] sm:w-[92px] sm:h-[92px] rounded-full border border-[var(--sv-device-border)] flex items-center justify-center bg-[var(--sv-grille-bg)]">
              <button
                type="button"
                onClick={triggerBellWithRipple}
                disabled={!isPoweredOn}
                title="Tap to ring temple bell (G)"
                aria-label="Tap emblem to ring temple bell"
                className="group relative w-[72px] h-[72px] sm:w-[78px] sm:h-[78px] rounded-full overflow-hidden border border-[var(--sv-accent)]/85 shadow-lg cursor-pointer active:scale-95 transition-transform disabled:cursor-default"
              >
                {!imgFailed ? (
                  <img
                    src={COVER_EMBLEM}
                    alt="Brass diya emblem — tap to ring temple bell"
                    referrerPolicy="no-referrer"
                    onError={() => setImgFailed(true)}
                    className={`w-full h-full object-cover transition-all duration-500 ${
                      isPoweredOn
                        ? 'opacity-100 scale-100 group-hover:scale-105'
                        : 'opacity-35 grayscale'
                    }`}
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-[var(--sv-device-from)] to-[var(--sv-device-to)] flex items-center justify-center font-hindi text-2xl text-[var(--sv-gold)]">
                    ॐ
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                <div className="absolute bottom-1 inset-x-0 text-center font-mono text-[10px] font-medium tracking-wider text-[#FFF3D6] tabular-nums">
                  {track.code}/{totalTracks}
                </div>
              </button>
            </div>
          </div>
        </div>
        {isPoweredOn && (
          <span className="mt-2 text-[11px] text-[var(--sv-device-muted)] opacity-90 tabular-nums">
            Tap emblem for temple bell · {Math.round(progressRatio * 100)}% played
          </span>
        )}
      </div>

      {/* Backlit LCD Display with Live Equalizer Bars */}
      <div
        className={`relative rounded-xl p-3.5 sm:p-4 transition-all duration-300 ${
          isPoweredOn ? 'lcd-screen-active' : 'lcd-screen'
        }`}
        style={{ color: isPoweredOn ? 'var(--sv-lcd-text)' : 'var(--sv-lcd-muted)' }}
      >
        <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
          <span className="truncate">
            {isPoweredOn
              ? keypadBuffer
                ? `ENTER: ${keypadBuffer.padEnd(2, '_')}`
                : keypadFeedback
                  ? keypadFeedback
                  : `${track.code} · ${granth.shortLabel.toUpperCase()}`
              : 'STANDBY'}
          </span>
          <span className="flex items-center gap-2 shrink-0 text-[10px]" style={{ color: 'var(--sv-lcd-muted)' }}>
            {isPoweredOn && (
              <>
                {repeatMode === 'one' && <span>RPT-1</span>}
                {repeatMode === 'all' && <span>RPT-ALL</span>}
                {sleepMinutesLeft !== null && <span>SLP {sleepMinutesLeft}m</span>}
                {tanpuraOn && <span>TANPURA</span>}
                {playbackStyle === 'song' && <span>SONG</span>}
                {playbackStyle === 'melody' && <span>MELODY</span>}
                <span>
                  {playbackStyle === 'melody'
                    ? 'INSTR'
                    : isSavedOffline
                      ? 'OFFLINE'
                      : audioSource === 'speech'
                        ? 'VOICE'
                        : 'CLOUD'}
                </span>
              </>
            )}
          </span>
        </div>

        <div className="mt-2 min-h-[52px] flex items-center justify-between gap-3">
          {isPoweredOn ? (
            <>
              <div className="min-w-0 flex-1">
                {keypadBuffer && keypadPreviewTrack ? (
                  <>
                    <div className="font-hindi text-xl sm:text-[22px] leading-snug truncate">
                      {keypadPreviewTrack.titleHindi}
                    </div>
                    <div
                      className="mt-0.5 text-xs flex items-center gap-1.5 truncate"
                      style={{ color: 'var(--sv-accent)' }}
                    >
                      <span className="font-mono shrink-0">CH {keypadPreviewTrack.code}</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{keypadPreviewTrack.titleEnglish}</span>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="font-hindi text-xl sm:text-[22px] leading-snug truncate">
                      {track.titleHindi}
                    </div>
                    <div
                      className="mt-0.5 text-xs flex items-center gap-1.5 truncate"
                      style={{ color: 'var(--sv-lcd-muted)' }}
                    >
                      <span className="truncate">{track.titleEnglish}</span>
                      <span aria-hidden="true">·</span>
                      <span className="shrink-0">{track.verseType}</span>
                    </div>
                  </>
                )}
              </div>

              {/* Live Equalizer Bars */}
              <div
                aria-hidden="true"
                className={`flex items-end gap-[3px] h-7 shrink-0 ${
                  isPlaying ? 'sv-eq-playing' : ''
                }`}
              >
                {[0.38, 0.72, 0.95, 0.62, 0.44].map((h, idx) => (
                  <span
                    key={idx}
                    className="sv-eq-bar w-[3px] rounded-full"
                    style={{
                      height: '100%',
                      backgroundColor: isPlaying ? 'var(--sv-accent)' : 'var(--sv-lcd-muted)',
                      opacity: isPlaying ? 0.95 : 0.35,
                      transform: isPlaying ? undefined : `scaleY(${h * 0.38})`,
                    }}
                  />
                ))}
              </div>
            </>
          ) : (
            <div className="w-full flex items-center justify-center h-[52px] font-mono text-xs tracking-widest opacity-60">
              PRESS POWER TO BEGIN
            </div>
          )}
        </div>

        {/* Inline playback progress & scrub bar */}
        <div className="mt-3 space-y-1.5">
          <input
            type="range"
            min={0}
            max={Math.max(1, displayDuration)}
            step={0.5}
            value={isPoweredOn ? Math.min(currentTime, displayDuration) : 0}
            disabled={!isPoweredOn || audioSource === 'speech'}
            onChange={(e) => onSeek(Number(e.target.value))}
            aria-label="Seek audio position"
            style={{ '--sv-pct': progressPct } as React.CSSProperties}
            className="brass-slider w-full disabled:opacity-40"
          />
          <div
            className="flex items-center justify-between text-[11px] font-mono tabular-nums"
            style={{ color: 'var(--sv-lcd-muted)' }}
          >
            <span>{isPoweredOn ? formatTime(currentTime) : '--:--'}</span>
            <span className="truncate px-2 text-[10px]">
              {isLoadingAudio
                ? 'Preparing audio...'
                : errorMessage
                  ? 'Playback notice'
                  : isPlaying
                    ? playbackStyle === 'song'
                      ? `Playing song · ${raga.label}`
                      : playbackStyle === 'melody'
                        ? `Melody · ${raga.label}`
                        : 'Playing'
                    : isPoweredOn
                      ? 'Paused'
                      : ''}
            </span>
            <span>{isPoweredOn ? formatTime(displayDuration) : '--:--'}</span>
          </div>
        </div>
      </div>

      {/* Inline error / fallback notice visible directly on the Device view */}
      {isPoweredOn && errorMessage && (
        <div className="mt-3 rounded-xl border border-[var(--sv-notice-border)] bg-[var(--sv-notice-bg)] px-3 py-2.5 flex items-center justify-between gap-2.5">
          <p className="text-[11px] text-[var(--sv-notice-text)] leading-snug line-clamp-2">
            {errorMessage}
          </p>
          <button
            type="button"
            onClick={() => {
              onKeyClickSound();
              onUseBrowserSpeech();
            }}
            className="min-h-[34px] px-2.5 rounded-lg border border-[var(--sv-border-strong)] bg-[var(--sv-surface-alt)] text-[10px] font-semibold text-[var(--sv-text-strong)] hover:bg-[var(--sv-surface-hover)] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Device Voice
          </button>
        </div>
      )}

      {/* Primary Transport Controls */}
      <div className="mt-4 grid grid-cols-5 items-center gap-2">
        <button
          type="button"
          onClick={() => {
            onKeyClickSound();
            onJumpSeconds(-10);
          }}
          disabled={!isPoweredOn}
          aria-label="Rewind 10 seconds"
          className="hw-key min-h-[48px] rounded-xl border flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium disabled:opacity-40 cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
          <span className="tabular-nums">-10s</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onKeyClickSound();
            onPrev();
          }}
          disabled={!isPoweredOn}
          aria-label="Previous track"
          className="hw-key min-h-[48px] rounded-xl border flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium disabled:opacity-40 cursor-pointer"
        >
          <SkipBack className="w-4 h-4" />
          <span>Prev</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onKeyClickSound();
            onTogglePlay();
          }}
          disabled={!isPoweredOn}
          aria-label={isPlaying ? 'Pause recitation' : 'Play recitation'}
          className="hw-key-brass min-h-[54px] rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold disabled:opacity-45 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sv-gold)]"
        >
          {isLoadingAudio ? (
            <Loader2 className="w-5 h-5 animate-spin" />
          ) : isPlaying ? (
            <Pause className="w-5 h-5 fill-current" />
          ) : (
            <Play className="w-5 h-5 fill-current ml-0.5" />
          )}
          <span>{isPlaying ? 'Pause' : 'Play'}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onKeyClickSound();
            onNext();
          }}
          disabled={!isPoweredOn}
          aria-label="Next track"
          className="hw-key min-h-[48px] rounded-xl border flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium disabled:opacity-40 cursor-pointer"
        >
          <SkipForward className="w-4 h-4" />
          <span>Next</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onKeyClickSound();
            onJumpSeconds(10);
          }}
          disabled={!isPoweredOn}
          aria-label="Forward 10 seconds"
          className="hw-key min-h-[48px] rounded-xl border flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium disabled:opacity-40 cursor-pointer"
        >
          <RotateCw className="w-4 h-4" />
          <span className="tabular-nums">+10s</span>
        </button>
      </div>

      {/* Hardware Feature Row */}
      <div className="mt-4 grid grid-cols-5 gap-2">
        <button
          type="button"
          onClick={() => {
            onKeyClickSound();
            onCycleRepeat();
          }}
          disabled={!isPoweredOn}
          title="Repeat mode"
          className={`hw-key min-h-[44px] rounded-lg border flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium disabled:opacity-40 cursor-pointer ${
            repeatMode !== 'off' ? 'ring-1 ring-[var(--sv-accent)]' : ''
          }`}
          style={repeatMode !== 'off' ? { color: 'var(--sv-accent)' } : undefined}
        >
          {repeatMode === 'one' ? (
            <Repeat1 className="w-4 h-4" />
          ) : (
            <Repeat className="w-4 h-4" />
          )}
          <span>{repeatMode === 'off' ? 'Loop' : repeatMode === 'one' ? 'One' : 'All'}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onKeyClickSound();
            onCycleSleep();
          }}
          disabled={!isPoweredOn}
          title="Sleep timer"
          className={`hw-key min-h-[44px] rounded-lg border flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium disabled:opacity-40 cursor-pointer ${
            sleepMinutesLeft !== null ? 'ring-1 ring-[var(--sv-accent)]' : ''
          }`}
          style={sleepMinutesLeft !== null ? { color: 'var(--sv-accent)' } : undefined}
        >
          <Moon className="w-4 h-4" />
          <span className="tabular-nums">{sleepMinutesLeft !== null ? `${sleepMinutesLeft}m` : 'Sleep'}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onKeyClickSound();
            onToggleTanpura();
          }}
          disabled={!isPoweredOn}
          title="Toggle ambient tanpura drone"
          className={`hw-key min-h-[44px] rounded-lg border flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium disabled:opacity-40 cursor-pointer ${
            tanpuraOn ? 'ring-1 ring-[var(--sv-accent)]' : ''
          }`}
          style={tanpuraOn ? { color: 'var(--sv-accent)' } : undefined}
        >
          <Bell className="w-4 h-4" />
          <span>Drone</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onKeyClickSound();
            onToggleBookmark();
          }}
          disabled={!isPoweredOn}
          title="Bookmark verse"
          className={`hw-key min-h-[44px] rounded-lg border flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium disabled:opacity-40 cursor-pointer ${
            isBookmarked ? 'ring-1 ring-[var(--sv-accent)]' : ''
          }`}
          style={isBookmarked ? { color: 'var(--sv-accent)' } : undefined}
        >
          {isBookmarked ? <BookmarkCheck className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
          <span>Mark</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onKeyClickSound();
            if (isSavedOffline) {
              triggerBellWithRipple();
            } else {
              onSaveOffline();
            }
          }}
          disabled={!isPoweredOn || isDownloading}
          title={isSavedOffline ? 'Saved offline — tap to ring bell' : 'Save track offline'}
          className={`hw-key min-h-[44px] rounded-lg border flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium disabled:opacity-40 cursor-pointer ${
            isSavedOffline ? 'ring-1 ring-[var(--sv-success-border)]' : ''
          }`}
          style={isSavedOffline ? { color: 'var(--sv-success)' } : undefined}
        >
          {isDownloading ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : isSavedOffline ? (
            <Check className="w-4 h-4" />
          ) : (
            <Download className="w-4 h-4" />
          )}
          <span>{isSavedOffline ? 'Saved' : 'Save'}</span>
        </button>
      </div>

      {/* Bhajan Song Mode Bar */}
      <div className="mt-3.5 rounded-xl px-3 py-2 flex items-center justify-between gap-2 bg-[var(--sv-surface)]/55 border border-[var(--sv-device-border)]">
        <div className="flex items-center gap-1.5 min-w-0 text-[11px] text-[var(--sv-device-muted)]">
          <Music className="w-3.5 h-3.5 shrink-0 text-[var(--sv-gold)]" />
          <span className="truncate font-medium">{playbackStyle === 'recite' ? 'Style' : raga.label}</span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {(
            [
              { id: 'recite', label: 'Recite' },
              { id: 'song', label: 'Song' },
              { id: 'melody', label: 'Melody' },
            ] as const
          ).map((mode) => (
            <button
              key={mode.id}
              type="button"
              disabled={!isPoweredOn}
              onClick={() => {
                onKeyClickSound();
                onPlaybackStyleChange(mode.id);
              }}
              className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-40 ${
                playbackStyle === mode.id
                  ? 'bg-[var(--sv-accent)] text-[var(--sv-accent-ink)] font-semibold'
                  : 'text-[var(--sv-device-muted)] hover:text-[var(--sv-device-ink)] hover:bg-[var(--sv-surface-hover)]/65'
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>
      </div>

      {/* Physical Numeric Keypad (0-9 track jump) */}
      <div className="mt-5 pt-4 border-t" style={{ borderColor: 'var(--sv-device-trim)' }}>
        <div className="flex items-center justify-between mb-2.5 text-[11px] text-[var(--sv-device-muted)]">
          <span>Track keypad</span>
          <span className="font-mono tabular-nums text-[var(--sv-gold)]">
            Enter 01–{totalTracks.toString().padStart(2, '0')}
          </span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
            <button
              key={digit}
              type="button"
              onClick={() => handleDigit(digit)}
              disabled={!isPoweredOn}
              className="hw-key min-h-[44px] rounded-lg border font-mono text-sm font-semibold tabular-nums disabled:opacity-40 cursor-pointer"
            >
              {digit}
            </button>
          ))}
          <button
            type="button"
            onClick={handleClear}
            disabled={!isPoweredOn}
            className="hw-key min-h-[44px] rounded-lg border font-mono text-xs font-semibold opacity-85 disabled:opacity-40 cursor-pointer"
          >
            CLR
          </button>
          <button
            type="button"
            onClick={() => handleDigit('0')}
            disabled={!isPoweredOn}
            className="hw-key min-h-[44px] rounded-lg border font-mono text-sm font-semibold tabular-nums disabled:opacity-40 cursor-pointer"
          >
            0
          </button>
          <button
            type="button"
            onClick={handleGo}
            disabled={!isPoweredOn}
            className="hw-key min-h-[44px] rounded-lg border font-mono text-xs font-semibold disabled:opacity-40 cursor-pointer"
            style={{ color: 'var(--sv-accent)' }}
          >
            GO
          </button>
        </div>
      </div>

      {/* Volume & Playback Speed */}
      <div
        className="mt-4 pt-4 border-t flex items-center gap-3"
        style={{ borderColor: 'var(--sv-device-trim)' }}
      >
        <button
          type="button"
          onClick={() => {
            onKeyClickSound();
            onVolumeChange(volume > 0 ? 0 : 0.85);
          }}
          aria-label={volume === 0 ? 'Unmute' : 'Mute'}
          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[var(--sv-device-muted)] hover:text-[var(--sv-device-ink)] hover:bg-[var(--sv-surface-hover)]/65 cursor-pointer"
        >
          {volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>

        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={volume}
          onChange={(e) => onVolumeChange(Number(e.target.value))}
          aria-label="Speaker volume"
          style={{ '--sv-pct': volumePct } as React.CSSProperties}
          className="brass-slider flex-1"
        />

        <button
          type="button"
          onClick={cycleSpeed}
          className="hw-key min-h-[40px] px-2.5 rounded-lg border font-mono text-xs font-semibold tabular-nums whitespace-nowrap shrink-0 cursor-pointer"
          style={{ color: 'var(--sv-gold)' }}
        >
          {playbackRate}x
        </button>
      </div>

      {/* Clickable Up Next Track Strip */}
      {isPoweredOn && nextTrack && (
        <button
          type="button"
          onClick={() => {
            triggerHaptic(8);
            onKeyClickSound();
            onNext();
          }}
          className="mt-4 w-full rounded-xl bg-[var(--sv-surface)]/55 hover:bg-[var(--sv-surface)]/85 border border-[var(--sv-device-border)] px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-left transition-colors cursor-pointer"
        >
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-medium text-[var(--sv-device-muted)] opacity-90">
              Up next · Track {nextTrack.code}
            </div>
            <div className="font-hindi text-sm text-[var(--sv-device-ink)] truncate leading-snug">
              {nextTrack.titleHindi}
            </div>
          </div>
          <SkipForward className="w-4 h-4 shrink-0 text-[var(--sv-gold)]" />
        </button>
      )}

      <div
        className="mt-4 pt-3 border-t text-center text-[11px] text-[var(--sv-device-muted)] opacity-85"
        style={{ borderColor: 'var(--sv-device-trim)' }}
      >
        Sanatan Katha · <span className="text-[var(--sv-gold)] font-medium">by RK</span>
      </div>
    </div>
  );
};
