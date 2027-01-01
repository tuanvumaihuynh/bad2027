# Roadmap

Each track owns its files, so they can move at the same time. Changes to shared
files (`main.ts`, `sim.ts`, `roster.ts`) go in on their own.

| Track | Files | Next |
| --- | --- | --- |
| Gameplay | `sim/` | Computer against computer, attacking beats patience: Se Yong, Momoto and Minh win 20 to 35%, Axelson 69% (`node sim/roster.mjs`). Against a user it is the other way round, so `STYLES` alone cannot even out both |
| Faces and hair | `web/src/heads/` | Zi Jya, Shi Yuki and Chong Wey are the hardest to recognise |
| Bodies and clothes | `mesh.ts`, `body.ts`, `kit.ts`, `outfits.ts` | The neck bulges when the head tips far back; shirt hems stand off the thigh in a deep lunge |
| Movement | `athlete.ts`, `poses.ts` | Footwork, backhands, more of each player's own manner; Gaade hides his face at rest |
| Online | `worker/`, `infra/`, `web/src/net/`, `online.ts` | See below |
| Sound and feel | `audio.ts`, `sounds/`, `burst.ts`, `streak.ts`, `marks.ts` | Feedback on a clean hit |

Also untested: several keys held at once on a real keyboard.

## Phones

Done: a match against the computer, practice and the lesson by touch, with lighter graphics. Tried only with the touch events of Chrome.

- Play on real phones: the feel of the sticks, sound on an iPhone, notches, heat and frame rate.
- Two people by touch over a real connection, and the room screen with the keyboard of a phone.
- Crop the faces on the select screen closer, from chin to hair, so that they can be told apart in a small tile.
- Polish the menus for fingers, gestures in a replay, and an icon for the home screen.
- A touch button for the taunt, which has only a key so far.
- Choosing the shuttles of the practice machine on court, and its pace, which has no button yet.

## Online play

Two browsers run the same `sim.wasm`, send only key presses and roll back when a
late one changes the past. Presses go through Cloudflare's Realtime SFU, or
through a WebSocket where UDP is blocked.

Done: the rules for two people, rollback, and rooms by invite link. A match between friends has no
replays, since they would stop a game that the other is still playing.

- Play over real networks. It is built for up to 90 ms one way; the room warns above that.
- Highlights on the result screen, where they stop nobody.
- Find an opponent. One queue pairs people with a low delay first, then whoever has waited
  longest, and they play the computer meanwhile. It uses the same rooms.
