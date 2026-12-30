# Ajar

**A Journey Across Realities.** A plaza in the browser with doors that stand a little open. Behind each is a world with its own rules, and you walk through.

It is an early prototype, out to answer one question: does walking through a door feel like going somewhere? So far there is the plaza and three doors: one to islands of rock under a blue moon with a sixth of the gravity, one to a neon city at night, with a road that never ends and makes you faster and faster, and one to your own place, high up in the city that you see from the plaza. You can do it up as you like, with furniture out of a catalogue and other walls and floors, and it all stays where you put it, also for your next visit in the same browser. A small open car stands on its terrace, and drives through every door like you. Somebody lives on the plaza, who strolls about, waves when you come near, and goes through the first two doors too. If they see you go in at a door, they stay about for a while, and have a word for you when you are back. You can talk to them too, in Korean or English. Nobody plays them: they follow a small script, and all their answers are written beforehand and picked by what your words seem to be about. What you type is sent nowhere. You have a body too, in a coat you pick, with a shadow and a reflection, and a sail to hold up: it does little on the plaza, carries you across the valley between the islands, and catches the wind along the neon road. [`VISION.md`](VISION.md) says what this is for and where it is going.

## Run it

Needs Node 22.12 or later, and a browser with WebGL 2, a keyboard and a mouse. It draws a lot, so it wants a real graphics card, and gives up sharpness if it can't keep up. It has sound.

```bash
npm install
npm run dev        # http://localhost:5173/
npm test
npm run build
```

## Controls

Click to look around with the mouse, and Esc lets go of it. WASD or the arrow keys walk, Space jumps, and holding E keeps the sail up. It folds by itself near a door. At home, G picks up what you look at, and puts it down again where you look. B opens the catalogue there: 1 to 9 take something out, or change the wall or the floor you look at, Q goes on to the next kind of thing, a click or G puts down and picks up, the wheel or R turns what you hold, X clears it away, and B again closes it. On the endless road, holding R takes you all the way back to its door and out onto the plaza. Near whoever lives on the plaza, Enter opens a field to say something in: Enter sends it, and Esc closes it. On the car, G gets you in, and out again once you have nearly stopped: W and S drive, A and D steer, and Space makes it hop. C puts on another coat, V shows you from behind until you press it again, holding F waves, and M shows a plain map from above, for debugging. The text is in English or Korean, whichever the browser prefers.

## How it works

- `src/sim/` is the simulation: bodies, doors and each world's rules, in fixed steps. It knows nothing about the screen or the keyboard.
- `src/minds/` moves a body: the keyboard, whoever lives on the plaza (what they can say is in `src/small-talk.ts`), and a scripted walker that goes through every door in the tests.
- `src/views/` shows what the simulation says and never changes it: a picture drawn with Three.js, what you hear, and the map.
