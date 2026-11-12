// Builds src/ui/emoji/data.json, the emoji list of the emoji picker, from emoji-mart's data (the
// same data as Session Desktop's picker; MIT license, Copyright (c) Missive):
//
//   npm pack @emoji-mart/data@1.2.1 && tar -xzf emoji-mart-data-1.2.1.tgz package/sets/15/native.json
//   node scripts/gen-emoji.mjs package/sets/15/native.json
//
// Each emoji: [emoji, name, search terms, Unicode emoji version, skin tones?], where skin tones is
// 1 when the five tones follow the usual rule (the modifier after the first character) or the five
// toned emojis themselves.
import fs from 'node:fs';
import path from 'node:path';

const src = process.argv[2];
if (!src) {
  console.error('usage: node scripts/gen-emoji.mjs path/to/sets/15/native.json');
  process.exit(1);
}
const data = JSON.parse(fs.readFileSync(src, 'utf8'));
const MODIFIERS = ['\u{1F3FB}', '\u{1F3FC}', '\u{1F3FD}', '\u{1F3FE}', '\u{1F3FF}'];

/** the toned emoji by the usual rule: the modifier after the first character (instead of a VS16 there) */
function toned(base, modifier) {
  const [first, ...rest] = [...base];
  if (rest[0] === '\uFE0F') rest.shift();
  return first + modifier + rest.join('');
}

const index = new Map();
const emojis = [];
const categories = [];
for (const cat of data.categories) {
  const list = [];
  for (const id of cat.emojis) {
    const e = data.emojis[id];
    if (!e) continue;
    if (!index.has(id)) {
      const base = e.skins[0].native;
      const terms = new Set([id.toLowerCase()]);
      for (const w of e.name.toLowerCase().split(/[-_\s]+/)) if (w) terms.add(w);
      for (const k of e.keywords ?? []) terms.add(k.toLowerCase());
      for (const k of e.emoticons ?? []) terms.add(k.toLowerCase());
      const entry = [base, e.name, [...terms].join(' '), e.version];
      if (e.skins.length === 6) {
        const tones = e.skins.slice(1).map(s => s.native);
        entry.push(tones.every((t, i) => t === toned(base, MODIFIERS[i])) ? 1 : tones);
      }
      index.set(id, emojis.length);
      emojis.push(entry);
    }
    list.push(index.get(id));
  }
  categories.push([cat.id, list]);
}

const out = path.resolve(import.meta.dirname, '../src/ui/emoji/data.json');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify({ categories, emojis }));
console.log(`${emojis.length} emojis in ${categories.length} categories: ${out} (${fs.statSync(out).size} bytes)`);
