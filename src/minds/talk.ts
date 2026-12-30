import type { To, Topic } from './topics';
import { topicOf } from './topics';

/** What it can say to each, one after another. */
export type Phrases = Readonly<Record<Topic, readonly string[]>> & { readonly again: (line: string) => string };

/**
 * What it knows of whoever talks to it: the doors they have been behind, as far as it saw, the last one last, and behind
 * which of its two doors they both are now, if they aren't on the plaza.
 */
export interface Knows {
  been: readonly To[];
  where: Exclude<To, 'home'> | null;
}

/** `about` is the door it is talking of, and `does` what it does with it. */
export interface Answer {
  say: string;
  about?: To | undefined;
  does?: 'wave' | 'jump' | undefined;
}

/** Whatever finds the words: these written ones, or later a model that thinks for longer. */
export interface Answers {
  to(words: string, knows: Knows): Answer;
}

const DOORS: readonly To[] = ['low', 'neon', 'home'];
const MOVES: Partial<Record<Topic, Answer['does']>> = { hello: 'wave', bye: 'wave', wave: 'wave', dance: 'wave', leap: 'jump' };
/** Where the next thing it says goes on from the one before. */
const GOES_ON: ReadonlySet<Topic> = new Set<Topic>(['low', 'neon', 'home', 'in low', 'in neon', 'doors', 'place', 'live', 'doing', 'human', 'who', 'been', 'sail', 'back', 'likes', 'alone', 'car', 'decorate', 'stare']);
/** What is another matter anywhere but on the plaza. */
const HERE: ReadonlySet<Topic> = new Set<Topic>(['place', 'city', 'time', 'pretty', 'traffic', 'reach', 'saw', 'next']);
/** For so many lines after something grave it stays with that: nothing else is worth saying then, and a joke would be cruel. */
const GRAVE = { crisis: 8, harm: 3 };
/** Only who wants to stop or doesn't know how to get out is told that all the same. */
const WAYS_OUT: ReadonlySet<Topic> = new Set<Topic>(['back', 'getting out', 'quit', 'controls', 'sick']);

/** Has something written down for what people are likely to say, and says so where it has nothing. */
export class SmallTalk implements Answers {
  /** How often it has talked about each. */
  private readonly told = new Map<Topic, number>();
  private last: { topic: Topic; answer: Answer } | null = null;
  private grave: { topic: Topic; left: number } | null = null;

  constructor(private readonly phrases: Phrases) {}

  to(words: string, { been, where }: Knows): Answer {
    let topic = topicOf(words);
    const { last, phrases } = this;
    if (topic === 'crisis' || topic === 'harm') {
      this.grave = { topic, left: GRAVE[topic] };
      return this.tell(topic);
    }
    if (this.grave && this.grave.left-- > 0 && !WAYS_OUT.has(topic as Topic)) return this.tell(this.grave.topic);
    if (where && (HERE.has(topic as Topic) || topic === where)) topic = `in ${where}`;
    if (topic === 'again' && last) return { say: phrases.again(last.answer.say), about: last.answer.about };
    const lost = topic === 'more' || topic === 'what' || topic === 'huh' || topic === 'again';
    if (last?.topic === 'down' && (lost || topic === 'why')) return this.tell('down');
    // Where it has more to say about it, it does.
    const on = last && (last.answer.about ?? last.topic);
    if ((topic === 'more' || topic === 'why') && on && GOES_ON.has(on) && (this.told.get(on) ?? 0) < phrases[on].length) return this.tell(on);
    if (topic === 'again' || topic === 'more') return this.tell('what');
    if (topic === 'saw') {
      const door = been.at(-1);
      return this.tell(door ? `saw ${door}` : 'saw');
    }
    if (topic === 'next') {
      const door = DOORS.find((d) => !been.includes(d));
      return this.tell(door ? `next ${door}` : 'next');
    }
    return this.tell(topic);
  }

  private tell(topic: Topic): Answer {
    const told = this.told.get(topic) ?? 0;
    this.told.set(topic, told + 1);
    const lines = this.phrases[topic];
    const answer = { say: lines[told % lines.length]!, about: topic.startsWith('in ') ? undefined : DOORS.find((d) => topic.split(' ').includes(d)), does: MOVES[topic] };
    this.last = { topic, answer };
    return answer;
  }
}
