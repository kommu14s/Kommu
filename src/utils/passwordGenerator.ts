export interface GeneratorOptions {
  mode: 'password' | 'passphrase';
  length: number;
  uppercase: boolean;
  lowercase: boolean;
  numbers: boolean;
  symbols: boolean;
  excludeAmbiguous: boolean;
  wordCount: number;
  separator: '-' | '.' | '_' | ' ';
  capitalizeWords: boolean;
  includeNumberInPhrase: boolean;
}

export const DEFAULT_GENERATOR_OPTIONS: GeneratorOptions = {
  mode: 'password',
  length: 20,
  uppercase: true,
  lowercase: true,
  numbers: true,
  symbols: true,
  excludeAmbiguous: false,
  wordCount: 5,
  separator: '-',
  capitalizeWords: true,
  includeNumberInPhrase: true,
};

const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const LOWER = 'abcdefghijklmnopqrstuvwxyz';
const NUMS = '0123456789';
const SYMS = '!@#$%^&*()-_=+[]{}<>?';
const AMBIGUOUS = /[0O1lI]/g;

// Curated offline memorable word list (zero network dependency)
const WORDS = [
  'anchor', 'apricot', 'atlas', 'autumn', 'bamboo', 'beacon', 'breeze', 'bridge',
  'bronze', 'canyon', 'carbon', 'cedar', 'citrus', 'cobalt', 'comet', 'compass',
  'copper', 'coral', 'crater', 'crystal', 'cypress', 'dagger', 'delta', 'desert',
  'drift', 'dune', 'echo', 'ember', 'emerald', 'falcon', 'fable', 'fern',
  'fjord', 'flint', 'forest', 'fossil', 'frost', 'garnet', 'geyser', 'glacier',
  'granite', 'grove', 'harbor', 'harvest', 'haven', 'hazel', 'horizon', 'indigo',
  'island', 'ivory', 'jasper', 'jungle', 'juniper', 'kayak', 'keel', 'kelp',
  'lantern', 'larch', 'laurel', 'legend', 'lichen', 'linden', 'lotus', 'lunar',
  'magnet', 'maple', 'marble', 'meadow', 'meridian', 'mesa', 'meteor', 'mint',
  'mirror', 'mist', 'monsoon', 'moss', 'nebula', 'nectar', 'nickel', 'nimbus',
  'north', 'nutmeg', 'oasis', 'obsidian', 'ocean', 'olive', 'onyx', 'opal',
  'orbit', 'orchid', 'oriole', 'osprey', 'otter', 'oxygen', 'palisade', 'panel',
  'papaya', 'parchment', 'pebble', 'pelican', 'pepper', 'petal', 'pewter', 'phoenix',
  'pioneer', 'planet', 'plume', 'polar', 'poplar', 'portal', 'prism', 'pulse',
  'quartz', 'quiver', 'radish', 'raven', 'redwood', 'reef', 'ridge', 'ripple',
  'river', 'robin', 'rowan', 'saffron', 'saguaro', 'sandal', 'saturn', 'scarlet',
  'sequoia', 'shadow', 'shale', 'sierra', 'signal', 'silver', 'slate', 'solstice',
  'sonar', 'sparrow', 'spruce', 'starling', 'stone', 'storm', 'strata', 'summit',
  'sundial', 'sunset', 'swift', 'tamarack', 'tartan', 'tempo', 'thistle', 'timber',
  'topaz', 'torrent', 'trail', 'tundra', 'turbine', 'umber', 'valley', 'vector',
  'velvet', 'verge', 'verbena', 'vesper', 'violet', 'voyage', 'walnut', 'wattle',
  'willow', 'winter', 'wren', 'yarrow', 'zenith', 'zephyr', 'zircon',
];

/**
 * Unbiased cryptographic random integer in [0, max).
 */
