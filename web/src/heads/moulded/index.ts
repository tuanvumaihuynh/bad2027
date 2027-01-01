// The moulded head: MakeHuman's (CC0), bent to a player's numbers, with a neck of its own that
// runs onto the body under the collar. Only a face with a `bend` in ../data.ts has one.
import type { PlayerId } from "../../roster"
import { HEADS } from "../data"
import type { Sculpture } from "../index"
import { clothMaterial } from "../paint"
import { PAINTED, eyeGeometry, mould, skinGeometry, skull } from "./base"
import { clothGeometry, hairGeometry, hairline } from "./hair"
import { Hang, trunk } from "./neck"
import { eyeMaterial, hairMaterial, skinMaterial, skinShadow } from "./paint"

export function moulded(id: PlayerId, seed: number): Sculpture {
  const { face, hair } = HEADS[id], m = mould(face), l = skull(m)
  return {
    skin: skinGeometry(m, hairline(hair), trunk(id)), eyes: eyeGeometry(m), hair: hairGeometry(l, hair, seed), cloth: clothGeometry(l, hair),
    paint(live) {
      const neck = new Hang(id)
      return {
        skin: skinMaterial({ ...face, ...PAINTED }, hair.color, hair.fade, live, neck), shadow: skinShadow(neck), neck,
        eyes: eyeMaterial({ ...face, ...m.open }, live, [m.eye[0], m.eye[1] - m.open.eyeY + 22]),
        hair: hairMaterial(face, hair.color, hair.tips!, hair.shine, live), cloth: clothMaterial(face, live),
      }
    },
  }
}
