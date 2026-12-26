/**
 * Devotional speech-to-text auto-correction dictionary for Sanatan Katha by RK.
 * Corrects common mishearings / typos from browser Web Speech API when reciting
 * Hindu scriptures, bhajans, katha terms, and deities.
 */

const SCRIPTURE_SPELLINGS: Record<string, string> = {
  // Ramayan / Ramcharitmanas
  'ramayan': 'Ramayan',
  'ramayan katha': 'Ramayan Katha',
  'ramayana': 'Ramayan',
  'ramcharitmanas': 'Ramcharitmanas',
  'ram charit manas': 'Ramcharitmanas',
  'sundarkand': 'Sundarkand',
  'sundar kand': 'Sundarkand',
  'bal kand': 'Bal Kand',
  'balkand': 'Bal Kand',
  'ayodhya kand': 'Ayodhya Kand',
  'aranya kand': 'Aranya Kand',
  'kishkindha kand': 'Kishkindha Kand',
  'sundar kanda': 'Sundarkand',
  'lanka kand': 'Lanka Kand',
  'uttar kand': 'Uttar Kand',

  // Shrimad Bhagwat / Gita
  'shrimad bhagwat': 'Shrimad Bhagwat',
  'shrimad bhagwat katha': 'Shrimad Bhagwat Katha',
  'bhagwad gita': 'Bhagavad Gita',
  'bhagavad gita': 'Bhagavad Gita',
  'gita': 'Bhagavad Gita',
  'mahabharat': 'Mahabharat',
  'mahabharata': 'Mahabharat',
  'skandha': 'Skandha',

  // Shiv / Mahapuran
  'shiv mahapuran': 'Shiv Mahapuran',
  'shiva mahapurana': 'Shiv Mahapuran',
  'shiv tandav': 'Shiv Tandav Stotram',
  'shiv tandav stotram': 'Shiv Tandav Stotram',
  'rudrashtakam': 'Rudrashtakam',
  'rudrastakam': 'Rudrashtakam',
  'mahamrityunjaya': 'Mahamrityunjaya Mantra',

  // Chalisa / Aarti / Bhajans
  'hanuman chalisa': 'Hanuman Chalisa',
  'chalisa': 'Hanuman Chalisa',
  'aarti': 'Aarti',
  'bhajan': 'Bhajan',
  'mantra': 'Mantra',
  'stuti': 'Stuti',
  'om jai jagdish': 'Om Jai Jagdish Hare',
  'shri ram jai ram': 'Shri Ram Jai Ram',
  'hare krishna': 'Hare Krishna',

  // Common phonetics & mishearings
  'rama': 'Ram',
  'siya': 'Siya Ram',
  'sita ram': 'Sita Ram',
  'shri ram': 'Shri Ram',
  'hanuman': 'Hanuman Ji',
  'ganesh': 'Ganesh Ji',
};

export function autoCorrectSpeechTranscript(rawText: string): string {
  if (!rawText) return '';
  let cleaned = rawText.toLowerCase().replace(/[.,\/#!$%\^&\*;:{}=\-_`~()?"'?!]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return rawText.trim();

  // 1. Exact phrase lookup
  if (SCRIPTURE_SPELLINGS[cleaned]) {
    return SCRIPTURE_SPELLINGS[cleaned];
  }

  // 2. Word-by-word / subphrase replacement
  let words = cleaned.split(' ');
  const correctedWords = words.map((w) => {
    return SCRIPTURE_SPELLINGS[w] || (w.charAt(0).toUpperCase() + w.slice(1));
  });

  let result = correctedWords.join(' ');

  // Post-process known multi-word compounds if partially matched
  for (const [key, val] of Object.entries(SCRIPTURE_SPELLINGS)) {
    if (key.includes(' ') && cleaned.includes(key)) {
      const regex = new RegExp(key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
      result = result.replace(regex, val);
    }
  }

  return result || rawText.trim();
}
