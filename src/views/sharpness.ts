/** Slower than that and a picture is given fewer pixels. In seconds. */
const SLOW = 1 / 45;
/** Pictures looked at for every decision. */
const COUNT = 30;
const STEP = 0.8;
/** Less than that share is too blurred to be worth it. */
const LEAST = 0.4;

/** How sharp a picture this machine can draw in time. */
export class Sharpness {
  /** Of the pixels along each side. */
  share = 1;
  private slow = SLOW;
  /** How long a picture took before the first step down. */
  private before = 0;
  private took: number[] = [];

  /** Once for every picture, with how long it took to come, in seconds. */
  tell(took: number): void {
    this.took.push(took);
    if (this.took.length < COUNT) return;
    // The one in the middle, so that a pause or a hitch counts for nothing.
    const usual = this.took.sort((a, b) => a - b)[COUNT / 2]!;
    this.took = [];
    if (usual <= this.slow) return;
    if (this.share === 1) this.before = usual;
    if (this.share * STEP >= LEAST) this.share *= STEP;
    else if (Math.abs(usual / this.before - 1) < 0.07) {
      // It never was the pixels: a browser that saves power, for example, draws 30 pictures a second and no more.
      this.share = 1;
      this.slow = usual * 1.2;
    }
  }
}
