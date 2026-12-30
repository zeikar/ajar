import { home } from './sim/home';
import type { Deed, Side } from './sim/things';
import type { Thing } from './sim/world';
import { text } from './text';

/** What is in the catalogue, by the number keys. The last group has what the wall or the floor before you can be done in. */
export const groups: readonly { name: string; kinds: readonly string[]; icon: string }[] = [
  { name: 'seats', kinds: ['sofa', 'chair', 'dining chair', 'pouf', 'swing', 'bed'], icon: 'M5 12V8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v4M3 12.5a1.8 1.8 0 0 1 3.6 0V14h10.8v-1.5a1.8 1.8 0 0 1 3.6 0V18H3zM5.5 18v2M18.5 18v2' },
  { name: 'tables', kinds: ['table', 'dining table', 'stool', 'workbench', 'shelf', 'cabinet', 'trunk', 'map basket', 'wardrobe'], icon: 'M3 8h18M5 8v11M19 8v11M5 12h14' },
  { name: 'lights', kinds: ['lamp', 'desk lamp', 'floor lamp', 'pendant', 'neon'], icon: 'M8.5 4h7l3 8h-13zM12 12v7M8.5 20h7' },
  { name: 'plants', kinds: ['plant', 'plant 2', 'palm', 'monstera', 'fern', 'herbs', 'succulent', 'hanging bowl', 'hanging pot'], icon: 'M12 15V9M12 11C12 7 9 5 5 5c0 4 3 6 7 6M12 9c0-3 2.5-5 6.5-5 0 3.5-2.5 5.5-6.5 5.5M8 15h8l-1 6H9z' },
  { name: 'small', kinds: ['books', 'bowl', 'tea', 'globe', 'map', 'telescope', 'turntable', 'rocks', 'crystal'], icon: 'M9 3h6M10 3v4c-3 1.5-4 4-4 7a6 6 0 0 0 3 6h6a6 6 0 0 0 3-6c0-3-1-5.5-4-7V3' },
  { name: 'walls', kinds: ['rug', 'round rug', 'mat', 'picture', 'tall picture', 'rack', 'tools'], icon: 'M4 5h16v12H4zM4 15l5-5 4 4 2-2 5 4M8 20h8' },
  { name: 'finish', kinds: [], icon: 'M4 4h13v5H4zM17 6h3v5h-9v3M9.5 14h3v7h-3z' },
];

/** How wide and high the little pictures are, in pixels of the page. */
const [WIDE, HIGH] = [104, 72];

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, name: string, to: HTMLElement): HTMLElementTagNameMap[K] => {
  const it = document.createElement(tag);
  it.className = name;
  to.append(it);
  return it;
};

/** The strip along the lower edge while you decorate: number keys take something out, and so does a click while the mouse is free. */
export class Catalogue {
  private readonly tabs: HTMLButtonElement[];
  private readonly shelf: HTMLElement;
  private readonly help: HTMLElement;
  private readonly pictures = new Map<string, HTMLCanvasElement>();
  /** What has no picture yet, with what is looked at now last. */
  private readonly missing: Thing[] = [];
  private group = 0;
  /** What of it is shown: the group, and for the last one whether it is for a wall. */
  private shown = '';
  private side: Side = 'floor';

  /** `draw` makes a picture of something, and `picks` hears what is picked, and whether that was with the mouse. */
  constructor(
    private readonly host: HTMLElement,
    private readonly draw: (thing: Thing, to: HTMLCanvasElement) => void,
    private readonly picks: (deed: Deed, mouse: boolean) => void,
  ) {
    host.setAttribute('aria-label', text.decorating.title);
    const row = make('div', 'groups', host);
    this.tabs = groups.map(({ name, icon }, i) => {
      const tab = make('button', '', row);
      tab.type = 'button';
      tab.title = tab.ariaLabel = text.groups[name]!;
      tab.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icon}"/></svg>`;
      tab.addEventListener('click', () => {
        this.turnTo(i);
        tab.blur();
      });
      return tab;
    });
    this.help = make('p', 'help', row);
    this.shelf = make('div', 'shelf', host);
    addEventListener('keydown', (e) => {
      if (host.hidden || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'KeyQ') this.turnTo(this.group + (e.shiftKey ? groups.length - 1 : 1));
      const nth = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
      if (nth) this.shelf.querySelectorAll('button')[Number(nth[1]) - 1]?.click();
    });
  }

  get open(): boolean {
    return !this.host.hidden;
  }

  set open(is: boolean) {
    this.host.hidden = !is;
  }

  private turnTo(group: number): void {
    this.group = group % groups.length;
  }

  /** With every picture while it is open: what you look at, what that is done in, and whether the mouse is free. */
  show(side: Side | null, finishes: Readonly<Record<Side, string>>, free: boolean): void {
    if (side) this.side = side;
    const { name, kinds } = groups[this.group]!;
    const of = this.side === 'floor' ? 'floor' : 'wall';
    const shown = kinds.length ? name : of;
    const help = `${text.groups[name]!}${kinds.length ? '' : ` · ${text.decorating.paint[of]}`} · ${free ? text.decorating.grab : text.decorating.help}`;
    if (this.help.textContent !== help) this.help.textContent = help;
    if (shown !== this.shown) {
      this.shown = shown;
      for (const [i, tab] of this.tabs.entries()) tab.ariaPressed = String(i === this.group);
      this.shelf.replaceChildren();
      if (kinds.length) for (const kind of kinds) this.put(text.things[kind]!, this.pictureOf(kind), { take: kind });
      else for (const finish of home.yours!.finishes[of]) this.put(text.finishes[finish]!, Object.assign(document.createElement('i'), { className: `finish ${finish}` }), { finish });
    }
    if (!kinds.length) for (const [i, finish] of home.yours!.finishes[of].entries()) this.shelf.children[i]!.ariaPressed = String(finishes[this.side] === finish);
    // One with each picture of the world, so that nothing stutters.
    const next = this.missing.pop();
    if (next) this.draw(next, this.pictures.get(next.kind)!);
  }

  private put(word: string, picture: HTMLElement, deed: Deed): void {
    const item = make('button', '', this.shelf);
    item.type = 'button';
    make('kbd', '', item).textContent = String(this.shelf.children.length);
    item.append(picture);
    make('span', '', item).textContent = word;
    item.addEventListener('click', (e) => {
      this.picks(deed, e.detail > 0);
      // Or a jump would press it again.
      item.blur();
    });
  }

  private pictureOf(kind: string): HTMLCanvasElement {
    let picture = this.pictures.get(kind);
    if (!picture) {
      picture = Object.assign(document.createElement('canvas'), { width: 2 * WIDE, height: 2 * HIGH });
      this.pictures.set(kind, picture);
      this.missing.push(home.yours!.catalogue.find((t) => t.kind === kind)!);
    }
    return picture;
  }
}
