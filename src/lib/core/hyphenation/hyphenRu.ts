const RU_VOWELS = new Set('аеёиоуыэюя'.split(''));
const RU_MODIFIERS = new Set(['ь', 'ъ', 'й']);
const RU_SONORANTS = new Set(['р', 'л', 'м', 'н', 'й']);
const VALID_ONSET_CLUSTERS = new Set([
  'бл', 'бр', 'вл', 'вр', 'вз', 'вс', 'гл', 'гр', 'гв', 'дв', 'дл', 'др',
  'зв', 'зд', 'зл', 'зм', 'зн', 'кв', 'кл', 'кн', 'кр', 'мн', 'пл', 'пр',
  'св', 'ск', 'сл', 'см', 'сн', 'сп', 'ст', 'тв', 'тр', 'фл', 'фр', 'хв',
  'хл', 'хр', 'чт', 'шк', 'шл', 'шм', 'шн', 'шп', 'шр', 'шт',
]);

function isVowel(ch: string): boolean {
  return RU_VOWELS.has(ch);
}

function hasVowel(str: string, start: number, end: number): boolean {
  for (let i = start; i < end; i++) {
    if (RU_VOWELS.has(str[i])) return true;
  }
  return false;
}

/**
 * Computes valid hyphenation break indices for a Russian word.
 * Follows Russian orthographic hyphenation rules:
 * - Minimum 2 letters on left and right
 * - Each side must contain at least one vowel
 * - Never break before ь, ъ, й (always keep them with the left syllable)
 * - Breaks double consonants (кас-са), vowel-vowel (по-эт), V-CV (мо-ло-ко), and consonant clusters.
 */
export function getRuBreakPoints(word: string): number[] {
  const len = word.length;
  if (len < 4) return [];

  const lower = word.toLowerCase();
  const breaks: number[] = [];

  for (let i = 2; i <= len - 2; i++) {
    const prev = lower[i - 1];
    const curr = lower[i];
    const next = i + 1 < len ? lower[i + 1] : '';

    // Never leave ь, ъ, й at the start of the next line
    if (RU_MODIFIERS.has(curr)) continue;

    // Both parts must have at least one vowel
    if (!hasVowel(lower, 0, i) || !hasVowel(lower, i, len)) continue;

    // Rule 1: Immediately after ь, ъ, й
    if (RU_MODIFIERS.has(prev)) {
      breaks.push(i);
      continue;
    }

    // Rule 2: Between two identical consonants (кас-са, груп-па)
    if (!isVowel(prev) && !isVowel(curr) && prev === curr) {
      breaks.push(i);
      continue;
    }

    // Rule 3: Vowel followed by vowel (по-эт, во-ин)
    if (isVowel(prev) && isVowel(curr)) {
      breaks.push(i);
      continue;
    }

    // Rule 4: Vowel followed by consonant + vowel (мо-ло-ко, кни-га)
    if (isVowel(prev) && !isVowel(curr) && next && isVowel(next)) {
      breaks.push(i);
      continue;
    }

    // Rule 5: Vowel followed by a valid two-consonant onset + vowel (про-стой, о-кно)
    if (
      isVowel(prev) &&
      !isVowel(curr) &&
      next &&
      !isVowel(next) &&
      i + 2 < len &&
      isVowel(lower[i + 2]) &&
      VALID_ONSET_CLUSTERS.has(curr + next) &&
      !RU_SONORANTS.has(curr)
    ) {
      breaks.push(i);
      continue;
    }

    // Rule 6: Between two consonants (consonant cluster split: кар-та, ок-но, мар-шрут)
    if (!isVowel(prev) && !isVowel(curr)) {
      // Avoid breaking right after a single consonant at the start of the word (already covered by hasVowel(0, i))
      // Prefer breaking after sonorants or before valid onsets / single consonant+vowel
      const pair = prev + curr;
      if (RU_SONORANTS.has(prev) || !VALID_ONSET_CLUSTERS.has(pair)) {
        breaks.push(i);
      }
    }
  }

  return breaks;
}
