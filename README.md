# Ajar

**A Journey Across Realities.** A plaza in your browser with doors that stand a little open. Behind each is a world with its own rules, and you walk through.

**[▶ Walk in at zeikar.dev/ajar](https://zeikar.dev/ajar/)**: free, nothing to install, in English and Korean. It needs a keyboard and a mouse, and is best with sound.

[![A bright plaza in a city of the future, with three open doors and somebody in an orange coat](docs/images/plaza.webp)](https://zeikar.dev/ajar/)

## The dream

**Virtual reality on the scale of the OASIS in *Ready Player One*, starting in a browser.** One place that holds every other place, where you can be anyone and go anywhere, where other people are, and where you can stand in it with a headset on. Ajar is meant to grow into that, one door at a time. It starts with a door, because going through one is the smallest piece of that universe that still feels like it.

It is a long way off. Today this is an early prototype for one person at a time, out to answer one question: does walking through a door feel like going somewhere?

![Three doorways side by side. Who is in a body: you and a scripted resident now, AI agents, friends and you with a headset later. They send intents to the simulation and get senses back. It holds bodies, doors, things and our worlds now, and other people's worlds, homes to visit and a shared server later. It tells what is true to what you see and hear: Three.js and sound now, a headset later, and world models that paint it or build places](docs/images/architecture.svg)

The simulation in the middle never knows who moves a body or who draws the picture, so both sides can be swapped. A person and a script send the same few intents and get the same senses back, and so will an AI, which will see no more than you would. A world model can come in later on the other side: to paint over the plain 3D picture live, or to build a place ahead of time that you then walk about in. Whether you can stand somewhere is never read off the screen, so the world stays true whoever draws it. One that dreams up everything as you move gets a door of its own, and always a way back.

Next to come are an AI that thinks for whoever lives on the plaza and a race against your own best run, then friends on the same plaza and a way into their homes, then worlds that other people make. When a headset comes in isn't decided yet. [`VISION.md`](VISION.md) has every step. Only the idea comes from the film and the book: nothing in here is copied from them, and it has nothing to do with the people who made them.

## What is there today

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
