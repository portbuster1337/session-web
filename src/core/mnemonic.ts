// Recovery password ("mnemonic") encoding, ported from session-desktop ts/session/crypto/mnemonic.ts
// (itself derived from Electrum / Monero mnemonic code). 16 bytes of seed <-> 12 words + 1 checksum word.
import englishWords from './mnemonic-english.json';
import { fromHex, randomBytes, toHex } from './bytes';

const PREFIX_LEN = 3;
const words: Array<string> = englishWords as Array<string>;
const truncWords: Array<string> = words.map(w => w.slice(0, PREFIX_LEN));

let crcTable: Uint32Array | null = null;
function crc32(str: string): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  const bytes = new TextEncoder().encode(str);
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = crcTable[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export class MnemonicError extends Error {}

function checksumIndex(ws: Array<string>): number {
  let trimmed = '';
  for (const w of ws) trimmed += w.slice(0, PREFIX_LEN);
  return crc32(trimmed) % ws.length;
}

function swapEndian4(str: string): string {
  if (str.length !== 8) throw new MnemonicError(`Invalid input length: ${str.length}`);
  return str.slice(6, 8) + str.slice(4, 6) + str.slice(2, 4) + str.slice(0, 2);
}

export function mnEncode(hex: string): string {
  const n = words.length;
  let s = hex;
  for (let j = 0; j < s.length; j += 8) {
    s = s.slice(0, j) + swapEndian4(s.slice(j, j + 8)) + s.slice(j + 8);
  }
  const out: Array<string> = [];
  for (let i = 0; i < s.length; i += 8) {
    const x = parseInt(s.substr(i, 8), 16);
    const w1 = x % n;
    const w2 = (Math.floor(x / n) + w1) % n;
    const w3 = (Math.floor(Math.floor(x / n) / n) + w2) % n;
    out.push(words[w1], words[w2], words[w3]);
  }
  out.push(out[checksumIndex(out)]);
  return out.join(' ');
}

export function mnDecode(phrase: string): string {
  const n = words.length;
  const wlist = phrase
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (wlist.length < 12) throw new MnemonicError("You've entered too few words, please try again");
  if (wlist.length > 13) throw new MnemonicError("You've entered too many words, please try again");
  if (wlist.length % 3 === 2 || wlist.length % 3 === 0) {
    throw new MnemonicError('You seem to be missing the last word of your recovery password');
  }
  const checksumWord = wlist.pop() as string;
  let out = '';
  for (let i = 0; i < wlist.length; i += 3) {
    const w1 = truncWords.indexOf(wlist[i].slice(0, PREFIX_LEN));
    const w2 = truncWords.indexOf(wlist[i + 1].slice(0, PREFIX_LEN));
    const w3 = truncWords.indexOf(wlist[i + 2].slice(0, PREFIX_LEN));
    if (w1 === -1 || w2 === -1 || w3 === -1) {
      throw new MnemonicError('Some words of your recovery password are not valid');
    }
    const x = w1 + n * ((n - w1 + w2) % n) + n * n * ((n - w2 + w3) % n);
    if (x % n !== w1) throw new MnemonicError('Could not decode your recovery password');
    out += swapEndian4(`0000000${x.toString(16)}`.slice(-8));
  }
  const expected = wlist[checksumIndex(wlist)];
  if (expected.slice(0, PREFIX_LEN) !== checksumWord.slice(0, PREFIX_LEN)) {
    throw new MnemonicError('Your recovery password checksum word is not correct');
  }
  return out;
}

/** 16 random bytes encoded as a 13 word recovery password (same as Session clients). */
export function generateMnemonic(): string {
  return mnEncode(toHex(randomBytes(16)));
}

/** Returns the 32-byte Ed25519 seed (16 decoded bytes, zero padded) for a recovery password. */
export function seedFromMnemonic(phrase: string): Uint8Array {
  let seedHex = mnDecode(phrase);
  if (seedHex.length !== 64) seedHex = (seedHex + '0'.repeat(32)).substring(0, 64);
  return fromHex(seedHex);
}

export const MNEMONIC_WORDS = words;
