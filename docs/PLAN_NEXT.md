# Mathfia: plan for the next features

Status: item 1 (Impossible button) is built and merged. Item 2 (Blitz) is built for solo play against bots in version 0.4.0, together with the Combine calculator; Blitz online is next. The rest is planning only. Written 2026-12-04 after the beta went live.
Language: English, like the other docs. Names marked "working name" are not final.

## Order of work

| # | Item | Needs accounts | Size |
|---|---|---|---|
| 1 | Impossible button in Classic mode (built) | No | Medium |
| 2 | Second mode, Blitz (built in 0.4.0: solo, online 2 to 8 players, tutorial) | No | Large |
| 3 | Casual vs Ranked split, local statistics | No | Small |
| 4 | Accounts | Yes (database + login) | Large |
| 5 | Ranked ladder and seasons | Yes | Medium |

Each item ships as its own branch and pull request. The current game becomes **Classic mode**.

---

## 1. Impossible button (Classic mode)

### Problem

About 1 in 5 hands cannot make 24. Today, when time runs out, players who did not answer get cards. On an impossible hand the honest players pay, and a bluffer with the lamp on is safe. Honesty is punished.

### New choice per player

| Choice | What others see | Meaning |
|---|---|---|
| Can answer (ON) | Lamp lit | I found a formula |
| Impossible | Lamp lit (same as ON) | This hand cannot make 24 |
| Not yet (OFF) | Lamp off | I have not found it |

- Impossible looks the same as ON, so nobody can tell who pressed what until the round result.
- For locking, Impossible counts as lit. The round still locks when at most 1 player is OFF. The OFF player (or the last to light up) still accuses.
- The server keeps the real choice private. The state snapshot sent to other players must show only "lit". The real choice is sent in the round result. This needs a test, like the existing snapshot whitelist test.
- Players cannot prove "impossible" by hand, so the button is a bet. The tutorial must say so.

### Timeout (round not locked)

| Hand | Your choice | Result |
|---|---|---|
| Impossible | Impossible | Safe |
| Impossible | ON | Safe, with a taunt in the result ("pretended to know") |
| Impossible | OFF, and at least one player pressed Impossible | 1 card each |
| Impossible | OFF, and nobody pressed Impossible | Existing split rule |
| Impossible | Everyone OFF | 4 cards discarded, no penalty |
| Has an answer | Impossible (wrong) | Counts as OFF in the card split. Your lamp still looks lit. |
| Has an answer | OFF | Existing split rule: `floor(4 / number of OFF)` each |
| Has an answer | ON | Safe |

Example for the wrong-Impossible rule: three players OFF and one lit with a wrong Impossible. All four share the split, so each gets 1. The wrong press changes nothing for that player.

### Accusation (round locked)

| Accused player's choice | Hand | Result |
|---|---|---|
| Impossible | Impossible | Accuser takes 4 |
| Impossible | Has an answer | Accused takes 4 |
| ON | Has an answer | Existing: proves it, accuser takes 4. Fails or times out, accused takes 4. |
| ON | Impossible | Nobody can prove it, so nobody takes cards. The result shows a taunt for the accused ("pretended to know"). |
| Not accused | any | Safe |

In the proof phase, an accused player who chose Impossible sees an "I say impossible" confirm button instead of the calculator. The server then checks the hand with the solver.

### Open decisions

- Decided: an ON player accused on an impossible hand gets a taunt only, no cards. A bluff that cannot be detected is the heart of the game, so the system does not punish it.
- Bots must use the button. Easy bots sometimes press it wrongly on purpose.
- The round result shows each player's real choice, and the taunt line for ON on impossible hands.

### Touch points

`js/game.js` (states, locking, timeout split, accusation result), `js/bot.js`, `server/room.js` (private choice in snapshots), `js/ui.js` and `index.html` (third control, proof confirm), `js/i18n.js` (id + en), `RULES.md` and `RULES.id.md`, tutorial slides, and tests for engine, server and browser.

---

## 2. Race mode (working name "Blitz")

Everyone solves the same hand at the same time. Fastest correct answer scores most. Like Gartic, no bluffing.

