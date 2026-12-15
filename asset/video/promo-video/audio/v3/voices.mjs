// Instrument rack. Start times are beats, voice envelopes are in seconds.
import { bs, DURATION_S } from '../../src/v3/timeline.js';
import { rate, random, biquad } from '../v1/pcm.mjs';

export const frames = rate*DURATION_S;
export const frameAt = beat => Math.round(bs(beat)*rate);
export const stereo = () => new Float32Array(2*frames);
export const tracks = {
  drums: {dry:stereo(), room:stereo()},
  bass: {dry:stereo()},
  music: {dry:stereo(), room:stereo(), delay:stereo()},
  sfx: {dry:stereo(), room:stereo(), delay:stereo()},
};
export const kicks = [], cuts = [], filters = [];
export const rand = random(0x4e69616e);
export const noise = () => rand()*2-1;
export const hz = n => 440 * 2 ** ((n-69)/12);
export const note = s => 12*(1+Number(s.at(-1))) + 'C D EF G A B'.indexOf(s[0]) + Number(s.includes('#'));
export const tau = Math.PI*2;
export const sin = x => Math.sin(tau*x);
export function ease(x) {
  return x <= 0 ? 0 : x >= 1 ? 1 : x*x*(3-2*x);
}

// Measure the earliest scheduled voice (or automation) of this cue.
let first = Infinity;
function start(beat) {
  const i = frameAt(beat);
  first = Math.min(first,i);
  return i;
}
export function renderCue(render) {
  first = Infinity;
  render();
  if (!(first >= 0 && first < frames)) throw Error('CUE 没有调度任何声音或自动化');
  return first;
}
export function automate(list, beat, until) {
  list.push([start(beat), frameAt(until)]);
}

export function voice(track, beat, seconds, pan, room, echo, sample, attack=.001, release=.012) {
  const begin = start(beat), len = Math.round(seconds*rate);
  const end = Math.min(len, frames-begin);
  const a = Math.round(attack*rate), r = Math.round(release*rate);
  const dynamic = typeof pan === 'function';
  let l = dynamic ? 0 : Math.sqrt(1-pan), h = dynamic ? 0 : Math.sqrt(1+pan);
  const bus = tracks[track];
  for (let i = 0; i < end; i++) {
    const j = 2*(begin+i), t = i/rate, u = i/len;
    if (dynamic) {
      const p = pan(u);
      l = Math.sqrt(1-p);
      h = Math.sqrt(1+p);
    }
    const x = sample(t,u,i)*(i < a ? ease(i/a) : 1)*(i > len-r ? ease((len-i)/r) : 1);
    bus.dry[j] += x*l;
    bus.dry[j+1] += x*h;
    if (room) {
      bus.room[j] += x*l*room;
      bus.room[j+1] += x*h*room;
    }
    if (echo) {
      bus.delay[j] += x*l*echo;
      bus.delay[j+1] += x*h*echo;
    }
  }
}

export function lowpass() {
  let y = 0;
  return (x,f) => y += (x-y)*(1-Math.exp(-tau*f/rate));
}
export function band(f,q) {
  const w = tau*f/rate, a = Math.sin(w)/(2*q), k = 1/(1+a);
  return biquad(a*k,0,-a*k,-2*Math.cos(w)*k,(1-a)*k);
}
// PolyBLEP correction on both sides of the sawtooth discontinuity.
function saw(p,d) {
  const x = 2*p-1;
  if (p < d) return x+(1-p/d)**2;
  if (p > 1-d) return x-(1+(p-1)/d)**2;
  return x;
}

// Struck steel tines. The octave beats against a slightly longer tine.
// The very first pick begins in contact with the tine at sample zero.
export function bell(b,n,v,d,pan=0,wet=.7,track='music') {
  const f = hz(n), tilt = Math.min(1,850/f), drift = 1.0018+rand()*.0012;
  voice(track,b,d,pan,wet,.19*wet,(t,u) => {
    const p = f*t;
    return v*((.79*sin(p)+.21*sin(p*drift))*Math.exp(-3.85*u)
      + tilt*(.24*sin(2.007*p)*Math.exp(-7*u)+.155*sin(3.986*p)*Math.exp(-16*u)
        + .095*sin(5.34*p)*Math.exp(-47*u)));
  },.0017,.044);
  const pick = band(3080,1.3);
  voice(track,b,.036,pan,.12,0,t =>
    v*(.62*Math.cos(tau*t*1920)*Math.exp(-725*t)+.29*pick(noise())*Math.exp(-310*t)),
    b === 0 ? 0 : .00032);
}

export function felt(b,notes,d,v) {
  notes.forEach((n,j) => {
    const f = hz(n), detune = 1.0008+.0012*rand(), hammer = band(950+f,1);
    const vel = v*(j === notes.length-1 ? 1 : .79+.14*rand());
    voice('music',b+j*.016,d,(j-(notes.length-1)/2)*.17,.67,.025,t => {
      const p = t*f;
      return vel*((.68*sin(p)+.32*sin(p*detune))*Math.exp(-1.76*t)
        + (.33*sin(p*2.001)+.15*sin(p*3.004))*Math.exp(-3.7*t)
        + (.062*sin(p*4.011)+.035*sin(p*5.022))*Math.exp(-7*t)
        + .44*hammer(noise())*Math.exp(-53*t));
    },.005,.16);
  });
}

