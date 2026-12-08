# Mathfia

> **Make 24. Trust no one.**

Mathfia is a browser card game about the classic "make 24" puzzle, with bluffing added.
Four cards are dealt. Every player tries to build a formula that equals 24, and may also pretend they already found one.
When the round locks, the last player who has not flipped their switch must accuse someone. The accused has 30 seconds to prove it.

You can play alone against three bots, or online with friends (2 to 4 seats, humans and bots mixed).

The full rules are in [RULES.md](RULES.md) (English; the Indonesian version is in [RULES.id.md](RULES.id.md)).

---

## Quick start

### Solo (no install)

Open `index.html` in a browser. Solo mode works straight from the file.

### Online (needs the server)

You need Node.js. Online mode and the feedback form only work when the page is served by the Mathfia server.

```
cd server
npm install
npm start
```

Open http://127.0.0.1:3024. The server serves the game itself, so no other web server is needed.

To try it with a second device on the same Wi-Fi, start the server with `HOST` set to `0.0.0.0` (PowerShell: `$env:HOST="0.0.0.0"; npm start`).
That makes the server reachable by every device on the network, so only do it on a network you trust.

---

## Features

**Game**
- 52-card deck per game (1 to 3 decks online), shuffled once. No card appears twice in a deck.
- 13 rounds per deck. Four cards per round.
- A switch ("I can answer" / "Not yet") that can be flipped on and off, which is what makes bluffing possible.
- Accusation and proof phases, with a built-in 24 solver to know whether a hand is solvable.
- Safe formula calculator (no `eval`), with exact fractions. Two ways to build a formula: **Combine** (tap a number, a sign, then another number; the two become one new number, so brackets are never typed) and **Type** (cards, signs and brackets in order). The choice is remembered.
- An **Impossible** button for hands that cannot make 24 (Classic).
- Indonesian and English.

**Solo**
- Two modes: **Classic** (bluff, accuse, prove) and **Blitz** (race: everyone solves the same four cards, faster correct answers score more, highest score wins; 10, 15 or 20 rounds). Blitz works solo against bots and online with 2 to 8 players.
- Three bots with different personalities (honest, bluffer, wobbly).
- Three levels: Easy (120 s to look, slower and less accurate bots), Normal (90 s), Hard (45 s, faster and sneakier bots).

**Online**
- Create a room, find an open room, or join with a 5-character code or an invite link (`/r/CODE`).
- Classic or Blitz, chosen by the host. Classic: 2 to 4 seats; Blitz: 2 to 8 seats and up to 7 bots. The host chooses look time, decks, seats, bots, what happens when a player leaves, and whether the room is listed.
- Reconnect: a refreshed or dropped player keeps the seat for 90 seconds. A new tab offers "Back to room CODE".
- Room name chosen by the host, and a search box in Find room.
- Host controls: remove a player (blocked from that room by browser ID, or IP plus the same name; kept in memory only), and an optional "join during a game" that hands a bot seat to the new player at the next round.
- Rooms that are playing stay in Find room, so the list looks alive.
- Four emotes with a 3-second cooldown.
- The server is authoritative. Clients only send actions, and never receive the deck, the bots' plans, or the solution before the result.

**Look and feel**
- Space theme with thick outlines and chunky buttons.
- Nine disguise characters (Kitsune, Tanuki, Babi Ngepet, Kelpie, Selkie, Nagual, Kartu, Mochi, Topeng). Each player picks one; two humans in a room never share a character.
- Menu scene, case-board lobby, accusation splash, tutorial (6 illustrated steps), sound effects (can be muted).
- Layouts for phones and desktops. Every screen (menu, solo, online, lobby, game, results) fits in one screen without scrolling, from small phones (320x568) up to large monitors. Only the open-room list and the sheets scroll when they are long. Short screens shrink spacing, cards and the menu scene step by step (see the `max-height` blocks at the end of `style.css`).
- Animations stop when the OS asks for reduced motion.

**Feedback form**
- Available from the menu and from the end-of-game screen. Details below.

---

## Tech

