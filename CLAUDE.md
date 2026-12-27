# CLAUDE.md

`VISION.md` is what Ajar is. Read it before any design decision, and put design there, not here. Flag anything on its "Not yet" list before building it.

## Where to start

Nothing is built yet. The first cut is smaller than the vision's first version: **the hall, one door, and the low-gravity world.** Plain coloured boxes are enough. What has to be right is the door:

- The other world is visible through the gap, drawn live, and shifts correctly as you move.
- You walk through with no cut, no fade and no loading, and gravity changes as you cross.
- You can turn round, see the hall through the door, and walk back.

Then stop and let the user walk through it. Their reaction decides whether the door gets fixed or the second world (the bench) comes next.

## Stack

Three.js, TypeScript, Vite and Vitest, the same as [Bay One](https://github.com/zeikar/bay-one), which is worth reading for how it keeps its simulation apart from its view. First person, keyboard and mouse. A static page with no backend. One unit is one metre.

## Architecture

```text
minds → sim ← views
```

- `src/sim/` knows bodies, doors and each world's rules. It imports nothing from the other two, touches no DOM, and advances in fixed steps.
- `src/minds/` turns something into intents: the keyboard, and a scripted walker the tests use to go through every door.
- `src/views/` draws what the sim says and never changes it: Three.js, and a plain map from above for debugging.

Keep each seam to one small interface. No plugin system, no ECS, and no code for world models or AI residents until their step.

## How we work

**Play first.** Every change ends with something the user can walk around in within a few minutes. Minimum code that does the job, nothing speculative. Comments say why, not what. Text the player reads is in English and Korean.