export function pad(b,notes,d,v,bright=false) {
  // Each string feeds a small modulated delay as well as the common room.
  const attack = bright ? .014 : .17;
  for (const n of notes) for (const side of [-1,1]) {
    const f = hz(n)*(1+side*(.0016+.002*rand()));
    const lp = lowpass(), lp2 = lowpass(), chorus = new Float32Array(1024);
    const lfo = rand(), speed = .21+.23*rand();
    let phase = rand();
    voice('music',b,d,side*.85,.48,0,(t,u,i) => {
      const dPhase = f/rate*(1+.0016*sin(speed*t+lfo));
      phase += dPhase;
      if (phase >= 1) phase--;
      const raw = .66*saw(phase,dPhase)+.34*(1-4*Math.abs(phase-.5));
      const fc = bright ? 1190+2200*Math.exp(-6*t)+580*sin(u) : 510+1080*ease(t/.46);
      const y = lp2(lp(raw,fc),fc);
      chorus[i&1023] = y;
      const tap = i+1024-643-76*sin(lfo+t*speed), k = Math.floor(tap);
      const w = chorus[k&1023]*(k+1-tap)+chorus[(k+1)&1023]*(tap-k);
      return v*(y+.43*w)*(.79+.21*Math.exp(-6*t));
    },attack,Math.min(.29,d*.31));
  }
}

export function pluck(b,n,v,pan,d=.28) {
  const f = hz(n);
  voice('music',b,d,pan,.56,.12,(t,u) =>
    v*Math.exp(-5*u)*sin(t*f+.105*Math.exp(-16*t)*sin(t*f*2)),.002);
}

export function bass(b,n,d,v) {
  const f = hz(n);
  voice('bass',b,d,0,0,0,t => {
    const p = t*f;
    return v*Math.tanh(1.2*sin(p)+.39*sin(2*p)+.22*sin(3*p)+.14*Math.exp(-6*t)*sin(5*p));
  },.012,Math.min(.095,d*.24));
}

// A breathy glottal source excites parallel vowel resonators. Shape the mouth
// twice per syllable, keeping a small dry pitched core above the first formant.
const vowels = {
  a:[[855,4.3,1],[1360,6.4,.77],[2870,8,.31],[3910,9,.11]],
  o:[[570,4,1],[965,5,.71],[2630,7,.23],[3580,8,.08]],
  u:[[385,3.8,1],[765,4.4,.48],[2440,7,.17],[3350,8,.05]],
};
function mouth(vowel) {
  const filters = vowels[vowel].map(([f,q,g]) => [band(f,q),g]);
  return x => filters[0][0](x)+filters[1][1]*filters[1][0](x)
    +filters[2][1]*filters[2][0](x)+filters[3][1]*filters[3][0](x);
}
export function sing(b,n,length,syllable,v,slide=0,onset='') {
  const d = bs(length);
  for (const side of [0,-1,1]) {
    const f = hz(n)*(1+.005*side), open = mouth(syllable[0]), close = mouth(syllable[1]);
    const soften = lowpass(), air = band(3600,.82);
    let p = 0, lower = 0;
    voice('music',b+Math.abs(side)*(.025+side*.007),d,side*.86,.51,.167,(t,u) => {
      const wobble = .008*ease(t/.115)*sin(t*5.6+side*.1);
      const step = f/rate*(1+wobble+slide*Math.exp(-48*t)-.024*ease((u-.71)/.29));
      p += step;
      if (p >= 1) p--;
      lower += step/2;
      if (lower >= 1) lower--;
      const aspiration = onset === 'ch' ? 4.9 : onset === 'g' ? 2.4 : 1.16;
      const breath = (.22+aspiration*Math.exp(-44*t))*air(noise());
      // A quiet octave shadow supplies harmonics between the widely spaced
      // partials of a high note, especially for the second formant.
      const throat = -.74*saw(lower,step/2)-.38*sin(lower);
      const x = soften(-.72*saw(p,step)+throat+breath,4200);
      const a = open(x), o = close(x);
      const vowel = a+(o-a)*ease((u-.045)/.49);
      const hum = onset === 'm' ? 1-ease((t-.026)/.048) : 0;
      const release = onset === 'ch' ? ease((t-.019)/.027) : 1;
      const tone = (.24*sin(p)+1.42*vowel+.142*sin(lower))*release*(1-hum)
        +.17*breath+hum*(.46*sin(lower)+.17*sin(p));
      return v*(side ? .234 : 1)*Math.tanh(tone*1.27)*(1-.17*u);
    },.009,.057);
  }
}

// Bowed harmonics drift outwards from each note after the felt has died away.
export function halo(b,notes,d,v) {
  notes.forEach((n,i) => {
    const f = hz(n), side = i%2 ? 1 : -1, spin = .16+.08*rand();
    const breath = band(f*2,9);
    voice('music',b,d,u => .74*side*sin(.39*u+.08),.94,.075,(t,u) => {
      const p = t*f+.06*sin(spin*t);
      return v*sin(.5*u)**1.4*(.53*sin(p)+.37*sin(1.0018*p)
        +.24*sin(2.002*p)+.1*sin(3*p)+.32*breath(noise()));
    },.062,.18);
  });
}
