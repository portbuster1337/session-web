// End-to-end browser tests: the production build (dist/) served by the local relay, driven in
// separate Chromium profiles that talk to each other over the live Session network.
//
//   npm run build && CHROME_PATH=/path/to/chrome npm run e2e
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from 'playwright-core';

const ROOT = path.resolve(import.meta.dirname, '../..');
const FIXTURES = path.join(ROOT, 'test/fixtures');
const OUT = path.join(ROOT, 'test-results');
const PORT = 20000 + Math.floor(Math.random() * 1000);
const BASE = `http://127.0.0.1:${PORT}/`;
const PASSWORD = 'correct horse battery staple';
const NET = 150_000; // generous: everything goes through 3-hop onion paths on the live network

function chromePath(): string {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  try {
    return chromium.executablePath();
  } catch {
    return '';
  }
}
const CHROME = chromePath();
const HAVE_CHROME = !!CHROME && fs.existsSync(CHROME);

let relay: ChildProcess | undefined;
let browser: Browser | undefined;
const contexts: Array<BrowserContext> = [];
const pages = new Map<string, Page>();
const pageErrors: Array<string> = [];

before(async () => {
  if (!HAVE_CHROME) return;
  assert.ok(fs.existsSync(path.join(ROOT, 'dist/index.html')), 'run `npm run build` first');
  relay = spawn(process.execPath, ['server/relay.mjs', '--port', String(PORT)], { cwd: ROOT, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise<void>((resolve, reject) => {
    relay!.stdout!.on('data', d => String(d).includes('listening') && resolve());
    relay!.on('exit', c => reject(new Error(`relay exited ${c}`)));
  });
  browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
});

after(async () => {
  for (const c of contexts) await c.close().catch(() => undefined);
  await browser?.close().catch(() => undefined);
  relay?.kill();
});

/** A fresh browser profile (its own IndexedDB), like a different person's computer. */
async function openBrowser(name: string): Promise<Page> {
  const ctx = await browser!.newContext({ viewport: { width: 1280, height: 860 } });
  // tsx (esbuild keepNames) adds __name() calls to named functions; functions handed to
  // page.evaluate run in the page, where that helper does not exist
  await ctx.addInitScript({ content: 'globalThis.__name = globalThis.__name || (f => f);' });
  contexts.push(ctx);
  const page = await ctx.newPage();
  page.setDefaultTimeout(30_000);
  page.on('pageerror', e => pageErrors.push(`${name}: ${e.message}`));
  page.on('console', m => {
    // failed onion requests (e.g. an unreachable guard node) are retried by the client
    if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) pageErrors.push(`${name} console: ${m.text()}`);
  });
  pages.set(name, page);
  await page.goto(BASE);
  return page;
}

async function screenshots(tag: string) {
  fs.mkdirSync(OUT, { recursive: true });
  for (const [name, p] of pages) await p.screenshot({ path: path.join(OUT, `e2e-${tag}-${name}.png`) }).catch(() => undefined);
}

async function step<T>(what: string, fn: () => Promise<T>): Promise<T> {
  const t = Date.now();
  try {
    const r = await fn();
    console.log(`  ok   ${what} (${((Date.now() - t) / 1000).toFixed(1)}s)`);
    return r;
  } catch (e) {
    console.log(`  FAIL ${what}: ${(e as Error).message}`);
    await screenshots('failure');
    throw e;
  }
}

async function createAccount(page: Page, name: string) {
  await page.getByRole('button', { name: 'Create account' }).click();
  const words = (await page.getByTestId('mnemonic').locator('li').allInnerTexts()).map(w => w.replace(/^\d+\s*/, '').trim());
  assert.equal(words.length, 13);
  await page.getByLabel('I have saved my recovery password').check();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByPlaceholder('Enter a display name').fill(name);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByTestId('password').fill(PASSWORD);
  await page.getByTestId('password2').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.locator('.sidebar').waitFor();
  const id = (await page.locator('.empty-main .mono').innerText()).trim();
  assert.match(id, /^05[0-9a-f]{64}$/);
  await page.locator('.net-dot.online').waitFor({ timeout: NET });
  return { mnemonic: words.join(' '), id };
}

const convoRow = (page: Page, id: string) => page.getByTestId(`convo-${id}`);
const message = (page: Page, text: string) => page.locator('[data-testid=message]', { hasText: text });
const title = (page: Page, text: string) => page.locator('[data-testid=conversation-title]', { hasText: text });

async function startConversation(page: Page, id: string) {
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await page.getByRole('menuitem', { name: 'New Message' }).click();
  await page.getByTestId('new-convo-input').fill(id);
  await page.getByRole('button', { name: 'Next' }).click();
}

async function sendText(page: Page, text: string) {
  await page.getByTestId('composer').fill(text);
  await page.getByTestId('composer').press('Enter');
  await message(page, text).locator('.status.sent, .status.read').waitFor({ timeout: NET });
}

async function sendFile(page: Page, file: string, caption?: string) {
  const sentBefore = await page.locator('.msg-row.out').count();
  await page.getByTestId('file-input').setInputFiles(path.join(FIXTURES, file));
  await page.locator('.pending-file img, .pending-file video').waitFor();
  if (caption) await page.getByTestId('composer').fill(caption);
  await page.getByTestId('send').click();
  const sent = page.locator('.msg-row.out').nth(sentBefore);
  await sent.locator('.status.sent, .status.read').waitFor({ timeout: NET });
  return sent;
}

/** "Click to download media" -> "Auto Download": Yes (session-desktop ClickToTrustSender) */
async function trustSender(page: Page) {
  await page.getByTestId('click-to-download').first().click({ timeout: NET });
  const dlg = page.getByRole('dialog', { name: 'Auto Download' });
  await dlg.getByText('Would you like to automatically download all files from').waitFor();
  await dlg.getByTestId('confirm-ok').click();
}

async function confirm(page: Page, dialogTitle: string, text: string | RegExp) {
  const dlg = page.getByRole('dialog', { name: dialogTitle });
  await dlg.getByText(text).waitFor();
  await dlg.getByTestId('confirm-ok').click();
}

async function imageSize(img: Locator, timeout = NET) {
  await img.waitFor({ timeout });
  return img.evaluate(async (el: HTMLImageElement) => {
    if (!el.complete) await new Promise(r => el.addEventListener('load', r, { once: true }));
    return { w: el.naturalWidth, h: el.naturalHeight };
  });
}

/** Proves the decrypted bytes are a real, playable video: metadata loads and playback advances. */
async function playVideo(video: Locator, timeout = NET) {
  await video.waitFor({ timeout });
  return video.evaluate(async (v: HTMLVideoElement) => {
    v.muted = true;
    if (v.readyState < 1) {
      await new Promise<void>((resolve, reject) => {
        v.addEventListener('loadedmetadata', () => resolve(), { once: true });
        v.addEventListener('error', () => reject(new Error(`video error ${v.error?.code}`)), { once: true });
      });
    }
    await v.play();
    await new Promise(r => setTimeout(r, 800));
    v.pause();
    return { w: v.videoWidth, h: v.videoHeight, t: v.currentTime };
  });
}

/** Everything this origin keeps in the browser, exactly as stored. */
async function dumpBrowserStorage(page: Page) {
  return page.evaluate(async () => {
    const dbs = (await indexedDB.databases()).map(d => d.name ?? '');
    const records: Array<{ store: string; key: string; value: string; binary: boolean }> = [];
    for (const name of dbs) {
      const db = await new Promise<IDBDatabase>((res, rej) => {
        const r = indexedDB.open(name);
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      });
      for (const store of Array.from(db.objectStoreNames)) {
        const s = db.transaction(store, 'readonly').objectStore(store);
        const [keys, vals] = await Promise.all(
          [s.getAllKeys(), s.getAll()].map(q => new Promise<Array<unknown>>(res => (q.onsuccess = () => res(q.result as Array<unknown>))))
        );
        keys.forEach((k, i) => {
          const v = vals[i];
          if (v instanceof ArrayBuffer || ArrayBuffer.isView(v)) {
            const u = v instanceof ArrayBuffer ? new Uint8Array(v) : new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
            let bin = '';
            for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode(...u.subarray(i, i + 0x8000));
            records.push({ store, key: String(k), value: btoa(bin), binary: true });
          } else records.push({ store, key: String(k), value: JSON.stringify(v), binary: false });
        });
      }
      db.close();
    }
    return {
      dbs,
      records,
      localStorage: localStorage.length,
      sessionStorage: sessionStorage.length,
      cookies: document.cookie,
      caches: (await caches.keys()).length,
      serviceWorkers: (await navigator.serviceWorker?.getRegistrations())?.length ?? 0,
    };
  });
}

function assertOnlyCiphertext(dump: Awaited<ReturnType<typeof dumpBrowserStorage>>, secrets: Array<string>, binaryMarkers: Array<Buffer>) {
  assert.deepEqual(dump.dbs, ['session-web'], 'only the vault database exists');
  assert.equal(dump.localStorage, 0, 'nothing in localStorage');
  assert.equal(dump.sessionStorage, 0, 'nothing in sessionStorage');
  assert.equal(dump.cookies, '', 'no cookies');
  assert.equal(dump.caches, 0, 'no Cache Storage');
  assert.equal(dump.serviceWorkers, 0, 'no service workers');
  const header = dump.records.find(r => r.store === 'meta' && r.key === 'header');
  assert.ok(header, 'vault header present');
  assert.deepEqual(Object.keys(JSON.parse(header.value)).sort(), ['createdAt', 'kdf', 'mem', 'ops', 'salt', 'v', 'wrapped']);
  const kv = dump.records.filter(r => r.store === 'kv');
  assert.ok(kv.length > 5, 'records were written');
  for (const r of kv) {
    assert.match(r.key, /^[A-Za-z0-9_-]{22}$/, 'record ids are keyed hashes');
    assert.ok(r.binary);
    const bytes = Buffer.from(r.value, 'base64');
    assert.equal((bytes.length - 24 - 16) % 256, 0, 'record sizes are padded to buckets');
    const latin = bytes.toString('latin1');
    for (const s of secrets) {
      assert.ok(!latin.includes(s), `plaintext "${s.slice(0, 24)}" found in a stored record`);
      assert.ok(!r.key.includes(s));
      assert.ok(!latin.includes(Buffer.from(s).toString('base64').slice(0, 16)), `base64 of "${s.slice(0, 24)}" found`);
    }
    for (const m of binaryMarkers) assert.ok(bytes.indexOf(m) < 0, `binary marker ${m.toString('hex')} found in a stored record`);
  }
  for (const s of secrets) assert.ok(!header.value.includes(s), 'the vault header only holds KDF parameters and the wrapped key');
}

test(
  'Session Web in real browsers: accounts, message requests, text, photos, videos, forwarding, reactions, timers, groups, lock, encrypted storage, mnemonic sign-in',
  { skip: HAVE_CHROME ? false : 'Chromium not found (set CHROME_PATH)' },
  async () => {
    const alice = await openBrowser('alice');
    const bob = await openBrowser('bob');
    const carol = await openBrowser('carol');

    const [a, b, c] = await step('create three accounts (recovery password + app password)', () =>
      Promise.all([createAccount(alice, 'Alice Web'), createAccount(bob, 'Bob Web'), createAccount(carol, 'Carol Web')])
    );

    await step('alice sets a profile picture', async () => {
      await alice.getByRole('button', { name: 'Settings' }).first().click();
      await alice.getByTestId('avatar-input').setInputFiles(path.join(FIXTURES, 'photo.jpg'));
      await alice.getByText('Profile picture updated').waitFor({ timeout: NET });
      await imageSize(alice.locator('.profile-head .avatar img'));
      await alice.keyboard.press('Escape');
    });

    await step('alice writes to bob: an outgoing message request (text only until he accepts)', async () => {
      await startConversation(alice, b.id);
      await alice.getByTestId('outgoing-request-explanation').waitFor();
      assert.equal(await alice.getByTestId('attachments-button').isDisabled(), true, 'no attachments before the request is accepted');
      await sendText(alice, 'Hello Bob, from the browser');
      await convoRow(alice, b.id).waitFor();
    });

    await step('bob gets a message request (banner, name, avatar, menu) and accepts it', async () => {
      await bob.getByTestId('message-request-banner').click({ timeout: NET });
      await bob.locator('.sidebar-header .title', { hasText: 'Message Requests' }).waitFor();
      await convoRow(bob, a.id).click({ timeout: NET });
      await title(bob, 'Alice Web').waitFor({ timeout: NET });
      await message(bob, 'Hello Bob, from the browser').waitFor({ timeout: NET });
      await bob.getByTestId('conversation-request-explanation').waitFor();
      await imageSize(bob.locator('.convo-header .avatar img'));
      await convoRow(bob, a.id).click({ button: 'right' });
      const menu = bob.getByTestId('context-menu');
      for (const item of ['Accept', 'Copy Account ID', 'Delete', 'Block']) await menu.getByRole('menuitem', { name: item, exact: true }).waitFor();
      await bob.keyboard.press('Escape');
      await bob.getByTestId('accept-message-request').click();
      await bob.locator('[data-testid=message-request-response-message]', { hasText: 'You have accepted the message request from Alice Web.' }).waitFor();
      await bob.getByTestId('no-requests').waitFor();
      await bob.getByTestId('requests-back').click();
      await convoRow(bob, a.id).waitFor();
    });

    await step('alice learns that bob accepted, then sends a photo and a video', async () => {
      await alice.locator('[data-testid=message-request-response-message]', { hasText: 'Your message request has been accepted.' }).waitFor({ timeout: NET });
      await title(alice, 'Bob Web').waitFor({ timeout: NET });
      assert.equal(await alice.getByTestId('attachments-button').isEnabled(), true);
      const photo = await sendFile(alice, 'photo.jpg', 'a photo');
      assert.deepEqual(await imageSize(photo.locator('.att-image img')), { w: 320, h: 240 });
      const video = await sendFile(alice, 'clip.mp4');
      assert.equal((await playVideo(video.locator('video'))).w, 320);
    });

    await step('bob downloads media only after "Click to download media" -> Auto Download', async () => {
      const photoAtBob = message(bob, 'a photo');
      await photoAtBob.getByText('Click to download media').waitFor({ timeout: NET });
      assert.equal(await bob.locator('.att-image img').count(), 0, 'nothing downloaded yet');
      await trustSender(bob);
      assert.deepEqual(await imageSize(photoAtBob.locator('.att-image img')), { w: 320, h: 240 });
      const v = await playVideo(bob.locator('.msg-row.in video').first());
      assert.equal(v.w, 320);
      assert.ok(v.t > 0, 'video playback advanced');
    });

    await step('bob replies, reacts, and alice sees both', async () => {
      await sendText(bob, 'Hi Alice!');
      const m = message(bob, 'Hello Bob, from the browser');
      await m.hover();
      await m.getByRole('button', { name: 'React' }).click();
      await bob.getByTestId('reaction-panel').locator('button', { hasText: '👍' }).click();
      await message(alice, 'Hi Alice!').waitFor({ timeout: NET });
      await message(alice, 'Hello Bob, from the browser').locator('.reaction', { hasText: '👍' }).waitFor({ timeout: NET });
    });

    await step('bob forwards the photo and the video back to alice (re-encrypted + re-uploaded)', async () => {
      const forward = async (row: Locator) => {
        await row.hover();
        await row.getByRole('button', { name: 'More' }).click();
        await bob.getByRole('menuitem', { name: 'Forward' }).click();
        await bob.locator('.picker-row', { hasText: 'Alice Web' }).locator('input').check();
        await bob.getByRole('button', { name: 'Forward (1)' }).click();
        await bob.getByText('Forwarded to 1 conversation').waitFor({ timeout: NET });
      };
      await forward(message(bob, 'a photo'));
      await forward(bob.locator('.msg-row.in', { has: bob.locator('video') }).first());
      await trustSender(alice);
      const fwdPhoto = alice.locator('.msg-row.in', { hasText: 'a photo' });
      assert.deepEqual(await imageSize(fwdPhoto.locator('.att-image img')), { w: 320, h: 240 });
      const v = await playVideo(alice.locator('.msg-row.in video').first());
      assert.equal(v.w, 320);
      assert.ok(v.t > 0);
    });

    await step('disappearing messages: alice sets "Disappear After Send: 1 day", bob gets the setting', async () => {
      await alice.getByRole('button', { name: 'Conversation settings' }).click();
      await alice.getByLabel('Disappear After Send').check();
      await alice.getByLabel('1 day', { exact: true }).check();
      await alice.getByTestId('set-timer').click();
      await alice.locator('.system-msg', { hasText: 'You set messages to disappear 1 day after they have been sent.' }).waitFor();
      await alice.keyboard.press('Escape');
      await alice.locator('.convo-header .pill', { hasText: '1d' }).waitFor();
      await bob.locator('.convo-header .pill', { hasText: '1d' }).waitFor({ timeout: NET });
      await bob.locator('.system-msg', { hasText: 'Alice Web has set messages to disappear 1 day after they have been sent.' }).waitFor();
      await sendText(alice, 'this one disappears');
      const atBob = message(bob, 'this one disappears');
      await atBob.waitFor({ timeout: NET });
      assert.match(await atBob.locator('[title="Disappears in"]').innerText(), /^\s*(1d|24h)\s*$/);
    });

    await step('"Disappear After Read": the timer starts when bob reads it; then turned off', async () => {
      await alice.getByRole('button', { name: 'Conversation settings' }).click();
      await alice.getByLabel('Disappear After Read').check();
      await alice.getByLabel('5 minutes', { exact: true }).check();
      await alice.getByTestId('set-timer').click();
      await alice.keyboard.press('Escape');
      await bob.locator('.convo-header .pill', { hasText: '5m' }).waitFor({ timeout: NET });
      await sendText(alice, 'read me, then I vanish');
      const atBob = message(bob, 'read me, then I vanish');
      await atBob.waitFor({ timeout: NET });
      await atBob.locator('[title="Disappears in"]', { hasText: '5m' }).waitFor();
      await alice.getByRole('button', { name: 'Conversation settings' }).click();
      await alice.getByLabel('Off', { exact: true }).check();
      await alice.getByTestId('set-timer').click();
      await alice.keyboard.press('Escape');
      await bob.locator('.system-msg', { hasText: 'Alice Web has turned disappearing messages off.' }).waitFor({ timeout: NET });
    });

    await step('carol writes to alice: alice deletes the request, then blocks carol', async () => {
      await startConversation(carol, a.id);
      await sendText(carol, 'Hi Alice, Carol here');
      await alice.getByTestId('message-request-banner').click({ timeout: NET });
      await convoRow(alice, c.id).click({ timeout: NET });
      await message(alice, 'Hi Alice, Carol here').waitFor({ timeout: NET });
      await alice.getByTestId('delete-message-request').click();
      await confirm(alice, 'Delete', 'Are you sure you want to delete this message request?');
      await alice.getByTestId('no-requests').waitFor();
      // a new message from carol is a new request; the deleted one does not come back
      await sendText(carol, 'Please answer');
      await convoRow(alice, c.id).click({ timeout: NET });
      await message(alice, 'Please answer').waitFor({ timeout: NET });
      assert.equal(await message(alice, 'Hi Alice, Carol here').count(), 0);
      await alice.getByTestId('decline-and-block-message-request').click();
      await confirm(alice, 'Block', 'Are you sure you want to block Carol Web?');
      await alice.getByTestId('no-requests').waitFor();
      await alice.getByTestId('requests-back').click();
      await alice.getByRole('button', { name: 'Settings' }).first().click();
      await alice.locator('.settings-nav button', { hasText: 'Security' }).click();
      await alice.getByTestId('blocked-contacts').getByText('Carol Web').waitFor();
      await alice.keyboard.press('Escape');
    });

    let groupId = '';
    await step('alice creates a group with bob; both chat in it; roles are shown', async () => {
      await alice.getByRole('button', { name: 'New', exact: true }).click();
      await alice.getByRole('menuitem', { name: 'Create Group' }).click();
      await alice.getByTestId('group-name').fill('Web Group');
      await alice.locator('.picker-row', { hasText: 'Bob Web' }).locator('input').check();
      await alice.getByRole('button', { name: 'Create', exact: true }).click();
      await title(alice, 'Web Group').waitFor({ timeout: NET });
      await sendText(alice, 'Hello group!');
      // bob accepted alice before, so the invite is accepted automatically (no request)
      const row = bob.locator('.convo-row', { hasText: 'Web Group' });
      await row.click({ timeout: NET });
      groupId = ((await row.getAttribute('data-testid')) ?? '').replace('convo-', '');
      assert.match(groupId, /^03[0-9a-f]{64}$/);
      const atBob = message(bob, 'Hello group!');
      await atBob.waitFor({ timeout: NET });
      await atBob.locator('.msg-author', { hasText: 'Alice Web' }).locator('.role-badge', { hasText: 'Admin' }).waitFor();
      await sendText(bob, 'Hi group, Bob here');
      await message(alice, 'Hi group, Bob here').waitFor({ timeout: NET });
      await sendFile(bob, 'photo.jpg', 'group photo');
      // media in groups downloads automatically
      await imageSize(message(alice, 'group photo').locator('.att-image img'));
      await bob.getByRole('button', { name: 'Conversation settings' }).click();
      await bob.getByText('Only group admins can change this setting.').waitFor();
      await bob.locator('[data-testid=member-row]', { hasText: 'Alice Web' }).locator('.role-badge', { hasText: 'Admin' }).waitFor();
      await bob.keyboard.press('Escape');
    });

    await step('lock: the vault only contains ciphertext, then unlock with the app password', async () => {
      await alice.getByRole('button', { name: 'Settings' }).first().click();
      await alice.getByRole('button', { name: 'Lock now' }).first().click();
      await alice.getByRole('heading', { name: 'Unlock Session Web' }).waitFor();
      const dump = await dumpBrowserStorage(alice);
      assertOnlyCiphertext(
        dump,
        [
          a.id,
          b.id,
          c.id,
          a.id.slice(2),
          b.id.slice(2),
          'Alice Web',
          'Bob Web',
          'Carol Web',
          'Hello Bob',
          'Hi Alice',
          'Please answer',
          'Web Group',
          'Hello group',
          'this one disappears',
          a.mnemonic.split(' ').slice(0, 3).join(' '),
          groupId,
        ],
        // (markers of at least 4 bytes, so random ciphertext cannot match them by chance)
        [Buffer.from('JFIF'), Buffer.from('ftypisom')]
      );
      console.log(`       ${dump.records.length} stored records, all opaque`);
      await alice.getByTestId('unlock-password').fill('wrong password!');
      await alice.getByRole('button', { name: 'Unlock' }).click();
      await alice.getByText('Incorrect password').waitFor();
      await alice.getByTestId('unlock-password').fill(PASSWORD);
      await alice.getByRole('button', { name: 'Unlock' }).click();
      await convoRow(alice, b.id).click();
      await message(alice, 'Hi Alice!').waitFor();
      assert.deepEqual(await imageSize(alice.locator('.msg-row.out', { hasText: 'a photo' }).locator('.att-image img')), { w: 320, h: 240 });
    });

    await step('sign in on a new browser with the recovery password: profile, contacts, groups, chats, media and reactions come back', async () => {
      const restored = await openBrowser('alice-restored');
      await restored.getByRole('button', { name: 'I have an account' }).click();
      await restored.getByTestId('recovery-input').fill(a.mnemonic);
      await restored.locator('.info-box', { hasText: a.id }).waitFor();
      await restored.getByRole('button', { name: 'Continue' }).click();
      await restored.getByTestId('password').fill(PASSWORD);
      await restored.getByTestId('password2').fill(PASSWORD);
      await restored.getByRole('button', { name: 'Sign in' }).click();
      await restored.locator('.sidebar').waitFor();
      await restored.locator('.banner.info').waitFor({ state: 'hidden', timeout: NET });
      // name, picture, contacts (incl. blocked ones) and groups come from the user configs that the
      // first browser pushed, so there is nothing to set up again
      await restored.waitForTimeout(1500);
      assert.equal(await restored.getByRole('dialog', { name: 'Pick your display name' }).count(), 0, 'no need to pick a name again');
      await imageSize(restored.locator('.sidebar-header .avatar img'));
      await restored.locator('.convo-row', { hasText: 'Web Group' }).waitFor({ timeout: NET });
      await restored.getByRole('button', { name: 'Settings' }).first().click();
      assert.equal(await restored.getByTestId('display-name').inputValue(), 'Alice Web');
      await restored.locator('.settings-nav button', { hasText: 'Security' }).click();
      await restored.getByTestId('blocked-contacts').getByText('Carol Web').waitFor({ timeout: NET });
      await restored.keyboard.press('Escape');
      await convoRow(restored, b.id).click({ timeout: NET });
      await title(restored, 'Bob Web').waitFor({ timeout: NET });
      await message(restored, 'Hi Alice!').waitFor({ timeout: NET });
      await message(restored, 'Hello Bob, from the browser').locator('.reaction', { hasText: '👍' }).waitFor({ timeout: NET });
      await imageSize(restored.locator('.msg-row.out', { hasText: 'a photo' }).locator('.att-image img'));
      // carol's requests were deleted from the swarm when alice deleted/blocked them
      await restored.getByRole('button', { name: 'Settings' }).first().click();
      await restored.getByTestId('message-requests-settings-menu-item').click();
      await restored.getByTestId('no-requests').waitFor();
    });

    await screenshots('final');
    assert.deepEqual(pageErrors, [], 'no uncaught errors in any page');
  }
);
