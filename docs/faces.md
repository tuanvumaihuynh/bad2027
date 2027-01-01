# Faces

Every face is a set of numbers in `web/src/heads/data.ts`, corrected by the
measurements in `fit.json`. `sculpt.ts` shapes the head, `hair.ts` grows the hair
and `paint.ts` colours the skin, brows, lips and eyes. Chiharu Shinda's head alone is
made in another way, [described below](#the-moulded-head).

A player should be recognisable with the name hidden. Stay close to life and push
what sets a person apart only slightly past it. No photo is ever used as a texture.

![All faces before and after the resting references](faces.jpg)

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
5. `node tools/face/fit.mjs shot.png` moves `fit.json` one step towards the targets.
   Repeat from step 3 until the errors settle. It overwrites corrections made by
   hand, so commit first.

The detector pulls eyes, brows, noses and lips towards an average face, and takes
a neck for a jaw when they are equally wide. So `fit.mjs` only places the features
and fits the outlines it can see; the rest is judged by eye in `data.ts`.
Outlines and brows set by hand are listed under `UNSEEN` in `measure.mjs`.

## The moulded head

Chiharu Shinda has `bend` in `data.ts`, and a face with that field is not sculpted but
moulded, in `web/src/heads/moulded/`. `index.ts` chooses between the two.

`web/public/models/head.bin` holds MakeHuman's head (CC0) and the changes her `bend` names,
74 KB in all. `bun tools/face/base.mjs` bakes it from MakeHuman's data; amounts can be tuned
freely, but naming another change needs a new bake. Her face is made in two steps:

1. `bend` mixes the named changes, such as `"cheek-volume": 0.35`. They give the anatomy:
   bones, the bridge of the nose, lids. A negative amount is the opposite shape.
2. The lengths, such as `eyeX`, `mouthW` or `jawW`, then say where things are, and a
   smooth warp carries the features there. Numbers that only shape the sculpt, such as
   `cheek` or `noseH`, have no effect.

The head brings its own neck. Under the collar it runs onto the body, whose own skin is
cut off there (`outfits.ts` sets `cut` in her `Build`, and `mesh.ts` and `body.ts` follow it),
and it bends with the body's bones. `athlete.ts` moves it, and lets her tip a turned head back less far. `bun dev/neckcheck.ts`
in `web/` proves that there are never two necks.

## Check

`node tools/face/check.mjs [folder]` takes 15 to 30 seconds and fails when:

- a reference has an open or smiling mouth, or is turned away (Gaade, with slightly
  parted lips, is a listed exception);
- a fitted feature is more than 3 mm from its target. Outlines marked "by eye" are
  not checked, which is most of them: only Zi Jya's face has all its widths measured;
- teeth show at rest, or do not show with effort;
- an eye can be seen through from any of eight sides;
- two runs differ, a head has over 24,000 triangles, or more than one frame in 20
  takes 8 ms at 1168 x 730.

It needs no photos and leaves its renders in the folder. It cannot tell whether a
face looks like the player: judge that from the renders, close up and at playing distance.
