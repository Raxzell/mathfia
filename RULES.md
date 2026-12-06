# Mathfia Rules

English version. Bahasa Indonesia: [RULES.id.md](RULES.id.md)

> **Make 24. Trust no one.**

## The idea

- 4 players sit at the table: you and 3 bots.
- Each round, 4 cards are dealt face up in the middle.
- Build a formula that equals **24**.
- You may lie about having found an answer.
- After 13 rounds, the player with the **fewest penalty cards** wins.

---

## Cards

The game uses 1 deck of 52 cards, no Jokers. The deck is shuffled once at the start.
Each round takes 4 cards, so 13 rounds use the whole deck. No card appears twice.

| Card | Value |
|---|---|
| Ace (A) | 1 **or** 11, your choice |
| 2 - 10 | Face value |
| J, Q, K | 10 |

With more than one Ace, each Ace can take its own value.

---

## Building a formula

- You must use all four cards, each **exactly once**.
- Allowed operators: `+` `−` `×` `÷` and brackets `( )`.
- Values in the middle of a calculation may be fractions. Example: `8 ÷ (3 − 8 ÷ 3) = 24`.
- A minus sign in front of a number is not allowed. Example: `−2 + ...` is rejected.
- Cards cannot be joined into one number. Example: the cards 2 and 4 cannot become 24.

Some hands are **impossible**, for example 2-2-2-2. This happens in about 1 of 5 rounds.

---

## How a round works

### 1. Observe phase

The four cards are shown. The length of this phase follows the choice in the menu:

| Choice | Time |
|---|---|
| Relaxed | 120 seconds |
| Normal (default) | 90 seconds |
| Fast | 45 seconds |

Every player has a switch:

| Switch | Meaning |
|---|---|
| **Can answer** (ON, lamp lit) | "I found it" |
| **Not yet** (OFF) | "I have not found it" |

- You can turn your switch on and off as often as you like during this phase.
- Turning it on does not have to be honest. That is the bluff.
- Switches lock when the observe phase ends.

### 2. Round ends: an accusation

| Situation | Who accuses |
|---|---|
| 3 players ON, 1 player OFF | The player still OFF |
| All four players ON | The player who turned ON last |

The accuser picks one player who is ON.

- If you are the accuser, you have **15 seconds** to choose. If you do not, the system picks at random.
- If a bot is the accuser, the bot chooses by itself.

### 3. Round ends: time runs out

| Situation when time runs out | Result |
|---|---|
| Nobody is ON | The 4 cards are discarded. No penalty. |
| 1 player ON, 3 players OFF | Each OFF player gets 1 card. 1 card is discarded. |
| 2 players ON, 2 players OFF | Each OFF player gets 2 cards. |

Players who are ON are safe.

### 4. Proof phase

The accused player has **30 seconds** to prove the formula.

- **You are accused:** tap cards and operators to build a formula, then press **Send formula**.
  An incomplete formula is rejected, and you may try again while time remains.
- **A bot is accused:** the bot shows its formula if it really found one. If it was only bluffing, it fails.

| Result | Who takes the 4 penalty cards |
|---|---|
| Formula correct (= 24) | **The accuser** |
| Formula wrong (not 24) | **The accused** |
| 30 seconds run out | **The accused** |

### 5. Round result

The result is shown for 8 seconds, then the next round starts by itself.
If nobody proved it, the game shows one example solution. If the hand is impossible, the game says so.

---

## The Impossible button

Next to your switch there is an **Impossible** button. Press it when you are sure the four cards cannot make 24.

- Impossible also lights your lamp. Other players see a lit lamp and cannot tell Impossible from Can answer.
- Impossible counts as lit for locking the round and for who accuses.
- You can switch between Can answer, Impossible and off at any time during the observe phase.
- After the round, everyone sees who said Impossible.

### Time runs out

| Hand | Your choice | Result |
|---|---|---|
| Impossible | Impossible | Safe |
| Impossible | Can answer | Safe, but the result calls you a pretender |
| Impossible | Off, and someone said Impossible | 1 card each for every player still off |
| Impossible | Off, and nobody said Impossible | Normal split, as above |
| Has an answer | Impossible (wrong) | Counts as off in the split |

### Accused

In the proof phase the accused can press **Impossible** instead of building a formula. If the accused chose Impossible earlier and time runs out, it still counts as Impossible.

| The accused says | Hand | Who takes 4 cards |
|---|---|---|
| Impossible | Impossible | **The accuser** |
| Impossible | Has an answer | **The accused** |
| A formula, or nothing | Impossible | Nobody. 4 cards are discarded and the accused is called a pretender. |

A lamp that lit up without an answer and was never caught is the heart of the game, so it is not punished on an impossible hand.

---

## End of the game

After round 13, the scoreboard shows each player's penalty cards.

| Position | Status |
|---|---|
| Fewest penalties | **Winner** |
| Most penalties | **Loser** |
| All penalties equal | **Draw** |

If several players tie for the fewest, they all win. If they tie for the most, they all lose.

On the scoreboard, each bot's personality is also revealed.

---

## Keyboard controls

| Key | Action |
|---|---|
| `Space` | Turn the switch on or off (observe phase) |
| `+` `-` `*` `x` `/` `(` `)` | Add an operator (proof phase) |
| `Backspace` | Remove the last step |
| `Enter` | Send the formula |

Cards must still be tapped or clicked.

---

## Building the formula: Combine or Type

There are two ways to enter a formula. Both follow the same rules.

- **Combine** (default): tap a number, a sign, then another number. The two become one new number. Repeat until one number is left. Brackets are never typed, so the order of operations cannot go wrong. An Ace shows two buttons, 1 and 11.
- **Type**: tap cards, signs and brackets in order, like a normal calculator. Multiplication and division come before addition and subtraction.