| Part | Plan |
|---|---|
| Players | 2 to 8. Higher numbers need a load test first. A single process holds all rooms. |
| Bots | Allowed in casual rooms |
| Hands | Dealt from a random generator, not a 52-card deck. The server checks the hand is solvable, so there is no impossible button here. |
| Switch | None. The calculator is open all the time. Others see a tick next to your name once you are correct, not your formula. |
| Wrong submit | Try again, with a 1.5 second wait |
| Score | `max(10, 100 * time_left / round_time)`, first correct answer gets +20% |
| Round end | When all are correct or time is up. Every correct answer cuts one part in (players + 1) of the time left, never below 10 seconds. |
| Time | Solo: 30, 45 or 60 seconds. Online (to build): host picks a preset or a custom value from 20 to 180 seconds; the engine already accepts `seconds` in that range. |
| Game end | After a set number of rounds (10, 15 or 20). Top 3 stand on the podium. |

Risks:
- External 24 solvers exist, and nothing stops them. The server must validate formulas and measure time itself.
- Ping changes who is first by a small amount. Server receive time is the judge.

Name candidates: Blitz (English), Kilat (Indonesian). Decide before building.

---

## 3. Casual and Ranked

Same idea as Mobile Legends: ranked is a separate queue with separate numbers.

| | Casual | Ranked |
|---|---|---|
| Players | Any number allowed by the mode, with or without bots | At least 4 humans, no bots |
| Rating change | None | Yes |
| Statistics | Own bucket | Own bucket |
| Needs account | No | Yes |

Until accounts exist, keep casual statistics in the browser (games played, wins, rounds proven, rounds accused).

---

## 4. Accounts

- Needed for ranked, saved stats, and skins that stick to a person.
- Render's free disk is erased on restart, so this needs an outside database (for example a free hosted Postgres) and a login (for example Google).
- Needs a privacy page. The feedback form already sends device and browser type.
- Build after the modes are fun. Do not build it first.

---

## 5. Ranked ladder

- Rating comes from placement in each match, not from total score, so heavy players do not win by volume.
- Only for the race mode, at first.
- A player who answers 0 hands gets no rating gain. Negative points only at the top tiers.
- Seasons: soft reset toward the middle tiers, later.
- Do not reuse Mobile Legends tier names. Proposed 7 tiers:

| # | Name |
|---|---|
| 1 | Penghitung Pemula |
| 2 | Si Penjumlah |
| 3 | Si Pengali |
| 4 | Ahli Kurung |
| 5 | Raja Pecahan |
| 6 | Raja 24 |
| 7 | Dewa Hitung Cepat |

English names can be added later.

---

## Later ideas (not planned yet)

- **Answer rate:** how often a player really proved it when accused. Needs enough samples to mean anything. Also "Impossible accuracy". Do after accounts.
- **Disguise role:** one secret player is told whether the hand is impossible. Fits the Impossible button and per-character skills. Needs 5 or more players to matter.
- **Per-character skills** (for example a one-time hint). Needs balance work. Wait for beta data.
- **Skins,** donation link, no ads.
- **New logo.**

---

## 6. Room name and room name filter (built)

Written 2026-12-06. Built on branch `room-name` with design A (name large, "by host" small, Join on the right; on phones a second line for tags, count and Join). The search also matches an exact room code.

### Idea

- The host can set a room name in room settings. The default is `<host name>'s room` (Indonesian: `Room <host name>`).
- The Find room list shows the room name instead of the host name. The host name stays as a small second line.
- Find room gets a text box that filters by room name. It works together with the Mode and Time filters.

### Where it touches the code

| Part | Change |
|---|---|
| `server/room.js` | New setting `name`. The room summary (the line that returns `host:`) also returns `name`. |
| Server checks | Trim, collapse spaces, max 24 characters, same character rules as player names. Empty means default. |
| Default | Computed when the list is built, not stored. If the host changes their name or the host changes, the default follows. |
| Room settings sheet | One text box at the top. |
| Find room (`js/ui.js`) | One search box. Case-insensitive "contains" match. |
| Lobby screen | Show the room name near the room code. |
| Tests | Server: name limits, default, filter. Browser: type in the box, list narrows. |

