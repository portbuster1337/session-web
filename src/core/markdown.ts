// Markdown in chat messages: a small subset, parsed into a tree that the UI turns into elements
// itself. Nothing is ever interpreted as HTML: everything is text unless it is one of these:
//
//   **bold**   *italic*   _italic_   ~~strikethrough~~   `code`   ```code blocks```
//   > quotes   - lists   1. numbered lists
//
// A backslash before * _ ~ or ` keeps it from formatting (both stay visible: nothing typed is ever
// hidden, so a ¯\_(ツ)_/¯ or a C:\_temp path from the official apps shows as sent). Code blocks
// work like in session-desktop (```…```, anywhere in the text).
//
// Links are only web addresses written out in full (http/https), and not "sneaky" ones (the same
// checks as session-desktop's LinkPreviews.isLinkSneaky). [text](url) does not make a link that
// shows other text, ![](url) loads no image (it could be from anywhere), and HTML stays text: an
// address is shown, and linked, exactly as it is written.
//
// Formatting must start and end at word boundaries and does not cross lines, so ordinary text
// stays as it is: 2*3*4, snake_case_names, file_name_v2.txt, ~5 minutes, a * b. Messages are sent
// exactly as typed; the official apps show them as plain text.

export type Inline =
  | { t: 'text'; v: string }
  | { t: 'link'; v: string; href: string }
  | { t: 'code'; v: string }
  | { t: 'strong' | 'em' | 'del'; c: Array<Inline> };

export type Block =
  | { t: 'para'; lines: Array<Array<Inline>> }
  /** a code block, with the language written after the opening backticks (```py) */
  | { t: 'pre'; v: string; lang?: string }
  | { t: 'quote'; c: Array<Block> }
  | { t: 'list'; ordered: boolean; items: Array<{ n: number; c: Array<Block> }> };

/** longer texts are shown as plain text with links */
const MAX_INPUT = 20_000;
/** quotes and lists inside each other */
const MAX_DEPTH = 3;
/** formatting inside formatting */
const MAX_NESTING = 8;
const MAX_HREF = 2048;

// ------------------------------------------------------------------------------------------ links

