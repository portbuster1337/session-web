# Session Web

**Open it: <https://portbuster1337.github.io/session-web/>** (about: <https://portbuster1337.github.io/session-web/about/>, also on Codeberg: <https://portbuster.codeberg.page/session-web/>)

A privacy-focused web client for the [Session](https://getsession.org) messenger. It speaks the
Session protocol itself, entirely in the browser, and works with the official apps: 1:1 chats and
message requests, groups, communities, photos, videos, voice messages and files, profile pictures,
reactions, disappearing messages, and multi-device sync with the official clients.

It follows the official implementations (Session Desktop, Android and
[libsession-util](https://github.com/session-foundation/libsession-util)) closely, down to the
English UI strings from session-localization. The cryptography and the synced user configs are
checked byte for byte against libsession.

## Privacy model

- **Everything happens in the browser.** Keys are derived, messages built, encrypted, signed and
  onion-routed, attachments encrypted and checked, and every reply verified in the client.
- **A static page.** The app is plain files (Codeberg Pages hosts them); there is no server of
  its own that could see anything.
- **Relays are only pipes.** Browsers cannot open TCP connections, and Session's service nodes and
  seed nodes use self-signed TLS without CORS, so the browser uses a
  [Wisp](https://github.com/MercuryWorkshop/wisp-protocol) relay: it asks it for a TCP stream to a
  node and passes bytes. TLS 1.3 runs in the browser (`src/core/net/tls.ts`), and inside it
  Session's onion encryption, so a relay sees only your IP address, which nodes you connect to and
  when, and encrypted bytes. Seed node certificates are pinned like Session Desktop does (and the
  seed must prove it has the key); service nodes are authenticated by the onion encryption to their
  keys from the node list, like in the official apps.

  Which relay (Settings → Network, or "Change" on the first screen before a new account connects):
  - by default the public relays of [Wasmer](https://wasmer.io/wasmer/wisp-server)
    (`wss://wisp-server.wasmer.app/`), and of [AnuraOS](https://anura.pro) (`wss://anura.pro/`)
    when Wasmer's is down;
  - the relay on your own computer (`npm start`, below), also from the Codeberg-hosted page;
  - any other Wisp relays, tried in order.
- **Onion routing everywhere.** All other traffic goes through 3-hop onion paths, like the official
  apps: swarm storage, the file server, community servers, ONS lookups and network time. After the
  first start, the service node list is refreshed from 3 random service nodes that must agree (seed
  nodes are only the fallback).
- **Communities see a blinded ID.** On a community server you appear as a "blinded" ID derived
  from your key and that server's key (`src/core/blinding.ts`, libsession's `blind15`), never as
  your Account ID, and a different one on every server; every request to it is signed with that
  key. The list of Session's own communities is fetched without it. As in the official apps,
  what you post to a community (files included) is public to its members and not end-to-end
  encrypted.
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

- **Several accounts, like Telegram** (`src/client/session.ts`, `src/ui/accounts.tsx`). An account
  sidebar on the left lists your accounts. Each account has its own app password: the lock screen
  opens the account of the password you enter, and the others open right in the sidebar with
  theirs (once per session). Open accounts stay open, keep receiving messages and notifications,
  and show their unread count, until you lock Session Web, which locks all of them. **Add Account**
  (the + in the sidebar, or Settings) takes everything on one screen: the recovery password and an
  app password, or a new account's name, recovery password and app password, or the app password
  of an account already in this browser; the new account starts out with the same appearance and
  connection.
  The lock screen never lists accounts. Accounts that have been open together list each other
  (name, picture, order) so the sidebar shows them while locked; each keeps that list in its own
  encrypted space, and only lists the accounts it was open with. Decoy accounts are never listed
  with others, and an account can be kept separate (Settings → Security → Account list).
- **Emoji picker** (`src/ui/emoji/`), like Session Desktop's (emoji-mart's data, about 1,900
  emojis, loaded from this site the first time it opens): search, categories, frequently used,
  skin tones. Reactions offer your 6 most recent ones and **+** for all the others; the composer
  has an emoji button. Emojis the system cannot draw are left out.
- **Photos and videos** (`src/ui/viewer.tsx`): a message shows all of its photos and videos, in
  rows of one, two or three (Session Desktop shows three and "+N"). Clicking one opens it full
  screen, fitted to the screen (made smaller or larger); a double click zooms in and dragging
  moves it. Every photo and video of the conversation can be reached: the arrow buttons or keys
  (Home/End), swiping on a touch screen, or the thumbnails at the bottom (decrypted only once
  they scroll into view); the caption is shown too. Profile pictures open full screen the same way
  when clicked: in the conversation header, next to group messages, in the members list and the
  settings.
- **Resizable panes**: drag the divider between the conversation list and the conversation (or
  focus it and use the arrow keys; a double click resets it). The width is kept, encrypted with
  the settings of the open accounts (the same for all of them, so switching does not jump).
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
- **Text formatting** (Markdown, `src/core/markdown.ts`): `**bold**`, `*italic*`, `~~strikethrough~~`,
  `` `code` ``, code blocks (like Session Desktop), `> quotes` and lists. Messages are parsed into a
  tree and shown as elements, never as HTML. Only web addresses written out in full are links (not
  "sneaky" ones, and they open only after confirming); `[text](url)` and `![](url)` stay text, so no
  link hides where it goes and nothing is loaded. Formatting starts and ends at word boundaries, so
  `2*3*4` or `snake_case` stay as typed. Messages are sent as typed (the official apps show the
  characters). It can be turned off in Settings → Appearance.
- **Code blocks** (```` ```py ````, ```` ```js ````, …; anywhere in a message, like Session Desktop's):
  the language is shown in the block's header (`py` → Python; `c++`, `c#` and `objective-c` work
  too), with colors for about 30 languages (`src/core/highlight.ts`: Python, JavaScript/TypeScript,
  shell, JSON, HTML/XML, CSS, C/C++/C#, Java, Kotlin, Go, Rust, Swift, SQL, YAML, diff, …), and
  the **Copy** button at the top right copies exactly the code. The highlighter only splits code
  into pieces that are shown as text, and its patterns are bounded so hostile code stays fast. A
  longer fence (```` ```` ````) can show ```` ``` ```` inside; long lines scroll sideways.
- **Themes** (Settings → Appearance): the four themes of Session Desktop (Classic Dark and Light,
  Ocean Dark and Light), its seven primary colors and "Auto Dark Mode". The choice is stored
  encrypted with the account, so before unlocking the screens follow the system's light or dark
  mode.

## Communities

Join a community from the **+** menu (Join Community): paste its link
(`https://host/room?public_key=…`) or pick one of Session's own. Like Session Desktop
(`ts/session/apis/open_group_api`), each server is polled with one batch request for all its rooms
(new messages, deletions, reactions, room details and permissions); messages are only shown when
signed by their sender. You can post text, photos, videos, voice messages and files (if the room
allows it), reply, react (the server's counts, with who reacted as far as it lists them),
mention people, delete your messages, invite contacts, and leave. Moderators can also delete
anyone's messages, ban or unban people (with "Ban and Delete All") and clear a reaction (right
click on it); admins promote and demote admins ("Add Admins", "Remove Admins", or from a message)
and change the community's name, description and picture. Joined communities, their pinning and
how far you read them are kept in the synced user configs, so they appear on your other devices,
and the official apps' communities appear here.

**Message requests from community members** (Settings → Privacy → Community Message Requests,
synced with the account like in the official apps; off by default): click someone's picture or
name in a community to see their profile and send them a message. It goes to their inbox on that
server, encrypted for their blinded ID (`src/core/blinding.ts`, libsession's
`encrypt_for_blinded_recipient`), and tells them your Account ID; they see it as a message
request. Once they answer (through the Session network, as usual), the two chats become one. What
you sent comes back on your other devices from the server's outbox. People who do not take
message requests say so in their posts, and then cannot be written to. Session's own server does
not deliver these messages (it answers 404); other community servers do.

**Notifications per chat** (the chat's menu, or its settings): All Messages, Mentions Only
(mentions of you, and replies to you) or Mute; muted chats are not counted as unread. Like Session
Desktop's, the choice is kept on this device.

## Running it yourself

```sh
npm install
npm run build
npm start            # http://127.0.0.1:8787  (PORT=... / --port ... to change)
```

`server/relay.mjs` (no dependencies) serves the app and a Wisp relay at `ws://127.0.0.1:8787/wisp/`,
which the app served from there uses by default. The relay only opens streams to public IPv4
addresses on ports 1024-65535 and to the seed nodes, and only for pages served on this computer and
the Codeberg-hosted Session Web (`ALLOWED_ORIGINS` adds others). It keeps no logs.

`npm run dev` starts the Vite dev server (it passes `/wisp/` on to a running relay). When deploying
behind a reverse proxy, set `ALLOWED_HOSTS` (comma-separated Host values) and `TRUST_PROXY=1`.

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
| `src/core/sogs.ts`, `blinding.ts`, `net/sogsApi.ts` | communities: URLs, posts, signed requests, blinded IDs (libsession `blinding`, `config/community`) |
| `src/core/net/` | onion requests, service node pool, paths, swarms, file server |
| `src/core/net/tls.ts`, `wisp.ts`, `wispTransport.ts` | TLS 1.3 in the browser, Wisp, the relays |
| `src/core/vault.ts` | the encrypted local storage: accounts, passwords, duress passwords |
| `src/client/accounts.ts` | several accounts in one browser, duress passwords, decoy accounts, account lists |
| `src/client/session.ts` | the accounts open at once (the account sidebar) |
| `src/client/communities.ts` | communities: joining, polling, posting, files, reactions, moderation, inbox and outbox |
| `src/client/` | the client: messages, requests, groups, sync, media |
| `src/ui/` | the Preact UI |
| `server/relay.mjs` | the zero-dependency Wisp relay and static file server |
| `site/` | the about page, and the Codeberg Pages headers (`_headers`) |

## Tests

```sh
npm run typecheck
npm test                 # unit tests (incl. TLS, two devices syncing over a simulated swarm, a simulated community server, relay rules)
npm run test:interop     # against the official libsession-util (needs the oracle, see below)
npm run test:network     # live Session network (through the relay, and the public relays): clients, groups, communities, restore
npm run build && CHROME_PATH=/path/to/chrome npm run e2e   # browser end-to-end on the live network
```

The interop tests run the same operations in libsession through a small C++ "oracle"
(`test/oracle`). `bash test/oracle/build.sh` downloads libsession_util_nodejs v0.7.5 (the version
Session Desktop uses), builds it and writes `/tmp/opencode/oracle` (set `WORK` / `OUT` to change).

The browser test drives Chromium profiles through the production build on the live network. It
covers message requests, text, photos, videos and forwarding, reactions, disappearing messages,
groups, communities (joining one of Session's, notifications, members' profiles, invitations,
leaving), locking (and checks that IndexedDB only holds ciphertext), signing in on a new browser
(profile, settings, contacts, groups, communities and history come back), themes, several accounts
in one browser, and both kinds of duress password (including that deleted chats do not come back
when signing in again). Messages to community members by blinded ID are tested on the live
network between two test accounts (`test/network/communities.test.ts`), on a community server
that delivers them.

## Codeberg Pages

<https://portbuster.codeberg.page/session-web/> is served by
[Codeberg Pages](https://docs.codeberg.org/codeberg-pages/) from the `pages` branch, which holds
only the app built from a commit of `main` (`dist/`) plus `site/`: the about page, `404.html` and
`_headers` (the same Content Security Policy as `server/relay.mjs`). `npm run site:publish` builds
the current commit, puts the result on `pages` and tells Codeberg Pages to deploy it; building the
same commit gives the same files.

The page's origin, `https://portbuster.codeberg.page`, is shared with other Codeberg Pages sites
of the same user, so the browser keeps its encrypted data in that origin's storage.

## License

GPL-3.0, like the official Session clients. The emoji list (`src/ui/emoji/data.json`, made by
`scripts/gen-emoji.mjs`) comes from emoji-mart's data (MIT license, Copyright (c) Missive), like
Session Desktop's; the icons are Lucide (ISC license).
