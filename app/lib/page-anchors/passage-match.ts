export interface TextSection {
  readonly index: number;
  readonly text: string;
}

export interface PassageRange {
  readonly sectionIndex: number;
  readonly start: number;
  readonly end: number;
}

interface Word {
  readonly value: string;
  readonly section: number;
  readonly start: number;
  readonly end: number;
}

interface WordWindow {
  readonly from: number;
  readonly to: number;
}

export interface BookWords {
  readonly words: readonly Word[];
  readonly shingles: ReadonlyMap<string, readonly number[]>;
  readonly sections: readonly TextSection[];
}

export interface PageMatch {
  readonly window: WordWindow;
  readonly start: PassageRange;
}

const SHINGLE_WORDS = 3;
const DRIFT_WORDS = 24;
const MIN_PAGE_SCORE = 0.25;
const MIN_PAGE_VOTES = 4;
const MAX_PASSAGE_COST = 0.34;
const MIN_UNLOCATED_PASSAGE_WORDS = 5;
const MAX_CANDIDATE_WINDOWS = 12;

function wordsOf(text: string): Omit<Word, "section">[] {
  return Array.from(text.matchAll(/[\p{L}\p{N}]+(?:[’'][\p{L}\p{N}]+)*/gu), (match) => ({
    value: match[0]
      .normalize("NFKD")
      .replace(/[^\p{L}\p{N}]/gu, "")
      .toLowerCase(),
    start: match.index,
    end: match.index + match[0].length,
  }));
}

function shingle(words: readonly { readonly value: string }[], index: number): string {
  let key = "";
  for (let offset = 0; offset < SHINGLE_WORDS; offset += 1)
    key += `${words[index + offset]!.value} `;
  return key;
}

export function indexBookWords(sections: readonly TextSection[]): BookWords {
  const words: Word[] = [];
  for (const section of sections) {
    for (const word of wordsOf(section.text)) words.push({ ...word, section: section.index });
  }
  const shingles = new Map<string, number[]>();
  for (let index = 0; index + SHINGLE_WORDS <= words.length; index += 1) {
    const key = shingle(words, index);
    const found = shingles.get(key);
    if (found) found.push(index);
    else shingles.set(key, [index]);
  }
  return { words, shingles, sections };
}

export function locatePage(book: BookWords, pageText: string): PageMatch | null {
  const page = wordsOf(pageText);
  const shingleCount = page.length - SHINGLE_WORDS + 1;
  if (shingleCount < MIN_PAGE_VOTES) return null;

  const hits: { readonly page: number; readonly book: number }[] = [];
  const votes = new Map<number, number>();
  for (let index = 0; index < shingleCount; index += 1) {
    const buckets = new Set<number>();
    for (const found of book.shingles.get(shingle(page, index)) ?? []) {
      hits.push({ page: index, book: found });
      const bucket = Math.floor((found - index) / DRIFT_WORDS);
      buckets.add(bucket).add(bucket + 1);
    }
    for (const bucket of buckets) votes.set(bucket, (votes.get(bucket) ?? 0) + 1);
  }

  let best = 0;
  let bestVotes = 0;
  for (const [bucket, count] of votes) {
    if (count > bestVotes) {
      best = bucket;
      bestVotes = count;
    }
  }
  if (bestVotes < MIN_PAGE_VOTES || bestVotes / shingleCount < MIN_PAGE_SCORE) return null;

  const aligned = hits.filter((hit) => {
    const bucket = Math.floor((hit.book - hit.page) / DRIFT_WORDS);
    return bucket === best || bucket + 1 === best;
  });
  const firstHit = aligned.reduce((left, right) => (right.page < left.page ? right : left));
  const from = Math.max(0, firstHit.book - firstHit.page);
  const lastBook = aligned.reduce((last, hit) => Math.max(last, hit.book), 0);
  const to = Math.min(
    book.words.length,
    Math.max(lastBook + SHINGLE_WORDS, from + page.length) + DRIFT_WORDS,
  );
  const word = book.words[firstHit.book]!;
  return {
    window: { from: Math.max(0, from - DRIFT_WORDS), to },
    start: { sectionIndex: word.section, start: word.start, end: word.end },
  };
}

function editDistance(left: string, right: string): number {
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let row = 1; row <= left.length; row += 1) {
    const current = [row];
    for (let column = 1; column <= right.length; column += 1) {
      current.push(
        Math.min(
          previous[column]! + 1,
          current[column - 1]! + 1,
          previous[column - 1]! + (left[row - 1] === right[column - 1] ? 0 : 1),
        ),
      );
    }
    previous = current;
  }
  return previous[right.length]!;
}

function substitutionCost(left: string, right: string): number {
  if (left === right) return 0;
  const longest = Math.max(left.length, right.length);
  if (Math.abs(left.length - right.length) > longest / 2) return 1;
  return Math.min(1, (editDistance(left, right) / longest) * 1.5);
}

interface Alignment {
  readonly from: number;
  readonly to: number;
  readonly cost: number;
}