### Decisions and suggestions

1. **Name moderation.** Anyone can type any text, shown to strangers in a public list. Suggest the same filter as player names, a 24 character limit, and no links. A real report or ban needs accounts.
2. **Filter runs on the client.** The list is small, so no server change is needed. Revisit if the list grows.
3. **Private rooms.** A private room is not in the list, so its name is only shown inside the lobby.
4. **Language of the default.** Suggest storing "no name" and building the default text from the viewer's language. Then each player sees it in their own language.
5. **Layout.** Room cards on a 320 px phone must still fit. Suggest the name on line 1 (cut with "..."), host and tags on line 2. Mockup first, like earlier screens.

Size: small. Suggest shipping it with the room control package (rejoin, kick, join in progress), because they all change the same list card and the same settings sheet.

---

## Work split: no accounts vs needs accounts

### Can be built now (no accounts)

| Item | Size | Status |
|---|---|---|
| Room name and room name filter (section 6) | Small | Built (PR #25) |
| Rejoin: 90 s seat hold, seat kept in localStorage, "Back to room XYZ" in Play online | Small | Built (branch `room-control`) |
| Host kick and room block (browser ID, or IP plus same name; fence only) | Medium | Built (branch `room-control`) |
| Started rooms stay in the list, with "Round 5/13" | Medium | Built (branch `room-control`) |
| Join in progress by taking a bot seat (host option, off by default) | Medium | Built (branch `room-control`) |
| Tutorial and small polish found during beta | Small | Open |

Notes on the build: the seat copy in localStorage never connects by itself, so two open tabs do not fight over one seat. A late joiner cannot act until the next round (server answers `wait`), and the bot's secret switch choice is removed from their view. A player who reserved a bot seat and leaves before the round boundary frees it again.

### Needs accounts

| Item | Why |
|---|---|
| Accounts (database and login) | Base for everything below |
| Statistics (plays, wins, proofs) | Only meaningful when tied to one person. Not in the beta. |
| Ranked ladder and seasons | Needs identity and fair play |
| Answer rate (times accused vs really answered) | Needs stored history |
| Real bans (kick that lasts) | A browser ID or IP is easy to dodge |
| Vote kick | Better with accounts, so one person cannot fake many votes |
| Skins, skills per character | Need an owner to save them |

Note: item 3 above ("local statistics") is moved to the accounts group. Casual vs Ranked stays tied to accounts too.

---

## 7. Publishing on itch.io and as an app (planned, no accounts)

Written 2026-12-06. Steps 1 and 2 built on branch `itch` (2026-12-07). Step 3 (upload) is the owner's step, see "Uploading to itch.io" below.

### Built (branch `itch`)

| Part | What it does |
|---|---|
| `G.SERVER` in `js/version.js` | Empty in the repo, so the normal web page uses its own address. The itch.io build sets `https://mathfia.onrender.com`. The socket, `/api/rooms`, `/api/feedback` and invite links use it. The page address is not changed to `/r/CODE` on itch.io. |
| Allow list in `server/security.js` | `https://html-classic.itch.zone` (where itch.io serves uploaded games) always. Env `ALLOWED_ORIGINS` adds more, comma separated. |
| CORS | `/api/rooms` and `/api/feedback` answer listed sites with `Access-Control-Allow-Origin`, and answer their preflight (`OPTIONS`). Other sites get 403 on feedback. |
| Sockets | Same host, clients without an Origin (tests, tools) and listed sites may connect. Other web pages are refused. |
| `npm run build:itch` | Copies the 19 game files into `dist/itch/` and writes `dist/mathfia-itch.zip` with `index.html` at the top. `ITCH_SERVER` picks another server. |
| Tests | `server/test`: cors checks. `tests/browser/itch-build.mjs`: builds, serves the build from another address, then lists rooms, opens a room over the socket and sends feedback. |

### Uploading to itch.io

1. Deploy branch `itch` to Render first (merge it), so the live server accepts the itch.io address.
2. Run `npm run build:itch`.
3. On itch.io: Create new project. Kind of project: HTML. Upload `dist/mathfia-itch.zip` and tick "This file will be played in the browser".
4. Embed options: viewport 1000 x 700, tick "Mobile friendly" and "Fullscreen button".
5. Save as Draft, open the page, and check: solo game, Play online (room list, create a room), feedback form. Then make it Public.

### What works today

| Target | How | Solo | Online |
|---|---|---|---|
| itch.io browser game | Upload a `.zip` with `index.html` at the top | Works as is | Needs the changes below |
| Windows app | Wrap the game with Electron or Tauri, upload the `.exe` or installer | Works | Needs the same changes |
| Android app | Wrap the game with Capacitor, upload the `.apk` | Works | Needs the same changes |

### What online play needs

1. The client must connect to a fixed server (`https://mathfia.onrender.com`), not to the address it was opened from. Today the socket address and `/api/rooms` are relative.
2. The server must accept other origins for sockets and for `/api/rooms` and `/api/feedback` (CORS), only for a short allow list (the itch.io game address, the app origins).
3. The Content Security Policy in `server/security.js` must allow the game address as an origin, and the page served from itch.io needs its own policy (itch.io embeds the game in an iframe).
4. Invite links `/r/CODE` point to the Render address, so a friend without the app can still open the room in a browser. Inside the app, "Share" should copy that web link.
5. `localStorage` and `sessionStorage` work in an itch.io iframe, but some browsers block them in third-party frames. The game must still start if they are blocked (it already falls back, to verify).
6. Render free tier sleeps. The first online player waits up to a minute. Show a "waking the server" message, or pay for an always-on plan before a public launch.

### Order and size

| Step | Item | Size |
|---|---|---|
| 1 | Server address setting (one constant, empty = same origin) and CORS allow list | Small |
| 2 | itch.io build script: copies only the game files into `dist/itch/` and zips them | Small |
| 3 | Test the zip locally in a frame, then upload as a "Playable in browser" project (set 1000 x 700 and mobile friendly) | Small |
| 4 | Windows app (Tauri preferred: small installer; Electron is simpler but about 100 MB) | Medium |
| 5 | Android app (Capacitor, signed `.apk`; Play Store later needs a paid developer account) | Medium |

### Decisions for later

- **Name and page**: title, short description, screenshots (the `promo/` folder already has them), cover image 630 x 500, tags (card game, math, multiplayer, bluff).
- **Price**: free first. itch.io lets you add "pay what you want" later.
- **Beta label stays** in the build, so players know it can change.
- **Privacy**: the feedback form sends device type. Add one line on the itch.io page.
- **Updates**: the browser build updates only when a new zip is uploaded. Keep the version in `js/version.js` and show it in the build.
- Do this after the room control package is merged and tested with friends.

---

## 8. Countdowns and player statistics (written 2026-12-08)

### 8.1 Countdown before the accusation (built, branch `pause-delays`)

Problem: when the round locked (one player left OFF, or everyone ON), the accusation started the same instant. Players who were about to press had no time to react, and who pressed last was easy to dispute.

| Rule | Detail |
|---|---|
| New phase `lock` | 3 seconds, between `observe` and `pick`. `lockMs` in `js/game.js`, env `LOCK_MS` on the server. |
| The accuser is fixed when the phase starts | Same rule as before (the one left OFF, or the last one ON), but decided once. |
| During `lock` only one change is allowed: a player whose lamp is ON can turn it OFF | That cancels the lock and the round goes back to `observe` (`unlock` event). Turning a lamp ON, or switching between Can answer and Impossible, is refused. Without this, the last OFF player could press too, everyone would be ON, and "the last ON accuses" would move the accusation to a different player. |
| After a cancel the round continues with the same observation clock | The clock keeps running in the background during `lock` (it is not paused), so the countdown cannot be used to stall a round. If it ran out during the countdown and someone cancels, the round ends on the next tick. |
| Pressing ON again after a cancel locks again | A new 3 second countdown. The accuser is decided again from the lamps at that moment. |
| Bots do nothing during `lock` | Their plans only run in `observe`. |
| Screen | Banner "X will accuse" / "You will accuse" with the seconds and "turn a lamp off to cancel", accuser highlighted, one alarm sound. A player whose lamp is lit sees an enabled button and the hint "Tap your lit lamp to turn it off and cancel." |

### 8.2 Countdown before the game starts (built, branch `pause-delays`)

New phase `ready` before round 1 of **online** games, Classic and Blitz: 3 seconds, shown as a big 3, 2, 1 over the lobby, so the table appears only when the round starts. Round 1 and its clock start after it. Solo has no start countdown (the player pressed Start on the same screen). Later rounds already have the result pause (8 seconds in Classic, 5 in Blitz). In Blitz this matters most, because the race starts the moment the cards appear. `readyMs` in both engines, env `READY_MS` on the server.

Engines default to 0 (no countdown) so unit tests do not wait. The server passes 3000, and so does the solo page for `lock` (`G24.DELAYS.lock`). Browser tests turn both off (`READY_MS=0`, `LOCK_MS=0`, `G24.DELAYS = { lock: 0 }`), except `tests/browser/delays.mjs`, which checks the real countdowns.

### 8.3 Player statistics (planned, wait for accounts)

No statistics are stored anywhere today.

| Statistic | Source | Note |
|---|---|---|
| Wins per mode, Classic and Blitz kept apart | Standings at the end (`winner`, `rank`) | Keep solo (against bots) and online apart, because wins against bots inflate the rate |
| Blitz first blood (times first correct), and its rate over rounds played | `firstPid` and `solvers[].first` in the Blitz result | First correct answer also earns the +20% bonus |
| Blitz average answer time, correct rate | `solvedMs`, `solves` | |
| Times accused, times accusing | `result.accuser`, `result.accused` | |
| Proofs that worked, bluffs caught | `result.success`, `result.reason` (`bluff`, `timeout`, `wrong`) | A bluff that nobody accuses is invisible: the player never writes a formula. So count "bluffs caught" and "lamp ON on an impossible hand" (`pretend`), not all bluffs |
| Impossible calls, right and wrong | `claims`, `impossible`, `notimpossible` | |

Where to keep it: first in the browser (`localStorage`, key `g24_stats` with a version number), shown in a "Statistics" screen from the profile. The data is already in each round result, so the server does not change. Numbers kept in the browser can be edited by the player, so they are fine for a personal screen and not for a leaderboard.

### 8.4 Server statistics and leaderboard (planned, needs accounts)

Same figures stored on the server per account, so they follow the player across devices, with a database that survives restarts (Render's free disk does not). Belongs with section 4 (Accounts) and section 5 (Ranked ladder).

### Order

| Step | Item | Status |
|---|---|---|
| 1 | Countdown before the accusation | Built |
| 2 | Countdown before round 1 | Built |
| 3 | Statistics in the browser | Waits for accounts |
| 4 | Statistics on the server | Waits for accounts |

## Beta status (2026-12-06)

| Area | Status |
|---|---|
| Classic mode with Impossible button | Done |
| Blitz mode (solo and online 2 to 8), Combine calculator, tutorial | Done |
| Room name, name search, mode and time filters | Done |
| Rejoin 90 s, back to room, remove player, join during a game | Built on `room-control`, PR to open |
| Sound, music, volume, Beta label, version number | Done |
| Rules in English and Indonesian | Done |
| Feedback form to Discord | Needs a new webhook (the owner's step) |

Open before calling the beta finished:

1. Open the PR for `room-control`, wait for the `browser` check to be green, and merge.
2. Play Blitz and Classic online with friends on real phones, 4 or more people. This has not been done on real devices yet.
3. Check that Render has `TRUST_PROXY=3`.
4. Create the Discord webhook and run `npm run test-webhook`.
5. Tutorial and small fixes found in step 2.

Not part of the beta: accounts, statistics, ranked, seasons, vote kick, skins, the promo video, itch.io and the apps (section 7).
