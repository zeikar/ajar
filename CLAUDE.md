# CLAUDE.md

`VISION.md` is what Ajar is. Read it before any design decision, and put design there, not here. Flag anything on its "Not yet" list before building it.

## Where it stands

The first cut is built, and it is smaller than the vision's first version: **the plaza, one door, and the low-gravity world**. What has to be right is the door:

- The other world is visible through the gap, drawn live, and shifts correctly as you move.
- You walk through with no cut, no fade and no loading, and gravity changes as you cross.
- You can turn round, see the plaza through the door, and walk back.

The user walked through it first as plain coloured boxes: it worked, and had no feeling to it. So it got its look, its sound and a body, from "The look" in `VISION.md`. They walked through it again and it was right, all but the trees, which have been redrawn since. So the second world (the bench) comes next.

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
- `src/minds/` turns something into intents: the keyboard, and a scripted walker the tests use to go through every door.
- `src/views/` shows what the sim says and never changes it: a picture with Three.js, sound, and a plain map from above for debugging. What nobody can reach, such as the city, is only here.

How the door works:

- A door is a doorway in each of two worlds, and going in at the front of one is coming out at the front of the other (`carry` in `src/sim/door.ts`). A world never knows where its doors lead.
- Doorways turn by quarter turns only, because everything solid is a box square to the axes.
- A world's floor and frame go `SEAM` past the sill and no further, and nothing solid stands in the first 0.3 m behind the opening, where it would show through the other world. A test checks both.
- The opening is higher than a jump in the low world. Lower, and whoever comes home with a jump lands on the frame or the leaf.
- `Picture` draws the far world first over the whole window, then the near one on top everywhere but in the opening. Both go through the same renderer, camera and shaders, so an eye a hair before the sill and a hair behind it gives the same picture. Anything done to only one of them would make crossing visible. Bloom and tone mapping come after both are in the picture.
- The mouse turns the head with every picture (`Sim.turn`), not with the steps. Through the steps, a steady turn judders on screens whose frames don't fall in with them, such as 75 or 144 Hz.
- The body crosses when its middle does, in a step. The eye is drawn between steps, so it can still be on the other side: ask `Sim.eye` which world it is in, never the body.
- It draws one door per world. A second door on the plaza needs each far world kept to its own opening, a `beam` for each door in the shaders, and `Sound` taught to choose.
- The light that falls through a door is worked out in the shaders (`beam` in `src/views/surfaces.ts`), from the other world's sun or moon, the opening and the leaf. A shadow map can't do it, since it knows only one world.
- The polished floor and the water show a second picture, taken from below the floor (`below` in `src/views/picture.ts`), so whatever changes how a world is drawn has to work from there too. Everything that mirrors lies at a height of 0, or so little below it, as the water does, that nobody can tell.
- `Gait` works out footfalls, the swing of the head and the give of the knees from what the sim says. The eye of the sim itself stays level.

The sounds in `src/views/sounds/` were made with Codex's Sound plugin. The loops last whole seconds and then go on for half a second with their own beginning, and `ROUND` in `src/views/sound.ts` counts on it. The footsteps are several in one file, evenly spaced (`SPLIT`).

Keep each seam to one small interface. No plugin system, no ECS, and no code for world models or AI residents until their step.

## How we work

**Play first.** Every change ends with something the user can walk around in within a few minutes. Minimum code that does the job, nothing speculative. Comments say why, not what. Text the player reads is in English and Korean.