| Part | What is used |
|---|---|
| UI | Plain HTML and CSS, no build step |
| Logic | Plain JavaScript (ES5 style, one global object `G24`), no framework |
| Sound | Web Audio API, generated in code, no audio files |
| Images | SVG built in code (characters, logo, icons) |
| Fonts | Fredoka and Nunito from Google Fonts. Offline, the browser uses fallback fonts and the game still works. |
| Server | Node.js, `http` module, Socket.IO 4 |
| Tests | Plain Node scripts, no test framework |

---

## Project layout

```
.
|-- index.html               Page skeleton (all screens and sheets)
|-- style.css                All styles
|-- js/
|   |-- version.js           Version number (must match package.json; a test checks it)
|   |-- fraction.js          Exact fractions
|   |-- cards.js             Card values and symbols (shared by client and server)
|   |-- deck.js              52-card deck and shuffle (engine only)
|   |-- solver.js            24 solver
|   |-- parser.js            Formula parser (token list in, value out)
|   |-- combine.js           "Combine" calculator: merge two numbers into one, output is a normal token list
|   |-- bot.js               Bot brains: personalities, levels, target choice
|   |-- game.js              Game engine: phases, timers, penalties, standings
|   |-- blitz.js             Blitz engine: same hand for everyone, points for speed
|   |-- i18n.js              Indonesian / English text
|   |-- sound.js             Sound effects
|   |-- net.js               Session layer: Session.solo() or Session.online()
|   `-- ui.js                Rendering, characters, sheets, click handling
|-- server/
|   |-- index.js             HTTP + Socket.IO entry point
|   |-- rooms.js             Room manager: codes, limits, cleanup
|   |-- room.js              One room: seats, settings, actions, snapshots
|   |-- feedback.js          POST /api/feedback: validation, Discord, file storage
|   |-- clientip.js          Player address behind proxies (TRUST_PROXY)
|   |-- scripts/test-webhook.js  Sends one sample feedback to your Discord webhook
|   |-- engine.js            Loads the shared engine from ../js
|   |-- security.js          Security headers and the Content-Security-Policy
|   |-- dev-client.html      Bare test page served at /dev (only with DEV_PAGE=1)
|   `-- test/server-test.js  Server tests
|-- tests/run-tests.js       Engine tests
|-- tests/browser/           Browser tests (headless Chrome over CDP)
|-- docs/PROJECT.md          Project context: what, why, how, history, ideas
|-- docs/DEPLOY.md           Step-by-step deploy guide (Render)
|-- render.yaml              Render Blueprint
|-- .github/                 CI workflow, Dependabot, pull request template
|-- RULES.md                 Rules (English). Indonesian: RULES.id.md
|-- docs/PLAN_NEXT.md        Planned features
|-- CHANGELOG.md             What changed in each version
`-- archive/                 Old files kept for history, not used by the game
    |-- ONLINE_PLAN.md       Original design decisions for online play (Indonesian)
    `-- game24-ui-swiss.html First design reference
```

Script order in `index.html` matters, because each file uses the ones before it:

```
version, fraction, cards, deck, solver, parser, combine, bot, game, blitz, i18n, sound, net, ui
```

---

## How it works

### Engine

`js/game.js` knows nothing about the screen or the network. It emits events (`round`, `toggle`, `pick`, `prove`, `result`, `end`, `change`), and a caller drives it with `tick()`.
The same file runs in the browser (solo) and in the server (online).

Phases:

```
idle -> observe -> pick -> prove -> result -> observe ... -> end
```

- `observe`: look for a formula (45, 90 or 120 seconds). The round locks when at most one active player is still off.
- `pick`: the last player who is off chooses who to accuse.
- `prove`: the accused has 30 seconds to build a formula that equals 24.
- `result`: shown for 8 seconds, then the next round starts by itself online.
- If time runs out with nobody on, the cards are discarded. If someone is on, the cards are split among those still off.

Seats can be human or bot (2 to 4). A player who leaves is replaced by a bot, or marked out, at the next round boundary.
`snapshotFor(pid)` returns only whitelisted fields for one player. The deck, bot plans, and the solution of a running round are never included.

### Formula parser

