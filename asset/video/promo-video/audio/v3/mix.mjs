// The room and linked lookahead limiter are adapted from ../v1/mix.mjs.
import { CUES, SECTIONS } from '../../src/v3/timeline.js';
import { biquad, db, gain, lufs, peak, rate } from '../v1/pcm.mjs';
import { frames, frameAt, stereo, ease, lowpass, kicks, cuts, filters, tracks } from './voices.mjs';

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
    const cut = highpass(181);
    for (let i = 0; i < frames; i++) {
      // Disconnect the scroll scene's sends at the tape stop. A mute alone
      // would let the tail reappear behind the quiet calendar.
      if (i === cuts[0][0]) {
        for (const line of [...combs,...diffusers]) line.fill(0);
        damp.fill(0);
      }
      const x = cut(.5*(input[2*i]+input[2*i+1]));
      let out = 0;
      for (let j = 0; j < combs.length; j++) {
        const ring = combs[j], p = i % ring.length, y = ring[p];
        damp[j] += .62*(y-damp[j]);
        ring[p] = x + .895*damp[j];
        out += y;
      }
      for (const ring of diffusers) {
        const p = i % ring.length, y = ring[p];
        ring[p] = out + .5*y;
        out = y - .5*ring[p];
      }
      dry[2*i+ch] += .143*out;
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
    if (i >= 2*cuts[0][0] && i < 2*cuts[0][0]+distance) continue;
    const y = filters[i%2](input[(i-distance)^1]);
    input[i] += .34*y;
    dry[i] += y;
  }
}

function envelopes() {
  const duck = new Float32Array(frames).fill(1);
  const gate = new Float32Array(frames).fill(1);
  // The four seals replace a drum hit. Make a short pocket for the
  // contact sound in the bass and keys, including the off-grid fourth seal.
  const stamps = CUES.filter(c => c.type === 'stamp').map(c => frameAt(c.beat));
  for (const start of [...kicks,...stamps]) {
    const seal = stamps.includes(start);
    for (let j=-192; j<.315*rate && start+j<frames; j++) {
      const amt = j < 0 ? ease(1+j/192) : 1-ease((j/rate-.028)/(seal ? .118 : .266));
      duck[start+j] = Math.min(duck[start+j],1-(seal ? .71 : .81)*amt);
    }
  }
  // Ease the ensemble back as the logo gives way to the half-time pulse.
  // Save the full dynamic range for the G chord and the final two bars.
  const watch = frameAt(SECTIONS.find(s => s.id === 'watch').from);
  const collision = frameAt(CUES.find(c => c.type === 'collision').beat);
  for (let i=watch-frameAt(1); i<collision; i++)
    gate[i] = 1-.296*ease(1+(i-watch)/frameAt(1));
  const gaps = cuts.slice();
  for (const {type,until} of CUES) {
    if (type === 'riser' && until%1 && CUES.some(c => c.beat === Math.ceil(until) &&
      ['collision','final-hit'].includes(c.type))) gaps.push([frameAt(until),frameAt(Math.ceil(until))]);
  }
  for (const [a,z] of gaps) {
    const fade = Math.round(rate*(cuts.some(([cut]) => cut === a) ? .012 : .027));
    for (let i=a-fade; i<z; i++) gate[i] *= ease((a-i)/fade);
  }
  for (let i=frames-.4*rate; i<frames; i++)
    gate[i] = ease((frames-i-.022*rate)/(.378*rate));
  return {duck,gate};
}

// Slow the last 85 ms of the outgoing sound (including its room return)
// down to rest. The next frame after the cut is still on the original grid.
function tapeStop(dry,end) {
  const n = Math.round(rate*.085), start = end-n;
  const source = dry.slice(start*2,end*2);
  for (let i=0; i<n; i++) {
    const x = i-i**3/(3*n*n), k = Math.floor(x);
    for (let c=0; c<2; c++)
      dry[2*(start+i)+c] = (1-x+k)*source[2*k+c]+(x-k)*source[2*k+c+2];
  }
}

function processTrack(name,{dry,delay,room},{duck,gate}) {
  if (delay) pingPong(delay,dry);
  if (room) roomReturn(room,dry);
  for (const [cut] of cuts) tapeStop(dry,cut);
  // Cascaded one-poles, combined -3 dB point at 900 Hz.
  const [[begin,open],[rise,end]] = filters;
  if (open !== rise) throw Error('低通自动化时间不连续');
  for (let ch=0; ch<2; ch++) {
    const a = lowpass(), b = lowpass();
    for (let i=begin; i<end; i++) {
      const j = 2*i+ch;
      const depth = ease((i-begin)/frameAt(.9)) * (1-ease((i-rise)/(end-rise)));
      const cutoff = 1400*11**(1-depth);
      dry[j] += depth*(b(a(dry[j],cutoff),cutoff)-dry[j]);
    }
  }
  // Apply the common 25 Hz cleanup before summing, so stems share its phase.
  const left = highpass(25), right = highpass(25);
  const side = new Float32Array(frames);
  const depth = {drums:0,bass:1,music:.81,sfx:.12}[name];
  const knee = {drums:.61,bass:.53,music:.58,sfx:.71}[name];
  for (let i=0; i<frames; i++) {
    const volume = 1-depth*(1-duck[i]);
    const l = left(knee*Math.tanh(dry[2*i]/knee))*volume;
    const r = right(knee*Math.tanh(dry[2*i+1]/knee))*volume;
    dry[2*i] = (l+r)/2;
    side[i] = (l-r)/2;
  }
  // Zero-phase bass mono fold. More than 40 dB side rejection at 120 Hz.
  for (let pass=0; pass<2; pass++) {
    const forward = highpass(215), reverse = highpass(215);
    for (let i=0; i<frames; i++) side[i] = forward(side[i]);
    for (let i=frames-1; i>=0; i--) side[i] = reverse(side[i]);
  }
  for (let i=0; i<frames; i++) {
    const mid = dry[2*i];
    dry[2*i] = gate[i]*(mid+side[i]);
    dry[2*i+1] = gate[i]*(mid-side[i]);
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
  const release = 1-Math.exp(-1/(.084*rate));
  const curve = new Float64Array(frames+look).fill(1);
  // Monotonic deque of peak indices over the previous "look" samples.
  const queue = new Int32Array(frames);
  let head = 0, tail = 0, g = 1;
  for (let i = 0; i < frames; i++) {
    if (head < tail && queue[head] <= i-look) head++;
    while (tail > head && peaks[queue[tail-1]] <= peaks[i]) tail--;
    queue[tail++] = i;
    // Smooth the detector's knee to retain some contrast between transients
    // even when several peaks in a phrase approach the ceiling.
    const level = drive*peaks[queue[head]], knee = ceiling*.76;
    const needed = level <= knee ? 1 :
      (ceiling-(ceiling-knee)*Math.exp(-(level-knee)/(ceiling-knee)))/level;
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
  const sum = stereo(), master = stereo(), controls = envelopes();
  for (const [name, track] of Object.entries(tracks)) {
    processTrack(name, track, controls);
    for (let i = 0; i < sum.length; i++) sum[i] += track.dry[i];
  }
  const premaster = lufs(sum);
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
  const trim = Math.min(gain(-11-premaster),
    ...Object.values(tracks).map(t => .98/peak(t.dry).value));
  for (const {dry} of Object.values(tracks))
    for (let i = 0; i < dry.length; i++) dry[i] *= trim;
  return master;
}
