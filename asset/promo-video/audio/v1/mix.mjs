import { CUES, SECTIONS, sectionAt } from '../../src/v1/timeline.js';
import { biquad, db, gain, lufs, peak, rate } from './pcm.mjs';
import { frames, frameAt, stereo, ease, lowpass, kicks, hits, tracks } from './voices.mjs';

function highpass(freq) {
  const k = Math.tan(Math.PI*freq/rate);
  const a = 1/(1 + Math.SQRT2*k + k*k);
  return biquad(a, -2*a, a, 2*(k*k-1)*a, (1-Math.SQRT2*k+k*k)*a);
}

// Same linear room on each send, so each stem carries its own wet return.
function roomReturn(input, dry) {
  for (let ch = 0; ch < 2; ch++) {
    const line = n => new Float64Array(Math.round((n + ch*23)*rate/44100));
    const combs = [1116,1188,1277,1356,1422,1491,1557,1617].map(line);
    const diffusers = [556,441,341,225].map(line);
    const damp = new Float64Array(combs.length);
    const cut = highpass(113);
    for (let i = 0; i < frames; i++) {
      const x = cut(.5*(input[2*i]+input[2*i+1]));
      let out = 0;
      for (let j = 0; j < combs.length; j++) {
        const ring = combs[j], p = i % ring.length, y = ring[p];
        damp[j] += .62*(y-damp[j]);
        ring[p] = x + .85*damp[j];
        out += y;
      }
      for (const ring of diffusers) {
        const p = i % ring.length, y = ring[p];
        ring[p] = out + .5*y;
        out = y - .5*ring[p];
      }
      dry[2*i+ch] += .165*out;
    }
  }
}

function pingPong(input, dry) {
  const distance = 2*frameAt(.75);
  const filters = Array.from({length:2}, () => {
    const filter = lowpass(), cut = highpass(315);
    // Filter state is independent for each channel, feedback crosses channels.
    return x => filter(cut(x), 4640);
  });
  for (let i = distance; i < dry.length; i++) {
    const y = filters[i%2](input[(i-distance)^1]);
    input[i] += .34*y;
    dry[i] += y;
  }
}

function envelope() {
  const duck = new Float64Array(frames).fill(1);
  for (const start of kicks) {
    for (let j = -192; j < .325*rate && start+j < frames; j++) {
      const amt = j < 0 ? ease(1+j/192) : 1-ease((j/rate-.038)/.252);
      if (start+j >= 0) duck[start+j] = 1-.84*amt;
    }
  }
  const gate = new Float64Array(frames).fill(1);
  // Stop the room and delay returns too. Let the reverse inhale close before beat 8.
  for (const {beat, type, until} of CUES) {
    if (type !== 'riser' && type !== 'reverse-swell') continue;
    const next = sectionAt(beat).to;
    const end = type === 'reverse-swell' ? until-.035 : until;
    if (end >= next) continue;
    for (let i = frameAt(end)-1440; i < frameAt(next); i++)
      gate[i] = ease((frameAt(end)-i)/1440);
  }
  for (let i = frames-.4*rate; i < frames; i++)
    gate[i] = ease((frames-i-.025*rate)/(.375*rate));
  // Let the foley transient replace the kick beater on layered hits.
  const beater = new Float64Array(frames).fill(1);
  for (const start of hits) {
    for (let j = -96; j < 3456; j++) {
      const volume = j < 0 ? 1-.90*ease(1+j/96)
        : .10 + .34*ease((j-150)/540) + .56*ease((j-900)/2556);
      if (start+j >= 0) beater[start+j] = volume;
    }
  }
  return { duck, gate, beater };
}

// Round only the crest of a hit on its own stem, before summing.
function soften(x, knee) {
  const a = Math.abs(x);
  return a <= knee ? x : Math.sign(x)*(knee+.26*Math.tanh((a-knee)/.26));
}

function processTrack(name, track, {duck, gate, beater}) {
  const { dry, delay, room } = track;
  if (delay) pingPong(delay, dry);
  if (room) roomReturn(room, dry);
  const left = highpass(25), right = highpass(25);
  const side = new Float64Array(frames);
  const lpL = lowpass(), lpR = lowpass(), lpL2 = lowpass(), lpR2 = lowpass();
  const knee = {music:.249,bass:.28,drums:.48,sfx:.54}[name];
  const depth = {music:.85, bass:1, drums:0, sfx:.1}[name];
  const wait = SECTIONS.find(s => s.id === 'wait');
  const wake = SECTIONS.find(s => s.id === 'wake');
  const closeFrom = wait.from-.1;
  for (let i = 0; i < frames; i++) {
    let l = left(dry[2*i]), r = right(dry[2*i+1]);
    if (i >= frameAt(closeFrom) && i < frameAt(wake.to)) {
      const b = i / frameAt(1);
      const close = ease((b-closeFrom)*10) * (1-ease((b-wake.from)/(wake.to-wake.from)));
      const cutoff = 1200 * 14 ** (1-close);
      // Two poles, -3 dB near 800 Hz. Wake opens the filter over four beats.
      const weight = Math.min(1, close*5);
      l += weight*(lpL2(lpL(l,cutoff),cutoff)-l);
      r += weight*(lpR2(lpR(r,cutoff),cutoff)-r);
    }
    const volume = name === 'drums' ? beater[i] : 1-depth*(1-duck[i]);
    dry[2*i] = volume*(l+r)/2;
    side[i] = volume*(l-r)/2;
  }
  // Zero-phase side high-pass avoids a phase shift between the centre and edges.
  for (let pass = 0; pass < 2; pass++) {
    const forward = highpass(205), reverse = highpass(205);
    for (let i = 0; i < frames; i++) side[i] = forward(side[i]);
    for (let i = frames-1; i >= 0; i--) side[i] = reverse(side[i]);
  }
  for (let i = 0; i < frames; i++) {
    const mid = dry[2*i];
    dry[2*i] = gate[i]*soften(mid+side[i],knee);
    dry[2*i+1] = gate[i]*soften(mid-side[i],knee);
  }
}

