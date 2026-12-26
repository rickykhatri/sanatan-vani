import { GranthId } from '../types';

export type ThemeChoiceId = 'auto' | 'mandir' | 'dawn' | 'kailash' | 'vrindavan';
export type ResolvedThemeId = 'mandir' | 'dawn' | 'kailash' | 'vrindavan' | 'kurukshetra' | 'aarti';

export interface ThemeMeta {
  id: ThemeChoiceId;
  label: string;
  description: string;
  swatchPrimary: string;
  swatchAccent: string;
}

export const THEME_CHOICES: ThemeMeta[] = [
  {
    id: 'dawn',
    label: 'Light',
    description: 'Bright sandalwood parchment (default daytime theme)',
    swatchPrimary: '#F6EFE2',
    swatchAccent: '#C96215',
  },
  {
    id: 'mandir',
    label: 'Mandir',
    description: 'Warm vermilion & brushed brass',
    swatchPrimary: '#471911',
    swatchAccent: '#E89B3C',
  },
  {
    id: 'kailash',
    label: 'Kailash',
    description: 'Moonlit indigo & temple silver',
    swatchPrimary: '#132038',
    swatchAccent: '#8BBDF0',
  },
  {
    id: 'vrindavan',
    label: 'Vrindavan',
    description: 'Peacock emerald & flute gold',
    swatchPrimary: '#103330',
    swatchAccent: '#E5C267',
  },
  {
    id: 'auto',
    label: 'Auto',
    description: 'Adapts atmosphere to each scripture',
    swatchPrimary: '#5C2015',
    swatchAccent: '#E5B85B',
  },
];

export const RESOLVED_THEME_LABELS: Record<ResolvedThemeId, string> = {
  mandir: 'Mandir Gold',
  dawn: 'Saffron Dawn',
  kailash: 'Kailash Night',
  vrindavan: 'Vrindavan Dusk',
  kurukshetra: 'Kurukshetra Bronze',
  aarti: 'Ganga Aarti',
};

export const RESOLVED_THEME_COLORS: Record<ResolvedThemeId, { metaColor: string; isLight: boolean }> = {
  mandir: { metaColor: '#240E08', isLight: false },
  dawn: { metaColor: '#F5EDE0', isLight: true },
  kailash: { metaColor: '#0E1729', isLight: false },
  vrindavan: { metaColor: '#0C2422', isLight: false },
  kurukshetra: { metaColor: '#1E160D', isLight: false },
  aarti: { metaColor: '#260E14', isLight: false },
};

export function resolveThemeId(choice: ThemeChoiceId, granthId: GranthId): ResolvedThemeId {
  if (choice !== 'auto') return choice;
  switch (granthId) {
    case 'ramayan':
      return 'mandir';
    case 'bhagwat':
      return 'vrindavan';
    case 'mahabharat':
      return 'kurukshetra';
    case 'shivpuran':
      return 'kailash';
    case 'bhajan':
      return 'aarti';
    default:
      return 'mandir';
  }
}
