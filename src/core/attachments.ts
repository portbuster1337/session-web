// Attachment encryption.
//
// Current format (libsession-util src/attachments.cpp, "deterministic encryption"):
//   'S' || header(24) || secretstream_xchacha20poly1305 chunks of 32KiB
// with the key/nonce derived as BLAKE2b-448(key=[domain], seed[0:32] || data), and the plaintext
// stream prefixed by padding: (pad-1) x 0x00 then 0x01.  Download URLs carry a `#d` fragment.
//
// Legacy formats still found on the network (and in old/forwarded messages):
//   - attachments: IV(16) || AES-256-CBC || HMAC-SHA256, keys = aesKey(32)||macKey(32), plus digest
//   - profile pictures: IV(12) || AES-256-GCM(profileKey)
import { bytesEqual, concat, copyBytes, u64le } from './bytes';
import { sodium } from './sodium';

export const ENCRYPT_HEADER = 24;
export const ENCRYPT_CHUNK_SIZE = 32768;
export const ENCRYPT_CHUNK_OVERHEAD = 17;
export const ENCRYPTED_CHUNK_TOTAL = ENCRYPT_CHUNK_SIZE + ENCRYPT_CHUNK_OVERHEAD;
export const ENCRYPT_KEY_SIZE = 32;
/** largest plaintext that fits in a 10MB onion request once encrypted and padded */
export const MAX_REGULAR_SIZE = 10218286;

export enum AttachmentDomain {
  ATTACHMENT = 0x00,
  PROFILE_PIC = 0x01,
}

const TAG_MESSAGE = 0;
const TAG_REKEY = 2;
const TAG_FINAL = 3;

function bitFloor(x: number): number {
  let p = 1;
  while (p * 2 <= x) p *= 2;
  return p;
}

export function encryptedPadding(dataSize: number): number {
  const prefixSize = 1 + ENCRYPT_HEADER;
  const minPadding = 1;
  const streamChunks = Math.floor((dataSize + ENCRYPT_CHUNK_SIZE - 1) / ENCRYPT_CHUNK_SIZE);
  const encSize = dataSize + prefixSize + minPadding + streamChunks * ENCRYPT_CHUNK_OVERHEAD;
  const padFactor = Math.floor(bitFloor(Math.max(encSize, 131072)) / 32);
  const paddedSize = Math.floor((encSize + padFactor - 1) / padFactor) * padFactor;
  let padding = paddedSize - encSize + minPadding;
  let implicit = 0;
  if (padding >= ENCRYPTED_CHUNK_TOTAL) {
    implicit = Math.floor(padding / ENCRYPTED_CHUNK_TOTAL) * ENCRYPT_CHUNK_OVERHEAD;
  }
  const freePadding = streamChunks * ENCRYPT_CHUNK_SIZE - dataSize;
  if (padding % ENCRYPTED_CHUNK_TOTAL > freePadding) implicit += ENCRYPT_CHUNK_OVERHEAD;
  padding -= implicit;
  return padding;
}

export function encryptedSize(plaintextSize: number): number {
  const padding = encryptedPadding(plaintextSize);
  const padded = plaintextSize + padding;
  const tags =
    Math.floor((padded + ENCRYPT_CHUNK_SIZE - 1) / ENCRYPT_CHUNK_SIZE) * ENCRYPT_CHUNK_OVERHEAD;
  return 1 + ENCRYPT_HEADER + plaintextSize + padding + tags;
}

export function decryptedMaxSize(encSize: number): number | null {
  let sz = encSize - 1 - 1 - ENCRYPT_HEADER;
  if (sz < 0) return null;
  const overhead =
    Math.floor((sz + ENCRYPTED_CHUNK_TOTAL - 1) / ENCRYPTED_CHUNK_TOTAL) * ENCRYPT_CHUNK_OVERHEAD;
  sz -= overhead;
  if (sz < 0) return null;
  return sz;
}

/**
 * crypto_secretstream_xchacha20poly1305 "push" side, re-implemented on top of libsodium primitives
 * because libsodium (and libsodium.js) only offer an init_push that draws a random header, while
 * libsession uses the deterministic BLAKE2b output as header. Byte-for-byte equivalent to
 * libsodium's crypto_secretstream_xchacha20poly1305_push (including its padding quirk), which the
 * tests verify by decrypting with libsodium's own pull implementation.
 */
