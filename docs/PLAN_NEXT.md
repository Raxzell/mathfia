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
