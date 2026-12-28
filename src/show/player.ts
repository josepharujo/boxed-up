// Moves through the slides: what a tap does, when the next slide comes, and what the pause button stops. It knows
// nothing about the screen, so it can be tested on its own.

export interface Timing {
  /** From here on, everything is there and has come to rest. */
  end: number
  /** When the next slide comes by itself. That's after everybody had time to read this one. */
  next: number
  /** How long the way out takes. 0 if there is none. */
  leave: number
  /** The big moment. A tap before it goes there instead of to the end, so nobody skips it by accident. */
  surprise?: number
  /** True if this slide asks something. Then the next one never comes by itself. */
  waits?: boolean
}

/** The next color covers the screen in this time. Before that, the last picture of a way out stays for a moment. */
export const WIPE = 0.36, LINGER = 0.3
/** A tap this soon after a slide was completed by another one doesn't count. Nobody can have read it yet. */
export const TOO_SOON = 0.5
/** The last slide has been complete for this long before the show can be ended with the button that everybody taps on. */
const LAST_WORD = 2

export class Player {
  slide = 0
  time = 0
  /** How long the way out has been going on, or null. */
  leaving: number | null = null
  isPaused = false
  /** True while a finger rests on the screen. */
  isHeld = false
  /** True if somebody went back to this slide. */
  isReturn = false
  /** Called when another slide comes, and when the show is paused or goes on. */
  changed: () => void = () => {}
  /** Seconds until the next tap counts, and since everything on this slide is there. They go on while the show is paused. */
  private quiet = 0
  private complete = 0
  private readonly slides: Timing[]
  private readonly isCalm: boolean

  /** With `isCalm`, nothing moves: every slide is there at once, and stays until the person moves on. */
  constructor(slides: Timing[], isCalm = false, first = 0) {
    this.slides = slides
    this.isCalm = isCalm
    this.go(first)
    // Some people double-click everything. The second click on the button that starts the show is not a tap.
    this.quiet = TOO_SOON
  }

  get now(): Timing { return this.slides[this.slide]! }
  get isLast(): boolean { return this.slide === this.slides.length - 1 }
  get isFinished(): boolean { return this.time >= this.now.end }
  get isOver(): boolean { return this.isLast && this.complete >= LAST_WORD }
  /** How much of the time for this slide has passed, for the bars at the top. */
  get progress(): number { return this.isCalm ? 1 : Math.min(1, this.time / (this.now.waits ? this.now.end : this.now.next)) }

  tick(seconds: number): void {
    this.quiet = Math.max(0, this.quiet - seconds)
    this.complete = this.isFinished ? this.complete + seconds : 0
    if (this.leaving !== null) {
      this.leaving += seconds
      if (this.leaving >= this.now.leave) this.go(this.slide + 1)
    } else if (!this.isPaused && !this.isHeld && !this.isCalm) {
      this.time += seconds
      if (this.time >= this.now.next && !this.isLast && !this.now.waits) this.leave()
    }
  }

  /** The first tap shows the rest of the slide, so nobody misses a word. The next one moves on. */
  next(): void {
    if (this.quiet) return
    if (this.leaving !== null) this.go(this.slide + 1)
    else if (this.time < (this.now.surprise ?? 0)) this.skipTo(this.now.surprise!)
    else if (!this.isFinished) this.skipTo(this.now.end)
    else if (!this.isLast) this.leave()
  }

  /** Somebody has answered, so there's nothing left to wait for. */
  answered(): void {
    if (this.leaving !== null) return
    this.time = this.now.end
    if (!this.isLast) this.leave()
  }

  /** The slide before, with everything on it. Whoever goes back has missed something. On the first one, it starts over. */
  back(): void {
    this.go(this.slide - 1, this.slide > 0)
    this.isReturn = true
  }

  toggle(): void {
    this.isPaused = !this.isPaused
    this.changed()
  }

  private skipTo(time: number): void {
    this.time = time
    this.quiet = TOO_SOON
  }

  private leave(): void {
    if (this.now.leave && !this.isCalm) this.leaving = 0
    else this.go(this.slide + 1)
  }

  /** With `isWhole`, everything on it is there at once. */
  private go(slide: number, isWhole = false): void {
    this.slide = Math.max(0, Math.min(this.slides.length - 1, slide))
    this.leaving = null
    this.isReturn = false
    this.time = this.quiet = this.complete = 0
    if (isWhole) this.time = this.now.end
    // Whoever has stopped the time needs more of it. Then the next slide is there at once, instead of waiting at its start.
    else if (this.isCalm || this.isPaused) this.skipTo(this.now.end)
    this.changed()
  }
}
