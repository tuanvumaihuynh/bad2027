# Roadmap

Each track owns its files, so they can move at the same time. Changes to shared
files (`main.ts`, `sim.ts`, `roster.ts`) go in on their own.

| Track | Files | Next |
| --- | --- | --- |
| Gameplay | `sim/` | Difficulty steps; Se Yong wins only about 34% of matches; Marinn and Yin are a little weak |
| Faces and hair | `web/src/heads/` | Zi Jya, Shi Yuki and Chong Wey are the hardest to recognise |
| Bodies and clothes | `mesh.ts`, `body.ts`, `kit.ts`, `outfits.ts` | The neck bulges when the head tips far back; shirt hems stand off the thigh in a deep lunge |
| Movement | `athlete.ts`, `poses.ts` | Footwork, backhands, more of each player's own manner; Gaade hides his face at rest |
| Online | `worker/`, `infra/` | See below |
| Sound and feel | `audio.ts`, `burst.ts`, `streak.ts`, `marks.ts` | Feedback on a clean hit |

Also untested: several keys held at once on a real keyboard.

## Online play

Two browsers run the same `sim.wasm`, send only key presses and roll back when a
late one changes the past. Presses go through Cloudflare's Realtime SFU, or
through a WebSocket where UDP is blocked.

1. Measure real networks with the probe page. Go on if one-way delay is usually under 90 ms.
2. Done: `sim_versus` steps a match between two people by the same rules at both ends.
3. Rollback, tested on made-up networks of 50 to 200 ms with jitter and loss.
4. Rooms by invite link: no accounts or ranking. Both pick a player and a racket and see the
   delay, then the match starts when both are ready. A lost connection has about 10 seconds to
   come back, and after that the match ends without a winner. Rematch keeps the room.
   Replays stop a match against the computer, and two players cannot stop each other: settle a rule first.
5. Later: find an opponent. One queue pairs people with a low delay first, then whoever has
   waited longest, and they play the computer meanwhile. It uses the same rooms.

Nothing online shows in the game until step 4 is done, because `main` is live.
