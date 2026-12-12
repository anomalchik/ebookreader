const EN_VOWELS = new Set('aeiouy'.split(''));

const INSEPARABLE_DIGRAPHS = new Set([
  'ch', 'sh', 'th', 'ph', 'wh', 'ck', 'qu', 'ng', 'gh', 'tr', 'dr', 'pr', 'br',
  'cr', 'gr', 'fr', 'pl', 'bl', 'cl', 'gl', 'fl', 'st', 'sp', 'sk', 'sc', 'sm',
  'sn', 'sw', 'str', 'spr', 'scr', 'spl', 'thr', 'shr',
]);

// Compact Liang-style weighted patterns for common English morphology & syllables.
// Odd numbers indicate valid break points; even numbers inhibit breaks.
const EN_PATTERNS: readonly string[] = [
  '.anti5', '.auto5', '.co4', '.com3', '.con3', '.coun3ter5', '.de3', '.dis5',
  '.ex3', '.ex4tra5', '.fore5', '.hy3per5', '.in3', '.in4ter5', '.in4tra5',
  '.mac3ro5', '.mic3ro5', '.mid3', '.mis5', '.mo3no5', '.mul3ti5', '.non5',
  '.out5', '.o3ver5', '.pa3ra5', '.post5', '.pre3', '.pro3', '.re3', '.se3mi5',
  '.sub5', '.su3per5', '.trans5', '.un3', '.un4der5', '.u3ni5',
  '5a3ble.', '5i3ble.', '5tion.', '5tions.', '5sion.', '5sions.', '5ment.', '5ments.',
  '5ness.', '5less.', '5ful.', '5ful3ly.', '3ing.', '3ings.', '5ious.', '5eous.',
  '5a3tive.', '5i3tive.', '3i3ty.', '3i3ties.', '5i3cal.', '5al3ly.', '5ship.',
  '5ward.', '5wise.', '3ize.', '3ise.', '3i3fy.', '3ist.', '3ism.', '3ous.',
  '3ive.', '3ance.', '3ence.', '3a3ry.', '3e3ry.', '3o3ry.', '3age.', '3ure.',
  '5dom.', '5hood.', '5like.', '5some.', '5graph.', '5lo3gy.', '5pho3ny.',
  // Double consonants
  'b3b', 'c3c', 'd3d', 'f3f', 'g3g', 'l3l', 'm3m', 'n3n', 'p3p', 'r3r', 's3s', 't3t', 'z3z',
  // Protect inseparable digraphs
  'c4h', 's4h', 't4h', 'p4h', 'w4h', 'c4k', 'q4u', 'g4h', 'n4g',
  // Common syllable boundaries
  '1ba', '1be', '1bi', '1bo', '1bu', '1ca', '1ce', '1ci', '1co', '1cu',
  '1da', '1de', '1di', '1do', '1du', '1fa', '1fe', '1fi', '1fo', '1fu',
  '1ga', '1ge', '1gi', '1go', '1gu', '1ha', '1he', '1hi', '1ho', '1hu',
  '1ja', '1je', '1ji', '1jo', '1ju', '1ka', '1ke', '1ki', '1ko', '1ku',
  '1la', '1le', '1li', '1lo', '1lu', '1ma', '1me', '1mi', '1mo', '1mu',
  '1na', '1ne', '1ni', '1no', '1nu', '1pa', '1pe', '1pi', '1po', '1pu',
  '1ra', '1re', '1ri', '1ro', '1ru', '1sa', '1se', '1si', '1so', '1su',
  '1ta', '1te', '1ti', '1to', '1tu', '1va', '1ve', '1vi', '1vo', '1vu',
  '1wa', '1we', '1wi', '1wo', '1wu', '1za', '1ze', '1zi', '1zo', '1zu',
  // Avoid breaking silent final -e or short endings
  '2e.', '2es.', '2ed.', '4er.', '4ly.',
  // Consonant + le endings (ta-ble, sim-ple)
  '1b2le.', '1c2le.', '1d2le.', '1f2le.', '1g2le.', '1k2le.', '1p2le.', '1t2le.', '1z2le.',
];

interface ParsedPattern {
  chars: string;
  levels: number[];
}

const COMPILED_PATTERNS: ParsedPattern[] = EN_PATTERNS.map((raw) => {
  let chars = '';
  const levels: number[] = [];
  let pendingLevel = 0;

  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch >= '0' && ch <= '9') {
      pendingLevel = Number(ch);
    } else {
      levels.push(pendingLevel);
      pendingLevel = 0;
      chars += ch;
    }
  }
  levels.push(pendingLevel);

  return { chars, levels };
});

function hasVowel(str: string, start: number, end: number): boolean {
  for (let i = start; i < end; i++) {
    if (EN_VOWELS.has(str[i])) return true;
  }
  return false;
}

/**
 * Computes valid hyphenation break indices for an English word using Knuth-Liang pattern levels.
 * Minimum 2 chars on the left, 3 chars on the right.
 */
export function getEnBreakPoints(word: string): number[] {
  const len = word.length;
  if (len < 5) return [];

  const lower = word.toLowerCase();
  const padded = `.${lower}.`;
  const levels = new Uint8Array(padded.length + 1);

  for (const pat of COMPILED_PATTERNS) {
    let idx = padded.indexOf(pat.chars);
    while (idx !== -1) {
      for (let k = 0; k < pat.levels.length; k++) {
        if (pat.levels[k] > levels[idx + k]) {
          levels[idx + k] = pat.levels[k];
        }
      }
      idx = padded.indexOf(pat.chars, idx + 1);
    }
  }

  const breaks: number[] = [];
  const minLeft = 2;
  const minRight = 3;

  for (let i = minLeft; i <= len - minRight; i++) {
    // Position `i` in `word` maps to position `i + 1` in `.word.`
    if (levels[i + 1] % 2 === 1) {
      if (!hasVowel(lower, 0, i) || !hasVowel(lower, i, len)) continue;
      // Guard against splitting common consonant digraphs
      const pair = lower.slice(i - 1, i + 1);
      if (INSEPARABLE_DIGRAPHS.has(pair)) continue;
      breaks.push(i);
    }
  }

  return breaks;
}