Switch with the small button in the formula line. The choice is remembered. In Classic with Combine, Submit only lights up when the result is 24.

---

## Blitz mode

Blitz is a race. There is no switch, no accusation and no Impossible button.

- Everyone gets the same four cards. They always make 24.
- Each round lasts 30, 45 or 60 seconds (45 by default). Every correct answer cuts a part of the time left: one part in (players + 1). With 2 players that is a third, with 4 a fifth, with 8 a ninth. The time never drops below 10 seconds this way, and under 10 seconds there is no more cut.
- Others only see that you are correct, never your formula.
- Points: 100 at the very start, falling to 10 at the end of the round. The first correct answer gets 20% extra.
- With Combine, a result of 24 is sent at once. With Type, a wrong formula makes you wait 1.5 seconds before the next try.
- 10, 15 or 20 rounds. The highest score wins. Equal scores share a place. The top 3 stand on the podium.
- Solo: against 3 bots. Easy, Normal and Hard change how often and how fast the bots solve. Pick 30, 45 or 60 seconds, or your own time from 20 to 180 seconds.
- Online: the host picks Blitz in the room settings. 2 to 8 players, up to 7 bots (always Normal), 10, 15 or 20 rounds or a custom length from 5 to 30, and a time preset or a custom time from 20 to 180 seconds. A player who leaves is not replaced; their score stays on the board. If fewer than 2 players are left, the game ends.
- A 5-step Blitz tutorial is in How to play.

---

## Pause (solo only)

In solo mode the game pauses while the settings sheet or another sheet is open, and while the browser tab is hidden. All timers and the bots stop. The cards and the calculator are covered while paused, so pausing does not give you extra thinking time. Online games cannot be paused, because the other players keep playing.

---

## Tips

- A bot whose lamp lights up fast is not always honest.
- If the hand looks hard, turning ON early can save you from having to accuse.
- But if you are accused and cannot prove it, you take 4 cards.

---

## Online rules

The rules below apply to online games and already run on the server. The solo mode above stays the same.

### How to play online
- **Create room**: you become the host. A new room is always private, with a 5-character code.
- **Find room**: pick from the list of open rooms. The list can be filtered by speed.
- **Use code**: type a code from a friend, or open the link `/r/CODE`.
- The game starts only when the host presses **Start**, not when the seats are full.
- Each player picks a character. Two humans in one room cannot use the same character.

### Room settings (host only, lobby only)
| Setting | Choices |
|---|---|
| Observe time | 120, 90, 45 seconds, or a custom value from 20 to 180 seconds |
| Players | 2 (one against one), 3, or 4 |
| Bots | 0 to 3. At most the number of seats minus 1. |
| Game length | 1, 2, or 3 decks (13, 26, 39 rounds) |
| If someone leaves | Replaced by a bot, or the game continues without them |
| Room | Private or Public (shown in Find room) |

Bots in online games are always Normal level. The Easy, Normal and Hard levels exist only in solo mode.

### Table
- 2 to 4 seats. Each seat holds a human or a bot.
- Bots are optional. Two players without bots is allowed.

### Game length
| Decks | Rounds |
|---|---|
| 1 | 13 |
| 2 | 26 |
| 3 | 39 |

The deck is reshuffled every 13 rounds. Penalties keep adding up.

### When a round locks
A round locks as soon as **at most 1 active player is still OFF**.

| Players | Locks when |
|---|---|
| 2 | 1 ON, 1 OFF |
| 3 | 2 ON, 1 OFF |
| 4 | 3 ON, 1 OFF |

The OFF player accuses. If everyone is ON, the player who turned ON last accuses.

### Time runs out
Same as above: each OFF player gets `floor(4 / number of OFF players)` cards, and the rest are discarded.
With 3 players: 1 ON, 2 OFF means each OFF player gets 2.

### Players who leave
- A player who leaves in the middle of a round keeps the seat until the round ends.
  If they are accused and do not answer, time runs out and they take 4 cards.
- At the round boundary, the host's earlier choice applies:

| Host choice | What happens |
|---|---|
| Replace with a bot | A bot takes the seat. The penalties stay. |
| Continue without them | The seat is marked as left. The penalties stay, and they count as a loss. |

- If only 1 active player remains, the game ends.
- Online, the next round starts by itself after 8 seconds. There is no "Next" button.

### Reconnect and emotes (3c)

- A disconnected player keeps the seat for 90 seconds. Leaving with the button means leaving at once.
- If the tab was closed, a new tab shows "Back to room CODE" in Play online while the seat is held.
- A replacement joins at the round boundary: a bot, or continue mode (the player who left counts as a loss).
- The game ends when fewer than 2 players are active.

### Host controls

- **Remove a player.** The host taps the small x on a photo in the lobby, or opens Settings during a game. A second tap confirms. In a game, the removed player leaves like a player who quit (replaced by a bot at the round boundary, or out). A removed player cannot join that room again: the room blocks the same browser, or the same IP with the same name. This is a fence, not a real ban, because there are no accounts yet. The block ends when the room closes.
- **Join during a game** (off by default). A new player takes a bot seat with its penalty cards (Classic) or score (Blitz), so joining late gives no advantage. The player watches until the next round, then plays. Without a free bot seat, nobody can join.
- **Room list.** Rooms that are playing stay in Find room with "Round 5/13". Join is only lit when joining during a game is allowed and a bot seat is free.
- The host sets time, players, bots, decks and leave mode with the Settings button in the lobby.
- Emotes: 4 choices, a 3 second cooldown per player.
