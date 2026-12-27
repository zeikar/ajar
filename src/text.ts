const en = {
  look: 'Click to look around',
  keys: 'WASD to walk · Space to jump · Esc to let go of the mouse · Best with sound',
  someone: "Someone lives on the plaza. They aren't a real person.",
  noWebgl: "This browser can't draw in 3D (WebGL 2). Try another one, or turn on hardware acceleration.",
};

const ko: typeof en = {
  look: '클릭하면 마우스로 둘러볼 수 있어요',
  keys: 'WASD 걷기 · Space 점프 · Esc 마우스 놓기 · 소리를 켜면 더 좋아요',
  someone: '광장에 누군가 살아요. 진짜 사람은 아니에요.',
  noWebgl: '이 브라우저에서는 3D(WebGL 2)를 그릴 수 없어요. 다른 브라우저를 쓰거나 하드웨어 가속을 켜 보세요.',
};

export const language = /^ko\b/.test(navigator.language) ? 'ko' : 'en';
/** Every word a player reads. */
export const text = { en, ko }[language];
