# Hushwick

A party game of secret roles for 4 to 12 friends. It runs in the browser on any phone or PC, with no app and no account. Open a lobby, share the four-letter code, and find out who is lying.

<p>
  <img src="docs/home.png" width="640" alt="The start page, with twelve silhouette portraits to choose from">
</p>
<p>
  <img src="docs/night.png" width="210" alt="A night, where you pick a player">
  <img src="docs/day.png" width="210" alt="The discussion the next day">
  <img src="docs/vote.png" width="210" alt="The vote">
</p>

## Put it online

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/ilovecats81all/hushwick)

Press the button, sign in to Render with GitHub and confirm. You get an address you can share with everyone. On the free plan, the game goes to sleep after 15 quiet minutes, and the next visitor waits about a minute.

GitHub Pages can't run this game, because lobbies need a server.

## How to play

1. Everyone gets a secret role. The impostors know each other.
2. The village meets and elects a **mayor**, whose vote counts as one and a half.
3. **Night:** everyone picks what to do. An impostor either kills or uses their ability, so several people can die in one night.
4. **Morning:** you hear who died, and you read what you learned.
5. **Vote:** it takes more than half of the living to send someone away. Not voting counts as a no.

The village wins when every impostor and every killer is gone. The impostors win when they make up half of the living. Neutral roles have goals of their own.

| Role | Side | Ability |
|---|---|---|
| Doctor | Innocent | Saves one player from being killed |
| Insane | Innocent | Believes they have another innocent role. Their ability does nothing and their information is false |
| Police | Innocent or impostor | Keeps a player at home, so their ability fails |
| Lookout | Innocent or impostor | Sees who visits a player |
| Investigator | Innocent or impostor | Gets two possible roles for a player, one of them real |
| Trapper | Innocent or impostor | Catches one visitor at a house |
| Snitch | Innocent or impostor | Learns a role, once. Everyone sees them point |
| Provoker | Innocent or impostor | Gives a player two votes before the vote starts, twice |
| Tracker | Innocent or impostor | Sees where a player went |
| Cleaner | Impostor | Hides a player's role for good |
| Blamer | Impostor | Makes a player look like an impostor, twice |
| Survivor | Neutral | Has three shields. Wins by being alive at the end |
| Serial Killer | Neutral | Kills first and leaves no trace. Wins alone |
| Bomber | Neutral | Plants dynamite, then sets it all off at once. Wins alone |
| Thief | Neutral | Kills a player and takes their role and side |
| Sorcerer | Neutral | Kills by naming a player's role. A wrong guess is deadly. Wins alone |
| Haunter | Neutral | Wins by being voted out, and takes the owner of their candle along |

The host can let the game draw a balanced set of roles, or pick every role by hand.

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

Role symbols from [game-icons.net](https://game-icons.net) by Lorc, Delapouite and contributors, CC BY 3.0. Fonts: Besley and Libre Franklin, SIL Open Font License. QR codes: qrcode-generator by Kazuhiko Arase, MIT.

The rules are inspired by Feign by Teneke Kafalar Studios. Hushwick is an unofficial fan project with its own name, texts and art.
