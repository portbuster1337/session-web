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
const PASSWORD2 = 'second account in this browser';
const DECOY_PASSWORD = 'decoy account password';
const WIPE_PASSWORD = 'delete my chats please';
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
/** each page's console output, shown when a step fails */
const consoleLogs = new Map<string, Array<string>>();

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
  const log: Array<string> = [];
  consoleLogs.set(name, log);
  page.on('console', m => {
    log.push(`${new Date().toISOString().slice(11, 19)} ${m.type()} ${m.text()}`);
    if (log.length > 200) log.shift();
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
    for (const [name, log] of consoleLogs) if (log.length) console.log(`  --- ${name} console:\n    ${log.slice(-40).join('\n    ')}`);
    await screenshots('failure');
    throw e;
  }
}

/** the first account of a browser: name, recovery password and app password on one screen */
async function createAccount(page: Page, name: string) {
  await page.getByRole('button', { name: 'Create account' }).click();
  const form = page.getByTestId('create-account-form');
  const words = (await form.getByTestId('mnemonic').locator('li').allInnerTexts()).map(w => w.replace(/^\d+\s*/, '').trim());
  assert.equal(words.length, 13);
  await form.getByPlaceholder('Enter a display name').fill(name);
  await form.getByLabel('I have saved my recovery password').check();
  await form.getByTestId('password').fill(PASSWORD);
  await form.getByTestId('password2').fill(PASSWORD);
  await form.getByRole('button', { name: 'Create account' }).click();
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

async function lock(page: Page) {
  await page.getByRole('button', { name: 'Settings' }).first().click();
  await page.getByRole('button', { name: 'Lock now' }).first().click();
  await page.getByRole('heading', { name: 'Unlock Session Web' }).waitFor();
}

async function unlock(page: Page, password: string) {
  await page.getByTestId('unlock-password').fill(password);
  await page.getByRole('button', { name: 'Unlock' }).click();
  await page.locator('.sidebar').waitFor({ timeout: 60_000 });
}

/** the Account ID shown when no conversation is open */
const shownAccountId = async (page: Page) => (await page.locator('.empty-main .mono').innerText()).trim();
/** the account shown, from the account sidebar (accounts reopen the conversation they last showed) */
const activeAccount = async (page: Page) => ((await page.locator('.rail-account[aria-current="true"]').getAttribute('data-testid')) ?? '').replace('rail-account-', '');

/** the theme (and primary color) on the page, once it is applied */
async function expectTheme(page: Page, theme: string, accent?: string) {
  await page.waitForFunction(
    ([t, a]) =>
      document.documentElement.dataset.theme === t && (!a || getComputedStyle(document.documentElement).getPropertyValue('--accent').trim().toLowerCase() === a),
    [theme, accent ?? ''],
    { timeout: 10_000 }
  );
}

async function openSecurity(page: Page) {
  await page.getByRole('button', { name: 'Settings' }).first().click();
  await page.locator('.settings-nav button', { hasText: 'Security' }).click();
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
  assert.deepEqual(Object.keys(JSON.parse(header.value)).sort(), ['createdAt', 'kdf', 'mem', 'ops', 'salt', 'v']);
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
  for (const s of secrets) assert.ok(!header.value.includes(s), 'the vault header only holds KDF parameters');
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

    await step('bob replies, reacts with an emoji from the full picker (search, skin tone), and alice sees both', async () => {
      await sendText(bob, 'Hi Alice!');
      const m = message(bob, 'Hello Bob, from the browser');
      await m.hover();
      await m.getByRole('button', { name: 'React' }).click();
      // session-desktop: the recently used reactions, and + for all emojis
      const bar = bob.getByTestId('reaction-panel');
      assert.deepEqual(await bar.locator('button[aria-label^="React with"]').allInnerTexts(), ['😂', '🥰', '😢', '😡', '😮', '😈']);
      await bar.getByTestId('reaction-emoji-panel-button').click();
      const picker = bob.getByTestId('emoji-picker');
      await picker.locator('section[data-cat="flags"] .ep-emoji').first().waitFor();
      assert.ok((await picker.locator('.ep-emoji').count()) > 1000, 'all the emojis');
      await picker.getByTestId('emoji-search').fill('thumbs up');
      await picker.locator('.ep-emoji').first().waitFor();
      assert.equal(await picker.locator('.ep-emoji').first().innerText(), '👍');
      await picker.getByTestId('emoji-skin-tone').click();
      await picker.getByRole('option', { name: 'Medium', exact: true }).click();
      assert.equal(await picker.locator('.ep-emoji').first().innerText(), '👍🏽');
      await picker.locator('.ep-emoji').first().click();
      await picker.waitFor({ state: 'detached' });
      await m.locator('.reaction', { hasText: '👍🏽' }).waitFor();
      await message(alice, 'Hi Alice!').waitFor({ timeout: NET });
      await message(alice, 'Hello Bob, from the browser').locator('.reaction', { hasText: '👍🏽' }).waitFor({ timeout: NET });
      // it is now the first of bob's quick reactions
      await m.hover();
      await m.getByRole('button', { name: 'React' }).click();
      assert.equal(await bob.getByTestId('reaction-panel').locator('button[aria-label^="React with"]').first().innerText(), '👍🏽');
      await bob.keyboard.press('Escape');
    });

    await step('Markdown: formatting shows on the other side; HTML, Markdown links and images stay text', async () => {
      const text = [
        '**Bold** and *italic*, ~~gone~~ `code`, but 2*3*4 and snake_case_name as typed',
        '> a quote',
        '- one',
        '- two',
        '<img src=x onerror="window.__xss=1"> [x](javascript:window.__xss=2) ![p](https://tracker.example/p.png)',
      ].join('\n');
      await alice.getByTestId('composer').fill(text);
      await alice.getByTestId('composer').press('Enter');
      const atBob = bob.locator('[data-testid=message]', { hasText: 'a quote' });
      await atBob.waitFor({ timeout: NET });
      assert.equal(await atBob.locator('strong').innerText(), 'Bold');
      assert.equal(await atBob.locator('em').innerText(), 'italic');
      assert.equal(await atBob.locator('del').innerText(), 'gone');
      assert.equal(await atBob.locator('code').innerText(), 'code');
      assert.equal(await atBob.locator('blockquote').innerText(), 'a quote');
      assert.equal(await atBob.locator('li').count(), 2);
      assert.match(await atBob.innerText(), /2\*3\*4 and snake_case_name as typed/);
      assert.match(await atBob.innerText(), /<img src=x onerror="window\.__xss=1"> \[x\]\(javascript:window\.__xss=2\)/);
      assert.equal(await atBob.locator('img, script, iframe').count(), 0, 'no HTML elements from the text');
      assert.equal(await bob.evaluate(() => (window as unknown as { __xss?: number }).__xss), undefined);
      // the one link is an address as written, and opens only after confirming
      const links = atBob.locator('a');
      assert.deepEqual(await links.evaluateAll(as => as.map(a => a.getAttribute('href'))), ['https://tracker.example/p.png']);
      await links.first().click();
      const dlg = bob.getByRole('dialog', { name: 'Open URL' });
      await dlg.getByText(/tracker\.example\/p\.png/).waitFor();
      await bob.keyboard.press('Escape');
      await dlg.waitFor({ state: 'detached' });
    });

    await step('code blocks: the language, colors, and a button that copies exactly the code', async () => {
      const code = 'def greet(name):\n    return f"hi {name}"  # **not bold** <b>x</b>\n\tdone = True';
      await alice.getByTestId('composer').fill(`Try this:\n\`\`\`py\n${code}\n\`\`\``);
      await alice.getByTestId('composer').press('Enter');
      const atBob = bob.locator('[data-testid=message]', { hasText: 'Try this:' });
      await atBob.waitFor({ timeout: NET });
      const block = atBob.getByTestId('code-block');
      assert.equal(await block.getByTestId('code-language').innerText(), 'Python');
      assert.equal(await block.locator('pre').innerText(), code, 'the code as sent: no formatting, no HTML');
      assert.deepEqual(await block.locator('.tok-keyword').allInnerTexts(), ['def', 'return']);
      assert.deepEqual(await block.locator('.tok-comment').allInnerTexts(), ['# **not bold** <b>x</b>']);
      assert.equal(await block.locator('strong, b').count(), 0);
      // the button at the top right copies just the code
      await bob.context().grantPermissions(['clipboard-read', 'clipboard-write']);
      await block.getByTestId('copy-code').click();
      await block.getByTestId('copy-code').getByText('Copied').waitFor();
      await bob.locator('.toast', { hasText: 'Copied' }).first().waitFor();
      assert.equal(await bob.evaluate(() => navigator.clipboard.readText()), code);
    });

    await step('bob forwards the photo and the video back to alice (re-encrypted + re-uploaded)', async () => {
      const forward = async (row: Locator) => {
        await row.hover();
        await row.getByRole('button', { name: 'More' }).click();
        await bob.getByRole('menuitem', { name: 'Forward' }).click();
        await bob.locator('.picker-row', { hasText: 'Alice Web' }).locator('input').check();
        await bob.getByRole('button', { name: 'Forward (1)' }).click();
        // done when the dialog closes (a toast from the previous forward may still be showing)
        await bob.locator('.picker-row').first().waitFor({ state: 'detached', timeout: NET });
        await bob.getByText('Forwarded to 1 conversation').first().waitFor();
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

    await step('a message with several photos and videos: all of them shown; the viewer fits the screen and reaches every one', async () => {
      const files = ['photo.jpg', 'clip.mp4', 'photo.jpg', 'photo.jpg', 'clip.mp4'].map(f => path.join(FIXTURES, f));
      const sentBefore = await alice.locator('.msg-row.out').count();
      await alice.getByTestId('file-input').setInputFiles(files);
      await alice.waitForFunction(n => document.querySelectorAll('.pending-file').length === n, files.length);
      await alice.getByTestId('composer').fill('five at once');
      await alice.getByTestId('send').click();
      await alice.locator('.msg-row.out').nth(sentBefore).locator('.status.sent, .status.read').waitFor({ timeout: NET });
      const atBob = message(bob, 'five at once');
      await atBob.waitFor({ timeout: NET });
      const cells = atBob.locator('.media-cell');
      assert.equal(await cells.count(), 5, 'all of them (not four and "+1")');
      await atBob.locator('.media-cell img').nth(2).waitFor({ timeout: NET });
      await atBob.locator('.media-cell video').nth(1).waitFor({ timeout: NET });

      // as large as fits on the screen (smaller or larger), proportions kept
      const fits = (testId: string) =>
        bob.waitForFunction(id => {
          const stage = document.querySelector(`[data-testid=${id}] [data-testid=viewer-stage]`);
          const m = stage?.querySelector('img, video');
          if (!stage || !m) return false;
          const a = stage.getBoundingClientRect();
          const b = m.getBoundingClientRect();
          return b.width > 0 && (Math.abs(a.width - b.width) < 2 || Math.abs(a.height - b.height) < 2) && b.width <= a.width + 1 && b.height <= a.height + 1;
        }, testId);
      const at = async () => (await bob.getByTestId('viewer-count').innerText()).split('/').map(x => Number(x.trim()));
      // the fourth (a photo); the next one is a video
      await cells.nth(3).locator('button').click();
      const viewer = bob.getByTestId('media-viewer');
      await viewer.waitFor();
      await fits('media-viewer');
      const [k, n] = await at();
      assert.ok(n >= 5 && k >= 4, `${k} / ${n}`);
      assert.equal(await viewer.locator('.viewer-caption').innerText(), 'five at once');
      await bob.keyboard.press('ArrowRight');
      assert.deepEqual(await at(), [k + 1, n]);
      await viewer.locator('[data-testid=viewer-stage] video').waitFor();
      await fits('media-viewer');
      await bob.getByTestId('viewer-prev').click();
      assert.deepEqual(await at(), [k, n]);
      assert.equal(await bob.getByTestId('viewer-thumbs').locator('button').count(), n, 'a thumbnail of each');
      await bob.getByTestId('viewer-thumbs').locator('button').first().click();
      assert.deepEqual(await at(), [1, n]);
      await bob.keyboard.press('End');
      assert.deepEqual(await at(), [n, n]);
      await fits('media-viewer');
      await bob.keyboard.press('Escape');
      await viewer.waitFor({ state: 'detached' });
    });

    await step("profile pictures: clicking one shows it full screen, fitted to it", async () => {
      await bob.locator('.convo-header [data-testid=view-avatar]').click();
      const pv = bob.getByTestId('picture-viewer');
      await pv.waitFor();
      await bob.waitForFunction(() => {
        const stage = document.querySelector('[data-testid=picture-viewer] [data-testid=viewer-stage]');
        const img = stage?.querySelector('img');
        if (!stage || !img || !img.complete || !img.naturalWidth) return false;
        const a = stage.getBoundingClientRect();
        const b = img.getBoundingClientRect();
        return Math.abs(a.width - b.width) < 2 || Math.abs(a.height - b.height) < 2;
      });
      assert.equal(await pv.locator('.viewer-name').innerText(), 'Alice Web');
      await bob.keyboard.press('Escape');
      await pv.waitFor({ state: 'detached' });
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

    const updates = 'https://open.getsession.org/session-updates';
    await step("communities: alice joins one of Session's own from the list; its messages, picture, admins; read-only", async () => {
      await alice.getByRole('button', { name: 'New', exact: true }).click();
      await alice.getByTestId('join-community-menu-item').click();
      const dialog = alice.getByRole('dialog', { name: 'Join Community' });
      // a link without the server's key, then one of Session's communities
      await dialog.getByTestId('join-community-input').fill('https://open.getsession.org/session-updates');
      await dialog.getByTestId('join-community-button').click();
      await dialog.getByTestId('join-community-error').filter({ hasText: 'Invalid URL' }).waitFor();
      await dialog.getByTestId('default-community-session-updates').click({ timeout: NET });
      await alice.getByText('Joined Community').waitFor({ timeout: NET });
      await title(alice, 'Session Updates').waitFor();
      await alice.locator('.convo-header', { hasText: 'active members' }).waitFor();
      await alice.locator('[data-testid=message]').first().waitFor({ timeout: NET });
      await alice.locator('.msg-author .role-badge', { hasText: 'Admin' }).first().waitFor();
      await imageSize(convoRow(alice, updates).locator('.avatar img'));
      assert.equal(await alice.getByTestId('composer').isDisabled(), true);
      assert.equal(await alice.getByTestId('composer').getAttribute('placeholder'), "You don't have write permissions in this community");
      await alice.getByRole('button', { name: 'Conversation settings' }).click();
      const url = (await alice.getByTestId('community-url').innerText()).trim();
      assert.equal(url, `${updates}?public_key=a03c383cf63c3c4efe67acc52112a6dd734b3a946b9545f488aaa93da7991238`);
      await alice.getByTestId('community-settings').getByText('Other Community members will see your Blinded ID.').waitFor();
      await alice.keyboard.press('Escape');
      await convoRow(alice, updates).click({ button: 'right' });
      const menu = alice.getByTestId('context-menu');
      for (const item of ['Pin', 'Copy Community URL', 'Invite Contacts', 'Leave Community', 'Clear All Messages']) await menu.getByRole('menuitem', { name: item, exact: true }).waitFor();
      await alice.keyboard.press('Escape');
      // notifications: muted from the list's menu (desktop's submenu); a member's profile, by their blinded ID
      await convoRow(alice, updates).click({ button: 'right' });
      await alice.getByTestId('menu-notifications').click();
      await alice.getByTestId('menu-notify-disabled').click();
      await convoRow(alice, updates).getByTestId('conversation-item-muted').waitFor();
      await alice.getByTestId('member-avatar').first().click();
      const profile = alice.locator('.member-profile');
      assert.match((await profile.getByTestId('member-profile-id').innerText()).trim(), /^15[0-9a-f]{64}$/);
      await profile.getByText('Blinded ID', { exact: true }).waitFor();
      await profile.getByTestId('new-session-conversation').waitFor();
      await alice.keyboard.press('Escape');
      // "Community Message Requests" (synced with the account)
      await alice.getByRole('button', { name: 'Settings' }).first().click();
      await alice.locator('.settings-nav button', { hasText: 'Privacy' }).click();
      const toggle = alice.locator('.toggle-row', { hasText: 'Community Message Requests' }).locator('input');
      assert.equal(await toggle.isChecked(), false);
      await toggle.check({ force: true });
      assert.equal(await toggle.isChecked(), true);
      await alice.keyboard.press('Escape');
      // joined already
      await alice.getByRole('button', { name: 'New', exact: true }).click();
      await alice.getByTestId('join-community-menu-item').click();
      await dialog.getByTestId('join-community-input').fill(url.replace('https://open.getsession.org', 'http://open.getsession.org'));
      await dialog.getByTestId('join-community-button').click();
      await dialog.getByTestId('join-community-error').filter({ hasText: 'You are already a member of this community.' }).waitFor();
      await alice.keyboard.press('Escape');
    });

    await step('communities: alice invites bob; bob joins from the invitation, then leaves', async () => {
      await convoRow(alice, updates).click({ button: 'right' });
      await alice.getByTestId('context-menu').getByRole('menuitem', { name: 'Invite Contacts' }).click();
      const dialog = alice.getByRole('dialog', { name: 'Invite Contacts' });
      await dialog.locator('.picker-row', { hasText: 'Bob Web' }).locator('input').check();
      await dialog.getByTestId('invite-contacts-button').click();
      await alice.getByText('Invite sent').waitFor({ timeout: NET });
      await convoRow(bob, a.id).click({ timeout: NET });
      const card = bob.getByTestId('community-invitation').filter({ hasText: 'Session Updates' });
      await card.waitFor({ timeout: NET });
      await card.click();
      await confirm(bob, 'Join Community', 'Are you sure you want to join Session Updates?');
      await title(bob, 'Session Updates').waitFor({ timeout: NET });
      await bob.locator('[data-testid=message]').first().waitFor({ timeout: NET });
      await convoRow(bob, updates).click({ button: 'right' });
      await bob.getByTestId('context-menu').getByRole('menuitem', { name: 'Leave Community' }).click();
      await confirm(bob, 'Leave Community', 'Are you sure you want to leave Session Updates?');
      await convoRow(bob, updates).waitFor({ state: 'detached' });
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
          'open.getsession.org',
          'session-updates',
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
      // the recovery password and the app password on one screen
      await restored.getByTestId('recovery-input').fill(a.mnemonic);
      await restored.locator('.info-box', { hasText: a.id }).waitFor();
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
      // the community too (UserGroups), with its messages
      await convoRow(restored, updates).click({ timeout: NET });
      await title(restored, 'Session Updates').waitFor();
      await restored.locator('[data-testid=message]').first().waitFor({ timeout: NET });
      await restored.getByRole('button', { name: 'Settings' }).first().click();
      assert.equal(await restored.getByTestId('display-name').inputValue(), 'Alice Web');
      await restored.locator('.settings-nav button', { hasText: 'Privacy' }).click();
      assert.equal(await restored.locator('.toggle-row', { hasText: 'Community Message Requests' }).locator('input').isChecked(), true, 'synced in the user profile');
      await restored.locator('.settings-nav button', { hasText: 'Security' }).click();
      await restored.getByTestId('blocked-contacts').getByText('Carol Web').waitFor({ timeout: NET });
      await restored.keyboard.press('Escape');
      await convoRow(restored, b.id).click({ timeout: NET });
      await title(restored, 'Bob Web').waitFor({ timeout: NET });
      await message(restored, 'Hi Alice!').waitFor({ timeout: NET });
      await message(restored, 'Hello Bob, from the browser').locator('.reaction', { hasText: '👍🏽' }).waitFor({ timeout: NET });
      await imageSize(restored.locator('.msg-row.out', { hasText: 'a photo' }).locator('.att-image img'));
      // carol's requests were deleted from the swarm when alice deleted/blocked them
      await restored.getByRole('button', { name: 'Settings' }).first().click();
      await restored.getByTestId('message-requests-settings-menu-item').click();
      await restored.getByTestId('no-requests').waitFor();
    });

    await step('appearance: the themes and primary colors of Session Desktop, kept with the account (encrypted)', async () => {
      await bob.getByRole('button', { name: 'Settings' }).first().click();
      await bob.locator('.settings-nav button', { hasText: 'Appearance' }).click();
      await expectTheme(bob, 'classic-dark', '#31f196'); // the default
      await bob.getByTestId('classic-light-themes-settings-menu-item').click();
      await expectTheme(bob, 'classic-light');
      assert.equal(await bob.evaluate(() => getComputedStyle(document.querySelector('.main-pane')!).backgroundColor), 'rgb(249, 249, 249)');
      await bob.getByRole('radio', { name: 'Primary color purple' }).click();
      await expectTheme(bob, 'classic-light', '#c993ff');
      // like Session Desktop, a theme comes with its own primary color
      await bob.getByTestId('ocean-dark-themes-settings-menu-item').click();
      await expectTheme(bob, 'ocean-dark', '#57c9fa');
      await bob.getByRole('radio', { name: 'Primary color orange' }).click();
      await expectTheme(bob, 'ocean-dark', '#fcb159');
      await bob.keyboard.press('Escape');
      await lock(bob);
      // before unlocking nothing is known about the account: the lock screen follows the system
      await expectTheme(bob, 'classic-light');
      await unlock(bob, PASSWORD);
      await expectTheme(bob, 'ocean-dark', '#fcb159');
    });

    let daveId = '';
    await step('several accounts, like Telegram: an account sidebar, adding one on one screen, switching without the lock screen', async () => {
      const rail = carol.getByTestId('account-rail');
      const tile = (id: string) => carol.getByTestId(`rail-account-${id}`);
      await carol.getByTestId('rail-add-account').click();
      const dlg = carol.getByRole('dialog', { name: 'Add Account' });
      await dlg.getByTestId('add-account-create').click();
      await dlg.getByPlaceholder('Enter a display name').fill('Dave Web');
      await dlg.getByLabel('I have saved my recovery password').check();
      await dlg.getByTestId('password').fill(PASSWORD);
      await dlg.getByTestId('password2').fill(PASSWORD);
      await dlg.getByRole('button', { name: 'Create account' }).click();
      await dlg.getByText('This password is already used in this browser').waitFor({ timeout: 60_000 });
      await dlg.getByTestId('password').fill(PASSWORD2);
      await dlg.getByTestId('password2').fill(PASSWORD2);
      await dlg.getByRole('button', { name: 'Create account' }).click();
      await dlg.waitFor({ state: 'detached', timeout: 60_000 });
      daveId = await shownAccountId(carol);
      assert.match(daveId, /^05[0-9a-f]{64}$/);
      assert.notEqual(daveId, c.id);
      assert.equal(await rail.locator('.rail-account').count(), 2);
      assert.equal(await tile(daveId).getAttribute('aria-current'), 'true');
      await carol.locator('.net-dot.online').waitFor({ timeout: NET });

      // both stay open: switching needs no password, and the other one keeps receiving messages
      await tile(c.id).click();
      assert.equal(await activeAccount(carol), c.id);
      await convoRow(carol, a.id).waitFor();
      await startConversation(alice, daveId);
      await sendText(alice, 'Hello Dave, are you there?');
      await tile(daveId).locator('.rail-badge').waitFor({ timeout: NET });
      await tile(daveId).click();
      assert.equal(await activeAccount(carol), daveId);
      assert.equal(await shownAccountId(carol), daveId);
      await carol.getByTestId('message-request-banner').waitFor();
      await tile(c.id).click();
      await carol.locator('[data-testid=conversation-title]').waitFor();
      assert.equal(await carol.locator('.convo-row.active').count(), 1, 'an account shows the conversation it showed before');
      await tile(daveId).click();

      // locked: one password opens one account, which lists the other (locked) one
      await lock(carol);
      await unlock(carol, PASSWORD);
      assert.equal(await shownAccountId(carol), c.id, 'the first password opens the first account');
      await tile(daveId).locator('.rail-locked').waitFor();
      assert.match((await tile(daveId).getAttribute('aria-label')) ?? '', /Dave Web \(locked\)/);
      await tile(daveId).click();
      const pop = carol.getByTestId('unlock-popover');
      await pop.getByTestId('rail-unlock-password').fill('not the password');
      await pop.getByRole('button', { name: 'Unlock' }).click();
      await pop.getByText('Incorrect password').waitFor({ timeout: 60_000 });
      await pop.getByTestId('rail-unlock-password').fill(PASSWORD2);
      await pop.getByRole('button', { name: 'Unlock' }).click();
      await pop.waitFor({ state: 'detached', timeout: 60_000 });
      assert.equal(await shownAccountId(carol), daveId, 'opened in the sidebar, without the lock screen');
      await carol.getByRole('button', { name: 'Settings' }).first().click();
      assert.equal(await carol.getByTestId('display-name').inputValue(), 'Dave Web');
      await carol.keyboard.press('Escape');
      assertOnlyCiphertext(await dumpBrowserStorage(carol), [c.id, daveId, 'Dave Web', 'Carol Web'], []);
    });

    await step('the divider between the conversation list and the conversation can be dragged; the width is kept', async () => {
      const sidebar = carol.locator('.sidebar');
      const split = carol.getByTestId('sidebar-splitter');
      const before = (await sidebar.boundingBox())!.width;
      const box = (await split.boundingBox())!;
      await carol.mouse.move(box.x + box.width / 2, box.y + 200);
      await carol.mouse.down();
      await carol.mouse.move(box.x + 160, box.y + 200, { steps: 6 });
      await carol.mouse.up();
      const wider = (await sidebar.boundingBox())!.width;
      assert.ok(Math.abs(wider - (before + 160)) <= 4, `${before} -> ${wider}`);
      await split.focus();
      await carol.keyboard.press('ArrowLeft');
      assert.ok(Math.abs((await sidebar.boundingBox())!.width - (wider - 16)) <= 2);
      const kept = (await sidebar.boundingBox())!.width;
      await lock(carol);
      await unlock(carol, PASSWORD2);
      assert.ok(Math.abs((await sidebar.boundingBox())!.width - kept) <= 2, 'kept (encrypted with the account settings)');
      // the width is the same in every open account (no jump when switching): Carol, locked since
      // only Dave's password was entered, got it too while both were open
      await carol.getByTestId(`rail-account-${c.id}`).click();
      await carol.getByTestId('rail-unlock-password').fill(PASSWORD);
      await carol.getByTestId('unlock-popover').getByRole('button', { name: 'Unlock' }).click();
      await carol.getByTestId('unlock-popover').waitFor({ state: 'detached', timeout: 60_000 });
      assert.equal(await activeAccount(carol), c.id);
      assert.ok(Math.abs((await sidebar.boundingBox())!.width - kept) <= 2);
      await split.focus();
      await carol.keyboard.press('ArrowRight');
      const shared = (await sidebar.boundingBox())!.width;
      await carol.getByTestId(`rail-account-${daveId}`).click();
      assert.equal(await activeAccount(carol), daveId);
      assert.ok(Math.abs((await sidebar.boundingBox())!.width - shared) <= 2, 'the same width in both accounts');
      await split.dblclick();
      assert.ok(Math.abs((await sidebar.boundingBox())!.width - 360) <= 2, 'a double click goes back to the usual width');
    });

    await step('public relays: switching from the relay on this computer to Wasmer (AnuraOS as the fallback); still online', async () => {
      await carol.getByRole('button', { name: 'Settings' }).first().click();
      await carol.locator('.settings-nav button', { hasText: 'Network' }).click();
      await carol.getByTestId('relay-status').getByText(`ws://127.0.0.1:${PORT}/wisp/`).waitFor({ timeout: NET });
      await carol.getByTestId('relay-public').check();
      await carol.getByTestId('test-relays').click();
      await carol.getByTestId('relay-test-results').getByText(/wisp-server\.wasmer\.app.*works/).waitFor({ timeout: NET });
      await carol.getByTestId('relay-test-results').getByText(/anura\.pro.*works/).waitFor({ timeout: NET });
      await carol.keyboard.press('Escape');
      await carol.getByRole('button', { name: 'Settings' }).first().click();
      await carol.getByRole('button', { name: 'Note to Self' }).click();
      await sendText(carol, 'sent through a public relay');
      await carol.getByRole('button', { name: 'Settings' }).first().click();
      await carol.locator('.settings-nav button', { hasText: 'Network' }).click();
      await carol.getByTestId('relay-status').getByText('wss://wisp-server.wasmer.app/').waitFor({ timeout: NET });
      await carol.getByTestId('relay-auto').check();
      await carol.keyboard.press('Escape');
    });

    await step('duress password, decoy: a separate account with made-up chats; the real account stays hidden', async () => {
      await openSecurity(alice);
      await alice.getByTestId('add-duress').click();
      await alice.getByTestId('duress-kind-decoy').check();
      await alice.getByTestId('decoy-name').fill('Sam Decoyson');
      await alice.getByTestId('duress-password').fill(DECOY_PASSWORD);
      await alice.getByTestId('duress-password2').fill(DECOY_PASSWORD);
      await alice.getByTestId('duress-add').click();
      const editor = alice.getByRole('dialog', { name: 'Decoy chats' });
      await editor.getByTestId('decoy-contact-name').fill('Aunt Matilda');
      await editor.getByTestId('decoy-new-chat').click();
      await editor.getByTestId('decoy-message-input').fill('Are you coming for dinner on Sunday?');
      await editor.getByTestId('decoy-add-message').click();
      await editor.getByTestId('decoy-message-input').fill('Yes, I will bring a cake');
      await editor.getByTestId('decoy-add-message').click();
      await editor.locator('.msg-row.in', { hasText: 'Are you coming for dinner on Sunday?' }).waitFor();
      await editor.locator('.msg-row.out', { hasText: 'Yes, I will bring a cake' }).waitFor();
      await alice.keyboard.press('Escape');
      await alice.getByTestId('duress-entry').filter({ hasText: 'Sam Decoyson' }).waitFor();
      await alice.waitForTimeout(500);
      await alice.keyboard.press('Escape');
      await lock(alice);
      assertOnlyCiphertext(await dumpBrowserStorage(alice), [a.id, 'Sam Decoyson', 'Aunt Matilda', 'Are you coming for dinner', 'I will bring a cake'], []);

      await unlock(alice, DECOY_PASSWORD);
      const decoyId = await shownAccountId(alice);
      assert.notEqual(decoyId, a.id, 'a different account');
      assert.equal(await alice.getByTestId('account-rail').locator('.rail-account').count(), 1, 'the sidebar lists no other account');
      await alice.locator('.convo-row', { hasText: 'Aunt Matilda' }).click();
      await message(alice, 'Are you coming for dinner on Sunday?').waitFor();
      await alice.locator('.msg-row.out', { hasText: 'Yes, I will bring a cake' }).waitFor();
      assert.equal(await convoRow(alice, b.id).count(), 0, 'none of the real chats');
      assert.equal(await alice.locator('.convo-row', { hasText: 'Web Group' }).count(), 0);
      await alice.locator('.net-dot.online').waitFor({ timeout: NET });
      await alice.getByRole('button', { name: 'Settings' }).first().click();
      assert.equal(await alice.getByTestId('display-name').inputValue(), 'Sam Decoyson');
      await alice.locator('.settings-nav button', { hasText: 'Security' }).click();
      await alice.getByTestId('duress-passwords').getByText('No duress passwords.').waitFor();
      await alice.keyboard.press('Escape');

      await lock(alice);
      await unlock(alice, PASSWORD);
      assert.equal(await shownAccountId(alice), a.id);
      await convoRow(alice, b.id).waitFor();
      await openSecurity(alice);
      await alice.getByTestId('duress-entry').filter({ hasText: 'Sam Decoyson' }).waitFor();
      await alice.keyboard.press('Escape');
    });

    await step('duress password, "delete chats": all chats deleted here and in the swarm; the account keeps working', async () => {
      await openSecurity(bob);
      await bob.getByTestId('add-duress').click();
      await bob.getByTestId('duress-kind-wipe').check();
      await bob.getByTestId('duress-password').fill(WIPE_PASSWORD);
      await bob.getByTestId('duress-password2').fill(WIPE_PASSWORD);
      await bob.getByTestId('duress-add').click();
      await bob.getByTestId('duress-entry').filter({ hasText: 'Delete chats' }).waitFor({ timeout: 60_000 });
      await bob.keyboard.press('Escape');
      await lock(bob);

      await unlock(bob, WIPE_PASSWORD);
      assert.equal(await shownAccountId(bob), b.id, 'the account opens as usual');
      await bob.locator('.net-dot.online').waitFor({ timeout: NET });
      assert.equal(await convoRow(bob, a.id).count(), 0, 'the chat with alice is gone');
      await bob.locator('.convo-row', { hasText: 'Web Group' }).click();
      await title(bob, 'Web Group').waitFor();
      assert.equal(await message(bob, 'Hello group').count(), 0, 'the group is emptied');
      await openSecurity(bob);
      await bob.getByTestId('duress-passwords').getByText('No duress passwords.').waitFor();
      await bob.keyboard.press('Escape');

      // the account works on: alice writes again and only that message is there
      await convoRow(alice, b.id).click();
      await sendText(alice, 'Are you still there?');
      await convoRow(bob, a.id).click({ timeout: NET });
      await message(bob, 'Are you still there?').waitFor({ timeout: NET });
      assert.equal(await message(bob, 'Hello Bob, from the browser').count(), 0);
      assert.equal(await message(bob, 'Hi Alice!').count(), 0);

      // and nothing old comes back from the network: signing in again gets only the new message
      const again = await openBrowser('bob-restored');
      await again.getByRole('button', { name: 'I have an account' }).click();
      await again.getByTestId('recovery-input').fill(b.mnemonic);
      await again.getByTestId('password').fill(PASSWORD);
      await again.getByTestId('password2').fill(PASSWORD);
      await again.getByRole('button', { name: 'Sign in' }).click();
      await again.locator('.sidebar').waitFor();
      await again.locator('.banner.info').waitFor({ state: 'hidden', timeout: NET });
      await convoRow(again, a.id).click({ timeout: NET });
      await message(again, 'Are you still there?').waitFor({ timeout: NET });
      assert.equal(await message(again, 'Hello Bob, from the browser').count(), 0, 'deleted from the swarm');
      assert.equal(await message(again, 'Hi Alice!').count(), 0, 'our own synced copies too');

      // the duress password now simply opens the account
      await lock(bob);
      await unlock(bob, WIPE_PASSWORD);
      await convoRow(bob, a.id).click();
      await message(bob, 'Are you still there?').waitFor();
    });

    await screenshots('final');
    assert.deepEqual(pageErrors, [], 'no uncaught errors in any page');
  }
);
