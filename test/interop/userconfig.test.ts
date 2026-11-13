// User config push/merge (UserProfile, Contacts, ConvoInfoVolatile, UserGroups) checked against the
// official libsession-util (v0.7.5, as bundled with Session Desktop): the same scripted operations
// run on libsession (test/oracle, `config_script`) and on the web client's implementation, and
// every push, merge, state and dump must be identical. Messages are also fed across: libsession
// merges what the web client pushed and vice versa.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { decompress as zstdDecompress } from 'fzstd';
import { sodiumReady, sodium } from '../../src/core/sodium';
import { bytesEqual, concat, fromHex, randomBytes, toBase64, toHex } from '../../src/core/bytes';
import { identityFromSeed, type Identity } from '../../src/core/keys';
import { btDecode, type BtDict } from '../../src/core/bt';
import { configDecrypt, tryUnwrapProtobuf } from '../../src/core/config';
import { blake2b32, serializeConfig } from '../../src/core/configMessage';
import {
  UserConfig,
  contactsErase,
  contactsGetAll,
  contactsSet,
  profileGet,
  profileSetName,
  profileSetNtsExpiry,
  profileSetNtsPriority,
  profileSetPic,
  profileSetReuploadPic,
  userGroupsErase,
  userGroupsGetAll,
  userGroupsMarkDestroyed,
  userGroupsMarkInvited,
  userGroupsMarkKicked,
  userGroupsSet,
  profileGetBlindedMsgReqs,
  profileSetBlindedMsgReqs,
  userGroupsSetCommunity,
  userGroupsEraseCommunity,
  userGroupsCommunities,
  volatileSetCommunity,
  volatileEraseCommunity,
  volatileGetAllCommunities,
  volatileErase1o1,
  volatileEraseGroup,
  volatileGetAll1o1,
  volatileSet1o1,
  volatileSetGroup,
  wrapConfig,
  type UserConfigNs,
} from '../../src/core/userConfigs';
import { parseCommunityUrl } from '../../src/core/sogs';

await sodiumReady();

const ORACLE = process.env.ORACLE ?? '/tmp/opencode/oracle';
const have = fs.existsSync(ORACLE);
const DOMAIN: Record<number, string> = { 2: 'UserProfile', 3: 'Contacts', 4: 'ConvoInfoVolatile', 5: 'UserGroups' };

type Op = { op: string; ns: UserConfigNs; dev?: string; [k: string]: unknown };
type Out = { i: number; error?: string; [k: string]: unknown };