class SecretStreamPush {
  private k: Uint8Array;
  private nonce: Uint8Array; // counter(4, LE) || inonce(8)

  constructor(key: Uint8Array, header: Uint8Array) {
    const s = sodium();
    this.k = s.crypto_core_hchacha20(header.subarray(0, 16), key, null);
    this.nonce = new Uint8Array(12);
    this.nonce[0] = 1;
    this.nonce.set(header.subarray(16, 24), 4);
  }

  push(m: Uint8Array, tag: number): Uint8Array {
    const s = sodium();
    const block0 = s.crypto_stream_chacha20_ietf_xor_ic(new Uint8Array(64), this.nonce, 0, this.k);
    const poly = s.crypto_onetimeauth_init(block0.subarray(0, 32));
    const block = new Uint8Array(64);
    block[0] = tag;
    const blockEnc = s.crypto_stream_chacha20_ietf_xor_ic(block, this.nonce, 1, this.k);
    s.crypto_onetimeauth_update(poly, blockEnc);
    const out = new Uint8Array(1 + m.length + 16);
    out[0] = blockEnc[0];
    if (m.length) {
      const c = s.crypto_stream_chacha20_ietf_xor_ic(m, this.nonce, 2, this.k);
      out.set(c, 1);
      s.crypto_onetimeauth_update(poly, c);
    }
    // libsodium: (0x10 - sizeof block + mlen) & 0xf
    const padLen = (0x10 - 64 + m.length) & 0xf;
    if (padLen) s.crypto_onetimeauth_update(poly, new Uint8Array(padLen));
    s.crypto_onetimeauth_update(poly, u64le(0));
    s.crypto_onetimeauth_update(poly, u64le(64 + m.length));
    const mac = s.crypto_onetimeauth_final(poly);
    out.set(mac, 1 + m.length);

    for (let i = 0; i < 8; i++) this.nonce[4 + i] ^= mac[i];
    let carry = 1;
    for (let i = 0; i < 4 && carry; i++) {
      const v = this.nonce[i] + carry;
      this.nonce[i] = v & 0xff;
      carry = v >> 8;
    }
    const counterZero =
      this.nonce[0] === 0 && this.nonce[1] === 0 && this.nonce[2] === 0 && this.nonce[3] === 0;
    if ((tag & TAG_REKEY) !== 0 || counterZero) this.rekey();
    return out;
  }

  private rekey() {
    const s = sodium();
    const tmp = concat(this.k, this.nonce.subarray(4, 12));
    const enc = s.crypto_stream_chacha20_ietf_xor_ic(tmp, this.nonce, 0, this.k);
    this.k = enc.slice(0, 32);
    this.nonce.set(enc.subarray(32, 40), 4);
    this.nonce.fill(0, 0, 4);
    this.nonce[0] = 1;
  }

  wipe() {
    this.k.fill(0);
    this.nonce.fill(0);
  }
}

/**
 * Deterministic attachment encryption, identical to libsession's attachment::encrypt.
 * The same uploader + same content => same ciphertext and key (lets the file server dedupe).
 */
