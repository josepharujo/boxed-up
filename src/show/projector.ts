import { part } from './ease.ts'
import type { Player } from './player.ts'
import type { Room, Scene } from './scene/scene.ts'
import { densityFor, FAIR, FINE, type Stage } from './scene/stage.ts'
import type { Slide } from './slides.tsx'

// Draws the slide of the moment, and nothing more often than it has to. While things move, it draws quickly. At rest,
// the stage makes a fine picture out of many drawings, then the box only blinks now and then.

/** A moment after everything has come to rest. */
export const REST = 99
/** After this many drawings, it's clear how fast they are. */
const SOME = 15
/** Anything slower than this, in seconds, can be seen. */
const SLOW = 0.024
/** On the way out, the finished picture fades into the quick drawings in this time. */
const FADE = 0.15

export class Projector {
  private readonly stage: Stage
  private readonly slides: Slide[]
  private readonly isCalm: boolean
  private readonly scenes: (Scene | undefined)[] = []
  private readonly ready = new Set<number>()
  /** A slide without one has only words. */
  private rooms: (Room | undefined)[] = []
  private drawn = { slide: -1, time: -1 }
  private isResting = false
  /** How far the way out has been drawn. */
  private left = 0
  private blink = { at: 0, isOpen: true }
  /** How sharp the drawings are at rest, and while things move. */
  private best = 1
  private density = 1
  /** How long the latest drawings took, how long it was at first and before they got less sharp, and whether that's settled. */
  private pace: { took: number[]; first: number; before: { took: number; density: number } | null; isSettled: boolean } = { took: [], first: 0, before: null, isSettled: false }

  constructor(stage: Stage, slides: Slide[], isCalm: boolean) {
    this.stage = stage
    this.slides = slides
    this.isCalm = isCalm
    stage.again = () => { this.drawn.slide = -1 }
  }

  /** The screen has a new size, and with it every slide has a new place for its picture. */
  fit(width: number, height: number, rooms: (Room | undefined)[]): void {
    this.rooms = rooms
    this.density = this.best = densityFor(width, height)
    this.pace = { took: [], first: 0, before: null, isSettled: false }
    this.stage.isSoft = true
    this.stage.resize(width, height, this.best)
    this.drawn.slide = -1
  }

  /** Where the labels of a slide belong. */
  spots(slide: number): Record<string, { x: number; y: number }> {
    const scene = this.scene(slide)
    scene.fit(this.rooms[slide]!, this.rooms[slide - 1])
    this.drawn.slide = -1
    return scene.spots?.() ?? {}
  }

  draw({ slide, time, leaving, now: { end } }: Player, took: number): void {
    if (!this.rooms[slide]) return
    const { stage, drawn } = this, scene = this.scene(slide), { exit } = this.slides[slide]!
    const isNew = drawn.slide !== slide
    if (isNew) {
      stage.set(scene)
      scene.fit(this.rooms[slide]!, this.rooms[slide - 1])
      this.isResting = false
      this.tidy(slide)
    }
    if (leaving !== null) {
      const p = part(leaving, 0, exit), before = 1 - part(leaving, 0, FADE)
      if (isNew || (exit && this.left < 1)) {
        // A new sharpness would empty the finished picture, so it has to wait until that's gone.
        if (!before) this.sharpen(this.density)
        scene.pose(REST)
        if (exit) scene.leave?.(p)
        stage.draw(before)
      }
      this.left = p
      this.isResting = false
      this.drawn = { slide, time: -1 }
      return
    }
    this.left = 0
    if (time < end) {
      if (!isNew && drawn.time === time) return
      if (!isNew) this.keepPace(took)
      this.sharpen(this.density)
      scene.pose(time)
      stage.draw()
      this.isResting = false
      this.drawn = { slide, time }
      return
    }
    const isStill = !isNew && drawn.time === time
    this.drawn = { slide, time }
    if (!this.isResting) {
      this.sharpen(this.best)
      scene.pose(REST)
      stage.draw()
      this.isResting = true
      this.blink = { at: time + 2.4, isOpen: true }
    } else if (!stage.refine()) {
      // Nothing moves anymore, so there's time to get the next slide ready.
      if (slide + 1 < this.slides.length && !this.ready.has(slide + 1)) this.prepare(slide + 1)
      else if (!this.isCalm) this.sometimesBlink(scene, time, isStill)
    }
  }

  /** Makes everything that a slide needs, before it needs it. */
  prepare(slide: number): void {
    this.ready.add(slide)
    void this.stage.prepare(this.scene(slide).props)
  }

  /** A phone doesn't have the memory for all slides at once. The ones far away can be made again. */
  private tidy(slide: number): void {
    this.scenes.forEach((scene, i) => {
      if (!scene || Math.abs(i - slide) < 3) return
      this.stage.forget(scene.props)
      delete this.scenes[i]
      this.ready.delete(i)
    })
  }

  dispose(): void { for (const scene of this.scenes) if (scene) this.stage.forget(scene.props) }

  private scene(slide: number): Scene { return (this.scenes[slide] ??= this.slides[slide]!.picture(this.stage)) }

  private sometimesBlink(scene: Scene, time: number, isStill: boolean): void {
    const since = time - this.blink.at
    if (since < 0 || (isStill && this.blink.isOpen)) return
    // If the time was stopped in the middle of a blink, the eyes open first.
    const open = since < 0.18 && !isStill ? 1 - Math.sin((since / 0.18) * Math.PI) : 1
    this.blink.isOpen = open === 1
    scene.blink(open)
    if (this.stage.isFinished) this.stage.show()
    else this.stage.draw()
    // Not always after the same time, because that would look like a machine.
    if (since >= 0.18) this.blink.at = time + 2.6 + ((time * 7.3) % 2.8)
  }

  private sharpen(density: number): void {
    const { stage } = this
    if (stage.density !== density) stage.resize(stage.size.width, stage.size.height, density)
  }

  /** If the drawings come too slowly, they do without soft shadows. If that's not enough, they get less sharp, too. All of
   * that only lasts until everything rests. */
  private keepPace(took: number): void {
    const { pace, best, stage } = this, least = Math.min(1, best * 0.6)
    if (pace.isSettled || pace.took.push(took) < SOME) return
    const usual = pace.took.sort((a, b) => a - b)[SOME >> 1]!
    pace.took = []
    stage.enough = usual > SLOW * 1.25 ? FAIR : FINE
    if (usual <= SLOW) return
    if (stage.isSoft) {
      stage.isSoft = false
      pace.first = usual
    } else if (pace.before && usual > pace.before.took * 0.85) {
      // It didn't help. Some phones never show more than 30 pictures a second, to save power. Then nothing has to go.
      this.density = pace.before.density
      stage.isSoft = usual > pace.first * 0.85
      pace.isSettled = true
    } else if (this.density > least) {
      pace.before = { took: usual, density: this.density }
      this.density = Math.max(least, this.density * 0.75)
    }
  }
}
