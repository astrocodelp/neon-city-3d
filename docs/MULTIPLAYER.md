# Crew rooms (online co-op)

Up to three players share one city, one contract and one police force. Web, phone and Steam players
use the same rooms, so they can play together.

## Rules

- **Quick match** fills an open public room first. Otherwise three waiting players start at once, and two
  start after 8 seconds with the third seat left open.
- **Private room**: made on the start screen. Its six-letter code (or the invite link) is the only way in;
  it is never listed and quick match never uses it.
- The host picks the contract (phone, Crew). The pot is the normal pay plus 50 % for each extra player.
  The first two tasks can be done at the same time, except in *Harbor Ghost* and *Heights Ransom*.
- The getaway needs a car and the whole crew; after 30 seconds it goes on without those who are missing.
  The pay is split between everybody who stands at the fixer.
- Friendly fire is always on.
- A player without health is down for 20 seconds. A friend within 3 m for 3 seconds gets them up again,
  otherwise they wake at the clinic. The contract is lost when everybody is down.
- Nothing pauses in a room. Money, wanted level and progress in a room do not touch the player's own save;
  heist pay is added the next time their own game starts.

## Who decides what

| Part | Owner |
|---|---|
| Seats, host, contract, who is down, payout, reach and pace of shots | room server (`server/room.js`) |
| Matchmaking | `server/queue.js` |
| A player's movement and health | that player's game |
| Police cars, officers, helicopters, wanted level | the host's game (`js/net/crew-police.js`) |
| Traffic and pedestrians | each game its own |

If the host leaves, loses the connection or hides the game for 10 seconds, the next player takes over
the police. A lost connection keeps its seat for a minute and comes back by itself.

There are no accounts, so a modified game can still cheat about its own position and health.

## Files

`js/net/protocol.js` checks every message on both sides. `link.js` is the connection, `smooth.js` draws
others between two known positions, `crew.js` ties it to the game, `crew-ui.js` is the interface,
`police-mirror.js` shows the host's police to the others, `crew-bank.js` keeps the pay.

## Run and test

```
npm start                                # the game with rooms on the same port; open it in two windows
node --test tests/crew-*.test.mjs        # rules, queue and real sockets
npm run test:e2e -- crew-browser         # three real browsers, everything from code to payout
CREW_DELAY=200 npm run test:e2e -- crew-browser   # the same with 200-300 ms each way
npx wrangler dev -c server/wrangler.jsonc         # the Cloudflare version, then:
CREW_URL=ws://127.0.0.1:8787 node --test tests/crew-network.test.mjs
```

## Go live

The room server is online at `wss://neon-city-crew.neon-city-3d.workers.dev` and the public game uses it.
It allows 60 new connections a minute from one address, so wait a minute between
test runs. `CREW_URL=wss://... npm run test:e2e -- crew-browser` plays the browser test on it.

1. `npx wrangler deploy -c server/wrangler.jsonc` after a change in `server/` or `js/net/protocol.js`.
2. Put it in `CREW_SERVER` in `js/net/link.js` (`wss://...`) and in `connect-src` in `vercel.json`.
   A test checks that both agree. Without an address the game hides the crew box.
3. `CREW_URL=wss://... node --test tests/crew-network.test.mjs` against the live server.
4. Deploy the site. Expo loads the site; the Capacitor and Steam builds carry their own files and need a
   new build. Bump `VERSION` in `protocol.js` when messages change: older games are told to update.

## Steam

`desktop/steam-crew.cjs` makes a private Steam lobby that only carries the room code. "Steam friends"
opens Steam's invitation window; accepting it opens the room, also when the game was closed. The lobby
logic is tested with a stand-in for Steam, and with test ID 480 the real client makes the lobby and keeps
the code. The overlay is on for Windows only; elsewhere the button copies the invitation and opens the
Steam friends list. Accepting a real invitation needs two computers and two accounts and has not been
tried yet; with 480 both games must be open, because Steam would start Spacewar otherwise.