function alignPassage(
  book: BookWords,
  passage: readonly { readonly value: string }[],
  window: WordWindow,
): Alignment[] {
  let costs = Array.from({ length: passage.length + 1 }, (_, row) => row);
  let starts = Array.from({ length: passage.length + 1 }, () => window.from);
  const alignments: Alignment[] = [];
  const substitutions = new Map<string, readonly number[]>();
  for (let index = window.from; index < window.to; index += 1) {
    const word = book.words[index]!.value;
    let substitution = substitutions.get(word);
    if (!substitution) {
      substitution = passage.map(({ value }) => substitutionCost(value, word));
      substitutions.set(word, substitution);
    }
    const nextCosts = [0];
    const nextStarts = [index + 1];
    for (let row = 1; row <= passage.length; row += 1) {
      const replace = costs[row - 1]! + substitution[row - 1]!;
      const skipBook = costs[row]! + 1;
      const skipPassage = nextCosts[row - 1]! + 1;
      const cost = Math.min(replace, skipBook, skipPassage);
      nextCosts.push(cost);
      nextStarts.push(
        cost === replace
          ? row === 1
            ? index
            : starts[row - 1]!
          : cost === skipBook
            ? starts[row]!
            : nextStarts[row - 1]!,
      );
    }
    costs = nextCosts;
    starts = nextStarts;
    const from = starts[passage.length]!;
    if (from <= index) {
      alignments.push({ from, to: index + 1, cost: costs[passage.length]! / passage.length });
    }
  }
  return alignments;
}

function likelyWindows(
  book: BookWords,
  before: readonly { readonly value: string }[],
  passage: readonly { readonly value: string }[],
): WordWindow[] {
  const query = [...before, ...passage];
  const votes = new Map<number, number>();
  for (let index = 0; index + SHINGLE_WORDS <= query.length; index += 1) {
    const buckets = new Set<number>();
    for (const found of book.shingles.get(shingle(query, index)) ?? []) {
      const bucket = Math.floor((found - index) / DRIFT_WORDS);
      buckets.add(bucket).add(bucket + 1);
    }
    for (const bucket of buckets) votes.set(bucket, (votes.get(bucket) ?? 0) + 1);
  }
  return [...votes]
    .sort((left, right) => right[1] - left[1] || left[0] - right[0])
    .slice(0, MAX_CANDIDATE_WINDOWS)
    .map(([bucket]) => {
      const start = bucket * DRIFT_WORDS + before.length;
      return {
        from: Math.max(0, start - 2 * DRIFT_WORDS),
        to: Math.min(book.words.length, start + passage.length + 2 * DRIFT_WORDS),
      };
    });
}

function precedingAgreement(book: BookWords, from: number, before: readonly string[]): number {
  let agreement = 0;
  for (let offset = 1; offset <= before.length; offset += 1) {
    const word = book.words[from - offset];
    if (word && substitutionCost(before.at(-offset)!, word.value) < 0.5) agreement += 1;
  }
  return agreement;
}

function closingPunctuation(text: string, quote: string): number {
  const marked = quote.match(/[^\p{L}\p{N}\s“”"‘’']*(?=[“”"‘’']*$)/u)?.[0] ?? "";
  let length = 0;
  while (length < marked.length && text[length] === marked[length]) length += 1;
  return length;
}

export function matchPassage(
  book: BookWords,
  quote: string,
  options: { readonly page: PageMatch | null; readonly before?: string },
): PassageRange | null {
  const passage = wordsOf(quote);
  if (passage.length === 0) return null;
  if (!options.page && passage.length < MIN_UNLOCATED_PASSAGE_WORDS) return null;

  const beforeWords = wordsOf(options.before ?? "").slice(-6);
  const before = beforeWords.map((word) => word.value);
  const windows = options.page ? [options.page.window] : likelyWindows(book, beforeWords, passage);
  let best: Alignment | null = null;
  let bestScore = Infinity;
  for (const alignment of windows.flatMap((window) => alignPassage(book, passage, window))) {
    if (alignment.cost > MAX_PASSAGE_COST) continue;
    const agreement =
      before.length > 0 ? precedingAgreement(book, alignment.from, before) / before.length : 0;
    const score = alignment.cost - agreement * 0.3;
    if (score < bestScore) {
      best = alignment;
      bestScore = score;
    }
  }
  if (!best) return null;

  const matched = book.words.slice(best.from, best.to);
  const counts = new Map<number, number>();
  for (const word of matched) counts.set(word.section, (counts.get(word.section) ?? 0) + 1);
  const [sectionIndex] = [...counts].reduce((left, right) => (right[1] > left[1] ? right : left));
  const inSection = matched.filter((word) => word.section === sectionIndex);
  const end = inSection.at(-1)!.end;
  const text = book.sections.find((section) => section.index === sectionIndex)!.text;
  const closing = closingPunctuation(text.slice(end, end + 8), quote.trim());
  return { sectionIndex, start: inSection[0]!.start, end: end + closing };
}
