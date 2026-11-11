// Placeholder avatars like session-desktop (util/getInitials.ts and its unit tests, AvatarPlaceHolder).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sodiumReady } from '../../src/core/sodium';
import { avatarColor, getInitials } from '../../src/ui/util';

await sodiumReady();

test('initials (session-desktop Initials_test.ts cases)', () => {
  assert.equal(getInitials(undefined), undefined);
  assert.equal(getInitials(''), undefined);
  assert.equal(getInitials('John Doe Alice'), 'JD');
  assert.equal(getInitials('John doe Alice'), 'JD');
  assert.equal(getInitials('John'), 'JO');
  assert.equal(getInitials('j'), 'J');
  assert.equal(getInitials('John-Doe'), 'JD');
  assert.equal(getInitials('Émilie Dupont'), 'ÉD');
  assert.equal(getInitials('(test)'), 'TE');
  assert.equal(getInitials(`05${'ab'.repeat(32)}`), 'A', 'an Account ID: its third character');
});

test('placeholder color comes from sha512 of the Account ID (one of the 7 primary colors)', () => {
  const colors = new Set(['#31F196', '#57C9FA', '#FAD657', '#FF95EF', '#C993FF', '#FCB159', '#FF9C8E']);
  const id = `05${'cd'.repeat(32)}`;
  assert.equal(avatarColor(id), avatarColor(id));
  assert.ok(colors.has(avatarColor(id)));
  const seen = new Set(Array.from({ length: 60 }, (_, i) => avatarColor(`05${i.toString(16).padStart(64, '0')}`)));
  assert.ok(seen.size >= 5, 'different accounts get different colors');
});
