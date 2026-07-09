/**
 * Synthesized UI sound effects via WebAudio — no audio assets needed.
 *
 * Sounds are short, soft sine/triangle blips modeled after language-app
 * feedback cues: an upward major third for "correct", a low buzz for "wrong",
 * a rising arpeggio for session completion, and a tiny tick for taps.
 * All functions are safe to call anywhere; they no-op when AudioContext is
 * unavailable (tests, headless) or when muted via setSfxMuted.
 */

let ctx: AudioContext | null = null
let muted = false

export function setSfxMuted(value: boolean) {
  muted = value
}

export function isSfxMuted(): boolean {
  return muted
}

function audioContext(): AudioContext | null {
  if (muted) return null
  if (typeof window === "undefined") return null
  const Ctor = window.AudioContext ?? window.webkitAudioContext
  if (!Ctor) return null
  if (!ctx) ctx = new Ctor()
  if (ctx.state === "suspended") void ctx.resume()
  return ctx
}

interface Note {
  freq: number
  /** Seconds after call to start the note. */
  at: number
  duration: number
  type?: OscillatorType
  gain?: number
}

function playNotes(notes: Note[]) {
  const ac = audioContext()
  if (!ac) return
  const now = ac.currentTime
  for (const note of notes) {
    const osc = ac.createOscillator()
    const gain = ac.createGain()
    osc.type = note.type ?? "sine"
    osc.frequency.value = note.freq
    const start = now + note.at
    const end = start + note.duration
    const peak = note.gain ?? 0.12
    gain.gain.setValueAtTime(0, start)
    gain.gain.linearRampToValueAtTime(peak, start + 0.015)
    gain.gain.exponentialRampToValueAtTime(0.001, end)
    osc.connect(gain).connect(ac.destination)
    osc.start(start)
    osc.stop(end + 0.02)
  }
}

/** Bright upward "ding" — answer accepted. */
export function playCorrect() {
  playNotes([
    { freq: 660, at: 0, duration: 0.12 },
    { freq: 880, at: 0.09, duration: 0.18 },
  ])
}

/** Soft low double-buzz — try again. Deliberately gentle, not punishing. */
export function playWrong() {
  playNotes([
    { freq: 196, at: 0, duration: 0.12, type: "triangle", gain: 0.1 },
    { freq: 165, at: 0.13, duration: 0.16, type: "triangle", gain: 0.1 },
  ])
}

/** Rising major arpeggio + octave sparkle — session complete. */
export function playCelebration() {
  playNotes([
    { freq: 523, at: 0, duration: 0.15 },
    { freq: 659, at: 0.12, duration: 0.15 },
    { freq: 784, at: 0.24, duration: 0.15 },
    { freq: 1047, at: 0.36, duration: 0.3, gain: 0.14 },
    { freq: 1319, at: 0.5, duration: 0.25, gain: 0.08 },
  ])
}

/** Tiny tick for chip taps and selections. */
export function playTap() {
  playNotes([{ freq: 440, at: 0, duration: 0.05, type: "triangle", gain: 0.05 }])
}

/** Short two-note fanfare for combo milestones. */
export function playCombo() {
  playNotes([
    { freq: 784, at: 0, duration: 0.1 },
    { freq: 1175, at: 0.08, duration: 0.2, gain: 0.14 },
  ])
}
