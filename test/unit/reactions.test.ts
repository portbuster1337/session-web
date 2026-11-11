// Reactions, when signing in: one can come (from another node of the swarm) before its message.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from '../../src/core/bytes';
import * as M from '../../src/client/messages';
import { FakeSwarm, deliver, device, person, sync, visible } from './fakeSwarm';

test('a reaction that arrives before its message is applied when the message comes', async () => {
  const swarm = new FakeSwarm();
  const { client: a } = await device(swarm, randomBytes(32), { name: 'Me', restoring: false });
  const bob = person('Bob');
  await sync(a);
  const t = Date.now() - 10_000;
  const reaction = M.visibleMessage({
    sentAt: t + 2000,
    reaction: { id: t, author: bob.id.sessionId, emoji: '👍', remove: false },
    profile: { displayName: 'Bob', updatedAtSeconds: Math.floor(t / 1000) },
    expiration: { mode: 'off', seconds: 0 },
  });
  deliver(swarm, a.sessionId, bob.id, reaction, t + 2000);
  await sync(a);
  deliver(swarm, a.sessionId, bob.id, visible(bob, t, 'the message'), t);
  await sync(a);
  const msg = a.getMessages(bob.id.sessionId).find(m => m.body === 'the message');
  assert.ok(msg);
  assert.deepEqual(msg.reactions, { '👍': [bob.id.sessionId] });
});
