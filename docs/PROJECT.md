# Mathfia: project context

This file is the single place to learn what Mathfia is, how it is built, what has been decided, and what may come next. Detail lives in other files; this file points to them.

| File | Contains |
|---|---|
| `README.md` | Install, run, server settings, limits, tests (English) |
| `RULES.md` | Game rules (English). Indonesian: `RULES.id.md` |
| `archive/ONLINE_PLAN.md` | Original design decisions for online play (Indonesian, historical). `archive/` also holds the first design reference. |
| `docs/DEPLOY.md` | Deploy steps for Render |
| `docs/PLAN_NEXT.md` | Planned features: Impossible button, race mode, casual and ranked, accounts, ladder |

A local `promo/` folder (screenshots, character SVGs, a brief for an AI agent, post copy) exists on the owner's machine. It is git-ignored and not part of the repository.

## 1. What it is

**Mathfia: "Make 24. Trust no one."** A browser card game that mixes the classic 24 puzzle with bluffing (a social-deduction feel in the spirit of Among Us, with its own characters and rules).

- Four cards are dealt each round. Everyone tries to build a formula that equals 24.
- Each player has a switch: "I can answer" or "Not yet". It can be flipped at any time. A player may lie by switching on without having an answer.
- The round locks when at most one active player is still off. That last player must accuse one of the players who are on.
- The accused has 30 seconds to build a valid formula that equals 24. Success: the accuser is penalised. Failure (wrong value, timeout, or no formula): the accused is penalised.
- 13 rounds per deck of 52 cards (1 to 3 decks online). Fewest penalty points wins.
- Modes: solo against three bots (3 levels), or online with 2 to 4 seats (humans and bots mixed).
- Second mode, **Blitz** (since 0.4.0, solo only): a race on the same four cards, points for speed, highest score wins. Engine in `js/blitz.js`, same no-DOM pattern as `js/game.js`, so the server can load it later.
- Formulas can be built by **Combine** (`js/combine.js`: merge two numbers into one; the result is a normal token list, so the parser and server do not change) or by typing.
- Version number: `js/version.js`, checked against `package.json` by the engine tests. History in `CHANGELOG.md`.
- Languages: Indonesian and English.

Target players: friends who like quick, noisy, social games, mostly on phones. Audience is Indonesian first.

## 2. Architecture

```
Browser (static files, no build)            Node server (one process)
  index.html + style.css                      http module: files, /api/rooms, /api/feedback, /healthz
  js/*.js (global G24)         Socket.IO      Socket.IO 4: rooms, actions, snapshots
  solo: engine runs in browser <---------->   online: engine runs on server (authoritative)
```

Key decisions:

- **One engine, two places.** `js/game.js` has no screen or network code. The browser runs it for solo. The server loads the same file for online rooms (`server/engine.js`).
- **Server is authoritative online.** Clients send actions only. Snapshots are whitelisted per player and never include the deck, bot plans or the solution of a running round.
- **No build step, no framework.** Plain HTML, CSS and ES5-style JS. Easy to host and to read. Cost: manual file ordering in `index.html`.
- **Single origin.** The server serves the pages, the API and the WebSocket. No CORS.
- **Rooms in memory.** Simple and fast, but a restart ends all games, and the server cannot be scaled to several instances without a shared store.
- **Formulas are token lists, not text.** The calculator has no `eval`, uses exact fractions, and the server rebuilds tokens from the network input.

Script order in `index.html`: `fraction, cards, deck, solver, parser, bot, game, i18n, sound, net, ui`.

### Network protocol (summary)

Client to server (with acknowledgements): `create`, `join`, `resume`, `leave`, `char`, `settings`, `start`, `toggle`, `pick`, `submit`, `emote`.
Server to client: `state` (snapshot), `event`, `fail`. Details are in the README.

### Room settings (host)

| Setting | Values |
|---|---|
| Look time | `seconds` 20 to 180 (presets: fast 45, normal 90, relaxed 120). The server derives a speed group: 105 or more is relaxed, 60 or less is fast, otherwise normal. |
| Decks | 1 to 3 |
| Seats | 2 to 4 |
| Bots | 0 to seats minus humans |
| When a player leaves | replace with a bot, or continue without them |
| Listed | open room list or private (default private) |

### Security

- Rate limits: messages per player, room-code guesses, room creation, room list, feedback (see README).
- Per-IP limits use `TRUST_PROXY` (number of trusted proxy hops) so the `X-Forwarded-For` header cannot be forged by players.
- Static files come from a fixed whitelist. `/dev` is off unless `DEV_PAGE=1`.
- Security headers on every response. Content-Security-Policy on the game page with an inline-script hash. HSTS only over trusted HTTPS.
- The feedback endpoint checks `Origin` against `Host`, validates against a whitelist, disables Discord mentions, and never logs the webhook.
- UI text is escaped before it enters the page. The browser tests include XSS and CSP checks.
- Secrets: webhook only in `server/.env` (git-ignored) or the host dashboard.

## 3. User interface system

