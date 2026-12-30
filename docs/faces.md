# Faces

Every face is a set of numbers in `web/src/heads/data.ts`, corrected by the
measurements in `fit.json`. `sculpt.ts` shapes the head, `hair.ts` grows the hair
and `paint.ts` colours the skin, brows, lips and eyes.

A player should be recognisable with the name hidden. Push what sets a person
apart a little past life, and keep the style of a caricature. No photo is ever
used as a texture.

## Compare with photos

Reference photos stay out of the repository, in `ref/crops/<player>_<n>.png`.
The tools need macOS (Apple Vision) and ffmpeg.

1. `swiftc -O tools/face/scan.swift -o tools/face/scan`
2. Open `/heads.html?names=0&still=1` at 1168 x 730 and save a screenshot.
3. `node tools/face/side.mjs shot.png side.png` puts each photo beside the model.
4. `node tools/face/fit.mjs shot.png` moves `fit.json` one step towards the photos.
   It overwrites corrections made by hand, so commit first.
