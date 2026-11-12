// The emoji picker's data, search and skin tones, and the recently used reactions (like Session Desktop).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadEmojiData, searchEmojis, withSkinTone } from '../../src/ui/emoji/emoji';
import { MemoryBackend, Vault } from '../../src/core/vault';
import { SessionClient } from '../../src/client/client';
import { randomBytes } from '../../src/core/bytes';
import { DEFAULT_RECENT_REACTIONS } from '../../src/client/types';
import { offline } from './fakeSwarm';

const data = await loadEmojiData();
const find = (emoji: string) => data.emojis.find(e => e[0] === emoji)!;

test('the emoji list: every emoji once, in the categories of Session Desktop', () => {
  assert.deepEqual(
    data.categories.map(c => c[0]),
    ['people', 'nature', 'foods', 'activity', 'places', 'objects', 'symbols', 'flags']
  );
  assert.ok(data.emojis.length > 1800, `${data.emojis.length} emojis`);
  const natives = new Set(data.emojis.map(e => e[0]));
  assert.equal(natives.size, data.emojis.length, 'no duplicates');
  for (const [, list] of data.categories) for (const i of list) assert.ok(data.emojis[i], `index ${i}`);
  for (const e of data.emojis) {
    assert.ok(e[1] && e[2], `${e[0]} has a name and search terms`);
    assert.ok(e[3] >= 1 && e[3] <= 15, `${e[0]} version`);
  }
  for (const e of ['😂', '🥰', '😢', '😡', '😮', '😈', '👍', '❤️', '🔥', '🎉']) assert.ok(natives.has(e), e);
});

test('skin tones', () => {
  assert.equal(withSkinTone(find('👍'), 3), '👍🏽');
  assert.equal(withSkinTone(find('👍'), 0), '👍', 'the default (yellow) one');
  assert.equal(withSkinTone(find('☝️'), 1), '☝🏻', 'the variation selector gives way to the tone');
  assert.equal(withSkinTone(find('🧔‍♂️'), 5), '🧔🏿‍♂️', 'in a sequence: after the first character');
  assert.equal(withSkinTone(find('🧑‍🤝‍🧑'), 2), '🧑🏼‍🤝‍🧑🏼', 'both people');
  assert.equal(withSkinTone(find('😂'), 4), '😂', 'not every emoji has skin tones');
  const toned = data.emojis.filter(e => e[4]);
  assert.ok(toned.length > 290, `${toned.length} with skin tones`);
  for (const e of toned) for (let t = 1; t <= 5; t++) assert.match(withSkinTone(e, t), /[\u{1F3FB}-\u{1F3FF}]/u, e[1]);
});

test('search, like emoji-mart: names, keywords, emoticons, word starts', () => {
  const first = (q: string) => searchEmojis(data, q)[0]?.[0];
  assert.equal(first('thumbs up'), '👍');
  assert.equal(first('joy'), '😂');
  assert.equal(first('rocket'), '🚀');
  assert.equal(first('Pizza'), '🍕');
  assert.ok(searchEmojis(data, 'haha').some(e => e[0] === '😂'), 'keywords');
  assert.ok(searchEmojis(data, 'lol').some(e => e[0] === '🤣'));
  assert.ok(searchEmojis(data, ':)').some(e => e[0] === '🙂'), 'emoticons');
  assert.ok(searchEmojis(data, 'hea').some(e => e[0] === '❤️'), 'the start of a word');
  assert.equal(first('😂'), '😂', 'an emoji itself');
  assert.deepEqual(searchEmojis(data, '   '), []);
  assert.deepEqual(searchEmojis(data, 'nosuchemojianywhere'), []);
  assert.ok(searchEmojis(data, 'face').length <= 90, 'at most 90 results');
  assert.ok(!searchEmojis(data, 'face', 13).some(e => e[3] > 13), 'not newer than the system can show');
});

test('recently used: the reactions offered first and the first emojis of the picker (session-desktop updateRecentReactions)', async () => {
  const vault = await Vault.create(new MemoryBackend(), 'pw', { ops: 1, mem: 8 * 1024 * 1024 });
  const c = await SessionClient.createAccount(vault, offline, randomBytes(32), { displayName: 'Me', restoring: false });
  assert.deepEqual(c.settings.recentReactions, DEFAULT_RECENT_REACTIONS);
  c.usedEmoji('👍🏽', true);
  assert.deepEqual(c.settings.recentReactions, ['👍🏽', '😂', '🥰', '😢', '😡', '😮'], 'in front, the last one drops out');
  c.usedEmoji('😮', true);
  assert.deepEqual(c.settings.recentReactions, ['😮', '👍🏽', '😂', '🥰', '😢', '😡'], 'moved to the front');
  c.usedEmoji('🍕');
  assert.deepEqual(c.settings.recentReactions[0], '😮', 'an emoji typed in a message is not a reaction');
  assert.deepEqual(c.settings.recentEmojis, ['🍕', '😮', '👍🏽']);
  for (let i = 0; i < 50; i++) c.usedEmoji(String.fromCodePoint(0x1f600 + i));
  assert.equal(c.settings.recentEmojis.length, 36);
  await c.lock();
});
