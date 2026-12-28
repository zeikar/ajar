# Ajar

**A Journey Across Realities.** A plaza in the browser with doors that stand a little open. Behind each is a world with its own rules, and you walk through.

It is an early prototype, out to answer one question: does walking through a door feel like going somewhere? So far there is the plaza and two doors: one to islands of rock under a blue moon with a sixth of the gravity, and one to a neon city at night, with a road that never ends and makes you faster and faster. Somebody lives on the plaza, who strolls about, waves when you come near, and goes through the doors too. If they see you go in at a door, they stay about for a while, and have a word for you when you are back. Nobody plays them: they follow a small script. [`VISION.md`](VISION.md) says what this is for and where it is going.

## Run it

Needs Node 22.12 or later, and a browser with WebGL 2, a keyboard and a mouse. It draws a lot, so it wants a real graphics card, and gives up sharpness if it can't keep up. It has sound.

```bash
npm install
npm run dev        # http://localhost:5173/
npm test
npm run build
```

## Controls

Click to look around with the mouse, and Esc lets go of it. WASD or the arrow keys walk, Space jumps, and M shows a plain map from above, for debugging. The text is in English or Korean, whichever the browser prefers.

## How it works

- `src/sim/` is the simulation: bodies, doors and each world's rules, in fixed steps. It knows nothing about the screen or the keyboard.
- `src/minds/` moves a body: the keyboard, whoever lives on the plaza, and a scripted walker that goes through every door in the tests.
- `src/views/` shows what the simulation says and never changes it: a picture drawn with Three.js, what you hear, and the map.