function cryptoRandomInt(max: number): number {
  if (max <= 0) return 0;
  const arr = new Uint32Array(1);
  const limit = Math.floor(0x100000000 / max) * max;
  let value: number;
  do {
    crypto.getRandomValues(arr);
    value = arr[0];
  } while (value >= limit);
  return value % max;
}

function secureShuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = cryptoRandomInt(i + 1);
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

export function generatePassword(options: GeneratorOptions): string {
  if (options.mode === 'passphrase') {
    const count = Math.max(3, Math.min(8, options.wordCount));
    const chosen: string[] = [];
    for (let i = 0; i < count; i++) {
      let word = WORDS[cryptoRandomInt(WORDS.length)];
      if (options.capitalizeWords) {
        word = word.charAt(0).toUpperCase() + word.slice(1);
      }
      chosen.push(word);
    }
    if (options.includeNumberInPhrase) {
      const idx = cryptoRandomInt(chosen.length);
      chosen[idx] = `${chosen[idx]}${cryptoRandomInt(90) + 10}`;
    }
    return chosen.join(options.separator);
  }

  const filter = (s: string) => (options.excludeAmbiguous ? s.replace(AMBIGUOUS, '') : s);
  const pools: string[] = [];
  if (options.uppercase) pools.push(filter(UPPER));
  if (options.lowercase) pools.push(filter(LOWER));
  if (options.numbers) pools.push(filter(NUMS));
  if (options.symbols) pools.push(SYMS);

  if (pools.length === 0) {
    pools.push(filter(LOWER));
  }

  const combined = pools.join('');
  const length = Math.max(8, Math.min(64, options.length));
  const chars: string[] = [];

  // Guarantee at least one character from each enabled pool
  for (const pool of pools) {
    if (chars.length < length && pool.length > 0) {
      chars.push(pool[cryptoRandomInt(pool.length)]);
    }
  }

  while (chars.length < length) {
    chars.push(combined[cryptoRandomInt(combined.length)]);
  }

  return secureShuffle(chars).join('');
}

export interface PasswordStrength {
  entropyBits: number;
  score: 1 | 2 | 3 | 4;
  label: 'Weak' | 'Fair' | 'Strong' | 'Very Strong';
  barColor: string;
  textColor: string;
}

export function evaluatePasswordStrength(password: string): PasswordStrength {
  if (!password) {
    return {
      entropyBits: 0,
      score: 1,
      label: 'Weak',
      barColor: 'bg-rose-500',
      textColor: 'text-rose-400',
    };
  }

  let pool = 0;
  if (/[a-z]/.test(password)) pool += 26;
  if (/[A-Z]/.test(password)) pool += 26;
  if (/[0-9]/.test(password)) pool += 10;
  if (/[^a-zA-Z0-9\s]/.test(password)) pool += 32;
  if (/\s/.test(password)) pool += 4;
  pool = Math.max(pool, 10);

  // Penalize repeated character runs slightly
  const uniqueChars = new Set(password).size;
  const diversityFactor = Math.min(1, uniqueChars / Math.min(password.length, 12));
  const rawEntropy = password.length * Math.log2(pool);
  const entropyBits = Math.round(rawEntropy * (0.65 + 0.35 * diversityFactor));

  if (entropyBits < 42) {
    return {
      entropyBits,
      score: 1,
      label: 'Weak',
      barColor: 'bg-rose-500',
      textColor: 'text-rose-400',
    };
  }
  if (entropyBits < 64) {
    return {
      entropyBits,
      score: 2,
      label: 'Fair',
      barColor: 'bg-amber-500',
      textColor: 'text-amber-400',
    };
  }
  if (entropyBits < 88) {
    return {
      entropyBits,
      score: 3,
      label: 'Strong',
      barColor: 'bg-emerald-500',
      textColor: 'text-emerald-400',
    };
  }
  return {
    entropyBits,
    score: 4,
    label: 'Very Strong',
    barColor: 'bg-emerald-400',
    textColor: 'text-emerald-300',
  };
}