function compress(sum) {
  let power = 0;
  const a = Math.exp(-1/(rate*.016)), r = Math.exp(-1/(rate*.13));
  for (let i = 0; i < sum.length; i += 2) {
    const p = (sum[i]**2 + sum[i+1]**2)/2;
    power += (p-power)*(1-(p > power ? a : r));
    const reduction = Math.max(0, db(Math.sqrt(power))+15) * .22;
    const g = gain(-reduction);
    for (let j = i; j <= i+1; j++) sum[j] = Math.tanh(.91*sum[j]*g)/.91;
  }
}

// Four phases of a Blackman-windowed sinc. Only the detector needs
// interpolation, so the audio path stays at the timeline's sample rate.
function intersamplePeaks(source) {
  const peaks = new Float64Array(frames);
  const radius = 12;
  for (let phase = 0; phase < 4; phase++) {
    const taps = [];
    if (phase) {
      for (let k = 1-radius; k <= radius; k++) {
        const x = Math.PI*(k-phase/4);
        const win = .42+.5*Math.cos(x/radius)+.08*Math.cos(2*x/radius);
        taps.push(win*Math.sin(x)/x);
      }
    }
    for (let i = 0; i < frames; i++) {
      let l = source[2*i], r = source[2*i+1];
      if (phase) {
        l = r = 0;
        const start = i+1-radius;
        for (let k = Math.max(0,-start); k < Math.min(taps.length,frames-start); k++) {
          l += source[2*(start+k)]*taps[k];
          r += source[2*(start+k)+1]*taps[k];
        }
      }
      peaks[i] = Math.max(peaks[i], Math.abs(l), Math.abs(r));
    }
  }
  return peaks;
}

// Linked brickwall. Hold each required reduction for the lookahead interval,
// then average forward across that interval for a smooth attack without latency.
function limit(source, peaks, drive, out) {
  const ceiling = gain(-1 - .1) - 2/32768; // Interpolation margin and TPDF headroom.
  const look = Math.round(.003*rate);
  const release = 1-Math.exp(-1/(.058*rate));
  const curve = new Float64Array(frames+look).fill(1);
  // Monotonic deque of peak indices over the previous "look" samples.
  const queue = new Int32Array(frames);
  let head = 0, tail = 0, g = 1;
  for (let i = 0; i < frames; i++) {
    if (head < tail && queue[head] <= i-look) head++;
    while (tail > head && peaks[queue[tail-1]] <= peaks[i]) tail--;
    queue[tail++] = i;
    const needed = ceiling / (drive*peaks[queue[head]]);
    g = Math.min(needed, g+(1-g)*release);
    curve[i] = g;
  }
  curve.fill(g, frames);
  let sum = look*g;
  for (let i = frames-1; i >= 0; i--) {
    sum += curve[i]-curve[i+look];
    const scale = drive*sum/look;
    out[2*i] = source[2*i]*scale;
    out[2*i+1] = source[2*i+1]*scale;
  }
}

export function mix() {
  const sum = stereo(), master = stereo(), controls = envelope();
  for (const [name, track] of Object.entries(tracks)) {
    processTrack(name, track, controls);
    for (let i = 0; i < sum.length; i++) sum[i] += track.dry[i];
  }
  const premaster = lufs(sum), mixPeak = peak(sum).value;
  compress(sum);
  const peaks = intersamplePeaks(sum);
  let drive = 1;
  for (let i = 0; i < 5; i++) {
    limit(sum, peaks, drive, master);
    const delta = -11 - lufs(master);
    if (Math.abs(delta) < .005) break;
    drive *= gain(delta);
  }
  // Leave all stems at one common trim, without printing the master dynamics.
  const trim = Math.min(gain(-11-premaster), .986/mixPeak,
    ...Object.values(tracks).map(t => .98/peak(t.dry).value));
  for (const {dry} of Object.values(tracks))
    for (let i = 0; i < dry.length; i++) dry[i] *= trim;
  return master;
}
