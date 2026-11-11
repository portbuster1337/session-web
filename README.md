# Session Web

<https://portbuster.codeberg.page/session-web/>

A privacy-focused web client for the [Session](https://getsession.org) messenger. It speaks the
Session protocol itself, entirely in the browser, and works with the official apps: 1:1 chats and
message requests, groups, photos, videos, voice messages and files, profile pictures, reactions,
disappearing messages, and multi-device sync with the official clients.

It follows the official implementations (Session Desktop, Android and
[libsession-util](https://github.com/session-foundation/libsession-util)) closely, down to the
English UI strings from session-localization. The cryptography and the synced user configs are
checked byte for byte against libsession.

## Privacy model

- **Everything happens in the browser.** Keys are derived, messages built, encrypted, signed and
  onion-routed, attachments encrypted and checked, and every reply verified in the client.
- **The local relay is only a pipe.** Browsers cannot open connections to Session service nodes or
  seed nodes (self-signed TLS, no CORS), so `server/relay.mjs` passes bytes built by the client on
  to the node the client picked. It never makes requests of its own and does not parse or change
  what it forwards. It has no logs and no state. It can see:
  - onion-encrypted blobs, and the guard node they go to (`/api/onion`);
  - the anonymous `info` check of a candidate guard node (`/api/probe`, the only direct request);
  - the request for the public service node list to a seed node (`/api/seed`), over TLS with the
    seed certificates pinned like Session Desktop does.

  It only connects to public IP addresses and the three seed nodes. A custom request header, an
  Origin check and DNS-rebinding protection keep other websites from using it.
- **Onion routing everywhere.** All other traffic goes through 3-hop onion paths, like the official
  apps: swarm storage, the file server, ONS lookups and network time. After the first start, the
  service node list is refreshed from 3 random service nodes that must agree (seed nodes are only
  the fallback).
- **Encrypted at rest.** Everything stored in the browser goes into one IndexedDB vault. Records are
  XChaCha20-Poly1305 encrypted under a master key per account. The key is stored in a record whose
  name and key are derived from the app password (Argon2id, 128 MiB), so the vault does not show
  how many accounts or passwords it holds. Record names are keyed hashes and sizes are padded. The
  only plaintext is the KDF salt and parameters, and when the vault was created. There is nothing in localStorage, no cookies, no
  caches and no service worker.
- **Strict headers.** A strict Content-Security-Policy (no third-party resources), `no-store`
  caching, no referrers and no link previews. Image EXIF data and MP4/MOV metadata are removed
  before sending. Notifications show no name or content by default.

## Beyond the official apps

- **Several accounts in one browser.** Each account has its own app password; unlocking with a
  password opens its account. To switch, lock and unlock with the other password
  (Settings → Add Account adds one).
- **Duress passwords** (Settings → Security), for when someone forces you to unlock Session Web.
  They are entered like the app password, and nothing on the screen shows that one was used.
  - *Delete chats*: deletes every chat of the account in this browser and in its swarm (a signed
    `delete_before` the moment of the wipe, so new messages are kept; the chats are also hidden in
    the synced contacts, so the official apps on your other devices delete them too), then opens
    the account as usual. The password then becomes a
    normal one and the list of duress passwords is removed.
  - *Decoy account*: opens a separate, real Session account (its own Account ID and name) with
    chats you make up in the real account: contacts with a name and messages from both sides. They
    are stored exactly like real chats and never sent. The decoy knows nothing about the real
    account, and it takes on the real account's appearance.
- **Themes** (Settings → Appearance): the four themes of Session Desktop (Classic Dark and Light,
  Ocean Dark and Light), its seven primary colors and "Auto Dark Mode". The choice is stored
  encrypted with the account, so before unlocking the screens follow the system's light or dark
  mode.

## Running

```sh
npm install
npm run build
npm start            # http://127.0.0.1:8787  (PORT=... / --port ... to change)
```

`npm run dev` starts the Vite dev server; it needs a running relay for the network part.
When deploying behind a reverse proxy, set `ALLOWED_HOSTS` (comma-separated Host values) and
`TRUST_PROXY=1`.

## Recovery password

New accounts get a 13-word recovery password made from 128 bits from the browser's CSPRNG
(`crypto.getRandomValues`). It uses the same 1626-word list and checksum word as the official
apps, so it works in them and vice versa.

## Code

| Path | What |
| --- | --- |
| `src/core/keys.ts`, `mnemonic.ts` | identity, recovery password |
| `src/core/protocol.ts` | 1:1 message encryption and envelopes (libsession `session_protocol`) |
| `src/core/groups.ts` | groups v2: keys, info/members configs, subaccounts (libsession `groups`) |
| `src/core/configMessage.ts`, `userConfigs.ts` | the synced user configs: merge/push like libsession `ConfigBase` |
| `src/core/attachments.ts` | attachment and profile picture encryption |
| `src/core/net/` | onion requests, service node pool, paths, swarms, file server |
| `src/core/vault.ts` | the encrypted local storage: accounts, passwords, duress passwords |
| `src/client/accounts.ts` | several accounts in one browser, duress passwords, decoy accounts |
| `src/client/` | the client: messages, requests, groups, sync, media |
| `src/ui/` | the Preact UI |
| `server/relay.mjs` | the zero-dependency local relay and static file server |

## Tests

```sh
npm run typecheck
npm test                 # unit tests (incl. two devices syncing over a simulated swarm, relay rules)
npm run test:interop     # against the official libsession-util (needs the oracle, see below)
npm run test:network     # live Session network: clients, groups, restore with the recovery password
npm run build && CHROME_PATH=/path/to/chrome npm run e2e   # browser end-to-end on the live network
```

The interop tests run the same operations in libsession through a small C++ "oracle"
(`test/oracle`). `bash test/oracle/build.sh` downloads libsession_util_nodejs v0.7.5 (the version
Session Desktop uses), builds it and writes `/tmp/opencode/oracle` (set `WORK` / `OUT` to change).

The browser test drives Chromium profiles through the production build on the live network. It
covers message requests, text, photos, videos and forwarding, reactions, disappearing messages,
groups, locking (and checks that IndexedDB only holds ciphertext), signing in on a new browser
(profile, contacts, groups and history come back), themes, several accounts in one browser, and both
kinds of duress password (including that deleted chats do not come back when signing in again).

## Project page

The page at <https://portbuster.codeberg.page/session-web/> is the plain HTML in `site/` (no
scripts, no third-party resources, a strict Content Security Policy in `site/_headers`). It is
served by [Codeberg Pages](https://docs.codeberg.org/codeberg-pages/) from the `pages` branch;
`npm run site:publish` puts the committed `site/` there and tells Codeberg Pages to deploy it.

## License

GPL-3.0, like the official Session clients.
