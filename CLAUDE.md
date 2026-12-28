# CLAUDE.md

`VISION.md` is what Ajar is. Read it before any design decision, and put design there, not here. Flag anything on its "Not yet" list before building it.

## Where it stands

The first version is built: **the plaza, two doors, the low-gravity world, and the neon run**, and since then **somebody who lives on the plaza**, with a body and a scripted mind, who notices you: it sees where you go, waits a while, and has a written line for you when you are back. Now **you have a body and a sail** too, and **a home in the city**, behind a third door: whatever you put down there stays there. On its terrace stands **a small car** that drives through all the doors. What has to be right is the door:

- The other world is visible through the gap, drawn live, and shifts correctly as you move.
- You walk through with no cut, no fade and no loading, and the rules change as you cross.
- You can turn round, see the plaza through the door, and walk back.

The user has walked through the first door twice and found it right. The neon run is the second world they picked: Bay One's workbench was to come here first, and they wanted something more thrilling. They played it when it was a lap with corners, and asked for much higher jumps and for a road straight ahead, since having to turn all the time spoils the running. It has both now. They haven't said what they think of the straight road yet.

The user has agreed to the order in "How it grows" in `VISION.md`, and to at most 20 dollars a month until friends come. They have then pulled steps forward: 4 and 5, the avatar and the item, ahead of the rest of step 2 and of step 3, then the home and a city that people live in (6), and now a car (7). It is an ordinary car, since Bay One's are still bricks. They picked a small open one from pictures, with one seat behind the other. They picked a morning city and a bright living room from pictures. They asked for more in the home, and picked one that somebody who travels lives in, with a workbench and something from every world, and with many plants. They haven't said yet what they think of the city or of driving, nor of the resident or of being noticed. Doors in the home, real neighbours and visits come later, and the last two need a server: ask first. What is left of step 2 is typing something to the resident and getting written answers, and step 3 is racing yourself. An AI model that thinks and talks for it needs a server, a key and money each month: ask before building any of that.

## Commands

```bash
npm run dev        # http://localhost:5173/
npm test           # vitest run
npm run typecheck
npm run build      # typecheck, then vite build
```

## Stack

