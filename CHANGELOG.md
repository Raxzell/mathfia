# Changelog

Mathfia is in beta. Versions follow `MAJOR.MINOR.PATCH`. The number lives in `js/version.js` and `package.json`, is shown at the bottom of the settings sheet, and is sent with every feedback message.

## Unreleased

- **3-2-1 before an online game starts** (Classic and Blitz): after the host presses Start, a big countdown shows over the lobby, then the table appears. Solo does not have it.
- **Countdown before the accusation** (Classic): when the round locks, the accuser is fixed for 3 seconds with a countdown. In that time a player whose lamp is lit can still turn it off, which cancels the accusation and returns to observing (same clock, so a round cannot be stalled). Nobody can turn a lamp on, so the last player to press cannot move the accusation onto someone else.
- **English by default**: a first visit opens in English (it was Indonesian). A saved choice still wins. The language buttons read EN, then ID.
- **Stronger rejoin**: a dropped seat is held for 90 seconds (was 45). The seat is also remembered across tabs, so after closing the tab, Play online shows "Back to room CODE".
- **Remove a player**: the host taps the x on a lobby photo, or uses the player list in Settings during a game, and taps again to confirm. The removed player cannot join that room again (same browser ID, or same IP with the same name). IPs stay in server memory only and are never sent to other players.
- **Coming back to your own seat**: a player who left and joins again with the code or from the list (same browser, or same IP and name) gets their own seat back with its score or cards, not a bot seat. This works even when join during a game is off.
- **Join during a game** (host option, off by default): a new player takes a bot seat, with its penalty cards or score, at the next round. Until then they watch, with a note at the top.
- **Find room** keeps rooms that are playing, with "Round 5/13". Join is lit only when the room allows joining during a game and a bot seat is free.

- **Room name**: the host can name the room at the top of the room settings (up to 24 letters, no links). Empty means "Room <host>" / "<host>'s room", shown in each player's own language. The name is shown in the room list and in the lobby info line.
- **Find room**: cards show the room name large, "by <host>" and the code small, then Classic or Blitz and the time. A search box filters by room name (or exact code), together with the mode and time filters. On phones the tags, player count and Join sit on a second line, so long names have room.
- Find room: mode filter (All, Classic, Blitz) next to the time filter.
- New site icon: a white 24 card with fox ears.

## 0.4.0

- **Blitz online**: the host picks Classic or Blitz in the room settings. Blitz rooms take 2 to 8 players and up to 7 bots, with 10, 15 or 20 rounds or a custom length (5 to 30), and a preset or custom time (20 to 180 seconds). Players and bots are set with sliders that stop at each number, with a number box next to them. The case-board lobby and the score strip handle 8 seats. The room list marks Blitz rooms.
- **Blitz tutorial** (5 illustrated steps) in How to play, and a link from the solo screen.
- Solo Blitz: custom time per round (20 to 180 seconds, in steps of 5) next to the 30, 45 and 60 presets.
- **Blitz mode** (solo against 3 bots). Everyone gets the same four cards, which always make 24. The faster you are, the more points you get (100 down to 10, +20% for the first correct answer). Every correct answer cuts one part in (players + 1) of the time left (a fifth with 4 players, a ninth with 8), never below 10 seconds. 30, 45 or 60 seconds per round. 10, 15 or 20 rounds. Highest score wins, top 3 on the podium.
- **Combine calculator** for Classic and Blitz: tap a number, a sign, then another number. The two become one new number, so brackets are never typed. The old way (type the formula) is one tap away and the choice is remembered.
- In Classic with Combine, Submit only lights up when the result is 24.
- Solo screen: choose Classic or Blitz.
- Version number in the settings sheet.

## 0.3.0

- Impossible button, with its own timeout and accusation rules.
- Solo pause while a sheet is open or the tab is hidden.
- Background music (calm and tense), louder sound, fixes for crackling on phones.
- Rules in English (`RULES.md`) and Indonesian (`RULES.id.md`).
- Ace shows "= 1 or 11", site icon, menu title "Make 24, Trust No One".

## 0.1.0

- First public beta on Render: solo with bots, online rooms, characters, tutorial, feedback form.
