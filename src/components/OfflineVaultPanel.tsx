import React, { useRef, useState } from 'react';
import {
  Check,
  Clock,
  Download,
  HardDrive,
  Loader2,
  Mic,
  Pause,
  RefreshCw,
  Trash2,
  Upload,
  Wifi,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { formatBytes, getGranthById, GRANTHS, KANDAS, RECITER_VOICES } from '../data/ramayanCatalog';
import { OfflineTrackMeta, RamayanTrack, ReciterVoiceId } from '../types';
import { PWAInstallButton } from './PWAInstallButton';

export interface AutoSyncStatus {
  active: boolean;
  completed: number;
  total: number;
  skipped: number;
  currentTrackCode: string | null;
  currentTrackTitle: string | null;
  phase: 'idle' | 'syncing' | 'paused' | 'complete' | 'offline';
}

interface OfflineVaultPanelProps {
  tracks: RamayanTrack[];
  offlineMetaList: OfflineTrackMeta[];
  selectedVoice: ReciterVoiceId;
  isOnline: boolean;
  batchState: {
    active: boolean;
    label: string;
    completed: number;
    total: number;
    errors: number;
  } | null;
  errorMessage?: string | null;
  serverCachedIds?: Set<string>;
  serverCooldownSec?: number;
  autoSyncEnabled?: boolean;
  autoSyncStatus?: AutoSyncStatus;
  onVoiceChange: (voice: ReciterVoiceId) => void;
  onDownloadTracks: (subset: RamayanTrack[], label: string) => void;
  onCancelBatch: () => void;
  onClearCache: () => void;
  onRefreshQuota?: () => void;
  onImportAudioFiles?: (files: FileList) => void;
  onDownloadFreeTracks?: (subset: RamayanTrack[], label: string) => void;
  onToggleAutoSync?: (enabled: boolean) => void;
  onSyncNow?: () => void;
  onPauseAutoSync?: () => void;
}

function formatCountdown(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}h ${m}m ${sec.toString().padStart(2, '0')}s`;
  if (m > 0) return `${m}m ${sec.toString().padStart(2, '0')}s`;
  return `${sec}s`;
}

export const OfflineVaultPanel: React.FC<OfflineVaultPanelProps> = ({
  tracks,
  offlineMetaList,
  selectedVoice,
  isOnline,
  batchState,
  errorMessage,
  serverCachedIds,
  serverCooldownSec = 0,
  autoSyncEnabled = true,
  autoSyncStatus,
  onVoiceChange,
  onDownloadTracks,
  onCancelBatch,
  onClearCache,
  onRefreshQuota,
  onImportAudioFiles,
  onDownloadFreeTracks,
  onToggleAutoSync,
  onSyncNow,
  onPauseAutoSync,
}) => {
  const [confirmClear, setConfirmClear] = useState(false);
  const [groupView, setGroupView] = useState<'granth' | 'kanda'>('granth');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const voiceSaved = offlineMetaList.filter((m) => m.voice === selectedVoice);
  const voiceSavedIds = new Set(voiceSaved.map((m) => m.trackId));
  const unsavedServerCached = tracks.filter(
    (t) => serverCachedIds?.has(t.id) && !voiceSavedIds.has(t.id)
  );
  const uncachedCount = tracks.filter(
    (t) => !voiceSavedIds.has(t.id) && !serverCachedIds?.has(t.id)
  ).length;
  const totalBytesAllVoices = offlineMetaList.reduce((sum, m) => sum + m.sizeBytes, 0);
  const pct = tracks.length > 0 ? Math.round((voiceSavedIds.size / tracks.length) * 100) : 0;

  return (
    <div className="sv-fade-up space-y-6">
      {/* Storage & Offline Readiness Overview */}
      <div className="sv-panel rounded-[22px] p-6 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-4 min-w-0">
            {/* Circular SVG Offline Readiness Gauge */}
            <div className="relative w-16 h-16 shrink-0 flex items-center justify-center">
              <svg viewBox="0 0 64 64" className="w-full h-full -rotate-90" aria-hidden="true">
                <circle
                  cx="32"
                  cy="32"
                  r="27"
                  fill="none"
                  stroke="var(--sv-surface-inset)"
                  strokeWidth="4"
                />
                <circle
                  cx="32"
                  cy="32"
                  r="27"
                  fill="none"
                  stroke="var(--sv-accent)"
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeDasharray={2 * Math.PI * 27}
                  strokeDashoffset={2 * Math.PI * 27 * (1 - pct / 100)}
                  className="sv-progress-ring"
                />
              </svg>
              <span className="absolute font-mono text-xs font-semibold text-[var(--sv-text-strong)] tabular-nums">
                {pct}%
              </span>
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-[var(--sv-gold)]">
                {isOnline ? (
                  <>
                    <Wifi className="w-3.5 h-3.5 shrink-0" />
                    <span>Connected — ready to save audio offline</span>
                  </>
                ) : (
                  <>
                    <WifiOff className="w-3.5 h-3.5 shrink-0 text-[var(--sv-accent)]" />
                    <span className="text-[var(--sv-accent)]">Offline mode — playing saved device vault</span>
                  </>
                )}
              </div>
              <h3 className="mt-1.5 font-display text-xl font-semibold text-[var(--sv-text-strong)]">
                Offline Audio Vault
              </h3>
              <p className="mt-1 text-sm text-[var(--sv-text-muted)]">
                Saved audio stays directly inside your phone or browser storage for instant playback with zero internet.
              </p>
            </div>
          </div>
          <PWAInstallButton />
        </div>

        {/* Metrics row */}
        <div className="mt-5 grid grid-cols-3 gap-4 pt-4 border-t border-[var(--sv-border-subtle)]">
          <div>
            <div className="text-xs text-[var(--sv-text-subtle)]">Saved tracks</div>
            <div className="mt-1 font-mono text-2xl font-semibold text-[var(--sv-text-strong)] tabular-nums">
              {voiceSavedIds.size}/{tracks.length}
            </div>
          </div>
          <div>
            <div className="text-xs text-[var(--sv-text-subtle)]">Device storage</div>
            <div className="mt-1 font-mono text-2xl font-semibold text-[var(--sv-gold)] tabular-nums">
              {formatBytes(totalBytesAllVoices)}
            </div>
          </div>
          <div>
            <div className="text-xs text-[var(--sv-text-subtle)]">Remaining</div>
            <div className="mt-1 font-mono text-2xl font-semibold text-[var(--sv-success)] tabular-nums">
              {tracks.length - voiceSavedIds.size}
            </div>
          </div>
        </div>

        {/* Auto-Sync on Startup control row */}
        {onToggleAutoSync && (
          <div className="mt-4 pt-4 border-t border-[var(--sv-border-subtle)] flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-sm font-medium text-[var(--sv-text-strong)]">
                {autoSyncStatus?.phase === 'syncing' ? (
                  <Loader2 className="w-4 h-4 text-[var(--sv-accent)] animate-spin shrink-0" />
                ) : (
                  <RefreshCw className="w-4 h-4 text-[var(--sv-gold)] shrink-0" />
                )}
                <span>Auto-sync all tracks on startup</span>
              </div>
              <p className="mt-0.5 text-xs text-[var(--sv-text-muted)] tabular-nums">
                {voiceSavedIds.size >= tracks.length
                  ? `All ${tracks.length} tracks are synced offline on this device.`
                  : !autoSyncEnabled
                    ? 'Off — download tracks manually or re-enable to sync automatically.'
                    : autoSyncStatus?.phase === 'syncing'
                      ? `Syncing ${autoSyncStatus.completed}/${autoSyncStatus.total}${
                          autoSyncStatus.currentTrackCode
                            ? ` · Track ${autoSyncStatus.currentTrackCode}`
                            : ''
                        }${autoSyncStatus.skipped > 0 ? ` · ${autoSyncStatus.skipped} skipped` : ''}`
                      : !isOnline || autoSyncStatus?.phase === 'offline'
                        ? `Waiting for internet — will resume (${tracks.length - voiceSavedIds.size} left).`
                        : autoSyncStatus?.phase === 'paused'
                          ? `Paused — ${tracks.length - voiceSavedIds.size} left${
                              autoSyncStatus.skipped > 0 ? ` (${autoSyncStatus.skipped} skipped)` : ''
                            }.`
                          : `Uses cached studio audio first, then free Hindi MP3s (${tracks.length - voiceSavedIds.size} left).`}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {autoSyncStatus?.phase === 'syncing' && onPauseAutoSync && (
                <button
                  type="button"
                  onClick={onPauseAutoSync}
                  className="min-h-[40px] px-3 rounded-lg border border-[var(--sv-border)] bg-[var(--sv-surface-alt)] text-xs font-medium text-[var(--sv-text)] hover:bg-[var(--sv-surface-hover)] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Pause className="w-3.5 h-3.5" />
                  <span>Pause</span>
                </button>
              )}

              {autoSyncStatus?.phase !== 'syncing' &&
                voiceSavedIds.size < tracks.length &&
                isOnline &&
                onSyncNow && (
                  <button
                    type="button"
                    disabled={Boolean(batchState?.active)}
                    onClick={onSyncNow}
                    className="min-h-[40px] px-3 rounded-lg border border-[var(--sv-border-strong)] bg-[var(--sv-surface-alt)] text-xs font-semibold text-[var(--sv-gold)] hover:bg-[var(--sv-surface-hover)] disabled:opacity-45 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Sync Now</span>
                  </button>
                )}

              <button
                type="button"
                role="switch"
                aria-checked={autoSyncEnabled}
                aria-label="Auto-sync all tracks on startup"
                onClick={() => onToggleAutoSync(!autoSyncEnabled)}
                className={`min-h-[40px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors ${
                  autoSyncEnabled
                    ? 'border-[var(--sv-success-border)] bg-[var(--sv-success-bg)] text-[var(--sv-success)]'
                    : 'border-[var(--sv-border)] bg-[var(--sv-surface-inset)] text-[var(--sv-text-muted)] hover:bg-[var(--sv-surface-hover)]'
                }`}
              >
                <span
                  className={`w-7 h-4 rounded-full relative transition-colors ${
                    autoSyncEnabled ? 'bg-[var(--sv-success)]' : 'bg-[var(--sv-border-strong)]'
                  }`}
                  aria-hidden="true"
                >
                  <span
                    className={`absolute top-0.5 w-3 h-3 rounded-full bg-white transition-transform ${
                      autoSyncEnabled ? 'translate-x-3.5' : 'translate-x-0.5'
                    }`}
                  />
                </span>
                <span>{autoSyncEnabled ? 'On' : 'Off'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Active batch download progress */}
        {batchState?.active && (
          <div className="mt-4 rounded-xl border border-[var(--sv-border-strong)] bg-[var(--sv-surface-alt)] p-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <Loader2 className="w-5 h-5 text-[var(--sv-accent)] animate-spin shrink-0" />
              <div className="min-w-0">
                <div className="text-sm font-medium text-[var(--sv-text-strong)] truncate">
                  Saving {batchState.label}
                </div>
                <div className="text-xs font-mono text-[var(--sv-text-muted)] tabular-nums">
                  {batchState.completed} of {batchState.total} tracks
                  {batchState.errors > 0 ? ` · ${batchState.errors} skipped` : ''}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onCancelBatch}
              className="min-h-[40px] px-3 rounded-lg border border-[var(--sv-notice-border)] text-xs font-semibold text-[var(--sv-notice-text)] hover:bg-[var(--sv-surface-hover)] inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <XCircle className="w-4 h-4" />
              <span>Stop</span>
            </button>
          </div>
        )}

        {/* Live cooldown explanation when Free Tier daily limit is hit */}
        {serverCooldownSec > 0 && uncachedCount > 0 && (
          <div className="mt-4 rounded-xl border border-[var(--sv-notice-border)] bg-[var(--sv-notice-bg)] p-4 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-[var(--sv-notice-text)]">
                <Clock className="w-4 h-4 shrink-0" />
                <span className="tabular-nums">
                  Daily studio quota resets in {formatCountdown(serverCooldownSec)}
                </span>
              </div>
              {onRefreshQuota && (
                <button
                  type="button"
                  onClick={onRefreshQuota}
                  className="min-h-[34px] px-2.5 rounded-lg border border-[var(--sv-border)] text-[11px] font-medium text-[var(--sv-gold)] hover:bg-[var(--sv-surface-hover)] inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Check</span>
                </button>
              )}
            </div>
            <p className="text-xs text-[var(--sv-notice-text)] leading-relaxed opacity-90">
              The Free Tier allows <strong>10 new studio TTS tracks per day</strong>, so{' '}
              <strong>{uncachedCount} remaining track{uncachedCount === 1 ? '' : 's'}</strong>{' '}
              cannot be generated until the quota resets (or after selecting a billing-enabled API key in{' '}
              <strong>Settings &gt; Secrets</strong>).{' '}
              {unsavedServerCached.length > 0 && (
                <>
                  You can save the <strong>{unsavedServerCached.length} cached studio tracks</strong> offline right now with zero quota usage.
                </>
              )}{' '}
              You can also import your own MP3/WAV files below for instant {tracks.length}/{tracks.length} offline playback.
            </p>
          </div>
        )}

        {/* Generic error/status notice */}
        {errorMessage && !(serverCooldownSec > 0 && errorMessage.toLowerCase().includes('quota')) && (
          <div className="mt-4 rounded-xl border border-[var(--sv-notice-border)] bg-[var(--sv-notice-bg)] p-3.5 text-xs sm:text-sm text-[var(--sv-notice-text)] leading-relaxed">
            {errorMessage}
          </div>
        )}

        {/* Hidden file input for local MP3/WAV import */}
        {onImportAudioFiles && (
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*,.mp3,.wav,.m4a,.ogg"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                onImportAudioFiles(e.target.files);
                e.target.value = '';
              }
            }}
          />
        )}

        {/* Primary offline actions */}
        <div className="mt-5 flex flex-wrap items-center gap-3">
          {serverCooldownSec > 0 && unsavedServerCached.length > 0 ? (
            <button
              type="button"
              disabled={!isOnline || Boolean(batchState?.active)}
              onClick={() => onDownloadTracks(unsavedServerCached, 'Cached Studio Tracks')}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--sv-accent)] text-[var(--sv-accent-ink)] font-semibold text-sm hover:bg-[var(--sv-accent-hover)] disabled:opacity-45 inline-flex items-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Save {unsavedServerCached.length} Cached Tracks</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={
                !isOnline ||
                Boolean(batchState?.active) ||
                voiceSavedIds.size === tracks.length ||
                (serverCooldownSec > 0 && unsavedServerCached.length === 0)
              }
              onClick={() => onDownloadTracks(tracks, 'Complete Collection')}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--sv-accent)] text-[var(--sv-accent-ink)] font-semibold text-sm hover:bg-[var(--sv-accent-hover)] disabled:opacity-45 inline-flex items-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>
                {voiceSavedIds.size === tracks.length
                  ? 'All Tracks Saved'
                  : serverCooldownSec > 0
                    ? `Quota Resets in ${formatCountdown(serverCooldownSec)}`
                    : 'Download All Offline'}
              </span>
            </button>
          )}

          {onDownloadFreeTracks && voiceSavedIds.size < tracks.length && (
            <button
              type="button"
              disabled={!isOnline || Boolean(batchState?.active)}
              onClick={() => onDownloadFreeTracks(tracks, 'Free Hindi Tracks')}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-[var(--sv-success-border)] bg-[var(--sv-success-bg)] text-sm font-semibold text-[var(--sv-success)] hover:opacity-90 disabled:opacity-45 inline-flex items-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Get Free Hindi ({tracks.length - voiceSavedIds.size} left)</span>
            </button>
          )}

          {onImportAudioFiles && (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-[var(--sv-border)] bg-[var(--sv-surface-alt)] text-sm font-medium text-[var(--sv-gold)] hover:bg-[var(--sv-surface-hover)] inline-flex items-center gap-2 cursor-pointer"
              title="Import local MP3 or WAV files named with track numbers like 01.mp3, 12.wav"
            >
              <Upload className="w-4 h-4" />
              <span>Import MP3 / WAV</span>
            </button>
          )}

          {offlineMetaList.length > 0 && !confirmClear && (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-[var(--sv-border)] text-sm font-medium text-[var(--sv-text-muted)] hover:bg-[var(--sv-surface-hover)] inline-flex items-center gap-2 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>Clear Cache</span>
            </button>
          )}

          {confirmClear && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onClearCache();
                  setConfirmClear(false);
                }}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[var(--sv-danger)] text-[#FFF4EE] text-xs font-semibold hover:bg-[var(--sv-danger-hover)] cursor-pointer"
              >
                Confirm Clear
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="min-h-[44px] px-3 py-2 rounded-xl border border-[var(--sv-border)] text-xs text-[var(--sv-text-muted)] hover:text-[var(--sv-text-strong)] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
        {onImportAudioFiles && (
          <p className="mt-2.5 text-[11px] text-[var(--sv-text-subtle)]">
            Tip: Name audio files with a leading track number (e.g. <span className="font-mono">12.mp3</span> or <span className="font-mono">23-chalisa.wav</span>) to map them directly to that track offline.
          </p>
        )}
      </div>

      {/* Reciter Voice Selector */}
      <div className="sv-panel rounded-[22px] p-6 sm:p-7">
        <div className="flex items-center gap-2 font-display text-sm tracking-wide font-semibold text-[var(--sv-gold)]">
          <Mic className="w-4 h-4" />
          <span>Reciter Voice</span>
        </div>
        <p className="mt-1 text-xs text-[var(--sv-text-muted)]">
          Offline tracks are stored separately per selected voice.
        </p>

        <div className="mt-4 grid sm:grid-cols-3 gap-3">
          {RECITER_VOICES.map((v) => {
            const active = v.id === selectedVoice;
            const savedCount = offlineMetaList.filter((m) => m.voice === v.id).length;
            return (
              <button
                key={v.id}
                type="button"
                onClick={() => onVoiceChange(v.id)}
                className={`sv-interactive-card text-left p-4 rounded-2xl cursor-pointer min-h-[44px] transition-all ${
                  active
                    ? 'bg-[var(--sv-surface-alt)] ring-1 ring-[var(--sv-border-strong)]'
                    : 'bg-[var(--sv-surface-inset)] hover:bg-[var(--sv-surface-hover)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[var(--sv-text-strong)]">{v.name}</span>
                  {active && <Check className="w-4 h-4 text-[var(--sv-accent)]" />}
                </div>
                <div className="mt-1 text-xs text-[var(--sv-text-muted)]">{v.subtitle}</div>
                <div className="mt-2 text-[11px] font-mono text-[var(--sv-text-subtle)] tabular-nums">
                  {v.gender} · {savedCount} saved
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Unified Download by Scripture or Kanda / Chapter */}
      <div className="sv-panel rounded-[22px] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--sv-border-subtle)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-display text-sm tracking-wide font-semibold text-[var(--sv-gold)]">
            <HardDrive className="w-4 h-4" />
            <span>Download Collections</span>
          </div>

          <div
            role="tablist"
            aria-label="Download collection grouping"
            className="inline-flex items-center p-1 rounded-xl bg-[var(--sv-surface-inset)] border border-[var(--sv-border-subtle)]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={groupView === 'granth'}
              onClick={() => setGroupView('granth')}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                groupView === 'granth'
                  ? 'bg-[var(--sv-surface)] text-[var(--sv-accent)] shadow-sm'
                  : 'text-[var(--sv-text-muted)] hover:text-[var(--sv-text-strong)]'
              }`}
            >
              By Scripture ({GRANTHS.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={groupView === 'kanda'}
              onClick={() => setGroupView('kanda')}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                groupView === 'kanda'
                  ? 'bg-[var(--sv-surface)] text-[var(--sv-accent)] shadow-sm'
                  : 'text-[var(--sv-text-muted)] hover:text-[var(--sv-text-strong)]'
              }`}
            >
              By Chapter ({KANDAS.length})
            </button>
          </div>
        </div>

        {groupView === 'granth' ? (
          <div className="divide-y divide-[var(--sv-border-subtle)]">
            {GRANTHS.map((granth) => {
              const granthKandaIds = new Set(
                KANDAS.filter((k) => k.granth === granth.id).map((k) => k.id)
              );
              const subset = tracks.filter((t) => granthKandaIds.has(t.kanda));
              const savedCount = subset.filter((t) => voiceSavedIds.has(t.id)).length;
              const complete = subset.length > 0 && savedCount === subset.length;
              const granthPct = subset.length > 0 ? Math.round((savedCount / subset.length) * 100) : 0;
              return (
                <div key={granth.id} className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-[var(--sv-surface-hover)]/40 transition-colors">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-hindi text-base text-[var(--sv-text-strong)] truncate">
                        {granth.nameHindi}
                      </span>
                      <span className="text-xs text-[var(--sv-gold)] shrink-0">{granth.nameEnglish}</span>
                    </div>
                    <div className="text-xs font-mono text-[var(--sv-text-subtle)] tabular-nums">
                      {granth.categoryLabel} · {savedCount}/{subset.length} saved offline
                    </div>
                    <div className="mt-2 h-1.5 w-full max-w-[260px] rounded-full bg-[var(--sv-surface-inset)] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${granthPct}%`,
                          background: complete ? 'var(--sv-success)' : 'var(--sv-accent)',
                        }}
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={complete || !isOnline || Boolean(batchState?.active)}
                    onClick={() =>
                      onDownloadFreeTracks
                        ? onDownloadFreeTracks(subset, `${granth.nameEnglish} (Free MP3)`)
                        : onDownloadTracks(subset, granth.nameEnglish)
                    }
                    className={`min-h-[42px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                      complete
                        ? 'border border-[var(--sv-success-border)] bg-[var(--sv-success-bg)] text-[var(--sv-success)]'
                        : 'border border-[var(--sv-border-strong)] bg-[var(--sv-surface-alt)] text-[var(--sv-gold)] hover:bg-[var(--sv-surface-hover)]'
                    }`}
                  >
                    {complete ? <Check className="w-3.5 h-3.5" /> : <Download className="w-3.5 h-3.5" />}
                    <span>{complete ? 'Saved' : 'Save'}</span>
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="divide-y divide-[var(--sv-border-subtle)]">
            {KANDAS.map((kanda) => {
              const granth = getGranthById(kanda.granth);
              const subset = tracks.filter((t) => t.kanda === kanda.id);
              const savedInKanda = subset.filter((t) => voiceSavedIds.has(t.id)).length;
              const cachedInKanda = subset.filter(
                (t) => serverCachedIds?.has(t.id) && !voiceSavedIds.has(t.id)
              ).length;
              const complete = subset.length > 0 && savedInKanda === subset.length;
              const blockedByQuota = serverCooldownSec > 0 && cachedInKanda === 0;

              const kandaPct = subset.length > 0 ? Math.round((savedInKanda / subset.length) * 100) : 0;
              return (
                <div key={kanda.id} className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-[var(--sv-surface-hover)]/40 transition-colors">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-hindi text-base text-[var(--sv-text-strong)] truncate">
                        {kanda.nameHindi}
                      </span>
                      <span className="text-xs text-[var(--sv-text-muted)] truncate">{kanda.nameEnglish}</span>
                    </div>
                    <div className="text-xs font-mono text-[var(--sv-text-subtle)] tabular-nums">
                      {granth.shortLabel} · {savedInKanda}/{subset.length} saved offline
                      {cachedInKanda > 0 ? ` · ${cachedInKanda} cached ready` : ''}
                    </div>
                    <div className="mt-2 h-1.5 w-full max-w-[220px] rounded-full bg-[var(--sv-surface-inset)] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${kandaPct}%`,
                          background: complete ? 'var(--sv-success)' : 'var(--sv-accent)',
                        }}
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={complete || !isOnline || Boolean(batchState?.active) || blockedByQuota}
                    onClick={() => onDownloadTracks(subset, kanda.nameEnglish)}
                    className={`min-h-[42px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                      complete
                        ? 'border border-[var(--sv-success-border)] bg-[var(--sv-success-bg)] text-[var(--sv-success)]'
                        : 'border border-[var(--sv-border-strong)] bg-[var(--sv-surface-alt)] text-[var(--sv-gold)] hover:bg-[var(--sv-surface-hover)]'
                    }`}
                  >
                    {complete ? <Check className="w-3.5 h-3.5" /> : <Download className="w-3.5 h-3.5" />}
                    <span>
                      {complete
                        ? 'Saved'
                        : cachedInKanda > 0 && serverCooldownSec > 0
                          ? `Save ${cachedInKanda}`
                          : blockedByQuota
                            ? 'Waiting'
                            : 'Save'}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
