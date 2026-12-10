import { RING_SECONDS, type Synth } from './synth'

// A struck steel tine: a strong fundamental plus two quickly fading overtones.
const PARTIALS = [
  { ratio: 1, level: 1, decaySec: RING_SECONDS },
  { ratio: 3, level: 0.18, decaySec: 0.7 },
  { ratio: 6.27, level: 0.12, decaySec: 0.18 }
]
const ATTACK_SEC = 0.003
const VOICE_LEVEL = 0.22
/** Level after the compressor, leaving headroom for a 15-note chord. */
const OUTPUT_LEVEL = 0.75
const CLIP_KNEE = 0.9
const FADE_SEC = 0.02
const SILENT = 0.0001

interface Voice {
  startSec: number
  output: GainNode
  oscillators: OscillatorNode[]
}

/** Linear up to CLIP_KNEE, then bends smoothly so the output stays inside -1..1. */
function safetyClipper(context: BaseAudioContext): WaveShaperNode {
  const shaper = context.createWaveShaper()
  const curve = new Float32Array(2049)
  for (let i = 0; i < curve.length; i++) {
    const input = (i / (curve.length - 1)) * 2 - 1
    const size = Math.abs(input)
    const room = 1 - CLIP_KNEE
    curve[i] =
      size <= CLIP_KNEE
        ? input
        : Math.sign(input) * (CLIP_KNEE + room * Math.tanh((size - CLIP_KNEE) / room))
  }
  shaper.curve = curve
  return shaper
}

export function createWebAudioSynth(
  context: AudioContext = new AudioContext(),
  destination: AudioNode = context.destination
): Synth {
  const compressor = context.createDynamicsCompressor()
  compressor.threshold.value = -9
  compressor.ratio.value = 12
  compressor.attack.value = 0.002
  const output = context.createGain()
  output.gain.value = OUTPUT_LEVEL
  compressor.connect(output).connect(safetyClipper(context)).connect(destination)

  const voices = new Set<Voice>()

  function drop(voice: Voice): void {
    voices.delete(voice)
    voice.output.disconnect()
    for (const oscillator of voice.oscillators) oscillator.stop()
  }

  return {
    now: () => context.currentTime,
    resume: () => void context.resume(),

    playNote(pitch, atSec) {
      const frequency = 440 * 2 ** ((pitch - 69) / 12)
      const output = context.createGain()
      output.connect(compressor)
      const voice: Voice = { startSec: atSec, output, oscillators: [] }

      for (const { ratio, level, decaySec } of PARTIALS) {
        if (frequency * ratio >= context.sampleRate / 2) continue
        const oscillator = context.createOscillator()
        oscillator.frequency.value = frequency * ratio
        const envelope = context.createGain()
        envelope.gain.setValueAtTime(0, atSec)
        envelope.gain.linearRampToValueAtTime(level * VOICE_LEVEL, atSec + ATTACK_SEC)
        envelope.gain.exponentialRampToValueAtTime(SILENT, atSec + decaySec)
        oscillator.connect(envelope).connect(output)
        oscillator.start(atSec)
        oscillator.stop(atSec + decaySec)
        voice.oscillators.push(oscillator)
      }

      voices.add(voice)
      // The first partial lasts longest, so its end is the end of the note.
      voice.oscillators[0]?.addEventListener('ended', () => {
        voices.delete(voice)
        output.disconnect()
      })
    },

    cancelPending() {
      for (const voice of voices) {
        if (voice.startSec > context.currentTime) drop(voice)
      }
    },

    silence() {
      const now = context.currentTime
      for (const voice of voices) {
        if (voice.startSec > now) {
          drop(voice)
          continue
        }
        voice.output.gain.setValueAtTime(1, now)
        voice.output.gain.linearRampToValueAtTime(0, now + FADE_SEC)
        for (const oscillator of voice.oscillators) oscillator.stop(now + FADE_SEC)
      }
    },

    close: () => void context.close()
  }
}
