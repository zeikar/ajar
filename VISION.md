# Ajar

**A Journey Across Realities**

> A plaza of doors in the browser. Each one stands a little open, and behind each is a world with its own rules. You walk through.

The long-term dream is the OASIS of *Ready Player One*: one place that holds every other place, where you can be anyone and go anywhere, one day with a headset on, and where people are known for what they are good at. It starts with a door, because going through one is the smallest piece of that universe that still feels like it.

## The question this version answers

**Does walking through a door feel like going somewhere?**

Not like loading a level, and not like opening a link. You see the other world through the gap, you step over the threshold, and you are there, and what your body can do has changed. If that isn't worth doing twice with nothing else in the game, more worlds won't help, and we fix the door before adding anything.

## One loop

1. You stand on a plaza, high up in a city of the future. Some doors are ajar, and light, sound and weather come through the gaps.
2. You look in, and pick one.
3. You step through, with no cut and no loading screen. The rules are different here, and you find out how by moving.
4. You turn round. The door is still there, with the plaza behind it.

Nothing asks you to win. If a clock ever comes, it runs only for whoever crosses its line.

## The first version

First person, keyboard and mouse, one page. A plaza and two doors:

- **The low world.** Night, islands of rock, a sixth of the gravity. A jump you know from the plaza carries you across a gap.
- **The neon run.** A city at night, and a road of black glass that goes straight on between its towers and never ends. Whoever keeps running gets faster and faster, and jumps the further for it, high over the gaps. Lit plates throw you further still, and a fall runs backwards. So does the whole way, for as long as you want it to, up to the door and out of it.

One changes what you weigh and the other how fast you are, so both are felt in the first step, before anything is explained.

It is done when someone who was told nothing goes through a door, comes back, and tries the other one.

## Ajar and Bay One

