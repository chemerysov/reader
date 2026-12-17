// Checks never play sound anyone can hear. This Mac has no silent output
// device, so the browsers under test are muted at the source.

/** Launch options that mute each engine's own output where it can be. */
export const muted = {
  chromium: { args: ["--mute-audio"] },
  firefox: { firefoxUserPrefs: { "media.volume_scale": "0.0" } },
  webkit: {},
}

/**
 * An init script that routes every Web Audio graph through a gain of 0, in
 * any engine. The audio still plays, so its timing and its ended events are
 * as they would be.
 */
export function muteWebAudio() {
  const destination = Object.getOwnPropertyDescriptor(
    BaseAudioContext.prototype,
    "destination"
  )
  const silent = new WeakMap()
  Object.defineProperty(BaseAudioContext.prototype, "destination", {
    configurable: true,
    get() {
      let gain = silent.get(this)
      if (gain === undefined) {
        gain = this.createGain()
        gain.gain.value = 0
        gain.connect(destination.get.call(this))
        silent.set(this, gain)
      }
      return gain
    },
  })
}
