const en = {
  look: 'Click to look around',
  keys: 'WASD to walk · Space to jump · hold E for the sail · Best with sound',
  you: 'C for another coat · V to see yourself · F to wave · Esc to let go of the mouse',
  someone: "Someone lives on the plaza. They aren't a real person.",
  /** What whoever lives on the plaza says to you when you come back out of a door: `soon` if you were hardly gone. */
  back: {
    low: {
      soon: 'Back already? That place only makes sense once you jump.',
      later: ["Welcome back. You feel heavy again, don't you?", 'Even a small jump goes a long way in there.'],
    },
    neon: {
      soon: 'That was quick. The road gets good once you keep running.',
      later: ['Catch your breath. That road never ends.', 'Easy now. Out here you can take your time.'],
    },
    home: {
      soon: 'Did you forget something?',
      later: ['Your terrace is right over there, you know.', 'A place of your own. That suits you.'],
    },
  },
  /** What you can do with what is before you at home, and with what you have in your hands. */
  take: (what: string) => `G to pick up the ${what}`,
  put: 'Look where it should go · G to put it down',
  things: {
    sofa: 'sofa',
    table: 'table',
    shelf: 'shelf',
    chair: 'chair',
    'chair 2': 'chair',
    stool: 'side table',
    plant: 'plant',
    'plant 2': 'plant',
    fern: 'fern',
    bowl: 'bowl',
    lamp: 'lamp',
    books: 'books',
  } as Record<string, string>,
  noWebgl: "This browser can't draw in 3D (WebGL 2). Try another one, or turn on hardware acceleration.",
};

const ko: typeof en = {
  look: '클릭하면 마우스로 둘러볼 수 있어요',
  keys: 'WASD 걷기 · Space 점프 · E 꾹 눌러 돛 펴기 · 소리를 켜면 더 좋아요',
  you: 'C 코트 갈아입기 · V 내 모습 보기 · F 손 흔들기 · Esc 마우스 놓기',
  someone: '광장에 누군가 살아요. 진짜 사람은 아니에요.',
  back: {
    low: {
      soon: '벌써 왔어요? 거긴 뛰어 봐야 알아요.',
      later: ['왔어요? 다시 몸이 무겁죠?', '거기선 살짝만 뛰어도 한참 떠 있죠.'],
    },
    neon: {
      soon: '금방 왔네요. 그 길은 계속 달려야 재밌어요.',
      later: ['숨 좀 돌려요. 그 길은 끝이 없어요.', '여기선 천천히 걸어도 돼요.'],
    },
    home: {
      soon: '뭐 두고 왔어요?',
      later: ['저기 보이는 테라스가 거기예요.', '내 집이 있다는 거, 좋죠?'],
    },
  },
  take: (what) => `${what} · G 들기`,
  put: '둘 곳을 바라보세요 · G 내려놓기',
  things: {
    sofa: '소파',
    table: '테이블',
    shelf: '선반',
    chair: '의자',
    'chair 2': '의자',
    stool: '협탁',
    plant: '화분',
    'plant 2': '화분',
    fern: '고사리 화분',
    bowl: '그릇',
    lamp: '스탠드',
    books: '책',
  },
  noWebgl: '이 브라우저에서는 3D(WebGL 2)를 그릴 수 없어요. 다른 브라우저를 쓰거나 하드웨어 가속을 켜 보세요.',
};

export const language = /^ko\b/.test(navigator.language) ? 'ko' : 'en';
/** Every word a player reads. */
export const text = { en, ko }[language];