export function attachmentEncrypt(
  seed: Uint8Array,
  data: Uint8Array,
  domain: AttachmentDomain,
  allowLarge = false
): { encrypted: Uint8Array; key: Uint8Array } {
  const s = sodium();
  if (seed.length < 32) throw new Error('attachment encryption requires a 32-byte uploader seed');
  if (data.length > MAX_REGULAR_SIZE && !allowLarge) throw new Error('data to encrypt is too large');

  const st = s.crypto_generichash_init(new Uint8Array([domain]), ENCRYPT_HEADER + ENCRYPT_KEY_SIZE);
  s.crypto_generichash_update(st, seed.subarray(0, 32));
  if (data.length) s.crypto_generichash_update(st, data);
  const nonceKey = s.crypto_generichash_final(st, ENCRYPT_HEADER + ENCRYPT_KEY_SIZE);
  const header = nonceKey.slice(0, ENCRYPT_HEADER);
  const key = nonceKey.slice(ENCRYPT_HEADER);
  nonceKey.fill(0);

  const padding = encryptedPadding(data.length);
  const out = new Uint8Array(encryptedSize(data.length));
  out[0] = 0x53; // 'S'
  out.set(header, 1);
  let pos = 1 + ENCRYPT_HEADER;
  const stream = new SecretStreamPush(key, header);
  let inpos = 0;
  let done = false;

  let paddingRemaining = padding;
  while (paddingRemaining) {
    let buf: Uint8Array;
    let tag = TAG_MESSAGE;
    if (paddingRemaining > ENCRYPT_CHUNK_SIZE) {
      buf = new Uint8Array(ENCRYPT_CHUNK_SIZE);
      paddingRemaining -= ENCRYPT_CHUNK_SIZE;
    } else {
      const take = Math.min(ENCRYPT_CHUNK_SIZE - paddingRemaining, data.length - inpos);
      buf = new Uint8Array(paddingRemaining + take);
      buf[paddingRemaining - 1] = 0x01;
      buf.set(data.subarray(inpos, inpos + take), paddingRemaining);
      inpos += take;
      paddingRemaining = 0;
      if (inpos >= data.length) {
        tag = TAG_FINAL;
        done = true;
      }
    }
    const c = stream.push(buf, tag);
    out.set(c, pos);
    pos += c.length;
  }
  while (!done) {
    const end = Math.min(inpos + ENCRYPT_CHUNK_SIZE, data.length);
    const chunk = data.subarray(inpos, end);
    inpos = end;
    const more = inpos < data.length;
    const c = stream.push(chunk, more ? TAG_MESSAGE : TAG_FINAL);
    out.set(c, pos);
    pos += c.length;
    if (!more) done = true;
  }
  stream.wipe();
  if (pos !== out.length) throw new Error(`attachment encryption size mismatch ${pos} != ${out.length}`);
  return { encrypted: out, key };
}

function pullChunk(state: unknown, chunk: Uint8Array): { message: Uint8Array; tag: number } {
  const s = sodium();
  let r: { message: Uint8Array; tag: number } | false;
  try {
    r = s.crypto_secretstream_xchacha20poly1305_pull(state as never, chunk, null) as never;
  } catch {
    r = false;
  }
  if (!r) throw new Error('Attachment decryption failed: invalid key or corrupted data');
  return r;
}

export function attachmentDecrypt(encrypted: Uint8Array, key: Uint8Array): Uint8Array {
  const s = sodium();
  const maxSize = decryptedMaxSize(encrypted.length);
  if (maxSize === null) throw new Error('Attachment decryption failed: encrypted data too short');
  if (encrypted[0] !== 0x53) {
    throw new Error(
      `Attachment decryption failed: unknown encryption type 0x${encrypted[0].toString(16)}`
    );
  }
  if (key.length !== ENCRYPT_KEY_SIZE) throw new Error('Attachment decryption failed: bad key size');
  const state = s.crypto_secretstream_xchacha20poly1305_init_pull(
    encrypted.subarray(1, 1 + ENCRYPT_HEADER),
    key
  );
  const inend = encrypted.length;
  let inpos = 1 + ENCRYPT_HEADER;
  const out = new Uint8Array(maxSize);
  let outpos = 0;
  let done = false;

  for (;;) {
    if (inpos + ENCRYPT_CHUNK_OVERHEAD >= inend) {
      throw new Error('Attachment decryption failed: data ended in the middle of padding');
    }
    const chunkSize = Math.min(inend - inpos - ENCRYPT_CHUNK_OVERHEAD, ENCRYPT_CHUNK_SIZE);
    const { message, tag } = pullChunk(
      state,
      encrypted.subarray(inpos, inpos + chunkSize + ENCRYPT_CHUNK_OVERHEAD)
    );
    inpos += chunkSize + ENCRYPT_CHUNK_OVERHEAD;
    let idx = 0;
    while (idx < message.length && message[idx] === 0) idx++;
    if (idx < message.length) {
      if (message[idx] !== 0x01) throw new Error('Attachment decryption failed: invalid padding');
      const init = message.subarray(idx + 1);
      out.set(init, outpos);
      outpos += init.length;
      if (tag === TAG_FINAL) {
        if (inpos !== inend) throw new Error('Attachment decryption failed: FINAL tag before end');
        done = true;
      } else if (inpos === inend) {
        throw new Error('Attachment decryption failed: end of data without FINAL tag');
      }
      break;
    }
  }
  while (!done) {
    if (inpos + ENCRYPT_CHUNK_OVERHEAD >= inend) {
      throw new Error('Attachment decryption failed: data ended before end of stream');
    }
    const chunkSize = Math.min(inend - inpos - ENCRYPT_CHUNK_OVERHEAD, ENCRYPT_CHUNK_SIZE);
    const { message, tag } = pullChunk(
      state,
      encrypted.subarray(inpos, inpos + chunkSize + ENCRYPT_CHUNK_OVERHEAD)
    );
    out.set(message, outpos);
    outpos += message.length;
    inpos += chunkSize + ENCRYPT_CHUNK_OVERHEAD;
    if (tag === TAG_FINAL) {
      if (inpos !== inend) throw new Error('Attachment decryption failed: FINAL tag before end');
      done = true;
    } else if (inpos === inend) {
      throw new Error('Attachment decryption failed: end of data without FINAL tag');
    }
  }
  return out.slice(0, outpos);
}

