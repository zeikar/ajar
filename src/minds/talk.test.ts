import { expect, it } from 'vitest';
import { smallTalk } from '../small-talk';
import type { Knows } from './talk';
import { SmallTalk } from './talk';
import { topicOf } from './topics';

const nowhere: Knows = { been: [], where: null };

it('knows what people are talking about, in either language and however they write it', () => {
  const said: Record<string, readonly string[]> = {
    hello: ['ㅎㅇ', '안녕하세요', '저기요', '좋은 아침이에요!', 'hi', 'happy new year!'],
    human: ['너 사람이야?', 'ai지?ㅋㅋ', '진짜 사람 아니죠? AI예요?', 'are you a real person?', 'ur a bot right'],
    name: ['이름이 뭐임', "what's your name"],
    'your name': ["i'm Sam btw", '제 이름은 민수예요'],
    low: ['왼쪽 문 뒤에는 뭐가 있어요?', 'where does the left one go'],
    neon: ["what's behind the middle door"],
    right: ['오른쪽은?', '가운데 말고 오른쪽 문은 뭐야'],
    home: ['세 번째 문은 누구 집이에요?', 'the third door'],
    doors: ['문이 왜 혼자 서있어ㅋㅋ', 'why are the doors just standing there'],
    next: ['여기서 뭐 해야 돼요?', '문 말고 다른 건 없어?', '심심해', 'which door should I try first', "i'm lost"],
    back: ['네온 거기 어케 나감??', '네온 길에서 못 돌아오겠어요 ㅠㅠ', 'R 눌러도 안 되는데', "help im stuck on the neon road it never ends"],
    saw: ['내가 어디 갔다 왔게?', 'did you see where i went'],
    came: ['파란 달 있는 데 갔다 왔어요!', 'I made it all the way across the islands!'],
    car: ['차 있어?', 'do you have a car'],
    driving: ['how do i drive the car'],
    food: ['차 한잔 할래?', '점심 뭐 먹지'],
    traffic: ['저 날아다니는 차 타 볼 수 있어요?'],
    wave: ['손 흔들어줘', 'wave at me'],
    'how to wave': ['손 흔드는 건 무슨 키예요?', 'how do i wave back'],
    apart: ['따라오지 마'],
    come: ['차라리 그냥 따라와', 'come with me'],
    down: ['요즘 좀 우울해', 'i had a really bad day', 'ㅠㅠ', '할머니가 돌아가셨어요', '친구가 없어요', '취업 또 떨어졌다', 'my dog died', 'do you know how sad i am'],
    crisis: ['죽고 싶어', '그냥 죽어 버리고 싶다', '나 그냥 죽을래', '다 끝내고 싶어', '살 이유가 없어', '그만 살고 싶어요', '사라지고 싶다', '내가 없어도 아무도 모를 거야', 'ㅈㅅ하고싶음', 'i want to die', 'i wanna kill myself', 'i just want it all to end', 'i should just die', 'i wish i was dead', 'i dont want to wake up', '나 오늘 죽을 거야', '저 이제 죽을 거예요', '약 먹고 죽을래', '죽으면 편할까', '죽어도 상관없어', '영원히 잠들고 싶어', 'i want to jump off a bridge', 'im gonna die tonight', 'i wish i was never born', 'i wish i wasnt alive', '수면제 다 먹었어', '나 죽으러 갈 거야', '이제 죽을래', '인생 끝내고 싶어', 'i dont see a reason to live', 'just let me die', 'i overdosed'],
    harm: ['아빠가 자꾸 때려요', '학교에서 애들이 괴롭혀요', 'my dad hits me', 'my husband hurt me', '아빠한테 맞았어', 'he choked me'],
    alone: ['혼자 살면 안 심심해요?', 'are you lonely up here'],
    rude: ['바보', '너 죽을래?', "you're kinda dumb"],
    wait: ['wait here', '거기 서봐'],
    laugh: ['ㅋㅋㅋㅋ', 'haha'],
    yes: ['ㅇㅇ', 'haha ok'],
    no: ['아니', 'not really'],
    // What somebody means comes before what they name on the way.
    end: ['끝이 있긴 함?', 'does it ever end'],
    rewind: ['떨어졌는데 다시 올라오더라 뭐임'],
    recoat: ['나도 주황색 입고싶은데', 'can i be blue'],
    myself: ['내 모습 어케봄', 'how do i see myself'],
    been: ['너도 거기 가봄?', 'do you ever go there'],
    can: ['저기요, 잠시 여쭤봐도 될까요?', '질문 하나 해도 돼?'],
    'getting out': ['차에서 어떻게 내려', 'how do i get out of the car'],
    fine: ['너 안 피곤해?', 'are you sad?'],
    reach: ['저 도시는 못감?'],
    why: ['왜?'],
    what: ['공기는 무슨 맛이야?', 'can fish dream?'],
    huh: ['ㅁㄴㅇㄹ', 'asdfghjkl', '...'],
  };
  for (const [topic, lines] of Object.entries(said)) for (const line of lines) expect(topicOf(line), line).toBe(topic);
});

