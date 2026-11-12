// The emojis of the emoji picker (data.json, from emoji-mart's data like Session Desktop's picker:
// see scripts/gen-emoji.mjs): loading, search, skin tones, and which ones this system can show.

/** [emoji, name, search terms, Unicode emoji version, skin tones (1: the usual rule, or the five toned emojis)] */
export type EmojiEntry = [string, string, string, number, (1 | Array<string>)?];
export type EmojiData = { categories: Array<[string, Array<number>]>; emojis: Array<EmojiEntry> };

export const CATEGORY_NAMES: Record<string, string> = {
  frequent: 'Frequently used',
  people: 'Smileys & People',
  nature: 'Animals & Nature',
  foods: 'Food & Drink',
  activity: 'Activity',
  places: 'Travel & Places',
  objects: 'Objects',
  symbols: 'Symbols',
  flags: 'Flags',
};

/** emoji-mart's skin tone names; 0 is the default (yellow) */
export const SKIN_TONES = ['Default', 'Light', 'Medium-Light', 'Medium', 'Medium-Dark', 'Dark'];
const MODIFIERS = ['\u{1F3FB}', '\u{1F3FC}', '\u{1F3FD}', '\u{1F3FE}', '\u{1F3FF}'];

let loading: Promise<EmojiData> | null = null;

/** The emoji list, loaded the first time it is needed (from this site, like the rest of the app). */
export function loadEmojiData(): Promise<EmojiData> {
  loading ??= import('./data.json').then(m => m.default as EmojiData);
  return loading;
}

/** The emoji in skin tone `tone` (1-5), when it has skin tones. */
export function withSkinTone(e: EmojiEntry, tone: number): string {
  const tones = e[4];
  if (!tones || tone < 1 || tone > 5) return e[0];
  if (tones !== 1) return tones[tone - 1];
  const [first, ...rest] = [...e[0]];
  if (rest[0] === '\uFE0F') rest.shift();
  return first + MODIFIERS[tone - 1] + rest.join('');
}

/** emoji-mart's search: every word starts one of an emoji's terms (its id, name, keywords, emoticons); earlier terms first. */
export function searchEmojis(data: EmojiData, query: string, maxVersion = Infinity, limit = 90): Array<EmojiEntry> {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const scored: Array<{ e: EmojiEntry; score: number }> = [];
  for (const e of data.emojis) {
    if (e[3] > maxVersion) continue;
    if (words.length === 1 && e[0] === words[0]) {
      scored.push({ e, score: -1 });
      continue;
    }
    const terms = ` ${e[2]}`;
    let score = 0;
    for (const w of words) {
      const at = terms.indexOf(` ${w}`);
      if (at < 0) {
        score = -2;
        break;
      }
      score += at;
    }
    if (score >= 0) scored.push({ e, score });
  }
  scored.sort((a, b) => a.score - b.score);
  return scored.slice(0, limit).map(s => s.e);
}

// ----------------------------------------------------------------------- what the system can show

/** one emoji of each newer emoji version (emoji-mart NativeSupport) */
const VERSION_SAMPLES: Array<[number, string]> = [
  [15, '\u{1FAE8}'],
  [14, '\u{1FAE0}'],
  [13.1, '\u{1F636}\u200D\u{1F32B}\uFE0F'],
  [13, '\u{1F978}'],
  [12.1, '\u{1F9D1}\u200D\u{1F9B0}'],
  [12, '\u{1F971}'],
  [11, '\u{1F970}'],
  [5, '\u{1F92A}'],
  [4, '\u{2695}\uFE0F'],
  [3, '\u{1F927}'],
  [2, '\u{1F441}\uFE0F\u200D\u{1F5E8}\uFE0F'],
  [1, '\u{1F643}'],
];

let supported: number | null = null;

/**
 * The newest emoji version this system draws as one color emoji (emoji-mart's check: in color it
 * looks the same whatever the text color). Where that cannot be told (a browser that disturbs
 * canvas reads against fingerprinting), all of them.
 */
export function supportedEmojiVersion(): number {
  if (supported !== null) return supported;
  supported = 15;
  try {
    const W = 20;
    const canvas = document.createElement('canvas');
    canvas.width = W * 2;
    canvas.height = W;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return supported;
    ctx.font = `${Math.floor(W * 0.8)}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", "Segoe UI Symbol", sans-serif`;
    ctx.textBaseline = 'top';
    const shows = (emoji: string) => {
      ctx.clearRect(0, 0, W * 2, W);
      ctx.fillStyle = '#ff0000';
      ctx.fillText(emoji, 0, 0);
      ctx.fillStyle = '#0000ff';
      ctx.fillText(emoji, W, 0);
      const a = ctx.getImageData(0, 0, W, W).data;
      let i = 0;
      while (i < a.length && !a[i + 3]) i += 4;
      if (i >= a.length) return false;
      const b = ctx.getImageData(W + ((i / 4) % W), Math.floor(i / 4 / W), 1, 1).data;
      return a[i] === b[0] && a[i + 2] === b[2] && ctx.measureText(emoji).width < W;
    };
    for (const [version, emoji] of VERSION_SAMPLES) {
      if (shows(emoji)) {
        supported = version;
        return supported;
      }
    }
    // not even the oldest: the check does not work here
    supported = 15;
  } catch {
    supported = 15;
  }
  return supported;
}
