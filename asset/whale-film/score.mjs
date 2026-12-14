// 《第一游》 • original score and sound effects | D major, 120 bpm
// Run with Node. All voices and room responses are synthesized offline.
import { writeFileSync, mkdirSync } from 'node:fs'

const rate = 48000, frames = 30 * rate
const tau = 2 * Math.PI
const { sin, cos, exp, sqrt, tanh } = Math
const hz = note => 440 * 2 ** ((note - 69) / 12)
const samples = t => Math.round(t * rate)
const samplePeriod = 1 / rate
const clamp = v => Math.max(0, Math.min(1, v))
const ease = x => clamp(x) ** 2 * (3 - 2 * clamp(x))

// Keep the same performance and mix on every render.
let state = 20261215
function rand() {
  state = (Math.imul(1664525, state) + 1013904223) >>> 0
  return state / 2 ** 32
}
const noise = () => rand() * 2 - 1
const stereo = () => [new Float32Array(frames), new Float32Array(frames)]
const dry = stereo(), room = stereo(), echo = stereo()

// Amplitudes are mixed through independent stereo reverb and rhythmic sends.
function voice(at, length, gain, pan, send, generate, delay = 0) {
  const begin = samples(at), end = Math.min(frames, begin + samples(length))
  const l = gain * sqrt(1 - pan), r = gain * sqrt(1 + pan)
  for (let i = Math.max(0, begin); i < end; i++) {
    const value = generate((i - begin) * samplePeriod)
    const x = value * l, y = value * r
    dry[0][i] += x
    dry[1][i] += y
    room[0][i] += x * send
    room[1][i] += y * send
    echo[0][i] += x * delay
    echo[1][i] += y * delay
  }
}

// Hammered strings. Two subtly different bridges, stretched upper partials,
// and a quick hammer transient above the long, soft resonant body.
function key(at, note, gain, length = 2.3, pan = 0, delay = 0.17) {
  const f = hz(note)
  const color = Math.min(1.3, gain * 5 + 0.34)
  const decay = 1.4 + f / 820
  for (const side of [-1, 1]) {
    const pitch = tau * f * (1 + side * 0.00125)
    const phase = noise() * 0.07
    let thud = 0
    voice(at + (side + 1) * 0.0007, length, gain * 0.52, pan + side * 0.19, 0.41, t => {
      const p = t * pitch + phase
      const env = (1 - exp(-t * 380)) * exp(-t * decay) * ease((length - t) / 0.11)
      const shine = exp(-t * 4.7) * color
      thud += (noise() - thud) * 0.22
      return env * (sin(p) + 0.45 * sin(2.001 * p + 0.2) * exp(-1.3 * t)
        + shine * (0.3 * sin(3.006 * p - 0.3) + 0.13 * sin(4.015 * p + 0.5)
        + 0.08 * sin(5.03 * p) + 0.08 * sin(7.075 * p))
        + 0.65 * thud * exp(-t * 80))
    }, delay)
  }
}

// Singing brass and bowed ensemble. Voices change speed independently,
// opening their low-pass filters on the crest of each swell.
function strings(at, note, length, gain, rise, air = 1) {
  for (let j = 0; j < 5; j++) {
    const detune = (j - 2 + noise() * 0.18) * 0.0034
    const base = hz(note) * (1 + detune) / rate
    const start = rand() * tau
    const speed = tau * (4.75 + noise() * 0.5)
    let phase = rand(), lp = 0, body = 0
    voice(at, length, gain * 0.51, [0.71, -0.54, 0, 0.55, -0.72][j], 0.58, t => {
      const bow = sin(start + t * 3)
      const env = ease(t / rise) * ease((length - t) / Math.min(0.8, length * 0.45))
      phase += base * (1 + 0.0027 * sin(start + t * speed + 0.4 * bow) + 0.003 * bow)
      if (phase >= 1) phase--
      const open = 0.048 + air * (0.1 + 0.085 * bow) * env
      lp += (phase * 2 - 1 + 0.04 * noise() - lp) * open
      body += (lp - body) * 0.35
      return env * (0.9 + 0.1 * bow) * (body - 0.4 * sin(tau * phase))
    })
  }
}