- **Theme:** space, thick dark outlines, chunky buttons, fonts Fredoka (display) and Nunito (text).
- **Characters:** nine disguise characters (Kitsune, Tanuki, Babi Ngepet, Kelpie, Selkie, Nagual, Kartu, Mochi, Topeng), drawn as SVG in code. Two humans in one room never share a character.
- **Screens:** menu scene, solo setup (level and opponents), online hub (create room, find room, use code), case-board lobby (suspect photos pinned with red string), game, round result dialog, final podium, tutorial (6 steps), settings sheet, room settings sheet, feedback sheet.
- **Beta label** next to the name in the header.
- **Moments:** accusation splash, ejected character, confetti, siren, hiss, emotes (4, 3 second cooldown).
- **Sound:** all sound is generated with Web Audio, no audio files. Settings have separate mute and volume for effects (default 100) and music (default 60), saved in the browser (`g24_mute`, `g24_sfxvol`, `g24_musicmute`, `g24_musicvol`).
- **Music:** two looping moods built from oscillators in `js/sound.js`. Calm (menu, lobby, observe phase, final screen) and tense (accuse and proof phases). The UI sets the mood with `Sound.setMood()`. Music starts after the first tap or key press (browser rule), fades between moods, and pauses when the tab is hidden.
- **Fit-to-one-screen rule:** every screen fits without scrolling from 320x568 phones to large monitors. Short screens step down spacing, card size and scene size through `max-height` blocks at the end of `style.css`. A browser test (`fit`) enforces this.
- **Reduced motion:** animations stop when the OS asks.

## 4. Tests

| Command | What |
|---|---|
| `node tests/run-tests.js` | Engine: 276 checks |
| `npm --prefix server test` | Server: 309 checks |
| `node tests/browser/run.mjs` | Real Chrome: room flow, rooms, characters, solo levels, tutorial, online hub, feedback, settings and music, screen fit, security (276 checks) |

CI (GitHub Actions) runs the first two plus `npm audit --omit=dev` on every pull request. Browser tests run in CI as a warning only, because Linux fonts differ slightly from Windows. The `rooms` test once failed only on CI because it used a Windows file path. It now builds the path from the repo location.

## 5. History by stage

| Stage | Result |
|---|---|
| Solo prototype | Engine, parser, solver, three bots, noir UI |
| Online 1 to 3 | Socket.IO server, rooms and codes, reconnect, bots in rooms, host settings, emotes |
| UI 1 | Space theme, nine characters, character picker |
| UI 2 | Two-button menu, settings sheet, shorter lobby, phone fixes |
| UI 3 | Accusation splash, ejection, podium, sounds |
| Feedback | In-app form, Discord webhook, file fallback, webhook test script |
| UI 4 and 5 | Profile card, solo levels, tutorial, menu scene, case-board lobby, online hub |
| Deploy fixes | `TRUST_PROXY`, bind address on Render, `npm audit fix`, English README |
| UI 6 | Round result dialog, tap-to-accuse seats, clearer room-code error, room settings as cards, free seconds 20 to 180 |
| UI 7 | Every screen fits one screen |
| Cleanup 7 to 15 | Clearer feedback errors, polling only on the online screen, `/dev` off by default, Node engines, browser tests in the repo, `.gitattributes`, updated rules, security headers and CSP, health check, CI, Render Blueprint, Dependabot, English grammar fix ("You take" and "Bot A takes") |
| Beta | Public beta on Render. Beta label, separate effects and music settings with mute and volume |
| Polish after deploy | `RULES.md` in English with `RULES.id.md`, speech bubbles in the menu scene wrap on phones, "You accuse" grammar, two-mood background music, `docs/PLAN_NEXT.md` |
| 0.3 | Impossible button, solo pause, louder sound, "= 1 or 11" on the Ace, site icon, menu title "Make 24, Trust No One" |
| 0.4 | Blitz mode (solo against bots), Combine calculator for both modes, Classic mode picker on the solo screen, version number in settings, `CHANGELOG.md` |

## 6. Known limits

- Rooms are lost when the server restarts. Free hosts sleep when idle.
- One server instance only.
- Feedback written to a file is lost when a free host restarts. Use the webhook.
- No accounts, no stored history, no leaderboard.
- Fonts come from Google Fonts. Offline, fallback fonts are used.
- Browser tests need a local Chrome or Edge.
- Not verified from a development machine: real Render behaviour (proxy hop count, cold start), the real Discord webhook, and a real GitHub Actions run. Check these at first deploy.

## 7. Open decisions

| Topic | Options | Note |
|---|---|---|
| License | MIT, or all rights reserved | No `LICENSE` file yet. Owner decides. |
| Hosting | Render free to start; paid plan removes sleep | See `docs/DEPLOY.md` |
| New logo | Later | Not designed yet |
| Name of the second mode | Blitz (English) and Kilat (Indonesian) are working names | Decide before building |
| ON claim accused on an impossible hand | Decided: taunt only, no cards | See `docs/PLAN_NEXT.md` |

## 8. Ideas for later (not planned work)

These were mentioned during development and are not built.

The planned work with rules and tables is in `docs/PLAN_NEXT.md`: an Impossible button for Classic mode, a second race mode, casual versus ranked play, accounts and a ladder. The items below are looser ideas.

- **Per-character skills**, for example a one-time hint for one character. Needs balance rules so bluffing stays the core.
- **Skins and cosmetics** for the nine characters.
- **Accounts, ranked play, leaderboard.** Needs a database and sign-in. Would also push the design toward shared storage, which fits a move away from in-memory rooms.
- **Business side:** cosmetic purchases or sponsorship, not pay-to-win. Needs a legal and payment review first.
- **Shared room store (Redis)** so rooms survive restarts and the server can scale. Also unlocks hosts like Vercel.
- **Optional rule:** start the countdown only after someone flips a switch.
- **More languages.**
- **Analytics-free feedback review:** a small page to read feedback instead of Discord only.

## 9. Working agreements

- Branch per change, pull request into `main`, never push to `main` directly.
- README and docs in English, game rules and in-game default text also in Indonesian.
- No emoji in the UI or docs.
- Webhook and other secrets never go into code, commits, logs or chat.
