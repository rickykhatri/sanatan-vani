import React, { useRef, useState } from 'react';
import {
  Check,
  Clock,
  Download,
  HardDrive,
  Loader2,
  Mic,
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
  onVoiceChange: (voice: ReciterVoiceId) => void;
  onDownloadTracks: (subset: RamayanTrack[], label: string) => void;
  onCancelBatch: () => void;
  onClearCache: () => void;
  onRefreshQuota?: () => void;
  onImportAudioFiles?: (files: FileList) => void;
  onDownloadFreeTracks?: (subset: RamayanTrack[], label: string) => void;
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
  onVoiceChange,
  onDownloadTracks,
  onCancelBatch,
  onClearCache,
  onRefreshQuota,
  onImportAudioFiles,
  onDownloadFreeTracks,
}) => {
  const [confirmClear, setConfirmClear] = useState(false);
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
    <div className="space-y-6">
      {/* Storage & Offline Readiness Overview */}
      <div className="rounded-2xl border border-[#4A2E1D] bg-[#22140C] p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-[#E5C178]">
              {isOnline ? (
                <>
                  <Wifi className="w-3.5 h-3.5" />
                  <span>Connected — ready to save audio offline</span>
                </>
              ) : (
                <>
                  <WifiOff className="w-3.5 h-3.5 text-[#F6B455]" />
                  <span className="text-[#F6B455]">Offline mode — playing saved device vault</span>
                </>
              )}
            </div>
            <h3 className="mt-2 font-display text-xl font-semibold text-[#F5ECDE]">
              Offline Audio Vault
            </h3>
            <p className="mt-1 text-sm text-[#C4AE94]">
              Saved audio stays directly inside your phone or browser storage for instant playback with zero internet.
            </p>
          </div>
          <PWAInstallButton />
        </div>

        {/* Metrics row */}
        <div className="mt-5 grid grid-cols-3 gap-4 pt-4 border-t border-[#3A2417]">
          <div>
            <div className="text-xs text-[#B59C80]">Saved tracks</div>
            <div className="mt-1 font-mono text-2xl font-semibold text-[#F5ECDE] tabular-nums">
              {voiceSavedIds.size}/{tracks.length}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#B59C80]">Device storage</div>
            <div className="mt-1 font-mono text-2xl font-semibold text-[#F2D28B] tabular-nums">
              {formatBytes(totalBytesAllVoices)}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#B59C80]">Offline ready</div>
            <div className="mt-1 font-mono text-2xl font-semibold text-[#A8DAB0] tabular-nums">
              {pct}%
            </div>
          </div>
        </div>

        {/* Progress bar */}
        <div className="mt-4 h-2 rounded-full bg-[#3A2417] overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#D9822B] to-[#F2D28B] transition-all duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>

        {/* Active batch download progress */}
        {batchState?.active && (
          <div className="mt-4 rounded-xl border border-[#7E542B] bg-[#331E12] p-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <Loader2 className="w-5 h-5 text-[#F2D28B] animate-spin shrink-0" />
              <div className="min-w-0">
                <div className="text-sm font-medium text-[#FFF2D4] truncate">
                  Saving {batchState.label}
                </div>
                <div className="text-xs font-mono text-[#D6BC96] tabular-nums">
                  {batchState.completed} of {batchState.total} tracks
                  {batchState.errors > 0 ? ` · ${batchState.errors} skipped` : ''}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onCancelBatch}
              className="min-h-[40px] px-3 rounded-lg border border-[#8C5328] text-xs font-semibold text-[#F4D9A8] hover:bg-[#492917] inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <XCircle className="w-4 h-4" />
              <span>Stop</span>
            </button>
          </div>
        )}

        {/* Live cooldown explanation when Free Tier daily limit is hit */}
        {serverCooldownSec > 0 && uncachedCount > 0 && (
          <div className="mt-4 rounded-xl border border-[#8C5328] bg-[#331D11] p-4 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#F6C46D]">
                <Clock className="w-4 h-4 shrink-0" />
                <span className="tabular-nums">
                  Daily studio quota resets in {formatCountdown(serverCooldownSec)}
                </span>
              </div>
              {onRefreshQuota && (
                <button
                  type="button"
                  onClick={onRefreshQuota}
                  className="min-h-[34px] px-2.5 rounded-lg border border-[#6C462C] text-[11px] font-medium text-[#F2D28B] hover:bg-[#442616] inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Check</span>
                </button>
              )}
            </div>
            <p className="text-xs text-[#E4CFAF] leading-relaxed">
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
          <div className="mt-4 rounded-xl border border-[#8C5328] bg-[#361D10] p-3.5 text-xs sm:text-sm text-[#F4D9A8] leading-relaxed">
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
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#D9822B] text-[#1A0D07] font-semibold text-sm hover:bg-[#E8943A] disabled:opacity-45 inline-flex items-center gap-2 cursor-pointer"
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
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#D9822B] text-[#1A0D07] font-semibold text-sm hover:bg-[#E8943A] disabled:opacity-45 inline-flex items-center gap-2 cursor-pointer"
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
              className="min-h-[44px] px-4 py-2 rounded-xl border border-[#7FB685]/60 bg-[#1F3121] text-sm font-semibold text-[#C8ECD0] hover:bg-[#27402A] disabled:opacity-45 inline-flex items-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>
                Get Free Hindi ({tracks.length - voiceSavedIds.size} left)
              </span>
            </button>
          )}

          {onImportAudioFiles && (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-[#6C462C] bg-[#2C1A10] text-sm font-medium text-[#F2D28B] hover:bg-[#3A2316] inline-flex items-center gap-2 cursor-pointer"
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
              className="min-h-[44px] px-4 py-2 rounded-xl border border-[#5B3A24] text-sm font-medium text-[#D6B99B] hover:bg-[#311D12] inline-flex items-center gap-2 cursor-pointer"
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
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#8F2D1E] text-[#FFF4EE] text-xs font-semibold hover:bg-[#A63523] cursor-pointer"
              >
                Confirm Clear
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="min-h-[44px] px-3 py-2 rounded-xl border border-[#5B3A24] text-xs text-[#C4AE94] hover:text-[#F5ECDE] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
        {onImportAudioFiles && (
          <p className="mt-2.5 text-[11px] text-[#A89074]">
            Tip: Name audio files with a leading track number (e.g. <span className="font-mono">12.mp3</span> or <span className="font-mono">23-chalisa.wav</span>) to map them directly to that track offline.
          </p>
        )}
      </div>

      {/* Reciter Voice Selector */}
      <div className="rounded-2xl border border-[#4A2E1D] bg-[#20130C] p-5 sm:p-6">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#F2D28B]">
          <Mic className="w-4 h-4" />
          <span>Reciter Voice</span>
        </div>
        <p className="mt-1 text-xs text-[#BFA68A]">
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
                className={`text-left p-4 rounded-xl border transition-all cursor-pointer min-h-[44px] ${
                  active
                    ? 'border-[#D9822B] bg-[#362014]'
                    : 'border-[#422819] bg-[#26160E] hover:bg-[#2F1B11]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[#F5ECDE]">{v.name}</span>
                  {active && <Check className="w-4 h-4 text-[#F2D28B]" />}
                </div>
                <div className="mt-1 text-xs text-[#C4AE94]">{v.subtitle}</div>
                <div className="mt-2 text-[11px] font-mono text-[#B09270] tabular-nums">
                  {v.gender} · {savedCount} saved
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Download by Granth / Puran */}
      <div className="rounded-2xl border border-[#4A2E1D] bg-[#20130C] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#3A2417] flex items-center gap-2 text-sm font-semibold text-[#F2D28B]">
          <HardDrive className="w-4 h-4" />
          <span>Save by Scripture / Puran</span>
        </div>
        <div className="divide-y divide-[#332015]">
          {GRANTHS.map((granth) => {
            const granthKandaIds = new Set(
              KANDAS.filter((k) => k.granth === granth.id).map((k) => k.id)
            );
            const subset = tracks.filter((t) => granthKandaIds.has(t.kanda));
            const savedCount = subset.filter((t) => voiceSavedIds.has(t.id)).length;
            const complete = subset.length > 0 && savedCount === subset.length;
            return (
              <div key={granth.id} className="flex items-center justify-between gap-3 px-5 py-3.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-hindi text-base text-[#F5ECDE] truncate">
                      {granth.nameHindi}
                    </span>
                    <span className="text-xs text-[#E5C178] shrink-0">{granth.nameEnglish}</span>
                  </div>
                  <div className="text-xs font-mono text-[#A68C70] tabular-nums">
                    {granth.categoryLabel} · {savedCount}/{subset.length} saved offline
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
                  className={`min-h-[40px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                    complete
                      ? 'border border-[#4F6B4E] bg-[#1F2E20] text-[#B8DFBE]'
                      : 'border border-[#C89B4B]/40 bg-[#321E12] text-[#F2D28B] hover:bg-[#412616]'
                  }`}
                >
                  {complete ? <Check className="w-3.5 h-3.5" /> : <Download className="w-3.5 h-3.5" />}
                  <span>{complete ? 'Saved' : 'Save'}</span>
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Download by Kanda / Section */}
      <div className="rounded-2xl border border-[#4A2E1D] bg-[#20130C] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#3A2417] flex items-center gap-2 text-sm font-semibold text-[#F2D28B]">
          <HardDrive className="w-4 h-4" />
          <span>Save by Kanda / Section</span>
        </div>
        <div className="divide-y divide-[#332015]">
          {KANDAS.map((kanda) => {
            const granth = getGranthById(kanda.granth);
            const subset = tracks.filter((t) => t.kanda === kanda.id);
            const savedInKanda = subset.filter((t) => voiceSavedIds.has(t.id)).length;
            const cachedInKanda = subset.filter(
              (t) => serverCachedIds?.has(t.id) && !voiceSavedIds.has(t.id)
            ).length;
            const complete = subset.length > 0 && savedInKanda === subset.length;
            const blockedByQuota = serverCooldownSec > 0 && cachedInKanda === 0;

            return (
              <div key={kanda.id} className="flex items-center justify-between gap-3 px-5 py-3.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-hindi text-base text-[#F5ECDE] truncate">
                      {kanda.nameHindi}
                    </span>
                    <span className="text-xs text-[#BFA68A] truncate">{kanda.nameEnglish}</span>
                  </div>
                  <div className="text-xs font-mono text-[#A68C70] tabular-nums">
                    {granth.shortLabel} · {savedInKanda}/{subset.length} saved offline
                    {cachedInKanda > 0 ? ` · ${cachedInKanda} cached ready` : ''}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={complete || !isOnline || Boolean(batchState?.active) || blockedByQuota}
                  onClick={() => onDownloadTracks(subset, kanda.nameEnglish)}
                  className={`min-h-[40px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                    complete
                      ? 'border border-[#4F6B4E] bg-[#1F2E20] text-[#B8DFBE]'
                      : 'border border-[#C89B4B]/40 bg-[#321E12] text-[#F2D28B] hover:bg-[#412616]'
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
      </div>
    </div>
  );
};