function bass(at, note, length, gain) {
  const freq = tau * hz(note)
  voice(at, length, gain, 0, 0.032, t => {
    const p = freq * t + 0.5 * (1 - exp(-35 * t))
    return ease(t / 0.05) * ease((length - t) / 0.16) *
      (0.63 + 0.37 * exp(-t * 3)) * tanh(sin(p) + sin(2 * p) * 0.38 + sin(3 * p) * 0.19)
  })
}

function chime(at, note, gain) {
  for (const [ratio, amp, decay, pan] of [[1, 1, 2, 0], [2.006, 0.45, 3, 0.1],
    [2.74, 0.16, 7, -0.33], [4.02, 0.17, 4, 0.4], [5.47, 0.13, 10, -0.51]]) {
    const f = tau * hz(note) * ratio
    voice(at, 3.5, gain * amp, pan, 0.58,
      t => sin(f * t) * (1 - exp(-720 * t)) * exp(-decay * t), 0.22)
  }
}

function whale(at, length, from, to, gain, pan) {
  let phase = 0, breath = 0
  voice(at, length, gain, pan, 1.09, t => {
    const u = t / length
    const pitch = 0.36 * ease(u * 6) + 0.64 * ease(u * 2.8 - 0.5) - 0.15 * ease(u * 4 - 3)
    const f = hz(from + (to - from) * pitch - 1.8 * ease(u * 5 - 4) + 0.21 * sin(t * 24) + 0.073 * sin(t * 58))
    phase += tau * f / rate
    breath += (noise() - breath) * 0.067
    return sin(Math.PI * u) ** 1.4 * (sin(phase) + 0.51 * sin(2 * phase + 1.3 * sin(t * 3))
      + 0.19 * sin(3 * phase) + 0.50 * breath + 0.12 * sin(4 * phase + 5 * sin(t * 3.6)))
  }, 0.14)
}

// High-density crests and low-frequency surges are independent layers.
function water(at, length, gain, crest = 0.66, bright = 1) {
  for (const pan of [-0.86, 0.86]) {
    let surface = 0, undertow = 0, low = 0
    const p = rand() * tau
    voice(at, length, gain * 0.75, pan, 0.32, t => {
      const u = t / length
      const a = u < crest ? ease(u / crest) : ease((1 - u) / (1 - crest))
      surface += (noise() - surface) * (0.036 + bright * (0.34 + 0.09 * sin(p + t * 7)) * a ** 2)
      undertow += (surface - undertow) * 0.034
      low += (undertow - low) * 0.006
      return a * ((surface - undertow) * 0.4 + (undertow - low) * 2.65)
    })
  }
}

// A small bank of damped modes excited by the flexing sheet and the stamp.
function mode(frequency, decay) {
  const r = exp(-1 / (decay * rate)), w = frequency * tau / rate
  const a = 2 * cos(w) * r, b = r * r, drive = sin(w) * sqrt(1 - b)
  let x = 0, y = 0
  return impulse => {
    const z = drive * impulse + a * x - b * y
    y = x
    x = z
    return z
  }
}

function page(at, gain, pan, length = 0.16) {
  const bend = 0.8 + 0.5 * rand()
  const body = mode(282 * bend, 0.009), snap = mode(1260 * bend, 0.0028)
  const flap = 0.32 + rand() * 0.2
  let mid = 0, low = 0, grain = 0
  voice(at - 0.015, length, gain, pan, 0.23, t => {
    const u = t / length
    const n = noise()
    grain += (noise() - grain) * 0.024
    mid += (n - mid) * (0.34 - 0.22 * u)
    low += (mid - low) * 0.078
    const shape = exp(-u * 8) * ease(t / 0.009) + 0.22 * exp(-(((u - flap) / 0.09) ** 2))
    const flex = shape * (1 + grain * 5)
    const crackle = rand() < 0.0023 ? noise() * 1.1 : 0
    const edge = (n + crackle * 12) * flex
    return 1.27 * (body(edge) * 0.87 + snap(edge) * 0.44 +
      flex * (0.56 * (mid - low + crackle) + 1.34 * low)) * ease((1 - u) * 4)
  })
}