Three.js, TypeScript, Vite and Vitest, the same as [Bay One](https://github.com/zeikar/bay-one), which is worth reading for how it keeps its simulation apart from its view. First person, keyboard and mouse. A static page with no backend. One unit is one metre.

## Architecture

```text
minds → sim ← views
```

- `src/sim/` knows bodies, doors and each world's rules. It imports nothing from the other two, touches no DOM, and advances in fixed steps.
- `src/minds/` turns something into intents: the keyboard, the resident of the plaza, and a scripted walker the tests use to go through every door.
- `src/views/` shows what the sim says and never changes it: a picture with Three.js, sound, and a plain map from above for debugging. What nobody can reach, such as the city, is only here: where a sail could get there, `World.rewind` takes them back first (`within`), and a test checks that.

How the door works:

- A door is a doorway in each of two worlds, and going in at the front of one is coming out at the front of the other (`carry` in `src/sim/door.ts`). A world never knows where its doors lead.
- Doorways turn by quarter turns only, because everything solid is a box square to the axes.
- A world's floor and frame go `SEAM` past the sill and no further, and nothing solid stands in the first 0.3 m behind the opening, where it would show through the other world. A test checks both.
- `Picture` draws each far world with everything round its opening hidden (`blind` in `src/views/scenes.ts`), the furthest door first. With the eye on a sill, the near plane cuts that hiding away, and whichever world comes last wins.
- What only the head meets in the air costs no speed (`moveAcross`): whoever jumps at the wall over an opening comes down and goes through as fast as before.
- The opening is higher than a jump in the low world or the neon one. Lower, and whoever comes home with a jump lands on the frame or the leaf.
- `Picture` draws the far worlds first, then the near one on top everywhere but in the openings. All go through the same renderer, camera and shaders, so an eye a hair before the sill and a hair behind it gives the same picture. Anything done to only one of them would make crossing visible. Bloom and tone mapping come after all are in the picture.
- The mouse turns the head with every picture (`Sim.turn`), not with the steps. Through the steps, a steady turn judders on screens whose frames don't fall in with them, such as 75 or 144 Hz.
- The body crosses when its middle does, in a step. The eye is drawn between steps, so it can still be on the other side: ask `Sim.eye` which world it is in, never the body.
- Worlds are drawn one door deep: what is behind the doors of a world behind a door is left out. That is enough while the doors of a world stand side by side and face the same way, so that none can be seen through another.
- The light that falls through a door is worked out in the shaders (`beam` in `src/views/surfaces.ts`), from the other world's sun or moon, the opening and the leaf. A shadow map can't do it, since it knows only one world.
- The polished floor and the water show a second picture, taken from below the floor (`below` in `src/views/picture.ts`), so whatever changes how a world is drawn has to work from there too. That picture is good for one height: 0 on the plaza (the water lies so little below it that nobody can tell), and in the neon world that of the floor you are on, or were last (`stepOnto`; the rails are no floor). Floors at other heights show only the sky.
- A world may have rules of its own beyond gravity: `jump` (feet push off harder), `run` (running builds up), `throws` on a box (a pad), `forever` (a road without an end) and `rewind` (a fall, or a flight out of `within`, runs backwards along `Someone.trail`, so there is no cut and nothing to bump into on the way). None of them names a world. The plaza has `rewind` too, for whoever comes flying out of the neon run over the parapet.
- In the neon world only what is lit holds you. Whoever lands on a `tower` is taken back at once, so towers near the road can be any height.
- The neon road never ends, because it goes round: at the end of `forever` the body is put back by its length, and with it all that is known of where it was. So everything within `SIGHT` of the two places has to be the same, and the haze takes what is further off (`gone` in `src/views/air.ts`). Nothing in that world may go by its x alone: towers go by their lot (`lots`), and patterns by the place in the round (`again` in `src/views/surfaces.ts`). The stretch with the door comes before the round, so the way home is back along the road, two kilometres at most. Tests check the round and run it both ways.
- Pads throw people up to 140 m, and a sail takes them any way over the road, so arches are `bare`: light that nobody bumps into.
- The sail is the same everywhere (`SAIL` in `src/sim/someone.ts`): it takes a share of a fall away each second and gets hold of the wind, and a world only says how heavy things are and how its `wind` blows. So no world names it, and it never lifts anybody: walls that are too high for a jump stay so. It is an intent (`sail`), held for as long as the key is. There is no room for it near a door (`NARROW`), where it is folded before the sill, so that a doorway never has to cut it, and it opens again only further off. One of the low islands is too far for a jump, and tests check that it takes the sail.
- Everybody is a `Someone` and goes by the same rules, whoever moves them. What `Sim` is asked itself (`body`, `eye`, `turn`) is about you. Nobody is solid to anybody else, or somebody in a doorway would shut you out: they push each other aside (`shove`). Only whoever drives is as solid as the car. A mind knows no more than `Sim.senses` tells it, which is what is before its eyes or close by. Saying something is an intent like waving (`say`), for as long as it takes, and `Sim.heard` is what reaches you.
- Whoever is in a doorway is drawn in both worlds, and cut at the sill in each (`WorldScene.place`). A leaf is open for whoever is nearest to it (`Sim.leafOf`).
- How everybody looks is made in code. `Bearing` (`src/views/posture.ts`, `cloth.ts`) works out how somebody holds themselves, `Posture` (`src/views/figure.ts`) adds the shape of their body, both once for every picture, and a `Figure` for each world shows it. Everything in it is told as their look would tell it, so a door, which turns the whole world, changes nothing. Feet stay where they are put down, and are heard then.
- The resident (`src/minds/resident.ts`) goes from spot to spot over links laid by hand, goes through the first two doors itself (the third is yours), and its life is written as generators, one thing after another. It begins anew in every world and wherever it is stuck. A test walks every link, so a change to the plaza may need other spots. Until somebody has been through all the doors it stays near them (`NEARBY`), and `watch` works out where they went only from where it last saw them, so it can miss you, and then says nothing about it. A line may claim only what it has seen. The lines come from `src/text.ts` through `main.ts`, since minds know nothing of the page.
- You are drawn like the others, first in `Sim.everybody` and in the postures. Out of your own eyes only your arms and the sail show, when they are up: the rest is an empty coat from there. In that picture the body gets a material that paints nothing (`Figure.lookOut`), in every world alike, and keeps its shadow and its reflection. The arms are drawn a second time and turn with the head (`Bearing.along`), or looking down would show that they come out of nothing.
- `Outside` (`src/views/outside.ts`) says where you are seen from: out of your eyes, or from behind, on an arm that is cut short at anything solid and goes back through the door you came in by. The picture needs only a `Pose` for it. The ear stays in your head.
- Coats are colours (`src/views/coats.ts`). A sheet says which of them it is dyed with (`Sheet.dye`), and shades are shares of that. Rust is the resident's own.
- Your home (`src/sim/home.ts`) is told in the same measures as the plaza (`World.outlook`), so what is seen from its window stands where it is, and nothing has to be carried over: its scene draws the plaza's boxes and people too, and the plaza's scene draws the home. Its floor is 12 m above the plaza's, so the mirror's level counts from the sill of a world (`levelIn` in `picture.ts`), or crossing would show.
- What can be picked up is in `World.things`, as boxes round a place. `Things` (`src/sim/things.ts`) says where each is now. Whatever is held moves with the look, but only to where it could stay, with something under every corner and nothing in the way of a door, so letting go can hardly go wrong. It takes ground under your feet, and from then on a fall leads back to there (`settle`), or it could end inside of what you put down. `use` picks up and puts down. `main.ts` keeps the places in the browser, by name, so names must stay as they are. What has a kept place comes first when it is all put back (`arrange`). A thing without one, or with one that makes no sense any more, goes to its first place, or if that is taken, to where there is room on what bore it there, or else on the floor. From the plaza you see it all where you put it (`showHome`).
- Light in the room is worked out in the shaders (`src/views/room.ts`): from the window, from the sun on the floor, from the lamp over the table and the line of light on the wall, and a little from everywhere. The other lamps only glow. The sky of the environment knows nothing of walls and would light it like the open air.
- The city is made once and shown by both scenes: `src/views/city.ts` says what stands where, `houses.ts` builds a house with its balconies, `traffic.ts` the trams and cars, and `masonry.ts` holds its shaders. Balconies are real shapes near you and only shading further off. What moves goes by the clock in the shaders, so both scenes show the same moment. It stays out of the way of whoever flies, out of the sun of the plaza and of your home, and low in the way ahead past the doors; a test checks that. It is cut into pieces, and `WorldScene.sift` leaves out those that a picture, or the bit of it that an opening takes, doesn't show. Without that it is drawn whole up to four times. The house of your home is solid (`block`), because a sail gets there.
- What stands in your home gets its shape in `src/views/furniture.ts`, by name and inside its boxes, and what is only to look at in `decor.ts`, both out of the rounded shapes in `forms.ts`. Much of both is in files of their own: `desk.ts`, `greenery.ts`, `lounge.ts` and `keepsakes.ts`. Most looks take the colour from the shape: `clay` is anything smooth and painted or glazed, and `paper` glows where its colour is above one.
- The car (`src/sim/car.ts`) is no `Someone`. Whoever drives is its middle: `Someone.step` asks it for the speed, and moves it. So it goes through a door when they do, and the rest of the rules, falls taken back included, hold for it without a word. Until then its nose is over there already: `Car.part` says which world a part of it is in, and each part bumps into the solids of its own world and stands on that ground. It is five circles in a row (`Box.round`), and its two axles have a height each. Between them the rest is held under what is over it and on what is under its middle line (`hold`). What it came down beside it slides off, a little with every step (`EASE`), or that would show as a jump. What is higher than a hop it doesn't get up on either (`HOP`), so what keeps people in keeps the car in. The driver goes through before anything is bumped into, and is carried back if that pushes them out again.
- Near a door and heading for it, ahead or back, it finds the middle of the opening by itself while nobody steers (`finds`), since there is a hand's breadth on either side. It fits through every door, so nothing in a world may be made for it, and nothing may name it.
- What `use` means is up to `Sim`: out of the car, into it (`boards`) or something for `Things`. The place where the car is parked (`World.parking`) stays free (`BAY`). It isn't kept for the next visit. Left behind in the low or the neon world, it is back in its place on the terrace as soon as nobody can see it go or come (`fetch`). On the plaza it stays.
- How the car stands and gives is worked out once for every picture (`Bearings` in `src/views/car.ts`), and a `Carriage` for each world shows it, cut at the sill like people. Its shape is in `src/views/bodywork.ts`. The driver's body goes with the car and not with the look (`Bearing.ride`), and so do their arms, which are on the wheel.
- `Gait` works out footfalls, the swing of the head, the give of the knees and the rush of speed (a wider view, wind) from what the sim says. The eye of the sim itself stays level.

The sounds in `src/views/sounds/` were made with Codex's Sound plugin. The loops last whole seconds and then go on for half a second with their own beginning, and `ROUND` in `src/views/sound.ts` counts on it. The footsteps are several in one file, evenly spaced (`SPLIT`).

Keep each seam to one small interface. No plugin system, no ECS, and no code for world models or language models until their step.

## How we work

**Play first.** Every change ends with something the user can walk around in within a few minutes. Minimum code that does the job, nothing speculative. Comments say why, not what. Text the player reads is in English and Korean.
