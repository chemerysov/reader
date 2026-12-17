import { type RefObject, type UIEvent, useEffect } from "react"

import type { SpeechPlayer } from "@/speech/speech-player"

type ReadingViewProps = {
  text: string
  player: SpeechPlayer
  active: boolean
  className: string
  ref: RefObject<HTMLDivElement | null>
  onScroll: (event: UIEvent<HTMLElement>) => void
}

// How long after the reader scrolls the view stops following the reading.
const HANDS_OFF_MS = 4000

/**
 * The text as it is read: the sentence being spoken and the word in it are
 * highlighted, and the view follows them unless the reader has just scrolled.
 * The highlights paint over the text without changing the page's structure.
 */
export function ReadingView({
  text,
  player,
  active,
  className,
  ref,
  onScroll,
}: ReadingViewProps) {
  useEffect(() => {
    const view = ref.current
    const node = view?.firstChild
    if (
      !active ||
      view === null ||
      !(node instanceof Text) ||
      !("highlights" in CSS)
    ) {
      return undefined
    }

    const sentence = new Highlight()
    const word = new Highlight()
    word.priority = 1
    CSS.highlights.set("reader-sentence", sentence)
    CSS.highlights.set("reader-word", word)

    let scrolledAt = -Infinity
    const handsOn = () => {
      scrolledAt = performance.now()
    }
    view.addEventListener("wheel", handsOn, { passive: true })
    view.addEventListener("touchmove", handsOn, { passive: true })
    view.addEventListener("keydown", handsOn)
    const reduced = matchMedia("(prefers-reduced-motion: reduce)")

    const range = (start: number, end: number) => {
      const highlight = new Range()
      highlight.setStart(node, Math.min(start, node.length))
      highlight.setEnd(node, Math.min(end, node.length))
      return highlight
    }

    // Brings what is being read into the upper part of the view, clear of
    // the bar at the bottom, when it is outside it.
    const follow = (target: Range) => {
      if (performance.now() - scrolledAt < HANDS_OFF_MS) {
        return
      }
      const box = view.getBoundingClientRect()
      const rect = target.getBoundingClientRect()
      if (rect.top >= box.top + 48 && rect.bottom <= box.bottom - 144) {
        return
      }
      view.scrollBy({
        top: rect.top - box.top - box.height / 3,
        behavior: reduced.matches ? "instant" : "smooth",
      })
    }

    let shown = ""
    let frame = 0
    const tick = () => {
      const position = player.position()
      const key =
        position === null
          ? ""
          : `${position.chunk.start}:${position.word?.start ?? ""}`
      if (key !== shown && position !== null) {
        shown = key
        const { chunk } = position
        sentence.clear()
        word.clear()
        const spoken = range(chunk.start, chunk.start + chunk.text.length)
        sentence.add(spoken)
        if (position.word === null) {
          follow(spoken)
        } else {
          const current = range(
            chunk.start + position.word.start,
            chunk.start + position.word.end
          )
          word.add(current)
          follow(current)
        }
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)

    return () => {
      cancelAnimationFrame(frame)
      view.removeEventListener("wheel", handsOn)
      view.removeEventListener("touchmove", handsOn)
      view.removeEventListener("keydown", handsOn)
      CSS.highlights.delete("reader-sentence")
      CSS.highlights.delete("reader-word")
    }
    // The text cannot change while it is read: its field is hidden then.
  }, [active, player, ref])

  return (
    <div
      ref={ref}
      hidden={!active}
      // Focusable, so that the keyboard can scroll it.
      // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- A scrolling region is reached by the keyboard.
      tabIndex={0}
      aria-label="Text being read aloud"
      onScroll={onScroll}
      className={className}
    >
      {text}
    </div>
  )
}