function seal(at) {
  const desk = mode(102, 0.057)
  const wood = mode(311, 0.025)
  const face = mode(779, 0.007)
  voice(at, 0.49, 0.48, 0, 0.42, t => {
    const strike = noise() * (exp(-t * 143) + 0.32 * exp(-Math.abs(t - 0.023) * 130))
    return 2.5 * desk(strike) + 1.9 * wood(strike) + face(strike) + strike * 0.3
  })
  knock(at + 0.004, 0.39, 168, 0.23)
  knock(at + 0.019, 0.21, 417, 0.088)
  knock(at + 0.104, 0.053, 360, 0.053, -0.08)
}

function knock(at, gain, frequency, duration = 0.09, pan = 0) {
  voice(at, duration, gain, pan, 0.27, t => {
    const p = t * tau * frequency
    const tap = sin(p) * 0.7 + sin(p * 1.66) * 0.3 + sin(p * 2.32) * 0.16
    return (tap + noise() * exp(-t * 200) * 0.43) * (1 - exp(-t * 3000)) * exp(-6 * t / duration)
  })
}

function pencil(at, gain, pan, length) {
  const lead = mode(2260 + 400 * noise(), 0.006)
  let light = 0, dark = 0, grain = 0
  voice(at, length, gain, pan, 0.15, t => {
    grain += (noise() - grain) * 0.015
    light += (noise() - light) * 0.52
    dark += (light - dark) * 0.21
    const pressure = sin(Math.PI * t / length) ** 2 * (1 + 9 * grain)
    return lead(pressure * noise()) * 0.18 + (light - dark) * pressure * 0.76
  })
}

function kick(at, gain = 0.31, depth = 49) {
  voice(at, 0.52, gain, 0, 0.026, t => {
    const p = tau * (t * depth + 2.2 * (1 - exp(-t * 38)) + 0.36 * (1 - exp(-t * 340)))
    return (1 - exp(-t * 1600)) * exp(-t * 10.5) *
      (tanh(sin(p) * 1.43 + sin(p * 2) * exp(-24 * t) * 0.34) + 0.4 * noise() * exp(-690 * t))
  })
}

function snare(at, gain) {
  knock(at, gain, 185, 0.19)
  let back = 0
  voice(at + 0.012, 0.25, gain * 0.68, 0.11, 0.32, t => {
    back += (noise() - back) * 0.53
    return back * ease(t / 0.008) * exp(-t * 22)
  })
  for (const d of [0, 0.009, 0.018]) page(at + 0.016 + d, gain * 0.86, (d - 0.009) * 40, 0.23)
}

function hat(at, gain, pan, sustain = 0.083) {
  let lp = 0
  voice(at, sustain, gain, pan, 0.2, t => {
    const n = noise()
    lp += (n - lp) * 0.57
    return (n - lp) * exp(-6 * t / sustain) * ease(t / 0.001)
  })
}

// Distinct low and high heart sounds, printed through a chest-like low pass.
function heartbeat(at, gain, root) {
  const low = mode(root * 1.17, 0.037), high = mode(root * 2.8, 0.019)
  let lp = 0
  voice(at, 0.39, gain, 0, 0.09, t => {
    const hit = noise() * exp(-t * 37) * ease(t / 0.006)
    const p = tau * (root * t + 0.93 * (1 - exp(-t * 96)))
    const tone = (sin(p) + 0.38 * sin(2 * p) + 0.22 * sin(3 * p) + 0.19 * sin(4 * p)) * exp(-t * 19) * ease(t / 0.01)
    lp += 0.039 * (2.8 * low(hit) + 2.28 * high(hit) + tone - lp)
    return lp
  })
}

