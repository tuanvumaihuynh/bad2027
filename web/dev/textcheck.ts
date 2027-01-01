// Fails when a text or a file outside src/actions.ts names a key, or a text names a control that does not exist or
// that its translation leaves out. Also when a file but src/device.ts asks what it runs on. Usage: bun dev/textcheck.ts
import assert from "node:assert/strict"
import { readdir } from "node:fs/promises"
import { actionOf, capsOf } from "../src/actions"
import { VI } from "../src/words"

const read = (file: string) => Bun.file(new URL(`../${file}`, import.meta.url)).text(), wrong: string[] = []
const names = (text: string) => [...text.matchAll(/\{([a-z]\w*)\}/gi)].map(m => m[1]).sort()
// A capital by itself is a key of the court. "A" begins sentences, so it counts only after a word like "press".
const KEY = /\[\w+\]|<kbd|(?<!\p{L})([Aa]rrows?|[Mm]ũi tên|Enter|Esc|Escape|Shift|Space|WASD|[B-HJ-Z])(?![\p{L}'’])|(?<!\p{L})([Pp]hím|[Bb]ấm|[Gg]iữ|[Pp]ress|[Hh]old|[Hh]it) A(?!\p{L})/u
// The arrows run as well and have this one sentence, as long as it is true.
assert(actionOf("court", "ArrowUp") === "up")
const raw = (text: string) => KEY.test(text.replace(/\{\w+\}|Voltrix Z|Arrow keys work too|Dùng phím mũi tên cũng được/g, ""))

for (const [en, vi] of Object.entries(VI)) {
  for (const text of [en, vi]) if (raw(text)) wrong.push(`a key in a text: ${text}`)
  for (const c of names(en)) if (!capsOf(c).length) wrong.push(`no control {${c}}: ${en}`)
  if (names(en).join() !== names(vi).join()) wrong.push(`the translation names other controls: ${en}`)
}
const html = (await read("index.html")).replace(/<(style|script)[\s\S]*?<\/\1>/g, "").replace(/<!--[\s\S]*?-->/g, "")
for (const [, text] of html.matchAll(/>([^<>]+)</g)) {
  const own = text.trim(), c = /^\{(\w+)\}$/.exec(own)?.[1]
  if (raw(own)) wrong.push(`a key in index.html: ${own}`)
  if (c ? !capsOf(c).length : own.includes("{") && !Object.hasOwn(VI, own)) wrong.push(`no such text or control in index.html: ${own}`)
}
for (const [, text] of html.matchAll(/\s(?:aria-label|title|placeholder|alt)="([^"]*)"/g)) if (raw(text)) wrong.push(`a key in a label of index.html: ${text}`)
if (html.includes("<kbd")) wrong.push("a key cap in index.html")
for (const file of (await readdir(new URL("../src", import.meta.url), { recursive: true })).filter(f => f.endsWith(".ts") && f !== "actions.ts")) {
  const code = await read(`src/${file}`)
  for (const [name] of code.matchAll(/["'](Key[A-Z]|Digit\d|Arrow(Left|Right|Up|Down)|Escape|Enter|Space|Shift(Left|Right)?)["']/g)) if (!ALLOWED(file, name)) wrong.push(`${file} knows the key ${name}`)
  if (file !== "device.ts" && /userAgent|maxTouchPoints|ontouchstart|pointerType|matchMedia\((?!"\(prefers-reduced-motion)/.test(code)) wrong.push(`${file} asks what it runs on, and not device.ts`)
  // A cap drawn by hand, and what a key types, asked outside the two files that serve text fields and focused buttons.
  if (file !== "words.ts" && code.includes("<kbd")) wrong.push(`${file} draws a key cap`)
  for (const [name] of code.matchAll(/\bcap\(\s*["'`][^)]*\)/g)) wrong.push(`${file} draws the key ${name}`)
  if (!/^(menu|replayer)\.ts$/.test(file) && /\.key\s*[!=]==?\s*["'`]/.test(code)) wrong.push(`${file} asks what a key types`)
}
// A name is typed with the keys of any text field, and a button with the focus is pressed as browsers do.
function ALLOWED(file: string, name: string) { return file === "menu.ts" && /Enter|Escape|Arrow(Up|Down)/.test(name) || file === "replayer.ts" && /Enter/.test(name) }

assert(!wrong.length, `\n${wrong.join("\n")}`)
console.log(`ok ${Object.keys(VI).length} texts name their controls by action`)
