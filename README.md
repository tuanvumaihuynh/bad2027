# BAD2027

![The main menu, with a match playing behind it](docs/home.png)

BAD2027 is a 3D badminton game that runs in the browser, for the keyboard and for touch on phones. Play
singles against the computer or a friend, or practise against a shuttle machine. There are
14 players, each with their own look, build and strengths, and 8 rackets.

The match runs in [Blood](https://blood-lang.org), compiled to about 100 KB of
WebAssembly. Three.js draws it. There are no animation files: strokes are posed in
code and solved with inverse kinematics. Sounds are synthesised, but for the shoes, whose squeaks are real.

## Play it

You need Node 26 and pnpm.

```sh
cd web
pnpm install
pnpm dev
```

Open <http://127.0.0.1:5188>. The match is already compiled to `web/public/sim.wasm`. To rebuild it
after a change, install Blood 0.0.26 and `wasm-ld` (`brew install lld`), then run
`sh sim/build.sh`. A first visit starts with a lesson on court of about
two minutes; it is also under How to play. The game speaks English and Vietnamese.

| Key | Action |
| --- | --- |
| WASD or arrows | Run into the ring; there, aim the shot you hold; before your serve, aim it |
| J | Serve short, drop, net shot at the front, or block against a smash |
| K | Serve high, clear, or lift a low shuttle |
| L | Smash, drive below smash height, or counter-drive against a smash |
| Space | Jump: a steeper smash with L, a chop with J |
| Shift | Leave a shuttle that is flying out |
| Esc | Pause |
| 1 | Dance to tease the rival, in a match |
| R | See the last point again |
| H | Show or hide the list of keys |

On a phone, held on its side, two thumbs do the same. The left one runs: put it down anywhere on that side and the stick
is there. The right one plays: each shot is a button and a stick at once. Hold it to load, drag it to where the
shuttle should go, let go to hit. The place of the thumb is the place of the mark, and a shot without a drag goes where
it does without a direction key. Jump lies under the smash. Tap it before the shot, slide from it up to the shot, or tap it with another finger while you hold
one: the jump waits until it meets a high shuttle at the top. A second finger on another shot feints.
For a serve, hold drop or clear, drag to aim and let go. To leave a shuttle, press nothing. The controls change over as soon as a
finger or a key of the game is used, also on a laptop with a touch screen.

To serve with keys, move the two marks with the direction keys and press J for the short one or K for the high
one. Close to a line the marks turn orange: now and then such a serve is out.

Hold a shot, aim, and let go when the closing ring meets the circle. Near the ring the
direction keys go over from running to aiming, and your feet finish the way by themselves. A
key you press there aims at once; one still down from running sideways joins in a moment
later. Anywhere in the ring will do. A yellow ring means a forehand, a blue one a backhand.
The side of a low shuttle on which you stand decides. A high one is taken on the forehand,
round the head if need be, except deep in the backhand corner: stop short of running round
it there and you turn your back to the net for an overhead backhand. In the air it is always
a forehand. A label over the player names the stroke and how far it is loaded. The aim mark
turns orange when the shot may land out. It goes quickly to a good
length or width, creeps on from 30 cm inside the line and stops for good 12 cm inside it: the aim never
leaves the court. Bad timing takes the weight off a shot: it comes short, slow and high. A shuttle
goes out on the run, tired, by a feint gone wrong, or when it is let go far too early or late. A tap moves the mark a little.
A smash starts at mid width and a little behind the middle of the far court, and can be placed earlier than other shots. At the net it starts straight ahead: a net shot
without a direction goes straight, a held key takes it across.

After a stroke the legs push less for a moment, most of all after a smash, but nothing
brakes a player who is already moving. Press W as you let go of a smash to fall into it and
follow it to the net, also out of a jump: before that W still aims it longer. With no
direction key held after a stroke the player walks back to a waiting place by themselves:
nearer the net after a net shot, further back after a clear. Any direction key takes over at
once, and the place you run to is where you stay.

When the rival smashes, the ring shows as the racket comes down, with a disc in the middle. Run into
the ring and hold or tap J: the racket blocks by itself, better the closer you are to the middle. Once you
have run into the ring your feet do the rest, also after you stop; if you only stood there, you reach it
from the disc. One press let go as the rings meet is a perfect block, tighter to the net. L sends the smash straight back: faster, and riskier.
K lifts it to the back line if you hold it and let go about on time; tapped, or started too late, it falls short and is smashed again.

Changing the button is the feint. Your body shows the shot you hold first: a smash coils, a clear stands tall, a drop
faces the net, a net shot reaches out, a lift hangs low. Press another button and it keeps that shape, and the other
shot comes: L to J is a smash that drops, J to K a drop or net shot that goes long, K to L a clear that comes down. Change early and
nothing much happens, but the shot is safe. Press the second button as the rings meet, or up to a tenth of a second before the
hit, and the rival believes the first shot most often; the second is then harder to place and now and then dies in the net.
A rival sent the wrong way needs a moment to turn. The same trick again soon is hardly believed; other shots
in between make it work again. Guile says how well a player does all this. At Ace the computer feints back now and then, Zu Yin, Độ Mixy and Gaade from Pro on and much more. Watch its racket: for a false
shot it goes up a moment early and waits. Against a friend nobody is made to stumble: they only see what you show.

Jump and play J, and the drop becomes a chop: a fast drop with the body and arm of a jump smash, whose strings slice
across the shuttle at the last moment. It lands 2 to 3 m from the net, in about two thirds of the time of a drop, and a rival who waits for
the smash sets off late, the later the better your guile and net play. After a few in a row they expect it. It costs the
jump, and let go early it dies in the net, late it hangs. Without a jump, or with one too early or too late, J stays the soft drop that
falls closest to the net; the label says which one is coming. From Pro on the computer chops too: it jumps as for a smash, but the ring of a
smash does not come.

Nothing else needs a key: run at a shuttle that is just out of reach with a shot held, and the player may
still save it. They throw themselves at a low one ahead or to the side, play one that has gone over them
between the legs, and one at the wrong hip behind the back. That only happens when no ordinary stroke gets
there any more. Against a smash only J does it: keep it down and keep running after the block has failed.
The reply is weak, a dive costs stamina and about 1.2 seconds on the floor, and you do not
dive from a standstill. The computer throws itself too, mostly at smashes wide of it that it reads too late: about once
a match at Ace, in about one match of five at Pro, hardly ever at Rookie, and never at a kill. Its reply then sits up: play on.
`DARE` in `main.blood` is how willing it is.

A clean clear pins the rival to the back line, where a smash loses about a fifth of its speed and a drop
hangs. Aim a clear long and it flies low and fast: worth most when the rival is near the net. A smash
from the floor leaves the racket at some 230 km/h and one with a jump at 300; aimed shorter than the net allows, it lands
as short as it can, and the mark shows where. The computer reads it from the swing, more of it the better the level, and now
and then leans the wrong way. Pace, the lines and a run the other way make its reply late, short and high: follow the smash in
and hit the next one. Its own smashes are slower, so that you have time to defend. Between two people both have the same.

To train that, choose Smash (5) in Practice. The machine smashes to a mix of places, or, with 5 pressed
again, only to the left, the right, the middle, your body or the lines; the pause menu sets it too. It
starts at the pace of an ordinary smash and gives itself away as early as a rival does, and the rules are those of a match.
Every return that lands in is a save. Every third save in a row makes it faster, up to 259 km/h, and a miss
ends the run.

Flat (4) trains the counter-drive. The machine drives to a mix of places, or, with 4 pressed again, only to the left, the right or
your body, and you drive it back with L. Only a drive that goes back flat and lands in counts: no lift, block or net shot, and no
drive that floats because it was hit late or hardly loaded. Hold L before the machine fires, as you can in a match, and let go as the rings meet: one you never let go does not count. Every third one in a row makes
the next faster, from 101 to 155 km/h.

The green bar at each player's feet is their stamina for the match. Every stroke and every metre takes some, smashes and
jumps the most. A third of that is gone for the match. Of the rest the bar gets a part back in one step when a point
ends, and time brings back nothing, so waiting to serve gains nothing. A usual match to 11 ends with some 60% left and
one to 21 with a good third. Above half it hardly matters. Below a quarter a player, the computer too, clearly runs
slower, hits softer and misses more. The Stamina rating makes it last, a light player pays a little less, and the harder
one can smash, the more a smash costs. The better the computer plays, the sooner it expects nothing but smashes, or
smashes at the lines: one at the body, a drop or a clear then catches it.

Press 1 in a match for a taunt, a dance of two seconds. Độ Mixy has the dance of a won point, only wilder, and the others share one. Before a serve the
shuttle goes along in the hand. It is only a picture: the match does not wait for it, and any other key ends it at once. A friend sees it, replays show it, and the computer now and then dances after a fine point of
its own. It has no touch button yet.

To play a friend, choose **Play a friend**, pick a player and send the link. The match starts
when both are ready. Nobody needs an account; a name is asked for and may stay empty. It has no pause and no replays, because neither
can stop the other's game. Whoever loses the connection has ten seconds to come back. Switching to another tab, or
hiding the window, holds the match for up to two minutes in all.

The computer plays eleven of the players in a way of their own; Dang, Yuki and Marinn stay all-round. Hidaya turns his back in the deep
corner instead of running round, Zi Jya attacks from there too, Axelson smashes steeply from everywhere, and Chong Wey takes the shuttle
early and jumps. Momoto moves you through the corners and finishes once you are tired or out of place, and Tiến Minh waits for the gap
too. Se Yong hardly smashes and gets everything back, high and deep. Zu Yin and Độ Mixy show one overhead shot and play another, or play
back to where you come from, and Gaade does the same at the net. Chiharu Shinda keeps everything low and flat. It changes what
they choose, not how strong they are, and nothing changes for you when you play them.

## How it fits together

`sim/src/shuttle.blood` flies the shuttle: gravity and quadratic drag, 120 steps
a second. `sim/src/main.blood` holds the rules, movement, shots, stamina and the
computer player. The whole match is one flat struct, so a replay is a list of
copies of it. A match between two people turns the court by half a circle, so one set of
rules serves both ends. `web/src/sim.ts` lists its fields in the same order; the game
refuses to start when the two differ in size.

![Two browsers run the same match. The keys go through Cloudflare's Realtime SFU over WebRTC. A room on a Durable Object brings the two together and carries the keys as well, and whichever copy comes first counts. Vercel serves the page.](docs/online.svg)

Against a friend, both browsers run the same match and send only the keys. Each guesses that the
other's keys stay as they were; when a late one shows otherwise, it goes back to that step and
plays forward again. The compiled match takes nothing from the browser, not even a sine, so both get the
same result to the last bit, and each checks the other's with a hash.

In `web/src`:

- `main.ts` joins the parts, `menu.ts` holds the screens, `play.ts` one session on court, `lesson.ts` the first lesson.
- `actions.ts` lists everything a player can do, its key and its touch button. `input.ts` turns keys into the bits that one step of the match reads, and `thumbs.ts` does so for two thumbs: both are a `Source`, and the game does not know which one plays. `pads.ts` draws the touch controls and follows the fingers. Everything else, from the menus to the texts, speaks of actions only.
- `device.ts` is the only place that asks what the game runs on: what the player uses now, how the screen is held, and which row of the `GRAPHICS` table draws it. `sharp.ts` lowers the pixels when the graphics card cannot keep up, and raises them again.
- `words.ts` holds every text in both languages. The English one is the key, so a text without a translation does not compile. Texts in `index.html` are looked up there too.
- `online.ts` takes a match against a friend from the invitation to the end. In `net/`, `link.ts` carries packets, `duel.ts` keeps two clocks and matches together, `rollback.ts` goes back and forward, and `fresh.ts` makes sure a stroke is heard once.
- `view.ts` places the camera of a match and draws it back while a high shot is up, by the flight still ahead of the shuttle.
- `showcase.ts` shows the players and rackets behind the menus, and takes the picture of each player for the tiles of the select screen as soon as `cast.ts` has them ready.
- `tape.ts` keeps the best points of a match, and `replayer.ts` lets the player stop them, step through, look around with the mouse and save a picture.
- `walkon.ts` holds the walk-on before a match against the computer: how each player walks, the tunnel and the camera. It plays while one of the two has not been seen yet since the page opened, and any key of the game skips it.
- `taunt.ts` turns a press into a dance: one bit among the keys of each step, which the match carries along and never reads. The dances are in `MANNERS` of `poses.ts`.
- `drill.ts` counts what comes back in the two drills of the machine, against smashes and drives. `DRILLS` in `sim.ts` holds their places and speeds.
- `roster.ts` lists players and rackets with their stats, and in `STYLES` how the computer likes to play each of them.
- `athlete.ts` turns a match into a moving body, using the strokes in `poses.ts`. `grip.ts` fits the fingers to the handle, for a forehand and a backhand grip.
- `mesh.ts` shapes bodies and clothes from distance fields. `mesher.ts` runs it in a worker, so `cast.ts` can dress everyone while the page opens. The loading picture waits for the last of them.
- `outfits.ts` paints the clothes, `heads/` sculpts the faces, `racket.ts` builds the rackets.

### Add something

- **An action.** It has to work with keys and by touch. Give it a key in `actions.ts`, under the place where it counts: on court, in a menu or in a replay. Something the match itself reads also needs a bit in `BITS`, and its meaning in `human` of `main.blood`. Anything else is handled in `act` of `main.ts`, `menu.ts` or `replayer.ts`. For touch it needs something to press: in a menu the item itself, on court a button in `index.html` (`data-act="pause"` shows how) with its name in `BUTTONS`. Then play it in `dev/inputcheck.ts`.
- **A text.** Write it in English where it is used and add it to `words.ts` with its translation. Name what to press by its action, as in "Hold {smash}". `t` gives plain text and `rich` draws the key. `{run}` and `{aim}` stand for the directions. By touch the same text names the button. Only where the advice itself differs, `by-keys` and `by-touch` in `index.html` show one or the other.
- **A screen.** One layout serves all sizes: build it in `index.html` and `style.css`, and let the block for low screens at the end of `style.css` tighten it. Keep clear of `--safe-top` and its three siblings, and give what a finger presses at least `--tap`. Every screen needs a way out without a key: an item in it, or the back button, whose screens are listed under "The corner" in `style.css`. Then add it to the tour in `dev/screens.mjs`.
- **A style.** One row in `STYLES` of `roster.ts`, from a few sliders, and one in `OWN` of `sim/styles.mjs` with the numbers that set it apart. Only code that decides for the computer in `main.blood` reads the sliders: `bot`, what it calls, and `dares`.
- **A graphics setting.** Add a column to `GRAPHICS` in `device.ts`, with the value of today under `full`, and read it from `device.graphics` where the thing is built.

## Check it

```sh
sh sim/check.sh               # rules, chops, stamina, difficulty, balance, the drills, feints, saves, turning the back, two thumbs and the styles of the computer, some minutes
cd web && pnpm check          # types; no text or file but actions.ts names a key; keys and thumbs play the same shots; the picture gets sharp again after a bad moment
pnpm screens                  # every screen at 1168x730, and by touch at 844x390 and 667x375: nothing outside, cut off, too small for a finger or held down; needs Chrome, or its path in CHROME
node dev/gaps.mjs             # builds the page and lists the frames over 30 ms after the cover lifts, then on the way into a match; `built quick` uses the last build and does not wait
bun dev/motion.ts 60 5 wey yin   # racket-to-shuttle error, foot slide, joint speed
bun dev/gripcheck.ts               # fails if fingers leave the handle, joints bend too far or the arm jumps
bun dev/stillcheck.ts              # fails if the arms shake on the menu screens
bun dev/handcheck.ts               # fails if a player goes through their own racket while waiting, cheering, taunting or walking on, slides a foot in a taunt, or serves from the wrong place after one
bun dev/neckcheck.ts               # fails if the neck of Chiharu Shinda's head and that of her body show as two
bun dev/walkcheck.ts               # fails if a planted foot slides in the walk-on, a shoe goes through the floor, a joint snaps or shakes, or the free arm goes through the strings
bun dev/savecheck.ts               # fails if a dive or another save misses, or puts the body, clothes or racket through the floor, the net or the trunk
bun dev/linkcheck.ts               # fails if a slow, stalled or dead way between two pages holds up a match
bun dev/stepcheck.ts               # fails if the feet fall behind a fast player, or shoes squeak at the wrong moment
bun dev/feelcheck.ts               # fails if clean hits are miscounted, the applause runs into the serve, the view crops the baseline, the ring lies about where a block works, the shuttle turns over wrongly or a replay runs at the wrong pace, or the marks of a serve lie or show to the rival
bun dev/viewcheck.ts               # fails if too many shots leave the picture, or the camera jerks, moves for a flat shot or is late for your hit
bun dev/tauntcheck.ts              # fails if a taunt changes anything in a match, outlasts another key, or is lost or seen twice by a friend
bun dev/netplay.ts            # two sides on made-up networks: they must stay the same
bun dev/body.ts               # fails on holes, bad bone weights, skin through cloth or slow builds
```

On the dev server, `/viewer.html?all=1` lines up all players,
`/viewer.html?id=dang&stroke=smash&view=side` shows a stroke frame by frame,
`/film.html?stroke=clear&id=yin` films an overhead backhand from real play as a strip,
`/film.html?taunt=1&id=mixy&views=front,game` a taunt, with `&serve=1` before a serve,
`/film.html?save=dive+right&id=yin&from=-0.4&to=1.4` a dive (or `dive+left`, `dive+forwards`, `legs`, `behind`, or the computer's own, `dive+rival+left` and `dive+rival+right`, best with `&views=foe`),
`/heads.html` shows the faces and `/rackets.html` the rackets. To let a script
play through real key events, run `await import("/dev/bot.js"); bot.on = true`
in the console during a match.

To time a frame, run `await (await import("/dev/frame.js")).frame()` on the home page; it throws when
frames are too slow.

To compare faces, open the player screen and run `(await import("/dev/sheet.js")).sheet()`; it pictures everyone side by side.

`tools/face` compares the faces with reference photos on a Mac: see [docs/faces.md](docs/faces.md).
Open work is in [docs/roadmap.md](docs/roadmap.md).

## Deploy

The game is a static site, set up for Vercel in `web/vercel.json`. Import the
repository once with **Root Directory** set to `web`, and leave the other
settings alone. Every push to `main` then goes live and every pull request gets
its own preview. The match is not compiled there, so commit `sim.wasm` after
changing `sim/`.

`web/public/share.jpg` is the picture shown with a shared link, taken from the game.

### Cloudflare

`worker/` holds the rooms where two people meet: `lobby.ts` counts rooms and the matches played, `room.ts` seats the two,
starts the match and helps their browsers connect. `infra/cloudflare` sets up the Worker, its two Durable Object classes, the Realtime SFU app and the `workers.dev` address with OpenTofu. You need `tofu`, `task` and pnpm.

```sh
task test                       # Worker tests against a stand-in SFU, tofu validation
task worker:dev                 # http://127.0.0.1:8791, WebSocket only
cp .env.example .env            # add a token
cp infra/cloudflare/terraform.tfvars.example infra/cloudflare/terraform.tfvars   # add the account ID
task infra:account infra:plan   # whose account, and what would change
task infra:deploy
task infra:url
```

To play against yourself on one machine, start the Worker with `task worker:dev`, the game with
`VITE_ROOMS=http://127.0.0.1:8791 pnpm dev --port 5199` in `web/`, and open the link in a second window.

The start menu shows how many matches have been played to their end, by anyone: `GET /matches` tells the total and `POST /matches` adds one.
A page reports its match against the computer, and for a match between two people the one that opened the room does. Only the number is
kept. `matches_base` in `terraform.tfvars` holds the matches played before the server counted. When the server does not answer, the line stays away.

Deploy the Worker before a page that needs something new from it goes live.

`.env`, `terraform.tfvars` and the state always sit in the main checkout, also when you run this from
a worktree. The state holds the SFU secret and is the only copy: keep it, and never commit it.

Two things are outside OpenTofu. An account needs a `workers.dev` subdomain, chosen once under
Workers & Pages in the dashboard. And Durable Objects pick their region when the Worker first calls
them: `worker/src/index.ts` hints at Southeast Asia.

## Limits

Blood is pre-alpha and changes without backward compatibility. The project is
written for 0.0.26. Players do not change ends, and there are no doubles.

This is a fan-made game. Players and rackets are caricatures under altered names; Nguyễn Tiến Minh alone keeps his.
It has no connection with, or approval from, any athlete, brand or federation.

## Credits

The skeleton comes from Quaternius's Universal Animation Library (CC0).

Chiharu Shinda's head, and only hers, is bent from the base mesh and shape targets of
[MakeHuman](https://github.com/makehumancommunity/makehuman), made by the MakeHuman team,
copyright Data Collection AB, and released as CC0 in September 2020
([licence](https://github.com/makehumancommunity/makehuman/blob/master/LICENSE.md), section C; commit a8bc2d5, taken on 1 January 2027).
None of its program code, which is under the AGPL, is used.

The squeaks of the shoes are cut from recordings on Freesound, all CC0:
[sneaker squeak rubber](https://freesound.org/s/88502/) and [sneaker_skid](https://freesound.org/s/68247/) by shakaharu,
[Rubber Shoe Squeak](https://freesound.org/s/187343/) by baidonovan and
[Basketball noises singular Person](https://freesound.org/s/708054/) by whi1ter1ce.
