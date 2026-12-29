# Hushwick: design

## Why
A public browser game of secret roles, in the style of Feign, for nights with friends. It has to work on a phone and on a PC, with no app and no account. People join a lobby with a code.

## Approaches
- **A. GitHub plus a free Node server on Render (picked).** One reliable link and a server that keeps secrets. Costs one free Render account and about a minute of wake-up time after 15 idle minutes.
- **B. GitHub Pages only, peer to peer.** Nothing to sign up for, but some mobile networks block joining and the lobby dies with the creator's phone.

## What players get
- **Lobby:** name, a vegetable villager, a 4-letter code, a link and a QR code. 4 to 12 players. Dropped players can rejoin.
- **Rounds:** secret role, night, morning news, discussion, vote, until one side wins.
- **Innocents:** Villager, Doctor, Police, Investigator, Lookout, Trapper, and Insane (believes they have another innocent role; their actions do nothing and what they learn is made up).
- **Impostors:** Impostor (the team kills one player a night) and Silencer (takes away a player's voice for a day).
- **Neutral:** Fool (wins alone when voted out).
- **Online mode:** voice and text chat. The dead can hear the living, never the other way round. Voice can fail on strict networks; text still works.
- **Same-room mode:** voice and chat are off, role details are hidden until you press and hold, and everyone taps something at night.

## Constraints
- Secrets stay on the server. A browser only gets what its player may know. An Insane player's browser is never told.
- Own name, art and characters. Nothing copied from Feign.
- One runtime dependency (`ws`). No build step.

## Builder's calls
- The village is a street of houses. A window's light goes out when that player is done for the night. The sun or moon crossing the sky is the timer.
- Bots can fill seats, so one person can try the game.
- Tie votes put nobody out. The first night has no kill by default.