function oracle(seedHex: string, ops: Array<Op>): Array<Out> {
  const file = `/tmp/opencode/config-script-${process.pid}-${Math.random().toString(36).slice(2)}.json`;
  fs.writeFileSync(file, JSON.stringify(ops));
  try {
    const out = execFileSync(ORACLE, ['config_script', seedHex, `@${file}`], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
    return out.trim().split('\n').map(l => JSON.parse(l) as Out);
  } finally {
    fs.unlinkSync(file);
  }
}

/** The serialized config inside pushed messages (protobuf wrapping, encryption, padding, zstd, multipart undone). */
function openPushed(us: Identity, ns: UserConfigNs, msgs: Array<Uint8Array>): { serialized: Uint8Array; compressed: boolean } {
  const key = us.seed.subarray(0, 32);
  const plains = msgs.map(m => configDecrypt(tryUnwrapProtobuf(m, us, ns) ?? m, key, DOMAIN[ns]));
  let joined: Uint8Array;
  if (plains.length === 1 && plains[0][0] !== 0x6d) joined = plains[0];
  else {
    const parts = plains.map(p => btDecode(p.subarray(1)) as Array<Uint8Array>).sort((a, b) => a[1][0] - b[1][0]);
    joined = concat(...parts.map(p => p[3]));
    assert.ok(bytesEqual(blake2b32(joined), parts[0][0]), 'multipart hash');
  }
  let i = 0;
  while (i < joined.length && joined[i] === 0) i++;
  let plain = joined.subarray(i);
  const compressed = plain[0] === 0x7a;
  if (compressed) plain = zstdDecompress(plain.subarray(1));
  return { serialized: plain, compressed };
}

function pic(op: Op) {
  return op.url && op.key ? { url: op.url as string, key: fromHex(op.key as string) } : null;
}

type WebRun = { outs: Array<Out & { msgs?: Array<Uint8Array>; serialized?: Uint8Array }>; devs: Map<string, UserConfig> };

function runWeb(us: Identity, ops: Array<Op>, lib: Array<Out>): WebRun {
  const devs = new Map<string, UserConfig>();
  const pushed = new Map<string, { seqno: number; msgs: Array<Uint8Array> }>();
  const get = (dev: string, ns: UserConfigNs) => {
    const k = `${dev}:${ns}`;
    let c = devs.get(k);
    if (!c) devs.set(k, (c = new UserConfig(us, ns)));
    return c;
  };
  const outs: WebRun['outs'] = [];
  ops.forEach((op, i) => {
    const cfg = get(op.dev ?? 'a', op.ns);
    const t0 = lib[i].t0 as number;
    const id = op.id as string;
    const r: WebRun['outs'][number] = { i };
    try {
      switch (op.op) {
        case 'push': {
          const p = cfg.push();
          Object.assign(r, { seqno: p.seqno, msgs: p.messages, obsolete: [...p.obsolete].sort() });
          if (op.label) pushed.set(op.label as string, { seqno: p.seqno, msgs: p.messages });
          break;
        }
        case 'confirm': {
          const p = pushed.get(op.label as string)!;
          cfg.confirmPushed(p.seqno, p.msgs.map((_, j) => `${op.label}.${j}`));
          break;
        }
        case 'merge': {
          const input: Array<{ hash: string; data: Uint8Array }> = [];
          for (const l of (op.from as Array<string>) ?? []) pushed.get(l)!.msgs.forEach((m, j) => input.push({ hash: `${l}.${j}`, data: m }));
          for (const e of (op.hex as Array<{ hash: string; data: string }>) ?? []) input.push({ hash: e.hash, data: fromHex(e.data) });
          r.good = [...cfg.merge(input)].sort();
          break;
        }
        case 'state':
          Object.assign(r, { needs_push: cfg.needsPush(), curr: [...cfg.curr].sort(), active: cfg.activeHashes().sort(), state: cfg.state, serialized: serializeConfig(cfg.msg) });
          break;
        case 'set_name':
          profileSetName(cfg, op.name as string, t0);
          break;
        case 'set_pic':
          profileSetPic(cfg, pic(op), t0);
          break;
        case 'set_reupload_pic':
          profileSetReuploadPic(cfg, pic(op), t0);
          break;
        case 'nts_priority':
          profileSetNtsPriority(cfg, op.priority as number);
          break;
        case 'nts_expiry':
          profileSetNtsExpiry(cfg, op.seconds as number);
          break;
        case 'blinded_msgreqs':
          profileSetBlindedMsgReqs(cfg, op.value as boolean | null, t0);
          r.value = profileGetBlindedMsgReqs(cfg);
          break;
        case 'contact_set':
          contactsSet(
            cfg,
            {
              id,
              name: op.name as string | undefined,
              nickname: op.nickname as string | undefined,
              approved: !!op.approved,
              approvedMe: !!op.approvedMe,
              blocked: !!op.blocked,
              priority: (op.priority as number) ?? 0,
              expirationMode: (op.expirationMode as 'off') ?? 'off',
              expirationSeconds: (op.expirationTimerSeconds as number) ?? 0,
              profileUpdatedSeconds: (op.profileUpdatedSeconds as number) ?? 0,
              pic: pic(op),
              createdSeconds: (op.createdAtSeconds as number) ?? 0,
            },
            op.now as number
          );
          break;
        case 'contact_erase':
          contactsErase(cfg, id);
          break;
        case 'vol_1o1':
          volatileSet1o1(cfg, id, (op.lastRead as number) ?? 0, !!op.unread, Date.now());
          break;
        case 'vol_group':
          volatileSetGroup(cfg, id, (op.lastRead as number) ?? 0, !!op.unread, Date.now());
          break;
        case 'vol_erase_1o1':
          volatileErase1o1(cfg, id);
          break;
        case 'vol_erase_group':
          volatileEraseGroup(cfg, id);
          break;
        case 'vol_community':
          volatileSetCommunity(cfg, parseCommunityUrl(op.url as string), (op.lastRead as number) ?? 0, !!op.unread, Date.now());
          break;
        case 'vol_erase_community':
          volatileEraseCommunity(cfg, parseCommunityUrl(op.url as string));
          break;
        case 'group_set':
          userGroupsSet(cfg, {
            id,
            priority: op.priority as number | undefined,
            joinedSeconds: op.joinedAtSeconds as number | undefined,
            invitePending: op.invitePending as boolean | undefined,
            secretKey: op.secretKey ? fromHex(op.secretKey as string) : undefined,
            authData: op.authData ? fromHex(op.authData as string) : undefined,
            name: op.name as string | undefined,
          });
          break;
        case 'group_kicked':
          userGroupsMarkKicked(cfg, id);
          break;
        case 'group_destroyed':
          userGroupsMarkDestroyed(cfg, id);
          break;
        case 'group_invited':
          userGroupsMarkInvited(cfg, id);
          break;
        case 'group_erase':
          userGroupsErase(cfg, id);
          break;
        case 'community_set': {
          const a = parseCommunityUrl(op.url as string);
          userGroupsSetCommunity(cfg, a, (op.priority as number) ?? 0);
          break;
        }
        case 'community_erase':
          userGroupsEraseCommunity(cfg, parseCommunityUrl(op.url as string));
          break;
        default:
          throw new Error(`unknown op ${op.op}`);
      }
    } catch (e) {
      r.error = (e as Error).message;
    }
    outs.push(r);
  });
  return { outs, devs };
}

/** Runs a script on libsession and on the web implementation and compares every step. */
function compare(us: Identity, seedHex: string, ops: Array<Op>) {
  let lib = oracle(seedHex, ops);
  // timestamps libsession takes from the clock: if a second boundary was crossed during an op, retry
  for (let n = 0; n < 5 && lib.some(o => o.t0 !== undefined && o.t0 !== o.t1); n++) lib = oracle(seedHex, ops);
  const web = runWeb(us, ops, lib);
  const exact: Array<string> = [];
  ops.forEach((op, i) => {
    const l = lib[i];
    const w = web.outs[i];
    const where = `op ${i} (${op.op} ${op.dev ?? 'a'}/${op.ns})`;
    assert.equal(!!w.error, !!l.error, `${where}: error mismatch web=${w.error} lib=${l.error}`);
    if (l.error) return;
    if (op.op === 'push') {
      assert.equal(w.seqno, l.seqno, `${where}: seqno`);
      assert.deepEqual(w.obsolete, l.obsolete, `${where}: obsolete hashes`);
      const libMsgs = (l.msgs as Array<string>).map(fromHex);
      const a = openPushed(us, op.ns, w.msgs!);
      const b = openPushed(us, op.ns, libMsgs);
      assert.equal(a.compressed, false);
      assert.equal(toHex(a.serialized), toHex(b.serialized), `${where}: pushed config differs`);
      // when libsession did not compress, the whole message (padding, encryption, protobuf wrapping) is byte-identical
      if (!b.compressed && libMsgs.length === 1) {
        assert.equal(toHex(w.msgs![0]), toHex(libMsgs[0]), `${where}: pushed message bytes differ`);
        exact.push(where);
      }
    } else if (op.op === 'merge') {
      assert.deepEqual(w.good, l.good, `${where}: accepted hashes`);
    } else if (op.op === 'state') {
      assert.equal(w.needs_push, l.needs_push, `${where}: needs_push`);
      assert.deepEqual(w.curr, l.curr, `${where}: current hashes`);
      assert.deepEqual(w.active, l.active, `${where}: active hashes`);
      const dump = btDecode(fromHex(l.dump as string)) as BtDict;
      assert.equal(w.state, dump.get('!'), `${where}: config state`);
      assert.equal(toHex(w.serialized!), toHex(dump.get('$') as Uint8Array), `${where}: config data/seqno/diffs differ`);
    }
  });
  return { lib, web, exact };
}

/** libsession and the web client both merge the same messages into a fresh config: same result. */
function crossFeed(us: Identity, seedHex: string, ns: UserConfigNs, msgs: Array<Uint8Array>, prefix: string) {
  const hashes = msgs.map((_, i) => `${prefix}.${i}`);
  const out = oracle(seedHex, [
    { op: 'merge', dev: 'x', ns, hex: msgs.map((m, i) => ({ hash: hashes[i], data: toHex(m) })) },
    { op: 'state', dev: 'x', ns },
  ]);
  assert.deepEqual(out[0].good, [...hashes].sort(), 'libsession accepts the messages');
  const libState = btDecode(fromHex(out[1].dump as string)) as BtDict;
  const fresh = new UserConfig(us, ns);
  assert.deepEqual([...fresh.merge(msgs.map((m, i) => ({ hash: hashes[i], data: m })))].sort(), [...hashes].sort(), 'the web client accepts the messages');
  assert.equal(toHex(serializeConfig(fresh.msg)), toHex(libState.get('$') as Uint8Array), 'both sides read the same config');
  assert.deepEqual([...fresh.curr].sort(), out[1].curr);
  assert.equal(fresh.state, 0);
  assert.equal(libState.get('!'), 0);
  return fresh;
}

/** What the web client pushed is read identically by libsession, and the other way round. */
function crossFeedBoth(us: Identity, seedHex: string, ns: UserConfigNs, webMsgs: Array<Uint8Array>, libMsgs: Array<Uint8Array>) {
  crossFeed(us, seedHex, ns, libMsgs, 'l');
  return crossFeed(us, seedHex, ns, webMsgs, 'w');
}

const sid = () => `05${toHex(randomBytes(32))}`;
const now = Math.floor(Date.now() / 1000);

test('UserProfile: name, picture, re-upload, Note to Self settings; push, merge, confirm', { skip: !have }, () => {
  const seed = randomBytes(32);
  const us = identityFromSeed(seed);
  const key1 = toHex(randomBytes(32));
  const key2 = toHex(randomBytes(32));
  const ops: Array<Op> = [
    { op: 'set_name', ns: 2, name: 'Alice Web' },
    { op: 'set_pic', ns: 2, url: 'http://filev2.getsession.org/file/abc#d', key: key1 },
    { op: 'nts_priority', ns: 2, priority: 1 },
    { op: 'nts_expiry', ns: 2, seconds: 86400 },
    { op: 'state', ns: 2 },
    { op: 'push', ns: 2, label: 'p1' },
    { op: 'state', ns: 2 },
    { op: 'confirm', ns: 2, label: 'p1' },
    { op: 'state', ns: 2 },
    { op: 'merge', dev: 'b', ns: 2, from: ['p1'] },
    { op: 'state', dev: 'b', ns: 2 },
    { op: 'set_reupload_pic', dev: 'b', ns: 2, url: 'http://filev2.getsession.org/file/def#d', key: key2 },
    { op: 'nts_priority', dev: 'b', ns: 2, priority: 5 },
    { op: 'push', dev: 'b', ns: 2, label: 'p2' },
    { op: 'confirm', dev: 'b', ns: 2, label: 'p2' },
    { op: 'merge', ns: 2, from: ['p2'] },
    { op: 'state', ns: 2 },
    // a name over 100 bytes is refused
    { op: 'set_name', ns: 2, name: 'x'.repeat(101) },
    { op: 'set_name', ns: 2, name: 'Ä'.repeat(50) },
    { op: 'set_pic', ns: 2 },
    { op: 'nts_priority', ns: 2, priority: -1 },
    { op: 'push', ns: 2, label: 'p3' },
    { op: 'confirm', ns: 2, label: 'p3' },
    { op: 'merge', dev: 'b', ns: 2, from: ['p3', 'p2'] },
    { op: 'state', dev: 'b', ns: 2 },
    { op: 'state', ns: 2 },
  ];
  const { web, lib, exact } = compare(us, toHex(seed), ops);
  assert.ok(exact.length >= 1, 'at least one push was compared byte for byte');
  const p = profileGet(web.devs.get('b:2')!);
  assert.equal(p.name, 'Ä'.repeat(50));
  assert.equal(p.pic, null);
  assert.equal(p.ntsPriority, -1);
  assert.equal(p.ntsExpirySeconds, 86400);
  crossFeedBoth(us, toHex(seed), 2, web.outs[21].msgs!, (lib[21].msgs as Array<string>).map(fromHex));
});

test('Contacts: concurrent changes on two devices are merged exactly like libsession', { skip: !have }, () => {
  const seed = randomBytes(32);
  const us = identityFromSeed(seed);
  const [x, y, z, w] = [sid(), sid(), sid(), sid()];
  const key = toHex(randomBytes(32));
  const base = { ns: 3 as const, now };
  const ops: Array<Op> = [
    { op: 'contact_set', ...base, id: x, name: 'Xavier', nickname: 'X', approved: true, approvedMe: true, profileUpdatedSeconds: now - 100, url: 'http://filev2.getsession.org/file/x#d', key },
    { op: 'contact_set', ...base, id: y, name: 'Yolanda', blocked: true, priority: -1, expirationMode: 'deleteAfterRead', expirationTimerSeconds: 300, profileUpdatedSeconds: now - 50 },
    { op: 'contact_set', ...base, id: z, name: 'Zed', approvedMe: true, createdAtSeconds: now - 1000 },
    { op: 'push', ...base, label: 'c1' },
    { op: 'confirm', ...base, label: 'c1' },
    { op: 'merge', ...base, dev: 'b', from: ['c1'] },
    // device b: pins x, changes its nickname, deletes z
    { op: 'contact_set', ...base, dev: 'b', id: x, name: 'Xavier', nickname: 'Xav', approved: true, approvedMe: true, priority: 1, profileUpdatedSeconds: now - 100 },
    { op: 'contact_erase', ...base, dev: 'b', id: z },
    { op: 'push', ...base, dev: 'b', label: 'c2' },
    { op: 'confirm', ...base, dev: 'b', label: 'c2' },
    // device a, at the same time: unblocks y (newer profile), adds w
    { op: 'contact_set', ...base, id: y, name: 'Yolanda B', priority: 0, expirationMode: 'deleteAfterSend', expirationTimerSeconds: 86400, profileUpdatedSeconds: now - 10 },
    { op: 'contact_set', ...base, id: w, name: 'Wanda', approved: true },
    { op: 'push', ...base, label: 'c3' },
    { op: 'confirm', ...base, label: 'c3' },
    { op: 'state', ...base },
    // a learns about b's change: both have seqno 2, so they are merged into seqno 3
    { op: 'merge', ...base, from: ['c2'] },
    { op: 'state', ...base },
    { op: 'push', ...base, label: 'c4' },
    { op: 'confirm', ...base, label: 'c4' },
    { op: 'state', ...base },
    { op: 'merge', ...base, dev: 'b', from: ['c3', 'c4'] },
    { op: 'state', ...base, dev: 'b' },
    // a third device that only sees the two conflicting configs merges them itself (not dirty)
    { op: 'merge', ...base, dev: 'c', from: ['c1', 'c2', 'c3'] },
    { op: 'state', ...base, dev: 'c' },
    { op: 'push', ...base, dev: 'c', label: 'c5' },
    { op: 'state', ...base, dev: 'c' },
    // concurrent change while a push is in flight
    { op: 'contact_set', ...base, dev: 'c', id: x, name: 'Xavier', nickname: 'Xavi', approved: true, approvedMe: true, priority: 1, profileUpdatedSeconds: now - 100 },
    { op: 'state', ...base, dev: 'c' },
    { op: 'confirm', ...base, dev: 'c', label: 'c5' },
    { op: 'state', ...base, dev: 'c' },
    { op: 'push', ...base, dev: 'c', label: 'c6' },
    { op: 'merge', ...base, from: ['c5', 'c6'] },
    { op: 'state', ...base },
    { op: 'contact_set', ...base, id: x, nickname: 'n'.repeat(101) },
  ];
  const { web, lib } = compare(us, toHex(seed), ops);
  const contacts = contactsGetAll(web.devs.get('a:3')!);
  const byId = new Map(contacts.map(c => [c.id, c]));
  assert.equal(byId.get(x)?.nickname, 'Xavi');
  assert.equal(byId.get(x)?.priority, 1);
  assert.equal(byId.get(y)?.name, 'Yolanda B');
  assert.equal(byId.get(y)?.blocked, false);
  assert.equal(byId.get(y)?.expirationMode, 'deleteAfterSend');
  assert.ok(!byId.has(z), 'z was deleted on device b');
  assert.ok(byId.has(w));
  crossFeedBoth(us, toHex(seed), 3, web.outs[17].msgs!, (lib[17].msgs as Array<string>).map(fromHex));
});

test('ConvoInfoVolatile: read positions and "Mark unread" for chats and groups', { skip: !have }, () => {
  const seed = randomBytes(32);
  const us = identityFromSeed(seed);
  const [x, y] = [sid(), sid()];
  const g = `03${toHex(randomBytes(32))}`;
  const t = Date.now();
  const ops: Array<Op> = [
    { op: 'vol_1o1', ns: 4, id: x, lastRead: t - 5000 },
    { op: 'vol_1o1', ns: 4, id: y, lastRead: t - 40 * 86400_000, unread: true },
    { op: 'vol_1o1', ns: 4, id: us.sessionId, lastRead: t - 1000 },
    { op: 'vol_group', ns: 4, id: g, lastRead: t - 2000, unread: true },
    { op: 'push', ns: 4, label: 'v1' },
    { op: 'confirm', ns: 4, label: 'v1' },
    { op: 'merge', dev: 'b', ns: 4, from: ['v1'] },
    // the read position never goes back
    { op: 'vol_1o1', dev: 'b', ns: 4, id: x, lastRead: t - 9000 },
    { op: 'vol_1o1', dev: 'b', ns: 4, id: x, lastRead: t - 100 },
    { op: 'vol_group', dev: 'b', ns: 4, id: g, lastRead: t - 2000, unread: false },
    { op: 'vol_erase_1o1', dev: 'b', ns: 4, id: y },
    { op: 'push', dev: 'b', ns: 4, label: 'v2' },
    { op: 'confirm', dev: 'b', ns: 4, label: 'v2' },
    { op: 'vol_erase_group', ns: 4, id: g },
    { op: 'push', ns: 4, label: 'v3' },
    { op: 'merge', ns: 4, from: ['v2'] },
    { op: 'state', ns: 4 },
    { op: 'push', ns: 4, label: 'v4' },
    { op: 'merge', dev: 'b', ns: 4, from: ['v3', 'v4'] },
    { op: 'state', dev: 'b', ns: 4 },
  ];
  const { web, lib } = compare(us, toHex(seed), ops);
  crossFeedBoth(us, toHex(seed), 4, web.outs[17].msgs!, (lib[17].msgs as Array<string>).map(fromHex));
  const vol = new Map(volatileGetAll1o1(web.devs.get('b:4')!).map(v => [v.id, v]));
  assert.equal(vol.get(x)?.lastReadMs, t - 100);
  assert.ok(!vol.has(y));
});

test('UserProfile: "Community Message Requests" (blinded_msgreqs): unset, on, off, synced', { skip: !have }, () => {
  const seed = randomBytes(32);
  const us = identityFromSeed(seed);
  const ops: Array<Op> = [
    { op: 'blinded_msgreqs', ns: 2, value: true },
    { op: 'push', ns: 2, label: 'p1' },
    { op: 'confirm', ns: 2, label: 'p1' },
    { op: 'merge', dev: 'b', ns: 2, from: ['p1'] },
    { op: 'state', dev: 'b', ns: 2 },
    { op: 'blinded_msgreqs', dev: 'b', ns: 2, value: false },
    { op: 'blinded_msgreqs', dev: 'b', ns: 2, value: false },
    { op: 'push', dev: 'b', ns: 2, label: 'p2' },
    { op: 'confirm', dev: 'b', ns: 2, label: 'p2' },
    { op: 'merge', ns: 2, from: ['p2'] },
    { op: 'state', ns: 2 },
    { op: 'blinded_msgreqs', ns: 2, value: null },
    { op: 'push', ns: 2, label: 'p3' },
    { op: 'state', ns: 2 },
  ];
  const { web, lib } = compare(us, toHex(seed), ops);
  ops.forEach((op, i) => {
    if (op.op === 'blinded_msgreqs') assert.equal(web.outs[i].value, lib[i].value, `op ${i}`);
  });
  assert.equal(profileGetBlindedMsgReqs(web.devs.get('a:2')!), null);
  assert.equal(profileGetBlindedMsgReqs(web.devs.get('b:2')!), false);
});

test('ConvoInfoVolatile: read positions and "Mark unread" for communities (servers removed with their last room)', { skip: !have }, () => {
  const seed = randomBytes(32);
  const us = identityFromSeed(seed);
  const pk = toHex(randomBytes(32));
  const pk2 = toHex(randomBytes(32));
  const t = Date.now();
  const a = `https://open.getsession.org/session-updates?public_key=${pk}`;
  const b = `https://open.getsession.org/Lokinet-Updates?public_key=${pk}`;
  const c = `http://example.org:8080/r/Main?public_key=${pk2}`;
  const ops: Array<Op> = [
    { op: 'vol_community', ns: 4, url: a, lastRead: t - 5000 },
    { op: 'vol_community', ns: 4, url: b, lastRead: t - 3000, unread: true },
    // read long ago: only the server's key is written
    { op: 'vol_community', ns: 4, url: c, lastRead: t - 40 * 86400_000 },
    { op: 'push', ns: 4, label: 'v1' },
    { op: 'confirm', ns: 4, label: 'v1' },
    { op: 'merge', dev: 'b', ns: 4, from: ['v1'] },
    { op: 'state', dev: 'b', ns: 4 },
    // the read position never goes back; the room in another case is the same room
    { op: 'vol_community', dev: 'b', ns: 4, url: a, lastRead: t - 9000 },
    { op: 'vol_community', dev: 'b', ns: 4, url: `https://open.getsession.org/LOKINET-updates?public_key=${pk}`, lastRead: t - 100 },
    { op: 'vol_community', dev: 'b', ns: 4, url: c, lastRead: t - 1000, unread: true },
    { op: 'push', dev: 'b', ns: 4, label: 'v2' },
    { op: 'confirm', dev: 'b', ns: 4, label: 'v2' },
    { op: 'merge', ns: 4, from: ['v2'] },
    { op: 'state', ns: 4 },
    { op: 'vol_erase_community', ns: 4, url: a },
    { op: 'vol_erase_community', ns: 4, url: `http://example.org:8080/nothere?public_key=${pk2}` },
    { op: 'vol_erase_community', ns: 4, url: c },
    { op: 'push', ns: 4, label: 'v3' },
    { op: 'state', ns: 4 },
    { op: 'vol_erase_community', ns: 4, url: b },
    { op: 'push', ns: 4, label: 'v4' },
    { op: 'state', ns: 4 },
  ];
  const { web } = compare(us, toHex(seed), ops);
  const read = volatileGetAllCommunities(web.devs.get('b:4')!).map(v => `${v.base}/${v.room} ${v.lastReadMs - t} ${v.unread}`).sort();
  assert.deepEqual(read, ['http://example.org:8080/main -1000 true', 'https://open.getsession.org/lokinet-updates -100 false', 'https://open.getsession.org/session-updates -5000 false']);
  assert.deepEqual(volatileGetAllCommunities(web.devs.get('a:4')!), []);
});

test('UserGroups: admin and member groups, invites, kicked, destroyed, erased', { skip: !have }, () => {
  const seed = randomBytes(32);
  const us = identityFromSeed(seed);
  const admin = sodium().crypto_sign_seed_keypair(randomBytes(32));
  const adminId = `03${toHex(admin.publicKey)}`;
  const member = `03${toHex(randomBytes(32))}`;
  const other = `03${toHex(randomBytes(32))}`;
  const ops: Array<Op> = [
    { op: 'group_set', ns: 5, id: adminId, secretKey: toHex(admin.privateKey), name: 'Admins', joinedAtSeconds: now - 50, invitePending: false, priority: 0 },
    { op: 'group_set', ns: 5, id: member, authData: toHex(randomBytes(100)), name: 'Members', joinedAtSeconds: now - 20, invitePending: true, priority: 0 },
    { op: 'group_set', ns: 5, id: other, name: 'Other', joinedAtSeconds: now - 10, invitePending: false, authData: toHex(randomBytes(100)) },
    { op: 'push', ns: 5, label: 'g1' },
    { op: 'confirm', ns: 5, label: 'g1' },
    { op: 'merge', dev: 'b', ns: 5, from: ['g1'] },
    { op: 'group_set', dev: 'b', ns: 5, id: member, invitePending: false },
    { op: 'group_set', dev: 'b', ns: 5, id: adminId, priority: 1 },
    { op: 'group_kicked', dev: 'b', ns: 5, id: other },
    { op: 'push', dev: 'b', ns: 5, label: 'g2' },
    { op: 'confirm', dev: 'b', ns: 5, label: 'g2' },
    { op: 'merge', ns: 5, from: ['g2'] },
    { op: 'state', ns: 5 },
    { op: 'group_invited', ns: 5, id: other },
    { op: 'group_destroyed', ns: 5, id: adminId },
    { op: 'group_erase', ns: 5, id: member },
    { op: 'group_kicked', ns: 5, id: `03${toHex(randomBytes(32))}` },
    { op: 'push', ns: 5, label: 'g3' },
    { op: 'merge', dev: 'b', ns: 5, from: ['g3'] },
    { op: 'state', dev: 'b', ns: 5 },
    { op: 'group_set', ns: 5, id: other, joinedAtSeconds: 9_000_000_001 },
  ];
  const { web, lib } = compare(us, toHex(seed), ops);
  crossFeedBoth(us, toHex(seed), 5, web.outs[17].msgs!, (lib[17].msgs as Array<string>).map(fromHex));
  const groups = new Map(userGroupsGetAll(web.devs.get('b:5')!).map(g => [g.id, g]));
  assert.equal(groups.get(adminId)?.removedStatus, 2);
  assert.equal(groups.get(adminId)?.secretKey, undefined);
  assert.equal(groups.get(other)?.removedStatus, 0);
  assert.ok(!groups.has(member));
});

test('UserGroups: communities joined, pinned, left (rooms written in any case, servers removed with their last room)', { skip: !have }, () => {
  const seed = randomBytes(32);
  const us = identityFromSeed(seed);
  const pk = toHex(randomBytes(32));
  const pk2 = toHex(randomBytes(32));
  const ops: Array<Op> = [
    { op: 'community_set', ns: 5, url: `https://open.getsession.org/Session-Updates?public_key=${pk}` },
    { op: 'community_set', ns: 5, url: `https://open.getsession.org/lokinet?public_key=${pk}`, priority: 1 },
    { op: 'community_set', ns: 5, url: `http://Example.ORG:8080/r/Main_Room?public_key=${pk2}` },
    { op: 'push', ns: 5, label: 'c1' },
    { op: 'confirm', ns: 5, label: 'c1' },
    { op: 'merge', dev: 'b', ns: 5, from: ['c1'] },
    { op: 'state', dev: 'b', ns: 5 },
    // the same room in another case keeps the case it was first written in
    { op: 'community_set', dev: 'b', ns: 5, url: `https://open.getsession.org/session-updates?public_key=${pk}`, priority: 1 },
    { op: 'community_erase', dev: 'b', ns: 5, url: `http://example.org:8080/main_room?public_key=${pk2}` },
    { op: 'push', dev: 'b', ns: 5, label: 'c2' },
    { op: 'confirm', dev: 'b', ns: 5, label: 'c2' },
    { op: 'merge', ns: 5, from: ['c2'] },
    { op: 'state', ns: 5 },
    { op: 'community_set', ns: 5, url: `https://open.getsession.org/lokinet?public_key=${pk}`, priority: -1 },
    { op: 'community_erase', ns: 5, url: `https://open.getsession.org/nothere?public_key=${pk}` },
    { op: 'community_set', ns: 5, url: `https://open.getsession.org/bad room?public_key=${pk}` },
    { op: 'community_set', ns: 5, url: `https://open.getsession.org/room` },
    { op: 'push', ns: 5, label: 'c3' },
    { op: 'state', ns: 5 },
  ];
  const { web, lib } = compare(us, toHex(seed), ops);
  crossFeedBoth(us, toHex(seed), 5, web.outs[17].msgs!, (lib[17].msgs as Array<string>).map(fromHex));
  const rooms = userGroupsCommunities(web.devs.get('a:5')!).map(c => `${c.base}/${c.room} ${c.priority}`).sort();
  assert.deepEqual(rooms, ['https://open.getsession.org/Session-Updates 1', 'https://open.getsession.org/lokinet -1']);
  assert.deepEqual(userGroupsCommunities(web.devs.get('b:5')!).map(c => c.pubkey), [pk, pk]);
});

test('large configs are split into multipart messages and reassembled, both ways', { skip: !have }, () => {
  const seed = randomBytes(32);
  const us = identityFromSeed(seed);
  const ops: Array<Op> = [];
  for (let i = 0; i < 450; i++) {
    ops.push({
      op: 'contact_set',
      ns: 3,
      now,
      id: sid(),
      name: toBase64(randomBytes(70)).slice(0, 95),
      nickname: toBase64(randomBytes(40)),
      approved: true,
      approvedMe: true,
      profileUpdatedSeconds: now - i,
      url: `http://filev2.getsession.org/file/${toHex(randomBytes(16))}#d`,
      key: toHex(randomBytes(32)),
    });
  }
  // (libsession zstd-compresses before splitting, so it needs fewer parts: only the data is compared)
  ops.push({ op: 'push', ns: 3, label: 'm1' });
  const { web, lib } = compare(us, toHex(seed), ops);
  const webMsgs = web.outs[450].msgs!;
  const libMsgs = (lib[450].msgs as Array<string>).map(fromHex);
  assert.ok(webMsgs.length >= 2, `the web client split the config (${webMsgs.length} parts)`);
  assert.ok(webMsgs.every(m => m.length <= 76_800));
  const fresh = crossFeedBoth(us, toHex(seed), 3, webMsgs, libMsgs);
  assert.equal(contactsGetAll(fresh).length, 450);
});

test('protobuf wrapping of a config message is byte-identical to libsession wrap_config', { skip: !have }, () => {
  const seed = randomBytes(32);
  const us = identityFromSeed(seed);
  for (const ns of [2, 3, 4, 5] as const) {
    const data = randomBytes(300 + ns);
    const expected = execFileSync(ORACLE, ['wrap_config', toHex(seed), String(ns), String(1000 + ns), toHex(data)], { encoding: 'utf8' }).trim();
    assert.equal(toHex(wrapConfig(us, data, 1000 + ns, ns)), expected, `namespace ${ns}`);
  }
});