A formula is a list of tokens (numbers tied to a card, operators, brackets), not text.
It is rejected with a code: `cards` (not all four cards once), `value` (invalid card value), `syntax`, `div0`, or `empty`.
The server rebuilds tokens from the network: unknown fields are dropped and at most 24 tokens are allowed.

### Bots

| Bot | Personality | Finds the answer | Bluffs |
|---|---|---|---|
| Bot A | honest | 85% | 5% |
| Bot B | bluffer | 60% | 50% |
| Bot C | wobbly | 70% | 20% |

Levels (solo only) scale these numbers: Easy finds less and later, Hard finds more and earlier and bluffs more.
Online games always use Normal. Values live in `PERSONAS` and `LEVELS` in `js/bot.js`.

### Sessions

`js/net.js` gives the UI one interface for both modes: `Session.solo()` runs the engine in the browser, `Session.online()` talks to the server over Socket.IO.
Online, the browser keeps a per-tab token (`sessionStorage`) so a refresh can resume the seat.

---

## Server

### Environment variables

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `3024` | Port to listen on |
| `HOST` | `127.0.0.1` (`0.0.0.0` when the `RENDER` variable is set) | Address to bind. Use `0.0.0.0` to accept outside connections. `HOST` always wins. |
| `TRUST_PROXY` | `0` | How many proxies sit in front of the server (0 to 5). `0` ignores the `X-Forwarded-For` header. See "Deploying". |
| `FEEDBACK_WEBHOOK_URL` | empty | Discord webhook for feedback. Empty means feedback is written to `server/data/feedback.jsonl`. |
| `FEEDBACK_FILE` | `server/data/feedback.jsonl` | Where feedback is written when the webhook is empty or fails |
| `DEV_PAGE` | off | Set to `1` to also serve the bare `/dev` test page. Keep it off on a public server. |
| `READY_MS` | `3000` | The 3-2-1 (milliseconds) shown over the lobby before an online game starts. `0` turns it off. The browser tests set it to `0`. |
| `LOCK_MS` | `3000` | Countdown before the accusation in online Classic rooms. `0` turns it off. |

Copy `server/.env.example` to `server/.env` to set these locally.

`npm run dev` and `npm run test-webhook` also load `server/.env` if it exists (needs Node 22.9 or newer; `npm start` works on older versions but does not read `.env`). `server/.env` and `server/data/` are ignored by git.
On start the server prints which address it binds, how many proxies it trusts, and where feedback goes.

### HTTP

| Route | Purpose |
|---|---|
| `GET /` and a fixed list of files | The game (index, CSS, and each `js/*.js` file). Anything not on the list is a 404. |
| `GET /r/CODE` | The game page for an invite link |
| `GET /api/rooms` | Open rooms: code, host name, host character, speed, seats |
| `POST /api/feedback` | Player feedback (see below) |
| `GET /healthz` | Returns `ok`. Used by the host as a health check. |
| `GET /dev` | Bare test page. Only when `DEV_PAGE=1`; otherwise 404. |

Every response carries `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy` and `Cross-Origin-Opener-Policy`.
The game page also carries a Content-Security-Policy: scripts only from the same origin plus the one inline script (allowed by hash, computed from `index.html` at start), styles and fonts from the same origin and Google Fonts, connections to the same origin only, no framing.
`Strict-Transport-Security` is sent only when the request arrived over HTTPS through a trusted proxy. The code is in `server/security.js`.

### Socket.IO messages

Client to server (all use acknowledgements):

| Message | Payload |
|---|---|
| `create` | `{ nickname, listed }` |
| `join` | `{ code, nickname }` |
| `resume` | `{ code, token }` |
| `leave` | none (leave now, no grace period) |
| `char` | character number 0 to 8 (lobby only) |
| `settings` | host only, lobby only: `mode` (`classic` or `blitz`), `speed`, `seconds` (20 to 180), `decks` (Classic), `rounds` (Blitz: 5 to 30), `seats` (Classic 2 to 4, Blitz 2 to 8), `bots`, `leaveMode` (Classic), `listed`. Changing `mode` resets the time to that mode's default and trims seats and bots to fit. |
| `start` | host only |
| `toggle` | `true` or `false`, or `'answer'`, `'impossible'`, `'off'`. Impossible lights the lamp like answer; other players never see which one. |
| `pick` | player id to accuse |
| `submit` | formula tokens |
| `impossible` | accused only, proof phase: say the hand cannot make 24 instead of sending a formula |
| `emote` | emote number 0 to 3 |

