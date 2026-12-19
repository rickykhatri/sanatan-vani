export type GranthId = 'ramayan' | 'bhagwat' | 'mahabharat' | 'shivpuran' | 'bhajan';

export type KandaId =
  | 'bal'
  | 'ayodhya'
  | 'aranya'
  | 'kishkindha'
  | 'sundar'
  | 'lanka'
  | 'uttar'
  | 'stuti'
  | 'bhagwat'
  | 'mahabharat'
  | 'shivpuran'
  | 'bhajan';

export type VerseType =
  | 'Mangalacharan'
  | 'Chaupai'
  | 'Doha'
  | 'Stuti'
  | 'Chalisa'
  | 'Aarti'
  | 'Shloka'
  | 'Bhajan';

export type ReciterVoiceId = 'Charon' | 'Fenrir' | 'Kore';

export type RepeatMode = 'off' | 'one' | 'all';

export interface GranthInfo {
  id: GranthId;
  order: number;
  nameHindi: string;
  nameEnglish: string;
  shortLabel: string;
  categoryLabel: string;
  subtitle: string;
  coverImage: string;
}

export interface KandaInfo {
  id: KandaId;
  granth: GranthId;
  order: number;
  nameHindi: string;
  nameEnglish: string;
  subtitle: string;
  coverImage: string;
}

export interface RamayanTrack {
  id: string;
  code: string; // Two-digit hardware keypad code ("01".."66")
  number: number;
  kanda: KandaId;
  verseType: VerseType;
  titleHindi: string;
  titleEnglish: string;
  reference: string; // e.g., "Bal Kanda · Doha 1"
  durationSec: number;
  devanagari: string[]; // Array of lines / couplets for readable recitation view
  transliteration: string[];
  meaningHindi: string;
  meaningEnglish: string;
  ttsText: string; // Clean Devanagari text tuned for natural slow Hindi recitation
  reciterStyle: string;
}

export interface ReciterVoice {
  id: ReciterVoiceId;
  name: string;
  subtitle: string;
  gender: string;
}

export interface OfflineTrackMeta {
  cacheKey: string;
  trackId: string;
  voice: ReciterVoiceId;
  sizeBytes: number;
  mimeType: string;
  savedAt: number;
}