const URL_RE = /\bhttps?:\/\/[^\s<>"'`]+/gi;
/** invisible and direction-changing characters, which can make an address look like another */
const INVISIBLE = /[\u00ad\u061c\u115f\u1160\u17b4\u17b5\u180e\u200b-\u200f\u202a-\u202e\u2060-\u206f\u3164\ufe00-\ufe0f\ufeff\uffa0]/;

/** session-desktop isLinkSneaky: links that could hide where they really go are not links */
export function isSafeLink(url: string): boolean {
  if (url.length > MAX_HREF || INVISIBLE.test(url)) return false;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
  if (u.username || u.password) return false;
  const host = u.hostname;
  if (!host || host.length > 253 || host.includes('%')) return false;
  const labels = host.split('.');
  if (labels.length < 2 || labels.some(l => !l)) return false;
  // the host as written: in punycode, or mixing ASCII and other characters (e.g. Latin and
  // Cyrillic letters), it can look like another one
  const written = url
    .replace(/^https?:\/\//i, '')
    .split(/[/?#]/)[0]
    .replace(/:\d*$/, '')
    .toLowerCase();
  if (written.includes('%') || written.split('.').some(l => l.startsWith('xn--'))) return false;
  const letters = written.replace(/\./g, '');
  // eslint-disable-next-line no-control-regex
  const ascii = /[\x00-\x7f]/;
  // eslint-disable-next-line no-control-regex
  if (ascii.test(letters) && letters.replace(/[\x00-\x7f]/g, '').length > 0) return false;
  // after the host, only characters that URLs are made of (RFC 3986), as written
  const rest = url.replace(/^https?:\/\/[^/?#]*/i, '');
  for (const ch of rest) if (!URI_CHARACTERS.test(ch)) return false;
  return true;
}

/** session-desktop VALID_URI_CHARACTERS */
const URI_CHARACTERS = /^[A-Za-z0-9%:/?#[\]@!$&'()*+,;=\-._~]$/;

/** Web addresses in a line: [start, end) and the address to open. */
export function findLinks(line: string): Array<{ start: number; end: number; href: string }> {
  const out: Array<{ start: number; end: number; href: string }> = [];
  URL_RE.lastIndex = 0;
  for (let m = URL_RE.exec(line); m; m = URL_RE.exec(line)) {
    let url = m[0];
    // (far too long to be shown as a link anyway)
    if (url.length > MAX_HREF + 64) continue;
    // punctuation after an address is not part of it, unless it closes a bracket inside it
    const n: Record<string, number> = { '(': 0, ')': 0, '[': 0, ']': 0, '{': 0, '}': 0 };
    for (const ch of url) if (ch in n) n[ch]++;
    const opener: Record<string, string> = { ')': '(', ']': '[', '}': '{' };
    for (;;) {
      const last = url[url.length - 1];
      if (!('.,;:!?*_~\'"'.includes(last) || (last in opener && n[opener[last]] < n[last]))) break;
      if (last in n) n[last]--;
      url = url.slice(0, -1);
    }
    if (url.length > 'https://'.length && isSafeLink(url)) out.push({ start: m.index, end: m.index + url.length, href: new URL(url).href });
    URL_RE.lastIndex = m.index + Math.max(1, url.length);
  }
  return out;
}

// ----------------------------------------------------------------------------------------- inline

type Delim = '**' | '*' | '_' | '~~';
type Tok = { t: 'text'; v: string } | { t: 'node'; node: Inline } | { t: 'delim'; d: Delim; open: boolean; close: boolean };

const ESCAPABLE = '\\`*_~';
const isSpace = (c: string) => c === '' || /\s/u.test(c);
/** scripts written without spaces between words */
const NO_SPACES = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
/** formatting does not start or end inside a word (2*3*4, snake_case), except in those scripts (with * and ~) */
const isWordChar = (c: string, d: string) => /[\p{L}\p{N}]/u.test(c) && (d === '_' || !NO_SPACES.test(c));
/** what formatted text may start with: not other punctuation or symbols, so >_< or ^_^ stay as they are */
const startsText = (c: string) => /[\p{L}\p{N}\p{Extended_Pictographic}\p{Sc}([{"'“‘«¿¡#@%&+*_~`]/u.test(c);
/** what formatted text may end with */
const endsText = (c: string) => /[\p{L}\p{N}\p{Extended_Pictographic}\p{Sc})\]}"'”’».,!?:;…%#+*_~`]/u.test(c);
const KIND: Record<Delim, 'strong' | 'em' | 'del'> = { '**': 'strong', '*': 'em', _: 'em', '~~': 'del' };

/** for each run of backticks, the next run of the same length (a code span closes with it) */
function backtickRuns(line: string): Map<number, { len: number; close: number }> {
  const runs: Array<{ pos: number; len: number }> = [];
  for (let i = 0; i < line.length; ) {
    if (line[i] !== '`') {
      i++;
      continue;
    }
    let n = 1;
    while (line[i + n] === '`') n++;
    runs.push({ pos: i, len: n });
    i += n;
  }
  const out = new Map<number, { len: number; close: number }>();
  const nextOfLen = new Map<number, number>();
  for (let k = runs.length - 1; k >= 0; k--) {
    const r = runs[k];
    out.set(r.pos, { len: r.len, close: nextOfLen.get(r.len) ?? -1 });
    nextOfLen.set(r.len, r.pos);
  }
  return out;
}

/** the whole character (code point) at / before a position, '' at the ends */
const codePointAt = (s: string, i: number) => (i < s.length ? String.fromCodePoint(s.codePointAt(i)!) : '');
function codePointBefore(s: string, i: number): string {
  if (i <= 0) return '';
  const lo = s.charCodeAt(i - 1);
  return i >= 2 && lo >= 0xdc00 && lo <= 0xdfff ? s.slice(i - 2, i) : s[i - 1];
}

function tokenize(line: string): Array<Tok> {
  const links = findLinks(line);
  const runs = line.includes('`') ? backtickRuns(line) : null;
  const toks: Array<Tok> = [];
  let text = '';
  const pushText = (s: string) => (text += s);
  const flushText = () => {
    if (text) toks.push({ t: 'text', v: text });
    text = '';
  };
  let li = 0;
  for (let i = 0; i < line.length; ) {
    while (li < links.length && links[li].start < i) li++;
    if (li < links.length && links[li].start === i) {
      flushText();
      const l = links[li];
      toks.push({ t: 'node', node: { t: 'link', v: line.slice(l.start, l.end), href: l.href } });
      i = l.end;
      continue;
    }
    const c = line[i];
    if (c === '\\' && i + 1 < line.length && ESCAPABLE.includes(line[i + 1])) {
      pushText(line.slice(i, i + 2));
      i += 2;
      continue;
    }
    if (c === '`') {
      // a code span closes with the next run of exactly as many backticks
      const run = runs?.get(i);
      const n = run?.len ?? 1;
      const close = run?.close ?? -1;
      if (close < 0) {
        pushText(line.slice(i, i + n));
        i += n;
        continue;
      }
      let code = line.slice(i + n, close);
      if (code.length > 2 && code.startsWith(' ') && code.endsWith(' ') && code.trim()) code = code.slice(1, -1);
      flushText();
      toks.push({ t: 'node', node: { t: 'code', v: code } });
      i = close + n;
      continue;
    }
    if (c === '*' || c === '_' || c === '~') {
      let n = 1;
      while (line[i + n] === c) n++;
      const before = codePointBefore(line, i);
      const after = codePointAt(line, i + n);
      const open = startsText(after) && !isWordChar(before, c);
      const close = endsText(before) && !isWordChar(after, c);
      const run = line.slice(i, i + n);
      i += n;
      let parts: Array<Delim> | null = null;
      if (c === '*' && n === 1) parts = ['*'];
      else if (c === '*' && n === 2) parts = ['**'];
      else if (c === '*' && n === 3) parts = open && !close ? ['**', '*'] : ['*', '**'];
      else if (c === '_' && n === 1) parts = ['_'];
      else if (c === '~' && n === 2) parts = ['~~'];
      if (!parts || (!open && !close)) {
        pushText(run);
        continue;
      }
      flushText();
      for (const d of parts) toks.push({ t: 'delim', d, open, close });
      continue;
    }
    pushText(c);
    i++;
  }
  flushText();
  return toks;
}

type Frame = { d: Delim | null; children: Array<Inline> };

function appendText(list: Array<Inline>, v: string) {
  if (!v) return;
  const last = list[list.length - 1];
  if (last?.t === 'text') last.v += v;
  else list.push({ t: 'text', v });
}

function appendAll(list: Array<Inline>, nodes: Array<Inline>) {
  for (const n of nodes) {
    if (n.t === 'text') appendText(list, n.v);
    else list.push(n);
  }
}

/** One line of text with its formatting. */
export function parseInline(line: string): Array<Inline> {
  const stack: Array<Frame> = [{ d: null, children: [] }];
  const top = () => stack[stack.length - 1];
  for (const tok of tokenize(line)) {
    if (tok.t === 'text') appendText(top().children, tok.v);
    else if (tok.t === 'node') top().children.push(tok.node);
    else {
      let at = -1;
      if (tok.close) {
        for (let k = stack.length - 1; k > 0; k--) {
          if (stack[k].d === tok.d) {
            at = k;
            break;
          }
        }
      }
      if (at > 0 && stack[at].children.length) {
        // what was opened after it, and not closed, is plain text
        while (stack.length - 1 > at) {
          const f = stack.pop()!;
          appendText(top().children, f.d!);
          appendAll(top().children, f.children);
        }
        const f = stack.pop()!;
        top().children.push({ t: KIND[tok.d], c: f.children });
      } else if (tok.open && stack.length <= MAX_NESTING) stack.push({ d: tok.d, children: [] });
      else appendText(top().children, tok.d);
    }
  }
  while (stack.length > 1) {
    const f = stack.pop()!;
    appendText(top().children, f.d!);
    appendAll(top().children, f.children);
  }
  return stack[0].children;
}

/** A line with links only (when formatting is off, or for very long texts). */
export function linksOnly(line: string): Array<Inline> {
  const out: Array<Inline> = [];
  let last = 0;
  for (const l of findLinks(line)) {
    if (l.start > last) out.push({ t: 'text', v: line.slice(last, l.start) });
    out.push({ t: 'link', v: line.slice(l.start, l.end), href: l.href });
    last = l.end;
  }
  if (last < line.length) out.push({ t: 'text', v: line.slice(last) });
  return out;
}

// ----------------------------------------------------------------------------------------- blocks

/** "> " (or a lone ">"): emoticons like >_< are not quotes */
const QUOTE = /^ {0,3}>( |$)/;
const LIST_ITEM = /^( {0,3})([-*+]|(\d{1,3})[.)]) +(\S.*)$/;
const leadingSpaces = (s: string) => s.length - s.trimStart().length;

function parseBlocks(lines: Array<string>, depth: number): Array<Block> {
  const out: Array<Block> = [];
  let para: Array<string> = [];
  let i = 0;
  // blank lines between a paragraph and a quote, list or code block are spacing, not text
  const flush = () => {
    let a = 0;
    let b = para.length;
    if (out.length && out[out.length - 1].t !== 'para') while (a < b && !para[a].trim()) a++;
    if (i < lines.length) while (b > a && !para[b - 1].trim()) b--;
    if (b > a) out.push({ t: 'para', lines: para.slice(a, b).map(parseInline) });
    para = [];
  };
  while (i < lines.length) {
    const line = lines[i];
    if (depth < MAX_DEPTH && QUOTE.test(line)) {
      const inner: Array<string> = [];
      let j = i;
      while (j < lines.length && QUOTE.test(lines[j])) inner.push(lines[j++].replace(/^ {0,3}> ?/, ''));
      flush();
      out.push({ t: 'quote', c: parseBlocks(inner, depth + 1) });
      i = j;
      continue;
    }
    const first = depth < MAX_DEPTH ? LIST_ITEM.exec(line) : null;
    if (first) {
      const indent = first[1].length;
      const ordered = first[3] !== undefined;
      const items: Array<{ n: number; c: Array<Block> }> = [];
      let j = i;
      for (;;) {
        const m = j < lines.length ? LIST_ITEM.exec(lines[j]) : null;
        if (!m || m[1].length !== indent || (m[3] !== undefined) !== ordered) break;
        const body = [m[4]];
        const textAt = indent + m[2].length + 1;
        j++;
        // more lines of the item: indented under it (wrapped text, or a list inside it)
        while (j < lines.length && lines[j].trim() && leadingSpaces(lines[j]) >= indent + 2) {
          body.push(lines[j].slice(Math.min(leadingSpaces(lines[j]), textAt)));
          j++;
        }
        items.push({ n: ordered ? Number(m[3]) : 0, c: parseBlocks(body, depth + 1) });
      }
      flush();
      out.push({ t: 'list', ordered, items });
      i = j;
      continue;
    }
    para.push(line);
    i++;
  }
  flush();
  return out;
}

// Code blocks work like session-desktop's (MessageBody parsePreTags): ```code``` anywhere in the
// text, also within a line. The language is a word right after the opening backticks, on a line
// of its own (```py, ```c++, ```objective-c); anything else there is code. A block closes with
// the next run of as many backticks, so ````…```` can show ``` inside. Without a closing run the
// backticks are just text.

const LANG_LINE = /^[ \t]*([A-Za-z][\w+#.-]{0,31})[ \t]*\n/;

function codeBlock(inner: string): Block | null {
  const m = LANG_LINE.exec(inner);
  // (the line break after the opening backticks and before the closing ones is not code)
  const code = (m ? inner.slice(m[0].length) : inner.replace(/^[ \t]*\n/, '')).replace(/\n[ \t]*$/, '');
  if (!code.trim()) return null;
  return m ? { t: 'pre', v: code, lang: m[1] } : { t: 'pre', v: code };
}

/** runs of three or more backticks: where they start, how long, and the next run as long */
function fences(text: string): Array<{ pos: number; len: number; next: number }> {
  const runs: Array<{ pos: number; len: number; next: number }> = [];
  for (let i = text.indexOf('```'); i >= 0; i = text.indexOf('```', i)) {
    let n = 3;
    while (text[i + n] === '`') n++;
    runs.push({ pos: i, len: n, next: -1 });
    i += n;
  }
  const nextOfLen = new Map<number, number>();
  for (let k = runs.length - 1; k >= 0; k--) {
    runs[k].next = nextOfLen.get(runs[k].len) ?? -1;
    nextOfLen.set(runs[k].len, k);
  }
  return runs;
}

export function parseMarkdown(text: string): Array<Block> {
  const norm = text.replace(/\r\n?/g, '\n');
  if (norm.length > MAX_INPUT) return plainBlocks(norm);
  const runs = norm.includes('```') ? fences(norm) : [];
  const out: Array<Block> = [];
  let textStart = 0;
  let cursor = 0;
  for (const r of runs) {
    if (r.pos < cursor || r.next < 0) continue;
    const close = runs[r.next];
    const block = codeBlock(norm.slice(r.pos + r.len, close.pos));
    cursor = close.pos + close.len;
    if (!block) continue;
    // (like session-desktop: line breaks around a code block are not text of their own)
    const before = norm.slice(textStart, r.pos).trimEnd();
    if (before.trim()) out.push(...parseBlocks((textStart ? before.replace(/^[ \t]*\n+|^[ \t]+/, '') : before).split('\n'), 0));
    out.push(block);
    textStart = cursor;
  }
  if (!textStart) return parseBlocks(norm.split('\n'), 0);
  const after = norm.slice(textStart).replace(/^[ \t]*\n+|^[ \t]+/, '');
  if (after.trim()) out.push(...parseBlocks(after.split('\n'), 0));
  return out;
}

/** Without formatting: the text as it is, with links. */
export function plainBlocks(text: string): Array<Block> {
  return [{ t: 'para', lines: text.replace(/\r\n?/g, '\n').split('\n').map(linksOnly) }];
}

// ------------------------------------------------------------------------------------- plain text

function inlinePlain(nodes: Array<Inline>): string {
  return nodes.map(n => (n.t === 'text' || n.t === 'link' || n.t === 'code' ? n.v : inlinePlain(n.c))).join('');
}

function blocksPlain(blocks: Array<Block>): string {
  return blocks
    .map(b => {
      switch (b.t) {
        case 'para':
          return b.lines.map(inlinePlain).join('\n');
        case 'pre':
          return b.v;
        case 'quote':
          return blocksPlain(b.c);
        case 'list':
          return b.items.map(it => `${b.ordered ? `${it.n}.` : '•'} ${blocksPlain(it.c)}`).join('\n');
      }
    })
    .join('\n');
}

/** The text without the formatting characters (for previews and notifications). */
export function markdownToPlain(text: string): string {
  return blocksPlain(parseMarkdown(text));
}
