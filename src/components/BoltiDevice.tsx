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

export const BoltiDevice: React.FC<BoltiDeviceProps> = ({
  track,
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

  const kanda = getKandaById(track.kanda);
  const granth = getGranthById(kanda.granth);
  const raga = getRagaMeta(pickRagaForTrack(track.id, track.verseType));
  const displayDuration = duration > 0 ? duration : track.durationSec;

  // Auto-submit keypad after 2 digits (just like physical Bolti Ramayan device)
  useEffect(() => {
    if (keypadBuffer.length === 2) {
      const timer = setTimeout(() => {
        submitKeypad(keypadBuffer);
      }, 320);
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
    onKeyClickSound();
    setKeypadBuffer((prev) => (prev.length >= 2 ? digit : `${prev}${digit}`));
  };

  const handleClear = () => {
    if (!isPoweredOn) return;
    onKeyClickSound();
    setKeypadBuffer('');
    setKeypadFeedback(null);
  };

  const handleGo = () => {
    if (!isPoweredOn) return;
    onKeyClickSound();
    if (keypadBuffer.length > 0) {
      submitKeypad(keypadBuffer);
    } else {
      onTogglePlay();
    }
  };

  const cycleSpeed = () => {
    onKeyClickSound();
    const idx = SPEED_OPTIONS.indexOf(playbackRate);
    const next = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    onSpeedChange(next);
  };

  return (
    <div className="lacquer-body relative w-full rounded-[28px] border border-[#C89B4B]/45 p-5 sm:p-6 text-[#F5ECDE]">
      {/* Subtle brass inner trim */}
      <div className="pointer-events-none absolute inset-[7px] rounded-[22px] border border-[#E5C178]/18" />

      {/* Top hardware strip: Power & Brand Emblem */}
      <div className="relative flex items-center justify-between gap-3 pb-4 border-b border-[#C89B4B]/20">
        <div className="min-w-0">
          <div className="font-display text-base sm:text-lg font-semibold tracking-[0.1em] text-[#F2D28B] truncate">
            SANATAN VANI
          </div>
          <div className="text-[11px] text-[#CBB295] tracking-wide truncate">
            Ramayan · Bhagwat · Mahabharat · Shiv · Bhajan
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            onKeyClickSound();
            onTogglePower();
          }}
          aria-label={isPoweredOn ? 'Turn device standby' : 'Power on device'}
          className="hw-key min-h-[44px] min-w-[44px] rounded-full border border-[#C89B4B]/35 flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2D28B]"
        >
          <Power
            className={`w-4 h-4 transition-colors ${
              isPoweredOn ? 'text-[#F6B455]' : 'text-[#8C6D58]'
            }`}
          />
        </button>
      </div>

      {/* Circular Brushed-Brass Speaker Grille & Diya Dial */}
      <div className="relative flex flex-col items-center py-5">
        <div className="relative w-44 h-44 sm:w-48 sm:h-48 rounded-full speaker-grille border-[5px] border-[#C89B4B]/80 shadow-[inset_0_8px_22px_rgba(0,0,0,0.85),0_12px_28px_rgba(0,0,0,0.5)] flex items-center justify-center">
          {/* Active audio pulse ring */}
          {isPoweredOn && isPlaying && (
            <div className="speaker-pulse absolute inset-[-10px] rounded-full border-2 border-[#E89B3C]/65 pointer-events-none" />
          )}

          {/* Concentric brass ring */}
          <div className="w-32 h-32 sm:w-36 sm:h-36 rounded-full border border-[#E5C178]/45 flex items-center justify-center bg-[#1E0E08]/75">
            <div className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-full overflow-hidden border-2 border-[#D4A24C] shadow-lg">
              {!imgFailed ? (
                <img
                  src={COVER_EMBLEM}
                  alt="Brass diya and Ramcharitmanas scripture"
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className={`w-full h-full object-cover transition-all duration-500 ${
                    isPoweredOn ? 'opacity-100 scale-100' : 'opacity-35 grayscale'
                  }`}
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-[#6A2316] to-[#230C07] flex items-center justify-center font-hindi text-2xl text-[#F2D28B]">
                  ॐ
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent" />
              <div className="absolute bottom-1.5 inset-x-0 text-center font-mono text-[10px] font-semibold tracking-wider text-[#FFF3D6] tabular-nums">
                {track.code}/{totalTracks}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Backlit LCD Display */}
      <div
        className={`relative rounded-xl p-3.5 sm:p-4 transition-all duration-200 ${
          isPoweredOn ? 'lcd-screen-active text-[#F4D9A2]' : 'lcd-screen text-[#6E563B]'
        }`}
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
          <span className="flex items-center gap-2 shrink-0 text-[10px] text-[#D8B67A]">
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

        <div className="mt-2 min-h-[52px]">
          {isPoweredOn ? (
            <>
              <div className="font-hindi text-xl sm:text-[22px] leading-snug text-[#FFF2D4] truncate">
                {track.titleHindi}
              </div>
              <div className="mt-0.5 text-xs text-[#D3B78B] flex items-center gap-1.5 truncate">
                <span className="truncate">{track.titleEnglish}</span>
                <span aria-hidden="true">·</span>
                <span className="shrink-0">{track.verseType}</span>
              </div>
            </>
          ) : (
            <div className="flex items-center justify-center h-[52px] font-mono text-xs tracking-widest text-[#70573B]">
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
            className="brass-slider w-full disabled:opacity-40"
          />
          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#C9AC7D]">
            <span>{isPoweredOn ? formatTime(currentTime) : '--:--'}</span>
            <span className="truncate px-2 text-[10px]">
              {isLoadingAudio
                ? 'Preparing Hindi audio...'
                : errorMessage
                  ? 'Playback notice'
                  : isPlaying
                    ? 'Playing'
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
        <div className="mt-3 rounded-xl border border-[#8C5328] bg-[#2D170C] px-3 py-2.5 flex items-center justify-between gap-2.5">
          <p className="text-[11px] text-[#F4D9A8] leading-snug line-clamp-2">{errorMessage}</p>
          <button
            type="button"
            onClick={() => {
              onKeyClickSound();
              onUseBrowserSpeech();
            }}
            className="min-h-[34px] px-2.5 rounded-lg border border-[#C89B4B]/45 bg-[#4A2816] text-[10px] font-semibold text-[#FFF2D4] hover:bg-[#5E341D] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Device Voice
          </button>
        </div>
      )}

      {/* Primary Transport Controls */}
      <div className="mt-5 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            onKeyClickSound();
            onJumpSeconds(-10);
          }}
          disabled={!isPoweredOn}
          aria-label="Rewind 10 seconds"
          className="hw-key min-h-[44px] min-w-[44px] rounded-xl border border-[#C89B4B]/20 flex items-center justify-center text-[#E4CFAF] disabled:opacity-40 cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => {
            onKeyClickSound();
            onPrev();
          }}
          disabled={!isPoweredOn}
          aria-label="Previous track"
          className="hw-key min-h-[48px] min-w-[48px] rounded-xl border border-[#C89B4B]/25 flex items-center justify-center text-[#F5ECDE] disabled:opacity-40 cursor-pointer"
        >
          <SkipBack className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={() => {
            onKeyClickSound();
            onTogglePlay();
          }}
          disabled={!isPoweredOn}
          aria-label={isPlaying ? 'Pause recitation' : 'Play recitation'}
          className="hw-key-brass min-h-[56px] min-w-[68px] rounded-2xl flex items-center justify-center text-[#241108] disabled:opacity-45 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFF0C9]"
        >
          {isLoadingAudio ? (
            <Loader2 className="w-6 h-6 animate-spin" />
          ) : isPlaying ? (
            <Pause className="w-6 h-6 fill-current" />
          ) : (
            <Play className="w-6 h-6 fill-current ml-0.5" />
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            onKeyClickSound();
            onNext();
          }}
          disabled={!isPoweredOn}
          aria-label="Next track"
          className="hw-key min-h-[48px] min-w-[48px] rounded-xl border border-[#C89B4B]/25 flex items-center justify-center text-[#F5ECDE] disabled:opacity-40 cursor-pointer"
        >
          <SkipForward className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={() => {
            onKeyClickSound();
            onJumpSeconds(10);
          }}
          disabled={!isPoweredOn}
          aria-label="Forward 10 seconds"
          className="hw-key min-h-[44px] min-w-[44px] rounded-xl border border-[#C89B4B]/20 flex items-center justify-center text-[#E4CFAF] disabled:opacity-40 cursor-pointer"
        >
          <RotateCw className="w-4 h-4" />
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
            repeatMode !== 'off'
              ? 'border-[#E5B85B]/60 text-[#F2D28B]'
              : 'border-[#C89B4B]/18 text-[#C4AE94]'
          }`}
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
            sleepMinutesLeft !== null
              ? 'border-[#E5B85B]/60 text-[#F2D28B]'
              : 'border-[#C89B4B]/18 text-[#C4AE94]'
          }`}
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
            tanpuraOn
              ? 'border-[#E5B85B]/60 text-[#F2D28B]'
              : 'border-[#C89B4B]/18 text-[#C4AE94]'
          }`}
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
            isBookmarked
              ? 'border-[#E5B85B]/60 text-[#F2D28B]'
              : 'border-[#C89B4B]/18 text-[#C4AE94]'
          }`}
        >
          {isBookmarked ? <BookmarkCheck className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
          <span>Mark</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onKeyClickSound();
            if (isSavedOffline) {
              onRingBell();
            } else {
              onSaveOffline();
            }
          }}
          disabled={!isPoweredOn || isDownloading}
          title={isSavedOffline ? 'Saved offline — tap to ring bell' : 'Save track offline'}
          className={`hw-key min-h-[44px] rounded-lg border flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium disabled:opacity-40 cursor-pointer ${
            isSavedOffline
              ? 'border-[#7FB685]/60 text-[#A8DAB0]'
              : 'border-[#C89B4B]/18 text-[#C4AE94]'
          }`}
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
      <div className="mt-3 rounded-xl border border-[#C89B4B]/22 bg-[#23120B]/80 px-2.5 py-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0 text-[10px] text-[#D8B67A]">
          <Music className="w-3.5 h-3.5 shrink-0 text-[#F2D28B]" />
          <span className="truncate">{playbackStyle === 'recite' ? 'Song mode' : raga.label}</span>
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
              className={`min-h-[30px] px-2 rounded-md text-[10px] font-semibold transition-colors cursor-pointer disabled:opacity-40 ${
                playbackStyle === mode.id
                  ? 'bg-[#D9822B] text-[#1A0D07]'
                  : 'text-[#C4AE94] hover:text-[#FFF1D6] hover:bg-[#3A2016]'
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>
      </div>

      {/* Physical Numeric Keypad (0-9 track jump) */}
      <div className="mt-5 pt-4 border-t border-[#C89B4B]/20">
        <div className="flex items-center justify-between mb-2.5 text-[11px] text-[#CBB295]">
          <span>Track keypad</span>
          <span className="font-mono tabular-nums text-[#E5C178]">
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
              className="hw-key min-h-[44px] rounded-lg border border-[#C89B4B]/20 font-mono text-sm font-semibold text-[#F5ECDE] tabular-nums disabled:opacity-40 cursor-pointer"
            >
              {digit}
            </button>
          ))}
          <button
            type="button"
            onClick={handleClear}
            disabled={!isPoweredOn}
            className="hw-key min-h-[44px] rounded-lg border border-[#C89B4B]/20 font-mono text-xs font-semibold text-[#D6A684] disabled:opacity-40 cursor-pointer"
          >
            CLR
          </button>
          <button
            type="button"
            onClick={() => handleDigit('0')}
            disabled={!isPoweredOn}
            className="hw-key min-h-[44px] rounded-lg border border-[#C89B4B]/20 font-mono text-sm font-semibold text-[#F5ECDE] tabular-nums disabled:opacity-40 cursor-pointer"
          >
            0
          </button>
          <button
            type="button"
            onClick={handleGo}
            disabled={!isPoweredOn}
            className="hw-key min-h-[44px] rounded-lg border border-[#E5B85B]/45 font-mono text-xs font-semibold text-[#F2D28B] disabled:opacity-40 cursor-pointer"
          >
            GO
          </button>
        </div>
      </div>

      {/* Volume & Playback Speed */}
      <div className="mt-4 pt-4 border-t border-[#C89B4B]/20 flex items-center gap-3">
        <button
          type="button"
          onClick={() => {
            onKeyClickSound();
            onVolumeChange(volume > 0 ? 0 : 0.85);
          }}
          aria-label={volume === 0 ? 'Unmute' : 'Mute'}
          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#D9BD8E] hover:bg-[#492218] cursor-pointer"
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
          className="brass-slider flex-1"
        />

        <button
          type="button"
          onClick={cycleSpeed}
          className="min-h-[40px] px-2.5 rounded-lg border border-[#C89B4B]/25 bg-[#2B1710] font-mono text-xs font-medium text-[#F2D28B] tabular-nums hover:bg-[#3A2016] whitespace-nowrap shrink-0 cursor-pointer"
        >
          {playbackRate}x
        </button>
      </div>
      <div className="mt-4 pt-3 border-t border-[#C89B4B]/15 text-center text-[11px] text-[#B89D7D]">
        Sanatan Vani · Developed by <span className="text-[#E5C178] font-medium">Ricky Khatri</span>
      </div>
    </div>
  );
};