Server to client: `state` (a snapshot), `event` (small notices such as `emote`, `toggle`, `round`; in Blitz also `solve` with who and how many points, never the formula, and `cut` when the clock is shortened), `fail`.

In Blitz rooms (`settings.mode = 'blitz'`) only `submit` and `emote` are game actions. `submit` answers `{ ok, is24, value, wait }`; `wait` (ms) means the formula was not 24 and the player must wait before the next try.

### Limits

Per-IP limits use the player's address as seen by the server (see `TRUST_PROXY`).

| Limit | Value |
|---|---|
| Messages per player | 10 per second |
| Failed room-code guesses | 10 per minute per IP |
| Rooms created | 10 per minute per IP, 200 rooms in total |
| Room list requests | 60 per minute per IP |
| Feedback | 3 per 10 minutes per IP, body at most 16 KB |
| Reconnect window | 90 seconds |
| Finished room kept alive | 60 seconds (so "Play again" can reuse the code) |

Room codes have 5 characters and skip `0 O 1 I L`.

---

## Feedback form

A conditional form (rating, connection, timing, balance, UI, bug report, wishes, and a developer-only technical section).
Along with the answers the browser sends: mode, phase, round, player and bot counts, room code, speed, connection status, device type, screen size, user agent, language, time, and app version.
It does not send the player name, the session token, cards, or formulas.

The server checks every field against a whitelist, trims text, and rejects requests from other sites (the `Origin` header must match `Host`).
Then it forwards the feedback to the Discord webhook, with mentions disabled. If the webhook is not set, or it fails, the feedback is appended to `server/data/feedback.jsonl`.

To use Discord locally, create `server/.env`:

```
FEEDBACK_WEBHOOK_URL=https://discord.com/api/webhooks/...
```

Check that the webhook works before you rely on it:

```
cd server
npm run test-webhook
```

It posts one sample feedback card (5 stars, marked as a test) and prints the result. It never prints the webhook address.

Never put the webhook address in code or in a commit. Anyone who has it can post to your channel. If it leaks, delete the webhook in Discord and make a new one.
After changing server code, restart the server. A server started before the feedback code existed answers `404` and the form shows "could not send".

---

## Browser storage

| Key | Where | Meaning |
|---|---|---|
| `g24_lang` | localStorage | `en` (default) or `id` |
| `g24_mute` | localStorage | `1` when sound effects are off |
| `g24_sfxvol` | localStorage | Sound effect volume, 0 to 100 (default 100) |
| `g24_musicmute` | localStorage | `1` when music is off |
| `g24_musicvol` | localStorage | Music volume, 0 to 100 (default 60) |
| `g24_smode` | localStorage | Solo mode: `classic` or `blitz` |
| `g24_bzrounds` | localStorage | Blitz game length: 10, 15 or 20 |
| `g24_bztime` | localStorage | Blitz seconds per round: 20 to 180 (presets 30, 45, 60) |
| `g24_calc` | localStorage | Calculator: `combine` (default) or `expr` (type the formula) |
| `g24_level` | localStorage | `easy`, `normal` or `hard` (solo) |
| `g24_speed` | localStorage | Old look-time setting, migrated to `g24_level` |
| `g24_nick` | localStorage | Player name |
| `g24_char` | localStorage | Chosen character, 0 to 8 |
| `g24_seenProfile`, `g24_seenTut` | localStorage | Hide the "new" hints once used |
| `g24_session` | sessionStorage | Room code and token for reconnecting (per tab, up to 10 minutes) |

---

## Tests

From the repository root:

```
npm test                     # engine + server (needs: npm --prefix server install)
npm run test:browser         # real headless Chrome, boots its own server
npm run test:all             # both
node tests/browser/run.mjs fit security   # only the named browser tests
```