// ----------------------------------------------------------------------------------------------
// Legacy formats (decrypt only, like current official clients)

async function hmacSha256(key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey(
    'raw',
    copyBytes(key),
    { name: 'HMAC', hash: { name: 'SHA-256' } },
    false,
    ['sign']
  );
  return new Uint8Array(await crypto.subtle.sign({ name: 'HMAC', hash: 'SHA-256' }, k, copyBytes(data)));
}

/** IV(16) || AES-256-CBC(PKCS7) || HMAC-SHA256(IV || ciphertext); keys = aes(32) || mac(32) */
export async function legacyDecryptAttachment(
  encrypted: Uint8Array,
  keys: Uint8Array,
  digest: Uint8Array | null
): Promise<Uint8Array> {
  if (keys.length !== 64) throw new Error('Got invalid length attachment keys');
  if (encrypted.length < 16 + 32) throw new Error('Got invalid length attachment');
  const aesKey = keys.subarray(0, 32);
  const macKey = keys.subarray(32, 64);
  const iv = encrypted.subarray(0, 16);
  const ivAndCiphertext = encrypted.subarray(0, encrypted.length - 32);
  const ciphertext = encrypted.subarray(16, encrypted.length - 32);
  const mac = encrypted.subarray(encrypted.length - 32);
  const calculated = await hmacSha256(macKey, ivAndCiphertext);
  if (!bytesEqual(calculated, mac)) throw new Error('Bad MAC');
  if (!digest || !digest.length) throw new Error('Attachment is missing its digest');
  const ourDigest = new Uint8Array(await crypto.subtle.digest('SHA-256', copyBytes(encrypted)));
  if (!bytesEqual(ourDigest.subarray(0, digest.length), digest) || digest.length !== 32) {
    throw new Error('Bad digest');
  }
  const k = await crypto.subtle.importKey('raw', copyBytes(aesKey), { name: 'AES-CBC' }, false, [
    'decrypt',
  ]);
  return new Uint8Array(
    await crypto.subtle.decrypt({ name: 'AES-CBC', iv: copyBytes(iv) }, k, copyBytes(ciphertext))
  );
}

/** IV(12) || AES-256-GCM(key) — legacy profile picture encryption */
export async function legacyDecryptProfile(data: Uint8Array, key: Uint8Array): Promise<Uint8Array> {
  if (data.length < 12 + 16 + 1) throw new Error(`Got too short input: ${data.length}`);
  if (key.length !== 32) throw new Error('Got invalid length profile key');
  const k = await crypto.subtle.importKey('raw', copyBytes(key), { name: 'AES-GCM' }, false, [
    'decrypt',
  ]);
  return new Uint8Array(
    await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: copyBytes(data.subarray(0, 12)), tagLength: 128 },
      k,
      copyBytes(data.subarray(12))
    )
  );
}

/** Legacy senders zero-pad attachments; the pointer's `size` is the real length. */
export function unpadToSize(data: Uint8Array, size: number | null | undefined): Uint8Array {
  if (!size || data.length === size) return data;
  if (data.length < size) {
    throw new Error(`attachment size ${size} did not match downloaded size ${data.length}`);
  }
  return data.subarray(0, size);
}
