# Hushwick

A party game of secret roles for 4 to 12 friends. It runs in the browser on any phone or PC, with no app and no account. Open a lobby, share the four-letter code, and find out who is lying.

<p>
  <img src="docs/home.png" width="230" alt="The start screen, with a villager in a lit house">
  <img src="docs/night.png" width="230" alt="The night screen, where the Police pick a house">
  <img src="docs/vote.png" width="230" alt="The vote screen at dusk">
</p>

## Put it online

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/ilovecats81all/hushwick)

Press the button, sign in to Render with GitHub and confirm. You get an address you can share with everyone. On the free plan, the game goes to sleep after 15 quiet minutes, and the next visitor waits about a minute.

GitHub Pages can't run this game, because lobbies need a server.

## How to play

1. Everyone gets a secret role. The impostors know each other.
2. **Night:** everyone taps a house. A window goes dark when that player is done.
3. **Morning:** you hear who died, and you read what you learned.
4. **Day:** talk, then vote. The most votes goes. A tie saves everyone.

The innocents win when every impostor is out. The impostors win when they make up half of the living.

| Role | Side | Power |
|---|---|---|
| Villager | Innocent | None |
| Doctor | Innocent | Saves a player from the impostors |
| Police | Innocent | Locks a player up, so their plan fails |
| Investigator | Innocent | Learns two roles, one of them true |
| Lookout | Innocent | Sees who visits a house |
| Trapper | Innocent | Catches everyone who visits a house |
| Insane | Innocent | Believes they have one of the powers above. It does nothing, and what they learn is made up |
| Impostor | Impostor | Kills with the team |
| Silencer | Impostor | Takes a player's voice for a day |
| Fool | Alone | Wins by being voted out |

## Two ways to play

The host picks one in the lobby, and can switch during a game from the **?** menu.

- **Online:** voice and text chat. The dead hear the living, but the living never hear the dead.
- **Same room:** for home or the pub. Voice and chat are off, and your role stays hidden until you press and hold.

Playing alone or a few people short? The host can add bots.

## Run it on your own computer

You need [Node.js](https://nodejs.org) 20 or newer.

```
npm install
npm start
```

Open http://localhost:3000. Browsers only allow the microphone on `localhost` or on an `https` address.

`npm test` checks the rules, the secrets and the server.

## If voice doesn't connect

Voice goes directly from player to player, and some mobile and work networks block that. A TURN server fixes it. Get one from any provider and set these in Render under Environment: `TURN_URL`, `TURN_USERNAME` and `TURN_CREDENTIAL`. The browser has to receive these values, so use ones made for this game only.

## Credits

Fonts: Grandstander and Figtree, SIL Open Font License. QR codes: qrcode-generator by Kazuhiko Arase, MIT.
