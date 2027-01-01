# BAD2027

A 3D badminton game for the keyboard, and for touch on phones, made for fun and meant to look and feel polished. Read `README.md` for how it fits together and `docs/roadmap.md` for the tracks and who owns which files.

- Focus on what is inside the court: strokes, movement, players. The hall can stay simple.
- Played with the keyboard, and by touch on phones, on the same page. Every new feature must work with both. Two modes: a match against the computer and practice with the machine.
- Players must be recognisable at a glance: face, hair, skin, outfit and manner. Closer is better. Names stay altered, except Nguyễn Tiến Minh, as the user wants, and logos are invented.
- Women are weaker than men in some respect, never in all.
- Never commit reference photos. They live in `ref/`, which Git ignores.
- Everything is made in code, apart from the CC0 skeleton and hands, the CC0 head that Chiharu Shinda's face alone is bent from (`web/public/models/head.bin`) and the CC0 recordings of squeaking shoes (`web/src/sounds`): no photo textures, downloaded models or other sound files.
- Keep a frame well under 8 ms at 1168 x 730.
- Judge visual work from real renders, close up and at playing distance.
- After a change run `cd web && pnpm check`, `pnpm screens` when a screen or a style changed, and `sh sim/check.sh` when `sim/` or `roster.ts` changed. After changing movement run `bun dev/motion.ts 60` in `web/`; the racket must still meet the shuttle.
- Keys and touch buttons are named in `web/src/actions.ts` and nowhere else. Only `web/src/device.ts` asks what the game runs on. The game, menus and texts speak of actions, as in "Hold {smash}".
- Project files are in English: compact code, comments that say why, no dead code.