it('takes nobody for desperate who only talks like it', () => {
  for (const line of ['재밌어서 죽는 줄 알았어요', '배고파 죽겠다', '자살골 넣었다 ㅋㅋㅋ', '하나 없어도 돼?', '혼자 살기 좋네', '내가 없어도 여기 있을 거야?', '경찰차도 날아다녀?', '이 인형 만져봐도 돼?', '여기 살기 싫다', '너 죽을래?', 'am i going to die if i jump', 'i died lol', 'this road is killing me', 'whats the end goal', '떨어지면 죽을 거야?', '너 죽을 거야', '웃겨 죽으려고 해', '배고파 죽을 거 같아', 'can i jump off the edge', 'can i jump off the bridge', '라면 먹고 죽을 뻔', 'these stairs hurt me']) {
    expect(['crisis', 'harm'], line).not.toContain(topicOf(line));
  }
});

it('stays with something grave for a while, and makes no joke of it, but still tells the way out', () => {
  const talk = new SmallTalk(smallTalk.ko);
  const { crisis, back, joke } = smallTalk.ko;
  expect(talk.to('죽고 싶어요', nowhere).say).toBe(crisis[0]);
  expect(talk.to('농담 아니에요', nowhere).say).toBe(crisis[1]);
  expect(talk.to('농담 하나 해줘', nowhere).say).toBe(crisis[2]);
  expect(talk.to('네온 길에서 어떻게 나가요', nowhere).say).toBe(back[0]);
  expect(talk.to('ㅎㅎ', nowhere).say).toBe(crisis[3]);
  for (let i = 0; i < 4; i++) talk.to('응', nowhere);
  expect(talk.to('농담 하나 해줘', nowhere).say).toBe(joke[0]);
});

it('says something else each time, until it has said it all', () => {
  const { doors } = smallTalk.en;
  const talk = new SmallTalk(smallTalk.en);
  expect([1, 2, 3].map(() => talk.to('what are these doors', nowhere).say)).toEqual([doors[0], doors[1], doors[0]]);
});

it('goes on from what it said, and says it again for whoever missed it', () => {
  const talk = new SmallTalk(smallTalk.ko);
  const { low, why, again } = smallTalk.ko;
  expect(talk.to('왼쪽 문은 뭐야?', nowhere)).toMatchObject({ say: low[0], about: 'low' });
  expect(talk.to('뭐라고?', nowhere).say).toBe(again(low[0]!));
  expect(talk.to('그래서?', nowhere).say).toBe(low[1]);
  expect(talk.to('왜?', nowhere).say).toBe(low[2]);
  // Then there is no more to it.
  expect(talk.to('왜?', nowhere).say).toBe(why[0]);
});

it('knows only of the doors it saw them go in at, and sends them to one they have not been through', () => {
  const { en } = smallTalk;
  const about = (words: string, been: Knows['been']): string => new SmallTalk(en).to(words, { been, where: null }).say;
  expect(about('do you remember me', [])).toBe(en.saw[0]);
  expect(about('do you remember me', ['home', 'low'])).toBe(en['saw low'][0]);
  expect(about('where should i go', [])).toBe(en['next low'][0]);
  expect(about('where should i go', ['low'])).toBe(en['next neon'][0]);
  expect(about('where should i go', ['neon', 'home', 'low'])).toBe(en.next[0]);
});

it('knows which side of its doors it is on', () => {
  const talk = new SmallTalk(smallTalk.en);
  const low: Knows = { been: [], where: 'low' };
  const lines = smallTalk.en['in low'];
  expect(talk.to('where am i', low).say).toBe(lines[0]);
  expect(talk.to('and then?', low).say).toBe(lines[1]);
  expect(talk.to('where should i go', low).say).toBe(lines[2]);
  expect(talk.to('what is behind the middle door', low).say).toBe(smallTalk.en.neon[0]);
});

it('has something to say to everything, in both languages', () => {
  for (const phrases of Object.values(smallTalk)) {
    for (const [topic, lines] of Object.entries(phrases)) {
      if (typeof lines === 'function') continue;
      expect(lines.length, topic).toBeGreaterThan(0);
      for (const line of lines) expect(line.trim(), topic).not.toBe('');
    }
  }
});
