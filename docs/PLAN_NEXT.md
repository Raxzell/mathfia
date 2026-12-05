# Mathfia: plan for the next features

Status: item 1 (Impossible button) is built and merged. Item 2 (Blitz) is built for solo play against bots in version 0.4.0, together with the Combine calculator; Blitz online is next. The rest is planning only. Written 2026-12-04 after the beta went live.
Language: English, like the other docs. Names marked "working name" are not final.

## Order of work

| # | Item | Needs accounts | Size |
|---|---|---|---|
| 1 | Impossible button in Classic mode (built) | No | Medium |
| 2 | Second mode, Blitz (solo built in 0.4.0; online 2 to 8 players still to do) | No | Large |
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
