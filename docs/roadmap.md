# Roadmap

Each track owns its files, so they can move at the same time. Changes to shared
files (`main.ts`, `sim.ts`, `roster.ts`) go in on their own.

| Track | Files | Next |
| --- | --- | --- |
| Gameplay | `sim/` | Difficulty steps; Se Yong wins only about 34% of matches; Marinn and Yin are a little weak |
| Faces and hair | `web/src/heads/` | Zi Jya, Shi Yuki and Chong Wey are the hardest to recognise |
| Bodies and clothes | `mesh.ts`, `body.ts`, `kit.ts`, `outfits.ts` | The neck bulges when the head tips far back; shirt hems stand off the thigh in a deep lunge |
| Movement | `athlete.ts`, `poses.ts` | Footwork, backhands, more of each player's own manner; Gaade hides his face at rest |
| Sound and feel | `audio.ts`, `burst.ts`, `streak.ts`, `marks.ts` | Feedback on a clean hit |

Also untested: several keys held at once on a real keyboard.
