# Roadmap

Each track owns its files, so they can move at the same time. Changes to shared
files (`main.ts`, `sim.ts`, `roster.ts`) go in on their own.

| Track | Files | Next |
| --- | --- | --- |
| Gameplay | `sim/` | Difficulty steps; Se Yong wins only about 34% of matches; Marinn and Yin are a little weak |
| Faces and hair | `web/src/heads/` | Zi Jya, Shi Yuki and Chong Wey are the hardest to recognise |
| Bodies and clothes | `mesh.ts`, `body.ts`, `kit.ts`, `outfits.ts` | Chests bulge like a barrel; ragged collar edges |
| Movement | `athlete.ts`, `poses.ts` | Footwork, backhands, more of each player's own manner; Gaade hides his face at rest |
| Sound and feel | `audio.ts`, `burst.ts`, `streak.ts`, `marks.ts` | Approve the stroke sounds by ear on `/sounds.html`, then delete it with `sounds-view.ts` and `dev/old-audio.ts`; feedback on a clean hit |

Also untested: several keys held at once on a real keyboard.
