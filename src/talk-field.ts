import { text } from './text';

/** Where you type what you say. While it is open the keys are its own, and the mouse still turns your head. */
export class TalkField {
  private readonly input: HTMLInputElement;
  /** Whether a key was pressed since it was opened. One held down from before goes on repeating, and would type. */
  private fresh = false;

  constructor(
    private readonly form: HTMLFormElement,
    says: (words: string) => void,
  ) {
    this.input = form.querySelector('input')!;
    this.input.addEventListener('keydown', (e) => {
      // Nothing else on the page is to hear of it.
      e.stopPropagation();
      if (!e.repeat) this.fresh = true;
      else if (!this.fresh) e.preventDefault();
      // While a syllable is being put together, Esc only drops that.
      if (e.key === 'Escape' && !e.isComposing) this.open = false;
    });
    // The form knows when Enter only ends a syllable.
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const words = this.input.value.trim();
      this.open = false;
      if (words) says(words);
    });
    this.input.addEventListener('blur', () => (this.open = false));
    // With the mouse held, Esc goes to the browser, which lets go of it and may tell nobody.
    document.addEventListener('pointerlockchange', () => {
      if (!document.pointerLockElement) this.open = false;
    });
  }

  get open(): boolean {
    return !this.form.hidden;
  }

  set open(is: boolean) {
    if (is === this.open) return;
    this.form.hidden = !is;
    if (!is) {
      this.input.blur();
      return;
    }
    this.fresh = false;
    // Not when it closes, since a syllable may still come in after that.
    this.input.value = '';
    this.input.focus();
  }

  /** With every picture while it is open: whether anybody would hear you. */
  show(heard: boolean): void {
    const said = heard ? text.talk.say : text.talk.alone;
    if (this.input.placeholder !== said) this.input.placeholder = this.input.ariaLabel = said;
  }
}