The browser tests need Chrome or Edge installed (set `CHROME_PATH` if it is not found). Screenshots go to `tests/browser/out/` (ignored by git; change with `SHOT_DIR`).
`fit` checks that every screen fits one screen at 5 sizes (`FULL=1` for 9). `security` checks the CSP, XSS escaping and framing.

| Suite | Checks |
|---|---|
| Browser | Room flow and settings, characters, solo levels, tutorial, online hub, feedback form, Impossible button, pause, Blitz and the Combine calculator, screen fit, CSP and XSS |
| Engine | Deck, parser (including hostile input), solver, accusation rules, 2 to 4 seats, 1 to 3 decks, bot replacement, snapshot whitelist, bot levels, Impossible, pause, Combine, Blitz scoring and bots, version number |
| Server | Rooms and settings, host rules, reconnect and leave, characters, emotes, rate limits, player address behind a proxy, static file whitelist, room list, feedback validation and storage, real Socket.IO round trips |

Test names are written in Indonesian. Both suites print `N lulus, M gagal` (N passed, M failed) and exit with an error code on any failure.

---

## Deploying

Deploy the whole repository as one Node web service. The server serves the game pages, the API, and the WebSocket from the same address.
Hosting the pages on a separate static host is not supported: the browser code calls `/socket.io`, `/api/rooms` and `/api/feedback` on its own origin, and the server does not send CORS headers.

The repository includes a Render Blueprint (`render.yaml`), so the service can be created in a few clicks.
Full steps, the post-deploy checklist and a comparison with other hosts are in [docs/DEPLOY.md](docs/DEPLOY.md).

| Setting | Value |
|---|---|
| Build command | `cd server && npm ci --omit=dev` |
| Start command | `cd server && node index.js` |
| Health check | `/healthz` |
| Node | 22 to 24 (`.node-version`, `engines` in `package.json`) |
| Environment | `FEEDBACK_WEBHOOK_URL` (secret), `TRUST_PROXY`. `PORT` is set by the host. `HOST` is `0.0.0.0` automatically on Render. |

Short version:
1. Run `npm run test-webhook` locally to confirm the Discord webhook works.
2. Deploy with `TRUST_PROXY=0`. Open the site and read the server log. It prints one warning with the number of addresses in `X-Forwarded-For`. That number is how many proxies are in front of the server.
3. Set `TRUST_PROXY` to that number and redeploy. Now the rate limits count each player separately. Without this, every player behind the platform's proxy looks like one IP and shares one set of limits.
4. Open the site on a phone, create a room, join it from a second device, and send one feedback.

Notes:
- Vercel is not a fit for the game server: all rooms live in the memory of one process, and Vercel runs many short-lived instances. See docs/DEPLOY.md.
- Free hosting disks are wiped on restart, and free services sleep when idle (Render free: after 15 minutes without traffic, with a cold start of about a minute). Feedback written to `server/data/feedback.jsonl` is lost on restart, so always set the webhook.
- Production dependencies have no known advisories (`npm audit --omit=dev`). The test client `socket.io-client` still has one; it is a dev dependency and is not installed with `--omit=dev`.
- The feedback endpoint rejects a request whose `Origin` differs from the `Host` header. If your proxy rewrites `Host`, feedback will fail.
- GitHub Actions (`.github/workflows/ci.yml`) runs the engine and server tests and the dependency audit on every pull request. Browser tests also run, as a warning only.

---

## Roadmap

- [x] Solo game, bots, tutorial, levels
- [x] Online rooms: codes, invite links, open room list, reconnect, bots in rooms, host settings, emotes
- [x] Character selection, space theme, menu scene, case-board lobby
- [x] Feedback form with Discord webhook
- [x] Deploy preparation (CI, Render Blueprint, security headers, health check)
- [x] First public deploy (beta)
- [x] Impossible button, solo pause, background music
- [x] Blitz mode (solo) and the Combine calculator
- [x] Blitz online (2 to 8 players) and the Blitz tutorial
- [ ] New logo
- [ ] Optional: start the countdown only after someone flips their switch
- [ ] Accounts, ranked play, leaderboard (see `docs/PLAN_NEXT.md`)
