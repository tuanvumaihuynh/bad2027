# Faces

Every face is a set of numbers in `web/src/heads/data.ts`. `base.ts` bends one common
head to them, `hair.ts` grows the hair and `paint.ts` colours the skin, brows, lips and eyes.

## The common head

`web/public/models/head.bin` holds MakeHuman's head (CC0) and about 200 named ways
to change it, 164 KB in all. `node tools/face/base.mjs` bakes it from MakeHuman's data.
A player gets their face in two steps:

1. `bend` mixes the named changes: `{ sex: -1, west: 0.15, "cheek-volume": 0.6 }`. They
   give the anatomy: bones, the bridge of the nose, lids. A negative amount is the opposite
   shape, and amounts past 1 soon look like a caricature.
2. The lengths, such as `eyeX`, `mouthW` or `jawW`, then say where things are, in
   millimetres, and a smooth warp carries the features there.

`neck.ts` runs the head's own neck onto the body under the collar, where it bends with the
body's bones. There is no second neck; `bun dev/neckcheck.ts` in `web/` proves it.

The skin is painted on a face that is the same for everyone (`PAINTED`), so brows and
beard are placed there and move with the shape.

A player should be recognisable with the name hidden. Stay close to life and push
what sets a person apart only slightly past it. No photo is ever used as a texture.

![All faces, at rest](faces.jpg)

## Pick resting pictures

Shape a face from an ordinary picture: mouth shut, relaxed, close to frontal.
A smile widens the nose and mouth, lifts the cheeks and narrows the eyes, so it
gives wrong numbers everywhere, not only at the lips. `gape` and `smile` in
`data.ts` describe the face at rest; teeth show only with effort in play.

Reference photos stay out of the repository, in `ref/crops/<player>_rest<n>.png`.
The first of a player's pictures is shown beside the model.

## Compare with photos

The tools need macOS (Apple Vision), Google Chrome, ffmpeg and `pnpm install` in `web/`.

1. `swiftc -O tools/face/scan.swift -o tools/face/scan`
2. `node tools/face/refs.mjs` measures the pictures and writes `targets.json`:
   numbers only, averaged for each player. Run it after changing a picture.
3. `node tools/face/browser.mjs shot.png` renders all faces at rest.
4. `node tools/face/side.mjs shot.png ref/side.png` puts each photo beside the model.
   Keep the result in `ref/`, which Git ignores: it shows the photos.
5. `/heads.html?id=wey&view=front&turn=-20&pitch=5&face={"noseW":18}` shows one face from the
   side a photo was taken, and tries other numbers without touching the file.

Start with the outline and where things sit, then eyes and brows, the mouth, the hair. Hair is
half of the likeness: a thin cap with many thin locks that run along the head.

The detector pulls eyes, brows, noses and lips towards an average face, and takes
a neck for a jaw when they are equally wide. So the check only
measures places and the outlines it can see; the rest is judged by eye.
Outlines and brows set by hand are listed under `UNSEEN` in `measure.mjs`.

## Check

`node tools/face/check.mjs [folder]` takes 15 to 30 seconds and fails when:

- a reference has an open or smiling mouth, or is turned away (Gaade, with slightly
  parted lips, is a listed exception);
- a fitted feature is more than 3 mm from its target. Outlines marked "by eye" are
  not checked, which is most of them: only Zi Jya's face has all its widths measured;
- teeth show at rest, or do not show with effort;
- an eye can be seen through from any of eight sides, on bald heads with all their skin;
- two runs differ, a head has over 24,000 triangles, or more than one frame in 20
  takes 8 ms at 1168 x 730.

It needs no photos and leaves its renders in the folder. It cannot tell whether a
face looks like the player: judge that from the renders, close up and at playing distance.