// A ribbon of tiny air bubbles pops at the surface. Each bubble rises in
// pitch as its volume decreases. Closest reflections arrive from the sides.
function bubbles(at, length, gain, count) {
  for (let i = 0; i < count; i++) {
    const onset = at + rand() ** 1.8 * length
    const pitch = 382 + 2090 * rand() ** 1.6
    const len = 0.022 + 0.048 * rand()
    const speed = 0.23 + rand() * 0.64
    voice(onset, len, gain * (0.35 + rand()), noise() * 0.9, 0.49, t =>
      sin(tau * pitch * t * (1 + speed * t / len)) * exp(-6 * t / len) * ease(t / 0.002))
  }
}

function sparkle(at, gain, notes) {
  for (const [j, note] of notes.entries()) {
    const duration = 0.28 + rand() * 0.38
    const f = tau * hz(note)
    const amp = 0.65 + 0.35 * rand()
    voice(at + j * 0.096, duration, gain * amp, 0.71 * sin(j * 1.3), 1.2,
      t => (sin(f * t) + 0.26 * sin(2.01 * f * t)) * sin(Math.PI * t / duration) ** 3, 0.26)
  }
}

// Timeline in seconds, pitches as MIDI note numbers.
// [entrance, bass, chord, length, intensity, bow attack, brightness]
const harmony = [
  [0,    35, [47, 54, 62, 66, 73], 2.00, 0.76, 0.22, 0.44],
  [4,    31, [50, 55, 59, 66, 69], 2.00, 0.60, 0.67, 0.53],
  [6,    30, [45, 50, 57, 62, 66], 2.00, 0.78, 0.52, 0.66],
  [8,    28, [47, 52, 55, 62, 66], 2.00, 0.88, 0.50, 0.63],
  [10,   33, [45, 52, 55, 59, 62], 2.00, 0.82, 0.40, 0.64],
  [12,   35, [47, 54, 57, 62, 66], 2.00, 0.93, 0.45, 0.75],
  [14,   30, [45, 50, 57, 62, 69], 2.00, 0.89, 0.62, 0.75],
  [16,   31, [43, 50, 59, 62, 69], 2.00, 1.08, 0.43, 1.00],
  [18,   33, [45, 52, 59, 62, 64], 0.54, 0.64, 0.29, 0.50],
  [20,   35, [47, 54, 57, 62, 66], 2.00, 0.94, 1.27, 0.98],
  [22,   31, [43, 50, 55, 59, 66, 69, 74], 2.00, 1.42, 0.26, 1.43],
  [24,   30, [42, 50, 57, 62, 69, 76], 1.00, 1.32, 0.24, 1.28],
  [25,   33, [45, 52, 57, 62, 64, 71], 1.50, 1.23, 0.32, 1.19],
  [26.5, 26, [45, 50, 54, 62, 64, 69], 2.90, 0.66, 0.66, 0.53],
]
for (const [at, root, chord, len, power, rise, air] of harmony) {
  bass(at + 0.032, root, len + 0.01, 0.215 * power)
  if (at !== 18 && at !== 0 && at < 26) bass(at + len * 0.71, root + 12, len * 0.32, power * 0.086)
  for (const [j, note] of chord.entries()) {
    const bowStart = at - (at === 0 || at === 22 ? 0 : 0.14)
    const tail = at === 0 || at === 18 ? 0 : 0.5
    strings(bowStart, note, at + len + tail - bowStart,
      0.043 * power * (j > 3 ? 0.69 : 1), rise, air)
    if (j < 3) key(at + j * 0.014, note, power * (0.063 - j * 0.008), len + 0.5, j * 0.19 - 0.23)
  }
  if (at >= 6 && at <= 16) {
    const arpeggio = [0, 2, 3, 1, 4, 2, 3, 1]
    for (const [j, idx] of arpeggio.entries()) {
      const note = chord[idx] + (j % 4 === 2 && at >= 12 ? 12 : 0)
      key(at + 0.25 * j + noise() * 0.005 + (j % 2) * 0.012, note,
        (j % 2 ? 0.04 : 0.055) * power, 0.54, sin(j * 1.25) * 0.52, 0.22)
    }
  }
}