[Bay One](https://github.com/zeikar/bay-one) grows the same dream from the other end. The line between them:

| | Bay One | Ajar |
|---|---|---|
| About | making things | being somewhere |
| Holds | parts, physics, blueprints | the plaza, doors, you, other people |
| Asks | can you build a machine nobody planned for? | does a door feel like going somewhere? |

They meet at a door. Bay One's machines are blueprints saved as JSON, and its simulation knows nothing about the screen, so a machine built there can be driven out here. The street, the town and the planets at the end of Bay One's plan belong here.

## Two seams

The middle of Ajar is a small simulation that knows where every body is, where the doors are and what each world's rules allow. It has no screen and no keyboard. Everything else plugs into it on one of two sides, and both sides will be replaced more than once.

```text
mind  -- intent -->  world  -- what is true -->  picture
  ^                    |
  +-- what it senses --+
```

### The picture can be swapped

Three.js draws the first version. World models are getting good enough to draw a later one, and they can come in at three depths:

| | What the model does | What stays ours |
|---|---|---|
| **Paint** | repaints our plain 3D frame, live | everything but the look |
| **Place** | makes a place ahead of time, as splats and a collision mesh | rules, doors, bodies |
| **Dream** | makes up the whole world as you move | the door, and the way back |

Paint and Place fit the seam as it is. A Dream keeps its own truth, so two people in it may not see the same thing; it is one strange world behind one door, never the plaza.

For any of them to fit:

- **The world is true without a picture.** Whether you can stand somewhere is never read off the screen.
- **A picture is given everything it could need:** what is true now, where the eye is, what the body is trying to do, and a few sentences on what the world looks like. Three.js ignores the sentences. A model won't.
- **What you turn back to looks the same.** A painted house keeps its windows when you look away and back, or the door has lied. Until a model can do that, Paint stays behind one door, in a place where looks are meant to shift.

### Anyone can be in a body

A body doesn't know who is moving it: a keyboard, a friend across the network, or an AI. All of them send the same few intents (walk, look, jump, wave, say, use) and get back the same senses.

- **An AI has no back door.** It sees what is in front of its eyes, hears what is near, and walks and turns no faster than you. That, more than clever talk, is what makes it hard to tell from a person.
- **Thinking is slow, moving is not.** A language model decides every few seconds ("go and look at that door"), and a small walker turns that into steps. The world never waits for a thought.
- **Hard to tell, never lied about.** Nothing in how a body looks or moves marks it as an AI. But the way in says that some of the people here are, and one that is sincerely asked doesn't claim to be human. Guessing is fun; being fooled isn't.

### How the seams stay honest

Each has two users from the first version, both useful in themselves: Three.js and a plain map from above for debugging; the keyboard and scripted ones, such as the walker that goes through every door in the tests and whoever lives on the plaza. No plugin system, and no model of either kind until its step.

## The look

Stylised realism: light, reflections and materials as in life, shapes simpler and bolder than life. It should look like a place you could be in, and not like one you have been to.

- **The plaza is a bright morning in a city of the future.** Pale stone, gold, water and trees, with houses all round that people live in: balconies with plants and washing, a tram over the bridge, small cars in the air, gardens and water far below. A door stands on it on its own, with no wall to either side, so that what is in the opening can't be behind it.
- **Every world has a light of its own.** The low world has a blue moon, the neon run a tower of pink light that its road leads to. You know a door by the light that falls out of it, and that light is the real one from the other side.
- **Your place is warm where the city is grand.** Wood, linen and plants, the sun a long way into the room, and the home of somebody who travels: a chart and a telescope on the workbench, and something brought back from every world. What you put down there stays there.
- **You have a body.** Steps are heard, landings are felt, and with less weight a walk becomes a lope.
- **Somebody else is there.** Whoever lives on the plaza wears a long orange coat with a hood, which you can tell from the far end of the terrace, and the face stays in its shade.
- **You hear a world before you are in it.** On the sill both are as loud as each other.

## Rules

- **A world is its rules, not its scenery.** A new world earns its door by changing what you can do. A plaza with a different sky is still the plaza.
- **What is yours comes with you.** You, and later what you made, cross every threshold. The world decides how it behaves there; it never takes it away. What furnishes a place, such as a chair at home, belongs to the place and stays there.
- **A door never lies.** What you see through the gap is the real place, drawn live, not a picture of it.
- **Every place has an address.** A link puts a friend in front of the same door. No install, no account.
- **Worlds don't know about each other.** Each knows only its own rules and where its door stands, so one can be added or thrown away without touching the rest.
- **Nothing borrowed.** The dream comes from a film, but nothing in the game is copied from it, its book or anyone's game: no names, characters or places.

## How it grows

Each step waits until the one before it is fun.

1. **The door.** The plaza, two worlds, alone. Done.
2. **Someone to talk to.** Somebody lives on the plaza, with a body and a small scripted mind, and goes through the doors like you. It notices you: it sees where you go, stays about for a while, and has a word for you when you are back, out of a few that are written down. You can say something back, and get an answer that is written down too: it knows a little about the doors, the plaza and the keys, says so where it knows nothing, and never lets you take it for a person. Next an AI thinks for it, talks, and remembers what it saw. A small server appears there, to keep the model's key and count what it costs.
3. **Race yourself.** A line across the neon road. Run over it and a streak of light runs with you from then on, which is you on your best run.
4. **Someone to be.** A body with a shadow and a reflection, the same one in every world, in a coat you choose. You see out of its eyes, and from behind it when you want to. There is one body and six coats so far.
5. **Something in your hand.** One thing that every world answers in its own way. It is a sail: worth little on the plaza, a flight on the islands, a gale at your back on the neon road. It knows none of them. Each world has its weight and its wind, and the sail is the same.
6. **A place of your own.** A flat high up in the city, behind a third door on the plaza. Its rule is that whatever you put somewhere stays there. Its window looks down on the plaza at the same hour, and from the plaza you see the house. Everybody has one and nobody pays for it. It is kept in the browser so far. You do it up as you like, walking about in it: take furniture out of a catalogue, as many of each as you want, put it where you look, change the walls and the floor, or clear it all away. All of that is free. It is a place to come back to, so it has no doors to other worlds: you leave from the plaza.
7. **Something to drive.** A small open car on the terrace of your place, of an everyday kind for that city, that goes through the doors with you in it. The same car on low gravity is a different car. Left behind in another world, it is back on the terrace when you next look. A Bay One blueprint takes its place once what is built there looks at home here.
8. **Someone else.** Send a link and a friend is standing on the plaza too, a handful of people at most. Then the lit windows over there can be other people's, and a link leads to their door. Until then they are scenery, and nothing says otherwise.
9. **More worlds.** They come as files that say what a world is and what its rules are, behind a door kept for guests. Our own are made that way first.
10. **Yours to keep.** A way to be the same person tomorrow and on another computer, without a password, and to keep what you have. A record counts only once the world has run it again and found it true.
11. **Other people's doors.** Someone who was asked to builds a world and puts its door on the plaza, or sends an AI of their own to live there. What they send says what is there and never runs as code.
12. **The open plaza.** Anybody may come, and there are many. It takes people to look after it and the law that goes with it, so it is no longer work for one.
13. **A living.** People trade what they make and are known for it. A place to live is not among what is sold. Scarcity arrives here and not before, and money in it is earned and never sold.

Step 8 is where this becomes the dream rather than a toy. Most visitors will come when no other person is there, which is why somebody lives here first, and why there is a home to come back to.

Until step 8 it may cost no more than 20 dollars a month, as a limit that shuts the AI off and not as a hope. Whoever lives here then goes on by its script.

A painted picture can be tried at any point after step 1, since it changes nothing else. It isn't for visitors yet: in January 2027 a model that repaints live video costs about [a cent a second](https://docs.platform.decart.ai/getting-started/pricing), so 20 dollars a month would last 33 minutes for everybody together. Look again when one runs on the visitor's own computer, or costs far less.

## Not yet

Each of these is asked about again when its step comes.

VR, Unity, multiplayer, more bodies than the one, accounts, an economy, quests, chat between people, a world editor, world models, an AI that thinks for whoever lives on the plaza. The two seams are there for the models; the models themselves wait. The browser is for finding out quickly whether the door works. A headset can come later without leaving it, through WebXR, so distances are in real metres from the first day. It is part of the dream, and which step it belongs to isn't decided.
