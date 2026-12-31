# Ajar

**A Journey Across Realities.** A plaza in your browser with doors that stand a little open. Behind each is a world with its own rules, and you walk through.

**[▶ Walk in at zeikar.dev/ajar](https://zeikar.dev/ajar/)**: free, nothing to install, in English and Korean. It needs a keyboard and a mouse, and is best with sound.

[![A bright plaza in a city of the future, with three open doors and somebody in an orange coat](docs/images/plaza.webp)](https://zeikar.dev/ajar/)

What you see through a door is the real place, drawn live. You walk through with no cut, no fade and no loading, and what your body can do changes as you cross.

| | |
|---|---|
| ![A door on the plaza with a moonlit night in its opening](docs/images/door.webp) | ![Somebody in a long coat on a rock island before a bright moon](docs/images/low.webp) |
| ![A road of black glass between dark towers with pink windows](docs/images/neon.webp) | ![A bright living room, with a small open car on the terrace](docs/images/home.webp) |

- **Weigh less.** Islands of rock under a blue moon, with a sixth of the gravity. Hold up your sail, and it carries you across the valley between them.
- **Run faster and faster.** A neon city at night, and a road through it that never ends.
- **Have a home.** It is high up in the city that you see from the plaza. Do it up with furniture out of a catalogue and other walls and floors. It all stays where you put it, also for your next visit in the same browser.
- **Take the car.** A small open one stands on your terrace, and drives through every door like you.
- **Talk to whoever lives on the plaza.** They stroll about, wave when you come near, go through the first two doors too, and have a word for you when they saw you go in at one. Nobody plays them: they follow a small script, and all their answers are written beforehand and picked by what your words seem to be about. What you type is sent nowhere. The site counts visits with Google Analytics, but not from the moment you start to talk, and a copy you run yourself never does.

It is an early prototype, out to answer one question: does walking through a door feel like going somewhere? [`VISION.md`](VISION.md) says what this is for and where it is going.

## Controls

Click to look around with the mouse, and Esc lets go of it. The text is in English or Korean, whichever the browser prefers.

| | |
|---|---|
| **Anywhere** | |
| WASD or arrow keys, Space | Walk, jump |
| E, held | Keep the sail up. It folds by itself near a door |
| C | Put on another coat |
| V | See yourself from behind, or no longer |
| F, held | Wave |
| M | A plain map from above, for debugging |
| **Near whoever lives on the plaza** | |
| Enter | Say something: type, and Enter again sends it. Esc closes the field |
| **On the endless road** | |
| R, held | Go all the way back to its door and out onto the plaza |
| **At home** | |
| G | Pick up what you look at, and put it down again where you look |
| B | Open or close the catalogue |
| **With the catalogue open** | |
| 1 to 9 | Take something out, or change the wall or the floor you look at |
| Q | Go on to the next kind of thing |
| Click | Put down, pick up, like G |
| Wheel or R | Turn what you hold |
| X | Clear it away |
| **By the car** | |
| G | Get in, and out again once you have nearly stopped |
| W and S, A and D, Space | Drive, steer, hop |

## How it works

- `src/sim/` is the simulation: bodies, doors and each world's rules, in fixed steps. It knows nothing about the screen or the keyboard.
- `src/minds/` moves a body: the keyboard, whoever lives on the plaza (what they can say is in `src/small-talk.ts`), and a scripted walker that goes through every door in the tests.
- `src/views/` shows what the simulation says and never changes it: a picture drawn with [Three.js](https://threejs.org), what you hear, and the map. Every shape and every pattern is made in code, so there are no models and no textures to load.

[`CLAUDE.md`](CLAUDE.md) goes through how the doors, the road without an end and the rest are done. It is written for coding agents.

## Run it

Needs Node 22.12 or later, and a browser with WebGL 2. It draws a lot, so it wants a real graphics card, and gives up sharpness if it can't keep up.

```bash
npm install
npm run dev        # http://localhost:5173/
npm test
npm run build
```

## License

[MIT](LICENSE). The sounds in `src/views/sounds/` were made with an AI sound generator.