// Answer the opening falling phrase with its rising reflection.
// Play slightly behind the beat in the middle section.
const melody = [
  [0, 78, 0.12], [0.5, 74, 0.12], [0.88, 71, 0.09], [1.5, 64, 0.135],
  [4, 69, 0.15], [4.5, 74, 0.16], [4.88, 76, 0.09], [5.5, 78, 0.145],
  [6.27, 74, 0.104], [7.01, 69, 0.098], [7.392, 66, 0.064],
  [8, 67, 0.12], [8.5, 71, 0.118], [8.89, 74, 0.103], [9.52, 76, 0.127],
  [10.5, 69, 0.115], [11, 71, 0.118], [11.5, 74, 0.133],
  [12.51, 78, 0.145], [12.9, 76, 0.084], [13.51, 74, 0.122],
  [14.27, 69, 0.09], [14.77, 74, 0.094], [15.5, 81, 0.121],
  [16.26, 78, 0.141], [16.89, 76, 0.094], [17.51, 74, 0.118], [18.01, 71, 0.096],
  [20, 59, 0.127], [20.5, 66, 0.103], [21, 69, 0.105], [21.373, 74, 0.109],
  [21.75, 76, 0.118], [22, 78, 0.175], [22.52, 81, 0.128], [23.39, 83, 0.144],
  [24.02, 81, 0.144], [24.51, 78, 0.114], [25, 76, 0.142], [25.51, 71, 0.091],
  [26.5, 69, 0.117], [27, 74, 0.139], [27.383, 76, 0.068], [28, 74, 0.108],
]
for (const [at, note, gain] of melody) {
  key(at, note, gain, at < 2 ? 2.07 - at : 2.32, noise() * 0.11, at < 2 ? 0.05 : 0.19)
  if (at >= 22 && at < 26.5) {
    key(at + 0.016, note - 12, gain * 0.81, 1.8, -0.22)
    strings(at - 0.08, note, 1, 0.046, 0.33, 1.37)
  }
}
for (const [at, note] of [[4, 81], [4.5, 86], [5.5, 90], [8.5, 83], [10.5, 81],
  [11, 83], [11.5, 86], [12.5, 90], [15.5, 93], [22, 90], [23.39, 95], [24, 93],
  [26.5, 81], [27, 86], [28, 81]]) chime(at, note, at === 4 || at === 26.5 ? 0.055 : 0.027)

// Pulse with a small amount of swing. The snare is made of paper as well.
for (const t of [6, 8, 10, 12, 14, 16]) {
  kick(t)
  kick(t + 0.75, 0.238)
  if (t !== 10) kick(t + 1.51, 0.265)
  snare(t + 1.006, t < 12 ? 0.152 : 0.186)
  for (let i = 0; i < 8; i++) {
    const at = t + 0.25 * i + (i % 2 ? 0.012 : 0)
    const off = i % 2 !== 0
    hat(at, off ? 0.071 : 0.039, 0.42 * sin(at * 5), off ? 0.14 : 0.068)
    if (t >= 12 && (i === 2 || i === 6 || i === 7)) hat(at + 0.122, 0.033, -0.53)
  }
  for (const p of [0.386, 0.639, 1.382, 1.77]) knock(t + p, 0.052, p < 1 ? 880 : 586, 0.052, 0.34)
}

// A stack of drafts. The riffling follows the accelerating counter.
kick(0, 0.42, 59)
water(-0.16, 1.58, 0.15, 0.14, 0.47)
whale(0, 1.84, 54, 47, 0.118, -0.08)
for (let at = 0.48; at < 1.98; at += 0.04 + (2 - at) * 0.14) {
  const pan = noise() * 0.5
  page(at, 0.23 + noise() * 0.039, pan, 0.13 + rand() * 0.065)
  knock(at + 0.003, 0.08, 460 + 360 * (at - 0.5), 0.05, pan)
}
water(1.22, 0.82, 0.1, 0.86)
knock(2, 0.32, 121, 0.18)
page(2, 0.22, 0, 0.073)
whale(2.13, 1.73, 57, 47, 0.044, -0.07)
whale(2.21, 1.28, 71, 66, 0.029, 0.31)
bubbles(2.24, 0.91, 0.027, 14)
water(2.25, 1.28, 0.051, 0.39, 0.23)
water(2.68, 1.95, 0.085, 0.63, 0.7)
kick(4, 0.21, 49)
sparkle(4.08, 0.015, [81, 86, 88, 90, 93])
sparkle(8.45, 0.014, [95, 90, 88, 86])
sparkle(12.36, 0.017, [78, 81, 86, 90])
sparkle(21.69, 0.024, [74, 78, 81, 86, 90, 93, 95, 98])
sparkle(26.45, 0.016, [81, 86, 88, 90, 93])

// A whirlpool of ideas and three cards.
water(5.24, 1.6, 0.103, 0.47)
water(6.6, 2.25, 0.092, 0.79, 0.68)
for (let i = 0; i < 8; i++) page(6 + 0.3125 * i, 0.113, 0.77 * sin(i * 1.25), 0.23)
knock(8.5, 0.16, 622, 0.071)
for (const [idx, at] of [10.5, 11, 11.5, 12.5, 15.5].entries()) {
  const pan = idx < 3 ? (idx - 1) * 0.45 : 0
  water(at - 0.235, 0.33, idx < 3 ? 0.13 : 0.176, 0.54)
  page(at - 0.065, 0.21, pan, 0.2)
  page(at + 0.009, 0.167, pan, 0.102)
  knock(at, 0.214, 235 - idx * 16, 0.13, pan)
}
for (let i = 0; i < 3; i++) pencil(16.15 + i * 0.463, 0.081, i * 0.24 - 0.33, 0.18 + i * 0.05)
water(17.1, 1.47, 0.102, 0.68, 0.38)

// Hand on the seal. Two heartbeats, a heavy wooden impact, the first stroke.
for (const t of [18.5, 19.25]) {
  heartbeat(t, 0.46, 61)
  heartbeat(t + 0.164, 0.39, 85)
}
water(19.33, 0.89, 0.093, 0.65, 0.58)
kick(20, 0.64, 48)
seal(20)
page(20.024, 0.35, 0.12, 0.113)
water(19.991, 0.69, 0.192, 0.102, 0.29)
for (let i = 0; i < 7; i++) {
  pencil(20.46 + 0.212 * i - 0.006 * i * i, 0.115 + i * 0.01, i % 2 ? -0.25 : 0.25, 0.14 + i * 0.005)
  page(21.03 + 0.128 * i, 0.094, noise() * 0.42, 0.14)
}
water(20.47, 1.67, 0.205, 0.77)
water(21.45, 0.49, 0.175, 0.8, 1.3)

// Breach into moonlight, with a pitch contour borrowed from the opening call.
for (const t of [22, 24]) {
  kick(t, 0.4, 46)
  kick(t + 0.75, 0.245, 54)
  snare(t + 1, 0.172)
}
water(21.99, 2.74, 0.206, 0.13, 1.26)
water(23.24, 3.31, 0.136, 0.44, 0.61)
whale(22.04, 2.57, 50, 57, 0.137, 0.03)
whale(23.28, 2.81, 71, 64, 0.075, -0.37)
bubbles(22.07, 1.93, 0.04, 113)
water(22.07, 1.26, 0.123, 0.18, 1.51)
water(25.58, 1.31, 0.095, 0.57, 0.7)
kick(26.5, 0.22, 55)

// Dotted eighth, bounced across the stereo field and softened on each return.
const lag = samples(0.375)
const lp = [0, 0]
for (let i = lag; i < frames; i++) {
  for (const c of [0, 1]) {
    lp[c] += 0.24 * (echo[1 - c][i - lag] - lp[c])
    dry[c][i] += lp[c]
    room[c][i] += 0.46 * lp[c]
    echo[c][i] += 0.29 * lp[c]
  }
}

// Eight-line diffuse room. Reflect each return about the vector [1,1,...,1]
// to mix the channels without changing their combined energy.
const lines = [1759, 1999, 2293, 2467, 2789, 3001, 3319, 3677].map(n => new Float32Array(n))
const bounce = lines.map(line => 0.001 ** (line.length / (rate * 2.4)))
const damp = new Float32Array(8)
for (let i = 0; i < frames; i++) {
  let sum = 0, left = 0, right = 0
  for (let k = 0; k < 8; k++) {
    const line = lines[k]
    damp[k] += 0.39 * (line[i % line.length] - damp[k])
    sum += damp[k]
    left += (k & 2 ? -1 : 1) * damp[k]
    right += (k & 4 ? -1 : 1) * damp[k]
  }
  dry[0][i] += 0.128 * left
  dry[1][i] += 0.128 * right
  for (let k = 0; k < 8; k++) {
    const line = lines[k]
    line[i % line.length] = room[k & 1][i] + (sum * 0.25 - damp[k]) * bounce[k]
  }
}

// Gentle bus compressor, with a clean beat of breathing room at each stop.
const glide = (prev, target, attack, release) =>
  prev + (target - prev) * (target > prev ? attack : release)
let env = 0, gain = 1
const dc = [0, 0], tone = [0, 0]
for (let i = 0; i < frames; i++) {
  const t = i / rate
  const level = (dry[0][i] ** 2 + dry[1][i] ** 2) * 0.5
  env = glide(env, level, 0.002, 0.00019)
  const target = Math.max(1, (sqrt(env) / 0.23) ** 0.46)
  gain = glide(gain, target, 0.003, 0.00014)
  const fade = ease((30 - t) / 1.36) * ease(t / 0.003)
  const hush = ease((t - 2.016) / 0.055) * ease((3.15 - t) / 0.8)
  for (const c of [0, 1]) {
    dc[c] += 0.0029 * (dry[c][i] - dc[c])
    const x = dry[c][i] - dc[c]
    tone[c] += 0.23 * (x - tone[c])
    const shaped = x + 0.28 * (x - tone[c])
    dry[c][i] = 0.864 * tanh(1.53 * shaped / gain) * fade * (1 - 0.75 * hush)
  }
}

// Little-endian PCM, including one LSB of triangular dither.
const wav = Buffer.alloc(44 + 4 * frames)
wav.write('RIFF')
wav.writeUInt32LE(wav.length - 8, 4)
wav.write('WAVEfmt ', 8)
wav.writeUInt32LE(16, 16)
wav.writeUInt16LE(1, 20)
wav.writeUInt16LE(2, 22)
wav.writeUInt32LE(rate, 24)
wav.writeUInt32LE(4 * rate, 28)
wav.writeUInt16LE(4, 32)
wav.writeUInt16LE(16, 34)
wav.write('data', 36)
wav.writeUInt32LE(wav.length - 44, 40)
for (let i = 0; i < frames; i++) {
  for (const c of [0, 1]) {
    wav.writeInt16LE(Math.round(dry[c][i] * 32767 + rand() - rand()), 44 + i * 4 + c * 2)
  }
}
mkdirSync(new URL('.cache/', import.meta.url), { recursive: true })
writeFileSync(new URL('.cache/score.wav', import.meta.url), wav)
